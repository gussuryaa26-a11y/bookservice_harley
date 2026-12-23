import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, requireAdmin } from "@/lib/http";
import { getBookingDetail } from "@/lib/bookings";

export const dynamic = "force-dynamic";

/** DELETE /api/work-orders/:id/estimate-items/:itemId — hapus item saat estimasi masih PENDING. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  const { id, itemId } = await params;

  const workOrder = await prisma.workOrder.findUnique({
    where: { id },
    include: { booking: true, estimateItems: true },
  });
  if (!workOrder) return jsonError("Work order tidak ditemukan.", 404);

  const denied = requireAdmin(request, workOrder.dealerId);
  if (denied) return denied;

  const item = workOrder.estimateItems.find((row) => row.id === itemId);
  if (!item) return jsonError("Item estimasi tidak ditemukan.", 404);
  if (workOrder.additionalEstimateStatus !== "PENDING") {
    return jsonError("Estimasi sudah diputuskan rider sehingga rincian tidak dapat diubah.", 409);
  }

  try {
    const booking = await prisma.$transaction(async (tx) => {
      await tx.estimateItem.delete({ where: { id: itemId } });
      const remaining = workOrder.estimateItems.length - 1;

      if (remaining === 0) {
        await tx.workOrder.update({
          where: { id },
          data: {
            additionalEstimateStatus: "NONE",
            status: "DIAGNOSING",
            events: {
              create: {
                status: "DIAGNOSING",
                note: "Estimasi tambahan ditarik kembali. Work order kembali ke tahap diagnosa.",
                actor: "Service Advisor",
              },
            },
          },
        });
        await tx.booking.update({ where: { id: workOrder.bookingId }, data: { status: "DIAGNOSING" } });
      }
      return getBookingDetail(tx, workOrder.bookingId);
    });

    return NextResponse.json({ booking });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status);
    console.error("DELETE estimate item gagal:", error);
    return jsonError("Item estimasi gagal dihapus. Silakan coba lagi.", 500);
  }
}
