const MOTORCYCLE_IMAGE_RULES: Array<{ pattern: RegExp; src: string }> = [
  { pattern: /road\s*glide/i, src: "/images/road-glide.png" },
  { pattern: /street\s*glide/i, src: "/images/street-glide.png" },
  { pattern: /pan\s*america/i, src: "/images/pan-america.png" },
  { pattern: /sportster/i, src: "/images/sportster-s.png" },
  { pattern: /fat\s*boy/i, src: "/images/fat-boy.png" },
];

/** Pilih foto motor yang sesuai nama model; null bila aset belum tersedia (pakai placeholder). */
export function getMotorcycleImage(model: string): string | null {
  return MOTORCYCLE_IMAGE_RULES.find((rule) => rule.pattern.test(model))?.src ?? null;
}
