import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const maxRequestBytes = 16 * 1024;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 8;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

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
    isActive: user.is_active === undefined ? true : user.is_active === true || user.is_active === 1,
  };
}

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (request.body !== undefined) {
    try {
      const body = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new Error('Invalid request body');
      }
      return body;
    } catch {
      throw new HttpError(400, 'Format permintaan tidak valid.');
    }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxRequestBytes) throw new HttpError(413, 'Ukuran permintaan terlalu besar.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Invalid request body');
    }
    return value;
  } catch {
    throw new HttpError(400, 'Format permintaan tidak valid.');
  }
}

function cookieValue(request, name) {
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : '';
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `umi_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '');
}

async function databaseGet(database, query, ...parameters) {
  if (typeof database.get === 'function') return database.get(query, ...parameters);
  return database.prepare(query).get(...parameters);
}

async function databaseRun(database, query, ...parameters) {
  if (typeof database.run === 'function') return database.run(query, ...parameters);
  return database
    .prepare(query)
    .run(
      ...parameters.map((parameter) =>
        typeof parameter === 'boolean' ? Number(parameter) : parameter,
      ),
    );
}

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

  async function getCurrentUser(request) {
    const token = cookieValue(request, 'umi_session');
    if (!token) return null;
    const session = await databaseGet(database, findSession, hashToken(token), Date.now());
    if (!session || session.is_active === false || session.is_active === 0) {
      await databaseRun(database, 'DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
      return null;
    }
    return session;
  }

  async function issueSession(userId) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + sessionLifetimeMs;
    await databaseRun(
      database,
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      hashToken(token),
      userId,
      expiresAt,
    );
    return { token, expiresAt };
  }

  return async function handleAuthRequest(request, response) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const now = Date.now();

    try {
      await databaseRun(database, 'DELETE FROM sessions WHERE expires_at <= ?', now);
      if (request.method === 'GET' && path === '/api/auth/me') {
        const user = await getCurrentUser(request);
        if (!user) return sendJson(response, 401, { error: 'Silakan login untuk melanjutkan.' });
        return sendJson(response, 200, { user: publicUser(user) });
      }

      if (request.method === 'POST' && path === '/api/auth/logout') {
        const token = cookieValue(request, 'umi_session');
        if (token) {
          await databaseRun(
            database,
            'DELETE FROM sessions WHERE token_hash = ?',
            hashToken(token),
          );
        }
        return sendJson(response, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
      }

      if (request.method === 'PATCH' && path === '/api/auth/profile') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const body = await readJson(request);
        const displayName = String(body.name ?? '').trim();
        const phone = normalizePhone(body.phone);
        const address = String(body.address ?? '').trim();
        if (displayName.length < 2 || displayName.length > 80) {
          throw new HttpError(400, 'Nama harus terdiri dari 2 sampai 80 karakter.');
        }
        if (phone.length < 10 || phone.length > 15) {
          throw new HttpError(400, 'Nomor telepon harus terdiri dari 10 sampai 15 digit.');
        }
        if (address.length > 500) {
          throw new HttpError(400, 'Alamat maksimal 500 karakter.');
        }
        const duplicatePhone = await databaseGet(
          database,
          'SELECT id FROM users WHERE phone = ? AND id <> ?',
          phone,
          user.id,
        );
        if (duplicatePhone) throw new HttpError(409, 'Nomor telepon tersebut sudah digunakan.');
        await databaseRun(
          database,
          'UPDATE users SET display_name = ?, phone = ?, address = ? WHERE id = ?',
          displayName,
          phone,
          user.role === 'customer' ? address : '',
          user.id,
        );
        const updatedUser = await databaseGet(
          database,
          'SELECT * FROM users WHERE id = ?',
          user.id,
        );
        return sendJson(response, 200, { user: publicUser(updatedUser) });
      }

      if (request.method === 'POST' && path === '/api/auth/password') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const body = await readJson(request);
        const currentPassword = String(body.currentPassword ?? '');
        const newPassword = String(body.newPassword ?? '');
        const confirmPassword = String(body.confirmPassword ?? '');
        const account = await databaseGet(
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
        await databaseRun(
          database,
          'UPDATE users SET password_hash = ? WHERE id = ?',
          await hashPassword(newPassword),
          user.id,
        );
        return sendJson(response, 200, { ok: true });
      }

      if (path === '/api/auth/users') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        if (request.method === 'GET') {
          const users =
            typeof database.all === 'function'
              ? await database.all(
                  'SELECT id, display_name, login_id, role, phone, email, is_active, created_at FROM users ORDER BY created_at DESC, id DESC',
                )
              : database
                  .prepare(
                    'SELECT id, display_name, login_id, role, phone, email, is_active, created_at FROM users ORDER BY created_at DESC, id DESC',
                  )
                  .all();
          return sendJson(response, 200, {
            users: users.map((item) => ({
              ...publicUser(item),
              createdAt: item.created_at,
            })),
          });
        }
        if (request.method === 'POST') {
          const body = await readJson(request);
          const displayName = String(body.name ?? '').trim();
          const username = String(body.username ?? '').trim();
          const email = String(body.email ?? '')
            .trim()
            .toLowerCase();
          const phone = normalizePhone(body.phone);
          const password = String(body.password ?? '');
          const role = String(body.role ?? '');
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
          if (role !== 'admin' && role !== 'owner') {
            throw new HttpError(400, 'Admin hanya dapat membuat akun Admin atau Owner.');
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
            await databaseGet(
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
            created = await databaseRun(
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
          const createdUser = await databaseGet(
            database,
            'SELECT * FROM users WHERE id = ?',
            Number(created.lastInsertRowid),
          );
          return sendJson(response, 201, { user: publicUser(createdUser) });
        }
      }

      const accountAction = path.match(/^\/api\/auth\/users\/(\d+)\/(status|password)$/);
      if (accountAction && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const targetId = Number(accountAction[1]);
        if (targetId === Number(user.id)) {
          throw new HttpError(
            400,
            'Admin tidak dapat mengubah status atau mengatur ulang password akunnya sendiri di sini.',
          );
        }
        const target = await databaseGet(database, 'SELECT id FROM users WHERE id = ?', targetId);
        if (!target) throw new HttpError(404, 'Akun tidak ditemukan.');
        const body = await readJson(request);
        if (accountAction[2] === 'status') {
          if (typeof body.isActive !== 'boolean') {
            throw new HttpError(400, 'Status akun tidak valid.');
          }
          await databaseRun(
            database,
            'UPDATE users SET is_active = ? WHERE id = ?',
            body.isActive,
            targetId,
          );
          if (!body.isActive) {
            await databaseRun(database, 'DELETE FROM sessions WHERE user_id = ?', targetId);
          }
          return sendJson(response, 200, { ok: true });
        }

        const password = String(body.password ?? '');
        if (
          password.length < 12 ||
          password.length > 128 ||
          !/[A-Za-z]/.test(password) ||
          !/[0-9]/.test(password)
        ) {
          throw new HttpError(
            400,
            'Password baru minimal 12 karakter dan harus mengandung huruf serta angka.',
          );
        }
        await databaseRun(
          database,
          'UPDATE users SET password_hash = ? WHERE id = ?',
          await hashPassword(password),
          targetId,
        );
        await databaseRun(database, 'DELETE FROM sessions WHERE user_id = ?', targetId);
        return sendJson(response, 200, { ok: true });
      }

      if (request.method === 'POST' && path === '/api/auth/register') {
        const body = await readJson(request);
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
        if (phone.length < 8 || phone.length > 15) {
          throw new HttpError(400, 'Masukkan nomor telepon yang valid.');
        }
        if (password.length < 10 || password.length > 128) {
          throw new HttpError(400, 'Password harus terdiri dari 10 sampai 128 karakter.');
        }
        if (
          await databaseGet(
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
          result = await databaseRun(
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

      if (request.method === 'POST' && path === '/api/auth/login') {
        const body = await readJson(request);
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

        const user = await databaseGet(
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
        if (!user || !passwordMatches || user.is_active === false || user.is_active === 0) {
          const current = failedLogins.get(attemptKey);
          const count = current && current.expiresAt > now ? current.count + 1 : 1;
          failedLogins.set(attemptKey, { count, expiresAt: now + loginWindowMs });
          throw new HttpError(401, 'Username/nomor telepon atau password salah.');
        }

        failedLogins.delete(attemptKey);
        const session = await issueSession(user.id);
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
