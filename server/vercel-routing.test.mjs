import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const { rewrites } = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));

function destinationFor(path) {
  return rewrites.find(({ source }) => new RegExp(`^${source}$`).test(path))?.destination;
}

test('Vercel routes nested API paths to an existing function', () => {
  const expected = {
    '/api/store/bootstrap': '/api/store',
    '/api/store/products/gula-1kg': '/api/store',
    '/api/store/products/gula-1kg/stock': '/api/store',
    '/api/store/orders/UB-123456/payment-proof': '/api/store',
    '/api/auth/me': '/api/auth',
    '/api/auth/users/7/status': '/api/auth',
    '/pesanan': '/index.html',
  };
  for (const [path, destination] of Object.entries(expected)) {
    assert.equal(destinationFor(path), destination, path);
  }
  for (const name of ['store', 'auth']) {
    assert.ok(existsSync(new URL(`api/${name}/index.mjs`, root)), `api/${name}/index.mjs`);
  }
});
