import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, isAdminRequest, jsonError, readJson, requireAdmin } from "@/lib/http";
import { STATUS_LABELS } from "@/lib/constants";
import { getBookingDetail } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Transaksi interaktif bisa melewati timeout default Prisma (5 dtk) saat DB remote lambat.
const TRANSACTION_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

/** GET /api/bookings/:id — detail booking untuk pemilik (rider) atau admin dealer terkait. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booking = await getBookingDetail(prisma, id);
  if (!booking) return jsonError("Booking tidak ditemukan.", 404);

  const sessionRider = await getRiderSession();
  const isOwnerRider = Boolean(sessionRider && sessionRider.name === booking.riderName);
  const adminDealer = request.headers.get("x-dealer-id");
  const isDealerAdmin = isAdminRequest(request) && adminDealer === booking.dealerId;
  if (!isOwnerRider && !isDealerAdmin) {
    if (sessionRider) return jsonError("Booking ini milik rider lain.", 403);
    return jsonError("Silakan masuk terlebih dahulu untuk melihat booking ini.", 401);
  }

  return NextResponse.json({ booking }, { headers: { "Cache-Control": "no-store" } });
}

interface PatchBookingBody {
  status?: string;
  reason?: string;
}

/**
 * PATCH /api/bookings/:id — aksi Admin Dealer.
 * Alur status: CONFIRMED → IN_PROGRESS → COMPLETED, atau CONFIRMED → CANCELLED (final, alasan wajib).
 * Status PENDING sudah dihapus — booking baru langsung CONFIRMED.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson<PatchBookingBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const existing = await prisma.booking.findUnique({ where: { id } });
  if (!existing) return jsonError("Booking tidak ditemukan.", 404);

  // Bila request membawa header admin, otorisasi sebagai Admin Dealer (meski browser juga punya cookie rider).
  const hasAdminHeaders = Boolean(request.headers.get("x-admin-pin") || request.headers.get("x-dealer-id"));
  let isOwnerRider = false;
  if (hasAdminHeaders) {
    const denied = requireAdmin(request, existing.dealerId);
    if (denied) return denied;
  } else {
    const sessionRider = await getRiderSession();
    if (!sessionRider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider atau Admin Dealer.", 401);
    if (sessionRider.name !== existing.riderName) return jsonError("Booking ini milik rider lain.", 403);
    isOwnerRider = true;
  }

  const targetStatus = body.status ? String(body.status).trim().toUpperCase() : "";
  const reason = String(body.reason ?? "").trim().slice(0, 500);

  if (!targetStatus) return jsonError("Status tujuan wajib diisi.", 400);
  if (!Object.prototype.hasOwnProperty.call(STATUS_LABELS, targetStatus)) {
    return jsonError("Status booking tidak dikenali atau sudah tidak didukung.", 409);
  }

  try {
    // ---------- Pembatalan oleh RIDER pemilik booking ----------
    if (isOwnerRider) {
      if (targetStatus !== "CANCELLED") {
        return jsonError("Rider hanya dapat membatalkan booking miliknya.", 403);
      }
      if (existing.status !== "CONFIRMED") {
        return jsonError("Booking hanya dapat dibatalkan sebelum pengerjaan dimulai.", 409);
      }
      const finalReason = reason || "Dibatalkan oleh rider.";
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (current.status !== "CONFIRMED") {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        await tx.booking.update({
          where: { id },
          data: { status: "CANCELLED", statusReason: finalReason, cancelledAt: new Date() },
        });
        return getBookingDetail(tx, id);
      }, TRANSACTION_OPTIONS);
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Pembatalan (hanya sebelum dikerjakan) ----------
    if (targetStatus === "CANCELLED") {
      if (existing.status !== "CONFIRMED") {
        return jsonError("Booking hanya dapat dibatalkan selama berstatus Terkonfirmasi (sebelum dikerjakan).", 409);
      }
      if (reason.length < 3) return jsonError("Alasan pembatalan wajib diisi (minimal 3 karakter).", 422, { field: "reason" });
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (current.status !== "CONFIRMED") {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        await tx.booking.update({
          where: { id },
          data: { status: "CANCELLED", statusReason: reason, cancelledAt: new Date() },
        });
        return getBookingDetail(tx, id);
      }, TRANSACTION_OPTIONS);
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Mulai dikerjakan: CONFIRMED → IN_PROGRESS (wajib sudah check-in QR) ----------
    if (targetStatus === "IN_PROGRESS") {
      if (existing.status !== "CONFIRMED") {
        return jsonError("Status Sedang dikerjakan hanya dapat ditetapkan dari booking Terkonfirmasi.", 409);
      }
      if (!existing.checkedInAt) {
        return jsonError("Rider belum check-in. Scan QR check-in rider terlebih dahulu sebelum memulai pengerjaan.", 409, {
          field: "checkin",
        });
      }
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (current.status !== "CONFIRMED") {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        if (!current.checkedInAt) {
          throw new ApiError("Rider belum check-in. Scan QR check-in rider terlebih dahulu sebelum memulai pengerjaan.", 409, {
            field: "checkin",
          });
        }
        await tx.booking.update({
          where: { id },
          data: { status: "IN_PROGRESS", startedAt: new Date() },
        });
        return getBookingDetail(tx, id);
      }, TRANSACTION_OPTIONS);
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Selesai: IN_PROGRESS → COMPLETED ----------
    if (targetStatus === "COMPLETED") {
      if (existing.status !== "IN_PROGRESS") {
        return jsonError("Status Selesai hanya dapat ditetapkan dari booking Sedang dikerjakan.", 409);
      }
      const booking = await prisma.booking.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: new Date() },
        include: { motorcycle: true, dealer: true, service: true },
      });
      return NextResponse.json({ booking, transitioned: true });
    }

    return jsonError(
      `Perubahan status dari "${STATUS_LABELS[existing.status] ?? existing.status}" ke "${STATUS_LABELS[targetStatus]}" tidak diizinkan.`,
      409,
    );
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("PATCH /api/bookings/[id] gagal:", error);
    return jsonError("Perubahan status gagal disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
