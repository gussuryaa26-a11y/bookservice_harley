import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { validateMotorcycleInput, type MotorcycleInput } from "@/lib/motorcycle-validation";
import { ACTIVE_RIDER_STATUSES, getTimeZoneLabel } from "@/lib/constants";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/motorcycles — daftar motor milik rider yang sedang masuk (cookie sesi). */
export async function GET() {
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const motorcycles = await prisma.motorcycle.findMany({
    where: { ownerName: rider.name },
    orderBy: { createdAt: "desc" },
    include: {
      bookings: {
        orderBy: { date: "desc" },
        include: { dealer: { select: { shortName: true, name: true, timezone: true } }, service: { select: { name: true } } },
      },
    },
  });

  return NextResponse.json({
    rider: rider.name,
    motorcycles: motorcycles.map((moto) => {
      const lastCompleted = moto.bookings.find((b) => b.status === "COMPLETED") ?? null;
      // Booking aktif = CONFIRMED, IN_PROGRESS. CANCELLED dan COMPLETED tidak mengunci motor.
      const active = moto.bookings
        .filter((b) => ACTIVE_RIDER_STATUSES.includes(b.status))
        .sort((a, b) => `${a.date}${a.timeSlot}`.localeCompare(`${b.date}${b.timeSlot}`));
      return {
        id: moto.id,
        vin: moto.vin,
        plateNumber: moto.plateNumber,
        model: moto.model,
        year: moto.year,
        mileage: moto.mileage,
        color: moto.color,
        sourceType: moto.sourceType,
        ownerName: moto.ownerName,
        createdAt: moto.createdAt,
        lastService: lastCompleted
          ? {
              date: lastCompleted.date,
              serviceName: lastCompleted.service.name,
              dealerName: lastCompleted.dealer.shortName,
            }
          : null,
        activeBookings: active.length,
        totalBookings: moto.bookings.length,
        nextBooking: active[0]
          ? {
              id: active[0].id,
              code: active[0].code,
              status: active[0].status,
              date: active[0].date,
              timeSlot: active[0].timeSlot,
              serviceName: active[0].service.name,
              zoneLabel: getTimeZoneLabel(active[0].dealer.timezone),
            }
          : null,
      };
    }),
  });
}

/** POST /api/motorcycles — tambah motor ke garasi rider yang sedang masuk (BR-01, BR-03). */
export async function POST(request: Request) {
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const input = await readJson<MotorcycleInput>(request);
  if (!input) return jsonError("Permintaan tidak valid.", 400);

  const { errors, data } = validateMotorcycleInput(input);
  if (Object.keys(errors).length > 0) {
    return jsonError("Periksa kembali data motor.", 422, { errors });
  }

  const duplicate = await prisma.motorcycle.findFirst({
    where: {
      OR: [{ vin: data.vin }, ...(data.plateNumber ? [{ plateNumber: data.plateNumber }] : [])],
    },
  });
  if (duplicate) {
    const dupErrors: Record<string, string> = {};
    if (duplicate.vin === data.vin) {
      dupErrors.vin = "VIN ini sudah terdaftar di garasi. Gunakan menu edit bila ingin memperbarui data.";
    }
    if (data.plateNumber && duplicate.plateNumber === data.plateNumber) {
      dupErrors.plateNumber = "Nomor polisi ini sudah dipakai motor lain.";
    }
    return jsonError("Data motor sudah terdaftar.", 409, { errors: dupErrors });
  }

  const motorcycle = await prisma.motorcycle.create({
    data: { ...data, ownerName: rider.name },
  });

  return NextResponse.json({ motorcycle }, { status: 201 });
}
