import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDealerAvailabilitySummaries } from "@/lib/availability";
import {
  getTimeZoneLabel,
  isDealerOpenNow,
  isValidDateKey,
  parseHours,
  summarizeHours,
  todayKeyInZone,
} from "@/lib/constants";

export const dynamic = "force-dynamic";

/**
 * GET /api/dealers?island=Jawa&city=Bandung&q=...&date=YYYY-MM-DD
 * Hanya mengembalikan dealer resmi (isOfficial = true) — BR-04.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const island = (searchParams.get("island") || "").trim();
  const city = (searchParams.get("city") || "").trim();
  const q = (searchParams.get("q") || "").trim();
  const dateParam = searchParams.get("date") || "";
  const dateProvided = isValidDateKey(dateParam);
  const date = dateProvided ? dateParam : todayKeyInZone();
  const serviceId = (searchParams.get("serviceId") || "").trim() || undefined;

  const allOfficial = await prisma.dealer.findMany({
    where: { isOfficial: true },
    orderBy: [{ island: "asc" }, { city: "asc" }, { name: "asc" }],
  });

  const islands = Array.from(new Set(allOfficial.map((d) => d.island)));
  const cities = Array.from(new Set(allOfficial.map((d) => d.city)));

  const dealers = allOfficial.filter((dealer) => {
    if (island && dealer.island !== island) return false;
    if (city && dealer.city !== city) return false;
    if (q) {
      const haystack = `${dealer.name} ${dealer.city} ${dealer.province} ${dealer.address}`.toLowerCase();
      if (!haystack.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  const summaries = await getDealerAvailabilitySummaries(prisma, dealers, dateProvided ? date : undefined);
  const results = [];
  for (const dealer of dealers) {
    const dealerTimezone = dealer.timezone || "Asia/Jakarta";
    const availability = summaries.get(dealer.id);
    if (!availability) continue;
    results.push({
      id: dealer.id,
      name: dealer.name,
      shortName: dealer.shortName,
      city: dealer.city,
      province: dealer.province,
      island: dealer.island,
      address: dealer.address,
      phone: dealer.phone,
      latitude: dealer.latitude,
      longitude: dealer.longitude,
      isOfficial: dealer.isOfficial,
      slotCapacity: dealer.slotCapacity,
      timezone: dealerTimezone,
      zoneLabel: getTimeZoneLabel(dealerTimezone),
      hours: parseHours(dealer.hoursJson),
      hoursSummary: summarizeHours(dealer.hoursJson),
      workshopNote: dealer.workshopNote,
      openNow: isDealerOpenNow(dealer.hoursJson, dealerTimezone, availability.date),
      availability: {
        date: availability.date,
        totalSlots: availability.totalSlots,
        totalWaves: availability.totalWaves,
        usedSlots: availability.totalSlots - availability.remainingSlots,
        remainingSlots: availability.remainingSlots,
        activeBookings: availability.activeBookings,
        isClosed: availability.isClosed,
        hours: availability.hours,
      },
    });
  }

  return NextResponse.json(
    {
      date,
      dealers: results,
      filters: { islands, cities },
      summary: {
        totalDealers: allOfficial.length,
        totalSlots: allOfficial.reduce((sum, d) => sum + d.slotCapacity, 0),
        remainingSlots: results.reduce((sum, d) => sum + d.availability.remainingSlots, 0),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
