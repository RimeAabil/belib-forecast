// Belib' Forecast: live and predicted availability of Paris EV charging stations.
// Layout: top navigation (brand, search, live status), a control panel on the left,
// the map in the centre, and the station details floating over the map on the right.
// On a phone the control panel and the station details become sheets over a full-screen map.
import { useCallback, useEffect, useState } from "react";
import "./styles.css";
import Controls, { Legend } from "./components/Controls";
import NearbyList from "./components/NearbyList";
import Overview from "./components/Overview";
import SearchBar, { type Origin } from "./components/SearchBar";
import StationMap from "./components/StationMap";
import StationPanel from "./components/StationPanel";
import TopBar, { LiveText } from "./components/TopBar";
import type { Arrival, Station } from "./lib/api";
import { useFavourites } from "./lib/favorites";
import { useForecasts, useStationHorizons, useStations } from "./lib/hooks";
import { formatPct, useLang } from "./lib/i18n";
import { setStationInUrl, stationFromUrl } from "./lib/share";
import { forecastTone, liveTone } from "./lib/status";

export default function App() {
  const [connectors, setConnectors] = useState<string[]>([]); // empty = any connector
  const [fastOnly, setFastOnly] = useState(false);
  const [arrival, setArrival] = useState<Arrival>(0);
  // A shared link (?station=...) opens that station straight away
  const [selected, setSelected] = useState<string | null>(stationFromUrl);
  const [focus, setFocus] = useState<{ adresse: string; n: number } | null>(() => {
    const fromUrl = stationFromUrl();
    return fromUrl ? { adresse: fromUrl, n: 1 } : null;
  });
  const [origin, setOrigin] = useState<Origin | null>(null); // searched place
  const [sheetOpen, setSheetOpen] = useState(false); // phone only

  const { t, lang } = useLang();
  const { favourites, isFavourite, toggle: toggleFavourite } = useFavourites();
  const live = useStations(connectors, fastOnly);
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

  // The status line in each pin's tooltip
  const tooltipOf = useCallback(
    (s: Station) => {
      if (!usePrediction) return t.tipLive(s.available, s.total);
      const p = forecast.forecasts.get(s.adresse);
      return p === undefined ? t.tipNoForecast : t.tipForecast(formatPct(p, lang));
    },
    [usePrediction, forecast.forecasts, t, lang]
  );

  // The panel follows the latest data; it closes if filters hide the station
  const station = live.stations.find((s) => s.adresse === selected) ?? null;
  const horizons = useStationHorizons(station ? station.adresse : null);

  // On a phone, open the sheet when there is something to show
  useEffect(() => {
    if (origin) setSheetOpen(true);
  }, [origin]);

  // The page address follows the open station, so it can be copied or bookmarked
  useEffect(() => {
    setStationInUrl(selected);
  }, [selected]);

  // Opening a station from a list also moves the map to it
  const openStation = useCallback((adresse: string) => {
    setSelected(adresse);
    setFocus((f) => ({ adresse, n: (f?.n ?? 0) + 1 }));
  }, []);

  const updating = live.updating && !live.loading;
  const liveProps = { updatedAt: live.updatedAt, refreshing: live.refreshing, error: live.error };

  return (
    <div className={`app ${sheetOpen ? "sheet-open" : ""} ${station ? "has-detail" : ""}`}>
      <TopBar
        {...liveProps}
        search={
          <SearchBar
            stations={live.stations}
            origin={origin}
            onOrigin={(o) => {
              setOrigin(o);
              setSelected(null);
            }}
            onStation={openStation}
          />
        }
      />

      <aside className="side" aria-label={t.searchAndDetails}>
        <button
          type="button"
          className="sheet-handle"
          onClick={() => setSheetOpen((o) => !o)}
          aria-label={sheetOpen ? t.showMoreMap : t.showDetails}
          aria-expanded={sheetOpen}
        >
          <span />
        </button>
        <div className="side__live">
          <LiveText {...liveProps} />
        </div>

        <Controls
          arrival={arrival}
          onArrival={setArrival}
          connectors={connectors}
          onConnectors={setConnectors}
          fastOnly={fastOnly}
          onFastOnly={setFastOnly}
          forecastError={forecast.error}
          forecastLoading={forecast.loading}
          forecastUpdatedAt={forecast.updatedAt}
          updating={updating}
        />

        <div className="side__body">
          {live.error && !live.loading && (
            <div className="banner" role="alert">
              {t.liveRefreshFailed(live.error)} {live.stations.length > 0 ? t.showingLastData : t.retrying}
            </div>
          )}

          {origin ? (
            <NearbyList
              origin={origin}
              stations={live.stations}
              arrival={arrival}
              forecasts={forecast.forecasts}
              predicted={usePrediction}
              onSelect={openStation}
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
              favourites={favourites}
              onSelect={openStation}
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
          tooltipOf={tooltipOf}
          focus={focus}
          selected={station ? station.adresse : null}
          onSelect={setSelected}
        >
          <Legend predicted={usePrediction} />
          {live.loading && (
            <div className="map-overlay">
              <span className="spinner" /> {t.loadingStations}
            </div>
          )}
          {!live.loading && live.stations.length === 0 && !live.error && (
            <div className="map-overlay">{t.noStationFilters}</div>
          )}
        </StationMap>

        {station && (
          <StationPanel
            key={station.adresse}
            station={station}
            arrival={arrival}
            onArrival={setArrival}
            horizons={horizons}
            connectors={connectors}
            fastOnly={fastOnly}
            onClose={() => setSelected(null)}
            backToNearby={origin ? origin.label : null}
            isFavourite={isFavourite(station.adresse)}
            onToggleFavourite={() => toggleFavourite(station.adresse)}
          />
        )}
      </main>
    </div>
  );
}
