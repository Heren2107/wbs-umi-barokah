import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createAuthHandler } from './auth.mjs';
import { initializeAuthDatabase } from './auth-sqlite.mjs';
import { createStoreHandler } from './store-api.mjs';

async function startStoreServer() {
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

  const close = async () => {
    await new Promise((resolve) => server.close(resolve));
    authContext.database.close();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };

  return { origin, requestJson, close };
}

test('store API persists catalog, cart, orders, stock history, payments, and audit logs', async () => {
  const { requestJson, close } = await startStoreServer();
  try {
    // Public bootstrap returns seeded categories, products, and settings
    const bootstrap = await requestJson('/api/store/bootstrap');
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.json.categories.length >= 5);
    assert.ok(bootstrap.json.products.length >= 6);
    assert.equal(bootstrap.json.orders.length, 0);
    assert.equal(bootstrap.json.userId, null);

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
        password: 'password-budi-aman-1',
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

    // Bootstrap names the session's account so a stale tab can notice an account switch
    const adminBootstrap = await requestJson('/api/store/bootstrap', { cookie: adminCookie });
    assert.equal(adminBootstrap.json.userId, adminLogin.json.user.id);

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
      body: { merchantName: 'UMMI BAROKAH SHOP', adminPhone: '081122334455' },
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
    await close();
  }
});

// ============================================================================
// Gambar bukti: daftar pesanan hanya memuat URL, isi gambar lewat endpoint GET
// ============================================================================

const pngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const paymentImage = Buffer.from(pngBase64, 'base64');
const receiptImage = Buffer.from('isi foto penerimaan');
const paymentDataUrl = `data:image/png;base64,${pngBase64}`;
const receiptDataUrl = `data:image/jpg;base64,${receiptImage.toString('base64')}`;

async function setupOrders() {
  const store = await startStoreServer();
  const { requestJson } = store;
  const cookieFrom = (result) => result.headers.get('set-cookie')?.split(';')[0];

  const register = async (username, phone) =>
    cookieFrom(
      await requestJson('/api/auth/register', {
        method: 'POST',
        body: {
          name: `Pelanggan ${username}`,
          username,
          email: `${username}@example.com`,
          phone,
          password: 'password-pelanggan-aman-1',
        },
      }),
    );
  const login = async (loginId, password) =>
    cookieFrom(
      await requestJson('/api/auth/login', { method: 'POST', body: { loginId, password } }),
    );

  const cookies = {
    buyer: await register('budi_bukti', '081234567890'),
    stranger: await register('sari_bukti', '081234567891'),
    admin: await login('store-admin', 'store-admin-password-12'),
    owner: await login('store-owner', 'store-owner-password-12'),
  };
  for (const [name, cookie] of Object.entries(cookies)) assert.ok(cookie, name);

  const created = await requestJson('/api/store/orders', {
    method: 'POST',
    cookie: cookies.buyer,
    body: {
      customer: 'Budi Pelanggan',
      phone: '089900001111', // sengaja berbeda dari nomor profil pembeli
      service: 'Ambil di toko',
      payment: 'QRIS',
      items: [{ productId: 'beras-5kg', quantity: 1 }],
    },
  });
  assert.equal(created.status, 201);
  const orderId = created.json.order.id;
  const base = `/api/store/orders/${orderId}`;

  const post = async (action, cookie, body) => {
    const result = await requestJson(`${base}/${action}`, { method: 'POST', cookie, body });
    assert.equal(result.status, 200, `${action}: ${JSON.stringify(result.json)}`);
    return result.json.orders.find((order) => order.id === orderId);
  };
  const getImage = async (path, cookie) => {
    const response = await fetch(`${store.origin}${path}`, {
      headers: cookie ? { Cookie: cookie } : {},
    });
    return {
      status: response.status,
      headers: response.headers,
      body: Buffer.from(await response.arrayBuffer()),
    };
  };
  return { ...store, cookies, created: created.json.order, orderId, base, post, getImage };
}

test('order lists carry proof image URLs instead of image data', async () => {
  const { requestJson, close, cookies, created, orderId, base, post } = await setupOrders();
  try {
    assert.equal(created.paymentProof, undefined);
    assert.equal(created.proofPhoto, undefined);

    const responses = [
      await post('payment-proof', cookies.buyer, { proofUrl: paymentDataUrl }),
      await post('advance', cookies.admin),
      await post('advance', cookies.admin),
      await post('receive', cookies.buyer, { proofPhoto: receiptDataUrl }),
    ];
    for (const role of ['buyer', 'admin', 'owner']) {
      const bootstrap = await requestJson('/api/store/bootstrap', { cookie: cookies[role] });
      responses.push(bootstrap.json.orders.find((order) => order.id === orderId));
      assert.ok(responses.at(-1).proofPhoto.startsWith(`${base}/receipt-photo`), role);
    }
    for (const order of responses) {
      assert.ok(order.paymentProof.startsWith(`${base}/payment-proof`));
      assert.doesNotMatch(JSON.stringify(order), /data:image|base64/);
    }
  } finally {
    await close();
  }
});

test('proof image endpoints serve the stored image to the buyer, admin, and owner only', async () => {
  const { close, cookies, base, post, getImage } = await setupOrders();
  try {
    await post('payment-proof', cookies.buyer, { proofUrl: paymentDataUrl });
    await post('advance', cookies.admin);
    await post('advance', cookies.admin);
    const order = await post('receive', cookies.buyer, { proofPhoto: receiptDataUrl });

    const images = [
      [order.paymentProof, 'image/png', paymentImage],
      [order.proofPhoto, 'image/jpeg', receiptImage],
    ];
    for (const [path, contentType, content] of images) {
      for (const role of ['buyer', 'admin', 'owner']) {
        const image = await getImage(path, cookies[role]);
        assert.equal(image.status, 200, `${role} ${path}`);
        assert.equal(image.headers.get('content-type'), contentType);
        assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
        assert.match(image.headers.get('cache-control'), /no-store/);
        assert.deepEqual(image.body, content);
      }
      const denied = await getImage(path, cookies.stranger);
      assert.equal(denied.status, 403);
      assert.match(denied.headers.get('content-type'), /application\/json/);
      assert.equal((await getImage(path)).status, 401);
    }
    const missingOrder = base.replace(/[^/]+$/, 'UB-TIDAKADA');
    assert.equal((await getImage(`${missingOrder}/payment-proof`, cookies.admin)).status, 404);
  } finally {
    await close();
  }
});

test('a rejected payment proof disappears and its replacement gets a new URL', async () => {
  const { close, cookies, base, post, getImage } = await setupOrders();
  try {
    assert.equal((await getImage(`${base}/payment-proof`, cookies.buyer)).status, 404);
    assert.equal((await getImage(`${base}/receipt-photo`, cookies.buyer)).status, 404);

    const first = await post('payment-proof', cookies.buyer, { proofUrl: paymentDataUrl });
    const rejected = await post('reject-payment', cookies.admin, { reason: 'Tidak terbaca' });
    assert.equal(rejected.paymentProof, undefined);
    assert.equal((await getImage(first.paymentProof, cookies.buyer)).status, 404);

    const second = await post('payment-proof', cookies.buyer, { proofUrl: receiptDataUrl });
    assert.notEqual(second.paymentProof, first.paymentProof);
    assert.deepEqual((await getImage(second.paymentProof, cookies.admin)).body, receiptImage);
  } finally {
    await close();
  }
});

// ============================================================================
// Foto produk: katalog hanya memuat URL, isi foto lewat endpoint publik
// ============================================================================

test('catalog carries product photo URLs and edits keep the stored photo', async () => {
  const { requestJson, close, cookies, getImage } = await setupOrders();
  const productNamed = (result, name) => result.json.products.find((item) => item.name === name);
  try {
    const input = { category: 'Sembako', price: 5000, stock: 3, description: 'Produk untuk uji.' };
    const created = await requestJson('/api/store/products', {
      method: 'POST',
      cookie: cookies.admin,
      body: { ...input, name: 'Produk berfoto', image: paymentDataUrl },
    });
    assert.equal(created.status, 201);
    const product = productNamed(created, 'Produk berfoto');
    const patch = (body) =>
      requestJson(`/api/store/products/${product.id}`, {
        method: 'PATCH',
        cookie: cookies.admin,
        body,
      });

    const guest = await requestJson('/api/store/bootstrap');
    for (const result of [created, guest]) {
      assert.doesNotMatch(JSON.stringify(result.json), /data:image|base64/);
    }
    assert.equal(productNamed(guest, 'Produk berfoto').image, product.image);
    const photo = await getImage(product.image);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/png');
    assert.match(photo.headers.get('cache-control'), /public.*immutable/);
    assert.deepEqual(photo.body, paymentImage);

    // Form edit mengirim balik URL dari daftar: foto tersimpan tidak boleh tertimpa
    const renamed = await patch({ name: 'Produk ganti nama', image: product.image });
    assert.equal(renamed.status, 200);
    const kept = productNamed(renamed, 'Produk ganti nama');
    assert.deepEqual((await getImage(kept.image)).body, paymentImage);

    const replaced = productNamed(await patch({ image: receiptDataUrl }), 'Produk ganti nama');
    assert.notEqual(replaced.image, kept.image);
    assert.deepEqual((await getImage(replaced.image)).body, receiptImage);

    const externalUrl = 'https://example.com/foto.jpg?w=700';
    const external = productNamed(await patch({ image: externalUrl }), 'Produk ganti nama');
    assert.equal(external.image, externalUrl);
    assert.equal((await getImage(`/api/store/products/${product.id}/image`)).status, 404);
    assert.equal((await getImage('/api/store/products/tidak-ada/image')).status, 404);
  } finally {
    await close();
  }
});

// ============================================================================
// Batas kolom PostgreSQL (SQLite tidak menegakkannya): 400 tanpa mengubah data
// ============================================================================

const maxInteger = 2147483647;

// Riwayat, stok, dan pesanan sebelum/sesudah permintaan yang harus ditolak
async function assertRejectedUnchanged({ requestJson, cookies }, path, options) {
  const snapshot = async () => {
    const { json } = await requestJson('/api/store/bootstrap', { cookie: cookies.admin });
    return json;
  };
  const before = await snapshot();
  const result = await requestJson(path, { method: 'POST', ...options });
  assert.equal(result.status, 400, `${path}: ${JSON.stringify(result.json)}`);
  assert.ok(result.json.error);
  assert.deepEqual(await snapshot(), before);
}

test('payment rejection and cancellation reasons that are too long change nothing', async () => {
  const store = await setupOrders();
  const { close, cookies, base, post } = store;
  try {
    await post('payment-proof', cookies.buyer, { proofUrl: paymentDataUrl });
    await assertRejectedUnchanged(store, `${base}/reject-payment`, {
      cookie: cookies.admin,
      body: { reason: 'x'.repeat(236) },
    });
    const rejected = await post('reject-payment', cookies.admin, { reason: 'x'.repeat(235) });
    assert.equal(rejected.statusHistory.at(-1).reason.length, 255);

    for (const cookie of [cookies.admin, cookies.buyer]) {
      await assertRejectedUnchanged(store, `${base}/cancel`, {
        cookie,
        body: { reason: 'x'.repeat(256) },
      });
    }
    const cancelled = await post('cancel', cookies.admin, { reason: 'x'.repeat(255) });
    assert.equal(cancelled.status, 'Dibatalkan');
  } finally {
    await close();
  }
});

test('checkout rejects an address or total beyond the database limits', async () => {
  const store = await setupOrders();
  const { requestJson, close, cookies } = store;
  try {
    const order = {
      customer: 'Budi Pelanggan',
      phone: '081234567890',
      service: 'Diantar manual',
      address: 'x'.repeat(500),
      payment: 'Tunai',
      items: [{ productId: 'beras-5kg', quantity: 1 }],
    };
    const cookie = cookies.buyer;
    await assertRejectedUnchanged(store, '/api/store/orders', {
      cookie,
      body: { ...order, address: 'x'.repeat(501) },
    });
    const accepted = await requestJson('/api/store/orders', {
      method: 'POST',
      cookie,
      body: order,
    });
    assert.equal(accepted.status, 201);

    const priced = await requestJson('/api/store/products/beras-5kg', {
      method: 'PATCH',
      cookie: cookies.admin,
      body: { price: maxInteger },
    });
    assert.equal(priced.status, 200);
    await assertRejectedUnchanged(store, '/api/store/orders', {
      cookie,
      body: { ...order, items: [{ productId: 'beras-5kg', quantity: 2 }] },
    });
  } finally {
    await close();
  }
});

test('product price and stock beyond the database limits change nothing', async () => {
  const store = await setupOrders();
  const { requestJson, close, cookies, post } = store;
  try {
    const cookie = cookies.admin;
    const product = {
      name: 'Produk uji',
      category: 'Kategori baru',
      price: 1000,
      stock: 1,
      description: 'Produk untuk uji.',
    };
    for (const invalid of [
      { price: maxInteger + 1 },
      { stock: maxInteger + 1 },
      { category: 'x'.repeat(61) },
    ]) {
      await assertRejectedUnchanged(store, '/api/store/products', {
        cookie,
        body: { ...product, ...invalid },
      });
    }
    await assertRejectedUnchanged(store, '/api/store/products/beras-5kg', {
      method: 'PATCH',
      cookie,
      body: { price: maxInteger + 1 },
    });
    const stockPath = '/api/store/products/beras-5kg/stock';
    for (const body of [
      { mode: 'set', quantity: maxInteger + 1, note: 'uji' },
      { mode: 'add', quantity: maxInteger, note: 'uji' },
      { delta: maxInteger },
    ]) {
      await assertRejectedUnchanged(store, stockPath, { cookie, body });
    }

    // Stok penuh tidak boleh menggagalkan pengembalian stok saat pesanan dibatalkan
    const filled = await requestJson(stockPath, {
      method: 'POST',
      cookie,
      body: { mode: 'set', quantity: maxInteger, note: 'uji' },
    });
    assert.equal(filled.status, 200);
    assert.equal((await post('cancel', cookie, { reason: 'uji' })).status, 'Dibatalkan');
    const after = await requestJson('/api/store/bootstrap');
    assert.equal(after.json.products.find((item) => item.id === 'beras-5kg').stock, maxInteger);

    const longNote = await requestJson(stockPath, {
      method: 'POST',
      cookie,
      body: { delta: -1, note: 'x'.repeat(300) },
    });
    assert.equal(longNote.json.stockHistories[0].note.length, 255);
  } finally {
    await close();
  }
});

test('payment proofs can only be rejected while they await verification', async () => {
  const store = await setupOrders();
  const { close, cookies, base, post } = store;
  const rejectIsRefused = () =>
    assertRejectedUnchanged(store, `${base}/reject-payment`, {
      cookie: cookies.admin,
      body: { reason: 'Tidak terbaca' },
    });
  try {
    await rejectIsRefused(); // belum ada bukti
    await post('payment-proof', cookies.buyer, { proofUrl: paymentDataUrl });
    await post('advance', cookies.admin);
    await rejectIsRefused(); // Diproses
    await post('advance', cookies.admin);
    await post('receive', cookies.buyer, { proofPhoto: receiptDataUrl });
    await rejectIsRefused(); // Selesai
  } finally {
    await close();
  }
});

test('checkout adds up repeated products before checking and reducing stock', async () => {
  const { requestJson, close, cookies } = await setupOrders();
  try {
    const stockOf = (result) => result.json.products.find((item) => item.id === 'beras-5kg').stock;
    const before = await requestJson('/api/store/bootstrap', { cookie: cookies.buyer });
    const stock = stockOf(before);
    const checkout = (...quantities) =>
      requestJson('/api/store/orders', {
        method: 'POST',
        cookie: cookies.buyer,
        body: {
          customer: 'Budi Pelanggan',
          phone: '081234567890',
          service: 'Ambil di toko',
          payment: 'Tunai',
          items: quantities.map((quantity) => ({ productId: 'beras-5kg', quantity })),
        },
      });

    assert.equal((await checkout(stock, 1)).status, 409);
    const unchanged = await requestJson('/api/store/bootstrap', { cookie: cookies.buyer });
    assert.deepEqual(unchanged.json, before.json);

    const accepted = await checkout(2, 1);
    assert.equal(accepted.status, 201);
    assert.deepEqual(
      accepted.json.order.items.map((item) => item.quantity),
      [3],
    );
    assert.equal(stockOf(accepted), stock - 3);
  } finally {
    await close();
  }
});
