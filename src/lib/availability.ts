import type { Prisma } from "@prisma/client";
import {
  ACTIVE_SLOT_STATUSES,
  addDaysKey,
  getDayHours,
  getServiceEndTime,
  getTimeZoneLabel,
  getWaveSlotsForDate,
  nowInZone,
  timeToMinutes,
  todayKeyInZone,
  toDateKey,
} from "@/lib/constants";

type Db = Prisma.TransactionClient;

export interface AvailabilitySlot {
  time: string;
  endTime: string;
  booked: number;
  remaining: number;
  available: boolean;
}

export interface DealerDateAvailability {
  date: string;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number;
  /** Kuota slot untuk setiap gelombang jam mulai (saat ini 4 untuk semua dealer). */
  slotCapacity: number;
  /** Zona waktu dealer (WIB/WITA/WIT) untuk cutoff & tampilan jam. */
  timezone: string;
  zoneLabel: string;
  isClosed: boolean;
  hours: [string, string] | null;
  totalWaves: number;
  totalSlots: number;
  activeBookings: number;
  confirmedBookings: number;
  inProgressBookings: number;
  maxWaveUsed: number;
  remainingSlots: number;
  slots: AvailabilitySlot[];
}

/**
 * Ketersediaan slot dealer pada satu tanggal.
 * Setiap gelombang jam mulai (09:00, 11:00, 13:00, 15:00, 17:00) punya kuota sendiri
 * sebesar `dealer.slotCapacity`. Booking aktif (CONFIRMED, IN_PROGRESS)
 * mengurangi kuota gelombangnya masing-masing; durasi layanan hanya informasi estimasi.
 */
type ServiceRow = { id: string; name: string; durationMinutes: number } | null;

async function resolveService(db: Db, serviceId?: string): Promise<ServiceRow> {
  // Satu query kecil (5 layanan) lebih cepat daripada beberapa round-trip berurutan ke DB remote.
  const services = await db.serviceType.findMany({
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true, durationMinutes: true },
  });
  if (serviceId) {
    const chosen = services.find((s) => s.id === serviceId);
    if (chosen) return chosen;
  }
  return services.find((s) => s.id === "general-service") ?? services[0] ?? null;
}

function buildDateAvailability(
  dealer: { timezone: string | null; hoursJson: string; slotCapacity: number },
  service: ServiceRow,
  date: string,
  active: Array<{ timeSlot: string; status: string }>,
  options?: { includePastWaves?: boolean },
): DealerDateAvailability {
  const durationMinutes = Math.max(15, service?.durationMinutes ?? 60);
  const dayHours = getDayHours(dealer.hoursJson, date);
  const isClosed = !dayHours;
  const slotCapacity = dealer.slotCapacity;

  const counts = new Map<string, number>();
  for (const b of active) counts.set(b.timeSlot, (counts.get(b.timeSlot) ?? 0) + 1);

  const timezone = dealer.timezone || "Asia/Jakarta";
  const includePastWaves = options?.includePastWaves ?? false;
  const isToday = date === todayKeyInZone(timezone);
  const nowMinutes = nowInZone(timezone).minutes;
  const waveTimes = isClosed
    ? []
    : getWaveSlotsForDate(dealer.hoursJson, date).filter((time) => includePastWaves || !isToday || timeToMinutes(time) > nowMinutes);
  const slots: AvailabilitySlot[] = waveTimes.map((time) => {
    const booked = counts.get(time) ?? 0;
    const remaining = Math.max(0, slotCapacity - booked);
    return {
      time,
      endTime: getServiceEndTime(time, durationMinutes),
      booked,
      remaining,
      available: remaining > 0,
    };
  });

  const totalWaves = waveTimes.length;
  const totalSlots = totalWaves * slotCapacity;
  const remainingSlots = slots.reduce((sum, s) => sum + s.remaining, 0);
  const maxWaveUsed = slots.reduce((max, s) => Math.max(max, s.booked), 0);

  return {
    date,
    serviceId: service?.id ?? null,
    serviceName: service?.name ?? null,
    durationMinutes,
    slotCapacity,
    timezone,
    zoneLabel: getTimeZoneLabel(timezone),
    isClosed,
    hours: dayHours,
    totalWaves,
    totalSlots,
    activeBookings: active.length,
    confirmedBookings: active.filter((b) => b.status === "CONFIRMED").length,
    inProgressBookings: active.filter((b) => b.status === "IN_PROGRESS").length,
    maxWaveUsed,
    remainingSlots,
    slots,
  };
}

export async function getDealerAvailability(
  db: Db,
  dealerId: string,
  date: string = toDateKey(),
  serviceId?: string,
  options?: { includePastWaves?: boolean },
): Promise<DealerDateAvailability | null> {
  // Jalankan query independen secara paralel untuk menekan latensi DB remote.
  const [dealer, service, active] = await Promise.all([
    db.dealer.findUnique({ where: { id: dealerId } }),
    resolveService(db, serviceId),
    db.booking.findMany({
      where: { dealerId, date, status: { in: ACTIVE_SLOT_STATUSES } },
      select: { timeSlot: true, status: true },
    }),
  ]);
  if (!dealer) return null;
  return buildDateAvailability(dealer, service, date, active, options);
}

export interface DealerAvailabilitySummary {
  date: string;
  totalWaves: number;
  totalSlots: number;
  activeBookings: number;
  remainingSlots: number;
  isClosed: boolean;
  hours: [string, string] | null;
}

/**
 * Ringkasan ketersediaan banyak dealer sekaligus (2 query total, bukan per dealer).
 * Dipakai GET /api/dealers agar tidak terjadi N+1 query saat DB remote.
 */
export async function getDealerAvailabilitySummaries(
  db: Db,
  dealers: Array<{ id: string; timezone: string | null; hoursJson: string; slotCapacity: number }>,
  dateProvided?: string,
): Promise<Map<string, DealerAvailabilitySummary>> {
  const dealerDate = new Map<string, string>();
  for (const dealer of dealers) {
    dealerDate.set(dealer.id, dateProvided || todayKeyInZone(dealer.timezone || "Asia/Jakarta"));
  }
  const uniqueDates = Array.from(new Set(dealerDate.values()));
  const active = await db.booking.findMany({
    where: {
      dealerId: { in: dealers.map((d) => d.id) },
      date: { in: uniqueDates },
      status: { in: ACTIVE_SLOT_STATUSES },
    },
    select: { dealerId: true, date: true, timeSlot: true },
  });
  const counts = new Map<string, number>();
  for (const b of active) {
    const key = `${b.dealerId}|${b.date}|${b.timeSlot}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const summaries = new Map<string, DealerAvailabilitySummary>();
  for (const dealer of dealers) {
    const timezone = dealer.timezone || "Asia/Jakarta";
    const date = dealerDate.get(dealer.id)!;
    const dayHours = getDayHours(dealer.hoursJson, date);
    const isClosed = !dayHours;
    const isToday = date === todayKeyInZone(timezone);
    const nowMinutes = nowInZone(timezone).minutes;
    const waveTimes = isClosed
      ? []
      : getWaveSlotsForDate(dealer.hoursJson, date).filter((time) => !isToday || timeToMinutes(time) > nowMinutes);

    let remainingSlots = 0;
    let activeBookings = 0;
    for (const time of waveTimes) {
      const booked = counts.get(`${dealer.id}|${date}|${time}`) ?? 0;
      activeBookings += booked;
      remainingSlots += Math.max(0, dealer.slotCapacity - booked);
    }

    summaries.set(dealer.id, {
      date,
      totalWaves: waveTimes.length,
      totalSlots: waveTimes.length * dealer.slotCapacity,
      activeBookings,
      remainingSlots,
      isClosed,
      hours: dayHours,
    });
  }
  return summaries;
}

export interface AdminAvailabilityRange {
  from: string;
  days: number;
  dates: DealerDateAvailability[];
}

/** Ketersediaan dealer untuk beberapa hari ke depan (dipakai dashboard admin). */
export async function getAdminAvailabilityRange(
  db: Db,
  dealerId: string,
  from: string,
  days: number,
  serviceId?: string,
  options?: { includePastWaves?: boolean },
): Promise<AdminAvailabilityRange> {
  const safeDays = Math.min(14, Math.max(1, days));
  const dateKeys = Array.from({ length: safeDays }, (_, i) => addDaysKey(from, i));

  // 3 query paralel total (bukan 3 query x jumlah hari) agar dashboard admin tidak lama memuat.
  const [dealer, service, active] = await Promise.all([
    db.dealer.findUnique({ where: { id: dealerId } }),
    resolveService(db, serviceId),
    db.booking.findMany({
      where: {
        dealerId,
        date: { in: dateKeys },
        status: { in: ACTIVE_SLOT_STATUSES },
      },
      select: { date: true, timeSlot: true, status: true },
    }),
  ]);
  if (!dealer) return { from, days: safeDays, dates: [] };

  const byDate = new Map<string, Array<{ timeSlot: string; status: string }>>();
  for (const booking of active) {
    const bucket = byDate.get(booking.date);
    if (bucket) bucket.push(booking);
    else byDate.set(booking.date, [booking]);
  }

  const dates = dateKeys.map((date) =>
    buildDateAvailability(dealer, service, date, byDate.get(date) ?? [], options),
  );
  return { from, days: safeDays, dates };
}
