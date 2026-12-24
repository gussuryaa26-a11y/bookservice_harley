import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminPin, jsonError, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

/** POST /api/admin/verify — verifikasi PIN demo dan dealer sebelum masuk portal admin. */
export async function POST(request: Request) {
  const body = await readJson<{ pin?: string; dealerId?: string }>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const pin = (body.pin || "").trim();
  const dealerId = (body.dealerId || "").trim();

  if (!dealerId) return jsonError("Pilih dealer terlebih dahulu.", 400);
  if (pin !== adminPin()) return jsonError("PIN admin salah. Gunakan PIN demo 1234.", 401);

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) return jsonError("Dealer resmi tidak ditemukan.", 404);

  return NextResponse.json({
    ok: true,
    dealer: {
      id: dealer.id,
      name: dealer.name,
      shortName: dealer.shortName,
      city: dealer.city,
      timezone: dealer.timezone,
    },
  });
}
