import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminStockClient } from "./stock-client";

export const metadata: Metadata = {
  title: "Stok Suku Cadang",
  description: "Pantau stok fisik, stok dipesan, stok bebas, dan ketersediaan suku cadang lintas dealer resmi.",
};

export default function AdminStockPage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[50vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat data stok…</p>
        </div>
      }
    >
      <AdminStockClient />
    </Suspense>
  );
}
