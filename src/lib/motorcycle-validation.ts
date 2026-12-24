import { decodeVinPrefix, normalizePlate, normalizeVin, PLATE_REGEX, SOURCE_TYPES, VIN_REGEX } from "@/lib/constants";

export interface MotorcycleInput {
  riderName?: string;
  vin?: string;
  plateNumber?: string | null;
  model?: string;
  year?: number | string;
  mileage?: number | string;
  color?: string | null;
  sourceType?: string;
}

export function validateMotorcycleInput(input: MotorcycleInput) {
  const errors: Record<string, string> = {};
  const vin = normalizeVin(String(input.vin ?? ""));
  const plateNumber = normalizePlate(String(input.plateNumber ?? ""));
  // Model selalu diidentifikasi otomatis dari VIN (tidak dapat diisi manual).
  const decoded = VIN_REGEX.test(vin) ? decodeVinPrefix(vin) : null;
  const model = decoded?.model ?? "";
  const year = Number(input.year);
  const mileage = Number(input.mileage ?? 0);
  const sourceType = String(input.sourceType ?? "ATP").trim().toUpperCase();
  const maxYear = new Date().getFullYear() + 1;

  if (!VIN_REGEX.test(vin)) {
    errors.vin = "VIN harus tepat 17 karakter alfanumerik (huruf kapital & angka).";
  }
  if (!plateNumber || !PLATE_REGEX.test(plateNumber)) {
    errors.plateNumber = "Nomor polisi wajib diisi (3–12 karakter huruf, angka, dan spasi).";
  }
  if (VIN_REGEX.test(vin) && !decoded) {
    errors.vin = "VIN belum ada di katalog Harley-Davidson, sehingga model motor tidak dapat diidentifikasi.";
  }
  if (!Number.isInteger(year) || year < 1903 || year > maxYear) {
    errors.year = `Tahun motor harus antara 1903 dan ${maxYear}.`;
  }
  if (!Number.isInteger(mileage) || mileage < 0 || mileage > 2000000) {
    errors.mileage = "Kilometer harus berupa angka bulat antara 0 dan 2.000.000.";
  }
  if (!SOURCE_TYPES.includes(sourceType as (typeof SOURCE_TYPES)[number])) {
    errors.sourceType = "Asal unit harus ATP atau IU.";
  }

  return {
    errors,
    data: {
      vin,
      plateNumber: plateNumber || null,
      model,
      year,
      mileage,
      sourceType,
      color: String(input.color ?? "").trim() || null,
    },
  };
}
