"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bike,
  CalendarCheck,
  CheckCircle2,
  Info,
  LoaderCircle,
  Pencil,
  Plus,
  ScanLine,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import {
  decodeVinPrefix,
  formatDateShort,
  formatNumber,
  normalizePlate,
  normalizeVin,
  VIN_REGEX,
} from "@/lib/constants";
import { getMotorcycleImage } from "@/lib/motorcycle-images";
import { useFormDraft } from "@/lib/use-form-draft";
import type { MotorcycleSummary } from "@/lib/types";
import { StnkScanner } from "./stnk-scanner";

interface FormState {
  vin: string;
  plateNumber: string;
  model: string;
  year: string;
  mileage: string;
  color: string;
  sourceType: "ATP" | "IU";
}

const EMPTY_FORM: FormState = {
  vin: "",
  plateNumber: "",
  model: "",
  year: String(new Date().getFullYear()),
  mileage: "0",
  color: "",
  sourceType: "ATP",
};

interface GarageDraft {
  editingId: string | null;
  form: FormState;
  phase: "identity" | "details";
}

function hasCompleteIdentity(form: FormState): boolean {
  const vin = normalizeVin(form.vin);
  const plate = normalizePlate(form.plateNumber);
  return VIN_REGEX.test(vin) && plate.length >= 3 && plate.length <= 12 && /^[A-Z0-9 ]+$/.test(plate);
}

interface ExistingMotorcycle {
  id: string;
  vin: string;
  plateNumber: string | null;
  model: string;
  year: number;
  mileage: number;
  color: string | null;
  sourceType: string;
  ownerName: string;
}

type LookupState =
  | { source: "database"; motorcycle: ExistingMotorcycle }
  | { source: "vin_decoder" | "not_found"; message: string }
  | null;

function GarageContent() {
  const { riderName, riderPhone } = useSession();
  const { toast } = useToast();

  const [motorcycles, setMotorcycles] = useState<MotorcycleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [originalVin, setOriginalVin] = useState<string>("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [lookup, setLookup] = useState<LookupState>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [saving, setSaving] = useState(false);
  const [phase, setPhase] = useState<"identity" | "details">("identity");

  const [deleteTarget, setDeleteTarget] = useState<MotorcycleSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const lookupSeqRef = useRef(0);
  const autoLookupTimerRef = useRef<number | null>(null);

  const garageDraft: GarageDraft = useMemo(
    () => ({ editingId, form, phase }),
    [editingId, form, phase],
  );
  const {
    restored: draftRestored,
    clear: clearGarageDraft,
    dismissRestored: dismissDraftRestored,
  } = useFormDraft<GarageDraft>(riderName ? `rider:${riderName}:garasi` : null, garageDraft, {
    enabled: Boolean(riderName) && !loading && !loadError,
    onRestore: (draft) => {
      const d = draft?.form;
      if (!d || typeof d !== "object") return;
      if (draft.editingId) {
        const existing = motorcycles.find((m) => m.id === draft.editingId);
        if (!existing) return;
        setEditingId(existing.id);
        setOriginalVin(existing.vin);
      } else {
        setEditingId(null);
        setOriginalVin("");
      }
      const restoredForm: FormState = {
        vin: String(d.vin ?? ""),
        plateNumber: String(d.plateNumber ?? ""),
        model: String(d.model ?? ""),
        year: String(d.year ?? new Date().getFullYear()),
        mileage: String(d.mileage ?? "0"),
        color: String(d.color ?? ""),
        sourceType: d.sourceType === "IU" ? "IU" : "ATP",
      };
      const restoredReady = hasCompleteIdentity(restoredForm);
      setForm(restoredForm);
      setPhase(draft.phase === "details" && restoredReady ? "details" : "identity");
      setFormErrors({});
      setLookup(null);
      setLookupError("");
    },
    isEmpty: (v) =>
      !v.editingId &&
      !v.form.vin &&
      !v.form.plateNumber &&
      !v.form.model &&
      !v.form.color &&
      (!v.form.mileage || v.form.mileage === "0"),
  });

  const load = useCallback(async () => {
    if (!riderName) return;
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`/api/motorcycles?rider=${encodeURIComponent(riderName)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("gagal");
      const data = (await res.json()) as { motorcycles: MotorcycleSummary[] };
      setMotorcycles(data.motorcycles);
    } catch {
      setLoadError("Daftar motor belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [riderName]);

  useEffect(() => {
    void load();
  }, [load]);

  const focusForm = () => {
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("vin")?.focus({ preventScroll: true });
    }, 60);
  };

  const startAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setPhase("identity");
    setFormErrors({});
    setLookup(null);
    setLookupError("");
    focusForm();
  };

  const startEdit = (moto: ExistingMotorcycle) => {
    setEditingId(moto.id);
    setOriginalVin(moto.vin);
    setForm({
      vin: moto.vin,
      plateNumber: moto.plateNumber ?? "",
      model: moto.model,
      year: String(moto.year),
      mileage: String(moto.mileage),
      color: moto.color ?? "",
      sourceType: moto.sourceType === "IU" ? "IU" : "ATP",
    });
    setPhase(hasCompleteIdentity({ ...EMPTY_FORM, vin: moto.vin, plateNumber: moto.plateNumber ?? "" }) ? "details" : "identity");
    setFormErrors({});
    setLookup(null);
    setLookupError("");
    focusForm();
  };

  const cancelEdit = () => {
    setEditingId(null);
    setOriginalVin("");
    lookupSeqRef.current += 1;
    setLookupBusy(false);
    setForm(EMPTY_FORM);
    setPhase("identity");
    setFormErrors({});
    setLookup(null);
    setLookupError("");
  };

  const identityReady = hasCompleteIdentity(form);
  const showDetails = phase === "details" && identityReady && lookup?.source !== "database";

  const changeIdentity = () => {
    setPhase("identity");
    setLookupError("");
    window.setTimeout(() => document.getElementById("vin")?.focus({ preventScroll: true }), 60);
  };

  // Bila VIN ternyata sudah terdaftar, kembali ke tahap identitas.
  useEffect(() => {
    if (lookup?.source === "database" && phase !== "identity") setPhase("identity");
  }, [lookup, phase]);

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFormErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleLookup = async (options?: { vin?: string; plateNumber?: string; auto?: boolean; advance?: boolean }) => {
    const vin = normalizeVin(options?.vin ?? form.vin);
    const plateNumber = normalizePlate(options?.plateNumber ?? form.plateNumber);
    if (!options?.auto) setLookupError("");
    if (!vin && !plateNumber) {
      if (!options?.auto) {
        setFormErrors((prev) => ({ ...prev, vin: "Masukkan VIN atau nomor polisi untuk mencari data motor." }));
        document.getElementById("vin")?.focus();
      }
      return;
    }
    if (vin && !VIN_REGEX.test(vin)) {
      if (!options?.auto) {
        setFormErrors((prev) => ({ ...prev, vin: "VIN harus tepat 17 karakter huruf kapital dan angka." }));
        document.getElementById("vin")?.focus();
      }
      return;
    }
    // Verifikasi manual membatalkan auto-lookup VIN yang masih tertunda agar tidak menimpa hasil verifikasi.
    if (!options?.auto && autoLookupTimerRef.current !== null) {
      window.clearTimeout(autoLookupTimerRef.current);
      autoLookupTimerRef.current = null;
    }
    const seq = ++lookupSeqRef.current;
    setLookupBusy(true);
    if (!options?.auto) setLookup(null);
    try {
      const res = await fetch("/api/motorcycles/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vin, plateNumber }),
      });
      const data = await res.json();
      if (seq !== lookupSeqRef.current) return;
      if (!res.ok) {
        setLookupError(data.error || "Data motor belum bisa dicek. Coba lagi.");
        return;
      }
      if (data.source === "database") {
        if (editingId && data.motorcycle.id === editingId) {
          setLookup(null);
          if (options?.advance) setPhase("details");
          return;
        }
        setLookup({ source: "database", motorcycle: data.motorcycle });
        return;
      }
      const decoded = data.data as { model?: string; year?: number; color?: string; sourceType?: string };
      setForm((prev) => ({
        ...prev,
        vin: vin || prev.vin,
        model: decoded.model || "",
        year: decoded.year ? String(decoded.year) : prev.year,
        color: decoded.color || prev.color,
        sourceType: decoded.sourceType === "IU" ? "IU" : prev.sourceType,
      }));
      setLookup({
        source: data.source,
        message:
          data.source === "vin_decoder"
            ? "Model dan tahun teridentifikasi otomatis dari VIN."
            : data.message || "VIN belum ada di katalog Harley-Davidson. Model motor tidak dapat diidentifikasi.",
      });
      // Pengguna harus menekan tombol verifikasi dulu sebelum lanjut ke tahap data motor.
      if (options?.advance && data.source === "vin_decoder") {
        setPhase("details");
      }
    } catch {
      if (seq !== lookupSeqRef.current) return;
      setLookupError("Server tidak dapat dihubungi. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      if (seq === lookupSeqRef.current) setLookupBusy(false);
    }
  };

  // Identifikasi otomatis saat VIN sudah lengkap 17 karakter (dengan jeda singkat agar tidak memanggil server tiap ketikan).
  useEffect(() => {
    const vin = normalizeVin(form.vin);
    if (editingId && vin === originalVin) {
      const original = decodeVinPrefix(vin);
      if (original) setForm((prev) => (prev.model === original.model ? prev : { ...prev, model: original.model }));
      return;
    }
    if (!VIN_REGEX.test(vin)) return;

    const decoded = decodeVinPrefix(vin);
    setLookup(null);
    setLookupError("");
    setForm((prev) => ({
      ...prev,
      model: decoded?.model ?? "",
      year: decoded ? String(decoded.year) : prev.year,
    }));
    setFormErrors((prev) => {
      if (!prev.vin && !prev.model) return prev;
      const next = { ...prev };
      delete next.vin;
      delete next.model;
      return next;
    });

    autoLookupTimerRef.current = window.setTimeout(() => {
      autoLookupTimerRef.current = null;
      void handleLookup({ vin, auto: true });
    }, 450);
    return () => {
      if (autoLookupTimerRef.current !== null) {
        window.clearTimeout(autoLookupTimerRef.current);
        autoLookupTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.vin, editingId, originalVin]);

  const handleStnkExtract = (data: { vin: string | null; plateNumber: string | null }) => {
    if (data.vin) updateField("vin", data.vin);
    if (data.plateNumber) updateField("plateNumber", normalizePlate(data.plateNumber));
    setLookupError("");
    setFormErrors((prev) => {
      if (!prev.vin && !prev.plateNumber) return prev;
      const next = { ...prev };
      delete next.vin;
      delete next.plateNumber;
      return next;
    });
    if (data.vin) {
      const decoded = decodeVinPrefix(data.vin);
      if (decoded) {
        updateField("model", decoded.model);
        updateField("year", String(decoded.year));
      }
    }
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    const vin = normalizeVin(form.vin);
    const plate = normalizePlate(form.plateNumber);
    const year = Number(form.year);
    const mileage = Number(form.mileage);
    const maxYear = new Date().getFullYear() + 1;

    if (!VIN_REGEX.test(vin)) errors.vin = "VIN harus tepat 17 karakter alfanumerik (huruf kapital & angka).";
    if (!plate || plate.length < 3 || plate.length > 12 || !/^[A-Z0-9 ]+$/.test(plate)) {
      errors.plateNumber = "Nomor polisi wajib diisi (3–12 karakter huruf, angka, dan spasi).";
    }
    if (VIN_REGEX.test(vin) && !decodeVinPrefix(vin)) {
      errors.vin = "VIN belum ada di katalog Harley-Davidson, sehingga model motor tidak dapat diidentifikasi.";
    }
    if (!Number.isInteger(year) || year < 1903 || year > maxYear) errors.year = `Tahun harus antara 1903 dan ${maxYear}.`;
    if (!Number.isInteger(mileage) || mileage < 0 || mileage > 2000000) {
      errors.mileage = "Kilometer harus angka bulat 0–2.000.000.";
    }
    setFormErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      if (errors.vin || errors.plateNumber) {
        setPhase("identity");
        window.setTimeout(() => document.getElementById(first)?.focus(), 0);
      } else {
        document.getElementById(first)?.focus();
      }
      return false;
    }
    return true;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validateForm()) return;
    setSaving(true);
    try {
      const cleanVin = normalizeVin(form.vin);
      const payload = {
        riderName,
        vin: cleanVin,
        plateNumber: normalizePlate(form.plateNumber),
        model: decodeVinPrefix(cleanVin)?.model ?? "",
        year: Number(form.year),
        mileage: Number(form.mileage),
        color: form.color.trim(),
        sourceType: form.sourceType,
        ...(editingId ? { currentOwner: riderName } : {}),
      };
      const res = await fetch(editingId ? `/api/motorcycles/${editingId}` : "/api/motorcycles", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors && typeof data.errors === "object") {
          setFormErrors(data.errors as Record<string, string>);
          const first = Object.keys(data.errors)[0];
          if (first) document.getElementById(first)?.focus();
        }
        toast(data.error || "Data motor belum berhasil disimpan. Coba lagi.", "error");
        return;
      }
      toast(editingId ? "Data motor berhasil diperbarui." : `${form.model.trim()} ditambahkan ke garasi Anda.`, "success");
      clearGarageDraft();
      cancelEdit();
      await load();
    } catch {
      toast("Server tidak dapat dihubungi. Data Anda belum tersimpan — silakan coba lagi.", "error");
    } finally {
      setSaving(false);
    }
  };

  const openDeleteDialog = (moto: MotorcycleSummary) => {
    setDeleteTarget(moto);
    window.setTimeout(() => deleteDialogRef.current?.showModal(), 0);
  };

  const closeDeleteDialog = () => {
    deleteDialogRef.current?.close();
    setDeleteTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/motorcycles/${deleteTarget.id}?rider=${encodeURIComponent(riderName)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Motor belum berhasil dihapus.", "error");
        closeDeleteDialog();
        return;
      }
      toast(
        data.deletedBookings > 0
          ? `${deleteTarget.model} dihapus permanen beserta ${data.deletedBookings} riwayat booking.`
          : `${deleteTarget.model} dihapus permanen dari garasi.`,
        "success",
      );
      if (editingId === deleteTarget.id) cancelEdit();
      closeDeleteDialog();
      await load();
    } catch {
      toast("Server tidak dapat dihubungi. Motor belum terhapus.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const inputDescribedBy = (key: string, hintId?: string) =>
    [formErrors[key] ? `${key}-error` : "", hintId ?? ""].filter(Boolean).join(" ") || undefined;

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd flex flex-col gap-[var(--space-m)] py-[var(--space-xl)] md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Garasi digital berbasis VIN</p>
            <h1 className="display-xl mt-[var(--space-s)]">
              Garasi <span className="text-accent-text">Anda.</span>
            </h1>
            <p className="lead mt-[var(--space-s)] max-w-[52ch]">
              Simpan motor dengan nomor rangka sebagai identitas. Unit ATP dan IU sama-sama dilayani di seluruh dealer resmi.
            </p>
          </div>
          <button type="button" onClick={startAdd} className="btn btn-primary shrink-0 self-start md:self-auto">
            <Plus size={18} aria-hidden="true" /> Tambah motor
          </button>
        </div>
      </div>

      <div className="container-hd grid gap-[var(--space-xl)] py-[var(--space-xl)] lg:grid-cols-12">
        {/* ---------------- Daftar motor ---------------- */}
        <section className="lg:col-span-7" aria-labelledby="daftar-motor-heading">
          <div className="flex items-end justify-between gap-[var(--space-s)]">
            <h2 id="daftar-motor-heading" className="display-md">
              Motor terdaftar{" "}
              <span className="font-display text-accent-text">{!loading && !loadError ? `(${motorcycles.length})` : ""}</span>
            </h2>
            {riderPhone ? <span className="hidden text-[length:var(--step--1)] text-ink-3 sm:block">WA {riderPhone}</span> : null}
          </div>

          {loading ? (
            <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)]" role="status" aria-label="Memuat garasi">
              {[0, 1].map((n) => (
                <div key={n} className="card p-[var(--space-m)]">
                  <div className="skeleton h-5 w-24" />
                  <div className="skeleton mt-[var(--space-s)] h-9 w-2/3" />
                  <div className="skeleton mt-[var(--space-s)] h-4 w-1/2" />
                  <div className="skeleton mt-[var(--space-m)] h-11 w-full" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div role="alert" className="card mt-[var(--space-m)] border-[color:var(--danger)] p-[var(--space-l)]">
              <div className="flex items-start gap-[var(--space-xs)]">
                <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Garasi belum bisa dimuat</h3>
                  <p className="mt-1 text-ink-2">{loadError}</p>
                </div>
              </div>
              <button type="button" onClick={() => void load()} className="btn btn-secondary mt-[var(--space-m)]">
                Coba lagi
              </button>
            </div>
          ) : motorcycles.length === 0 ? (
            <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
              <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                <Bike size={24} />
              </span>
              <h3 className="display-md mt-[var(--space-m)]">Belum ada motor di garasi.</h3>
              <p className="lead mt-[var(--space-s)] max-w-[46ch]">
                Tambahkan motor pertama Anda dengan nomor rangka 17 karakter. Model dan tahun akan terisi otomatis bila VIN
                dikenali.
              </p>
              <button type="button" onClick={startAdd} className="btn btn-primary mt-[var(--space-m)]">
                <Plus size={17} aria-hidden="true" /> Tambah motor pertama
              </button>
            </div>
          ) : (
            <ul className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)]">
              {motorcycles.map((moto) => (
                <li key={moto.id} className="card p-[var(--space-m)]">
                  <div className="flex flex-wrap items-start justify-between gap-[var(--space-xs)]">
                    <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                      <span className="tag border-accent text-accent-text">{moto.sourceType}</span>
                      <span className="tag">{moto.plateNumber || "Tanpa plat"}</span>
                    </div>
                    {moto.activeBookings > 0 && (
                      <span className="text-[length:var(--step--1)] font-semibold text-accent-text">
                        {moto.activeBookings} booking aktif
                      </span>
                    )}
                  </div>

                  <div className="mt-[var(--space-s)] flex flex-col gap-[var(--space-s)] sm:flex-row sm:items-start">
                    {(() => {
                      const imageSrc = getMotorcycleImage(moto.model);
                      return (
                        <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden sm:w-[190px]">
                          {imageSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imageSrc}
                              alt={`${moto.model} ${moto.year}`}
                              loading="lazy"
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <span className="flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-line bg-surface text-ink-3" aria-label={`${moto.model} ${moto.year}`}>
                              <Bike size={32} aria-hidden="true" />
                              <span className="font-mono text-[10px] uppercase tracking-[0.08em]">Foto belum tersedia</span>
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
                        {moto.model} <span className="font-semibold text-ink-3">{moto.year}</span>
                      </h3>
                      <p className="mt-[var(--space-2xs)] break-all font-mono text-[length:var(--step--1)] tracking-[0.03em] text-ink-2">
                        VIN {moto.vin}
                      </p>
                      <p className="mt-1 text-[length:var(--step--1)] text-ink-3">
                        {moto.color ? `${moto.color} · ` : ""}
                        {formatNumber(moto.mileage)} km
                      </p>
                    </div>
                  </div>

                  {moto.nextBooking && (
                    <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-xs)] border-l-[3px] border-accent bg-base p-[var(--space-s)] sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                        <StatusBadge status={moto.nextBooking.status} />
                        <span className="text-[length:var(--step--1)] text-ink-2">
                          {moto.nextBooking.serviceName} · {formatDateShort(moto.nextBooking.date)} {moto.nextBooking.timeSlot} {moto.nextBooking.zoneLabel ?? "WIB"}
                        </span>
                      </div>
                      <Link href={`/rider/booking/${moto.nextBooking.id}`} className="link-arrow shrink-0">
                        Lacak <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  )}

                  <div className="mt-[var(--space-m)] flex flex-wrap items-center gap-[var(--space-2xs)] border-t border-line pt-[var(--space-s)]">
                    {moto.activeBookings > 0 ? (
                      <span
                        className="btn btn-secondary btn-sm cursor-not-allowed opacity-70"
                        aria-disabled="true"
                        title="Selesaikan atau batalkan booking aktif terlebih dahulu sebelum membuat booking baru."
                      >
                        <CalendarCheck size={15} aria-hidden="true" /> Booking terkunci
                      </span>
                    ) : (
                      <Link
                        href={`/booking?motor=${moto.id}`}
                        className="btn btn-primary btn-sm"
                        aria-label={`Booking servis ${moto.model} ${moto.plateNumber ?? ""}`.trim()}
                      >
                        <CalendarCheck size={15} aria-hidden="true" /> Booking servis
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(moto)}
                      className="btn btn-ghost btn-sm"
                      aria-label={`Edit ${moto.model} ${moto.plateNumber ?? ""}`}
                    >
                      <Pencil size={15} aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openDeleteDialog(moto)}
                      className="btn btn-ghost btn-sm ml-auto text-[color:var(--danger-text)] hover:bg-[color:var(--danger-bg)]"
                      aria-label={`Hapus ${moto.model} ${moto.plateNumber ?? ""}`}
                    >
                      <Trash2 size={15} aria-hidden="true" /> Hapus
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---------------- Form tambah / edit ---------------- */}
        <section className="lg:col-span-5" aria-labelledby="form-motor-heading">
          <div ref={formRef} id="form-motor" className="card scroll-mt-[96px] shadow-[var(--shadow-near),var(--shadow-far)] lg:sticky lg:top-[96px]">
            <div className="flex items-center justify-between gap-[var(--space-s)] border-b border-line px-[var(--space-m)] py-[var(--space-s)]">
              <div>
                <p className="mono-label uppercase">{editingId ? "Mode edit" : "Tambah motor"}</p>
                <h2 id="form-motor-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                  {editingId ? "Perbarui data motor" : "Daftarkan motor"}
                </h2>
              </div>
              {editingId && (
                <button type="button" onClick={cancelEdit} className="icon-btn" aria-label="Batalkan edit">
                  <X size={18} aria-hidden="true" />
                </button>
              )}
            </div>

            {draftRestored && (
              <div className="mx-[var(--space-m)] mt-[var(--space-m)] flex items-start gap-1.5 border-l-[3px] border-[color:var(--info-text)] bg-[color:var(--info-bg)] px-[var(--space-s)] py-[var(--space-xs)] text-[length:var(--step--1)] text-[color:var(--info-text)]" role="status">
                <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="flex-1">Draf isian dipulihkan setelah halaman dimuat ulang.</span>
                <button type="button" onClick={dismissDraftRestored} className="font-semibold underline decoration-1 underline-offset-4">Tutup</button>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-[var(--space-m)] p-[var(--space-m)]">
              {!showDetails && (
                <>
              <StnkScanner onExtract={handleStnkExtract} disabled={saving} />
              <div className="field">
                <label htmlFor="vin">Nomor rangka (VIN)</label>
                <input
                  id="vin"
                  name="vin"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className="input font-mono uppercase tracking-[0.04em]"
                  placeholder="1HD1KBM13PB612345"
                  value={form.vin}
                  onChange={(event) => {
                    const nextVin = event.target.value.toUpperCase();
                    updateField("vin", nextVin);
                    const normalized = normalizeVin(nextVin);
                    if (editingId && normalized === originalVin) return;
                    if (!VIN_REGEX.test(normalized)) {
                      lookupSeqRef.current += 1;
                      setLookupBusy(false);
                      setLookup(null);
                      setLookupError("");
                      setForm((prev) => (prev.model ? { ...prev, model: "" } : prev));
                    }
                  }}
                  onBlur={(event) => updateField("vin", normalizeVin(event.target.value))}
                  aria-invalid={formErrors.vin ? "true" : undefined}
                  aria-describedby={inputDescribedBy("vin")}
                  disabled={saving}
                />
                {formErrors.vin && (
                  <p id="vin-error" className="field-error" role="alert">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {formErrors.vin}
                  </p>
                )}
              </div>

              <div className="field">
                <label htmlFor="plateNumber">Nomor polisi</label>
                <input
                  id="plateNumber"
                  name="plateNumber"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="input uppercase"
                  placeholder="B 6060 HD"
                  value={form.plateNumber}
                  onChange={(event) => updateField("plateNumber", event.target.value.toUpperCase())}
                  onBlur={(event) => updateField("plateNumber", normalizePlate(event.target.value))}
                  aria-invalid={formErrors.plateNumber ? "true" : undefined}
                  aria-describedby={inputDescribedBy("plateNumber")}
                  disabled={saving}
                />
                {formErrors.plateNumber && (
                  <p id="plateNumber-error" className="field-error" role="alert">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {formErrors.plateNumber}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleLookup({ advance: identityReady })}
                className={`btn btn-block ${identityReady ? "btn-primary" : "btn-secondary"}`}
                aria-busy={lookupBusy}
                disabled={lookupBusy || saving}
              >
                {lookupBusy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <ScanLine size={17} aria-hidden="true" />}
                {lookupBusy
                  ? identityReady ? "Memverifikasi VIN & plat…" : "Mengidentifikasi VIN…"
                  : identityReady ? "Verifikasi VIN & plat" : "Cek data motor (VIN / plat)"}
              </button>

              {lookupError && (
                <p className="field-error" role="alert">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {lookupError}
                </p>
              )}

              {lookup?.source === "database" && (
                <div className="border-l-[3px] border-[color:var(--info-text)] bg-[color:var(--info-bg)] p-[var(--space-s)] text-[color:var(--info-text)]" role="status">
                  <p className="flex items-center gap-1.5 text-[length:var(--step--1)] font-bold uppercase tracking-[0.06em]">
                    <Info size={16} aria-hidden="true" /> Motor sudah terdaftar
                  </p>
                  <p className="mt-1 text-[length:var(--step--1)] leading-snug">
                    <strong>{lookup.motorcycle.model} {lookup.motorcycle.year}</strong> ({lookup.motorcycle.vin}) sudah terdaftar
                    {lookup.motorcycle.ownerName === riderName
                      ? " di garasi Anda."
                      : " di garasi rider lain. VIN dan nomor polisi tidak dapat didaftarkan ulang."}
                  </p>
                  {lookup.motorcycle.ownerName === riderName && (
                    <button type="button" onClick={() => startEdit(lookup.motorcycle)} className="btn btn-secondary btn-sm mt-[var(--space-xs)]">
                      <Pencil size={14} aria-hidden="true" /> Edit motor ini
                    </button>
                  )}
                </div>
              )}

              {lookup && lookup.source !== "database" && (
                <div
                  role="status"
                  className={`border-l-[3px] p-[var(--space-s)] text-[length:var(--step--1)] leading-snug ${
                    lookup.source === "vin_decoder"
                      ? "border-[color:var(--success)] bg-[color:var(--success-bg)] text-[color:var(--success)]"
                      : "border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                  }`}
                >
                  <span className="flex items-start gap-1.5 font-semibold">
                    {lookup.source === "vin_decoder" ? (
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                    {lookup.message}
                  </span>
                </div>
              )}

                </>
              )}

              {showDetails && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-[var(--space-s)] border border-line bg-base p-[var(--space-s)]">
                    <div className="min-w-0">
                      <p className="mono-label uppercase">Identitas motor</p>
                      <p className="mt-1 break-all font-mono text-[length:var(--step--1)] font-semibold text-ink">
                        VIN {normalizeVin(form.vin)}
                      </p>
                      <p className="mt-0.5 text-[length:var(--step--1)] text-ink-2">
                        Nomor polisi <span className="font-semibold text-ink">{normalizePlate(form.plateNumber)}</span>
                      </p>
                    </div>
                    <button type="button" onClick={changeIdentity} className="btn btn-ghost btn-sm shrink-0">
                      <Pencil size={14} aria-hidden="true" /> Ubah VIN / plat
                    </button>
                  </div>

                  {lookup?.source === "not_found" && (
                    <div role="status" className="border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[length:var(--step--1)] leading-snug text-[color:var(--warning-text)]">
                      <span className="flex items-start gap-1.5 font-semibold">
                        <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {lookup.message}
                      </span>
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor="model">
                      Model motor <span className="optional">(otomatis dari VIN)</span>
                    </label>
                    <input
                      id="model"
                      name="model"
                      type="text"
                      className="input cursor-not-allowed bg-base text-ink-2"
                      placeholder="Teridentifikasi otomatis saat VIN lengkap"
                      value={form.model}
                      readOnly
                      aria-readonly="true"
                      aria-describedby={inputDescribedBy("model", "model-hint")}
                      disabled={saving}
                    />
                    <p id="model-hint" className="field-hint">
                      Model diidentifikasi otomatis dari 17 karakter VIN dan tidak dapat diisi manual.
                    </p>
                    {formErrors.model && (
                      <p id="model-error" className="field-error" role="alert">
                        <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {formErrors.model}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-[var(--space-s)]">
                    <div className="field">
                      <label htmlFor="year">Tahun</label>
                      <input
                        id="year"
                        name="year"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        className="input"
                        value={form.year}
                        onChange={(event) => updateField("year", event.target.value.replace(/\D/g, "").slice(0, 4))}
                        aria-invalid={formErrors.year ? "true" : undefined}
                        aria-describedby={inputDescribedBy("year")}
                        disabled={saving}
                      />
                      {formErrors.year && (
                        <p id="year-error" className="field-error" role="alert">
                          <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {formErrors.year}
                        </p>
                      )}
                    </div>
                    <div className="field">
                      <label htmlFor="mileage">Kilometer</label>
                      <input
                        id="mileage"
                        name="mileage"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        className="input"
                        value={form.mileage}
                        onChange={(event) => updateField("mileage", event.target.value.replace(/\D/g, "").slice(0, 7))}
                        aria-invalid={formErrors.mileage ? "true" : undefined}
                        aria-describedby={inputDescribedBy("mileage")}
                        disabled={saving}
                      />
                      {formErrors.mileage && (
                        <p id="mileage-error" className="field-error" role="alert">
                          <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {formErrors.mileage}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="color">
                      Warna <span className="optional">(opsional)</span>
                    </label>
                    <input
                      id="color"
                      name="color"
                      type="text"
                      autoComplete="off"
                      className="input"
                      placeholder="Vivid Black"
                      value={form.color}
                      onChange={(event) => updateField("color", event.target.value)}
                      disabled={saving}
                    />
                  </div>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-2xs)]">Asal unit</legend>
                    <div className="grid grid-cols-2 gap-[var(--space-xs)]">
                      {(
                        [
                          { value: "ATP", label: "ATP", desc: "Unit resmi" },
                          { value: "IU", label: "IU", desc: "Importir umum" },
                        ] as const
                      ).map((option) => (
                        <label
                          key={option.value}
                          className="option-card items-center"
                          data-selected={form.sourceType === option.value}
                        >
                          <input
                            type="radio"
                            name="sourceType"
                            value={option.value}
                            checked={form.sourceType === option.value}
                            onChange={() => updateField("sourceType", option.value)}
                            disabled={saving}
                          />
                          <span className="radio-dot" aria-hidden="true" />
                          <span>
                            <span className="block font-display text-[length:var(--step-2)] font-bold uppercase leading-none">{option.label}</span>
                            <span className="mt-0.5 block text-[length:var(--step--1)] text-ink-2">{option.desc}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="field-hint mt-[var(--space-2xs)]">Keduanya diterima dan dilayani di seluruh dealer resmi.</p>
                  </fieldset>

                  <div className="flex flex-col gap-[var(--space-2xs)]">
                    <button type="submit" className="btn btn-primary btn-block" aria-busy={saving} disabled={saving}>
                      {saving ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : editingId ? <CheckCircle2 size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                      {saving ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan ke garasi"}
                    </button>
                    {editingId && (
                      <button type="button" onClick={cancelEdit} className="btn btn-ghost btn-block" disabled={saving}>
                        Batalkan edit
                      </button>
                    )}
                  </div>
                </>
              )}
            </form>

            <div className="flex items-start gap-[var(--space-xs)] border-t border-line bg-base px-[var(--space-m)] py-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
              <ShieldCheck size={17} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
              <p>
                VIN unik untuk setiap motor dan nomor polisi tidak boleh dipakai dua unit. Data tersimpan aman dan hanya dipakai
                untuk keperluan servis.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Dialog konfirmasi hapus */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-title"
        className="m-auto w-[min(92vw,460px)] border border-line bg-surface p-0 text-ink backdrop:bg-black/70"
        style={{ borderRadius: "var(--radius)" }}
        onClose={() => setDeleteTarget(null)}
      >
        <div className="hazard" aria-hidden="true" />
        <div className="p-[var(--space-l)]">
          <h2 id="delete-title" className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
            Hapus permanen motor?
          </h2>
          <p className="mt-[var(--space-s)] text-ink-2">
            <strong className="text-ink">
              {deleteTarget?.model} {deleteTarget?.year}
              {deleteTarget?.plateNumber ? ` (${deleteTarget.plateNumber})` : ""}
            </strong>{" "}
            akan dihapus permanen dari garasi Anda. Tindakan ini tidak dapat dibatalkan.
          </p>
          {(deleteTarget?.totalBookings ?? 0) > 0 ? (
            <p
              className="mt-[var(--space-s)] flex items-start gap-2 border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[length:var(--step--1)] text-[color:var(--danger-text)]"
              role="alert"
            >
              <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Jika dihapus, seluruh riwayat servis dan {deleteTarget?.totalBookings} booking terkait motor ini akan hilang permanen</strong> —
                termasuk booking yang sedang aktif atau sudah selesai. Riwayat servis tidak dapat dikembalikan.
              </span>
            </p>
          ) : (
            <p className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-3">
              Motor ini belum memiliki riwayat servis. Data motor akan hilang permanen.
            </p>
          )}
          <div className="mt-[var(--space-l)] flex flex-col-reverse gap-[var(--space-xs)] sm:flex-row sm:justify-end">
            <button type="button" onClick={closeDeleteDialog} className="btn btn-secondary" autoFocus disabled={deleting}>
              Batal, simpan motor
            </button>
            <button type="button" onClick={() => void confirmDelete()} className="btn btn-danger" disabled={deleting} aria-busy={deleting}>
              {deleting ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
              {deleting ? "Menghapus…" : (deleteTarget?.totalBookings ?? 0) > 0 ? "Ya, hapus permanen & riwayat" : "Ya, hapus permanen"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export default function GaragePage() {
  return (
    <RoleGate role="rider">
      <GarageContent />
    </RoleGate>
  );
}
