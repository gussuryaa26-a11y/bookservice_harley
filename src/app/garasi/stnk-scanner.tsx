"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { AlertCircle, Camera, CheckCircle2, ImageUp, Info, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { extractStnkFromImage, type StnkExtractedData } from "@/lib/stnk-ocr";

interface StnkScannerProps {
  onExtract: (data: { vin: string | null; plateNumber: string | null }) => void;
  disabled?: boolean;
}

interface ScanState {
  vin: string | null;
  plateNumber: string | null;
  confidence?: number;
}

const MAX_FILE_MB = 10;

export function StnkScanner({ onExtract, disabled = false }: StnkScannerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanState | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const runScan = async (selected: File) => {
    setBusy(true);
    setError("");
    setResult(null);
    setProgress(0);
    setStatus("Menyiapkan gambar STNK…");
    try {
      const extracted: StnkExtractedData = await extractStnkFromImage(selected, (value, message) => {
        setProgress(Math.max(0, Math.min(100, value)));
        setStatus(message);
      });
      if (!extracted.vin && !extracted.plateNumber) {
        setError(
          "VIN dan nomor polisi belum terbaca dari foto ini. Pastikan foto terang, tidak miring/blur, lalu coba lagi atau isi manual.",
        );
        return;
      }
      onExtract({ vin: extracted.vin, plateNumber: extracted.plateNumber });
      setResult({ vin: extracted.vin, plateNumber: extracted.plateNumber, confidence: extracted.confidence });
    } catch {
      setError(
        "Scan STNK gagal. Periksa koneksi internet (model OCR diunduh saat pertama kali dipakai) lalu coba lagi, atau isi data motor secara manual.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      setError("File harus berupa foto (JPG, PNG, atau WEBP).");
      return;
    }
    if (selected.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Ukuran foto maksimal ${MAX_FILE_MB} MB. Perkecil foto lalu coba lagi.`);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setError("");
    setResult(null);
    void runScan(selected);
  };

  return (
    <section className="border border-line bg-base p-[var(--space-s)]" aria-labelledby="stnk-scan-heading">
      <div className="flex items-start justify-between gap-[var(--space-s)]">
        <div>
          <p className="mono-label uppercase text-accent-text">Isi cepat dari STNK</p>
          <h3 id="stnk-scan-heading" className="mt-1 font-display text-[length:var(--step-1)] font-extrabold uppercase leading-none">
            Scan / foto STNK (OCR)
          </h3>
        </div>
        <Camera size={20} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
      </div>
      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
        Foto halaman STNK dengan jelas. Sistem membaca <strong className="font-semibold text-ink">nomor rangka (VIN)</strong> dan{" "}
        <strong className="font-semibold text-ink">nomor polisi</strong> lalu mengisinya otomatis. Anda tetap bisa mengoreksi manual.
      </p>

      <input
        ref={inputRef}
        id="stnk-photo"
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleFileChange}
        disabled={busy || disabled}
        aria-describedby="stnk-photo-hint"
      />
      <div className="mt-[var(--space-s)] flex flex-wrap gap-[var(--space-2xs)]">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="btn btn-secondary btn-sm"
          disabled={busy || disabled}
          aria-busy={busy}
        >
          {busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <ImageUp size={15} aria-hidden="true" />}
          {busy ? "Memindai STNK…" : file ? "Ganti foto STNK" : "Pilih / ambil foto STNK"}
        </button>
        {file && !busy && (
          <button type="button" onClick={() => void runScan(file)} className="btn btn-ghost btn-sm" disabled={disabled}>
            <RefreshCw size={14} aria-hidden="true" /> Ulangi scan
          </button>
        )}
      </div>
      <p id="stnk-photo-hint" className="mt-[var(--space-2xs)] text-[length:var(--step--2)] leading-snug text-ink-3">
        Format JPG/PNG/WEBP, maksimal {MAX_FILE_MB} MB. Di ponsel Anda dapat langsung mengambil foto atau memilih dari galeri.
      </p>

      {busy && (
        <div className="mt-[var(--space-s)]" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-[var(--space-2xs)] text-[length:var(--step--2)] text-ink-2">
            <span>{status || "Memproses…"}</span>
            <span className="font-mono">{progress}%</span>
          </div>
          <div className="progress-track mt-[var(--space-2xs)]" role="progressbar" aria-label="Kemajuan scan STNK" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {previewUrl && (
        <div className="mt-[var(--space-s)] overflow-hidden border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Pratinjau foto STNK yang dipilih" className="max-h-[180px] w-full object-contain" />
        </div>
      )}

      {error && (
        <p className="mt-[var(--space-s)] field-error" role="alert">
          <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}

      {result && !busy && (
        <div className="mt-[var(--space-s)] border-l-[3px] border-[color:var(--success)] bg-[color:var(--success-bg)] p-[var(--space-s)] text-[color:var(--success)]" role="status">
          <p className="flex items-start gap-1.5 text-[length:var(--step--1)] font-semibold">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            Data STNK berhasil dibaca dan diisikan ke formulir.
          </p>
          <dl className="mt-[var(--space-2xs)] grid gap-1 text-[length:var(--step--1)] text-ink-2">
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink">VIN:</dt>
              <dd className="break-all font-mono">{result.vin ?? "Tidak terbaca — isi manual"}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink">Nomor polisi:</dt>
              <dd className="font-mono">{result.plateNumber ?? "Tidak terbaca — isi manual"}</dd>
            </div>
          </dl>
          <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] leading-snug text-ink-2">
            Periksa kembali hasil di kolom VIN dan nomor polisi sebelum menyimpan. Model motor akan diidentifikasi otomatis dari VIN.
          </p>
        </div>
      )}

      <p className="mt-[var(--space-s)] flex items-start gap-1.5 border-t border-line pt-[var(--space-xs)] text-[length:var(--step--2)] leading-snug text-ink-3">
        <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          Foto diproses langsung di browser (tidak diunggah ke server). Model bahasa OCR diunduh sekali saat pemindaian pertama.{" "}
          <span className="inline-flex items-center gap-1"><Info size={12} aria-hidden="true" /> Jika OCR gagal, isi VIN/plat secara manual tetap tersedia.</span>
        </span>
      </p>
    </section>
  );
}
