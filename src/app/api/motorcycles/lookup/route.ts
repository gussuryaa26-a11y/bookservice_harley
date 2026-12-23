import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { decodeVinPrefix, normalizePlate, normalizeVin, VIN_REGEX } from "@/lib/constants";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/motorcycles/lookup  body: { vin?, plateNumber? }
 * BR-02: (1) database → (2) dekoder 8 karakter awal VIN → (3) not_found (input manual).
 */
export async function POST(request: Request) {
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const body = await readJson<{ vin?: string; plateNumber?: string }>(request);
  if (!body) return jsonError("Permintaan tidak valid.", 400);

  const vin = body.vin ? normalizeVin(String(body.vin)) : "";
  const plateNumber = body.plateNumber ? normalizePlate(String(body.plateNumber)) : "";

  if (!vin && !plateNumber) {
    return jsonError("Masukkan nomor rangka (VIN) atau nomor polisi terlebih dahulu.", 400);
  }
  if (vin && !VIN_REGEX.test(vin)) {
    return jsonError("VIN harus tepat 17 karakter huruf kapital dan angka, tanpa simbol.", 400, {
      field: "vin",
    });
  }
  if (plateNumber && plateNumber.length < 3) {
    return jsonError("Nomor polisi minimal 3 karakter.", 400, { field: "plateNumber" });
  }

  const or: Array<{ vin: string } | { plateNumber: string }> = [];
  if (vin) or.push({ vin });
  if (plateNumber) or.push({ plateNumber });

  const existing = await prisma.motorcycle.findFirst({
    where: { OR: or },
    include: {
      bookings: {
        where: { status: "COMPLETED" },
        orderBy: { date: "desc" },
        include: { dealer: true, service: true },
      },
    },
  });

  if (existing) {
    return NextResponse.json({
      source: "database",
      motorcycle: {
        id: existing.id,
        vin: existing.vin,
        plateNumber: existing.plateNumber,
        model: existing.model,
        year: existing.year,
        mileage: existing.mileage,
        color: existing.color,
        sourceType: existing.sourceType,
        ownerName: existing.ownerName,
      },
      history: existing.bookings.map((booking) => ({
        id: booking.id,
        code: booking.code,
        date: booking.date,
        serviceName: booking.service.name,
        dealerName: booking.dealer.name,
        dealerCity: booking.dealer.city,
        mileageAtService: booking.mileageAtService,
      })),
    });
  }

  if (vin) {
    const decoded = decodeVinPrefix(vin);
    if (decoded) {
      return NextResponse.json({
        source: "vin_decoder",
        data: {
          vin,
          plateNumber: plateNumber || null,
          model: decoded.model,
          year: decoded.year,
          mileage: 0,
          color: "",
          sourceType: "ATP",
        },
      });
    }
  }

  return NextResponse.json({
    source: "not_found",
    data: {
      vin: vin || null,
      plateNumber: plateNumber || null,
      model: "",
      year: new Date().getFullYear(),
      mileage: 0,
      color: "",
      sourceType: "ATP",
    },
    message: "VIN belum ada di katalog simulasi. Lengkapi model dan tahun motor secara manual.",
  });
}
