"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bike,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  RefreshCw,
  ScanLine,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { BookingCard } from "@/components/booking-card";
import { useSession } from "@/components/providers";
import { formatDateShort, formatNumber } from "@/lib/constants";
import type { BookingApiItem, MotorcycleSummary } from "@/lib/types";

const ACTIVE_PRIORITY: Record<string, number> = {
  WAITING_APPROVAL: 0,
  IN_PROGRESS: 1,
  READY_FOR_PICKUP: 2,
  WAITING_PARTS: 3,
  PENDING_STOCK_CHECK: 4,
  CONFIRMED: 5,
  CHECKED_IN: 6,
  DIAGNOSING: 7,
  QC: 8,
};

function RiderSkeleton() {
  return (
    <div className="container-hd py-[var(--space-xl)]" aria-label="Memuat ringkasan rider" role="status">
      <div className="skeleton h-4 w-28" />
      <div className="skeleton mt-[var(--space-s)] h-12 w-[70%] max-w-[520px]" />
      <div className="skeleton mt-[var(--space-xs)] h-5 w-[46%] max-w-[360px]" />
      <div className="mt-[var(--space-xl)] grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="bg-surface p-[var(--space-m)]">
            <div className="skeleton h-10 w-16" />
            <div className="skeleton mt-[var(--space-xs)] h-4 w-28" />
          </div>
        ))}
      </div>
      <div className="mt-[var(--space-xl)] grid gap-[var(--space-m)] md:grid-cols-2">
        <div className="skeleton h-[320px] w-full" />
        <div className="skeleton h-[320px] w-full" />
      </div>
    </div>
  );
}

function RiderHome() {
  const { riderName } = useSession();
  const [motorcycles, setMotorcycles] = useState<MotorcycleSummary[]>([]);
  const [bookings, setBookings] = useState<BookingApiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!riderName) return;
    setLoading(true);
    setError("");
    try {
      const [motoRes, bookingRes] = await Promise.all([
        fetch(`/api/motorcycles?rider=${encodeURIComponent(riderName)}`, { cache: "no-store" }),
        fetch(`/api/bookings?rider=${encodeURIComponent(riderName)}`, { cache: "no-store" }),
      ]);
      if (!motoRes.ok || !bookingRes.ok) throw new Error("request gagal");
      const motoData = (await motoRes.json()) as { motorcycles: MotorcycleSummary[] };
      const bookingData = (await bookingRes.json()) as { bookings: BookingApiItem[] };
      setMotorcycles(motoData.motorcycles);
      setBookings(bookingData.bookings);
    } catch {
      setError("Ringkasan garasi dan servis belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [riderName]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status !== "COMPLETED")
        .sort((a, b) => {
          const pa = ACTIVE_PRIORITY[a.status] ?? 9;
          const pb = ACTIVE_PRIORITY[b.status] ?? 9;
          if (pa !== pb) return pa - pb;
          return `${a.date}${a.timeSlot}`.localeCompare(`${b.date}${b.timeSlot}`);
        }),
    [bookings],
  );
  const completedBookings = useMemo(
    () => bookings.filter((b) => b.status === "COMPLETED").sort((a, b) => b.date.localeCompare(a.date)),
    [bookings],
  );
  const waitingApproval = activeBookings.filter((b) => b.status === "WAITING_APPROVAL").length;
  const firstName = riderName.split(" ")[0] || "Rider";
  const isNewUser = motorcycles.length === 0 && bookings.length === 0;

  if (loading) return <RiderSkeleton />;

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd flex flex-col gap-[var(--space-m)] py-[var(--space-xl)] md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Ruang rider</p>
            <h1 className="display-xl mt-[var(--space-s)]">
              Selamat datang, {firstName}
              <span className="text-accent-text">.</span>
            </h1>
            <p className="lead mt-[var(--space-s)] max-w-[48ch]">Ringkasan garasi dan servis Anda di seluruh dealer resmi.</p>
          </div>
          <div className="flex flex-col gap-[var(--space-xs)] sm:flex-row">
            <Link href="/booking" className="btn btn-primary">
              <CalendarCheck size={17} aria-hidden="true" />
              Booking servis
            </Link>
            <Link href="/garasi" className="btn btn-secondary">
              <Bike size={17} aria-hidden="true" />
              Kelola garasi
            </Link>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-xl)]">
        {error ? (
          <div role="alert" className="card flex flex-col items-start gap-[var(--space-s)] border-[color:var(--danger)] p-[var(--space-l)]">
            <div className="flex items-start gap-[var(--space-xs)]">
              <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-[length:var(--step-2)] font-bold uppercase">Gagal memuat data</h2>
                <p className="mt-1 text-ink-2">{error}</p>
              </div>
            </div>
            <button type="button" onClick={() => void load()} className="btn btn-secondary">
              <RefreshCw size={16} aria-hidden="true" /> Coba lagi
            </button>
          </div>
        ) : isNewUser ? (
          <div className="grid gap-[var(--space-l)] lg:grid-cols-12">
            <div className="card p-[var(--space-l)] lg:col-span-7">
              <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                <Bike size={24} />
              </span>
              <h2 className="display-md mt-[var(--space-m)]">Mulai dari motor Anda.</h2>
              <p className="lead mt-[var(--space-s)] max-w-[48ch]">
                Garasi Anda masih kosong. Daftarkan motor pertama dengan 17 karakter VIN—model dan tahun akan terisi otomatis.
                Setelah itu Anda bisa memilih dealer, melihat stok part, dan booking servis.
              </p>
              <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xs)] sm:flex-row">
                <Link href="/garasi" className="btn btn-primary btn-lg">
                  <Plus size={18} aria-hidden="true" />
                  Daftarkan motor pertama
                </Link>
                <Link href="/dealer" className="btn btn-secondary btn-lg">
                  <MapPin size={18} aria-hidden="true" />
                  Lihat dealer resmi
                </Link>
              </div>
            </div>
            <ol className="flex flex-col gap-[var(--space-s)] lg:col-span-5">
              {[
                { n: "01", icon: ScanLine, title: "Masukkan VIN", text: "17 karakter nomor rangka, tanpa spasi." },
                { n: "02", icon: CalendarCheck, title: "Pilih dealer & slot", text: "Lihat sisa bay dan cek ketersediaan part." },
                { n: "03", icon: Wrench, title: "Pantau work order", text: "Setujui estimasi dan ambil motor saat siap." },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.n} className="card flex items-start gap-[var(--space-s)] p-[var(--space-m)]">
                    <span className="font-display text-[length:var(--step-3)] font-black leading-none text-accent">{item.n}</span>
                    <div>
                      <p className="flex items-center gap-2 font-display text-[length:var(--step-2)] font-bold uppercase leading-none">
                        <Icon size={18} className="text-accent-text" aria-hidden="true" /> {item.title}
                      </p>
                      <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">{item.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <>
            {/* KPI strip */}
            <dl className="grid border-l border-t border-line sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Motor di garasi", value: motorcycles.length, sub: "unit terdaftar", icon: Bike, href: "/garasi" },
                { label: "Booking aktif", value: activeBookings.length, sub: "sedang diproses", icon: CalendarCheck, href: "/rider/booking" },
                { label: "Butuh persetujuan", value: waitingApproval, sub: "estimasi tambahan", icon: Clock, href: "/rider/booking" },
                { label: "Servis selesai", value: completedBookings.length, sub: "tercatat di VIN", icon: CheckCircle2, href: "/rider/booking?tab=riwayat" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="border-b border-r border-line bg-surface">
                    <Link href={item.href} className="flex h-full flex-col justify-between gap-[var(--space-m)] p-[var(--space-m)] transition-colors hover:bg-base">
                      <div className="flex items-start justify-between gap-[var(--space-s)]">
                        <dt className="text-[length:var(--step--1)] font-semibold uppercase tracking-[0.08em] text-ink-2">{item.label}</dt>
                        <Icon size={19} className="shrink-0 text-accent-text" aria-hidden="true" />
                      </div>
                      <dd>
                        <span className="font-display text-[length:var(--step-6)] font-extrabold leading-none">{item.value}</span>
                        <span className="ml-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-3">{item.sub}</span>
                      </dd>
                    </Link>
                  </div>
                );
              })}
            </dl>

            {/* Active bookings */}
            <section className="mt-[var(--space-2xl)]" aria-labelledby="aktif-heading">
              <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Live work order</p>
                  <h2 id="aktif-heading" className="display-lg mt-[var(--space-2xs)]">
                    Sedang berjalan
                  </h2>
                </div>
                <Link href="/rider/booking" className="link-arrow">
                  Semua booking <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>

              {activeBookings.length === 0 ? (
                <div className="card mt-[var(--space-m)] flex flex-col items-start gap-[var(--space-s)] p-[var(--space-l)] sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-[var(--space-s)]">
                    <CheckCircle2 size={26} className="mt-0.5 shrink-0 text-[color:var(--success)]" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Tidak ada servis aktif</h3>
                      <p className="mt-[var(--space-2xs)] max-w-[52ch] text-ink-2">
                        Semua servis Anda sudah selesai. Saatnya merencanakan perawatan berikutnya sebelum touring jauh.
                      </p>
                    </div>
                  </div>
                  <Link href="/booking" className="btn btn-primary shrink-0">
                    <Plus size={17} aria-hidden="true" /> Booking servis
                  </Link>
                </div>
              ) : (
                <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] md:grid-cols-2 xl:grid-cols-3">
                  {activeBookings.slice(0, 4).map((booking) => (
                    <BookingCard key={booking.id} booking={booking} />
                  ))}
                </div>
              )}
            </section>

            <div className="mt-[var(--space-2xl)] grid gap-[var(--space-xl)] lg:grid-cols-12">
              {/* Garage snapshot */}
              <section className="lg:col-span-7" aria-labelledby="garasi-singkat-heading">
                <div className="flex items-end justify-between gap-[var(--space-s)]">
                  <div>
                    <p className="eyebrow">Garasi digital</p>
                    <h2 id="garasi-singkat-heading" className="display-lg mt-[var(--space-2xs)]">
                      Motor Anda
                    </h2>
                  </div>
                  <Link href="/garasi" className="link-arrow">
                    Kelola <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                </div>
                <ul className="mt-[var(--space-m)] border-t border-line">
                  {motorcycles.slice(0, 4).map((moto) => (
                    <li key={moto.id} className="border-b border-line">
                      <div className="flex flex-col gap-[var(--space-s)] py-[var(--space-m)] sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-[var(--space-s)]">
                          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line bg-surface text-accent-text" aria-hidden="true">
                            <Bike size={21} />
                          </span>
                          <div>
                            <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                              {moto.model} <span className="font-semibold text-ink-3">{moto.year}</span>
                            </h3>
                            <p className="mt-[var(--space-2xs)] font-mono text-[length:var(--step--2)] uppercase tracking-[0.04em] text-ink-2">
                              {moto.vin}
                            </p>
                            <p className="mt-1 text-[length:var(--step--1)] text-ink-3">
                              {moto.plateNumber || "Tanpa nomor polisi"} · {formatNumber(moto.mileage)} km ·{" "}
                              <span className="font-semibold text-ink-2">{moto.sourceType}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-[var(--space-2xs)] pl-[calc(44px+var(--space-s))] sm:pl-0">
                          {moto.lastService ? (
                            <span className="text-[length:var(--step--1)] text-ink-3">
                              Servis terakhir {formatDateShort(moto.lastService.date)}
                            </span>
                          ) : (
                            <span className="text-[length:var(--step--1)] text-ink-3">Belum ada riwayat servis</span>
                          )}
                          <Link href={`/garasi/${moto.id}`} className="btn btn-ghost btn-sm">
                            Detail <ChevronRight size={15} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Recent history */}
              <section className="lg:col-span-5" aria-labelledby="riwayat-heading">
                <div className="flex items-end justify-between gap-[var(--space-s)]">
                  <div>
                    <p className="eyebrow">Arsip VIN</p>
                    <h2 id="riwayat-heading" className="display-lg mt-[var(--space-2xs)]">
                      Servis terakhir
                    </h2>
                  </div>
                  <Link href="/rider/booking?tab=riwayat" className="link-arrow">
                    Semua <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                </div>
                {completedBookings.length === 0 ? (
                  <div className="card mt-[var(--space-m)] p-[var(--space-m)]">
                    <p className="font-semibold text-ink">Belum ada servis yang selesai.</p>
                    <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                      Setelah servis pertama selesai, catatannya akan muncul di sini dan tersimpan pada riwayat VIN.
                    </p>
                  </div>
                ) : (
                  <ol className="card mt-[var(--space-m)]">
                    {completedBookings.slice(0, 4).map((booking, index) => (
                      <li key={booking.id} className={index === 0 ? "" : "border-t border-line"}>
                        <Link href={`/rider/booking/${booking.id}`} className="flex items-start gap-[var(--space-s)] p-[var(--space-m)] transition-colors hover:bg-base">
                          <div className="w-[52px] shrink-0 text-center">
                            <p className="font-display text-[length:var(--step-3)] font-extrabold leading-none text-accent-text">
                              {booking.date.slice(8, 10)}
                            </p>
                            <p className="mt-1 text-[length:var(--step--2)] font-semibold uppercase tracking-[0.08em] text-ink-3">
                              {formatDateShort(booking.date).split(" ").slice(1).join(" ")}
                            </p>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold leading-snug text-ink">{booking.service.name}</p>
                            <p className="mt-0.5 text-[length:var(--step--1)] text-ink-2">
                              {booking.dealer.shortName} · {booking.motorcycle.model}
                            </p>
                            <p className="mt-1 font-mono text-[length:var(--step--2)] text-ink-3">{booking.code}</p>
                          </div>
                          <ChevronRight size={18} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function RiderHomePage() {
  return (
    <RoleGate role="rider">
      <RiderHome />
    </RoleGate>
  );
}
