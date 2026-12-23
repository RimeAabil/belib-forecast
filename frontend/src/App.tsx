// Belib' Forecast: live and predicted availability of Paris EV charging stations.
// Layout: a sidebar (search, arrival time, filters, details) next to a full-height map.
// On a phone the sidebar becomes a bottom sheet over the map.
import { useCallback, useEffect, useState } from "react";
import "./styles.css";
import Controls, { Legend } from "./components/Controls";
import NearbyList from "./components/NearbyList";
import Overview from "./components/Overview";
import SearchBar, { type Origin } from "./components/SearchBar";
import StationMap from "./components/StationMap";
import StationPanel from "./components/StationPanel";
import TopBar, { LiveText } from "./components/TopBar";
import { BoltIcon } from "./components/Icons";
import type { Arrival, Station } from "./lib/api";
import { useForecasts, useStations } from "./lib/hooks";
import { forecastTone, liveTone } from "./lib/status";

export default function App() {
  const [connector, setConnector] = useState(""); // "" = any connector
  const [fastOnly, setFastOnly] = useState(false);
  const [arrival, setArrival] = useState<Arrival>(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null); // searched place
  const [sheetOpen, setSheetOpen] = useState(false); // phone only

  const live = useStations(connector, fastOnly);
  const forecast = useForecasts(arrival);

  // Predicted colours only when predictions are actually there
  const predicted = arrival !== 0 && forecast.error === null;
  const forecastReady = forecast.updatedAt !== null && forecast.forecasts.size > 0;
  const usePrediction = predicted && forecastReady;

  const toneOf = useCallback(
    (s: Station) => (usePrediction ? forecastTone(forecast.forecasts.get(s.adresse)) : liveTone(s)),
    [usePrediction, forecast.forecasts]
  );

  // The figure inside a pin when zoomed in: chance in % or free points
  const labelOf = useCallback(
    (s: Station) => {
      if (!usePrediction) return String(s.available);
      const p = forecast.forecasts.get(s.adresse);
      return p === undefined ? "–" : String(Math.round(p * 100));
    },
    [usePrediction, forecast.forecasts]
  );

  // The panel follows the latest data; it closes if filters hide the station
  const station = live.stations.find((s) => s.adresse === selected) ?? null;

  // On a phone, open the sheet when there is something to show
  useEffect(() => {
    if (station || origin) setSheetOpen(true);
  }, [station, origin]);

  const updating = live.updating && !live.loading;

  return (
    <div className={`app ${sheetOpen ? "sheet-open" : ""}`}>
      <aside className="sidebar" aria-label="Search and details">
        <button
          type="button"
          className="sheet-handle"
          onClick={() => setSheetOpen((o) => !o)}
          aria-label={sheetOpen ? "Show more map" : "Show details"}
          aria-expanded={sheetOpen}
        >
          <span />
        </button>

        <TopBar updatedAt={live.updatedAt} refreshing={live.refreshing} error={live.error} />

        <div className="side-controls">
          <SearchBar
            stations={live.stations}
            origin={origin}
            onOrigin={(o) => {
              setOrigin(o);
              setSelected(null);
            }}
            onStation={setSelected}
            onActivate={() => setSheetOpen(true)}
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
            updating={updating}
          />
        </div>

        <div className="side-body">
          {live.error && !live.loading && (
            <div className="banner" role="alert">
              Live data could not be refreshed ({live.error}).{" "}
              {live.stations.length > 0 ? "Showing the last data received." : "Retrying every minute."}
            </div>
          )}

          {station ? (
            <StationPanel
              key={station.adresse}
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
          ) : origin ? (
            <NearbyList
              origin={origin}
              stations={live.stations}
              arrival={arrival}
              forecasts={forecast.forecasts}
              predicted={usePrediction}
              onSelect={setSelected}
              onClose={() => setOrigin(null)}
            />
          ) : (
            <Overview
              stations={live.stations}
              loading={live.loading}
              arrival={arrival}
              forecasts={forecast.forecasts}
              forecastReady={forecastReady}
              predicted={usePrediction}
              fastOnly={fastOnly}
              onSelect={setSelected}
            />
          )}
        </div>
      </aside>

      <main className={`map-area ${updating ? "is-updating" : ""}`}>
        <StationMap
          stations={live.stations}
          origin={origin}
          toneOf={toneOf}
          labelOf={labelOf}
          selected={station ? station.adresse : null}
          onSelect={setSelected}
        >
          {/* Phone only: the product name and freshness, over the map */}
          <div className="map-badge">
            <span className="brand__mark brand__mark--small">
              <BoltIcon size={14} />
            </span>
            <LiveText updatedAt={live.updatedAt} refreshing={live.refreshing} error={live.error} />
          </div>
          <Legend predicted={usePrediction} />
          {live.loading && (
            <div className="map-overlay">
              <span className="spinner" /> Loading stations
            </div>
          )}
          {!live.loading && live.stations.length === 0 && !live.error && (
            <div className="map-overlay">No station matches these filters.</div>
          )}
        </StationMap>
      </main>
    </div>
  );
}
