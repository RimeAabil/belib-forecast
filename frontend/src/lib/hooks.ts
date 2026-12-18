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

export function useStations(connector: string, fastOnly: boolean) {
  const [stations, setStations] = useState<Station[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false); // filters just changed
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const path = stationsPath(connector, fastOnly);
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
  }, [connector, fastOnly]);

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
