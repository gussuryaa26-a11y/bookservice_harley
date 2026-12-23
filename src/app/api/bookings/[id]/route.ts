import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, isAdminRequest, jsonError, readJson, requireAdmin } from "@/lib/http";
import { getDealerAvailability } from "@/lib/availability";
import { ADMIN_NEXT_STATUSES, STATUS_LABELS } from "@/lib/constants";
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
  technicianNote?: string;
  eventNote?: string;
}

/**
 * PATCH /api/bookings/:id — aksi Admin Dealer.
 * Keputusan pra-layanan:
 *   - PENDING → CONFIRMED (cek kapasitas bay & slot) / CANCELLED (alasan wajib)
 *   - CONFIRMED → PENDING (alasan opsional) / CANCELLED (alasan wajib) / CHECKED_IN
 *   - CHECKED_IN / DIAGNOSING → CANCELLED (alasan wajib, sebelum pengerjaan)
 * Setelah CHECKED_IN berjalan transisi work order berurutan (ADMIN_NEXT_STATUSES).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson<PatchBookingBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const existing = await prisma.booking.findUnique({ where: { id } });
  if (!existing) return jsonError("Booking tidak ditemukan.", 404);

  const denied = requireAdmin(request, existing.dealerId);
  if (denied) return denied;

  const targetStatus = body.status ? String(body.status).trim().toUpperCase() : null;
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  const note = body.eventNote ? String(body.eventNote).trim().slice(0, 500) : "";
  const techNote =
    body.technicianNote !== undefined ? String(body.technicianNote).trim().slice(0, 2000) : undefined;

  try {
    // Hanya menyimpan catatan teknisi.
    if (!targetStatus) {
      if (techNote === undefined) return jsonError("Tidak ada perubahan yang dikirim.", 400);
      const workOrder = await prisma.workOrder.findUnique({ where: { bookingId: id } });
      if (!workOrder) return jsonError("Catatan teknisi baru bisa disimpan setelah motor check-in.", 409);
      await prisma.workOrder.update({ where: { id: workOrder.id }, data: { technicianNote: techNote || null } });
      const booking = await getBookingDetail(prisma, id);
      return NextResponse.json({ booking, transitioned: false });
    }

    if (!Object.prototype.hasOwnProperty.call(STATUS_LABELS, targetStatus)) {
      return jsonError("Status booking tidak dikenali.", 409);
    }

    // ---------- Pembatalan (sebelum pengerjaan dimulai) ----------
    if (targetStatus === "CANCELLED") {
      if (!["PENDING", "CONFIRMED", "CHECKED_IN", "DIAGNOSING"].includes(existing.status)) {
        return jsonError(
          "Booking hanya dapat dibatalkan selama status Pending, Terkonfirmasi, Check-in, atau Diagnosa (sebelum dikerjakan).",
          409,
        );
      }
      if (reason.length < 3) {
        return jsonError("Alasan pembatalan wajib diisi (minimal 3 karakter).", 422, { field: "reason" });
      }
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id }, include: { workOrder: true } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (!["PENDING", "CONFIRMED", "CHECKED_IN", "DIAGNOSING"].includes(current.status)) {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        await tx.booking.update({
          where: { id },
          data: { status: "CANCELLED", statusReason: reason, cancelledAt: new Date() },
        });
        if (current.workOrder) {
          await tx.workOrder.update({
            where: { id: current.workOrder.id },
            data: {
              status: "CANCELLED",
              events: {
                create: { status: "CANCELLED", note: `Booking dibatalkan: ${reason}`, actor: "Service Advisor" },
              },
            },
          });
        }
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Penetapan / perubahan status PENDING ----------
    if (targetStatus === "PENDING") {
      if (!["PENDING", "CONFIRMED"].includes(existing.status)) {
        return jsonError("Status Pending hanya dapat ditetapkan sebelum motor check-in.", 409);
      }
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id }, include: { workOrder: true } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (!["PENDING", "CONFIRMED"].includes(current.status) || current.workOrder) {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        if (current.status === "CONFIRMED") {
          // Pending tidak memakai bay → slot otomatis dilepas.
          await tx.booking.update({
            where: { id },
            data: { status: "PENDING", statusReason: reason || null, confirmedAt: null },
          });
        } else {
          // Tetap PENDING: perbarui alasan bila dikirim.
          await tx.booking.update({ where: { id }, data: { statusReason: reason || null } });
        }
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: existing.status !== "PENDING" });
    }

    // ---------- Konfirmasi booking PENDING (kapasitas bay & slot) ----------
    if (targetStatus === "CONFIRMED" && existing.status === "PENDING") {
      const booking = await prisma.$transaction(async (tx) => {
        const current = await tx.booking.findUnique({ where: { id } });
        if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
        if (current.status !== "PENDING") {
          throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
        }
        const availability = await getDealerAvailability(tx, current.dealerId, current.date);
        if (!availability || availability.remainingBays <= 0) {
          throw new ApiError(
            `Bay untuk tanggal ${current.date} sudah penuh (${availability?.usedBays ?? "—"}/${availability?.totalBays ?? "—"}). Pilih tanggal lain atau batalkan booking.`,
            409,
          );
        }
        const slot = availability.slots.find((s) => s.time === current.timeSlot);
        if (!slot || !slot.available) {
          throw new ApiError(`Slot pukul ${current.timeSlot} sudah penuh. Minta rider memilih jadwal lain atau batalkan booking.`, 409);
        }
        await tx.booking.update({
          where: { id },
          data: { status: "CONFIRMED", confirmedAt: new Date(), statusReason: null, cancelledAt: null },
        });
        return getBookingDetail(tx, id);
      });
      return NextResponse.json({ booking, transitioned: true });
    }

    // ---------- Transisi work order reguler ----------
    if (!ADMIN_NEXT_STATUSES[existing.status]?.includes(targetStatus)) {
      return jsonError(
        `Perubahan status dari "${STATUS_LABELS[existing.status]}" ke "${STATUS_LABELS[targetStatus] ?? targetStatus}" tidak diizinkan. Ikuti alur yang berlaku.`,
        409,
        { currentStatus: existing.status, allowedNext: ADMIN_NEXT_STATUSES[existing.status] },
      );
    }

    const booking = await prisma.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({
        where: { id },
        include: { workOrder: { include: { estimateItems: true } } },
      });
      if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
      if (!ADMIN_NEXT_STATUSES[current.status]?.includes(targetStatus)) {
        throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
      }
      if (targetStatus === "CONFIRMED") {
        throw new ApiError("Gunakan aksi konfirmasi untuk booking berstatus Pending.", 409);
      }

      if (targetStatus === "WAITING_APPROVAL") {
        const items = current.workOrder?.estimateItems.filter((item) => item.qty > 0) ?? [];
        if (items.length === 0) {
          throw new ApiError("Tambahkan minimal satu item estimasi tambahan sebelum mengirim ke rider.", 409);
        }
      }

      if (targetStatus === "CHECKED_IN") {
        if (current.workOrder) throw new ApiError("Work order untuk booking ini sudah ada.", 409);
        await tx.workOrder.create({
          data: {
            bookingId: current.id,
            dealerId: current.dealerId,
            status: "CHECKED_IN",
            estimatedTotal: current.estimatedTotal,
            technicianNote: techNote || null,
            checkedInAt: new Date(),
            events: {
              create: {
                status: "CHECKED_IN",
                note: note || "Motor check-in di bengkel, kunci diserahkan ke service advisor.",
                actor: "Service Advisor",
              },
            },
          },
        });
      } else {
        const workOrder = current.workOrder;
        if (!workOrder) throw new ApiError("Work order belum dibuat. Lakukan check-in terlebih dahulu.", 409);

        const data: { status: string; technicianNote?: string | null; completedAt?: Date } = {
          status: targetStatus,
        };
        if (techNote !== undefined) data.technicianNote = techNote || null;
        if (targetStatus === "COMPLETED") data.completedAt = new Date();

        await tx.workOrder.update({
          where: { id: workOrder.id },
          data: {
            ...data,
            events: {
              create: {
                status: targetStatus,
                note: note || STATUS_LABELS[targetStatus],
                actor: "Service Advisor",
              },
            },
          },
        });
      }

      await tx.booking.update({ where: { id }, data: { status: targetStatus } });
      return getBookingDetail(tx, id);
    });

    return NextResponse.json({ booking, transitioned: true });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("PATCH /api/bookings/[id] gagal:", error);
    return jsonError("Perubahan status gagal disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
