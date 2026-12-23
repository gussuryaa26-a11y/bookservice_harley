import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError } from "@/lib/http";
import { clearRiderSessionCookie, getRiderSession, toRiderProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/auth/rider/me — profil rider dari cookie sesi aktif. */
export async function GET() {
  const session = await getRiderSession();
  if (!session) return jsonError("Sesi rider tidak ditemukan atau sudah berakhir.", 401);

  const rider = await prisma.rider.findUnique({ where: { id: session.riderId } });
  if (!rider) {
    await clearRiderSessionCookie();
    return jsonError("Akun rider tidak lagi tersedia.", 401);
  }

  return NextResponse.json(
    { rider: toRiderProfile(rider) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
