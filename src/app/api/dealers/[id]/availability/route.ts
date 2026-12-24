import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDealerAvailability } from "@/lib/availability";
import { isValidDateKey, todayKeyInZone } from "@/lib/constants";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/dealers/:id/availability?date=YYYY-MM-DD&serviceId=... — sisa slot & pilihan jam real-time. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date") || "";
  const serviceId = (searchParams.get("serviceId") || "").trim() || undefined;

  const dealer = await prisma.dealer.findUnique({ where: { id } });
  if (!dealer || !dealer.isOfficial) {
    return jsonError("Dealer resmi tidak ditemukan.", 404);
  }

  const timezone = dealer.timezone || "Asia/Jakarta";
  const date = isValidDateKey(dateParam) ? dateParam : todayKeyInZone(timezone);
  const availability = await getDealerAvailability(prisma, id, date, serviceId);
  return NextResponse.json(
    { dealerId: id, dealerName: dealer.name, ...availability },
    { headers: { "Cache-Control": "no-store" } },
  );
}
