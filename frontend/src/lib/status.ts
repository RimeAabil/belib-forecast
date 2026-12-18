// How a station is coloured and labelled, live or predicted.
import type { Station } from "./api";

export type Tone = "green" | "amber" | "red" | "grey";

// Keep in sync with the --green/--amber/--red/--grey variables in styles.css
export const TONE_COLOR: Record<Tone, string> = {
  green: "#16866A",
  amber: "#D99A36",
  red: "#D65B55",
  grey: "#A9B2B8",
};

// Live: what the station looks like right now
export function liveTone(s: Station): Tone {
  if (s.available > 0) return "green"; // at least one free
  if (s.occupied > 0) return "red"; // all working points busy
  return "grey"; // nothing working
}

// Predicted: how likely a free charger is when the driver arrives
export function forecastTone(p: number | undefined): Tone {
  if (p === undefined) return "grey"; // no forecast (nothing working)
  if (p >= 0.8) return "green"; // very likely
  if (p >= 0.5) return "amber"; // uncertain
  return "red"; // unlikely
}

export function forecastWords(p: number): string {
  if (p >= 0.8) return "Very likely";
  if (p >= 0.5) return "Uncertain";
  return "Unlikely";
}

export const RELIABILITY = {
  reliable: { label: "Reliable", tone: "green" as Tone },
  sometimes: { label: "Sometimes out of service", tone: "amber" as Tone },
  often: { label: "Often out of service", tone: "red" as Tone },
};

export function pct(p: number): string {
  return `${Math.round(p * 100)}%`;
}
