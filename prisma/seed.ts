import { PrismaClient } from "@prisma/client";
import { addDaysKey, todayJakartaKey } from "../src/lib/constants";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const today = todayJakartaKey();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
const hoursAgo = (n: number) => new Date(now.getTime() - n * 60 * 60 * 1000);

function weekHours(
  spec: Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, [string, string] | null>>,
  fallback: [string, string] | null = null,
): string {
  const out: Record<string, [string, string] | null> = {};
  for (let d = 0; d < 7; d++) {
    const value = spec[d as 0 | 1 | 2 | 3 | 4 | 5 | 6];
    out[String(d)] = value === undefined ? fallback : value;
  }
  return JSON.stringify(out);
}

const DEALERS = [
  {
    id: "anak-elang-jakarta",
    name: "Anak Elang Harley-Davidson of Jakarta",
    shortName: "Anak Elang Jakarta",
    city: "Jakarta Barat",
    province: "DKI Jakarta",
    island: "Jawa",
    address: "Jl. Raya Kebayoran Lama No. 1, RT.6/RW.8, Sukabumi Selatan, Kebon Jeruk, Jakarta Barat 11560",
    phone: "021-3878 2167",
    latitude: -6.217464464885831,
    longitude: 106.77751025837058,
    slotCapacity: 4,
    timezone: "Asia/Jakarta",
    hoursJson: weekHours({ 0: ["09:00", "15:00"], 1: ["09:00", "17:00"], 2: ["09:00", "17:00"], 3: ["09:00", "17:00"], 4: ["09:00", "17:00"], 5: ["09:00", "17:00"], 6: ["09:00", "15:00"] }),
    workshopNote: "Bengkel: Sen–Jum 09.00–17.00 · Sab–Min 09.00–15.00",
  },
  {
    id: "indomobil-jakarta",
    name: "Indomobil Harley-Davidson of Jakarta",
    shortName: "Indomobil Jakarta",
    city: "Jakarta Timur",
    province: "DKI Jakarta",
    island: "Jawa",
    address: "Wisma Indomobil 1 Lt. 5, Jl. Letjen M.T. Haryono Kav. 8, Jakarta Timur 13330",
    phone: "021-2289 7910",
    latitude: -6.2424664,
    longitude: 106.8636189,
    slotCapacity: 4,
    timezone: "Asia/Jakarta",
    hoursJson: weekHours({ 0: ["07:00", "16:00"], 1: ["09:00", "18:00"], 2: ["09:00", "18:00"], 3: ["09:00", "18:00"], 4: ["09:00", "18:00"], 5: ["09:00", "18:00"], 6: ["07:00", "16:00"] }),
    workshopNote: "Showroom: Sen–Jum 09.00–18.00 · Sab–Min 07.00–16.00",
  },
  {
    id: "siliwangi-bandung",
    name: "Siliwangi Harley-Davidson of Bandung",
    shortName: "Siliwangi Bandung",
    city: "Bandung",
    province: "Jawa Barat",
    island: "Jawa",
    address: "Jl. Wastukencana No. 105, Bandung 40116",
    phone: "022-2052 2988",
    latitude: -6.9046324,
    longitude: 107.6048396,
    slotCapacity: 4,
    timezone: "Asia/Jakarta",
    hoursJson: weekHours({}, ["09:00", "17:00"]),
    workshopNote: "Bengkel: setiap hari 09.00–17.00",
  },
  {
    id: "kalimas-solo-baru",
    name: "Kalimas Harley-Davidson of Solo Baru",
    shortName: "Kalimas Solo Baru",
    city: "Sukoharjo",
    province: "Jawa Tengah",
    island: "Jawa",
    address: "Jl. Raya Solo Permai Blok HH No. 9, Madegondo, Grogol, Sukoharjo 57552",
    phone: "0271-624159",
    latitude: -7.6044362,
    longitude: 110.8129398,
    slotCapacity: 4,
    timezone: "Asia/Jakarta",
    hoursJson: weekHours({ 0: ["09:00", "14:00"], 1: null, 2: ["09:00", "16:00"], 3: ["09:00", "16:00"], 4: ["09:00", "16:00"], 5: ["09:00", "16:00"], 6: ["09:00", "15:00"] }),
    workshopNote: "Bengkel tutup setiap Senin · Sel–Jum 09.00–16.00 · Sab 09.00–15.00 · Min 09.00–14.00",
  },
  {
    id: "sarana-bali",
    name: "Sarana Harley-Davidson of Bali",
    shortName: "Sarana Bali",
    city: "Jimbaran, Badung",
    province: "Bali",
    island: "Bali",
    address: "Jl. Uluwatu I No. 88, Jimbaran, Badung 80361",
    phone: "0361-703839",
    latitude: -8.7780823,
    longitude: 115.1690454,
    slotCapacity: 4,
    timezone: "Asia/Makassar",
    hoursJson: weekHours({}, ["09:00", "18:00"]),
    workshopNote: "Bengkel: setiap hari 09.00–18.00",
  },
  {
    id: "plaza-surabaya",
    name: "Plaza Harley-Davidson of Surabaya",
    shortName: "Plaza Surabaya",
    city: "Surabaya",
    province: "Jawa Timur",
    island: "Jawa",
    address: "Jl. Mayjen HR. Muhammad No. 26, Putat Gede, Sukomanunggal, Surabaya 60189",
    phone: "031-3597 2000",
    latitude: -7.2858379,
    longitude: 112.6997136,
    slotCapacity: 4,
    timezone: "Asia/Jakarta",
    hoursJson: weekHours({ 0: ["07:00", "15:00"], 1: ["09:00", "17:00"], 2: ["09:00", "17:00"], 3: ["09:00", "17:00"], 4: ["09:00", "17:00"], 5: ["09:00", "17:00"], 6: ["09:00", "15:00"] }),
    workshopNote: "Bengkel: Sen–Jum 09.00–17.00 · Sab 09.00–15.00 · Min 07.00–15.00",
  },
];

const SERVICES = [
  { id: "general-service", name: "Servis Berkala", shortDescription: "General service — oli, filter, cairan, dan 20 titik pemeriksaan.", description: "Paket perawatan rutin untuk menjaga performa mesin V-Twin Anda: penggantian oli mesin, filter oli, pelumasan primary chaincase, cairan transmisi, dan pengecekan menyeluruh.", price: 2635000, durationMinutes: 120, icon: "wrench", isPopular: true, sortOrder: 1 },
  { id: "stage1", name: "Stage 1 Performance", shortDescription: "High-flow air filter, remap ECM, dan pengecekan performa.", description: "Tingkatkan respons throttle dan suara khas V-Twin dengan paket Stage 1: high-flow air filter, kalibrasi ECM, dan pengecekan performa.", price: 4100000, durationMinutes: 180, icon: "gauge", isPopular: false, sortOrder: 2 },
  { id: "brake-service", name: "Servis Rem", shortDescription: "Ganti kampas rem, bersihkan kaliper, dan bleeding minyak rem.", description: "Pemeriksaan sistem pengereman menyeluruh: penggantian kampas rem, pembersihan kaliper, pengecekan cakram, dan bleeding minyak rem.", price: 1335000, durationMinutes: 90, icon: "disc", isPopular: false, sortOrder: 3 },
  { id: "tire-replacement", name: "Ganti Ban Belakang", shortDescription: "Lepas roda, ganti ban belakang, balancing, dan cek tekanan.", description: "Penggantian ban belakang, termasuk pelepasan roda, balancing, dan pengecekan tekanan serta kondisi velg.", price: 3400000, durationMinutes: 90, icon: "circle-dot", isPopular: false, sortOrder: 4 },
  { id: "diagnostic", name: "Diagnosa & Custom Check", shortDescription: "Scan ECM, cek suara mesin, dan konsultasi modifikasi.", description: "Sesi diagnosa menyeluruh menggunakan alat scan resmi. Cocok sebelum touring jauh atau sebelum melakukan modifikasi.", price: 350000, durationMinutes: 60, icon: "stethoscope", isPopular: false, sortOrder: 5 },
];

const MOTORCYCLES = [
  { id: "moto-raka-street-glide", vin: "1HD1KBM13PB612345", plateNumber: "B 6060 HD", model: "Street Glide", year: 2023, mileage: 12400, color: "Vivid Black", sourceType: "ATP", ownerName: "Raka Pratama" },
  { id: "moto-raka-pan-america", vin: "1HD1YAJ18NB620417", plateNumber: "B 1250 PA", model: "Pan America 1250 Special", year: 2023, mileage: 18750, color: "Baja Orange", sourceType: "IU", ownerName: "Raka Pratama" },
  { id: "moto-dimas-fatboy", vin: "1HD1YJ412NB630118", plateNumber: "B 114 FB", model: "Fat Boy 114", year: 2022, mileage: 8900, color: "Vivid Black", sourceType: "ATP", ownerName: "Dimas Saputra" },
  { id: "moto-arif-sportster", vin: "1HD4LE214NB641209", plateNumber: "D 975 SS", model: "Sportster S", year: 2023, mileage: 5200, color: "White Sand Pearl", sourceType: "ATP", ownerName: "Arif Hidayat" },
  { id: "moto-bayu-roadglide", vin: "1HD1KEM15NB655321", plateNumber: "B 8080 RG", model: "Road Glide Special", year: 2022, mileage: 22100, color: "Gunship Gray", sourceType: "ATP", ownerName: "Bayu Nugroho" },
  { id: "moto-sinta-streetbob", vin: "1HD1GXM16NB677888", plateNumber: "L 777 SB", model: "Street Bob", year: 2021, mileage: 9400, color: "Black Denim", sourceType: "IU", ownerName: "Sinta Maharani" },
  { id: "moto-andi-fatboy", vin: "1HD1YJ413PB690001", plateNumber: "B 4400 FB", model: "Fat Boy 114", year: 2023, mileage: 6100, color: "Bright Billiard Blue", sourceType: "ATP", ownerName: "Andi Wijaya" },
  { id: "moto-fajar-panamerica", vin: "1HD1YAJ19PB690002", plateNumber: "B 7788 PA", model: "Pan America 1250 Special", year: 2023, mileage: 7900, color: "Alpine Green", sourceType: "IU", ownerName: "Fajar Ramadhan" },
];

const servicePrice = new Map(SERVICES.map((s) => [s.id, s.price]));
const serviceDuration = new Map(SERVICES.map((s) => [s.id, s.durationMinutes]));
const motorMileage = new Map(MOTORCYCLES.map((m) => [m.id, m.mileage]));

type SeedBooking = {
  code: string;
  riderName: string;
  riderPhone: string;
  motorcycleId: string;
  dealerId: string;
  serviceId: string;
  date: string;
  timeSlot: string;
  status: "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  notes?: string;
  statusReason?: string;
  createdAt: Date;
  confirmedAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
};

async function seedBooking(b: SeedBooking) {
  await prisma.booking.create({
    data: {
      code: b.code,
      riderName: b.riderName,
      riderPhone: b.riderPhone,
      motorcycleId: b.motorcycleId,
      dealerId: b.dealerId,
      serviceId: b.serviceId,
      date: b.date,
      timeSlot: b.timeSlot,
      durationMinutes: serviceDuration.get(b.serviceId) ?? 60,
      status: b.status,
      statusReason: b.statusReason ?? null,
      notes: b.notes ?? null,
      mileageAtService: motorMileage.get(b.motorcycleId) ?? null,
      estimatedTotal: servicePrice.get(b.serviceId) ?? 0,
      confirmedAt: b.confirmedAt ?? null,
      startedAt: b.startedAt ?? null,
      completedAt: b.completedAt ?? null,
      cancelledAt: b.cancelledAt ?? null,
      createdAt: b.createdAt,
      updatedAt: now,
    },
  });
}

const RAKA = { riderName: "Raka Pratama", riderPhone: "0812-9000-1234" };
const DIMAS = { riderName: "Dimas Saputra", riderPhone: "0813-5555-0101" };
const ARIF = { riderName: "Arif Hidayat", riderPhone: "0856-7777-0202" };
const BAYU = { riderName: "Bayu Nugroho", riderPhone: "0811-8888-0303" };
const SINTA = { riderName: "Sinta Maharani", riderPhone: "0821-2222-0404" };
const ANDI = { riderName: "Andi Wijaya", riderPhone: "0815-3333-0505" };
const FAJAR = { riderName: "Fajar Ramadhan", riderPhone: "0877-4444-0606" };

async function main() {
  console.log("Membersihkan data lama...");
  await prisma.rider.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.motorcycle.deleteMany();
  await prisma.serviceType.deleteMany();
  await prisma.dealer.deleteMany();

  console.log("Seeding akun rider demo...");
  const demoRiders = [
    { email: "raka@hdservice.id", password: "Raka1234", name: "Raka Pratama", phone: "0812-9000-1234", homeAreaId: "jakarta-selatan", homeCity: "Jakarta Selatan", homeLatitude: -6.2615, homeLongitude: 106.8106 },
    { email: "dimas@hdservice.id", password: "Dimas1234", name: "Dimas Saputra", phone: "0813-5555-0101", homeAreaId: "bandung", homeCity: "Bandung", homeLatitude: -6.9175, homeLongitude: 107.6191 },
  ];
  for (const r of demoRiders) {
    await prisma.rider.create({ data: { email: r.email, passwordHash: hashPassword(r.password), name: r.name, phone: r.phone, homeAreaId: r.homeAreaId, homeCity: r.homeCity, homeLatitude: r.homeLatitude, homeLongitude: r.homeLongitude } });
  }

  console.log("Seeding dealer resmi, layanan, dan garasi...");
  for (const dealer of DEALERS) await prisma.dealer.create({ data: { ...dealer, isOfficial: true } });
  for (const service of SERVICES) await prisma.serviceType.create({ data: service });
  for (const moto of MOTORCYCLES) await prisma.motorcycle.create({ data: { ...moto, createdAt: daysAgo(400) } });

  console.log("Seeding booking...");
  const seeds: SeedBooking[] = [
    // ---------- INDOMOBIL JAKARTA (4 slot per gelombang) ----------
    { ...RAKA, code: "HD-0001", motorcycleId: "moto-raka-street-glide", dealerId: "indomobil-jakarta", serviceId: "general-service", date: today, timeSlot: "09:00", status: "IN_PROGRESS", createdAt: daysAgo(2), confirmedAt: daysAgo(1), startedAt: hoursAgo(2), notes: "Suara mesin sedikit kasar saat dingin." },
    { ...RAKA, code: "HD-0002", motorcycleId: "moto-raka-pan-america", dealerId: "indomobil-jakarta", serviceId: "brake-service", date: today, timeSlot: "11:00", status: "CONFIRMED", createdAt: daysAgo(1), confirmedAt: hoursAgo(20) },
    { ...ARIF, code: "HD-0003", motorcycleId: "moto-arif-sportster", dealerId: "indomobil-jakarta", serviceId: "diagnostic", date: today, timeSlot: "13:00", status: "PENDING", createdAt: hoursAgo(5), statusReason: "Menunggu pengecekan ketersediaan suku cadang oleh service advisor." },
    { ...BAYU, code: "HD-0004", motorcycleId: "moto-bayu-roadglide", dealerId: "indomobil-jakarta", serviceId: "general-service", date: addDaysKey(today, -3), timeSlot: "09:00", status: "CANCELLED", statusReason: "Suku cadang utama tidak tersedia di dealer dan tidak dapat diadakan dalam waktu dekat.", createdAt: daysAgo(5), cancelledAt: daysAgo(4) },
    { ...RAKA, code: "HD-0005", motorcycleId: "moto-raka-pan-america", dealerId: "indomobil-jakarta", serviceId: "general-service", date: addDaysKey(today, -1), timeSlot: "13:00", status: "COMPLETED", createdAt: daysAgo(3), confirmedAt: daysAgo(3), startedAt: daysAgo(1), completedAt: hoursAgo(5), notes: "Persiapan touring." },
    { ...RAKA, code: "HD-0006", motorcycleId: "moto-raka-pan-america", dealerId: "indomobil-jakarta", serviceId: "general-service", date: addDaysKey(today, 2), timeSlot: "11:00", status: "CANCELLED", statusReason: "Rider membatalkan karena rencana perjalanan berubah.", createdAt: hoursAgo(20), cancelledAt: hoursAgo(18), notes: "Persiapan touring Bali." },
    { ...RAKA, code: "HD-0007", motorcycleId: "moto-raka-street-glide", dealerId: "indomobil-jakarta", serviceId: "stage1", date: addDaysKey(today, 4), timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan; rider akan menjadwalkan ulang setelah servis berkala selesai.", createdAt: hoursAgo(8), cancelledAt: hoursAgo(6), notes: "Ingin suara V-Twin lebih tegas." },
    { ...DIMAS, code: "HD-0008", motorcycleId: "moto-dimas-fatboy", dealerId: "indomobil-jakarta", serviceId: "stage1", date: addDaysKey(today, 1), timeSlot: "11:00", status: "PENDING", statusReason: "Suku cadang belum tersedia; menunggu konfirmasi ketersediaan dari dealer.", createdAt: hoursAgo(5) },
    { ...RAKA, code: "HD-0009", motorcycleId: "moto-raka-street-glide", dealerId: "indomobil-jakarta", serviceId: "general-service", date: addDaysKey(today, -180), timeSlot: "09:00", status: "COMPLETED", createdAt: daysAgo(185), confirmedAt: daysAgo(184), startedAt: daysAgo(180), completedAt: daysAgo(180) },
    { ...RAKA, code: "HD-0011", motorcycleId: "moto-raka-pan-america", dealerId: "indomobil-jakarta", serviceId: "general-service", date: addDaysKey(today, -95), timeSlot: "13:00", status: "COMPLETED", createdAt: daysAgo(100), confirmedAt: daysAgo(99), startedAt: daysAgo(95), completedAt: daysAgo(95) },

    // ---------- ANAK ELANG JAKARTA (4 slot per gelombang) ----------
    { ...FAJAR, code: "HD-0012", motorcycleId: "moto-fajar-panamerica", dealerId: "anak-elang-jakarta", serviceId: "general-service", date: today, timeSlot: "09:00", status: "IN_PROGRESS", createdAt: daysAgo(1), confirmedAt: daysAgo(1), startedAt: hoursAgo(1) },
    { ...ANDI, code: "HD-0013", motorcycleId: "moto-andi-fatboy", dealerId: "anak-elang-jakarta", serviceId: "stage1", date: today, timeSlot: "11:00", status: "CONFIRMED", createdAt: daysAgo(1), confirmedAt: hoursAgo(22) },
    { ...FAJAR, code: "HD-0014", motorcycleId: "moto-fajar-panamerica", dealerId: "anak-elang-jakarta", serviceId: "diagnostic", date: addDaysKey(today, 1), timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit masih dikerjakan pada booking lain di dealer lain.", createdAt: hoursAgo(12), cancelledAt: hoursAgo(10) },

    // ---------- SILIWANGI BANDUNG (4 slot per gelombang) ----------
    { ...SINTA, code: "HD-0015", motorcycleId: "moto-sinta-streetbob", dealerId: "siliwangi-bandung", serviceId: "general-service", date: today, timeSlot: "11:00", status: "CONFIRMED", createdAt: daysAgo(1), confirmedAt: daysAgo(1) },
    { ...ANDI, code: "HD-0016", motorcycleId: "moto-andi-fatboy", dealerId: "siliwangi-bandung", serviceId: "diagnostic", date: today, timeSlot: "13:00", status: "COMPLETED", createdAt: daysAgo(1), confirmedAt: daysAgo(1), startedAt: hoursAgo(3), completedAt: hoursAgo(1) },
    { ...ANDI, code: "HD-0017", motorcycleId: "moto-andi-fatboy", dealerId: "siliwangi-bandung", serviceId: "tire-replacement", date: addDaysKey(today, 2), timeSlot: "09:00", status: "CANCELLED", statusReason: "Ban belakang ukuran yang diminta tidak tersedia; booking dibatalkan.", createdAt: hoursAgo(6), cancelledAt: hoursAgo(5) },
    { ...SINTA, code: "HD-0018", motorcycleId: "moto-sinta-streetbob", dealerId: "siliwangi-bandung", serviceId: "general-service", date: addDaysKey(today, -200), timeSlot: "11:00", status: "COMPLETED", createdAt: daysAgo(205), confirmedAt: daysAgo(204), startedAt: daysAgo(200), completedAt: daysAgo(200) },
    { ...FAJAR, code: "HD-0019", motorcycleId: "moto-fajar-panamerica", dealerId: "siliwangi-bandung", serviceId: "brake-service", date: addDaysKey(today, 1), timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit sedang dalam pengerjaan servis lain.", createdAt: hoursAgo(15), cancelledAt: hoursAgo(13) },

    // ---------- KALIMAS SOLO BARU (4 slot per gelombang) ----------
    { ...SINTA, code: "HD-0020", motorcycleId: "moto-sinta-streetbob", dealerId: "kalimas-solo-baru", serviceId: "general-service", date: today, timeSlot: "11:00", status: "COMPLETED", createdAt: daysAgo(2), confirmedAt: daysAgo(1), startedAt: hoursAgo(3), completedAt: hoursAgo(1) },
    { ...ANDI, code: "HD-0021", motorcycleId: "moto-andi-fatboy", dealerId: "kalimas-solo-baru", serviceId: "brake-service", date: addDaysKey(today, 3), timeSlot: "11:00", status: "CANCELLED", statusReason: "Kampas rem yang sesuai tidak tersedia; booking dibatalkan.", createdAt: hoursAgo(10), cancelledAt: hoursAgo(9) },
    { ...FAJAR, code: "HD-0022", motorcycleId: "moto-fajar-panamerica", dealerId: "kalimas-solo-baru", serviceId: "general-service", date: addDaysKey(today, 4), timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit sedang dalam pengerjaan servis lain.", createdAt: hoursAgo(9), cancelledAt: hoursAgo(7) },

    // ---------- SARANA BALI (4 slot per gelombang) ----------
    { ...ANDI, code: "HD-0023", motorcycleId: "moto-andi-fatboy", dealerId: "sarana-bali", serviceId: "general-service", date: addDaysKey(today, -1), timeSlot: "09:00", status: "COMPLETED", createdAt: daysAgo(2), confirmedAt: daysAgo(2), startedAt: daysAgo(1), completedAt: hoursAgo(4) },
    { ...FAJAR, code: "HD-0024", motorcycleId: "moto-fajar-panamerica", dealerId: "sarana-bali", serviceId: "tire-replacement", date: today, timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit masih dikerjakan pada booking servis lain.", createdAt: daysAgo(1), cancelledAt: hoursAgo(18) },
    { ...SINTA, code: "HD-0025", motorcycleId: "moto-sinta-streetbob", dealerId: "sarana-bali", serviceId: "stage1", date: addDaysKey(today, 3), timeSlot: "11:00", status: "CANCELLED", statusReason: "Paket Stage 1 tidak dapat diadakan di dealer ini untuk sementara waktu.", createdAt: hoursAgo(7), cancelledAt: hoursAgo(3) },

    // ---------- PLAZA SURABAYA (4 slot per gelombang) ----------
    { ...BAYU, code: "HD-0026", motorcycleId: "moto-bayu-roadglide", dealerId: "plaza-surabaya", serviceId: "general-service", date: today, timeSlot: "09:00", status: "PENDING", statusReason: "Oli yang diminta sedang kosong; menunggu ketersediaan dari pemasok.", createdAt: daysAgo(1), notes: "Minta pakai oli full synthetic." },
    { ...FAJAR, code: "HD-0027", motorcycleId: "moto-fajar-panamerica", dealerId: "plaza-surabaya", serviceId: "diagnostic", date: today, timeSlot: "11:00", status: "COMPLETED", createdAt: daysAgo(1), confirmedAt: daysAgo(1), startedAt: hoursAgo(4), completedAt: hoursAgo(1) },
    { ...FAJAR, code: "HD-0028", motorcycleId: "moto-fajar-panamerica", dealerId: "plaza-surabaya", serviceId: "tire-replacement", date: today, timeSlot: "13:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit sudah selesai pada servis sebelumnya.", createdAt: hoursAgo(18), cancelledAt: hoursAgo(16) },
    { ...ANDI, code: "HD-0029", motorcycleId: "moto-andi-fatboy", dealerId: "plaza-surabaya", serviceId: "brake-service", date: addDaysKey(today, 1), timeSlot: "11:00", status: "CANCELLED", statusReason: "Dibatalkan karena unit masih memiliki booking aktif lain.", createdAt: hoursAgo(16), cancelledAt: hoursAgo(14) },
    { ...FAJAR, code: "HD-0030", motorcycleId: "moto-fajar-panamerica", dealerId: "plaza-surabaya", serviceId: "stage1", date: addDaysKey(today, 5), timeSlot: "11:00", status: "CANCELLED", statusReason: "Suku cadang Stage 1 tidak tersedia dan waktu tunggu tidak dapat dipastikan.", createdAt: hoursAgo(4), cancelledAt: hoursAgo(1) },
  ];

  for (const seed of seeds) await seedBooking(seed);
  console.log(`Selesai: ${DEALERS.length} dealer, ${SERVICES.length} layanan, ${MOTORCYCLES.length} motor, ${seeds.length} booking.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
