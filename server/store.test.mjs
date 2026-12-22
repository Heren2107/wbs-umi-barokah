import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAuthHandler } from './auth.mjs';
import { initializeAuthDatabase } from './auth-sqlite.mjs';
import { createStoreHandler } from './store-api.mjs';

test('store API persists catalog, cart, orders, stock history, payments, and audit logs', async () => {
  const originalEnvironment = {
    ADMIN_USERNAME: process.env.ADMIN_USERNAME,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    OWNER_USERNAME: process.env.OWNER_USERNAME,
    OWNER_PASSWORD: process.env.OWNER_PASSWORD,
  };
  process.env.ADMIN_USERNAME = 'store-admin';
  process.env.ADMIN_PASSWORD = 'store-admin-password-12';
  process.env.OWNER_USERNAME = 'store-owner';
  process.env.OWNER_PASSWORD = 'store-owner-password-12';

  const authContext = await initializeAuthDatabase(':memory:');
  const authHandler = createAuthHandler(authContext);
  const storeHandler = createStoreHandler({ database: authContext.database });

  const server = createServer((request, response) => {
    if (request.url?.startsWith('/api/store/')) {
      void storeHandler(request, response);
      return;
    }
    void authHandler(request, response);
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const origin = `http://127.0.0.1:${address.port}`;

    const requestJson = async (path, { method = 'GET', body, cookie } = {}) => {
      const response = await fetch(`${origin}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const json = await response.json();
      return { status: response.status, headers: response.headers, json };
    };

    // Public bootstrap returns seeded categories, products, and settings
    const bootstrap = await requestJson('/api/store/bootstrap');
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.json.categories.length >= 5);
    assert.ok(bootstrap.json.products.length >= 6);
    assert.equal(bootstrap.json.orders.length, 0);

    const rice = bootstrap.json.products.find((item) => item.id === 'beras-5kg');
    assert.ok(rice);
    const initialStock = rice.stock;

    // Register customer
    const register = await requestJson('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Budi Pelanggan',
        username: 'budi_store',
        email: 'budi@example.com',
        phone: '081234567890',
        password: 'password-budi-aman',
      },
    });
    assert.equal(register.status, 201);
    const customerCookie = register.headers.get('set-cookie')?.split(';')[0];
    assert.ok(customerCookie);

    // Login admin
    const adminLogin = await requestJson('/api/auth/login', {
      method: 'POST',
      body: { loginId: 'store-admin', password: 'store-admin-password-12' },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = adminLogin.headers.get('set-cookie')?.split(';')[0];
    assert.ok(adminCookie);

    // Sync customer cart to DB
    const cartPut = await requestJson('/api/store/cart', {
      method: 'PUT',
      cookie: customerCookie,
      body: { cart: { 'beras-5kg': 2 } },
    });
    assert.equal(cartPut.status, 200);
    assert.equal(cartPut.json.cart['beras-5kg'], 2);

    // Place QRIS order -> deducts stock & clears cart
    const orderCreate = await requestJson('/api/store/orders', {
      method: 'POST',
      cookie: customerCookie,
      body: {
        customer: 'Budi Pelanggan',
        phone: '081234567890',
        service: 'Ambil di toko',
        payment: 'QRIS',
        items: [{ productId: 'beras-5kg', quantity: 2 }],
      },
    });
    assert.equal(orderCreate.status, 201);
    const orderId = orderCreate.json.order.id;
    assert.equal(orderCreate.json.order.status, 'Menunggu pembayaran');
    assert.equal(
      orderCreate.json.products.find((item) => item.id === 'beras-5kg').stock,
      initialStock - 2,
    );

    // Upload QRIS proof
    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const proofUpload = await requestJson(`/api/store/orders/${orderId}/payment-proof`, {
      method: 'POST',
      cookie: customerCookie,
      body: { proofUrl: samplePng },
    });
    assert.equal(proofUpload.status, 200);
    assert.equal(
      proofUpload.json.orders.find((item) => item.id === orderId).status,
      'Menunggu konfirmasi',
    );

    // Admin sees order and verifies payment -> Diproses
    const advance1 = await requestJson(`/api/store/orders/${orderId}/advance`, {
      method: 'POST',
      cookie: adminCookie,
    });
    assert.equal(advance1.status, 200);
    const afterVerify = advance1.json.orders.find((item) => item.id === orderId);
    assert.equal(afterVerify.status, 'Diproses');
    assert.equal(afterVerify.paymentStatus, 'Lunas');

    // Stock history & audit logs recorded
    const stockHistories = await requestJson('/api/store/stock-histories', { cookie: adminCookie });
    assert.equal(stockHistories.status, 200);
    assert.ok(stockHistories.json.histories.some((item) => item.orderId === orderId));

    const auditLogs = await requestJson('/api/store/audit-logs', { cookie: adminCookie });
    assert.equal(auditLogs.status, 200);
    assert.ok(auditLogs.json.logs.some((item) => item.action === 'payment_approved'));

    // Customer cannot access admin endpoints
    const forbiddenAudit = await requestJson('/api/store/audit-logs', { cookie: customerCookie });
    assert.equal(forbiddenAudit.status, 403);

    // Admin cancels order -> restores stock
    const cancelRes = await requestJson(`/api/store/orders/${orderId}/cancel`, {
      method: 'POST',
      cookie: adminCookie,
      body: { reason: 'Stok rusak saat dicek.' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.orders.find((item) => item.id === orderId).status, 'Dibatalkan');
    assert.equal(
      cancelRes.json.products.find((item) => item.id === 'beras-5kg').stock,
      initialStock,
    );

    // Admin updates store settings
    const settingsUpdate = await requestJson('/api/store/settings', {
      method: 'PUT',
      cookie: adminCookie,
      body: { merchantName: 'UMI BAROKAH SHOP', adminPhone: '081122334455' },
    });
    assert.equal(settingsUpdate.status, 200);
    assert.equal(settingsUpdate.json.settings.adminPhone, '081122334455');

    // Admin creates, updates, and deletes category
    const catCreate = await requestJson('/api/store/categories', {
      method: 'POST',
      cookie: adminCookie,
      body: { name: 'Snack Harian', description: 'Makanan ringan' },
    });
    assert.equal(catCreate.status, 201);
    const snackCat = catCreate.json.categories.find((c) => c.name === 'Snack Harian');
    assert.ok(snackCat);

    const catUpdate = await requestJson(`/api/store/categories/${snackCat.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'Camilan Harian', description: 'Aneka camilan' },
    });
    assert.equal(catUpdate.status, 200);
    assert.ok(catUpdate.json.categories.some((c) => c.name === 'Camilan Harian'));

    const catDelete = await requestJson(`/api/store/categories/${snackCat.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(catDelete.status, 200);

    // Admin adjusts stock with structured mode + note and edits product
    const stockAdjust = await requestJson('/api/store/products/beras-5kg/stock', {
      method: 'POST',
      cookie: adminCookie,
      body: { mode: 'add', quantity: 5, note: 'Restock mingguan' },
    });
    assert.equal(stockAdjust.status, 200);
    assert.equal(
      stockAdjust.json.products.find((item) => item.id === 'beras-5kg').stock,
      initialStock + 5,
    );
    assert.ok(stockAdjust.json.stockHistories.some((h) => h.note === 'Restock mingguan'));

    const productUpdate = await requestJson('/api/store/products/beras-5kg', {
      method: 'PATCH',
      cookie: adminCookie,
      body: { name: 'Beras pulen premium', price: 75000, unit: '5 kg' },
    });
    assert.equal(productUpdate.status, 200);
    assert.equal(productUpdate.json.products.find((item) => item.id === 'beras-5kg').price, 75000);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    authContext.database.close();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
