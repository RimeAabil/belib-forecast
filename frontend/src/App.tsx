// Belib' Forecast: live and predicted availability of Paris EV charging stations.
import { useCallback, useState } from "react";
import "./styles.css";
import Controls, { Legend } from "./components/Controls";
import NearbyList from "./components/NearbyList";
import SearchBar, { type Origin } from "./components/SearchBar";
import StationMap from "./components/StationMap";
import StationPanel from "./components/StationPanel";
import StatsBar from "./components/StatsBar";
import TopBar from "./components/TopBar";
import type { Arrival, Station } from "./lib/api";
import { useForecasts, useStations } from "./lib/hooks";
import { forecastTone, liveTone } from "./lib/status";

export default function App() {
  const [connector, setConnector] = useState(""); // "" = any connector
  const [fastOnly, setFastOnly] = useState(false);
  const [arrival, setArrival] = useState<Arrival>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null); // searched place

  const live = useStations(connector, fastOnly);
  const forecast = useForecasts(arrival);

  // Predicted colours only when predictions are actually there
  const predicted = arrival !== 0 && forecast.error === null;
  const forecastReady = forecast.updatedAt !== null && forecast.forecasts.size > 0;
  const toneOf = useCallback(
    (s: Station) =>
      predicted && forecastReady ? forecastTone(forecast.forecasts.get(s.adresse)) : liveTone(s),
    [predicted, forecastReady, forecast.forecasts]
  );

  // The panel follows the latest data; it closes if filters hide the station
  const station = live.stations.find((s) => s.adresse === selected) ?? null;

  return (
    <div className="app">
      <TopBar updatedAt={live.updatedAt} refreshing={live.refreshing} error={live.error} />

      <main className="content">
        <StatsBar
          stations={live.stations}
          loading={live.loading}
          arrival={arrival}
          forecasts={forecast.forecasts}
          forecastReady={forecastReady}
          fastOnly={fastOnly}
        />

        <Controls
          arrival={arrival}
          onArrival={setArrival}
          connector={connector}
          onConnector={setConnector}
          fastOnly={fastOnly}
          onFastOnly={setFastOnly}
          forecastError={forecast.error}
          forecastLoading={forecast.loading}
          forecastUpdatedAt={forecast.updatedAt}
          updating={live.updating && !live.loading}
        />

        {live.error && !live.loading && (
          <div className="banner" role="alert">
            Live data could not be refreshed ({live.error}).{" "}
            {live.stations.length > 0 ? "Showing the last data received." : "Retrying every minute."}
          </div>
        )}

        <div
          className={`workspace ${station || origin ? "has-panel" : ""} ${
            live.updating && !live.loading ? "is-updating" : ""
          }`}
        >
          <StationMap
            stations={live.stations}
            origin={origin}
            toneOf={toneOf}
            selected={station ? station.adresse : null}
            onSelect={setSelected}
          >
            <SearchBar
              stations={live.stations}
              origin={origin}
              onOrigin={(o) => {
                setOrigin(o);
                setSelected(null);
              }}
              onStation={setSelected}
            />
            <Legend predicted={predicted} />
            {live.loading && (
              <div className="map-overlay">
                <span className="spinner" /> Loading stations…
              </div>
            )}
            {!live.loading && live.stations.length === 0 && !live.error && (
              <div className="map-overlay">No station matches these filters.</div>
            )}
            {!station && !origin && !live.loading && live.stations.length > 0 && (
              <div className="map-hint">Search a place or select a station</div>
            )}
          </StationMap>

          {!station && origin && (
            <NearbyList
              origin={origin}
              stations={live.stations}
              arrival={arrival}
              forecasts={forecast.forecasts}
              predicted={predicted && forecastReady}
              onSelect={setSelected}
              onClose={() => setOrigin(null)}
            />
          )}

          {station && (
            <StationPanel
              station={station}
              arrival={arrival}
              onArrival={setArrival}
              pFree={forecast.forecasts.get(station.adresse)}
              forecastReady={forecastReady}
              forecastError={forecast.error}
              connector={connector}
              fastOnly={fastOnly}
              onClose={() => setSelected(null)}
              backToNearby={origin ? origin.label : null}
            />
          )}
        </div>
      </main>
    </div>
  );
}
