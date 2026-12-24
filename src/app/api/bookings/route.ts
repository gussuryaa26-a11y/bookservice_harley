import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError, jsonError, readJson, requireAdmin } from "@/lib/http";
import { getDealerAvailability } from "@/lib/availability";
import { ACTIVE_RIDER_STATUSES, isValidDateKey, nowInZone, timeToMinutes, todayKeyInZone } from "@/lib/constants";
import { BOOKING_INCLUDE, getBookingDetail, nextBookingCode } from "@/lib/bookings";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Transaksi interaktif bisa melewati timeout default Prisma (5 dtk) saat DB remote lambat.
const TRANSACTION_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

interface CreateBookingBody {
  motorcycleId?: string;
  dealerId?: string;
  serviceId?: string;
  date?: string;
  timeSlot?: string;
  notes?: string;
}

/** GET /api/bookings?dealerId=... (admin) atau daftar booking rider yang sedang masuk. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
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

  const sessionRider = await getRiderSession();
  if (!sessionRider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const bookings = await prisma.booking.findMany({
    where: { riderName: sessionRider.name },
    orderBy: [{ date: "desc" }, { timeSlot: "desc" }],
    include: BOOKING_INCLUDE,
  });
  return NextResponse.json({ bookings, rider: sessionRider.name }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/bookings — buat booking baru.
 * - Booking baru langsung berstatus CONFIRMED dan memesan kuota gelombang jam mulai.
 * - Setiap booking mendapat `checkinToken` unik untuk QR check-in kedatangan.
 */
export async function POST(request: Request) {
  const sessionRider = await getRiderSession();
  if (!sessionRider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const body = await readJson<CreateBookingBody>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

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

      const dealerTimezone = dealer.timezone || "Asia/Jakarta";
      const today = todayKeyInZone(dealerTimezone);
      if (date < today) {
        throw new ApiError("Tanggal servis tidak boleh sebelum hari ini.", 422, { field: "date" });
      }
      if (date === today && timeToMinutes(timeSlot) <= nowInZone(dealerTimezone).minutes) {
        throw new ApiError(
          `Gelombang pukul ${timeSlot} sudah lewat untuk hari ini (${dealerTimezone === "Asia/Makassar" ? "WITA" : dealerTimezone === "Asia/Jayapura" ? "WIT" : "WIB"}). Pilih gelombang atau tanggal lain.`,
          409,
          { field: "timeSlot" },
        );
      }

      const availability = await getDealerAvailability(tx, dealerId, date, service.id);
      if (!availability) throw new ApiError("Dealer tidak ditemukan.", 404, { field: "dealerId" });
      if (availability.isClosed) {
        throw new ApiError(`Dealer tutup pada ${date}. Pilih tanggal lain.`, 409, { field: "date" });
      }
      const slot = availability.slots.find((s) => s.time === timeSlot);
      if (!slot) {
        throw new ApiError(
          `Gelombang jam mulai ${timeSlot} tidak tersedia pada jadwal bengkel dealer ini. Pilih salah satu gelombang yang tampil.`,
          422,
          { field: "timeSlot" },
        );
      }
      if (!slot.available) {
        throw new ApiError(
          `Gelombang pukul ${slot.time} sudah penuh (${availability.slotCapacity} slot terpakai). Pilih gelombang atau tanggal lain.`,
          409,
          { field: "timeSlot" },
        );
      }

      // Satu motor hanya boleh memiliki satu booking aktif pada satu waktu (lintas tanggal & gelombang).
      // Booking CANCELLED/COMPLETED tidak mengunci motor.
      const sameBike = await tx.booking.findFirst({
        where: { motorcycleId, status: { in: ACTIVE_RIDER_STATUSES } },
        select: { code: true, status: true, date: true, timeSlot: true },
      });
      if (sameBike) {
        throw new ApiError(
          `Motor ini masih memiliki booking servis aktif (${sameBike.code} · ${sameBike.status === "CONFIRMED" ? "Terkonfirmasi" : "Sedang dikerjakan"} · ${sameBike.date} ${sameBike.timeSlot}). Selesaikan atau batalkan booking tersebut sebelum membuat booking baru.`,
          409,
          { field: "motorcycleId" },
        );
      }

      const code = await nextBookingCode(tx);
      const checkinToken = randomBytes(16).toString("hex");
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
          durationMinutes: service.durationMinutes,
          status: "CONFIRMED",
          confirmedAt: new Date(),
          checkinToken,
          notes: notes || null,
          mileageAtService: motorcycle.mileage,
          estimatedTotal: service.price,
        },
        include: BOOKING_INCLUDE,
      });
      const full = await getBookingDetail(tx, created.id);
      return { booking: full, status: "CONFIRMED" };
    }, TRANSACTION_OPTIONS);

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) return jsonError(error.message, error.status, error.extra);
    console.error("POST /api/bookings gagal:", error);
    return jsonError("Booking belum berhasil disimpan karena kendala server. Silakan coba lagi.", 500);
  }
}
