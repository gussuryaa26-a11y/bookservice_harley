"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { useSession, type Role } from "@/components/providers";

export function PageLoading({ label = "Memuat data…" }: { label?: string }) {
  return (
    <div className="container-hd flex min-h-[52vh] flex-col items-center justify-center gap-[var(--space-xs)]" role="status" aria-live="polite">
      <LoaderCircle size={28} className="animate-spin text-accent-text" aria-hidden="true" />
      <p className="mono-label uppercase">{label}</p>
    </div>
  );
}

export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const { hydrated, role: currentRole } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!hydrated || currentRole === role) return;
    if (!currentRole) {
      // Sesi kosong / baru keluar: selalu kembali ke halaman login bersih.
      router.replace("/masuk");
      return;
    }
    // Sudah login dengan peran lain: arahkan ke login peran yang diminta dan simpan tujuan.
    router.replace(`/masuk?peran=${role}&next=${encodeURIComponent(pathname)}`);
  }, [hydrated, currentRole, role, router, pathname]);

  if (!hydrated || currentRole !== role) {
    return <PageLoading label={hydrated ? "Mengalihkan ke halaman masuk…" : "Menyiapkan sesi…"} />;
  }

  return <>{children}</>;
}
