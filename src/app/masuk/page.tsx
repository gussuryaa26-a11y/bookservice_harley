import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginClient } from "./login-client";

export const metadata: Metadata = {
  title: "Masuk",
  description: "Pilih peran Rider atau Admin Dealer untuk masuk ke H-D Service Hub Indonesia.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[60vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat halaman masuk…</p>
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
