"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Boxes,
  Info,
  PackageCheck,
  PackageX,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { useSession, useToast } from "@/components/providers";
import { formatDateTime, formatRupiah, SHOP_INFO } from "@/lib/constants";
import type { StockDashboardData, StockPartRow } from "@/lib/types";

type StockFilter = "all" | "available" | "transfer_needed" | "backorder";

const STATUS_META: Record<StockPartRow["status"], { label: string; badge: string }> = {
  available: { label: "Tersedia", badge: "badge badge-green" },
  transfer_needed: { label: "Transfer", badge: "badge badge-amber" },
  backorder: { label: "Inden", badge: "badge badge-red" },
};

function StockSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat data stok suku cadang">
      <div className="skeleton h-4 w-28" />
      <div className="skeleton mt-[var(--space-s)] h-10 w-[44%] max-w-[440px]" />
      <div className="mt-[var(--space-l)] grid gap-[var(--space-m)] sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="skeleton h-[132px] w-full" />
        ))}
      </div>
      <div className="skeleton mt-[var(--space-l)] h-[440px] w-full" />
    </div>
  );
}

function StockContent() {
  const { dealerId } = useSession();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const statusParam = searchParams.get("status") ?? "";
  const categoryParam = searchParams.get("kategori") ?? "";
  const qParam = searchParams.get("q") ?? "";
  const statusFilter: StockFilter = ["available", "transfer_needed", "backorder"].includes(statusParam)
    ? (statusParam as StockFilter)
    : "all";

  const [data, setData] = useState<StockDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState(qParam);

  const load = useCallback(
    async (silent = false) => {
      if (!dealerId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");
      setAuthError(false);
      try {
        const res = await fetch(`/api/admin/stock?dealerId=${encodeURIComponent(dealerId)}`, {
          headers: { "x-admin-pin": SHOP_INFO.adminPinDemo, "x-dealer-id": dealerId },
          cache: "no-store",
        });
        if (res.status === 401 || res.status === 403) {
          setAuthError(true);
          return;
        }
        if (!res.ok) throw new Error("gagal");
        setData((await res.json()) as StockDashboardData);
      } catch {
        if (silent) toast("Data stok gagal diperbarui. Data yang tampil mungkin belum terkini.", "error");
        else setError("Data stok suku cadang belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dealerId, toast],
  );

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  const setParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value) next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    if (searchInput === qParam) return;
    const timer = window.setTimeout(() => setParams({ q: searchInput.trim() || null }), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, qParam, setParams]);

  const parts = data?.parts ?? [];
  const counts = useMemo(
    () => ({
      all: parts.length,
      available: parts.filter((p) => p.status === "available").length,
      transfer_needed: parts.filter((p) => p.status === "transfer_needed").length,
      backorder: parts.filter((p) => p.status === "backorder").length,
    }),
    [parts],
  );

  const filtered = useMemo(() => {
    const query = qParam.trim().toLowerCase();
    return parts
      .filter((p) => (statusFilter === "all" ? true : p.status === statusFilter))
      .filter((p) => (categoryParam ? p.category === categoryParam : true))
      .filter((p) => {
        if (!query) return true;
        return `${p.name} ${p.partNumber} ${p.category}`.toLowerCase().includes(query);
      });
  }, [parts, statusFilter, categoryParam, qParam]);

  if (loading) return <StockSkeleton />;

  if (authError) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center" role="alert">
          <ShieldCheck size={30} className="mx-auto text-accent-text" aria-hidden="true" />
          <h1 className="display-md mt-[var(--space-m)]">Sesi admin perlu diperbarui</h1>
          <p className="lead mt-[var(--space-s)]">Silakan masuk ulang sebagai Admin Dealer untuk membuka data stok.</p>
          <Link href="/masuk?peran=admin" className="btn btn-primary mt-[var(--space-m)]">
            Masuk ulang sebagai admin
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
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Data stok gagal dimuat</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary mt-[var(--space-m)]">
            <RefreshCw size={16} aria-hidden="true" /> Coba lagi
          </button>
        </div>
      </div>
    );
  }

  const { summary, dealer, categories } = data;
  const hasFilter = Boolean(statusFilter !== "all" || categoryParam || qParam);

  const resetFilters = () => {
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  };

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <Link href="/admin" className="link-arrow">
            <ArrowLeft size={16} aria-hidden="true" /> Kembali ke ringkasan dealer
          </Link>
          <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                <p className="eyebrow">Dashboard inventaris</p>
                <span className="tag border-accent text-accent-text">{dealer.shortName}</span>
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">Stok suku cadang</h1>
              <p className="mt-[var(--space-s)] max-w-[70ch] text-[length:var(--step--1)] leading-relaxed text-ink-2">
                Pantau stok fisik, stok yang sudah dialokasikan untuk booking, dan stok bebas yang boleh ditawarkan ke pelanggan
                berikutnya. Data terakhir diambil {formatDateTime(data.generatedAt)}.
              </p>
            </div>
            <button type="button" onClick={() => void load(true)} className="btn btn-secondary btn-sm shrink-0 self-start lg:self-auto" disabled={refreshing} aria-busy={refreshing}>
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> {refreshing ? "Memperbarui…" : "Muat ulang stok"}
            </button>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        {/* KPI stok */}
        <dl className="grid gap-[var(--space-m)] sm:grid-cols-2 xl:grid-cols-4">
          <div className="card relative overflow-hidden p-[var(--space-m)]">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
            <div className="flex items-start justify-between gap-[var(--space-s)]">
              <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">SKU terdaftar</dt>
              <Boxes size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
            </div>
            <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-6)] font-extrabold leading-[0.85]">{summary.totalSkus}</dd>
            <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
              {categories.length} kategori · jaringan {summary.networkFree} unit bebas
            </dd>
          </div>

          <div className="card relative overflow-hidden p-[var(--space-m)]">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
            <div className="flex items-start justify-between gap-[var(--space-s)]">
              <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Stok bebas di dealer ini</dt>
              <PackageCheck size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
            </div>
            <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-6)] font-extrabold leading-[0.85] text-accent-text">{summary.dealerFree}</dd>
            <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
              Dari stok fisik <strong className="font-semibold text-ink">{summary.dealerStock}</strong> unit · {summary.lowStock} SKU stok bebas ≤ 2
            </dd>
          </div>

          <div className="card relative overflow-hidden p-[var(--space-m)]">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
            <div className="flex items-start justify-between gap-[var(--space-s)]">
              <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Dialokasikan untuk booking</dt>
              <Truck size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
            </div>
            <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-6)] font-extrabold leading-[0.85]">{summary.dealerReserved}</dd>
            <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
              Nilai stok terpesan <strong className="font-semibold text-ink">{formatRupiah(summary.reservedValue)}</strong> · tidak ditawarkan ke booking baru
            </dd>
          </div>

          <div className="card relative overflow-hidden p-[var(--space-m)]">
            <div className={`absolute inset-x-0 top-0 h-[3px] ${summary.backorder > 0 ? "bg-[color:var(--danger)]" : summary.transferAvailable > 0 ? "bg-accent" : "bg-[color:var(--success)]"}`} aria-hidden="true" />
            <div className="flex items-start justify-between gap-[var(--space-s)]">
              <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Perlu perhatian</dt>
              <PackageX size={20} className={`shrink-0 ${summary.backorder > 0 ? "text-[color:var(--danger-text)]" : "text-accent-text"}`} aria-hidden="true" />
            </div>
            <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-6)] font-extrabold leading-[0.85]">{summary.outOfStock}</dd>
            <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
              SKU kosong di dealer ini · {summary.transferAvailable} bisa transfer · {summary.backorder} inden
            </dd>
          </div>
        </dl>

        {/* Filter */}
        <div className="card mt-[var(--space-l)] p-[var(--space-m)]">
          <div className="flex flex-col gap-[var(--space-s)] xl:flex-row xl:items-end xl:justify-between">
            <div className="field w-full xl:max-w-[360px]">
              <label htmlFor="stock-search">Cari nama atau nomor part</label>
              <div className="relative">
                <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                <input
                  id="stock-search"
                  type="search"
                  className="input pl-10 pr-10"
                  placeholder="Contoh: oil filter, 63798…"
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

            <div className="flex flex-col gap-[var(--space-s)] sm:flex-row sm:items-end">
              <div className="field min-w-[200px]">
                <label htmlFor="stock-category">Kategori</label>
                <select
                  id="stock-category"
                  className="select"
                  value={categoryParam}
                  onChange={(event) => setParams({ kategori: event.target.value || null })}
                >
                  <option value="">Semua kategori</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-[var(--space-2xs)]">
                <span id="stock-status-label" className="text-[length:var(--step--1)] font-bold tracking-[0.04em]">
                  Status ketersediaan
                </span>
                <div className="flex flex-wrap gap-[var(--space-2xs)]" role="group" aria-labelledby="stock-status-label">
                  {(
                    [
                      { key: "all", label: "Semua" },
                      { key: "available", label: "Tersedia" },
                      { key: "transfer_needed", label: "Transfer" },
                      { key: "backorder", label: "Inden" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="chip"
                      aria-pressed={statusFilter === item.key}
                      onClick={() => setParams({ status: item.key === "all" ? null : item.key })}
                    >
                      {item.label} <span className="font-mono opacity-70">{counts[item.key]}</span>
                    </button>
                  ))}
                </div>
              </div>
              {hasFilter && (
                <button type="button" onClick={resetFilters} className="btn btn-ghost min-h-[46px] shrink-0">
                  <X size={16} aria-hidden="true" /> Reset
                </button>
              )}
            </div>
          </div>
          <p className="mt-[var(--space-s)] border-t border-line pt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2" aria-live="polite">
            Menampilkan <strong className="text-ink">{filtered.length}</strong> dari {parts.length} SKU.
          </p>
        </div>

        {/* Tabel stok */}
        {parts.length === 0 ? (
          <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
            <Boxes size={26} className="text-accent-text" aria-hidden="true" />
            <h2 className="display-md mt-[var(--space-s)]">Belum ada data stok</h2>
            <p className="lead mt-[var(--space-s)] max-w-[52ch]">Katalog suku cadang belum diisi untuk jaringan dealer ini.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
            <Search size={26} className="text-accent-text" aria-hidden="true" />
            <h2 className="display-md mt-[var(--space-s)]">Tidak ada SKU yang cocok</h2>
            <p className="lead mt-[var(--space-s)] max-w-[56ch]">
              {qParam ? (
                <>
                  Tidak ada hasil untuk <strong className="text-ink">&ldquo;{qParam}&rdquo;</strong> dengan filter yang dipilih.
                </>
              ) : (
                "Tidak ada suku cadang dengan status atau kategori tersebut."
              )}
            </p>
            <button type="button" onClick={resetFilters} className="btn btn-primary mt-[var(--space-m)]">
              <X size={16} aria-hidden="true" /> Reset filter
            </button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="card mt-[var(--space-m)] hidden overflow-hidden lg:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] border-collapse text-left">
                  <caption className="sr-only">Stok suku cadang di {dealer.name} dan ketersediaan cabang lain</caption>
                  <thead className="bg-surface-2">
                    <tr>
                      {[
                        { label: "Suku cadang", align: "left" },
                        { label: "Harga", align: "right" },
                        { label: "Stok fisik", align: "right" },
                        { label: "Dipesan", align: "right" },
                        { label: "Bebas", align: "right" },
                        { label: "Status", align: "left" },
                        { label: "Ketersediaan cabang lain", align: "left" },
                      ].map((col) => (
                        <th
                          key={col.label}
                          scope="col"
                          className={`px-[var(--space-m)] py-[var(--space-xs)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-2 ${col.align === "right" ? "text-right" : ""}`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((part) => {
                      const meta = STATUS_META[part.status];
                      const othersWithStock = part.others.filter((o) => o.freeQty > 0);
                      return (
                        <tr key={part.id} className="border-t border-line align-top transition-colors hover:bg-base">
                          <td className="px-[var(--space-m)] py-[var(--space-s)]">
                            <p className="font-semibold leading-snug text-ink">{part.name}</p>
                            <p className="mt-0.5 font-mono text-[length:var(--step--2)] text-ink-3">{part.partNumber}</p>
                            <p className="mt-1 text-[length:var(--step--2)] uppercase tracking-[0.06em] text-ink-3">{part.category}</p>
                          </td>
                          <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)] text-right text-ink-2">{formatRupiah(part.price)}</td>
                          <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)] text-right font-mono text-ink">{part.stockQty}</td>
                          <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)] text-right font-mono text-ink-2">{part.reservedQty}</td>
                          <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)] text-right">
                            <span className={`font-display text-[length:var(--step-3)] font-extrabold leading-none ${part.freeQty === 0 ? "text-[color:var(--danger-text)]" : part.freeQty <= 2 ? "text-accent-text" : "text-ink"}`}>
                              {part.freeQty}
                            </span>
                          </td>
                          <td className="px-[var(--space-m)] py-[var(--space-s)]">
                            <span className={meta.badge}>{meta.label}</span>
                            {part.status === "backorder" && <p className="mt-1 text-[length:var(--step--2)] text-ink-3">Inden ± {part.leadTimeDays} hari</p>}
                            {part.status === "transfer_needed" && <p className="mt-1 text-[length:var(--step--2)] text-ink-3">Transfer ± {part.transferDays} hari</p>}
                          </td>
                          <td className="px-[var(--space-m)] py-[var(--space-s)]">
                            {othersWithStock.length === 0 ? (
                              <p className="text-[length:var(--step--1)] text-ink-3">Tidak ada stok bebas di cabang lain.</p>
                            ) : (
                              <>
                                <ul className="flex flex-col gap-1.5">
                                  {othersWithStock.slice(0, 3).map((other) => (
                                    <li key={other.dealerId} className="flex flex-wrap items-baseline justify-between gap-x-[var(--space-s)] text-[length:var(--step--1)]">
                                      <span className="text-ink-2">
                                        {other.shortName} <span className="text-ink-3">· {other.city}</span>
                                      </span>
                                      <span className="whitespace-nowrap font-mono font-semibold text-ink">
                                        {other.freeQty} <span className="font-sans font-normal text-ink-3">· ± {other.transferDays} hari</span>
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                                {othersWithStock.length > 3 && (
                                  <p className="mt-1 text-[length:var(--step--2)] text-ink-3">+{othersWithStock.length - 3} cabang lain</p>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile cards */}
            <ul className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:hidden">
              {filtered.map((part) => {
                const meta = STATUS_META[part.status];
                const othersWithStock = part.others.filter((o) => o.freeQty > 0);
                return (
                  <li key={part.id} className="card p-[var(--space-m)]">
                    <div className="flex items-start justify-between gap-[var(--space-s)]">
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug text-ink">{part.name}</p>
                        <p className="mt-0.5 font-mono text-[length:var(--step--2)] text-ink-3">{part.partNumber}</p>
                      </div>
                      <span className={`${meta.badge} shrink-0`}>{meta.label}</span>
                    </div>
                    <dl className="mt-[var(--space-s)] grid grid-cols-3 gap-px border border-line bg-line">
                      {[
                        { label: "Fisik", value: part.stockQty, tone: "text-ink" },
                        { label: "Dipesan", value: part.reservedQty, tone: "text-ink-2" },
                        { label: "Bebas", value: part.freeQty, tone: part.freeQty === 0 ? "text-[color:var(--danger-text)]" : "text-accent-text" },
                      ].map((cell) => (
                        <div key={cell.label} className="bg-surface p-[var(--space-xs)] text-center">
                          <dt className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">{cell.label}</dt>
                          <dd className={`mt-1 font-display text-[length:var(--step-3)] font-extrabold leading-none ${cell.tone}`}>{cell.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
                      {formatRupiah(part.price)} · {part.category}
                      {part.status === "backorder" ? ` · inden ± ${part.leadTimeDays} hari` : part.status === "transfer_needed" ? ` · transfer ± ${part.transferDays} hari` : ""}
                    </p>
                    <div className="mt-[var(--space-s)] border-t border-line pt-[var(--space-xs)]">
                      <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Stok bebas cabang lain</p>
                      {othersWithStock.length === 0 ? (
                        <p className="mt-1 text-[length:var(--step--1)] text-ink-2">Tidak ada stok bebas di cabang lain.</p>
                      ) : (
                        <ul className="mt-1.5 flex flex-col gap-1.5">
                          {othersWithStock.slice(0, 3).map((other) => (
                            <li key={other.dealerId} className="flex flex-wrap justify-between gap-x-[var(--space-s)] text-[length:var(--step--1)]">
                              <span className="text-ink-2">{other.shortName} · {other.city}</span>
                              <span className="font-mono font-semibold text-ink">{other.freeQty} unit · ± {other.transferDays} hari</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <p className="mt-[var(--space-l)] flex items-start gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Stok bebas = stok fisik − stok dipesan. Angka diperbarui otomatis ketika booking dikonfirmasi (reservasi bertambah) dan
          ketika work order selesai (stok fisik &amp; reservasi berkurang). Estimasi transfer dan inden mengikuti data stok masing-masing
          cabang.
        </p>
      </div>
    </div>
  );
}

export function AdminStockClient() {
  return (
    <RoleGate role="admin">
      <StockContent />
    </RoleGate>
  );
}
