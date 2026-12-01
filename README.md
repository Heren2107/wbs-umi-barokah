# Umi Barokah Shop

## Menjalankan aplikasi

Gunakan Node.js 22.13 atau lebih baru. Buat file `.env` dari `.env.example`, lalu isi pasangan `ADMIN_USERNAME`/`ADMIN_PASSWORD` dan `OWNER_USERNAME`/`OWNER_PASSWORD` dengan username terpisah dan password minimal 12 karakter. Jangan membagikan atau memasukkan file `.env` ke Git.

```powershell
Copy-Item .env.example .env
npm run dev
```

Server dev menjalankan aplikasi dan API login di `http://localhost:5173`. Pengunjung dapat melihat katalog tanpa login; login atau pendaftaran pelanggan diminta saat menambahkan barang ke keranjang. Pendaftaran meminta nama, username, email, nomor telepon, dan password; pelanggan bisa login menggunakan username, email, atau nomor telepon. Akun admin dan owner hanya dibuat dari konfigurasi server. Data akun dan sesi disimpan dalam SQLite di `data/umi-barokah.sqlite`.

Katalog menampilkan maksimal 12 produk per halaman dan pencarian juga memeriksa deskripsi produk. Setiap produk menampilkan deskripsi ringkas serta deskripsi lengkap pada detail produk. Admin dapat mengisi deskripsi saat menambahkan produk, mengubah deskripsi produk lama, dan mengaktifkan atau menonaktifkan produk; pelanggan tidak dapat menambahkan produk yang nonaktif atau kehabisan stok ke keranjang.

## Deploy ke Vercel

Vercel menggunakan Neon PostgreSQL untuk menyimpan akun dan sesi. Hubungkan database Neon ke proyek, lalu tambahkan `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `OWNER_USERNAME`, dan `OWNER_PASSWORD` sebagai environment variables di Vercel untuk Production (dan Preview bila diperlukan). Password admin/owner harus minimal 12 karakter. Jangan unggah `.env` atau membagikan nilai environment variables.

Vercel membuat tabel akun dan sesi secara otomatis pada permintaan API pertama. Akun yang sudah ada di SQLite lokal tidak otomatis dipindahkan; pelanggan perlu mendaftar kembali di situs online. Data katalog, QRIS, dan pesanan tetap berada di `localStorage` browser.

Untuk menjalankan versi production secara lokal:

```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```

Atur `PORT` sesuai kebutuhan. Di production, letakkan server di belakang HTTPS agar cookie sesi `Secure` terlindungi.

## Batasan penyimpanan aplikasi saat ini

Login dan role divalidasi oleh server. Data katalog, QRIS, dan pesanan yang sudah ada masih disimpan di browser (`localStorage`), sehingga belum tersinkron antarperangkat atau menjadi sumber data server. Sebelum digunakan untuk operasi multi-perangkat/produksi, data bisnis perlu dipindahkan ke API server dengan pemeriksaan role dan kepemilikan pesanan di server.
