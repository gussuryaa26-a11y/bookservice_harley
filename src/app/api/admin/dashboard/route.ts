import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ACTIVE_BAY_STATUSES, monthKeyJakarta, parseHours, summarizeHours, todayJakartaKey } from "@/lib/constants";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/admin/dashboard?dealerId=... — KPI & antrean booking milik satu dealer. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const dealerId = (searchParams.get("dealerId") || "").trim();
  if (!dealerId) return jsonError("Parameter dealerId wajib diisi.", 400);

  const denied = requireAdmin(request, dealerId);
  if (denied) return denied;

  const dealer = await prisma.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer || !dealer.isOfficial) return jsonError("Dealer resmi tidak ditemukan.", 404);

  const today = todayJakartaKey();
  const month = today.slice(0, 7);

  const bookings = await prisma.booking.findMany({
    where: { dealerId },
    orderBy: [{ date: "desc" }, { timeSlot: "desc" }],
    include: {
      motorcycle: true,
      service: true,
      workOrder: {
        include: {
          estimateItems: true,
          events: { orderBy: { createdAt: "desc" } },
        },
      },
    },
  });

  const activeToday = bookings.filter((b) => b.date === today && ACTIVE_BAY_STATUSES.includes(b.status));
  const pendingBookings = bookings.filter((b) => b.status === "PENDING");
  const waitingApproval = bookings.filter(
    (b) => b.status === "WAITING_APPROVAL" || b.workOrder?.additionalEstimateStatus === "PENDING",
  );
  const pendingApprovalValue = waitingApproval.reduce((sum, b) => {
    if (b.workOrder?.additionalEstimateStatus !== "PENDING") return sum;
    return sum + b.workOrder.estimateItems.reduce((s, item) => s + item.unitPrice * item.qty, 0);
  }, 0);

  return NextResponse.json(
    {
      dealer: {
        id: dealer.id,
        name: dealer.name,
        shortName: dealer.shortName,
        city: dealer.city,
        address: dealer.address,
        phone: dealer.phone,
        totalBays: dealer.totalBays,
        hoursSummary: summarizeHours(dealer.hoursJson),
        hours: parseHours(dealer.hoursJson),
      },
      today,
      month,
      kpis: {
        totalBookings: bookings.length,
        monthBookings: bookings.filter((b) => monthKeyJakarta(b.createdAt) === month).length,
        todayBookings: bookings.filter((b) => b.date === today).length,
        usedBaysToday: activeToday.length,
        totalBays: dealer.totalBays,
        remainingBaysToday: Math.max(0, dealer.totalBays - activeToday.length),
        pendingConfirmation: pendingBookings.length,
        pendingToday: pendingBookings.filter((b) => b.date === today).length,
        confirmedToday: bookings.filter((b) => b.date === today && b.status === "CONFIRMED").length,
        waitingApproval: waitingApproval.length,
        pendingApprovalValue,
        readyForPickup: bookings.filter((b) => b.status === "READY_FOR_PICKUP").length,
        inProgress: bookings.filter((b) => ["DIAGNOSING", "IN_PROGRESS", "QC"].includes(b.status)).length,
        cancelled: bookings.filter((b) => b.status === "CANCELLED").length,
        completed: bookings.filter((b) => b.status === "COMPLETED").length,
      },
      bookings,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
