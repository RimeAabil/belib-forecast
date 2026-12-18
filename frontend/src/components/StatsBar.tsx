// Key figures above the map: each a figure and its label, in one ruled strip.
import type { Arrival, Station } from "../lib/api";
import { arrivalText } from "../lib/api";

type Props = {
  stations: Station[];
  loading: boolean;
  arrival: Arrival;
  forecasts: Map<string, number>;
  forecastReady: boolean;
  fastOnly: boolean;
};

function Stat({
  label,
  value,
  detail,
  share,
  loading,
}: {
  label: string;
  value: string;
  detail?: string;
  share?: number; // 0 to 1, drawn as a bar
  loading: boolean;
}) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      {loading ? (
        <div className="skeleton skeleton--value" />
      ) : (
        <div className="stat__value">
          <span className="num">{value}</span>
          {detail && <span className="stat__detail">{detail}</span>}
        </div>
      )}
      {share !== undefined && !loading && (
        <div className="meter" aria-hidden="true">
          <div className="meter__fill" style={{ transform: `scaleX(${share})` }} />
        </div>
      )}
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
  const fmt = (n: number) => n.toLocaleString("en");

  return (
    <section className="stats" aria-label="Key figures">
      <Stat label="Charging stations" value={fmt(stations.length)} detail="in Paris" loading={loading} />
      <Stat
        label={`Available ${points}`}
        value={fmt(available)}
        detail={`of ${fmt(total)}`}
        share={total ? available / total : 0}
        loading={loading}
      />
      <Stat
        label={`Charging ${points}`}
        value={fmt(total)}
        detail={`${fmt(outOfService)} out of service`}
        loading={loading}
      />
      <Stat
        label={arrival === 0 ? "Likely free on arrival" : `Likely free in ${arrivalText(arrival)}`}
        value={arrival === 0 ? "–" : forecastReady ? fmt(likely) : "…"}
        detail={
          arrival === 0
            ? "choose an arrival time"
            : forecastReady
              ? "stations at 80% or more"
              : "loading predictions"
        }
        loading={loading}
      />
    </section>
  );
}
