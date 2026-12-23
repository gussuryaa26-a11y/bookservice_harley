"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, ArrowUpRight, Inbox, Search, X } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import {
  formatDateShort,
  formatDateTime,
  formatRupiah,
  STATUS_HINTS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@/lib/constants";
import type { BookingApiItem } from "@/lib/types";

const SORT_PRIORITY: Record<string, number> = {
  WAITING_APPROVAL: 0,
  PENDING_STOCK_CHECK: 1,
  READY_FOR_PICKUP: 2,
  IN_PROGRESS: 3,
  DIAGNOSING: 4,
  CHECKED_IN: 5,
  CONFIRMED: 6,
  WAITING_PARTS: 7,
  QC: 8,
  COMPLETED: 9,
};

export function pendingEstimateTotal(booking: BookingApiItem): number {
  if (booking.workOrder?.additionalEstimateStatus !== "PENDING") return 0;
  return booking.workOrder.estimateItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
}

export function agingDays(booking: BookingApiItem): number {
  const since = booking.workOrder?.waitingPartsAt ?? booking.updatedAt;
  return Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 86400000));
}

export function stockNote(booking: BookingApiItem): string {
  if (booking.status !== "PENDING_STOCK_CHECK") return "";
  if (booking.partsStatus === "backorder") return `Inden ± ${booking.leadTimeDays ?? 14} hari`;
  return `Transfer ± ${booking.leadTimeDays ?? 2} hari`;
}

/**
 * Tabel antrean work order dengan filter status + pencarian yang tersinkron ke URL.
 * Dipakai oleh halaman Antrean Work Order dan dapat digunakan ulang di dashboard lain.
 */
export function AdminQueue({
  bookings,
  dealerId,
  dealerName,
}: {
  bookings: BookingApiItem[];
  dealerId: string;
  dealerName: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const statusParam = searchParams.get("status") ?? "";
  const qParam = searchParams.get("q") ?? "";
  const activeStatus = STATUS_ORDER.includes(statusParam as (typeof STATUS_ORDER)[number]) ? statusParam : "";
  const [searchInput, setSearchInput] = useState(qParam);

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

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of bookings) map[b.status] = (map[b.status] ?? 0) + 1;
    return map;
  }, [bookings]);

  const filtered = useMemo(() => {
    const query = qParam.trim().toLowerCase();
    return bookings
      .filter((b) => (activeStatus ? b.status === activeStatus : true))
      .filter((b) => {
        if (!query) return true;
        const haystack = [
          b.code,
          b.riderName,
          b.riderPhone ?? "",
          b.motorcycle.model,
          b.motorcycle.plateNumber ?? "",
          b.motorcycle.vin,
          b.service.name,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => {
        const pa = SORT_PRIORITY[a.status] ?? 20;
        const pb = SORT_PRIORITY[b.status] ?? 20;
        if (pa !== pb) return pa - pb;
        return `${b.date}${b.timeSlot}`.localeCompare(`${a.date}${a.timeSlot}`);
      });
  }, [bookings, activeStatus, qParam]);

  return (
    <section aria-labelledby="antrean-heading">
      <div className="flex flex-col justify-between gap-[var(--space-m)] lg:flex-row lg:items-end">
        <div>
          <p className="eyebrow">Manajemen antrean</p>
          <h2 id="antrean-heading" className="display-lg mt-[var(--space-2xs)]">
            Antrean &amp; work order
          </h2>
          <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
            Menampilkan <strong className="text-ink">{filtered.length}</strong> dari {bookings.length} booking di {dealerName}.
          </p>
        </div>
        <div className="field w-full lg:max-w-[340px]">
          <label htmlFor="admin-search">Cari booking</label>
          <div className="relative">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <input
              id="admin-search"
              type="search"
              className="input pl-10 pr-10"
              placeholder="Kode, nama rider, model, atau plat…"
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
      </div>

      <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-2xs)]" role="group" aria-label="Filter status booking">
        <div className="flex flex-wrap gap-[var(--space-2xs)]">
          <button type="button" className="chip" aria-pressed={!activeStatus} onClick={() => setParams({ status: null })}>
            Semua <span className="font-mono opacity-70">{bookings.length}</span>
          </button>
          {STATUS_ORDER.map((status) => (
            <button
              key={status}
              type="button"
              className="chip"
              aria-pressed={activeStatus === status}
              onClick={() => setParams({ status: activeStatus === status ? null : status })}
            >
              {STATUS_LABELS[status]} <span className="font-mono opacity-70">{counts[status] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {bookings.length === 0 ? (
        <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
          <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
            <Inbox size={24} />
          </span>
          <h3 className="display-md mt-[var(--space-m)]">Belum ada booking masuk.</h3>
          <p className="lead mt-[var(--space-s)] max-w-[52ch]">
            Antrean dealer ini masih kosong. Booking dari rider akan muncul otomatis di sini beserta status stok part dan sisa bay.
          </p>
          <Link href={`/dealer?dealer=${dealerId}`} className="btn btn-secondary mt-[var(--space-m)]">
            Lihat halaman publik dealer <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
          <span className="inline-flex h-12 w-12 items-center justify-center border border-line text-accent-text" aria-hidden="true">
            <Search size={24} />
          </span>
          <h3 className="display-md mt-[var(--space-m)]">Tidak ada booking yang cocok.</h3>
          <p className="lead mt-[var(--space-s)] max-w-[52ch]">
            {qParam ? (
              <>
                Tidak ada hasil untuk <strong className="text-ink">&ldquo;{qParam}&rdquo;</strong>
                {activeStatus ? ` dengan status ${STATUS_LABELS[activeStatus]}` : ""}.
              </>
            ) : (
              <>Tidak ada booking dengan status {STATUS_LABELS[activeStatus]} saat ini.</>
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              setParams({ q: null, status: null });
            }}
            className="btn btn-primary mt-[var(--space-m)]"
          >
            <X size={16} aria-hidden="true" /> Reset filter
          </button>
        </div>
      ) : (
        <>
          {/* Tabel desktop */}
          <div className="card mt-[var(--space-m)] hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left">
                <caption className="sr-only">Daftar booking dan work order dealer {dealerName}</caption>
                <thead className="bg-surface-2">
                  <tr>
                    {["Kode & rider", "Unit & layanan", "Jadwal", "Status", "Estimasi", ""].map((label, index) => (
                      <th
                        key={label || "aksi"}
                        scope="col"
                        className={`px-[var(--space-m)] py-[var(--space-xs)] text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-2 ${index >= 4 ? "text-right" : ""}`}
                      >
                        {label || <span className="sr-only">Aksi</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((booking) => {
                    const extra = pendingEstimateTotal(booking);
                    const aging = booking.status === "WAITING_PARTS" ? agingDays(booking) : null;
                    return (
                      <tr key={booking.id} className="border-t border-line align-top transition-colors hover:bg-base">
                        <td className="px-[var(--space-m)] py-[var(--space-s)]">
                          <Link href={`/admin/order/${booking.id}`} className="font-mono text-[length:var(--step--1)] font-semibold text-ink underline decoration-line underline-offset-4 hover:text-accent-text">
                            {booking.code}
                          </Link>
                          <p className="mt-1 font-semibold leading-snug text-ink">{booking.riderName}</p>
                          <p className="mt-0.5 text-[length:var(--step--2)] text-ink-3">{booking.riderPhone || "Tanpa nomor telepon"}</p>
                        </td>
                        <td className="px-[var(--space-m)] py-[var(--space-s)]">
                          <p className="font-semibold leading-snug text-ink">
                            {booking.motorcycle.model} {booking.motorcycle.year}
                          </p>
                          <p className="mt-0.5 text-[length:var(--step--2)] text-ink-3">
                            {booking.motorcycle.plateNumber || "Tanpa plat"} · {booking.motorcycle.sourceType}
                          </p>
                          <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">{booking.service.name}</p>
                        </td>
                        <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)]">
                          <p className="font-semibold text-ink">{formatDateShort(booking.date)}</p>
                          <p className="mt-0.5 text-[length:var(--step--1)] text-ink-2">{booking.timeSlot} WIB</p>
                          <p className="mt-0.5 text-[length:var(--step--2)] text-ink-3">Dibuat {formatDateTime(booking.createdAt, false)}</p>
                        </td>
                        <td className="px-[var(--space-m)] py-[var(--space-s)]">
                          <StatusBadge status={booking.status} />
                          {aging !== null && (
                            <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] font-semibold text-[color:var(--danger-text)]">Aging {aging} hari</p>
                          )}
                          {booking.status === "PENDING_STOCK_CHECK" && (
                            <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] text-ink-3">{stockNote(booking)}</p>
                          )}
                          {booking.status === "WAITING_APPROVAL" && (
                            <p className="mt-[var(--space-2xs)] text-[length:var(--step--2)] text-ink-3">Menunggu keputusan rider</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-[var(--space-m)] py-[var(--space-s)] text-right">
                          <p className="font-semibold text-ink">{formatRupiah(booking.estimatedTotal)}</p>
                          {extra > 0 && <p className="mt-0.5 text-[length:var(--step--2)] font-semibold text-accent-text">+ {formatRupiah(extra)} tambahan</p>}
                        </td>
                        <td className="px-[var(--space-m)] py-[var(--space-s)] text-right">
                          <Link href={`/admin/order/${booking.id}`} className="btn btn-primary btn-sm">
                            {booking.status === "COMPLETED" ? "Lihat" : "Kelola"} <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Kartu mobile */}
          <ul className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] md:hidden">
            {filtered.map((booking) => {
              const extra = pendingEstimateTotal(booking);
              const aging = booking.status === "WAITING_PARTS" ? agingDays(booking) : null;
              return (
                <li key={booking.id} className="card p-[var(--space-m)]">
                  <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
                    <span className="font-mono text-[length:var(--step--1)] font-semibold text-ink-3">{booking.code}</span>
                    <StatusBadge status={booking.status} />
                  </div>
                  <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">
                    {booking.motorcycle.model} {booking.motorcycle.year}
                  </h3>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                    {booking.riderName} · {booking.service.name}
                  </p>
                  <p className="mt-1 text-[length:var(--step--1)] text-ink-3">
                    {formatDateShort(booking.date)} · {booking.timeSlot} WIB · {formatRupiah(booking.estimatedTotal)}
                    {extra > 0 ? ` (+ ${formatRupiah(extra)} tambahan)` : ""}
                  </p>
                  {aging !== null && <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] font-semibold text-[color:var(--danger-text)]">Aging WIP {aging} hari</p>}
                  {booking.status === "PENDING_STOCK_CHECK" && <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-[color:var(--warning-text)]">{stockNote(booking)}</p>}
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-3">{STATUS_HINTS[booking.status]}</p>
                  <Link href={`/admin/order/${booking.id}`} className="btn btn-primary btn-block mt-[var(--space-m)]">
                    {booking.status === "COMPLETED" ? "Lihat detail" : "Kelola work order"} <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
