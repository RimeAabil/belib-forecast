// The closest stations to the searched place, with distance and status.
import type { Arrival, Station } from "../lib/api";
import { distanceM, formatDistance, walkMinutes } from "../lib/geo";
import { useLang } from "../lib/i18n";
import type { Origin } from "./SearchBar";
import StationRow from "./StationRow";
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
  const { t } = useLang();
  const nearest = p.stations
    .map((s) => ({ s, d: distanceM(p.origin, s) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, COUNT);

  return (
    <aside className="panel" aria-label={t.closestStations}>
      <div className="panel__head">
        <div>
          <span className="panel__place">{t.closestTo}</span>
          <h2 className="panel__title">{p.origin.label}</h2>
        </div>
        <button type="button" className="icon-button" onClick={p.onClose} aria-label={t.closeList}>
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="panel__scroll">
        <p className="nearby__intro">
          {p.predicted ? t.chanceIfArriveIn(p.arrival) : t.freeNow} {t.straightLine}
        </p>

        {nearest.length === 0 ? (
          <p className="muted">{t.noStationCurrentFilters}</p>
        ) : (
          <ol className="nearby">
            {nearest.map(({ s, d }) => (
              <StationRow
                key={s.adresse}
                station={s}
                predicted={p.predicted}
                pFree={p.forecasts.get(s.adresse)}
                onSelect={p.onSelect}
                meta={
                  <>
                    {d < 15 ? (
                      t.rightHere
                    ) : (
                      <>
                        <span className="num">{formatDistance(d)}</span>, {t.aboutOnFoot(walkMinutes(d))}
                      </>
                    )}
                    {s.max_power_kw !== null && (
                      <>
                        , {t.upTo} <span className="num">{s.max_power_kw}</span> kW
                      </>
                    )}
                  </>
                }
              />
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
