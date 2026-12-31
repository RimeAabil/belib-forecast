// Line chart of the Brier score of every nightly model, next to the two simple rules.
// Plain SVG, no chart library: three lines, a few grid lines, first and last dates.
import { useEffect, useState } from "react";
import { useLang } from "../lib/i18n";
import type { ModelVersionScores } from "../lib/monitoring";

const PAD = { top: 16, right: 16, bottom: 30, left: 52 };
const NARROW = "(max-width: 40rem)";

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

type Series = { key: keyof ModelVersionScores; label: string; className: string };

function niceTicks(min: number, max: number, count = 4): number[] {
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => min + i * step);
}

export default function QualityChart({ history }: { history: ModelVersionScores[] }) {
  const { t, lang } = useLang();
  const narrow = useNarrow();
  const W = narrow ? 420 : 960;
  const H = narrow ? 280 : 300;
  const series: Series[] = [
    { key: "brier_same_as_now", label: t.seriesSame, className: "qchart__line--same" },
    { key: "brier_history", label: t.seriesHistory, className: "qchart__line--history" },
    { key: "brier_lightgbm", label: t.seriesModel, className: "qchart__line--model" },
  ];

  const values = history.flatMap((v) => series.map((s) => v[s.key])).filter((x): x is number => typeof x === "number");
  if (history.length < 2 || values.length === 0) {
    return <p className="monitor__empty">{t.notEnoughHistory}</p>;
  }

  // Y range with a little room above and below the data
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const margin = (hi - lo || hi || 0.01) * 0.12;
  const yMin = Math.max(0, lo - margin);
  const yMax = hi + margin;

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (history.length === 1 ? innerW / 2 : (i / (history.length - 1)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;

  const pathOf = (key: keyof ModelVersionScores) => {
    let d = "";
    let pen = false; // lift the pen over a missing value
    history.forEach((v, i) => {
      const value = v[key];
      if (typeof value !== "number") {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  };

  const dateLabel = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" });
  const brier = (v: number) => v.toFixed(3).replace(".", lang === "fr" ? "," : ".");

  return (
    <figure className="qchart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.chartLabel} className="qchart__svg">
        {niceTicks(yMin, yMax).map((tick) => (
          <g key={tick}>
            <line className="qchart__grid" x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} />
            <text className="qchart__tick" x={PAD.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle">
              {brier(tick)}
            </text>
          </g>
        ))}
        <text className="qchart__tick" x={PAD.left} y={H - 8} textAnchor="start">
          {dateLabel(history[0].trained_at)}
        </text>
        <text className="qchart__tick" x={W - PAD.right} y={H - 8} textAnchor="end">
          {dateLabel(history[history.length - 1].trained_at)}
        </text>

        {series.map((s) => (
          <path key={s.key} d={pathOf(s.key)} className={`qchart__line ${s.className}`} />
        ))}
        {history.map((v, i) =>
          typeof v.brier_lightgbm === "number" ? (
            <circle key={v.trained_at} className="qchart__dot" cx={x(i)} cy={y(v.brier_lightgbm)} r={3.5}>
              <title>{`${dateLabel(v.trained_at)} · ${t.brierScore} ${brier(v.brier_lightgbm)}`}</title>
            </circle>
          ) : null,
        )}
      </svg>
      <figcaption className="qchart__legend">
        {[...series].reverse().map((s) => (
          <span key={s.key} className="qchart__key">
            <span className={`qchart__swatch ${s.className}`} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
