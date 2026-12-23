/**
 * ============================================================================
 * server/auth.mjs — Handler REST API Autentikasi & Manajemen Akun (/api/auth/*)
 * ============================================================================
 * Menangani registrasi pelanggan, login/logout berbasis cookie HttpOnly,
 * pembatasan percobaan gagal (rate limit), profil & ganti password, manajemen
 * akun Admin/Owner, serta pencatatan aktivitas ke tabel audit_logs.
 */

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  HttpError,
  cookieValue,
  dbAll,
  dbGet,
  dbRun,
  hashToken,
  readJson,
  sendJson,
  toBoolean,
} from './http-db.mjs';

// ============================================================================
// 1. Konstanta Keamanan & Utilitas Password / Cookie
// ============================================================================

const scrypt = promisify(scryptCallback);
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const maxRequestBytes = 16 * 1024;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 8;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url');
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(hash).toString('base64url')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, expectedValue] = storedHash.split(':');
  if (!salt || !expectedValue) return false;
  const expected = Buffer.from(expectedValue, 'base64url');
  const actual = Buffer.from(await scrypt(password, salt, expected.length));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function publicUser(user) {
  return {
    id: Number(user.id),
    displayName: user.display_name,
    loginId: user.login_id,
    role: user.role,
    phone: user.phone,
    email: user.email ?? null,
    address: user.address ?? '',
    isActive: user.is_active === undefined ? true : toBoolean(user.is_active),
  };
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `umi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '');
}

// ============================================================================
// 2. Factory Handler Autentikasi (/api/auth/*)
// ============================================================================

export function createAuthHandler({ database, dummyPasswordHash }) {
  const failedLogins = new Map();
  const findSession = `
    SELECT users.id, users.display_name, users.login_id, users.role, users.phone, users.email,
           users.address, users.is_active,
           sessions.token_hash
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `;

  const parseBody = (request) => readJson(request, { maxBytes: maxRequestBytes });

  async function getCurrentUser(request) {
    const token = cookieValue(request, 'umi_session');
    if (!token) return null;
    const session = await dbGet(database, findSession, hashToken(token), Date.now());
    if (!session || !toBoolean(session.is_active)) {
      await dbRun(database, 'DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
      return null;
    }
    return session;
  }

  async function issueSession(userId) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + sessionLifetimeMs;
    await dbRun(
      database,
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      hashToken(token),
      userId,
      expiresAt,
    );
    return { token, expiresAt };
  }

  async function writeAuthAudit({
    userId = null,
    action,
    entityType = 'users',
    entityId = '',
    details = {},
    request,
  }) {
    try {
      await dbRun(
        database,
        'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
        userId,
        action,
        entityType,
        String(entityId ?? ''),
        JSON.stringify(details),
        String(request?.socket?.remoteAddress ?? ''),
      );
    } catch {
      // Abaikan jika tabel audit_logs belum tersedia pada skema pengujian terisolasi
    }
  }

  // --- Routing Permintaan Autentikasi ---
  return async function handleAuthRequest(request, response) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const now = Date.now();

    try {
      await dbRun(database, 'DELETE FROM sessions WHERE expires_at <= ?', now);

      // [GET /api/auth/me] Periksa sesi pengguna aktif
      if (request.method === 'GET' && path === '/api/auth/me') {
        const user = await getCurrentUser(request);
        if (!user) return sendJson(response, 401, { error: 'Silakan login untuk melanjutkan.' });
        return sendJson(response, 200, { user: publicUser(user) });
      }

      // [POST /api/auth/logout] Akhiri sesi dan hapus cookie
      if (request.method === 'POST' && path === '/api/auth/logout') {
        const currentUser = await getCurrentUser(request);
        const token = cookieValue(request, 'umi_session');
        if (token) {
          await dbRun(database, 'DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
        }
        if (currentUser) {
          await writeAuthAudit({
            userId: currentUser.id,
            action: 'logout',
            entityId: currentUser.id,
            details: { loginId: currentUser.login_id },
            request,
          });
        }
        return sendJson(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
      }

      // [PATCH /api/auth/profile] Perbarui data profil pengguna sendiri
      if (request.method === 'PATCH' && path === '/api/auth/profile') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const body = await parseBody(request);
        const displayName = String(body.name ?? '').trim();
        const phone = normalizePhone(body.phone);
        const address = String(body.address ?? '').trim();
        if (displayName.length < 2 || displayName.length > 80) {
          throw new HttpError(400, 'Nama harus terdiri dari 2 sampai 80 karakter.');
        }
        if (phone.length < 12 || phone.length > 15) {
          throw new HttpError(400, 'Nomor telepon harus terdiri dari 12 sampai 15 digit.');
        }
        if (address.length > 500) {
          throw new HttpError(400, 'Alamat maksimal 500 karakter.');
        }
        const duplicatePhone = await dbGet(
          database,
          'SELECT id FROM users WHERE phone = ? AND id <> ?',
          phone,
          user.id,
        );
        if (duplicatePhone) throw new HttpError(409, 'Nomor telepon tersebut sudah digunakan.');
        await dbRun(
          database,
          'UPDATE users SET display_name = ?, phone = ?, address = ? WHERE id = ?',
          displayName,
          phone,
          user.role === 'customer' ? address : '',
          user.id,
        );
        const updatedUser = await dbGet(database, 'SELECT * FROM users WHERE id = ?', user.id);
        return sendJson(response, 200, { user: publicUser(updatedUser) });
      }

      // [POST /api/auth/password] Ganti password akun sendiri
      if (request.method === 'POST' && path === '/api/auth/password') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const body = await parseBody(request);
        const currentPassword = String(body.currentPassword ?? '');
        const newPassword = String(body.newPassword ?? '');
        const confirmPassword = String(body.confirmPassword ?? '');
        const account = await dbGet(
          database,
          'SELECT password_hash FROM users WHERE id = ?',
          user.id,
        );
        if (!(await verifyPassword(currentPassword, account.password_hash))) {
          throw new HttpError(400, 'Password saat ini tidak sesuai.');
        }
        if (
          newPassword.length < 10 ||
          newPassword.length > 128 ||
          !/[A-Za-z]/.test(newPassword) ||
          !/[0-9]/.test(newPassword)
        ) {
          throw new HttpError(
            400,
            'Password baru minimal 10 karakter dan harus mengandung huruf serta angka.',
          );
        }
        if (newPassword !== confirmPassword) {
          throw new HttpError(400, 'Konfirmasi password baru tidak sama.');
        }
        await dbRun(
          database,
          'UPDATE users SET password_hash = ? WHERE id = ?',
          await hashPassword(newPassword),
          user.id,
        );
        return sendJson(response, 200, { ok: true });
      }

      // [GET / POST /api/auth/users] Daftar & tambah akun Admin (khusus Owner)
      if (path === '/api/auth/users') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'owner') throw new HttpError(403, 'Akses hanya untuk Owner.');
        if (request.method === 'GET') {
          const users = await dbAll(
            database,
            "SELECT id, display_name, login_id, role, phone, email, is_active, created_at FROM users WHERE role = 'admin' ORDER BY created_at DESC, id DESC",
          );
          return sendJson(response, 200, {
            users: users.map((item) => ({
              ...publicUser(item),
              createdAt: item.created_at,
            })),
          });
        }
        if (request.method === 'POST') {
          const body = await parseBody(request);
          const displayName = String(body.name ?? '').trim();
          const username = String(body.username ?? '').trim();
          const email = String(body.email ?? '')
            .trim()
            .toLowerCase();
          const phone = normalizePhone(body.phone);
          const password = String(body.password ?? '');
          const role = body.role === undefined ? 'admin' : String(body.role);
          if (displayName.length < 2 || displayName.length > 80) {
            throw new HttpError(400, 'Nama harus terdiri dari 2 sampai 80 karakter.');
          }
          if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
            throw new HttpError(
              400,
              'Username harus 3 sampai 32 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
            );
          }
          if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new HttpError(400, 'Masukkan alamat email yang valid.');
          }
          if (phone.length < 10 || phone.length > 15) {
            throw new HttpError(400, 'Nomor telepon harus terdiri dari 10 sampai 15 digit.');
          }
          if (role !== 'admin') {
            throw new HttpError(400, 'Owner hanya dapat membuat akun Admin di menu ini.');
          }
          if (
            password.length < 12 ||
            password.length > 128 ||
            !/[A-Za-z]/.test(password) ||
            !/[0-9]/.test(password)
          ) {
            throw new HttpError(
              400,
              'Password awal minimal 12 karakter dan harus mengandung huruf serta angka.',
            );
          }
          if (
            await dbGet(
              database,
              'SELECT id FROM users WHERE lower(login_id) = lower(?) OR lower(email) = lower(?) OR phone = ?',
              username,
              email,
              phone,
            )
          ) {
            throw new HttpError(
              409,
              'Username, email, atau nomor telepon tersebut sudah digunakan.',
            );
          }
          let created;
          try {
            created = await dbRun(
              database,
              'INSERT INTO users (display_name, login_id, password_hash, role, phone, email, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
              displayName,
              username,
              await hashPassword(password),
              role,
              phone,
              email,
              true,
            );
          } catch (error) {
            if (
              (error.code === 'ERR_SQLITE_ERROR' &&
                /UNIQUE constraint failed: users\.(email|phone|login_id)/.test(error.message)) ||
              error.code === '23505'
            ) {
              throw new HttpError(
                409,
                'Username, email, atau nomor telepon tersebut sudah digunakan.',
              );
            }
            throw error;
          }
          const createdUser = await dbGet(
            database,
            'SELECT * FROM users WHERE id = ?',
            Number(created.lastInsertRowid),
          );
          await writeAuthAudit({
            userId: user.id,
            action: 'user_created',
            entityId: createdUser.id,
            details: { username, role },
            request,
          });
          return sendJson(response, 201, { user: publicUser(createdUser) });
        }
      }

      // [PATCH / DELETE /api/auth/users/:id] Edit & hapus akun Admin (khusus Owner)
      const accountManage = path.match(/^\/api\/auth\/users\/(\d+)$/);
      if (accountManage && (request.method === 'PATCH' || request.method === 'DELETE')) {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'owner') throw new HttpError(403, 'Akses hanya untuk Owner.');
        const targetId = Number(accountManage[1]);
        if (targetId === Number(user.id)) {
          throw new HttpError(400, 'Owner tidak dapat mengubah atau menghapus akunnya sendiri.');
        }
        const target = await dbGet(database, 'SELECT * FROM users WHERE id = ?', targetId);
        if (!target) throw new HttpError(404, 'Akun tidak ditemukan.');
        if (target.role !== 'admin') {
          throw new HttpError(403, 'Hanya akun Admin yang dapat dikelola di menu ini.');
        }

        if (request.method === 'DELETE') {
          await dbRun(database, 'DELETE FROM sessions WHERE user_id = ?', targetId);
          await dbRun(database, 'DELETE FROM users WHERE id = ?', targetId);
          await writeAuthAudit({
            userId: user.id,
            action: 'user_deleted',
            entityId: targetId,
            details: { username: target.login_id, role: target.role },
            request,
          });
          return sendJson(response, 200, { ok: true });
        }

        const body = await parseBody(request);
        const displayName =
          body.name !== undefined ? String(body.name).trim() : target.display_name;
        const username =
          body.username !== undefined ? String(body.username).trim() : target.login_id;
        const email =
          body.email !== undefined
            ? String(body.email).trim().toLowerCase()
            : String(target.email ?? '').toLowerCase();
        const phone = body.phone !== undefined ? normalizePhone(body.phone) : String(target.phone ?? '');
        if (displayName.length < 2 || displayName.length > 80) {
          throw new HttpError(400, 'Nama harus terdiri dari 2 sampai 80 karakter.');
        }
        if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
          throw new HttpError(
            400,
            'Username harus 3 sampai 32 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
          );
        }
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new HttpError(400, 'Masukkan alamat email yang valid.');
        }
        if (phone.length < 12 || phone.length > 15) {
          throw new HttpError(400, 'Nomor telepon harus terdiri dari 12 sampai 15 digit.');
        }
        const duplicate = await dbGet(
          database,
          'SELECT id FROM users WHERE (lower(login_id) = lower(?) OR lower(email) = lower(?) OR phone = ?) AND id <> ?',
          username,
          email,
          phone,
          targetId,
        );
        if (duplicate) {
          throw new HttpError(
            409,
            'Username, email, atau nomor telepon tersebut sudah digunakan.',
          );
        }
        await dbRun(
          database,
          'UPDATE users SET display_name = ?, login_id = ?, email = ?, phone = ? WHERE id = ?',
          displayName,
          username,
          email,
          phone,
          targetId,
        );
        const updatedUser = await dbGet(database, 'SELECT * FROM users WHERE id = ?', targetId);
        await writeAuthAudit({
          userId: user.id,
          action: 'user_updated',
          entityId: targetId,
          details: { username, email, phone },
          request,
        });
        return sendJson(response, 200, { user: publicUser(updatedUser) });
      }

      // [POST /api/auth/users/:id/status] Aktif/nonaktif akun Admin (khusus Owner)
      const accountAction = path.match(/^\/api\/auth\/users\/(\d+)\/status$/);
      if (accountAction && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'owner') throw new HttpError(403, 'Akses hanya untuk Owner.');
        const targetId = Number(accountAction[1]);
        if (targetId === Number(user.id)) {
          throw new HttpError(400, 'Owner tidak dapat mengubah status akunnya sendiri.');
        }
        const target = await dbGet(database, 'SELECT id, role FROM users WHERE id = ?', targetId);
        if (!target) throw new HttpError(404, 'Akun tidak ditemukan.');
        if (target.role !== 'admin') {
          throw new HttpError(403, 'Hanya akun Admin yang dapat dikelola di menu ini.');
        }
        const body = await parseBody(request);
        if (typeof body.isActive !== 'boolean') {
          throw new HttpError(400, 'Status akun tidak valid.');
        }
        await dbRun(
          database,
          'UPDATE users SET is_active = ? WHERE id = ?',
          body.isActive,
          targetId,
        );
        if (!body.isActive) {
          await dbRun(database, 'DELETE FROM sessions WHERE user_id = ?', targetId);
        }
        await writeAuthAudit({
          userId: user.id,
          action: body.isActive ? 'user_activated' : 'user_deactivated',
          entityId: targetId,
          details: { isActive: body.isActive },
          request,
        });
        return sendJson(response, 200, { ok: true });
      }

      // [POST /api/auth/register] Registrasi akun pelanggan baru
      if (request.method === 'POST' && path === '/api/auth/register') {
        const body = await parseBody(request);
        const displayName = String(body.name ?? '').trim();
        const username = String(body.username ?? '').trim();
        const email = String(body.email ?? '')
          .trim()
          .toLowerCase();
        const phone = normalizePhone(body.phone);
        const password = String(body.password ?? '');
        if (displayName.length < 2 || displayName.length > 80) {
          throw new HttpError(400, 'Nama harus terdiri dari 2 sampai 80 karakter.');
        }
        if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
          throw new HttpError(
            400,
            'Username harus 3 sampai 32 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
          );
        }
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new HttpError(400, 'Masukkan alamat email yang valid.');
        }
        if (phone.length < 12 || phone.length > 15) {
          throw new HttpError(400, 'Nomor telepon harus terdiri dari 12 sampai 15 digit.');
        }
        if (
          password.length < 10 ||
          password.length > 128 ||
          !/[A-Za-z]/.test(password) ||
          !/[0-9]/.test(password)
        ) {
          throw new HttpError(
            400,
            'Password minimal 10 karakter dan harus mengandung huruf serta angka.',
          );
        }
        if (
          await dbGet(
            database,
            `SELECT id FROM users
             WHERE lower(login_id) = lower(?) OR lower(login_id) = lower(?)
                OR lower(email) = lower(?) OR lower(email) = lower(?)
                OR phone = ? OR phone = ?`,
            username,
            phone,
            email,
            username,
            username,
            phone,
          )
        ) {
          throw new HttpError(409, 'Username, email, atau nomor telepon tersebut sudah digunakan.');
        }
        const passwordHash = await hashPassword(password);
        let result;
        try {
          result = await dbRun(
            database,
            'INSERT INTO users (display_name, login_id, password_hash, role, phone, email) VALUES (?, ?, ?, ?, ?, ?)',
            displayName,
            username,
            passwordHash,
            'customer',
            phone,
            email,
          );
        } catch (error) {
          if (
            (error.code === 'ERR_SQLITE_ERROR' &&
              /UNIQUE constraint failed: users\.(email|phone|login_id)/.test(error.message)) ||
            error.code === '23505'
          ) {
            throw new HttpError(
              409,
              'Username, email, atau nomor telepon tersebut sudah digunakan.',
            );
          }
          throw error;
        }
        const session = await issueSession(Number(result.lastInsertRowid));
        return sendJson(
          response,
          201,
          {
            user: publicUser({
              id: Number(result.lastInsertRowid),
              display_name: displayName,
              login_id: username,
              role: 'customer',
              phone,
              email,
            }),
          },
          { 'Set-Cookie': sessionCookie(session.token, Math.floor(sessionLifetimeMs / 1000)) },
        );
      }

      // [POST /api/auth/login] Login via username, email, atau nomor telepon
      if (request.method === 'POST' && path === '/api/auth/login') {
        const body = await parseBody(request);
        const loginId = String(body.loginId ?? '').trim();
        const password = String(body.password ?? '');
        if (!loginId || !password || loginId.length > 120 || password.length > 128) {
          throw new HttpError(400, 'Masukkan username/nomor telepon dan password.');
        }
        const ip = request.socket.remoteAddress ?? 'unknown';
        const attemptKey = `${ip}:${loginId.toLowerCase()}`;
        const attempt = failedLogins.get(attemptKey);
        if (attempt && attempt.expiresAt > now && attempt.count >= maxLoginAttempts) {
          throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.');
        }

        const user = await dbGet(
          database,
          'SELECT * FROM users WHERE lower(login_id) = lower(?) OR lower(email) = lower(?) OR phone = ?',
          loginId,
          loginId,
          loginId,
        );
        const passwordMatches = await verifyPassword(
          password,
          user?.password_hash ?? dummyPasswordHash,
        );
        if (!user || !passwordMatches || !toBoolean(user.is_active)) {
          const current = failedLogins.get(attemptKey);
          const count = current && current.expiresAt > now ? current.count + 1 : 1;
          failedLogins.set(attemptKey, { count, expiresAt: now + loginWindowMs });
          await writeAuthAudit({
            userId: user?.id ?? null,
            action: 'login_failed',
            entityId: loginId,
            details: { attemptCount: count },
            request,
          });
          throw new HttpError(401, 'Username/nomor telepon atau password salah.');
        }

        failedLogins.delete(attemptKey);
        const session = await issueSession(user.id);
        await writeAuthAudit({
          userId: user.id,
          action: 'login',
          entityId: user.id,
          details: { role: user.role },
          request,
        });
        return sendJson(
          response,
          200,
          { user: publicUser(user) },
          { 'Set-Cookie': sessionCookie(session.token, Math.floor(sessionLifetimeMs / 1000)) },
        );
      }

      return sendJson(response, 404, { error: 'Endpoint tidak ditemukan.' });
    } catch (error) {
      if (error instanceof HttpError) {
        return sendJson(response, error.status, { error: error.message });
      }
      console.error('Auth API error:', error);
      return sendJson(response, 500, { error: 'Terjadi kesalahan pada server.' });
    }
  };
}
