import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, isAdminRequest, jsonError, readJson, requireAdmin } from "@/lib/http";
import {
  checkServiceParts,
  consumeReservedParts,
  getDealerAvailability,
  reserveServiceParts,
} from "@/lib/availability";
import { ADMIN_NEXT_STATUSES, STATUS_LABELS } from "@/lib/constants";
import { getBookingDetail } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/bookings/:id — detail work order untuk rider (live tracker).
 * Menyertakan dealer transfer, riwayat servis VIN, dan cek stok part terkini.
 * (Prototipe: tanpa autentikasi ketat; ID booking berupa cuid acak.)
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booking = await getBookingDetail(prisma, id);
  if (!booking) return jsonError("Booking tidak ditemukan.", 404);

  // Akses: pemilik booking (sesi rider) atau admin dealer pemilik work order.
  const sessionRider = await getRiderSession();
  const isOwnerRider = Boolean(sessionRider && sessionRider.name === booking.riderName);
  const adminDealer = request.headers.get("x-dealer-id");
  const isDealerAdmin = isAdminRequest(request) && adminDealer === booking.dealerId;
  if (!isOwnerRider && !isDealerAdmin) {
    if (sessionRider) return jsonError("Booking ini milik rider lain.", 403);
    return jsonError("Silakan masuk terlebih dahulu untuk melihat work order ini.", 401);
  }

  const [transferFromDealer, vinHistory, partsCheck] = await Promise.all([
    booking.transferFromDealerId
      ? prisma.dealer.findUnique({
          where: { id: booking.transferFromDealerId },
          select: { id: true, name: true, shortName: true, city: true, phone: true },
        })
      : Promise.resolve(null),
    prisma.booking.findMany({
      where: { motorcycleId: booking.motorcycleId, status: "COMPLETED", id: { not: booking.id } },
      orderBy: { date: "desc" },
      include: { dealer: { select: { shortName: true, city: true } }, service: { select: { name: true } } },
    }),
    checkServiceParts(prisma, booking.serviceId, booking.dealerId),
  ]);

  return NextResponse.json(
    {
      booking,
      transferFromDealer,
      vinHistory: vinHistory.map((item) => ({
        id: item.id,
        code: item.code,
        date: item.date,
        serviceName: item.service.name,
        dealerName: item.dealer.shortName,
        dealerCity: item.dealer.city,
        mileageAtService: item.mileageAtService,
      })),
      partsCheck: partsCheck
        ? {
            status: partsCheck.status,
            leadTimeDays: partsCheck.leadTimeDays,
            items: partsCheck.items,
            transferFromDealerId: partsCheck.transferFromDealerId,
          }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

interface PatchBookingBody {
  status?: string;
  technicianNote?: string;
  eventNote?: string;
}

/**
 * PATCH /api/bookings/:id — aksi Admin Dealer.
 * - status: transisi work order sesuai BR-09 (termasuk retry stok untuk PENDING_STOCK_CHECK).
 * - technicianNote: catatan teknisi (boleh dikirim terpisah).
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
  const note = body.eventNote ? String(body.eventNote).trim().slice(0, 500) : "";
  const techNote =
    body.technicianNote !== undefined ? String(body.technicianNote).trim().slice(0, 2000) : undefined;

  try {
    // Hanya menyimpan catatan teknisi.
    if (!targetStatus) {
      if (techNote === undefined) return jsonError("Tidak ada perubahan yang dikirim.", 400);
      const workOrder = await prisma.workOrder.findUnique({ where: { bookingId: id } });
      if (!workOrder) {
        return jsonError("Catatan teknisi baru bisa disimpan setelah motor check-in.", 409);
      }
      await prisma.workOrder.update({ where: { id: workOrder.id }, data: { technicianNote: techNote || null } });
      const booking = await getBookingDetail(prisma, id);
      return NextResponse.json({ booking, transitioned: false });
    }

    if (!Object.keys(ADMIN_NEXT_STATUSES).includes(existing.status)) {
      return jsonError("Status booking tidak dikenali.", 409);
    }
    if (!ADMIN_NEXT_STATUSES[existing.status].includes(targetStatus)) {
      return jsonError(
        `Perubahan status dari "${STATUS_LABELS[existing.status]}" ke "${STATUS_LABELS[targetStatus] ?? targetStatus}" tidak diizinkan. Ikuti urutan work order yang berlaku.`,
        409,
        { currentStatus: existing.status, allowedNext: ADMIN_NEXT_STATUSES[existing.status] },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id },
        include: { workOrder: { include: { estimateItems: true } }, motorcycle: true, dealer: true },
      });
      if (!booking) throw new ApiError("Booking tidak ditemukan.", 404);
      if (!ADMIN_NEXT_STATUSES[booking.status]?.includes(targetStatus)) {
        throw new ApiError("Status booking sudah berubah. Muat ulang halaman lalu coba lagi.", 409);
      }

      // ---------- PENDING_STOCK_CHECK → CONFIRMED (BR-06, BR-07, BR-08) ----------
      if (booking.status === "PENDING_STOCK_CHECK" && targetStatus === "CONFIRMED") {
        const availability = await getDealerAvailability(tx, booking.dealerId, booking.date);
        if (!availability || availability.remainingBays <= 0) {
          throw new ApiError(
            `Bay untuk tanggal ${booking.date} sudah penuh (${availability?.usedBays ?? booking.dealer.totalBays}/${booking.dealer.totalBays}).`,
            409,
          );
        }
        const slot = availability.slots.find((s) => s.time === booking.timeSlot);
        if (!slot || !slot.available) {
          throw new ApiError(`Slot pukul ${booking.timeSlot} sudah penuh. Pilih ulang jadwal bersama rider.`, 409);
        }

        const partsCheck = await checkServiceParts(tx, booking.serviceId, booking.dealerId);
        if (!partsCheck) throw new ApiError("Paket servis tidak ditemukan.", 404);

        if (partsCheck.status !== "available") {
          // Tetap PENDING_STOCK_CHECK, tetapi perbarui info stok terbaru agar UI menampilkan kondisi terkini.
          await tx.booking.update({
            where: { id },
            data: {
              partsStatus: partsCheck.status,
              leadTimeDays: partsCheck.leadTimeDays,
              transferFromDealerId: partsCheck.transferFromDealerId,
            },
          });
          const refreshed = await getBookingDetail(tx, id);
          return {
            conflict: true as const,
            message:
              partsCheck.status === "transfer_needed"
                ? "Stok di dealer ini belum mencukupi. Masih tersedia di cabang lain untuk transfer."
                : `Stok belum tersedia di seluruh cabang. Estimasi inden ${partsCheck.leadTimeDays} hari.`,
            availability: partsCheck,
            booking: refreshed,
          };
        }

        const snapshot = await reserveServiceParts(tx, booking.serviceId, booking.dealerId);
        await tx.booking.update({
          where: { id },
          data: {
            status: "CONFIRMED",
            partsStatus: "available",
            leadTimeDays: 0,
            transferFromDealerId: null,
            reservedPartsJson: snapshot.length > 0 ? JSON.stringify(snapshot) : null,
          },
        });
        const updated = await getBookingDetail(tx, id);
        return { conflict: false as const, transitioned: true, booking: updated };
      }

      // ---------- Transisi work order reguler (BR-09) ----------
      if (targetStatus === "WAITING_APPROVAL") {
        const pendingItems = booking.workOrder?.estimateItems.filter((item) => item.qty > 0) ?? [];
        if (pendingItems.length === 0) {
          throw new ApiError("Tambahkan minimal satu item estimasi tambahan sebelum mengirim ke rider.", 409);
        }
      }

      if (targetStatus === "CHECKED_IN") {
        if (booking.workOrder) throw new ApiError("Work order untuk booking ini sudah ada.", 409);
        await tx.workOrder.create({
          data: {
            bookingId: booking.id,
            dealerId: booking.dealerId,
            status: "CHECKED_IN",
            estimatedTotal: booking.estimatedTotal,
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
        const workOrder = booking.workOrder;
        if (!workOrder) throw new ApiError("Work order belum dibuat. Lakukan check-in terlebih dahulu.", 409);

        const now = new Date();
        const data: {
          status: string;
          technicianNote?: string | null;
          waitingPartsAt?: Date | null;
          completedAt?: Date;
        } = { status: targetStatus };
        if (techNote !== undefined) data.technicianNote = techNote || null;
        if (targetStatus === "WAITING_PARTS") data.waitingPartsAt = now;
        if (targetStatus === "IN_PROGRESS") data.waitingPartsAt = null;
        if (targetStatus === "COMPLETED") data.completedAt = now;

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

        if (targetStatus === "COMPLETED") {
          await consumeReservedParts(tx, booking.dealerId, booking.reservedPartsJson);
        }
      }

      await tx.booking.update({ where: { id }, data: { status: targetStatus } });
      const updated = await getBookingDetail(tx, id);
      return { conflict: false as const, transitioned: true, booking: updated };
    });

    if (result.conflict) {
      return NextResponse.json(
        { error: result.message, conflict: true, availability: result.availability, booking: result.booking },
        { status: 409 },
      );
    }

    return NextResponse.json({ booking: result.booking, transitioned: result.transitioned });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("PATCH /api/bookings/[id] gagal:", error);
    return jsonError("Perubahan status gagal disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
