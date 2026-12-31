// Live network card: free charging points across Paris, split into free, occupied and unavailable.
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

export default function StatsBar({ stations, loading, arrival, forecasts, forecastReady }: Props) {
  const { t, lang } = useLang();
  const fmt = (n: number) => formatNumber(n, lang);
  const free = stations.reduce((n, s) => n + s.available, 0);
  const occupied = stations.reduce((n, s) => n + s.occupied, 0);
  const unavailable = stations.reduce((n, s) => n + s.out_of_service, 0);
  const total = free + occupied + unavailable || 1;
  const likely = stations.filter((s) => (forecasts.get(s.adresse) ?? 0) >= 0.8).length;

  const parts = [
    { key: "free", n: free, label: t.available },
    { key: "occupied", n: occupied, label: t.occupied },
    { key: "unavailable", n: unavailable, label: t.unavailable },
  ];

  return (
    <section className="network" aria-label={t.keyFigures}>
      <div className="network__head">
        <span className="eyebrow">
          <span className="pulse-dot" aria-hidden="true" /> {t.liveNetwork}
        </span>
        <span className="network__stations num">{loading ? "…" : t.stationsCount(fmt(stations.length))}</span>
      </div>

      {loading ? (
        <div className="skeleton skeleton--network" />
      ) : (
        <>
          <div className="network__figure">
            <span className="network__big num">{fmt(free)}</span>
            <span className="network__unit">
              {t.freePointsLabel} <span className="num">/ {fmt(free + occupied + unavailable)}</span>
            </span>
          </div>
          <div className="segbar" aria-hidden="true">
            {parts.map(
              (p) =>
                p.n > 0 && (
                  <span
                    key={p.key}
                    className={`segbar__part segbar__part--${p.key}`}
                    style={{ flexGrow: p.n / total }}
                  />
                )
            )}
          </div>
          <dl className="network__legend">
            {parts.map((p) => (
              <div key={p.key} className="network__item">
                <dt>
                  <span className={`dot dot--${p.key}`} aria-hidden="true" />
                  {p.label}
                </dt>
                <dd className="num">{fmt(p.n)}</dd>
              </div>
            ))}
          </dl>
          {arrival !== 0 && (
            <p className="network__forecast">
              {forecastReady ? t.likelyFreeSummary(fmt(likely), arrival) : t.loadingPredictions}
            </p>
          )}
        </>
      )}
    </section>
  );
}
