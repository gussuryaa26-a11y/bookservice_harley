# H-D Service Hub Indonesia — Sistem Booking Servis Online

Sistem informasi layanan servis Harley-Davidson di **6 dealer resmi di Indonesia**. Fokus sistem hanya **booking servis online**: login rider, kelola garasi VIN, pilih dealer lewat peta, pilih layanan & jadwal. Booking baru **langsung Terkonfirmasi** dan mendapat **QRIS Check-in** (QR verifikasi kedatangan, bukan pembayaran). Saat rider tiba, Admin Dealer memindai QR untuk langsung memindahkan booking ke **Sedang dikerjakan**, lalu **Selesai** setelah pengerjaan tuntas.

Sistem ini **tidak** memiliki persetujuan pengguna, estimasi biaya tambahan, catatan teknisi, work order detail, cek stok part otomatis, dashboard stok, atau penelusuran riwayat servis lintas cabang. Pemeriksaan motor, rincian biaya, dan persetujuan dilakukan langsung saat rider bertemu mekanik di dealer.

---

## 1. Alur booking & status

```text
Rider submit booking → CONFIRMED (otomatis; slot terkunci + QRIS Check-in dibuat)
Admin Dealer memindai QR check-in saat rider tiba:
   └── mengisi checkedInAt (status TETAP CONFIRMED)
Admin Dealer menekan tombol "Mulai dikerjakan" secara manual (baru aktif setelah scan QR):
   └── CONFIRMED → IN_PROGRESS (Sedang dikerjakan)
Admin Dealer dapat membatalkan sebelum dikerjakan:
   └── CONFIRMED → CANCELLED (alasan wajib, slot dilepas)
IN_PROGRESS → COMPLETED (Selesai)
```

| Status | Label | Memakai slot? | Aksi Admin |
|---|---|---|---|
| `CONFIRMED` | Terkonfirmasi | Ya | Scan QR check-in / Mulai dikerjakan · Batalkan booking |
| `IN_PROGRESS` | Sedang dikerjakan | Ya | Selesaikan servis |
| `COMPLETED` | Selesai | Tidak | Final |
| `CANCELLED` | Dibatalkan | Tidak | Final (alasan wajib) |

**QRIS Check-in:** setiap booking `CONFIRMED` memiliki `checkinToken` acak unik dan menampilkan QR (`HDCHK1:<kode booking>:<token>`) di layar sukses booking dan detail booking rider. Admin Dealer memverifikasi QR lewat tombol **Scan QR Check-in** (kamera, unggah foto QR, atau kode booking manual); verifikasi hanya mengisi `checkedInAt` dan status tetap `CONFIRMED`. Setelah itu tombol **Mulai dikerjakan** di detail booking menjadi aktif dan diklik manual oleh admin — tanpa check-in QR, permintaan `CONFIRMED → IN_PROGRESS` ditolak `409`. QR bukan pembayaran — tidak ada nominal yang ditagihkan.

- **Gelombang jam mulai tetap:** `09:00, 11:00, 13:00, 15:00, 17:00`. Gelombang hanya tampil jika jam mulai berada dalam jam buka dealer (`mulai >= buka` dan `mulai < tutup`). Dealer tutup 17:00 tidak memiliki gelombang 17:00; dealer tutup 18:00 memilikinya.
- **Kuota per gelombang:** setiap gelombang punya kuota `slotCapacity` (saat ini **4 slot untuk semua dealer**, disimpan per dealer agar mudah disesuaikan nanti). Booking aktif (`CONFIRMED`, `IN_PROGRESS`) memakai kuota gelombangnya masing-masing; `CANCELLED`/`COMPLETED` tidak. Jika kuota gelombang penuh, booking ditolak `409` — baik di UI maupun server (dicek dalam transaksi).
- **Durasi layanan hanya estimasi informasi** (Diagnosa 60 mnt, Servis Rem/Ganti Ban 90 mnt, Servis Berkala 120 mnt, Stage 1 180 mnt); kapasitas tidak dihitung dengan overlap durasi.
- Kuota tiap gelombang terpisah: gelombang 09:00 penuh tidak mengurangi kuota gelombang 11:00.
- **Zona waktu Indonesia per dealer:** setiap dealer punya `timezone` — `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA), atau `Asia/Jayapura` (WIT). Dealer Jawa memakai WIB, Sarana Bali memakai WITA. Cutoff realtime, "hari ini", jam buka, gelombang yang tampil, KPI admin, dan label zona (`WIB`/`WITA`/`WIT`) dihitung/ditampilkan sesuai zona waktu dealer masing-masing. Header workspace menampilkan jam zona dealer untuk admin dan zona provinsi area rumah untuk rider.
- **Cutoff realtime tanpa toleransi:** untuk tanggal hari ini menurut zona waktu dealer, gelombang hanya tampil & bisa dibooking bila `jam mulai > jam sekarang` waktu setempat. Jika semua gelombang hari ini sudah lewat, rider memilih tanggal berikutnya. Admin tetap melihat seluruh gelombang hari ini untuk laporan.
- **Satu motor hanya boleh punya satu booking servis aktif** (`CONFIRMED` atau `IN_PROGRESS`) pada satu waktu — lintas tanggal dan lintas gelombang. Booking baru untuk motor yang sama ditolak `409` sampai booking aktifnya `COMPLETED` (servis selesai) atau `CANCELLED` (dibatalkan).
- `CANCELLED` hanya dari `CONFIRMED` (sebelum dikerjakan): admin wajib alasan; **rider pemilik booking** dapat membatalkan sendiri dari detail booking (alasan opsional, default “Dibatalkan oleh rider.”). Pembatalan melepas slot & mengunci QR. Setelah `IN_PROGRESS`, rider maupun admin tidak dapat membatalkan.
- Setelah `IN_PROGRESS`, satu-satunya aksi adalah **Selesaikan servis**.
- Booking rider: tab **Aktif** berisi `IN_PROGRESS` serta `CONFIRMED` dengan tanggal ≥ hari ini; tab **Riwayat** berisi `COMPLETED`, `CANCELLED`, dan `CONFIRMED` yang tanggalnya sudah lewat.
- Harga paket ditampilkan sebagai **estimasi informasi**, bukan tagihan final.

---

## 2. Fitur

### Login
- Halaman `/masuk` satu kolom terpusat: pemilih peran **Rider / Admin Dealer**, formulir, dan 2 akun demo ringkas di bawah formulir login.
- **Rider:** email + password (hash `scrypt` + salt); sesi cookie `HttpOnly` bertanda tangan HMAC-SHA256 (`SESSION_SECRET`), berlaku 7 hari.
- **Daftar akun rider baru:** pada peran Rider terdapat mode **Masuk / Daftar akun baru**. Pendaftaran meminta nama lengkap (unik), email (unik), nomor WhatsApp (opsional), password minimal 8 karakter berisi huruf & angka, dan konfirmasi password. Setelah berhasil, akun langsung masuk ke workspace rider dengan garasi kosong (empty state). URL dapat diakses langsung lewat `/masuk?peran=rider&mode=daftar`.
- **Admin Dealer:** pilih dealer + PIN demo `1234`; akses dibatasi ke dealer tersebut.
- **Transisi login (`LoginTransitionOverlay`):** setelah kredensial tervalidasi (login rider, daftar akun, atau login admin), tampil overlay fullscreen `fixed inset-0 z-50` bertema Harley-Davidson yang mengikuti mode terang/gelap: logo (dengan fallback badge SVG “H-D”), glow oranye berdenyut, counter `0%→100%` dengan `requestAnimationFrame` easing ease-out (±2,2 detik), progress bar gradasi oranye, dan status dinamis (`Memverifikasi sesi pengguna...` → `Menyiapkan data sistem & dashboard...` → `Hampir siap...` → `Akses Diterima`). Setelah 100% ditahan 300 ms, overlay fade-out/slide-up 400 ms, lalu `onComplete()` mengarahkan ke dashboard. Scroll dikunci selama overlay aktif dan overlay tetap menutup layar sampai navigasi selesai sehingga tidak ada kedipan dashboard.

### Dashboard Rider
- **Ringkasan** (`/rider`) — jumlah motor, booking aktif, menunggu konfirmasi, sedang dikerjakan; daftar booking berjalan; snapshot garasi.
- **Garasi VIN** (`/garasi`) — tambah/edit/hapus motor, validasi VIN 17 karakter & keunikan VIN/plat, ATP/IU, auto-lookup VIN tanpa riwayat. **Nomor polisi wajib diisi** (validasi UI & server). Form tambah/edit memakai dua tahap di area yang sama: tahap **Identitas** (scan/foto STNK, VIN, nomor polisi) lalu **diganti** oleh tahap **Data motor** (Model, Tahun, Kilometer, Warna, Asal unit, Simpan) setelah pengguna menekan tombol **Verifikasi VIN & plat** (tombol baru aktif setelah VIN 17 karakter dan nomor polisi valid — baik dari OCR maupun manual). Data motor tidak terbuka otomatis saat plat baru diketik. Tombol **Ubah VIN / plat** mengembalikan ke tahap identitas tanpa menghapus nilai. **Model motor teridentifikasi otomatis dari VIN** (field model read-only, tidak dapat diisi manual; VIN di luar katalog ditolak dengan pesan jelas). Server juga selalu menurunkan model dari VIN sehingga tidak dapat dimanipulasi lewat API.
- **Scan / foto STNK (OCR)** — di formulir tambah/edit motor, pengguna dapat memilih atau mengambil foto STNK (JPG/PNG/WEBP, maks. 10 MB). OCR berjalan **di browser** dengan `tesseract.js` (foto tidak diunggah ke server): gambar diperbesar, di-grayscale, dan kontras ditingkatkan, lalu teks dibaca untuk mengekstrak **nomor rangka (VIN 17 karakter)** dan **nomor polisi** format Indonesia. Hasil langsung mengisi kolom VIN & plat (model/tahun ikut teridentifikasi dari VIN), dengan pratinjau foto, progres scan, dan fallback input manual bila OCR gagal. Model bahasa OCR (`eng`) diunduh dari CDN saat pemindaian pertama sehingga pemindaian pertama memerlukan koneksi internet.
- **Booking Servis** (`/booking`) — wizard 3 langkah:
  1. Pilih motor & dealer di **peta interaktif** (atau daftar di bawah peta). Peta otomatis zoom ke kota tempat tinggal rider; rekomendasi **per pulau** (hanya dealer satu pulau, maks. 3 terdekat ditandai ★); dealer luar pulau tampil di bawah pemisah “Di luar Pulau … · bukan rekomendasi”.
  2. Pilih paket servis (harga paket tetap), tanggal, dan gelombang jam mulai (09:00/11:00/13:00/15:00/17:00 sesuai jam buka dealer; maks. 4 slot per gelombang).
  3. Periksa ringkasan lalu kirim booking → status langsung `CONFIRMED` + QRIS Check-in tampil di layar sukses.
- **Booking Saya** (`/rider/booking`) — tab **Aktif** dan **Riwayat**; detail booking `CONFIRMED` menampilkan kartu **QRIS Check-in** (QR, kode booking, unduh QR). Setelah admin scan QR, status berubah menjadi Sedang dikerjakan dan QR hilang. Alasan pembatalan ditampilkan bila dibatalkan. Selama status masih `CONFIRMED`, rider dapat menekan **Batalkan booking** (dialog konfirmasi + alasan opsional) untuk mengantisipasi salah jadwal/dealer/motor/layanan.

### Draf isian (refresh-safe)
- Isian formulir yang sedang dikerjakan **tidak hilang saat halaman di-refresh**: wizard `/booking` (langkah, motor, dealer, layanan, tanggal, gelombang, catatan), form `/garasi` (tambah/edit motor), alasan di `/admin/order/:id`, serta field non-sensitif di `/masuk`.
- Disimpan di `sessionStorage` per tab saat pengguna aktif.
- Jika pengguna meninggalkan tab/form, draf **kedaluwarsa & dihapus setelah 2 menit**; kembali dalam ≤ 2 menit draf masih dipulihkan. Menutup tab menghapus draf otomatis.
- **Password dan PIN tidak pernah disimpan.** Draf dihapus setelah submit/simpan/aksi berhasil, reset/batal edit, atau logout.
- Saat draf wizard booking dipulihkan, motor/dealer/layanan/tanggal divalidasi ulang dan gelombang yang sudah lewat/penuh dikosongkan.

### Dashboard Admin Dealer
- **Ringkasan Dealer** (`/admin`) — tombol **Scan QR Check-in**; KPI: total booking masuk, **slot gelombang saat ini** / `slotCapacity`, **sisa slot hari ini**, **terkonfirmasi hari ini**, sedang dikerjakan; bagian **Ketersediaan slot 7 hari ke depan** (per tanggal: booking aktif, total & sisa slot harian, komposisi Terkonfirmasi/Dikerjakan, dan pemakaian tiap gelombang `09 2/4`, dst.); daftar **Perlu Tindakan**; distribusi 4 status; akses cepat; info dealer.
- **Antrean Booking** (`/admin/antrean`) — tabel/kartu semua booking, filter 5 status + pencarian tersimpan di URL.
- **Detail Booking** (`/admin/order/:id`) — info pelanggan/motor, ringkasan harga paket, dan panel aksi sesuai status. `CONFIRMED` sebelum scan QR: tombol **Mulai dikerjakan** disabled + tombol **Scan QR Check-in** tersedia di halaman; setelah QR terverifikasi (`checkedInAt`), tombol **Mulai dikerjakan** aktif dan admin klik manual untuk masuk `IN_PROGRESS`. Pembatalan tetap tersedia sebelum dikerjakan (alasan wajib). `IN_PROGRESS`: Selesaikan servis.
- **Peta Dealer** (`/dealer`) — daftar dealer di samping peta berupa **carousel horizontal 1 kartu** dengan tombol panah kiri/kanan, indikator posisi, dots, swipe sentuh, dan navigasi keyboard; kartu aktif tersinkron dengan pin peta yang dipilih dan filter pencarian mereset posisi carousel.

### Tema
- Mode terang & gelap dapat diganti di topbar workspace dan halaman login; pilihan disimpan di `localStorage`.

---

## 3. Akun demo

| Peran | Nama | Email | Password | Catatan |
|---|---|---|---|---|
| Rider | Raka Pratama | `raka@hdservice.id` | `Raka1234` | 2 motor: Street Glide 2023 & Pan America 1250 Special 2023; tempat tinggal Jakarta Selatan; belum ada booking (garasi siap dipakai booking baru) |
| Rider | Dimas Saputra | `dimas@hdservice.id` | `Dimas1234` | 1 motor: Fat Boy 114 2022; tempat tinggal Bandung; belum ada booking |
| Admin Dealer | — | pilih dealer di formulir | PIN `1234` | Semua dealer kosong dari booking — antrean dimulai dari nol |

Seed hanya membuat **2 akun rider demo**, **3 motor milik akun tersebut**, **6 dealer resmi**, dan **5 layanan**; seluruh data booking/transaksi demo sudah dihapus. Klik kartu akun demo di halaman login untuk mengisi otomatis.

---

## 4. Dealer resmi yang tercantum

| # | Dealer | Kota | Pulau | Kapasitas slot | Jam bengkel (ringkas) | Telepon |
|---|---|---|---|---|---|---|
| 1 | Anak Elang Harley-Davidson of Jakarta | Jakarta Barat | Jawa | 4 | Sen–Jum 09–17 · Sab–Min 09–15 | 021-3878 2167 |
| 2 | Indomobil Harley-Davidson of Jakarta | Jakarta Timur | Jawa | 4 | Sen–Jum 09–18 · Sab–Min 07–16 | 021-2289 7910 |
| 3 | Siliwangi Harley-Davidson of Bandung | Bandung | Jawa | 4 | Setiap hari 09–17 | 022-2052 2988 |
| 4 | Kalimas Harley-Davidson of Solo Baru | Sukoharjo | Jawa | 4 | Sel–Jum 09–16 · Sab 09–15 · Min 09–14 · Sen tutup | 0271-624159 |
| 5 | Sarana Harley-Davidson of Bali | Jimbaran, Badung | Bali | 4 | Setiap hari 09–18 | 0361-703839 |
| 6 | Plaza Harley-Davidson of Surabaya | Surabaya | Jawa | 4 | Sen–Jum 09–17 · Sab 09–15 · Min 07–15 | 031-3597 2000 |

Total 24 slot per gelombang (4 slot × 6 dealer). Zona waktu: 5 dealer di Jawa memakai **WIB**, Sarana Bali memakai **WITA**; dukungan **WIT** tersedia untuk wilayah Maluku/Papua. Data dihimpun dari situs resmi dealer dan pemberitaan dealer ke-6 (Kontan, Oktober 2025); verifikasi ulang sebelum produksi. Harga paket (Servis Berkala Rp 2.635.000, Stage 1 Rp 4.100.000, Servis Rem Rp 1.335.000, Ganti Ban Rp 3.400.000, Diagnosa Rp 350.000) adalah simulasi.

---

## 5. Menjalankan lokal

```powershell
npm install
Copy-Item .env.example .env      # .env lokal sudah tersedia
npm run setup                    # prisma db push + seed
npm run dev
```

| Perintah | Fungsi |
| --- | --- |
| `npm run build` / `npm run start` | Build & menjalankan produksi |
| `npm run db:seed` | Reset isi data demo (destruktif — hanya untuk staging/lokal) |
| `npm run db:seed:master` | Isi/selaraskan data master dealer & layanan tanpa menghapus data lain (aman untuk produksi) |
| `npm run db:seed:demo` | Tambahkan/perbarui 2 akun rider demo saja (Raka & Dimas), non-destruktif |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run test:smoke` | Uji API end-to-end (server harus aktif) |
| `npm run test:ui` | Uji alur UI + screenshot dengan Playwright Core |

`.env`:
```env
DATABASE_URL="postgresql://postgres.[project-ref]:[password]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require"
DIRECT_URL="postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres?sslmode=require"
ADMIN_PIN="1234"
SESSION_SECRET="ganti-dengan-string-acak-panjang"
```

Database memakai **Supabase PostgreSQL** melalui Prisma (`DATABASE_URL` transaction pooler port 6543 untuk runtime, `DIRECT_URL` direct/session port 5432 untuk `prisma db push`/migrasi). Jangan jalankan `npm run db:seed` di database produksi yang sudah berisi data karena seed melakukan reset total.

---

## 6. API utama

| Method & path | Keterangan |
| --- | --- |
| `POST /api/auth/rider/login` · `POST /api/auth/rider/register` | Login email/password · daftar akun rider baru (langsung set cookie sesi) |
| `GET /api/auth/rider/me` · `POST /api/auth/logout` | Profil sesi rider · hapus cookie |
| `PATCH /api/rider/location` | Simpan kota tempat tinggal `{ areaId }` |
| `GET /api/dealers?island=&city=&q=&date=&serviceId=` · `GET /api/dealers/:id/availability?date=&serviceId=` | Dealer resmi, kuota & sisa slot per gelombang (09/11/13/15/17) |
| `GET /api/admin/availability?dealerId=&from=&days=7&serviceId=` | Ketersediaan slot per gelombang beberapa hari ke depan untuk admin dealer |
| `GET /api/services` | Paket servis harga tetap |
| `POST /api/motorcycles/lookup` | Lookup VIN/plat tanpa riwayat (butuh sesi rider) |
| `GET/POST /api/motorcycles` · `PATCH/DELETE /api/motorcycles/:id` | Kelola motor milik rider yang sedang masuk |
| `GET /api/bookings` | Booking rider (cookie) atau `?dealerId=` untuk admin |
| `POST /api/bookings` | Buat booking baru → langsung `CONFIRMED` + `checkinToken` QR |
| `GET /api/bookings/:id` | Detail booking (pemilik atau admin dealer terkait) |
| `PATCH /api/bookings/:id` | Admin: `{ status, reason? }` — In Progress / Completed / Cancelled (alasan wajib). Rider pemilik: `{ status: "CANCELLED", reason? }` hanya saat `CONFIRMED` |
| `POST /api/admin/check-in` | Admin verifikasi QR (`qr`) atau kode booking (`code`) → mengisi `checkedInAt`, status tetap `CONFIRMED` |
| `POST /api/admin/verify` · `GET /api/admin/dashboard?dealerId=` | Verifikasi PIN + KPI & antrean dealer |

Header admin: `x-admin-pin` dan `x-dealer-id`. Route yang sudah dihapus: `/api/parts*`, `/api/admin/stock`, `/api/bookings/:id/approval`, `/api/work-orders/*`, halaman `/admin/stok`, `/garasi/[id]`.

---

## 7. Aturan bisnis

- **BR-01, BR-02 (tanpa riwayat), BR-03, BR-04** tetap berlaku.
- **BR-05** kapasitas slot: booking aktif pemakai slot = `CONFIRMED`, `IN_PROGRESS`; dihitung per gelombang jam mulai (09:00, 11:00, 13:00, 15:00, 17:00 dalam jam buka), kuota per gelombang = `slotCapacity` (4 untuk semua dealer).
- **BR-06** anti double-booking: dicek saat booking dibuat (gelombang penuh → `409`) dan **satu motor tidak boleh punya lebih dari satu booking aktif lintas tanggal/gelombang**; `COMPLETED`/`CANCELLED` membebaskan motor.
- **BR-07, BR-08** (stok bebas, reservasi, transfer/inden) tidak berlaku — ketersediaan suku cadang menjadi keputusan manual Admin (Cancel bila tidak tersedia).
- **BR-09** disederhanakan: urutan status `CONFIRMED → IN_PROGRESS → COMPLETED`; `IN_PROGRESS` hanya dari `CONFIRMED` (via scan QR check-in atau tombol manual), `COMPLETED` hanya dari `IN_PROGRESS`.
- Scoping admin per dealer & alasan pembatalan wajib untuk cancel tetap diterapkan.

---

## 8. Deploy ke Vercel + Supabase

1. Buat proyek Supabase; ambil connection string transaction pooler (port 6543) dan direct/session pooler (port 5432).
2. `prisma/schema.prisma` sudah memakai `provider = "postgresql"` dengan `url = env("DATABASE_URL")` dan `directUrl = env("DIRECT_URL")`.
3. Isi `.env` lokal dengan `DATABASE_URL`, `DIRECT_URL`, `ADMIN_PIN`, `SESSION_SECRET`; lalu jalankan `npx prisma generate && npx prisma db push`. Untuk database produksi, isi data master saja dengan `npm run db:seed:master` (non-destruktif); `npm run db:seed` hanya untuk data demo di lokal/staging karena menghapus seluruh data.
4. Set env Vercel (Production/Preview/Development): `DATABASE_URL`, `DIRECT_URL`, `ADMIN_PIN`, `SESSION_SECRET`.
5. Deploy — build command `prisma generate && next build`.

---

## 9. Struktur & riwayat versi

```text
prisma/            schema.prisma (Dealer, Rider, ServiceType, Motorcycle, Booking)
                   seed.ts
scripts/           smoke-test.mjs (13 skenario) · ui-check.mjs (11 alur + screenshot)
src/app/           masuk, rider, garasi, booking, dealer, admin, admin/antrean, admin/order/[id], api/*
src/components/    app-shell, admin-queue, booking-card, providers, role-gate, status-badge, theme-toggle
src/lib/           auth, password, availability (gelombang & kuota slot + cutoff WIB), bookings, constants, home-areas, geo, http, prisma, stnk-ocr, types, use-form-draft
```

Riwayat Git:
- `c8b0ae2` — baseline sistem lengkap (stok part, dashboard stok, riwayat VIN, work order, approval).
- `49911ed` — fokus booking servis; stok part & riwayat dihapus; keputusan admin Confirmed/Pending/Cancel; masih ada work order & approval.
- versi ini — penyederhanaan final: hanya booking online dengan status umum `PENDING / CONFIRMED / IN_PROGRESS / COMPLETED / CANCELLED`; work order detail, catatan teknisi, estimasi tambahan, dan approval dihapus.

### Batasan prototipe
- Admin memakai PIN demo; belum ada rate limiting login atau manajemen sesi terpusat.
- Tidak ada payment gateway; pembayaran di dealer.
- Katalog VIN, harga paket, dan data demo bersifat simulasi. Foto/wordmark berasal dari situs resmi Harley-Davidson untuk keperluan prototipe; proyek ini bukan situs resmi Harley-Davidson Motor Company.
- Akurasi OCR STNK bergantung pada kualitas foto; hasil selalu dapat dikoreksi manual dan tidak disimpan/diunggah ke server. Pemindaian pertama membutuhkan internet untuk mengunduh model bahasa OCR.
