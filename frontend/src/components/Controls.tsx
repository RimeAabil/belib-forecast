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

export default function Controls(p: Props) {
  const predicted = p.arrival !== 0;
  return (
    <section className="controls" aria-label="Arrival time and filters">
      <div className="controls__group">
        <span className="controls__label">
          <ClockIcon size={15} /> Arriving
        </span>
        <div className="segmented" role="radiogroup" aria-label="Arrival time">
          {ARRIVALS.map(({ value, label }) => (
            <button
              key={value}
              role="radio"
              aria-checked={p.arrival === value}
              className={`segmented__option ${p.arrival === value ? "is-active" : ""}`}
              onClick={() => p.onArrival(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className={`mode ${predicted ? "mode--predicted" : "mode--live"}`}>
          {predicted
            ? p.forecastError
              ? "Prediction unavailable · showing live"
              : p.forecastLoading && !p.forecastUpdatedAt
                ? "Loading prediction…"
                : `Prediction · ${formatTime(p.forecastUpdatedAt)}`
            : "Live availability"}
        </span>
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
          <span className="select__label">Connector</span>
          <select value={p.connector} onChange={(e) => p.onConnector(e.target.value)}>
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
            checked={p.fastOnly}
            onChange={(e) => p.onFastOnly(e.target.checked)}
          />
          <span className="toggle__track" aria-hidden="true">
            <span className="toggle__thumb" />
          </span>
          Fast only ({FAST_KW} kW+)
        </label>
      </div>
    </section>
  );
}

export function Legend({ predicted }: { predicted: boolean }) {
  const items = predicted
    ? [
        ["green", "80%+ likely free"],
        ["amber", "50–80%"],
        ["red", "Under 50%"],
        ["grey", "No prediction"],
      ]
    : [
        ["green", "Free charger now"],
        ["red", "All busy"],
        ["grey", "Out of service"],
      ];
  return (
    <div className="legend" aria-label="Map legend">
      <div className="legend__title">{predicted ? "Chance on arrival" : "Live status"}</div>
      {items.map(([tone, text]) => (
        <div key={tone} className="legend__item">
          <span className={`legend__dot tone-${tone}`} />
          {text}
        </div>
      ))}
    </div>
  );
}
