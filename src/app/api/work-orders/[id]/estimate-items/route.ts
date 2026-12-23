import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, readJson, requireAdmin } from "@/lib/http";
import { getBookingDetail, type BookingDetail } from "@/lib/bookings";

export const dynamic = "force-dynamic";

interface AddEstimateItemBody {
  kind?: string;
  description?: string;
  partNumber?: string;
  qty?: number | string;
  unitPrice?: number | string;
}

/**
 * POST /api/work-orders/:id/estimate-items — tambah temuan/biaya tambahan (jasa + part).
 * Hanya saat DIAGNOSING atau WAITING_APPROVAL. Booking otomatis masuk WAITING_APPROVAL.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson<AddEstimateItemBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const workOrder = await prisma.workOrder.findUnique({ where: { id }, include: { booking: true } });
  if (!workOrder) return jsonError("Work order tidak ditemukan.", 404);

  const denied = requireAdmin(request, workOrder.dealerId);
  if (denied) return denied;

  const kind = String(body.kind ?? "").trim().toUpperCase();
  const description = String(body.description ?? "").trim();
  const partNumber = String(body.partNumber ?? "").trim().toUpperCase() || null;
  const qty = Number(body.qty ?? 1);
  const unitPrice = Number(body.unitPrice ?? 0);

  const errors: Record<string, string> = {};
  if (kind !== "JASA" && kind !== "PART") errors.kind = "Jenis item harus JASA atau PART.";
  if (description.length < 3) errors.description = "Deskripsi temuan minimal 3 karakter.";
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) errors.qty = "Jumlah harus 1–99.";
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1000000000) {
    errors.unitPrice = "Harga satuan tidak valid.";
  }
  if (Object.keys(errors).length > 0) {
    return jsonError("Periksa kembali rincian estimasi.", 422, { errors });
  }

  try {
    const booking = await prisma.$transaction(async (tx) => {
      const current = await tx.workOrder.findUnique({
        where: { id },
        include: { booking: true, estimateItems: true },
      });
      if (!current) throw new ApiError("Work order tidak ditemukan.", 404);
      if (!["DIAGNOSING", "WAITING_APPROVAL"].includes(current.booking.status)) {
        throw new ApiError(
          "Estimasi tambahan hanya dapat diajukan saat status Diagnosa atau Menunggu persetujuan rider.",
          409,
        );
      }
      if (kind === "PART" && partNumber) {
        const part = await tx.part.findUnique({ where: { partNumber } });
        if (!part) throw new ApiError(`Nomor part ${partNumber} tidak ada di katalog. Kosongkan atau gunakan nomor part resmi.`, 422, { field: "partNumber" });
      }

      await tx.estimateItem.create({
        data: {
          workOrderId: id,
          kind,
          description,
          partNumber,
          qty,
          unitPrice: Math.round(unitPrice),
        },
      });

      const wasWaiting = current.booking.status === "WAITING_APPROVAL";
      await tx.workOrder.update({
        where: { id },
        data: {
          additionalEstimateStatus: "PENDING",
          status: "WAITING_APPROVAL",
          events: {
            create: {
              status: "WAITING_APPROVAL",
              note: wasWaiting
                ? `Estimasi tambahan diperbarui: ${description}. Menunggu persetujuan rider.`
                : `Estimasi tambahan dikirim ke rider: ${description}.`,
              actor: "Service Advisor",
            },
          },
        },
      });
      await tx.booking.update({ where: { id: current.bookingId }, data: { status: "WAITING_APPROVAL" } });
      return getBookingDetail(tx, current.bookingId);
    });

    return NextResponse.json({ booking }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("POST estimate-items gagal:", error);
    return jsonError("Item estimasi gagal disimpan. Silakan coba lagi.", 500);
  }
}

export type AddEstimateItemResult = { booking: BookingDetail | null };
