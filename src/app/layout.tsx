import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, IBM_Plex_Mono } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { AppProviders } from "@/components/providers";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "H-D Service Hub Indonesia — Sistem Informasi Layanan Servis",
    template: "%s · H-D Service Hub Indonesia",
  },
  description:
    "Sistem informasi layanan servis Harley-Davidson Indonesia: garasi VIN, booking servis, peta dealer resmi, pelacakan status servis, dan dashboard dealer.",
  keywords: ["Harley-Davidson Indonesia", "sistem servis motor", "booking servis", "dealer resmi", "status servis", "VIN tracker"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2efe9" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0c" },
  ],
};

const themeScript = `
(function () {
  try {
    var stored = localStorage.getItem('hd-theme');
    var theme = stored === 'light' || stored === 'dark'
      ? stored
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${barlow.variable} ${barlowCondensed.variable} ${plexMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-base font-sans text-ink antialiased">
        <AppProviders>
          <a href="#main" className="skip-link">
            Lewati ke konten utama
          </a>
          <main id="main" tabIndex={-1} className="flex min-h-dvh flex-1 flex-col outline-none">
            {children}
          </main>
        </AppProviders>
      </body>
    </html>
  );
}
