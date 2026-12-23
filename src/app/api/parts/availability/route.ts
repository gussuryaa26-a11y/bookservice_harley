import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPartAvailability } from "@/lib/availability";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/parts/availability?partNumber=63798-99A&dealerId=indomobil-jakarta&qty=1
 *
 * BR-07/BR-08: hanya stok bebas (stockQty - reservedQty) yang ditawarkan.
 * Bentuk respons utama:
 * { part_number, name, selected_dealer_stock, status, lead_time_days, alternative_dealers }
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const partNumber = (searchParams.get("partNumber") || "").trim();
  const dealerId = (searchParams.get("dealerId") || "").trim();
  const qtyRaw = Number(searchParams.get("qty") || "1");
  const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.floor(qtyRaw) : 1;

  if (!partNumber) return jsonError("Parameter partNumber wajib diisi.", 400);
  if (!dealerId) return jsonError("Parameter dealerId wajib diisi.", 400);

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) {
    return jsonError("Dealer tidak ditemukan atau bukan dealer resmi.", 404);
  }

  const availability = await checkPartAvailability(prisma, partNumber, dealerId, qty);
  if (!availability) {
    return jsonError(`Suku cadang dengan nomor part ${partNumber} tidak ditemukan.`, 404);
  }

  return NextResponse.json(availability, { headers: { "Cache-Control": "no-store" } });
}
