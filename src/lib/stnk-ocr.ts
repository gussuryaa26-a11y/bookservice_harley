import { decodeVinPrefix, normalizePlate, normalizeVin, PLATE_REGEX, VIN_REGEX } from "@/lib/constants";

/** Ambang keyakinan rata-rata Tesseract (0–100) agar hasil OCR layak mengisi formulir. */
const MIN_OCR_CONFIDENCE = 50;

export interface StnkExtractedData {
  vin: string | null;
  plateNumber: string | null;
  rawText: string;
  confidence?: number;
}

function cleanAlnum(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Kata kunci dokumen STNK. Tanpa cukup penanda dokumen, hasil OCR gambar apa pun
 * (foto pemandangan, produk, dll.) tidak boleh dipercaya sebagai VIN/nomor polisi.
 */
const STNK_KEYWORDS = [
  "STNK",
  "RANGKA",
  "NOPOL",
  "NOMOR POLISI",
  "KENDARAAN",
  "BERMOTOR",
  "MERK",
  "TAHUN",
  "WARNA",
  "BAHAN BAKAR",
  "PEMILIK",
  "REGISTRASI",
] as const;

function looksLikeStnkDocument(text: string): boolean {
  const matched = STNK_KEYWORDS.filter((keyword) => text.includes(keyword));
  const hasFieldLabel = matched.includes("RANGKA") || matched.includes("NOPOL") || matched.includes("NOMOR POLISI");
  const hasDocumentTitle = text.includes("STNK") && (matched.includes("KENDARAAN") || matched.includes("BERMOTOR"));
  return (hasFieldLabel || hasDocumentTitle) && matched.length >= 2;
}

/** Prefix wilayah pelat Indonesia yang umum (huruf pertama). */
const PLATE_REGION_PREFIXES = new Set(["A", "B", "D", "E", "F", "G", "H", "K", "L", "M", "N", "P", "R", "S", "T", "W", "Z"]);

function isLikelyIndonesianPlate(plate: string): boolean {
  const prefix = plate.split(" ")[0] ?? "";
  return /^[A-Z]{1,2}$/.test(prefix) && PLATE_REGION_PREFIXES.has(prefix[0]);
}

/** VIN harus lolos format 17 karakter DAN prefix-nya dikenal di katalog Harley-Davidson aplikasi. */
function isCatalogHarleyVin(vin: string): boolean {
  return VIN_REGEX.test(vin) && decodeVinPrefix(vin) !== null;
}

function pickBestVin(candidates: string[]): string | null {
  const unique = Array.from(new Set(candidates.filter(isCatalogHarleyVin)));
  if (unique.length === 0) return null;
  let best: string | null = null;
  let bestScore = -1;
  for (const vin of unique) {
    let score = 10;
    if (vin.startsWith("1HD")) score += 40;
    if (decodeVinPrefix(vin)) score += 60;
    if (/[A-Z]/.test(vin) && /[0-9]/.test(vin)) score += 5;
    if (score > bestScore) {
      bestScore = score;
      best = vin;
    }
  }
  return best;
}

function pickBestPlate(candidates: string[]): string | null {
  const valid: string[] = [];
  for (const candidate of candidates) {
    const normalized = normalizePlate(candidate.replace(/[^A-Za-z0-9 ]/g, " "));
    if (
      normalized &&
      PLATE_REGEX.test(normalized) &&
      /[A-Z]/.test(normalized) &&
      /[0-9]/.test(normalized) &&
      isLikelyIndonesianPlate(normalized)
    ) {
      valid.push(normalized);
    }
  }
  if (valid.length === 0) return null;
  const unique = Array.from(new Set(valid));
  // Utamakan format pelat Indonesia: 1–2 huruf, 1–4 angka, 1–3 huruf.
  const preferred = unique.find((p) => /^[A-Z]{1,2} [0-9]{1,4} [A-Z]{1,3}$/.test(p));
  return preferred ?? unique[0];
}

/**
 * Ekstrak nomor rangka (VIN 17 karakter) dan nomor polisi dari teks hasil OCR STNK.
 * Toleran terhadap spasi/tanda baca dan label STNK Indonesia (No. Rangka/NIK/NIB, No. Polisi).
 */
export function parseStnkText(rawText: string): { vin: string | null; plateNumber: string | null } {
  const text = String(rawText ?? "")
    .toUpperCase()
    .replace(/[–—−]/g, "-")
    .replace(/[|]/g, " ");
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  // Gerbang konteks: foto bukan STNK → teks OCR tidak memuat label dokumen → jangan isi apa pun.
  if (!looksLikeStnkDocument(text)) {
    return { vin: null, plateNumber: null };
  }

  const vinCandidates: string[] = [];

  // 1) Cari di sekitar label nomor rangka / NIK / NIB / chassis.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/RANGKA|CHASSIS|NO\.?\s*NIK\b|NO\.?\s*NIB\b|\bNIK\b|\bNIB\b/.test(line)) {
      const afterLabel = line.replace(/^.*?(RANGKA(?:\s*\/\s*NIK)?(?:\s*\/\s*NIB)?|CHASSIS|NIK|NIB)\s*[:.\-]?\s*/, "");
      for (const source of [afterLabel, line, lines[i + 1] ?? ""]) {
        const compact = cleanAlnum(source);
        if (compact.length >= 17 && compact.length <= 40) {
          for (let start = 0; start <= compact.length - 17; start++) {
            vinCandidates.push(compact.slice(start, start + 17));
          }
        }
      }
    }
  }

  // 2) Scan umum: 17 karakter alfanumerik berurutan, atau deretan karakter yang dipisah spasi.
  for (const line of lines) {
    const contiguous = cleanAlnum(line);
    if (contiguous.length === 17) vinCandidates.push(contiguous);
    if (contiguous.length > 17 && contiguous.length <= 32) {
      for (let start = 0; start <= contiguous.length - 17; start++) {
        vinCandidates.push(contiguous.slice(start, start + 17));
      }
    }
    for (const token of line.split(" ")) {
      const compact = cleanAlnum(token);
      if (compact.length === 17) vinCandidates.push(compact);
    }
  }
  // Coba gabungkan deretan token VIN yang terpisah spasi pada satu baris (mis. "1HD 1KBM 13P B612345").
  for (const line of lines) {
    const compact = cleanAlnum(line);
    if (compact.length === 17) vinCandidates.push(compact);
  }

  let vin = pickBestVin(vinCandidates);
  if (!vin) {
    // Fallback: cari substring 17 karakter dari seluruh teks tanpa spasi (hanya jika ada pola 1HD).
    const allCompact = cleanAlnum(text);
    let index = allCompact.indexOf("1HD");
    while (index >= 0) {
      if (index + 17 <= allCompact.length) {
        const candidate = allCompact.slice(index, index + 17);
        if (isCatalogHarleyVin(candidate)) {
          vin = candidate;
          break;
        }
      }
      index = allCompact.indexOf("1HD", index + 1);
    }
  }

  const plateCandidates: string[] = [];

  // 1) Cari di sekitar label nomor polisi / nopol / plat.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/NO\.?\s*POL(?:ISI)?\b|\bNOPOL\b|\bPLAT\b|REGISTRASI/.test(line)) {
      const afterLabel = line.replace(/^.*?(NO\.?\s*POL(?:ISI)?|NOPOL|PLAT|REGISTRASI)\s*[:.\-]?\s*/, "");
      for (const source of [afterLabel, line, lines[i + 1] ?? ""]) {
        const match = source.match(/(?:^|[^A-Z0-9])([A-Z]{1,2})\s*[- ]?\s*([0-9]{1,4})\s*[- ]?\s*([A-Z]{1,3})(?![A-Z0-9])/);
        if (match) plateCandidates.push(`${match[1]} ${match[2]} ${match[3]}`);
      }
    }
  }

  // Parser tidak lagi memindai pola pelat di sembarang baris: hanya hasil di sekitar label
  // nomor polisi yang dipercaya, agar teks acak hasil OCR gambar non-STNK tidak terisi sebagai plat.

  // Aplikasi hanya melayani Harley-Davidson: tanpa VIN katalog yang valid, jangan isi apa pun.
  if (!vin) return { vin: null, plateNumber: null };
  const plateNumber = pickBestPlate(plateCandidates);
  return { vin: normalizeVin(vin), plateNumber };
}

/** Perbesar, ubah ke grayscale, dan tingkatkan kontras gambar STNK sebelum OCR. */
export async function preprocessStnkImage(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxSide = 2200;
  const scale = Math.min(3, Math.max(1, maxSide / Math.max(bitmap.width, bitmap.height)));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas tidak tersedia untuk memproses gambar.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const contrast = 1.45;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const adjusted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.92);
}

/**
 * Jalankan OCR STNK di browser (Tesseract.js, tanpa mengunggah foto ke server).
 * Model bahasa Inggris diunduh dari CDN saat pertama kali dipakai.
 */
export async function extractStnkFromImage(
  file: Blob,
  onProgress?: (progress: number, status: string) => void,
): Promise<StnkExtractedData> {
  onProgress?.(2, "Menyiapkan gambar STNK…");
  const image = await preprocessStnkImage(file);
  onProgress?.(8, "Memuat mesin OCR…");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (message) => {
      if (message.status === "recognizing text") {
        onProgress?.(Math.round(10 + (message.progress ?? 0) * 85), "Membaca teks STNK…");
      } else if (message.status) {
        onProgress?.(12, "Menyiapkan OCR…");
      }
    },
  });
  try {
    onProgress?.(15, "Membaca teks STNK…");
    const result = await worker.recognize(image);
    onProgress?.(98, "Mengidentifikasi VIN & nomor polisi…");
    const rawText = result.data.text ?? "";
    const confidence = typeof result.data.confidence === "number" ? result.data.confidence : undefined;
    // OCR dengan keyakinan rendah (foto buram/bukan dokumen) tidak dipakai untuk mengisi formulir.
    const parsed = confidence !== undefined && confidence < MIN_OCR_CONFIDENCE
      ? { vin: null, plateNumber: null }
      : parseStnkText(rawText);
    onProgress?.(100, "Selesai.");
    return { ...parsed, rawText, confidence };
  } finally {
    await worker.terminate();
  }
}
