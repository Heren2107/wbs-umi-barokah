# 4.2 Kamus Data

Dokumen ini menjelaskan entitas, atribut, tipe data, dan ketentuan penyimpanan yang digunakan pada Umi Barokah Shop. Kamus data disusun berdasarkan implementasi aplikasi saat ini, bukan rancangan database yang belum diterapkan.

## Ruang Lingkup Penyimpanan

- **Akun pengguna dan sesi login** disimpan di database: SQLite untuk server lokal dan Neon PostgreSQL untuk deployment Vercel.
- **Produk, pesanan, pengaturan toko, dan preferensi tampilan** disimpan di `localStorage` browser dalam bentuk JSON. Data tersebut belum tersinkron antarperangkat atau antarbrowser.
- **Keranjang belanja** hanya disimpan sementara di state aplikasi dan tidak bertahan setelah aplikasi dimuat ulang.
- Nama tipe pada tabel mencantumkan tipe aplikasi JavaScript/TypeScript dan, jika relevan, tipe kolom database. Tipe database dapat berbeda antara SQLite dan Neon.
- `id` pengguna merupakan kunci utama database. ID produk dan pesanan merupakan string yang dibuat oleh aplikasi. Item pesanan tersimpan di dalam pesanan, bukan sebagai tabel tersendiri.

## Detail Pesanan

Detail produk yang dibeli disimpan sebagai elemen array `items` di dalam entitas **Pesanan**.

| Atribut     | Tipe Data                 | Deskripsi dan Ketentuan                                                                                           |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `productId` | `string` / `TEXT`         | ID produk saat pesanan dibuat. Mengacu secara logis pada `Produk.id`, tetapi tidak memiliki foreign key database. |
| `name`      | `string` / `TEXT`         | Nama produk saat transaksi; disimpan sebagai snapshot agar rincian pesanan tetap terbaca.                         |
| `quantity`  | `number` / bilangan bulat | Jumlah unit yang dibeli. Nilai minimal 1.                                                                         |
| `price`     | `number` / bilangan bulat | Harga satuan produk saat transaksi dalam rupiah; disimpan sebagai snapshot.                                       |

## Keranjang Belanja

Keranjang direpresentasikan sebagai objek `Record<string, number>` di state aplikasi dan tidak disimpan di database maupun `localStorage`.

| Atribut             | Tipe Data                 | Deskripsi dan Ketentuan                                              |
| ------------------- | ------------------------- | -------------------------------------------------------------------- |
| `productId` (kunci) | `string`                  | ID produk yang dipilih.                                              |
| `quantity` (nilai)  | `number` / bilangan bulat | Jumlah produk di keranjang; dibatasi oleh stok produk yang tersedia. |

## Pengaturan Toko

Pengaturan berikut disimpan terpisah di `localStorage`.

| Atribut        | Tipe Data | Kunci Penyimpanan   | Deskripsi dan Ketentuan                                                                                           |
| -------------- | --------- | ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `adminPhone`   | `string`  | `umi-admin-phone`   | Nomor WhatsApp admin untuk konfirmasi pembayaran.                                                                 |
| `merchantName` | `string`  | `umi-merchant-name` | Nama usaha yang ditampilkan pada informasi QRIS.                                                                  |
| `qrisImage`    | `string`  | `umi-qris-image`    | Gambar QRIS khusus dalam bentuk data URL gambar; string kosong berarti memakai QRIS digital yang dibuat aplikasi. |

## Pengguna

Data akun disimpan pada tabel `users`. Nama kolom database menggunakan `snake_case`; API mengubah sebagian atribut menjadi `camelCase`. Password tidak pernah disimpan sebagai teks biasa.

| Atribut                        | Tipe Data                                              | Deskripsi dan Ketentuan                                                                                                                          |
| ------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                           | `number` / SQLite `INTEGER`, Neon `BIGINT`             | Kunci utama yang dibuat otomatis.                                                                                                                |
| `display_name` (`displayName`) | `string` / `TEXT`                                      | Nama yang ditampilkan. Panjang 2–80 karakter.                                                                                                    |
| `login_id` (`loginId`)         | `string` / `TEXT`                                      | Username untuk login; unik tanpa membedakan huruf besar/kecil. Username 3–32 karakter, hanya huruf, angka, titik, garis bawah, dan tanda hubung. |
| `password_hash`                | `string` / `TEXT`                                      | Hash password dengan salt menggunakan `scrypt`; bukan password asli dan tidak dikirim dalam objek pengguna publik.                               |
| `role`                         | `string` / `TEXT`                                      | Peran akun: `customer`, `admin`, atau `owner`. Dibatasi oleh `CHECK` pada database.                                                              |
| `phone`                        | `string` atau `null` / `TEXT`                          | Nomor telepon yang dinormalisasi menjadi digit dan unik jika diisi. Validasi panjang berbeda menurut alur pendaftaran; maksimal 15 digit.        |
| `email`                        | `string` atau `null` / `TEXT`                          | Alamat email; unik tanpa membedakan huruf besar/kecil jika diisi. Maksimal 254 karakter dan harus berformat email.                               |
| `address`                      | `string` / `TEXT`                                      | Alamat pelanggan, maksimal 500 karakter. Default string kosong; alamat akun staf tidak digunakan.                                                |
| `is_active` (`isActive`)       | `boolean` / SQLite `INTEGER` (`0`/`1`), Neon `BOOLEAN` | Status akun aktif. Akun nonaktif tidak dapat menggunakan sesi. Default aktif.                                                                    |
| `created_at` (`createdAt`)     | `string` / SQLite `TEXT`, Neon `TIMESTAMPTZ`           | Waktu pembuatan akun. Nilai default dibuat oleh database.                                                                                        |

## Pesanan

Pesanan disimpan di `localStorage` dengan kunci `umi-orders`. Riwayat dan lacak pesanan merupakan tampilan/filter dari data pesanan ini, bukan entitas atau tabel terpisah.

| Atribut                  | Tipe Data                          | Deskripsi dan Ketentuan                                                                                                                      |
| ------------------------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | `string` / `TEXT`                  | Nomor pesanan dengan format awalan `UB-`.                                                                                                    |
| `customer`               | `string` / `TEXT`                  | Nama pelanggan yang dicatat saat checkout.                                                                                                   |
| `phone`                  | `string` / `TEXT`                  | Nomor telepon pelanggan saat checkout; menjadi salinan pada pesanan, bukan relasi ke `users.id`.                                             |
| `service`                | `string` / `TEXT`                  | Metode layanan: `Ambil di toko` atau `Diantar manual`.                                                                                       |
| `address`                | `string` atau tidak ada / `TEXT`   | Alamat tujuan; digunakan untuk pengantaran manual.                                                                                           |
| `payment`                | `string` / `TEXT`                  | Metode pembayaran: `QRIS` atau `Tunai`.                                                                                                      |
| `items`                  | `OrderItem[]` / array JSON         | Daftar rincian barang yang dibeli; strukturnya dijelaskan pada entitas **Detail Pesanan**.                                                   |
| `subtotal`               | `number` / bilangan bulat          | Jumlah harga seluruh barang sebelum biaya pengantaran. Nilai dalam rupiah.                                                                   |
| `deliveryConfirmed`      | `boolean`                          | Penanda bahwa detail pengantaran manual telah dikonfirmasi.                                                                                  |
| `total`                  | `number` / bilangan bulat          | Total pesanan dalam rupiah.                                                                                                                  |
| `status`                 | `string` / `TEXT`                  | Status: `Menunggu pembayaran`, `Menunggu konfirmasi`, `Diproses`, `Siap diambil`, `Selesai`, atau `Dibatalkan`.                              |
| `paymentProof`           | `string` atau tidak ada / data URL | Gambar bukti pembayaran QRIS yang diunggah pelanggan. Dihapus jika bukti ditolak.                                                            |
| `paymentRejectionReason` | `string` atau tidak ada / `TEXT`   | Alasan admin menolak bukti pembayaran; ditampilkan kepada pelanggan.                                                                         |
| `paymentDeadlineAt`      | `string` atau tidak ada / ISO 8601 | Batas pembayaran QRIS, satu jam setelah pesanan dibuat. Jika bukti belum dikirim hingga batas ini, pesanan dibatalkan dan stok dikembalikan. |
| `paymentVerifiedAt`      | `string` atau tidak ada / ISO 8601 | Waktu admin memverifikasi pembayaran QRIS dan memindahkan pesanan ke status diproses.                                                        |
| `proofPhoto`             | `string` atau tidak ada / data URL | Foto bukti penerimaan pesanan dari pelanggan.                                                                                                |
| `createdAt`              | `string` / ISO 8601                | Waktu pesanan dibuat, misalnya `2026-12-01T10:00:00.000Z`.                                                                                   |

## Preferensi Tampilan

Disimpan di `localStorage` dengan kunci `umi-theme`.

| Atribut | Tipe Data | Deskripsi dan Ketentuan              |
| ------- | --------- | ------------------------------------ |
| `theme` | `string`  | Tema antarmuka: `light` atau `dark`. |

## Produk

Produk disimpan di `localStorage` dengan kunci `umi-products`.

| Atribut       | Tipe Data                    | Deskripsi dan Ketentuan                                                                                         |
| ------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `id`          | `string` / `TEXT`            | ID unik produk. Produk awal menggunakan ID tetap dan produk baru diberi ID oleh aplikasi.                       |
| `name`        | `string` / `TEXT`            | Nama produk. Wajib diisi.                                                                                       |
| `category`    | `string` / `TEXT`            | Kategori produk: `Sembako`, `Makanan Instan`, `Minuman`, `Kebutuhan Rumah`, atau `Bumbu Dapur`.                 |
| `price`       | `number` / bilangan bulat    | Harga jual satuan dalam rupiah. Form produk mensyaratkan nilai minimal 1.                                       |
| `stock`       | `number` / bilangan bulat    | Jumlah stok tersedia. Form produk menerima nilai mulai dari 0; perubahan stok tidak boleh membuat stok negatif. |
| `unit`        | `string` / `TEXT`            | Satuan atau ukuran produk, misalnya `1 kg` atau `1 pcs`. Default `pcs` jika kosong.                             |
| `image`       | `string` / URL atau data URL | Sumber gambar produk.                                                                                           |
| `description` | `string` / `TEXT`            | Deskripsi produk, maksimal 500 karakter. Deskripsi yang diedit harus terdiri dari 10–500 karakter.              |
| `isActive`    | `boolean`                    | Status ketersediaan produk di katalog. Produk nonaktif tidak dapat dibeli.                                      |

## Sesi Login

Sesi disimpan pada tabel `sessions`. Token sesi asli berada pada cookie HTTP-only; database hanya menyimpan hash token.

| Atribut      | Tipe Data                                  | Deskripsi dan Ketentuan                                                                  |
| ------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `token_hash` | `string` / `TEXT`                          | Hash SHA-256 token sesi; kunci utama. Token asli tidak disimpan pada tabel.              |
| `user_id`    | `number` / SQLite `INTEGER`, Neon `BIGINT` | ID pengguna pemilik sesi. Foreign key ke `users.id`; sesi dihapus saat pengguna dihapus. |
| `expires_at` | `number` / `INTEGER` atau `BIGINT`         | Waktu kedaluwarsa dalam milidetik Unix. Masa berlaku sesi adalah 7 hari.                 |

## Catatan Implementasi

- **Audit Log belum tersedia** sebagai tabel atau entitas tersimpan. Perubahan data dan aktivitas pengguna belum dicatat sebagai log audit.
- Data produk, pesanan, serta pengaturan toko di browser tidak otomatis dibagikan antarperangkat. Data tersebut perlu dipindahkan ke API dan database server jika akan digunakan bersama oleh beberapa admin.
- Tipe `number` untuk harga dan jumlah merepresentasikan bilangan bulat pada penggunaan saat ini; nominal uang dinyatakan dalam rupiah tanpa pecahan.
