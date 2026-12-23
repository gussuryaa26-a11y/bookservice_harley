import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export default function GarasiLayout({ children }: { children: ReactNode }) {
  return <AppShell role="rider">{children}</AppShell>;
}
