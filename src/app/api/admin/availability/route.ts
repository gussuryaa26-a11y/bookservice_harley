import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminAvailabilityRange } from "@/lib/availability";
import { isValidDateKey, todayKeyInZone } from "@/lib/constants";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/availability?dealerId=...&from=YYYY-MM-DD&days=7&serviceId=...
 * Ringkasan ketersediaan slot per tanggal untuk beberapa hari ke depan milik satu dealer.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const dealerId = (searchParams.get("dealerId") || "").trim();
  if (!dealerId) return jsonError("Parameter dealerId wajib diisi.", 400);

  const denied = requireAdmin(request, dealerId);
  if (denied) return denied;

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) return jsonError("Dealer resmi tidak ditemukan.", 404);

  const timezone = dealer.timezone || "Asia/Jakarta";
  const fromParam = searchParams.get("from") || "";
  const from = isValidDateKey(fromParam) ? fromParam : todayKeyInZone(timezone);
  const daysRaw = Number(searchParams.get("days") || "7");
  const days = Number.isFinite(daysRaw) ? Math.min(14, Math.max(1, Math.trunc(daysRaw))) : 7;
  const serviceId = (searchParams.get("serviceId") || "").trim() || undefined;

  const range = await getAdminAvailabilityRange(prisma, dealerId, from, days, serviceId, { includePastWaves: true });
  return NextResponse.json(
    { dealerId, dealerName: dealer.name, slotCapacity: dealer.slotCapacity, ...range },
    { headers: { "Cache-Control": "no-store" } },
  );
}
