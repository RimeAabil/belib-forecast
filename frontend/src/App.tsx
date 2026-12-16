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
  out_of_service_share: number | null;
  reliability: "reliable" | "sometimes" | "often" | null;
};

type HourlyAvailability = { hour: number; p_free: number; n_obs: number };
type DayType = "weekday" | "weekend";
type StationProfile = {
  adresse: string;
  weekday: HourlyAvailability[];
  weekend: HourlyAvailability[];
};

// Arrival time chosen by the driver: 0 = now (live status), else minutes ahead
type Arrival = 0 | 15 | 30 | 60;
type StationForecast = { adresse: string; horizon_min: number; p_free: number };

const API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";
const REFRESH_MS = 60_000; // 1 minute
const FAST_KW = 43;
const CONNECTORS = ["Type 2", "CCS", "CHAdeMO", "Type 3", "Domestic"];
const NAVY = "#1e3a5f";
const RED = "#c0392b";

const GREEN = "#16a34a";
const AMBER = "#d97706";
const BUSY_RED = "#dc2626";
const GREY = "#9ca3af";

// Live colours: what the station looks like right now
function colorFor(s: Station) {
  if (s.available > 0) return GREEN; // at least one free
  if (s.occupied > 0) return BUSY_RED; // all working points busy
  return GREY; // nothing working
}

// Forecast colours: how likely a free charger is when the driver arrives
function forecastColor(p: number | undefined) {
  if (p === undefined) return GREY; // no forecast (nothing working)
  if (p >= 0.8) return GREEN; // very likely
  if (p >= 0.5) return AMBER; // uncertain
  return BUSY_RED; // unlikely
}

const ARRIVALS: { value: Arrival; label: string }[] = [
  { value: 0, label: "Now" },
  { value: 15, label: "In 15 min" },
  { value: 30, label: "In 30 min" },
  { value: 60, label: "In 1 hour" },
];

// Profiles change slowly (recomputed hourly): keep each station's result for the visit
const profileCache = new Map<string, StationProfile>();

const RELIABILITY_TEXT = {
  reliable: { label: "Reliable", color: "#15803d" },
  sometimes: { label: "Sometimes out of service", color: "#b45309" },
  often: { label: "Often out of service", color: RED },
};

function ReliabilityBadge({ s }: { s: Station }) {
  if (s.reliability === null || s.out_of_service_share === null) return null;
  const { label, color } = RELIABILITY_TEXT[s.reliability];
  const pct = Math.round(s.out_of_service_share * 100);
  return (
    <div style={{ marginTop: 6, fontSize: 12 }}>
      <strong style={{ color }}>{label}</strong>{" "}
      <small style={{ color: "#6b7280" }}>
        · out of service {pct}% of the time, last 7 days
      </small>
    </div>
  );
}

function AvailabilityChart({ adresse }: { adresse: string }) {
  const today = new Date().getDay(); // 0 = Sunday, 6 = Saturday
  const todayType: DayType = today === 0 || today === 6 ? "weekend" : "weekday";

  const [profile, setProfile] = useState<StationProfile | null>(
    profileCache.get(adresse) ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [dayType, setDayType] = useState<DayType>(todayType);

  useEffect(() => {
    if (profileCache.has(adresse)) return; // already loaded once
    const controller = new AbortController();

    fetch(`${API_URL}/stations/profile?adresse=${encodeURIComponent(adresse)}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`API error ${res.status}`);
        return res.json();
      })
      .then((result: StationProfile) => {
        profileCache.set(adresse, result);
        setProfile(result);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });

    return () => controller.abort(); // popup closed before the answer arrived
  }, [adresse]);

  if (error) return <small style={{ color: RED }}>Best times unavailable ({error})</small>;
  if (!profile) return <small style={{ color: "#6b7280" }}>Loading best times…</small>;

  const hours = profile[dayType];
  if (hours.length === 0) {
    return <small style={{ color: "#6b7280" }}>Not enough data yet for this day type</small>;
  }

  const byHour = new Map(hours.map((h) => [h.hour, h.p_free]));
  const best = [...hours].sort((a, b) => b.p_free - a.p_free)[0];
  const worst = [...hours].sort((a, b) => a.p_free - b.p_free)[0];
  const nowHour = new Date().getHours();
  const HEIGHT = 48;

  const tab = (type: DayType, label: string) => (
    <button
      onClick={() => setDayType(type)}
      style={{
        fontSize: 11,
        padding: "2px 8px",
        marginRight: 4,
        border: `1px solid ${NAVY}`,
        borderRadius: 4,
        background: dayType === type ? NAVY : "white",
        color: dayType === type ? "white" : NAVY,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, color: "#374151", marginBottom: 6 }}>
        Chance of finding a free charger, by hour
      </div>
      <div style={{ marginBottom: 6 }}>
        {tab("weekday", "Weekdays")}
        {tab("weekend", "Weekend")}
      </div>

      {/* Bars: full height = 100% chance */}
      <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: HEIGHT }}>
        {Array.from({ length: 24 }, (_, hour) => {
          const p = byHour.get(hour);
          const isNow = hour === nowHour && dayType === todayType;
          return (
            <div
              key={hour}
              title={p === undefined ? `${hour} h: no data` : `${hour} h: ${Math.round(p * 100)}%`}
              style={{
                flex: 1,
                height: p === undefined ? 1 : Math.max(2, p * HEIGHT),
                background: p === undefined ? "#e5e7eb" : isNow ? RED : NAVY,
                borderRadius: 1,
              }}
            />
          );
        })}
      </div>
      <div style={{ position: "relative", height: 14, fontSize: 10, color: "#6b7280" }}>
        {[0, 6, 12, 18].map((h) => (
          <span key={h} style={{ position: "absolute", left: `${(h / 24) * 100}%` }}>
            {h} h
          </span>
        ))}
      </div>

      <div style={{ fontSize: 11, color: "#374151", marginTop: 4 }}>
        Best time to come: <strong>{best.hour} h</strong> (
        {Math.round(best.p_free * 100)}% chance of a free charger)
        <br />
        Busiest time: <strong>{worst.hour} h</strong> ({Math.round(worst.p_free * 100)}%
        chance)
      </div>
      <div style={{ fontSize: 10, color: "#6b7280", marginTop: 2 }}>
        <span style={{ color: RED }}>■</span> current hour · based on past days
      </div>
    </div>
  );
}

function ForecastLine({
  p,
  arrival,
  filtered,
}: {
  p: number | undefined;
  arrival: Arrival;
  filtered: boolean;
}) {
  if (arrival === 0) return null;
  const when = arrival === 60 ? "1 hour" : `${arrival} min`;
  if (p === undefined) {
    return (
      <div style={{ marginTop: 6, fontSize: 12, color: "#6b7280" }}>
        No forecast for this station
      </div>
    );
  }
  return (
    <div style={{ marginTop: 6, fontSize: 12, color: "#374151" }}>
      If you arrive in {when}:{" "}
      <strong style={{ color: forecastColor(p) }}>{Math.round(p * 100)}% chance</strong> of a
      free charger
      {filtered && (
        <>
          <br />
          <small style={{ color: "#6b7280" }}>(any charger at this station, filters not applied)</small>
        </>
      )}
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
  const [arrival, setArrival] = useState<Arrival>(0);
  const [forecasts, setForecasts] = useState<Map<string, number>>(new Map());
  const [forecastError, setForecastError] = useState<string | null>(null);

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

  // Forecasts for the chosen arrival time, refreshed every minute
  useEffect(() => {
    if (arrival === 0) return; // "Now": the live status is enough
    const controller = new AbortController();

    const load = () => {
      fetch(`${API_URL}/forecast?horizon=${arrival}`, { signal: controller.signal })
        .then((res) => {
          if (res.status === 503) throw new Error("model not trained yet");
          if (!res.ok) throw new Error(`API error ${res.status}`);
          return res.json();
        })
        .then((data: StationForecast[]) => {
          setForecasts(new Map(data.map((f) => [f.adresse, f.p_free])));
          setForecastError(null);
        })
        .catch((e) => {
          if (e.name !== "AbortError") setForecastError(e.message);
        });
    };

    setForecasts(new Map()); // don't show the previous arrival time's numbers
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      clearInterval(id);
      controller.abort();
    };
  }, [arrival]);

  const showForecast = arrival !== 0 && forecastError === null;
  const filtered = connector !== "" || fastOnly;
  const likely = stations.filter((s) => (forecasts.get(s.adresse) ?? 0) >= 0.8).length;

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
              : showForecast
                ? `${likely} of ${stations.length} stations very likely to have a free charger when you arrive`
                : `${available} / ${total} ${pointsLabel} available in ${stations.length} stations`}
          {updatedAt && (
            <small style={{ marginLeft: 12, color: "#6b7280" }}>
              updated {updatedAt.toLocaleTimeString("fr-FR")}
            </small>
          )}
        </div>

        <div style={{ fontSize: 14 }}>
          Arriving:{" "}
          {ARRIVALS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setArrival(value)}
              style={{
                fontSize: 13,
                padding: "2px 10px",
                marginRight: 4,
                border: `1px solid ${NAVY}`,
                borderRadius: 4,
                background: arrival === value ? NAVY : "white",
                color: arrival === value ? "white" : NAVY,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
          {arrival !== 0 && forecastError && (
            <small style={{ marginLeft: 8, color: RED }}>
              Forecasts unavailable ({forecastError}), showing live status
            </small>
          )}
          {showForecast && (
            <small style={{ marginLeft: 8, color: "#6b7280" }}>
              <span style={{ color: GREEN }}>●</span> 80%+{" "}
              <span style={{ color: AMBER }}>●</span> 50–80%{" "}
              <span style={{ color: BUSY_RED }}>●</span> under 50%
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
            pathOptions={{
              color: showForecast ? forecastColor(forecasts.get(s.adresse)) : colorFor(s),
              fillOpacity: 0.8,
            }}
          >
            <Popup minWidth={260}>
              <strong>{s.adresse}</strong>
              <br />
              {s.available} / {s.total} {pointsLabel} available
              <br />
              <small>
                {s.occupied} charging · {s.out_of_service} out of service
              </small>
              {showForecast && (
                <ForecastLine p={forecasts.get(s.adresse)} arrival={arrival} filtered={filtered} />
              )}
              <ChargerInfo s={s} fastOnly={fastOnly} />
              <ReliabilityBadge s={s} />
              <AvailabilityChart adresse={s.adresse} />
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
