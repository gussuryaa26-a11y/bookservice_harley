import { NextResponse } from "next/server";
import { clearRiderSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** POST /api/auth/logout — hapus cookie sesi rider. */
export async function POST() {
  await clearRiderSessionCookie();
  return NextResponse.json({ ok: true });
}
