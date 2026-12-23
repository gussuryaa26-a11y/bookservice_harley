# H-D Service Hub Indonesia — Sistem Booking Servis Online

Sistem informasi layanan servis Harley-Davidson di **6 dealer resmi di Indonesia**. Fokus sistem adalah **booking servis online**: login rider, pilih motor, pilih dealer lewat peta, pilih layanan & jadwal, lalu Admin Dealer memutuskan **Konfirmasi / Pending / Batalkan** sesuai ketersediaan suku cadang dan kapasitas bay di dealer.

Fitur cek stok otomatis, dashboard stok suku cadang, dan penelusuran riwayat servis lintas cabang **sudah dihapus** pada versi ini (lihat bagian *Perubahan dari baseline*).

---

## 1. Alur utama

```text
/ (redirect) → /masuk
                 ├── Rider        → /rider        Ringkasan workspace rider
                 │                   ├── /garasi            Garasi VIN (tambah/edit/hapus motor, lookup VIN tanpa riwayat)
                 │                   ├── /booking           Wizard booking 3 langkah
                 │                   ├── /rider/booking     Booking Saya (aktif & selesai/dibatalkan) + detail
                 │                   └── /dealer            Peta dealer resmi
                 └── Admin Dealer → /admin         Ringkasan dealer (KPI + antrean prioritas)
                                     ├── /admin/antrean  Antrean booking (filter 10 status + pencarian)
                                     ├── /admin/order/:id Detail booking: keputusan dealer, work order, estimasi, catatan
                                     └── /dealer         Peta dealer resmi
```

### Status booking

```text
Rider submit booking
        ↓
   PENDING (Menunggu konfirmasi dealer)   ← status awal semua booking baru; belum memakai bay
        ↓  Admin Dealer memeriksa keadaan di dealer:
   ┌────┴──────────────┬──────────────────────┐
CONFIRMED           PENDING                CANCELLED
(bay terkunci)      (ditahan, mis.          (final, alasan wajib,
                     suku cadang belum       bay dilepas)
                     tersedia)
        ↓
CONFIRMED → CHECKED_IN → DIAGNOSING → [WAITING_APPROVAL] → IN_PROGRESS → QC → READY_FOR_PICKUP → COMPLETED
```

Aturan keputusan Admin Dealer:
- **PENDING → CONFIRMED**: sistem memeriksa kapasitas bay & slot pada tanggal tersebut; jika penuh, konfirmasi ditolak (`409`) dan status tetap Pending.
- **CONFIRMED → PENDING**: bay otomatis dilepas; alasan opsional.
- **PENDING / CONFIRMED → CANCELLED**: alasan wajib (min. 3 karakter), final, bay dilepas.
- **CHECKED_IN / DIAGNOSING → CANCELLED**: masih diizinkan sebelum pengerjaan dimulai, alasan wajib; event `CANCELLED` tercatat di linimasa.
- Setelah `IN_PROGRESS`, hanya transisi work order berurutan sampai `COMPLETED`.
- `PENDING` dan `CANCELLED` tidak dihitung memakai bay. Status aktif pemakai bay: `CONFIRMED`, `CHECKED_IN`, `DIAGNOSING`, `WAITING_APPROVAL`, `IN_PROGRESS`, `QC`.

---

## 2. Fitur

### Login
- Halaman `/masuk` satu kolom terpusat: pemilih peran **Rider / Admin Dealer**, formulir, dan 2 akun demo ringkas di bawah formulir.
- **Rider:** email + password. Password di-hash `scrypt` + salt; sesi memakai cookie `HttpOnly` bertanda tangan HMAC-SHA256 (`SESSION_SECRET`), berlaku 7 hari.
- **Admin Dealer:** pilih dealer + PIN demo `1234`; akses dibatasi ke dealer tersebut.
- Tidak ada email verifikasi, registrasi mandiri, atau lupa password (akun rider dibuat lewat seed/database).

### Dashboard Rider
- **Ringkasan** (`/rider`) — jumlah motor, booking aktif, menunggu konfirmasi dealer, butuh persetujuan; daftar booking berjalan; snapshot garasi; alur singkat booking.
- **Garasi VIN** (`/garasi`) — tambah/edit/hapus motor; validasi VIN 17 karakter & keunikan VIN/plat; ATP/IU; auto-lookup VIN (`database → vin_decoder → manual`) **tanpa riwayat servis** dan tanpa membuka data pemilik lain.
- **Booking Servis** (`/booking`) — wizard 3 langkah:
  1. Pilih motor & dealer di **peta interaktif** (atau daftar di bawah peta). Peta otomatis zoom ke kota tempat tinggal rider; rekomendasi dihitung **per pulau** (hanya dealer satu pulau, maks. 3 terdekat ditandai ★); dealer luar pulau tampil di bawah pemisah “Di luar Pulau … · bukan rekomendasi”.
  2. Pilih paket servis (harga paket tetap), tanggal, dan slot jam.
  3. Periksa ringkasan lalu kirim booking (status awal `PENDING`).
- **Booking Saya** (`/rider/booking`) — tab **Aktif** dan **Selesai & Dibatalkan**, detail booking dengan linimasa, alasan pending/pembatalan dari dealer, catatan teknisi, dan persetujuan/penolakan estimasi biaya tambahan.

### Dashboard Admin Dealer
- **Ringkasan Dealer** (`/admin`) — KPI: total booking masuk, slot bay terpakai hari ini, perlu konfirmasi dealer (`PENDING`), menunggu persetujuan rider; daftar **Perlu Tindakan**, distribusi status, akses cepat, informasi dealer.
- **Antrean Work Order** (`/admin/antrean`) — tabel/kartu semua booking, filter 10 status + pencarian tersimpan di URL.
- **Detail Booking** (`/admin/order/:id`) — panel keputusan dealer (Konfirmasi / Pending / Batalkan dengan alasan), transisi work order berurutan, catatan perubahan status, catatan teknisi, tambah/hapus item estimasi biaya tambahan (jasa/part manual, tanpa katalog stok), linimasa audit.
- **Peta Dealer** (`/dealer`).

### Tema
- Mode terang & gelap dapat diganti di topbar workspace dan halaman login; pilihan disimpan di `localStorage`.

---

## 3. Akun demo

| Peran | Nama | Email | Password | Catatan |
|---|---|---|---|---|
| Rider | Raka Pratama | `raka@hdservice.id` | `Raka1234` | 2 motor; tempat tinggal Jakarta Selatan; 5 booking aktif termasuk `HD-0007` Pending & `HD-0002` menunggu persetujuan |
| Rider | Dimas Saputra | `dimas@hdservice.id` | `Dimas1234` | 1 motor; tempat tinggal Bandung; `HD-0008` Pending menunggu suku cadang |
| Admin Dealer | — | pilih dealer di formulir | PIN `1234` | Mis. Indomobil Jakarta: memiliki booking Pending `HD-0003`, `HD-0007`, `HD-0008` dan contoh pembatalan `HD-0004` |

Di halaman login, klik kartu akun demo untuk mengisi email & password otomatis. Data demo mencakup status `PENDING`, `CONFIRMED`, `WAITING_APPROVAL`, `IN_PROGRESS`, `READY_FOR_PICKUP`, `COMPLETED`, dan `CANCELLED` beserta alasannya. Tanggal demo dihitung relatif terhadap hari saat `npm run db:seed` dijalankan (WIB) — jalankan ulang seed bila data sudah terlalu lama.

---

## 4. Dealer resmi yang tercantum

| # | Dealer | Kota | Pulau | Bay | Jam bengkel (ringkas) | Telepon |
|---|---|---|---|---|---|---|
| 1 | Anak Elang Harley-Davidson of Jakarta | Jakarta Barat | Jawa | 5 | Sen–Jum 09–17 · Sab–Min 09–15 | 021-3878 2167 |
| 2 | Indomobil Harley-Davidson of Jakarta | Jakarta Timur | Jawa | 6 | Sen–Jum 09–18 · Sab–Min 07–16 | 021-2289 7910 |
| 3 | Siliwangi Harley-Davidson of Bandung | Bandung | Jawa | 4 | Setiap hari 09–17 | 022-2052 2988 |
| 4 | Kalimas Harley-Davidson of Solo Baru | Sukoharjo | Jawa | 3 | Sel–Jum 09–16 · Sab 09–15 · Min 09–14 · Sen tutup | 0271-624159 |
| 5 | Sarana Harley-Davidson of Bali | Jimbaran, Badung | Bali | 4 | Setiap hari 09–18 | 0361-703839 |
| 6 | Plaza Harley-Davidson of Surabaya | Surabaya | Jawa | 5 | Sen–Jum 09–17 · Sab 09–15 · Min 07–15 | 031-3597 2000 |

Total 27 bay. Data dihimpun dari situs resmi masing-masing dealer dan pemberitaan dealer ke-6 (Kontan, Oktober 2025); verifikasi ulang sebelum produksi. Harga paket (Servis Berkala Rp 2.635.000, Stage 1 Rp 4.100.000, Servis Rem Rp 1.335.000, Ganti Ban Rp 3.400.000, Diagnosa Rp 350.000) adalah simulasi.

---

## 5. Menjalankan lokal

Prasyarat: Node.js 20.9+ dan npm.

```powershell
npm install
Copy-Item .env.example .env      # .env lokal sudah tersedia
npm run setup                    # prisma db push + seed
npm run dev
```

| Perintah | Fungsi |
| --- | --- |
| `npm run build` / `npm run start` | Build & menjalankan produksi |
| `npm run db:seed` | Reset isi data demo (menghapus seluruh data) |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run test:smoke` | Uji API end-to-end (server harus aktif) |
| `npm run test:ui` | Uji alur UI + screenshot dengan Playwright Core (butuh Chrome lokal) |

`.env`:
```env
DATABASE_URL="file:./dev.db"
ADMIN_PIN="1234"
SESSION_SECRET="ganti-dengan-string-acak-panjang"
```

Database lokal memakai **SQLite via Prisma**; skema siap dipindah ke **Supabase PostgreSQL**.

---

## 6. API utama

| Method & path | Keterangan |
| --- | --- |
| `POST /api/auth/rider/login` | Login rider `{ email, password }` → set cookie sesi HttpOnly |
| `GET /api/auth/rider/me` · `POST /api/auth/logout` | Profil sesi rider · hapus cookie |
| `PATCH /api/rider/location` | Simpan kota tempat tinggal `{ areaId }` untuk rekomendasi dealer per pulau |
| `GET /api/dealers?island=&city=&q=&date=` | Dealer resmi + jam + sisa bay |
| `GET /api/dealers/:id/availability?date=` | Total/terpakai/sisa bay + slot jam |
| `GET /api/services` | Paket servis dengan harga paket tetap |
| `POST /api/motorcycles/lookup` | Lookup VIN/plat tanpa riwayat servis (butuh sesi rider) |
| `GET/POST /api/motorcycles` · `PATCH/DELETE /api/motorcycles/:id` | Kelola motor milik rider yang sedang masuk |
| `GET /api/bookings` | Booking milik rider (cookie) atau `?dealerId=` untuk admin (header admin) |
| `POST /api/bookings` | Buat booking baru → status `PENDING` |
| `GET /api/bookings/:id` | Detail booking (pemilik atau admin dealer terkait) |
| `PATCH /api/bookings/:id` | Admin: `{ status, reason?, eventNote?, technicianNote? }` — konfirmasi/pending/cancel & transisi work order |
| `POST /api/bookings/:id/approval` | Rider pemilik: `{ decision: "APPROVE" \| "REJECT" }` |
| `POST /api/work-orders/:id/estimate-items` · `DELETE .../:itemId` | Admin: tambah/hapus item estimasi tambahan |
| `POST /api/admin/verify` · `GET /api/admin/dashboard?dealerId=` | Verifikasi PIN + KPI & antrean dealer |

Header admin: `x-admin-pin` dan `x-dealer-id`.

Route yang **dihapus**: `/api/parts`, `/api/parts/availability`, `/api/admin/stock`, halaman `/admin/stok`, halaman `/garasi/[id]`.

---

## 7. Aturan bisnis

- **BR-01** (validasi & keunikan VIN/plat), **BR-02** (lookup VIN tiga tingkat, kini tanpa riwayat), **BR-03** (ATP & IU diterima), **BR-04** (hanya dealer resmi) — tetap berlaku.
- **BR-05** (sisa bay real-time): tetap, dengan daftar status aktif yang diperbarui (`PENDING` & `CANCELLED` tidak memakai bay).
- **BR-06** (pencegahan double-booking): dicek saat booking dibuat dan **dicek ulang saat admin mengonfirmasi booking Pending**.
- **BR-07 & BR-08** (stok bebas, reservasi, transfer/inden otomatis): **tidak lagi berlaku** — ketersediaan suku cadang menjadi keputusan manual Admin Dealer (Pending/Cancel).
- **BR-09** (urutan status work order): tetap, tanpa `WAITING_PARTS`; `WAITING_APPROVAL` hanya bisa dikirim jika ada item estimasi.
- Aturan lanjutan: persetujuan biaya tambahan final & tercatat (BR-10), `COMPLETED` final (BR-11), scoping admin per dealer & jejak audit (BR-12).

---

## 8. Deploy ke Vercel + Supabase

1. Buat proyek Supabase; siapkan connection string (transaction pooler port 6543 untuk runtime Vercel; session/direct URL untuk `prisma db push`).
2. Ubah `datasource db` di `prisma/schema.prisma` menjadi `provider = "postgresql"`.
3. Set env Vercel: `DATABASE_URL`, `ADMIN_PIN`, `SESSION_SECRET`.
4. Dari lokal dengan `DATABASE_URL` session/direct: `npx prisma generate && npx prisma db push` lalu opsional `npm run db:seed` (menghapus data yang ada).
5. Deploy — build command `prisma generate && next build`.

---

## 9. Struktur & riwayat versi

```text
prisma/            schema.prisma (Dealer, Rider, ServiceType, Motorcycle, Booking, WorkOrder, WorkOrderEvent, EstimateItem)
                   seed.ts
scripts/           smoke-test.mjs (12 skenario) · ui-check.mjs (9 alur + screenshot)
src/app/           masuk, rider, garasi, booking, dealer, admin, admin/antrean, admin/order/[id], api/*
src/components/    app-shell, admin-queue, booking-card, providers, role-gate, status-badge, theme-toggle
src/lib/           auth, password, availability (bay), bookings, constants, home-areas, geo, http, prisma, types
```

Versi ini dikembangkan dari commit baseline `c8b0ae2` (sistem lengkap dengan stok part, dashboard stok, dan riwayat VIN) lalu disederhanakan menjadi mode fokus booking servis. Gunakan `git log` untuk melihat riwayat perubahan.

### Batasan prototipe
- Admin memakai PIN demo; rider memakai email/password dengan cookie bertanda tangan. Belum ada rate limiting login atau manajemen sesi terpusat.
- Tidak ada payment gateway; pembayaran di dealer.
- Katalog VIN, harga paket, dan data demo bersifat simulasi. Foto/wordmark berasal dari situs resmi Harley-Davidson untuk keperluan prototipe; proyek ini bukan situs resmi Harley-Davidson Motor Company.
