import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, readJson, requireAdmin } from "@/lib/http";
import { CHECKIN_QR_PREFIX } from "@/lib/constants";
import { getBookingDetail } from "@/lib/bookings";

export const dynamic = "force-dynamic";

interface CheckinBody {
  qr?: string;
  code?: string;
}

/**
 * POST /api/admin/check-in — Admin Dealer memindai QR check-in rider (atau input kode booking manual).
 * Transisi atomik: CONFIRMED → IN_PROGRESS (startedAt diisi).
 * Header wajib: x-admin-pin & x-dealer-id.
 */
export async function POST(request: Request) {
  const dealerIdHeader = (request.headers.get("x-dealer-id") || "").trim();
  if (!dealerIdHeader) return jsonError("Dealer admin tidak dikenali. Silakan masuk ulang sebagai Admin Dealer.", 400);
  const denied = requireAdmin(request, dealerIdHeader);
  if (denied) return denied;

  const body = await readJson<CheckinBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const rawQr = String(body.qr ?? "").trim();
  const rawCode = String(body.code ?? "").trim().toUpperCase();
  let bookingCode = "";
  let token = "";

  if (rawQr) {
    const parts = rawQr.split(":");
    if (parts.length !== 3 || parts[0] !== CHECKIN_QR_PREFIX || !parts[1] || !parts[2]) {
      return jsonError("QR check-in tidak valid atau bukan QR dari H-D Service Hub.", 400);
    }
    bookingCode = parts[1].trim().toUpperCase();
    token = parts[2].trim();
  } else if (rawCode) {
    bookingCode = rawCode;
  } else {
    return jsonError("QR atau kode booking wajib diisi.", 400);
  }

  const existing = token
    ? await prisma.booking.findFirst({ where: { code: bookingCode, checkinToken: token } })
    : await prisma.booking.findUnique({ where: { code: bookingCode } });

  if (!existing) {
    return jsonError(token ? "QR check-in tidak dikenali. Pastikan QR milik booking dealer ini." : "Kode booking tidak ditemukan.", 404);
  }
  if (existing.dealerId !== dealerIdHeader) {
    return jsonError("QR/kode booking ini milik dealer lain dan tidak dapat diproses di dealer Anda.", 403);
  }
  if (existing.status === "IN_PROGRESS") {
    return jsonError("Booking ini sudah dalam pengerjaan (QR sudah pernah di-scan).", 409, {
      bookingId: existing.id,
      status: existing.status,
    });
  }
  if (existing.status === "COMPLETED") {
    return jsonError("Booking ini sudah selesai dikerjakan.", 409, { bookingId: existing.id, status: existing.status });
  }
  if (existing.status === "CANCELLED") {
    return jsonError("Booking ini sudah dibatalkan dan tidak dapat dimulai.", 409, { bookingId: existing.id, status: existing.status });
  }
  if (existing.status !== "CONFIRMED") {
    return jsonError("Hanya booking berstatus Terkonfirmasi yang dapat di-check-in.", 409);
  }

  try {
    const booking = await prisma.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({ where: { id: existing.id } });
      if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
      if (current.status !== "CONFIRMED") {
        throw new ApiError("Booking sudah diproses sebelumnya. Muat ulang antrean.", 409, {
          bookingId: current.id,
          status: current.status,
        });
      }
      await tx.booking.update({
        where: { id: current.id },
        data: { status: "IN_PROGRESS", startedAt: new Date() },
      });
      return getBookingDetail(tx, current.id);
    });
    return NextResponse.json({ ok: true, booking }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("POST /api/admin/check-in gagal:", error);
    return jsonError("Check-in gagal diproses karena kendala server. Silakan coba lagi.", 500);
  }
}
