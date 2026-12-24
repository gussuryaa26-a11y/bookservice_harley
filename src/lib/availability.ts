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
  pendingBookings: number;
  confirmedBookings: number;
  inProgressBookings: number;
  maxWaveUsed: number;
  remainingSlots: number;
  slots: AvailabilitySlot[];
}

/**
 * Ketersediaan slot dealer pada satu tanggal.
 * Setiap gelombang jam mulai (09:00, 11:00, 13:00, 15:00, 17:00) punya kuota sendiri
 * sebesar `dealer.slotCapacity`. Booking aktif (PENDING, CONFIRMED, IN_PROGRESS)
 * mengurangi kuota gelombangnya masing-masing; durasi layanan hanya informasi estimasi.
 */
export async function getDealerAvailability(
  db: Db,
  dealerId: string,
  date: string = toDateKey(),
  serviceId?: string,
  options?: { includePastWaves?: boolean },
): Promise<DealerDateAvailability | null> {
  const dealer = await db.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer) return null;

  const service =
    (serviceId ? await db.serviceType.findUnique({ where: { id: serviceId } }) : null) ??
    (await db.serviceType.findFirst({ where: { id: "general-service" } })) ??
    (await db.serviceType.findFirst({ orderBy: { sortOrder: "asc" } }));

  const durationMinutes = Math.max(15, service?.durationMinutes ?? 60);
  const dayHours = getDayHours(dealer.hoursJson, date);
  const isClosed = !dayHours;
  const slotCapacity = dealer.slotCapacity;

  const active = await db.booking.findMany({
    where: { dealerId, date, status: { in: ACTIVE_SLOT_STATUSES } },
    select: { timeSlot: true, status: true },
  });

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
    pendingBookings: active.filter((b) => b.status === "PENDING").length,
    confirmedBookings: active.filter((b) => b.status === "CONFIRMED").length,
    inProgressBookings: active.filter((b) => b.status === "IN_PROGRESS").length,
    maxWaveUsed,
    remainingSlots,
    slots,
  };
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
  const dates: DealerDateAvailability[] = [];
  for (let i = 0; i < safeDays; i++) {
    const date = addDaysKey(from, i);
    const availability = await getDealerAvailability(db, dealerId, date, serviceId, options);
    if (availability) dates.push(availability);
  }
  return { from, days: safeDays, dates };
}
