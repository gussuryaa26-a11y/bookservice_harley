"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bike,
  CalendarCheck,
  MapPin,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { RoleGate } from "@/components/role-gate";
import { StatusBadge } from "@/components/status-badge";
import { useSession } from "@/components/providers";
import { formatDateLong, formatNumber, formatRupiah } from "@/lib/constants";

interface MotorcycleDetail {
  id: string;
  vin: string;
  plateNumber: string | null;
  model: string;
  year: number;
  mileage: number;
  color: string | null;
  sourceType: string;
  ownerName: string;
  createdAt: string;
}

interface HistoryItem {
  id: string;
  code: string;
  date: string;
  timeSlot: string;
  status: string;
  serviceName: string;
  dealerName: string;
  dealerCity: string;
  mileageAtService: number | null;
  estimatedTotal: number;
  technicianNote: string | null;
}

function MotorcycleDetailContent() {
  const params = useParams<{ id: string }>();
  const { riderName } = useSession();
  const [motorcycle, setMotorcycle] = useState<MotorcycleDetail | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotFound(false);
    try {
      const res = await fetch(`/api/motorcycles/${params.id}`, { cache: "no-store" });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) throw new Error("gagal");
      const data = (await res.json()) as { motorcycle: MotorcycleDetail; history: HistoryItem[] };
      setMotorcycle(data.motorcycle);
      setHistory(data.history);
    } catch {
      setError("Detail motor belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="container-hd py-[var(--space-xl)]" role="status" aria-label="Memuat detail motor">
        <div className="skeleton h-4 w-32" />
        <div className="skeleton mt-[var(--space-m)] h-14 w-[70%] max-w-[560px]" />
        <div className="skeleton mt-[var(--space-s)] h-5 w-[40%] max-w-[360px]" />
        <div className="skeleton mt-[var(--space-xl)] h-[180px] w-full" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)] text-center">
          <h1 className="display-md">Motor tidak ditemukan</h1>
          <p className="lead mt-[var(--space-s)]">Mungkin motor ini sudah dihapus dari garasi atau tautannya tidak lagi berlaku.</p>
          <Link href="/garasi" className="btn btn-primary mt-[var(--space-m)]">
            <ArrowLeft size={17} aria-hidden="true" /> Kembali ke garasi
          </Link>
        </div>
      </div>
    );
  }

  if (error || !motorcycle) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div role="alert" className="card mx-auto max-w-[620px] border-[color:var(--danger)] p-[var(--space-l)]">
          <div className="flex items-start gap-[var(--space-xs)]">
            <AlertCircle size={22} className="mt-0.5 shrink-0 text-[color:var(--danger)]" aria-hidden="true" />
            <div>
              <h1 className="font-display text-[length:var(--step-3)] font-bold uppercase">Gagal memuat motor</h1>
              <p className="mt-1 text-ink-2">{error || "Terjadi kendala saat mengambil data."}</p>
            </div>
          </div>
          <button type="button" onClick={() => void load()} className="btn btn-secondary mt-[var(--space-m)]">
            <RefreshCw size={16} aria-hidden="true" /> Coba lagi
          </button>
        </div>
      </div>
    );
  }

  if (motorcycle.ownerName !== riderName) {
    return (
      <div className="container-hd py-[var(--space-2xl)]">
        <div className="card mx-auto max-w-[620px] p-[var(--space-l)]">
          <h1 className="display-md">Motor ini bukan milik akun Anda</h1>
          <p className="lead mt-[var(--space-s)]">
            Unit terdaftar atas nama <strong className="text-ink">{motorcycle.ownerName}</strong>. Masuk dengan nama tersebut untuk
            melihat detail dan riwayatnya.
          </p>
          <Link href="/garasi" className="btn btn-primary mt-[var(--space-m)]">
            <ArrowLeft size={17} aria-hidden="true" /> Kembali ke garasi saya
          </Link>
        </div>
      </div>
    );
  }

  const completed = history.filter((item) => item.status === "COMPLETED");
  const active = history.filter((item) => item.status !== "COMPLETED");

  return (
    <div className="border-b border-line bg-base">
      <div className="border-b border-line bg-surface">
        <div className="container-hd py-[var(--space-l)]">
          <Link href="/garasi" className="link-arrow">
            <ArrowLeft size={16} aria-hidden="true" /> Kembali ke garasi
          </Link>
          <div className="mt-[var(--space-m)] flex flex-col gap-[var(--space-m)] lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="eyebrow">Kartu motor</p>
              <h1 className="display-xl mt-[var(--space-s)]">
                {motorcycle.model} <span className="text-accent-text">{motorcycle.year}</span>
              </h1>
              <div className="mt-[var(--space-s)] flex flex-wrap items-center gap-[var(--space-2xs)]">
                <span className="tag border-accent text-accent-text">{motorcycle.sourceType}</span>
                <span className="tag">{motorcycle.plateNumber || "Tanpa nomor polisi"}</span>
                {motorcycle.color && <span className="tag">{motorcycle.color}</span>}
              </div>
            </div>
            <div className="flex flex-col gap-[var(--space-xs)] sm:flex-row">
              <Link href={`/booking?motor=${motorcycle.id}`} className="btn btn-primary">
                <CalendarCheck size={17} aria-hidden="true" /> Booking servis
              </Link>
              <Link href="/garasi" className="btn btn-secondary">
                Kelola di garasi
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="container-hd py-[var(--space-xl)]">
        <div className="card overflow-hidden">
          <div className="hazard" aria-hidden="true" />
          <dl className="grid sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Nomor rangka (VIN)", value: motorcycle.vin, mono: true },
              { label: "Kilometer", value: `${formatNumber(motorcycle.mileage)} km` },
              { label: "Total servis selesai", value: `${completed.length} kali` },
              {
                label: "Terdaftar sejak",
                value: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date(motorcycle.createdAt)),
              },
            ].map((item, index) => (
              <div key={item.label} className={`p-[var(--space-m)] ${index > 0 ? "border-t border-line sm:border-t-0 sm:border-l" : ""} ${index === 2 ? "sm:border-t lg:border-t-0" : ""} ${index === 3 ? "sm:border-t sm:border-l-0 lg:border-t-0 lg:border-l" : ""}`}>
                <dt className="text-[length:var(--step--2)] font-bold uppercase tracking-[0.1em] text-ink-3">{item.label}</dt>
                <dd className={`mt-[var(--space-2xs)] font-semibold leading-snug text-ink ${item.mono ? "break-all font-mono text-[length:var(--step-0)]" : ""}`}>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {active.length > 0 && (
          <section className="mt-[var(--space-xl)]" aria-labelledby="servis-aktif-heading">
            <h2 id="servis-aktif-heading" className="display-md">
              Servis berjalan
            </h2>
            <ul className="mt-[var(--space-m)] grid gap-[var(--space-m)] md:grid-cols-2">
              {active.map((item) => (
                <li key={item.id} className="card border-l-[4px] border-l-[color:var(--accent)] p-[var(--space-m)]">
                  <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
                    <span className="font-mono text-[length:var(--step--1)] text-ink-3">{item.code}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{item.serviceName}</h3>
                  <p className="mt-[var(--space-2xs)] text-[length:var(--step--1)] text-ink-2">
                    {formatDateLong(item.date)} · {item.timeSlot} WIB
                  </p>
                  <p className="mt-1 text-[length:var(--step--1)] text-ink-3">
                    {item.dealerName} · {item.dealerCity}
                  </p>
                  <Link href={`/rider/booking/${item.id}`} className="btn btn-primary btn-sm mt-[var(--space-m)]">
                    Lacak servis <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-[var(--space-xl)]" aria-labelledby="riwayat-vin-heading">
          <div className="flex flex-wrap items-end justify-between gap-[var(--space-s)]">
            <div>
              <p className="eyebrow">Riwayat lintas cabang</p>
              <h2 id="riwayat-vin-heading" className="display-lg mt-[var(--space-2xs)]">
                Arsip servis VIN
              </h2>
            </div>
            <p className="mono-label uppercase">VIN {motorcycle.vin}</p>
          </div>

          {history.length === 0 ? (
            <div className="card mt-[var(--space-m)] p-[var(--space-l)]">
              <span className="inline-flex h-11 w-11 items-center justify-center border border-line text-accent-text" aria-hidden="true">
                <Wrench size={21} />
              </span>
              <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-bold uppercase">Belum ada riwayat servis</h3>
              <p className="mt-[var(--space-2xs)] max-w-[48ch] text-ink-2">
                Setiap servis yang selesai—di dealer mana pun—akan tercatat di sini berdasarkan VIN{" "}
                <span className="font-mono text-[length:var(--step--1)]">{motorcycle.vin}</span>.
              </p>
              <Link href={`/booking?motor=${motorcycle.id}`} className="btn btn-primary mt-[var(--space-m)]">
                <CalendarCheck size={17} aria-hidden="true" /> Jadwalkan servis pertama
              </Link>
            </div>
          ) : (
            <ol className="mt-[var(--space-m)] border-l-2 border-line pl-[var(--space-m)]">
              {history.map((item) => (
                <li key={item.id} className="relative pb-[var(--space-xl)] last:pb-0">
                  <span
                    className={`absolute -left-[calc(var(--space-m)+9px)] top-1.5 h-4 w-4 rounded-full border-2 border-base ${item.status === "COMPLETED" ? "bg-[color:var(--success)]" : "bg-accent"}`}
                    aria-hidden="true"
                  />
                  <div className="card p-[var(--space-m)]">
                    <div className="flex flex-wrap items-center justify-between gap-[var(--space-2xs)]">
                      <p className="font-mono text-[length:var(--step--1)] text-ink-3">{item.code}</p>
                      <StatusBadge status={item.status} />
                    </div>
                    <h3 className="mt-[var(--space-s)] font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{item.serviceName}</h3>
                    <p className="mt-[var(--space-2xs)] flex flex-wrap items-center gap-x-[var(--space-2xs)] gap-y-1 text-[length:var(--step--1)] text-ink-2">
                      <span>{formatDateLong(item.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={14} aria-hidden="true" /> {item.dealerName}, {item.dealerCity}
                      </span>
                    </p>
                    <div className="mt-[var(--space-s)] grid gap-[var(--space-2xs)] border-t border-line pt-[var(--space-s)] text-[length:var(--step--1)] sm:grid-cols-3">
                      <p>
                        <span className="block text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Kilometer</span>
                        <span className="font-semibold text-ink">{item.mileageAtService != null ? `${formatNumber(item.mileageAtService)} km` : "—"}</span>
                      </p>
                      <p>
                        <span className="block text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Estimasi biaya</span>
                        <span className="font-semibold text-ink">{formatRupiah(item.estimatedTotal)}</span>
                      </p>
                      <p>
                        <span className="block text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-ink-3">Catatan teknisi</span>
                        <span className="text-ink-2">{item.technicianNote || "—"}</span>
                      </p>
                    </div>
                    <Link href={`/rider/booking/${item.id}`} className="link-arrow mt-[var(--space-s)]">
                      Lihat detail work order <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

export default function MotorcycleDetailPage() {
  return (
    <RoleGate role="rider">
      <MotorcycleDetailContent />
    </RoleGate>
  );
}
