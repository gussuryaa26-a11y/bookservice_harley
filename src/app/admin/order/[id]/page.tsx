"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  LoaderCircle,
  Package,
  Phone,
  Plus,
  ReceiptText,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserRound,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import {
  ADMIN_NEXT_STATUSES,
  formatDateLong,
  formatDateTime,
  formatRupiah,
  PART_STATUS_LABELS,
  SHOP_INFO,
  STATUS_ACTION_LABELS,
  STATUS_HINTS,
  STATUS_LABELS,
} from "@/lib/constants";
import type { BookingApiItem, PartItem } from "@/lib/types";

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
    stock_qty: number;
    reserved_qty: number;
    alternative_dealers: Array<{
      dealer_id: string;
      dealer_name: string;
      city: string;
      island: string;
      available_qty: number;
      transfer_days: number;
    }>;
  }>;
}

interface OrderResponse {
  booking: BookingApiItem;
  partsCheck: PartsCheckData | null;
}

type EstimateForm = {
  kind: "JASA" | "PART";
  description: string;
  partNumber: string;
  qty: string;
  unitPrice: string;
};

const EMPTY_ESTIMATE: EstimateForm = { kind: "JASA", description: "", partNumber: "", qty: "1", unitPrice: "" };

const NEXT_ACTION_LABEL: Record<string, Record<string, string>> = {
  DIAGNOSING: {
    IN_PROGRESS: "Lanjut kerjakan tanpa temuan",
    WAITING_PARTS: "Tandai menunggu part",
    WAITING_APPROVAL: "Kirim estimasi ke rider",
  },
};

function actionLabel(current: string, target: string): string {
  return NEXT_ACTION_LABEL[current]?.[target] ?? STATUS_ACTION_LABELS[target] ?? STATUS_LABELS[target] ?? target;
}

function additionalTotal(booking: BookingApiItem): number {
  return (booking.workOrder?.estimateItems ?? []).reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
}

function OrderSkeleton() {
  return (
    <div className="container-hd py-[var(--space-xl)]" role="status" aria-label="Memuat work order">
      <div className="skeleton h-4 w-36" />
      <div className="skeleton mt-[var(--space-m)] h-12 w-[68%] max-w-[560px]" />
      <div className="skeleton mt-[var(--space-s)] h-5 w-[46%] max-w-[380px]" />
      <div className="mt-[var(--space-xl)] grid gap-[var(--space-l)] lg:grid-cols-12">
        <div className="flex flex-col gap-[var(--space-m)] lg:col-span-8">
          <div className="skeleton h-[170px] w-full" />
          <div className="skeleton h-[320px] w-full" />
        </div>
        <div className="lg:col-span-4">
          <div className="skeleton h-[420px] w-full" />
        </div>
      </div>
    </div>
  );
}

function OrderContent() {
  const params = useParams<{ id: string }>();
  const { dealerId, dealerName } = useSession();
  const { toast } = useToast();

  const [data, setData] = useState<OrderResponse | null>(null);
  const [parts, setParts] = useState<PartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  const [techNote, setTechNote] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const [estimate, setEstimate] = useState<EstimateForm>(EMPTY_ESTIMATE);
  const [estimateErrors, setEstimateErrors] = useState<Record<string, string>>({});
  const [estimateBusy, setEstimateBusy] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);

  const headers = useMemo(
    () => ({
      "Content-Type": "application/json",
      "x-admin-pin": SHOP_INFO.adminPinDemo,
      "x-dealer-id": dealerId ?? "",
    }),
    [dealerId],
  );

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      if (!silent) {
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
        const json = (await res.json()) as OrderResponse;
        setData({ booking: json.booking, partsCheck: json.partsCheck });
        if (!silent) {
          setTechNote(json.booking.workOrder?.technicianNote ?? "");
          setStatusNote("");
        }
        setError("");
      } catch {
        if (silent) toast("Data work order gagal diperbarui. Data yang tampil mungkin belum terkini.", "error");
        else setError("Detail work order belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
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

  useEffect(() => {
    fetch("/api/parts", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { parts: [] }))
      .then((json: { parts: PartItem[] }) => setParts(json.parts))
      .catch(() => setParts([]));
  }, []);

  const booking = data?.booking ?? null;
  const workOrder = booking?.workOrder ?? null;
  const wrongDealer = Boolean(booking && dealerId && booking.dealer.id !== dealerId);

  /* ---------- Aksi status ---------- */
  const transition = async (target: string) => {
    if (!booking) return;
    setActionBusy(target);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status: target, eventNote: statusNote.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || "Status gagal diperbarui. Coba lagi.", "error");
        if (res.status === 409 || res.status === 401 || res.status === 403) await load(true);
        return;
      }
      setStatusNote("");
      toast(`Status diperbarui menjadi ${STATUS_LABELS[target] ?? target}.`, "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Status belum berubah — silakan coba lagi.", "error");
    } finally {
      setActionBusy(null);
    }
  };

  /* ---------- Simpan catatan teknisi ---------- */
  const saveTechNote = async () => {
    if (!booking || !workOrder) return;
    setNoteSaving(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ technicianNote: techNote }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || "Catatan teknisi gagal disimpan.", "error");
        return;
      }
      toast("Catatan teknisi tersimpan dan terlihat oleh rider.", "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Catatan teknisi belum tersimpan.", "error");
    } finally {
      setNoteSaving(false);
    }
  };

  /* ---------- Tambah item estimasi ---------- */
  const handleAddEstimate = async (event: FormEvent) => {
    event.preventDefault();
    if (!workOrder) return;
    const errors: Record<string, string> = {};
    const qty = Number(estimate.qty);
    const unitPrice = Number(estimate.unitPrice);
    if (estimate.description.trim().length < 3) errors.description = "Deskripsi temuan minimal 3 karakter.";
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) errors.qty = "Qty harus 1–99.";
    if (!Number.isFinite(unitPrice) || unitPrice < 0) errors.unitPrice = "Harga satuan tidak valid.";
    setEstimateErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      document.getElementById(`estimate-${first}`)?.focus();
      return;
    }
    setEstimateBusy(true);
    try {
      const res = await fetch(`/api/work-orders/${workOrder.id}/estimate-items`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: estimate.kind,
          description: estimate.description.trim(),
          partNumber: estimate.kind === "PART" && estimate.partNumber ? estimate.partNumber : undefined,
          qty,
          unitPrice: Math.round(unitPrice),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.errors) setEstimateErrors(json.errors as Record<string, string>);
        toast(json.error || "Item estimasi gagal ditambahkan.", "error");
        if (json.field) document.getElementById(`estimate-${json.field}`)?.focus();
        return;
      }
      const wasDiagnosing = booking?.status === "DIAGNOSING";
      setEstimate(EMPTY_ESTIMATE);
      setEstimateErrors({});
      toast(
        wasDiagnosing
          ? "Estimasi tambahan dikirim ke rider. Menunggu persetujuan."
          : "Item ditambahkan ke estimasi. Rider melihat versi terbaru.",
        "success",
      );
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Item estimasi belum tersimpan.", "error");
    } finally {
      setEstimateBusy(false);
    }
  };

  const handleDeleteEstimateItem = async (itemId: string) => {
    if (!workOrder) return;
    setDeletingItemId(itemId);
    try {
      const res = await fetch(`/api/work-orders/${workOrder.id}/estimate-items/${itemId}`, {
        method: "DELETE",
        headers,
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error || "Item estimasi gagal dihapus.", "error");
        return;
      }
      toast("Item estimasi dihapus.", "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Item estimasi belum terhapus.", "error");
    } finally {
      setDeletingItemId(null);
    }
  };

  const handlePartSelect = (partNumber: string) => {
    if (!partNumber) {
      setEstimate((prev) => ({ ...prev, partNumber: "" }));
      return;
    }
    const part = parts.find((p) => p.partNumber === partNumber);
    setEstimate((prev) => ({
      ...prev,
      partNumber,
      description: part?.name ?? prev.description,
      unitPrice: part ? String(part.price) : prev.unitPrice,
    }));
    setEstimateErrors((prev) => {
      const next = { ...prev };
      delete next.description;
      delete next.unitPrice;
      return next;
    });
  };

  /* ---------- Render states ---------- */
  if (loading) return <OrderSkeleton />;

  if (notFound) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center">
          <h1 className="display-md">Work order tidak ditemukan</h1>
          <p className="lead mt-[var(--space-s)]">Booking ini mungkin sudah dihapus atau tautannya tidak berlaku.</p>
          <Link href="/admin" className="btn btn-primary mt-[var(--space-m)]">
            <ArrowLeft size={17} aria-hidden="true" /> Kembali ke dashboard
          </Link>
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
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Work order gagal dimuat</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
            <button type="button" onClick={() => void load()} className="btn btn-primary">
              <RefreshCw size={16} aria-hidden="true" /> Coba lagi
            </button>
            <Link href="/admin" className="btn btn-secondary">
              Kembali ke dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (wrongDealer) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[640px] p-[var(--space-l)] text-center" role="alert">
          <ShieldCheck size={30} className="mx-auto text-accent-text" aria-hidden="true" />
          <h1 className="display-md mt-[var(--space-m)]">Work order ini milik dealer lain</h1>
          <p className="lead mt-[var(--space-s)]">
            Anda masuk sebagai admin <strong className="text-ink">{dealerName}</strong>, sedangkan booking ini berasal dari{" "}
            <strong className="text-ink">{booking.dealer.name}</strong>. Setiap dealer hanya dapat mengelola work order cabangnya
            sendiri.
          </p>
          <div className="mt-[var(--space-m)] flex flex-wrap justify-center gap-[var(--space-xs)]">
            <Link href="/admin" className="btn btn-primary">
              <ArrowLeft size={17} aria-hidden="true" /> Dashboard {dealerName}
            </Link>
            <Link href="/masuk?peran=admin&next=/admin" className="btn btn-secondary">
              Ganti dealer
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const current = booking.status;
  const allowedNext = ADMIN_NEXT_STATUSES[current] ?? [];
  const isPendingStock = current === "PENDING_STOCK_CHECK";
  const isWaitingApproval = current === "WAITING_APPROVAL";
  const isCompleted = current === "COMPLETED";
  const estimateStatus = workOrder?.additionalEstimateStatus ?? "NONE";
  const items = workOrder?.estimateItems ?? [];
  const addTotal = additionalTotal(booking);
  const canEditEstimate = Boolean(workOrder && ["DIAGNOSING", "WAITING_APPROVAL"].includes(current));
  const canSendEstimate = allowedNext.includes("WAITING_APPROVAL");
  const aging =
    workOrder?.waitingPartsAt && current === "WAITING_PARTS"
      ? Math.max(0, Math.floor((Date.now() - new Date(workOrder.waitingPartsAt).getTime()) / 86400000))
      : null;
  const events = workOrder?.events ?? [];
  const noteDirty = techNote !== (workOrder?.technicianNote ?? "");
  const stockForAction = data?.partsCheck ?? null;

  return (
    <div className="border-b border-line bg-base">
      {/* Header */}
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <div className="flex flex-wrap items-center justify-between gap-[var(--space-xs)]">
            <Link href="/admin" className="link-arrow">
              <ArrowLeft size={16} aria-hidden="true" /> Dashboard {dealerName}
            </Link>
            <button type="button" onClick={() => void load(true)} className="btn btn-ghost btn-sm" disabled={refreshing} aria-busy={refreshing}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> {refreshing ? "Memperbarui…" : "Muat ulang"}
            </button>
          </div>

          <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                <span className="font-mono text-[length:var(--step--1)] font-medium tracking-[0.04em] text-ink-3">{booking.code}</span>
                <StatusBadge status={current} />
                {aging !== null && (
                  <span className="badge badge-red">Aging WIP {aging} hari</span>
                )}
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">{booking.service.name}</h1>
              <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                <span className="font-semibold text-ink">{booking.riderName}</span>
                <span>{formatDateLong(booking.date)} · {booking.timeSlot} WIB</span>
                <span>{booking.motorcycle.model} {booking.motorcycle.year}{booking.motorcycle.plateNumber ? ` · ${booking.motorcycle.plateNumber}` : ""}</span>
              </p>
            </div>
            <div className="border-l-[4px] border-accent bg-base px-[var(--space-m)] py-[var(--space-s)]">
              <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.12em] text-ink-3">Status work order</p>
              <p className="mt-1 font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{STATUS_LABELS[current]}</p>
              <p className="mt-1 max-w-[34ch] text-[length:var(--step--1)] leading-snug text-ink-2">{STATUS_HINTS[current]}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-xl)]">
        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          {/* ---------------- Kolom utama ---------------- */}
          <div className="flex flex-col gap-[var(--space-l)] lg:col-span-8">
            {/* Aksi status */}
            <section className="card overflow-hidden" aria-labelledby="aksi-heading">
              <div className="hazard" aria-hidden="true" />
              <div className="p-[var(--space-m)] sm:p-[var(--space-l)]">
                <p className="eyebrow">Kontrol work order</p>
                <h2 id="aksi-heading" className="display-md mt-[var(--space-xs)]">
                  {isCompleted
                    ? "Servis selesai"
                    : isWaitingApproval
                      ? "Menunggu keputusan rider"
                      : isPendingStock
                        ? "Konfirmasi ketersediaan stok"
                        : "Langkah berikutnya"}
                </h2>

                {isCompleted && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--success)] bg-[color:var(--success-bg)] p-[var(--space-s)] text-[color:var(--success)]">
                    <CheckCircle2 size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p className="text-[length:var(--step-0)] leading-relaxed">
                      Work order selesai pada {workOrder?.completedAt ? formatDateTime(workOrder.completedAt) : "—"}. Stok part yang
                      dialokasikan sudah dikonsumsi dan bay kembali tersedia. Riwayat tersimpan di VIN{" "}
                      <span className="font-mono">{booking.motorcycle.vin}</span>.
                    </p>
                  </div>
                )}

                {isWaitingApproval && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                    <Clock size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Estimasi tambahan senilai {formatRupiah(addTotal)} sudah dikirim ke rider.</p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                        Work order akan otomatis lanjut ke <strong>Dikerjakan</strong> setelah rider menyetujui atau menolak. Anda
                        tetap bisa menambah atau menghapus item selama rider belum memutuskan; rider selalu melihat versi terbaru.
                        Minta rider membuka menu Lacak Servis atau muat ulang halaman mereka.
                      </p>
                    </div>
                  </div>
                )}

                {isPendingStock && (
                  <div className="mt-[var(--space-m)]">
                    <div className="border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                      <p className="text-[length:var(--step-0)] font-semibold">
                        {stockForAction?.status === "available"
                          ? "Stok part kini tersedia di dealer ini. Booking siap dikonfirmasi."
                          : stockForAction?.status === "transfer_needed"
                            ? `Stok dealer ini belum cukup. Tersedia di cabang lain — estimasi transfer ${stockForAction.leadTimeDays} hari.`
                            : `Stok belum tersedia di seluruh cabang — estimasi inden ${stockForAction?.leadTimeDays ?? booking.leadTimeDays ?? 14} hari.`}
                      </p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                        {stockForAction?.status === "available"
                          ? "Klik konfirmasi untuk memeriksa ulang sisa bay & slot, lalu mengalokasikan stok bebas untuk booking ini."
                          : "Konfirmasi hanya berhasil bila seluruh part tersedia di dealer ini, sisa bay cukup, dan slot jam belum penuh. Jika belum, status tetap Menunggu Stok dan data stok diperbarui."}
                      </p>
                    </div>
                    {stockForAction?.status === "transfer_needed" && (
                      <div className="mt-[var(--space-s)] border border-line bg-base p-[var(--space-s)]">
                        <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-3">Opsi transfer stok</p>
                        <ul className="mt-[var(--space-2xs)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step--1)]">
                          {stockForAction.items
                            .filter((item) => item.status === "transfer_needed")
                            .flatMap((item) =>
                              item.alternative_dealers.slice(0, 2).map((alt) => (
                                <li key={`${item.part_number}-${alt.dealer_id}`} className="flex flex-wrap justify-between gap-x-[var(--space-s)] gap-y-0.5">
                                  <span>
                                    <strong className="font-semibold text-ink">{item.name}</strong>{" "}
                                    <span className="font-mono text-[length:var(--step--2)] text-ink-3">{item.part_number}</span>
                                  </span>
                                  <span className="text-ink-2">
                                    {alt.dealer_name} · {alt.available_qty} unit · ± {alt.transfer_days} hari
                                  </span>
                                </li>
                              )),
                            )}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {!isCompleted && !isWaitingApproval && (
                  <>
                    {allowedNext.length > 0 && (
                      <div className="mt-[var(--space-l)]">
                        <label htmlFor="status-note" className="field-label mb-[var(--space-2xs)]">
                          Catatan perubahan status <span className="optional">(opsional, tampil di linimasa rider)</span>
                        </label>
                        <input
                          id="status-note"
                          type="text"
                          className="input"
                          maxLength={300}
                          placeholder={
                            isPendingStock
                              ? "Contoh: Transfer part dari cabang lain sudah tiba."
                              : current === "DIAGNOSING"
                                ? "Contoh: Ditemukan kampas rem belakang aus 90%."
                                : "Contoh: Motor selesai QC dan sudah dicuci."
                          }
                          value={statusNote}
                          onChange={(event) => setStatusNote(event.target.value)}
                        />
                      </div>
                    )}

                    <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
                      {allowedNext.map((target, index) => {
                        const needsEstimate = target === "WAITING_APPROVAL";
                        const blocked = needsEstimate && items.length === 0;
                        const primary = index === 0 && !needsEstimate;
                        return (
                          <button
                            key={target}
                            type="button"
                            onClick={() => void transition(target)}
                            disabled={actionBusy !== null || blocked}
                            aria-busy={actionBusy === target}
                            title={blocked ? "Tambahkan minimal satu item estimasi terlebih dahulu." : undefined}
                            className={`btn ${primary ? "btn-primary" : needsEstimate ? "btn-primary" : "btn-secondary"}`}
                          >
                            {actionBusy === target ? (
                              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                            ) : needsEstimate ? (
                              <ReceiptText size={17} aria-hidden="true" />
                            ) : (
                              <ArrowRight size={17} aria-hidden="true" />
                            )}
                            {actionBusy === target ? "Memproses…" : actionLabel(current, target)}
                            {target === "WAITING_APPROVAL" && items.length > 0 ? ` (${items.length} item)` : ""}
                          </button>
                        );
                      })}
                    </div>

                    {allowedNext.includes("WAITING_APPROVAL") && items.length === 0 && (
                      <p className="mt-[var(--space-xs)] flex items-start gap-1.5 text-[length:var(--step--1)] text-ink-3">
                        <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                        Tombol kirim estimasi aktif setelah Anda menambahkan minimal satu item temuan di bawah.
                      </p>
                    )}

                    {current === "DIAGNOSING" && (
                      <p className="mt-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                        Tanpa temuan tambahan? Pilih <strong className="font-semibold text-ink-2">Lanjut kerjakan tanpa temuan</strong>.
                        Bila unit perlu menunggu part, pilih <strong className="font-semibold text-ink-2">Tandai menunggu part</strong>{" "}
                        agar aging WIP tercatat. Untuk biaya tambahan, tambahkan item estimasi lalu kirim ke rider.
                      </p>
                    )}
                    {current === "CONFIRMED" && (
                      <p className="mt-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                        Lakukan check-in saat motor tiba di dealer. Work order dan linimasa baru dibuat setelah check-in.
                      </p>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Estimasi tambahan */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="estimasi-tambahan-heading">
              <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Temuan teknisi</p>
                  <h2 id="estimasi-tambahan-heading" className="display-md mt-[var(--space-2xs)]">
                    Estimasi biaya tambahan
                  </h2>
                </div>
                {workOrder && items.length > 0 && (
                  <span className={`badge ${estimateStatus === "PENDING" ? "badge-amber" : estimateStatus === "APPROVED" ? "badge-green" : "badge-red"}`}>
                    {estimateStatus === "PENDING" ? "Menunggu rider" : estimateStatus === "APPROVED" ? "Disetujui rider" : "Ditolak rider"}
                  </span>
                )}
              </div>

              {!workOrder ? (
                <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  Estimasi tambahan dapat diisi setelah motor check-in dan work order dibuat. Saat ini booking berstatus{" "}
                  <strong className="text-ink">{STATUS_LABELS[current]}</strong>.
                </p>
              ) : (
                <>
                  {items.length === 0 ? (
                    <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      Belum ada temuan tambahan. {canEditEstimate ? "Tambahkan item jasa atau part di bawah bila teknisi menemukan hal di luar lingkup awal." : ""}
                    </p>
                  ) : (
                    <div className="mt-[var(--space-m)] overflow-x-auto">
                      <table className="w-full min-w-[520px] border-collapse text-left text-[length:var(--step--1)]">
                        <caption className="sr-only">Rincian estimasi biaya tambahan</caption>
                        <thead>
                          <tr className="border-b border-line-strong">
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Jenis</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Temuan</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Qty</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Harga</th>
                            <th scope="col" className="py-[var(--space-2xs)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Subtotal</th>
                            {canEditEstimate && estimateStatus === "PENDING" && (
                              <th scope="col" className="py-[var(--space-2xs)] pl-[var(--space-s)] text-right">
                                <span className="sr-only">Hapus</span>
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={item.id} className="border-b border-line align-top">
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)]">
                                <span className="tag">{item.kind === "JASA" ? "Jasa" : "Part"}</span>
                              </td>
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)]">
                                <span className="font-semibold text-ink">{item.description}</span>
                                {item.partNumber && <span className="mt-0.5 block font-mono text-[length:var(--step--2)] text-ink-3">{item.partNumber}</span>}
                              </td>
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)] text-right font-mono">{item.qty}</td>
                              <td className="whitespace-nowrap py-[var(--space-xs)] pr-[var(--space-s)] text-right text-ink-2">{formatRupiah(item.unitPrice)}</td>
                              <td className="whitespace-nowrap py-[var(--space-xs)] text-right font-semibold text-ink">{formatRupiah(item.unitPrice * item.qty)}</td>
                              {canEditEstimate && estimateStatus === "PENDING" && (
                                <td className="py-[var(--space-xs)] pl-[var(--space-s)] text-right">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteEstimateItem(item.id)}
                                    disabled={deletingItemId !== null}
                                    className="inline-flex h-10 w-10 items-center justify-center text-ink-3 transition-colors hover:bg-[color:var(--danger-bg)] hover:text-[color:var(--danger-text)]"
                                    aria-label={`Hapus item ${item.description}`}
                                    title="Hapus item"
                                  >
                                    {deletingItemId === item.id ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={canEditEstimate && estimateStatus === "PENDING" ? 4 : 4} className="py-[var(--space-s)] pr-[var(--space-s)] text-right font-display text-[length:var(--step-1)] font-bold uppercase">
                              Total tambahan
                            </th>
                            <td className="whitespace-nowrap py-[var(--space-s)] text-right font-display text-[length:var(--step-2)] font-extrabold text-accent-text" colSpan={canEditEstimate && estimateStatus === "PENDING" ? 2 : 1}>
                              {formatRupiah(addTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  {canEditEstimate ? (
                    <form onSubmit={handleAddEstimate} noValidate className="mt-[var(--space-l)] border-t border-line pt-[var(--space-l)]">
                      <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                        {items.length === 0 ? "Tambah temuan" : "Tambah item lain"}
                      </h3>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                        {current === "DIAGNOSING"
                          ? "Item pertama yang ditambahkan akan otomatis mengirim estimasi ke rider dan mengubah status menjadi Menunggu Persetujuan."
                          : "Item baru langsung memperbarui estimasi yang dilihat rider. Rider dapat menyetujui atau menolak keseluruhan estimasi."}
                      </p>

                      <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] sm:grid-cols-2">
                        <div className="field">
                          <label htmlFor="estimate-kind">Jenis biaya</label>
                          <select
                            id="estimate-kind"
                            className="select"
                            value={estimate.kind}
                            onChange={(event) => {
                              const kind = event.target.value as "JASA" | "PART";
                              setEstimate((prev) => ({
                                ...prev,
                                kind,
                                ...(kind === "JASA" ? { partNumber: "" } : {}),
                              }));
                            }}
                            disabled={estimateBusy}
                          >
                            <option value="JASA">Jasa — tenaga kerja</option>
                            <option value="PART">Part — suku cadang</option>
                          </select>
                        </div>

                        {estimate.kind === "PART" && (
                          <div className="field">
                            <label htmlFor="estimate-partNumber">
                              Part dari katalog <span className="optional">(opsional)</span>
                            </label>
                            <select
                              id="estimate-partNumber"
                              className="select"
                              value={estimate.partNumber}
                              onChange={(event) => handlePartSelect(event.target.value)}
                              disabled={estimateBusy}
                            >
                              <option value="">— Isi manual tanpa nomor part —</option>
                              {parts.map((part) => (
                                <option key={part.partNumber} value={part.partNumber}>
                                  {part.partNumber} — {part.name}
                                </option>
                              ))}
                            </select>
                            <p className="field-hint">Pilih part untuk mengisi deskripsi &amp; harga otomatis.</p>
                          </div>
                        )}

                        <div className={`field ${estimate.kind === "PART" ? "sm:col-span-2" : ""}`}>
                          <label htmlFor="estimate-description">Deskripsi temuan</label>
                          <input
                            id="estimate-description"
                            type="text"
                            className="input"
                            maxLength={160}
                            placeholder={estimate.kind === "PART" ? "Contoh: Kampas rem belakang — Genuine" : "Contoh: Bongkar & ganti kampas rem belakang"}
                            value={estimate.description}
                            onChange={(event) => {
                              setEstimate((prev) => ({ ...prev, description: event.target.value }));
                              setEstimateErrors((prev) => ({ ...prev, description: "" }));
                            }}
                            aria-invalid={estimateErrors.description ? "true" : undefined}
                            aria-describedby={estimateErrors.description ? "estimate-description-error" : undefined}
                            disabled={estimateBusy}
                          />
                          {estimateErrors.description && (
                            <p id="estimate-description-error" className="field-error" role="alert">
                              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.description}
                            </p>
                          )}
                        </div>

                        <div className="field">
                          <label htmlFor="estimate-qty">Qty</label>
                          <input
                            id="estimate-qty"
                            type="text"
                            inputMode="numeric"
                            className="input"
                            value={estimate.qty}
                            onChange={(event) => {
                              setEstimate((prev) => ({ ...prev, qty: event.target.value.replace(/\D/g, "").slice(0, 2) }));
                              setEstimateErrors((prev) => ({ ...prev, qty: "" }));
                            }}
                            aria-invalid={estimateErrors.qty ? "true" : undefined}
                            aria-describedby={estimateErrors.qty ? "estimate-qty-error" : undefined}
                            disabled={estimateBusy}
                          />
                          {estimateErrors.qty && (
                            <p id="estimate-qty-error" className="field-error" role="alert">
                              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.qty}
                            </p>
                          )}
                        </div>

                        <div className="field">
                          <label htmlFor="estimate-unitPrice">Harga satuan (Rp)</label>
                          <input
                            id="estimate-unitPrice"
                            type="text"
                            inputMode="numeric"
                            className="input"
                            placeholder="250000"
                            value={estimate.unitPrice}
                            onChange={(event) => {
                              setEstimate((prev) => ({ ...prev, unitPrice: event.target.value.replace(/\D/g, "").slice(0, 12) }));
                              setEstimateErrors((prev) => ({ ...prev, unitPrice: "" }));
                            }}
                            aria-invalid={estimateErrors.unitPrice ? "true" : undefined}
                            aria-describedby={estimateErrors.unitPrice ? "estimate-unitPrice-error" : "estimate-unitPrice-hint"}
                            disabled={estimateBusy}
                          />
                          {estimateErrors.unitPrice ? (
                            <p id="estimate-unitPrice-error" className="field-error" role="alert">
                              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.unitPrice}
                            </p>
                          ) : (
                            <p id="estimate-unitPrice-hint" className="field-hint">
                              {estimate.unitPrice ? `= ${formatRupiah(Number(estimate.unitPrice) * Math.max(1, Number(estimate.qty) || 1))} untuk ${Math.max(1, Number(estimate.qty) || 1)} item` : "Masukkan angka tanpa titik atau Rp."}
                            </p>
                          )}
                        </div>
                      </div>

                      <button type="submit" className="btn btn-invert mt-[var(--space-m)]" disabled={estimateBusy} aria-busy={estimateBusy}>
                        {estimateBusy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                        {estimateBusy
                          ? "Menyimpan…"
                          : current === "DIAGNOSING"
                            ? "Tambah & kirim ke rider"
                            : "Tambah ke estimasi"}
                      </button>
                    </form>
                  ) : (
                    <p className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] text-ink-3">
                      {estimateStatus === "APPROVED" && "Rider sudah menyetujui estimasi ini. Rincian tidak dapat diubah lagi."}
                      {estimateStatus === "REJECTED" && "Rider menolak estimasi ini. Rincian tidak dapat diubah lagi."}
                      {!["APPROVED", "REJECTED"].includes(estimateStatus) && "Rincian estimasi tidak dapat diubah pada status work order ini."}
                    </p>
                  )}
                </>
              )}
            </section>

            {/* Catatan teknisi */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="catatan-teknisi-admin-heading">
              <p className="eyebrow">Komunikasi ke rider</p>
              <h2 id="catatan-teknisi-admin-heading" className="display-md mt-[var(--space-2xs)]">
                Catatan teknisi
              </h2>
              {!workOrder ? (
                <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  Catatan teknisi dapat diisi setelah motor check-in.
                </p>
              ) : (
                <>
                  <label htmlFor="technician-note" className="sr-only">
                    Catatan teknisi untuk rider
                  </label>
                  <textarea
                    id="technician-note"
                    className="textarea mt-[var(--space-m)]"
                    rows={4}
                    maxLength={2000}
                    placeholder="Contoh: Oli mesin & filter sudah diganti. Rem belakang perlu perhatian, estimasi tambahan sudah dikirim."
                    value={techNote}
                    onChange={(event) => setTechNote(event.target.value)}
                    aria-describedby="technician-note-hint"
                    disabled={noteSaving}
                  />
                  <div className="mt-[var(--space-xs)] flex flex-col gap-[var(--space-xs)] sm:flex-row sm:items-center sm:justify-between">
                    <p id="technician-note-hint" className="text-[length:var(--step--1)] text-ink-3">
                      {techNote.length}/2000 karakter · {noteDirty ? "Ada perubahan belum disimpan." : "Tersimpan."}
                    </p>
                    <button type="button" onClick={() => void saveTechNote()} className="btn btn-secondary btn-sm shrink-0" disabled={!noteDirty || noteSaving} aria-busy={noteSaving}>
                      {noteSaving ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
                      {noteSaving ? "Menyimpan…" : "Simpan catatan teknisi"}
                    </button>
                  </div>
                </>
              )}
            </section>

            {/* Linimasa / audit trail */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="linimasa-admin-heading">
              <p className="eyebrow">Jejak audit</p>
              <h2 id="linimasa-admin-heading" className="display-md mt-[var(--space-2xs)]">
                Linimasa work order
              </h2>
              {events.length === 0 ? (
                <p className="mt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  Belum ada aktivitas work order. Linimasa akan terisi otomatis saat motor check-in dan setiap status berubah.
                </p>
              ) : (
                <ol className="mt-[var(--space-m)]">
                  {events.map((event, index) => (
                    <li key={event.id} className="relative pb-[var(--space-m)] pl-[var(--space-xl)] last:pb-0">
                      {index < events.length - 1 && <span className="absolute left-[7px] top-[20px] h-[calc(100%-16px)] w-[2px] bg-line" aria-hidden="true" />}
                      <span className={`absolute left-0 top-[5px] h-4 w-4 rounded-full border-2 border-surface ${index === 0 ? "bg-accent" : "bg-line-strong"}`} aria-hidden="true" />
                      <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                        <p className="font-semibold leading-none text-ink">{STATUS_LABELS[event.status] ?? event.status}</p>
                        {index === 0 && <span className="tag border-accent text-accent-text">Terbaru</span>}
                      </div>
                      {event.note && <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">{event.note}</p>}
                      <p className="mt-1 text-[length:var(--step--2)] uppercase tracking-[0.06em] text-ink-3">
                        {formatDateTime(event.createdAt)} · {event.actor}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {/* ---------------- Sidebar ---------------- */}
          <aside className="flex flex-col gap-[var(--space-m)] lg:col-span-4">
            {/* Pelanggan & motor */}
            <section className="card overflow-hidden" aria-labelledby="pelanggan-heading">
              <div className="hazard" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Pelanggan &amp; motor</p>
                <h2 id="pelanggan-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                  {booking.riderName}
                </h2>
                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)] text-[length:var(--step--1)]">
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <Phone size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div>
                      <dt className="text-ink-3">Telepon / WhatsApp</dt>
                      <dd className="font-semibold text-ink">
                        {booking.riderPhone ? (
                          <a href={`tel:${booking.riderPhone.replace(/[^\d+]/g, "")}`} className="underline decoration-line underline-offset-4 hover:text-accent-text">
                            {booking.riderPhone}
                          </a>
                        ) : (
                          "Tidak diisi"
                        )}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <UserRound size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div className="min-w-0">
                      <dt className="text-ink-3">Motor</dt>
                      <dd className="font-semibold text-ink">
                        {booking.motorcycle.model} {booking.motorcycle.year}
                      </dd>
                      <dd className="mt-0.5 break-all font-mono text-[length:var(--step--2)] text-ink-2">VIN {booking.motorcycle.vin}</dd>
                      <dd className="mt-0.5 text-ink-2">
                        {booking.motorcycle.plateNumber || "Tanpa nomor polisi"} · {booking.motorcycle.sourceType}
                        {booking.mileageAtService != null ? ` · ${new Intl.NumberFormat("id-ID").format(booking.mileageAtService)} km` : ""}
                      </dd>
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

            {/* Stok part */}
            <section className="card p-[var(--space-m)]" aria-labelledby="stok-part-heading">
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow eyebrow-plain">Jaringan cabang</p>
                  <h2 id="stok-part-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                    Stok part
                  </h2>
                </div>
                <Package size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                Stok bebas saat ini di {booking.dealer.shortName} dan cabang lain untuk paket {booking.service.name}.
              </p>

              {!stockForAction ? (
                <p className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-3">Data stok belum tersedia.</p>
              ) : stockForAction.items.length === 0 ? (
                <p className="mt-[var(--space-s)] border border-dashed border-line-strong p-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
                  Paket ini tidak memerlukan part khusus. Pengecekan stok tidak diperlukan.
                </p>
              ) : (
                <ul className="mt-[var(--space-s)] border-t border-line">
                  {stockForAction.items.map((item) => (
                    <li key={item.part_number} className="border-b border-line py-[var(--space-s)] last:border-b-0">
                      <div className="flex items-start justify-between gap-[var(--space-s)]">
                        <div>
                          <p className="font-semibold leading-snug text-ink">{item.name}</p>
                          <p className="mt-0.5 font-mono text-[length:var(--step--2)] text-ink-3">
                            {item.part_number} · butuh {item.qty}
                          </p>
                        </div>
                        <span className={`badge shrink-0 ${item.status === "available" ? "badge-green" : item.status === "transfer_needed" ? "badge-amber" : "badge-red"}`}>
                          {item.status === "available" ? "Tersedia" : item.status === "transfer_needed" ? "Transfer" : "Inden"}
                        </span>
                      </div>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                        Stok bebas di sini: <strong className="font-semibold text-ink">{item.selected_dealer_stock}</strong>
                        <span className="text-ink-3"> (total {item.stock_qty}, dipesan {item.reserved_qty})</span>
                        {item.status === "backorder" && <> · estimasi inden {item.lead_time_days} hari</>}
                      </p>
                      {item.status !== "available" && (
                        <div className="mt-[var(--space-2xs)] bg-base p-[var(--space-2xs)] text-[length:var(--step--1)] leading-snug">
                          {item.alternative_dealers.length === 0 ? (
                            <p className="text-ink-3">Tidak ada cabang lain dengan stok bebas yang cukup.</p>
                          ) : (
                            <>
                              <p className="font-semibold uppercase tracking-[0.06em] text-ink-3">Cabang alternatif</p>
                              <ul className="mt-1 flex flex-col gap-1">
                                {item.alternative_dealers.slice(0, 3).map((alt) => (
                                  <li key={alt.dealer_id} className="flex flex-wrap justify-between gap-x-[var(--space-s)] text-ink-2">
                                    <span>{alt.dealer_name} <span className="text-ink-3">· {alt.city}</span></span>
                                    <span className="whitespace-nowrap font-medium text-ink">{alt.available_qty} unit · ± {alt.transfer_days} hari</span>
                                  </li>
                                ))}
                              </ul>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-[var(--space-s)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
                {PART_STATUS_LABELS.transfer_needed}: stok dealer ini kurang, tetapi cabang lain memiliki stok bebas.{" "}
                {PART_STATUS_LABELS.backorder}: tidak ada cabang yang bisa transfer.
              </p>
            </section>

            {/* Ringkasan biaya */}
            <section className="card p-[var(--space-m)]" aria-labelledby="biaya-admin-heading">
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow eyebrow-plain">Ringkasan biaya</p>
                  <h2 id="biaya-admin-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                    Estimasi
                  </h2>
                </div>
                <ReceiptText size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step--1)]">
                <div className="flex justify-between gap-[var(--space-s)]">
                  <dt className="text-ink-2">Estimasi awal</dt>
                  <dd className="font-semibold text-ink">{formatRupiah(booking.estimatedTotal)}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)]">
                  <dt className="text-ink-2">Tambahan ({estimateStatus === "APPROVED" ? "disetujui" : estimateStatus === "PENDING" ? "menunggu" : estimateStatus === "REJECTED" ? "ditolak" : "belum ada"})</dt>
                  <dd className="font-semibold text-ink">{formatRupiah(addTotal)}</dd>
                </div>
                <div className="mt-[var(--space-2xs)] flex items-baseline justify-between gap-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                  <dt className="font-display text-[length:var(--step-1)] font-bold uppercase">Total bila disetujui</dt>
                  <dd className="font-display text-[length:var(--step-2)] font-extrabold leading-none text-accent-text">
                    {formatRupiah(booking.estimatedTotal + addTotal)}
                  </dd>
                </div>
              </dl>
              <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
                Harga part mengikuti katalog saat booking dibuat. Pembayaran dicatat di kasir dealer setelah servis selesai.
              </p>
            </section>

            <div className="flex items-start gap-[var(--space-2xs)] px-[var(--space-2xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
              <Wrench size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                Admin bertindak sebagai <strong className="font-semibold text-ink-2">{dealerName}</strong>. Setiap perubahan status
                langsung terlihat oleh rider di halaman Lacak Servis.
              </p>
            </div>
          </aside>
        </div>
      </div>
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
