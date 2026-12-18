// Places and distances: address search (French national address service) and
// distances computed in the browser. Nothing about the user is sent to our API.

export type Place = { label: string; detail: string; lat: number; lon: number };

const GEOCODER = "https://data.geopf.fr/geocodage/search";
const PARIS = { lat: 48.8566, lon: 2.3522 };

// Address and place suggestions, biased towards Paris (IGN Géoplateforme, free, no key)
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query,
    limit: "5",
    autocomplete: "1",
    lat: String(PARIS.lat),
    lon: String(PARIS.lon),
  });
  const res = await fetch(`${GEOCODER}?${params}`, { signal });
  if (!res.ok) throw new Error(`address search error ${res.status}`);
  const data = (await res.json()) as {
    features: {
      geometry: { coordinates: [number, number] };
      properties: { label: string; name?: string; city?: string; context?: string };
    }[];
  };
  return data.features.map((f) => ({
    label: f.properties.name ?? f.properties.label,
    detail: [f.properties.city, f.properties.context].filter(Boolean).join(", "),
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
}

// Straight-line distance in metres (haversine)
export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

// Walking time at about 4.8 km/h, rounded to the minute
export function walkMinutes(m: number): number {
  return Math.max(1, Math.round(m / 80));
}

// Ask the browser for the user's position (only when they press the button)
export function locateMe(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("location is not available in this browser"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) =>
        reject(
          new Error(err.code === err.PERMISSION_DENIED ? "location permission denied" : "location unavailable")
        ),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  });
}
