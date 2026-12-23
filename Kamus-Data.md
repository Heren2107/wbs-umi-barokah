# 4.2 Kamus Data

Dokumen ini menjelaskan entitas, atribut, tipe data, dan ketentuan penyimpanan yang digunakan pada **Ummi Barokah Shop** sesuai implementasi aktual database (`server/db-schema.mjs`, `server/auth-sqlite.mjs`, dan `server/auth-neon.mjs`).

## Ruang Lingkup Penyimpanan

- **Seluruh data akun, sesi, katalog, keranjang, pesanan, pembayaran, riwayat stok, riwayat status, audit log, dan pengaturan toko** disimpan di database relasional: **SQLite** untuk server lokal (`data/umi-barokah.sqlite`) dan **Neon PostgreSQL** untuk deployment Vercel.
- **Preferensi tema antarmuka (`light`/`dark`)** disimpan secara lokal di `localStorage` browser dengan kunci `umi-theme`.
- Seluruh tabel bisnis dibuat otomatis saat server/Vercel pertama kali berjalan, lengkap dengan data awal (*seed*): 5 kategori, 6 produk, dan pengaturan toko bawaan.
- Nominal uang dinyatakan sebagai bilangan bulat dalam **Rupiah (IDR)** tanpa pecahan.

---

## 1. Pengguna (`users`)

Menyimpan akun Pelanggan, Admin, dan Owner beserta peran dan status akun. Password tidak pernah disimpan sebagai teks biasa.

| Atribut                        | Tipe Data                                              | Deskripsi dan Ketentuan                                                                                                                           |
| ------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                           | SQLite `INTEGER`, Neon `BIGINT` (PK)                   | Kunci utama yang dibuat otomatis.                                                                                                                 |
| `display_name` (`displayName`) | `TEXT` / `VARCHAR`                                     | Nama yang ditampilkan. Panjang 2–80 karakter.                                                                                                     |
| `login_id` (`loginId`)         | `TEXT` (UQ, case-insensitive)                          | Username untuk login. Panjang 3–32 karakter; hanya huruf, angka, titik, garis bawah, atau tanda hubung.                                           |
| `password_hash`                | `TEXT`                                                 | Hash password dengan salt menggunakan `scrypt`. Tidak pernah dikirim ke antarmuka.                                                                |
| `role`                         | `TEXT`                                                 | Peran akun: `customer`, `admin`, atau `owner`. Dibatasi oleh `CHECK` di database.                                                                 |
| `phone`                        | `TEXT` / `null` (UQ)                                   | Nomor telepon yang dinormalisasi menjadi digit (unik jika diisi). Registrasi 8–15 digit; profil/admin 10–15 digit.                                |
| `email`                        | `TEXT` / `null` (UQ, case-insensitive)                 | Alamat email valid, maksimal 254 karakter.                                                                                                        |
| `address`                      | `TEXT`                                                 | Alamat pelanggan, maksimal 500 karakter. Default string kosong.                                                                                   |
| `is_active` (`isActive`)       | SQLite `INTEGER` (`0`/`1`), Neon `BOOLEAN`             | Status akun aktif. Akun nonaktif tidak dapat login atau memakai sesi. Default aktif.                                                              |
| `created_at` (`createdAt`)     | SQLite `TEXT`, Neon `TIMESTAMPTZ`                      | Waktu pembuatan akun. Default dibuat oleh database.                                                                                               |

---

## 2. Sesi Login (`sessions`)

Token sesi asli berada pada cookie HTTP-only (`umi_session`); database hanya menyimpan hash token.

| Atribut      | Tipe Data                                  | Deskripsi dan Ketentuan                                                                  |
| ------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `token_hash` | `TEXT` (PK)                                | Hash SHA-256 token sesi. Token asli tidak disimpan di database.                          |
| `user_id`    | SQLite `INTEGER`, Neon `BIGINT` (FK)       | Pemilik sesi; mengacu ke `users.id` (`ON DELETE CASCADE`).                               |
| `expires_at` | SQLite `INTEGER`, Neon `BIGINT`            | Waktu kedaluwarsa dalam milidetik Unix. Masa berlaku sesi adalah 7 hari.                 |

---

## 3. Kategori (`categories`)

Pengelompokan produk untuk filter katalog.

| Atribut       | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| ------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`          | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                                                   |
| `name`        | `TEXT` / `VARCHAR(60)` (UQ)                | Nama kategori unik (tanpa membedakan huruf besar/kecil). Default: `Sembako`, `Makanan Instan`, `Minuman`, `Kebutuhan Rumah`, `Bumbu Dapur`. |
| `description` | `TEXT` / `VARCHAR(255)`                    | Deskripsi singkat kategori.                                                             |
| `created_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu data dibuat.                                                                      |
| `updated_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu data terakhir diubah.                                                             |

---

## 4. Produk (`products`)

Data katalog produk toko.

| Atribut       | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| ------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`          | `TEXT` / `VARCHAR(64)` (PK)                | ID unik produk (slug tetap untuk produk awal, atau `produk-<timestamp>-<hex>`).         |
| `category_id` | SQLite `INTEGER`, Neon `BIGINT` (FK)       | Mengacu ke `categories.id`.                                                             |
| `name`        | `TEXT` / `VARCHAR(120)`                    | Nama produk (2–120 karakter).                                                           |
| `description` | `TEXT` / `VARCHAR(500)`                    | Deskripsi produk (10–500 karakter jika diisi/diedit).                                   |
| `price`       | `INTEGER`                                  | Harga jual satuan dalam Rupiah (`CHECK (price > 0)`).                                   |
| `stock`       | `INTEGER`                                  | Stok tersedia (`CHECK (stock >= 0)`). Stok 0 = habis; di bawah 5 = menipis.             |
| `unit`        | `TEXT` / `VARCHAR(30)`                     | Satuan/ukuran produk (mis. `5 kg`, `1 pcs`). Default `pcs`.                             |
| `image_path`  | `TEXT`                                     | URL gambar atau data URL gambar produk.                                                 |
| `is_active`   | SQLite `INTEGER` (`0`/`1`), Neon `BOOLEAN` | Status tampil di katalog. Produk nonaktif tidak dapat dibeli. Default aktif.            |
| `created_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu data dibuat.                                                                      |
| `updated_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu data terakhir diubah.                                                             |

---

## 5. Riwayat Stok (`stock_histories`)

Catatan setiap perubahan stok produk, baik dari Admin maupun transaksi pesanan otomatis.

| Atribut        | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| -------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`           | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                                                   |
| `product_id`   | `TEXT` / `VARCHAR(64)` (FK)                | Mengacu ke `products.id` (`ON DELETE CASCADE`).                                         |
| `user_id`      | SQLite `INTEGER`, Neon `BIGINT` (FK, null) | Pelaku perubahan (`users.id`); `NULL` jika otomatis oleh sistem.                        |
| `order_id`     | `TEXT` / `VARCHAR(20)` (null)              | ID pesanan terkait jika perubahan berasal dari checkout/pembatalan.                     |
| `change_type`  | `TEXT` / `VARCHAR(20)`                     | Jenis: `add`, `subtract`, `order_placed`, atau `order_cancelled`.                       |
| `quantity`     | `INTEGER`                                  | Jumlah unit berubah (`CHECK (quantity > 0)`).                                           |
| `stock_before` | `INTEGER`                                  | Jumlah stok sebelum perubahan (`>= 0`).                                                 |
| `stock_after`  | `INTEGER`                                  | Jumlah stok sesudah perubahan (`>= 0`).                                                 |
| `note`         | `TEXT` / `VARCHAR(255)`                    | Keterangan/alasan perubahan stok.                                                       |
| `created_at`   | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu pencatatan.                                                                       |

---

## 6. Keranjang (`carts`) dan Item Keranjang (`cart_items`)

Keranjang belanja pelanggan yang tersimpan persisten di database.

### `carts`

| Atribut      | Tipe Data                                    | Deskripsi dan Ketentuan                                       |
| ------------ | -------------------------------------------- | ------------------------------------------------------------- |
| `id`         | SQLite `INTEGER`, Neon `BIGINT` (PK)         | Kunci utama otomatis.                                         |
| `user_id`    | SQLite `INTEGER`, Neon `BIGINT` (FK, UQ)     | Pemilik keranjang (`users.id`); 1 pelanggan = 1 keranjang.    |
| `created_at` | SQLite `TEXT`, Neon `TIMESTAMPTZ`            | Waktu dibuat.                                                 |
| `updated_at` | SQLite `TEXT`, Neon `TIMESTAMPTZ`            | Waktu terakhir diperbarui.                                    |

### `cart_items`

| Atribut      | Tipe Data                                  | Deskripsi dan Ketentuan                                       |
| ------------ | ------------------------------------------ | ------------------------------------------------------------- |
| `id`         | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                         |
| `cart_id`    | SQLite `INTEGER`, Neon `BIGINT` (FK)       | Mengacu ke `carts.id` (`ON DELETE CASCADE`).                  |
| `product_id` | `TEXT` / `VARCHAR(64)` (FK)                | Mengacu ke `products.id` (`UNIQUE (cart_id, product_id)`).    |
| `quantity`   | `INTEGER`                                  | Jumlah unit di keranjang (`> 0`, dibatasi stok tersedia).     |
| `created_at` | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu dibuat.                                                 |
| `updated_at` | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu terakhir diperbarui.                                    |

---

## 7. Pesanan (`orders`)

Data induk setiap transaksi pembelian pelanggan.

| Atribut              | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| -------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`                 | `TEXT` / `VARCHAR(20)` (PK)                | Nomor pesanan unik berawalan `UB-` (mis. `UB-204107`).                                  |
| `user_id`            | SQLite `INTEGER`, Neon `BIGINT` (FK, null) | Pelanggan pemilik pesanan (`users.id`, `ON DELETE SET NULL`).                           |
| `recipient_name`     | `TEXT` / `VARCHAR(80)`                     | Salinan nama penerima saat checkout.                                                    |
| `recipient_phone`    | `TEXT` / `VARCHAR(15)`                     | Salinan nomor telepon penerima saat checkout.                                           |
| `fulfillment_type`   | `TEXT` / `VARCHAR(30)`                     | Metode layanan: `Ambil di toko` atau `Diantar manual`.                                  |
| `address`            | `TEXT` / `VARCHAR(500)`                    | Alamat tujuan (wajib jika `Diantar manual`).                                            |
| `note`               | `TEXT` / `VARCHAR(255)`                    | Catatan pesanan opsional.                                                               |
| `payment_method`     | `TEXT` / `VARCHAR(5)`                      | Metode pembayaran: `QRIS` atau `Tunai` (`CHECK`).                                       |
| `subtotal`           | `INTEGER`                                  | Jumlah harga seluruh barang dalam Rupiah (`>= 0`).                                      |
| `delivery_confirmed` | SQLite `INTEGER` (`0`/`1`), Neon `BOOLEAN` | Penanda pengantaran manual telah dikonfirmasi Admin.                                    |
| `total_amount`       | `INTEGER`                                  | Total tagihan pesanan dalam Rupiah (`>= 0`).                                            |
| `status`             | `TEXT` / `VARCHAR(30)`                     | Status: `Menunggu pembayaran`, `Menunggu konfirmasi`, `Diproses`, `Siap diambil`, `Selesai`, atau `Dibatalkan`. |
| `proof_photo`        | `TEXT`                                     | Foto bukti penerimaan barang (data URL gambar, maks. 2 MB) saat selesai.                |
| `payment_deadline`   | SQLite `TEXT`, Neon `TIMESTAMPTZ` (null)   | Batas pembayaran QRIS (**24 jam** setelah pesanan dibuat); otomatis batal jika lewat.   |
| `created_at`         | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu pesanan dibuat.                                                                   |
| `updated_at`         | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu perubahan status terakhir.                                                        |

---

## 8. Detail Pesanan (`order_items`)

Rincian produk dalam setiap pesanan (snapshot harga & nama saat transaksi).

| Atribut        | Tipe Data                                  | Deskripsi dan Ketentuan                                  |
| -------------- | ------------------------------------------ | -------------------------------------------------------- |
| `id`           | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                    |
| `order_id`     | `TEXT` / `VARCHAR(20)` (FK)                | Mengacu ke `orders.id` (`ON DELETE CASCADE`).            |
| `product_id`   | `TEXT` / `VARCHAR(64)`                     | ID produk saat pesanan dibuat.                           |
| `product_name` | `TEXT` / `VARCHAR(120)`                    | Snapshot nama produk saat transaksi.                     |
| `unit_price`   | `INTEGER`                                  | Snapshot harga satuan saat transaksi (Rupiah).           |
| `quantity`     | `INTEGER`                                  | Jumlah unit dibeli (`> 0`).                              |
| `subtotal`     | `INTEGER`                                  | `unit_price * quantity`.                                 |

---

## 9. Pembayaran (`payments`)

Catatan pembayaran dan verifikasi untuk setiap pesanan (relasi 1:1 dengan `orders`).

| Atribut            | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| ------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`               | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                                                   |
| `order_id`         | `TEXT` / `VARCHAR(20)` (FK, UQ)            | Mengacu ke `orders.id` (`ON DELETE CASCADE`).                                           |
| `method`           | `TEXT` / `VARCHAR(5)`                      | `QRIS` atau `Tunai` (`CHECK`).                                                          |
| `amount`           | `INTEGER`                                  | Nominal pembayaran dalam Rupiah (`>= 0`).                                               |
| `status`           | `TEXT` / `VARCHAR(25)`                     | `Belum Dibayar`, `Menunggu Verifikasi`, `Lunas`, atau `Ditolak`.                        |
| `proof_path`       | `TEXT`                                     | Bukti pembayaran QRIS (data URL gambar, maks. 2 MB). Dikosongkan jika ditolak.          |
| `payment_note`     | `TEXT` / `VARCHAR(255)`                    | Catatan pembayaran opsional dari pelanggan.                                             |
| `proof_uploaded_at`| SQLite `TEXT`, Neon `TIMESTAMPTZ` (null)   | Waktu bukti diunggah.                                                                   |
| `rejection_reason` | `TEXT` / `VARCHAR(255)`                    | Alasan penolakan bukti QRIS oleh Admin.                                                 |
| `verified_by`      | SQLite `INTEGER`, Neon `BIGINT` (FK, null) | ID Admin yang memverifikasi/menolak (`users.id`).                                       |
| `verified_at`      | SQLite `TEXT`, Neon `TIMESTAMPTZ` (null)   | Waktu verifikasi/penolakan.                                                             |
| `paid_at`          | SQLite `TEXT`, Neon `TIMESTAMPTZ` (null)   | Waktu pembayaran dinyatakan lunas.                                                      |
| `created_at`       | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu dibuat.                                                                           |
| `updated_at`       | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu terakhir diperbarui.                                                              |

---

## 10. Riwayat Status Pesanan (`order_status_histories`)

Linimasa perubahan status pesanan.

| Atribut       | Tipe Data                                  | Deskripsi dan Ketentuan                                  |
| ------------- | ------------------------------------------ | -------------------------------------------------------- |
| `id`          | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                    |
| `order_id`    | `TEXT` / `VARCHAR(20)` (FK)                | Mengacu ke `orders.id` (`ON DELETE CASCADE`).            |
| `from_status` | `TEXT` / `VARCHAR(30)` (null)              | Status sebelumnya (`NULL` untuk status awal).            |
| `to_status`   | `TEXT` / `VARCHAR(30)`                     | Status baru pesanan.                                     |
| `changed_by`  | SQLite `INTEGER`, Neon `BIGINT` (FK, null) | Pelaku (`users.id`), `NULL` jika otomatis oleh sistem.   |
| `reason`      | `TEXT` / `VARCHAR(255)`                    | Keterangan/alasan perubahan status.                      |
| `created_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu perubahan.                                         |

---

## 11. Audit Log (`audit_logs`)

Rekaman aktivitas penting terkait produk, pesanan, pembayaran, dan kategori.

| Atribut       | Tipe Data                                  | Deskripsi dan Ketentuan                                                                 |
| ------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `id`          | SQLite `INTEGER`, Neon `BIGINT` (PK)       | Kunci utama otomatis.                                                                   |
| `user_id`     | SQLite `INTEGER`, Neon `BIGINT` (FK, null) | Pelaku aktivitas (`users.id`), `NULL` jika oleh sistem.                                 |
| `action`      | `TEXT` / `VARCHAR(40)`                     | Kode aksi (mis. `order_created`, `payment_approved`, `payment_rejected`, `order_cancelled`, `order_completed`, `product_created`). |
| `entity_type` | `TEXT` / `VARCHAR(30)`                     | Nama tabel terdampak (mis. `orders`, `payments`, `products`, `categories`).             |
| `entity_id`   | `TEXT` / `VARCHAR(64)`                     | ID data yang terdampak.                                                                 |
| `details`     | `TEXT`                                     | Detail tambahan dalam format string JSON (kompatibel SQLite & PostgreSQL).              |
| `ip_address`  | `TEXT` / `VARCHAR(45)`                     | Alamat IP pelaku.                                                                       |
| `created_at`  | SQLite `TEXT`, Neon `TIMESTAMPTZ`          | Waktu kejadian.                                                                         |

---

## 12. Pengaturan Toko (`store_settings`)

Konfigurasi toko yang tersimpan terpusat di database.

| Atribut      | Tipe Data                         | Deskripsi dan Ketentuan                                                      |
| ------------ | --------------------------------- | ---------------------------------------------------------------------------- |
| `key`        | `TEXT` / `VARCHAR(64)` (PK)       | Kunci pengaturan: `admin_phone`, `merchant_name`, atau `qris_image`.         |
| `value`      | `TEXT`                            | Nilai pengaturan (untuk `qris_image` berupa data URL gambar maks. 2 MB).     |
| `updated_at` | SQLite `TEXT`, Neon `TIMESTAMPTZ` | Waktu terakhir diperbarui.                                                   |

---

## 13. Preferensi Tampilan (Client-Side `localStorage`)

| Atribut | Tipe Data | Kunci         | Deskripsi dan Ketentuan              |
| ------- | --------- | ------------- | ------------------------------------ |
| `theme` | `string`  | `umi-theme`   | Tema antarmuka: `light` atau `dark`. |
