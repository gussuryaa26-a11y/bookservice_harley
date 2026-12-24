"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { DealerListItem } from "@/lib/types";

interface DealerMapProps {
  dealers: DealerListItem[];
  selectedId: string | null;
  onSelect: (dealerId: string) => void;
  onTileError: () => void;
}

function pinIcon(index: number, selected: boolean) {
  return L.divIcon({
    className: "hd-pin",
    html: `<div class="hd-pin-inner${selected ? " is-selected" : ""}"><span>${index + 1}</span></div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 36],
    popupAnchor: [4, -34],
  });
}

function MapViewport({ dealers, selected }: { dealers: DealerListItem[]; selected: DealerListItem | null }) {
  const map = useMap();

  useEffect(() => {
    if (selected) {
      map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 12), { duration: 0.7 });
      return;
    }
    if (dealers.length > 0) {
      const bounds = L.latLngBounds(dealers.map((d) => [d.latitude, d.longitude] as [number, number]));
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 11 });
    }
  }, [dealers, selected, map]);

  return null;
}

function TileErrorWatcher({ onTileError }: { onTileError: () => void }) {
  const errors = useRef(0);
  useMapEvents({
    tileerror() {
      errors.current += 1;
      if (errors.current === 4) onTileError();
    },
  });
  return null;
}

export function DealerMap({ dealers, selectedId, onSelect, onTileError }: DealerMapProps) {
  const selected = dealers.find((d) => d.id === selectedId) ?? null;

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
      <MapViewport dealers={dealers} selected={selected} />
      <TileErrorWatcher onTileError={onTileError} />
      {dealers.map((dealer, index) => (
        <Marker
          key={dealer.id}
          position={[dealer.latitude, dealer.longitude]}
          icon={pinIcon(index, dealer.id === selectedId)}
          eventHandlers={{ click: () => onSelect(dealer.id) }}
          zIndexOffset={dealer.id === selectedId ? 1000 : 0}
          keyboard
          alt={`${dealer.name}, ${dealer.city}`}
        >
          <Popup>
            <div style={{ minWidth: 220 }}>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--accent-text)" }}>
                Dealer resmi · {dealer.city}
              </p>
              <p style={{ margin: "6px 0 0", fontFamily: "var(--font-display)", fontSize: 21, fontWeight: 800, textTransform: "uppercase", lineHeight: 1 }}>
                {dealer.shortName}
              </p>
              <p style={{ margin: "6px 0 0", color: "var(--ink-2)" }}>{dealer.name}</p>
              <p style={{ margin: "10px 0 0", color: "var(--ink-2)" }}>
                Sisa slot {dealer.availability.isClosed ? "—" : <strong style={{ color: "var(--ink)" }}>{dealer.availability.remainingSlots} dari {dealer.availability.totalSlots}</strong>} pada {dealer.availability.date}
              </p>
              <p style={{ margin: "4px 0 12px", color: "var(--ink-3)", fontSize: 13 }}>
                {dealer.availability.isClosed ? "Bengkel tutup pada tanggal ini." : `${dealer.hoursSummary} · ${dealer.zoneLabel}`}
              </p>
              <a
                href={`/booking?dealer=${dealer.id}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: 40,
                  padding: "8px 14px",
                  background: "var(--accent)",
                  color: "#111111",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                Booking di dealer ini
              </a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
