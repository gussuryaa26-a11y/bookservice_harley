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
import { formatDateShort, formatNumber, isBookingActive } from "@/lib/constants";
import type { BookingApiItem, MotorcycleSummary } from "@/lib/types";

const ACTIVE_PRIORITY: Record<string, number> = {
  WAITING_APPROVAL: 0,
  PENDING: 1,
  READY_FOR_PICKUP: 2,
  IN_PROGRESS: 3,
  CONFIRMED: 4,
  CHECKED_IN: 5,
  DIAGNOSING: 6,
  QC: 7,
};

function RiderSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" aria-label="Memuat ringkasan rider" role="status">
      <div className="skeleton h-4 w-28" />
      <div className="skeleton mt-[var(--space-s)] h-10 w-[60%] max-w-[480px]" />
      <div className="mt-[var(--space-l)] grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="bg-surface p-[var(--space-m)]">
            <div className="skeleton h-10 w-16" />
            <div className="skeleton mt-[var(--space-xs)] h-4 w-28" />
          </div>
        ))}
      </div>
      <div className="mt-[var(--space-l)] grid gap-[var(--space-m)] md:grid-cols-2">
        <div className="skeleton h-[300px] w-full" />
        <div className="skeleton h-[300px] w-full" />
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
    setLoading(true);
    setError("");
    try {
      const [motoRes, bookingRes] = await Promise.all([
        fetch("/api/motorcycles", { cache: "no-store" }),
        fetch("/api/bookings", { cache: "no-store" }),
      ]);
      if (!motoRes.ok || !bookingRes.ok) throw new Error("request gagal");
      const motoData = (await motoRes.json()) as { motorcycles: MotorcycleSummary[] };
      const bookingData = (await bookingRes.json()) as { bookings: BookingApiItem[] };
      setMotorcycles(motoData.motorcycles);
      setBookings(bookingData.bookings);
    } catch {
      setError("Ringkasan garasi dan booking belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeBookings = useMemo(
    () =>
      bookings
        .filter((b) => isBookingActive(b.status))
        .sort((a, b) => {
          const pa = ACTIVE_PRIORITY[a.status] ?? 9;
          const pb = ACTIVE_PRIORITY[b.status] ?? 9;
          if (pa !== pb) return pa - pb;
          return `${a.date}${a.timeSlot}`.localeCompare(`${b.date}${b.timeSlot}`);
        }),
    [bookings],
  );
  const pendingCount = bookings.filter((b) => b.status === "PENDING").length;
  const waitingApproval = bookings.filter((b) => b.status === "WAITING_APPROVAL").length;
  const lastName = riderName.split(" ")[0] || "Rider";
  const isNewUser = motorcycles.length === 0 && bookings.length === 0;

  if (loading) return <RiderSkeleton />;

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd flex flex-col gap-[var(--space-m)] py-[var(--space-l)] md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Ruang rider</p>
            <h1 className="display-xl mt-[var(--space-s)]">
              Selamat datang, {lastName}
              <span className="text-accent-text">.</span>
            </h1>
            <p className="lead mt-[var(--space-s)] max-w-[52ch]">Ringkasan garasi dan booking servis Anda di dealer resmi.</p>
          </div>
          <div className="flex flex-col gap-[var(--space-xs)] sm:flex-row">
            <Link href="/booking" className="btn btn-primary">
              <CalendarCheck size={17} aria-hidden="true" /> Booking servis
            </Link>
            <Link href="/garasi" className="btn btn-secondary">
              <Bike size={17} aria-hidden="true" /> Kelola garasi
            </Link>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        {error ? (
          <div role="alert" className="card flex flex-col items-start gap-[var(--space-s)] border-[color:var(--danger)] p-[var(--space-l)]">
            <div className="flex items-start gap-[var(--space-xs)]">
              <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-[length:var(--step-2)] font-bold uppercase">Gagal memuat data</h2>
                <p className="mt-1 text-ink-2">{error}</p>
              </div>
            </div>
            <button type="button" onClick={() => void load()} className="btn btn-secondary"><RefreshCw size={16} aria-hidden="true" /> Coba lagi</button>
          </div>
        ) : isNewUser ? (
          <div className="card p-[var(--space-l)]">
            <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true"><Bike size={24} /></span>
            <h2 className="display-md mt-[var(--space-m)]">Mulai dari motor Anda.</h2>
            <p className="lead mt-[var(--space-s)] max-w-[48ch]">
              Garasi Anda masih kosong. Daftarkan motor pertama dengan 17 karakter VIN, lalu buat booking servis di dealer resmi.
            </p>
            <div className="mt-[var(--space-l)] flex flex-col gap-[var(--space-xs)] sm:flex-row">
              <Link href="/garasi" className="btn btn-primary btn-lg"><Plus size={18} aria-hidden="true" /> Daftarkan motor pertama</Link>
              <Link href="/dealer" className="btn btn-secondary btn-lg"><MapPin size={18} aria-hidden="true" /> Lihat peta dealer</Link>
            </div>
          </div>
        ) : (
          <>
            <dl className="grid border-l border-t border-line sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Motor di garasi", value: motorcycles.length, sub: "unit terdaftar", icon: Bike, href: "/garasi" },
                { label: "Booking aktif", value: activeBookings.length, sub: "sedang berjalan", icon: CalendarCheck, href: "/rider/booking" },
                { label: "Menunggu konfirmasi", value: pendingCount, sub: "keputusan dealer", icon: Clock, href: "/rider/booking" },
                { label: "Butuh persetujuan", value: waitingApproval, sub: "estimasi tambahan", icon: Wrench, href: "/rider/booking" },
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

            <section className="mt-[var(--space-xl)]" aria-labelledby="aktif-heading">
              <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
                <div>
                  <p className="eyebrow">Booking servis</p>
                  <h2 id="aktif-heading" className="display-lg mt-[var(--space-2xs)]">Sedang berjalan</h2>
                </div>
                <Link href="/rider/booking" className="link-arrow">Semua booking <ArrowRight size={17} aria-hidden="true" /></Link>
              </div>

              {activeBookings.length === 0 ? (
                <div className="card mt-[var(--space-m)] flex flex-col items-start gap-[var(--space-s)] p-[var(--space-l)] sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-[var(--space-s)]">
                    <CheckCircle2 size={26} className="mt-0.5 shrink-0 text-[color:var(--success)]" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Tidak ada booking aktif</h3>
                      <p className="mt-[var(--space-2xs)] max-w-[52ch] text-ink-2">Semua booking Anda sudah selesai atau dibatalkan. Buat booking baru saat motor perlu diservis.</p>
                    </div>
                  </div>
                  <Link href="/booking" className="btn btn-primary shrink-0"><Plus size={17} aria-hidden="true" /> Booking servis</Link>
                </div>
              ) : (
                <div className="mt-[var(--space-m)] grid gap-[var(--space-m)] md:grid-cols-2 xl:grid-cols-3">
                  {activeBookings.slice(0, 6).map((booking) => (
                    <BookingCard key={booking.id} booking={booking} />
                  ))}
                </div>
              )}
            </section>

            <div className="mt-[var(--space-xl)] grid gap-[var(--space-l)] lg:grid-cols-12">
              <section className="lg:col-span-8" aria-labelledby="garasi-singkat-heading">
                <div className="flex items-end justify-between gap-[var(--space-s)]">
                  <div>
                    <p className="eyebrow">Garasi digital</p>
                    <h2 id="garasi-singkat-heading" className="display-lg mt-[var(--space-2xs)]">Motor Anda</h2>
                  </div>
                  <Link href="/garasi" className="link-arrow">Kelola <ArrowRight size={17} aria-hidden="true" /></Link>
                </div>
                <ul className="mt-[var(--space-m)] border-t border-line">
                  {motorcycles.map((moto) => (
                    <li key={moto.id} className="border-b border-line">
                      <div className="flex flex-col gap-[var(--space-s)] py-[var(--space-m)] sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-[var(--space-s)]">
                          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-line bg-surface text-accent-text" aria-hidden="true"><Bike size={21} /></span>
                          <div>
                            <h3 className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                              {moto.model} <span className="font-semibold text-ink-3">{moto.year}</span>
                            </h3>
                            <p className="mt-[var(--space-2xs)] font-mono text-[length:var(--step--2)] uppercase tracking-[0.04em] text-ink-2">{moto.vin}</p>
                            <p className="mt-1 text-[length:var(--step--1)] text-ink-3">
                              {moto.plateNumber || "Tanpa nomor polisi"} · {formatNumber(moto.mileage)} km · <span className="font-semibold text-ink-2">{moto.sourceType}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-[var(--space-2xs)] pl-[calc(44px+var(--space-s))] sm:pl-0">
                          {moto.nextBooking ? (
                            <Link href={`/rider/booking/${moto.nextBooking.id}`} className="inline-flex items-center gap-1.5 text-[length:var(--step--1)] font-semibold text-accent-text hover:text-ink">
                              {moto.nextBooking.serviceName} · {formatDateShort(moto.nextBooking.date)} <ChevronRight size={15} aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="text-[length:var(--step--1)] text-ink-3">Tidak ada booking aktif</span>
                          )}
                          <Link href={`/booking?motor=${moto.id}`} className="btn btn-secondary btn-sm">Booking servis</Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <aside className="lg:col-span-4">
                <div className="card overflow-hidden">
                  <div className="h-[3px] bg-accent" aria-hidden="true" />
                  <div className="p-[var(--space-m)]">
                    <p className="eyebrow eyebrow-plain">Alur booking</p>
                    <h2 className="mt-[var(--space-2xs)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Dari kirim sampai selesai</h2>
                    <ol className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)]">
                      {[
                        { icon: ScanLine, title: "Kirim booking", text: "Pilih motor, dealer, layanan, dan slot. Status awal Pending." },
                        { icon: Clock, title: "Keputusan dealer", text: "Admin memilih konfirmasi, tetap pending, atau batalkan sesuai ketersediaan suku cadang." },
                        { icon: Wrench, title: "Datang & pantau", text: "Setelah terkonfirmasi, ikuti progres pengerjaan dan setujui biaya tambahan bila ada." },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <li key={item.title} className="flex items-start gap-[var(--space-s)]">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-line bg-base text-accent-text" aria-hidden="true"><Icon size={17} /></span>
                            <div>
                              <p className="font-semibold leading-tight text-ink">{item.title}</p>
                              <p className="mt-0.5 text-[length:var(--step--1)] leading-snug text-ink-2">{item.text}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                </div>
              </aside>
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
