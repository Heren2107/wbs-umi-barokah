/**
 * ============================================================================
 * api/store/index.mjs — Entry Point Vercel Serverless untuk Data Toko
 * ============================================================================
 * Menerima seluruh permintaan /api/store/* lewat rewrite di vercel.json (route
 * [...path] di Vercel hanya cocok satu segmen), menggunakan koneksi
 * Neon PostgreSQL bersama (getNeonRuntime), dan meneruskannya ke store-api.
 */

import { getNeonRuntime } from '../../server/auth-neon.mjs';
import { createStoreHandler } from '../../server/store-api.mjs';

let storeHandlerPromise;

export default async function handleNeonStoreRequest(request, response) {
  try {
    if (!storeHandlerPromise) {
      storeHandlerPromise = getNeonRuntime().then((runtime) =>
        createStoreHandler({ database: runtime.database }),
      );
    }
    const handler = await storeHandlerPromise;
    await handler(request, response);
  } catch (error) {
    storeHandlerPromise = undefined;
    console.error('Store database initialization failed:', error);
    response.writeHead(503, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify({ error: 'Layanan data toko belum dikonfigurasi.' }));
  }
}
