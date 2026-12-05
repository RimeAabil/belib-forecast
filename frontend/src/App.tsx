import { useEffect, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

// Same shapes as the Pydantic models in the API
type Station = {
  adresse: string;
  arrondissement: string | null;
  lat: number;
  lon: number;
  total: number;
  available: number;
  occupied: number;
  out_of_service: number;
  max_power_kw: number | null;
  connectors: string[];
  fast_total: number;
  fast_available: number;
};

type HourlyActivity = { hour: number; avg_arrivals: number };

const API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";
const REFRESH_MS = 60_000; // 1 minute
const FAST_KW = 43;
const CONNECTORS = ["Type 2", "CCS", "CHAdeMO", "Type 3", "Domestic"];
const NAVY = "#1e3a5f";
const RED = "#c0392b";

function colorFor(s: Station) {
  if (s.available > 0) return "#16a34a"; // green: at least one free
  if (s.occupied > 0) return "#dc2626"; // red: all working points busy
  return "#9ca3af"; // grey: nothing working
}

// History changes slowly: keep each station's result for the whole visit
const activityCache = new Map<string, HourlyActivity[]>();

function ActivityChart({ adresse }: { adresse: string }) {
  const [data, setData] = useState<HourlyActivity[] | null>(
    activityCache.get(adresse) ?? null
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activityCache.has(adresse)) return; // already loaded once
    const controller = new AbortController();

    fetch(
      `${API_URL}/stations/activity?adresse=${encodeURIComponent(adresse)}`,
      { signal: controller.signal }
    )
      .then((res) => {
        if (!res.ok) throw new Error(`API error ${res.status}`);
        return res.json();
      })
      .then((result: HourlyActivity[]) => {
        activityCache.set(adresse, result);
        setData(result);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });

    return () => controller.abort(); // popup closed before the answer arrived
  }, [adresse]);

  if (error) return <small style={{ color: RED }}>History unavailable ({error})</small>;
  if (!data) return <small style={{ color: "#6b7280" }}>Loading history…</small>;

  const max = Math.max(...data.map((d) => d.avg_arrivals), 0.01);
  const perDay = data.reduce((n, d) => n + d.avg_arrivals, 0);
  const nowHour = new Date().getHours();
  const HEIGHT = 48;

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, color: "#374151", marginBottom: 6 }}>
        Typical arrivals per hour · about {Math.round(perDay)} per day
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: HEIGHT }}>
        {data.map((d) => (
          <div
            key={d.hour}
            title={`${d.hour} h: ${d.avg_arrivals} arrivals on average`}
            style={{
              flex: 1,
              height: Math.max(2, (d.avg_arrivals / max) * HEIGHT),
              background: d.hour === nowHour ? RED : NAVY,
              borderRadius: 1,
            }}
          />
        ))}
      </div>
      <div style={{ position: "relative", height: 14, fontSize: 10, color: "#6b7280" }}>
        {[0, 6, 12, 18].map((h) => (
          <span key={h} style={{ position: "absolute", left: `${(h / 24) * 100}%` }}>
            {h} h
          </span>
        ))}
      </div>
      <div style={{ fontSize: 10, color: "#6b7280", marginTop: 2 }}>
        <span style={{ color: RED }}>■</span> now · averaged over the collected days
      </div>
    </div>
  );
}

function ChargerInfo({ s, fastOnly }: { s: Station; fastOnly: boolean }) {
  if (s.max_power_kw === null) {
    return <small style={{ color: "#6b7280" }}>Charger details unavailable</small>;
  }
  return (
    <div style={{ marginTop: 6, fontSize: 12, color: "#374151" }}>
      Up to <strong>{s.max_power_kw} kW</strong>
      {s.fast_total > 0 && !fastOnly && (
        <>
          {" · "}
          <strong>
            {s.fast_available} / {s.fast_total}
          </strong>{" "}
          fast charger{s.fast_total > 1 ? "s" : ""} free
        </>
      )}
      <br />
      <small style={{ color: "#6b7280" }}>Connectors: {s.connectors.join(", ")}</small>
    </div>
  );
}

export default function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [connector, setConnector] = useState(""); // "" = any connector
  const [fastOnly, setFastOnly] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (connector) params.set("connector", connector);
    if (fastOnly) params.set("min_power", String(FAST_KW));
    const query = params.toString();
    const url = `${API_URL}/stations${query ? `?${query}` : ""}`;

    const load = () => {
      fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error(`API error ${res.status}`);
          return res.json();
        })
        .then((data: Station[]) => {
          setStations(data);
          setError(null);
          setUpdatedAt(new Date());
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    };

    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id); // filters changed or page closed
  }, [connector, fastOnly]);

  const available = stations.reduce((n, s) => n + s.available, 0);
  const total = stations.reduce((n, s) => n + s.total, 0);
  const pointsLabel = fastOnly ? "fast points" : "points";

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <header
        style={{
          padding: "10px 16px",
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          alignItems: "center",
        }}
      >
        <div>
          <strong>Belib' Forecast</strong>{" — "}
          {loading
            ? "Loading…"
            : error
              ? `Error: ${error}`
              : `${available} / ${total} ${pointsLabel} available in ${stations.length} stations`}
          {updatedAt && (
            <small style={{ marginLeft: 12, color: "#6b7280" }}>
              updated {updatedAt.toLocaleTimeString("fr-FR")}
            </small>
          )}
        </div>

        <label style={{ fontSize: 14 }}>
          Connector{" "}
          <select value={connector} onChange={(e) => setConnector(e.target.value)}>
            <option value="">Any</option>
            {CONNECTORS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label style={{ fontSize: 14 }}>
          <input
            type="checkbox"
            checked={fastOnly}
            onChange={(e) => setFastOnly(e.target.checked)}
          />{" "}
          Fast chargers only ({FAST_KW} kW+)
        </label>
      </header>

      <MapContainer center={[48.8566, 2.3522]} zoom={12} style={{ flex: 1 }}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {stations.map((s) => (
          <CircleMarker
            key={s.adresse}
            center={[s.lat, s.lon]}
            radius={4 + 2 * Math.sqrt(s.total)}
            pathOptions={{ color: colorFor(s), fillOpacity: 0.8 }}
          >
            <Popup minWidth={260}>
              <strong>{s.adresse}</strong>
              <br />
              {s.available} / {s.total} {pointsLabel} available
              <br />
              <small>
                {s.occupied} charging · {s.out_of_service} out of service
              </small>
              <ChargerInfo s={s} fastOnly={fastOnly} />
              <ActivityChart adresse={s.adresse} />
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
