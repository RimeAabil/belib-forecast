// Types, constants and fetch helpers shared by the whole frontend.
// The types mirror the API's Pydantic models: keep them in sync with the backend.

export type Station = {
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

export type HourlyAvailability = { hour: number; p_free: number; n_obs: number };
export type DayType = "weekday" | "weekend";
export type StationProfile = {
  adresse: string;
  weekday: HourlyAvailability[];
  weekend: HourlyAvailability[];
};

// Arrival time chosen by the driver: 0 = now (live status), else minutes ahead
export type Arrival = 0 | 15 | 30 | 60;
export type StationForecast = { adresse: string; horizon_min: number; p_free: number };

export const API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";
export const REFRESH_MS = 60_000; // 1 minute
export const FAST_KW = 43;
export const CONNECTORS = ["Type 2", "CCS", "CHAdeMO", "Type 3", "Domestic"];

export const ARRIVALS: { value: Arrival; label: string; short: string }[] = [
  { value: 0, label: "Now", short: "Now" },
  { value: 15, label: "In 15 min", short: "15 min" },
  { value: 30, label: "In 30 min", short: "30 min" },
  { value: 60, label: "In 1 hour", short: "1 hour" },
];

export function arrivalText(arrival: Arrival): string {
  return arrival === 60 ? "1 hour" : `${arrival} min`;
}

// GET a JSON endpoint; a 503 from /forecast means no trained model yet
export async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { signal });
  if (res.status === 503 && path.startsWith("/forecast")) {
    throw new Error("model not available yet");
  }
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json() as Promise<T>;
}

// Several connectors: ?connector=CCS&connector=Type%202 (a station matches if it has any of them)
export function stationsPath(connectors: string[], fastOnly: boolean): string {
  const params = new URLSearchParams();
  for (const c of connectors) params.append("connector", c);
  if (fastOnly) params.set("min_power", String(FAST_KW));
  const query = params.toString();
  return `/stations${query ? `?${query}` : ""}`;
}

export function formatTime(d: Date | null): string {
  return d ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "—";
}
