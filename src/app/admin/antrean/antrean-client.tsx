"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CalendarDays, RefreshCw, ShieldCheck } from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { AdminQueue } from "@/components/admin-queue";
import { AdminScanQr } from "../scan-qr";
import { useSession, useToast } from "@/components/providers";
import { formatDateLong, SHOP_INFO } from "@/lib/constants";
import type { AdminDashboardData } from "@/lib/types";

function QueueSkeleton() {
  return (
    <div className="container-hd py-[var(--space-l)]" role="status" aria-label="Memuat antrean booking">
      <div className="skeleton h-4 w-28" />
      <div className="skeleton mt-[var(--space-s)] h-10 w-[42%] max-w-[420px]" />
      <div className="mt-[var(--space-l)] grid gap-[var(--space-m)] sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="skeleton h-[92px] w-full" />
        ))}
      </div>
      <div className="skeleton mt-[var(--space-l)] h-[480px] w-full" />
    </div>
  );
}

function QueueContent() {
  const { dealerId } = useSession();
  const { toast } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const headers = useMemo(
    () => ({ "x-admin-pin": SHOP_INFO.adminPinDemo, "x-dealer-id": dealerId ?? "" }),
    [dealerId],
  );

  const load = useCallback(
    async (silent = false) => {
      if (!dealerId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");
      setAuthError(false);
      try {
        const res = await fetch(`/api/admin/dashboard?dealerId=${encodeURIComponent(dealerId)}`, { headers, cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          setAuthError(true);
          return;
        }
        if (!res.ok) throw new Error("gagal");
        setData((await res.json()) as AdminDashboardData);
      } catch {
        if (silent) toast("Antrean gagal diperbarui. Data yang tampil mungkin belum terkini.", "error");
        else setError("Antrean booking belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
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

  if (loading) return <QueueSkeleton />;

  if (authError) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center" role="alert">
          <ShieldCheck size={30} className="mx-auto text-accent-text" aria-hidden="true" />
          <h1 className="display-md mt-[var(--space-m)]">Sesi admin perlu diperbarui</h1>
          <p className="lead mt-[var(--space-s)]">Silakan masuk ulang sebagai Admin Dealer untuk membuka antrean.</p>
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
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Antrean gagal dimuat</h1>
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

  const { bookings, kpis, dealer } = data;
  const needAction = bookings.filter((b) => b.status === "IN_PROGRESS" || (b.status === "CONFIRMED" && b.date <= data.today)).length;
  const inProgress = bookings.filter((b) => b.status === "IN_PROGRESS").length;
  const completed = bookings.filter((b) => b.status === "COMPLETED").length;
  const cancelled = bookings.filter((b) => b.status === "CANCELLED").length;

  const stats = [
    { label: "Total booking", value: bookings.length, hint: `${kpis.todayBookings} jadwal hari ini` },
    { label: "Perlu tindakan", value: needAction, hint: "Mulai kerjakan via QR atau selesaikan", highlight: needAction > 0 },
    { label: "Sedang dikerjakan", value: inProgress, hint: `${kpis.usedSlotsNow}/${kpis.slotCapacity} slot terpakai saat ini` },
    { label: "Selesai", value: completed, hint: `${cancelled} booking dibatalkan` },
  ];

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
                <p className="eyebrow">Dashboard operasional</p>
                <span className="tag border-accent text-accent-text">{dealer.shortName}</span>
              </div>
              <h1 className="display-xl mt-[var(--space-s)]">Antrean booking</h1>
              <p className="mt-[var(--space-s)] flex flex-wrap items-center gap-x-[var(--space-s)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={16} className="text-ink-3" aria-hidden="true" /> {formatDateLong(data.today)}
                </span>
                <span>Filter status dan pencarian tersimpan di tautan halaman.</span>
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-[var(--space-2xs)] self-start lg:self-auto">
              <AdminScanQr dealerId={dealer.id} />
              <button type="button" onClick={() => void load(true)} className="btn btn-secondary btn-sm" disabled={refreshing} aria-busy={refreshing}>
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden="true" /> {refreshing ? "Memperbarui…" : "Muat ulang antrean"}
              </button>
            </div>
          </div>

          <dl className="mt-[var(--space-l)] grid gap-px border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((item) => (
              <div key={item.label} className="bg-surface px-[var(--space-m)] py-[var(--space-s)]">
                <dt className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-3">{item.label}</dt>
                <dd className={`mt-1 font-display text-[length:var(--step-5)] font-extrabold leading-none ${item.highlight ? "text-accent-text" : "text-ink"}`}>
                  {item.value}
                </dd>
                <dd className="mt-1 text-[length:var(--step--2)] text-ink-3">{item.hint}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="container-hd py-[var(--space-l)]">
        <AdminQueue bookings={bookings} dealerId={dealer.id} dealerName={dealer.shortName} timeZone={dealer.timezone} />
      </div>
    </div>
  );
}

export function AdminQueueClient() {
  return (
    <RoleGate role="admin">
      <QueueContent />
    </RoleGate>
  );
}
