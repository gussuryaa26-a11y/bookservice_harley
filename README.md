# H-D Service Hub Indonesia

Sistem informasi layanan servis Harley-Davidson di **6 dealer resmi di Indonesia**: garasi digital berbasis VIN, booking servis, peta dealer, pengecekan stok suku cadang lintas cabang, live work order tracker, persetujuan biaya tambahan digital, serta beberapa dashboard operasional untuk Rider dan Admin Dealer.

Aplikasi ini dirancang sebagai **sistem internal**, bukan landing page pemasaran: alamat utama `/` langsung mengarah ke halaman login, dan seluruh fitur berada di dalam workspace dengan sidebar navigasi setelah pengguna masuk.

Dokumen ini melengkapi `agents.md` (kebutuhan produk) dan `businessrule.md` (aturan bisnis BR-01 s.d. BR-09).

---

## 0. Alur masuk & peta dashboard

```text
/ (redirect) → /masuk
                 ├── Rider        → /rider        Ringkasan workspace rider
                 │                   ├── /garasi            Garasi VIN & lookup motor
                 │                   ├── /booking           Wizard booking servis
                 │                   ├── /rider/booking     Daftar work order + detail & persetujuan
                 │                   └── /dealer            Peta dealer resmi
                 └── Admin Dealer → /admin         Ringkasan dealer (KPI + antrean prioritas)
                                     ├── /admin/antrean  Antrean & work order lengkap (filter status)
                                     ├── /admin/order/:id Detail pengerjaan, estimasi, catatan, stok
                                     ├── /admin/stok     Dashboard stok suku cadang lintas cabang
                                     └── /dealer         Peta dealer resmi
```

Semua halaman setelah login memakai cangkang aplikasi (`AppShell`) berisi sidebar peran, breadcrumb, jam WIB, pemilih tema, dan identitas sesi. Tidak ada halaman pemasaran, hero, atau tautan publik di luar login.

---

## 1. Ringkasan fitur

### Login
- Halaman `/masuk` bergaya sistem dan ringkas: header merek + pemilih peran **Rider / Admin Dealer** + formulir kredensial di tengah halaman, tanpa panel promosi.
- Rider masuk dengan **email dan password**. Password di-hash dengan `scrypt` + salt; sesi disimpan pada cookie `HttpOnly` bertanda tangan HMAC-SHA256 (`SESSION_SECRET`). Dua akun demo rider tersedia dan dapat diisi otomatis dari halaman login.
- Admin Dealer memilih cabang dan memasukkan PIN demo `1234`; sesi aktif disimpan di perangkat dan dapat diganti dengan keluar.

### Dashboard Rider
- **Ringkasan** (`/rider`) — KPI garasi & booking, work order berjalan, snapshot motor, dan servis terakhir.
- **Garasi VIN** (`/garasi`) — kelola motor, lookup VIN, edit, hapus, dan kartu motor dengan riwayat servis.
- **Booking Servis** (`/booking`) — wizard 3 langkah dengan pengecekan bay dan stok part otomatis. Dealer tujuan dipilih melalui **peta interaktif** atau daftar di bawahnya. Rekomendasi dihitung **per pulau**: hanya dealer di pulau yang sama dengan kota tempat tinggal rider yang diurutkan dari jarak terdekat dan ditandai ★ (maks. 3 teratas). Dealer di luar pulau tetap ditampilkan di bawah pemisah **“Di luar Pulau … · bukan rekomendasi”** dan hanya bisa dipilih manual. Jika pulau tempat tinggal belum memiliki dealer resmi (mis. Sumatera, Sulawesi, Kalimantan), tidak ada dealer yang diberi label rekomendasi. Saat kota tempat tinggal dipilih/diubah, **peta otomatis zoom ke daerah tersebut** (level kota; level regional bila dealer terdekat jauh); memilih dealer akan memfokuskan peta ke dealer itu, dan tombol **“Kembali ke area saya”** mengembalikan tampilan ke daerah tempat tinggal. Rider dapat mengubah kota tempat tinggal kapan pun di langkah 1.
- **Work Order & Riwayat** (`/rider/booking`) — daftar booking aktif/selesai, live tracker, persetujuan estimasi tambahan.
- **Peta Dealer** (`/dealer`) — peta interaktif dan daftar dealer resmi.

### Dashboard Admin Dealer
- **Ringkasan Dealer** (`/admin`) — KPI utama, daftar **Perlu Tindakan** (antrean prioritas), distribusi status work order, akses cepat, dan informasi dealer.
- **Antrean Work Order** (`/admin/antrean`) — tabel/kartu semua booking dengan filter 10 status + pencarian yang tersimpan di URL; tombol langsung ke detail pengerjaan.
- **Stok Suku Cadang** (`/admin/stok`) — dashboard inventaris: SKU terdaftar, stok bebas dealer, stok teralokasi, SKU perlu perhatian, filter kategori/status/pencarian, serta stok bebas cabang lain untuk transfer.
- **Peta Dealer** (`/dealer`) — peta yang sama, dengan navigasi workspace admin.

### Fitur operasional (dipakai kedua peran)
- **Garasi digital VIN** — tambah/edit/hapus motor, validasi VIN 17 karakter alfanumerik, nomor polisi opsional-unik, normalisasi huruf kapital & spasi, asal unit **ATP/IU**.
- **Auto-lookup data STNK** — urutan `database → vin_decoder (8 karakter awal VIN) → not_found (input manual)`. Fallback manual selalu tersedia.
- **Peta dealer resmi** — Leaflet + OpenStreetMap, filter pulau/kota/pencarian/tanggal, sisa bay real-time, jam bengkel, tombol telepon & booking. Bila peta/tile gagal dimuat, daftar dealer teks tetap lengkap dan dapat dipakai memilih dealer.
- **Smart service booking 3 langkah** — pilih motor & dealer → layanan, tanggal, slot jam, dan cek ketersediaan part otomatis → konfirmasi. Hasil langsung `CONFIRMED` (stok tersedia) atau `PENDING_STOCK_CHECK` (transfer/inden) dengan peringatan yang jelas.
- **Live work order tracker** — linimasa 10 status, catatan teknisi, estimasi biaya tambahan, tombol **Setujui/Tolak** (penolakan memakai dialog konfirmasi), pembaruan otomatis tiap 20 detik, riwayat servis lintas cabang pada VIN yang sama.
- **Detail work order admin** — transisi status berurutan, catatan perubahan status, catatan teknisi, tambah/hapus item estimasi (jasa + part dari katalog atau manual), stok bebas dealer sendiri & cabang alternatif untuk transfer.
- **Scoping dealer** — PIN demo + dealer aktif; admin tidak dapat membuka/mengubah work order dealer lain.

### Tema
- **Light & dark** dapat diganti kapan pun lewat tombol matahari/bulan di topbar workspace maupun halaman login. Pilihan disimpan di `localStorage`; tanpa pilihan tersimpan, tema mengikuti preferensi sistem. Tidak ada flash tema saat memuat halaman.

---

## 2. Tech stack

| Lapisan | Teknologi |
| --- | --- |
| Framework | Next.js 16.5 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS v4 + token semantik CSS (`src/app/globals.css`) |
| Database & ORM | Prisma ORM 6.19 — **SQLite** untuk lokal, siap dipindah ke **Supabase PostgreSQL** (lihat §8) |
| Peta | Leaflet 1.9 + `react-leaflet` 5 + OpenStreetMap |
| Ikon | `lucide-react` |
| Font | Barlow Condensed (display), Barlow (teks), IBM Plex Mono (label teknis) via `next/font` |
| Deploy | Vercel |

> **Catatan database:** proyek ini harus langsung bisa dijalankan tanpa kredensial cloud, sehingga konfigurasi lokal memakai SQLite (`prisma/dev.db`). Skema Prisma kompatibel dengan PostgreSQL; instruksi pindah ke Supabase ada di §8.

---

## 3. Menjalankan secara lokal

Prasyarat: **Node.js 20.9+** (diuji di Node 24) dan npm.

```powershell
npm install
Copy-Item .env.example .env      # sudah tersedia .env di repo lokal ini
npm run setup                    # prisma db push + seed data demo
npm run dev
```

Buka `http://localhost:3000` — alamat utama langsung mengarah ke halaman login (`/masuk`). Jika port terpakai, Next memilih port lain dan menampilkannya di terminal.

Perintah lain:

| Perintah | Fungsi |
| --- | --- |
| `npm run build` | `prisma generate && next build` (dipakai Vercel) |
| `npm run start` | Menjalankan hasil build produksi |
| `npm run db:seed` | Mengisi ulang data demo (menghapus seluruh data lama) |
| `npm run db:reset` | Reset skema + seed |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm run test:smoke` | Uji API end-to-end (butuh server aktif; lihat §7) |

### Akun demo

| Peran | Nama | Email | Password | Data |
| --- | --- | --- | --- | --- |
| Rider | Raka Pratama | `raka@hdservice.id` | `Raka1234` | 2 motor, 5 booking aktif, 1 estimasi menunggu persetujuan (`HD-0002`); tempat tinggal **Jakarta Selatan** |
| Rider | Dimas Saputra | `dimas@hdservice.id` | `Dimas1234` | 1 motor (Fat Boy 114), 1 booking menunggu stok (`HD-0008`); tempat tinggal **Bandung** |
| Admin Dealer | — | pilih dealer di formulir | PIN `1234` | 6 pilihan dealer resmi |

Di halaman login, ringkasan **2 akun demo rider** tampil ringkas di bawah formulir login. Klik salah satu kartunya untuk mengisi email & password otomatis, lalu klik **Masuk ke workspace rider**. Password akun demo tidak boleh dipakai di produksi.

Perbedaan akun:
- **Raka** dipakai untuk mencoba alur lengkap: garasi 2 motor, live tracker, persetujuan estimasi tambahan, riwayat lintas cabang, dan booking baru.
- **Dimas** adalah akun rider kedua dengan data lebih sedikit, berguna untuk menguji isolasi data antar-rider (motor/booking Dimas tidak terlihat oleh Raka, dan sebaliknya).

Data demo mencakup antara lain:
- `HD-0002` (Raka, Indomobil) berstatus **Menunggu persetujuan** — untuk mencoba persetujuan/penolakan estimasi tambahan dari sisi rider.
- `HD-0007` (Raka, Indomobil, Stage 1) berstatus **Menunggu stok / transfer** dari Anak Elang — untuk mencoba konfirmasi stok admin (akan gagal selama stok dealer belum cukup).
- `HD-0017` (Siliwangi, ganti ban) dan `HD-0026` (Plaza Surabaya, servis berkala) berstatus **transfer**; `HD-0025` & `HD-0030` berstatus **inden 21 hari**.
- Riwayat selesai di Indomobil dan Bali untuk VIN Street Glide `1HD1KBM13PB612345`.

Tanggal data demo dihitung relatif terhadap hari saat `db:seed` dijalankan (zona WIB). Jalankan ulang `npm run db:seed` bila data sudah terlalu lama.

---

## 4. Daftar dealer resmi yang tercantum

Hanya dealer dengan `isOfficial = true` yang disimpan, dikembalikan API, dan ditampilkan di peta/daftar/pilihan booking. Data (nama, alamat, telepon, koordinat, jam bengkel) dihimpun dari situs resmi masing-masing dealer dan pemberitaan penutupan dealer ke-6 (Kontan, 26 Oktober 2025), lalu disederhanakan untuk keperluan prototipe.

| # | Dealer | Kota | Pulau | Bay | Koordinat | Jam bengkel (ringkas) | Telepon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Anak Elang Harley-Davidson of Jakarta | Jakarta Barat | Jawa | 5 | -6.21746, 106.77751 | Sen–Jum 09–17 · Sab–Min 09–15 | 021-3878 2167 |
| 2 | Indomobil Harley-Davidson of Jakarta | Jakarta Timur | Jawa | 6 | -6.24247, 106.86362 | Sen–Jum 09–18 · Sab–Min 07–16 | 021-2289 7910 |
| 3 | Siliwangi Harley-Davidson of Bandung | Bandung | Jawa | 4 | -6.90463, 107.60484 | Setiap hari 09–17 | 022-2052 2988 |
| 4 | Kalimas Harley-Davidson of Solo Baru | Sukoharjo | Jawa | 3 | -7.60444, 110.81294 | Sel–Jum 09–16 · Sab 09–15 · Min 09–14 · **Sen tutup** | 0271-624159 |
| 5 | Sarana Harley-Davidson of Bali | Jimbaran, Badung | Bali | 4 | -8.77808, 115.16905 | Setiap hari 09–18 | 0361-703839 |
| 6 | Plaza Harley-Davidson of Surabaya | Surabaya | Jawa | 5 | -7.28584, 112.69971 | Sen–Jum 09–17 · Sab 09–15 · Min 07–15 | 031-3597 2000 |

Total **27 bay servis**. Sumber utama: halaman kontak resmi `anakelangharley.com`, `indomobilharleydavidson.com`, `siliwangiharleydavidson.com`, `kalimasharley.com`, `saranaharleybali.com`, `plazaharleydavidson.com`; konteks dealer ke-6 dari Kontan. Data dapat berubah — verifikasi ulang sebelum produksi.

Katalog part, harga jasa/part, dan stok dalam aplikasi adalah **data simulasi** untuk demo alur bisnis, bukan daftar harga resmi.

---

## 5. Aturan bisnis yang diterapkan

### BR-01 s.d. BR-09 (sesuai `businessrule.md`)

| Kode | Implementasi |
| --- | --- |
| **BR-01** | Normalisasi VIN (hapus spasi, uppercase) dan plat; VIN tepat 17 karakter alfanumerik; VIN unik; plat opsional tetapi unik bila diisi; validasi di API dan form. |
| **BR-02** | `POST /api/motorcycles/lookup`: cari DB (VIN atau plat) → jika tidak ada dan VIN ≥ 8 karakter, cocokkan katalog awalan VIN → `not_found`. Respons `database` menyertakan riwayat servis selesai. |
| **BR-03** | `sourceType` menerima `ATP` dan `IU`; keduanya dapat ditambahkan dan di-booking di semua dealer resmi. |
| **BR-04** | Semua query dealer memfilter `isOfficial: true`. Peta punya error boundary + peringatan kegagalan tile + daftar teks lengkap dengan tombol pilih dealer. |
| **BR-05** | `Sisa Bay = totalBays − jumlah booking aktif pada tanggal terpilih`; status aktif = semua kecuali `READY_FOR_PICKUP` dan `COMPLETED` (`PENDING_STOCK_CHECK` belum memakai bay). Dihitung ulang di API setiap permintaan. |
| **BR-06** | Booking/konfirmasi ditolak `409` bila bay pada tanggal penuh **atau** slot jam penuh. Dicek di dalam transaksi sebelum `CONFIRMED`. |
| **BR-07** | `Available Qty = stockQty − reservedQty`; hanya stok bebas yang ditawarkan di API, halaman booking, dan panel admin. |
| **BR-08** | `GET /api/parts/availability` mengembalikan `available` / `transfer_needed` (daftar dealer alternatif + hari transfer) / `backorder` (lead time inden). Booking `available` → `CONFIRMED` + `reservedQty += qty`; lainnya → `PENDING_STOCK_CHECK` tanpa reservasi. Konfirmasi admin memeriksa ulang stok & bay; bila stok belum cukup, respons `409` + data stok terbaru dan status tetap `PENDING_STOCK_CHECK`. |
| **BR-09** | Transisi status hanya lewat `ADMIN_NEXT_STATUSES`; lompatan/mundur ditolak `409`. `WAITING_APPROVAL` mensyaratkan minimal satu item estimasi. Approve/Reject rider hanya sekali dan otomatis melanjutkan ke `IN_PROGRESS`. Setiap perubahan tercatat sebagai `WorkOrderEvent`. |

### Aturan lanjutan (dokumen `businessrule.md` berhenti di BR-09)

File `businessrule.md` di folder ini berakhir pada BR-09 (baris 61), sehingga tiga aturan berikut dirancang dan diimplementasikan agar alur end-to-end konsisten:

- **BR-10 — Persetujuan biaya digital:** hanya `WAITING_APPROVAL` dengan `additionalEstimateStatus = PENDING` yang bisa diputuskan; keputusan (`APPROVED`/`REJECTED`) final dan tercatat di linimasa. Admin masih dapat menambah/menghapus item selama status masih `PENDING`; menghapus item terakhir mengembalikan status ke `DIAGNOSING`.
- **BR-11 — Penyelesaian work order:** `COMPLETED` mengonsumsi part yang dialokasikan (`stockQty -= qty`, `reservedQty -= qty`), mengisi `completedAt`, melepas pemakaian bay (karena tidak lagi aktif), dan menyimpan riwayat pada VIN. `COMPLETED` bersifat final.
- **BR-12 — Jejak audit & scoping dealer:** semua aksi status/estimasi admin memerlukan PIN dan header dealer yang cocok dengan pemilik work order; perubahan status, catatan, dan keputusan rider tidak dapat dihapus dan tampil di linimasa.

---

## 6. Struktur proyek

```text
prisma/
  schema.prisma           # Dealer, Part, PartStock, ServiceType, Motorcycle, Booking, WorkOrder, Event, EstimateItem
  seed.ts                 # 6 dealer, 7 part, 5 layanan, 8 motor, 30 booking + riwayat
scripts/
  smoke-test.mjs          # Uji API end-to-end (21 skenario)
  ui-check.mjs            # Pemeriksaan alur & screenshot dengan Playwright Core (opsional)
public/images/            # Foto motor resmi (prototipe) & wordmark
src/
  app/
    page.tsx              # redirect("/masuk") — tanpa landing page pemasaran
    masuk/                # Halaman login sistem (pemilih peran + formulir, satu kolom terpusat)
    dealer/               # Peta interaktif + daftar dealer + fallback (layout AppShell otomatis)
    garasi/               # Garasi VIN (list + form lookup/tambah/edit/hapus) + layout AppShell
    garasi/[id]/          # Kartu motor + riwayat servis lintas cabang
    booking/              # Wizard booking 3 langkah + layout AppShell
    rider/                # Ringkasan workspace rider + layout AppShell
    rider/booking/        # Daftar work order + detail live tracker & approval
    admin/                # Ringkasan dealer (KPI + antrean prioritas) + layout AppShell
    admin/antrean/        # Dashboard antrean work order (filter status + pencarian)
    admin/stok/           # Dashboard stok suku cadang lintas cabang
    admin/order/[id]/     # Kontrol work order, estimasi, catatan, stok
    api/                  # Route handlers (lihat §7)
  components/
    app-shell.tsx         # Sidebar peran + topbar + breadcrumb + jam WIB (semua halaman setelah login)
    admin-queue.tsx       # Tabel/kartu antrean dengan filter status & pencarian tersinkron URL
    providers.tsx         # Tema, sesi (localStorage), toast
    role-gate.tsx         # Penjaga peran + loading state
    status-badge.tsx, booking-card.tsx, theme-toggle.tsx
  lib/
    availability.ts       # BR-05..BR-08 (stok bebas, reservasi, konsumsi, sisa bay)
    bookings.ts           # Include relasi & generator kode booking
    constants.ts          # Status, jam operasional, format, katalog VIN
    motorcycle-validation.ts
    http.ts               # ApiError, requireAdmin, jsonError
    prisma.ts / types.ts
  app/globals.css         # Token "Milwaukee Steel" + komponen dalam @layer
```

### Arah desain — "Milwaukee Steel" untuk sistem informasi

- **Bukan landing page:** tidak ada hero pemasaran, bagian "cara kerja", daftar harga promosi, atau ajakan bergaya iklan. Halaman pertama adalah login; setelah masuk, seluruh layar adalah workspace operasional dengan sidebar, topbar, breadcrumb, dan area data.
- **Palet:** light = kertas bengkel hangat (`#F2EFE9`) + tinta `#141414` + oranye Harley `#FA6600`; dark = grafit `#0C0C0C` / `#151515` dengan aksen yang sama. Sidebar selalu gelap sebagai jangkar navigasi; aksen oranye dipakai hemat untuk status aktif, tombol utama, dan angka kunci.
- **Tipografi:** Barlow Condensed 800 untuk judul halaman dan angka KPI; Barlow untuk teks; IBM Plex Mono untuk kode booking, VIN, nomor part, dan label teknis.
- **Form & data:** sudut 2px, garis rambut, kartu KPI, tabel data padat dengan header jelas, garis aksen 3px di bagian atas panel aksi, dan badge status yang selalu membawa label teks (bukan warna saja).
- **Aksesibilitas:** skip link, landmark, satu `h1` per halaman, label form eksplisit, error terhubung `aria-describedby`/`role=alert`, fokus terlihat, target sentuh ≥ 44px, dialog konfirmasi native `<dialog>`, `prefers-reduced-motion`, dan kontras teks dicek untuk kedua tema.

---

## 7. API & pengujian

| Method & path | Keterangan |
| --- | --- |
| `GET /api/dealers?island=&city=&q=&date=` | Dealer resmi + jam + sisa bay tanggal terpilih |
| `GET /api/dealers/:id/availability?date=` | Total/terpakai/sisa bay + status tiap slot jam |
| `GET /api/parts/availability?partNumber=&dealerId=&qty=` | Kontrak utama: `part_number, name, selected_dealer_stock, status, lead_time_days, alternative_dealers` |
| `GET /api/services` | Paket servis, harga jasa, komposisi part |
| `GET /api/parts` | Katalog part untuk form estimasi admin |
| `POST /api/auth/rider/login` | Login rider `{ email, password }` → set cookie sesi `HttpOnly` |
| `GET /api/auth/rider/me` | Profil rider dari cookie sesi aktif (termasuk kota & koordinat tempat tinggal) |
| `PATCH /api/rider/location` | Simpan kota tempat tinggal rider `{ areaId }` untuk rekomendasi dealer terdekat |
| `POST /api/auth/logout` | Hapus cookie sesi rider |
| `POST /api/motorcycles/lookup` | BR-02 (butuh sesi rider) |
| `GET /api/motorcycles` · `POST /api/motorcycles` | Daftar/tambah motor milik rider yang sedang masuk (cookie sesi) |
| `GET/PATCH/DELETE /api/motorcycles/:id` | Detail/edit/hapus; hanya pemilik, dan hapus hanya bila belum punya booking |
| `GET /api/bookings` | Booking milik rider yang sedang masuk (cookie sesi) |
| `GET /api/bookings?dealerId=` | Booking dealer (header `x-admin-pin`, `x-dealer-id`) |
| `POST /api/bookings` | Buat booking (BR-05..BR-08); identitas rider diambil dari sesi server |
| `GET /api/bookings/:id` | Detail live tracker; boleh pemilik booking atau admin dealer terkait |
| `PATCH /api/bookings/:id` | Admin: ubah status / catatan teknisi (header admin) |
| `POST /api/bookings/:id/approval` | Rider pemilik: `{ decision: "APPROVE" \| "REJECT" }` |
| `POST /api/work-orders/:id/estimate-items` | Admin: tambah item jasa/part |
| `DELETE /api/work-orders/:id/estimate-items/:itemId` | Admin: hapus item saat estimasi masih `PENDING` |
| `POST /api/admin/verify` | Verifikasi PIN + dealer |
| `GET /api/admin/dashboard?dealerId=` | KPI + antrean (header admin) |
| `GET /api/admin/stock?dealerId=` | Dashboard stok: stok fisik/dipesan/bebas per SKU, status, dan stok bebas cabang lain (header admin) |

Contoh:

```bash
curl "http://localhost:3000/api/parts/availability?partNumber=29400051&dealerId=indomobil-jakarta"
# { "part_number":"29400051", "name":"Screamin' Eagle High-Flow Air Filter Kit",
#   "selected_dealer_stock":0, "status":"transfer_needed", "lead_time_days":2,
#   "alternative_dealers":[{"dealer_name":"Anak Elang Harley-Davidson of Jakarta", ...}] }
```

### Smoke test

Dengan server berjalan (mis. `npm run dev -- -p 3001`):

```powershell
$env:BASE_URL="http://localhost:3001"; npm run test:smoke
```

21 skenario diuji: autentikasi rider (email/password, cookie HttpOnly, endpoint terlindungi), lokasi tempat tinggal rider, filter dealer resmi, bentuk respons part, stok bebas vs reserved, transfer/backorder, dashboard stok admin, lookup VIN tiga tingkat, validasi/keunikan VIN & plat, PIN admin, scoping dealer, KPI, kapasitas bay & double-booking, reservasi stok, gagal/sukses konfirmasi `PENDING → CONFIRMED`, transisi status berurutan, approval & reject, konsumsi stok saat `COMPLETED`.

> Tes menulis data uji ke database. Setelah selesai jalankan `npm run db:seed` untuk mengembalikan data demo.

Pemeriksaan alur UI + screenshot (opsional, membutuhkan Chrome lokal; atur `CHROME_PATH` bila lokasinya berbeda):

```powershell
$env:BASE_URL="http://localhost:3001"; npm run test:ui
```

Skenario: redirect `/` → `/masuk`, login rider demo Raka (email + password) → dashboard, logout → login akun demo kedua Dimas → dashboard, navigasi sidebar ke Work Order & Riwayat dan Booking Servis (peta dealer, rekomendasi dari kota tempat tinggal, ganti kota Jakarta Selatan → Bandung → kembali, pilih dealer dari daftar), logout → login admin Indomobil → Ringkasan Dealer, filter Antrean Work Order, dashboard Stok Suku Cadang, buka detail work order, serta login admin + drawer navigasi di viewport mobile.

---

## 8. Deploy ke Vercel + Supabase (PostgreSQL)

SQLite hanya untuk lokal — Vercel serverless tidak menyimpan file persisten. Untuk produksi:

1. Buat proyek Supabase, ambil connection string:
   - **Database URL** untuk runtime Vercel: gunakan *Transaction pooler* (port `6543`) dengan `?pgbouncer=true&connection_limit=1`.
   - Untuk `prisma db push`/`db:seed`, gunakan *Session pooler* (port `5432`) atau koneksi langsung.
2. Ubah `datasource db` di `prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
3. Set environment variable di Vercel: `DATABASE_URL` (transaction pooler), `ADMIN_PIN` (ganti dari `1234`), dan `SESSION_SECRET` (string acak panjang untuk menandatangani cookie sesi rider).
4. Dari lokal, arahkan `DATABASE_URL` ke session/direct URL Supabase lalu jalankan:
   ```powershell
   npx prisma generate
   npx prisma db push
   npm run db:seed   # opsional; PERINGATAN: menghapus data yang ada
   ```
5. Deploy ke Vercel. Build command sudah `prisma generate && next build`.
6. Ganti `SHOP_INFO.adminPinDemo` di `src/lib/constants.ts` bila PIN produksi berbeda, atau (untuk produksi penuh) ganti verifikasi PIN dengan autentikasi staf dealer + sesi terenkripsi.

---

## 9. Batasan prototipe

- Rider login dengan email + password (hash `scrypt`) dan sesi cookie `HttpOnly` bertanda tangan HMAC. API motor, booking, lookup VIN, dan approval mengambil identitas rider dari sesi server—bukan dari parameter klien—sehingga data antar-rider terisolasi. Belum ada fitur registrasi, lupa password, verifikasi email, atau rate limiting login; akun rider dibuat melalui seed/admin database.
- PIN admin demo `1234` dikirim lewat header dari klien; cukup untuk prototipe, bukan untuk produksi.
- Tidak ada payment gateway; pembayaran dilakukan di dealer.
- Katalog VIN, part, harga, dan stok adalah simulasi.
- Foto motor dan wordmark diambil dari situs resmi Harley-Davidson untuk keperluan prototipe. Proyek ini bukan situs resmi Harley-Davidson Motor Company.
