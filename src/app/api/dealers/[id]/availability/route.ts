import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDealerAvailability } from "@/lib/availability";
import { isValidDateKey, todayJakartaKey } from "@/lib/constants";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/dealers/:id/availability?date=YYYY-MM-DD — sisa bay & slot real-time (BR-05). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date") || "";
  const date = isValidDateKey(dateParam) ? dateParam : todayJakartaKey();

  const dealer = await prisma.dealer.findUnique({ where: { id } });
  if (!dealer || !dealer.isOfficial) {
    return jsonError("Dealer resmi tidak ditemukan.", 404);
  }

  const availability = await getDealerAvailability(prisma, id, date);
  return NextResponse.json(
    { dealerId: id, dealerName: dealer.name, ...availability },
    { headers: { "Cache-Control": "no-store" } },
  );
}
