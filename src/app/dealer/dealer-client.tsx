"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  List,
  LoaderCircle,
  Map as MapIcon,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  addDaysKey,
  formatDateLong,
  isValidDateKey,
  summarizeHours,
  todayJakartaKey,
} from "@/lib/constants";
import type { DealerListItem } from "@/lib/types";

const DealerMap = dynamic(() => import("./dealer-map").then((mod) => mod.DealerMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center gap-[var(--space-xs)] bg-[#d9d5cd] text-[#33302c]" role="status">
      <LoaderCircle size={26} className="animate-spin" aria-hidden="true" />
      <p className="font-mono text-[length:var(--step--1)] uppercase tracking-[0.1em]">Memuat peta interaktif…</p>
    </div>
  ),
});

/* ---------- Error boundary: peta gagal dimuat → fallback daftar ---------- */
class MapErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { hasError: boolean }
> {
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
        <div className="flex h-full w-full flex-col items-center justify-center gap-[var(--space-s)] bg-surface p-[var(--space-l)] text-center" role="alert">
          <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
            <MapIcon size={24} />
          </span>
          <div>
            <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Peta interaktif gagal dimuat</h3>
            <p className="mx-auto mt-[var(--space-2xs)] max-w-[44ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
              Tidak masalah—semua dealer resmi tetap tersedia dalam daftar di samping. Anda bisa memilih dealer dan booking
              langsung dari daftar tersebut.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry();
            }}
            className="btn btn-secondary"
          >
            <RefreshCw size={16} aria-hidden="true" /> Coba muat peta lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface DealersResponse {
  date: string;
  dealers: DealerListItem[];
  filters: { islands: string[]; cities: string[] };
  summary: { totalDealers: number; totalSlots: number; remainingSlots: number };
}

function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("0") ? `+62${digits.slice(1)}` : digits}`;
}

export function DealerClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") ?? "";
  const island = searchParams.get("pulau") ?? "";
  const city = searchParams.get("kota") ?? "";
  const dealerParam = searchParams.get("dealer") ?? "";
  const todayKey = useMemo(() => todayJakartaKey(), []);
  const dateParamRaw = searchParams.get("tanggal") ?? "";
  const dateParam = isValidDateKey(dateParamRaw) ? dateParamRaw : todayKey;

  const [searchInput, setSearchInput] = useState(q);
  const [data, setData] = useState<DealersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [tileError, setTileError] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  const [showListMobile, setShowListMobile] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const dataRef = useRef<DealersResponse | null>(null);
  dataRef.current = data;

  const setParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Sinkronkan input pencarian bila URL berubah dari luar (mis. tombol reset).
  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  // Debounce pencarian → URL.
  useEffect(() => {
    if (searchInput === q) return;
    const timer = window.setTimeout(() => {
      setParams({ q: searchInput.trim() || null, dealer: null });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchInput, q, setParams]);

  useEffect(() => {
    const controller = new AbortController();
    const firstLoad = dataRef.current === null;
    if (firstLoad) setLoading(true);
    else setRefreshing(true);
    setError("");
    setTileError(false);

    const params = new URLSearchParams({ date: dateParam });
    if (island) params.set("island", island);
    if (city) params.set("city", city);
    if (q) params.set("q", q);

    fetch(`/api/dealers?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("gagal");
        const json = (await res.json()) as DealersResponse;
        setData(json);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Daftar dealer belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => controller.abort();
  }, [island, city, q, dateParam, reloadKey]);

  const dealers = data?.dealers ?? [];
  const selectedId = dealerParam || null;
  const hasActiveFilter = Boolean(q || island || city || dealerParam || dateParam !== todayKey);

  const resetFilters = () => {
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  };

  const handleSelectDealer = (id: string) => {
    setParams({ dealer: id });
    setShowListMobile(false);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("peta-dealer")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Reset posisi carousel saat filter/pencarian/tanggal berubah.
  useEffect(() => {
    setActiveIndex(0);
  }, [q, island, city, dateParam]);

  // Sinkronkan kartu aktif dengan pin/daftar peta yang dipilih & jaga indeks tetap valid.
  useEffect(() => {
    if (dealers.length === 0) {
      setActiveIndex(0);
      return;
    }
    const selectedIndex = selectedId ? dealers.findIndex((d) => d.id === selectedId) : -1;
    setActiveIndex((prev) => {
      if (selectedIndex >= 0) return selectedIndex;
      return Math.min(prev, dealers.length - 1);
    });
  }, [selectedId, dealers]);

  const moveCarousel = (delta: number) => {
    setActiveIndex((prev) => Math.min(Math.max(prev + delta, 0), Math.max(0, dealers.length - 1)));
  };

  const cityOptions = data?.filters.cities ?? [];
  const islandOptions = data?.filters.islands ?? [];
  const maxDate = addDaysKey(todayKey, 30);

  return (
    <div className="border-b border-line bg-base">
      {/* Header */}
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-xl)]">
          <p className="eyebrow">Jaringan dealer</p>
          <div className="mt-[var(--space-s)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="display-xl">
                Peta dealer <span className="text-accent-text">resmi.</span>
              </h1>
              <p className="lead mt-[var(--space-s)] max-w-[60ch]">
                Hanya dealer berstatus resmi terverifikasi yang tampil di peta dan daftar ini. Pilih pin atau kartu dealer untuk
                melihat sisa slot dan jam bengkel, lalu lanjutkan ke booking.
              </p>
            </div>
            <dl className="flex shrink-0 gap-[var(--space-m)]">
              <div>
                <dt className="mono-label uppercase">Dealer resmi</dt>
                <dd className="font-display text-[length:var(--step-5)] font-extrabold leading-none">{data?.summary.totalDealers ?? "—"}</dd>
              </div>
              <div className="border-l border-line pl-[var(--space-m)]">
                <dt className="mono-label uppercase">Total kapasitas / gelombang</dt>
                <dd className="font-display text-[length:var(--step-5)] font-extrabold leading-none">{data?.summary.totalSlots ?? "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="border-b border-line bg-surface">
        <div className="container-hd flex flex-col gap-[var(--space-s)] py-[var(--space-s)] xl:flex-row xl:items-end">
          <div className="field flex-1">
            <label htmlFor="dealer-search">Cari dealer, kota, atau alamat</label>
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <input
                id="dealer-search"
                type="search"
                className="input pl-10 pr-10"
                placeholder="Contoh: Bandung, Bali, Kebayoran…"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                autoComplete="off"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center text-ink-3 hover:text-ink"
                  aria-label="Hapus kata pencarian"
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-[var(--space-2xs)]">
            <span id="pulau-label" className="text-[length:var(--step--1)] font-bold tracking-[0.04em]">
              Pulau
            </span>
            <div className="flex flex-wrap gap-[var(--space-2xs)]" role="group" aria-labelledby="pulau-label">
              <button
                type="button"
                className="chip"
                aria-pressed={island === ""}
                onClick={() => setParams({ pulau: null, kota: null, dealer: null })}
              >
                Semua
              </button>
              {islandOptions.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="chip"
                  aria-pressed={island === item}
                  onClick={() => setParams({ pulau: island === item ? null : item, kota: null, dealer: null })}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-[var(--space-s)] sm:flex-row sm:items-end">
            <div className="field min-w-[170px]">
              <label htmlFor="dealer-city">Kota</label>
              <select
                id="dealer-city"
                className="select"
                value={city}
                onChange={(event) => setParams({ kota: event.target.value || null, dealer: null })}
              >
                <option value="">Semua kota</option>
                {cityOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="field min-w-[168px]">
              <label htmlFor="dealer-date">Tanggal servis</label>
              <input
                id="dealer-date"
                type="date"
                className="input"
                min={todayKey}
                max={maxDate}
                value={dateParam}
                onChange={(event) => {
                  const value = event.target.value;
                  setParams({ tanggal: value && value !== todayKey ? value : null });
                }}
              />
            </div>
            {hasActiveFilter && (
              <button type="button" onClick={resetFilters} className="btn btn-ghost min-h-[46px] shrink-0">
                <X size={16} aria-hidden="true" /> Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        {/* Status ringkas */}
        <div className="mb-[var(--space-m)] flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
          <p className="text-[length:var(--step--1)] text-ink-2" aria-live="polite">
            {loading ? (
              "Memuat dealer resmi…"
            ) : error && !data ? (
              "Data dealer belum tersedia."
            ) : (
              <>
                Menampilkan <strong className="text-ink">{dealers.length}</strong> dealer resmi untuk{" "}
                <strong className="text-ink">{formatDateLong(dateParam)}</strong>. Hanya dealer resmi yang ditampilkan.
              </>
            )}
          </p>
          {refreshing && (
            <span className="inline-flex items-center gap-1.5 text-[length:var(--step--1)] text-ink-3" role="status">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> Memperbarui…
            </span>
          )}
        </div>

        {error && data && (
          <div className="mb-[var(--space-m)] flex flex-col items-start justify-between gap-[var(--space-s)] border border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-[var(--space-s)] text-[color:var(--danger-text)] sm:flex-row sm:items-center" role="alert">
            <p className="flex items-start gap-[var(--space-2xs)] text-[length:var(--step--1)] font-medium">
              <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              {error} Data yang tampil mungkin belum terbaru.
            </p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-secondary btn-sm shrink-0">
              <RefreshCw size={14} aria-hidden="true" /> Coba lagi
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="grid gap-[var(--space-l)] lg:grid-cols-12" role="status" aria-label="Memuat peta dan daftar dealer">
            <div className="lg:col-span-7">
              <div className="skeleton h-[420px] w-full lg:h-[640px]" />
            </div>
            <div className="flex flex-col gap-[var(--space-m)] lg:col-span-5">
              {[0, 1, 2].map((n) => (
                <div key={n} className="card p-[var(--space-m)]">
                  <div className="skeleton h-6 w-2/3" />
                  <div className="skeleton mt-[var(--space-s)] h-4 w-1/2" />
                  <div className="skeleton mt-[var(--space-s)] h-16 w-full" />
                  <div className="skeleton mt-[var(--space-s)] h-10 w-full" />
                </div>
              ))}
            </div>
          </div>
        ) : error && !data ? (
          <div className="card mx-auto max-w-[620px] border-[color:var(--danger)] p-[var(--space-l)] text-center" role="alert">
            <AlertCircle size={28} className="mx-auto text-[color:var(--danger)]" aria-hidden="true" />
            <h2 className="mt-[var(--space-s)] font-display text-[length:var(--step-3)] font-bold uppercase">Peta &amp; daftar dealer gagal dimuat</h2>
            <p className="mt-[var(--space-s)] text-ink-2">{error}</p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary mt-[var(--space-m)]">
              <RefreshCw size={16} aria-hidden="true" /> Muat ulang data dealer
            </button>
          </div>
        ) : (
          <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
            {/* Map */}
            <section id="peta-dealer" className="scroll-mt-[88px] lg:col-span-7" aria-label="Peta interaktif dealer resmi">
              <div className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)] border-b border-line px-[var(--space-s)] py-[var(--space-2xs)]">
                  <p className="inline-flex items-center gap-1.5 text-[length:var(--step--1)] font-semibold text-ink">
                    <MapPin size={16} className="text-accent-text" aria-hidden="true" />
                    Peta interaktif
                    <span className="font-normal text-ink-3">· OpenStreetMap</span>
                  </p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm lg:hidden"
                    onClick={() => setShowListMobile((v) => !v)}
                    aria-expanded={showListMobile}
                  >
                    <List size={15} aria-hidden="true" /> {showListMobile ? "Sembunyikan daftar" : "Tampilkan daftar"}
                  </button>
                  <p className="hidden text-[length:var(--step--2)] text-ink-3 lg:block">Klik pin untuk melihat dealer · gulir halaman untuk zoom</p>
                </div>

                {tileError && (
                  <div className="flex items-start gap-[var(--space-2xs)] border-b border-line bg-[color:var(--warning-bg)] px-[var(--space-s)] py-[var(--space-xs)] text-[color:var(--warning-text)]" role="status">
                    <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p className="text-[length:var(--step--1)] leading-snug">
                      Sebagian gambar peta gagal dimuat. Gunakan daftar dealer di samping untuk memilih lokasi—semua data tetap
                      lengkap dan bisa dipakai booking.
                    </p>
                  </div>
                )}

                <div className="h-[420px] w-full sm:h-[500px] lg:h-[640px]">
                  {dealers.length === 0 ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-[var(--space-xs)] bg-surface p-[var(--space-l)] text-center">
                      <MapPin size={28} className="text-ink-3" aria-hidden="true" />
                      <p className="font-display text-[length:var(--step-2)] font-bold uppercase">Tidak ada pin untuk filter ini</p>
                      <p className="max-w-[36ch] text-[length:var(--step--1)] text-ink-2">Ubah kata pencarian atau reset filter untuk melihat semua dealer resmi.</p>
                      <button type="button" onClick={resetFilters} className="btn btn-secondary btn-sm">
                        Reset filter
                      </button>
                    </div>
                  ) : (
                    <MapErrorBoundary
                      key={mapKey}
                      onRetry={() => {
                        setTileError(false);
                        setMapKey((k) => k + 1);
                      }}
                    >
                      <DealerMap
                        dealers={dealers}
                        selectedId={selectedId}
                        onSelect={handleSelectDealer}
                        onTileError={() => setTileError(true)}
                      />
                    </MapErrorBoundary>
                  )}
                </div>
              </div>

              <p className="mt-[var(--space-xs)] flex items-start gap-1.5 text-[length:var(--step--1)] leading-snug text-ink-3">
                <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                Sisa slot dihitung per gelombang jam mulai (09:00, 11:00, 13:00, 15:00, 17:00 sesuai jam buka dealer). Booking
                berstatus Pending, Terkonfirmasi, dan Sedang dikerjakan memakai kuota gelombangnya; Selesai dan Dibatalkan tidak.
              </p>
            </section>

            {/* Dealer list */}
            <section
              className={`${showListMobile ? "block" : "hidden"} lg:block lg:col-span-5`}
              aria-label="Daftar dealer resmi"
            >
              {dealers.length === 0 ? (
                <div className="card p-[var(--space-l)]">
                  <span className="inline-flex h-11 w-11 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                    <Search size={21} />
                  </span>
                  <h2 className="display-md mt-[var(--space-s)]">Dealer tidak ditemukan</h2>
                  <p className="mt-[var(--space-s)] text-ink-2">
                    Tidak ada dealer resmi yang cocok dengan{" "}
                    {q ? (
                      <>
                        pencarian <strong className="text-ink">&ldquo;{q}&rdquo;</strong>
                      </>
                    ) : (
                      "filter yang dipilih"
                    )}
                    . Coba kata kunci lain atau reset filter.
                  </p>
                  <button type="button" onClick={resetFilters} className="btn btn-primary mt-[var(--space-m)]">
                    <X size={16} aria-hidden="true" /> Reset semua filter
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-[var(--space-s)] flex items-center justify-between gap-[var(--space-s)]">
                    <p className="mono-label uppercase">Daftar dealer resmi</p>
                    <div className="flex items-center gap-[var(--space-2xs)]">
                      <span className="mr-1 font-mono text-[length:var(--step--1)] font-semibold tabular-nums text-ink-2" aria-live="polite">
                        {activeIndex + 1} / {dealers.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveCarousel(-1)}
                        disabled={activeIndex === 0}
                        className="icon-btn h-11 w-11 border border-line disabled:cursor-not-allowed disabled:opacity-35"
                        aria-label="Dealer sebelumnya"
                      >
                        <ChevronLeft size={20} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCarousel(1)}
                        disabled={activeIndex >= dealers.length - 1}
                        className="icon-btn h-11 w-11 border border-line disabled:cursor-not-allowed disabled:opacity-35"
                        aria-label="Dealer berikutnya"
                      >
                        <ChevronRight size={20} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div
                    className="overflow-hidden"
                    role="region"
                    aria-roledescription="carousel"
                    aria-label="Daftar dealer resmi"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowLeft") {
                        event.preventDefault();
                        moveCarousel(-1);
                      } else if (event.key === "ArrowRight") {
                        event.preventDefault();
                        moveCarousel(1);
                      }
                    }}
                    onTouchStart={(event) => {
                      touchStartX.current = event.touches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(event) => {
                      const startX = touchStartX.current;
                      touchStartX.current = null;
                      if (startX === null) return;
                      const deltaX = (event.changedTouches[0]?.clientX ?? startX) - startX;
                      if (Math.abs(deltaX) >= 45) moveCarousel(deltaX < 0 ? 1 : -1);
                    }}
                  >
                    <ul
                      className="flex transition-transform duration-300 ease-out motion-reduce:transition-none"
                      style={{ transform: `translateX(-${activeIndex * 100}%)` }}
                    >
                  {dealers.map((dealer, index) => {
                    const selected = dealer.id === selectedId;
                    const pct = dealer.availability.totalSlots > 0 ? Math.round((dealer.availability.remainingSlots / dealer.availability.totalSlots) * 100) : 0;
                    const closed = dealer.availability.isClosed;
                    return (
                      <li
                        key={dealer.id}
                        className="w-full shrink-0"
                        role="group"
                        aria-roledescription="slide"
                        aria-label={`${index + 1} dari ${dealers.length}: ${dealer.name}`}
                        inert={index !== activeIndex ? true : undefined}
                      >
                        <article
                          className={`card h-full p-[var(--space-m)] transition-[border-color,box-shadow] ${
                            selected ? "border-accent shadow-[inset_4px_0_0_var(--accent)]" : ""
                          }`}
                          aria-current={selected ? "true" : undefined}
                        >
                          <div className="flex items-start gap-[var(--space-s)]">
                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center font-display text-[length:var(--step-2)] font-extrabold ${
                                selected ? "bg-accent text-[#111111]" : "border border-line bg-base text-ink-2"
                              }`}
                              aria-hidden="true"
                            >
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <div className="min-w-0 flex-1">
                              <h2 className="font-display text-[length:var(--step-3)] font-extrabold uppercase leading-[0.95]">
                                {dealer.name}
                              </h2>
                              <p className="mt-[var(--space-2xs)] flex flex-wrap items-center gap-x-[var(--space-2xs)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                                  <MapPin size={14} aria-hidden="true" /> {dealer.city}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{dealer.province}</span>
                                <span aria-hidden="true">·</span>
                                <span>{dealer.island}</span>
                              </p>
                            </div>
                            <span className="tag shrink-0 border-accent text-accent-text">Resmi</span>
                          </div>

                          <div className="mt-[var(--space-s)] flex flex-col gap-[var(--space-2xs)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                            <p>{dealer.address}</p>
                            <p className="flex items-start gap-1.5">
                              <Clock size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
                              <span>
                                {closed
                                  ? "Bengkel tutup pada tanggal ini."
                                  : `${dealer.workshopNote || dealer.hoursSummary} · waktu setempat ${dealer.zoneLabel}`}
                              </span>
                            </p>
                            <p className="flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-[var(--space-2xs)]">
                              <a href={telHref(dealer.phone)} className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-ink underline decoration-line underline-offset-4 hover:text-accent-text">
                                <Phone size={14} aria-hidden="true" /> {dealer.phone}
                              </a>
                              <span
                                className={`inline-flex items-center gap-1.5 text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] ${
                                  closed ? "text-ink-3" : dealer.openNow && dateParam === todayKey ? "text-[color:var(--success)]" : "text-ink-3"
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${closed ? "bg-ink-3" : dealer.openNow && dateParam === todayKey ? "bg-[color:var(--success)]" : "bg-ink-3"}`}
                                  aria-hidden="true"
                                />
                                {closed ? "Tutup" : dealer.openNow && dateParam === todayKey ? "Buka sekarang" : "Sesuai jam bengkel"}
                              </span>
                            </p>
                          </div>

                          <div className="mt-[var(--space-s)] border-t border-line pt-[var(--space-s)]">
                            <div className="flex items-end justify-between gap-[var(--space-s)]">
                              <div>
                                <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-3">
                                  Sisa slot · {formatDateLong(dateParam)}
                                </p>
                                <p className="mt-[var(--space-3xs)] font-display text-[length:var(--step-2)] font-extrabold leading-none">
                                  {closed ? (
                                    <span className="text-ink-3">Tutup</span>
                                  ) : (
                                    <>
                                      <span className={dealer.availability.remainingSlots === 0 ? "text-[color:var(--danger-text)]" : "text-accent-text"}>
                                        {dealer.availability.remainingSlots}
                                      </span>
                                      <span className="text-ink-3"> / {dealer.availability.totalSlots} slot tersedia</span>
                                    </>
                                  )}
                                </p>
                              </div>
                              <p className="text-right text-[length:var(--step--2)] text-ink-3">
                                {dealer.availability.totalWaves} gelombang · {dealer.slotCapacity} slot/gelombang
                                <br />
                                {dealer.availability.activeBookings} booking aktif
                              </p>
                            </div>
                            <div className="progress-track mt-[var(--space-xs)]" aria-hidden="true">
                              <div
                                className="progress-fill"
                                style={{ width: `${closed ? 0 : pct}%`, background: pct === 0 && !closed ? "var(--danger)" : undefined }}
                              />
                            </div>
                          </div>

                          <div className="mt-[var(--space-m)] flex flex-wrap items-center gap-[var(--space-2xs)]">
                            <Link href={`/booking?dealer=${dealer.id}`} className="btn btn-primary btn-sm">
                              Booking di sini <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                            <a href={telHref(dealer.phone)} className="btn btn-secondary btn-sm">
                              <Phone size={14} aria-hidden="true" /> Telepon
                            </a>
                            <button type="button" onClick={() => handleSelectDealer(dealer.id)} className="btn btn-ghost btn-sm ml-auto" aria-pressed={selected}>
                              {selected ? (
                                <>
                                  <CheckCircle2 size={15} aria-hidden="true" /> Ditandai di peta
                                </>
                              ) : (
                                <>
                                  <MapPin size={15} aria-hidden="true" /> Tandai di peta
                                </>
                              )}
                            </button>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                    </ul>
                  </div>

                  <div className="mt-[var(--space-s)] flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Pilih kartu dealer">
                    {dealers.map((dealer, index) => {
                      const active = index === activeIndex;
                      return (
                        <button
                          key={dealer.id}
                          type="button"
                          aria-current={active ? "true" : undefined}
                          aria-label={`Tampilkan ${dealer.shortName}`}
                          onClick={() => setActiveIndex(index)}
                          className={`h-2.5 rounded-full transition-[width,background-color] ${active ? "w-7 bg-accent" : "w-2.5 bg-line-strong hover:bg-ink-3"}`}
                        />
                      );
                    })}
                  </div>
                </>
              )}

              {dealers.length > 0 && (
                <div className="mt-[var(--space-m)] flex items-start gap-[var(--space-2xs)] border border-line bg-surface p-[var(--space-s)] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                  <CalendarDays size={17} className="mt-0.5 shrink-0 text-accent-text" aria-hidden="true" />
                  <p>
                    Tanggal yang dipilih: <strong className="text-ink">{formatDateLong(dateParam)}</strong>. Sisa slot dihitung
                    real-time dari booking aktif; saat booking, slot jam yang penuh tidak bisa dipilih.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
