"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock,
  Gauge,
  Inbox,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession, useToast } from "@/components/providers";
import { formatDateLong, formatDateShort, formatNumber, formatRupiah, getServiceEndTime, SHOP_INFO, STATUS_LABELS, STATUS_ORDER } from "@/lib/constants";
import { getTimeZoneLabel } from "@/lib/constants";
import type { AdminAvailabilityResponse, AdminDashboardData } from "@/lib/types";

function DashboardSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat dashboard dealer">
      <div className="skeleton h-4 w-32" />
      <div className="skeleton mt-[var(--space-s)] h-10 w-[52%] max-w-[520px]" />
      <div className="mt-[var(--space-l)] grid gap-[var(--space-m)] sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((n) => <div key={n} className="skeleton h-[156px] w-full" />)}
      </div>
      <div className="mt-[var(--space-l)] grid gap-[var(--space-m)] lg:grid-cols-12">
        <div className="skeleton h-[360px] w-full lg:col-span-8" />
        <div className="skeleton h-[360px] w-full lg:col-span-4" />
      </div>
    </div>
  );
}

function AdminOverview() {
  const { dealerId } = useSession();
  const { toast } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [slotRange, setSlotRange] = useState<AdminAvailabilityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const headers = useMemo(() => ({ "x-admin-pin": SHOP_INFO.adminPinDemo, "x-dealer-id": dealerId ?? "" }), [dealerId]);

  const load = useCallback(
    async (silent = false) => {
      if (!dealerId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");
      setAuthError(false);
      try {
        const [res, rangeRes] = await Promise.all([
          fetch(`/api/admin/dashboard?dealerId=${encodeURIComponent(dealerId)}`, { headers, cache: "no-store" }),
          fetch(`/api/admin/availability?dealerId=${encodeURIComponent(dealerId)}&days=7`, { headers, cache: "no-store" }),
        ]);
        if (res.status === 401 || res.status === 403) {
          setAuthError(true);
          return;
        }
        if (!res.ok) throw new Error("gagal");
        setData((await res.json()) as AdminDashboardData);
        setSlotRange(rangeRes.ok ? ((await rangeRes.json()) as AdminAvailabilityResponse) : null);
      } catch {
        if (silent) toast("Data dashboard gagal diperbarui. Data yang tampil mungkin belum terkini.", "error");
        else setError("Data dashboard belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dealerId, headers, toast],
  );

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const priorityBookings = useMemo(() => {
    if (!data) return [];
    const today = data.today;
    return data.bookings
      .filter((b) => b.status === "PENDING" || b.status === "IN_PROGRESS" || (b.status === "CONFIRMED" && b.date <= today))
      .sort((a, b) => {
        const order: Record<string, number> = { PENDING: 0, CONFIRMED: 1, IN_PROGRESS: 2 };
        const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
        if (diff !== 0) return diff;
        return `${a.date}${a.timeSlot}`.localeCompare(`${b.date}${b.timeSlot}`);
      });
  }, [data]);

  if (loading) return <DashboardSkeleton />;

  if (authError) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center" role="alert">
          <ShieldCheck size={30} className="mx-auto text-accent-text" aria-hidden="true" />
          <h1 className="display-md mt-[var(--space-m)]">Sesi admin perlu diperbarui</h1>
          <p className="lead mt-[var(--space-s)]">PIN admin atau sesi dealer tidak lagi valid. Silakan masuk ulang sebagai Admin Dealer.</p>
          <Link href="/masuk?peran=admin" className="btn btn-primary mt-[var(--space-m)]">Masuk ulang sebagai admin</Link>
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
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Dashboard gagal dimuat</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <div className="mt-[var(--space-m)] flex flex-wrap gap-[var(--space-xs)]">
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary"><RefreshCw size={16} aria-hidden="true" /> Coba lagi</button>
            <Link href="/masuk?peran=admin" className="btn btn-secondary">Ganti dealer / masuk ulang</Link>
          </div>
        </div>
      </div>
    );
  }

  const { kpis, dealer, bookings, today } = data;
  const slotPct = kpis.slotCapacity > 0 ? Math.round((kpis.usedSlotsNow / kpis.slotCapacity) * 100) : 0;
  const statusCounts = STATUS_ORDER.map((status) => ({ status, count: bookings.filter((b) => b.status === status).length }));
  const maxCount = Math.max(1, ...statusCounts.map((s) => s.count));

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <div className="flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                <p className="eyebrow">Dashboard dealer</p>
                <span className="tag border-accent text-accent-text">Admin · {dealer.shortName}</span>
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">{dealer.name}</h1>
              <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                <span className="inline-flex items-center gap-1.5"><CalendarDays size={16} className="text-ink-3" aria-hidden="true" /> {formatDateLong(today)} · {getTimeZoneLabel(dealer.timezone)}</span>
                <span className="inline-flex items-center gap-1.5"><Wrench size={16} className="text-ink-3" aria-hidden="true" /> {dealer.hoursSummary}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
              <button type="button" onClick={() => void load(true)} className="btn btn-secondary btn-sm" disabled={refreshing} aria-busy={refreshing}>
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> {refreshing ? "Memperbarui…" : "Muat ulang data"}
              </button>
              <Link href="/admin/antrean" className="btn btn-primary btn-sm"><ClipboardList size={15} aria-hidden="true" /> Buka antrean</Link>
            </div>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <section aria-labelledby="kpi-heading">
          <h2 id="kpi-heading" className="sr-only">Ringkasan KPI dealer</h2>
          <dl className="grid gap-[var(--space-m)] sm:grid-cols-2 xl:grid-cols-4">
            <div className="card relative overflow-hidden p-[var(--space-m)]">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Total booking masuk</dt>
                <Inbox size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-7)] font-extrabold leading-[0.85]">{kpis.totalBookings}</dd>
              <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
                <strong className="font-semibold text-ink">{kpis.monthBookings}</strong> bulan ini · <strong className="font-semibold text-ink">{kpis.todayBookings}</strong> jadwal hari ini
              </dd>
            </div>

            <div className="card relative overflow-hidden p-[var(--space-m)]">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Slot gelombang saat ini</dt>
                <Gauge size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dd className="mt-[var(--space-s)] flex items-baseline gap-1 font-display font-extrabold leading-[0.85]">
                <span className="text-[length:var(--step-7)]">{kpis.usedSlotsNow}</span>
                <span className="text-[length:var(--step-4)] text-ink-3">/ {kpis.slotCapacity}</span>
              </dd>
              <dd className="mt-[var(--space-s)]">
                <div className="progress-track" role="progressbar" aria-label="Pemakaian slot gelombang saat ini" aria-valuemin={0} aria-valuemax={kpis.slotCapacity} aria-valuenow={kpis.usedSlotsNow}>
                  <div className="progress-fill" style={{ width: `${slotPct}%` }} />
                </div>
                <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                  {kpis.currentWave ? <><strong className="font-semibold text-ink">Gelombang {kpis.currentWave}</strong> · {kpis.remainingSlotsNow} slot kosong</> : "Di luar gelombang servis"}
                  {" · "}<strong className="font-semibold text-ink">{kpis.remainingSlotsToday}</strong> dari {kpis.totalSlotsToday} slot tersisa hari ini
                </p>
              </dd>
            </div>

            <div className="card relative overflow-hidden p-[var(--space-m)]">
              <div className={`absolute inset-x-0 top-0 h-[3px] ${kpis.pendingConfirmation > 0 ? "bg-accent" : "bg-[color:var(--success)]"}`} aria-hidden="true" />
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Perlu konfirmasi dealer</dt>
                <Clock size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-7)] font-extrabold leading-[0.85]">{kpis.pendingConfirmation}</dd>
              <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
                <strong className="font-semibold text-ink">{kpis.pendingToday}</strong> jadwal hari ini menunggu keputusan: konfirmasi, pending, atau batalkan.
              </dd>
            </div>

            <div className="card relative overflow-hidden p-[var(--space-m)]">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-accent" aria-hidden="true" />
              <div className="flex items-start justify-between gap-[var(--space-s)]">
                <dt className="text-[length:var(--step--1)] font-bold uppercase tracking-[0.08em] text-ink-2">Sedang dikerjakan</dt>
                <Wrench size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
              </div>
              <dd className="mt-[var(--space-s)] font-display text-[length:var(--step-7)] font-extrabold leading-[0.85]">{kpis.inProgress}</dd>
              <dd className="mt-[var(--space-s)] text-[length:var(--step--1)] text-ink-2">
                <strong className="font-semibold text-ink">{kpis.completed}</strong> selesai · <strong className="font-semibold text-ink">{kpis.cancelled}</strong> dibatalkan
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-[var(--space-xl)]" aria-labelledby="slot-range-heading">
          <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
            <div>
              <p className="eyebrow">Ketersediaan slot</p>
              <h2 id="slot-range-heading" className="display-lg mt-[var(--space-2xs)]">7 hari ke depan</h2>
              <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                Gelombang jam mulai 09:00, 11:00, 13:00, 15:00, dan 17:00 (sesuai jam buka dealer). Booking aktif (Pending, Terkonfirmasi, Sedang dikerjakan) memakai kuota gelombangnya masing-masing. Angka menunjukkan slot terpakai / kuota.
              </p>
            </div>
            <p className="text-[length:var(--step--1)] text-ink-3">Kuota per gelombang: <strong className="font-semibold text-ink">{dealer.slotCapacity} slot</strong></p>
          </div>
          {!slotRange ? (
            <div className="mt-[var(--space-m)] grid gap-[var(--space-s)] sm:grid-cols-2 xl:grid-cols-7">
              {[0, 1, 2, 3, 4, 5, 6].map((n) => <div key={n} className="skeleton h-[168px] w-full" />)}
            </div>
          ) : (
            <ul className="mt-[var(--space-m)] grid gap-[var(--space-s)] sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {slotRange.dates.map((day, index) => {
                const fullDay = !day.isClosed && day.slots.length > 0 && day.slots.every((slot) => !slot.available);
                return (
                  <li key={day.date} className="card flex flex-col p-[var(--space-s)]">
                    <p className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">
                      {formatDateShort(day.date)}{index === 0 ? " · Hari ini" : ""}
                    </p>
                    {day.isClosed ? (
                      <p className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none text-ink-3">Tutup</p>
                    ) : (
                      <>
                        <p className="mt-[var(--space-xs)] flex items-baseline gap-1 font-display font-extrabold leading-none">
                          <span className={`text-[length:var(--step-5)] ${day.remainingSlots === 0 ? "text-[color:var(--danger-text)]" : "text-accent-text"}`}>{day.remainingSlots}</span>
                          <span className="text-[length:var(--step--1)] font-semibold text-ink-3">/ {day.totalSlots} slot sisa</span>
                        </p>
                        <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] leading-snug text-ink-2">
                          {day.activeBookings} booking aktif · {day.totalWaves} gelombang
                        </p>
                        <p className="mt-0.5 text-[length:var(--step--2)] leading-snug text-ink-3">
                          {day.pendingBookings} pending · {day.confirmedBookings} terkonfirmasi · {day.inProgressBookings} dikerjakan
                        </p>
                        {fullDay && <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.06em] text-[color:var(--danger-text)]">Semua gelombang penuh</p>}
                        <div className="mt-auto flex flex-wrap gap-1 border-t border-line pt-[var(--space-xs)]">
                          {day.slots.map((slot) => (
                            <span
                              key={slot.time}
                              className={`px-1.5 py-0.5 font-mono text-[10px] leading-none ${!slot.available ? "bg-[color:var(--danger-bg)] text-[color:var(--danger-text)]" : "bg-base text-ink-2"}`}
                              title={`Gelombang ${slot.time}: ${slot.booked}/${day.slotCapacity} slot terpakai`}
                            >
                              {slot.time.slice(0, 2)} {slot.booked}/{day.slotCapacity}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="mt-[var(--space-xl)] grid gap-[var(--space-l)] lg:grid-cols-12">
          <section className="lg:col-span-8" aria-labelledby="prioritas-heading">
            <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
              <div>
                <p className="eyebrow">Antrean prioritas</p>
                <h2 id="prioritas-heading" className="display-lg mt-[var(--space-2xs)]">Perlu tindakan</h2>
                <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">{priorityBookings.length} booking menunggu konfirmasi, mulai dikerjakan, atau ditandai selesai.</p>
              </div>
              <Link href="/admin/antrean" className="link-arrow">Semua antrean <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>

            {priorityBookings.length === 0 ? (
              <div className="card mt-[var(--space-m)] flex flex-col items-start gap-[var(--space-s)] p-[var(--space-l)] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-[var(--space-s)]">
                  <ClipboardList size={24} className="mt-0.5 shrink-0 text-[color:var(--success)]" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-[length:var(--step-2)] font-bold uppercase">Antrean terkendali</h3>
                    <p className="mt-[var(--space-2xs)] max-w-[52ch] text-ink-2">Tidak ada booking yang menunggu konfirmasi atau tindakan saat ini.</p>
                  </div>
                </div>
                <Link href="/admin/antrean" className="btn btn-secondary btn-sm shrink-0">Lihat semua booking</Link>
              </div>
            ) : (
              <ul className="card mt-[var(--space-m)] overflow-hidden">
                {priorityBookings.slice(0, 8).map((booking, index) => (
                  <li key={booking.id} className={index > 0 ? "border-t border-line" : ""}>
                    <div className="flex flex-col gap-[var(--space-s)] p-[var(--space-m)] transition-colors hover:bg-base sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-[var(--space-s)]">
                        <span className="mt-0.5 inline-flex w-[74px] shrink-0 flex-col">
                          <span className="font-mono text-[length:var(--step--1)] font-semibold text-ink">{booking.code}</span>
                          <span className="mt-0.5 text-[length:var(--step--2)] text-ink-3">{booking.timeSlot}–{getServiceEndTime(booking.timeSlot, booking.durationMinutes)}</span>
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-[var(--space-2xs)]">
                            <p className="font-semibold leading-snug text-ink">{booking.riderName} <span className="font-normal text-ink-3">·</span> {booking.motorcycle.model}</p>
                            <StatusBadge status={booking.status} />
                          </div>
                          <p className="mt-1 text-[length:var(--step--1)] text-ink-2">{booking.service.name} · {formatDateShort(booking.date)} · {formatRupiah(booking.estimatedTotal)}</p>
                          {booking.status === "PENDING" && booking.statusReason && <p className="mt-1 line-clamp-2 text-[length:var(--step--2)] leading-snug text-ink-3">{booking.statusReason}</p>}
                          {booking.status === "CONFIRMED" && (
                            <p className="mt-1 text-[length:var(--step--2)] leading-snug text-ink-3">
                              {booking.date < today ? `Dijadwalkan ${formatDateShort(booking.date)} — konfirmasi kedatangan lalu mulai kerjakan.` : "Rider dijadwalkan datang pada jadwal ini."}
                            </p>
                          )}
                        </div>
                      </div>
                      <Link href={`/admin/order/${booking.id}`} className="btn btn-primary btn-sm shrink-0 self-start sm:self-auto">
                        {booking.status === "PENDING" ? "Tindak lanjuti" : booking.status === "CONFIRMED" ? "Mulai kerjakan" : "Selesaikan"} <ChevronRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="flex flex-col gap-[var(--space-m)] lg:col-span-4">
            <section className="card p-[var(--space-m)]" aria-labelledby="distribusi-heading">
              <h2 id="distribusi-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Distribusi status</h2>
              <p className="mt-1 text-[length:var(--step--1)] text-ink-3">Seluruh {bookings.length} booking di dealer ini.</p>
              <ul className="mt-[var(--space-m)] flex flex-col gap-[var(--space-s)]">
                {statusCounts.map(({ status, count }) => (
                  <li key={status} className="grid grid-cols-[1fr_auto] items-center gap-x-[var(--space-s)] gap-y-1">
                    <span className="text-[length:var(--step--1)] text-ink-2">{STATUS_LABELS[status]}</span>
                    <span className="font-mono text-[length:var(--step--1)] font-semibold text-ink">{count}</span>
                    <div className="col-span-2 h-[5px] w-full bg-surface-2" aria-hidden="true">
                      <div className={`h-full ${count === 0 ? "" : status === "CANCELLED" ? "bg-[color:var(--danger)]" : status === "COMPLETED" ? "bg-[color:var(--success)]" : "bg-accent"}`} style={{ width: `${(count / maxCount) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card p-[var(--space-m)]" aria-labelledby="akses-heading">
              <h2 id="akses-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Akses cepat</h2>
              <ul className="mt-[var(--space-s)] flex flex-col">
                {[
                  { href: "/admin/antrean", icon: ClipboardList, title: "Antrean booking", text: `${bookings.length} booking tercatat` },
                  { href: "/admin/antrean?status=PENDING", icon: Clock, title: "Menunggu konfirmasi", text: `${kpis.pendingConfirmation} booking perlu keputusan dealer` },
                  { href: "/admin/antrean?status=IN_PROGRESS", icon: Wrench, title: "Sedang dikerjakan", text: `${kpis.inProgress} booking sedang dikerjakan` },
                  { href: `/dealer?dealer=${dealer.id}`, icon: MapPin, title: "Peta dealer", text: "Lihat profil & sisa slot" },
                ].map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href} className={index > 0 ? "border-t border-line" : ""}>
                      <Link href={item.href} className="flex min-h-[56px] items-center gap-[var(--space-s)] py-[var(--space-xs)] transition-colors hover:text-accent-text">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-line bg-base text-accent-text" aria-hidden="true"><Icon size={17} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[length:var(--step--1)] font-semibold text-ink">{item.title}</span>
                          <span className="block text-[length:var(--step--2)] text-ink-3">{item.text}</span>
                        </span>
                        <ChevronRight size={17} className="shrink-0 text-ink-3" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="card p-[var(--space-m)]" aria-labelledby="info-dealer-heading">
              <h2 id="info-dealer-heading" className="font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">Informasi dealer</h2>
              <dl className="mt-[var(--space-s)] flex flex-col gap-[var(--space-xs)] text-[length:var(--step--1)]">
                <div className="flex items-start gap-[var(--space-2xs)]"><MapPin size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="sr-only">Alamat</dt><dd className="text-ink-2">{dealer.address}</dd></div></div>
                <div className="flex items-start gap-[var(--space-2xs)]"><Phone size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="sr-only">Telepon</dt><dd><a href={`tel:${dealer.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-ink underline decoration-line underline-offset-4 hover:text-accent-text">{dealer.phone}</a></dd></div></div>
                <div className="flex items-start gap-[var(--space-2xs)]"><Wrench size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" /><div><dt className="sr-only">Jam operasional</dt><dd className="text-ink-2">{dealer.hoursSummary}</dd></div></div>
              </dl>
            </section>
          </aside>
        </div>

        <p className="mt-[var(--space-xl)] flex items-start gap-[var(--space-2xs)] border-t border-line pt-[var(--space-m)] text-[length:var(--step--1)] leading-relaxed text-ink-3">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Portal admin prototipe: akses per dealer menggunakan PIN demo {SHOP_INFO.adminPinDemo}. Booking baru berstatus Pending sampai
          admin memilih konfirmasi, tetap pending, atau batalkan. Status Sedang dikerjakan dan Selesai diperbarui saat rider tiba dan
          saat pengerjaan berakhir.
        </p>
      </div>
    </div>
  );
}

export function AdminClient() {
  return (
    <RoleGate role="admin">
      <AdminOverview />
    </RoleGate>
  );
}
