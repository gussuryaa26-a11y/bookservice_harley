import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, isAdminRequest, jsonError, readJson, requireAdmin } from "@/lib/http";
import { STATUS_LABELS } from "@/lib/constants";
import { getBookingDetail } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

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
 * Alur status: PENDING → CONFIRMED → IN_PROGRESS → COMPLETED, atau CANCELLED (final).
 *  - PENDING → CONFIRMED: slot sudah dipesan sejak PENDING, jadi tidak mengurangi kapasitas lagi.
 *  - CONFIRMED → PENDING / CANCELLED (sebelum dikerjakan). PENDING tetap memakai slot; CANCELLED melepas slot.
 *  - CONFIRMED → IN_PROGRESS ("mulai dikerjakan").
 *  - IN_PROGRESS → COMPLETED ("selesai").
 *  - CANCELLED wajib alasan.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson<PatchBookingBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const existing = await prisma.booking.findUnique({ where: { id } });
  if (!existing) return jsonError("Booking tidak ditemukan.", 404);

  const denied = requireAdmin(request, existing.dealerId);
  if (denied) return denied;

  const targetStatus = body.status ? String(body.status).trim().toUpperCase() : "";
  const reason = String(body.reason ?? "").trim().slice(0, 500);

  if (!targetStatus) return jsonError("Status tujuan wajib diisi.", 400);
  if (!Object.prototype.hasOwnProperty.call(STATUS_LABELS, targetStatus)) {
    return jsonError("Status booking tidak dikenali.", 409);
  }

  try {
    // ---------- Pembatalan (hanya sebelum dikerjakan) ----------
    if (targetStatus === "CANCELLED") {
      if (!["PENDING", "CONFIRMED"].includes(existing.status)) {
        return jsonError("Booking hanya dapat dibatalkan selama berstatus Menunggu konfirmasi atau Terkonfirmasi (sebelum dikerjakan).", 409);
      }
      if (reason.length < 3) return jsonError("Alasan pembatalan wajib diisi (minimal 3 karakter).", 422, { field: "reason" });
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (!["PENDING", "CONFIRMED"].includes(current.status)) {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        await tx.booking.update({ where: { id }, data: { status: "CANCELLED", statusReason: reason, cancelledAt: new Date() } });
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Penetapan / perubahan status PENDING (sebelum dikerjakan) ----------
    if (targetStatus === "PENDING") {
      if (!["PENDING", "CONFIRMED"].includes(existing.status)) {
        return jsonError("Status Pending hanya dapat ditetapkan sebelum pengerjaan dimulai.", 409);
      }
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (!["PENDING", "CONFIRMED"].includes(current.status)) {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        // PENDING dan CONFIRMED sama-sama menempati slot; perubahan ke PENDING tidak melepas slot.
        await tx.booking.update({
          where: { id },
          data: {
            status: "PENDING",
            statusReason: reason || null,
            confirmedAt: current.status === "CONFIRMED" ? null : current.confirmedAt,
          },
        });
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: existing.status !== "PENDING" });
    }

    // ---------- Konfirmasi booking PENDING (slot sudah dipesan sejak PENDING) ----------
    if (targetStatus === "CONFIRMED") {
      if (existing.status !== "PENDING") return jsonError("Hanya booking berstatus Menunggu konfirmasi yang dapat dikonfirmasi.", 409);
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (current.status !== "PENDING") throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        await tx.booking.update({
          where: { id },
          data: { status: "CONFIRMED", confirmedAt: new Date(), statusReason: null, cancelledAt: null },
        });
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Mulai dikerjakan: CONFIRMED → IN_PROGRESS ----------
    if (targetStatus === "IN_PROGRESS") {
      if (existing.status !== "CONFIRMED") {
        return jsonError("Status Sedang dikerjakan hanya dapat ditetapkan dari booking Terkonfirmasi.", 409);
      }
      const booking = await prisma.booking.update({
        where: { id },
        data: { status: "IN_PROGRESS", startedAt: new Date() },
        include: { motorcycle: true, dealer: true, service: true },
      });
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
      `Perubahan status dari "${STATUS_LABELS[existing.status]}" ke "${STATUS_LABELS[targetStatus]}" tidak diizinkan.`,
      409,
    );
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("PATCH /api/bookings/[id] gagal:", error);
    return jsonError("Perubahan status gagal disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
