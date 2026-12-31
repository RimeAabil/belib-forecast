// Brier score of every nightly model next to the two simple rules.
// The band between the model and the better rule is what the model adds:
// violet where the model is better, rose where it is worse.
// Points sit at their real date, so a night without a training shows as a gap.
import { useEffect, useState } from "react";
import { useLang } from "../lib/i18n";
import type { ModelVersionScores } from "../lib/monitoring";

const NARROW = "(max-width: 40rem)";

type ScoreKey = "brier_lightgbm" | "brier_history" | "brier_same_as_now";

// True on phones: the chart is drawn on a narrower area so its labels stay readable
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

// The better (lower) of the two rules for one training, or null if neither is known
export function bestRule(v: ModelVersionScores): number | null {
  const rules = [v.brier_history, v.brier_same_as_now].filter((b): b is number => b !== null);
  return rules.length ? Math.min(...rules) : null;
}

type Props = {
  history: ModelVersionScores[];
  selected: number;
  onSelect: (index: number) => void;
};

export default function QualityChart({ history, selected, onSelect }: Props) {
  const { t, lang } = useLang();
  const narrow = useNarrow();
  const locale = lang === "fr" ? "fr-FR" : "en-GB";

  // Line ends are labelled directly on wide screens, so the right margin holds the labels
  const W = narrow ? 420 : 900;
  const H = narrow ? 280 : 340;
  const PAD = { top: 16, right: narrow ? 14 : 150, bottom: 40, left: 50 };

  const lines: { key: ScoreKey; label: string; className: string }[] = [
    { key: "brier_lightgbm", label: t.seriesModel, className: "qc-line--model" },
    { key: "brier_history", label: t.seriesHistory, className: "qc-line--history" },
    { key: "brier_same_as_now", label: t.seriesSame, className: "qc-line--same" },
  ];

  const values = history.flatMap((v) => lines.map((l) => v[l.key])).filter((x): x is number => x !== null);
  if (history.length < 2 || values.length === 0) {
    return <p className="mon-empty">{t.notEnoughHistory}</p>;
  }

  // Scales: x from the real dates, y from the scores with a little room
  const times = history.map((v) => new Date(v.trained_at).getTime());
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const room = (hi - lo || hi || 0.01) * 0.12;
  const yMin = Math.max(0, lo - room);
  const yMax = hi + room;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const baseY = PAD.top + innerH;
  const x = (i: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((times[i] - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;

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

  // The band between the model and the better rule, cut where the two lines cross,
  // so each stretch is one shape: violet where the model is lower, rose where it is higher
  type BandPoint = { px: number; m: number; r: number };
  const band: { d: string; better: boolean; key: string }[] = [];
  let run: BandPoint[] = [];
  let runBetter = true;
  const closeRun = () => {
    if (run.length > 1) {
      const top = run.map((p) => `${p.px.toFixed(1)} ${y(p.m).toFixed(1)}`);
      const bottom = [...run].reverse().map((p) => `${p.px.toFixed(1)} ${y(p.r).toFixed(1)}`);
      band.push({ d: `M${top.join(" L")} L${bottom.join(" L")} Z`, better: runBetter, key: `b${band.length}` });
    }
    run = [];
  };
  history.forEach((v, i) => {
    const m = v.brier_lightgbm;
    const r = bestRule(v);
    if (m === null || r === null) {
      closeRun();
      return;
    }
    const point = { px: x(i), m, r };
    const better = m <= r;
    if (run.length === 0) {
      run = [point];
      runBetter = better;
      return;
    }
    if (better === runBetter) {
      run.push(point);
      return;
    }
    // The lines cross between the previous training and this one: split there
    const prev = run[run.length - 1];
    const da = prev.m - prev.r;
    const db = m - r;
    const f = da / (da - db);
    const cross = { px: prev.px + f * (point.px - prev.px), m: prev.m + f * (m - prev.m), r: prev.r + f * (r - prev.r) };
    run.push(cross);
    closeRun();
    run = [cross, point];
    runBetter = better;
  });
  closeRun();
  const anyWorse = band.some((b) => !b.better);

  const score = (v: number | null) => (v === null ? "—" : v.toFixed(3).replace(".", lang === "fr" ? "," : "."));
  const shortDate = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" });

  // Y axis: three quiet reference values
  const yTicks = [0, 0.5, 1].map((f) => yMin + f * (yMax - yMin));

  // Dates under the axis: one per training, skipping any that would collide
  const minGap = narrow ? 62 : 70;
  const dateTicks: number[] = [];
  history.forEach((_, i) => {
    const prev = dateTicks[dateTicks.length - 1];
    if (prev === undefined || x(i) - x(prev) >= minGap) dateTicks.push(i);
    else if (i === history.length - 1) dateTicks[dateTicks.length - 1] = i; // keep the latest date
  });

  // Labels at the end of each line, nudged apart so they never overlap
  const last = history.length - 1;
  const endLabels = lines
    .map((l) => ({ ...l, value: history[last][l.key] }))
    .filter((l): l is typeof l & { value: number } => l.value !== null)
    .map((l) => ({ ...l, ly: y(l.value) }))
    .sort((a, b) => a.ly - b.ly);
  for (let i = 1; i < endLabels.length; i++) {
    endLabels[i].ly = Math.max(endLabels[i].ly, endLabels[i - 1].ly + 17);
  }

  // Each training owns the space halfway to its neighbours, for pointer and keyboard
  const hit = history.map((_, i) => ({
    from: i === 0 ? PAD.left - 8 : (x(i - 1) + x(i)) / 2,
    to: i === last ? PAD.left + innerW + 8 : (x(i) + x(i + 1)) / 2,
  }));

  const sel = history[selected];

  return (
    <figure className="qc">
      <svg viewBox={`0 0 ${W} ${H}`} className="qc-svg" role="img" aria-label={t.chartLabel}>
        {yTicks.map((tick) => (
          <g key={tick}>
            <line className="qc-grid" x1={PAD.left} x2={PAD.left + innerW} y1={y(tick)} y2={y(tick)} />
            <text className="qc-tick" x={PAD.left - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle">
              {score(tick)}
            </text>
          </g>
        ))}

        {history.map((v, i) => (
          <line key={`t${v.trained_at}`} className="qc-axis-tick" x1={x(i)} x2={x(i)} y1={baseY} y2={baseY + 5} />
        ))}
        {dateTicks.map((i) => (
          <text
            key={`d${i}`}
            className="qc-date"
            x={x(i)}
            y={baseY + 22}
            textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
          >
            {shortDate(history[i].trained_at)}
          </text>
        ))}

        {band.map((b) => (
          <path key={b.key} d={b.d} className={b.better ? "qc-band" : "qc-band qc-band--worse"} />
        ))}

        <line className="qc-cursor" x1={x(selected)} x2={x(selected)} y1={PAD.top} y2={baseY} />

        {[...lines].reverse().map((l) => (
          <path key={l.key} d={linePath(l.key)} className={`qc-line ${l.className}`} />
        ))}

        {lines.map((l) => {
          const value = sel[l.key];
          return value === null ? null : (
            <circle
              key={l.key}
              className={`qc-point ${l.className}`}
              cx={x(selected)}
              cy={y(value)}
              r={l.key === "brier_lightgbm" ? 4.5 : 3.5}
            />
          );
        })}

        {!narrow &&
          endLabels.map((l) => (
            <text key={l.key} className={`qc-end ${l.className}`} x={PAD.left + innerW + 12} y={l.ly} dominantBaseline="middle">
              {l.label}
            </text>
          ))}

        {history.map((v, i) => (
          <rect
            key={`h${v.trained_at}`}
            className="qc-hit"
            x={hit[i].from}
            y={PAD.top}
            width={Math.max(1, hit[i].to - hit[i].from)}
            height={innerH}
            tabIndex={0}
            aria-label={`${shortDate(v.trained_at)}: ${t.seriesModel} ${score(v.brier_lightgbm)}, ${t.seriesHistory} ${score(v.brier_history)}, ${t.seriesSame} ${score(v.brier_same_as_now)}`}
            onMouseEnter={() => onSelect(i)}
            onFocus={() => onSelect(i)}
            onClick={() => onSelect(i)}
          />
        ))}
      </svg>

      <figcaption className="qc-key">
        {narrow &&
          lines.map((l) => (
            <span key={l.key} className="qc-key__item">
              <span className={`qc-key__line ${l.className}`} aria-hidden="true" />
              {l.label}
            </span>
          ))}
        <span className="qc-key__item">
          <span className="qc-key__band" aria-hidden="true" />
          {t.bandBetter}
        </span>
        {anyWorse && (
          <span className="qc-key__item">
            <span className="qc-key__band qc-key__band--worse" aria-hidden="true" />
            {t.bandWorse}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
