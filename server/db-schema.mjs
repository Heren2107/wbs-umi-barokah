/**
 * ============================================================================
 * server/db-schema.mjs — Skema Tabel Bisnis & Data Awal (Seed)
 * ============================================================================
 * Berisi definisi DDL untuk 11 tabel operasional (SQLite & PostgreSQL Neon)
 * serta data awal kategori, produk contoh, dan pengaturan toko.
 */

import { dbGet, dbRun } from './http-db.mjs';

// ============================================================================
// 1. Data Awal (Seed) Kategori, Produk, & Pengaturan Toko
// ============================================================================

export const defaultCategories = [
  {
    name: 'Sembako',
    description: 'Kebutuhan pokok harian keluarga seperti beras, telur, minyak, dan gula.',
  },
  { name: 'Makanan Instan', description: 'Mie instan dan makanan siap masak praktis.' },
  { name: 'Minuman', description: 'Kopi, teh, dan aneka minuman harian.' },
  { name: 'Kebutuhan Rumah', description: 'Perlengkapan kebersihan dan kebutuhan rumah tangga.' },
  { name: 'Bumbu Dapur', description: 'Bumbu masak dan penyedap masakan sehari-hari.' },
];

export const defaultProducts = [
  {
    id: 'beras-5kg',
    name: 'Beras pulen pilihan',
    category: 'Sembako',
    price: 72000,
    stock: 18,
    unit: '5 kg',
    image_path:
      'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=700&q=85',
    description:
      'Beras pulen berkualitas dengan tekstur lembut dan aroma harum, cocok untuk santapan keluarga setiap hari.',
  },
  {
    id: 'telur-1kg',
    name: 'Telur ayam negeri',
    category: 'Sembako',
    price: 28500,
    stock: 12,
    unit: '1 kg',
    image_path:
      'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=700&q=85',
    description:
      'Telur ayam negeri segar dengan cangkang bersih dan kuning telur utuh, siap untuk berbagai olahan masakan.',
  },
  {
    id: 'minyak-1l',
    name: 'Minyak goreng bersih',
    category: 'Sembako',
    price: 18500,
    stock: 8,
    unit: '1 liter',
    image_path:
      'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=700&q=85',
    description:
      'Minyak goreng jernih yang stabil untuk menumis maupun menggoreng agar hasil masakan tetap renyah.',
  },
  {
    id: 'kopi-umi',
    name: 'Kopi pilihan Umi',
    category: 'Minuman',
    price: 18500,
    stock: 5,
    unit: '250 g',
    image_path:
      'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=700&q=85',
    description:
      'Bubuk kopi panggang pilihan dengan aroma hangat dan rasa mantap untuk menemani pagi atau sore hari.',
  },
  {
    id: 'mie-instan',
    name: 'Mie instan favorit',
    category: 'Makanan Instan',
    price: 3500,
    stock: 30,
    unit: '1 bungkus',
    image_path:
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85',
    description:
      'Mie instan kenyal dengan bumbu gurih yang praktis disiapkan kapan saja sebagai menu cepat di rumah.',
  },
  {
    id: 'gula-1kg',
    name: 'Gula pasir putih',
    category: 'Sembako',
    price: 17500,
    stock: 14,
    unit: '1 kg',
    image_path:
      'https://images.unsplash.com/photo-1581441363689-1f3c3c414635?auto=format&fit=crop&w=700&q=85',
    description:
      'Gula pasir putih berbutir halus dan mudah larut, pas untuk minuman hangat, kue, maupun masakan harian.',
  },
];

export const defaultStoreSettings = {
  admin_phone: '081234567890',
  merchant_name: 'UMMI BAROKAH SHOP',
  qris_image: '',
};

// ============================================================================
// 2. Skema DDL SQLite (Pengembangan & Server Lokal)
// ============================================================================

export const sqliteStoreSchemaSql = `
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL CHECK (price > 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    image_path TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS stock_histories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    order_id TEXT,
    change_type TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
    stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS carts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (cart_id, product_id)
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    recipient_name TEXT NOT NULL,
    recipient_phone TEXT NOT NULL,
    fulfillment_type TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL CHECK (payment_method IN ('QRIS', 'Tunai')),
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    delivery_confirmed INTEGER NOT NULL DEFAULT 1,
    total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL,
    proof_photo TEXT NOT NULL DEFAULT '',
    payment_deadline TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0)
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (method IN ('QRIS', 'Tunai')),
    amount INTEGER NOT NULL CHECK (amount >= 0),
    status TEXT NOT NULL DEFAULT 'Belum Dibayar',
    proof_path TEXT NOT NULL DEFAULT '',
    payment_note TEXT NOT NULL DEFAULT '',
    proof_uploaded_at TEXT,
    rejection_reason TEXT NOT NULL DEFAULT '',
    verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    verified_at TEXT,
    paid_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS order_status_histories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status TEXT NOT NULL,
    changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL DEFAULT '',
    entity_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS store_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
  CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
  CREATE INDEX IF NOT EXISTS idx_stock_histories_product_id ON stock_histories(product_id);
  CREATE INDEX IF NOT EXISTS idx_order_status_histories_order_id ON order_status_histories(order_id);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
`;

// ============================================================================
// 3. Skema DDL PostgreSQL / Neon (Deployment Produksi Vercel)
// ============================================================================

export const postgresStoreStatements = [
  `CREATE TABLE IF NOT EXISTS categories (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     name VARCHAR(60) NOT NULL,
     description VARCHAR(255) NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS categories_name_lower_unique ON categories (lower(name))',
  `CREATE TABLE IF NOT EXISTS products (
     id VARCHAR(64) PRIMARY KEY,
     category_id BIGINT NOT NULL REFERENCES categories(id),
     name VARCHAR(120) NOT NULL,
     description VARCHAR(500) NOT NULL DEFAULT '',
     price INTEGER NOT NULL CHECK (price > 0),
     stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
     unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
     image_path TEXT NOT NULL DEFAULT '',
     is_active BOOLEAN NOT NULL DEFAULT TRUE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS stock_histories (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
     user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
     order_id VARCHAR(20),
     change_type VARCHAR(20) NOT NULL,
     quantity INTEGER NOT NULL CHECK (quantity > 0),
     stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
     stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
     note VARCHAR(255) NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS carts (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS cart_items (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     cart_id BIGINT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
     product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
     quantity INTEGER NOT NULL CHECK (quantity > 0),
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE (cart_id, product_id)
   )`,
  `CREATE TABLE IF NOT EXISTS orders (
     id VARCHAR(20) PRIMARY KEY,
     user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
     recipient_name VARCHAR(80) NOT NULL,
     recipient_phone VARCHAR(15) NOT NULL,
     fulfillment_type VARCHAR(30) NOT NULL,
     address VARCHAR(500) NOT NULL DEFAULT '',
     note VARCHAR(255) NOT NULL DEFAULT '',
     payment_method VARCHAR(5) NOT NULL CHECK (payment_method IN ('QRIS', 'Tunai')),
     subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
     delivery_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
     total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
     status VARCHAR(30) NOT NULL,
     proof_photo TEXT NOT NULL DEFAULT '',
     payment_deadline TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS order_items (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     order_id VARCHAR(20) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
     product_id VARCHAR(64) NOT NULL,
     product_name VARCHAR(120) NOT NULL,
     unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
     quantity INTEGER NOT NULL CHECK (quantity > 0),
     subtotal INTEGER NOT NULL CHECK (subtotal >= 0)
   )`,
  `CREATE TABLE IF NOT EXISTS payments (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     order_id VARCHAR(20) NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
     method VARCHAR(5) NOT NULL CHECK (method IN ('QRIS', 'Tunai')),
     amount INTEGER NOT NULL CHECK (amount >= 0),
     status VARCHAR(25) NOT NULL DEFAULT 'Belum Dibayar',
     proof_path TEXT NOT NULL DEFAULT '',
     payment_note VARCHAR(255) NOT NULL DEFAULT '',
     proof_uploaded_at TIMESTAMPTZ,
     rejection_reason VARCHAR(255) NOT NULL DEFAULT '',
     verified_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
     verified_at TIMESTAMPTZ,
     paid_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS order_status_histories (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     order_id VARCHAR(20) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
     from_status VARCHAR(30),
     to_status VARCHAR(30) NOT NULL,
     changed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
     reason VARCHAR(255) NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
     id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
     user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
     action VARCHAR(40) NOT NULL,
     entity_type VARCHAR(30) NOT NULL DEFAULT '',
     entity_id VARCHAR(64) NOT NULL DEFAULT '',
     details TEXT NOT NULL DEFAULT '{}',
     ip_address VARCHAR(45) NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  `CREATE TABLE IF NOT EXISTS store_settings (
     key VARCHAR(64) PRIMARY KEY,
     value TEXT NOT NULL DEFAULT '',
     updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
   )`,
  'CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id)',
  'CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)',
  'CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)',
  'CREATE INDEX IF NOT EXISTS idx_stock_histories_product_id ON stock_histories(product_id)',
  'CREATE INDEX IF NOT EXISTS idx_order_status_histories_order_id ON order_status_histories(order_id)',
  'CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at)',
];

// ============================================================================
// 4. Fungsi Seeding Data Awal (Idempoten — Aman Dipanggil Berulang)
// ============================================================================

export async function seedStoreData(database) {
  const categoryCount = await dbGet(database, 'SELECT COUNT(*) AS count FROM categories');
  if (Number(categoryCount?.count ?? 0) === 0) {
    for (const category of defaultCategories) {
      await dbRun(
        database,
        'INSERT INTO categories (name, description) VALUES (?, ?)',
        category.name,
        category.description,
      );
    }
  }

  const productCount = await dbGet(database, 'SELECT COUNT(*) AS count FROM products');
  if (Number(productCount?.count ?? 0) === 0) {
    for (const product of defaultProducts) {
      const category = await dbGet(
        database,
        'SELECT id FROM categories WHERE lower(name) = lower(?)',
        product.category,
      );
      if (!category) continue;
      await dbRun(
        database,
        'INSERT INTO products (id, category_id, name, description, price, stock, unit, image_path, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        product.id,
        Number(category.id),
        product.name,
        product.description,
        product.price,
        product.stock,
        product.unit,
        product.image_path,
        true,
      );
    }
  }

  for (const [key, value] of Object.entries(defaultStoreSettings)) {
    const existing = await dbGet(database, 'SELECT key FROM store_settings WHERE key = ?', key);
    if (!existing) {
      await dbRun(database, 'INSERT INTO store_settings (key, value) VALUES (?, ?)', key, value);
    }
  }
}
