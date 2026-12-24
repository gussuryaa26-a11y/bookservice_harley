"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Camera, ImageUp, LoaderCircle, QrCode, Square, X } from "lucide-react";
import { useToast } from "@/components/providers";
import { SHOP_INFO } from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

interface AdminScanQrProps {
  dealerId: string;
  variant?: "primary" | "secondary";
  className?: string;
  /** Bila diisi (mis. dari halaman detail booking), refresh di tempat tanpa redirect. */
  onCheckedIn?: (booking: BookingApiItem) => void;
}

interface Html5QrcodeInstance {
  start: (
    camera: { facingMode: string } | string,
    config: { fps: number; qrbox: { width: number; height: number } },
    onSuccess: (decodedText: string) => void,
    onError?: (message: string) => void,
  ) => Promise<void>;
  stop: () => Promise<void>;
  clear: () => void;
  scanFile: (file: File, showImage?: boolean) => Promise<string>;
}

/**
 * Tombol + modal scan QR check-in untuk Admin Dealer.
 * Mendukung kamera, unggah foto QR, dan fallback kode booking manual.
 * QR valid mengisi checkedInAt (status tetap CONFIRMED), lalu admin klik "Mulai dikerjakan" manual.
 */
export function AdminScanQr({ dealerId, variant = "primary", className = "", onCheckedIn }: AdminScanQrProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [redirectId, setRedirectId] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const busyRef = useRef(false);

  const stopScanner = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    setScanning(false);
    if (!scanner) return;
    try {
      await scanner.stop();
    } catch {
      /* kamera mungkin sudah berhenti */
    }
    try {
      scanner.clear();
    } catch {
      /* abaikan */
    }
  };

  useEffect(() => {
    return () => {
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        void scanner.stop().catch(() => undefined);
        try {
          scanner.clear();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  const closeModal = () => {
    void stopScanner();
    setOpen(false);
    setError("");
    setRedirectId(null);
    setManualCode("");
  };

  const submitCheckin = async (body: { qr?: string; code?: string }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setRedirectId(null);
    await stopScanner();
    try {
      const res = await fetch("/api/admin/check-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-pin": SHOP_INFO.adminPinDemo,
          "x-dealer-id": dealerId,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.booking) {
        setError(data.error || "Check-in gagal diproses. Coba lagi.");
        if (data.bookingId) setRedirectId(data.bookingId);
        return;
      }
      const checkedBooking = data.booking as BookingApiItem;
      toast("QR check-in terverifikasi. Klik Mulai dikerjakan untuk memulai pengerjaan.", "success");
      setOpen(false);
      if (onCheckedIn) onCheckedIn(checkedBooking);
      else router.push(`/admin/order/${checkedBooking.id}`);
    } catch {
      setError("Server tidak dapat dihubungi. Check-in belum tersimpan — silakan coba lagi.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const startCamera = async () => {
    setError("");
    setRedirectId(null);
    await stopScanner();
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("hd-admin-qr-reader") as unknown as Html5QrcodeInstance;
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void submitCheckin({ qr: decodedText });
        },
        () => {
          /* frame belum berisi QR */
        },
      );
    } catch {
      scannerRef.current = null;
      setScanning(false);
      setError("Kamera tidak dapat diakses. Izinkan kamera di browser, atau gunakan unggah foto QR / kode booking manual.");
    }
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    setError("");
    setRedirectId(null);
    await stopScanner();
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("hd-admin-qr-reader") as unknown as Html5QrcodeInstance;
      const text = await scanner.scanFile(file, false);
      try {
        scanner.clear();
      } catch {
        /* ignore */
      }
      if (!text) {
        setError("QR tidak terbaca dari foto tersebut. Coba foto yang lebih jelas atau masukkan kode booking manual.");
        return;
      }
      await submitCheckin({ qr: text });
    } catch {
      setError("QR tidak terbaca dari file tersebut. Gunakan foto QR yang jelas atau masukkan kode booking manual.");
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`btn ${variant === "secondary" ? "btn-secondary" : "btn-primary"} btn-sm ${className}`}
      >
        <QrCode size={15} aria-hidden="true" /> Scan QR Check-in
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-qr-title"
        >
          <div
            className="my-auto w-full max-w-[540px] overflow-hidden border border-line bg-surface text-ink shadow-[var(--shadow-far)]"
            style={{ borderRadius: "var(--radius-panel)" }}
          >
            <div className="flex items-start justify-between gap-[var(--space-s)] border-b border-line px-[var(--space-m)] py-[var(--space-s)]">
              <div>
                <p className="mono-label uppercase text-accent-text">Check-in kedatangan rider</p>
                <h2 id="scan-qr-title" className="mt-1 font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
                  Scan QR Check-in
                </h2>
              </div>
              <button type="button" onClick={closeModal} className="icon-btn h-10 w-10 shrink-0" aria-label="Tutup modal scan QR">
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-[var(--space-m)] p-[var(--space-m)]">
              <p className="text-[length:var(--step--1)] leading-relaxed text-ink-2">
                Pindai QRIS Check-in milik rider untuk memverifikasi kedatangan. Setelah QR valid, buka detail booking lalu klik{" "}
                <strong className="font-semibold text-ink">Mulai dikerjakan</strong> secara manual.
              </p>

              <div className="flex flex-col gap-[var(--space-xs)]">
                <div
                  id="hd-admin-qr-reader"
                  className={`mx-auto w-full max-w-[340px] overflow-hidden border border-line bg-black/90 ${scanning ? "min-h-[260px]" : "h-0 border-0"}`}
                  style={{ borderRadius: "var(--radius-control)" }}
                />
                {!scanning ? (
                  <button type="button" onClick={() => void startCamera()} className="btn btn-primary btn-block" disabled={busy}>
                    {busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Camera size={17} aria-hidden="true" />}
                    {busy ? "Memproses check-in…" : "Aktifkan Kamera & Scan QR"}
                  </button>
                ) : (
                  <button type="button" onClick={() => void stopScanner()} className="btn btn-secondary btn-block">
                    <Square size={15} aria-hidden="true" /> Hentikan Kamera
                  </button>
                )}
              </div>

              <div className="flex items-center gap-[var(--space-xs)]">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                <span className="mono-label uppercase">atau</span>
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>

              <label className="btn btn-secondary btn-block cursor-pointer">
                <ImageUp size={17} aria-hidden="true" /> Unggah Foto QR
                <input type="file" accept="image/*" className="sr-only" onChange={(event) => void handleFile(event)} disabled={busy} />
              </label>

              <div className="field">
                <label htmlFor="checkin-manual-code">Kode booking (fallback manual)</label>
                <div className="flex flex-col gap-[var(--space-2xs)] sm:flex-row">
                  <input
                    id="checkin-manual-code"
                    type="text"
                    className="input font-mono uppercase sm:flex-1"
                    placeholder="HD-2612-0001"
                    value={manualCode}
                    onChange={(event) => {
                      setManualCode(event.target.value.toUpperCase());
                      if (error) setError("");
                    }}
                    disabled={busy}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && manualCode.trim()) {
                        event.preventDefault();
                        void submitCheckin({ code: manualCode.trim() });
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void submitCheckin({ code: manualCode.trim() })}
                    className="btn btn-primary sm:w-auto"
                    disabled={busy || !manualCode.trim()}
                    aria-busy={busy}
                  >
                    {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <QrCode size={16} aria-hidden="true" />}
                    Check-in
                  </button>
                </div>
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[length:var(--step--1)] text-[color:var(--danger-text)]">
                  <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p>{error}</p>
                    {redirectId && (
                      <Link href={`/admin/order/${redirectId}`} className="mt-1 inline-flex font-semibold underline decoration-1 underline-offset-4">
                        Buka detail booking
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
