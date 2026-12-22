# Umi Barokah Shop

Aplikasi e-commerce berbasis web untuk **Umi Barokah Shop** dengan dukungan autentikasi berbasis peran (Pelanggan, Admin, Owner), katalog produk, keranjang, checkout, pembayaran QRIS/Tunai, pelacakan pesanan, pengelolaan stok, dashboard monitoring, dan laporan penjualan.

## Menjalankan aplikasi secara lokal

Gunakan **Node.js 22.13** atau lebih baru. Buat file `.env` dari `.env.example`, lalu isi pasangan `ADMIN_USERNAME`/`ADMIN_PASSWORD` dan `OWNER_USERNAME`/`OWNER_PASSWORD` dengan username terpisah dan password minimal 12 karakter. Jangan membagikan atau memasukkan file `.env` ke Git.

```powershell
Copy-Item .env.example .env
npm run dev
```

*(Di Windows PowerShell dengan Execution Policy ketat, gunakan `npm.cmd run dev`.)*

Server dev menjalankan aplikasi serta API di `http://localhost:5173`:
- `/api/auth/*`: registrasi, login (via username, email, atau nomor telepon), logout, profil, ganti password, dan manajemen akun Admin/Owner.
- `/api/store/*`: bootstrap katalog & pesanan, CRUD kategori & produk, penyesuaian stok, sinkronisasi keranjang, checkout, upload/verifikasi/tolak bukti QRIS, pembatalan otomatis setelah 24 jam, riwayat stok, audit log, dan pengaturan toko.

Seluruh data tersimpan di SQLite lokal (`data/umi-barokah.sqlite`) dan otomatis diisi data awal (5 kategori, 6 produk, pengaturan toko bawaan) saat dijalankan pertama kali.

## Deploy ke Vercel

Vercel menggunakan **Neon PostgreSQL** sebagai database terpusat (`api/auth/[...path].mjs` dan `api/store/[...path].mjs`). Hubungkan database Neon ke proyek Vercel, lalu tambahkan environment variables berikut untuk Production (dan Preview bila diperlukan):
- `DATABASE_URL`
- `ADMIN_USERNAME` dan `ADMIN_PASSWORD` (minimal 12 karakter)
- `OWNER_USERNAME` dan `OWNER_PASSWORD` (minimal 12 karakter)

Seluruh tabel (`users`, `sessions`, `categories`, `products`, `stock_histories`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `order_status_histories`, `audit_logs`, dan `store_settings`) beserta data awal dibuat otomatis pada permintaan API pertama. Jangan unggah `.env` atau membagikan nilai environment variables.

## Pengujian dan Build

```powershell
npm test
npm run build
```

Untuk menjalankan versi production secara lokal:

```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```

Atur `PORT` sesuai kebutuhan. Di production, jalankan di belakang HTTPS agar cookie sesi `Secure` terlindungi.

## Dokumentasi Skema Database

Lihat [Kamus-Data.md](Kamus-Data.md) untuk rincian seluruh 13 tabel database beserta tipe data dan batasannya.
