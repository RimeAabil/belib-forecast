// Links: one station per address (?station=...), and directions in map apps.

const PARAM = "station";

// The station named in the page address, if any
export function stationFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get(PARAM);
}

// Keep the page address in step with the open station, without adding history entries
export function setStationInUrl(adresse: string | null) {
  const url = new URL(window.location.href);
  if (adresse) url.searchParams.set(PARAM, adresse);
  else url.searchParams.delete(PARAM);
  window.history.replaceState(null, "", url);
}

export function stationLink(adresse: string): string {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set(PARAM, adresse);
  return url.toString();
}

export function googleMapsDirections(lat: number, lon: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving`;
}

export function wazeDirections(lat: number, lon: number): string {
  return `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
}

// Copy a link; returns whether it worked
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
