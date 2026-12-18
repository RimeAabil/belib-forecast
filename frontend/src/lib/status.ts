// How a station is coloured and labelled, live or predicted.
import type { Station } from "./api";

export type Tone = "green" | "amber" | "red" | "grey";

// The colours are design tokens declared in styles.css
export const TONE_COLOR: Record<Tone, string> = {
  green: "var(--color-green)",
  amber: "var(--color-amber)",
  red: "var(--color-red)",
  grey: "var(--color-grey)",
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
