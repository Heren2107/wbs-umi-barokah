/**
 * ============================================================================
 * api/auth/[...path].mjs — Entry Point Vercel Serverless untuk Autentikasi
 * ============================================================================
 * Menangkap seluruh permintaan /api/auth/* di lingkungan produksi Vercel dan
 * meneruskannya ke handler autentikasi berbasis Neon PostgreSQL.
 */

import handleNeonAuthRequest from '../../server/auth-neon.mjs';

export default handleNeonAuthRequest;
