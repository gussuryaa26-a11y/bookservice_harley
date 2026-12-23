# BUSINESS_RULES.md — H-D Service Hub Indonesia

Dokumen ini mendefinisikan **Aturan Bisnis (Business Rules)** resmi untuk aplikasi **H-D Service Hub Indonesia**. Seluruh validasi API, logika database (Prisma/Supabase), dan alur antarmuka (UI) wajib mematuhi aturan **BR-01** hingga **BR-12** di bawah ini.

---

## 1. Garasi Digital & Lookup STNK

### **BR-01 — Validasi & Keunikan Identitas Motor**
- Setiap unit motor wajib memiliki **`vin` (Nomor Rangka)** yang unik, terdiri dari tepat **17 karakter alfanumerik** (huruf kapital).
- **`plateNumber` (Nomor Polisi/Plat)** bersifat opsional, tetapi jika diisi wajib unik (tidak boleh terdaftar pada dua motor berbeda).
- Sistem wajib melakukan normalisasi input (menghapus spasi berlebih dan mengubah ke huruf kapital) sebelum validasi.

### **BR-02 — Prioritas Auto-Lookup Data STNK**
Saat pengguna memasukkan `vin` dan/atau `plateNumber` pada endpoint `POST /api/motorcycles/lookup`, sistem wajib mengeksekusi pencarian dengan urutan prioritas berikut:
1. **Cek Database (`source: "database"`):** Jika unit sudah terdaftar, kembalikan seluruh detail motor beserta riwayat servis terakhirnya.
2. **Dekoder Awalan VIN (`source: "vin_decoder"`):** Jika belum ada di database, cocokkan 8 karakter pertama `vin` ke kamus katalog simulasi untuk mengisi otomatis `model` dan `year`.
3. **Fallback Input Manual (`source: "not_found"`):** Jika tidak ditemukan di keduanya, izinkan pengguna mengisi jenis dan tahun motor secara manual.

### **BR-03 — Kebijakan Asal Unit (ATP & IU)**
- Motor dengan `sourceType = ATP` (resmi) maupun `sourceType = IU` (Importir Umum) sama-sama diizinkan mendaftar ke garasi digital dan melakukan *booking* servis di seluruh jaringan dealer resmi yang terdaftar.

---

## 2. Peta Interaktif & Pemilihan Dealer

### **BR-04 — Filter Dealer Resmi Terverifikasi**
- Peta interaktif (`/dealers`) dan daftar pemilihan tujuan *booking* hanya menampilkan dealer dengan status **`isOfficial = true`**.
- Jika peta Leaflet/OpenStreetMap gagal dimuat, antarmuka wajib menyediakan *fallback* daftar teks lengkap dengan tombol pemilihan dealer.

### **BR-05 — Kalkulasi Sisa Slot Bay Real-Time**
- Informasi ketersediaan slot pada *popup* pin peta maupun halaman *booking* dihitung secara dinamis menggunakan rumus:
  $$\text{Sisa Bay} = \text{totalBays} - \text{Jumlah Work Order Aktif pada tanggal terpilih}$$
- Status *work order* yang dihitung sebagai pemakaian *bay* adalah status aktif di luar `READY_FOR_PICKUP` dan `COMPLETED`.

---

## 3. Service Booking & Stok Suku Cadang

### **BR-06 — Pencegahan Double-Booking**
- Sistem wajib menolak perubahan status *booking* menjadi **`CONFIRMED`** apabila jumlah *booking* / *work order* pada slot tanggal/jam dan dealer tersebut sudah mencapai batas `totalBays`.

### **BR-07 — Pemisahan Stok Bebas vs. Dipesan**
- Stok suku cadang yang boleh ditawarkan kepada pelanggan baru adalah **Stok Bebas**:
  $$\text{Available Qty} = \text{stockQty} - \text{reservedQty}$$
- Suku cadang yang sudah dialokasikan untuk *booking* / *work order* lain (`reservedQty`) tidak boleh dijual atau dijanjikan ulang ke pelanggan lain.

### **BR-08 — Aturan Ketersediaan Suku Cadang Sebelum Konfirmasi**
Sebelum jadwal *booking* disahkan, sistem mengecek stok melalui `GET /api/parts/availability` dengan tiga kemungkinan hasil:
1. **`available` (Tersedia di Dealer Pilihan):** `Available Qty >= qty dibutuhkan`. *Booking* boleh langsung masuk ke status **`CONFIRMED`** dan `reservedQty` bertambah.
2. **`transfer_needed` (Kosong di Lokasi, Ada di Cabang Lain):** Status *booking* tertahan di **`PENDING_STOCK_CHECK`**. Sistem menampilkan daftar dealer alternatif untuk opsi transfer stok antar-cabang.
3. **`backorder` (Kosong di Semua Cabang):** Status *booking* tertahan di **`PENDING_STOCK_CHECK`**. Sistem wajib menampilkan estimasi waktu inden (`leadTimeDays`) dan peringatan kepada Rider sebelum jadwal disahkan.

---

## 4. Work Order & Persetujuan Biaya Digital

### **BR-09 — Urutan Status Work Order Baku**
- Perubahan status pada `WorkOrder` wajib mengikuti tahapan yang berurutan:
  ```text
  CHECKED_IN -> DIAGNOSING -> [WAITING_APPROVAL / WAITING_PARTS] -> IN_PROGRESS -> QC -> READY_FOR_PICKUP -> COMPLETED