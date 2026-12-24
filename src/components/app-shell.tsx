"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bike,
  CalendarPlus,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  Repeat2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "@/components/providers";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTimeZoneLabel, JAKARTA_TZ, timeZoneForProvince } from "@/lib/constants";
import { findHomeArea } from "@/lib/home-areas";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  prefixes?: string[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const RIDER_NAV: NavGroup[] = [
  {
    label: "Operasional",
    items: [
      { href: "/rider", label: "Ringkasan", icon: LayoutDashboard, exact: true },
      { href: "/garasi", label: "Garasi VIN", icon: Bike, prefixes: ["/garasi"] },
      { href: "/booking", label: "Booking Servis", icon: CalendarPlus, prefixes: ["/booking"] },
      { href: "/rider/booking", label: "Booking Saya", icon: Activity, prefixes: ["/rider/booking"] },
      { href: "/dealer", label: "Peta Dealer", icon: MapPin, prefixes: ["/dealer"] },
    ],
  },
];

const ADMIN_NAV: NavGroup[] = [
  {
    label: "Operasional",
    items: [
      { href: "/admin", label: "Ringkasan Dealer", icon: LayoutDashboard, exact: true },
      { href: "/admin/antrean", label: "Antrean Booking", icon: ClipboardList, prefixes: ["/admin/antrean", "/admin/order"] },
      { href: "/dealer", label: "Peta Dealer", icon: MapPin, prefixes: ["/dealer"] },
    ],
  },
  {
    label: "Sistem",
    items: [{ href: "/masuk?peran=admin", label: "Ganti Dealer", icon: Repeat2 }],
  },
];

function isItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  const prefixes = item.prefixes ?? [item.href];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function getPageMeta(pathname: string, nav: NavGroup[]): { title: string; section: string } {
  if (pathname.startsWith("/admin/order/")) return { title: "Detail Booking", section: "Antrean Booking" };
  if (pathname.startsWith("/garasi/")) return { title: "Kartu Motor", section: "Garasi VIN" };
  if (/^\/rider\/booking\/[^/]+$/.test(pathname)) return { title: "Detail Booking", section: "Booking Saya" };
  for (const group of nav) {
    for (const item of group.items) {
      if (isItemActive(pathname, item)) {
        return { title: item.label, section: group.label };
      }
    }
  }
  return { title: "Workspace", section: "Sistem" };
}

function formatClock(date: Date, timeZone: string): string {
  const datePart = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(date);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(date);
  return `${datePart} · ${timePart} ${getTimeZoneLabel(timeZone)}`;
}

/**
 * Cangkang aplikasi untuk semua halaman setelah login:
 * sidebar navigasi peran + topbar konteks + area konten.
 * `role="auto"` dipakai halaman bersama (mis. Peta Dealer) dan mengikuti sesi aktif.
 */
export function AppShell({
  children,
  role,
}: {
  children: ReactNode;
  role?: "rider" | "admin" | "auto";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrated, role: sessionRole, riderName, dealerName, dealerId, dealerTimezone, homeAreaId, logout } = useSession();
  const [open, setOpen] = useState(false);
  const [clock, setClock] = useState<string>("");

  const effectiveRole = role === "auto" || !role ? sessionRole : role;
  const clockTimeZone =
    effectiveRole === "admin"
      ? dealerTimezone || JAKARTA_TZ
      : timeZoneForProvince(findHomeArea(homeAreaId)?.province);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const tick = () => setClock(formatClock(new Date(), clockTimeZone));
    tick();
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, [clockTimeZone]);

  // Halaman bersama (Peta Dealer) tanpa sesi → arahkan ke login.
  useEffect(() => {
    if ((role === "auto" || !role) && hydrated && !sessionRole) {
      router.replace("/masuk");
    }
  }, [role, hydrated, sessionRole, router]);

  if (!hydrated || !effectiveRole) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-base" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-[var(--space-xs)]">
          <LoaderCircle size={26} className="animate-spin text-accent-text" aria-hidden="true" />
          <p className="mono-label uppercase">Menyiapkan workspace…</p>
        </div>
      </div>
    );
  }

  const isAdmin = effectiveRole === "admin";
  const nav = isAdmin ? ADMIN_NAV : RIDER_NAV;
  const meta = getPageMeta(pathname, nav);
  const workspaceTitle = isAdmin ? "Admin Dealer" : "Rider";
  const identity = isAdmin ? dealerName || "Admin Dealer" : riderName || "Rider";
  const identitySub = isAdmin ? dealerId || "—" : "Pemilik motor";
  const initial = identity.trim().charAt(0).toUpperCase() || "H";

  const handleLogout = async () => {
    await logout();
    router.replace("/masuk");
  };

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col">
      {/* Brand */}
      <div className="flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-white/10 px-5">
        <Link href={isAdmin ? "/admin" : "/rider"} className="flex min-w-0 flex-col gap-1.5" aria-label="H-D Service Hub — buka workspace">
          <img src="/images/hd-logo-on-dark.svg" alt="Harley-Davidson" className="h-[14px] w-auto" />
          <span className="whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.15em] text-white/45">Service Hub · Sistem Informasi</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-white/15 text-white/70 transition-colors hover:border-white/40 hover:text-white lg:hidden"
          aria-label="Tutup menu navigasi"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Workspace switcher info */}
      <div className="mx-4 mt-4 shrink-0 border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/45">Workspace</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#8bd3a6]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8bd3a6]" aria-hidden="true" />
            Aktif
          </span>
        </div>
        <p className="mt-2 font-display text-[length:var(--step-2)] font-bold uppercase leading-none text-white">{workspaceTitle}</p>
        <p className="mt-1 truncate text-[length:var(--step--1)] text-white/60" title={identity}>
          {identity}
        </p>
      </div>

      {/* Navigation */}
      <nav aria-label="Navigasi workspace" className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {nav.map((group) => (
          <div key={group.label} className="mb-6 last:mb-0">
            <p className="px-3 pb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-white/35">{group.label}</p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = isItemActive(pathname, item);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex min-h-[44px] items-center gap-3 px-3 py-2 text-[length:var(--step--1)] font-medium transition-colors ${
                        active ? "bg-white/[0.09] font-semibold text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      {active && <span className="absolute inset-y-1 left-0 w-[3px] bg-[#fa6600]" aria-hidden="true" />}
                      <Icon size={18} className={active ? "shrink-0 text-[#ff8a3d]" : "shrink-0 text-white/45"} aria-hidden="true" />
                      <span className="flex-1 leading-snug">{item.label}</span>
                      {active && <ChevronRight size={15} className="shrink-0 text-white/40" aria-hidden="true" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer sidebar */}
      <div className="shrink-0 border-t border-white/10 p-4">
        <div className="mb-3 flex items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center bg-[#fa6600] font-display text-[length:var(--step-1)] font-extrabold text-[#111111]" aria-hidden="true">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[length:var(--step--1)] font-semibold text-white" title={identity}>
              {identity}
            </p>
            <p className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-white/40" title={identitySub}>
              {isAdmin ? "Service Advisor" : "Rider"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 border border-white/15 px-3 text-[length:var(--step--2)] font-bold uppercase tracking-[0.08em] text-white/80 transition-colors hover:border-white/40 hover:bg-white/[0.06] hover:text-white"
        >
          <LogOut size={15} aria-hidden="true" /> Keluar dari sistem
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-base">
      {/* Mobile overlay */}
      {open && (
        <button
          type="button"
          className="fixed inset-0 z-[70] cursor-default bg-black/65 lg:hidden"
          aria-label="Tutup menu navigasi"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-[80] w-[280px] shrink-0 bg-[#0e0e0e] text-[#f4f0e8] shadow-[var(--shadow-far)] transition-transform duration-[var(--dur)] ease-[var(--ease)] lg:sticky lg:top-0 lg:z-40 lg:h-dvh lg:w-[272px] lg:translate-x-0 lg:shadow-none ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {sidebar}
      </aside>

      {/* Content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-line bg-[var(--header-bg)] px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="icon-btn shrink-0 lg:hidden"
              aria-label="Buka menu navigasi"
              aria-expanded={open}
              aria-controls="app-sidebar"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5 text-[length:var(--step--1)]">
                <li className="hidden shrink-0 text-ink-3 sm:block">{meta.section}</li>
                <li className="hidden shrink-0 text-ink-3 sm:block" aria-hidden="true">
                  /
                </li>
                <li className="truncate font-semibold text-ink" aria-current="page">
                  {meta.title}
                </li>
              </ol>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-2 border border-line px-3 py-2 font-mono text-[11px] tracking-[0.02em] text-ink-2 xl:inline-flex" suppressHydrationWarning>
              {clock || "Memuat waktu…"}
            </span>
            <ThemeToggle />
            <div className="hidden items-center gap-2.5 border-l border-line pl-3 md:flex">
              <span className="inline-flex h-8 w-8 items-center justify-center bg-ink font-display text-[length:var(--step-0)] font-bold text-base" aria-hidden="true">
                {initial}
              </span>
              <div className="max-w-[180px] leading-tight">
                <p className="truncate text-[length:var(--step--1)] font-semibold text-ink" title={identity}>
                  {identity}
                </p>
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">{isAdmin ? "Admin Dealer" : "Rider"}</p>
              </div>
            </div>
          </div>
        </header>

        <div className="min-w-0 flex-1">{children}</div>

        <footer className="border-t border-line px-4 py-3 text-[length:var(--step--2)] text-ink-3 sm:px-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <p>H-D Service Hub Indonesia · Sistem informasi layanan servis · v1.0</p>
            <p>Prototipe internal · Data layanan &amp; harga bersifat simulasi</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
