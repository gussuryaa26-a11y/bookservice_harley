import { Suspense } from "react";
import type { Metadata } from "next";
import { RiderBookingsClient } from "./bookings-client";

export const metadata: Metadata = {
  title: "Booking Saya",
  description: "Pantau booking servis aktif dan riwayat servis Harley-Davidson Anda.",
};

export default function RiderBookingsPage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[60vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat booking…</p>
        </div>
      }
    >
      <RiderBookingsClient />
    </Suspense>
  );
}
