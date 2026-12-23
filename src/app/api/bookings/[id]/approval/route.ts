import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, readJson } from "@/lib/http";
import { getBookingDetail } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/bookings/:id/approval  body: { decision: "APPROVE" | "REJECT" }
 * Rider menyetujui / menolak estimasi biaya tambahan. Keputusan hanya bisa diambil sekali,
 * lalu work order lanjut ke IN_PROGRESS (BR-09).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const body = await readJson<{ decision?: string }>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const decision = String(body.decision ?? "").trim().toUpperCase();
  if (decision !== "APPROVE" && decision !== "REJECT") {
    return jsonError("Keputusan harus APPROVE atau REJECT.", 400);
  }

  try {
    const booking = await prisma.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({
        where: { id },
        include: { workOrder: { include: { estimateItems: true } } },
      });
      if (!current) throw new ApiError("Booking tidak ditemukan.", 404);
      if (current.riderName !== rider.name) {
        throw new ApiError("Hanya pemilik booking yang dapat menyetujui atau menolak estimasi ini.", 403);
      }
      if (current.status !== "WAITING_APPROVAL" || !current.workOrder) {
        throw new ApiError("Tidak ada estimasi tambahan yang menunggu keputusan pada booking ini.", 409);
      }
      if (current.workOrder.additionalEstimateStatus !== "PENDING") {
        throw new ApiError("Estimasi tambahan ini sudah diputuskan sebelumnya.", 409);
      }
      if (current.workOrder.estimateItems.length === 0) {
        throw new ApiError("Estimasi tambahan tidak memiliki rincian biaya.", 409);
      }

      const approved = decision === "APPROVE";
      await tx.workOrder.update({
        where: { id: current.workOrder.id },
        data: {
          additionalEstimateStatus: approved ? "APPROVED" : "REJECTED",
          status: "IN_PROGRESS",
          events: {
            create: {
              status: "IN_PROGRESS",
              note: approved
                ? "Estimasi tambahan disetujui rider. Pengerjaan dilanjutkan."
                : "Estimasi tambahan ditolak rider. Pengerjaan dilanjutkan sesuai lingkup awal.",
              actor: "Rider",
            },
          },
        },
      });
      await tx.booking.update({ where: { id }, data: { status: "IN_PROGRESS" } });
      return getBookingDetail(tx, id);
    });

    return NextResponse.json({ booking, decision });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status);
    console.error("POST /api/bookings/[id]/approval gagal:", error);
    return jsonError("Keputusan belum tersimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
