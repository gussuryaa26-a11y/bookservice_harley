"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  LoaderCircle,
  Phone,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  UserRound,
  Wrench,
  XCircle,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import { formatDateLong, formatDateTime, formatRupiah, getServiceEndTime, getTimeZoneLabel, SHOP_INFO, STATUS_HINTS, STATUS_LABELS } from "@/lib/constants";
import { useFormDraft } from "@/lib/use-form-draft";
import type { BookingApiItem } from "@/lib/types";

function OrderSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat booking">
      <div className="skeleton h-4 w-36" />
      <div className="skeleton mt-[var(--space-m)] h-10 w-[62%] max-w-[520px]" />
      <div className="skeleton mt-[var(--space-s)] h-5 w-[46%] max-w-[380px]" />
      <div className="mt-[var(--space-l)] grid gap-[var(--space-l)] lg:grid-cols-12">
        <div className="flex flex-col gap-[var(--space-m)] lg:col-span-8">
          <div className="skeleton h-[260px] w-full" />
          <div className="skeleton h-[180px] w-full" />
        </div>
        <div className="lg:col-span-4"><div className="skeleton h-[380px] w-full" /></div>
      </div>
    </div>
  );
}

function OrderContent() {
  const params = useParams<{ id: string }>();
  const { dealerId, dealerName } = useSession();
  const { toast } = useToast();

  const [booking, setBooking] = useState<BookingApiItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  const reasonDraft = useMemo(() => ({ reason }), [reason]);
  const {
    restored: draftRestored,
    clear: clearReasonDraft,
    dismissRestored: dismissDraftRestored,
  } = useFormDraft<{ reason: string }>(
    booking && dealerId ? `admin:${dealerId}:order:${booking.id}:reason` : null,
    reasonDraft,
    {
      enabled: Boolean(booking && ["PENDING", "CONFIRMED"].includes(booking.status)),
      onRestore: (draft) => {
        if (typeof draft?.reason === "string") {
          setReason(draft.reason);
          setReasonError("");
        }
      },
      isEmpty: (v) => !v.reason.trim(),
    },
  );

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-admin-pin": SHOP_INFO.adminPinDemo, "x-dealer-id": dealerId ?? "" }),
    [dealerId],
  );

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else {
        setLoading(true);
        setError("");
        setNotFound(false);
      }
      try {
        const res = await fetch(`/api/bookings/${params.id}`, { headers, cache: "no-store" });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) throw new Error("gagal");
        const json = (await res.json()) as { booking: BookingApiItem };
        setBooking(json.booking);
        if (!silent) {
          setReason(json.booking.statusReason ?? "");
          setReasonError("");
        }
      } catch {
        if (silent) toast("Data booking gagal diperbarui. Data yang tampil mungkin belum terkini.", "error");
        else setError("Detail booking belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [params.id, headers, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const patchBooking = async (body: { status: string; reason?: string }): Promise<boolean> => {
    if (!booking) return false;
    const res = await fetch(`/api/bookings/${booking.id}`, { method: "PATCH", headers, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error || "Perubahan gagal disimpan. Coba lagi.", "error");
      if (res.status === 409 || res.status === 401 || res.status === 403) await load(true);
      return false;
    }
    return true;
  };

  const decide = async (target: "CONFIRMED" | "PENDING" | "CANCELLED") => {
    if (!booking) return;
    const cleanReason = reason.trim();
    if (target === "CANCELLED" && cleanReason.length < 3) {
      setReasonError("Alasan pembatalan wajib diisi (minimal 3 karakter).");
      document.getElementById("decision-reason")?.focus();
      return;
    }
    setReasonError("");
    setActionBusy(target);
    try {
      const ok = await patchBooking({ status: target, reason: target === "CONFIRMED" ? undefined : cleanReason || undefined });
      if (!ok) return;
      cancelDialogRef.current?.close();
      clearReasonDraft();
      setReason("");
      if (target === "CONFIRMED") {
        toast("Booking dikonfirmasi. Slot sudah dipesan untuk rider.", "success");
      } else if (target === "PENDING") {
        toast(booking.status === "PENDING" ? "Alasan pending diperbarui." : "Booking ditetapkan Pending. Slot tetap dipesan untuk rider.", "success");
      } else {
        toast("Booking dibatalkan. Rider dapat melihat alasannya.", "success");
      }
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Keputusan belum tersimpan — silakan coba lagi.", "error");
    } finally {
      setActionBusy(null);
    }
  };

  const requestCancel = () => {
    if (reason.trim().length < 3) {
      setReasonError("Alasan pembatalan wajib diisi (minimal 3 karakter), misalnya “suku cadang tidak tersedia”.");
      document.getElementById("decision-reason")?.focus();
      return;
    }
    setReasonError("");
    cancelDialogRef.current?.showModal();
  };

  const progress = async (target: "IN_PROGRESS" | "COMPLETED") => {
    setActionBusy(target);
    try {
      const ok = await patchBooking({ status: target });
      if (!ok) return;
      toast(target === "IN_PROGRESS" ? "Status diubah menjadi Sedang dikerjakan." : "Status diubah menjadi Selesai.", "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Status belum berubah — silakan coba lagi.", "error");
    } finally {
      setActionBusy(null);
    }
  };

  if (loading) return <OrderSkeleton />;

  if (notFound) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center">
          <h1 className="display-md">Booking tidak ditemukan</h1>
          <p className="lead mt-[var(--space-s)]">Booking ini mungkin sudah dihapus atau tautannya tidak berlaku.</p>
          <Link href="/admin/antrean" className="btn btn-primary mt-[var(--space-m)]"><ArrowLeft size={17} aria-hidden="true" /> Kembali ke antrean</Link>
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
            <Link href="/admin/antrean" className="btn btn-secondary">Kembali ke antrean</Link>
          </div>
        </div>
      </div>
    );
  }

  if (dealerId && booking.dealer.id !== dealerId) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[640px] p-[var(--space-l)] text-center" role="alert">
          <ShieldCheck size={30} className="mx-auto text-accent-text" aria-hidden="true" />
          <h1 className="display-md mt-[var(--space-m)]">Booking ini milik dealer lain</h1>
          <p className="lead mt-[var(--space-s)]">
            Anda masuk sebagai admin <strong className="text-ink">{dealerName}</strong>, sedangkan booking ini berasal dari <strong className="text-ink">{booking.dealer.name}</strong>.
          </p>
          <div className="mt-[var(--space-m)] flex flex-wrap justify-center gap-[var(--space-xs)]">
            <Link href="/admin/antrean" className="btn btn-primary"><ArrowLeft size={17} aria-hidden="true" /> Antrean {dealerName}</Link>
            <Link href="/masuk?peran=admin" className="btn btn-secondary">Ganti dealer</Link>
          </div>
        </div>
      </div>
    );
  }

  const current = booking.status;
  const isPending = current === "PENDING";
  const isConfirmed = current === "CONFIRMED";
  const isInProgress = current === "IN_PROGRESS";
  const isCompleted = current === "COMPLETED";
  const isCancelled = current === "CANCELLED";
  const canCancel = isPending || isConfirmed;
  const zoneLabel = getTimeZoneLabel(booking.dealer.timezone);
  const confirmedAt = booking.confirmedAt ? formatDateTime(booking.confirmedAt, true, booking.dealer.timezone) : null;
  const startedAt = booking.startedAt ? formatDateTime(booking.startedAt, true, booking.dealer.timezone) : null;
  const completedAt = booking.completedAt ? formatDateTime(booking.completedAt, true, booking.dealer.timezone) : null;
  const cancelledAt = booking.cancelledAt ? formatDateTime(booking.cancelledAt, true, booking.dealer.timezone) : null;
  const heading = isCompleted ? "Servis selesai" : isCancelled ? "Booking dibatalkan" : isInProgress ? "Sedang dikerjakan" : isConfirmed ? "Booking terkonfirmasi" : "Tindak lanjut booking";

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-xs)]">
            <Link href="/admin/antrean" className="link-arrow"><ArrowLeft size={16} aria-hidden="true" /> Antrean {dealerName}</Link>
            <button type="button" onClick={() => void load(true)} className="btn btn-ghost btn-sm" disabled={refreshing} aria-busy={refreshing}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> {refreshing ? "Memperbarui…" : "Muat ulang"}
            </button>
          </div>
          <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
                <StatusBadge status={current} />
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">{booking.service.name}</h1>
              <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                <span className="font-semibold text-ink">{booking.riderName}</span>
                <span>{formatDateLong(booking.date)} · {booking.timeSlot}–{getServiceEndTime(booking.timeSlot, booking.durationMinutes)} {zoneLabel} ({booking.durationMinutes} menit)</span>
                <span>{booking.motorcycle.model} {booking.motorcycle.year}{booking.motorcycle.plateNumber ? ` · ${booking.motorcycle.plateNumber}` : ""}</span>
              </p>
            </div>
            <div className="border-l-[4px] border-accent bg-base px-[var(--space-m)] py-[var(--space-s)]">
              <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.12em] text-ink-3">Status booking</p>
              <p className="mt-1 font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{STATUS_LABELS[current]}</p>
              <p className="mt-1 max-w-[36ch] text-[length:var(--step--1)] leading-snug text-ink-2">{STATUS_HINTS[current]}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="flex flex-col gap-[var(--space-l)] lg:col-span-8">
            <section className="card overflow-hidden" aria-labelledby="aksi-heading">
              <div className="h-[3px] bg-accent" aria-hidden="true" />
              <div className="p-[var(--space-m)] sm:p-[var(--space-l)]">
                <p className="eyebrow">Kontrol booking</p>
                <h2 id="aksi-heading" className="display-md mt-[var(--space-xs)]">{heading}</h2>
                {draftRestored && (
                  <div className="mt-[var(--space-s)] flex flex-wrap items-center justify-between gap-[var(--space-xs)] border-l-[3px] border-[color:var(--info-text)] bg-[color:var(--info-bg)] px-[var(--space-s)] py-[var(--space-xs)] text-[length:var(--step--1)] text-[color:var(--info-text)]" role="status">
                    <span className="flex items-center gap-1.5"><Info size={15} aria-hidden="true" /> Draf alasan dipulihkan setelah halaman dimuat ulang.</span>
                    <button type="button" onClick={dismissDraftRestored} className="font-semibold underline decoration-1 underline-offset-4">Tutup</button>
                  </div>
                )}

                {isCompleted && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--success)] bg-[color:var(--success-bg)] p-[var(--space-s)] text-[color:var(--success)]">
                    <CheckCircle2 size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Pengerjaan servis telah selesai.</p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                        {completedAt ? `Ditandai selesai pada ${completedAt}. ` : ""}Booking tidak dapat diubah lagi. Rincian biaya dan serah terima dilakukan langsung di dealer.
                      </p>
                    </div>
                  </div>
                )}

                {isCancelled && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[color:var(--danger-text)]">
                    <XCircle size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Alasan pembatalan</p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step-0)] leading-relaxed">{booking.statusReason || "—"}</p>
                      {cancelledAt && <p className="mt-1 text-[length:var(--step--1)] opacity-80">Dibatalkan pada {cancelledAt}.</p>}
                    </div>
                  </div>
                )}

                {isInProgress && (
                  <>
                    <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                      <Wrench size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">Motor sedang dikerjakan di dealer.</p>
                        <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                          {startedAt ? `Dimulai pada ${startedAt}. ` : ""}Setelah pengerjaan selesai, tekan tombol Selesaikan servis agar status rider berubah menjadi Selesai.
                        </p>
                      </div>
                    </div>
                    <div className="mt-[var(--space-m)]">
                      <button type="button" onClick={() => void progress("COMPLETED")} className="btn btn-primary" disabled={actionBusy !== null} aria-busy={actionBusy === "COMPLETED"}>
                        {actionBusy === "COMPLETED" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
                        {actionBusy === "COMPLETED" ? "Memproses…" : "Selesaikan servis"}
                      </button>
                    </div>
                  </>
                )}

                {isConfirmed && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--info-text)] bg-[color:var(--info-bg)] p-[var(--space-s)] text-[color:var(--info-text)]">
                    <Clock size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Booking terkonfirmasi. Slot sudah dipesan sejak booking dibuat.</p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                        {confirmedAt ? `Dikonfirmasi pada ${confirmedAt}. ` : ""}Saat rider tiba dan motor diambil untuk dikerjakan, tekan <strong>Mulai dikerjakan</strong> agar status rider ikut berubah.
                      </p>
                    </div>
                  </div>
                )}

                {isConfirmed && (
                  <div className="mt-[var(--space-m)]">
                    <button type="button" onClick={() => void progress("IN_PROGRESS")} className="btn btn-primary" disabled={actionBusy !== null} aria-busy={actionBusy === "IN_PROGRESS"}>
                      {actionBusy === "IN_PROGRESS" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Wrench size={17} aria-hidden="true" />}
                      {actionBusy === "IN_PROGRESS" ? "Memproses…" : "Mulai dikerjakan"}
                    </button>
                  </div>
                )}

                {(isPending || isConfirmed) && (
                  <div className={`${isConfirmed ? "mt-[var(--space-l)] border-t border-line pt-[var(--space-l)]" : "mt-[var(--space-m)]"}`}>
                    <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{isPending ? "Keputusan dealer" : "Ubah atau batalkan booking"}</h3>
                    <p className="mt-[var(--space-2xs)] max-w-[64ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      {isPending
                        ? "Periksa ketersediaan suku cadang. Konfirmasi menandai booking siap dikerjakan; Pending menahan booking dengan slot tetap dipesan; Batalkan jika layanan tidak dapat dipenuhi dan slot dilepas."
                        : "Selama pengerjaan belum dimulai, booking masih dapat ditetapkan Pending (slot tetap dipesan) atau dibatalkan (slot dilepas). Alasan akan ditampilkan ke rider."}
                    </p>
                    <div className="field mt-[var(--space-m)]">
                      <label htmlFor="decision-reason">Alasan pending / pembatalan <span className="optional">(wajib untuk pembatalan, opsional untuk pending)</span></label>
                      <textarea id="decision-reason" className="textarea" maxLength={500} placeholder="Contoh: Suku cadang rem belum tersedia di dealer; menunggu kiriman pemasok." value={reason} onChange={(event) => { setReason(event.target.value); if (reasonError) setReasonError(""); }} aria-invalid={reasonError ? "true" : undefined} aria-describedby={reasonError ? "decision-reason-error" : undefined} disabled={actionBusy !== null} />
                      {reasonError && <p id="decision-reason-error" className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {reasonError}</p>}
                    </div>
                    <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
                      {isPending && (
                        <button type="button" onClick={() => void decide("CONFIRMED")} disabled={actionBusy !== null} aria-busy={actionBusy === "CONFIRMED"} className="btn btn-primary">
                          {actionBusy === "CONFIRMED" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
                          {actionBusy === "CONFIRMED" ? "Memproses…" : "Konfirmasi booking"}
                        </button>
                      )}
                      <button type="button" onClick={() => void decide("PENDING")} disabled={actionBusy !== null} aria-busy={actionBusy === "PENDING"} className="btn btn-secondary">
                        {actionBusy === "PENDING" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Clock size={17} aria-hidden="true" />}
                        {actionBusy === "PENDING" ? "Memproses…" : isPending ? "Simpan alasan pending" : "Tetapkan pending"}
                      </button>
                      {canCancel && (
                        <button type="button" onClick={requestCancel} disabled={actionBusy !== null} className="btn btn-danger"><XCircle size={17} aria-hidden="true" /> Batalkan booking</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="info-mode-heading">
              <div className="flex items-start gap-[var(--space-s)]">
                <Info size={21} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
                <div>
                  <h2 id="info-mode-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Catatan alur kerja</h2>
                  <p className="mt-[var(--space-s)] max-w-[66ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                    Sistem hanya mencatat status umum booking: <strong>Terkonfirmasi → Sedang dikerjakan → Selesai</strong>. Pemeriksaan motor, catatan teknisi, rincian biaya tambahan, dan persetujuan rider dilakukan langsung saat rider bertemu mekanik di dealer.
                  </p>
                </div>
              </div>
            </section>
          </div>

          <aside className="flex flex-col gap-[var(--space-m)] lg:col-span-4">
            <section className="card overflow-hidden" aria-labelledby="pelanggan-heading">
              <div className="h-[3px] bg-accent" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Pelanggan &amp; motor</p>
                <h2 id="pelanggan-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{booking.riderName}</h2>
                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)] text-[length:var(--step--1)]">
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <Phone size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div>
                      <dt className="text-ink-3">Telepon / WhatsApp</dt>
                      <dd className="font-semibold text-ink">{booking.riderPhone ? <a href={`tel:${booking.riderPhone.replace(/[^\d+]/g, "")}`} className="underline decoration-line underline-offset-4 hover:text-accent-text">{booking.riderPhone}</a> : "Tidak diisi"}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <UserRound size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div className="min-w-0">
                      <dt className="text-ink-3">Motor</dt>
                      <dd className="font-semibold text-ink">{booking.motorcycle.model} {booking.motorcycle.year}</dd>
                      <dd className="mt-0.5 break-all font-mono text-[length:var(--step--2)] text-ink-2">VIN {booking.motorcycle.vin}</dd>
                      <dd className="mt-0.5 text-ink-2">{booking.motorcycle.plateNumber || "Tanpa nomor polisi"} · {booking.motorcycle.sourceType}{booking.mileageAtService != null ? ` · ${new Intl.NumberFormat("id-ID").format(booking.mileageAtService)} km` : ""}</dd>
                    </div>
                  </div>
                  {booking.notes && (
                    <div className="border-l-[3px] border-line bg-base p-[var(--space-xs)]">
                      <dt className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Catatan rider</dt>
                      <dd className="mt-1 leading-relaxed text-ink-2">{booking.notes}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </section>

            <section className="card p-[var(--space-m)]" aria-labelledby="biaya-admin-heading">
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow eyebrow-plain">Ringkasan paket</p>
                  <h2 id="biaya-admin-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Estimasi</h2>
                </div>
                <ReceiptText size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <div className="mt-[var(--space-m)] flex items-baseline justify-between gap-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Harga paket</p>
                <p className="font-display text-[length:var(--step-3)] font-extrabold leading-none text-accent-text">{formatRupiah(booking.estimatedTotal)}</p>
              </div>
              <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
                Angka ini adalah estimasi harga paket sebagai informasi, bukan tagihan final. Biaya akhir dan kemungkinan pekerjaan tambahan dibicarakan langsung di dealer.
              </p>
            </section>

            <div className="flex items-start gap-[var(--space-2xs)] px-[var(--space-2xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
              <Wrench size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>Admin bertindak sebagai <strong className="font-semibold text-ink-2">{dealerName}</strong>. Setiap perubahan status dan alasan langsung terlihat oleh rider di halaman Booking Saya.</p>
            </div>
          </aside>
        </div>
      </div>

      <dialog ref={cancelDialogRef} aria-labelledby="cancel-dialog-title" className="m-auto w-[min(92vw,480px)] border border-line bg-surface p-0 text-ink backdrop:bg-black/70" style={{ borderRadius: "var(--radius)" }}>
        <div className="h-[3px] bg-[color:var(--danger)]" aria-hidden="true" />
        <div className="p-[var(--space-l)]">
          <h2 id="cancel-dialog-title" className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">Batalkan booking {booking.code}?</h2>
          <p className="mt-[var(--space-s)] text-ink-2">Booking atas nama <strong className="text-ink">{booking.riderName}</strong> akan dibatalkan dan tidak dapat diaktifkan kembali. Rider akan melihat alasan berikut:</p>
          <p className="mt-[var(--space-s)] border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[length:var(--step--1)] text-[color:var(--danger-text)]">{reason.trim()}</p>
          <div className="mt-[var(--space-l)] flex flex-col-reverse gap-[var(--space-xs)] sm:flex-row sm:justify-end">
            <button type="button" onClick={() => cancelDialogRef.current?.close()} className="btn btn-secondary" autoFocus disabled={actionBusy !== null}>Kembali, jangan batalkan</button>
            <button type="button" onClick={() => void decide("CANCELLED")} className="btn btn-danger" disabled={actionBusy !== null} aria-busy={actionBusy === "CANCELLED"}>
              {actionBusy === "CANCELLED" ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
              {actionBusy === "CANCELLED" ? "Membatalkan…" : "Batalkan booking"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default function AdminOrderPage() {
  return (
    <RoleGate role="admin">
      <OrderContent />
    </RoleGate>
  );
}
