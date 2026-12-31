// Data loading: live stations and forecasts, each refreshed every minute.
import { useEffect, useState } from "react";
import {
  REFRESH_MS,
  getJson,
  stationsPath,
  type Arrival,
  type Station,
  type StationForecast,
} from "./api";

export function useStations(connectors: string[], fastOnly: boolean) {
  const key = connectors.join("|"); // reload only when the selection really changes
  const [stations, setStations] = useState<Station[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false); // filters just changed
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const path = stationsPath(key ? key.split("|") : [], fastOnly);
    setUpdating(true);

    const load = () => {
      setRefreshing(true);
      getJson<Station[]>(path, controller.signal)
        .then((data) => {
          setStations(data);
          setError(null);
          setUpdatedAt(new Date());
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(e.message);
        })
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
          setUpdating(false);
        });
    };

    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      clearInterval(id); // filters changed or page closed
      controller.abort();
    };
  }, [key, fastOnly]);

  return { stations, error, loading, refreshing, updating, updatedAt };
}

export function useForecasts(arrival: Arrival) {
  const [forecasts, setForecasts] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    setForecasts(new Map()); // don't show the previous arrival time's numbers
    setError(null);
    if (arrival === 0) return; // "Now": the live status is enough

    const controller = new AbortController();
    const load = () => {
      setLoading(true);
      getJson<StationForecast[]>(`/forecast?horizon=${arrival}`, controller.signal)
        .then((data) => {
          setForecasts(new Map(data.map((f) => [f.adresse, f.p_free])));
          setError(null);
          setUpdatedAt(new Date());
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
  }, [arrival]);

  return { forecasts, error, loading, updatedAt };
}

// The three arrival forecasts (15, 30, 60 min) for one station, for the station panel.
// Each horizon is fetched once for all stations and kept for a minute, so switching
// stations does not reload anything.
const HORIZONS = [15, 30, 60] as const;
export type Horizon = (typeof HORIZONS)[number];
const horizonCache = new Map<Horizon, { at: number; values: Map<string, number> }>();

async function horizonValues(h: Horizon, signal: AbortSignal): Promise<Map<string, number>> {
  const cached = horizonCache.get(h);
  if (cached && Date.now() - cached.at < REFRESH_MS) return cached.values;
  const data = await getJson<StationForecast[]>(`/forecast?horizon=${h}`, signal);
  const values = new Map(data.map((f) => [f.adresse, f.p_free]));
  horizonCache.set(h, { at: Date.now(), values });
  return values;
}

export function useStationHorizons(adresse: string | null) {
  const [values, setValues] = useState<Partial<Record<Horizon, number>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValues({});
    setError(null);
    if (!adresse) return;
    const controller = new AbortController();
    const load = () => {
      setLoading(true);
      Promise.all(HORIZONS.map((h) => horizonValues(h, controller.signal)))
        .then((maps) => {
          const next: Partial<Record<Horizon, number>> = {};
          HORIZONS.forEach((h, i) => {
            const p = maps[i].get(adresse);
            if (p !== undefined) next[h] = p;
          });
          setValues(next);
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
  }, [adresse]);

  return { values, loading, error };
}
