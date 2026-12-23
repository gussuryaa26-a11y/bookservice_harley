import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export default function DealerLayout({ children }: { children: ReactNode }) {
  // Peta dealer dapat diakses Rider maupun Admin Dealer; navigasi mengikuti sesi aktif.
  return <AppShell role="auto">{children}</AppShell>;
}
