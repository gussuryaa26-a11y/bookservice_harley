"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  LoaderCircle,
  Phone,
  Plus,
  ReceiptText,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserRound,
  Wrench,
  XCircle,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import {
  ADMIN_NEXT_STATUSES,
  formatDateLong,
  formatDateTime,
  formatRupiah,
  SHOP_INFO,
  STATUS_ACTION_LABELS,
  STATUS_HINTS,
  STATUS_LABELS,
} from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

type EstimateForm = { kind: "JASA" | "PART"; description: string; qty: string; unitPrice: string };
const EMPTY_ESTIMATE: EstimateForm = { kind: "JASA", description: "", qty: "1", unitPrice: "" };

const NEXT_ACTION_LABEL: Record<string, Record<string, string>> = {
  DIAGNOSING: { IN_PROGRESS: "Lanjut kerjakan tanpa temuan", WAITING_APPROVAL: "Kirim estimasi ke rider" },
};

function actionLabel(current: string, target: string): string {
  return NEXT_ACTION_LABEL[current]?.[target] ?? STATUS_ACTION_LABELS[target] ?? STATUS_LABELS[target] ?? target;
}

function additionalTotal(booking: BookingApiItem): number {
  return (booking.workOrder?.estimateItems ?? []).reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
}

function OrderSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat booking">
      <div className="skeleton h-4 w-36" />
      <div className="skeleton mt-[var(--space-m)] h-10 w-[62%] max-w-[520px]" />
      <div className="skeleton mt-[var(--space-s)] h-5 w-[46%] max-w-[380px]" />
      <div className="mt-[var(--space-l)] grid gap-[var(--space-l)] lg:grid-cols-12">
        <div className="flex flex-col gap-[var(--space-m)] lg:col-span-8">
          <div className="skeleton h-[200px] w-full" />
          <div className="skeleton h-[300px] w-full" />
        </div>
        <div className="lg:col-span-4"><div className="skeleton h-[420px] w-full" /></div>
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

  const [techNote, setTechNote] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const [estimate, setEstimate] = useState<EstimateForm>(EMPTY_ESTIMATE);
  const [estimateErrors, setEstimateErrors] = useState<Record<string, string>>({});
  const [estimateBusy, setEstimateBusy] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-admin-pin": SHOP_INFO.adminPinDemo, "x-dealer-id": dealerId ?? "" }),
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
        const json = (await res.json()) as { booking: BookingApiItem };
        setBooking(json.booking);
        if (!silent) {
          setTechNote(json.booking.workOrder?.technicianNote ?? "");
          setDecisionReason(json.booking.statusReason ?? "");
          setStatusNote("");
          setDecisionError("");
        }
        setError("");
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

  const patchBooking = async (body: Record<string, unknown>): Promise<boolean> => {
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

  /* ---------- Aksi status work order reguler ---------- */
  const transition = async (target: string) => {
    setActionBusy(target);
    try {
      const ok = await patchBooking({ status: target, eventNote: statusNote.trim() || undefined });
      if (!ok) return;
      setStatusNote("");
      setDecisionError("");
      toast(`Status diperbarui menjadi ${STATUS_LABELS[target] ?? target}.`, "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Status belum berubah — silakan coba lagi.", "error");
    } finally {
      setActionBusy(null);
    }
  };

  /* ---------- Keputusan dealer: konfirmasi / pending / batalkan ---------- */
  const decide = async (target: "CONFIRMED" | "PENDING" | "CANCELLED") => {
    if (!booking) return;
    const reason = decisionReason.trim();
    if (target === "CANCELLED" && reason.length < 3) {
      setDecisionError("Alasan pembatalan wajib diisi (minimal 3 karakter).");
      document.getElementById("decision-reason")?.focus();
      return;
    }
    setDecisionError("");
    setActionBusy(target);
    try {
      const ok = await patchBooking({
        status: target,
        reason: target === "CONFIRMED" ? undefined : reason || undefined,
      });
      if (!ok) return;
      cancelDialogRef.current?.close();
      if (target === "CONFIRMED") {
        setDecisionReason("");
        toast("Booking dikonfirmasi. Slot bay sekarang terkunci untuk rider.", "success");
      } else if (target === "PENDING") {
        toast(booking.status === "PENDING" ? "Alasan pending diperbarui." : "Booking ditetapkan Pending dan bay dilepas.", "success");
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
    if (decisionReason.trim().length < 3) {
      setDecisionError("Alasan pembatalan wajib diisi (minimal 3 karakter), misalnya “suku cadang tidak tersedia”.");
      document.getElementById("decision-reason")?.focus();
      return;
    }
    setDecisionError("");
    cancelDialogRef.current?.showModal();
  };

  /* ---------- Simpan catatan teknisi ---------- */
  const saveTechNote = async () => {
    if (!booking) return;
    setNoteSaving(true);
    try {
      const ok = await patchBooking({ technicianNote: techNote });
      if (!ok) return;
      toast("Catatan teknisi tersimpan dan terlihat oleh rider.", "success");
      await load(true);
    } catch {
      toast("Server tidak dapat dihubungi. Catatan teknisi belum tersimpan.", "error");
    } finally {
      setNoteSaving(false);
    }
  };

  /* ---------- Tambah / hapus item estimasi ---------- */
  const handleAddEstimate = async (event: FormEvent) => {
    event.preventDefault();
    if (!booking?.workOrder) return;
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
      const res = await fetch(`/api/work-orders/${booking.workOrder.id}/estimate-items`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: estimate.kind,
          description: estimate.description.trim(),
          qty,
          unitPrice: Math.round(unitPrice),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.errors) setEstimateErrors(json.errors as Record<string, string>);
        toast(json.error || "Item estimasi gagal ditambahkan.", "error");
        return;
      }
      const wasDiagnosing = booking.status === "DIAGNOSING";
      setEstimate(EMPTY_ESTIMATE);
      setEstimateErrors({});
      toast(
        wasDiagnosing ? "Estimasi tambahan dikirim ke rider. Menunggu persetujuan." : "Item ditambahkan ke estimasi. Rider melihat versi terbaru.",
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
    if (!booking?.workOrder) return;
    setDeletingItemId(itemId);
    try {
      const res = await fetch(`/api/work-orders/${booking.workOrder.id}/estimate-items/${itemId}`, { method: "DELETE", headers });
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

  /* ---------- Render states ---------- */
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
            Anda masuk sebagai admin <strong className="text-ink">{dealerName}</strong>, sedangkan booking ini berasal dari{" "}
            <strong className="text-ink">{booking.dealer.name}</strong>.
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
  const workOrder = booking.workOrder;
  const allowedNext = ADMIN_NEXT_STATUSES[current] ?? [];
  const isCompleted = current === "COMPLETED";
  const isCancelled = current === "CANCELLED";
  const isWaitingApproval = current === "WAITING_APPROVAL";
  const canConfirm = current === "PENDING";
  const canSetPending = ["PENDING", "CONFIRMED"].includes(current);
  const canCancel = ["PENDING", "CONFIRMED", "CHECKED_IN", "DIAGNOSING"].includes(current);
  const showDecisionPanel = canConfirm || canSetPending || canCancel;
  const estimateStatus = workOrder?.additionalEstimateStatus ?? "NONE";
  const items = workOrder?.estimateItems ?? [];
  const addTotal = additionalTotal(booking);
  const canEditEstimate = Boolean(workOrder && ["DIAGNOSING", "WAITING_APPROVAL"].includes(current));
  const events = workOrder?.events ?? [];
  const noteDirty = techNote !== (workOrder?.technicianNote ?? "");
  const cancelledAt = booking.cancelledAt ? formatDateTime(booking.cancelledAt) : null;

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
                <span>{formatDateLong(booking.date)} · {booking.timeSlot} WIB</span>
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
            {/* ---------- Kontrol booking ---------- */}
            <section className="card overflow-hidden" aria-labelledby="aksi-heading">
              <div className="h-[3px] bg-accent" aria-hidden="true" />
              <div className="p-[var(--space-m)] sm:p-[var(--space-l)]">
                <p className="eyebrow">Kontrol booking</p>
                <h2 id="aksi-heading" className="display-md mt-[var(--space-xs)]">
                  {isCompleted ? "Servis selesai" : isCancelled ? "Booking dibatalkan" : isWaitingApproval ? "Menunggu keputusan rider" : canConfirm ? "Konfirmasi booking" : "Langkah berikutnya"}
                </h2>

                {isCompleted && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-[color:var(--success)] bg-[color:var(--success-bg)] p-[var(--space-s)] text-[color:var(--success)]">
                    <CheckCircle2 size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p className="text-[length:var(--step-0)] leading-relaxed">Servis selesai pada {workOrder?.completedAt ? formatDateTime(workOrder.completedAt) : "—"}. Booking tidak dapat diubah lagi.</p>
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

                {isWaitingApproval && (
                  <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-s)] border-l-[3px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                    <Clock size={21} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Estimasi tambahan senilai {formatRupiah(addTotal)} sudah dikirim ke rider.</p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                        Booking otomatis lanjut ke <strong>Dikerjakan</strong> setelah rider menyetujui atau menolak. Anda tetap bisa menambah atau menghapus item selama rider belum memutuskan.
                      </p>
                    </div>
                  </div>
                )}

                {/* Langkah work order reguler */}
                {allowedNext.length > 0 && (
                  <div className={isCompleted || isCancelled || isWaitingApproval ? "" : "mt-[var(--space-m)]"}>
                    <label htmlFor="status-note" className="field-label mb-[var(--space-2xs)]">
                      Catatan perubahan status <span className="optional">(opsional, tampil di linimasa rider)</span>
                    </label>
                    <input
                      id="status-note"
                      type="text"
                      className="input"
                      maxLength={300}
                      placeholder={current === "DIAGNOSING" ? "Contoh: Ditemukan kampas rem belakang aus 90%." : "Contoh: Motor selesai QC dan sudah dicuci."}
                      value={statusNote}
                      onChange={(event) => setStatusNote(event.target.value)}
                    />
                    <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
                      {allowedNext.map((target, index) => {
                        const needsEstimate = target === "WAITING_APPROVAL";
                        const blocked = needsEstimate && items.length === 0;
                        return (
                          <button
                            key={target}
                            type="button"
                            onClick={() => void transition(target)}
                            disabled={actionBusy !== null || blocked}
                            aria-busy={actionBusy === target}
                            title={blocked ? "Tambahkan minimal satu item estimasi terlebih dahulu." : undefined}
                            className={`btn ${index === 0 || needsEstimate ? "btn-primary" : "btn-secondary"}`}
                          >
                            {actionBusy === target ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : needsEstimate ? <ReceiptText size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
                            {actionBusy === target ? "Memproses…" : actionLabel(current, target)}
                            {needsEstimate && items.length > 0 ? ` (${items.length} item)` : ""}
                          </button>
                        );
                      })}
                    </div>
                    {current === "DIAGNOSING" && (
                      <p className="mt-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                        Tanpa temuan tambahan? Pilih <strong className="font-semibold text-ink-2">Lanjut kerjakan tanpa temuan</strong>. Untuk biaya tambahan, tambahkan item estimasi di bawah lalu pilih <strong className="font-semibold text-ink-2">Kirim estimasi ke rider</strong>.
                      </p>
                    )}
                    {current === "CONFIRMED" && (
                      <p className="mt-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                        Lakukan check-in saat motor tiba di dealer. Work order dan linimasa pengerjaan dibuat setelah check-in.
                      </p>
                    )}
                  </div>
                )}

                {/* Keputusan pra-layanan: CONFIRMED / PENDING / CANCELLED */}
                {showDecisionPanel && (
                  <div className={`${allowedNext.length > 0 ? "mt-[var(--space-l)] border-t border-line pt-[var(--space-l)]" : "mt-[var(--space-m)]"}`}>
                    <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                      {canConfirm ? "Keputusan dealer" : canSetPending ? "Ubah status booking" : "Batalkan booking"}
                    </h3>
                    <p className="mt-[var(--space-2xs)] max-w-[64ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      {canConfirm
                        ? "Periksa ketersediaan suku cadang dan kapasitas bay. Konfirmasi akan mengunci slot; Pending menahan booking tanpa memakai bay; Batalkan jika layanan tidak dapat dipenuhi."
                        : canSetPending
                          ? "Booking terkonfirmasi masih dapat ditetapkan Pending (bay dilepas) atau dibatalkan sebelum check-in. Alasan akan ditampilkan ke rider."
                          : "Jika suku cadang tidak tersedia setelah diagnosa, booking masih dapat dibatalkan sebelum pengerjaan dimulai. Alasan wajib diisi."}
                    </p>
                    <div className="field mt-[var(--space-m)]">
                      <label htmlFor="decision-reason">
                        Alasan pending / pembatalan <span className="optional">(wajib untuk pembatalan, opsional untuk pending)</span>
                      </label>
                      <textarea
                        id="decision-reason"
                        className="textarea"
                        maxLength={500}
                        placeholder="Contoh: Suku cadang rem belum tersedia di dealer; menunggu kiriman pemasok."
                        value={decisionReason}
                        onChange={(event) => {
                          setDecisionReason(event.target.value);
                          if (decisionError) setDecisionError("");
                        }}
                        aria-invalid={decisionError ? "true" : undefined}
                        aria-describedby={decisionError ? "decision-reason-error" : undefined}
                        disabled={actionBusy !== null}
                      />
                      {decisionError && (
                        <p id="decision-reason-error" className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {decisionError}</p>
                      )}
                    </div>
                    <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
                      {canConfirm && (
                        <button type="button" onClick={() => void decide("CONFIRMED")} disabled={actionBusy !== null} aria-busy={actionBusy === "CONFIRMED"} className="btn btn-primary">
                          {actionBusy === "CONFIRMED" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
                          {actionBusy === "CONFIRMED" ? "Memproses…" : "Konfirmasi booking"}
                        </button>
                      )}
                      {canSetPending && (
                        <button type="button" onClick={() => void decide("PENDING")} disabled={actionBusy !== null} aria-busy={actionBusy === "PENDING"} className="btn btn-secondary">
                          {actionBusy === "PENDING" ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Clock size={17} aria-hidden="true" />}
                          {actionBusy === "PENDING" ? "Memproses…" : current === "PENDING" ? "Simpan alasan pending" : "Tetapkan pending"}
                        </button>
                      )}
                      {canCancel && (
                        <button type="button" onClick={requestCancel} disabled={actionBusy !== null} className="btn btn-danger">
                          <XCircle size={17} aria-hidden="true" /> Batalkan booking
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* ---------- Estimasi biaya tambahan ---------- */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="estimasi-tambahan-heading">
              <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Temuan teknisi</p>
                  <h2 id="estimasi-tambahan-heading" className="display-md mt-[var(--space-2xs)]">Estimasi biaya tambahan</h2>
                </div>
                {workOrder && items.length > 0 && (
                  <span className={`badge ${estimateStatus === "PENDING" ? "badge-amber" : estimateStatus === "APPROVED" ? "badge-green" : "badge-red"}`}>
                    {estimateStatus === "PENDING" ? "Menunggu rider" : estimateStatus === "APPROVED" ? "Disetujui rider" : "Ditolak rider"}
                  </span>
                )}
              </div>

              {!workOrder ? (
                <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  Estimasi tambahan dapat diisi setelah motor check-in. Saat ini booking berstatus <strong className="text-ink">{STATUS_LABELS[current]}</strong>.
                </p>
              ) : (
                <>
                  {items.length === 0 ? (
                    <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      Belum ada temuan tambahan. {canEditEstimate ? "Tambahkan item jasa atau part di bawah bila teknisi menemukan hal di luar lingkup paket." : ""}
                    </p>
                  ) : (
                    <div className="mt-[var(--space-m)] overflow-x-auto">
                      <table className="w-full min-w-[500px] border-collapse text-left text-[length:var(--step--1)]">
                        <caption className="sr-only">Rincian estimasi biaya tambahan</caption>
                        <thead>
                          <tr className="border-b border-line-strong">
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Jenis</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Temuan</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Qty</th>
                            <th scope="col" className="py-[var(--space-2xs)] pr-[var(--space-s)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Harga</th>
                            <th scope="col" className="py-[var(--space-2xs)] text-right text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Subtotal</th>
                            {canEditEstimate && estimateStatus === "PENDING" && <th scope="col" className="py-[var(--space-2xs)] pl-[var(--space-s)] text-right"><span className="sr-only">Hapus</span></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={item.id} className="border-b border-line align-top">
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)]"><span className="tag">{item.kind === "JASA" ? "Jasa" : "Part"}</span></td>
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)] font-semibold text-ink">{item.description}</td>
                              <td className="py-[var(--space-xs)] pr-[var(--space-s)] text-right font-mono">{item.qty}</td>
                              <td className="whitespace-nowrap py-[var(--space-xs)] pr-[var(--space-s)] text-right text-ink-2">{formatRupiah(item.unitPrice)}</td>
                              <td className="whitespace-nowrap py-[var(--space-xs)] text-right font-semibold text-ink">{formatRupiah(item.unitPrice * item.qty)}</td>
                              {canEditEstimate && estimateStatus === "PENDING" && (
                                <td className="py-[var(--space-xs)] pl-[var(--space-s)] text-right">
                                  <button type="button" onClick={() => void handleDeleteEstimateItem(item.id)} disabled={deletingItemId !== null} className="inline-flex h-10 w-10 items-center justify-center text-ink-3 transition-colors hover:bg-[color:var(--danger-bg)] hover:text-[color:var(--danger-text)]" aria-label={`Hapus item ${item.description}`} title="Hapus item">
                                    {deletingItemId === item.id ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={4} className="py-[var(--space-s)] pr-[var(--space-s)] text-right font-display text-[length:var(--step-1)] font-bold uppercase">Total tambahan</th>
                            <td className="whitespace-nowrap py-[var(--space-s)] text-right font-display text-[length:var(--step-2)] font-extrabold text-accent-text" colSpan={canEditEstimate && estimateStatus === "PENDING" ? 2 : 1}>{formatRupiah(addTotal)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  {canEditEstimate ? (
                    <form onSubmit={handleAddEstimate} noValidate className="mt-[var(--space-l)] border-t border-line pt-[var(--space-l)]">
                      <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{items.length === 0 ? "Tambah temuan" : "Tambah item lain"}</h3>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                        {current === "DIAGNOSING" ? "Item pertama yang ditambahkan akan otomatis mengirim estimasi ke rider dan mengubah status menjadi Menunggu Persetujuan." : "Item baru langsung memperbarui estimasi yang dilihat rider. Rider dapat menyetujui atau menolak keseluruhan estimasi."}
                      </p>
                      <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] sm:grid-cols-2">
                        <div className="field">
                          <label htmlFor="estimate-kind">Jenis biaya</label>
                          <select id="estimate-kind" className="select" value={estimate.kind} onChange={(event) => setEstimate((prev) => ({ ...prev, kind: event.target.value as "JASA" | "PART" }))} disabled={estimateBusy}>
                            <option value="JASA">Jasa — tenaga kerja</option>
                            <option value="PART">Part — suku cadang</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor="estimate-description">Deskripsi temuan</label>
                          <input id="estimate-description" type="text" className="input" maxLength={160} placeholder={estimate.kind === "PART" ? "Contoh: Kampas rem belakang — Genuine" : "Contoh: Bongkar & ganti kampas rem belakang"} value={estimate.description} onChange={(event) => { setEstimate((prev) => ({ ...prev, description: event.target.value })); setEstimateErrors((prev) => ({ ...prev, description: "" })); }} aria-invalid={estimateErrors.description ? "true" : undefined} aria-describedby={estimateErrors.description ? "estimate-description-error" : undefined} disabled={estimateBusy} />
                          {estimateErrors.description && <p id="estimate-description-error" className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.description}</p>}
                        </div>
                        <div className="field">
                          <label htmlFor="estimate-qty">Qty</label>
                          <input id="estimate-qty" type="text" inputMode="numeric" className="input" value={estimate.qty} onChange={(event) => { setEstimate((prev) => ({ ...prev, qty: event.target.value.replace(/\D/g, "").slice(0, 2) })); setEstimateErrors((prev) => ({ ...prev, qty: "" })); }} aria-invalid={estimateErrors.qty ? "true" : undefined} aria-describedby={estimateErrors.qty ? "estimate-qty-error" : undefined} disabled={estimateBusy} />
                          {estimateErrors.qty && <p id="estimate-qty-error" className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.qty}</p>}
                        </div>
                        <div className="field">
                          <label htmlFor="estimate-unitPrice">Harga satuan (Rp)</label>
                          <input id="estimate-unitPrice" type="text" inputMode="numeric" className="input" placeholder="250000" value={estimate.unitPrice} onChange={(event) => { setEstimate((prev) => ({ ...prev, unitPrice: event.target.value.replace(/\D/g, "").slice(0, 12) })); setEstimateErrors((prev) => ({ ...prev, unitPrice: "" })); }} aria-invalid={estimateErrors.unitPrice ? "true" : undefined} aria-describedby={estimateErrors.unitPrice ? "estimate-unitPrice-error" : "estimate-unitPrice-hint"} disabled={estimateBusy} />
                          {estimateErrors.unitPrice ? (
                            <p id="estimate-unitPrice-error" className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {estimateErrors.unitPrice}</p>
                          ) : (
                            <p id="estimate-unitPrice-hint" className="field-hint">{estimate.unitPrice ? `= ${formatRupiah(Number(estimate.unitPrice) * Math.max(1, Number(estimate.qty) || 1))} untuk ${Math.max(1, Number(estimate.qty) || 1)} item` : "Masukkan angka tanpa titik atau Rp."}</p>
                          )}
                        </div>
                      </div>
                      <button type="submit" className="btn btn-invert mt-[var(--space-m)]" disabled={estimateBusy} aria-busy={estimateBusy}>
                        {estimateBusy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                        {estimateBusy ? "Menyimpan…" : current === "DIAGNOSING" ? "Tambah & kirim ke rider" : "Tambah ke estimasi"}
                      </button>
                    </form>
                  ) : (
                    <p className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] text-ink-3">
                      {estimateStatus === "APPROVED" && "Rider sudah menyetujui estimasi ini. Rincian tidak dapat diubah lagi."}
                      {estimateStatus === "REJECTED" && "Rider menolak estimasi ini. Rincian tidak dapat diubah lagi."}
                      {!["APPROVED", "REJECTED"].includes(estimateStatus) && "Rincian estimasi tidak dapat diubah pada status booking ini."}
                    </p>
                  )}
                </>
              )}
            </section>

            {/* ---------- Catatan teknisi ---------- */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="catatan-teknisi-admin-heading">
              <p className="eyebrow">Komunikasi ke rider</p>
              <h2 id="catatan-teknisi-admin-heading" className="display-md mt-[var(--space-2xs)]">Catatan teknisi</h2>
              {!workOrder ? (
                <p className="mt-[var(--space-m)] border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">Catatan teknisi dapat diisi setelah motor check-in.</p>
              ) : (
                <>
                  <label htmlFor="technician-note" className="sr-only">Catatan teknisi untuk rider</label>
                  <textarea id="technician-note" className="textarea mt-[var(--space-m)]" rows={4} maxLength={2000} placeholder="Contoh: Oli mesin & filter sudah diganti. Rem belakang perlu perhatian, estimasi tambahan sudah dikirim." value={techNote} onChange={(event) => setTechNote(event.target.value)} aria-describedby="technician-note-hint" disabled={noteSaving} />
                  <div className="mt-[var(--space-xs)] flex flex-col gap-[var(--space-xs)] sm:flex-row sm:items-center sm:justify-between">
                    <p id="technician-note-hint" className="text-[length:var(--step--1)] text-ink-3">{techNote.length}/2000 karakter · {noteDirty ? "Ada perubahan belum disimpan." : "Tersimpan."}</p>
                    <button type="button" onClick={() => void saveTechNote()} className="btn btn-secondary btn-sm shrink-0" disabled={!noteDirty || noteSaving} aria-busy={noteSaving}>
                      {noteSaving ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
                      {noteSaving ? "Menyimpan…" : "Simpan catatan teknisi"}
                    </button>
                  </div>
                </>
              )}
            </section>

            {/* ---------- Linimasa ---------- */}
            <section className="card p-[var(--space-m)] sm:p-[var(--space-l)]" aria-labelledby="linimasa-admin-heading">
              <p className="eyebrow">Jejak audit</p>
              <h2 id="linimasa-admin-heading" className="display-md mt-[var(--space-2xs)]">Linimasa work order</h2>
              {events.length === 0 ? (
                <p className="mt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  {isCancelled ? "Booking dibatalkan sebelum check-in sehingga belum ada aktivitas work order." : "Belum ada aktivitas work order. Linimasa terisi otomatis saat motor check-in dan setiap status berubah."}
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
                      <p className="mt-1 text-[length:var(--step--2)] uppercase tracking-[0.06em] text-ink-3">{formatDateTime(event.createdAt)} · {event.actor}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          {/* ---------- Sidebar ---------- */}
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
                      <dd className="font-semibold text-ink">
                        {booking.riderPhone ? <a href={`tel:${booking.riderPhone.replace(/[^\d+]/g, "")}`} className="underline decoration-line underline-offset-4 hover:text-accent-text">{booking.riderPhone}</a> : "Tidak diisi"}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <UserRound size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div className="min-w-0">
                      <dt className="text-ink-3">Motor</dt>
                      <dd className="font-semibold text-ink">{booking.motorcycle.model} {booking.motorcycle.year}</dd>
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

            <section className="card p-[var(--space-m)]" aria-labelledby="biaya-admin-heading">
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow eyebrow-plain">Ringkasan biaya</p>
                  <h2 id="biaya-admin-heading" className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Estimasi</h2>
                </div>
                <ReceiptText size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step--1)]">
                <div className="flex justify-between gap-[var(--space-s)]"><dt className="text-ink-2">Harga paket</dt><dd className="font-semibold text-ink">{formatRupiah(booking.estimatedTotal)}</dd></div>
                <div className="flex justify-between gap-[var(--space-s)]">
                  <dt className="text-ink-2">Tambahan ({estimateStatus === "APPROVED" ? "disetujui" : estimateStatus === "PENDING" ? "menunggu" : estimateStatus === "REJECTED" ? "ditolak" : "belum ada"})</dt>
                  <dd className="font-semibold text-ink">{formatRupiah(addTotal)}</dd>
                </div>
                <div className="mt-[var(--space-2xs)] flex items-baseline justify-between gap-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                  <dt className="font-display text-[length:var(--step-1)] font-bold uppercase">Total bila disetujui</dt>
                  <dd className="font-display text-[length:var(--step-2)] font-extrabold leading-none text-accent-text">{formatRupiah(booking.estimatedTotal + addTotal)}</dd>
                </div>
              </dl>
              <p className="mt-[var(--space-xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">Pembayaran dicatat di kasir dealer setelah servis selesai. Harga paket mencakup jasa dan suku cadang standar.</p>
            </section>

            <div className="flex items-start gap-[var(--space-2xs)] px-[var(--space-2xs)] text-[length:var(--step--2)] leading-relaxed text-ink-3">
              <Wrench size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>Admin bertindak sebagai <strong className="font-semibold text-ink-2">{dealerName}</strong>. Setiap perubahan status dan alasan langsung terlihat oleh rider di halaman Booking Saya.</p>
            </div>
          </aside>
        </div>
      </div>

      {/* Dialog konfirmasi pembatalan */}
      <dialog ref={cancelDialogRef} aria-labelledby="cancel-dialog-title" className="m-auto w-[min(92vw,480px)] border border-line bg-surface p-0 text-ink backdrop:bg-black/70" style={{ borderRadius: "var(--radius)" }}>
        <div className="h-[3px] bg-[color:var(--danger)]" aria-hidden="true" />
        <div className="p-[var(--space-l)]">
          <h2 id="cancel-dialog-title" className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">Batalkan booking {booking.code}?</h2>
          <p className="mt-[var(--space-s)] text-ink-2">
            Booking atas nama <strong className="text-ink">{booking.riderName}</strong> akan dibatalkan dan tidak dapat diaktifkan kembali. Rider akan melihat alasan berikut:
          </p>
          <p className="mt-[var(--space-s)] border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[length:var(--step--1)] text-[color:var(--danger-text)]">{decisionReason.trim()}</p>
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
