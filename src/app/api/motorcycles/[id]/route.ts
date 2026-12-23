import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError, readJson } from "@/lib/http";
import { validateMotorcycleInput, type MotorcycleInput } from "@/lib/motorcycle-validation";
import { getRiderSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** PATCH /api/motorcycles/:id — edit data motor (termasuk koreksi VIN manual). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const input = await readJson<MotorcycleInput>(request);
  if (!input) return jsonError("Permintaan tidak valid.", 400);

  const existing = await prisma.motorcycle.findUnique({ where: { id } });
  if (!existing) return jsonError("Motor tidak ditemukan di garasi.", 404);
  if (existing.ownerName !== rider.name) {
    return jsonError("Anda tidak dapat mengubah motor milik rider lain.", 403);
  }

  const { errors, data } = validateMotorcycleInput({ ...existing, ...input, color: input.color ?? existing.color ?? "" });
  if (Object.keys(errors).length > 0) {
    return jsonError("Periksa kembali data motor.", 422, { errors });
  }

  const duplicate = await prisma.motorcycle.findFirst({
    where: {
      id: { not: id },
      OR: [{ vin: data.vin }, ...(data.plateNumber ? [{ plateNumber: data.plateNumber }] : [])],
    },
  });
  if (duplicate) {
    const dupErrors: Record<string, string> = {};
    if (duplicate.vin === data.vin) dupErrors.vin = "VIN ini sudah terdaftar pada motor lain.";
    if (data.plateNumber && duplicate.plateNumber === data.plateNumber) {
      dupErrors.plateNumber = "Nomor polisi ini sudah dipakai motor lain.";
    }
    return jsonError("Data motor bentrok dengan unit lain.", 409, { errors: dupErrors });
  }

  const motorcycle = await prisma.motorcycle.update({ where: { id }, data });
  return NextResponse.json({ motorcycle });
}

/** DELETE /api/motorcycles/:id — hanya pemilik dan bila belum punya riwayat booking. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rider = await getRiderSession();
  if (!rider) return jsonError("Silakan masuk terlebih dahulu sebagai Rider.", 401);

  const existing = await prisma.motorcycle.findUnique({
    where: { id },
    include: { _count: { select: { bookings: true } } },
  });
  if (!existing) return jsonError("Motor tidak ditemukan di garasi.", 404);
  if (rider.name !== existing.ownerName) {
    return jsonError("Anda tidak dapat menghapus motor milik rider lain.", 403);
  }
  if (existing._count.bookings > 0) {
    return jsonError(
      "Motor ini sudah memiliki booking sehingga tidak dapat dihapus. Hapus booking terkait terlebih dahulu bila memang diperlukan.",
      409,
    );
  }

  await prisma.motorcycle.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
