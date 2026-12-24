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
  ChevronDown,
  Clock,
  Home,
  Info,
  LoaderCircle,
  Lock,
  MapPin,
  Phone,
  RefreshCw,
  Star,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { QrCheckinCard } from "@/components/qr-checkin-card";
import { useSession, useToast } from "@/components/providers";
import {
  addDaysKey,
  formatDateLong,
  formatDateShort,
  formatRupiah,
  getDayHours,
  getServiceEndTime,
  getTimeZoneLabel,
  isValidDateKey,
  STATUS_LABELS,
  summarizeHours,
  todayJakartaKey,
  todayKeyInZone,
} from "@/lib/constants";
import { findHomeArea, HOME_AREAS } from "@/lib/home-areas";
import { formatDistanceKm, haversineKm } from "@/lib/geo";
import { useFormDraft } from "@/lib/use-form-draft";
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
              Gunakan daftar dealer di bawah peta untuk memilih dealer resmi. Rekomendasi tetap dihitung dari kota tempat tinggal Anda.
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

interface DealerAvailability {
  date: string;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number;
  slotCapacity: number;
  totalWaves: number;
  totalSlots: number;
  activeBookings: number;
  maxWaveUsed: number;
  remainingSlots: number;
  timezone: string;
  zoneLabel: string;
  isClosed: boolean;
  hours: [string, string] | null;
  slots: Array<{ time: string; endTime: string; booked: number; remaining: number; available: boolean }>;
}

interface BookingDraft {
  step: number;
  motorcycleId: string;
  dealerId: string;
  serviceId: string;
  date: string;
  timeSlot: string;
  notes: string;
}

const STEP_LABELS = ["Motor & Dealer", "Layanan & Jadwal", "Konfirmasi"];
const SERVICE_ICONS: Record<string, typeof Wrench> = {
  wrench: Wrench,
  gauge: Bike,
  disc: CheckCircle2,
  "circle-dot": Clock,
  stethoscope: Info,
};

function nextOpenDates(dealer: DealerListItem, fromKey: string, count = 3): string[] {
  const dates: string[] = [];
  for (let i = 0; i < 21 && dates.length < count; i++) {
    if (getDayHours(JSON.stringify(dealer.hours), addDaysKey(fromKey, i))) dates.push(addDaysKey(fromKey, i));
  }
  return dates;
}

function BookingWizard() {
  const { riderName, homeAreaId, homeCity, homeLatitude, homeLongitude, updateRiderLocation } = useSession();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const today = useMemo(() => todayJakartaKey(), []);
  const maxDate = useMemo(() => addDaysKey(today, 60), [today]);

  const [motorcycles, setMotorcycles] = useState<
    Array<{
      id: string;
      vin: string;
      plateNumber: string | null;
      model: string;
      year: number;
      mileage: number;
      color: string | null;
      sourceType: string;
      activeBookings: number;
      nextBooking: { id: string; code: string; status: string; date: string; timeSlot: string; serviceName: string; zoneLabel?: string } | null;
    }>
  >([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [dealers, setDealers] = useState<DealerListItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [step, setStep] = useState(1);
  const [motorcycleId, setMotorcycleId] = useState("");
  const [motorMenuOpen, setMotorMenuOpen] = useState(false);
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);
  const motorDropdownRef = useRef<HTMLDivElement>(null);
  const serviceDropdownRef = useRef<HTMLDivElement>(null);
  const [dealerId, setDealerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(today);
  const [timeSlot, setTimeSlot] = useState("");
  const [notes, setNotes] = useState("");

  const [showAllDealers, setShowAllDealers] = useState(false);
  const [availability, setAvailability] = useState<DealerAvailability | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityReload, setAvailabilityReload] = useState(0);
  const [savingLocation, setSavingLocation] = useState(false);
  const [mapTileError, setMapTileError] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState<BookingApiItem | null>(null);

  const topRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const dealerSectionRef = useRef<HTMLFieldSetElement>(null);
  const dealerHeadingRef = useRef<HTMLLegendElement>(null);
  const scrollToDealerOnLoadRef = useRef(false);

  const focusDealerPicker = useCallback(() => {
    window.setTimeout(() => {
      dealerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      dealerHeadingRef.current?.focus({ preventScroll: true });
    }, 80);
  }, []);

  const handleSelectMotor = (id: string) => {
    setMotorcycleId(id);
    setMotorMenuOpen(false);
    setSubmitError("");
    focusDealerPicker();
  };

  const selectedMotor = motorcycles.find((m) => m.id === motorcycleId && m.activeBookings === 0) ?? null;
  const selectedDealer = dealers.find((d) => d.id === dealerId) ?? null;
  const selectedService = services.find((s) => s.id === serviceId) ?? null;
  const zoneLabel = availability?.zoneLabel ?? selectedDealer?.zoneLabel ?? "WIB";
  const dealerToday = selectedDealer ? todayKeyInZone(selectedDealer.timezone || "Asia/Jakarta") : today;

  const bookingDraft: BookingDraft = useMemo(
    () => ({ step, motorcycleId, dealerId, serviceId, date, timeSlot, notes }),
    [step, motorcycleId, dealerId, serviceId, date, timeSlot, notes],
  );
  const {
    restored: draftRestored,
    clear: clearBookingDraft,
    dismissRestored: dismissDraftRestored,
  } = useFormDraft<BookingDraft>(
    riderName ? `rider:${riderName}:booking` : null,
    bookingDraft,
    {
      enabled: !initialLoading && !initialError && !result && Boolean(riderName),
      onRestore: (draft) => {
        const validStep = draft.step === 2 || draft.step === 3 ? draft.step : 1;
        const motoOk = motorcycles.some((m) => m.id === draft.motorcycleId && m.activeBookings === 0);
        const draftDealer = dealers.find((d) => d.id === draft.dealerId);
        const dealerOk = Boolean(draftDealer);
        const serviceOk = services.some((s) => s.id === draft.serviceId);
        const draftToday = draftDealer ? todayKeyInZone(draftDealer.timezone || "Asia/Jakarta") : today;
        const dateOk = isValidDateKey(draft.date) && draft.date >= draftToday && draft.date <= maxDate;
        setStep(validStep);
        setMotorcycleId(motoOk ? draft.motorcycleId : "");
        setDealerId(dealerOk ? draft.dealerId : "");
        setServiceId(serviceOk ? draft.serviceId : "");
        setDate(dateOk ? draft.date : today);
        setTimeSlot(typeof draft.timeSlot === "string" ? draft.timeSlot : "");
        setNotes(typeof draft.notes === "string" ? draft.notes.slice(0, 500) : "");
      },
      isEmpty: (v) =>
        v.step === 1 &&
        !v.motorcycleId &&
        !v.dealerId &&
        !v.serviceId &&
        !v.timeSlot &&
        !v.notes.trim(),
    },
  );

  const home = useMemo<RiderHomePoint | null>(() => {
    if (homeLatitude === null || homeLongitude === null) return null;
    const area = findHomeArea(homeAreaId);
    return { city: homeCity ?? area?.city ?? "lokasi Anda", island: area?.island ?? "", latitude: homeLatitude, longitude: homeLongitude };
  }, [homeAreaId, homeCity, homeLatitude, homeLongitude]);

  useEffect(() => {
    if (!motorMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (motorDropdownRef.current && !motorDropdownRef.current.contains(event.target as Node)) setMotorMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMotorMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [motorMenuOpen]);

  useEffect(() => {
    if (!serviceMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (serviceDropdownRef.current && !serviceDropdownRef.current.contains(event.target as Node)) setServiceMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setServiceMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [serviceMenuOpen]);

  const { sameIslandDealers, otherIslandDealers } = useMemo(() => {
    if (!home || !home.island) return { sameIslandDealers: [] as DealerListItem[], otherIslandDealers: dealers };
    const byDistance = (a: DealerListItem, b: DealerListItem) =>
      haversineKm(home.latitude, home.longitude, a.latitude, a.longitude) -
      haversineKm(home.latitude, home.longitude, b.latitude, b.longitude);
    return {
      sameIslandDealers: dealers.filter((d) => d.island === home.island).sort(byDistance),
      otherIslandDealers: dealers.filter((d) => d.island !== home.island).sort(byDistance),
    };
  }, [dealers, home]);

  const orderedDealers = useMemo(
    () => (home ? [...sameIslandDealers, ...otherIslandDealers] : dealers),
    [home, sameIslandDealers, otherIslandDealers, dealers],
  );
  const recommendedIds = useMemo(
    () => (home ? sameIslandDealers.slice(0, 3).map((d) => d.id) : []),
    [home, sameIslandDealers],
  );
  const firstOtherIslandIndex = home ? sameIslandDealers.length : -1;
  const visibleDealers = showAllDealers ? orderedDealers : orderedDealers.slice(0, 3);
  const hasMoreDealers = orderedDealers.length > 3;

  /* ---------- Muat data awal ---------- */
  useEffect(() => {
    let cancelled = false;
    setInitialLoading(true);
    setInitialError("");
    Promise.all([
      fetch("/api/motorcycles", { cache: "no-store" }).then(async (r) => {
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
        const qMotor = searchParams.get("motor") || "";
        const qDealer = searchParams.get("dealer") || "";
        const qService = searchParams.get("layanan") || "";
        const qDate = searchParams.get("tanggal") || "";
        if (qMotor && motoData.motorcycles.some((m) => m.id === qMotor && m.activeBookings === 0)) {
          setMotorcycleId(qMotor);
          scrollToDealerOnLoadRef.current = true;
        }
        if (qDealer && dealerData.dealers.some((d) => d.id === qDealer)) setDealerId(qDealer);
        if (qService && serviceData.services.some((s) => s.id === qService)) setServiceId(qService);
        if (isValidDateKey(qDate) && qDate >= today && qDate <= addDaysKey(today, 60)) setDate(qDate);
      })
      .catch(() => {
        if (!cancelled) setInitialError("Data garasi, layanan, dan dealer belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      })
      .finally(() => {
        if (!cancelled) setInitialLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, reloadKey]);

  // Bila datang dari tombol "Booking servis" di garasi (?motor=...), langsung arahkan ke pilihan dealer & peta.
  useEffect(() => {
    if (!initialLoading && !initialError && scrollToDealerOnLoadRef.current) {
      scrollToDealerOnLoadRef.current = false;
      focusDealerPicker();
    }
  }, [initialLoading, initialError, focusDealerPicker]);

  // Segarkan ketersediaan gelombang secara berkala agar gelombang yang sudah lewat hari ini langsung hilang.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setAvailabilityReload((k) => k + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // Jika gelombang terpilih tidak lagi tersedia (mis. sudah lewat), kembali ke langkah jadwal.
  useEffect(() => {
    if (step === 3 && (!selectedMotor || !selectedDealer || !selectedService || !timeSlot)) {
      setStep(2);
      if (!timeSlot && selectedMotor && selectedDealer && selectedService) {
        setSubmitError("Gelombang yang dipilih sudah tidak tersedia. Pilih gelombang atau tanggal lain.");
      }
    }
  }, [step, selectedMotor, selectedDealer, selectedService, timeSlot]);

  /* ---------- Ketersediaan slot per dealer, tanggal, & durasi layanan ---------- */
  const availabilityServiceId = selectedService?.id ?? "";
  useEffect(() => {
    if (!dealerId || !isValidDateKey(date) || !availabilityServiceId) {
      setAvailability(null);
      setAvailabilityLoading(false);
      setAvailabilityError("");
      return;
    }
    const controller = new AbortController();
    setAvailabilityLoading(true);
    setAvailabilityError("");
    fetch(`/api/dealers/${dealerId}/availability?date=${date}&serviceId=${encodeURIComponent(availabilityServiceId)}`, { cache: "no-store", signal: controller.signal })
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
        setAvailabilityError("Sisa slot dan pilihan jam belum bisa dimuat. Coba lagi.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAvailabilityLoading(false);
      });
    return () => controller.abort();
  }, [dealerId, date, availabilityServiceId, availabilityReload]);

  useEffect(() => {
    if (result) resultHeadingRef.current?.focus();
    else headingRef.current?.focus({ preventScroll: true });
  }, [step, result]);

  const scrollTop = () => window.setTimeout(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  const goToStep = (next: number) => {
    setSubmitError("");
    setStep(next);
    scrollTop();
  };

  const selectDealer = (id: string) => {
    setDealerId(id);
    const nextDealer = dealers.find((d) => d.id === id);
    if (nextDealer) {
      const nextToday = todayKeyInZone(nextDealer.timezone || "Asia/Jakarta");
      if (date < nextToday) setDate(nextToday);
    }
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
    setDealerId("");
    setShowAllDealers(false);
    setTimeSlot("");
    setSubmitError("");
    toast(`Tempat tinggal disimpan di ${area?.city ?? "lokasi baru"}. Peta diarahkan ke daerah tersebut dan rekomendasi diperbarui.`, "success");
  };

  const step1Valid = Boolean(selectedMotor && selectedDealer);
  const step2Valid = Boolean(
    selectedService &&
      isValidDateKey(date) &&
      date >= dealerToday &&
      date <= maxDate &&
      timeSlot &&
      availability &&
      !availability.isClosed &&
      availability.slots.some((s) => s.time === timeSlot && s.available),
  );

  const handleSubmit = async () => {
    if (!selectedMotor || !selectedDealer || !selectedService || !timeSlot) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motorcycleId, dealerId, serviceId, date, timeSlot, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        const message = data.error || "Booking belum berhasil dibuat. Silakan coba lagi.";
        setSubmitError(message);
        toast(message, "error");
        if (res.status === 409) {
          setAvailabilityReload((k) => k + 1);
          if (data.field && ["motorcycleId", "dealerId"].includes(data.field)) goToStep(1);
          else goToStep(2);
        }
        return;
      }
      clearBookingDraft();
      setResult(data.booking as BookingApiItem);
      toast("Booking langsung terkonfirmasi. QR check-in siap digunakan.", "success");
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
    scrollTop();
  };

  if (initialLoading) {
    return (
      <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat formulir booking">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton mt-[var(--space-s)] h-10 w-[52%] max-w-[480px]" />
        <div className="mt-[var(--space-l)] grid gap-[var(--space-l)] lg:grid-cols-12">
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

  /* ---------- Success screen: booking langsung terkonfirmasi ---------- */
  if (result) {
    return (
      <div className="container-hd py-[var(--space-l)]">
        <div className="mx-auto max-w-[820px]">
          <div className="card overflow-hidden shadow-[var(--shadow-near),var(--shadow-far)]" role="status">
            <div className="h-[4px] bg-accent" aria-hidden="true" />
            <div className="p-[var(--space-l)] sm:p-[var(--space-2xl)]">
              <span className="inline-flex h-14 w-14 items-center justify-center bg-[color:var(--success-bg)] text-[color:var(--success)]" aria-hidden="true">
                <CheckCircle2 size={30} />
              </span>
              <p className="eyebrow mt-[var(--space-m)]">Booking diterima</p>
              <h1 ref={resultHeadingRef} tabIndex={-1} className="display-xl mt-[var(--space-s)] outline-none">
                Booking <span className="text-accent-text">terkonfirmasi.</span>
              </h1>
              <p className="lead mt-[var(--space-m)] max-w-[60ch]">
                Booking Anda langsung berstatus <strong>Terkonfirmasi</strong> dan <strong>slot sudah dikunci</strong>. Tunjukkan QR
                check-in di bawah ini kepada Admin Dealer saat Anda tiba di dealer untuk memulai pengerjaan servis.
              </p>

              <div className="mt-[var(--space-l)] grid gap-px border border-line bg-line sm:grid-cols-3">
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Kode booking</p>
                  <p className="mt-[var(--space-2xs)] font-mono text-[length:var(--step-1)] font-semibold tracking-[0.04em] text-ink">{result.code}</p>
                </div>
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Jadwal</p>
                  <p className="mt-[var(--space-2xs)] font-semibold leading-snug text-ink">
                    {formatDateLong(result.date)}
                    <br />
                    {result.timeSlot}–{getServiceEndTime(result.timeSlot, result.durationMinutes)} {getTimeZoneLabel(result.dealer.timezone)}
                  </p>
                </div>
                <div className="bg-surface p-[var(--space-m)]">
                  <p className="mono-label uppercase">Dealer</p>
                  <p className="mt-[var(--space-2xs)] font-semibold leading-snug text-ink">{result.dealer.name}</p>
                  <p className="mt-1 text-[length:var(--step--1)] text-ink-3">{result.dealer.city}</p>
                </div>
              </div>

              <dl className="mt-[var(--space-m)] grid gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] sm:grid-cols-2">
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Motor</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{result.motorcycle.model} {result.motorcycle.year}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Layanan</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{result.service.name}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Estimasi paket</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">{formatRupiah(result.estimatedTotal)}</dd>
                </div>
                <div className="flex justify-between gap-[var(--space-s)] sm:justify-start">
                  <dt className="text-ink-3">Pembayaran</dt>
                  <dd className="font-semibold text-ink sm:ml-[var(--space-s)]">Di dealer setelah servis</dd>
                </div>
              </dl>

              <div className="mt-[var(--space-l)]">
                <QrCheckinCard booking={result} compact />
              </div>

              <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xs)] sm:flex-row sm:flex-wrap">
                <Link href={`/rider/booking/${result.id}`} className="btn btn-primary btn-lg">
                  Pantau status booking <ArrowRight size={18} aria-hidden="true" />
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

  return (
    <div className="border-b border-line bg-base" ref={topRef}>
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <p className="eyebrow">Modul booking servis</p>
          <h1 className="display-xl mt-[var(--space-s)]">
            Buat booking <span className="text-accent-text">servis.</span>
          </h1>
          <p className="lead mt-[var(--space-s)] max-w-[64ch]">
            Pilih motor, dealer resmi, layanan, dan slot kedatangan. Booking langsung dan dapatkan QR check-in untuk verifikasi
            saat Anda tiba di dealer.
          </p>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
          <div className="lg:col-span-8">
            <ol className="grid grid-cols-3 border border-line bg-surface" aria-label="Langkah booking">
              {STEP_LABELS.map((label, index) => {
                const number = index + 1;
                const current = step === number;
                const done = step > number;
                return (
                  <li key={label} aria-current={current ? "step" : undefined} className={`relative flex flex-col gap-1 px-[var(--space-xs)] py-[var(--space-s)] sm:flex-row sm:items-center sm:gap-[var(--space-xs)] sm:px-[var(--space-s)] ${index > 0 ? "border-l border-line" : ""} ${current ? "bg-ink text-base" : ""}`}>
                    <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-[length:var(--step-0)] font-extrabold ${current ? "bg-accent text-[color:var(--accent-ink)]" : done ? "bg-[color:var(--success-bg)] text-[color:var(--success)]" : "border border-line text-ink-3"}`} aria-hidden="true">
                      {done ? <Check size={15} /> : number}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] ${current ? "text-base opacity-70" : "text-ink-3"}`}>Langkah {number}</span>
                      <span className={`block text-[length:var(--step--1)] font-semibold leading-tight sm:text-[length:var(--step-0)] ${current ? "text-base" : "text-ink"}`}>{label}</span>
                    </span>
                    {current && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent" aria-hidden="true" />}
                  </li>
                );
              })}
            </ol>

            {draftRestored && (
              <div className="mt-[var(--space-m)] flex flex-wrap items-center justify-between gap-[var(--space-xs)] border-l-[3px] border-[color:var(--info-text)] bg-[color:var(--info-bg)] px-[var(--space-s)] py-[var(--space-xs)] text-[length:var(--step--1)] text-[color:var(--info-text)]" role="status">
                <span className="flex items-center gap-1.5">
                  <Info size={15} aria-hidden="true" /> Draf isian dipulihkan setelah halaman dimuat ulang.
                </span>
                <button type="button" onClick={dismissDraftRestored} className="font-semibold underline decoration-1 underline-offset-4">Tutup</button>
              </div>
            )}

            <div className="card mt-[var(--space-m)] p-[var(--space-m)] sm:p-[var(--space-l)]">
              <h2 ref={headingRef} tabIndex={-1} className="display-md outline-none">
                {step === 1 && "Pilih motor & dealer"}
                {step === 2 && "Pilih layanan & jadwal"}
                {step === 3 && "Periksa & kirim booking"}
              </h2>

              {/* ============ STEP 1 ============ */}
              {step === 1 && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xl)]">
                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">1. Motor yang akan diservis</legend>
                    {motorcycles.length === 0 ? (
                      <div className="border border-dashed border-line-strong bg-base p-[var(--space-m)]">
                        <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Garasi Anda masih kosong</h3>
                        <p className="mt-[var(--space-2xs)] max-w-[48ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                          Daftarkan motor terlebih dahulu agar booking dapat dibuat atas nama kendaraan Anda.
                        </p>
                        <Link href="/garasi" className="btn btn-primary mt-[var(--space-m)]">
                          <Bike size={17} aria-hidden="true" /> Tambah motor di garasi
                        </Link>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-[var(--space-xs)]">
                        <div ref={motorDropdownRef} className="relative">
                          <button
                            type="button"
                            id="motor-select-trigger"
                            onClick={() => setMotorMenuOpen((open) => !open)}
                            aria-haspopup="listbox"
                            aria-expanded={motorMenuOpen}
                            aria-controls="motor-listbox"
                            className={`flex w-full items-start gap-[var(--space-s)] border bg-surface p-[var(--space-s)] text-left transition-[border-color,box-shadow] hover:border-accent focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus)] ${
                              motorMenuOpen ? "border-accent shadow-[inset_3px_0_0_var(--accent)]" : "border-line-strong"
                            }`}
                            style={{ borderRadius: "var(--radius-control)" }}
                          >
                            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center bg-accent text-[color:var(--accent-ink)]" aria-hidden="true">
                              <Bike size={20} />
                            </span>
                            <span className="min-w-0 flex-1">
                              {selectedMotor ? (
                                <>
                                  <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                    <span className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                                      {selectedMotor.model} <span className="font-semibold text-ink-3">{selectedMotor.year}</span>
                                    </span>
                                    <span className="tag border-accent text-accent-text">{selectedMotor.sourceType}</span>
                                  </span>
                                  <span className="mt-1 block break-all font-mono text-[length:var(--step--2)] tracking-[0.03em] text-ink-2">
                                    VIN {selectedMotor.vin}
                                  </span>
                                  <span className="mt-0.5 block text-[length:var(--step--1)] text-ink-3">
                                    {selectedMotor.plateNumber || "Tanpa nomor polisi"}
                                    {selectedMotor.color ? ` · ${selectedMotor.color}` : ""} · {new Intl.NumberFormat("id-ID").format(selectedMotor.mileage)} km
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="block font-semibold text-ink">Pilih motor yang akan diservis</span>
                                  <span className="mt-0.5 block text-[length:var(--step--1)] text-ink-3">
                                    {motorcycles.length} motor terdaftar di garasi · klik untuk melihat detail
                                  </span>
                                </>
                              )}
                            </span>
                            <ChevronDown
                              size={20}
                              className={`mt-2 shrink-0 text-ink-3 transition-transform duration-200 ${motorMenuOpen ? "rotate-180 text-accent-text" : ""}`}
                              aria-hidden="true"
                            />
                          </button>

                          {motorMenuOpen && (
                            <div
                              id="motor-listbox"
                              role="listbox"
                              aria-label="Daftar motor di garasi"
                              className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[340px] overflow-y-auto border border-line-strong bg-surface p-1.5 shadow-[var(--shadow-far)]"
                              style={{ borderRadius: "var(--radius-control)" }}
                            >
                              {motorcycles.map((moto, index) => {
                                const locked = moto.activeBookings > 0;
                                const selected = !locked && motorcycleId === moto.id;
                                return (
                                  <button
                                    key={moto.id}
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    disabled={locked}
                                    onClick={() => handleSelectMotor(moto.id)}
                                    className={`flex w-full items-start gap-2.5 border p-2.5 text-left transition-colors ${
                                      selected
                                        ? "border-accent bg-base shadow-[inset_3px_0_0_var(--accent)]"
                                        : "border-transparent hover:border-line hover:bg-base"
                                    } ${locked ? "cursor-not-allowed opacity-65" : "cursor-pointer"}`}
                                    style={{ borderRadius: "var(--radius-control)" }}
                                  >
                                    <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-[length:var(--step--1)] font-extrabold ${selected ? "bg-accent text-[color:var(--accent-ink)]" : "border border-line text-ink-3"}`} aria-hidden="true">
                                      {locked ? <Lock size={13} /> : selected ? <Check size={15} /> : index + 1}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                        <span className="font-display text-[length:var(--step-1)] font-extrabold uppercase leading-none text-ink">
                                          {moto.model} <span className="font-semibold text-ink-3">{moto.year}</span>
                                        </span>
                                        <span className="tag border-accent text-accent-text">{moto.sourceType}</span>
                                        {locked && <span className="tag border-[color:var(--warning-text)] text-[color:var(--warning-text)]">Terkunci · booking aktif</span>}
                                      </span>
                                      <span className="mt-1 block break-all font-mono text-[length:var(--step--2)] tracking-[0.03em] text-ink-2">VIN {moto.vin}</span>
                                      <span className="mt-0.5 block text-[length:var(--step--1)] text-ink-3">
                                        {moto.plateNumber || "Tanpa nomor polisi"}{moto.color ? ` · ${moto.color}` : ""} · {new Intl.NumberFormat("id-ID").format(moto.mileage)} km
                                      </span>
                                      {locked && (
                                        <span className="mt-1 block text-[length:var(--step--2)] leading-snug text-ink-2">
                                          Masih ada booking aktif
                                          {moto.nextBooking ? ` (${moto.nextBooking.code} · ${STATUS_LABELS[moto.nextBooking.status] ?? moto.nextBooking.status} · ${formatDateShort(moto.nextBooking.date)} ${moto.nextBooking.timeSlot} ${moto.nextBooking.zoneLabel ?? "WIB"})` : ""}.
                                          Selesaikan atau batalkan dulu di Booking Saya.
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                              <Link
                                href="/garasi"
                                onClick={() => setMotorMenuOpen(false)}
                                className="mt-1 flex min-h-[40px] items-center gap-1.5 border-t border-line px-2.5 pt-2 text-[length:var(--step--1)] font-semibold text-accent-text hover:text-ink"
                              >
                                + Tambah motor lain di garasi
                              </Link>
                            </div>
                          )}
                        </div>

                        {motorcycles.every((m) => m.activeBookings > 0) && (
                          <p className="flex items-start gap-1.5 border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-[var(--space-xs)] text-[length:var(--step--1)] leading-relaxed text-[color:var(--warning-text)]" role="status">
                            <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                            Semua motor Anda sedang memiliki booking servis aktif. Selesaikan atau batalkan booking di Booking Saya, atau tambahkan motor lain di garasi untuk membuat booking baru.
                          </p>
                        )}
                        <Link href="/garasi" className="link-arrow self-start">+ Tambah motor lain di garasi</Link>
                      </div>
                    )}
                  </fieldset>

                  <fieldset ref={dealerSectionRef} id="dealer-picker" className="scroll-mt-[88px]">
                    <legend ref={dealerHeadingRef} tabIndex={-1} className="field-label mb-[var(--space-xs)] outline-none">2. Dealer resmi tujuan servis</legend>
                    <div className="border border-line bg-base p-[var(--space-s)]">
                      <div className="flex flex-col gap-[var(--space-s)] sm:flex-row sm:items-end sm:justify-between">
                        <div className="field w-full sm:max-w-[320px]">
                          <label htmlFor="rider-home-area" className="flex items-center gap-1.5">
                            <Home size={15} className="text-accent-text" aria-hidden="true" /> Kota tempat tinggal Anda
                          </label>
                          <select id="rider-home-area" className="select" value={homeAreaId ?? ""} onChange={(event) => void handleHomeAreaChange(event.target.value)} disabled={savingLocation} aria-describedby={savingLocation ? "rider-home-area-hint" : undefined}>
                            <option value="">— Pilih kota tempat tinggal —</option>
                            {HOME_AREAS.map((area) => (
                              <option key={area.id} value={area.id}>{area.city} — {area.province}</option>
                            ))}
                          </select>
                        </div>
                        {savingLocation && (
                          <p id="rider-home-area-hint" className="text-[length:var(--step--1)] leading-relaxed text-ink-2 sm:text-right">
                            Menyimpan lokasi tempat tinggal…
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-[var(--space-s)] grid gap-[var(--space-m)] lg:grid-cols-12">
                      <div className="lg:col-span-7">
                        <div className="card overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-x-[var(--space-s)] gap-y-1 border-b border-line px-[var(--space-s)] py-2">
                            <p className="inline-flex items-center gap-1.5 text-[length:var(--step--1)] font-semibold text-ink">
                              <MapPin size={15} className="text-accent-text" aria-hidden="true" />
                              {home ? <>Area <strong className="font-semibold text-ink-2">{home.city}</strong></> : "Area tempat tinggal belum dipilih"}
                            </p>
                            {home && dealerId && (
                              <div className="flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1">
                                <button type="button" onClick={() => selectDealer("")} className="inline-flex min-h-[32px] items-center gap-1 border border-line px-2 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-2 transition-colors hover:border-accent hover:text-accent-text">
                                  <Home size={12} aria-hidden="true" /> Kembali ke area saya
                                </button>
                              </div>
                            )}
                          </div>
                          {mapTileError && (
                            <div className="flex items-start gap-2 border-b border-line bg-[color:var(--warning-bg)] px-[var(--space-s)] py-2 text-[color:var(--warning-text)]" role="status">
                              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                              <p className="text-[length:var(--step--2)] leading-snug">Sebagian gambar peta gagal dimuat. Daftar dealer di bawah tetap bisa dipakai memilih dealer.</p>
                            </div>
                          )}
                          <div className="h-[300px] w-full sm:h-[340px]">
                            {dealers.length === 0 ? (
                              <div className="flex h-full w-full items-center justify-center bg-surface text-[length:var(--step--1)] text-ink-3">Belum ada dealer resmi untuk ditampilkan.</div>
                            ) : (
                              <BookingMapBoundary key={mapKey} onRetry={() => { setMapTileError(false); setMapKey((k) => k + 1); }}>
                                <BookingDealerMap dealers={dealers} orderedDealers={orderedDealers} selectedId={dealerId} recommendedIds={recommendedIds} home={home} onSelect={selectDealer} onTileError={() => setMapTileError(true)} />
                              </BookingMapBoundary>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-5">
                        <p className="field-label mb-[var(--space-2xs)]">
                          {home ? (sameIslandDealers.length > 0 ? `Rekomendasi Pulau ${home.island} · terdekat dari ${home.city}` : `Tidak ada dealer resmi di Pulau ${home.island}`) : "Daftar dealer resmi"}
                        </p>
                        {home && home.island && sameIslandDealers.length === 0 && (
                          <div className="mb-[var(--space-2xs)] flex items-start gap-2 border-l-[3px] border-[color:var(--warning-text)] bg-[color:var(--warning-bg)] p-2.5 text-[color:var(--warning-text)]" role="status">
                            <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <p className="text-[length:var(--step--2)] leading-snug">Belum ada dealer resmi di Pulau {home.island}. Daftar di bawah adalah dealer pulau lain—bukan rekomendasi—dan tetap bisa dipilih manual.</p>
                          </div>
                        )}
                        <ul id="dealer-recommendations-list" className="flex max-h-[300px] flex-col gap-2 overflow-y-auto pr-1 sm:max-h-[340px]" aria-label="Daftar dealer resmi tujuan servis">
                          {visibleDealers.map((dealer, index) => {
                            const selected = dealerId === dealer.id;
                            const recommended = recommendedIds.includes(dealer.id);
                            const otherIsland = Boolean(home && home.island && dealer.island !== home.island);
                            const distance = home ? haversineKm(home.latitude, home.longitude, dealer.latitude, dealer.longitude) : null;
                            return (
                              <Fragment key={dealer.id}>
                                {index === firstOtherIslandIndex && otherIslandDealers.length > 0 && (
                                  <li aria-hidden="true" className="flex items-center gap-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-3">
                                    <span className="h-px flex-1 bg-line" /><span>Di luar Pulau {home?.island} · bukan rekomendasi</span><span className="h-px flex-1 bg-line" />
                                  </li>
                                )}
                                <li>
                                  <button type="button" onClick={() => selectDealer(dealer.id)} aria-pressed={selected} className={`group flex w-full items-start justify-between gap-2 border p-2.5 text-left transition-colors ${selected ? "border-accent bg-surface shadow-[inset_3px_0_0_var(--accent)]" : otherIsland ? "border-dashed border-line bg-base hover:border-line-strong hover:bg-surface" : "border-line bg-base hover:border-line-strong hover:bg-surface"}`}>
                                    <span className="flex min-w-0 items-start gap-2.5">
                                      <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-display text-[length:var(--step-0)] font-extrabold ${selected ? "bg-accent text-[#111111]" : recommended ? "border border-[color:var(--success)] text-[color:var(--success)]" : "border border-line text-ink-2"}`} aria-hidden="true">{index + 1}</span>
                                      <span className="min-w-0">
                                        <span className="block text-[length:var(--step--1)] font-semibold leading-snug text-ink">{dealer.shortName} <span className="font-normal text-ink-3">· {dealer.city}</span></span>
                                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                          {recommended && <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-[color:var(--success)]"><Star size={11} fill="currentColor" aria-hidden="true" /> Rekomendasi #{index + 1}</span>}
                                          {otherIsland && <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[color:var(--warning-text)]">Luar pulau</span>}
                                          {distance !== null ? <span className="text-[10px] font-medium text-ink-3">± {formatDistanceKm(distance)} dari rumah</span> : <span className="text-[10px] text-ink-3">{dealer.slotCapacity} slot per gelombang</span>}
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
                        {hasMoreDealers && (
                          <div className="mt-[var(--space-xs)] flex justify-center">
                            <button
                              type="button"
                              onClick={() => setShowAllDealers((open) => !open)}
                              aria-expanded={showAllDealers}
                              aria-controls="dealer-recommendations-list"
                              className="link-arrow"
                            >
                              {showAllDealers ? "Tampilkan lebih sedikit" : "Lihat lebih banyak"}
                              <ChevronDown size={16} className={showAllDealers ? "rotate-180 transition-transform" : "transition-transform"} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        <p className="mt-[var(--space-2xs)] flex items-start gap-1.5 text-[length:var(--step--2)] leading-snug text-ink-3">
                          <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" /> Jarak adalah perkiraan garis lurus dari pusat kota dengan tempat tinggal anda. Rekomendasi hanya untuk dealer di pulau yang sama; dealer di luar pulau tetap dapat dipilih manual.
                        </p>
                      </div>
                    </div>
                  </fieldset>

                  {selectedDealer && (
                    <div className="border border-line bg-base p-[var(--space-m)]">
                      <div className="flex flex-wrap items-start justify-between gap-[var(--space-s)]">
                        <div>
                          <p className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{selectedDealer.name}</p>
                          <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">{selectedDealer.address}</p>
                        </div>
                        <span className="tag border-accent text-accent-text">Resmi</span>
                      </div>
                      <dl className="mt-[var(--space-s)] grid gap-[var(--space-xs)] border-t border-line pt-[var(--space-s)] text-[length:var(--step--1)] sm:grid-cols-2">
                        <div className="flex items-start gap-[var(--space-2xs)]">
                          <Clock size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                          <div><dt className="font-semibold text-ink">Jam bengkel</dt><dd className="text-ink-2">{selectedDealer.workshopNote || summarizeHours(JSON.stringify(selectedDealer.hours))}</dd></div>
                        </div>
                        <div className="flex items-start gap-[var(--space-2xs)]">
                          <Phone size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                          <div><dt className="font-semibold text-ink">Telepon</dt><dd className="text-ink-2">{selectedDealer.phone}</dd></div>
                        </div>
                      </dl>
                    </div>
                  )}

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-end">
                    <button type="button" onClick={() => { if (!step1Valid) { toast("Pilih motor dan dealer resmi terlebih dahulu.", "error"); return; } goToStep(2); }} className="btn btn-primary btn-lg" disabled={!step1Valid}>
                      Lanjut pilih layanan <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* ============ STEP 2 ============ */}
              {step === 2 && selectedDealer && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xl)]">
                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">1. Paket servis</legend>
                    <div ref={serviceDropdownRef} className="relative">
                      <button
                        type="button"
                        id="service-select-trigger"
                        onClick={() => setServiceMenuOpen((open) => !open)}
                        aria-haspopup="listbox"
                        aria-expanded={serviceMenuOpen}
                        aria-controls="service-listbox"
                        className={`flex w-full items-start gap-[var(--space-s)] border bg-surface p-[var(--space-s)] text-left transition-[border-color,box-shadow] hover:border-accent focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus)] ${
                          serviceMenuOpen ? "border-accent shadow-[inset_3px_0_0_var(--accent)]" : "border-line-strong"
                        }`}
                        style={{ borderRadius: "var(--radius-control)" }}
                      >
                        {(() => {
                          const SelectedIcon = selectedService ? (SERVICE_ICONS[selectedService.icon] ?? Wrench) : Wrench;
                          return (
                            <>
                              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center bg-accent text-[color:var(--accent-ink)]" aria-hidden="true">
                                <SelectedIcon size={20} />
                              </span>
                              <span className="min-w-0 flex-1">
                                {selectedService ? (
                                  <>
                                    <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                      <span className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                                        {selectedService.name}
                                      </span>
                                      {selectedService.isPopular && <span className="tag border-accent text-accent-text">Paling dipilih</span>}
                                    </span>
                                    <span className="mt-1 block text-[length:var(--step--1)] leading-snug text-ink-2">
                                      {selectedService.shortDescription}
                                    </span>
                                    <span className="mt-[var(--space-2xs)] flex flex-wrap items-baseline gap-x-[var(--space-s)] gap-y-1">
                                      <span className="font-display text-[length:var(--step-2)] font-extrabold leading-none text-ink">
                                        {formatRupiah(selectedService.price)}
                                      </span>
                                      <span className="text-[length:var(--step--2)] text-ink-3">
                                        Harga paket · estimasi ± {selectedService.durationMinutes} menit
                                      </span>
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="block font-semibold text-ink">Pilih paket servis</span>
                                    <span className="mt-0.5 block text-[length:var(--step--1)] text-ink-3">
                                      {services.length} paket tersedia · klik untuk melihat detail harga &amp; estimasi durasi
                                    </span>
                                  </>
                                )}
                              </span>
                              <ChevronDown
                                size={20}
                                className={`mt-2 shrink-0 text-ink-3 transition-transform duration-200 ${serviceMenuOpen ? "rotate-180 text-accent-text" : ""}`}
                                aria-hidden="true"
                              />
                            </>
                          );
                        })()}
                      </button>

                      {serviceMenuOpen && (
                        <div
                          id="service-listbox"
                          role="listbox"
                          aria-label="Daftar paket servis"
                          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[380px] overflow-y-auto border border-line-strong bg-surface p-1.5 shadow-[var(--shadow-far)]"
                          style={{ borderRadius: "var(--radius-control)" }}
                        >
                          {services.map((service) => {
                            const selected = serviceId === service.id;
                            const Icon = SERVICE_ICONS[service.icon] ?? Wrench;
                            return (
                              <button
                                key={service.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => {
                                  setServiceId(service.id);
                                  setServiceMenuOpen(false);
                                  setSubmitError("");
                                }}
                                className={`flex w-full items-start gap-2.5 border p-2.5 text-left transition-colors ${
                                  selected
                                    ? "border-accent bg-base shadow-[inset_3px_0_0_var(--accent)]"
                                    : "border-transparent hover:border-line hover:bg-base"
                                }`}
                                style={{ borderRadius: "var(--radius-control)" }}
                              >
                                <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center ${selected ? "bg-accent text-[color:var(--accent-ink)]" : "border border-line bg-base text-accent-text"}`} aria-hidden="true">
                                  <Icon size={16} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                                    <span className="font-display text-[length:var(--step-1)] font-extrabold uppercase leading-none text-ink">{service.name}</span>
                                    {service.isPopular && <span className="tag border-accent text-accent-text">Paling dipilih</span>}
                                  </span>
                                  <span className="mt-1 block text-[length:var(--step--1)] leading-snug text-ink-2">{service.shortDescription}</span>
                                  <span className="mt-1 flex flex-wrap items-baseline gap-x-[var(--space-s)] gap-y-0.5">
                                    <span className="font-display text-[length:var(--step-1)] font-extrabold leading-none text-ink">{formatRupiah(service.price)}</span>
                                    <span className="text-[length:var(--step--2)] text-ink-3">± {service.durationMinutes} menit</span>
                                  </span>
                                </span>
                                {selected && <Check size={17} className="mt-1 shrink-0 text-accent-text" aria-hidden="true" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <p className="mt-[var(--space-xs)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
                      Harga paket adalah estimasi informasi. Ketersediaan suku cadang dan rincian biaya akhir dikonfirmasi
                      Admin Dealer saat motor diperiksa di dealer.
                    </p>
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-xs)]">2. Tanggal kedatangan</legend>
                    <div className="grid gap-[var(--space-s)] sm:grid-cols-[220px_1fr] sm:items-start">
                      <div>
                        <label htmlFor="booking-date" className="sr-only">Tanggal servis</label>
                        <input id="booking-date" type="date" className="input" min={dealerToday} max={maxDate} value={date} onChange={(event) => { if (isValidDateKey(event.target.value)) { setDate(event.target.value); setSubmitError(""); } }} aria-describedby="booking-date-hint" />
                        <p id="booking-date-hint" className="field-hint mt-[var(--space-2xs)]">Pilih antara hari ini dan {formatDateLong(maxDate)}.</p>
                      </div>
                      <div className="border border-line bg-base p-[var(--space-s)]">
                        <p className="font-semibold text-ink">{formatDateLong(date)}</p>
                        <p className="mt-1 text-[length:var(--step--1)] text-ink-2">
                          {availabilityLoading ? "Memeriksa jadwal bengkel…" : availability?.isClosed ? "Bengkel tutup pada hari ini." : availability ? `Bengkel buka ${availability.hours?.[0]}–${availability.hours?.[1]} ${zoneLabel} · ${availability.totalWaves} gelombang · ${availability.slotCapacity} slot per gelombang · estimasi layanan ${availability.durationMinutes} menit.` : "Jadwal belum tersedia."}
                        </p>
                        {!availabilityLoading && availability?.isClosed && (
                          <div className="mt-[var(--space-xs)]">
                            <p className="text-[length:var(--step--1)] font-semibold text-ink">Pilih tanggal buka terdekat:</p>
                            <div className="mt-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
                              {nextOpenDates(selectedDealer, date, 3).map((key) => (
                                <button key={key} type="button" className="chip" onClick={() => setDate(key)}>{formatDateLong(key).replace(/^\w+,\s*/, "")}</button>
                              ))}
                            </div>
                          </div>
                        )}
                        {availabilityError && (
                          <div className="mt-[var(--space-xs)]">
                            <p className="field-error" role="alert"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {availabilityError}</p>
                            <button type="button" onClick={() => setAvailabilityReload((k) => k + 1)} className="btn btn-secondary btn-sm mt-[var(--space-2xs)]"><RefreshCw size={14} aria-hidden="true" /> Muat ulang jadwal</button>
                          </div>
                        )}
                      </div>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="field-label mb-[var(--space-2xs)]">3. Gelombang jam mulai</legend>
                    <p id="slot-hint" className="field-hint mb-[var(--space-xs)]">
                      Pilih salah satu gelombang jam mulai. Setiap gelombang menerima maksimal {availability?.slotCapacity ?? 4} slot. Estimasi durasi layanan {availability?.durationMinutes ?? selectedService?.durationMinutes ?? 0} menit. Booking aktif (Terkonfirmasi, Sedang dikerjakan) memakai kuota gelombangnya; gelombang penuh tidak dapat dipilih.
                    </p>
                    {availabilityLoading ? (
                      <div className="flex flex-wrap gap-[var(--space-2xs)]" role="status" aria-label="Memuat gelombang jam mulai">
                        {[0, 1, 2, 3, 4].map((n) => <div key={n} className="skeleton h-[52px] w-[108px]" />)}
                      </div>
                    ) : availability && !availability.isClosed && availability.slots.length > 0 ? (
                      <>
                        {availability.slots.every((s) => !s.available) && (
                          <p className="mb-[var(--space-xs)] flex items-start gap-1.5 border-l-[3px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-xs)] text-[length:var(--step--1)] text-[color:var(--danger-text)]" role="status">
                            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Semua gelombang pada tanggal ini sudah penuh. Pilih tanggal lain atau kembali ke langkah 1 untuk mengganti dealer.
                          </p>
                        )}
                        <div className="flex flex-wrap gap-[var(--space-2xs)]" role="group" aria-labelledby="slot-legend" aria-describedby="slot-hint">
                          <span id="slot-legend" className="sr-only">Pilih gelombang jam mulai</span>
                          {availability.slots.map((slot) => {
                            const active = timeSlot === slot.time;
                            const full = !slot.available;
                            return (
                              <button key={slot.time} type="button" className="chip min-w-[108px] flex-col items-start gap-0.5 py-1.5 font-mono text-[length:var(--step-0)]" aria-pressed={active} disabled={full} title={`Estimasi selesai ${slot.endTime}`} onClick={() => { setTimeSlot(slot.time); setSubmitError(""); }}>
                                <span className={full ? "line-through opacity-70" : ""}>{slot.time}</span>
                                <span className={`font-sans text-[length:var(--step--2)] font-medium ${full ? "text-[color:var(--danger-text)]" : "opacity-70"}`}>{full ? "penuh" : `${slot.remaining} slot tersisa`}</span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    ) : availability && !availability.isClosed ? (
                      <div className="border border-dashed border-line-strong bg-base p-[var(--space-s)]">
                        <p className="text-[length:var(--step--1)] font-semibold text-ink">
                          {date === today
                            ? "Semua gelombang servis hari ini sudah lewat. Pilih tanggal berikutnya."
                            : "Tidak ada gelombang tersisa pada tanggal ini. Pilih tanggal lain."}
                        </p>
                        {selectedDealer && (
                          <div className="mt-[var(--space-2xs)] flex flex-wrap gap-[var(--space-2xs)]">
                            {nextOpenDates(selectedDealer, date === today ? addDaysKey(today, 1) : addDaysKey(date, 1), 3).map((key) => (
                              <button key={key} type="button" className="chip" onClick={() => { setDate(key); setTimeSlot(""); setSubmitError(""); }}>{formatDateLong(key).replace(/^\w+,\s*/, "")}</button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : availability?.isClosed ? (
                      <p className="text-[length:var(--step--1)] text-ink-3">Tidak ada gelombang karena bengkel tutup pada tanggal ini.</p>
                    ) : (
                      <p className="text-[length:var(--step--1)] text-ink-3">Pilih layanan dan tanggal terlebih dahulu untuk melihat gelombang jam mulai.</p>
                    )}
                  </fieldset>

                  <div className="field">
                    <label htmlFor="booking-notes">Catatan untuk dealer <span className="optional">(opsional)</span></label>
                    <textarea id="booking-notes" className="textarea" maxLength={500} placeholder="Contoh: suara mesin sedikit kasar saat dingin, minta dicek juga rem belakang." value={notes} onChange={(event) => setNotes(event.target.value)} aria-describedby="booking-notes-hint" />
                    <p id="booking-notes-hint" className="field-hint">{notes.length}/500 karakter. Jangan tulis data sensitif seperti nomor kartu atau PIN.</p>
                  </div>

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-between">
                    <button type="button" onClick={() => goToStep(1)} className="btn btn-ghost"><ArrowLeft size={17} aria-hidden="true" /> Kembali</button>
                    <button type="button" onClick={() => { if (!selectedService) { toast("Pilih paket servis terlebih dahulu.", "error"); return; } if (!availability || availability.isClosed) { toast("Dealer tutup pada tanggal tersebut. Pilih tanggal buka lainnya.", "error"); return; } if (!timeSlot) { toast("Pilih slot jam kedatangan yang masih tersedia.", "error"); return; } if (!step2Valid) { toast("Lengkapi layanan dan jadwal terlebih dahulu.", "error"); return; } goToStep(3); }} className="btn btn-primary btn-lg" disabled={!step2Valid}>
                      Lanjut ke konfirmasi <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* ============ STEP 3 ============ */}
              {step === 3 && selectedMotor && selectedDealer && selectedService && (
                <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-l)]">
                  {submitError && (
                    <div className="border-l-[4px] border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[color:var(--danger-text)]" role="alert">
                      <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step--1)] font-semibold leading-relaxed"><AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> {submitError}</p>
                    </div>
                  )}

                  <section aria-labelledby="ringkasan-booking-heading">
                    <h3 id="ringkasan-booking-heading" className="font-display text-[length:var(--step-1)] font-bold uppercase tracking-[0.06em] text-ink-2">Ringkasan booking</h3>
                    <dl className="mt-[var(--space-s)] border-t border-line">
                      {[
                        { label: "Motor", value: `${selectedMotor.model} ${selectedMotor.year}`, sub: `VIN ${selectedMotor.vin}${selectedMotor.plateNumber ? ` · ${selectedMotor.plateNumber}` : ""}` },
                        { label: "Dealer", value: selectedDealer.name, sub: `${selectedDealer.city} · ${selectedDealer.phone}` },
                        { label: "Layanan", value: selectedService.name, sub: `Harga paket · estimasi pengerjaan ± ${selectedService.durationMinutes} menit` },
                        { label: "Jadwal", value: formatDateLong(date), sub: timeSlot ? `Pukul ${timeSlot}–${getServiceEndTime(timeSlot, selectedService.durationMinutes)} ${zoneLabel} (estimasi ${selectedService.durationMinutes} menit)` : "—" },
                      ].map((row) => (
                        <div key={row.label} className="grid gap-1 border-b border-line py-[var(--space-s)] sm:grid-cols-[140px_1fr] sm:gap-[var(--space-s)]">
                          <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">{row.label}</dt>
                          <dd><p className="font-semibold leading-snug text-ink">{row.value}</p><p className="mt-0.5 break-words text-[length:var(--step--1)] text-ink-2">{row.sub}</p></dd>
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
                    <h3 id="estimasi-heading" className="font-display text-[length:var(--step-1)] font-bold uppercase tracking-[0.06em] text-ink-2">Estimasi biaya</h3>
                    <dl className="mt-[var(--space-s)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step-0)]">
                      <div className="flex justify-between gap-[var(--space-s)]"><dt className="text-ink-2">Paket {selectedService.name}</dt><dd className="font-medium">{formatRupiah(selectedService.price)}</dd></div>
                      <div className="mt-[var(--space-2xs)] flex items-baseline justify-between gap-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                        <dt className="font-display text-[length:var(--step-2)] font-extrabold uppercase">Total estimasi</dt>
                        <dd className="font-display text-[length:var(--step-3)] font-extrabold leading-none text-accent-text">{formatRupiah(selectedService.price)}</dd>
                      </div>
                    </dl>
                    <p className="mt-[var(--space-xs)] text-[length:var(--step--1)] leading-relaxed text-ink-3">Harga paket sudah termasuk jasa dan suku cadang standar. Biaya akhir dikonfirmasi dealer setelah diagnosa; temuan tambahan selalu memerlukan persetujuan Anda.</p>
                  </section>

                  <div className="border-l-[4px] border-accent bg-[color:var(--warning-bg)] p-[var(--space-s)] text-[color:var(--warning-text)]">
                    <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step-0)] font-bold"><Clock size={19} className="mt-0.5 shrink-0" aria-hidden="true" /> Booking langsung berstatus Terkonfirmasi.</p>
                    <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed">Slot Anda langsung terkunci dan QR check-in dibuat otomatis. Tunjukkan QR tersebut ke Admin Dealer saat tiba untuk memulai pengerjaan servis. Tidak ada pembayaran di muka.</p>
                  </div>

                  <div className="flex flex-col-reverse gap-[var(--space-xs)] border-t border-line pt-[var(--space-m)] sm:flex-row sm:justify-between">
                    <button type="button" onClick={() => goToStep(2)} className="btn btn-ghost" disabled={submitting}><ArrowLeft size={17} aria-hidden="true" /> Kembali</button>
                    <button type="button" onClick={() => void handleSubmit()} className="btn btn-primary btn-lg" disabled={submitting} aria-busy={submitting}>
                      {submitting ? <LoaderCircle size={19} className="animate-spin" aria-hidden="true" /> : <CalendarCheck size={19} aria-hidden="true" />}
                      {submitting ? "Mengirim booking…" : "Kirim booking servis"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sidebar ringkasan */}
          <aside className="hidden lg:col-span-4 lg:block" aria-label="Ringkasan pilihan">
            <div className="card sticky top-[84px] overflow-hidden">
              <div className="h-[3px] bg-accent" aria-hidden="true" />
              <div className="p-[var(--space-m)]">
                <p className="eyebrow eyebrow-plain">Ringkasan pilihan</p>
                <h2 className="mt-[var(--space-2xs)] font-display text-[length:var(--step-3)] font-extrabold uppercase leading-none">{selectedService ? selectedService.name : "Belum ada layanan"}</h2>
                <dl className="mt-[var(--space-m)] flex flex-col gap-[var(--space-xs)] text-[length:var(--step--1)]">
                  <div className="flex items-start gap-[var(--space-2xs)]"><Bike size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="text-ink-3">Motor</dt><dd className="font-semibold text-ink">{selectedMotor ? `${selectedMotor.model} ${selectedMotor.year}` : "Belum dipilih"}</dd></div></div>
                  <div className="flex items-start gap-[var(--space-2xs)]"><MapPin size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="text-ink-3">Dealer</dt><dd className="font-semibold text-ink">{selectedDealer ? selectedDealer.shortName : "Belum dipilih"}</dd><dd className="text-ink-3">{selectedDealer?.city ?? "—"}</dd></div></div>
                  <div className="flex items-start gap-[var(--space-2xs)]"><CalendarCheck size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="text-ink-3">Jadwal</dt><dd className="font-semibold text-ink">{formatDateLong(date)}{timeSlot ? ` · ${timeSlot}–${getServiceEndTime(timeSlot, selectedService?.durationMinutes ?? 60)} ${zoneLabel}` : ""}</dd></div></div>
                </dl>
                <div className="mt-[var(--space-m)] border-t border-line pt-[var(--space-m)]">
                  <div className="flex items-baseline justify-between gap-[var(--space-s)]">
                    <p className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-3">Estimasi paket</p>
                    <p className="font-display text-[length:var(--step-3)] font-extrabold leading-none">{selectedService ? formatRupiah(selectedService.price) : "—"}</p>
                  </div>
                </div>
                <p className="mt-[var(--space-m)] flex items-start gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-3"><Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> Booking langsung terkonfirmasi dan siap check-in dengan QR saat Anda tiba di dealer.</p>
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
