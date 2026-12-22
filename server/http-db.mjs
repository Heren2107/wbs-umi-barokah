/**
 * ============================================================================
 * server/http-db.mjs — Utilitas Bersama HTTP & Database (SQLite + Neon)
 * ============================================================================
 * Menyediakan helper terpusat agar tidak ada duplikasi kode antar modul server:
 * - Kelas HttpError untuk penanganan error HTTP terstruktur
 * - Helper keamanan token/cookie dan parsing request JSON dengan batas ukuran
 * - Wrapper query database lintas-engine (SQLite sinkron & Neon asinkron)
 */

import { createHash } from 'node:crypto';

// ============================================================================
// 1. Error & Response HTTP
// ============================================================================

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  response.end(JSON.stringify(value));
}

// ============================================================================
// 2. Parsing Request JSON & Cookie
// ============================================================================

export async function readJson(
  request,
  {
    maxBytes = 16 * 1024,
    allowEmpty = false,
    tooLargeMessage = 'Ukuran permintaan terlalu besar.',
  } = {},
) {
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
    if (size > maxBytes) throw new HttpError(413, tooLargeMessage);
    chunks.push(chunk);
  }
  if (allowEmpty && chunks.length === 0) return {};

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

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function cookieValue(request, name) {
  const cookie = request.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : '';
}

// ============================================================================
// 3. Adapter Query Database Lintas Engine (SQLite & PostgreSQL Neon)
// ============================================================================

export function toBoolean(value) {
  return value === true || value === 1;
}

export async function dbGet(database, query, ...parameters) {
  if (typeof database.get === 'function') return database.get(query, ...parameters);
  return database.prepare(query).get(...parameters);
}

export async function dbAll(database, query, ...parameters) {
  if (typeof database.all === 'function') return database.all(query, ...parameters);
  return database.prepare(query).all(...parameters);
}

export async function dbRun(database, query, ...parameters) {
  if (typeof database.run === 'function') return database.run(query, ...parameters);
  return database
    .prepare(query)
    .run(
      ...parameters.map((parameter) =>
        typeof parameter === 'boolean' ? Number(parameter) : parameter,
      ),
    );
}
