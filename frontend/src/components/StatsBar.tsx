// Compact key figures above the map.
import type { Arrival, Station } from "../lib/api";
import { arrivalText } from "../lib/api";
import { GridIcon, PlugIcon, StationIcon, TrendIcon } from "./Icons";

type Props = {
  stations: Station[];
  loading: boolean;
  arrival: Arrival;
  forecasts: Map<string, number>;
  forecastReady: boolean;
  fastOnly: boolean;
};

function Stat({
  icon,
  label,
  value,
  detail,
  meter,
  loading,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail?: string;
  meter?: number;
  loading: boolean;
}) {
  return (
    <div className="stat">
      <div className="stat__icon">{icon}</div>
      <div className="stat__body">
        <div className="stat__label">{label}</div>
        {loading ? (
          <div className="skeleton skeleton--value" />
        ) : (
          <div className="stat__value">
            <span className="num">{value}</span>
            {detail && <span className="stat__detail">{detail}</span>}
          </div>
        )}
        {meter !== undefined && !loading && (
          <div className="meter" aria-hidden="true">
            <div className="meter__fill" style={{ width: `${Math.round(meter * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function StatsBar({
  stations,
  loading,
  arrival,
  forecasts,
  forecastReady,
  fastOnly,
}: Props) {
  const available = stations.reduce((n, s) => n + s.available, 0);
  const total = stations.reduce((n, s) => n + s.total, 0);
  const outOfService = stations.reduce((n, s) => n + s.out_of_service, 0);
  const likely = stations.filter((s) => (forecasts.get(s.adresse) ?? 0) >= 0.8).length;
  const points = fastOnly ? "fast points" : "points";

  return (
    <section className="stats" aria-label="Key figures">
      <Stat
        icon={<StationIcon />}
        label="Charging stations"
        value={stations.length.toLocaleString("en")}
        detail="in Paris"
        loading={loading}
      />
      <Stat
        icon={<PlugIcon />}
        label={`Available ${points}`}
        value={available.toLocaleString("en")}
        detail={`of ${total.toLocaleString("en")}`}
        meter={total ? available / total : 0}
        loading={loading}
      />
      <Stat
        icon={<GridIcon />}
        label={`Total charging ${points}`}
        value={total.toLocaleString("en")}
        detail={`${outOfService} out of service`}
        loading={loading}
      />
      <Stat
        icon={<TrendIcon />}
        label={
          arrival === 0 ? "Likely free on arrival" : `Likely free in ${arrivalText(arrival)}`
        }
        value={arrival === 0 ? "—" : forecastReady ? likely.toLocaleString("en") : "…"}
        detail={
          arrival === 0
            ? "choose an arrival time"
            : forecastReady
              ? `stations at 80%+`
              : "loading predictions"
        }
        loading={loading}
      />
    </section>
  );
}
