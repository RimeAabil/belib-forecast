// The closest stations to the searched place, with distance and status.
import { arrivalText, type Arrival, type Station } from "../lib/api";
import { distanceM, formatDistance, walkMinutes } from "../lib/geo";
import { forecastTone, liveTone, pct } from "../lib/status";
import type { Origin } from "./SearchBar";
import { CloseIcon } from "./Icons";

type Props = {
  origin: Origin;
  stations: Station[];
  arrival: Arrival;
  forecasts: Map<string, number>;
  predicted: boolean; // predictions available for the chosen arrival time
  onSelect: (adresse: string) => void;
  onClose: () => void;
};

const COUNT = 6;

export default function NearbyList(p: Props) {
  const nearest = p.stations
    .map((s) => ({ s, d: distanceM(p.origin, s) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, COUNT);

  return (
    <aside className="panel" aria-label="Closest stations">
      <div className="panel__head">
        <div>
          <span className="panel__place">Closest stations to</span>
          <h2 className="panel__title">{p.origin.label}</h2>
        </div>
        <button type="button" className="icon-button" onClick={p.onClose} aria-label="Close the list">
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="panel__scroll">
        <p className="nearby__intro">
          {p.predicted
            ? `Chance of a free charger if you arrive in ${arrivalText(p.arrival)}.`
            : "Free chargers right now."}{" "}
          Straight-line distance.
        </p>

        {nearest.length === 0 ? (
          <p className="muted">No station matches the current filters.</p>
        ) : (
          <ol className="nearby">
            {nearest.map(({ s, d }) => {
              const p_free = p.forecasts.get(s.adresse);
              const tone = p.predicted ? forecastTone(p_free) : liveTone(s);
              return (
                <li key={s.adresse}>
                  <button type="button" className="nearby__row" onClick={() => p.onSelect(s.adresse)}>
                    <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
                    <span className="nearby__main">
                      <span className="nearby__name">{s.adresse}</span>
                      <span className="nearby__meta">
                        {d < 15 ? (
                          "Right here"
                        ) : (
                          <>
                            <span className="num">{formatDistance(d)}</span>, about{" "}
                            <span className="num">{walkMinutes(d)}</span> min on foot
                          </>
                        )}
                        {s.max_power_kw !== null && (
                          <>
                            , up to <span className="num">{s.max_power_kw}</span> kW
                          </>
                        )}
                      </span>
                    </span>
                    <span className="nearby__status num">
                      {p.predicted
                        ? p_free === undefined
                          ? "–"
                          : pct(p_free)
                        : `${s.available}/${s.total}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
}
