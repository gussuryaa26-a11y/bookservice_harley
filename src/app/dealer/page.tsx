import { Suspense } from "react";
import type { Metadata } from "next";
import { DealerClient } from "./dealer-client";

export const metadata: Metadata = {
  title: "Dealer Resmi",
  description:
    "Temukan 6 dealer resmi Harley-Davidson di Indonesia melalui peta interaktif, lengkap dengan jam operasional dan sisa slot servis hari ini.",
};

export default function DealerPage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[60vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat peta dealer…</p>
        </div>
      }
    >
      <DealerClient />
    </Suspense>
  );
}
