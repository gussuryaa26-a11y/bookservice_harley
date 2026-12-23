import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, ReceiptText } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import {
  ACTIVE_BAY_STATUSES,
  formatDateShort,
  formatRupiah,
  STATUS_HINTS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

export function pendingEstimateTotal(booking: BookingApiItem): number {
  if (booking.workOrder?.additionalEstimateStatus !== "PENDING") return 0;
  return booking.workOrder.estimateItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
}

export function BookingCard({ booking }: { booking: BookingApiItem }) {
  const active = booking.status !== "COMPLETED";
  const stageIndex = STATUS_ORDER.indexOf(booking.status as (typeof STATUS_ORDER)[number]);
  const percent = Math.round(((stageIndex + 1) / STATUS_ORDER.length) * 100);
  const pendingTotal = pendingEstimateTotal(booking);
  const isWaitingApproval = booking.status === "WAITING_APPROVAL";
  const isPendingStock = booking.status === "PENDING_STOCK_CHECK";

  return (
    <article className={`card flex h-full flex-col p-[var(--space-m)] ${active ? "" : "bg-surface"}`}>
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
        <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
        <StatusBadge status={booking.status} />
      </div>

      <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-3)] font-extrabold uppercase leading-[0.95]">
        {booking.service.name}
      </h3>
      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
        {booking.motorcycle.model} {booking.motorcycle.year}
        {booking.motorcycle.plateNumber ? ` · ${booking.motorcycle.plateNumber}` : ""}
      </p>

      <dl className="mt-[var(--space-s)] grid gap-[var(--space-2xs)] text-[length:var(--step--1)]">
        <div className="flex items-start gap-[var(--space-2xs)]">
          <CalendarDays size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Jadwal</dt>
          <dd className="font-medium text-ink">
            {formatDateShort(booking.date)} · {booking.timeSlot} WIB
          </dd>
        </div>
        <div className="flex items-start gap-[var(--space-2xs)]">
          <MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Dealer</dt>
          <dd className="text-ink-2">
            {booking.dealer.shortName} <span className="text-ink-3">· {booking.dealer.city}</span>
          </dd>
        </div>
        <div className="flex items-start gap-[var(--space-2xs)]">
          <ReceiptText size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
          <dt className="sr-only">Estimasi biaya</dt>
          <dd className="text-ink-2">
            Estimasi awal <span className="font-semibold text-ink">{formatRupiah(booking.estimatedTotal)}</span>
          </dd>
        </div>
      </dl>

      {isWaitingApproval && (
        <div className="mt-[var(--space-s)] border-l-[3px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-xs)] text-[color:var(--warning-text)]">
          <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.06em]">Butuh keputusan Anda</p>
          <p className="mt-1 text-[length:var(--step--1)] leading-snug">
            Ada temuan tambahan senilai <strong>{formatRupiah(pendingTotal)}</strong>. Tinjau rinciannya agar pengerjaan bisa lanjut.
          </p>
        </div>
      )}

      {isPendingStock && (
        <div className="mt-[var(--space-s)] border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-[var(--space-xs)] text-[color:var(--warning-text)]">
          <p className="text-[length:var(--step--1)] leading-snug">
            {booking.partsStatus === "transfer_needed" && (
              <>
                Part perlu <strong>transfer antar-cabang</strong>
                {booking.leadTimeDays ? ` (± ${booking.leadTimeDays} hari)` : ""}. Jadwal ditahan sampai stok tiba.
              </>
            )}
            {booking.partsStatus === "backorder" && (
              <>
                Part sedang <strong>inden</strong> dengan estimasi {booking.leadTimeDays ?? 14} hari. Jadwal belum disahkan.
              </>
            )}
            {!booking.partsStatus && "Jadwal menunggu verifikasi stok part."}
          </p>
        </div>
      )}

      <div className="mt-auto pt-[var(--space-m)]">
        {active && (
          <div className="mb-[var(--space-s)]">
            <div className="mb-[var(--space-2xs)] flex items-center justify-between gap-[var(--space-xs)] text-[length:var(--step--2)]">
              <span className="font-semibold uppercase tracking-[0.08em] text-ink-2">{STATUS_LABELS[booking.status]}</span>
              <span className="font-mono text-ink-3">
                Tahap {stageIndex + 1}/{STATUS_ORDER.length}
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Tahap work order"
              aria-valuemin={1}
              aria-valuemax={STATUS_ORDER.length}
              aria-valuenow={stageIndex + 1}
              aria-valuetext={STATUS_LABELS[booking.status]}
            >
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-snug text-ink-3">{STATUS_HINTS[booking.status]}</p>
          </div>
        )}
        <Link href={`/rider/booking/${booking.id}`} className={`btn btn-block ${active ? "btn-primary" : "btn-secondary"}`}>
          {isWaitingApproval ? "Tinjau & setujui" : active ? "Lacak servis" : "Lihat riwayat"}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export function countActive(bookings: BookingApiItem[]): number {
  return bookings.filter((b) => b.status !== "COMPLETED").length;
}

export function isBayActive(status: string): boolean {
  return ACTIVE_BAY_STATUSES.includes(status);
}
