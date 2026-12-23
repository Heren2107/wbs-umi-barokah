/**
 * ============================================================================
 * api/auth/index.mjs — Entry Point Vercel Serverless untuk Autentikasi
 * ============================================================================
 * Menerima seluruh permintaan /api/auth/* lewat rewrite di vercel.json (route
 * [...path] di Vercel hanya cocok satu segmen) dan
 * meneruskannya ke handler autentikasi berbasis Neon PostgreSQL.
 */

import handleNeonAuthRequest from '../../server/auth-neon.mjs';

export default handleNeonAuthRequest;
