/**
 * ============================================================================
 * src/routes.ts — Daftar URL Halaman & Hak Akses per Peran
 * ============================================================================
 * Satu-satunya tempat untuk menambah halaman, mengganti URL, atau mengatur
 * siapa yang boleh membukanya. Pemeriksaan data tetap dilakukan server.
 */

import { matchRoutes } from 'react-router';

export type UserRole = 'customer' | 'admin' | 'owner';
type Visitor = UserRole | 'guest';

export type Page =
  | 'shop'
  | 'product-detail'
  | 'login'
  | 'register'
  | 'cart'
  | 'checkout'
  | 'tracking'
  | 'order-detail'
  | 'history'
  | 'profile'
  | 'admin'
  | 'admin-products'
  | 'admin-orders'
  | 'admin-order-detail'
  | 'accounts'
  | 'owner'
  | 'owner-reports'
  | 'not-found';

const pages: Record<Page, { path: string; access: Visitor[] }> = {
  shop: { path: '/', access: ['guest', 'customer'] },
  'product-detail': { path: '/produk/:id', access: ['guest', 'customer'] },
  login: { path: '/login', access: ['guest'] },
  register: { path: '/register', access: ['guest'] },
  cart: { path: '/keranjang', access: ['customer'] },
  checkout: { path: '/checkout', access: ['customer'] },
  tracking: { path: '/pesanan', access: ['customer'] },
  'order-detail': { path: '/pesanan/:id', access: ['customer'] },
  history: { path: '/riwayat', access: ['customer'] },
  profile: { path: '/profil', access: ['customer', 'owner'] },
  admin: { path: '/admin', access: ['admin'] },
  'admin-products': { path: '/admin/produk', access: ['admin'] },
  'admin-orders': { path: '/admin/pesanan', access: ['admin'] },
  'admin-order-detail': { path: '/admin/pesanan/:id', access: ['admin'] },
  accounts: { path: '/owner/admin', access: ['owner'] },
  owner: { path: '/owner', access: ['owner'] },
  'owner-reports': { path: '/laporan', access: ['owner', 'admin'] },
  'not-found': { path: '*', access: ['guest', 'customer', 'admin', 'owner'] },
};

const routeObjects = Object.entries(pages).map(([id, { path }]) => ({ id, path }));

/** Mencari halaman yang cocok dengan sebuah URL, beserta `:id` bila ada. */
export function matchPage(pathname: string): { page: Page; id: string } {
  const match = matchRoutes(routeObjects, pathname)?.at(-1);
  return { page: (match?.route.id ?? 'not-found') as Page, id: match?.params.id ?? '' };
}

export function pagePath(page: Page, id = ''): string {
  return pages[page].path.replace(':id', encodeURIComponent(id));
}

export function canAccessPage(visitor: Visitor, page: Page): boolean {
  return pages[page].access.includes(visitor);
}

export function getHomePage(visitor: Visitor): Page {
  return visitor === 'admin' ? 'admin' : visitor === 'owner' ? 'owner' : 'shop';
}
