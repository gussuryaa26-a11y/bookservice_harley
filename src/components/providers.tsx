"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { clearAllDrafts } from "@/lib/use-form-draft";

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

type Theme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_KEY = "hd-theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    const attr = document.documentElement.dataset.theme;
    const current: Theme = attr === "light" ? "light" : "dark";
    setThemeState(current);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      if (localStorage.getItem(THEME_KEY)) return;
      const next: Theme = event.matches ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      setThemeState(next);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const applyTheme = useCallback((next: Theme) => {
    document.documentElement.dataset.theme = next;
    localStorage.setItem(THEME_KEY, next);
    setThemeState(next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme: applyTheme,
      toggleTheme: () => applyTheme(theme === "dark" ? "light" : "dark"),
    }),
    [theme, applyTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme harus dipakai di dalam ThemeProvider");
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Session (prototipe: disimpan di localStorage, tanpa email/password) */
/* ------------------------------------------------------------------ */

export type Role = "rider" | "admin";

export interface Session {
  role: Role | null;
  riderName: string;
  riderEmail: string;
  riderPhone: string;
  homeAreaId: string | null;
  homeCity: string | null;
  homeLatitude: number | null;
  homeLongitude: number | null;
  dealerId: string | null;
  dealerName: string | null;
  dealerTimezone: string | null;
}

interface RiderLoginResult {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

export interface RiderRegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
}

interface SessionContextValue extends Session {
  hydrated: boolean;
  isRider: boolean;
  isAdmin: boolean;
  loginRider: (email: string, password: string) => Promise<RiderLoginResult>;
  registerRider: (input: RiderRegisterInput) => Promise<RiderLoginResult>;
  loginAdmin: (dealerId: string, dealerName: string, dealerTimezone?: string | null) => void;
  updateRiderLocation: (areaId: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const EMPTY_SESSION: Session = {
  role: null,
  riderName: "",
  riderEmail: "",
  riderPhone: "",
  homeAreaId: null,
  homeCity: null,
  homeLatitude: null,
  homeLongitude: null,
  dealerId: null,
  dealerName: null,
  dealerTimezone: null,
};

type RiderApiProfile = {
  name: string;
  email: string;
  phone: string | null;
  homeAreaId: string | null;
  homeCity: string | null;
  homeLatitude: number | null;
  homeLongitude: number | null;
};

function riderFields(profile: RiderApiProfile): Pick<
  Session,
  "riderName" | "riderEmail" | "riderPhone" | "homeAreaId" | "homeCity" | "homeLatitude" | "homeLongitude"
> {
  return {
    riderName: profile.name,
    riderEmail: profile.email,
    riderPhone: profile.phone ?? "",
    homeAreaId: profile.homeAreaId ?? null,
    homeCity: profile.homeCity ?? null,
    homeLatitude: profile.homeLatitude ?? null,
    homeLongitude: profile.homeLongitude ?? null,
  };
}

const SessionContext = createContext<SessionContextValue | null>(null);
const SESSION_KEY = "hd-session-v1";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(EMPTY_SESSION);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      let stored: Partial<Session> | null = null;
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) stored = JSON.parse(raw) as Partial<Session>;
      } catch {
        stored = null;
      }

      if (stored?.role === "rider") {
        // Sesi rider diverifikasi ke server: cookie HttpOnly harus masih valid.
        try {
          const res = await fetch("/api/auth/rider/me", { cache: "no-store" });
          if (res.ok) {
            const data = (await res.json()) as { rider: RiderApiProfile };
            if (!cancelled) {
              setSession({
                role: "rider",
                ...riderFields(data.rider),
                dealerId: null,
                dealerName: null,
                dealerTimezone: null,
              });
            }
          } else {
            try {
              localStorage.removeItem(SESSION_KEY);
            } catch {
              // abaikan
            }
          }
        } catch {
          // Gangguan jaringan sesaat: pertahankan sesi lokal; API akan menolak bila cookie benar-benar tidak ada.
          if (!cancelled) {
            setSession({
              role: "rider",
              riderName: stored.riderName ?? "",
              riderEmail: stored.riderEmail ?? "",
              riderPhone: stored.riderPhone ?? "",
              homeAreaId: stored.homeAreaId ?? null,
              homeCity: stored.homeCity ?? null,
              homeLatitude: stored.homeLatitude ?? null,
              homeLongitude: stored.homeLongitude ?? null,
              dealerId: null,
              dealerName: null,
              dealerTimezone: null,
            });
          }
        }
      } else if (stored?.role === "admin") {
        setSession({
          role: "admin",
          riderName: "",
          riderEmail: "",
          riderPhone: "",
          homeAreaId: null,
          homeCity: null,
          homeLatitude: null,
          homeLongitude: null,
          dealerId: stored.dealerId ?? null,
          dealerName: stored.dealerName ?? null,
          dealerTimezone: stored.dealerTimezone ?? null,
        });
      }

      if (!cancelled) setHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((next: Session) => {
    setSession(next);
    try {
      if (next.role) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // abaikan
    }
  }, []);

  const loginRider = useCallback(
    async (email: string, password: string): Promise<RiderLoginResult> => {
      try {
        const res = await fetch("/api/auth/rider/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok || !data.rider) {
          return {
            ok: false,
            error: data.error || "Email atau password salah.",
            fieldErrors: data.errors,
          };
        }
        persist({
          role: "rider",
          ...riderFields(data.rider as RiderApiProfile),
          dealerId: null,
          dealerName: null,
          dealerTimezone: null,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: "Server tidak dapat dihubungi. Periksa koneksi Anda lalu coba lagi." };
      }
    },
    [persist],
  );

  const registerRider = useCallback(
    async (input: RiderRegisterInput): Promise<RiderLoginResult> => {
      try {
        const res = await fetch("/api/auth/rider/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!res.ok || !data.rider) {
          return { ok: false, error: data.error || "Pendaftaran belum berhasil.", fieldErrors: data.errors };
        }
        persist({
          role: "rider",
          ...riderFields(data.rider as RiderApiProfile),
          dealerId: null,
          dealerName: null,
          dealerTimezone: null,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: "Server tidak dapat dihubungi. Periksa koneksi Anda lalu coba lagi." };
      }
    },
    [persist],
  );

  const loginAdmin = useCallback(
    (dealerId: string, dealerName: string, dealerTimezone?: string | null) => {
      persist({
        role: "admin",
        riderName: "",
        riderEmail: "",
        riderPhone: "",
        homeAreaId: null,
        homeCity: null,
        homeLatitude: null,
        homeLongitude: null,
        dealerId,
        dealerName,
        dealerTimezone: dealerTimezone ?? null,
      });
    },
    [persist],
  );

  const updateRiderLocation = useCallback(
    async (areaId: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch("/api/rider/location", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ areaId }),
        });
        const data = await res.json();
        if (!res.ok || !data.rider) {
          return { ok: false, error: data.error || "Lokasi tempat tinggal gagal disimpan." };
        }
        persist({
          role: "rider",
          ...riderFields(data.rider as RiderApiProfile),
          dealerId: null,
          dealerName: null,
          dealerTimezone: null,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: "Server tidak dapat dihubungi. Lokasi belum tersimpan." };
      }
    },
    [persist],
  );

  const logout = useCallback(async () => {
    clearAllDrafts();
    persist(EMPTY_SESSION);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Cookie akan kedaluwarsa sendiri; sesi lokal sudah dibersihkan.
    }
  }, [persist]);

  const value = useMemo<SessionContextValue>(
    () => ({
      ...session,
      hydrated,
      isRider: session.role === "rider",
      isAdmin: session.role === "admin",
      loginRider,
      registerRider,
      loginAdmin,
      updateRiderLocation,
      logout,
    }),
    [session, hydrated, loginRider, registerRider, loginAdmin, updateRiderLocation, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession harus dipakai di dalam SessionProvider");
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((current) => {
        // Notifikasi sukses/info baru menandakan aksi terbaru berhasil: error lama tidak relevan lagi.
        const kept = tone === "error" ? current : current.filter((item) => item.tone === "error");
        const cleaned = tone === "error" ? kept.slice(-3) : kept;
        return [...cleaned, { id, message, tone }];
      });
      // Notifikasi sukses/info hilang otomatis; error bertahan sampai ditutup.
      if (tone !== "error") {
        const timer = setTimeout(() => dismiss(id), tone === "success" ? 4500 : 6500);
        timers.current.set(id, timer);
      }
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-[var(--space-s)] bottom-[var(--space-s)] z-[200] flex flex-col items-end gap-[var(--space-2xs)] sm:left-auto sm:right-[var(--space-m)] sm:w-[380px]"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className="fade-in pointer-events-auto flex w-full items-start gap-[var(--space-xs)] border border-line-strong bg-surface p-[var(--space-s)] text-ink shadow-[var(--shadow-near),var(--shadow-far)]"
            style={{ borderLeft: `4px solid ${item.tone === "error" ? "var(--danger)" : item.tone === "success" ? "var(--success)" : "var(--accent)"}` }}
          >
            <span className="mt-0.5 shrink-0" aria-hidden="true">
              {item.tone === "success" ? (
                <CheckCircle2 size={20} color="var(--success)" />
              ) : item.tone === "error" ? (
                <AlertTriangle size={20} color="var(--danger)" />
              ) : (
                <Info size={20} color="var(--accent-text)" />
              )}
            </span>
            <p className="flex-1 text-[length:var(--step--1)] font-medium leading-snug">{item.message}</p>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="-m-2 inline-flex h-9 w-9 shrink-0 items-center justify-center text-ink-3 hover:text-ink"
              aria-label="Tutup notifikasi"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam ToastProvider");
  return ctx;
}

/* ------------------------------------------------------------------ */

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <SessionProvider>
        <ToastProvider>{children}</ToastProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}
