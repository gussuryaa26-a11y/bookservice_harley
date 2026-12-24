import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminQueueClient } from "./antrean-client";

export const metadata: Metadata = {
  title: "Antrean Booking",
  description: "Kelola antrean booking dealer: scan QR check-in untuk mulai mengerjakan, batalkan sebelum dikerjakan, atau tandai selesai.",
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
