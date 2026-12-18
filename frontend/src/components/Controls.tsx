// Arrival-time selector (the main control), filters and the map legend.
import { ARRIVALS, CONNECTORS, FAST_KW, formatTime, type Arrival } from "../lib/api";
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
  if (p.arrival === 0) {
    return (
      <span className="mode">
        Showing <strong>live availability</strong>
      </span>
    );
  }
  if (p.forecastError) {
    return (
      <span className="mode mode--error">
        <strong>Prediction unavailable</strong>, showing live availability
      </span>
    );
  }
  if (p.forecastLoading && !p.forecastUpdatedAt) {
    return <span className="mode">Loading the prediction</span>;
  }
  return (
    <span className="mode">
      Showing the <strong>prediction</strong>, updated{" "}
      <span className="num">{formatTime(p.forecastUpdatedAt)}</span>
    </span>
  );
}

export default function Controls(p: Props) {
  return (
    <section className="controls" aria-label="Arrival time and filters">
      <div className="controls__group">
        <span className="controls__label" id="arrival-label">
          <ClockIcon size={15} /> Arriving
        </span>
        <div className="segmented" role="radiogroup" aria-labelledby="arrival-label">
          {ARRIVALS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={p.arrival === value}
              className={`segmented__option ${p.arrival === value ? "is-active" : ""}`}
              onClick={() => p.onArrival(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <ModeText {...p} />
      </div>

      <div className="controls__group controls__filters">
        <span className={`updating ${p.updating ? "is-visible" : ""}`} aria-live="polite">
          {p.updating && (
            <>
              <span className="spinner" /> Updating
            </>
          )}
        </span>
        <label className="select">
          Connector
          <select
            name="connector"
            value={p.connector}
            onChange={(e) => p.onConnector(e.target.value)}
          >
            <option value="">Any</option>
            {CONNECTORS.map((c) => (
              <option key={c} value={c}>
                {c}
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
          Fast only ({FAST_KW} kW and up)
        </label>
      </div>
    </section>
  );
}

export function Legend({ predicted }: { predicted: boolean }) {
  const items = predicted
    ? [
        ["green", "80% or more"],
        ["amber", "50 to 80%"],
        ["red", "Under 50%"],
        ["grey", "No prediction"],
      ]
    : [
        ["green", "A charger is free"],
        ["red", "All chargers busy"],
        ["grey", "Out of service"],
      ];
  return (
    <div className="legend" aria-label="Map legend">
      <div className="legend__title">
        {predicted ? "Chance of a free charger" : "Live status"}
      </div>
      {items.map(([tone, text]) => (
        <div key={tone} className="legend__item">
          <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
          {text}
        </div>
      ))}
    </div>
  );
}
