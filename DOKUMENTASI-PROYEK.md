# Dokumentasi Struktur Proyek — Ummi Barokah Shop

Dokumen ini menjelaskan fungsi, jenis, dan peran dari **setiap folder dan file** di dalam repositori `wbs-umi-barokah` agar seluruh anggota tim (PM, UI/UX, Front-End, Back-End, dan QA) mudah memahami arsitektur aplikasi secara menyeluruh.

---

## 1. Gambaran Peta Folder (Ringkas)

```text
wbs-umi-barokah/
├── api/                 # [Backend Production] Entry point Vercel Serverless Functions
├── server/              # [Backend Inti] Logika API, autentikasi, skema DB, & unit test
├── src/                 # [Frontend] Kode antarmuka React + TypeScript + CSS
├── data/                # [Lokal / Otomatis] Database SQLite lokal (tidak masuk Git)
├── dist/                # [Hasil Build] Output produksi Vite (tidak masuk Git)
├── node_modules/        # [Dependensi] Pustaka npm terpasang (tidak masuk Git)
├── .git/                # [Version Control] Riwayat commit & konfigurasi Git
├── index.html           # [Frontend Entry] Kerangka HTML utama aplikasi
├── vite.config.mjs      # [Konfigurasi Build & Dev] Server lokal + middleware API
├── vercel.json          # [Konfigurasi Deploy] Pengaturan build di Vercel
├── package.json         # [Konfigurasi Proyek] Daftar skrip npm & dependensi
├── package-lock.json    # [Konfigurasi Proyek] Pengunci versi paket npm
├── tsconfig.json        # [Konfigurasi TypeScript] Aturan kompilasi & strict check
├── .env / .env.example  # [Konfigurasi Rahasia] Variabel kredensial & path database
├── .gitignore           # [Konfigurasi Git] Daftar file/folder yang diabaikan Git
├── .vercelignore        # [Konfigurasi Deploy] File yang tidak ikut diunggah ke Vercel
├── .prettierrc.json     # [Konfigurasi Format] Aturan kerapian kode otomatis
├── README.md            # [Dokumentasi] Panduan singkat instalasi & deploy
├── Kamus-Data.md        # [Dokumentasi] Rincian 13 tabel database & tipe data
└── DOKUMENTASI-PROYEK.md# [Dokumentasi] Dokumen ini (peta seluruh folder & file)
```

---

## 2. Pengelompokan Berdasarkan Jenis & Fungsi

### A. Sumber Kode Frontend (`src/` dan `index.html`)
Berisi seluruh tampilan web yang berjalan di browser pengguna (Pengunjung, Pelanggan, Admin, Owner). Dibangun dengan **React 19 + TypeScript + Vite 6**.

| File / Folder | Jenis | Fungsi Utama |
| :--- | :--- | :--- |
| `index.html` | HTML Entry | Kerangka halaman web utama, memuat font Google (*Plus Jakarta Sans*, *DM Sans*, *Manrope*), metadata SEO, ikon tab, dan elemen `<div id="root">` tempat React dirender. |
| `src/index.tsx` | TypeScript Entry | Titik awal (*bootstrap*) React yang memasang komponen `App` ke dalam `#root` di `index.html` dan memuat `styles.css`. |
| `src/App.tsx` | React Component Utama | Pusat seluruh halaman aplikasi: Katalog & Detail Produk, Login/Registrasi, Keranjang & Checkout, Pelacakan & Riwayat Pesanan, Dashboard Admin, Kelola Produk/Kategori/Stok/Pesanan/Pengguna/Audit Log, serta Dashboard & Laporan Penjualan Owner/Admin. |
| `src/routes.ts` | Konfigurasi Rute | Daftar URL setiap halaman (React Router) beserta peran yang boleh membukanya. Ubah file ini untuk menambah halaman atau mengganti URL. |
| `src/components/QrisCard.tsx` | React Component | Komponen kartu QRIS interaktif standar ASPI/Bank Indonesia: menampilkan QR dinamis atau gambar stiker toko, salin nominal, unduh QR, hitung mundur batas waktu bayar 24 jam, unggah bukti transfer, dan panduan bayar. |
| `src/components/QrisModal.tsx` | React Component | Jendela dialog (*modal*) untuk menampilkan pratinjau `QrisCard` secara layar penuh (misalnya dari halaman pengaturan Admin). |
| `src/utils/qris.ts` | Utility TypeScript | Logika teknis QRIS: perhitungan checksum `CRC-16/CCITT-FALSE`, pembentuk string payload EMVCo QRIS, pembuat gambar QR via `qrcode`, generator gambar PNG siap unduh (`canvas`), format Rupiah, dan pembuat tautan konfirmasi WhatsApp manual. |
| `src/utils/image.ts` | Utility TypeScript | Helper bersama untuk validasi jenis/ukuran gambar (maksimal 2 MB) dan kompresi gambar di browser menggunakan `Canvas` menjadi data URL JPEG sebelum dikirim ke API server. |
| `src/styles.css` | Stylesheet CSS | Gaya visual utama seluruh aplikasi (layout responsif HP/tablet/desktop, komponen kartu, tabel, modal, animasi transisi, cetak PDF, serta tema terang & gelap). |
| `src/qris.css` | Stylesheet CSS | Gaya visual khusus untuk komponen kartu QRIS (`QrisCard` dan `QrisModal`). |

---

### B. Sumber Kode Backend & API (`server/` dan `api/`)
Berisi seluruh logika server, keamanan autentikasi, otorisasi peran (**RBAC**), koneksi database, dan pengujian otomatis. Berjalan di **Node.js (v22.13+)**.

| File / Folder | Jenis | Fungsi Utama |
| :--- | :--- | :--- |
| `api/auth/index.mjs` | Vercel Serverless Function | Pintu masuk produksi di Vercel untuk semua endpoint autentikasi (`/api/auth/*`), diarahkan oleh `rewrites` di `vercel.json`. Meneruskan request ke `server/auth-neon.mjs`. |
| `api/store/index.mjs` | Vercel Serverless Function | Pintu masuk produksi di Vercel untuk semua endpoint data toko (`/api/store/*`), diarahkan oleh `rewrites` di `vercel.json`. Menggunakan runtime Neon PostgreSQL dan meneruskan request ke `server/store-api.mjs`. |
| `server/http-db.mjs` | Shared Backend Helper | Utilitas bersama untuk seluruh modul server: wrapper query lintas database (`dbGet`, `dbAll`, `dbRun` untuk SQLite & Neon), parsing body JSON dengan batas ukuran, helper cookie/hash token, response JSON aman, dan kelas `HttpError`. |
| `server/db-schema.mjs` | Database Schema & Seed | Definisi DDL pembuatan 11 tabel bisnis untuk **SQLite** dan **PostgreSQL (Neon)** (`categories`, `products`, `stock_histories`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `order_status_histories`, `audit_logs`, `store_settings`) beserta fungsi `seedStoreData` untuk mengisi 5 kategori & 6 produk awal secara otomatis. |
| `server/auth.mjs` | Auth API Handler | Menangani seluruh logika `/api/auth/*`: registrasi pelanggan, login via username/email/telepon, pembatasan login gagal (8× / 15 menit), hashing password `scrypt`, cookie sesi `HttpOnly`, logout, ubah profil & password, pengelolaan akun Admin/Owner, serta pencatatan ke `audit_logs`. |
| `server/auth-sqlite.mjs` | Adapter Database Lokal | Menginisialisasi database **SQLite** (`node:sqlite`), membuat tabel `users` & `sessions`, menjalankan migrasi kolom, membuat tabel bisnis + seed awal, dan mem-provision akun Admin/Owner dari file `.env`. |
| `server/auth-neon.mjs` | Adapter Database Cloud | Menginisialisasi koneksi **Neon PostgreSQL** (`@neondatabase/serverless`) di Vercel, membuat seluruh tabel otomatis saat request pertama, seeding awal, dan provisioning akun Admin/Owner dari Environment Variables Vercel. |
| `server/store-api.mjs` | Store API Handler | Menangani seluruh logika `/api/store/*`: bootstrap katalog/pesanan, CRUD kategori & produk, penyesuaian stok (`add`/`subtract`/`set`) + riwayat stok, sinkronisasi keranjang, checkout & reservasi stok, upload/verifikasi/tolak bukti QRIS, pengambilan gambar bukti per pesanan (`GET /api/store/orders/:id/payment-proof` dan `/receipt-photo`; daftar pesanan hanya memuat URL-nya), foto produk unggahan (`GET /api/store/products/:id/image`, publik), pembatalan & auto-batal 24 jam, pengaturan toko, serta audit log dengan pemeriksaan RBAC di server. |
| `server/index.mjs` | Production HTTP Server | Server Node.js mandiri untuk menjalankan versi produksi secara lokal (`npm start`): melayani file statis hasil build dari `dist/` sekaligus API `/api/auth/*` dan `/api/store/*`. |
| `server/auth.test.mjs` | Automated Test | Pengujian otomatis (`node --test`) untuk seluruh alur autentikasi, migrasi kolom database lama, manajemen akun Admin, dan sesi. |
| `server/store.test.mjs` | Automated Test | Pengujian otomatis (`node --test`) untuk seluruh alur toko: bootstrap seed, keranjang DB, checkout & potong stok, upload/verifikasi QRIS, CRUD kategori, penyesuaian stok, pembatalan & restock, pengaturan toko, dan audit log. |

---

### C. Konfigurasi Proyek, Build, & Deployment
File pengaturan yang mengatur cara proyek dijalankan, dikompilasi, diformat, dan di-deploy.

| File | Jenis | Masuk Git? | Fungsi Utama |
| :--- | :--- | :---: | :--- |
| `package.json` | Konfigurasi npm | Ya | Menyimpan identitas proyek, syarat versi Node.js (`>=22.13.0`), daftar dependensi (`react`, `react-router`, `lucide-react`, `qrcode`, `@neondatabase/serverless`, `vite`, `typescript`, `prettier`), serta perintah skrip (`dev`, `build`, `test`, `start`, `format`). |
| `package-lock.json` | Lockfile npm | Ya | Mengunci versi eksak seluruh paket beserta sub-dependensinya agar semua laptop tim dan server Vercel memasang versi yang identik. |
| `vite.config.mjs` | Konfigurasi Vite | Ya | Mengatur bundler Vite untuk pengembangan lokal (`npm run dev`), memuat `.env`, dan memasang middleware lokal `/api/auth/*` serta `/api/store/*` langsung di port `5173` tanpa perlu menjalankan 2 server terpisah. |
| `tsconfig.json` | Konfigurasi TypeScript | Ya | Mengatur aturan pemeriksaan tipe TypeScript (`strict: true`, target `ES2022`, JSX React) untuk seluruh kode di folder `src/`. |
| `vercel.json` | Konfigurasi Vercel | Ya | Memberi tahu Vercel perintah build (`npm run build`), folder output frontend (`dist`), dan rewrite semua URL selain `/api/*` ke `index.html` agar halaman tetap terbuka saat di-refresh. |
| `.env.example` | Template Environment | Ya | Contoh daftar variabel lingkungan (`DB_PATH`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `OWNER_USERNAME`, `OWNER_PASSWORD`) sebagai panduan bagi anggota tim. |
| `.env` | Variabel Rahasia Lokal | **Tidak** | Berisi kredensial Admin/Owner lokal dan lokasi database SQLite di laptop masing-masing. **Jangan pernah di-commit ke Git.** |
| `.gitignore` | Aturan Git | Ya | Mencegah file rahasia & folder hasil generate (`.env`, `data/`, `dist/`, `node_modules/`, `.vercel`, `*.tsbuildinfo`) ikut terkirim ke GitHub. |
| `.vercelignore` | Aturan Vercel | Ya | Mencegah file lokal yang tidak diperlukan (`.env*`, `data/`, `dist/`, `node_modules/`) ikut terunggah saat deploy ke Vercel. |
| `.prettierrc.json` | Konfigurasi Formatter | Ya | Aturan gaya penulisan kode otomatis (*Prettier*): lebar baris 100 karakter, tanda kutip tunggal (`singleQuote: true`), dan koma akhir (`trailingComma: "all"`). |

---

### D. Folder & File Otomatis / Generated (Jangan Diedit Manual)
Folder dan file berikut dibuat otomatis oleh sistem/tools dan **tidak masuk ke Git** (kecuali `.git/` yang merupakan metadata Git sendiri).

| Folder / File | Jenis | Keterangan |
| :--- | :--- | :--- |
| `node_modules/` | Dependensi Terpasang | Berisi seluruh kode library eksternal hasil `npm install`. Dapat dibuat ulang kapan saja dengan menjalankan `npm install`. |
| `data/` | Database Lokal | Berisi file `umi-barokah.sqlite` yang terbuat otomatis saat menjalankan `npm run dev` atau `npm start` di laptop lokal. |
| `dist/` | Output Build Produksi | Berisi file HTML, CSS, dan JS hasil optimasi (`npm run build`) yang siap disajikan di server produksi/Vercel. |
| `tsconfig.tsbuildinfo` | Cache Kompilasi | Cache internal TypeScript untuk mempercepat perintah `tsc -b` berikutnya. |
| `.git/` | Metadata Git | Folder tersembunyi tempat Git menyimpan riwayat commit, branch, dan alamat remote GitHub. **Jangan diubah atau dihapus manual.** |

---

### E. Dokumentasi Proyek

| File | Fungsi Utama |
| :--- | :--- |
| `README.md` | Panduan cepat cara menjalankan aplikasi di lokal, variabel deploy Vercel, dan perintah pengujian. |
| `Kamus-Data.md` | Spesifikasi rinci seluruh 13 tabel database (nama kolom, tipe SQLite & Neon PostgreSQL, batasan, dan relasi). |
| `DOKUMENTASI-PROYEK.md` | Peta lengkap seluruh folder dan file proyek beserta jenis dan fungsinya (dokumen ini). |

---

## 3. Alur Singkat Komunikasi Kode (Untuk Presentasi)

1. **Pengguna membuka browser** → `index.html` memuat `src/index.tsx` → merender `src/App.tsx`.
2. **Saat aplikasi butuh data / login** → `src/App.tsx` mengirim `fetch('/api/auth/...')` atau `fetch('/api/store/...')`.
3. **Di Laptop Lokal (`npm run dev`)** → `vite.config.mjs` meneruskan request ke `server/auth.mjs` / `server/store-api.mjs` yang membaca/menulis ke **`data/umi-barokah.sqlite`** lewat `server/auth-sqlite.mjs`.
4. **Di Online (`Vercel`)** → `api/auth/index.mjs` dan `api/store/index.mjs` meneruskan request ke `server/auth.mjs` / `server/store-api.mjs` yang membaca/menulis ke **Neon PostgreSQL** lewat `server/auth-neon.mjs`.
