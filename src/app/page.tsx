import { redirect } from "next/navigation";

// Sistem ini tidak memiliki landing page pemasaran. Alur masuk selalu dimulai dari halaman login.
export default function RootPage() {
  redirect("/masuk");
}
