// What the sidebar shows when nothing is selected: key figures, favourites and the best options.
import type { Arrival, Station } from "../lib/api";
import { useLang } from "../lib/i18n";
import StatsBar from "./StatsBar";
import StationRow from "./StationRow";
import { StarIcon } from "./Icons";

type Props = {
  stations: Station[];
  loading: boolean;
  arrival: Arrival;
  forecasts: Map<string, number>;
  forecastReady: boolean;
  predicted: boolean; // predictions available for the chosen arrival time
  fastOnly: boolean;
  favourites: string[];
  onSelect: (adresse: string) => void;
};

const COUNT = 5;

export default function Overview(p: Props) {
  const { t } = useLang();

  const meta = (s: Station) => (
    <>
      {s.arrondissement ?? "Paris"}
      {s.max_power_kw !== null && (
        <>
          , {t.upTo} <span className="num">{s.max_power_kw}</span> kW
        </>
      )}
    </>
  );

  // Favourites in the order they were added; some may be hidden by the filters
  const byAddress = new Map(p.stations.map((s) => [s.adresse, s]));
  const favStations = p.favourites.flatMap((a) => byAddress.get(a) ?? []);
  const hiddenFavs = p.loading ? 0 : p.favourites.length - favStations.length;

  // Best options: highest chance of a free charger, or most free points right now
  const best = [...p.stations]
    .filter((s) => (p.predicted ? p.forecasts.has(s.adresse) : s.available > 0))
    .sort((a, b) =>
      p.predicted
        ? (p.forecasts.get(b.adresse) ?? 0) - (p.forecasts.get(a.adresse) ?? 0) ||
          (b.max_power_kw ?? 0) - (a.max_power_kw ?? 0)
        : b.available - a.available || (b.max_power_kw ?? 0) - (a.max_power_kw ?? 0)
    )
    .slice(0, COUNT);

  return (
    <div className="overview">
      <StatsBar
        stations={p.stations}
        loading={p.loading}
        arrival={p.arrival}
        forecasts={p.forecasts}
        forecastReady={p.forecastReady}
        fastOnly={p.fastOnly}
      />

      {p.favourites.length > 0 && (
        <section className="overview__section">
          <div className="section-head">
            <h3 className="section-head__icon">
              <StarIcon size={15} filled /> {t.favourites}
            </h3>
            <span className="section-head__note">{t.favouritesNote}</span>
          </div>
          {p.loading ? (
            <div className="skeleton skeleton--list-small" />
          ) : (
            <>
              {favStations.length > 0 && (
                <ol className="nearby">
                  {favStations.map((s) => (
                    <StationRow
                      key={s.adresse}
                      station={s}
                      predicted={p.predicted}
                      pFree={p.forecasts.get(s.adresse)}
                      meta={meta(s)}
                      onSelect={p.onSelect}
                    />
                  ))}
                </ol>
              )}
              {hiddenFavs > 0 && <p className="overview__hint">{t.favouritesHidden(hiddenFavs)}</p>}
            </>
          )}
        </section>
      )}

      <section className="overview__section">
        <div className="section-head">
          <h3>{p.predicted ? t.bestBetsIn(p.arrival) : t.mostFreeNow}</h3>
          <span className="section-head__note">{t.acrossParis}</span>
        </div>
        {p.loading ? (
          <div className="skeleton skeleton--list" />
        ) : best.length === 0 ? (
          <p className="muted">{t.noStationCurrentFilters}</p>
        ) : (
          <ol className="nearby">
            {best.map((s) => (
              <StationRow
                key={s.adresse}
                station={s}
                predicted={p.predicted}
                pFree={p.forecasts.get(s.adresse)}
                meta={meta(s)}
                onSelect={p.onSelect}
              />
            ))}
          </ol>
        )}
      </section>

      <p className="overview__tip">{t.overviewTip}</p>
    </div>
  );
}
