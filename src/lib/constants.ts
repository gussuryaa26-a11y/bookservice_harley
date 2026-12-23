// Konstanta domain yang aman dipakai di client maupun server.

export const STATUS_ORDER = [
  "PENDING_STOCK_CHECK",
  "CONFIRMED",
  "CHECKED_IN",
  "DIAGNOSING",
  "WAITING_APPROVAL",
  "WAITING_PARTS",
  "IN_PROGRESS",
  "QC",
  "READY_FOR_PICKUP",
  "COMPLETED",
] as const;

export type BookingStatus = (typeof STATUS_ORDER)[number];

/** Status yang menempati bay servis (BR-05): aktif di luar READY_FOR_PICKUP & COMPLETED. */
export const ACTIVE_BAY_STATUSES: string[] = [
  "CONFIRMED",
  "CHECKED_IN",
  "DIAGNOSING",
  "WAITING_APPROVAL",
  "WAITING_PARTS",
  "IN_PROGRESS",
  "QC",
];

export const ACTIVE_RIDER_STATUSES: string[] = STATUS_ORDER.filter((s) => s !== "COMPLETED");

export const STATUS_LABELS: Record<string, string> = {
  PENDING_STOCK_CHECK: "Menunggu stok",
  CONFIRMED: "Terkonfirmasi",
  CHECKED_IN: "Check-in",
  DIAGNOSING: "Diagnosa",
  WAITING_APPROVAL: "Menunggu persetujuan",
  WAITING_PARTS: "Menunggu part",
  IN_PROGRESS: "Dikerjakan",
  QC: "Quality check",
  READY_FOR_PICKUP: "Siap diambil",
  COMPLETED: "Selesai",
};

export const STATUS_HINTS: Record<string, string> = {
  PENDING_STOCK_CHECK: "Jadwal ditahan sementara sampai stok part tersedia atau transfer dikonfirmasi.",
  CONFIRMED: "Slot dan part sudah diamankan. Datang sesuai jadwal.",
  CHECKED_IN: "Motor sudah diterima di bengkel.",
  DIAGNOSING: "Teknisi sedang memeriksa kondisi motor.",
  WAITING_APPROVAL: "Ada estimasi biaya tambahan yang menunggu keputusan Anda.",
  WAITING_PARTS: "Pengerjaan dijeda karena part utama sedang dalam pengiriman.",
  IN_PROGRESS: "Teknisi sedang mengerjakan servis.",
  QC: "Motor sedang melewati pemeriksaan akhir.",
  READY_FOR_PICKUP: "Motor siap diambil di dealer.",
  COMPLETED: "Servis selesai dan tercatat di riwayat VIN.",
};

/** Transisi status yang diizinkan untuk Admin Dealer (BR-09). */
export const ADMIN_NEXT_STATUSES: Record<string, string[]> = {
  PENDING_STOCK_CHECK: ["CONFIRMED"],
  CONFIRMED: ["CHECKED_IN"],
  CHECKED_IN: ["DIAGNOSING"],
  DIAGNOSING: ["IN_PROGRESS", "WAITING_PARTS", "WAITING_APPROVAL"],
  WAITING_APPROVAL: [],
  WAITING_PARTS: ["IN_PROGRESS"],
  IN_PROGRESS: ["QC"],
  QC: ["READY_FOR_PICKUP"],
  READY_FOR_PICKUP: ["COMPLETED"],
  COMPLETED: [],
};

export const STATUS_ACTION_LABELS: Record<string, string> = {
  PENDING_STOCK_CHECK: "Cek ulang stok",
  CONFIRMED: "Konfirmasi & reservasi stok",
  CHECKED_IN: "Check-in motor",
  DIAGNOSING: "Mulai diagnosa",
  WAITING_APPROVAL: "Kirim estimasi ke rider",
  WAITING_PARTS: "Tandai menunggu part",
  IN_PROGRESS: "Mulai kerjakan",
  QC: "Selesai dikerjakan",
  READY_FOR_PICKUP: "Lulus QC — siap diambil",
  COMPLETED: "Selesaikan servis",
};

export const ISLANDS = ["Jawa", "Bali", "Sumatera", "Kalimantan", "Sulawesi"] as const;

export const SHOP_INFO = {
  name: "H-D Service Hub",
  country: "Indonesia",
  adminPinDemo: "1234",
  tagline: "Booking servis, stok part, dan work order dalam satu jalur.",
};

export const PART_STATUS_LABELS: Record<string, string> = {
  available: "Tersedia di dealer ini",
  transfer_needed: "Perlu transfer antar-cabang",
  backorder: "Inden dari pabrik",
};

export const VIN_CATALOG: Record<string, { model: string; year: number }> = {
  "1HD1KBM1": { model: "Street Glide", year: 2023 },
  "1HD1KEM1": { model: "Road Glide Special", year: 2022 },
  "1HD1YAJ1": { model: "Pan America 1250 Special", year: 2023 },
  "1HD4LE21": { model: "Sportster S", year: 2023 },
  "1HD1YJ41": { model: "Fat Boy 114", year: 2022 },
  "1HD1GXM1": { model: "Street Bob", year: 2021 },
};

export const VIN_REGEX = /^[A-Z0-9]{17}$/;
export const PLATE_REGEX = /^[A-Z0-9 ]{3,12}$/;
export const SOURCE_TYPES = ["ATP", "IU"] as const;

// ---------- Format helpers ----------

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID").format(value);
}

export const JAKARTA_TZ = "Asia/Jakarta";

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Tanggal hari ini menurut zona waktu Indonesia Barat (WIB). */
export function todayJakartaKey(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Bulan berjalan (YYYY-MM) menurut WIB. */
export function monthKeyJakarta(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(date)
    .slice(0, 7);
}

/** Hari (0=Minggu) dan menit sejak tengah malam saat ini di WIB. */
export function nowInJakarta(): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: JAKARTA_TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return { day: map[weekday] ?? 0, minutes: hour * 60 + minute };
}

export function isDealerOpenNow(hoursJson: string, dateKey: string = todayJakartaKey()): boolean {
  if (dateKey !== todayJakartaKey()) return false;
  const { day, minutes } = nowInJakarta();
  const hours = parseHours(hoursJson)[String(day)];
  if (!hours) return false;
  return minutes >= timeToMinutes(hours[0]) && minutes < timeToMinutes(hours[1]);
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysKey(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function isValidDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function formatDateLong(key: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(parseDateKey(key));
}

export function formatDateShort(key: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(parseDateKey(key));
}

export function formatDayName(key: string): string {
  return new Intl.DateTimeFormat("id-ID", { weekday: "long" }).format(parseDateKey(key));
}

export function formatDateTime(value: Date | string, withTime = true): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function formatTimeAgo(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return formatDateTime(date, false);
}

// ---------- Jam operasional ----------

export type DayHours = [string, string] | null;
export type WeekHours = Record<string, DayHours>;

export function parseHours(hoursJson: string): WeekHours {
  try {
    return JSON.parse(hoursJson) as WeekHours;
  } catch {
    return {};
  }
}

export function getDayHours(hoursJson: string, dateKey: string): DayHours {
  const hours = parseHours(hoursJson);
  const day = parseDateKey(dateKey).getDay();
  return hours[String(day)] ?? null;
}

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(value: number): string {
  const h = Math.floor(value / 60);
  const m = value % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Slot servis per jam; slot terakhir dimulai minimal 60 menit sebelum tutup. */
export function getSlotsForDate(hoursJson: string, dateKey: string): string[] {
  const dayHours = getDayHours(hoursJson, dateKey);
  if (!dayHours) return [];
  const open = timeToMinutes(dayHours[0]);
  const close = timeToMinutes(dayHours[1]);
  const slots: string[] = [];
  for (let t = open; t + 60 <= close; t += 60) {
    slots.push(minutesToTime(t));
  }
  return slots;
}

export function summarizeHours(hoursJson: string): string {
  const hours = parseHours(hoursJson);
  const groups = new Map<string, number[]>();
  for (let day = 0; day < 7; day++) {
    const value = hours[String(day)];
    const label = value ? `${value[0]}–${value[1]}` : "Tutup";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(day);
  }
  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const parts: string[] = [];
  for (const [label, days] of groups.entries()) {
    if (label === "Tutup") continue;
    const sorted = order.filter((d) => days.includes(d));
    const text =
      sorted.length >= 3
        ? `${dayNames[sorted[0]]}–${dayNames[sorted[sorted.length - 1]]}`
        : sorted.map((d) => dayNames[d]).join(", ");
    parts.push(`${text} ${label}`);
  }
  const closedDays = order.filter((d) => !hours[String(d)]);
  if (closedDays.length > 0) {
    parts.push(`${closedDays.map((d) => dayNames[d]).join(", ")} tutup`);
  }
  return parts.join(" · ");
}

export function normalizeVin(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export function normalizePlate(value: string): string {
  return value.replace(/\s+/g, " ").trim().toUpperCase();
}

export function decodeVinPrefix(vin: string): { model: string; year: number } | null {
  if (vin.length < 8) return null;
  return VIN_CATALOG[vin.slice(0, 8)] ?? null;
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case "PENDING_STOCK_CHECK":
      return "badge badge-amber";
    case "CONFIRMED":
    case "CHECKED_IN":
      return "badge badge-blue";
    case "DIAGNOSING":
    case "IN_PROGRESS":
      return "badge badge-orange";
    case "WAITING_APPROVAL":
      return "badge badge-amber";
    case "WAITING_PARTS":
      return "badge badge-red";
    case "QC":
      return "badge badge-blue";
    case "READY_FOR_PICKUP":
      return "badge badge-green";
    case "COMPLETED":
      return "badge badge-neutral";
    default:
      return "badge badge-neutral";
  }
}
