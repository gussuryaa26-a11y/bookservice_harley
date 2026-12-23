"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Info,
  LoaderCircle,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  XCircle,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import {
  formatDateLong,
  formatDateTime,
  formatDateShort,
  formatRupiah,
  PART_STATUS_LABELS,
  STATUS_HINTS,
  STATUS_LABELS,
} from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

interface PartsCheckData {
  status: "available" | "transfer_needed" | "backorder";
  leadTimeDays: number;
  transferFromDealerId: string | null;
  items: Array<{
    part_number: string;
    name: string;
    qty: number;
    price: number;
    status: "available" | "transfer_needed" | "backorder";
    lead_time_days: number;
    selected_dealer_stock: number;
    alternative_dealers: Array<{
      dealer_id: string;
      dealer_name: string;
      city: string;
      island: string;
      phone: string;
      available_qty: number;
      transfer_days: number;
    }>;
  }>;
}

interface DetailResponse {
  booking: BookingApiItem;
  transferFromDealer: { id: string; name: string; shortName: string; city: string; phone: string } | null;
  vinHistory: Array<{
    id: string;
    code: string;
    date: string;
    serviceName: string;
    dealerName: string;
    dealerCity: string;
    mileageAtService: number | null;
  }>;
  partsCheck: PartsCheckData | null;
}

interface TimelineStep {
  status: string;
  label: string;
  hint: string;
  state: "done" | "current" | "upcoming";
  eventNote?: string | null;
  eventAt?: string;
  eventActor?: string;
}

function buildTimeline(booking: BookingApiItem, partsCheck: PartsCheckData | null): TimelineStep[] {
  const current = booking.status;
  const eventsByStatus = new Map<string, NonNullable<BookingApiItem["workOrder"]>["events"][number]>();
  for (const event of booking.workOrder?.events ?? []) {
    if (!eventsByStatus.has(event.status)) eventsByStatus.set(event.status, event);
  }

  let sequence: string[];
  if (current === "PENDING_STOCK_CHECK") {
    sequence = ["PENDING_STOCK_CHECK", "CONFIRMED", "CHECKED_IN", "DIAGNOSING", "IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED"];
  } else if (current === "CONFIRMED") {
    sequence = ["CONFIRMED", "CHECKED_IN", "DIAGNOSING", "IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED"];
  } else {
    sequence = ["CHECKED_IN", "DIAGNOSING"];
    if (current === "WAITING_APPROVAL" || eventsByStatus.has("WAITING_APPROVAL")) sequence.push("WAITING_APPROVAL");
    if (current === "WAITING_PARTS" || eventsByStatus.has("WAITING_PARTS")) sequence.push("WAITING_PARTS");
    sequence.push("IN_PROGRESS", "QC", "READY_FOR_PICKUP", "COMPLETED");
  }

  const currentIndex = Math.max(0, sequence.indexOf(current));
  return sequence.map((status, index) => {
    const event = eventsByStatus.get(status);
    let hint = STATUS_HINTS[status] ?? "";
    if (status === "PENDING_STOCK_CHECK") {
      if (partsCheck?.status === "transfer_needed" || booking.partsStatus === "transfer_needed") {
        hint = `Part perlu transfer antar-cabang (estimasi ${partsCheck?.leadTimeDays ?? booking.leadTimeDays ?? 2} hari).`;
      } else if (partsCheck?.status === "backorder" || booking.partsStatus === "backorder") {
        hint = `Part sedang inden (estimasi ${partsCheck?.leadTimeDays ?? booking.leadTimeDays ?? 14} hari).`;
      } else {
        hint = "Menunggu verifikasi ketersediaan part.";
      }
    }
    if (status === "CONFIRMED" && index === currentIndex) {
      hint = "Slot bay dan part sudah diamankan untuk Anda.";
    }
    return {
      status,
      label: STATUS_LABELS[status] ?? status,
      hint,
      state: index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming",
      eventNote: event?.note ?? null,
      eventAt: event?.createdAt,
      eventActor: event?.actor,
    };
  });
}

function DetailContent() {
  const params = useParams<{ id: string }>();
  const { riderName } = useSession();
  const { toast } = useToast();

  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [decisionBusy, setDecisionBusy] = useState<"APPROVE" | "REJECT" | null>(null);
  const rejectDialogRef = useRef<HTMLDialogElement>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      if (!silent) {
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
        const json = (await res.json()) as DetailResponse;
        setData(json);
        setError("");
        setLastUpdated(new Date());
      } catch {
        if (!silent) setError("Detail work order belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
        else toast("Gagal memperbarui status terbaru. Data yang tampil mungkin belum terkini.", "error");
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

  // Polling ringan selama servis masih berjalan.
  useEffect(() => {
    if (!data) return;
    if (["COMPLETED", "READY_FOR_PICKUP"].includes(data.booking.status)) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [data, load]);

  const timeline = useMemo(
    () => (data ? buildTimeline(data.booking, data.partsCheck) : []),
    [data],
  );

  const decide = async (decision: "APPROVE" | "REJECT") => {
    setDecisionBusy(decision);
    try {
      const res = await fetch(`/api/bookings/${params.id}/approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || "Keputusan belum tersimpan. Coba lagi.", "error");
        return;
      }
      rejectDialogRef.current?.close();
      toast(
        decision === "APPROVE"
          ? "Estimasi disetujui. Pengerjaan tambahan akan dilanjutkan teknisi."
          : "Estimasi ditolak. Servis dilanjutkan sesuai lingkup awal.",
        decision === "APPROVE" ? "success" : "info",
      );
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Keputusan Anda belum tersimpan — silakan coba lagi.", "error");
    } finally {
      setDecisionBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="container-hd py-[var(--space-xl)]" role="status" aria-label="Memuat detail work order">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton mt-[var(--space-m)] h-12 w-[70%] max-w-[560px]" />
        <div className="skeleton mt-[var(--space-s)] h-5 w-[45%] max-w-[380px]" />
        <div className="mt-[var(--space-xl)] grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="flex flex-col gap-[var(--space-m)] lg:col-span-8">
            <div className="skeleton h-[96px] w-full" />
            <div className="skeleton h-[420px] w-full" />
          </div>
          <div className="lg:col-span-4">
            <div className="skeleton h-[420px] w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center">
          <h1 className="display-md">Booking tidak ditemukan</h1>
          <p className="lead mt-[var(--space-s)]">
            Tautan mungkin salah atau booking ini tidak tersedia lagi. Buka daftar booking untuk melihat servis Anda yang lain.
          </p>
          <Link href="/rider/booking" className="btn btn-primary mt-[var(--space-m)]">
            <ArrowLeft size={17} aria-hidden="true" /> Kembali ke booking saya
          </Link>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div role="alert" className="card mx-auto max-w-[620px] border-[color:var(--danger)] p-[var(--space-l)]">
          <div className="flex items-start gap-[var(--space-xs)]">
            <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
            <div>
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Work order gagal dimuat</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
            <button type="button" onClick={() => void load()} className="btn btn-primary">
              <RefreshCw size={16} aria-hidden="true" /> Coba lagi
            </button>
            <Link href="/rider/booking" className="btn btn-secondary">
              Semua booking
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { booking, transferFromDealer, vinHistory, partsCheck } = data;
  const workOrder = booking.workOrder;
  const isOwner = booking.riderName === riderName;
  const pendingItems = workOrder?.estimateItems ?? [];
  const pendingTotal = pendingItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const isWaitingApproval = booking.status === "WAITING_APPROVAL" && workOrder?.additionalEstimateStatus === "PENDING";
  const decision = workOrder?.additionalEstimateStatus ?? "NONE";
  const isPendingStock = booking.status === "PENDING_STOCK_CHECK";
  const isActive = booking.status !== "COMPLETED";
  const transferAlternative = partsCheck?.items.find((item) => item.status === "transfer_needed")?.alternative_dealers[0] ?? null;
  const backorderItem = partsCheck?.items.find((item) => item.status === "backorder") ?? null;
  const currentHint = STATUS_HINTS[booking.status] ?? "";

  return (
    <div className="border-b border-line bg-base">
      {/* Header */}
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-xs)]">
            <Link href="/rider/booking" className="link-arrow">
              <ArrowLeft size={16} aria-hidden="true" /> Semua booking
            </Link>
            <div className="flex items-center gap-[var(--space-xs)]">
              {isActive && (
                <span className="hidden items-center gap-1.5 text-[length:var(--step--2)] text-ink-3 sm:inline-flex" role="status">
                  <span className={`h-2 w-2 rounded-full ${refreshing ? "animate-pulse bg-accent" : "bg-[color:var(--success)]"}`} aria-hidden="true" />
                  {refreshing ? "Memperbarui…" : "Diperbarui otomatis tiap 20 detik"}
                </span>
              )}
              <button type="button" onClick={() => void load(true)} className="btn btn-ghost btn-sm" disabled={refreshing} aria-busy={refreshing}>
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> Muat ulang
              </button>
            </div>
          </div>

          <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
                <StatusBadge status={booking.status} />
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">{booking.service.name}</h1>
              <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-xs)] gap-y-1 text-[length:var(--step-0)] text-ink-2">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={17} className="text-ink-3" aria-hidden="true" />
                  {formatDateLong(booking.date)} · {booking.timeSlot} WIB
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={17} className="text-ink-3" aria-hidden="true" />
                  {booking.dealer.name}
                </span>
              </p>
            </div>
            {booking.status === "READY_FOR_PICKUP" && (
              <div className="border-l-[4px] border-[color:var(--success)] bg-[color:var(--success-bg)] px-[var(--space-m)] py-[var(--space-s)] text-[color:var(--success)]">
                <p className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Motor siap diambil</p>
                <p className="mt-1 text-[length:var(--step--1)]">Tunjukkan kode {booking.code} di meja service advisor.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-xl)]">
        {!isOwner && (
          <div className="mb-[var(--space-l)] flex items-start gap-[var(--space-s)] border border-line bg-surface p-[var(--space-m)]" role="status">
            <Info size={20} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
            <p className="text-[length:var(--step--1)] leading-relaxed text-ink-2">
              Anda masuk sebagai <strong className="text-ink">{riderName}</strong>, sedangkan booking ini atas nama{" "}
              <strong className="text-ink">{booking.riderName}</strong>. Anda tetap bisa melihat status, tetapi persetujuan
              estimasi hanya dapat dilakukan oleh pemilik booking.
            </p>
          </div>
        )}

        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          {/* ---------------- Kolom utama ---------------- */}
          <div className="flex flex-col gap-[var(--space-l)] lg:col-span-8">
            {/* Status banner */}
            <section
              className={`border-l-[4px] p-[var(--space-m)] ${
                booking.status === "WAITING_APPROVAL"
                  ? "border-accent bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                  : booking.status === "PENDING_STOCK_CHECK"
                    ? "border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                    : booking.status === "COMPLETED"
                      ? "border-[color:var(--success)] bg-[color:var(--success-bg)] text-[color:var(--success)]"
                      : "border-accent bg-surface text-ink"
              }`}
              aria-live="polite"
            >
              <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.12em] opacity-80">Status saat ini</p>
              <h2 className="mt-[var(--space-2xs)] font-display text-[length:var(--step-4)] font-extrabold uppercase leading-none">
                {STATUS_LABELS[booking.status]}
              </h2>
              <p className="mt-[var(--space-xs)] max-w-[60ch] text-[length:var(--step-0)] leading-relaxed">
                {isPendingStock
                  ? partsCheck?.status === "backorder" || booking.partsStatus === "backorder"
                    ? `Part yang dibutuhkan sedang inden dengan estimasi ${partsCheck?.leadTimeDays ?? booking.leadTimeDays ?? 14} hari. Admin dealer akan menghubungi Anda saat part tiba untuk mengesahkan jadwal.`
                    : "Part yang dibutuhkan perlu transfer dari cabang lain. Admin dealer akan mengonfirmasi ketersediaan sebelum jadwal disahkan."
                  : currentHint}
              </p>
            </section>

            {/* Pending stock details */}
            {isPendingStock && (
              <section className="card p-[var(--space-m)]" aria-labelledby="stok-pending-heading">
                <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                  <div>
                    <p className="eyebrow eyebrow-plain">Pengecekan stok part</p>
                    <h2 id="stok-pending-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                      {partsCheck ? PART_STATUS_LABELS[partsCheck.status] : booking.partsStatus === "backorder" ? PART_STATUS_LABELS.backorder : PART_STATUS_LABELS.transfer_needed}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 border border-line px-[var(--space-xs)] py-1.5 text-[length:var(--step--1)] font-semibold">
                    <Clock size={15} className="text-accent-text" aria-hidden="true" />
                    Estimasi {partsCheck?.leadTimeDays ?? booking.leadTimeDays ?? (booking.partsStatus === "backorder" ? 14 : 2)} hari
                  </span>
                </div>

                {transferFromDealer || transferAlternative ? (
                  <div className="mt-[var(--space-m)] border-l-[3px] border-accent bg-base p-[var(--space-s)]">
                    <p className="font-semibold text-ink">
                      Opsi transfer: {transferAlternative?.dealer_name ?? transferFromDealer?.name}
                      {(transferAlternative?.city ?? transferFromDealer?.city) ? `, ${transferAlternative?.city ?? transferFromDealer?.city}` : ""}
                    </p>
                    <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      {transferAlternative
                        ? `Tersedia ${transferAlternative.available_qty} unit stok bebas di cabang tersebut, estimasi pengiriman ${transferAlternative.transfer_days} hari. `
                        : ""}
                      Anda tidak perlu menghubungi cabang tersebut—tim dealer akan memproses transfer dan mengonfirmasi jadwal Anda.
                    </p>
                    {(transferAlternative?.phone ?? transferFromDealer?.phone) && (
                      <a
                        href={`tel:${(transferAlternative?.phone ?? transferFromDealer?.phone ?? "").replace(/[^\d+]/g, "")}`}
                        className="btn btn-secondary btn-sm mt-[var(--space-xs)]"
                      >
                        <Phone size={14} aria-hidden="true" /> {transferFromDealer?.phone ?? transferAlternative?.phone}
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="mt-[var(--space-m)] border-l-[3px] border-[color:var(--danger)] bg-base p-[var(--space-s)]">
                    <p className="font-semibold text-ink">Part belum tersedia di seluruh cabang</p>
                    <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      {backorderItem ? `${backorderItem.name} (${backorderItem.part_number}) ` : "Part yang dibutuhkan "}
                      sedang dalam pemesanan pabrik. Anda tidak dikenakan biaya sampai jadwal disahkan dan servis dimulai.
                    </p>
                  </div>
                )}

                {partsCheck && partsCheck.items.length > 0 && (
                  <ul className="mt-[var(--space-m)] border-t border-line">
                    {partsCheck.items.map((item) => (
                      <li key={item.part_number} className="flex flex-wrap items-start justify-between gap-x-[var(--space-s)] gap-y-1 border-b border-line py-[var(--space-xs)] text-[length:var(--step--1)]">
                        <span>
                          <span className="font-semibold text-ink">{item.name}</span>
                          <span className="ml-1.5 font-mono text-[length:var(--step--2)] text-ink-3">
                            {item.part_number} × {item.qty}
                          </span>
                        </span>
                        <span className="text-ink-2">
                          {item.status === "available"
                            ? `Tersedia (${item.selected_dealer_stock} bebas)`
                            : item.status === "transfer_needed"
                              ? "Transfer"
                              : "Inden"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* Approval card */}
            {workOrder && isWaitingApproval && (
              <section className="card overflow-hidden border-accent" aria-labelledby="approval-heading">
                <div className="hazard" aria-hidden="true" />
                <div className="p-[var(--space-m)] sm:p-[var(--space-l)]">
                  <p className="eyebrow">Butuh keputusan Anda</p>
                  <h2 id="approval-heading" className="display-md mt-[var(--space-xs)]">
                    Estimasi biaya tambahan
                  </h2>
                  <p className="mt-[var(--space-s)] max-w-[56ch] text-[length:var(--step-0)] leading-relaxed text-ink-2">
                    Teknisi menemukan hal lain di luar lingkup awal. Tinjau rincian berikut—servis tambahan hanya dikerjakan bila
                    Anda menyetujui biaya di bawah ini.
                  </p>

                  <div className="mt-[var(--space-m)] overflow-x-auto">
                    <table className="w-full min-w-[420px] border-collapse text-left text-[length:var(--step--1)]">
                      <caption className="sr-only">Rincian estimasi biaya tambahan</caption>
                      <thead>
                        <tr className="border-b border-line-strong">
                          <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Jenis</th>
                          <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Temuan</th>
                          <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Qty</th>
                          <th scope="col" className="py-[var(--space-2xs)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingItems.map((item) => (
                          <tr key={item.id} className="border-b border-line align-top">
                            <td className="py-[var(--space-xs)] pr-[var(--space-s)]">
                              <span className="tag">{item.kind === "JASA" ? "Jasa" : "Part"}</span>
                            </td>
                            <td className="py-[var(--space-xs)] pr-[var(--space-s)]">
                              <span className="font-semibold text-ink">{item.description}</span>
                              {item.partNumber && <span className="mt-0.5 block font-mono text-[length:var(--step--2)] text-ink-3">{item.partNumber}</span>}
                            </td>
                            <td className="py-[var(--space-xs)] pr-[var(--space-s)] text-right font-mono">{item.qty}</td>
                            <td className="whitespace-nowrap py-[var(--space-xs)] text-right font-semibold text-ink">{formatRupiah(item.unitPrice * item.qty)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={3} className="py-[var(--space-s)] pr-[var(--space-s)] text-right font-display text-[length:var(--step-1)] font-bold uppercase">
                            Total tambahan
                          </th>
                          <td className="whitespace-nowrap py-[var(--space-s)] text-right font-display text-[length:var(--step-2)] font-extrabold text-accent-text">
                            {formatRupiah(pendingTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[length:var(--step--1)] leading-relaxed text-ink-3">
                      Estimasi awal servis <strong className="text-ink-2">{formatRupiah(booking.estimatedTotal)}</strong> belum termasuk
                      biaya tambahan di atas.
                    </p>
                    <div className="flex shrink-0 flex-col-reverse gap-[var(--space-2xs)] sm:flex-row">
                      <button
                        type="button"
                        onClick={() => rejectDialogRef.current?.showModal()}
                        className="btn btn-secondary"
                        disabled={!isOwner || decisionBusy !== null}
                        title={!isOwner ? "Hanya pemilik booking yang dapat memutuskan" : undefined}
                      >
                        <ThumbsDown size={16} aria-hidden="true" /> Tolak
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide("APPROVE")}
                        className="btn btn-primary"
                        disabled={!isOwner || decisionBusy !== null}
                        aria-busy={decisionBusy === "APPROVE"}
                        title={!isOwner ? "Hanya pemilik booking yang dapat memutuskan" : undefined}
                      >
                        {decisionBusy === "APPROVE" ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <ThumbsUp size={16} aria-hidden="true" />}
                        {decisionBusy === "APPROVE" ? "Menyimpan…" : "Setujui estimasi"}
                      </button>
                    </div>
                  </div>
                  {!isOwner && (
                    <p className="mt-[var(--space-xs)] text-[length:var(--step--1)] text-ink-3">
                      Masuk sebagai {booking.riderName} untuk menyetujui atau menolak estimasi ini.
                    </p>
                  )}
                </div>
              </section>
            )}

            {workOrder && decision !== "NONE" && decision !== "PENDING" && (
              <section className="card p-[var(--space-m)]" aria-labelledby="keputusan-heading">
                <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                  <div className="flex items-start gap-[var(--space-xs)]">
                    {decision === "APPROVED" ? (
                      <CheckCircle2 size={24} className="mt-0.5 shrink-0 text-[color:var(--success)]" aria-hidden="true" />
                    ) : (
                      <XCircle size={24} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
                    )}
                    <div>
                      <h2 id="keputusan-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                        {decision === "APPROVED" ? "Estimasi tambahan disetujui" : "Estimasi tambahan ditolak"}
                      </h2>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                        {decision === "APPROVED"
                          ? "Anda menyetujui biaya tambahan berikut. Teknisi melanjutkan pengerjaan tambahan."
                          : "Anda menolak biaya tambahan berikut. Servis dilanjutkan sesuai lingkup awal."}
                      </p>
                    </div>
                  </div>
                  <p className="font-display text-[length:var(--step-2)] font-extrabold leading-none text-ink">{formatRupiah(pendingTotal)}</p>
                </div>
                <ul className="mt-[var(--space-m)] border-t border-line">
                  {pendingItems.map((item) => (
                    <li key={item.id} className="flex flex-wrap justify-between gap-x-[var(--space-s)] gap-y-1 border-b border-line py-[var(--space-xs)] text-[length:var(--step--1)] last:border-b-0">
                      <span className="text-ink-2">
                        <span className="mr-2 font-mono text-[length:var(--step--2)] uppercase text-ink-3">{item.kind === "JASA" ? "Jasa" : "Part"}</span>
                        {item.description} <span className="text-ink-3">× {item.qty}</span>
                      </span>
                      <span className="font-semibold text-ink">{formatRupiah(item.unitPrice * item.qty)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Technician note */}
            {workOrder?.technicianNote && (
              <section className="card p-[var(--space-m)]" aria-labelledby="catatan-teknisi-heading">
                <div className="flex items-start gap-[var(--space-s)]">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-line bg-base text-accent-text" aria-hidden="true">
                    <Wrench size={19} />
                  </span>
                  <div>
                    <h2 id="catatan-teknisi-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                      Catatan teknisi
                    </h2>
                    <p className="mt-[var(--space-xs)] whitespace-pre-line text-[length:var(--step-0)] leading-relaxed text-ink-2">
                      {workOrder.technicianNote}
                    </p>
                    <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] uppercase tracking-[0.08em] text-ink-3">
                      Diperbarui {formatDateTime(workOrder.waitingPartsAt ?? workOrder.checkedInAt)}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Timeline */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="linimasa-heading">
              <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Live work order tracker</p>
                  <h2 id="linimasa-heading" className="display-md mt-[var(--space-2xs)]">
                    Linimasa pengerjaan
                  </h2>
                </div>
                {lastUpdated && (
                  <p className="text-[length:var(--step--2)] text-ink-3">Diperbarui {formatDateTime(lastUpdated)}</p>
                )}
              </div>

              <ol className="mt-[var(--space-l)]">
                {timeline.map((step, index) => {
                  const isLast = index === timeline.length - 1;
                  return (
                    <li
                      key={step.status}
                      className="relative pb-[var(--space-l)] pl-[var(--space-2xl)] last:pb-0"
                      aria-current={step.state === "current" ? "step" : undefined}
                    >
                      {!isLast && (
                        <span
                          className={`absolute left-[15px] top-[32px] h-[calc(100%-32px)] w-[2px] ${step.state === "done" ? "bg-accent" : "bg-line"}`}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`absolute left-0 top-0 inline-flex h-8 w-8 items-center justify-center ${
                          step.state === "done"
                            ? "bg-accent text-[#111111]"
                            : step.state === "current"
                              ? "border-2 border-accent bg-base text-accent-text"
                              : "border border-line bg-base text-ink-3"
                        }`}
                        style={{ borderRadius: "var(--radius)" }}
                        aria-hidden="true"
                      >
                        {step.state === "done" ? <Check size={17} /> : step.state === "current" ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" /> : <span className="font-mono text-[length:var(--step--2)]">{index + 1}</span>}
                      </span>
                      <div className={step.state === "current" ? "border border-accent bg-base p-[var(--space-s)]" : ""}>
                        <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                          <h3
                            className={`font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none ${
                              step.state === "upcoming" ? "text-ink-3" : "text-ink"
                            }`}
                          >
                            {step.label}
                          </h3>
                          {step.state === "current" && <span className="tag border-accent text-accent-text">Sekarang</span>}
                        </div>
                        <p className={`mt-[var(--space-2xs)] max-w-[58ch] text-[length:var(--step--1)] leading-relaxed ${step.state === "upcoming" ? "text-ink-3" : "text-ink-2"}`}>
                          {step.hint}
                        </p>
                        {step.eventAt && step.state !== "upcoming" && (
                          <div className="mt-[var(--space-xs)] border-l-2 border-line pl-[var(--space-xs)]">
                            <p className="text-[length:var(--step--1)] font-medium text-ink">{step.eventNote}</p>
                            <p className="mt-0.5 text-[length:var(--step--2)] uppercase tracking-[0.06em] text-ink-3">
                              {formatDateTime(step.eventAt)} · {step.eventActor}
                            </p>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Riwayat VIN lain */}
            <section aria-labelledby="riwayat-lain-heading">
              <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Arsip VIN</p>
                  <h2 id="riwayat-lain-heading" className="display-md mt-[var(--space-2xs)]">
                    Servis lain di VIN ini
                  </h2>
                </div>
                <Link href={`/garasi/${booking.motorcycle.id}`} className="link-arrow">
                  Buka kartu motor <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
              {vinHistory.length === 0 ? (
                <div className="card mt-[var(--space-m)] p-[var(--space-m)]">
                  <p className="font-semibold text-ink">Belum ada servis selesai lain untuk motor ini.</p>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                    Setelah work order selesai, catatannya akan tersimpan di riwayat VIN dan terlihat lintas cabang.
                  </p>
                </div>
              ) : (
                <ul className="card mt-[var(--space-m)]">
                  {vinHistory.map((item, index) => (
                    <li key={item.id} className={index > 0 ? "border-t border-line" : ""}>
                      <Link href={`/rider/booking/${item.id}`} className="flex items-start justify-between gap-[var(--space-s)] p-[var(--space-m)] transition-colors hover:bg-base">
                        <div>
                          <p className="font-semibold leading-snug text-ink">{item.serviceName}</p>
                          <p className="mt-1 text-[length:var(--step--1)] text-ink-2">
                            {formatDateShort(item.date)} · {item.dealerName}, {item.dealerCity}
                            {item.mileageAtService != null ? ` · ${new Intl.NumberFormat("id-ID").format(item.mileageAtService)} km` : ""}
                          </p>
                        </div>
                        <ArrowRight size={17} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* ---------------- Sidebar ---------------- */}
          <aside className="flex flex-col gap-[var(--space-m)] lg:col-span-4">
            <section className="card sticky top-[96px] overflow-hidden" aria-labelledby="ringkasan-detail-heading">
              <div className="hazard" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Ringkasan servis</p>
                <h2 id="ringkasan-detail-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                  {booking.code}
                </h2>

                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)] text-[length:var(--step--1)]">
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Motor</dt>
                    <dd className="mt-1 font-semibold text-ink">
                      {booking.motorcycle.model} {booking.motorcycle.year}
                    </dd>
                    <dd className="mt-0.5 break-all font-mono text-[length:var(--step--2)] text-ink-2">VIN {booking.motorcycle.vin}</dd>
                    <dd className="mt-0.5 text-ink-2">
                      {booking.motorcycle.plateNumber || "Tanpa nomor polisi"} · {booking.motorcycle.sourceType}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Jadwal</dt>
                    <dd className="mt-1 font-semibold text-ink">{formatDateLong(booking.date)}</dd>
                    <dd className="mt-0.5 text-ink-2">Pukul {booking.timeSlot} WIB</dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Dealer</dt>
                    <dd className="mt-1 font-semibold text-ink">{booking.dealer.name}</dd>
                    <dd className="mt-0.5 text-ink-2">{booking.dealer.address}</dd>
                    <dd className="mt-1">
                      <a href={`tel:${booking.dealer.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-ink underline decoration-line underline-offset-4 hover:text-accent-text">
                        <Phone size={14} aria-hidden="true" /> {booking.dealer.phone}
                      </a>
                    </dd>
                  </div>
                  {booking.notes && (
                    <div>
                      <dt className="font-bold uppercase tracking-[0.08em] text-ink-3">Catatan Anda</dt>
                      <dd className="mt-1 text-ink-2">{booking.notes}</dd>
                    </div>
                  )}
                </dl>

                <div className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)]">
                  <div className="flex items-baseline justify-between gap-[var(--space-s)]">
                    <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Estimasi awal</p>
                    <p className="font-display text-[length:var(--step-2)] font-extrabold leading-none">{formatRupiah(booking.estimatedTotal)}</p>
                  </div>
                  {decision === "APPROVED" && pendingTotal > 0 && (
                    <div className="mt-[var(--space-xs)] flex items-baseline justify-between gap-[var(--space-s)] text-[color:var(--success)]">
                      <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em]">Tambahan disetujui</p>
                      <p className="font-display text-[length:var(--step-2)] font-extrabold leading-none">{formatRupiah(pendingTotal)}</p>
                    </div>
                  )}
                  <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
                    Pembayaran dilakukan di dealer setelah servis selesai. Harga akhir mengikuti temuan dan persetujuan Anda.
                  </p>
                </div>
              </div>
            </section>

            <section className="card p-[var(--space-m)]" aria-labelledby="bantuan-heading">
              <div className="flex items-start gap-[var(--space-s)]">
                <ShieldCheck size={22} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
                <div>
                  <h2 id="bantuan-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                    Butuh bantuan?
                  </h2>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                    Hubungi service advisor di {booking.dealer.shortName} dan sebutkan kode booking{" "}
                    <span className="font-mono font-semibold text-ink">{booking.code}</span>.
                  </p>
                  <div className="mt-[var(--space-s)] flex flex-wrap gap-[var(--space-2xs)]">
                    <a href={`tel:${booking.dealer.phone.replace(/[^\d+]/g, "")}`} className="btn btn-secondary btn-sm">
                      <Phone size={14} aria-hidden="true" /> Telepon dealer
                    </a>
                    <Link href={`/dealer?dealer=${booking.dealer.id}`} className="btn btn-ghost btn-sm">
                      <MapPin size={14} aria-hidden="true" /> Lihat di peta
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* Dialog tolak estimasi */}
      <dialog
        ref={rejectDialogRef}
        aria-labelledby="reject-title"
        className="m-auto w-[min(92vw,480px)] border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
        style={{ borderRadius: "var(--radius)" }}
      >
        <div className="hazard" aria-hidden="true" />
        <div className="p-[var(--space-l)]">
          <h2 id="reject-title" className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
            Tolak estimasi tambahan?
          </h2>
          <p className="mt-[var(--space-s)] text-ink-2">
            Bila ditolak, teknisi tetap melanjutkan servis sesuai lingkup awal. Pekerjaan tambahan senilai{" "}
            <strong className="text-ink">{formatRupiah(pendingTotal)}</strong> tidak akan dikerjakan. Keputusan ini tidak dapat
            diubah setelah dikirim.
          </p>
          <div className="mt-[var(--space-l)] flex flex-col-reverse gap-[var(--space-xs)] sm:flex-row sm:justify-end">
            <button type="button" onClick={() => rejectDialogRef.current?.close()} className="btn btn-secondary" autoFocus disabled={decisionBusy !== null}>
              Kembali, tinjau lagi
            </button>
            <button type="button" onClick={() => void decide("REJECT")} className="btn btn-danger" disabled={decisionBusy !== null} aria-busy={decisionBusy === "REJECT"}>
              {decisionBusy === "REJECT" ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <ThumbsDown size={16} aria-hidden="true" />}
              {decisionBusy === "REJECT" ? "Menyimpan…" : "Tolak estimasi"}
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
