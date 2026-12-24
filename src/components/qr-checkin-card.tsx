"use client";

import { useEffect, useState } from "react";
import { Download, QrCode, ShieldCheck } from "lucide-react";
import { buildCheckinPayload, formatDateLong, getTimeZoneLabel } from "@/lib/constants";

interface QrCheckinCardProps {
  booking: {
    code: string;
    checkinToken: string | null;
    date: string;
    timeSlot: string;
    dealer: { shortName?: string; name: string; timezone?: string };
  };
  compact?: boolean;
}

/**
 * Kartu QR check-in kedatangan rider (bukan QR pembayaran).
 * Ditampilkan saat booking berstatus CONFIRMED; di-scan Admin Dealer untuk memulai pengerjaan.
 */
export function QrCheckinCard({ booking, compact = false }: QrCheckinCardProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [error, setError] = useState("");

  const payload = booking.checkinToken ? buildCheckinPayload(booking.code, booking.checkinToken) : "";

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setDataUrl("");
      return;
    }
    setError("");
    import("qrcode")
      .then((mod) =>
        mod.toDataURL(payload, {
          width: 360,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#111111", light: "#ffffff" },
        }),
      )
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError("QR check-in gagal dibuat. Tunjukkan kode booking ke Admin Dealer.");
      });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  if (!booking.checkinToken) return null;

  const downloadName = `qr-checkin-${booking.code}.png`;

  return (
    <section
      className="overflow-hidden border border-line bg-surface"
      style={{ borderRadius: "var(--radius-panel)" }}
      aria-labelledby="qr-checkin-heading"
    >
      <div className="h-[3px] bg-accent" aria-hidden="true" />
      <div className={`p-[var(--space-m)] ${compact ? "" : "sm:p-[var(--space-l)]"}`}>
        <div className="flex items-start justify-between gap-[var(--space-s)]">
          <div>
            <p className="eyebrow eyebrow-plain">QRIS Check-in</p>
            <h2 id="qr-checkin-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
              Tunjukkan QR ini di dealer
            </h2>
          </div>
          <QrCode size={24} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
        </div>

        <div className="mt-[var(--space-m)] flex flex-col items-center gap-[var(--space-s)] sm:flex-row sm:items-start">
          <div className="shrink-0 border border-line bg-white p-2.5" style={{ borderRadius: "var(--radius-control)" }}>
            {error ? (
              <p className="flex min-h-[180px] w-[210px] items-center justify-center p-3 text-center text-[length:var(--step--1)] text-[color:var(--danger-text)]" role="alert">
                {error}
              </p>
            ) : dataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dataUrl} alt={`QR check-in booking ${booking.code}`} width={210} height={210} className="h-[210px] w-[210px]" />
            ) : (
              <div className="skeleton h-[210px] w-[210px]" role="status" aria-label="Membuat QR check-in" />
            )}
          </div>

          <div className="min-w-0 flex-1 text-[length:var(--step--1)]">
            <p className="font-mono text-[length:var(--step--1)] font-semibold tracking-[0.04em] text-ink">{booking.code}</p>
            <p className="mt-1 font-semibold text-ink">{booking.dealer.shortName || booking.dealer.name}</p>
            <p className="mt-0.5 text-ink-2">{formatDateLong(booking.date)} · {booking.timeSlot} {getTimeZoneLabel(booking.dealer.timezone)}</p>
            <p className="mt-3 leading-relaxed text-ink-2">
              Tunjukkan QR ini ke <strong className="font-semibold text-ink">Admin Dealer</strong> saat Anda tiba. Admin akan memindainya
              untuk memverifikasi kedatangan dan langsung memulai pengerjaan servis.
            </p>
            <p className="mt-2 text-[length:var(--step--2)] leading-snug text-ink-3">
              Jam mengikuti zona waktu dealer. QR ini hanya untuk verifikasi kedatangan, bukan pembayaran.
            </p>
            {dataUrl && (
              <a href={dataUrl} download={downloadName} className="btn btn-secondary btn-sm mt-[var(--space-s)]">
                <Download size={14} aria-hidden="true" /> Unduh QR
              </a>
            )}
          </div>
        </div>

        <p className="mt-[var(--space-m)] flex items-start gap-1.5 border-t border-line pt-[var(--space-s)] text-[length:var(--step--2)] leading-snug text-ink-3">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          Jika QR tidak dapat dipindai, sebutkan kode booking <span className="font-mono font-semibold text-ink-2">{booking.code}</span> kepada Admin Dealer.
        </p>
      </div>
    </section>
  );
}
