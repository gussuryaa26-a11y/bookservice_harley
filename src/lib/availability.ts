import type { Prisma } from "@prisma/client";
import { ACTIVE_BAY_STATUSES, getDayHours, getSlotsForDate, toDateKey } from "@/lib/constants";

type Db = Prisma.TransactionClient;

export interface DealerDateAvailability {
  date: string;
  totalBays: number;
  usedBays: number;
  remainingBays: number;
  isClosed: boolean;
  hours: [string, string] | null;
  slots: Array<{ time: string; booked: number; available: boolean }>;
}

/**
 * Sisa Bay = totalBays - jumlah booking aktif pada tanggal terpilih.
 * Status aktif = CONFIRMED, CHECKED_IN, DIAGNOSING, WAITING_APPROVAL, IN_PROGRESS, QC.
 * PENDING, CANCELLED, READY_FOR_PICKUP, dan COMPLETED tidak dihitung memakai bay.
 */
export async function getDealerAvailability(
  db: Db,
  dealerId: string,
  date: string = toDateKey(),
): Promise<DealerDateAvailability | null> {
  const dealer = await db.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer) return null;

  const active = await db.booking.findMany({
    where: { dealerId, date, status: { in: ACTIVE_BAY_STATUSES } },
    select: { timeSlot: true },
  });

  const totalBays = dealer.totalBays;
  const usedBays = active.length;
  const remainingBays = Math.max(0, totalBays - usedBays);
  const dayHours = getDayHours(dealer.hoursJson, date);
  const baseSlots = getSlotsForDate(dealer.hoursJson, date);

  const counts = new Map<string, number>();
  for (const b of active) counts.set(b.timeSlot, (counts.get(b.timeSlot) ?? 0) + 1);

  const slots = baseSlots.map((time) => {
    const booked = counts.get(time) ?? 0;
    return {
      time,
      booked,
      available: booked < totalBays && remainingBays > 0,
    };
  });

  return {
    date,
    totalBays,
    usedBays,
    remainingBays,
    isClosed: !dayHours,
    hours: dayHours,
    slots,
  };
}
