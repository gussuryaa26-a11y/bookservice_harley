/**
 * Uji unit parser OCR STNK (tanpa browser / tanpa internet).
 * Memastikan hanya teks dokumen STNK yang valid yang menghasilkan VIN/nomor polisi,
 * dan teks acak hasil OCR gambar non-STNK tidak lagi mengisi data.
 *
 * Jalankan: npx tsx scripts/stnk-parse-test.mjs
 */
import { parseStnkText } from "../src/lib/stnk-ocr.ts";

const cases = [
  {
    name: "STNK valid dengan label lengkap",
    text: [
      "SURAT TANDA NOMOR KENDARAAN BERMOTOR",
      "NO. RANGKA/NIK/NIB : 1HD1KEM14NB623456",
      "NO. POLISI : B 4321 RG",
      "MERK : HARLEY-DAVIDSON",
      "MODEL : ROAD GLIDE SPECIAL",
      "TAHUN PEMBUATAN : 2022",
    ].join("\n"),
    expect: { vin: "1HD1KEM14NB623456", plateNumber: "B 4321 RG" },
  },
  {
    name: "Teks acak tanpa penanda dokumen STNK (VIN & plat bergaya valid)",
    text: [
      "PEMANDANGAN GUNUNG DAN DANAU",
      "1HD1KBM13PB612345",
      "B 1234 HD",
      "KODE 77",
    ].join("\n"),
    expect: { vin: null, plateNumber: null },
  },
  {
    name: "Teks dengan kata STNK/MODEL/TAHUN tetapi tanpa label RANGKA/POLISI",
    text: [
      "PROMO STNK MOTOR MODEL TERBARU TAHUN 2024",
      "1HD1KBM13PB612345",
      "B 1234 HD",
    ].join("\n"),
    expect: { vin: null, plateNumber: null },
  },
  {
    name: "Label STNK lengkap tetapi VIN di luar katalog Harley-Davidson",
    text: [
      "STNK KENDARAAN BERMOTOR",
      "NO. RANGKA/NIK/NIB : 1HD1XXX99AB000001",
      "NO. POLISI : B 1234 HD",
      "MERK : HONDA",
    ].join("\n"),
    expect: { vin: null, plateNumber: null },
  },
  {
    name: "Bukan STNK: label MODEL/TAHUN/WARNA + pola 17 karakter acak",
    text: [
      "KATALOG PRODUK MODEL TERBARU TAHUN 2024 WARNA HITAM",
      "KODE PRODUK 1HD1KBM13PB612345",
      "UKURAN B 1234 HD",
    ].join("\n"),
    expect: { vin: null, plateNumber: null },
  },
  {
    name: "STNK valid: plat hanya dipercaya dari baris berlabel nomor polisi",
    text: [
      "STNK KENDARAAN BERMOTOR",
      "NO. RANGKA/NIK/NIB : 1HD1KEM14NB623456",
      "MERK : HARLEY-DAVIDSON",
      "CATATAN B 4321 RG",
    ].join("\n"),
    expect: { vin: "1HD1KEM14NB623456", plateNumber: null },
  },
];

let failed = 0;
for (const testCase of cases) {
  const result = parseStnkText(testCase.text);
  const ok = result.vin === testCase.expect.vin && result.plateNumber === testCase.expect.plateNumber;
  if (ok) {
    console.log(`  PASS  ${testCase.name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${testCase.name}\n        diharapkan ${JSON.stringify(testCase.expect)}, dapat ${JSON.stringify(result)}`);
  }
}
console.log(`\n${cases.length - failed} lulus, ${failed} gagal.`);
if (failed > 0) process.exitCode = 1;
