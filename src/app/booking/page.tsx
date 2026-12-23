import { Suspense } from "react";
import type { Metadata } from "next";
import { BookingClient } from "./booking-client";

export const metadata: Metadata = {
  title: "Booking Servis",
  description:
    "Pilih motor, dealer resmi, paket servis, dan slot kedatangan. Booking dikirim ke Admin Dealer untuk dikonfirmasi, dipending, atau dibatalkan.",
};

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="container-hd flex min-h-[60vh] items-center justify-center">
          <p className="mono-label uppercase">Memuat halaman booking…</p>
        </div>
      }
    >
      <BookingClient />
    </Suspense>
  );
}
