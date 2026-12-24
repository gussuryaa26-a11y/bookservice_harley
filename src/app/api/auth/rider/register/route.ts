import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { setRiderSessionCookie, toRiderProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface RegisterBody {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
}

/** POST /api/auth/rider/register — pendaftaran akun rider baru + langsung masuk (cookie sesi). */
export async function POST(request: Request) {
  const body = await readJson<RegisterBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const name = String(body.name ?? "").replace(/\s+/g, " ").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").replace(/\s+/g, " ").trim();
  const password = String(body.password ?? "");

  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = "Nama lengkap minimal 2 karakter.";
  else if (name.length > 60) errors.name = "Nama lengkap maksimal 60 karakter.";
  else if (!/^[A-Za-zÀ-ÿ.' -]+$/.test(name)) errors.name = "Nama hanya boleh berisi huruf, spasi, titik, apostrof, atau tanda hubung.";

  if (!email) errors.email = "Email wajib diisi.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Format email tidak valid.";

  if (phone && (phone.length < 8 || phone.length > 20 || !/^[0-9+() -]+$/.test(phone))) {
    errors.phone = "Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890.";
  }

  if (password.length < 8) errors.password = "Password minimal 8 karakter.";
  else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.password = "Password harus mengandung huruf dan angka.";
  }

  if (Object.keys(errors).length > 0) {
    return jsonError("Periksa kembali data pendaftaran.", 422, { errors });
  }

  const existing = await prisma.rider.findFirst({ where: { OR: [{ email }, { name }] } });
  if (existing) {
    const dupErrors: Record<string, string> = {};
    if (existing.email === email) dupErrors.email = "Email ini sudah terdaftar. Silakan masuk dengan akun tersebut.";
    if (existing.name === name) dupErrors.name = "Nama ini sudah digunakan akun lain. Tambahkan inisial atau nama pembeda agar tetap unik.";
    return jsonError("Akun dengan data tersebut sudah terdaftar.", 409, { errors: dupErrors });
  }

  try {
    const rider = await prisma.rider.create({
      data: { name, email, phone: phone || null, passwordHash: hashPassword(password) },
    });
    await setRiderSessionCookie({ riderId: rider.id, email: rider.email, name: rider.name, phone: rider.phone });
    return NextResponse.json({ rider: toRiderProfile(rider) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/auth/rider/register gagal:", error);
    return jsonError("Akun belum berhasil dibuat karena kendala server. Silakan coba lagi.", 500);
  }
}
