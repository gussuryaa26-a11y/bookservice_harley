import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ACTIVE_SLOT_STATUSES,
  getActiveWaveAt,
  getWaveSlotsForDate,
  monthKeyJakarta,
  nowInJakarta,
  parseHours,
  summarizeHours,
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

  const todayWaves = getWaveSlotsForDate(dealer.hoursJson, today);
  const waveCounts = new Map<string, number>();
  for (const b of activeToday) waveCounts.set(b.timeSlot, (waveCounts.get(b.timeSlot) ?? 0) + 1);

  const runningWave = getActiveWaveAt(nowMinutes);
  const currentWave = runningWave && todayWaves.includes(runningWave) ? runningWave : null;
  const usedSlotsNow = currentWave ? waveCounts.get(currentWave) ?? 0 : 0;
  const remainingSlotsNow = Math.max(0, dealer.slotCapacity - usedSlotsNow);
  const totalSlotsToday = todayWaves.length * dealer.slotCapacity;
  const remainingSlotsToday = todayWaves.reduce(
    (sum, wave) => sum + Math.max(0, dealer.slotCapacity - (waveCounts.get(wave) ?? 0)),
    0,
  );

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
        currentWave,
        usedSlotsNow,
        slotCapacity: dealer.slotCapacity,
        remainingSlotsNow,
        totalSlotsToday,
        remainingSlotsToday,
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
