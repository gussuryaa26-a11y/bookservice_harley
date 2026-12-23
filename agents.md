# AGENTS.md — H-D Service Hub Indonesia (Service Booking, Dealer Map & VIN Tracker)

## Tujuan Proyek
Aplikasi web *self-service* untuk pemesanan servis, pencarian lokasi dealer resmi melalui peta interaktif, pelacakan status pengerjaan (*live work order tracker*), dan pencatatan riwayat servis berbasis VIN pada ekosistem Harley-Davidson di Indonesia (seperti Sarana Harley-Davidson of Bali, Indomobil Harley-Davidson of Jakarta, Siliwangi Harley-Davidson Bandung, dan Harley-Davidson of Solo). Sistem ini juga mengecek ketersediaan suku cadang lintas dealer sebelum jadwal servis disahkan.

## Tech Stack
- **Framework:** Next.js (App Router), TypeScript, Tailwind CSS
- **Database & ORM:** Supabase (PostgreSQL) + Prisma ORM
- **Peta Interaktif:** Leaflet.js (`react-leaflet`) + OpenStreetMap (gratis tanpa API key berbayar)
- **Deploy:** Vercel
- **Ikon:** `lucide-react`

## Prinsip UI/UX & Akses
- Tampilan bersih, modern, dan maskulin sesuai identitas merek (palet hitam pekat `#111111`, abu-abu gelap `#1E1E1E`, aksen oranye Harley `#FA6600`, putih, dan abu-abu netral).
- Tanpa registrasi email/password yang rumit untuk prototipe: gunakan **pemilih peran langsung (*Rider / Admin Dealer*)** di halaman login/masuk; untuk Admin Dealer cukup gunakan PIN demo (`1234`) atau pilihan cabang cepat.
- Wajib ada *fallback* input/edit manual untuk nomor rangka (VIN) dan pemilihan dealer dari daftar teks apabila peta gagal dimuat.

## 2 Role Pengguna
1. **Rider (Pemilik Motor)**
   - **Garasi Digital Berbasis VIN:** Menambah dan mengelola data motor (VIN, model, tahun, kilometer, asal unit `ATP`/`IU`).
   - **Peta Interaktif Dealer Resmi:** Memantau lokasi dealer di seluruh Indonesia melalui peta, melihat jam operasional dan sisa slot *bay* hari ini, lalu memilih dealer langsung dari pin peta.
   - **Smart Service Booking:** Memilih jenis servis, tanggal/slot, serta mengecek ketersediaan suku cadang (*ready* di lokasi, *transfer* dari cabang lain, atau estimasi inden).
   - **Live Work Order Tracker & Approval:** Memantau linimasa progres pengerjaan motor secara *real-time*, menyetujui/menolak estimasi biaya tambahan secara digital, serta melihat riwayat servis lintas cabang berdasarkan VIN.
2. **Admin Dealer (Service Advisor / Bengkel)**
   - **Dashboard Ringkasan KPI:** Total *booking* masuk, slot *bay* terpakai hari ini, unit tertahan menunggu *part* (*aging WIP*), dan estimasi menunggu persetujuan.
   - **Manajemen Antrean & Work Order:** Daftar *booking* dengan filter status (`PENDING_STOCK_CHECK`, `CONFIRMED`, `CHECKED_IN`, `DIAGNOSING`, `WAITING_APPROVAL`, `WAITING_PARTS`, `IN_PROGRESS`, `QC`, `READY_FOR_PICKUP`, `COMPLETED`).
   - **Detail Pengerjaan & Estimasi:** Mengubah status *work order*, menambahkan catatan teknisi, mengunggah rincian temuan/biaya tambahan (jasa + *part*), serta melihat stok suku cadang cabang lain untuk opsi transfer.

## API Routes yang Harus Dibuat
- **`GET /api/dealers`**
  Mengambil daftar seluruh dealer resmi lengkap dengan koordinat peta (`latitude`, `longitude`), jam buka, jumlah *bay* tersedia, dan filter pulau/kota.
- **`GET /api/parts/availability`**
  Menerima parameter `partNumber` dan `dealerId`, lalu mengembalikan status stok lintas cabang:
  ```json
  { "part_number": "", "name": "", "selected_dealer_stock": 0, "status": "available|transfer_needed|backorder", "lead_time_days": 0, "alternative_dealers": [] }
