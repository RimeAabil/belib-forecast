// Arrival-time selector (the main control), filters as chips, and the map legend.
import { ARRIVALS, CONNECTORS, FAST_KW, formatTime, type Arrival } from "../lib/api";
import { useLang } from "../lib/i18n";
import { BoltIcon, ClockIcon } from "./Icons";

type Props = {
  arrival: Arrival;
  onArrival: (a: Arrival) => void;
  connectors: string[]; // empty = any connector
  onConnectors: (c: string[]) => void;
  fastOnly: boolean;
  onFastOnly: (v: boolean) => void;
  forecastError: string | null;
  forecastLoading: boolean;
  forecastUpdatedAt: Date | null;
  updating: boolean; // stations reloading after a filter change
};

function ModeText(p: Props) {
  const { t } = useLang();
  if (p.arrival === 0) {
    return (
      <span className="mode">
        {t.showingLive} <strong>{t.liveAvailability}</strong>
      </span>
    );
  }
  if (p.forecastError) {
    return (
      <span className="mode mode--error">
        <strong>{t.predictionUnavailable}</strong>
        {t.showingLiveInstead}
      </span>
    );
  }
  if (p.forecastLoading && !p.forecastUpdatedAt) {
    return <span className="mode">{t.loadingPrediction}</span>;
  }
  return (
    <span className="mode">
      {t.showingThe} <strong className="mode__accent">{t.prediction}</strong>, {t.updated}{" "}
      <span className="num">{formatTime(p.forecastUpdatedAt)}</span>
    </span>
  );
}

export default function Controls(p: Props) {
  const { t } = useLang();
  return (
    <section className="controls" aria-label={t.arrivalAndFilters}>
      <div className="control-block">
        <span className="eyebrow" id="arrival-label">
          <ClockIcon size={13} /> {t.arriving}
        </span>
        <div className="segmented" role="radiogroup" aria-labelledby="arrival-label">
          {ARRIVALS.map(({ value }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={p.arrival === value}
              className={`segmented__option ${p.arrival === value ? "is-active" : ""}`}
              onClick={() => p.onArrival(value)}
            >
              {t.arrivalLabel(value)}
            </button>
          ))}
        </div>
        <ModeText {...p} />
      </div>

      <div className="control-block control-block--filters">
        <span className="eyebrow">
          {t.filters}
          <span className={`updating ${p.updating ? "is-visible" : ""}`} aria-live="polite">
            {p.updating && <span className="spinner" aria-label={t.updating} />}
          </span>
        </span>
        <div className="chips" role="group" aria-label={t.connector}>
          <button
            type="button"
            aria-pressed={p.connectors.length === 0}
            className={`chip ${p.connectors.length === 0 ? "is-active" : ""}`}
            onClick={() => p.onConnectors([])}
          >
            {t.anyConnector}
          </button>
          {CONNECTORS.map((c) => {
            const on = p.connectors.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                className={`chip ${on ? "is-active" : ""}`}
                // Toggle this connector; the others stay as they are
                onClick={() =>
                  p.onConnectors(on ? p.connectors.filter((x) => x !== c) : [...p.connectors, c])
                }
              >
                {t.connectorName(c)}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={`chip chip--fast ${p.fastOnly ? "is-active" : ""}`}
          aria-pressed={p.fastOnly}
          onClick={() => p.onFastOnly(!p.fastOnly)}
        >
          <BoltIcon size={13} /> {t.fastChip(FAST_KW)}
        </button>
      </div>
    </section>
  );
}

export function Legend({ predicted }: { predicted: boolean }) {
  const { t } = useLang();
  const items = predicted
    ? [
        ["green", t.legend80],
        ["amber", t.legend50],
        ["red", t.legendUnder50],
        ["grey", t.legendNoPrediction],
      ]
    : [
        ["green", t.legendFree],
        ["red", t.legendBusy],
        ["grey", t.legendOut],
      ];
  return (
    <div className="legend" aria-label={t.mapLegend}>
      <div className="legend__title">{predicted ? t.legendChance : t.legendLive}</div>
      {items.map(([tone, text]) => (
        <div key={tone} className="legend__item">
          <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
          {text}
        </div>
      ))}
    </div>
  );
}
