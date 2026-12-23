import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export default function BookingLayout({ children }: { children: ReactNode }) {
  return <AppShell role="rider">{children}</AppShell>;
}
