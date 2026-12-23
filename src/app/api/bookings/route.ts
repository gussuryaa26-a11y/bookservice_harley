import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, readJson, requireAdmin } from "@/lib/http";
import {
  checkServiceParts,
  getDealerAvailability,
  reserveServiceParts,
} from "@/lib/availability";
import {
  ACTIVE_BAY_STATUSES,
  isValidDateKey,
  STATUS_LABELS,
  todayJakartaKey,
} from "@/lib/constants";
import { BOOKING_INCLUDE, getBookingDetail, nextBookingCode } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface CreateBookingBody {
  riderName?: string;
  riderPhone?: string;
  motorcycleId?: string;
  dealerId?: string;
  serviceId?: string;
  date?: string;
  timeSlot?: string;
  notes?: string;
}

/** GET /api/bookings?rider=Nama  atau  ?dealerId=... (butuh header admin). */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rider = (searchParams.get("rider") || "").trim();
  const dealerId = (searchParams.get("dealerId") || "").trim();

  if (dealerId) {
    const denied = requireAdmin(request, dealerId);
    if (denied) return denied;
    const bookings = await prisma.booking.findMany({
      where: { dealerId },
      orderBy: [{ date: "desc" }, { timeSlot: "desc" }],
      include: BOOKING_INCLUDE,
    });
    return NextResponse.json({ bookings }, { headers: { "Cache-Control": "no-store" } });
  }

  // Tanpa dealerId: hanya rider yang sedang masuk yang dapat melihat booking miliknya.
  const sessionRider = await getRiderSession();
  if (!sessionRider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401, { reason: "rider_unauthorized" });

  const bookings = await prisma.booking.findMany({
    where: { riderName: sessionRider.name },
    orderBy: [{ date: "desc" }, { timeSlot: "desc" }],
    include: BOOKING_INCLUDE,
  });
  return NextResponse.json({ bookings, rider: rider || sessionRider.name }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/bookings — buat booking baru.
 * BR-05/06: tolak bila bay/tanggal atau slot penuh.
 * BR-07/08: cek stok bebas; available → CONFIRMED + reservasi, else PENDING_STOCK_CHECK.
 */
export async function POST(request: Request) {
  const sessionRider = await getRiderSession();
  if (!sessionRider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const body = await readJson<CreateBookingBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  // Identitas rider selalu diambil dari sesi server, bukan dari body klien.
  const riderName = sessionRider.name;
  const riderPhone = sessionRider.phone ?? "";
  const motorcycleId = String(body.motorcycleId ?? "").trim();
  const dealerId = String(body.dealerId ?? "").trim();
  const serviceId = String(body.serviceId ?? "").trim();
  const date = String(body.date ?? "").trim();
  const timeSlot = String(body.timeSlot ?? "").trim();
  const notes = String(body.notes ?? "").trim().slice(0, 500);

  const errors: Record<string, string> = {};
  if (!motorcycleId) errors.motorcycleId = "Pilih motor dari garasi Anda.";
  if (!dealerId) errors.dealerId = "Pilih dealer resmi.";
  if (!serviceId) errors.serviceId = "Pilih paket servis.";
  if (!isValidDateKey(date)) errors.date = "Pilih tanggal servis yang valid.";
  if (!/^\d{2}:\d{2}$/.test(timeSlot)) errors.timeSlot = "Pilih slot jam servis.";
  if (Object.keys(errors).length > 0) {
    return jsonError("Lengkapi data booking terlebih dahulu.", 422, { errors });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const dealer = await tx.dealer.findUnique({ where: { id: dealerId } });
      if (!dealer || !dealer.isOfficial) {
        throw new ApiError("Dealer yang dipilih bukan dealer resmi terverifikasi.", 422, { field: "dealerId" });
      }

      const motorcycle = await tx.motorcycle.findUnique({ where: { id: motorcycleId } });
      if (!motorcycle) throw new ApiError("Motor tidak ditemukan di garasi.", 404, { field: "motorcycleId" });
      if (motorcycle.ownerName !== riderName) {
        throw new ApiError("Motor ini terdaftar atas nama rider lain.", 403, { field: "motorcycleId" });
      }

      const service = await tx.serviceType.findUnique({ where: { id: serviceId } });
      if (!service) throw new ApiError("Paket servis tidak ditemukan.", 404, { field: "serviceId" });

      const today = todayJakartaKey();
      if (date < today) {
        throw new ApiError("Tanggal servis tidak boleh sebelum hari ini.", 422, { field: "date" });
      }

      const availability = await getDealerAvailability(tx, dealerId, date);
      if (!availability) throw new ApiError("Dealer tidak ditemukan.", 404, { field: "dealerId" });
      if (availability.isClosed) {
        throw new ApiError(`Dealer tutup pada ${date}. Pilih tanggal lain.`, 409, { field: "date" });
      }
      const slot = availability.slots.find((s) => s.time === timeSlot);
      if (!slot) {
        throw new ApiError("Slot jam tidak tersedia pada jadwal bengkel dealer ini.", 422, { field: "timeSlot" });
      }
      if (availability.remainingBays <= 0) {
        throw new ApiError(
          `Semua ${availability.totalBays} bay di dealer ini sudah terpakai pada tanggal tersebut. Pilih tanggal atau dealer lain.`,
          409,
          { field: "date" },
        );
      }
      if (!slot.available) {
        throw new ApiError(`Slot pukul ${timeSlot} sudah penuh. Pilih jam lain.`, 409, { field: "timeSlot" });
      }

      const sameBike = await tx.booking.findFirst({
        where: { motorcycleId, date, status: { in: ACTIVE_BAY_STATUSES } },
      });
      if (sameBike) {
        throw new ApiError("Motor ini sudah memiliki booking aktif pada tanggal tersebut.", 409, {
          field: "date",
        });
      }

      const partsCheck = await checkServiceParts(tx, serviceId, dealerId);
      if (!partsCheck) throw new ApiError("Paket servis tidak ditemukan.", 404);

      let status = "PENDING_STOCK_CHECK";
      let reservedPartsJson: string | null = null;
      if (partsCheck.status === "available") {
        const snapshot = await reserveServiceParts(tx, serviceId, dealerId);
        reservedPartsJson = snapshot.length > 0 ? JSON.stringify(snapshot) : null;
        status = "CONFIRMED";
      }

      const code = await nextBookingCode(tx);
      const created = await tx.booking.create({
        data: {
          code,
          riderName,
          riderPhone: riderPhone || null,
          motorcycleId,
          dealerId,
          serviceId,
          date,
          timeSlot,
          status,
          notes: notes || null,
          mileageAtService: motorcycle.mileage,
          estimatedTotal: partsCheck.estimatedTotal,
          partsStatus: partsCheck.status,
          leadTimeDays: partsCheck.leadTimeDays,
          transferFromDealerId: partsCheck.transferFromDealerId,
          reservedPartsJson,
        },
        include: BOOKING_INCLUDE,
      });

      if (status === "CONFIRMED") {
        const full = await getBookingDetail(tx, created.id);
        return { booking: full, status, partsCheck };
      }
      return { booking: created, status, partsCheck };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) {
      return jsonError(error.message, error.status, error.extra);
    }
    console.error("POST /api/bookings gagal:", error);
    return jsonError("Booking belum berhasil disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}

// Memastikan tipe Prisma terpakai (mencegah import tak terpakai saat build).
export type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;
