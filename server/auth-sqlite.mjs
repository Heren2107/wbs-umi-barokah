/**
 * ============================================================================
 * server/auth-sqlite.mjs — Adapter Inisialisasi Database SQLite (Lokal)
 * ============================================================================
 * Menginisialisasi file SQLite (node:sqlite), membuat tabel autentikasi & toko,
 * menjalankan migrasi kolom lama, seeding data awal, dan provisioning staf.
 */

import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.mjs';
import { seedStoreData, sqliteStoreSchemaSql } from './db-schema.mjs';

export async function initializeAuthDatabase(databasePath) {
  // 1. Buka database dan buat tabel users + sessions
  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      display_name TEXT NOT NULL,
      login_id TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'admin', 'owner')),
      phone TEXT UNIQUE,
      email TEXT COLLATE NOCASE,
      address TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
  `);
  // 2. Migrasi kolom tambahan untuk kompatibilitas database versi lama
  const userColumns = database.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((column) => column.name === 'email')) {
    database.exec('ALTER TABLE users ADD COLUMN email TEXT');
  }
  if (!userColumns.some((column) => column.name === 'address')) {
    database.exec("ALTER TABLE users ADD COLUMN address TEXT NOT NULL DEFAULT ''");
  }
  if (!userColumns.some((column) => column.name === 'is_active')) {
    database.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1');
  }
  database.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email COLLATE NOCASE)',
  );
  // 3. Buat 11 tabel operasional toko & isi data awal (seed)
  database.exec(sqliteStoreSchemaSql);
  await seedStoreData(database);

  // 4. Provision akun Admin & Owner dari variabel lingkungan (.env)
  const configuredStaff = [
    {
      role: 'admin',
      username: process.env.ADMIN_USERNAME?.trim(),
      password: process.env.ADMIN_PASSWORD,
    },
    {
      role: 'owner',
      username: process.env.OWNER_USERNAME?.trim(),
      password: process.env.OWNER_PASSWORD,
    },
  ];

  for (const staff of configuredStaff) {
    const hasUsername = Boolean(staff.username);
    const hasPassword = Boolean(staff.password);
    if (hasUsername !== hasPassword) {
      database.close();
      throw new Error(`Atur username dan password ${staff.role} bersama-sama di file .env.`);
    }
    if (!hasUsername) {
      if (!database.prepare('SELECT id FROM users WHERE role = ?').get(staff.role)) {
        console.warn(`Akun ${staff.role} belum tersedia. Atur kredensialnya di file .env.`);
      }
      continue;
    }
    if (staff.password.length < 12) {
      database.close();
      throw new Error(`Password ${staff.role} harus memiliki minimal 12 karakter.`);
    }

    const existing = database
      .prepare(
        'SELECT id, role FROM users WHERE login_id = ? OR email = ? COLLATE NOCASE OR phone = ?',
      )
      .get(staff.username, staff.username, staff.username);
    if (existing && existing.role !== staff.role) {
      database.close();
      throw new Error(`Username ${staff.username} sudah digunakan untuk role lain.`);
    }
    const passwordHash = await hashPassword(staff.password);
    if (existing) {
      database
        .prepare(
          'UPDATE users SET display_name = ?, password_hash = ?, phone = NULL, is_active = 1 WHERE id = ?',
        )
        .run(staff.role === 'admin' ? 'Admin Toko' : 'Owner Toko', passwordHash, existing.id);
    } else {
      database
        .prepare(
          'INSERT INTO users (display_name, login_id, password_hash, role) VALUES (?, ?, ?, ?)',
        )
        .run(
          staff.role === 'admin' ? 'Admin Toko' : 'Owner Toko',
          staff.username,
          passwordHash,
          staff.role,
        );
    }
  }

  const dummyPasswordHash = await hashPassword(randomBytes(32).toString('hex'));
  return { database, dummyPasswordHash };
}
