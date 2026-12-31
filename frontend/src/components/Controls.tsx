// Arrival-time selector (the main control), filters and the map legend.
import { ARRIVALS, CONNECTORS, FAST_KW, formatTime, type Arrival } from "../lib/api";
import { useLang } from "../lib/i18n";
import { ClockIcon } from "./Icons";

type Props = {
  arrival: Arrival;
  onArrival: (a: Arrival) => void;
  connector: string;
  onConnector: (c: string) => void;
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
      {t.showingThe} <strong>{t.prediction}</strong>, {t.updated}{" "}
      <span className="num">{formatTime(p.forecastUpdatedAt)}</span>
    </span>
  );
}

export default function Controls(p: Props) {
  const { t } = useLang();
  return (
    <section className="controls" aria-label={t.arrivalAndFilters}>
      <div className="controls__group">
        <span className="controls__label" id="arrival-label">
          <ClockIcon size={15} /> {t.arriving}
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
      </div>
      <ModeText {...p} />

      <div className="controls__group controls__filters">
        <label className="select">
          {t.connector}
          <select name="connector" value={p.connector} onChange={(e) => p.onConnector(e.target.value)}>
            <option value="">{t.anyConnector}</option>
            {CONNECTORS.map((c) => (
              <option key={c} value={c}>
                {t.connectorName(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            name="fast-only"
            checked={p.fastOnly}
            onChange={(e) => p.onFastOnly(e.target.checked)}
          />
          <span className="toggle__track" aria-hidden="true">
            <span className="toggle__thumb" />
          </span>
          {t.fastOnly(FAST_KW)}
        </label>
        <span className={`updating ${p.updating ? "is-visible" : ""}`} aria-live="polite">
          {p.updating && <span className="spinner" aria-label={t.updating} />}
        </span>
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
