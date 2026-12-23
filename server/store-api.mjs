/**
 * ============================================================================
 * server/store-api.mjs — Handler REST API Operasional Toko (/api/store/*)
 * ============================================================================
 * Mengelola seluruh data bisnis secara persisten (SQLite lokal & Neon cloud):
 * - Katalog, kategori, produk, penyesuaian stok, & riwayat stok
 * - Keranjang belanja pelanggan & checkout (dengan reservasi stok atomik)
 * - Pembayaran QRIS/Tunai, verifikasi/penolakan bukti, auto-batal 24 jam
 * - Pengaturan toko (QRIS, WA admin, nama merchant) & audit log aktivitas
 */

import { randomBytes } from 'node:crypto';
import {
  HttpError,
  cookieValue,
  dbAll,
  dbGet,
  dbRun,
  hashToken,
  readJson,
  sendJson,
  toBoolean,
} from './http-db.mjs';

// ============================================================================
// 1. Konstanta & Utilitas Validasi Data Toko
// ============================================================================

const maxJsonBytes = 4 * 1024 * 1024;
const maxImageDataUrlBytes = 3 * 1024 * 1024;
// Batas kolom PostgreSQL di db-schema.mjs. SQLite lokal tidak menegakkannya, jadi harus
// diperiksa di sini sebelum tulisan pertama agar data tidak berubah setengah jalan.
const maxInteger = 2147483647;
const maxAddressLength = 500;
const maxReasonLength = 255;
const rejectionPrefix = 'Pembayaran ditolak: ';
const maxRejectionReasonLength = maxReasonLength - rejectionPrefix.length;
export const paymentDeadlineMs = 24 * 60 * 60 * 1000;

function parseStoreJson(request) {
  return readJson(request, {
    maxBytes: maxJsonBytes,
    allowEmpty: true,
    tooLargeMessage: 'Ukuran data terlalu besar (maksimal 2 MB gambar).',
  });
}

function toIsoString(value) {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text)) {
    return `${text.replace(' ', 'T')}Z`;
  }
  return text;
}

function validateImageDataUrl(value, label = 'Gambar') {
  const url = String(value ?? '');
  if (!url) return '';
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)) {
    throw new HttpError(400, `${label} harus berformat JPG atau PNG.`);
  }
  if (Buffer.byteLength(url, 'utf8') > maxImageDataUrlBytes) {
    throw new HttpError(400, `Ukuran ${label.toLowerCase()} maksimal 2 MB.`);
  }
  return url;
}

function requireMaxInteger(value, label) {
  if (value > maxInteger) {
    throw new HttpError(400, `${label} maksimal ${maxInteger.toLocaleString('id-ID')}.`);
  }
}

function productImagePath(productId) {
  return `/api/store/products/${encodeURIComponent(productId)}/image`;
}

function sendImageDataUrl(response, dataUrl, cacheControl) {
  const [, subtype, content] = /^data:image\/([a-z]+);base64,(.*)$/is.exec(dataUrl);
  const type = subtype.toLowerCase();
  response.writeHead(200, {
    'Content-Type': `image/${type === 'jpg' ? 'jpeg' : type}`,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(Buffer.from(content, 'base64'));
}

function canCustomerCancelRow(order, payment) {
  const proof = payment?.proof_path ?? '';
  if (order.status === 'Menunggu pembayaran') return !proof;
  if (order.status !== 'Menunggu konfirmasi') return false;
  if (order.payment_method === 'Tunai') return true;
  return (
    order.fulfillment_type === 'Diantar manual' && !toBoolean(order.delivery_confirmed) && !proof
  );
}

// ============================================================================
// 2. Factory Handler API Toko (/api/store/*)
// ============================================================================

export function createStoreHandler({ database }) {
  async function getCurrentUser(request) {
    const token = cookieValue(request, 'umi_session');
    if (!token) return null;
    const session = await dbGet(
      database,
      `SELECT users.id, users.display_name, users.login_id, users.role, users.phone, users.email,
              users.address, users.is_active
       FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      hashToken(token),
      Date.now(),
    );
    if (!session || !toBoolean(session.is_active)) return null;
    return session;
  }

  async function writeAuditLog({
    userId = null,
    action,
    entityType = '',
    entityId = '',
    details = {},
    request,
  }) {
    try {
      await dbRun(
        database,
        'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
        userId,
        action,
        entityType,
        String(entityId ?? ''),
        JSON.stringify(details),
        String(request?.socket?.remoteAddress ?? ''),
      );
    } catch (error) {
      console.error('Audit log error:', error);
    }
  }

  async function recordStatusHistory(orderId, fromStatus, toStatus, changedBy = null, reason = '') {
    await dbRun(
      database,
      'INSERT INTO order_status_histories (order_id, from_status, to_status, changed_by, reason) VALUES (?, ?, ?, ?, ?)',
      orderId,
      fromStatus ?? null,
      toStatus,
      changedBy,
      reason,
    );
  }

  async function restoreOrderStock(orderId, userId, reason) {
    const items = await dbAll(
      database,
      'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
      orderId,
    );
    for (const item of items) {
      const product = await dbGet(
        database,
        'SELECT id, stock FROM products WHERE id = ?',
        item.product_id,
      );
      if (!product) continue;
      const stockBefore = Number(product.stock);
      const quantity = Number(item.quantity);
      // Dibatasi agar stok yang nyaris penuh tidak menggagalkan pembatalan pesanan.
      const stockAfter = Math.min(maxInteger, stockBefore + quantity);
      await dbRun(
        database,
        'UPDATE products SET stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        stockAfter,
        product.id,
      );
      await dbRun(
        database,
        'INSERT INTO stock_histories (product_id, user_id, order_id, change_type, quantity, stock_before, stock_after, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        product.id,
        userId,
        orderId,
        'order_cancelled',
        quantity,
        stockBefore,
        stockAfter,
        reason,
      );
    }
  }

  async function cancelExpiredOrders() {
    const candidateOrders = await dbAll(
      database,
      `SELECT orders.id, orders.status, orders.payment_deadline
       FROM orders
       LEFT JOIN payments ON payments.order_id = orders.id
       WHERE orders.payment_method = 'QRIS'
         AND orders.status IN ('Menunggu pembayaran', 'Menunggu konfirmasi')
         AND orders.payment_deadline IS NOT NULL
         AND COALESCE(payments.proof_path, '') = ''`,
    );
    const now = Date.now();
    const expiredIds = [];
    for (const order of candidateOrders) {
      const deadlineMs = Date.parse(toIsoString(order.payment_deadline) ?? '');
      if (Number.isFinite(deadlineMs) && deadlineMs <= now) {
        const previousStatus = order.status;
        await dbRun(
          database,
          "UPDATE orders SET status = 'Dibatalkan', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          order.id,
        );
        await restoreOrderStock(
          order.id,
          null,
          'Pembatalan otomatis karena batas waktu pembayaran QRIS habis.',
        );
        await recordStatusHistory(
          order.id,
          previousStatus,
          'Dibatalkan',
          null,
          'Batas waktu pembayaran QRIS habis.',
        );
        expiredIds.push(order.id);
      }
    }
    return expiredIds;
  }

  async function listCategories() {
    const rows = await dbAll(
      database,
      'SELECT id, name, description, created_at, updated_at FROM categories ORDER BY id ASC',
    );
    return rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      description: row.description ?? '',
    }));
  }

  // Foto unggahan dikirim sebagai URL (lihat batas respons di listOrdersForUser). Versinya
  // memakai waktu ubah dan ukuran foto supaya cache browser berganti saat foto diganti.
  async function listProducts() {
    const rows = await dbAll(
      database,
      `SELECT products.id, products.name, categories.name AS category_name, products.category_id,
              products.price, products.stock, products.unit, products.description,
              products.is_active, products.updated_at,
              CASE WHEN products.image_path LIKE 'data:%' THEN '' ELSE products.image_path END
                AS image_url,
              CASE WHEN products.image_path LIKE 'data:%' THEN length(products.image_path) ELSE 0 END
                AS image_size
       FROM products
       JOIN categories ON categories.id = products.category_id
       ORDER BY products.created_at DESC, products.id ASC`,
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category_name,
      categoryId: Number(row.category_id),
      price: Number(row.price),
      stock: Number(row.stock),
      unit: row.unit || 'pcs',
      image:
        Number(row.image_size) > 0
          ? `${productImagePath(row.id)}?v=${Date.parse(toIsoString(row.updated_at)) || 0}-${row.image_size}`
          : row.image_url || '',
      description: row.description || '',
      isActive: toBoolean(row.is_active),
    }));
  }

  async function getStoreSettings() {
    const rows = await dbAll(database, 'SELECT key, value FROM store_settings');
    const settings = {
      adminPhone: '081234567890',
      merchantName: 'UMMI BAROKAH SHOP',
      qrisImage: '',
    };
    for (const row of rows) {
      if (row.key === 'admin_phone') settings.adminPhone = row.value || settings.adminPhone;
      if (row.key === 'merchant_name') settings.merchantName = row.value || settings.merchantName;
      if (row.key === 'qris_image') settings.qrisImage = row.value || '';
    }
    if (settings.merchantName.toUpperCase() === 'UMI BAROKAH SHOP') {
      settings.merchantName = 'UMMI BAROKAH SHOP';
    }
    return settings;
  }

  async function getUserCart(userId) {
    const cart = await dbGet(database, 'SELECT id FROM carts WHERE user_id = ?', userId);
    if (!cart) return {};
    const items = await dbAll(
      database,
      'SELECT product_id, quantity FROM cart_items WHERE cart_id = ?',
      cart.id,
    );
    const result = {};
    for (const item of items) {
      result[item.product_id] = Number(item.quantity);
    }
    return result;
  }

  async function setUserCart(userId, cartObject) {
    let cart = await dbGet(database, 'SELECT id FROM carts WHERE user_id = ?', userId);
    if (!cart) {
      const created = await dbRun(database, 'INSERT INTO carts (user_id) VALUES (?)', userId);
      cart = { id: Number(created.lastInsertRowid) };
    } else {
      await dbRun(
        database,
        'UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        cart.id,
      );
    }
    await dbRun(database, 'DELETE FROM cart_items WHERE cart_id = ?', cart.id);

    const normalized = {};
    for (const [productId, rawQuantity] of Object.entries(cartObject ?? {})) {
      const quantity = Math.floor(Number(rawQuantity));
      if (!Number.isFinite(quantity) || quantity <= 0) continue;
      const product = await dbGet(
        database,
        'SELECT id, stock, is_active FROM products WHERE id = ?',
        productId,
      );
      if (!product || !toBoolean(product.is_active) || Number(product.stock) <= 0) continue;
      const clamped = Math.min(quantity, Number(product.stock));
      await dbRun(
        database,
        'INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)',
        cart.id,
        product.id,
        clamped,
      );
      normalized[product.id] = clamped;
    }
    return normalized;
  }

  // Gambar bukti sengaja tidak ikut dibaca: Vercel membatasi respons 4,5 MB, jadi
  // daftar hanya memuat URL dan isi gambar diambil per pesanan lewat endpoint GET.
  async function listOrdersForUser(user) {
    const orderColumns = `id, user_id, recipient_name, recipient_phone, fulfillment_type, address,
              note, payment_method, subtotal, delivery_confirmed, total_amount, status,
              payment_deadline, created_at, proof_photo <> '' AS has_proof_photo`;
    const rows =
      user.role === 'customer'
        ? await dbAll(
            database,
            `SELECT ${orderColumns} FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
            user.id,
          )
        : await dbAll(
            database,
            `SELECT ${orderColumns} FROM orders ORDER BY created_at DESC, id DESC`,
          );

    if (rows.length === 0) return [];

    const allItems = await dbAll(database, 'SELECT * FROM order_items ORDER BY id ASC');
    const itemsByOrder = new Map();
    for (const item of allItems) {
      const list = itemsByOrder.get(item.order_id) ?? [];
      list.push({
        productId: item.product_id,
        name: item.product_name,
        quantity: Number(item.quantity),
        price: Number(item.unit_price),
      });
      itemsByOrder.set(item.order_id, list);
    }

    const allPayments = await dbAll(
      database,
      `SELECT order_id, status, rejection_reason, verified_at, paid_at, proof_uploaded_at,
              proof_path <> '' AS has_proof
       FROM payments`,
    );
    const paymentByOrder = new Map();
    for (const payment of allPayments) {
      paymentByOrder.set(payment.order_id, payment);
    }

    const allHistories = await dbAll(
      database,
      'SELECT * FROM order_status_histories ORDER BY created_at ASC, id ASC',
    );
    const historyByOrder = new Map();
    for (const history of allHistories) {
      const list = historyByOrder.get(history.order_id) ?? [];
      list.push({
        fromStatus: history.from_status ?? undefined,
        toStatus: history.to_status,
        reason: history.reason || undefined,
        createdAt: toIsoString(history.created_at),
      });
      historyByOrder.set(history.order_id, list);
    }

    return rows.map((order) => {
      const payment = paymentByOrder.get(order.id);
      const orderUrl = `/api/store/orders/${encodeURIComponent(order.id)}`;
      // Versi pada URL membuat browser memuat ulang gambar saat bukti diganti.
      const proofVersion = Date.parse(toIsoString(payment?.proof_uploaded_at) ?? '') || 0;
      return {
        id: order.id,
        userId: order.user_id === null ? undefined : Number(order.user_id),
        customer: order.recipient_name,
        phone: order.recipient_phone,
        service: order.fulfillment_type,
        address: order.address || undefined,
        note: order.note || undefined,
        payment: order.payment_method,
        items: itemsByOrder.get(order.id) ?? [],
        subtotal: Number(order.subtotal),
        deliveryConfirmed: toBoolean(order.delivery_confirmed),
        total: Number(order.total_amount),
        status: order.status,
        proofPhoto: toBoolean(order.has_proof_photo) ? `${orderUrl}/receipt-photo` : undefined,
        paymentProof: toBoolean(payment?.has_proof)
          ? `${orderUrl}/payment-proof?v=${proofVersion}`
          : undefined,
        paymentStatus: payment?.status || 'Belum Dibayar',
        paymentRejectionReason: payment?.rejection_reason || undefined,
        paymentDeadlineAt: toIsoString(order.payment_deadline),
        paymentVerifiedAt: toIsoString(payment?.verified_at),
        paidAt: toIsoString(payment?.paid_at),
        statusHistory: historyByOrder.get(order.id) ?? [],
        createdAt: toIsoString(order.created_at) ?? new Date().toISOString(),
      };
    });
  }

  async function listStockHistories() {
    const rows = await dbAll(
      database,
      `SELECT stock_histories.*, products.name AS product_name, users.display_name AS user_name
       FROM stock_histories
       JOIN products ON products.id = stock_histories.product_id
       LEFT JOIN users ON users.id = stock_histories.user_id
       ORDER BY stock_histories.created_at DESC, stock_histories.id DESC
       LIMIT 100`,
    );
    return rows.map((row) => ({
      id: Number(row.id),
      productId: row.product_id,
      productName: row.product_name,
      userName: row.user_name ?? 'Sistem',
      orderId: row.order_id ?? undefined,
      changeType: row.change_type,
      quantity: Number(row.quantity),
      stockBefore: Number(row.stock_before),
      stockAfter: Number(row.stock_after),
      note: row.note,
      createdAt: toIsoString(row.created_at),
    }));
  }

  async function listAuditLogs() {
    const rows = await dbAll(
      database,
      `SELECT audit_logs.*, users.display_name AS user_name
       FROM audit_logs
       LEFT JOIN users ON users.id = audit_logs.user_id
       ORDER BY audit_logs.created_at DESC, audit_logs.id DESC
       LIMIT 100`,
    );
    return rows.map((row) => ({
      id: Number(row.id),
      userName: row.user_name ?? 'Sistem',
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      details: row.details,
      ipAddress: row.ip_address,
      createdAt: toIsoString(row.created_at),
    }));
  }

  async function generateUniqueOrderId() {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = `UB-${Math.floor(100000 + (randomBytes(3).readUIntBE(0, 3) % 900000))}`;
      const existing = await dbGet(database, 'SELECT id FROM orders WHERE id = ?', candidate);
      if (!existing) return candidate;
    }
    return `UB-${Date.now().toString().slice(-6)}`;
  }

  // ==========================================================================
  // 3. Routing Permintaan API Toko
  // ==========================================================================

  return async function handleStoreRequest(request, response) {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const path = url.pathname;

    try {
      // [GET /api/store/orders/:id/(payment-proof|receipt-photo)] Gambar bukti per pesanan.
      // Dilayani sebelum pembatalan otomatis karena satu halaman memuat banyak gambar paralel.
      const imageMatch = path.match(
        /^\/api\/store\/orders\/([^/]+)\/(payment-proof|receipt-photo)$/,
      );
      if (imageMatch && request.method === 'GET') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const orderId = decodeURIComponent(imageMatch[1]);
        const order = await dbGet(database, 'SELECT user_id FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        const isStaff = user.role === 'admin' || user.role === 'owner';
        if (!isStaff && Number(order.user_id) !== Number(user.id)) {
          throw new HttpError(403, 'Anda tidak dapat mengakses pesanan ini.');
        }
        const row = await dbGet(
          database,
          imageMatch[2] === 'payment-proof'
            ? 'SELECT proof_path AS image FROM payments WHERE order_id = ?'
            : 'SELECT proof_photo AS image FROM orders WHERE id = ?',
          orderId,
        );
        if (!row?.image) throw new HttpError(404, 'Gambar bukti tidak ditemukan.');
        return sendImageDataUrl(response, row.image, 'private, no-store');
      }

      // [GET /api/store/products/:id/image] Foto produk unggahan (publik seperti katalognya)
      const productImageMatch = path.match(/^\/api\/store\/products\/([^/]+)\/image$/);
      if (productImageMatch && request.method === 'GET') {
        const row = await dbGet(
          database,
          "SELECT image_path FROM products WHERE id = ? AND image_path LIKE 'data:%'",
          decodeURIComponent(productImageMatch[1]),
        );
        if (!row) throw new HttpError(404, 'Foto produk tidak ditemukan.');
        return sendImageDataUrl(response, row.image_path, 'public, max-age=31536000, immutable');
      }

      await cancelExpiredOrders();

      // [GET /api/store/bootstrap] Muat paket data awal (katalog, pengaturan, keranjang, pesanan)
      if (request.method === 'GET' && path === '/api/store/bootstrap') {
        const user = await getCurrentUser(request);
        const [categories, products, settings] = await Promise.all([
          listCategories(),
          listProducts(),
          getStoreSettings(),
        ]);
        const cart = user?.role === 'customer' ? await getUserCart(user.id) : {};
        const orders = user ? await listOrdersForUser(user) : [];
        const isStaff = user?.role === 'admin' || user?.role === 'owner';
        const [stockHistories, auditLogs] = isStaff
          ? await Promise.all([listStockHistories(), listAuditLogs()])
          : [[], []];
        return sendJson(response, 200, {
          userId: user ? Number(user.id) : null,
          categories,
          products,
          settings,
          cart,
          orders,
          stockHistories,
          auditLogs,
        });
      }

      // [GET / POST / PATCH / DELETE /api/store/categories] Kelola kategori produk
      if (request.method === 'GET' && path === '/api/store/categories') {
        return sendJson(response, 200, { categories: await listCategories() });
      }

      if (request.method === 'POST' && path === '/api/store/categories') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const body = await parseStoreJson(request);
        const name = String(body.name ?? '').trim();
        const description = String(body.description ?? '').trim();
        if (name.length < 2 || name.length > 60) {
          throw new HttpError(400, 'Nama kategori harus terdiri dari 2 sampai 60 karakter.');
        }
        if (description.length > 255) {
          throw new HttpError(400, 'Deskripsi kategori maksimal 255 karakter.');
        }
        const duplicate = await dbGet(
          database,
          'SELECT id FROM categories WHERE lower(name) = lower(?)',
          name,
        );
        if (duplicate) throw new HttpError(409, 'Nama kategori tersebut sudah ada.');
        await dbRun(
          database,
          'INSERT INTO categories (name, description) VALUES (?, ?)',
          name,
          description,
        );
        await writeAuditLog({
          userId: user.id,
          action: 'category_created',
          entityType: 'categories',
          entityId: name,
          details: { name, description },
          request,
        });
        return sendJson(response, 201, { categories: await listCategories() });
      }

      const categoryMatch = path.match(/^\/api\/store\/categories\/(\d+)$/);
      if (categoryMatch && request.method === 'PATCH') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const categoryId = Number(categoryMatch[1]);
        const existing = await dbGet(database, 'SELECT * FROM categories WHERE id = ?', categoryId);
        if (!existing) throw new HttpError(404, 'Kategori tidak ditemukan.');
        const body = await parseStoreJson(request);
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        const description =
          body.description !== undefined ? String(body.description).trim() : existing.description;
        if (name.length < 2 || name.length > 60) {
          throw new HttpError(400, 'Nama kategori harus terdiri dari 2 sampai 60 karakter.');
        }
        if (description.length > 255) {
          throw new HttpError(400, 'Deskripsi kategori maksimal 255 karakter.');
        }
        const duplicate = await dbGet(
          database,
          'SELECT id FROM categories WHERE lower(name) = lower(?) AND id <> ?',
          name,
          categoryId,
        );
        if (duplicate) throw new HttpError(409, 'Nama kategori tersebut sudah digunakan.');
        await dbRun(
          database,
          'UPDATE categories SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          name,
          description,
          categoryId,
        );
        await writeAuditLog({
          userId: user.id,
          action: 'category_updated',
          entityType: 'categories',
          entityId: categoryId,
          details: { name, description },
          request,
        });
        return sendJson(response, 200, {
          categories: await listCategories(),
          products: await listProducts(),
        });
      }

      if (categoryMatch && request.method === 'DELETE') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const categoryId = Number(categoryMatch[1]);
        const used = await dbGet(
          database,
          'SELECT id FROM products WHERE category_id = ? LIMIT 1',
          categoryId,
        );
        if (used) {
          throw new HttpError(409, 'Kategori yang masih digunakan produk tidak dapat dihapus.');
        }
        await dbRun(database, 'DELETE FROM categories WHERE id = ?', categoryId);
        await writeAuditLog({
          userId: user.id,
          action: 'category_deleted',
          entityType: 'categories',
          entityId: categoryId,
          request,
        });
        return sendJson(response, 200, { categories: await listCategories() });
      }

      // [GET / POST / PATCH /api/store/products] Kelola katalog & stok produk
      if (request.method === 'GET' && path === '/api/store/products') {
        return sendJson(response, 200, { products: await listProducts() });
      }

      if (request.method === 'POST' && path === '/api/store/products') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const body = await parseStoreJson(request);
        const name = String(body.name ?? '').trim();
        const categoryName = String(body.category ?? '').trim();
        const price = Math.floor(Number(body.price));
        const stock = Math.floor(Number(body.stock));
        const unit = String(body.unit ?? '').trim() || 'pcs';
        const rawImage = String(body.image ?? '').trim();
        const image = rawImage.startsWith('data:')
          ? validateImageDataUrl(rawImage, 'Foto produk')
          : rawImage;
        const description = String(body.description ?? '').trim();
        if (name.length < 2 || name.length > 120) {
          throw new HttpError(400, 'Nama produk harus terdiri dari 2 sampai 120 karakter.');
        }
        if (!Number.isFinite(price) || price <= 0) {
          throw new HttpError(400, 'Harga produk harus lebih dari 0.');
        }
        if (!Number.isFinite(stock) || stock < 0) {
          throw new HttpError(400, 'Stok produk tidak boleh negatif.');
        }
        requireMaxInteger(price, 'Harga produk');
        requireMaxInteger(stock, 'Stok produk');
        if (categoryName.length > 60) {
          throw new HttpError(400, 'Nama kategori maksimal 60 karakter.');
        }
        if (description && (description.length < 10 || description.length > 500)) {
          throw new HttpError(400, 'Deskripsi produk harus terdiri dari 10 sampai 500 karakter.');
        }
        let category = await dbGet(
          database,
          'SELECT id FROM categories WHERE lower(name) = lower(?)',
          categoryName,
        );
        if (!category) {
          const createdCategory = await dbRun(
            database,
            'INSERT INTO categories (name, description) VALUES (?, ?)',
            categoryName || 'Umum',
            '',
          );
          category = { id: Number(createdCategory.lastInsertRowid) };
        }
        const productId = `produk-${Date.now()}-${randomBytes(2).toString('hex')}`;
        await dbRun(
          database,
          'INSERT INTO products (id, category_id, name, description, price, stock, unit, image_path, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          productId,
          Number(category.id),
          name,
          description,
          price,
          stock,
          unit.slice(0, 30),
          image,
          true,
        );
        if (stock > 0) {
          await dbRun(
            database,
            'INSERT INTO stock_histories (product_id, user_id, change_type, quantity, stock_before, stock_after, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
            productId,
            user.id,
            'add',
            stock,
            0,
            stock,
            'Stok awal produk baru.',
          );
        }
        await writeAuditLog({
          userId: user.id,
          action: 'product_created',
          entityType: 'products',
          entityId: productId,
          details: { name, category: categoryName, price, stock },
          request,
        });
        return sendJson(response, 201, {
          products: await listProducts(),
          categories: await listCategories(),
        });
      }

      const productMatch = path.match(/^\/api\/store\/products\/([^/]+)$/);
      if (productMatch && request.method === 'PATCH') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const productId = decodeURIComponent(productMatch[1]);
        const existing = await dbGet(database, 'SELECT * FROM products WHERE id = ?', productId);
        if (!existing) throw new HttpError(404, 'Produk tidak ditemukan.');
        const body = await parseStoreJson(request);
        const description =
          body.description !== undefined ? String(body.description).trim() : existing.description;
        if (
          body.description !== undefined &&
          (description.length < 10 || description.length > 500)
        ) {
          throw new HttpError(400, 'Deskripsi harus terdiri dari 10 sampai 500 karakter.');
        }
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        if (name.length < 2 || name.length > 120) {
          throw new HttpError(400, 'Nama produk harus terdiri dari 2 sampai 120 karakter.');
        }
        const price =
          body.price !== undefined ? Math.floor(Number(body.price)) : Number(existing.price);
        if (!Number.isFinite(price) || price <= 0) {
          throw new HttpError(400, 'Harga produk harus lebih dari 0.');
        }
        requireMaxInteger(price, 'Harga produk');
        const unit =
          body.unit !== undefined ? String(body.unit).trim().slice(0, 30) || 'pcs' : existing.unit;
        let imagePath = existing.image_path;
        if (body.image !== undefined) {
          const rawImage = String(body.image).trim();
          // Form edit mengirim balik URL dari katalog bila foto tidak diganti.
          const isStoredImage = rawImage.split('?')[0].endsWith(productImagePath(productId));
          if (rawImage.startsWith('data:')) {
            imagePath = validateImageDataUrl(rawImage, 'Foto produk');
          } else if (!isStoredImage) {
            imagePath = rawImage;
          }
        }
        let categoryId = Number(existing.category_id);
        if (body.category !== undefined) {
          const categoryName = String(body.category).trim();
          const matchedCategory = await dbGet(
            database,
            'SELECT id FROM categories WHERE lower(name) = lower(?)',
            categoryName,
          );
          if (!matchedCategory) throw new HttpError(400, 'Kategori produk tidak ditemukan.');
          categoryId = Number(matchedCategory.id);
        }
        await dbRun(
          database,
          'UPDATE products SET name = ?, category_id = ?, description = ?, price = ?, unit = ?, image_path = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          name,
          categoryId,
          description,
          price,
          unit,
          imagePath,
          productId,
        );
        await writeAuditLog({
          userId: user.id,
          action: 'product_updated',
          entityType: 'products',
          entityId: productId,
          details: { name, price, unit },
          request,
        });
        return sendJson(response, 200, { products: await listProducts() });
      }

      const productToggleMatch = path.match(/^\/api\/store\/products\/([^/]+)\/toggle$/);
      if (productToggleMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const productId = decodeURIComponent(productToggleMatch[1]);
        const existing = await dbGet(database, 'SELECT * FROM products WHERE id = ?', productId);
        if (!existing) throw new HttpError(404, 'Produk tidak ditemukan.');
        const nextActive = !toBoolean(existing.is_active);
        await dbRun(
          database,
          'UPDATE products SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          nextActive,
          productId,
        );
        await writeAuditLog({
          userId: user.id,
          action: nextActive ? 'product_activated' : 'product_deactivated',
          entityType: 'products',
          entityId: productId,
          details: { isActive: nextActive },
          request,
        });
        return sendJson(response, 200, { isActive: nextActive, products: await listProducts() });
      }

      const productStockMatch = path.match(/^\/api\/store\/products\/([^/]+)\/stock$/);
      if (productStockMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const productId = decodeURIComponent(productStockMatch[1]);
        const existing = await dbGet(database, 'SELECT * FROM products WHERE id = ?', productId);
        if (!existing) throw new HttpError(404, 'Produk tidak ditemukan.');
        const body = await parseStoreJson(request);
        const stockBefore = Number(existing.stock);
        let stockAfter = stockBefore;
        let changeType = 'add';
        let changedQuantity = 0;

        if (body.mode === 'add' || body.mode === 'subtract' || body.mode === 'set') {
          const quantity = Math.floor(Number(body.quantity ?? -1));
          const note = String(body.note ?? '').trim();
          if (!note) {
            throw new HttpError(400, 'Keterangan penyesuaian stok wajib diisi.');
          }
          if (body.mode === 'set') {
            if (!Number.isFinite(quantity) || quantity < 0) {
              throw new HttpError(400, 'Stok baru tidak boleh negatif.');
            }
            stockAfter = quantity;
            changeType = 'set';
            changedQuantity = Math.abs(stockAfter - stockBefore);
          } else {
            if (!Number.isFinite(quantity) || quantity <= 0) {
              throw new HttpError(400, 'Jumlah harus berupa bilangan bulat lebih dari 0.');
            }
            if (body.mode === 'subtract') {
              if (quantity > stockBefore) {
                throw new HttpError(400, 'Stok hasil penyesuaian tidak boleh negatif.');
              }
              stockAfter = stockBefore - quantity;
              changeType = 'subtract';
            } else {
              stockAfter = stockBefore + quantity;
              changeType = 'add';
            }
            changedQuantity = quantity;
          }
          requireMaxInteger(stockAfter, 'Stok produk');
          if (stockAfter !== stockBefore) {
            await dbRun(
              database,
              'UPDATE products SET stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
              stockAfter,
              productId,
            );
            await dbRun(
              database,
              'INSERT INTO stock_histories (product_id, user_id, change_type, quantity, stock_before, stock_after, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
              productId,
              user.id,
              changeType,
              Math.max(1, changedQuantity),
              stockBefore,
              stockAfter,
              note.slice(0, 255),
            );
            await writeAuditLog({
              userId: user.id,
              action: 'stock_adjusted',
              entityType: 'products',
              entityId: productId,
              details: { mode: body.mode, stockBefore, stockAfter, note },
              request,
            });
          }
        } else {
          const delta = Math.floor(Number(body.delta ?? 0));
          if (!Number.isFinite(delta) || delta === 0) {
            throw new HttpError(400, 'Perubahan stok harus berupa bilangan bulat selain 0.');
          }
          stockAfter = Math.max(0, stockBefore + delta);
          requireMaxInteger(stockAfter, 'Stok produk');
          const appliedDelta = stockAfter - stockBefore;
          if (appliedDelta !== 0) {
            await dbRun(
              database,
              'UPDATE products SET stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
              stockAfter,
              productId,
            );
            await dbRun(
              database,
              'INSERT INTO stock_histories (product_id, user_id, change_type, quantity, stock_before, stock_after, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
              productId,
              user.id,
              appliedDelta > 0 ? 'add' : 'subtract',
              Math.abs(appliedDelta),
              stockBefore,
              stockAfter,
              String(body.note ?? '')
                .trim()
                .slice(0, 255) || 'Penyesuaian stok oleh Admin.',
            );
          }
        }
        return sendJson(response, 200, {
          products: await listProducts(),
          stockHistories: await listStockHistories(),
        });
      }

      if (request.method === 'GET' && path === '/api/store/stock-histories') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin' && user.role !== 'owner') {
          throw new HttpError(403, 'Akses hanya untuk Admin atau Owner.');
        }
        return sendJson(response, 200, { histories: await listStockHistories() });
      }

      // [GET / PUT /api/store/cart] Sinkronisasi keranjang belanja pelanggan
      if (path === '/api/store/cart') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (request.method === 'GET') {
          return sendJson(response, 200, { cart: await getUserCart(user.id) });
        }
        if (request.method === 'PUT') {
          const body = await parseStoreJson(request);
          const cart = await setUserCart(user.id, body.cart ?? {});
          return sendJson(response, 200, { cart });
        }
      }

      // [GET / POST /api/store/orders] Daftar & pembuatan pesanan baru (Checkout)
      if (request.method === 'GET' && path === '/api/store/orders') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        return sendJson(response, 200, { orders: await listOrdersForUser(user) });
      }

      if (request.method === 'POST' && path === '/api/store/orders') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'customer') {
          throw new HttpError(403, 'Hanya akun pelanggan yang dapat membuat pesanan.');
        }
        const body = await parseStoreJson(request);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (rawItems.length === 0) {
          throw new HttpError(400, 'Keranjang belanja masih kosong.');
        }
        const recipientName = String(body.customer ?? '').trim();
        const recipientPhone = String(body.phone ?? '').replace(/\D/g, '');
        const fulfillmentType =
          body.service === 'Diantar manual' ? 'Diantar manual' : 'Ambil di toko';
        const address =
          fulfillmentType === 'Diantar manual' ? String(body.address ?? '').trim() : '';
        const note = String(body.note ?? '')
          .trim()
          .slice(0, 255);
        const paymentMethod = body.payment === 'QRIS' ? 'QRIS' : 'Tunai';

        if (recipientName.length < 2 || recipientName.length > 80) {
          throw new HttpError(400, 'Nama penerima harus terdiri dari 2 sampai 80 karakter.');
        }
        if (recipientPhone.length < 12 || recipientPhone.length > 15) {
          throw new HttpError(400, 'Nomor telepon penerima harus terdiri dari 12 sampai 15 digit.');
        }
        if (fulfillmentType === 'Diantar manual' && !address) {
          throw new HttpError(400, 'Alamat pengiriman wajib diisi untuk pesanan diantar.');
        }
        if (address.length > maxAddressLength) {
          throw new HttpError(400, `Alamat pengiriman maksimal ${maxAddressLength} karakter.`);
        }

        // Produk yang dikirim berulang dijumlahkan dulu agar stoknya diperiksa sekaligus.
        const quantityByProduct = new Map();
        for (const rawItem of rawItems) {
          const productId = String(rawItem?.productId ?? '');
          const quantity = Math.floor(Number(rawItem?.quantity));
          if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
            throw new HttpError(400, 'Jumlah barang pada keranjang tidak valid.');
          }
          quantityByProduct.set(productId, (quantityByProduct.get(productId) ?? 0) + quantity);
        }

        const resolvedItems = [];
        let subtotal = 0;
        for (const [productId, quantity] of quantityByProduct) {
          const product = await dbGet(
            database,
            'SELECT id, name, price, stock, is_active FROM products WHERE id = ?',
            productId,
          );
          if (!product || !toBoolean(product.is_active)) {
            throw new HttpError(409, 'Ada produk di keranjang yang sedang tidak tersedia.');
          }
          if (quantity > Number(product.stock)) {
            throw new HttpError(
              409,
              `Stok ${product.name} tidak mencukupi (tersisa ${product.stock}).`,
            );
          }
          const itemSubtotal = Number(product.price) * quantity;
          subtotal += itemSubtotal;
          resolvedItems.push({
            productId: product.id,
            name: product.name,
            price: Number(product.price),
            quantity,
            subtotal: itemSubtotal,
            stockBefore: Number(product.stock),
          });
        }

        requireMaxInteger(subtotal, 'Total pesanan');

        const orderId = await generateUniqueOrderId();
        const deliveryConfirmed = fulfillmentType !== 'Diantar manual';
        const initialStatus =
          fulfillmentType === 'Diantar manual'
            ? 'Menunggu konfirmasi'
            : paymentMethod === 'QRIS'
              ? 'Menunggu pembayaran'
              : 'Menunggu konfirmasi';
        const deadlineIso =
          paymentMethod === 'QRIS' ? new Date(Date.now() + paymentDeadlineMs).toISOString() : null;

        await dbRun(
          database,
          `INSERT INTO orders (id, user_id, recipient_name, recipient_phone, fulfillment_type, address, note, payment_method, subtotal, delivery_confirmed, total_amount, status, payment_deadline)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          orderId,
          user.id,
          recipientName,
          recipientPhone,
          fulfillmentType,
          address,
          note,
          paymentMethod,
          subtotal,
          deliveryConfirmed,
          subtotal,
          initialStatus,
          deadlineIso,
        );

        for (const item of resolvedItems) {
          await dbRun(
            database,
            'INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?)',
            orderId,
            item.productId,
            item.name,
            item.price,
            item.quantity,
            item.subtotal,
          );
          const stockAfter = Math.max(0, item.stockBefore - item.quantity);
          await dbRun(
            database,
            'UPDATE products SET stock = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            stockAfter,
            item.productId,
          );
          await dbRun(
            database,
            'INSERT INTO stock_histories (product_id, user_id, order_id, change_type, quantity, stock_before, stock_after, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            item.productId,
            user.id,
            orderId,
            'order_placed',
            item.quantity,
            item.stockBefore,
            stockAfter,
            `Reservasi stok untuk pesanan ${orderId}.`,
          );
        }

        await dbRun(
          database,
          "INSERT INTO payments (order_id, method, amount, status) VALUES (?, ?, ?, 'Belum Dibayar')",
          orderId,
          paymentMethod,
          subtotal,
        );
        await recordStatusHistory(orderId, null, initialStatus, user.id, 'Pesanan dibuat.');
        await setUserCart(user.id, {});
        await writeAuditLog({
          userId: user.id,
          action: 'order_created',
          entityType: 'orders',
          entityId: orderId,
          details: { total: subtotal, paymentMethod, fulfillmentType },
          request,
        });

        const [orders, products] = await Promise.all([listOrdersForUser(user), listProducts()]);
        const createdOrder = orders.find((item) => item.id === orderId);
        return sendJson(response, 201, { order: createdOrder, orders, products, cart: {} });
      }

      const proofMatch = path.match(/^\/api\/store\/orders\/([^/]+)\/payment-proof$/);
      if (proofMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const orderId = decodeURIComponent(proofMatch[1]);
        const order = await dbGet(database, 'SELECT * FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        if (user.role === 'customer' && Number(order.user_id) !== Number(user.id)) {
          throw new HttpError(403, 'Anda tidak dapat mengakses pesanan ini.');
        }
        if (
          order.payment_method !== 'QRIS' ||
          !['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status)
        ) {
          throw new HttpError(
            400,
            'Unggah bukti hanya berlaku untuk pesanan QRIS yang menunggu pembayaran.',
          );
        }
        if (
          order.payment_deadline &&
          Date.parse(toIsoString(order.payment_deadline) ?? '') <= Date.now()
        ) {
          throw new HttpError(400, 'Batas waktu pembayaran QRIS sudah berakhir.');
        }
        const body = await parseStoreJson(request);
        const proofUrl = validateImageDataUrl(body.proofUrl, 'Bukti pembayaran');
        if (!proofUrl)
          throw new HttpError(400, 'Bukti pembayaran wajib berupa gambar JPG atau PNG.');
        const nowIso = new Date().toISOString();
        const nextStatus =
          order.status === 'Menunggu pembayaran' ? 'Menunggu konfirmasi' : order.status;
        await dbRun(
          database,
          "UPDATE payments SET proof_path = ?, payment_note = ?, proof_uploaded_at = ?, rejection_reason = '', status = 'Menunggu Verifikasi', updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
          proofUrl,
          String(body.note ?? '')
            .trim()
            .slice(0, 255),
          nowIso,
          orderId,
        );
        if (nextStatus !== order.status) {
          await dbRun(
            database,
            'UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            nextStatus,
            orderId,
          );
          await recordStatusHistory(
            orderId,
            order.status,
            nextStatus,
            user.id,
            'Bukti pembayaran QRIS diunggah.',
          );
        }
        return sendJson(response, 200, { orders: await listOrdersForUser(user) });
      }

      const rejectMatch = path.match(/^\/api\/store\/orders\/([^/]+)\/reject-payment$/);
      if (rejectMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const orderId = decodeURIComponent(rejectMatch[1]);
        const order = await dbGet(database, 'SELECT * FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        const payment = await dbGet(
          database,
          "SELECT proof_path <> '' AS has_proof FROM payments WHERE order_id = ?",
          orderId,
        );
        if (
          !['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status) ||
          !toBoolean(payment?.has_proof)
        ) {
          throw new HttpError(
            400,
            'Hanya bukti pembayaran yang menunggu verifikasi yang dapat ditolak.',
          );
        }
        const body = await parseStoreJson(request);
        const reason = String(body.reason ?? '').trim();
        if (!reason) throw new HttpError(400, 'Alasan penolakan pembayaran wajib diisi.');
        if (reason.length > maxRejectionReasonLength) {
          throw new HttpError(
            400,
            `Alasan penolakan maksimal ${maxRejectionReasonLength} karakter.`,
          );
        }
        await dbRun(
          database,
          "UPDATE payments SET proof_path = '', rejection_reason = ?, status = 'Ditolak', verified_by = ?, verified_at = ?, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
          reason,
          user.id,
          new Date().toISOString(),
          orderId,
        );
        await dbRun(
          database,
          "UPDATE orders SET status = 'Menunggu pembayaran', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          orderId,
        );
        await recordStatusHistory(
          orderId,
          order.status,
          'Menunggu pembayaran',
          user.id,
          `${rejectionPrefix}${reason}`,
        );
        await writeAuditLog({
          userId: user.id,
          action: 'payment_rejected',
          entityType: 'payments',
          entityId: orderId,
          details: { reason },
          request,
        });
        return sendJson(response, 200, { orders: await listOrdersForUser(user) });
      }

      const cancelMatch = path.match(/^\/api\/store\/orders\/([^/]+)\/cancel$/);
      if (cancelMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const orderId = decodeURIComponent(cancelMatch[1]);
        const order = await dbGet(database, 'SELECT * FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        if (user.role === 'customer' && Number(order.user_id) !== Number(user.id)) {
          throw new HttpError(403, 'Anda tidak dapat membatalkan pesanan ini.');
        }
        if (user.role === 'owner') {
          throw new HttpError(403, 'Owner tidak dapat membatalkan pesanan.');
        }
        const payment = await dbGet(database, 'SELECT * FROM payments WHERE order_id = ?', orderId);
        if (['Selesai', 'Dibatalkan'].includes(order.status)) {
          throw new HttpError(400, 'Pesanan ini sudah tidak dapat dibatalkan.');
        }
        if (user.role === 'customer' && !canCustomerCancelRow(order, payment)) {
          throw new HttpError(
            400,
            'Pesanan yang sedang diproses atau sudah diverifikasi tidak dapat dibatalkan.',
          );
        }
        const body = await parseStoreJson(request);
        const reason =
          String(body.reason ?? '').trim() ||
          (user.role === 'admin' ? 'Dibatalkan oleh Admin.' : 'Dibatalkan oleh pelanggan.');
        if (reason.length > maxReasonLength) {
          throw new HttpError(400, `Alasan pembatalan maksimal ${maxReasonLength} karakter.`);
        }
        await dbRun(
          database,
          "UPDATE orders SET status = 'Dibatalkan', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          orderId,
        );
        await restoreOrderStock(
          orderId,
          user.id,
          `Pengembalian stok dari pembatalan pesanan ${orderId}.`,
        );
        await recordStatusHistory(orderId, order.status, 'Dibatalkan', user.id, reason);
        await writeAuditLog({
          userId: user.id,
          action: 'order_cancelled',
          entityType: 'orders',
          entityId: orderId,
          details: { reason },
          request,
        });
        const [orders, products] = await Promise.all([listOrdersForUser(user), listProducts()]);
        return sendJson(response, 200, { orders, products });
      }

      const advanceMatch = path.match(/^\/api\/store\/orders\/([^/]+)\/advance$/);
      if (advanceMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
        const orderId = decodeURIComponent(advanceMatch[1]);
        const order = await dbGet(database, 'SELECT * FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        const payment = await dbGet(database, 'SELECT * FROM payments WHERE order_id = ?', orderId);

        if (
          order.fulfillment_type === 'Diantar manual' &&
          !toBoolean(order.delivery_confirmed) &&
          order.status === 'Menunggu konfirmasi'
        ) {
          const nextStatus = order.payment_method === 'QRIS' ? 'Menunggu pembayaran' : 'Diproses';
          await dbRun(
            database,
            'UPDATE orders SET delivery_confirmed = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            true,
            nextStatus,
            orderId,
          );
          await recordStatusHistory(
            orderId,
            order.status,
            nextStatus,
            user.id,
            'Pesanan antar dikonfirmasi Admin.',
          );
          return sendJson(response, 200, { orders: await listOrdersForUser(user) });
        }

        if (
          order.payment_method === 'QRIS' &&
          ['Menunggu pembayaran', 'Menunggu konfirmasi'].includes(order.status) &&
          !payment?.proof_path
        ) {
          throw new HttpError(
            400,
            'Pesanan QRIS hanya dapat diproses setelah bukti pembayaran diterima.',
          );
        }

        const nextMap = {
          'Menunggu pembayaran': 'Diproses',
          'Menunggu konfirmasi': 'Diproses',
          Diproses: 'Siap diambil',
        };
        const nextStatus = nextMap[order.status];
        if (!nextStatus) throw new HttpError(400, 'Status pesanan tidak dapat dilanjutkan lagi.');

        await dbRun(
          database,
          'UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          nextStatus,
          orderId,
        );
        if (nextStatus === 'Diproses' && order.payment_method === 'QRIS') {
          const nowIso = new Date().toISOString();
          await dbRun(
            database,
            "UPDATE payments SET status = 'Lunas', verified_by = ?, verified_at = ?, paid_at = ?, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
            user.id,
            nowIso,
            nowIso,
            orderId,
          );
          await writeAuditLog({
            userId: user.id,
            action: 'payment_approved',
            entityType: 'payments',
            entityId: orderId,
            details: { amount: Number(order.total_amount) },
            request,
          });
        }
        await recordStatusHistory(
          orderId,
          order.status,
          nextStatus,
          user.id,
          `Status diubah menjadi ${nextStatus}.`,
        );
        await writeAuditLog({
          userId: user.id,
          action: 'order_status_changed',
          entityType: 'orders',
          entityId: orderId,
          details: { from: order.status, to: nextStatus },
          request,
        });
        return sendJson(response, 200, { orders: await listOrdersForUser(user) });
      }

      const receiveMatch = path.match(/^\/api\/store\/orders\/([^/]+)\/receive$/);
      if (receiveMatch && request.method === 'POST') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        const orderId = decodeURIComponent(receiveMatch[1]);
        const order = await dbGet(database, 'SELECT * FROM orders WHERE id = ?', orderId);
        if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
        if (user.role === 'customer' && Number(order.user_id) !== Number(user.id)) {
          throw new HttpError(403, 'Anda tidak dapat mengonfirmasi pesanan ini.');
        }
        if (user.role === 'owner') {
          throw new HttpError(403, 'Owner tidak dapat mengonfirmasi penerimaan pesanan.');
        }
        if (['Selesai', 'Dibatalkan'].includes(order.status)) {
          throw new HttpError(400, 'Pesanan ini sudah selesai atau dibatalkan.');
        }
        const body = await parseStoreJson(request);
        const proofPhoto = body.proofPhoto
          ? validateImageDataUrl(body.proofPhoto, 'Foto penerimaan')
          : '';
        const nowIso = new Date().toISOString();
        await dbRun(
          database,
          "UPDATE orders SET status = 'Selesai', proof_photo = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
          proofPhoto,
          orderId,
        );
        await dbRun(
          database,
          "UPDATE payments SET status = 'Lunas', paid_at = COALESCE(paid_at, ?), verified_by = COALESCE(verified_by, ?), verified_at = COALESCE(verified_at, ?), updated_at = CURRENT_TIMESTAMP WHERE order_id = ?",
          nowIso,
          user.id,
          nowIso,
          orderId,
        );
        await recordStatusHistory(
          orderId,
          order.status,
          'Selesai',
          user.id,
          'Pesanan diterima dan selesai.',
        );
        await writeAuditLog({
          userId: user.id,
          action: 'order_completed',
          entityType: 'orders',
          entityId: orderId,
          details: { paymentMethod: order.payment_method, total: Number(order.total_amount) },
          request,
        });
        return sendJson(response, 200, { orders: await listOrdersForUser(user) });
      }

      // [GET / PUT /api/store/settings] Pengaturan QRIS, nama merchant, & WA Admin
      if (path === '/api/store/settings') {
        if (request.method === 'GET') {
          return sendJson(response, 200, { settings: await getStoreSettings() });
        }
        if (request.method === 'PUT') {
          const user = await getCurrentUser(request);
          if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
          if (user.role !== 'admin') throw new HttpError(403, 'Akses hanya untuk Admin.');
          const body = await parseStoreJson(request);
          if (body.adminPhone !== undefined) {
            const adminPhone = String(body.adminPhone).replace(/\D/g, '').slice(0, 15);
            await dbRun(
              database,
              'UPDATE store_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?',
              adminPhone,
              'admin_phone',
            );
          }
          if (body.merchantName !== undefined) {
            const merchantName = String(body.merchantName).trim().slice(0, 80);
            await dbRun(
              database,
              'UPDATE store_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?',
              merchantName,
              'merchant_name',
            );
          }
          if (body.qrisImage !== undefined) {
            const qrisImage = validateImageDataUrl(body.qrisImage, 'Gambar QRIS');
            await dbRun(
              database,
              'UPDATE store_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?',
              qrisImage,
              'qris_image',
            );
          }
          return sendJson(response, 200, { settings: await getStoreSettings() });
        }
      }

      // [GET /api/store/audit-logs] Daftar catatan audit aktivitas (Admin & Owner)
      if (request.method === 'GET' && path === '/api/store/audit-logs') {
        const user = await getCurrentUser(request);
        if (!user) throw new HttpError(401, 'Silakan login untuk melanjutkan.');
        if (user.role !== 'admin' && user.role !== 'owner') {
          throw new HttpError(403, 'Akses hanya untuk Admin atau Owner.');
        }
        return sendJson(response, 200, { logs: await listAuditLogs() });
      }

      return sendJson(response, 404, { error: 'Endpoint toko tidak ditemukan.' });
    } catch (error) {
      if (error instanceof HttpError) {
        return sendJson(response, error.status, { error: error.message });
      }
      console.error('Store API error:', error);
      return sendJson(response, 500, { error: 'Terjadi kesalahan pada server.' });
    }
  };
}
