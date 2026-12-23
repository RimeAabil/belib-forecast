// What the sidebar shows when nothing is selected: key figures and the best options right now.
import { arrivalText, type Arrival, type Station } from "../lib/api";
import { forecastTone, liveTone, pct } from "../lib/status";
import StatsBar from "./StatsBar";

type Props = {
  stations: Station[];
  loading: boolean;
  arrival: Arrival;
  forecasts: Map<string, number>;
  forecastReady: boolean;
  predicted: boolean; // predictions available for the chosen arrival time
  fastOnly: boolean;
  onSelect: (adresse: string) => void;
};

const COUNT = 5;

export default function Overview(p: Props) {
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

      <section className="overview__section">
        <div className="section-head">
          <h3>{p.predicted ? `Best bets in ${arrivalText(p.arrival)}` : "Most free right now"}</h3>
          <span className="section-head__note">Across Paris</span>
        </div>
        {p.loading ? (
          <div className="skeleton skeleton--list" />
        ) : best.length === 0 ? (
          <p className="muted">No station matches the current filters.</p>
        ) : (
          <ol className="nearby">
            {best.map((s) => {
              const pFree = p.forecasts.get(s.adresse);
              const tone = p.predicted ? forecastTone(pFree) : liveTone(s);
              return (
                <li key={s.adresse}>
                  <button type="button" className="nearby__row" onClick={() => p.onSelect(s.adresse)}>
                    <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
                    <span className="nearby__main">
                      <span className="nearby__name">{s.adresse}</span>
                      <span className="nearby__meta">
                        {s.arrondissement ?? "Paris"}
                        {s.max_power_kw !== null && (
                          <>
                            , up to <span className="num">{s.max_power_kw}</span> kW
                          </>
                        )}
                      </span>
                    </span>
                    <span className="nearby__status num">
                      {p.predicted && pFree !== undefined ? pct(pFree) : `${s.available}/${s.total}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <p className="overview__tip">
        Search an address or tap a station on the map to see its chargers, how reliable it is and
        the best times to go.
      </p>
    </div>
  );
}
