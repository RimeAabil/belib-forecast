// The map: one custom marker per station, coloured by live status or prediction.
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Station } from "../lib/api";
import type { Tone } from "../lib/status";

type Props = {
  stations: Station[];
  origin: { lat: number; lon: number; label: string } | null;
  toneOf: (s: Station) => Tone;
  labelOf: (s: Station) => string; // the figure shown in a pin when zoomed in
  tooltipOf: (s: Station) => string; // the status line under the address on hover
  focus: { adresse: string; n: number } | null; // fly to this station (from a list or a shared link)
  selected: string | null;
  onSelect: (adresse: string | null) => void;
  children?: React.ReactNode; // overlays (legend, loading)
};

// Zoomed out, pins are small dots so the city stays readable;
// zoomed in, they grow and show a figure (free points, or the chance in %)
const LABEL_ZOOM = 15;

function pinSize(total: number, zoom: number, selected: boolean): number {
  if (zoom >= LABEL_ZOOM) return selected ? 36 : 28;
  const base = Math.min(26, 12 + 2 * Math.sqrt(total));
  const scale = zoom <= 12 ? 0.6 : zoom === 13 ? 0.78 : 0.95;
  return Math.round(base * scale) + (selected ? 8 : 0);
}

// Marker icons are cached: one per (colour, size, selected, figure) combination
const iconCache = new Map<string, L.DivIcon>();

function markerIcon(tone: Tone, size: number, selected: boolean, label: string): L.DivIcon {
  const key = `${tone}-${size}-${selected}-${label}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const text = label ? `<span class="pin__label">${label}</span>` : "";
    icon = L.divIcon({
      className: "", // no default Leaflet styling
      html: `<span class="pin tone-${tone}${selected ? " is-selected" : ""}${label ? " has-label" : ""}" style="width:${size}px;height:${size}px"><span class="pin__core">${text}</span></span>`,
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
    const zoom = Math.max(map.getZoom(), 15);
    // On a phone the sheet covers the lower part of the map:
    // aim a little lower so the place lands in the visible strip at the top
    const phone = window.matchMedia("(max-width: 60rem)").matches;
    const shift = phone ? map.getSize().y * 0.32 : 0;
    const target = map.unproject(map.project([origin.lat, origin.lon], zoom).add([0, shift]), zoom);
    map.flyTo(target, zoom, { animate: !reduce, duration: 0.8 });
  }, [origin, map]);
  return null;
}

// Fly to a station opened from a list or a shared link, once it is loaded
function FocusStation({ focus, stations }: { focus: Props["focus"]; stations: Station[] }) {
  const map = useMap();
  const done = useRef<number | null>(null);
  const station = focus ? stations.find((s) => s.adresse === focus.adresse) : undefined;
  useEffect(() => {
    if (!focus || !station || done.current === focus.n) return;
    done.current = focus.n;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const zoom = Math.max(map.getZoom(), 15);
    // On a phone the sheet covers the lower part of the map: aim a little lower
    const phone = window.matchMedia("(max-width: 60rem)").matches;
    const shift = phone ? map.getSize().y * 0.32 : 0;
    const target = map.unproject(map.project([station.lat, station.lon], zoom).add([0, shift]), zoom);
    map.flyTo(target, zoom, { animate: !reduce, duration: 0.8 });
  }, [focus, station, map]);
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

// Report the zoom level, so pins can change size and show figures
function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return null;
}

// Recompute the map size when its container changes (sidebar, phone rotation)
function ResizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export default function StationMap({
  stations,
  origin,
  toneOf,
  labelOf,
  tooltipOf,
  focus,
  selected,
  onSelect,
  children,
}: Props) {
  const [zoom, setZoom] = useState(12);
  const showLabels = zoom >= LABEL_ZOOM;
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
        {/* OpenStreetMap tiles: free, no key; turned into a dark map in styles.css (.leaflet-tile-pane) */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <ZoomTopRight />
        <ClickAway onSelect={onSelect} />
        <ZoomWatcher onZoom={setZoom} />
        <ResizeWatcher />
        <FocusStation focus={focus} stations={stations} />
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
              icon={markerIcon(
                toneOf(s),
                pinSize(s.total, zoom, isSelected),
                isSelected,
                showLabels ? labelOf(s) : ""
              )}
              zIndexOffset={isSelected ? 1000 : 0}
              keyboard={true}
              title={s.adresse}
              eventHandlers={{ click: () => onSelect(s.adresse) }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={1} className="pin-tooltip">
                <span className="pin-tooltip__name">{s.adresse}</span>
                <span className={`pin-tooltip__status tone-text-${toneOf(s)}`}>{tooltipOf(s)}</span>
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
