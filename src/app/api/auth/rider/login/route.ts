import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { setRiderSessionCookie, toRiderProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** POST /api/auth/rider/login  body: { email, password } */
export async function POST(request: Request) {
  const body = await readJson<{ email?: string; password?: string }>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  const errors: Record<string, string> = {};
  if (!email) errors.email = "Email wajib diisi.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Format email tidak valid.";
  if (!password) errors.password = "Password wajib diisi.";
  if (Object.keys(errors).length > 0) {
    return jsonError("Lengkapi email dan password terlebih dahulu.", 422, { errors });
  }

  const rider = await prisma.rider.findUnique({ where: { email } });
  // Pesan gagal dibuat generik agar tidak membocorkan apakah email terdaftar.
  if (!rider || !verifyPassword(password, rider.passwordHash)) {
    return jsonError("Email atau password salah. Periksa kembali kredensial Anda.", 401);
  }

  const session = { riderId: rider.id, email: rider.email, name: rider.name, phone: rider.phone };
  await setRiderSessionCookie(session);

  return NextResponse.json({ rider: toRiderProfile(rider) });
}
