import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { getRiderSession, toRiderProfile } from "@/lib/auth";
import { findHomeArea } from "@/lib/home-areas";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/rider/location  body: { areaId }
 * Menyimpan kota/area tempat tinggal rider untuk rekomendasi dealer terdekat pada booking.
 */
export async function PATCH(request: Request) {
  const session = await getRiderSession();
  if (!session) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const body = await readJson<{ areaId?: string }>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const area = findHomeArea(String(body.areaId ?? "").trim());
  if (!area) {
    return jsonError("Kota tempat tinggal tidak dikenali. Pilih salah satu area yang tersedia.", 422, {
      field: "areaId",
    });
  }

  const rider = await prisma.rider.update({
    where: { id: session.riderId },
    data: {
      homeAreaId: area.id,
      homeCity: area.city,
      homeLatitude: area.latitude,
      homeLongitude: area.longitude,
    },
  });

  return NextResponse.json({ rider: toRiderProfile(rider) });
}
