export interface HomeArea {
  id: string;
  city: string;
  province: string;
  island: string;
  latitude: number;
  longitude: number;
}

/**
 * Daftar kota/area tempat tinggal rider untuk rekomendasi dealer terdekat.
 * Koordinat berupa pusat kota/area (perkiraan) dan dipakai untuk menghitung jarak garis lurus
 * (haversine) ke dealer resmi. `island` membatasi rekomendasi hanya ke dealer di pulau yang sama.
 * Dapat diperluas tanpa mengubah skema database.
 */
export const HOME_AREAS: HomeArea[] = [
  { id: "jakarta-selatan", city: "Jakarta Selatan", province: "DKI Jakarta", island: "Jawa", latitude: -6.2615, longitude: 106.8106 },
  { id: "jakarta-barat", city: "Jakarta Barat", province: "DKI Jakarta", island: "Jawa", latitude: -6.1683, longitude: 106.7588 },
  { id: "jakarta-timur", city: "Jakarta Timur", province: "DKI Jakarta", island: "Jawa", latitude: -6.2251, longitude: 106.9004 },
  { id: "jakarta-utara", city: "Jakarta Utara", province: "DKI Jakarta", island: "Jawa", latitude: -6.1384, longitude: 106.8636 },
  { id: "tangerang", city: "Tangerang", province: "Banten", island: "Jawa", latitude: -6.1781, longitude: 106.6319 },
  { id: "bekasi", city: "Bekasi", province: "Jawa Barat", island: "Jawa", latitude: -6.2383, longitude: 106.9756 },
  { id: "depok", city: "Depok", province: "Jawa Barat", island: "Jawa", latitude: -6.4025, longitude: 106.7942 },
  { id: "bogor", city: "Bogor", province: "Jawa Barat", island: "Jawa", latitude: -6.5971, longitude: 106.806 },
  { id: "bandung", city: "Bandung", province: "Jawa Barat", island: "Jawa", latitude: -6.9175, longitude: 107.6191 },
  { id: "cimahi", city: "Cimahi", province: "Jawa Barat", island: "Jawa", latitude: -6.8722, longitude: 107.5425 },
  { id: "semarang", city: "Semarang", province: "Jawa Tengah", island: "Jawa", latitude: -6.9932, longitude: 110.4203 },
  { id: "solo", city: "Solo (Surakarta)", province: "Jawa Tengah", island: "Jawa", latitude: -7.5755, longitude: 110.8243 },
  { id: "yogyakarta", city: "Yogyakarta", province: "DI Yogyakarta", island: "Jawa", latitude: -7.7956, longitude: 110.3695 },
  { id: "surabaya", city: "Surabaya", province: "Jawa Timur", island: "Jawa", latitude: -7.2575, longitude: 112.7521 },
  { id: "sidoarjo", city: "Sidoarjo", province: "Jawa Timur", island: "Jawa", latitude: -7.4726, longitude: 112.7098 },
  { id: "gresik", city: "Gresik", province: "Jawa Timur", island: "Jawa", latitude: -7.1567, longitude: 112.6555 },
  { id: "malang", city: "Malang", province: "Jawa Timur", island: "Jawa", latitude: -7.9666, longitude: 112.6326 },
  { id: "denpasar", city: "Denpasar", province: "Bali", island: "Bali", latitude: -8.6705, longitude: 115.2126 },
  { id: "jimbaran", city: "Jimbaran", province: "Bali", island: "Bali", latitude: -8.7907, longitude: 115.165 },
  { id: "medan", city: "Medan", province: "Sumatera Utara", island: "Sumatera", latitude: 3.5952, longitude: 98.6722 },
  { id: "palembang", city: "Palembang", province: "Sumatera Selatan", island: "Sumatera", latitude: -2.9761, longitude: 104.7754 },
  { id: "makassar", city: "Makassar", province: "Sulawesi Selatan", island: "Sulawesi", latitude: -5.1477, longitude: 119.4327 },
  { id: "balikpapan", city: "Balikpapan", province: "Kalimantan Timur", island: "Kalimantan", latitude: -1.2379, longitude: 116.8529 },
];

export function findHomeArea(areaId: string | null | undefined): HomeArea | null {
  if (!areaId) return null;
  return HOME_AREAS.find((area) => area.id === areaId) ?? null;
}
