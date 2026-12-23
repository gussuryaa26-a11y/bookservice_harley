import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminQueueClient } from "./antrean-client";

export const metadata: Metadata = {
  title: "Antrean Work Order",
  description: "Kelola antrean booking dan work order dealer berdasarkan status, jadwal, dan prioritas tindakan.",
};

export default function AdminQueuePage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[50vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat antrean…</p>
        </div>
      }
    >
      <AdminQueueClient />
    </Suspense>
  );
}
