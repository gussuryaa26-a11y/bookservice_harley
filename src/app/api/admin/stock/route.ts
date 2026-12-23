import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/stock?dealerId=... — dashboard stok suku cadang lintas cabang untuk Admin Dealer.
 * Hanya menampilkan dealer resmi dan stok bebas (stockQty - reservedQty).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const dealerId = (searchParams.get("dealerId") || "").trim();
  if (!dealerId) return jsonError("Parameter dealerId wajib diisi.", 400);

  const denied = requireAdmin(request, dealerId);
  if (denied) return denied;

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) return jsonError("Dealer resmi tidak ditemukan.", 404);

  const parts = await prisma.part.findMany({
    orderBy: [{ category: "asc" }, { name: "asc" }],
    include: {
      stocks: {
        include: { dealer: true },
      },
    },
  });

  const rows = parts.map((part) => {
    const selected = part.stocks.find((s) => s.dealerId === dealerId);
    const stockQty = selected?.stockQty ?? 0;
    const reservedQty = selected?.reservedQty ?? 0;
    const freeQty = Math.max(0, stockQty - reservedQty);
    const leadTimeDays = selected?.leadTimeDays ?? 14;

    const others = part.stocks
      .filter((s) => s.dealerId !== dealerId && s.dealer.isOfficial)
      .map((s) => ({
        dealerId: s.dealerId,
        dealerName: s.dealer.name,
        shortName: s.dealer.shortName,
        city: s.dealer.city,
        island: s.dealer.island,
        stockQty: s.stockQty,
        reservedQty: s.reservedQty,
        freeQty: Math.max(0, s.stockQty - s.reservedQty),
        transferDays: s.transferDays,
      }))
      .sort((a, b) => b.freeQty - a.freeQty || a.transferDays - b.transferDays || a.dealerName.localeCompare(b.dealerName));

    const networkFree = freeQty + others.reduce((sum, o) => sum + o.freeQty, 0);
    const status: "available" | "transfer_needed" | "backorder" =
      freeQty > 0 ? "available" : others.some((o) => o.freeQty > 0) ? "transfer_needed" : "backorder";

    return {
      id: part.id,
      partNumber: part.partNumber,
      name: part.name,
      category: part.category,
      price: part.price,
      stockQty,
      reservedQty,
      freeQty,
      leadTimeDays,
      transferDays: selected?.transferDays ?? 2,
      networkFree,
      status,
      others,
    };
  });

  const categories = Array.from(new Set(rows.map((r) => r.category)));

  return NextResponse.json(
    {
      dealer: {
        id: dealer.id,
        name: dealer.name,
        shortName: dealer.shortName,
        city: dealer.city,
        totalBays: dealer.totalBays,
      },
      generatedAt: new Date().toISOString(),
      categories,
      summary: {
        totalSkus: rows.length,
        dealerFree: rows.reduce((sum, r) => sum + r.freeQty, 0),
        dealerReserved: rows.reduce((sum, r) => sum + r.reservedQty, 0),
        dealerStock: rows.reduce((sum, r) => sum + r.stockQty, 0),
        networkFree: rows.reduce((sum, r) => sum + r.networkFree, 0),
        outOfStock: rows.filter((r) => r.freeQty === 0).length,
        transferAvailable: rows.filter((r) => r.status === "transfer_needed").length,
        backorder: rows.filter((r) => r.status === "backorder").length,
        lowStock: rows.filter((r) => r.freeQty > 0 && r.freeQty <= 2).length,
        reservedValue: rows.reduce((sum, r) => sum + r.reservedQty * r.price, 0),
      },
      parts: rows,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
