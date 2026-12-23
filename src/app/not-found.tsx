import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-base">
      <header className="flex h-[64px] shrink-0 items-center border-b border-line px-5 sm:px-8">
        <div className="flex items-center gap-3">
          <img src="/images/hd-logo-on-dark.svg" alt="Harley-Davidson" className="logo-on-dark h-[14px] w-auto" />
          <img src="/images/hd-logo-on-dark.svg" alt="" aria-hidden="true" className="logo-on-light h-[14px] w-auto" />
          <span className="hidden border-l border-line pl-3 font-display text-[length:var(--step-1)] font-bold uppercase leading-none text-ink sm:inline">
            Service Hub
          </span>
        </div>
      </header>

      <div className="flex flex-1 items-center px-5 py-16 sm:px-8">
        <div className="mx-auto w-full max-w-[720px]">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-accent-text">Kode kesalahan · 404</p>
          <h1 className="mt-4 font-display text-[length:clamp(2.2rem,4vw,3.4rem)] font-extrabold uppercase leading-[0.95]">
            Halaman tidak ditemukan
          </h1>
          <p className="mt-4 max-w-[54ch] text-[length:var(--step-0)] leading-relaxed text-ink-2">
            Alamat yang Anda buka tidak terdaftar di sistem. Periksa kembali tautan, atau kembali ke halaman masuk untuk mengakses
            workspace Anda.
          </p>
          <div className="mt-7 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row">
            <Link href="/masuk" className="btn btn-primary btn-lg">
              <ArrowLeft size={18} aria-hidden="true" /> Ke halaman masuk
            </Link>
            <Link href="/dealer" className="btn btn-secondary btn-lg">
              <MapPin size={18} aria-hidden="true" /> Peta dealer resmi
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
