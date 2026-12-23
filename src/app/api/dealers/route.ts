import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDealerAvailability } from "@/lib/availability";
import {
  isDealerOpenNow,
  isValidDateKey,
  parseHours,
  summarizeHours,
  todayJakartaKey,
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
  const date = isValidDateKey(dateParam) ? dateParam : todayJakartaKey();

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

  const results = [];
  for (const dealer of dealers) {
    const availability = await getDealerAvailability(prisma, dealer.id, date);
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
      totalBays: dealer.totalBays,
      hours: parseHours(dealer.hoursJson),
      hoursSummary: summarizeHours(dealer.hoursJson),
      workshopNote: dealer.workshopNote,
      openNow: isDealerOpenNow(dealer.hoursJson),
      availability: {
        date: availability.date,
        usedBays: availability.usedBays,
        remainingBays: availability.remainingBays,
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
        totalBays: allOfficial.reduce((sum, d) => sum + d.totalBays, 0),
        remainingBays: results.reduce((sum, d) => sum + d.availability.remainingBays, 0),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
