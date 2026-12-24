// Konstanta domain yang aman dipakai di client maupun server.

export const STATUS_ORDER = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;

export type BookingStatus = (typeof STATUS_ORDER)[number];

/** Status yang menempati slot servis: pending sudah memesan slot, terkonfirmasi, dan sedang dikerjakan. */
export const ACTIVE_SLOT_STATUSES: string[] = ["PENDING", "CONFIRMED", "IN_PROGRESS"];

/** Status akhir: booking tidak lagi aktif. */
export const TERMINAL_STATUSES: string[] = ["COMPLETED", "CANCELLED"];

/** Semua status yang masih berjalan (termasuk PENDING). */
export const ACTIVE_RIDER_STATUSES: string[] = ["PENDING", "CONFIRMED", "IN_PROGRESS"];

export function isBookingActive(status: string): boolean {
  return !TERMINAL_STATUSES.includes(status);
}

/**
 * Booking rider dianggap "Aktif / Akan datang" bila PENDING, IN_PROGRESS, atau CONFIRMED yang tanggalnya belum lewat.
 * CONFIRMED yang tanggalnya sudah lewat otomatis masuk Riwayat.
 */
export function isRiderBookingActive(status: string, date: string, today: string = todayJakartaKey()): boolean {
  if (status === "PENDING" || status === "IN_PROGRESS") return true;
  if (status === "CONFIRMED") return date >= today;
  return false;
}

export const STATUS_LABELS: Record<string, string> = {
  PENDING: "Menunggu konfirmasi",
  CONFIRMED: "Terkonfirmasi",
  IN_PROGRESS: "Sedang dikerjakan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
};

export const STATUS_HINTS: Record<string, string> = {
  PENDING: "Booking menunggu keputusan Admin Dealer. Slot sudah dipesan untuk Anda selama menunggu.",
  CONFIRMED: "Booking terkonfirmasi. Datang sesuai jadwal yang dipilih.",
  IN_PROGRESS: "Rider sudah datang dan motor sedang dikerjakan di dealer.",
  COMPLETED: "Pengerjaan servis telah selesai.",
  CANCELLED: "Booking dibatalkan. Lihat alasan pembatalan dari dealer.",
};

/** Transisi status booking yang diizinkan untuk Admin Dealer (selain aksi keputusan manual). */
export const ADMIN_NEXT_STATUSES: Record<string, string[]> = {
  PENDING: [],
  CONFIRMED: ["IN_PROGRESS"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export const STATUS_ACTION_LABELS: Record<string, string> = {
  CONFIRMED: "Konfirmasi booking",
  IN_PROGRESS: "Mulai dikerjakan",
  COMPLETED: "Selesaikan servis",
};

export const ISLANDS = ["Jawa", "Bali", "Sumatera", "Kalimantan", "Sulawesi"] as const;

export const SHOP_INFO = {
  name: "H-D Service Hub",
  country: "Indonesia",
  adminPinDemo: "1234",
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
    timeZone: JAKARTA_TZ,
  }).format(date);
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

/** Jam selesai servis berdasarkan jam mulai + estimasi durasi layanan. */
export function getServiceEndTime(start: string, durationMinutes: number): string {
  return minutesToTime(timeToMinutes(start) + Math.max(15, durationMinutes));
}

/** Apakah dua rentang waktu [mulai, selesai) saling bertumpuk? */
export function intervalsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && startB < endA;
}

/**
 * Pilihan jam mulai servis yang realistis untuk durasi layanan tertentu.
 * Kandidat dimulai tiap 30 menit sejak jam buka dan harus selesai sebelum/tepat saat dealer tutup.
 */
export function getSlotsForService(hoursJson: string, dateKey: string, durationMinutes: number): string[] {
  const dayHours = getDayHours(hoursJson, dateKey);
  if (!dayHours) return [];
  const open = timeToMinutes(dayHours[0]);
  const close = timeToMinutes(dayHours[1]);
  const duration = Math.max(15, durationMinutes);
  const slots: string[] = [];
  for (let t = open; t + duration <= close; t += 30) {
    slots.push(minutesToTime(t));
  }
  return slots;
}

/** Blok jam 60 menit (mis. 09:00–10:00) sepanjang jam operasional untuk ringkasan keterisian. */
export function getHourlyBlocks(hoursJson: string, dateKey: string): Array<{ hour: string; endHour: string }> {
  const dayHours = getDayHours(hoursJson, dateKey);
  if (!dayHours) return [];
  const open = timeToMinutes(dayHours[0]);
  const close = timeToMinutes(dayHours[1]);
  const blocks: Array<{ hour: string; endHour: string }> = [];
  for (let t = open; t < close; t += 60) {
    blocks.push({ hour: minutesToTime(t), endHour: minutesToTime(Math.min(t + 60, close)) });
  }
  return blocks;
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
    case "PENDING":
      return "badge badge-amber";
    case "CONFIRMED":
      return "badge badge-blue";
    case "IN_PROGRESS":
      return "badge badge-orange";
    case "COMPLETED":
      return "badge badge-green";
    case "CANCELLED":
      return "badge badge-red";
    default:
      return "badge badge-neutral";
  }
}
