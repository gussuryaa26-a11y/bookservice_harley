"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { QrCheckinCard } from "@/components/qr-checkin-card";
import { StatusBadge } from "@/components/status-badge";
import { useToast } from "@/components/providers";
import { formatDateLong, formatDateTime, formatRupiah, getServiceEndTime, getTimeZoneLabel, isRiderBookingActive, STATUS_HINTS, STATUS_LABELS } from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

const STEPS = [
  { status: "CONFIRMED", label: "Terkonfirmasi" },
  { status: "IN_PROGRESS", label: "Sedang dikerjakan" },
  { status: "COMPLETED", label: "Selesai" },
];

function DetailContent() {
  const params = useParams<{ id: string }>();
  const { toast } = useToast();
  const [booking, setBooking] = useState<BookingApiItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else {
        setLoading(true);
        setError("");
        setNotFound(false);
      }
      try {
        const res = await fetch(`/api/bookings/${params.id}`, { cache: "no-store" });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) throw new Error("gagal");
        const json = (await res.json()) as { booking: BookingApiItem };
        setBooking(json.booking);
        setLastUpdated(new Date());
      } catch {
        if (silent) toast("Gagal memperbarui status terbaru. Data yang tampil mungkin belum terkini.", "error");
        else setError("Detail booking belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [params.id, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!booking || !isRiderBookingActive(booking.status, booking.date)) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [booking, load]);

  const submitCancel = async () => {
    if (!booking || cancelBusy) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED", reason: cancelReason.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCancelError(data.error || "Booking belum berhasil dibatalkan. Coba lagi.");
        return;
      }
      cancelDialogRef.current?.close();
      setCancelReason("");
      toast("Booking berhasil dibatalkan. Slot dikembalikan ke dealer.", "success");
      await load(true);
    } catch {
      setCancelError("Server tidak dapat dihubungi. Booking belum dibatalkan — silakan coba lagi.");
    } finally {
      setCancelBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat detail booking">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton mt-[var(--space-m)] h-10 w-[68%] max-w-[540px]" />
        <div className="mt-[var(--space-l)] grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="flex flex-col gap-[var(--space-m)] lg:col-span-8"><div className="skeleton h-[100px] w-full" /><div className="skeleton h-[320px] w-full" /></div>
          <div className="lg:col-span-4"><div className="skeleton h-[400px] w-full" /></div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center">
          <h1 className="display-md">Booking tidak ditemukan</h1>
          <p className="lead mt-[var(--space-s)]">Tautan mungkin salah atau booking ini tidak tersedia untuk akun Anda.</p>
          <Link href="/rider/booking" className="btn btn-primary mt-[var(--space-m)]"><ArrowLeft size={17} aria-hidden="true" /> Kembali ke Booking Saya</Link>
        </div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div role="alert" className="card mx-auto max-w-[620px] border-[color:var(--danger)] p-[var(--space-l)]">
          <div className="flex items-start gap-[var(--space-xs)]">
            <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
            <div>
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Booking gagal dimuat</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
            <button type="button" onClick={() => void load()} className="btn btn-primary"><RefreshCw size={16} aria-hidden="true" /> Coba lagi</button>
            <Link href="/rider/booking" className="btn btn-secondary">Semua booking</Link>
          </div>
        </div>
      </div>
    );
  }

  const current = booking.status;
  const isConfirmed = current === "CONFIRMED";
  const isCancelled = current === "CANCELLED";
  const isCompleted = current === "COMPLETED";
  const isInProgress = current === "IN_PROGRESS";
  const currentStep = Math.max(0, STEPS.findIndex((s) => s.status === current));
  const autoRefresh = isRiderBookingActive(current, booking.date);
  const zoneLabel = getTimeZoneLabel(booking.dealer.timezone);
  const cancelledAt = booking.cancelledAt ? formatDateTime(booking.cancelledAt, true, booking.dealer.timezone) : null;
  const completedAt = booking.completedAt ? formatDateTime(booking.completedAt, true, booking.dealer.timezone) : null;
  const startedAt = booking.startedAt ? formatDateTime(booking.startedAt, true, booking.dealer.timezone) : null;
  const confirmedAt = booking.confirmedAt ? formatDateTime(booking.confirmedAt, true, booking.dealer.timezone) : null;
  const checkedInAt = booking.checkedInAt ? formatDateTime(booking.checkedInAt, true, booking.dealer.timezone) : null;

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-xs)]">
            <Link href="/rider/booking" className="link-arrow"><ArrowLeft size={16} aria-hidden="true" /> Booking Saya</Link>
            <div className="flex items-center gap-[var(--space-xs)]">
              {autoRefresh && (
                <span className="hidden items-center gap-1.5 text-[length:var(--step--2)] text-ink-3 sm:inline-flex" role="status">
                  <span className={`h-2 w-2 rounded-full ${refreshing ? "animate-pulse bg-accent" : "bg-[color:var(--success)]"}`} aria-hidden="true" />
                  {refreshing ? "Memperbarui…" : "Status diperbarui otomatis"}
                </span>
              )}
              <button type="button" onClick={() => void load(true)} className="btn btn-ghost btn-sm" disabled={refreshing} aria-busy={refreshing}>
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> Muat ulang
              </button>
            </div>
          </div>
          <div className="mt-[var(--space-m)]">
            <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
              <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
              <StatusBadge status={current} />
            </div>
            <h1 className="display-xl mt-[var(--space-s)]">{booking.service.name}</h1>
            <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-xs)] gap-y-1 text-[length:var(--step-0)] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><CalendarDays size={17} className="text-ink-3" aria-hidden="true" /> {formatDateLong(booking.date)} · {booking.timeSlot}–{getServiceEndTime(booking.timeSlot, booking.durationMinutes)} {zoneLabel}</span>
              <span className="inline-flex items-center gap-1.5"><MapPin size={17} className="text-ink-3" aria-hidden="true" /> {booking.dealer.name}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="flex flex-col gap-[var(--space-l)] lg:col-span-8">
            <section
              className={`border-l-[4px] p-[var(--space-m)] ${
                isCancelled
                  ? "border-[color:var(--danger)] bg-[color:var(--danger-bg)] text-[color:var(--danger-text)]"
                  : isCompleted
                    ? "border-[color:var(--success)] bg-[color:var(--success-bg)] text-[color:var(--success)]"
                    : isInProgress
                      ? "border-accent bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                      : "border-accent bg-surface text-ink"
              }`}
              aria-live="polite"
            >
              <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.12em] opacity-80">Status saat ini</p>
              <h2 className="mt-[var(--space-2xs)] font-display text-[length:var(--step-4)] font-extrabold uppercase leading-none">{STATUS_LABELS[current]}</h2>
              <p className="mt-[var(--space-xs)] max-w-[64ch] text-[length:var(--step-0)] leading-relaxed">
                {isCancelled
                  ? `Booking dibatalkan${cancelledAt ? ` pada ${cancelledAt}` : ""}. Alasan: ${booking.statusReason || "tidak disebutkan."}`
                  : isInProgress
                    ? `Motor Anda sedang dikerjakan di dealer${startedAt ? ` sejak ${startedAt}` : ""}. Status akan berubah menjadi Selesai setelah pengerjaan tuntas.`
                    : isCompleted
                      ? `Pengerjaan servis telah selesai${completedAt ? ` pada ${completedAt}` : ""}. Silakan selesaikan administrasi dan ambil motor di dealer.`
                      : `${STATUS_HINTS[current]}${confirmedAt ? ` Dikonfirmasi pada ${confirmedAt}.` : ""}`}
              </p>
            </section>

            {isConfirmed && !booking.checkedInAt && <QrCheckinCard booking={booking} />}

            {isConfirmed && booking.checkedInAt && (
              <section className="flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--success)] bg-[color:var(--success-bg)] p-[var(--space-m)] text-[color:var(--success)]" aria-live="polite">
                <CheckCircle2 size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Check-in terverifikasi</p>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                    QR Anda sudah diverifikasi Admin Dealer{checkedInAt ? ` pada ${checkedInAt}` : ""}. Menunggu admin menekan Mulai
                    dikerjakan; status akan otomatis berubah menjadi Sedang dikerjakan.
                  </p>
                </div>
              </section>
            )}

            {isConfirmed && (
              <div className="flex flex-col gap-[var(--space-xs)] border border-line bg-surface p-[var(--space-m)] sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-ink">Salah memilih jadwal, dealer, motor, atau layanan?</p>
                  <p className="mt-0.5 text-[length:var(--step--1)] text-ink-2">
                    Booking masih dapat dibatalkan sebelum Admin Dealer memulai pengerjaan. Slot akan dilepas untuk rider lain.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCancelError("");
                    cancelDialogRef.current?.showModal();
                  }}
                  className="btn btn-danger btn-sm shrink-0"
                >
                  <XCircle size={15} aria-hidden="true" /> Batalkan booking
                </button>
              </div>
            )}

            {!isCancelled && (
              <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="tahap-heading">
                <p className="eyebrow">Status pengerjaan</p>
                <h2 id="tahap-heading" className="display-md mt-[var(--space-2xs)]">Tahapan booking</h2>
                <ol className="mt-[var(--space-l)] grid gap-0 sm:grid-cols-3">
                  {STEPS.map((step, index) => {
                    const done = index < currentStep || (isCompleted && index === STEPS.length - 1);
                    const active = index === currentStep && !isCompleted;
                    const last = index === STEPS.length - 1;
                    return (
                      <li key={step.status} className="relative flex gap-[var(--space-s)] pb-[var(--space-m)] sm:flex-col sm:gap-[var(--space-xs)] sm:pb-0 sm:pr-[var(--space-s)]" aria-current={active ? "step" : undefined}>
                        {!last && <span className={`absolute left-[15px] top-[32px] h-[calc(100%-24px)] w-[2px] sm:left-[32px] sm:top-[15px] sm:h-[2px] sm:w-[calc(100%-24px)] ${done ? "bg-accent" : "bg-line"}`} aria-hidden="true" />}
                        <span className={`relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center ${done ? "bg-accent text-[#111111]" : active ? "border-2 border-accent bg-base text-accent-text" : "border border-line bg-base text-ink-3"}`} style={{ borderRadius: "var(--radius)" }} aria-hidden="true">
                          {done ? <Check size={17} /> : active ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" /> : <span className="font-mono text-[length:var(--step--2)]">{index + 1}</span>}
                        </span>
                        <div>
                          <p className={`font-display text-[length:var(--step-1)] font-bold uppercase leading-tight ${done || active ? "text-ink" : "text-ink-3"}`}>{step.label}</p>
                          {active && <p className="mt-0.5 text-[length:var(--step--2)] font-semibold uppercase tracking-[0.06em] text-accent-text">Sekarang</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-[var(--space-m)] flex items-start gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                  <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Status <strong className="font-semibold text-ink-2">Sedang dikerjakan</strong> aktif otomatis setelah Admin Dealer memindai QR check-in Anda saat tiba di dealer. Pemeriksaan dan rincian biaya dibicarakan langsung dengan mekanik.
                </p>
              </section>
            )}

            {isCancelled && (
              <section className="card p-[var(--space-l)]" aria-labelledby="cancel-heading">
                <div className="flex items-start gap-[var(--space-s)]">
                  <XCircle size={26} className="mt-0.5 shrink-0 text-[color:var(--danger-text)]" aria-hidden="true" />
                  <div>
                    <h2 id="cancel-heading" className="display-md">Booking dibatalkan</h2>
                    <p className="mt-[var(--space-s)] max-w-[60ch] text-ink-2">{booking.statusReason || "Dibatalkan oleh dealer."}</p>
                    {cancelledAt && <p className="mt-[var(--space-xs)] text-[length:var(--step--1)] text-ink-3">Dibatalkan pada {cancelledAt}.</p>}
                    <Link href="/booking" className="btn btn-primary mt-[var(--space-m)]"><CalendarCheck size={17} aria-hidden="true" /> Buat booking baru</Link>
                  </div>
                </div>
              </section>
            )}

            {(isCompleted || isInProgress) && (
              <div className="flex items-start gap-[var(--space-s)] border border-line bg-surface p-[var(--space-m)]">
                {isCompleted ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-[color:var(--success)]" aria-hidden="true" /> : <Wrench size={20} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />}
                <p className="text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  {isCompleted
                    ? "Booking ini sudah selesai. Terima kasih telah melakukan servis di dealer resmi Harley-Davidson."
                    : "Anda tidak perlu menunggu di halaman ini. Datang kembali atau hubungi dealer untuk informasi kesiapan motor."}
                </p>
              </div>
            )}
          </div>

          <aside className="flex flex-col gap-[var(--space-m)] lg:col-span-4">
            <section className="card sticky top-[84px] overflow-hidden" aria-labelledby="ringkasan-detail-heading">
              <div className="h-[3px] bg-accent" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Ringkasan booking</p>
                <h2 id="ringkasan-detail-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{booking.code}</h2>
                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)] text-[length:var(--step--1)]">
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Motor</dt>
                    <dd className="mt-1 font-semibold text-ink">{booking.motorcycle.model} {booking.motorcycle.year}</dd>
                    <dd className="mt-0.5 break-all font-mono text-[length:var(--step--2)] text-ink-2">VIN {booking.motorcycle.vin}</dd>
                    <dd className="mt-0.5 text-ink-2">{booking.motorcycle.plateNumber || "Tanpa nomor polisi"} · {booking.motorcycle.sourceType}</dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Jadwal</dt>
                    <dd className="mt-1 font-semibold text-ink">{formatDateLong(booking.date)}</dd>
                    <dd className="mt-0.5 text-ink-2">Pukul {booking.timeSlot}–{getServiceEndTime(booking.timeSlot, booking.durationMinutes)} {zoneLabel} · estimasi {booking.durationMinutes} menit</dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Dealer</dt>
                    <dd className="mt-1 font-semibold text-ink">{booking.dealer.name}</dd>
                    <dd className="mt-0.5 text-ink-2">{booking.dealer.address}</dd>
                    <dd className="mt-1"><a href={`tel:${booking.dealer.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-ink underline decoration-line underline-offset-4 hover:text-accent-text"><Phone size={14} aria-hidden="true" /> {booking.dealer.phone}</a></dd>
                  </div>
                  {booking.notes && <div><dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Catatan Anda</dt><dd className="mt-1 text-ink-2">{booking.notes}</dd></div>}
                </dl>
                <div className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)]">
                  <div className="flex items-baseline justify-between gap-[var(--space-s)]">
                    <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Estimasi harga paket</p>
                    <p className="font-display text-[length:var(--step-2)] font-extrabold leading-none">{formatRupiah(booking.estimatedTotal)}</p>
                  </div>
                  <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">Harga paket adalah informasi awal, bukan tagihan final. Pembayaran dan rincian akhir dilakukan langsung di dealer.</p>
                </div>
                {lastUpdated && <p className="mt-[var(--space-m)] text-[length:var(--step--2)] text-ink-3">Diperbarui {formatDateTime(lastUpdated, true, booking.dealer.timezone)}</p>}
              </div>
            </section>

            <section className="card p-[var(--space-m)]" aria-labelledby="bantuan-heading">
              <div className="flex items-start gap-[var(--space-s)]">
                <ShieldCheck size={22} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
                <div>
                  <h2 id="bantuan-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Butuh bantuan?</h2>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">Hubungi service advisor di {booking.dealer.shortName} dan sebutkan kode booking <span className="font-mono font-semibold text-ink">{booking.code}</span>.</p>
                  <div className="mt-[var(--space-s)] flex flex-wrap gap-[var(--space-2xs)]">
                    <a href={`tel:${booking.dealer.phone.replace(/[^\d+]/g, "")}`} className="btn btn-secondary btn-sm"><Phone size={14} aria-hidden="true" /> Telepon dealer</a>
                    <Link href={`/dealer?dealer=${booking.dealer.id}`} className="btn btn-ghost btn-sm"><MapPin size={14} aria-hidden="true" /> Lihat di peta</Link>
                  </div>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      <dialog
        ref={cancelDialogRef}
        aria-labelledby="rider-cancel-title"
        className="m-auto w-[min(92vw,480px)] border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
        style={{ borderRadius: "var(--radius)" }}
        onClose={() => setCancelError("")}
      >
        <div className="h-[3px] bg-[color:var(--danger)]" aria-hidden="true" />
        <div className="p-[var(--space-l)]">
          <h2 id="rider-cancel-title" className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
            Batalkan booking {booking.code}?
          </h2>
          <p className="mt-[var(--space-s)] text-ink-2">
            Booking <strong className="text-ink">{booking.service.name}</strong> di{" "}
            <strong className="text-ink">{booking.dealer.shortName}</strong> pada {formatDateLong(booking.date)} pukul{" "}
            {booking.timeSlot} akan dibatalkan. Tindakan ini tidak dapat diurungkan.
          </p>
          <div className="field mt-[var(--space-m)]">
            <label htmlFor="rider-cancel-reason">
              Alasan pembatalan <span className="optional">(opsional)</span>
            </label>
            <textarea
              id="rider-cancel-reason"
              className="textarea"
              maxLength={300}
              placeholder="Contoh: salah memilih jadwal atau dealer."
              value={cancelReason}
              onChange={(event) => {
                setCancelReason(event.target.value);
                if (cancelError) setCancelError("");
              }}
              disabled={cancelBusy}
            />
          </div>
          {cancelError && (
            <p className="mt-[var(--space-xs)] field-error" role="alert">
              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {cancelError}
            </p>
          )}
          <div className="mt-[var(--space-l)] flex flex-col-reverse gap-[var(--space-xs)] sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => cancelDialogRef.current?.close()}
              className="btn btn-secondary"
              autoFocus
              disabled={cancelBusy}
            >
              Kembali, jangan batalkan
            </button>
            <button
              type="button"
              onClick={() => void submitCancel()}
              className="btn btn-danger"
              disabled={cancelBusy}
              aria-busy={cancelBusy}
            >
              {cancelBusy ? <RefreshCw size={16} className="animate-spin" aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
              {cancelBusy ? "Membatalkan…" : "Ya, batalkan booking"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default function RiderBookingDetailPage() {
  return (
    <RoleGate role="rider">
      <DetailContent />
    </RoleGate>
  );
}
