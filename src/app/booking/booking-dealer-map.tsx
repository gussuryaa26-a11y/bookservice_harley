"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { DealerListItem } from "@/lib/types";
import { formatDistanceKm, haversineKm } from "@/lib/geo";

export interface RiderHomePoint {
  city: string;
  island: string;
  latitude: number;
  longitude: number;
}

interface BookingDealerMapProps {
  dealers: DealerListItem[];
  /** Dealer terurut dari yang paling direkomendasikan (terdekat dari rumah). */
  orderedDealers: DealerListItem[];
  selectedId: string;
  recommendedIds: string[];
  home: RiderHomePoint | null;
  onSelect: (dealerId: string) => void;
  onTileError?: () => void;
}

const HOME_ICON_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/></svg>`;

function dealerIcon(label: string, selected: boolean, recommended: boolean) {
  return L.divIcon({
    className: "hd-pin",
    html: `<div class="hd-pin-inner${selected ? " is-selected" : ""}${recommended ? " is-recommended" : ""}"><span>${label}</span>${recommended ? '<i class="hd-pin-star">★</i>' : ""}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 36],
    popupAnchor: [4, -34],
  });
}

function homeIcon() {
  return L.divIcon({
    className: "hd-home-marker",
    html: `<div class="hd-home-pin">${HOME_ICON_SVG}<span>Rumah</span></div>`,
    iconSize: [86, 30],
    iconAnchor: [43, 28],
  });
}

/**
 * Tingkat zoom otomatis untuk area tempat tinggal:
 * kota dengan dealer dekat → zoom 11 (level kota), daerah pinggiran → 10, luar jaringan → 9.
 */
function zoomForHome(home: RiderHomePoint, dealers: DealerListItem[]): number {
  if (dealers.length === 0) return 11;
  const nearest = Math.min(
    ...dealers.map((dealer) => haversineKm(home.latitude, home.longitude, dealer.latitude, dealer.longitude)),
  );
  if (nearest <= 60) return 11;
  if (nearest <= 150) return 10;
  return 9;
}

function MapViewport({
  dealers,
  home,
  selected,
}: {
  dealers: DealerListItem[];
  home: RiderHomePoint | null;
  selected: DealerListItem | null;
}) {
  const map = useMap();

  // Fokus otomatis:
  // 1) dealer terpilih → zoom ke dealer;
  // 2) area tempat tinggal dipilih / dealer dikosongkan → zoom otomatis ke daerah tersebut;
  // 3) tanpa lokasi → tampilkan seluruh dealer.
  useEffect(() => {
    if (selected) {
      map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 12), { duration: 0.55 });
      return;
    }
    if (home) {
      map.flyTo([home.latitude, home.longitude], zoomForHome(home, dealers), { duration: 0.65 });
      return;
    }
    if (dealers.length > 0) {
      const bounds = L.latLngBounds(dealers.map((dealer) => [dealer.latitude, dealer.longitude] as [number, number]));
      map.fitBounds(bounds, { padding: [42, 42], maxZoom: 9 });
    }
  }, [selected, home, dealers, map]);

  // Publikasikan pusat & zoom peta ke atribut data container (untuk pengujian/otomasi).
  useEffect(() => {
    const container = map.getContainer();
    const report = () => {
      const center = map.getCenter();
      container.dataset.mapZoom = map.getZoom().toFixed(2);
      container.dataset.mapLat = center.lat.toFixed(4);
      container.dataset.mapLng = center.lng.toFixed(4);
    };
    report();
    map.on("moveend zoomend", report);
    return () => {
      map.off("moveend zoomend", report);
    };
  }, [map]);

  return null;
}

function TileErrorWatcher({ onTileError }: { onTileError?: () => void }) {
  const errors = useRef(0);
  useMapEvents({
    tileerror() {
      errors.current += 1;
      if (errors.current === 4) onTileError?.();
    },
  });
  return null;
}

export function BookingDealerMap({
  dealers,
  orderedDealers,
  selectedId,
  recommendedIds,
  home,
  onSelect,
  onTileError,
}: BookingDealerMapProps) {
  const selected = dealers.find((d) => d.id === selectedId) ?? null;
  const labelById = new Map(orderedDealers.map((dealer, index) => [dealer.id, String(index + 1)]));

  return (
    <MapContainer
      center={[-2.4, 118]}
      zoom={5}
      minZoom={4}
      maxZoom={17}
      scrollWheelZoom={false}
      className="h-full w-full"
      attributionControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapViewport dealers={dealers} home={home} selected={selected} />
      <TileErrorWatcher onTileError={onTileError} />

      {home && (
        <Marker position={[home.latitude, home.longitude]} icon={homeIcon()} zIndexOffset={600} interactive={false} />
      )}

      {orderedDealers.map((dealer) => {
        const isSelected = dealer.id === selectedId;
        const isRecommended = recommendedIds.includes(dealer.id);
        const distance = home ? haversineKm(home.latitude, home.longitude, dealer.latitude, dealer.longitude) : null;
        return (
          <Marker
            key={dealer.id}
            position={[dealer.latitude, dealer.longitude]}
            icon={dealerIcon(labelById.get(dealer.id) ?? "•", isSelected, isRecommended)}
            eventHandlers={{ click: () => onSelect(dealer.id) }}
            zIndexOffset={isSelected ? 1000 : isRecommended ? 300 : 0}
            keyboard
            alt={`${dealer.name}, ${dealer.city}${isRecommended ? " — direkomendasikan" : ""}`}
          >
            <Popup>
              <div style={{ minWidth: 230 }}>
                {isRecommended && (
                  <p style={{ margin: 0, fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--success)" }}>
                    ★ Rekomendasi Pulau {home?.island ?? ""} · {home?.city ?? "lokasi Anda"}
                  </p>
                )}
                {home && dealer.island !== home.island && (
                  <p style={{ margin: 0, fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--warning-text)" }}>
                    Luar Pulau {home.island} · bukan rekomendasi
                  </p>
                )}
                <p style={{ margin: "6px 0 0", fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 800, textTransform: "uppercase", lineHeight: 1 }}>
                  {dealer.shortName}
                </p>
                <p style={{ margin: "6px 0 0", color: "var(--ink-2)" }}>{dealer.name}</p>
                <p style={{ margin: "4px 0 0", color: "var(--ink-3)", fontSize: 13 }}>
                  {dealer.city} · kapasitas {dealer.slotCapacity} slot · {dealer.zoneLabel}
                </p>
                {distance !== null && (
                  <p style={{ margin: "8px 0 0", color: "var(--ink-2)", fontSize: 13 }}>
                    ± <strong style={{ color: "var(--ink)" }}>{formatDistanceKm(distance)}</strong> dari {home?.city}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onSelect(dealer.id)}
                  style={{
                    marginTop: 12,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minHeight: 40,
                    padding: "8px 14px",
                    background: isSelected ? "var(--ink)" : "var(--accent)",
                    color: isSelected ? "var(--base)" : "#111111",
                    border: "0",
                    fontWeight: 700,
                    fontSize: 12,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    cursor: "pointer",
                  }}
                >
                  {isSelected ? "Dealer terpilih" : "Pilih dealer ini"}
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
