import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Jangan menulis ulang AGENTS.md milik proyek saat `next dev` / `next build`.
  agentRules: false,
  images: {
    // Gambar motor disajikan dari aset lokal di /public/images.
    unoptimized: true,
  },
  experimental: {
    agentUpgrade: false,
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
