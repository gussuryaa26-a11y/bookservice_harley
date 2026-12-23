import { PrismaClient } from "@prisma/client";
import { addDaysKey, STATUS_LABELS, todayJakartaKey } from "../src/lib/constants";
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
    totalBays: 5,
    hoursJson: weekHours({
      0: ["09:00", "15:00"],
      1: ["09:00", "17:00"],
      2: ["09:00", "17:00"],
      3: ["09:00", "17:00"],
      4: ["09:00", "17:00"],
      5: ["09:00", "17:00"],
      6: ["09:00", "15:00"],
    }),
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
    totalBays: 6,
    hoursJson: weekHours({
      0: ["07:00", "16:00"],
      1: ["09:00", "18:00"],
      2: ["09:00", "18:00"],
      3: ["09:00", "18:00"],
      4: ["09:00", "18:00"],
      5: ["09:00", "18:00"],
      6: ["07:00", "16:00"],
    }),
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
    totalBays: 4,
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
    totalBays: 3,
    hoursJson: weekHours({
      0: ["09:00", "14:00"],
      1: null,
      2: ["09:00", "16:00"],
      3: ["09:00", "16:00"],
      4: ["09:00", "16:00"],
      5: ["09:00", "16:00"],
      6: ["09:00", "15:00"],
    }),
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
    totalBays: 4,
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
    totalBays: 5,
    hoursJson: weekHours({
      0: ["07:00", "15:00"],
      1: ["09:00", "17:00"],
      2: ["09:00", "17:00"],
      3: ["09:00", "17:00"],
      4: ["09:00", "17:00"],
      5: ["09:00", "17:00"],
      6: ["09:00", "15:00"],
    }),
    workshopNote: "Bengkel: Sen–Jum 09.00–17.00 · Sab 09.00–15.00 · Min 07.00–15.00",
  },
];

const SERVICES = [
  {
    id: "general-service",
    name: "Servis Berkala",
    shortDescription: "General service — oli, filter, cairan, dan 20 titik pemeriksaan.",
    description:
      "Paket perawatan rutin untuk menjaga performa mesin V-Twin Anda. Termasuk penggantian oli mesin, filter oli, pelumasan primary chaincase, cairan transmisi, dan pengecekan menyeluruh.",
    price: 2635000,
    durationMinutes: 120,
    icon: "wrench",
    isPopular: true,
    sortOrder: 1,
  },
  {
    id: "stage1",
    name: "Stage 1 Performance",
    shortDescription: "High-flow air filter, remap ECM, dan pengecekan performa.",
    description:
      "Tingkatkan respons throttle dan suara khas V-Twin dengan paket Stage 1: high-flow air filter, kalibrasi ECM, dan pengecekan performa.",
    price: 4100000,
    durationMinutes: 180,
    icon: "gauge",
    isPopular: false,
    sortOrder: 2,
  },
  {
    id: "brake-service",
    name: "Servis Rem",
    shortDescription: "Ganti kampas rem, bersihkan kaliper, dan bleeding minyak rem.",
    description:
      "Pemeriksaan sistem pengereman menyeluruh: penggantian kampas rem, pembersihan kaliper, pengecekan cakram, dan bleeding minyak rem.",
    price: 1335000,
    durationMinutes: 90,
    icon: "disc",
    isPopular: false,
    sortOrder: 3,
  },
  {
    id: "tire-replacement",
    name: "Ganti Ban Belakang",
    shortDescription: "Lepas roda, ganti ban belakang, balancing, dan cek tekanan.",
    description:
      "Penggantian ban belakang, termasuk pelepasan roda, balancing, dan pengecekan tekanan serta kondisi velg.",
    price: 3400000,
    durationMinutes: 90,
    icon: "circle-dot",
    isPopular: false,
    sortOrder: 4,
  },
  {
    id: "diagnostic",
    name: "Diagnosa & Custom Check",
    shortDescription: "Scan ECM, cek suara mesin, dan konsultasi modifikasi.",
    description:
      "Sesi diagnosa menyeluruh menggunakan alat scan resmi. Cocok sebelum touring jauh atau sebelum melakukan modifikasi.",
    price: 350000,
    durationMinutes: 60,
    icon: "stethoscope",
    isPopular: false,
    sortOrder: 5,
  },
];

const MOTORCYCLES = [
  {
    id: "moto-raka-street-glide",
    vin: "1HD1KBM13PB612345",
    plateNumber: "B 6060 HD",
    model: "Street Glide",
    year: 2023,
    mileage: 12400,
    color: "Vivid Black",
    sourceType: "ATP",
    ownerName: "Raka Pratama",
  },
  {
    id: "moto-raka-pan-america",
    vin: "1HD1YAJ18NB620417",
    plateNumber: "B 1250 PA",
    model: "Pan America 1250 Special",
    year: 2023,
    mileage: 18750,
    color: "Baja Orange",
    sourceType: "IU",
    ownerName: "Raka Pratama",
  },
  {
    id: "moto-dimas-fatboy",
    vin: "1HD1YJ412NB630118",
    plateNumber: "B 114 FB",
    model: "Fat Boy 114",
    year: 2022,
    mileage: 8900,
    color: "Vivid Black",
    sourceType: "ATP",
    ownerName: "Dimas Saputra",
  },
  {
    id: "moto-arif-sportster",
    vin: "1HD4LE214NB641209",
    plateNumber: "D 975 SS",
    model: "Sportster S",
    year: 2023,
    mileage: 5200,
    color: "White Sand Pearl",
    sourceType: "ATP",
    ownerName: "Arif Hidayat",
  },
  {
    id: "moto-bayu-roadglide",
    vin: "1HD1KEM15NB655321",
    plateNumber: "B 8080 RG",
    model: "Road Glide Special",
    year: 2022,
    mileage: 22100,
    color: "Gunship Gray",
    sourceType: "ATP",
    ownerName: "Bayu Nugroho",
  },
  {
    id: "moto-sinta-streetbob",
    vin: "1HD1GXM16NB677888",
    plateNumber: "L 777 SB",
    model: "Street Bob",
    year: 2021,
    mileage: 9400,
    color: "Black Denim",
    sourceType: "IU",
    ownerName: "Sinta Maharani",
  },
  {
    id: "moto-andi-fatboy",
    vin: "1HD1YJ413PB690001",
    plateNumber: "B 4400 FB",
    model: "Fat Boy 114",
    year: 2023,
    mileage: 6100,
    color: "Bright Billiard Blue",
    sourceType: "ATP",
    ownerName: "Andi Wijaya",
  },
  {
    id: "moto-fajar-panamerica",
    vin: "1HD1YAJ19PB690002",
    plateNumber: "B 7788 PA",
    model: "Pan America 1250 Special",
    year: 2023,
    mileage: 7900,
    color: "Alpine Green",
    sourceType: "IU",
    ownerName: "Fajar Ramadhan",
  },
];

type SeedEstimateItem = { kind: "JASA" | "PART"; description: string; qty: number; unitPrice: number };

type SeedBooking = {
  code: string;
  riderName: string;
  riderPhone: string;
  motorcycleId: string;
  dealerId: string;
  serviceId: string;
  date: string;
  timeSlot: string;
  status: string;
  notes?: string;
  createdAt: Date;
  eventBase?: Date;
  techNote?: string;
  estimateItems?: SeedEstimateItem[];
  estimateStatus?: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  completedAt?: Date;
  statusReason?: string;
  cancelledAt?: Date;
  eventNotes?: Record<string, string>;
};

const serviceMap = new Map(SERVICES.map((s) => [s.id, s]));

function eventPath(status: string): string[] {
  switch (status) {
    case "CHECKED_IN":
      return ["CHECKED_IN"];
    case "DIAGNOSING":
      return ["CHECKED_IN", "DIAGNOSING"];
    case "WAITING_APPROVAL":
      return ["CHECKED_IN", "DIAGNOSING", "WAITING_APPROVAL"];
    case "IN_PROGRESS":
      return ["CHECKED_IN", "DIAGNOSING", "IN_PROGRESS"];
    case "QC":
      return ["CHECKED_IN", "DIAGNOSING", "IN_PROGRESS", "QC"];
    case "READY_FOR_PICKUP":
      return ["CHECKED_IN", "DIAGNOSING", "IN_PROGRESS", "QC", "READY_FOR_PICKUP"];
    case "COMPLETED":
      return ["CHECKED_IN", "DIAGNOSING", "IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED"];
    default:
      return [];
  }
}

async function seedBooking(input: SeedBooking) {
  const service = serviceMap.get(input.serviceId)!;
  const hasWorkOrder = ["CHECKED_IN", "DIAGNOSING", "WAITING_APPROVAL", "IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED"].includes(
    input.status,
  );

  let workOrderCreate:
    | {
        create: {
          dealerId: string;
          status: string;
          technicianNote?: string;
          estimatedTotal: number;
          additionalEstimateStatus: string;
          completedAt?: Date;
          checkedInAt: Date;
          events: { create: Array<{ status: string; note: string; actor: string; createdAt: Date }> };
          estimateItems?: { create: SeedEstimateItem[] };
        };
      }
    | undefined;

  if (hasWorkOrder) {
    const base = input.eventBase ?? input.createdAt;
    const path = eventPath(input.status);
    const stepMinutes = input.status === "COMPLETED" ? 35 : 22;
    const events = path.map((status, index) => ({
      status,
      note: input.eventNotes?.[status] ?? STATUS_LABELS[status] ?? status,
      actor: status === "WAITING_APPROVAL" && input.estimateItems?.length ? "Service Advisor" : "Sistem",
      createdAt: new Date(base.getTime() + index * stepMinutes * 60 * 1000),
    }));
    workOrderCreate = {
      create: {
        dealerId: input.dealerId,
        status: input.status,
        technicianNote: input.techNote,
        estimatedTotal: service.price,
        additionalEstimateStatus: input.estimateItems?.length ? input.estimateStatus ?? "PENDING" : "NONE",
        completedAt: input.completedAt,
        checkedInAt: events[0]?.createdAt ?? base,
        events: { create: events },
        estimateItems: input.estimateItems?.length
          ? {
              create: input.estimateItems.map((item, index) => ({
                ...item,
                createdAt: new Date(base.getTime() + (path.length + index) * stepMinutes * 60 * 1000),
              })),
            }
          : undefined,
      },
    };
  }

  const cancelledAt =
    input.status === "CANCELLED" ? input.cancelledAt ?? new Date(input.createdAt.getTime() + 2 * 60 * 60 * 1000) : null;

  await prisma.booking.create({
    data: {
      code: input.code,
      riderName: input.riderName,
      riderPhone: input.riderPhone,
      motorcycleId: input.motorcycleId,
      dealerId: input.dealerId,
      serviceId: input.serviceId,
      date: input.date,
      timeSlot: input.timeSlot,
      status: input.status,
      statusReason: input.statusReason ?? null,
      notes: input.notes,
      mileageAtService: MOTORCYCLES.find((m) => m.id === input.motorcycleId)?.mileage ?? null,
      estimatedTotal: service.price,
      confirmedAt: ["CONFIRMED", "CHECKED_IN", "DIAGNOSING", "WAITING_APPROVAL", "IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED"].includes(
        input.status,
      )
        ? input.eventBase ?? new Date(input.createdAt.getTime() + 30 * 60 * 1000)
        : null,
      cancelledAt,
      createdAt: input.createdAt,
      updatedAt: now,
      ...(workOrderCreate ? { workOrder: workOrderCreate } : {}),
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
  await prisma.estimateItem.deleteMany();
  await prisma.workOrderEvent.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.motorcycle.deleteMany();
  await prisma.serviceType.deleteMany();
  await prisma.dealer.deleteMany();

  console.log("Seeding akun rider demo...");
  const demoRiders = [
    {
      email: "raka@hdservice.id",
      password: "Raka1234",
      name: "Raka Pratama",
      phone: "0812-9000-1234",
      homeAreaId: "jakarta-selatan",
      homeCity: "Jakarta Selatan",
      homeLatitude: -6.2615,
      homeLongitude: 106.8106,
    },
    {
      email: "dimas@hdservice.id",
      password: "Dimas1234",
      name: "Dimas Saputra",
      phone: "0813-5555-0101",
      homeAreaId: "bandung",
      homeCity: "Bandung",
      homeLatitude: -6.9175,
      homeLongitude: 107.6191,
    },
  ];
  for (const rider of demoRiders) {
    await prisma.rider.create({
      data: {
        email: rider.email,
        passwordHash: hashPassword(rider.password),
        name: rider.name,
        phone: rider.phone,
        homeAreaId: rider.homeAreaId,
        homeCity: rider.homeCity,
        homeLatitude: rider.homeLatitude,
        homeLongitude: rider.homeLongitude,
      },
    });
  }

  console.log("Seeding dealer resmi...");
  for (const dealer of DEALERS) {
    await prisma.dealer.create({ data: { ...dealer, isOfficial: true } });
  }

  console.log("Seeding paket servis...");
  for (const service of SERVICES) {
    await prisma.serviceType.create({ data: service });
  }

  console.log("Seeding garasi...");
  for (const moto of MOTORCYCLES) {
    await prisma.motorcycle.create({ data: { ...moto, createdAt: daysAgo(400) } });
  }

  console.log("Seeding booking & work order...");
  const seeds: SeedBooking[] = [
    // ---------- INDOMOBIL JAKARTA ----------
    {
      ...RAKA,
      code: "HD-0001",
      motorcycleId: "moto-raka-street-glide",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: today,
      timeSlot: "09:00",
      status: "IN_PROGRESS",
      createdAt: daysAgo(2),
      eventBase: hoursAgo(3),
      techNote: "Oli mesin & filter sudah diganti. Lanjut pengecekan rem belakang dan kelistrikan.",
      eventNotes: {
        CHECKED_IN: "Motor diterima, kunci diserahkan ke service advisor.",
        DIAGNOSING: "Pemeriksaan awal 20 titik dimulai.",
        IN_PROGRESS: "Oli mesin, filter, dan cairan primary sudah diganti.",
      },
      notes: "Suara mesin sedikit kasar saat dingin.",
    },
    {
      ...RAKA,
      code: "HD-0002",
      motorcycleId: "moto-raka-pan-america",
      dealerId: "indomobil-jakarta",
      serviceId: "brake-service",
      date: today,
      timeSlot: "10:00",
      status: "WAITING_APPROVAL",
      createdAt: daysAgo(1),
      eventBase: hoursAgo(2),
      techNote: "Kampas rem belakang aus 90%. Kampas depan masih 60%, belum perlu diganti.",
      estimateStatus: "PENDING",
      estimateItems: [
        { kind: "JASA", description: "Bongkar & ganti kampas rem belakang", qty: 1, unitPrice: 250000 },
        { kind: "PART", description: "Kampas rem belakang — Genuine", qty: 1, unitPrice: 685000 },
        { kind: "JASA", description: "Bleeding minyak rem", qty: 1, unitPrice: 150000 },
      ],
      eventNotes: { WAITING_APPROVAL: "Estimasi tambahan dikirim ke rider untuk disetujui." },
    },
    {
      ...ARIF,
      code: "HD-0003",
      motorcycleId: "moto-arif-sportster",
      dealerId: "indomobil-jakarta",
      serviceId: "diagnostic",
      date: today,
      timeSlot: "13:00",
      status: "PENDING",
      createdAt: hoursAgo(5),
      statusReason: "Menunggu pengecekan ketersediaan suku cadang oleh service advisor.",
    },
    {
      ...BAYU,
      code: "HD-0004",
      motorcycleId: "moto-bayu-roadglide",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: addDaysKey(today, -3),
      timeSlot: "09:00",
      status: "CANCELLED",
      statusReason: "Suku cadang utama tidak tersedia di dealer dan tidak dapat diadakan dalam waktu dekat.",
      createdAt: daysAgo(5),
      cancelledAt: daysAgo(4),
      notes: "Minta dicek juga karena ada tetesan oli di bawah motor.",
    },
    {
      ...RAKA,
      code: "HD-0005",
      motorcycleId: "moto-raka-pan-america",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: addDaysKey(today, -1),
      timeSlot: "14:00",
      status: "READY_FOR_PICKUP",
      createdAt: daysAgo(3),
      eventBase: hoursAgo(6),
      techNote: "Servis berkala selesai. Tekanan ban sudah disesuaikan untuk touring.",
      eventNotes: { READY_FOR_PICKUP: "Lulus QC. Motor sudah dicuci dan siap diambil." },
    },
    {
      ...RAKA,
      code: "HD-0006",
      motorcycleId: "moto-raka-pan-america",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: addDaysKey(today, 2),
      timeSlot: "10:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(20),
      notes: "Persiapan touring Bali.",
    },
    {
      ...RAKA,
      code: "HD-0007",
      motorcycleId: "moto-raka-street-glide",
      dealerId: "indomobil-jakarta",
      serviceId: "stage1",
      date: addDaysKey(today, 4),
      timeSlot: "11:00",
      status: "PENDING",
      statusReason: "Menunggu ketersediaan suku cadang Stage 1 Performance di dealer.",
      createdAt: hoursAgo(8),
      notes: "Ingin suara V-Twin lebih tegas.",
    },
    {
      ...DIMAS,
      code: "HD-0008",
      motorcycleId: "moto-dimas-fatboy",
      dealerId: "indomobil-jakarta",
      serviceId: "stage1",
      date: addDaysKey(today, 1),
      timeSlot: "10:00",
      status: "PENDING",
      statusReason: "Suku cadang belum tersedia; menunggu konfirmasi ketersediaan dari dealer.",
      createdAt: hoursAgo(5),
    },
    {
      ...RAKA,
      code: "HD-0009",
      motorcycleId: "moto-raka-street-glide",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: addDaysKey(today, -180),
      timeSlot: "10:00",
      status: "COMPLETED",
      createdAt: daysAgo(185),
      eventBase: daysAgo(180),
      completedAt: new Date(daysAgo(180).getTime() + 3 * 60 * 60 * 1000),
      techNote: "Servis berkala 10.000 km. Semua parameter normal.",
    },
    {
      ...RAKA,
      code: "HD-0011",
      motorcycleId: "moto-raka-pan-america",
      dealerId: "indomobil-jakarta",
      serviceId: "general-service",
      date: addDaysKey(today, -95),
      timeSlot: "13:00",
      status: "COMPLETED",
      createdAt: daysAgo(100),
      eventBase: daysAgo(95),
      completedAt: new Date(daysAgo(95).getTime() + 3 * 60 * 60 * 1000),
      techNote: "Servis berkala 15.000 km. Filter udara dibersihkan.",
    },

    // ---------- ANAK ELANG JAKARTA ----------
    {
      ...FAJAR,
      code: "HD-0012",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "anak-elang-jakarta",
      serviceId: "general-service",
      date: today,
      timeSlot: "09:00",
      status: "CHECKED_IN",
      createdAt: daysAgo(1),
      eventBase: hoursAgo(1),
      eventNotes: { CHECKED_IN: "Motor check-in di bengkel, menunggu antrean teknisi." },
    },
    {
      ...ANDI,
      code: "HD-0013",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "anak-elang-jakarta",
      serviceId: "stage1",
      date: today,
      timeSlot: "11:00",
      status: "CONFIRMED",
      createdAt: daysAgo(1),
    },
    {
      ...FAJAR,
      code: "HD-0014",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "anak-elang-jakarta",
      serviceId: "diagnostic",
      date: addDaysKey(today, 1),
      timeSlot: "10:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(12),
    },

    // ---------- SILIWANGI BANDUNG ----------
    {
      ...SINTA,
      code: "HD-0015",
      motorcycleId: "moto-sinta-streetbob",
      dealerId: "siliwangi-bandung",
      serviceId: "general-service",
      date: today,
      timeSlot: "10:00",
      status: "CONFIRMED",
      createdAt: daysAgo(1),
    },
    {
      ...ANDI,
      code: "HD-0016",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "siliwangi-bandung",
      serviceId: "diagnostic",
      date: today,
      timeSlot: "14:00",
      status: "IN_PROGRESS",
      createdAt: daysAgo(1),
      eventBase: hoursAgo(2),
      techNote: "Scan ECM selesai, tidak ada kode error. Lanjut pengecekan mekanikal.",
    },
    {
      ...ANDI,
      code: "HD-0017",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "siliwangi-bandung",
      serviceId: "tire-replacement",
      date: addDaysKey(today, 2),
      timeSlot: "09:00",
      status: "PENDING",
      statusReason: "Ban belakang ukuran yang diminta sedang tidak tersedia.",
      createdAt: hoursAgo(6),
    },
    {
      ...SINTA,
      code: "HD-0018",
      motorcycleId: "moto-sinta-streetbob",
      dealerId: "siliwangi-bandung",
      serviceId: "general-service",
      date: addDaysKey(today, -200),
      timeSlot: "10:00",
      status: "COMPLETED",
      createdAt: daysAgo(205),
      eventBase: daysAgo(200),
      completedAt: new Date(daysAgo(200).getTime() + 3 * 60 * 60 * 1000),
      techNote: "Servis berkala selesai, motor terasa lebih halus.",
    },
    {
      ...FAJAR,
      code: "HD-0019",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "siliwangi-bandung",
      serviceId: "brake-service",
      date: addDaysKey(today, 1),
      timeSlot: "11:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(15),
    },

    // ---------- KALIMAS SOLO BARU ----------
    {
      ...SINTA,
      code: "HD-0020",
      motorcycleId: "moto-sinta-streetbob",
      dealerId: "kalimas-solo-baru",
      serviceId: "general-service",
      date: today,
      timeSlot: "10:00",
      status: "IN_PROGRESS",
      createdAt: daysAgo(2),
      eventBase: hoursAgo(2.5),
      techNote: "Penggantian oli dan filter selesai, lanjut pengecekan rantai.",
    },
    {
      ...ANDI,
      code: "HD-0021",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "kalimas-solo-baru",
      serviceId: "brake-service",
      date: addDaysKey(today, 3),
      timeSlot: "10:00",
      status: "PENDING",
      statusReason: "Kampas rem yang sesuai belum tersedia di dealer.",
      createdAt: hoursAgo(10),
    },
    {
      ...FAJAR,
      code: "HD-0022",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "kalimas-solo-baru",
      serviceId: "general-service",
      date: addDaysKey(today, 4),
      timeSlot: "11:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(9),
    },

    // ---------- SARANA BALI ----------
    {
      ...ANDI,
      code: "HD-0023",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "sarana-bali",
      serviceId: "general-service",
      date: today,
      timeSlot: "09:00",
      status: "DIAGNOSING",
      createdAt: daysAgo(1),
      eventBase: hoursAgo(1.5),
    },
    {
      ...FAJAR,
      code: "HD-0024",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "sarana-bali",
      serviceId: "tire-replacement",
      date: today,
      timeSlot: "11:00",
      status: "CONFIRMED",
      createdAt: daysAgo(1),
    },
    {
      ...SINTA,
      code: "HD-0025",
      motorcycleId: "moto-sinta-streetbob",
      dealerId: "sarana-bali",
      serviceId: "stage1",
      date: addDaysKey(today, 3),
      timeSlot: "10:00",
      status: "CANCELLED",
      statusReason: "Paket Stage 1 tidak dapat diadakan di dealer ini untuk sementara waktu.",
      createdAt: hoursAgo(7),
      cancelledAt: hoursAgo(3),
    },

    // ---------- PLAZA SURABAYA ----------
    {
      ...ANDI,
      code: "HD-0026",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "plaza-surabaya",
      serviceId: "general-service",
      date: today,
      timeSlot: "09:00",
      status: "PENDING",
      statusReason: "Oli yang diminta sedang kosong; menunggu ketersediaan dari pemasok.",
      createdAt: daysAgo(1),
      notes: "Minta pakai oli full synthetic.",
    },
    {
      ...FAJAR,
      code: "HD-0027",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "plaza-surabaya",
      serviceId: "diagnostic",
      date: today,
      timeSlot: "11:00",
      status: "IN_PROGRESS",
      createdAt: daysAgo(1),
      eventBase: hoursAgo(1.8),
      techNote: "Sedang pengecekan sensor temperatur mesin.",
    },
    {
      ...FAJAR,
      code: "HD-0028",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "plaza-surabaya",
      serviceId: "tire-replacement",
      date: today,
      timeSlot: "14:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(18),
    },
    {
      ...ANDI,
      code: "HD-0029",
      motorcycleId: "moto-andi-fatboy",
      dealerId: "plaza-surabaya",
      serviceId: "brake-service",
      date: addDaysKey(today, 1),
      timeSlot: "10:00",
      status: "CONFIRMED",
      createdAt: hoursAgo(16),
    },
    {
      ...FAJAR,
      code: "HD-0030",
      motorcycleId: "moto-fajar-panamerica",
      dealerId: "plaza-surabaya",
      serviceId: "stage1",
      date: addDaysKey(today, 5),
      timeSlot: "10:00",
      status: "CANCELLED",
      statusReason: "Suku cadang Stage 1 tidak tersedia dan waktu tunggu tidak dapat dipastikan.",
      createdAt: hoursAgo(4),
      cancelledAt: hoursAgo(1),
    },
  ];

  for (const seed of seeds) {
    await seedBooking(seed);
  }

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
