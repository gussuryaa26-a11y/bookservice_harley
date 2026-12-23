"use client";

import { Component, Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bike,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Home,
  Info,
  LoaderCircle,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Star,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { useSession, useToast } from "@/components/providers";
import {
  addDaysKey,
  formatDateLong,
  formatRupiah,
  getDayHours,
  isValidDateKey,
  summarizeHours,
  todayJakartaKey,
} from "@/lib/constants";
import { findHomeArea, HOME_AREAS } from "@/lib/home-areas";
import { formatDistanceKm, haversineKm } from "@/lib/geo";
import type { BookingApiItem, DealerListItem, ServiceItem } from "@/lib/types";
import type { RiderHomePoint } from "./booking-dealer-map";

const BookingDealerMap = dynamic(() => import("./booking-dealer-map").then((mod) => mod.BookingDealerMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#d9d5cd] text-[#33302c]" role="status">
      <LoaderCircle size={24} className="animate-spin" aria-hidden="true" />
      <p className="font-mono text-[11px] uppercase tracking-[0.1em]">Memuat peta dealer…</p>
    </div>
  ),
});

class BookingMapBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { hasError: boolean }> {
  constructor(props: { children: ReactNode; onRetry: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-surface p-[var(--space-m)] text-center" role="alert">
          <MapPin size={24} className="text-accent-text" aria-hidden="true" />
          <div>
            <p className="font-display text-[length:var(--step-2)] font-bold uppercase leading-none">Peta gagal dimuat</p>
            <p className="mt-1 max-w-[38ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
              Gunakan daftar dealer di samping/bawah peta untuk memilih dealer resmi. Rekomendasi tetap dihitung dari kota tempat
              tinggal Anda.
            </p>
          </div>
          <button type="button" onClick={this.props.onRetry} className="btn btn-secondary btn-sm">
            <RefreshCw size={14} aria-hidden="true" /> Coba muat peta lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ---------------- Tipe lokal ---------------- */

interface DealerAvailability {
  date: string;
  totalBays: number;
  usedBays: number;
  remainingBays: number;
  isClosed: boolean;
  hours: [string, string] | null;
  slots: Array<{ time: string; booked: number; available: boolean }>;
}

interface PartCheckItem {
  part_number: string;
  name: string;
  requested_qty: number;
  price: number;
  selected_dealer_stock: number;
  status: "available" | "transfer_needed" | "backorder";
  lead_time_days: number;
  alternative_dealers: Array<{
    dealer_id: string;
    dealer_name: string;
    city: string;
    island: string;
    phone: string;
    available_qty: number;
    transfer_days: number;
  }>;
}

interface PartsState {
  loading: boolean;
  error: string;
  items: PartCheckItem[];
  status: "available" | "transfer_needed" | "backorder";
  leadTimeDays: number;
  transferAlternative: PartCheckItem["alternative_dealers"][number] | null;
}

interface BookingSuccess {
  booking: BookingApiItem;
  status: string;
  partsCheck: { status: string; leadTimeDays: number } | null;
}

const STEP_LABELS = ["Motor & Dealer", "Layanan & Jadwal", "Konfirmasi"];

const SERVICE_ICONS: Record<string, typeof Wrench> = {
  wrench: Wrench,
  gauge: Bike,
  disc: ShieldCheck,
  "circle-dot": Clock,
  stethoscope: Info,
};

function severity(status: string): number {
  return status === "backorder" ? 2 : status === "transfer_needed" ? 1 : 0;
}

function nextOpenDates(dealer: DealerListItem, fromKey: string, count = 3): string[] {
  const dates: string[] = [];
  for (let i = 0; i < 21 && dates.length < count; i++) {
    const key = addDaysKey(fromKey, i);
    if (getDayHours(JSON.stringify(dealer.hours), key)) dates.push(key);
  }
  return dates;
}

function partsSummaryText(status: string, leadTimeDays: number): string {
  if (status === "available") return "Semua part tersedia";
  if (status === "transfer_needed") return `Perlu transfer ± ${leadTimeDays} hari`;
  return `Inden ± ${leadTimeDays} hari`;
}

/* ---------------- Wizard ---------------- */

function BookingWizard() {
  const { riderName, riderPhone, homeAreaId, homeCity, homeLatitude, homeLongitude, updateRiderLocation } = useSession();
  const { toast } = useToast();
  const searchParams = useSearchParams();

  const today = useMemo(() => todayJakartaKey(), []);
  const maxDate = useMemo(() => addDaysKey(today, 60), [today]);

  /* Data master */
  const [motorcycles, setMotorcycles] = useState<Array<{
    id: string;
    vin: string;
    plateNumber: string | null;
    model: string;
    year: number;
    mileage: number;
    color: string | null;
    sourceType: string;
    activeBookings: number;
  }>>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [dealers, setDealers] = useState<DealerListItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  /* Pilihan */
  const [step, setStep] = useState(1);
  const [motorcycleId, setMotorcycleId] = useState("");
  const [dealerId, setDealerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(today);
  const [timeSlot, setTimeSlot] = useState("");
  const [notes, setNotes] = useState("");

  /* Data turunan */
  const [availability, setAvailability] = useState<DealerAvailability | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityReload, setAvailabilityReload] = useState(0);
  const [partsState, setPartsState] = useState<PartsState>({
    loading: false,
    error: "",
    items: [],
    status: "available",
    leadTimeDays: 0,
    transferAlternative: null,
  });
  const [partsReload, setPartsReload] = useState(0);

  /* Lokasi rumah & peta dealer */
  const [savingLocation, setSavingLocation] = useState(false);
  const [mapTileError, setMapTileError] = useState(false);
  const [mapKey, setMapKey] = useState(0);

  /* Submit */
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<BookingSuccess | null>(null);

  const topRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);

  const selectedMotor = motorcycles.find((m) => m.id === motorcycleId) ?? null;
  const selectedDealer = dealers.find((d) => d.id === dealerId) ?? null;
  const selectedService = services.find((s) => s.id === serviceId) ?? null;

  const home = useMemo<RiderHomePoint | null>(() => {
    if (homeLatitude === null || homeLongitude === null) return null;
    const area = findHomeArea(homeAreaId);
    return {
      city: homeCity ?? area?.city ?? "lokasi Anda",
      island: area?.island ?? "",
      latitude: homeLatitude,
      longitude: homeLongitude,
    };
  }, [homeAreaId, homeCity, homeLatitude, homeLongitude]);

  /**
   * Rekomendasi dikelompokkan per pulau:
   * hanya dealer di pulau yang sama dengan tempat tinggal rider yang diurutkan & ditandai rekomendasi.
   * Dealer di luar pulau tetap ditampilkan di bawah sebagai pilihan manual (bukan rekomendasi).
   */
  const { sameIslandDealers, otherIslandDealers } = useMemo(() => {
    if (!home || !home.island) return { sameIslandDealers: [] as DealerListItem[], otherIslandDealers: dealers };
    const byDistance = (a: DealerListItem, b: DealerListItem) =>
      haversineKm(home.latitude, home.longitude, a.latitude, a.longitude) -
      haversineKm(home.latitude, home.longitude, b.latitude, b.longitude);
    return {
      sameIslandDealers: dealers.filter((dealer) => dealer.island === home.island).sort(byDistance),
      otherIslandDealers: dealers.filter((dealer) => dealer.island !== home.island).sort(byDistance),
    };
  }, [dealers, home]);

  const orderedDealers = useMemo(
    () => (home ? [...sameIslandDealers, ...otherIslandDealers] : dealers),
    [home, sameIslandDealers, otherIslandDealers, dealers],
  );

  /** Hanya dealer satu pulau (maks. 3 terdekat) yang boleh menyandang status rekomendasi. */
  const recommendedIds = useMemo(
    () => (home ? sameIslandDealers.slice(0, 3).map((dealer) => dealer.id) : []),
    [home, sameIslandDealers],
  );

  const firstOtherIslandIndex = home ? sameIslandDealers.length : -1;

  /* ---------- Muat data awal ---------- */
  useEffect(() => {
    let cancelled = false;
    setInitialLoading(true);
    setInitialError("");
    Promise.all([
      fetch(`/api/motorcycles?rider=${encodeURIComponent(riderName)}`, { cache: "no-store" }).then(async (r) => {
        if (!r.ok) throw new Error("motor");
        return (await r.json()) as { motorcycles: typeof motorcycles };
      }),
      fetch("/api/services", { cache: "no-store" }).then(async (r) => {
        if (!r.ok) throw new Error("services");
        return (await r.json()) as { services: ServiceItem[] };
      }),
      fetch(`/api/dealers?date=${today}`, { cache: "no-store" }).then(async (r) => {
        if (!r.ok) throw new Error("dealers");
        return (await r.json()) as { dealers: DealerListItem[] };
      }),
    ])
      .then(([motoData, serviceData, dealerData]) => {
        if (cancelled) return;
        setMotorcycles(motoData.motorcycles);
        setServices(serviceData.services);
        setDealers(dealerData.dealers);

        // Preselect dari query string (tautan dari halaman dealer / garasi / layanan).
        const qMotor = searchParams.get("motor") || "";
        const qDealer = searchParams.get("dealer") || "";
        const qService = searchParams.get("layanan") || "";
        const qDate = searchParams.get("tanggal") || "";
        if (qMotor && motoData.motorcycles.some((m) => m.id === qMotor)) setMotorcycleId(qMotor);
        if (qDealer && dealerData.dealers.some((d) => d.id === qDealer)) setDealerId(qDealer);
        if (qService && serviceData.services.some((s) => s.id === qService)) setServiceId(qService);
        if (isValidDateKey(qDate) && qDate >= today && qDate <= addDaysKey(today, 60)) setDate(qDate);
      })
      .catch(() => {
        if (!cancelled) {
          setInitialError("Data garasi, layanan, dan dealer belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
        }
      })
      .finally(() => {
        if (!cancelled) setInitialLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // searchParams sengaja dibaca sekali saat pemuatan awal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riderName, today, reloadKey]);

  /* ---------- Ketersediaan bay per dealer & tanggal ---------- */
  useEffect(() => {
    if (!dealerId || !isValidDateKey(date)) {
      setAvailability(null);
      setAvailabilityLoading(false);
      setAvailabilityError("");
      return;
    }
    const controller = new AbortController();
    setAvailabilityLoading(true);
    setAvailabilityError("");
    fetch(`/api/dealers/${dealerId}/availability?date=${date}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("gagal");
        return (await res.json()) as DealerAvailability & { dealerName: string };
      })
      .then((data) => {
        setAvailability(data);
        setTimeSlot((prev) => (data.slots.some((s) => s.time === prev && s.available) ? prev : ""));
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAvailability(null);
        setAvailabilityError("Sisa bay dan slot jam belum bisa dimuat. Coba lagi.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAvailabilityLoading(false);
      });
    return () => controller.abort();
  }, [dealerId, date, availabilityReload]);

  /* ---------- Cek ketersediaan part (BR-07/08) ---------- */
  useEffect(() => {
    if (!dealerId || !selectedService) {
      setPartsState({ loading: false, error: "", items: [], status: "available", leadTimeDays: 0, transferAlternative: null });
      return;
    }
    if (selectedService.parts.length === 0) {
      setPartsState({ loading: false, error: "", items: [], status: "available", leadTimeDays: 0, transferAlternative: null });
      return;
    }
    const controller = new AbortController();
    setPartsState((prev) => ({ ...prev, loading: true, error: "" }));

    Promise.all(
      selectedService.parts.map(async (req) => {
        const res = await fetch(
          `/api/parts/availability?partNumber=${encodeURIComponent(req.partNumber)}&dealerId=${encodeURIComponent(dealerId)}&qty=${req.qty}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) throw new Error("parts");
        const data = (await res.json()) as Omit<PartCheckItem, "requested_qty"> & { requested_qty?: number };
        return { ...data, requested_qty: req.qty } as PartCheckItem;
      }),
    )
      .then((items) => {
        let status: PartsState["status"] = "available";
        for (const item of items) {
          if (severity(item.status) > severity(status)) status = item.status;
        }
        const notReady = items.filter((i) => i.status !== "available");
        const leadTimeDays = notReady.reduce((max, i) => Math.max(max, i.lead_time_days), 0);
        const transferItem = items.find((i) => i.status === "transfer_needed");
        setPartsState({
          loading: false,
          error: "",
          items,
          status,
          leadTimeDays: status === "available" ? 0 : leadTimeDays,
          transferAlternative: transferItem?.alternative_dealers[0] ?? null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPartsState((prev) => ({
          ...prev,
          loading: false,
          error: "Ketersediaan part belum bisa dicek. Periksa koneksi Anda lalu coba lagi.",
        }));
      });

    return () => controller.abort();
  }, [dealerId, selectedService, partsReload]);

  /* ---------- Fokus saat pindah langkah ---------- */
  useEffect(() => {
    if (result) {
      resultHeadingRef.current?.focus();
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [step, result]);

  const scrollTop = () => {
    window.setTimeout(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  };

  const goToStep = (next: number) => {
    setSubmitError("");
    setStep(next);
    scrollTop();
  };

  /* ---------- Validasi langkah ---------- */
  const selectDealer = (id: string) => {
    setDealerId(id);
    setTimeSlot("");
    setSubmitError("");
  };

  const handleHomeAreaChange = async (areaId: string) => {
    if (!areaId || areaId === homeAreaId) return;
    setSavingLocation(true);
    const res = await updateRiderLocation(areaId);
    setSavingLocation(false);
    if (!res.ok) {
      toast(res.error || "Kota tempat tinggal gagal disimpan. Coba lagi.", "error");
      return;
    }
    const area = HOME_AREAS.find((item) => item.id === areaId);
    // Area baru → kosongkan pilihan dealer agar peta otomatis zoom ke daerah tersebut.
    setDealerId("");
    setTimeSlot("");
    setSubmitError("");
    toast(
      `Tempat tinggal disimpan di ${area?.city ?? "lokasi baru"}. Peta diarahkan ke daerah tersebut dan rekomendasi diperbarui.`,
      "success",
    );
  };

  const step1Valid = Boolean(selectedMotor && selectedDealer);
  const step2Valid = Boolean(
    selectedService &&
      isValidDateKey(date) &&
      date >= today &&
      date <= maxDate &&
      timeSlot &&
      availability &&
      !availability.isClosed &&
      availability.slots.some((s) => s.time === timeSlot && s.available) &&
      !partsState.loading &&
      !partsState.error,
  );

  const handleNextFromStep1 = () => {
    if (!step1Valid) {
      toast("Pilih motor dan dealer resmi terlebih dahulu.", "error");
      return;
    }
    goToStep(2);
  };

  const handleNextFromStep2 = () => {
    if (!selectedService) {
      toast("Pilih paket servis terlebih dahulu.", "error");
      return;
    }
    if (!availability || availability.isClosed) {
      toast("Dealer tutup pada tanggal tersebut. Pilih tanggal buka lainnya.", "error");
      return;
    }
    if (!timeSlot) {
      toast("Pilih slot jam kedatangan yang masih tersedia.", "error");
      return;
    }
    if (partsState.error) {
      toast("Cek ulang ketersediaan part sebelum melanjutkan.", "error");
      return;
    }
    if (!step2Valid) {
      toast("Lengkapi layanan dan jadwal terlebih dahulu.", "error");
      return;
    }
    goToStep(3);
  };

  /* ---------- Submit booking ---------- */
  const handleSubmit = async () => {
    if (!selectedMotor || !selectedDealer || !selectedService || !timeSlot) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          riderName,
          riderPhone,
          motorcycleId,
          dealerId,
          serviceId,
          date,
          timeSlot,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const message = data.error || "Booking belum berhasil dibuat. Silakan coba lagi.";
        setSubmitError(message);
        toast(message, "error");
        if (res.status === 409) {
          setAvailabilityReload((k) => k + 1);
          if (data.field && ["motorcycleId", "dealerId"].includes(data.field)) goToStep(1);
          else if (data.field) goToStep(2);
        }
        return;
      }
      const success = data as BookingSuccess;
      setResult(success);
      setSubmitError("");
      toast(
        success.status === "CONFIRMED" ? "Booking terkonfirmasi. Slot dan part sudah diamankan." : "Booking diterima dan masuk antrean pengecekan stok.",
        success.status === "CONFIRMED" ? "success" : "info",
      );
    } catch {
      const message = "Server tidak dapat dihubungi. Booking Anda belum terkirim — silakan coba lagi.";
      setSubmitError(message);
      toast(message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const resetWizard = () => {
    setResult(null);
    setSubmitError("");
    setStep(1);
    setServiceId("");
    setTimeSlot("");
    setNotes("");
    setDate(today);
    setPartsState({ loading: false, error: "", items: [], status: "available", leadTimeDays: 0, transferAlternative: null });
    scrollTop();
  };

  /* ---------- Render states ---------- */

  if (initialLoading) {
    return (
      <div className="container-hd py-[var(--space-xl)]" role="status" aria-label="Memuat formulir booking">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton mt-[var(--space-s)] h-12 w-[60%] max-w-[520px]" />
        <div className="mt-[var(--space-xl)] grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="skeleton h-[72px] w-full" />
            <div className="skeleton mt-[var(--space-m)] h-[380px] w-full" />
          </div>
          <div className="lg:col-span-4">
            <div className="skeleton h-[360px] w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (initialError) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div role="alert" className="card mx-auto max-w-[620px] border-[color:var(--danger)] p-[var(--space-l)]">
          <AlertCircle size={28} className="text-[color:var(--danger)]" aria-hidden="true" />
          <h1 className="mt-[var(--space-s)] font-display text-[length:var(--step-3)] font-bold uppercase">Halaman booking gagal dimuat</h1>
          <p className="mt-[var(--space-s)] text-ink-2">{initialError}</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary mt-[var(--space-m)]">
            <RefreshCw size={16} aria-hidden="true" /> Coba lagi
          </button>
        </div>
      </div>
    );
  }

  /* ---------- Success screen ---------- */
  if (result) {
    const { booking } = result;
    const confirmed = booking.status === "CONFIRMED";
    const alt = result.partsCheck?.status === "transfer_needed" ? partsState.transferAlternative : null;
    return (
      <div className="container-hd py-[var(--space-xl)]">
        <div className="mx-auto max-w-[860px]">
          <div className="card overflow-hidden shadow-[var(--shadow-near),var(--shadow-far)]" role="status">
            <div className={`h-[6px] ${confirmed ? "bg-[color:var(--success)]" : "bg-accent"}`} aria-hidden="true" />
            <div className="p-[var(--space-l)] sm:p-[var(--space-2xl)]">
              <span
                className={`inline-flex h-14 w-14 items-center justify-center ${
                  confirmed ? "bg-[color:var(--success-bg)] text-[color:var(--success)]" : "bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                }`}
                aria-hidden="true"
              >
                {confirmed ? <CheckCircle2 size={30} /> : <Clock size={30} />}
              </span>
              <p className="eyebrow mt-[var(--space-m)]">{confirmed ? "Booking terkonfirmasi" : "Booking diterima · menunggu stok"}</p>
              <h1
                ref={resultHeadingRef}
                tabIndex={-1}
                className="display-xl mt-[var(--space-s)] outline-none"
              >
                {confirmed ? (
                  <>
                    Slot Anda sudah <span className="text-accent-text">diamankan.</span>
                  </>
                ) : (
                  <>
                    Jadwal ditahan dulu, <span className="text-accent-text">part sedang diurus.</span>
                  </>
                )}
              </h1>
              <p className="lead mt-[var(--space-m)] max-w-[60ch]">
                {confirmed
                  ? "Kode booking Anda sudah aktif. Part yang dibutuhkan telah dialokasikan untuk motor ini. Datang ke dealer sesuai jadwal dan tunjukkan kode booking."
                  : booking.partsStatus === "transfer_needed"
                    ? `Part yang dibutuhkan belum cukup di ${booking.dealer.shortName}, tetapi tersedia di cabang lain. Admin dealer akan mengonfirmasi transfer (estimasi ${booking.leadTimeDays ?? 2} hari). Jadwal baru disahkan setelah stok siap.`
                    : `Part yang dibutuhkan sedang inden di seluruh cabang, dengan estimasi ${booking.leadTimeDays ?? 14} hari. Admin dealer akan menghubungi Anda saat part tiba untuk mengonfirmasi jadwal.`}
              </p>

              <div className="mt-[var(--space-l)] grid gap-px border border-line bg-line sm:grid-cols-3">
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Kode booking</p>
                  <p className="mt-[var(--space-2xs)] font-mono text-[length:var(--step-1)] font-semibold tracking-[0.04em] text-ink">{booking.code}</p>
                </div>
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Jadwal</p>
                  <p className="mt-[var(--space-2xs)] font-semibold leading-snug text-ink">
                    {formatDateLong(booking.date)}
                    <br />
                    {booking.timeSlot} WIB
                  </p>
                </div>
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Dealer</p>
                  <p className="mt-[var(--space-2xs)] font-semibold leading-snug text-ink">{booking.dealer.name}</p>
                  <p className="mt-1 text-[length:var(--step--1)] text-ink-3">{booking.dealer.city}</p>
                </div>
              </div>

              {!confirmed && alt && (
                <div className="mt-[var(--space-m)] border-l-[3px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                  <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.06em]">Opsi transfer stok</p>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                    Stok tersedia di <strong>{alt.dealer_name}</strong> ({alt.city}) sebanyak {alt.available_qty} unit, estimasi
                    pengiriman {alt.transfer_days} hari. Tim dealer akan memproses transfer ini—Anda tidak perlu menghubungi cabang
                    tersebut.
                  </p>
                </div>
              )}

              <dl className="mt-[var(--space-m)] grid gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] sm:grid-cols-2">
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Motor</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{booking.motorcycle.model} {booking.motorcycle.year}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Layanan</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{booking.service.name}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Estimasi biaya</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{formatRupiah(booking.estimatedTotal)}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Pembayaran</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">Di dealer setelah servis</dd>
                </div>
              </dl>

              <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xs)] sm:flex-row sm:flex-wrap">
                <Link href={`/rider/booking/${booking.id}`} className="btn btn-primary btn-lg">
                  Lacak work order <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <button type="button" onClick={resetWizard} className="btn btn-secondary btn-lg">
                  Booking servis lain
                </button>
                <Link href="/rider/booking" className="btn btn-ghost btn-lg">
                  Semua booking
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- Wizard ---------- */
  return (
    <div className="border-b border-line bg-base" ref={topRef}>
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-xl)]">
          <p className="eyebrow">Modul booking servis</p>
          <h1 className="display-xl mt-[var(--space-s)]">
            Buat booking <span className="text-accent-text">servis.</span>
          </h1>
          <p className="lead mt-[var(--space-s)] max-w-[62ch]">
            Pilih motor, dealer resmi, layanan, dan slot kedatangan. Sistem memeriksa sisa bay dan stok part sebelum jadwal
            disahkan. Tidak ada pembayaran di muka.
          </p>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="lg:col-span-8">
            {/* Step indicator */}
            <ol className="grid grid-cols-3 border border-line bg-surface" aria-label="Langkah booking">
              {STEP_LABELS.map((label, index) => {
                const number = index + 1;
                const current = step === number;
                const done = step > number;
                return (
                  <li
                    key={label}
                    aria-current={current ? "step" : undefined}
                    className={`relative flex flex-col gap-1 px-[var(--space-xs)] py-[var(--space-s)] sm:flex-row sm:items-center sm:gap-[var(--space-xs)] sm:px-[var(--space-s)] ${
                      index > 0 ? "border-l border-line" : ""
                    } ${current ? "bg-ink text-base" : ""}`}
                  >
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-[length:var(--step-0)] font-extrabold ${
                        current
                          ? "bg-accent text-[#111111]"
                          : done
                            ? "bg-[color:var(--success-bg)] text-[color:var(--success)]"
                            : "border border-line text-ink-3"
                      }`}
                      aria-hidden="true"
                    >
                      {done ? <Check size={15} /> : number}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] ${current ? "text-white/60" : "text-ink-3"}`}>
                        Langkah {number}
                      </span>
                      <span className={`block text-[length:var(--step--1)] font-semibold leading-tight sm:text-[length:var(--step-0)] ${current ? "text-base" : "text-ink"}`}>
                        {label}
                      </span>
                    </span>
                    {current && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent" aria-hidden="true" />}
                  </li>
                );
              })}
            </ol>

            <div className="card mt-[var(--space-m)] p-[var(--space-m)] sm:p-[var(--space-l)]">
              <h2 ref={headingRef} tabIndex={-1} className="display-md outline-none">
                {step === 1 && "Pilih motor & dealer"}
                {step === 2 && "Pilih layanan & jadwal"}
                {step === 3 && "Periksa & konfirmasi"}
              </h2>

              {/* ================= STEP 1 ================= */}
              {step === 1 && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xl)]">
                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">1. Motor yang akan diservis</legend>
                    {motorcycles.length === 0 ? (
                      <div className="border border-dashed border-line-strong bg-base p-[var(--space-m)]">
                        <span className="inline-flex h-11 w-11 items-center justify-center border border-line bg-surface text-accent-text" aria-hidden="true">
                          <Bike size={22} />
                        </span>
                        <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-bold uppercase">Garasi Anda masih kosong</h3>
                        <p className="mt-[var(--space-2xs)] max-w-[48ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                          Daftarkan motor terlebih dahulu agar kami bisa mencocokkan layanan dan part dengan VIN Anda. Prosesnya
                          kurang dari satu menit.
                        </p>
                        <Link href="/garasi" className="btn btn-primary mt-[var(--space-m)]">
                          <Bike size={17} aria-hidden="true" /> Tambah motor di garasi
                        </Link>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-[var(--space-xs)]">
                        {motorcycles.map((moto) => {
                          const selected = motorcycleId === moto.id;
                          return (
                            <label key={moto.id} className="option-card items-start" data-selected={selected}>
                              <input
                                type="radio"
                                name="motorcycleId"
                                value={moto.id}
                                checked={selected}
                                onChange={() => {
                                  setMotorcycleId(moto.id);
                                  setSubmitError("");
                                }}
                              />
                              <span className="radio-dot" aria-hidden="true" />
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                  <span className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                                    {moto.model} <span className="font-semibold text-ink-3">{moto.year}</span>
                                  </span>
                                  <span className="tag border-accent text-accent-text">{moto.sourceType}</span>
                                  {moto.activeBookings > 0 && <span className="tag">Sudah ada booking aktif</span>}
                                </span>
                                <span className="mt-[var(--space-2xs)] block break-all font-mono text-[length:var(--step--2)] tracking-[0.03em] text-ink-2">
                                  VIN {moto.vin}
                                </span>
                                <span className="mt-1 block text-[length:var(--step--1)] text-ink-3">
                                  {moto.plateNumber || "Tanpa nomor polisi"}
                                  {moto.color ? ` · ${moto.color}` : ""} · {new Intl.NumberFormat("id-ID").format(moto.mileage)} km
                                </span>
                              </span>
                            </label>
                          );
                        })}
                        <Link href="/garasi" className="link-arrow self-start">
                          + Tambah motor lain di garasi
                        </Link>
                      </div>
                    )}
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">2. Dealer resmi tujuan servis</legend>

                    {/* Kota tempat tinggal → dasar rekomendasi dealer terdekat */}
                    <div className="border border-line bg-base p-[var(--space-s)]">
                      <div className="flex flex-col gap-[var(--space-s)] sm:flex-row sm:items-end sm:justify-between">
                        <div className="field w-full sm:max-w-[320px]">
                          <label htmlFor="rider-home-area" className="flex items-center gap-1.5">
                            <Home size={15} className="text-accent-text" aria-hidden="true" />
                            Kota tempat tinggal Anda
                          </label>
                          <select
                            id="rider-home-area"
                            className="select"
                            value={homeAreaId ?? ""}
                            onChange={(event) => void handleHomeAreaChange(event.target.value)}
                            disabled={savingLocation}
                            aria-describedby="rider-home-area-hint"
                          >
                            <option value="">— Pilih kota tempat tinggal —</option>
                            {HOME_AREAS.map((area) => (
                              <option key={area.id} value={area.id}>
                                {area.city} — {area.province}
                              </option>
                            ))}
                          </select>
                        </div>
                        <p id="rider-home-area-hint" className="max-w-[46ch] text-[length:var(--step--1)] leading-relaxed text-ink-2 sm:text-right">
                          {savingLocation ? (
                            "Menyimpan lokasi tempat tinggal…"
                          ) : home ? (
                            sameIslandDealers.length > 0 ? (
                              <>
                                Rekomendasi dihitung dari <strong className="font-semibold text-ink">{home.city}</strong> dan hanya
                                mencakup dealer resmi di <strong className="font-semibold text-ink">Pulau {home.island}</strong>.
                              </>
                            ) : (
                              <>
                                Belum ada dealer resmi di <strong className="font-semibold text-ink">Pulau {home.island}</strong>.
                                Dealer di luar pulau tetap dapat dipilih manual, tetapi tidak masuk rekomendasi.
                              </>
                            )
                          ) : (
                            "Pilih kota tempat tinggal agar dealer terdekat di pulau yang sama ditandai ★ sebagai rekomendasi. Anda tetap bebas memilih dealer mana pun."
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="mt-[var(--space-s)] grid gap-[var(--space-m)] lg:grid-cols-12">
                      {/* Peta interaktif */}
                      <div className="lg:col-span-7">
                        <div className="card overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-x-[var(--space-s)] gap-y-1 border-b border-line px-[var(--space-s)] py-2">
                            <p className="inline-flex items-center gap-1.5 text-[length:var(--step--1)] font-semibold text-ink">
                              <MapPin size={15} className="text-accent-text" aria-hidden="true" />
                              Peta dealer resmi
                              {home && (
                                <span className="font-normal text-ink-3">
                                  · area <strong className="font-semibold text-ink-2">{home.city}</strong>
                                </span>
                              )}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1">
                              <p className="text-[10px] text-ink-3">
                                <span className="font-bold text-[color:var(--success)]">★</span> rekomendasi pulau sama · klik pin untuk memilih
                              </p>
                              {home && dealerId && (
                                <button
                                  type="button"
                                  onClick={() => selectDealer("")}
                                  className="inline-flex min-h-[32px] items-center gap-1 border border-line px-2 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:border-accent hover:text-accent-text"
                                >
                                  <Home size={12} aria-hidden="true" /> Kembali ke area saya
                                </button>
                              )}
                            </div>
                          </div>
                          {mapTileError && (
                            <div className="flex items-start gap-2 border-b border-line bg-[color:var(--warning-bg)] px-[var(--space-s)] py-2 text-[color:var(--warning-text)]" role="status">
                              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                              <p className="text-[length:var(--step--2)] leading-snug">
                                Sebagian gambar peta gagal dimuat. Daftar dealer di bawah tetap bisa dipakai memilih dealer.
                              </p>
                            </div>
                          )}
                          <div className="h-[300px] w-full sm:h-[340px]">
                            {dealers.length === 0 ? (
                              <div className="flex h-full w-full items-center justify-center bg-surface text-[length:var(--step--1)] text-ink-3">
                                Belum ada dealer resmi untuk ditampilkan.
                              </div>
                            ) : (
                              <BookingMapBoundary
                                key={mapKey}
                                onRetry={() => {
                                  setMapTileError(false);
                                  setMapKey((k) => k + 1);
                                }}
                              >
                                <BookingDealerMap
                                  dealers={dealers}
                                  orderedDealers={orderedDealers}
                                  selectedId={dealerId}
                                  recommendedIds={recommendedIds}
                                  home={home}
                                  onSelect={selectDealer}
                                  onTileError={() => setMapTileError(true)}
                                />
                              </BookingMapBoundary>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Daftar dealer + rekomendasi (juga fallback bila peta gagal) */}
                      <div className="lg:col-span-5">
                        <p className="field-label mb-[var(--space-2xs)]">
                          {home
                            ? sameIslandDealers.length > 0
                              ? `Rekomendasi Pulau ${home.island} · terdekat dari ${home.city}`
                              : `Tidak ada dealer resmi di Pulau ${home.island}`
                            : "Daftar dealer resmi"}
                        </p>
                        {home && home.island && sameIslandDealers.length === 0 && (
                          <div className="mb-[var(--space-2xs)] flex items-start gap-2 border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-2.5 text-[color:var(--warning-text)]" role="status">
                            <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <p className="text-[length:var(--step--2)] leading-snug">
                              Belum ada dealer resmi di Pulau {home.island}. Daftar di bawah adalah dealer pulau lain—bukan
                              rekomendasi—dan tetap bisa dipilih manual.
                            </p>
                          </div>
                        )}
                        <ul
                          className="flex max-h-[300px] flex-col gap-2 overflow-y-auto pr-1 sm:max-h-[340px]"
                          aria-label="Daftar dealer resmi tujuan servis"
                        >
                          {orderedDealers.map((dealer, index) => {
                            const selected = dealerId === dealer.id;
                            const recommended = recommendedIds.includes(dealer.id);
                            const otherIsland = Boolean(home && home.island && dealer.island !== home.island);
                            const distance = home
                              ? haversineKm(home.latitude, home.longitude, dealer.latitude, dealer.longitude)
                              : null;
                            return (
                              <Fragment key={dealer.id}>
                                {index === firstOtherIslandIndex && otherIslandDealers.length > 0 && (
                                  <li aria-hidden="true" className="flex items-center gap-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-3">
                                    <span className="h-px flex-1 bg-line" />
                                    <span>Di luar Pulau {home?.island} · bukan rekomendasi</span>
                                    <span className="h-px flex-1 bg-line" />
                                  </li>
                                )}
                                <li>
                                  <button
                                    type="button"
                                    onClick={() => selectDealer(dealer.id)}
                                    aria-pressed={selected}
                                    className={`group flex w-full items-start justify-between gap-2 border p-2.5 text-left transition-colors ${
                                      selected
                                        ? "border-accent bg-surface shadow-[inset_3px_0_0_var(--accent)]"
                                        : otherIsland
                                          ? "border-dashed border-line bg-base hover:border-line-strong hover:bg-surface"
                                          : "border-line bg-base hover:border-line-strong hover:bg-surface"
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-start gap-2.5">
                                      <span
                                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-[length:var(--step-0)] font-extrabold ${
                                          selected
                                            ? "bg-accent text-[#111111]"
                                            : recommended
                                              ? "border border-[color:var(--success)] text-[color:var(--success)]"
                                              : "border border-line text-ink-2"
                                        }`}
                                        aria-hidden="true"
                                      >
                                        {index + 1}
                                      </span>
                                      <span className="min-w-0">
                                        <span className="block text-[length:var(--step--1)] font-semibold leading-snug text-ink">
                                          {dealer.shortName} <span className="font-normal text-ink-3">· {dealer.city}</span>
                                        </span>
                                        <span className="mt-0.5 block text-[length:var(--step--2)] leading-snug text-ink-2">
                                          {dealer.name}
                                        </span>
                                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                          {recommended && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-[color:var(--success)]">
                                              <Star size={11} fill="currentColor" aria-hidden="true" /> Rekomendasi #{index + 1}
                                            </span>
                                          )}
                                          {otherIsland && (
                                            <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[color:var(--warning-text)]">
                                              Luar pulau
                                            </span>
                                          )}
                                          {distance !== null ? (
                                            <span className="text-[10px] font-medium text-ink-3">
                                              ± {formatDistanceKm(distance)} dari rumah
                                            </span>
                                          ) : (
                                            <span className="text-[10px] text-ink-3">{dealer.totalBays} bay servis</span>
                                          )}
                                        </span>
                                      </span>
                                    </span>
                                    {selected && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />}
                                  </button>
                                </li>
                              </Fragment>
                            );
                          })}
                        </ul>
                        <p className="mt-[var(--space-2xs)] flex items-start gap-1.5 text-[length:var(--step--2)] leading-snug text-ink-3">
                          <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                          Jarak adalah perkiraan garis lurus dari pusat kota tempat tinggal. Rekomendasi hanya untuk dealer di pulau
                          yang sama; dealer di luar pulau tetap dapat dipilih manual.
                        </p>
                      </div>
                    </div>
                  </fieldset>

                  {selectedDealer && (
                    <div className="border border-line bg-base p-[var(--space-m)]">
                      <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                        <div>
                          <p className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{selectedDealer.name}</p>
                          <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                            {selectedDealer.address}
                          </p>
                        </div>
                        <span className="tag border-accent text-accent-text">Resmi</span>
                      </div>
                      <dl className="mt-[var(--space-s)] grid gap-[var(--space-xs)] border-t border-line pt-[var(--space-s)] text-[length:var(--step--1)] sm:grid-cols-2">
                        <div className="flex items-start gap-[var(--space-2xs)]">
                          <Clock size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                          <div>
                            <dt className="font-semibold text-ink">Jam bengkel</dt>
                            <dd className="text-ink-2">{selectedDealer.workshopNote || summarizeHours(JSON.stringify(selectedDealer.hours))}</dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-[var(--space-2xs)]">
                          <Phone size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                          <div>
                            <dt className="font-semibold text-ink">Telepon</dt>
                            <dd className="text-ink-2">{selectedDealer.phone}</dd>
                          </div>
                        </div>
                        <div className="flex items-start gap-[var(--space-2xs)] sm:col-span-2">
                          <MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                          <div>
                            <dt className="font-semibold text-ink">Sisa bay untuk {formatDateLong(date)}</dt>
                            <dd className="text-ink-2">
                              {availabilityLoading ? (
                                "Menghitung sisa bay…"
                              ) : availability?.isClosed ? (
                                "Bengkel tutup pada tanggal ini. Anda bisa memilih tanggal lain di langkah berikutnya."
                              ) : availability ? (
                                <>
                                  <strong className="text-ink">{availability.remainingBays}</strong> dari {availability.totalBays} bay kosong
                                  {availability.remainingBays === 0 ? " — pilih tanggal atau dealer lain." : "."}
                                </>
                              ) : (
                                "Sisa bay belum tersedia."
                              )}
                            </dd>
                          </div>
                        </div>
                      </dl>
                    </div>
                  )}

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-end">
                    <button type="button" onClick={handleNextFromStep1} className="btn btn-primary btn-lg" disabled={!step1Valid}>
                      Lanjut pilih layanan <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP 2 ================= */}
              {step === 2 && selectedDealer && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xl)]">
                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">1. Paket servis</legend>
                    <div className="flex flex-col gap-[var(--space-xs)]">
                      {services.map((service) => {
                        const selected = serviceId === service.id;
                        const Icon = SERVICE_ICONS[service.icon] ?? Wrench;
                        return (
                          <label key={service.id} className="option-card items-start" data-selected={selected}>
                            <input
                              type="radio"
                              name="serviceId"
                              value={service.id}
                              checked={selected}
                              onChange={() => {
                                setServiceId(service.id);
                                setSubmitError("");
                              }}
                            />
                            <span className="radio-dot" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                <Icon size={18} className="text-accent-text" aria-hidden="true" />
                                <span className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{service.name}</span>
                                {service.isPopular && <span className="tag border-accent text-accent-text">Paling dipilih</span>}
                              </span>
                              <span className="mt-[var(--space-2xs)] block text-[length:var(--step--1)] leading-relaxed text-ink-2">{service.shortDescription}</span>
                              <span className="mt-[var(--space-xs)] flex flex-wrap items-baseline gap-x-[var(--space-s)] gap-y-1">
                                <span className="font-display text-[length:var(--step-2)] font-extrabold leading-none">{formatRupiah(service.estimatedTotal)}</span>
                                <span className="text-[length:var(--step--2)] text-ink-3">
                                  Jasa {formatRupiah(service.laborPrice)}
                                  {service.partsTotal > 0 ? ` + part ${formatRupiah(service.partsTotal)}` : " · tanpa part wajib"} · ± {service.durationMinutes} menit
                                </span>
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">2. Tanggal kedatangan</legend>
                    <div className="grid gap-[var(--space-s)] sm:grid-cols-[220px_1fr] sm:items-start">
                      <div>
                        <label htmlFor="booking-date" className="sr-only">
                          Tanggal servis
                        </label>
                        <input
                          id="booking-date"
                          type="date"
                          className="input"
                          min={today}
                          max={maxDate}
                          value={date}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (isValidDateKey(value)) {
                              setDate(value);
                              setSubmitError("");
                            }
                          }}
                          aria-describedby="booking-date-hint"
                        />
                        <p id="booking-date-hint" className="field-hint mt-[var(--space-2xs)]">
                          Pilih antara hari ini dan {formatDateLong(maxDate)}.
                        </p>
                      </div>
                      <div className="border border-line bg-base p-[var(--space-s)]">
                        <p className="font-semibold text-ink">{formatDateLong(date)}</p>
                        <p className="mt-1 text-[length:var(--step--1)] text-ink-2">
                          {availabilityLoading
                            ? "Memeriksa jadwal bengkel…"
                            : availability?.isClosed
                              ? "Bengkel tutup pada hari ini."
                              : availability
                                ? `Bengkel buka ${availability.hours?.[0]}–${availability.hours?.[1]} WIB · ${availability.remainingBays} dari ${availability.totalBays} bay kosong.`
                                : "Jadwal belum tersedia."}
                        </p>
                        {!availabilityLoading && availability?.isClosed && (
                          <div className="mt-[var(--space-xs)]">
                            <p className="text-[length:var(--step--1)] font-semibold text-ink">Pilih tanggal buka terdekat:</p>
                            <div className="mt-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
                              {nextOpenDates(selectedDealer, date, 3).map((key) => (
                                <button key={key} type="button" className="chip" onClick={() => setDate(key)}>
                                  {formatDateLong(key).replace(/^\w+,\s*/, "")}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {availabilityError && (
                          <div className="mt-[var(--space-xs)]">
                            <p className="field-error" role="alert">
                              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {availabilityError}
                            </p>
                            <button type="button" onClick={() => setAvailabilityReload((k) => k + 1)} className="btn btn-secondary btn-sm mt-[var(--space-2xs)]">
                              <RefreshCw size={14} aria-hidden="true" /> Muat ulang jadwal
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-2xs)]">3. Slot jam kedatangan</legend>
                    <p id="slot-hint" className="field-hint mb-[var(--space-xs)]">
                      Sisa bay dihitung per tanggal. Slot yang sudah penuh tidak dapat dipilih.
                    </p>
                    {availabilityLoading ? (
                      <div className="flex flex-wrap gap-[var(--space-2xs)]" role="status" aria-label="Memuat slot jam">
                        {[0, 1, 2, 3, 4, 5].map((n) => (
                          <div key={n} className="skeleton h-11 w-[84px]" />
                        ))}
                      </div>
                    ) : availability && !availability.isClosed && availability.slots.length > 0 ? (
                      <>
                        {availability.remainingBays === 0 && (
                          <p className="mb-[var(--space-xs)] flex items-start gap-1.5 border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-xs)] text-[length:var(--step--1)] text-[color:var(--danger-text)]" role="status">
                            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                            Semua {availability.totalBays} bay di dealer ini sudah terpakai pada tanggal tersebut. Pilih tanggal lain atau kembali ke langkah 1 untuk mengganti dealer.
                          </p>
                        )}
                        <div className="flex flex-wrap gap-[var(--space-2xs)]" role="group" aria-labelledby="slot-legend" aria-describedby="slot-hint">
                          <span id="slot-legend" className="sr-only">
                            Pilih jam kedatangan
                          </span>
                          {availability.slots.map((slot) => {
                            const active = timeSlot === slot.time;
                            const full = !slot.available;
                            return (
                              <button
                                key={slot.time}
                                type="button"
                                className="chip min-w-[88px] font-mono text-[length:var(--step-0)]"
                                aria-pressed={active}
                                disabled={full}
                                onClick={() => {
                                  setTimeSlot(slot.time);
                                  setSubmitError("");
                                }}
                              >
                                {slot.time}
                                {" "}
                                <span className="font-sans text-[length:var(--step--2)] font-medium opacity-70">
                                  {full ? "penuh" : `${Math.max(0, availability.totalBays - slot.booked)} bay`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {availability.slots.every((s) => !s.available) && availability.remainingBays > 0 && (
                          <p className="mt-[var(--space-xs)] field-error" role="status">
                            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            Semua slot jam di tanggal ini penuh. Coba tanggal lain.
                          </p>
                        )}
                      </>
                    ) : !availability?.isClosed ? (
                      <p className="text-[length:var(--step--1)] text-ink-3">Pilih tanggal terlebih dahulu untuk melihat slot jam.</p>
                    ) : (
                      <p className="text-[length:var(--step--1)] text-ink-3">Tidak ada slot karena bengkel tutup pada tanggal ini.</p>
                    )}
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-2xs)]">4. Ketersediaan part</legend>
                    <p className="field-hint mb-[var(--space-xs)]">
                      Kami hanya menawarkan stok bebas—part yang sudah dipesan untuk servis lain tidak dihitung.
                    </p>

                    {!selectedService ? (
                      <p className="border border-dashed border-line-strong p-[var(--space-m)] text-[length:var(--step--1)] text-ink-3">
                        Pilih paket servis untuk mengecek ketersediaan part di {selectedDealer.shortName}.
                      </p>
                    ) : partsState.loading ? (
                      <div className="flex items-center gap-[var(--space-xs)] border border-line bg-base p-[var(--space-m)]" role="status">
                        <LoaderCircle size={19} className="animate-spin text-accent-text" aria-hidden="true" />
                        <p className="text-[length:var(--step--1)] text-ink-2">Mengecek stok part di dealer ini dan cabang lain…</p>
                      </div>
                    ) : partsState.error ? (
                      <div className="border border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-m)]" role="alert">
                        <p className="field-error">
                          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {partsState.error}
                        </p>
                        <button type="button" onClick={() => setPartsReload((k) => k + 1)} className="btn btn-secondary btn-sm mt-[var(--space-xs)]">
                          <RefreshCw size={14} aria-hidden="true" /> Cek ulang stok
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`border-l-[4px] p-[var(--space-s)] ${
                          partsState.status === "available"
                            ? "border-[color:var(--success)] bg-[color:var(--success-bg)] text-[color:var(--success)]"
                            : partsState.status === "transfer_needed"
                              ? "border-accent bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                              : "border-[color:var(--danger)] bg-[color:var(--danger-bg)] text-[color:var(--danger-text)]"
                        }`}
                      >
                        <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step-0)] font-bold">
                          {partsState.status === "available" ? (
                            <CheckCircle2 size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {partsState.status === "available" && "Semua part tersedia di dealer ini."}
                            {partsState.status === "transfer_needed" &&
                              `Perlu transfer dari cabang lain (estimasi ${partsState.leadTimeDays} hari).`}
                            {partsState.status === "backorder" &&
                              `Part belum tersedia di seluruh cabang — estimasi inden ${partsState.leadTimeDays} hari.`}
                          </span>
                        </p>

                        {partsState.items.length > 0 && (
                          <ul className="mt-[var(--space-s)] flex flex-col gap-[var(--space-xs)] border-t border-current/20 pt-[var(--space-s)]">
                            {partsState.items.map((item) => (
                              <li key={item.part_number} className="text-[length:var(--step--1)] leading-snug">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-s)] gap-y-[var(--space-3xs)]">
                                  <span className="font-semibold">
                                    {item.name}{" "}
                                    <span className="ml-1 inline-block font-mono font-normal opacity-80">
                                      {item.part_number} × {item.requested_qty}
                                    </span>
                                  </span>
                                  <span className="font-semibold uppercase tracking-[0.06em]">
                                    {item.status === "available"
                                      ? `Tersedia (${item.selected_dealer_stock} bebas)`
                                      : item.status === "transfer_needed"
                                        ? "Transfer"
                                        : "Inden"}
                                  </span>
                                </div>
                                {item.status === "transfer_needed" && item.alternative_dealers.length > 0 && (
                                  <p className="mt-1 opacity-90">
                                    Alternatif:{" "}
                                    {item.alternative_dealers
                                      .slice(0, 2)
                                      .map((alt) => `${alt.dealer_name} (${alt.available_qty} unit, ± ${alt.transfer_days} hari)`)
                                      .join(" · ")}
                                  </p>
                                )}
                                {item.status === "backorder" && (
                                  <p className="mt-1 opacity-90">
                                    Stok bebas di dealer ini {item.selected_dealer_stock} dan tidak ada cabang lain yang bisa transfer.
                                    Estimasi inden {item.lead_time_days} hari.
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}

                        <p className="mt-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed">
                          {partsState.status === "available"
                            ? "Booking akan langsung berstatus Terkonfirmasi dan stok part dialokasikan untuk Anda."
                            : partsState.status === "transfer_needed"
                              ? "Booking tetap bisa dibuat, tetapi berstatus Menunggu Stok. Admin dealer akan mengonfirmasi transfer sebelum jadwal disahkan."
                              : "Booking tetap bisa dibuat dengan status Menunggu Stok. Anda akan dihubungi saat part tiba; jadwal belum disahkan sebelum itu."}
                        </p>
                      </div>
                    )}
                  </fieldset>

                  <div className="field">
                    <label htmlFor="booking-notes">
                      Catatan untuk teknisi <span className="optional">(opsional)</span>
                    </label>
                    <textarea
                      id="booking-notes"
                      className="textarea"
                      maxLength={500}
                      placeholder="Contoh: suara mesin sedikit kasar saat dingin, minta dicek juga rem belakang."
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      aria-describedby="booking-notes-hint"
                    />
                    <p id="booking-notes-hint" className="field-hint">
                      {notes.length}/500 karakter. Jangan tulis data sensitif seperti nomor kartu atau PIN.
                    </p>
                  </div>

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-between">
                    <button type="button" onClick={() => goToStep(1)} className="btn btn-ghost">
                      <ArrowLeft size={17} aria-hidden="true" /> Kembali
                    </button>
                    <button type="button" onClick={handleNextFromStep2} className="btn btn-primary btn-lg" disabled={!step2Valid}>
                      Lanjut ke konfirmasi <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* ================= STEP 3 ================= */}
              {step === 3 && selectedMotor && selectedDealer && selectedService && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-l)]">
                  {submitError && (
                    <div className="border-l-[4px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[color:var(--danger-text)]" role="alert">
                      <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step--1)] font-semibold leading-relaxed">
                        <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {submitError}
                      </p>
                    </div>
                  )}

                  <section aria-labelledby="ringkasan-booking-heading">
                    <h3 id="ringkasan-booking-heading" className="font-display text-[length:var(--step-1)] font-bold uppercase tracking-[0.06em] text-ink-2">
                      Ringkasan booking
                    </h3>
                    <dl className="mt-[var(--space-s)] border-t border-line">
                      {[
                        { label: "Motor", value: `${selectedMotor.model} ${selectedMotor.year}`, sub: `VIN ${selectedMotor.vin}${selectedMotor.plateNumber ? ` · ${selectedMotor.plateNumber}` : ""}` },
                        { label: "Dealer", value: selectedDealer.name, sub: `${selectedDealer.city} · ${selectedDealer.phone}` },
                        { label: "Layanan", value: selectedService.name, sub: `Estimasi pengerjaan ± ${selectedService.durationMinutes} menit` },
                        { label: "Jadwal", value: `${formatDateLong(date)}`, sub: `Pukul ${timeSlot} WIB` },
                      ].map((row) => (
                        <div key={row.label} className="grid gap-1 border-b border-line py-[var(--space-s)] sm:grid-cols-[140px_1fr] sm:gap-[var(--space-s)]">
                          <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">{row.label}</dt>
                          <dd>
                            <p className="font-semibold leading-snug text-ink">{row.value}</p>
                            <p className="mt-0.5 break-words text-[length:var(--step--1)] text-ink-2">{row.sub}</p>
                          </dd>
                        </div>
                      ))}
                      {notes.trim() && (
                        <div className="grid gap-1 border-b border-line py-[var(--space-s)] sm:grid-cols-[140px_1fr] sm:gap-[var(--space-s)]">
                          <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Catatan</dt>
                          <dd className="text-[length:var(--step-0)] leading-relaxed text-ink-2">{notes.trim()}</dd>
                        </div>
                      )}
                    </dl>
                  </section>

                  <section aria-labelledby="estimasi-heading" className="border border-line bg-base p-[var(--space-m)]">
                    <h3 id="estimasi-heading" className="font-display text-[length:var(--step-1)] font-bold uppercase tracking-[0.06em] text-ink-2">
                      Estimasi biaya
                    </h3>
                    <dl className="mt-[var(--space-s)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step-0)]">
                      <div className="flex justify-between gap-[var(--space-s)]">
                        <dt className="text-ink-2">Biaya jasa</dt>
                        <dd className="font-medium">{formatRupiah(selectedService.laborPrice)}</dd>
                      </div>
                      {selectedService.parts.map((req) => (
                        <div key={req.partNumber} className="flex justify-between gap-[var(--space-s)]">
                          <dt className="text-ink-2">
                            {req.name} <span className="font-mono text-[length:var(--step--1)] text-ink-3">× {req.qty}</span>
                          </dt>
                          <dd className="shrink-0 font-medium">{formatRupiah(req.price * req.qty)}</dd>
                        </div>
                      ))}
                      <div className="mt-[var(--space-2xs)] flex items-baseline justify-between gap-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                        <dt className="font-display text-[length:var(--step-2)] font-extrabold uppercase">Total estimasi</dt>
                        <dd className="font-display text-[length:var(--step-3)] font-extrabold leading-none text-accent-text">
                          {formatRupiah(selectedService.estimatedTotal)}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-[var(--space-xs)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                      Estimasi awal dihitung dari harga jasa dan stok bebas part saat ini. Biaya akhir dikonfirmasi dealer setelah
                      diagnosa; temuan tambahan selalu memerlukan persetujuan Anda.
                    </p>
                  </section>

                  <div
                    className={`border-l-[4px] p-[var(--space-s)] ${
                      partsState.status === "available"
                        ? "border-[color:var(--success)] bg-[color:var(--success-bg)] text-[color:var(--success)]"
                        : "border-accent bg-[color:var(--warning-bg)] text-[color:var(--warning-text)]"
                    }`}
                  >
                    <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step-0)] font-bold">
                      {partsState.status === "available" ? (
                        <CheckCircle2 size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {partsState.status === "available"
                          ? "Siap dikonfirmasi — slot dan part tersedia."
                          : partsState.status === "transfer_needed"
                            ? `Jadwal akan ditahan — part perlu transfer (estimasi ${partsState.leadTimeDays} hari).`
                            : `Jadwal akan ditahan — part inden (estimasi ${partsState.leadTimeDays} hari).`}
                      </span>
                    </p>
                    <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">
                      {partsState.status === "available"
                        ? "Setelah dikonfirmasi, slot bay dan stok part langsung diamankan untuk Anda. Tidak ada pembayaran di muka."
                        : partsState.transferAlternative
                          ? `Stok pengganti tersedia di ${partsState.transferAlternative.dealer_name} (${partsState.transferAlternative.city}) dan akan ditransfer ke ${selectedDealer.shortName}. Anda tidak dikenakan biaya sekarang.`
                          : "Anda tidak dikenakan biaya sekarang. Admin dealer akan menghubungi Anda saat part tiba untuk mengesahkan jadwal."}
                    </p>
                  </div>

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-between">
                    <button type="button" onClick={() => goToStep(2)} className="btn btn-ghost" disabled={submitting}>
                      <ArrowLeft size={17} aria-hidden="true" /> Kembali
                    </button>
                    <button type="button" onClick={() => void handleSubmit()} className="btn btn-primary btn-lg" disabled={submitting} aria-busy={submitting}>
                      {submitting ? (
                        <LoaderCircle size={19} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <CalendarCheck size={19} aria-hidden="true" />
                      )}
                      {submitting ? "Mengirim booking…" : "Konfirmasi booking"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar ringkasan */}
          <aside className="hidden lg:col-span-4 lg:block" aria-label="Ringkasan pilihan">
            <div className="card sticky top-[96px] overflow-hidden">
              <div className="hazard" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Ringkasan pilihan</p>
                <h2 className="mt-[var(--space-2xs)] font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">
                  {selectedService ? selectedService.name : "Belum ada layanan"}
                </h2>

                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-xs)] text-[length:var(--step--1)]">
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <Bike size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div>
                      <dt className="text-ink-3">Motor</dt>
                      <dd className="font-semibold text-ink">
                        {selectedMotor ? `${selectedMotor.model} ${selectedMotor.year}` : "Belum dipilih"}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div>
                      <dt className="text-ink-3">Dealer</dt>
                      <dd className="font-semibold text-ink">{selectedDealer ? selectedDealer.shortName : "Belum dipilih"}</dd>
                      <dd className="text-ink-3">{selectedDealer?.city ?? "—"}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-[var(--space-2xs)]">
                    <CalendarCheck size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                    <div>
                      <dt className="text-ink-3">Jadwal</dt>
                      <dd className="font-semibold text-ink">
                        {formatDateLong(date)}
                        {timeSlot ? ` · ${timeSlot} WIB` : ""}
                      </dd>
                    </div>
                  </div>
                </dl>

                <div className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)]">
                  <div className="flex items-baseline justify-between gap-[var(--space-s)]">
                    <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Estimasi total</p>
                    <p className="font-display text-[length:var(--step-3)] font-extrabold leading-none">
                      {selectedService ? formatRupiah(selectedService.estimatedTotal) : "—"}
                    </p>
                  </div>
                  {selectedService && (
                    <p className="mt-[var(--space-2xs)] text-right text-[length:var(--step--2)] text-ink-3">
                      Jasa {formatRupiah(selectedService.laborPrice)}
                      {selectedService.partsTotal > 0 ? ` + part ${formatRupiah(selectedService.partsTotal)}` : ""}
                    </p>
                  )}
                </div>

                {selectedService && selectedDealer && (
                  <div className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)]">
                    <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-3">Status part</p>
                    {partsState.loading ? (
                      <p className="mt-[var(--space-2xs)] inline-flex items-center gap-1.5 text-[length:var(--step--1)] text-ink-2">
                        <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> Mengecek stok…
                      </p>
                    ) : partsState.error ? (
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-[color:var(--danger-text)]">Belum bisa dicek</p>
                    ) : (
                      <p className="mt-[var(--space-2xs)] flex items-center gap-2 text-[length:var(--step--0)] font-semibold">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            partsState.status === "available"
                              ? "bg-[color:var(--success)]"
                              : partsState.status === "transfer_needed"
                                ? "bg-accent"
                                : "bg-[color:var(--danger)]"
                          }`}
                          aria-hidden="true"
                        />
                        {partsSummaryText(partsState.status, partsState.leadTimeDays)}
                      </p>
                    )}
                  </div>
                )}

                <p className="mt-[var(--space-m)] flex items-start gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                  <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Tidak ada pembayaran di muka. Bayar di dealer setelah servis selesai.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export function BookingClient() {
  return (
    <RoleGate role="rider">
      <BookingWizard />
    </RoleGate>
  );
}
