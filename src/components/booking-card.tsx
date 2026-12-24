import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, ReceiptText, XCircle } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { formatDateShort, formatRupiah, getServiceEndTime, getTimeZoneLabel, STATUS_HINTS, STATUS_LABELS } from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

const PROGRESS_STEPS = ["CONFIRMED", "IN_PROGRESS", "COMPLETED"];

export function BookingCard({ booking }: { booking: BookingApiItem }) {
  const cancelled = booking.status === "CANCELLED";
  const completed = booking.status === "COMPLETED";
  const stepIndex = Math.max(0, PROGRESS_STEPS.indexOf(booking.status));
  const percent = Math.round(((stepIndex + 1) / PROGRESS_STEPS.length) * 100);

  return (
    <article className="card flex h-full flex-col p-[var(--space-m)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
        <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
        <StatusBadge status={booking.status} />
      </div>

      <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-3)] font-extrabold uppercase leading-[0.95]">{booking.service.name}</h3>
      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
        {booking.motorcycle.model} {booking.motorcycle.year}
        {booking.motorcycle.plateNumber ? ` · ${booking.motorcycle.plateNumber}` : ""}
      </p>

      <dl className="mt-[var(--space-s)] grid gap-[var(--space-2xs)] text-[length:var(--step--1)]">
        <div className="flex items-start gap-[var(--space-2xs)]">
          <CalendarDays size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Jadwal</dt>
          <dd className="font-medium text-ink">{formatDateShort(booking.date)} · {booking.timeSlot}–{getServiceEndTime(booking.timeSlot, booking.durationMinutes)} {getTimeZoneLabel(booking.dealer.timezone)}</dd>
        </div>
        <div className="flex items-start gap-[var(--space-2xs)]">
          <MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Dealer</dt>
          <dd className="text-ink-2">{booking.dealer.shortName} <span className="text-ink-3">· {booking.dealer.city}</span></dd>
        </div>
        <div className="flex items-start gap-[var(--space-2xs)]">
          <ReceiptText size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Estimasi harga paket</dt>
          <dd className="text-ink-2">Estimasi paket <span className="font-semibold text-ink">{formatRupiah(booking.estimatedTotal)}</span></dd>
        </div>
      </dl>

      {booking.status === "CONFIRMED" && (
        <div className="mt-[var(--space-s)] border-l-[3px] border-accent bg-base p-[var(--space-xs)] text-ink-2">
          <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.06em] text-ink">
            {booking.checkedInAt ? "Check-in terverifikasi · menunggu dimulai" : "Tunjukkan QR check-in di dealer"}
          </p>
          <p className="mt-1 text-[length:var(--step--1)] leading-snug">
            {booking.checkedInAt
              ? "Admin sudah memverifikasi QR Anda. Pengerjaan akan segera dimulai."
              : "Buka detail booking untuk menampilkan QR verifikasi kedatangan. Admin akan memindainya sebelum memulai pengerjaan."}
          </p>
        </div>
      )}

      {cancelled && (
        <div className="mt-[var(--space-s)] border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-xs)] text-[color:var(--danger-text)]">
          <p className="flex items-center gap-1.5 text-[length:var(--step--1)] font-bold uppercase tracking-[0.06em]">
            <XCircle size={15} aria-hidden="true" /> Booking dibatalkan
          </p>
          <p className="mt-1 text-[length:var(--step--1)] leading-snug">{booking.statusReason || "Dibatalkan oleh dealer."}</p>
        </div>
      )}

      <div className="mt-auto pt-[var(--space-m)]">
        {!cancelled && (
          <div className="mb-[var(--space-s)]">
            <div className="mb-[var(--space-2xs)] flex items-center justify-between gap-[var(--space-xs)] text-[length:var(--step--2)]">
              <span className="font-semibold uppercase tracking-[0.08em] text-ink-2">{STATUS_LABELS[booking.status]}</span>
              <span className="font-mono text-ink-3">Tahap {stepIndex + 1}/{PROGRESS_STEPS.length}</span>
            </div>
            <div className="progress-track" role="progressbar" aria-label="Tahap booking" aria-valuemin={1} aria-valuemax={PROGRESS_STEPS.length} aria-valuenow={stepIndex + 1} aria-valuetext={STATUS_LABELS[booking.status]}>
              <div className="progress-fill" style={{ width: `${percent}%`, background: completed ? "var(--success)" : undefined }} />
            </div>
            <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-snug text-ink-3">{STATUS_HINTS[booking.status]}</p>
          </div>
        )}
        <Link href={`/rider/booking/${booking.id}`} className={`btn btn-block ${cancelled || completed ? "btn-secondary" : "btn-primary"}`}>
          Lihat detail <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
