"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import { useSession, useToast } from "@/components/providers";
import { ThemeToggle } from "@/components/theme-toggle";

interface DealerOption {
  id: string;
  name: string;
  shortName: string;
  city: string;
}

const DEMO_RIDER_ACCOUNTS = [
  { name: "Raka Pratama", email: "raka@hdservice.id", password: "Raka1234" },
  { name: "Dimas Saputra", email: "dimas@hdservice.id", password: "Dimas1234" },
] as const;

function safeNext(next: string | null, role: "rider" | "admin"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return role === "admin" ? "/admin" : "/rider";
  }
  if (role === "admin" && !next.startsWith("/admin") && !next.startsWith("/dealer")) return "/admin";
  if (role === "rider" && next.startsWith("/admin")) return "/rider";
  return next;
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("peran") === "admin" ? "admin" : "rider";
  const nextParam = searchParams.get("next");
  const { loginRider, loginAdmin } = useSession();
  const { toast } = useToast();

  const [dealerRole, setDealerRole] = useState<"rider" | "admin">(roleParam);
  useEffect(() => {
    setDealerRole(roleParam);
  }, [roleParam]);

  /* ---------- Rider ---------- */
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [riderError, setRiderError] = useState("");
  const [riderFieldErrors, setRiderFieldErrors] = useState<Record<string, string>>({});
  const [riderBusy, setRiderBusy] = useState(false);

  /* ---------- Admin ---------- */
  const [dealers, setDealers] = useState<DealerOption[]>([]);
  const [dealersLoading, setDealersLoading] = useState(true);
  const [dealersError, setDealersError] = useState("");
  const [dealerId, setDealerId] = useState("");
  const [pin, setPin] = useState("");
  const [adminError, setAdminError] = useState("");
  const [pinError, setPinError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDealersLoading(true);
    setDealersError("");
    fetch("/api/dealers")
      .then(async (res) => {
        if (!res.ok) throw new Error("gagal");
        const data = (await res.json()) as { dealers: DealerOption[] };
        if (cancelled) return;
        setDealers(data.dealers);
        setDealerId((prev) => prev || data.dealers[0]?.id || "");
      })
      .catch(() => {
        if (!cancelled) setDealersError("Daftar dealer belum bisa dimuat. Periksa koneksi Anda lalu coba lagi.");
      })
      .finally(() => {
        if (!cancelled) setDealersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const switchRole = (target: "rider" | "admin") => {
    setDealerRole(target);
    setAdminError("");
    setPinError("");
    setRiderError("");
    setRiderFieldErrors({});
    // Perbarui URL tanpa navigasi RSC agar isi formulir yang sedang diketik tidak hilang/remount.
    const params = new URLSearchParams();
    params.set("peran", target);
    if (nextParam) params.set("next", nextParam);
    window.history.replaceState(null, "", `/masuk?${params.toString()}`);
  };

  const fillDemoRider = (account: (typeof DEMO_RIDER_ACCOUNTS)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setRiderError("");
    setRiderFieldErrors({});
  };

  const handleRiderSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const errors: Record<string, string> = {};
    if (!cleanEmail) errors.email = "Email wajib diisi.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.email = "Format email tidak valid.";
    if (!password) errors.password = "Password wajib diisi.";
    if (Object.keys(errors).length > 0) {
      setRiderFieldErrors(errors);
      setRiderError("");
      document.getElementById(errors.email ? "rider-email" : "rider-password")?.focus();
      return;
    }

    setRiderError("");
    setRiderFieldErrors({});
    setRiderBusy(true);
    const result = await loginRider(cleanEmail, password);
    setRiderBusy(false);
    if (!result.ok) {
      const message = result.error || "Email atau password salah.";
      if (result.fieldErrors && Object.keys(result.fieldErrors).length > 0) setRiderFieldErrors(result.fieldErrors);
      else setRiderError(message);
      if (result.fieldErrors?.email) document.getElementById("rider-email")?.focus();
      else if (result.fieldErrors?.password) document.getElementById("rider-password")?.focus();
      else document.getElementById("rider-password")?.focus();
      return;
    }
    toast("Berhasil masuk. Workspace rider siap digunakan.", "success");
    router.push(safeNext(nextParam, "rider"));
  };

  const handleAdminSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setAdminError("");
    setPinError("");
    if (!dealerId) {
      setAdminError("Pilih dealer yang Anda kelola terlebih dahulu.");
      return;
    }
    if (!/^\d{4}$/.test(pin.trim())) {
      setPinError("PIN terdiri dari 4 angka. Gunakan PIN demo 1234 untuk mencoba.");
      document.getElementById("admin-pin")?.focus();
      return;
    }
    setAdminBusy(true);
    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim(), dealerId }),
      });
      const data = (await res.json()) as { error?: string; dealer?: DealerOption };
      if (!res.ok || !data.dealer) {
        const message = data.error || "PIN admin tidak dapat diverifikasi.";
        if (res.status === 401) {
          setPinError(message);
          document.getElementById("admin-pin")?.focus();
        } else {
          setAdminError(message);
        }
        return;
      }
      loginAdmin(data.dealer.id, data.dealer.name);
      toast(`Masuk sebagai Admin ${data.dealer.shortName}.`, "success");
      router.push(safeNext(nextParam, "admin"));
    } catch {
      setAdminError("Server tidak dapat dihubungi. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-base">
      <section className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-line px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <img src="/images/hd-logo-on-dark.svg" alt="Harley-Davidson" className="logo-on-dark h-[14px] w-auto sm:h-[16px]" />
            <img src="/images/hd-logo-on-dark.svg" alt="" aria-hidden="true" className="logo-on-light h-[14px] w-auto sm:h-[16px]" />
            <span className="hidden border-l border-line pl-3 font-display text-[length:var(--step-1)] font-bold uppercase leading-none text-ink sm:inline">
              Service Hub
            </span>
          </div>
          <div className="flex items-center gap-4">
            <p className="hidden items-center gap-2 text-[length:var(--step--1)] text-ink-3 md:flex">
              <ShieldCheck size={16} className="text-accent-text" aria-hidden="true" />
              Akses sistem <span aria-hidden="true">/</span> <span className="font-semibold text-ink">Masuk</span>
            </p>
            <ThemeToggle />
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center px-5 py-5 sm:px-8">
          <div className="w-full max-w-[600px]">
            <h1 className="sr-only">Masuk ke H-D Service Hub Indonesia</h1>

            {/* Pemilih peran */}
            <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Pilih peran akses">
              {(
                [
                  { key: "rider", title: "Rider", desc: "Pemilik motor", icon: UserRound },
                  { key: "admin", title: "Admin Dealer", desc: "Service advisor / bengkel", icon: Wrench },
                ] as const
              ).map((option) => {
                const Icon = option.icon;
                const selected = dealerRole === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => switchRole(option.key)}
                    aria-pressed={selected}
                    className={`relative flex min-h-[84px] items-center gap-3 border p-4 text-left transition-colors ${
                      selected ? "border-accent bg-surface shadow-[inset_3px_0_0_var(--accent)]" : "border-line bg-surface/60 hover:border-line-strong hover:bg-surface"
                    }`}
                  >
                    <span
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center border ${
                        selected ? "border-accent bg-accent text-[#111111]" : "border-line text-ink-2"
                      }`}
                      aria-hidden="true"
                    >
                      <Icon size={19} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[length:var(--step-2)] font-extrabold uppercase leading-none">{option.title}</span>
                      <span className="mt-1 block text-[length:var(--step--1)] text-ink-2">{option.desc}</span>
                    </span>
                    {selected && <CheckCircle2 size={18} className="shrink-0 self-start text-accent-text" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            {/* Form */}
            <div className="mt-4 border border-line bg-surface">
              <div className="p-5 sm:p-6">
                {dealerRole === "rider" ? (
                  <form onSubmit={handleRiderSubmit} noValidate>
                    <h2 className="font-display text-[length:var(--step-2)] font-bold uppercase leading-none">Masuk dengan email</h2>
                    <p className="mt-2 text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      Gunakan email dan password akun rider yang terdaftar untuk mengakses garasi dan booking Anda.
                    </p>

                    <div className="mt-4 flex flex-col gap-4">
                      <div className="field">
                        <label htmlFor="rider-email">Email</label>
                        <input
                          id="rider-email"
                          name="email"
                          type="email"
                          inputMode="email"
                          autoComplete="username"
                          spellCheck={false}
                          autoCapitalize="none"
                          className="input"
                          placeholder="nama@hdservice.id"
                          value={email}
                          onChange={(event) => {
                            setEmail(event.target.value);
                            setRiderError("");
                            if (riderFieldErrors.email) setRiderFieldErrors((prev) => ({ ...prev, email: "" }));
                          }}
                          aria-invalid={riderFieldErrors.email ? "true" : undefined}
                          aria-describedby={riderFieldErrors.email ? "rider-email-error" : undefined}
                          disabled={riderBusy}
                        />
                        {riderFieldErrors.email ? (
                          <p id="rider-email-error" className="field-error" role="alert">
                            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            {riderFieldErrors.email}
                          </p>
                        ) : null}
                      </div>

                      <div className="field">
                        <label htmlFor="rider-password">Password</label>
                        <div className="relative">
                          <input
                            id="rider-password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="current-password"
                            className="input pr-12"
                            placeholder="Masukkan password"
                            value={password}
                            onChange={(event) => {
                              setPassword(event.target.value);
                              setRiderError("");
                              if (riderFieldErrors.password) setRiderFieldErrors((prev) => ({ ...prev, password: "" }));
                            }}
                            aria-invalid={riderFieldErrors.password || riderError ? "true" : undefined}
                            aria-describedby={riderFieldErrors.password ? "rider-password-error rider-password-hint" : "rider-password-hint"}
                            disabled={riderBusy}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((value) => !value)}
                            className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center text-ink-3 transition-colors hover:text-ink"
                            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                            aria-pressed={showPassword}
                            disabled={riderBusy}
                          >
                            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                          </button>
                        </div>
                        {riderFieldErrors.password ? (
                          <p id="rider-password-error" className="field-error" role="alert">
                            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            {riderFieldErrors.password}
                          </p>
                        ) : null}
                        <p id="rider-password-hint" className="field-hint">
                          Password bersifat rahasia dan tidak pernah ditampilkan di linimasa atau riwayat servis.
                        </p>
                      </div>
                    </div>

                    {riderError && (
                      <p className="field-error mt-4" role="alert">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {riderError}
                      </p>
                    )}

                    <button type="submit" className="btn btn-primary btn-lg btn-block mt-5" aria-busy={riderBusy} disabled={riderBusy}>
                      {riderBusy ? <LoaderCircle size={19} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={19} aria-hidden="true" />}
                      {riderBusy ? "Memverifikasi…" : "Masuk ke workspace rider"}
                    </button>

                    <div className="mt-4 border-t border-line pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <p id="demo-accounts-heading" className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-3">
                          2 akun demo rider
                        </p>
                        <p className="text-[10px] text-ink-3">Klik untuk mengisi email &amp; password otomatis</p>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2" role="group" aria-labelledby="demo-accounts-heading">
                        {DEMO_RIDER_ACCOUNTS.map((account) => (
                          <button
                            key={account.email}
                            type="button"
                            onClick={() => fillDemoRider(account)}
                            disabled={riderBusy}
                            className="group flex min-h-[48px] items-center justify-between gap-2 border border-line bg-base px-3 py-2 text-left transition-colors hover:border-accent hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-[length:var(--step--1)] font-semibold leading-tight text-ink">{account.name}</span>
                              <span className="mt-0.5 block truncate font-mono text-[10px] leading-tight text-ink-3">
                                {account.email} · {account.password}
                              </span>
                            </span>
                            <ArrowRight size={14} className="shrink-0 text-accent-text transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-[10px] leading-snug text-ink-3">
                        Kredensial demo hanya untuk pengujian. Hapus sebelum dipakai di produksi.
                      </p>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleAdminSubmit} noValidate>
                    <h2 className="font-display text-[length:var(--step-2)] font-bold uppercase leading-none">Kredensial admin dealer</h2>
                    <p className="mt-2 text-[length:var(--step--1)] leading-relaxed text-ink-2">
                      Setiap admin hanya dapat mengakses antrean, work order, dan stok cabangnya sendiri.
                    </p>

                    <div className="mt-5 flex flex-col gap-5">
                      <div className="field">
                        <label htmlFor="admin-dealer">Dealer</label>
                        {dealersLoading ? (
                          <div className="skeleton h-[46px] w-full" aria-label="Memuat daftar dealer" />
                        ) : dealersError ? (
                          <div className="border border-[color:var(--danger)] bg-[color:var(--danger-bg)] p-3">
                            <p className="field-error" role="alert">
                              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                              {dealersError}
                            </p>
                            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-secondary btn-sm mt-2">
                              Coba lagi
                            </button>
                          </div>
                        ) : (
                          <select
                            id="admin-dealer"
                            name="dealer"
                            className="select"
                            value={dealerId}
                            onChange={(event) => {
                              setDealerId(event.target.value);
                              setAdminError("");
                            }}
                            disabled={adminBusy}
                          >
                            {dealers.map((dealer) => (
                              <option key={dealer.id} value={dealer.id}>
                                {dealer.name} — {dealer.city}
                              </option>
                            ))}
                          </select>
                        )}
                        <p className="field-hint">Hanya 6 dealer resmi terverifikasi yang terdaftar dalam sistem.</p>
                      </div>

                      <div className="field">
                        <label htmlFor="admin-pin">PIN Admin</label>
                        <div className="relative">
                          <KeyRound size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                          <input
                            id="admin-pin"
                            name="pin"
                            type="password"
                            inputMode="numeric"
                            autoComplete="off"
                            maxLength={4}
                            pattern="[0-9]*"
                            className="input pl-10 tracking-[0.4em]"
                            placeholder="••••"
                            value={pin}
                            onChange={(event) => {
                              setPin(event.target.value.replace(/\D/g, "").slice(0, 4));
                              if (pinError) setPinError("");
                            }}
                            aria-invalid={pinError ? "true" : undefined}
                            aria-describedby={pinError ? "admin-pin-error admin-pin-hint" : "admin-pin-hint"}
                            disabled={adminBusy}
                          />
                        </div>
                        {pinError ? (
                          <p id="admin-pin-error" className="field-error" role="alert">
                            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                            {pinError}
                          </p>
                        ) : null}
                        <p id="admin-pin-hint" className="field-hint">
                          PIN demo:{" "}
                          <button
                            type="button"
                            onClick={() => {
                              setPin("1234");
                              setPinError("");
                            }}
                            className="font-mono font-semibold text-accent-text underline underline-offset-2"
                          >
                            1234
                          </button>{" "}
                          — klik untuk mengisi otomatis.
                        </p>
                      </div>
                    </div>

                    {adminError && (
                      <p className="field-error mt-4" role="alert">
                        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {adminError}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="btn btn-primary btn-lg btn-block mt-6"
                      aria-busy={adminBusy}
                      disabled={adminBusy || dealersLoading || Boolean(dealersError)}
                    >
                      {adminBusy ? <LoaderCircle size={19} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={19} aria-hidden="true" />}
                      {adminBusy ? "Memverifikasi…" : "Masuk ke dashboard dealer"}
                    </button>

                    <p className="mt-4 flex items-start gap-2 text-[length:var(--step--1)] leading-relaxed text-ink-3">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                      Prototipe: verifikasi PIN demo. Untuk produksi, ganti dengan autentikasi staf dealer dan sesi terenkripsi.
                    </p>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-line px-5 py-4 text-[length:var(--step--2)] text-ink-3 sm:px-8">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 H-D Service Hub Indonesia · Sistem informasi layanan servis</p>
            <p>Prototipe internal · Bukan situs resmi Harley-Davidson Motor Company</p>
          </div>
        </footer>
      </section>
    </div>
  );
}
