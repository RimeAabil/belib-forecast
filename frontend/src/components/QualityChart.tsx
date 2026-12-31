// Line chart of the Brier score of every nightly model, next to the two simple rules.
// Plain SVG, no chart library. Points sit at their real date, so a night without a
// training shows as a gap. Hovering, tapping or tabbing to a point shows its details
// in the panel beside the chart.
import { useEffect, useId, useState } from "react";
import { formatNumber, useLang } from "../lib/i18n";
import { gainOverRules, type ModelVersionScores } from "../lib/monitoring";

const PAD = { top: 24, right: 24, bottom: 44, left: 56 };
const NARROW = "(max-width: 40rem)";

type ScoreKey = "brier_lightgbm" | "brier_history" | "brier_same_as_now";
type Series = { key: ScoreKey; label: string; className: string };

// True on phones: the chart is then drawn on a narrower area, so its labels stay readable
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

function ticks(min: number, max: number, count = 4): number[] {
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => min + i * step);
}

export default function QualityChart({ history }: { history: ModelVersionScores[] }) {
  const { t, lang } = useLang();
  const narrow = useNarrow();
  const gradientId = useId();
  const [active, setActive] = useState<number | null>(null);

  const W = narrow ? 420 : 960;
  const H = narrow ? 300 : 320;
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  const series: Series[] = [
    { key: "brier_same_as_now", label: t.seriesSame, className: "qchart__line--same" },
    { key: "brier_history", label: t.seriesHistory, className: "qchart__line--history" },
    { key: "brier_lightgbm", label: t.seriesModel, className: "qchart__line--model" },
  ];

  const values = history.flatMap((v) => series.map((s) => v[s.key])).filter((x): x is number => x !== null);
  if (history.length < 2 || values.length === 0) {
    return <p className="monitor__empty">{t.notEnoughHistory}</p>;
  }

  // Scales: x from the real training dates, y from the scores with a little room
  const times = history.map((v) => new Date(v.trained_at).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const margin = (hi - lo || hi || 0.01) * 0.15;
  const yMin = Math.max(0, lo - margin);
  const yMax = hi + margin;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((times[i] - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
  const baseY = PAD.top + innerH;

  const linePath = (key: ScoreKey) => {
    let d = "";
    let pen = false; // lift the pen over a missing value
    history.forEach((v, i) => {
      const value = v[key];
      if (value === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  };

  // Soft area under the model line
  const modelPoints = history
    .map((v, i) => (v.brier_lightgbm === null ? null : [x(i), y(v.brier_lightgbm)]))
    .filter((p): p is number[] => p !== null);
  const areaPath =
    modelPoints.length > 1
      ? `M${modelPoints[0][0]} ${baseY} ` +
        modelPoints.map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`).join(" ") +
        ` L${modelPoints[modelPoints.length - 1][0]} ${baseY} Z`
      : "";

  // Date labels under the axis: one per training, skipping any that would overlap
  const minGap = narrow ? 64 : 76;
  const dateTicks: number[] = [];
  history.forEach((_, i) => {
    const prev = dateTicks[dateTicks.length - 1];
    if (prev === undefined || x(i) - x(prev) >= minGap) dateTicks.push(i);
    else if (i === history.length - 1) dateTicks[dateTicks.length - 1] = i; // always show the latest date
  });

  const shortDate = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const longDate = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : "—";
  const score = (v: number | null) => (v === null ? "—" : v.toFixed(3).replace(".", lang === "fr" ? "," : "."));
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}${lang === "fr" ? "\u00a0%" : "%"}`);

  const last = history.length - 1;
  const shown = active ?? last; // details of the latest training until another point is chosen
  const v = history[shown];

  // Invisible hit areas: each point owns the space halfway to its neighbours
  const hitEdges = history.map((_, i) => ({
    from: i === 0 ? PAD.left : (x(i - 1) + x(i)) / 2,
    to: i === last ? W - PAD.right : (x(i) + x(i + 1)) / 2,
  }));

  return (
    <figure className="qchart">
      <div className="qchart__plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.chartLabel} className="qchart__svg">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.28" />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks(yMin, yMax).map((tick) => (
            <g key={tick}>
              <line className="qchart__grid" x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text className="qchart__tick" x={PAD.left - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle">
                {score(tick)}
              </text>
            </g>
          ))}

          {/* A faint guide at every training, and its date when there is room */}
          {history.map((item, i) => (
            <line key={item.trained_at} className="qchart__guide" x1={x(i)} x2={x(i)} y1={PAD.top} y2={baseY} />
          ))}
          {dateTicks.map((i) => (
            <g key={`d${i}`}>
              <line className="qchart__axis-tick" x1={x(i)} x2={x(i)} y1={baseY} y2={baseY + 6} />
              <text className="qchart__tick qchart__tick--date" x={x(i)} y={baseY + 22} textAnchor="middle">
                {shortDate(history[i].trained_at)}
              </text>
            </g>
          ))}
          <line className="qchart__axis" x1={PAD.left} x2={W - PAD.right} y1={baseY} y2={baseY} />

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
          {series.map((s) => (
            <path key={s.key} d={linePath(s.key)} className={`qchart__line ${s.className}`} />
          ))}

          {/* Selected training: vertical line and highlighted points */}
          <line className="qchart__cursor" x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={baseY} />
          {history.map((item, i) =>
            item.brier_lightgbm !== null && i !== shown ? (
              <circle key={`p${item.trained_at}`} className="qchart__dot" cx={x(i)} cy={y(item.brier_lightgbm)} r={3.5} />
            ) : null,
          )}
          {series.map((s) => {
            const value = v[s.key];
            return value !== null ? (
              <circle
                key={s.key}
                className={`qchart__point ${s.className}`}
                cx={x(shown)}
                cy={y(value)}
                r={s.key === "brier_lightgbm" ? 6 : 4}
              />
            ) : null;
          })}

          {history.map((item, i) => (
            <rect
              key={`h${item.trained_at}`}
              className="qchart__hit"
              x={hitEdges[i].from}
              y={PAD.top}
              width={Math.max(1, hitEdges[i].to - hitEdges[i].from)}
              height={innerH}
              tabIndex={0}
              aria-label={`${longDate(item.trained_at)}, ${t.brierScore} ${score(item.brier_lightgbm)}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onClick={() => setActive(i)}
            />
          ))}
        </svg>

        <div className="qchart__tip" aria-live="polite">
          <p className="qchart__tip-date">
            {shown === last && <span className="qchart__tip-badge">{t.latest}</span>}
            {longDate(v.trained_at)}
          </p>
          <dl>
            {[...series].reverse().map((s) => (
              <div key={s.key} className="qchart__tip-row">
                <dt>
                  <span className={`qchart__swatch ${s.className}`} aria-hidden="true" />
                  {s.label}
                </dt>
                <dd className="num">{score(v[s.key])}</dd>
              </div>
            ))}
            <div className="qchart__tip-row qchart__tip-row--sep">
              <dt>{t.colGain}</dt>
              <dd className="num">{pct(gainOverRules(v))}</dd>
            </div>
            <div className="qchart__tip-row">
              <dt>{t.aucFull}</dt>
              <dd className="num">{score(v.auc_full_now)}</dd>
            </div>
            <div className="qchart__tip-row">
              <dt>{t.tipRows}</dt>
              <dd className="num">{v.final_rows === null ? "—" : formatNumber(v.final_rows, lang)}</dd>
            </div>
            <div className="qchart__tip-row">
              <dt>{t.tipDataUntil}</dt>
              <dd className="num">{longDate(v.data_until)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <figcaption className="qchart__legend">
        {[...series].reverse().map((s) => (
          <span key={s.key} className="qchart__key">
            <span className={`qchart__swatch ${s.className}`} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </figcaption>
      <p className="qchart__hint">{t.chartHint}</p>
    </figure>
  );
}
