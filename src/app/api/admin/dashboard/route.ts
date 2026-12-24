import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ACTIVE_SLOT_STATUSES,
  monthKeyJakarta,
  nowInJakarta,
  parseHours,
  summarizeHours,
  timeToMinutes,
  todayJakartaKey,
} from "@/lib/constants";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/admin/dashboard?dealerId=... — KPI & antrean booking milik satu dealer. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const dealerId = (searchParams.get("dealerId") || "").trim();
  if (!dealerId) return jsonError("Parameter dealerId wajib diisi.", 400);

  const denied = requireAdmin(request, dealerId);
  if (denied) return denied;

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) return jsonError("Dealer resmi tidak ditemukan.", 404);

  const today = todayJakartaKey();
  const month = today.slice(0, 7);
  const { minutes: nowMinutes } = nowInJakarta();

  const bookings = await prisma.booking.findMany({
    where: { dealerId },
    orderBy: [{ date: "desc" }, { timeSlot: "desc" }],
    include: { motorcycle: true, service: true },
  });

  const activeToday = bookings.filter((b) => b.date === today && ACTIVE_SLOT_STATUSES.includes(b.status));
  const pendingBookings = bookings.filter((b) => b.status === "PENDING");

  // Slot yang sedang terpakai pada jam sekarang (WIB): booking aktif yang rentangnya mencakup waktu sekarang.
  const usedSlotsNow = activeToday.filter((b) => {
    const start = timeToMinutes(b.timeSlot);
    const end = start + Math.max(15, b.durationMinutes || b.service.durationMinutes);
    return start <= nowMinutes && nowMinutes < end;
  }).length;

  // Puncak slot terpakai sepanjang hari ini (sweep line agar servis berurutan tidak dihitung bersamaan).
  const events: Array<{ t: number; delta: number }> = [];
  for (const b of activeToday) {
    const start = timeToMinutes(b.timeSlot);
    const end = start + Math.max(15, b.durationMinutes || b.service.durationMinutes);
    events.push({ t: start, delta: 1 });
    events.push({ t: end, delta: -1 });
  }
  events.sort((a, b) => (a.t === b.t ? a.delta - b.delta : a.t - b.t));
  let running = 0;
  let peakUsedSlotsToday = 0;
  for (const event of events) {
    running += event.delta;
    if (running > peakUsedSlotsToday) peakUsedSlotsToday = running;
  }

  return NextResponse.json(
    {
      dealer: {
        id: dealer.id,
        name: dealer.name,
        shortName: dealer.shortName,
        city: dealer.city,
        address: dealer.address,
        phone: dealer.phone,
        slotCapacity: dealer.slotCapacity,
        hoursSummary: summarizeHours(dealer.hoursJson),
        hours: parseHours(dealer.hoursJson),
      },
      today,
      month,
      kpis: {
        totalBookings: bookings.length,
        monthBookings: bookings.filter((b) => monthKeyJakarta(b.createdAt) === month).length,
        todayBookings: bookings.filter((b) => b.date === today).length,
        usedSlotsNow,
        slotCapacity: dealer.slotCapacity,
        remainingSlotsNow: Math.max(0, dealer.slotCapacity - usedSlotsNow),
        peakUsedSlotsToday,
        pendingConfirmation: pendingBookings.length,
        pendingToday: pendingBookings.filter((b) => b.date === today).length,
        confirmedToday: bookings.filter((b) => b.date === today && b.status === "CONFIRMED").length,
        inProgress: bookings.filter((b) => b.status === "IN_PROGRESS").length,
        completed: bookings.filter((b) => b.status === "COMPLETED").length,
        cancelled: bookings.filter((b) => b.status === "CANCELLED").length,
      },
      bookings,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
