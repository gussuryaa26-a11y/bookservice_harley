"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CalendarCheck, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { BookingCard } from "@/components/booking-card";
import { useSession } from "@/components/providers";
import type { BookingApiItem } from "@/lib/types";

function BookingsContent() {
  const { riderName } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") === "riwayat" ? "riwayat" : "aktif";

  const [bookings, setBookings] = useState<BookingApiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!riderName) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/bookings?rider=${encodeURIComponent(riderName)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("gagal");
      const data = (await res.json()) as { bookings: BookingApiItem[] };
      setBookings(data.bookings);
    } catch {
      setError("Daftar booking belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [riderName]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = useMemo(
    () =>
      bookings
        .filter((b) => b.status !== "COMPLETED")
        .sort((a, b) => `${a.date}${a.timeSlot}`.localeCompare(`${b.date}${b.timeSlot}`)),
    [bookings],
  );
  const history = useMemo(
    () => bookings.filter((b) => b.status === "COMPLETED").sort((a, b) => b.date.localeCompare(a.date)),
    [bookings],
  );
  const shown = tab === "riwayat" ? history : active;

  const setTab = (next: "aktif" | "riwayat") => {
    router.replace(next === "riwayat" ? `${pathname}?tab=riwayat` : pathname, { scroll: false });
  };

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd flex flex-col gap-[var(--space-m)] py-[var(--space-xl)] md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Booking servis</p>
            <h1 className="display-xl mt-[var(--space-s)]">
              Servis <span className="text-accent-text">Anda.</span>
            </h1>
            <p className="lead mt-[var(--space-s)] max-w-[52ch]">
              Pantau setiap tahap work order, setujui estimasi tambahan, dan buka kembali riwayat servis lintas cabang.
            </p>
          </div>
          <Link href="/booking" className="btn btn-primary shrink-0 self-start md:self-auto">
            <CalendarCheck size={17} aria-hidden="true" /> Booking servis baru
          </Link>
        </div>
      </div>

      <div className="container-hd py-[var(--space-xl)]">
        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-[var(--space-s)] border-b border-line">
          <div role="tablist" aria-label="Filter booking" className="flex gap-[var(--space-2xs)]">
            {(
              [
                { key: "aktif", label: "Sedang berjalan", count: active.length, icon: Clock },
                { key: "riwayat", label: "Riwayat selesai", count: history.length, icon: CheckCircle2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const selected = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  id={`tab-${item.key}`}
                  aria-selected={selected}
                  aria-controls={`panel-${item.key}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(item.key)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                      event.preventDefault();
                      const next = item.key === "aktif" ? "riwayat" : "aktif";
                      setTab(next);
                      document.getElementById(`tab-${next}`)?.focus();
                    }
                  }}
                  className={`relative inline-flex min-h-[48px] items-center gap-2 px-[var(--space-xs)] font-display text-[length:var(--step-2)] font-bold uppercase transition-colors ${
                    selected ? "text-ink" : "text-ink-3 hover:text-ink"
                  }`}
                >
                  <Icon size={18} aria-hidden="true" />
                  {item.label}
                  <span className={`inline-flex min-w-[24px] items-center justify-center px-1.5 py-0.5 text-[length:var(--step--2)] font-bold ${selected ? "bg-accent text-[#111111]" : "bg-surface-2 text-ink-2"}`}>
                    {loading ? "…" : item.count}
                  </span>
                  {selected && <span className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <p className="hidden pb-[var(--space-xs)] text-[length:var(--step--1)] text-ink-3 md:block">
            {riderName ? `Akun: ${riderName}` : ""}
          </p>
        </div>

        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          tabIndex={0}
          className="mt-[var(--space-l)] outline-none"
        >
          {loading ? (
            <div className="grid gap-[var(--space-m)] md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Memuat booking">
              {[0, 1, 2].map((n) => (
                <div key={n} className="card p-[var(--space-m)]">
                  <div className="skeleton h-5 w-24" />
                  <div className="skeleton mt-[var(--space-s)] h-8 w-2/3" />
                  <div className="skeleton mt-[var(--space-s)] h-20 w-full" />
                  <div className="skeleton mt-[var(--space-m)] h-11 w-full" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div role="alert" className="card flex flex-col items-start gap-[var(--space-s)] border-[color:var(--danger)] p-[var(--space-l)]">
              <div className="flex items-start gap-[var(--space-xs)]">
                <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-[length:var(--step-2)] font-bold uppercase">Booking belum bisa dimuat</h2>
                  <p className="mt-1 text-ink-2">{error}</p>
                </div>
              </div>
              <button type="button" onClick={() => void load()} className="btn btn-secondary">
                <RefreshCw size={16} aria-hidden="true" /> Coba lagi
              </button>
            </div>
          ) : bookings.length === 0 ? (
            <div className="card p-[var(--space-l)]">
              <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                <CalendarCheck size={24} />
              </span>
              <h2 className="display-md mt-[var(--space-m)]">Belum ada booking servis.</h2>
              <p className="lead mt-[var(--space-s)] max-w-[48ch]">
                Pilih motor di garasi, dealer resmi terdekat, dan paket servis. Kami akan mengecek stok part serta sisa bay
                sebelum jadwal disahkan.
              </p>
              <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-xs)] sm:flex-row">
                <Link href="/booking" className="btn btn-primary">
                  <CalendarCheck size={17} aria-hidden="true" /> Mulai booking
                </Link>
                <Link href="/garasi" className="btn btn-secondary">
                  Buka garasi
                </Link>
              </div>
            </div>
          ) : shown.length === 0 ? (
            <div className="card p-[var(--space-l)]">
              {tab === "aktif" ? (
                <>
                  <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-[color:var(--success)]" aria-hidden="true">
                    <CheckCircle2 size={24} />
                  </span>
                  <h2 className="display-md mt-[var(--space-m)]">Semua servis sudah selesai.</h2>
                  <p className="lead mt-[var(--space-s)] max-w-[48ch]">
                    Tidak ada work order yang sedang berjalan. Riwayat lengkapnya tersimpan di tab Riwayat Selesai dan di arsip VIN
                    motor Anda.
                  </p>
                  <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-xs)] sm:flex-row">
                    <Link href="/booking" className="btn btn-primary">
                      <CalendarCheck size={17} aria-hidden="true" /> Jadwalkan servis berikutnya
                    </Link>
                    <button type="button" onClick={() => setTab("riwayat")} className="btn btn-secondary">
                      Lihat riwayat selesai
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                    <Clock size={24} />
                  </span>
                  <h2 className="display-md mt-[var(--space-m)]">Belum ada servis yang selesai.</h2>
                  <p className="lead mt-[var(--space-s)] max-w-[48ch]">
                    Riwayat akan terisi otomatis setelah work order pertama Anda berstatus Selesai. Anda bisa memantaunya di tab
                    Sedang Berjalan.
                  </p>
                  <button type="button" onClick={() => setTab("aktif")} className="btn btn-primary mt-[var(--space-m)]">
                    Lihat booking aktif
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid gap-[var(--space-m)] md:grid-cols-2 xl:grid-cols-3">
              {shown.map((booking) => (
                <BookingCard key={booking.id} booking={booking} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RiderBookingsClient() {
  return (
    <RoleGate role="rider">
      <BookingsContent />
    </RoleGate>
  );
}
