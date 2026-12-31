// Monitoring data: the shape of GET /monitoring and a hook that reloads it every minute.
// The types mirror the API's Pydantic models (schemas.py): keep them in sync with the backend.
import { useEffect, useState } from "react";
import { REFRESH_MS, getJson } from "./api";

export type Alert = "no_model" | "model_stale" | "data_stale" | "database_down" | "live_down";

export type ModelHealth = {
  trained_at: string;
  age_hours: number;
  stale: boolean;
  source: string;
  data_until: string | null;
  brier: number | null;
  auc_full_now: number | null;
};

export type DataHealth = {
  last_run_at: string | null;
  age_minutes: number | null;
  stale: boolean;
  last_run_error: string | null;
  points_in_last_run: number | null;
  runs_last_24h: number;
  new_events_last_24h: number;
};

export type LiveHealth = { ok: boolean; n_points: number; age_seconds: number | null };

export type ModelVersionScores = {
  trained_at: string;
  data_until: string | null;
  final_rows: number | null;
  n_trees: number | null;
  brier_lightgbm: number | null;
  brier_history: number | null;
  brier_same_as_now: number | null;
  auc_full_now: number | null;
  auc_free_now: number | null;
};

export type Monitoring = {
  checked_at: string;
  alerts: Alert[];
  model: ModelHealth | null;
  data: DataHealth | null;
  live: LiveHealth;
  history: ModelVersionScores[]; // oldest first
};

// How much better LightGBM is than the better of the two simple rules (0.25 = 25% lower error)
export function gainOverRules(v: ModelVersionScores): number | null {
  const rules = [v.brier_history, v.brier_same_as_now].filter((b): b is number => b !== null);
  if (v.brier_lightgbm === null || rules.length === 0) return null;
  const best = Math.min(...rules);
  return best > 0 ? (best - v.brier_lightgbm) / best : null;
}

export function useMonitoring() {
  const [data, setData] = useState<Monitoring | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      getJson<Monitoring>("/monitoring", controller.signal)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(e.message);
        })
        .finally(() => setLoading(false));
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      clearInterval(id);
      controller.abort();
    };
  }, []);

  return { data, error, loading };
}
