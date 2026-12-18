// The map: one custom marker per station, coloured by live status or prediction.
import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Station } from "../lib/api";
import type { Tone } from "../lib/status";

type Props = {
  stations: Station[];
  origin: { lat: number; lon: number; label: string } | null;
  toneOf: (s: Station) => Tone;
  selected: string | null;
  onSelect: (adresse: string | null) => void;
  children?: React.ReactNode; // overlays (legend, loading)
};

// Marker icons are cached: one per (colour, size, selected) combination
const iconCache = new Map<string, L.DivIcon>();

function markerIcon(tone: Tone, total: number, selected: boolean): L.DivIcon {
  const size = Math.round(Math.min(30, 14 + 2.2 * Math.sqrt(total))) + (selected ? 8 : 0);
  const key = `${tone}-${size}-${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: "", // no default Leaflet styling
      html: `<span class="pin tone-${tone}${selected ? " is-selected" : ""}" style="width:${size}px;height:${size}px"><span class="pin__core"></span></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

// The searched place: a navy target, distinct from the stations
const originIcon = L.divIcon({
  className: "",
  html: '<span class="origin"><span class="origin__core"></span></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

// Move the map to the searched place
function FlyToOrigin({ origin }: { origin: Props["origin"] }) {
  const map = useMap();
  useEffect(() => {
    if (!origin) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.flyTo([origin.lat, origin.lon], Math.max(map.getZoom(), 15), {
      animate: !reduce,
      duration: 0.8,
    });
  }, [origin, map]);
  return null;
}

// Bring the selected station into view if it is off screen
function KeepSelectedInView({ station }: { station: Station | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (station && !map.getBounds().pad(-0.1).contains([station.lat, station.lon])) {
      map.panTo([station.lat, station.lon]);
    }
  }, [station, map]);
  return null;
}

// Clicking the empty map closes the station panel
function ClickAway({ onSelect }: { onSelect: Props["onSelect"] }) {
  useMapEvents({ click: () => onSelect(null) });
  return null;
}

// The map gets narrower when the side panel opens: tell Leaflet to recompute
function ResizeOnPanel({ open }: { open: boolean }) {
  const map = useMap();
  useEffect(() => {
    const id = setTimeout(() => map.invalidateSize(), 220);
    return () => clearTimeout(id);
  }, [open, map]);
  return null;
}

export default function StationMap({
  stations,
  origin,
  toneOf,
  selected,
  onSelect,
  children,
}: Props) {
  // Draw the selected station last, so it sits on top of its neighbours
  const ordered = useMemo(
    () =>
      [...stations].sort((a, b) => Number(a.adresse === selected) - Number(b.adresse === selected)),
    [stations, selected]
  );

  return (
    <div className="map-card">
      <MapContainer
        center={[48.8566, 2.3522]}
        zoom={12}
        className="map"
        zoomControl={false}
        attributionControl={true}
      >
        {/* OpenStreetMap tiles: free, no key; softened in styles.css (.leaflet-tile-pane) */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <ZoomTopRight />
        <ClickAway onSelect={onSelect} />
        <ResizeOnPanel open={selected !== null || origin !== null} />
        <FlyToOrigin origin={origin} />
        <KeepSelectedInView station={stations.find((s) => s.adresse === selected)} />
        {origin && (
          <Marker
            position={[origin.lat, origin.lon]}
            icon={originIcon}
            zIndexOffset={2000}
            interactive={false}
            keyboard={false}
          />
        )}
        {ordered.map((s) => {
          const isSelected = s.adresse === selected;
          return (
            <Marker
              key={s.adresse}
              position={[s.lat, s.lon]}
              icon={markerIcon(toneOf(s), s.total, isSelected)}
              zIndexOffset={isSelected ? 1000 : 0}
              keyboard={true}
              title={s.adresse}
              eventHandlers={{ click: () => onSelect(s.adresse) }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={1} className="pin-tooltip">
                {s.adresse}
              </Tooltip>
            </Marker>
          );
        })}
      </MapContainer>
      {children}
    </div>
  );
}

// Zoom buttons at the top right, away from the legend
function ZoomTopRight() {
  const map = useMap();
  useEffect(() => {
    const zoom = L.control.zoom({ position: "topright" });
    zoom.addTo(map);
    return () => {
      zoom.remove();
    };
  }, [map]);
  return null;
}
