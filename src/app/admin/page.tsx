import type { Metadata } from "next";
import { AdminClient } from "./admin-client";

export const metadata: Metadata = {
  title: "Ringkasan Dealer",
  description: "Dashboard KPI dan antrean prioritas untuk Admin Dealer Harley-Davidson Indonesia.",
};

export default function AdminPage() {
  return <AdminClient />;
}
