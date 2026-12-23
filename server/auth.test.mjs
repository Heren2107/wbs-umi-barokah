import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createAuthHandler } from './auth.mjs';
import { initializeAuthDatabase } from './auth-sqlite.mjs';

test('customer registration, role-specific staff login, and session logout', async () => {
  const originalEnvironment = {
    ADMIN_USERNAME: process.env.ADMIN_USERNAME,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    OWNER_USERNAME: process.env.OWNER_USERNAME,
    OWNER_PASSWORD: process.env.OWNER_PASSWORD,
  };
  process.env.ADMIN_USERNAME = 'test-admin';
  process.env.ADMIN_PASSWORD = 'test-admin-password-12';
  process.env.OWNER_USERNAME = 'test-owner';
  process.env.OWNER_PASSWORD = 'test-owner-password-12';

  const { database, dummyPasswordHash } = await initializeAuthDatabase(':memory:');
  const handler = createAuthHandler({ database, dummyPasswordHash });
  const server = createServer((request, response) => {
    void handler(request, response);
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const origin = `http://127.0.0.1:${address.port}`;
    const requestJson = (path, { method = 'GET', body, cookie } = {}) =>
      fetch(`${origin}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

    const shortPhoneResponse = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'No Pendek',
        username: 'no_pendek',
        email: 'pendek@example.com',
        phone: '08123456789',
        password: 'password1234',
      }),
    });
    assert.equal(shortPhoneResponse.status, 400);

    const weakPasswordResponse = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Password Lemah',
        username: 'pw_lemah',
        email: 'lemah@example.com',
        phone: '081234567895',
        password: 'passwordtanpaangka',
      }),
    });
    assert.equal(weakPasswordResponse.status, 400);

    const registerResponse = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Pelanggan Uji',
        username: 'pelanggan_uji',
        email: 'uji@example.com',
        phone: '081234567890',
        password: 'password-pelanggan-aman-1',
      }),
    });
    assert.equal(registerResponse.status, 201);
    const registeredUser = (await registerResponse.json()).user;
    assert.equal(registeredUser.role, 'customer');
    assert.equal(registeredUser.loginId, 'pelanggan_uji');
    const customerCookie = registerResponse.headers.get('set-cookie')?.split(';')[0];
    assert.ok(customerCookie);

    const sessionResponse = await fetch(`${origin}/api/auth/me`, {
      headers: { Cookie: customerCookie },
    });
    assert.equal(sessionResponse.status, 200);
    assert.equal((await sessionResponse.json()).user.phone, '081234567890');

    const emailLoginResponse = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'UJI@example.com', password: 'password-pelanggan-aman-1' }),
    });
    assert.equal(emailLoginResponse.status, 200);
    assert.equal((await emailLoginResponse.json()).user.email, 'uji@example.com');

    const usernameLoginResponse = await fetch(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'PELANGGAN_UJI', password: 'password-pelanggan-aman-1' }),
    });
    assert.equal(usernameLoginResponse.status, 200);
    assert.equal((await usernameLoginResponse.json()).user.role, 'customer');

    const duplicateResponse = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Email Duplikat',
        username: 'pelanggan_baru',
        email: 'UJI@example.com',
        phone: '081234567891',
        password: 'password-pelanggan-aman-1',
      }),
    });
    assert.equal(duplicateResponse.status, 409);

    const duplicateUsernameResponse = await fetch(`${origin}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Username Duplikat',
        username: 'PELANGGAN_UJI',
        email: 'username@example.com',
        phone: '081234567892',
        password: 'password-pelanggan-aman-1',
      }),
    });
    assert.equal(duplicateUsernameResponse.status, 409);

    let adminCookie;
    let ownerCookie;
    for (const [loginId, password, expectedRole] of [
      ['test-admin', 'test-admin-password-12', 'admin'],
      ['test-owner', 'test-owner-password-12', 'owner'],
    ]) {
      const loginResponse = await fetch(`${origin}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId, password }),
      });
      assert.equal(loginResponse.status, 200);
      assert.equal((await loginResponse.json()).user.role, expectedRole);
      if (expectedRole === 'admin')
        adminCookie = loginResponse.headers.get('set-cookie')?.split(';')[0];
      if (expectedRole === 'owner')
        ownerCookie = loginResponse.headers.get('set-cookie')?.split(';')[0];
    }
    assert.ok(adminCookie);
    assert.ok(ownerCookie);

    const forbiddenCustomerUsersResponse = await requestJson('/api/auth/users', {
      cookie: customerCookie,
    });
    assert.equal(forbiddenCustomerUsersResponse.status, 403);

    const forbiddenAdminUsersResponse = await requestJson('/api/auth/users', {
      cookie: adminCookie,
    });
    assert.equal(forbiddenAdminUsersResponse.status, 403);

    const usersResponse = await requestJson('/api/auth/users', { cookie: ownerCookie });
    assert.equal(usersResponse.status, 200);
    const users = (await usersResponse.json()).users;
    assert.ok(users.some((user) => user.role === 'admin'));
    assert.ok(users.every((user) => user.role === 'admin'));
    assert.ok(users.every((user) => !('password_hash' in user) && !('passwordHash' in user)));

    const createdResponse = await requestJson('/api/auth/users', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        name: 'Admin Tambahan',
        username: 'admin_tambahan',
        email: 'admin-tambahan@example.com',
        phone: '081234567899',
        password: 'password-admin-awal-12',
        role: 'admin',
      },
    });
    assert.equal(createdResponse.status, 201);
    const createdUser = (await createdResponse.json()).user;
    assert.equal(createdUser.role, 'admin');

    const editedResponse = await requestJson(`/api/auth/users/${createdUser.id}`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: {
        name: 'Admin Salman',
        username: 'salman_admin',
        email: 'salman-admin@example.com',
        phone: '081234567898',
      },
    });
    assert.equal(editedResponse.status, 200);
    assert.equal((await editedResponse.json()).user.loginId, 'salman_admin');

    const newAdminLogin = await requestJson('/api/auth/login', {
      method: 'POST',
      body: { loginId: 'salman_admin', password: 'password-admin-awal-12' },
    });
    assert.equal(newAdminLogin.status, 200);
    const newAdminCookie = newAdminLogin.headers.get('set-cookie')?.split(';')[0];
    assert.ok(newAdminCookie);

    const deactivatedResponse = await requestJson(`/api/auth/users/${createdUser.id}/status`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { isActive: false },
    });
    assert.equal(deactivatedResponse.status, 200);
    assert.equal((await requestJson('/api/auth/me', { cookie: newAdminCookie })).status, 401);
    assert.equal(
      (
        await requestJson('/api/auth/login', {
          method: 'POST',
          body: { loginId: 'salman_admin', password: 'password-admin-awal-12' },
        })
      ).status,
      401,
    );

    const reactivatedResponse = await requestJson(`/api/auth/users/${createdUser.id}/status`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { isActive: true },
    });
    assert.equal(reactivatedResponse.status, 200);

    // Password reset endpoint for other accounts is removed
    const removedResetResponse = await requestJson(`/api/auth/users/${createdUser.id}/password`, {
      method: 'POST',
      cookie: adminCookie,
      body: { password: 'password-baru-12345' },
    });
    assert.equal(removedResetResponse.status, 404);

    // Owner can delete admin account
    const deletedResponse = await requestJson(`/api/auth/users/${createdUser.id}`, {
      method: 'DELETE',
      cookie: ownerCookie,
    });
    assert.equal(deletedResponse.status, 200);
    assert.equal(
      (
        await requestJson('/api/auth/login', {
          method: 'POST',
          body: { loginId: 'salman_admin', password: 'password-admin-awal-12' },
        })
      ).status,
      401,
    );

    const profileResponse = await requestJson('/api/auth/profile', {
      method: 'PATCH',
      cookie: customerCookie,
      body: {
        name: 'Pelanggan Uji Diperbarui',
        phone: '081234567893',
        address: 'Alamat uji 123',
      },
    });
    assert.equal(profileResponse.status, 200);
    const updatedProfile = (await profileResponse.json()).user;
    assert.equal(updatedProfile.address, 'Alamat uji 123');
    assert.equal(updatedProfile.displayName, 'Pelanggan Uji Diperbarui');

    const logoutResponse = await fetch(`${origin}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: customerCookie },
    });
    assert.equal(logoutResponse.status, 200);
    const expiredSessionResponse = await fetch(`${origin}/api/auth/me`, {
      headers: { Cookie: customerCookie },
    });
    assert.equal(expiredSessionResponse.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    database.close();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('adds the email column to an existing customer database', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'umi-auth-migration-'));
  const databasePath = join(directory, 'users.sqlite');
  const oldDatabase = new DatabaseSync(databasePath);
  oldDatabase.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_name TEXT NOT NULL,
      login_id TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'owner')),
      phone TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO users (display_name, login_id, password_hash, role, phone)
    VALUES ('Pelanggan Lama', '081200000000', 'existing-hash', 'customer', '081200000000');
  `);
  oldDatabase.close();

  const { database } = await initializeAuthDatabase(databasePath);
  try {
    const columns = database.prepare('PRAGMA table_info(users)').all();
    assert.ok(columns.some((column) => column.name === 'email'));
    assert.equal(
      database.prepare('SELECT display_name FROM users WHERE phone = ?').get('081200000000')
        .display_name,
      'Pelanggan Lama',
    );
  } finally {
    database.close();
    await rm(directory, { recursive: true, force: true });
  }
});
