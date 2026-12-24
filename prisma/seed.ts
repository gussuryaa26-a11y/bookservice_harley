import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);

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
];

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

  console.log(`Selesai: ${DEALERS.length} dealer, ${SERVICES.length} layanan, ${MOTORCYCLES.length} motor, 0 booking.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
