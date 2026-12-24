"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useTheme } from "@/components/providers";

interface LoginTransitionOverlayProps {
  onComplete: () => void;
  /** Durasi penghitungan 1–100 dalam milidetik (default 2200ms). */
  durationMs?: number;
}

function statusForValue(value: number): string {
  if (value >= 100) return "Akses Diterima";
  if (value >= 76) return "Hampir siap...";
  if (value >= 36) return "Menyiapkan data sistem & dashboard...";
  return "Memverifikasi sesi pengguna...";
}

/**
 * Layar transisi setelah login berhasil.
 * - Fullscreen fixed z-50, mengunci scroll & menutup penuh halaman di belakangnya.
 * - Counter 1→100 memakai requestAnimationFrame dengan easing ease-out.
 * - 100% ditahan 300ms → animasi keluar 400ms → onComplete().
 * - Warna mengikuti tema aktif (light/dark) via data-theme.
 */
export function LoginTransitionOverlay({ onComplete, durationMs = 2200 }: LoginTransitionOverlayProps) {
  const { theme } = useTheme();
  const [value, setValue] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Animasi counter 1→100 + hold 300ms + fade-out 400ms.
  useEffect(() => {
    let rafId = 0;
    let holdTimer: number | null = null;
    let leaveTimer: number | null = null;
    const start = performance.now();
    const duration = Math.max(300, durationMs);

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Ease-out cubic: cepat di awal, melambat menjelang 100.
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.min(100, Math.max(1, Math.round(eased * 100)));
      setValue(next);
      if (t >= 1) {
        setValue(100);
        holdTimer = window.setTimeout(() => {
          setLeaving(true);
          leaveTimer = window.setTimeout(() => onCompleteRef.current(), 400);
        }, 300);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (holdTimer) window.clearTimeout(holdTimer);
      if (leaveTimer) window.clearTimeout(leaveTimer);
    };
  }, [durationMs]);

  // Kunci scroll halaman selama overlay aktif.
  useEffect(() => {
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, []);

  const accepted = value >= 100;
  const statusText = statusForValue(value);

  return (
    <div
      className={`login-transition-overlay fixed inset-0 z-50 flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden px-6 ${leaving ? "is-leaving" : ""}`}
      data-theme={theme}
      role="status"
      aria-live="polite"
      aria-busy={!accepted}
      aria-label="Transisi masuk ke dashboard"
    >
      <div className="lt-glow pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative flex w-full max-w-[420px] flex-col items-center text-center">
        <div className="lt-logo-wrap relative flex items-center justify-center">
          <span className="lt-logo-glow pointer-events-none absolute inset-0" aria-hidden="true" />
          {logoError ? (
            <svg viewBox="0 0 168 84" className="lt-logo-fallback relative h-auto w-[clamp(120px,28vw,190px)]" role="img" aria-label="Harley-Davidson Logo">
              <rect x="4" y="4" width="160" height="76" rx="8" fill="none" stroke="currentColor" strokeWidth="3" className="lt-fallback-stroke" />
              <rect x="12" y="12" width="144" height="60" rx="4" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.45" />
              <text x="84" y="56" textAnchor="middle" fontFamily="var(--font-display), Arial Narrow, sans-serif" fontWeight="800" fontSize="40" letterSpacing="2" fill="currentColor">
                H-D
              </text>
            </svg>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={theme === "light" ? "/images/hd-logo-light.svg" : "/images/hd-logo.svg"}
              alt="Harley-Davidson Logo"
              className="lt-logo-img relative h-auto w-[clamp(120px,28vw,190px)]"
              onError={() => setLogoError(true)}
            />
          )}
        </div>

        <p className="lt-brand mt-[var(--space-s)] font-display text-[length:var(--step-1)] font-bold uppercase tracking-[0.18em]">
          Service Hub <span className="lt-brand-accent">Indonesia</span>
        </p>

        <div
          className="lt-counter mt-[var(--space-l)] flex min-w-[4.5ch] items-baseline justify-center font-mono text-[clamp(3rem,13vw,5.5rem)] font-bold leading-none tracking-tight tabular-nums"
          aria-hidden="true"
        >
          {value}
          <span className="ml-0.5 text-[0.42em] font-semibold opacity-70">%</span>
        </div>

        <div
          className={`lt-track mt-[var(--space-m)] h-[7px] w-full overflow-hidden rounded-full ${accepted ? "is-accepted" : ""}`}
          role="progressbar"
          aria-label="Kemajuan transisi login"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
        >
          <div className="lt-fill h-full rounded-full" style={{ width: `${value}%` }} />
        </div>

        <p className="lt-status mt-[var(--space-s)] flex min-h-[24px] items-center justify-center gap-2 text-[length:var(--step-0)] font-medium" aria-live="polite">
          {accepted && (
            <span className="lt-check inline-flex h-6 w-6 items-center justify-center rounded-full" aria-hidden="true">
              <Check size={15} strokeWidth={3} />
            </span>
          )}
          <span>{statusText}</span>
        </p>
      </div>
    </div>
  );
}
