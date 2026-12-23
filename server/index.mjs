/**
 * ============================================================================
 * server/index.mjs — Server HTTP Produksi Mandiri (Lokal / VPS)
 * ============================================================================
 * Menjalankan aplikasi hasil build (dist/) bersama endpoint API (/api/auth/*
 * dan /api/store/*) dengan penyimpanan SQLite melalui perintah `npm start`.
 */

import { createServer } from 'node:http';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthHandler } from './auth.mjs';
import { initializeAuthDatabase } from './auth-sqlite.mjs';
import { createStoreHandler } from './store-api.mjs';

// ============================================================================
// 1. Inisialisasi Konfigurasi, Database SQLite, & Handler API
// ============================================================================

process.env.NODE_ENV ??= 'production';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distRoot = resolve(root, 'dist');
const databasePath = resolve(process.env.DB_PATH ?? 'data/umi-barokah.sqlite');

await mkdir(dirname(databasePath), { recursive: true });
const authContext = await initializeAuthDatabase(databasePath);
const authHandler = createAuthHandler(authContext);
const storeHandler = createStoreHandler({ database: authContext.database });

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

// ============================================================================
// 2. HTTP Server (Routing API & Penyajian File Statis SPA)
// ============================================================================

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;

  // Rute API Data Toko & Autentikasi
  if (pathname.startsWith('/api/store/')) {
    await storeHandler(request, response);
    return;
  }
  if (pathname.startsWith('/api/')) {
    await authHandler(request, response);
    return;
  }

  // Penyajian File Statis Frontend (hanya GET / HEAD)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  try {
    const decodedPath = decodeURIComponent(pathname);
    const requestedPath = resolve(distRoot, `.${decodedPath}`);

    // Cegah path traversal di luar folder dist/
    if (requestedPath !== distRoot && !requestedPath.startsWith(`${distRoot}${sep}`)) {
      response.writeHead(400).end('Permintaan tidak valid.');
      return;
    }

    let filePath = requestedPath;
    try {
      if (!(await stat(filePath)).isFile()) filePath = resolve(distRoot, 'index.html');
    } catch {
      filePath = resolve(distRoot, 'index.html');
    }

    const content = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(filePath)] ?? 'application/octet-stream',
      'Cache-Control':
        extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    console.error('Static server error:', error);
    response.writeHead(500).end('Gagal memuat aplikasi.');
  }
});

// ============================================================================
// 3. Jalankan Listener Port
// ============================================================================

server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0', () => {
  console.log(`Ummi Barokah server berjalan di port ${process.env.PORT ?? 3000}`);
});
