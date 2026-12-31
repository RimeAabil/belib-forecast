// Key figures: each a figure and its label, in a 2 by 2 grid.
import type { Arrival, Station } from "../lib/api";
import { formatNumber, useLang } from "../lib/i18n";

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

export default function StatsBar({ stations, loading, arrival, forecasts, forecastReady, fastOnly }: Props) {
  const { t, lang } = useLang();
  const available = stations.reduce((n, s) => n + s.available, 0);
  const total = stations.reduce((n, s) => n + s.total, 0);
  const outOfService = stations.reduce((n, s) => n + s.out_of_service, 0);
  const likely = stations.filter((s) => (forecasts.get(s.adresse) ?? 0) >= 0.8).length;
  const fmt = (n: number) => formatNumber(n, lang);

  return (
    <section className="stats" aria-label={t.keyFigures}>
      <Stat label={t.stationsLabel} value={fmt(stations.length)} detail={t.inParis} loading={loading} />
      <Stat
        label={t.availablePoints(fastOnly)}
        value={fmt(available)}
        detail={t.ofTotal(fmt(total))}
        share={total ? available / total : 0}
        loading={loading}
      />
      <Stat
        label={t.totalPoints(fastOnly)}
        value={fmt(total)}
        detail={t.outOfServiceCount(fmt(outOfService))}
        loading={loading}
      />
      <Stat
        label={arrival === 0 ? t.likelyFreeNow : t.likelyFreeIn(arrival)}
        value={arrival === 0 ? "–" : forecastReady ? fmt(likely) : "…"}
        detail={arrival === 0 ? t.chooseArrival : forecastReady ? t.stationsAt80 : t.loadingPredictions}
        loading={loading}
      />
    </section>
  );
}
