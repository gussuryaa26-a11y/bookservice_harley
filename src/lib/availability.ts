import type { Prisma } from "@prisma/client";
import {
  ACTIVE_SLOT_STATUSES,
  addDaysKey,
  getDayHours,
  getHourlyBlocks,
  getServiceEndTime,
  getSlotsForService,
  intervalsOverlap,
  minutesToTime,
  timeToMinutes,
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

export interface HourlyOccupancy {
  hour: string;
  endHour: string;
  used: number;
  remaining: number;
  full: boolean;
}

export interface DealerDateAvailability {
  date: string;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number;
  slotCapacity: number;
  isClosed: boolean;
  hours: [string, string] | null;
  activeBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  inProgressBookings: number;
  peakUsedSlots: number;
  remainingSlots: number;
  slots: AvailabilitySlot[];
  hourly: HourlyOccupancy[];
}

interface ActiveInterval {
  start: number;
  end: number;
  status: string;
}

function peakConcurrency(intervals: ActiveInterval[]): number {
  const events: Array<{ t: number; delta: number }> = [];
  for (const iv of intervals) {
    events.push({ t: iv.start, delta: 1 });
    events.push({ t: iv.end, delta: -1 });
  }
  // Saat satu servis selesai dan servis lain mulai pada menit yang sama, tidak dianggap overlap.
  events.sort((a, b) => (a.t === b.t ? a.delta - b.delta : a.t - b.t));
  let current = 0;
  let peak = 0;
  for (const event of events) {
    current += event.delta;
    if (current > peak) peak = current;
  }
  return peak;
}

/**
 * Ketersediaan slot dealer pada satu tanggal berdasarkan durasi layanan.
 * Slot terpakai = booking aktif (PENDING, CONFIRMED, IN_PROGRESS) yang rentang waktunya
 * bertumpuk dengan calon slot. Satu booking menempati 1 slot selama durasi servis;
 * setelah servis selesai, slot bisa dipakai booking berikutnya.
 */
export async function getDealerAvailability(
  db: Db,
  dealerId: string,
  date: string = toDateKey(),
  serviceId?: string,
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
    select: { timeSlot: true, durationMinutes: true, status: true },
  });

  const intervals: ActiveInterval[] = active.map((b) => {
    const start = timeToMinutes(b.timeSlot);
    return { start, end: start + Math.max(15, b.durationMinutes || durationMinutes), status: b.status };
  });

  const peakUsedSlots = isClosed ? 0 : peakConcurrency(intervals);
  const remainingSlots = isClosed ? 0 : Math.max(0, slotCapacity - peakUsedSlots);

  const validStarts = isClosed ? [] : getSlotsForService(dealer.hoursJson, date, durationMinutes);
  const slots: AvailabilitySlot[] = validStarts.map((time) => {
    const start = timeToMinutes(time);
    const end = start + durationMinutes;
    const booked = intervals.filter((iv) => intervalsOverlap(start, end, iv.start, iv.end)).length;
    const remaining = Math.max(0, slotCapacity - booked);
    return {
      time,
      endTime: minutesToTime(end),
      booked,
      remaining,
      available: remaining > 0,
    };
  });

  const blocks = isClosed ? [] : getHourlyBlocks(dealer.hoursJson, date);
  const hourly: HourlyOccupancy[] = blocks.map(({ hour, endHour }) => {
    const start = timeToMinutes(hour);
    const end = timeToMinutes(endHour);
    const used = intervals.filter((iv) => intervalsOverlap(start, end, iv.start, iv.end)).length;
    const remaining = Math.max(0, slotCapacity - used);
    return { hour, endHour, used, remaining, full: remaining === 0 };
  });

  return {
    date,
    serviceId: service?.id ?? null,
    serviceName: service?.name ?? null,
    durationMinutes,
    slotCapacity,
    isClosed,
    hours: dayHours,
    activeBookings: active.length,
    pendingBookings: active.filter((b) => b.status === "PENDING").length,
    confirmedBookings: active.filter((b) => b.status === "CONFIRMED").length,
    inProgressBookings: active.filter((b) => b.status === "IN_PROGRESS").length,
    peakUsedSlots,
    remainingSlots,
    slots,
    hourly,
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
): Promise<AdminAvailabilityRange> {
  const safeDays = Math.min(14, Math.max(1, days));
  const dates: DealerDateAvailability[] = [];
  for (let i = 0; i < safeDays; i++) {
    const date = addDaysKey(from, i);
    const availability = await getDealerAvailability(db, dealerId, date, serviceId);
    if (availability) dates.push(availability);
  }
  return { from, days: safeDays, dates };
}
