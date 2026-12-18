// Details of the selected station: prediction, live status, chargers, reliability, best times.
import { ARRIVALS, arrivalText, type Arrival, type Station } from "../lib/api";
import { RELIABILITY, TONE_COLOR, forecastTone, forecastWords, liveTone, pct } from "../lib/status";
import AvailabilityChart from "./AvailabilityChart";
import { AlertIcon, BoltIcon, CloseIcon, PlugIcon, ShieldIcon } from "./Icons";

type Props = {
  station: Station;
  arrival: Arrival;
  onArrival: (a: Arrival) => void;
  pFree: number | undefined;
  forecastReady: boolean;
  forecastError: string | null;
  connector: string;
  fastOnly: boolean;
  onClose: () => void;
};

export default function StationPanel(p: Props) {
  const s = p.station;
  const filtered = p.connector !== "" || p.fastOnly;
  const points = p.fastOnly ? "fast points" : "points";

  return (
    <aside className="panel" aria-label="Station details">
      <div className="panel__head">
        <div>
          {s.arrondissement && <span className="eyebrow">{s.arrondissement}</span>}
          <h2 className="panel__title">{s.adresse}</h2>
        </div>
        <button className="icon-button" onClick={p.onClose} aria-label="Close station details">
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="panel__scroll">
        <Hero {...p} />

        <section className="panel__section">
          <div className="section-head">
            <h3>Right now</h3>
            <span className="chip chip--live">Live</span>
          </div>
          <PointsBar s={s} points={points} />
        </section>

        <section className="panel__section">
          <div className="section-head">
            <h3>Chargers</h3>
          </div>
          {s.max_power_kw === null ? (
            <p className="muted">Charger details unavailable for this station.</p>
          ) : (
            <>
              <div className="facts">
                <div className="fact">
                  <BoltIcon size={16} />
                  <div>
                    <div className="fact__value num">{s.max_power_kw} kW</div>
                    <div className="fact__label">Maximum power</div>
                  </div>
                </div>
                <div className="fact">
                  <PlugIcon size={16} />
                  <div>
                    <div className="fact__value num">
                      {s.fast_total > 0 ? `${s.fast_available} / ${s.fast_total}` : "None"}
                    </div>
                    <div className="fact__label">Fast chargers free</div>
                  </div>
                </div>
              </div>
              <div className="badges">
                {s.connectors.map((c) => (
                  <span key={c} className={`badge ${c === p.connector ? "badge--match" : ""}`}>
                    {c}
                  </span>
                ))}
              </div>
            </>
          )}
        </section>

        <Reliability s={s} />

        <AvailabilityChart adresse={s.adresse} />

        {p.arrival !== 0 && filtered && (
          <p className="note">
            Predictions cover any charger at this station: connector and fast-charger filters
            apply to the live counts only.
          </p>
        )}
      </div>
    </aside>
  );
}

function Hero(p: Props) {
  const s = p.station;

  if (p.arrival === 0) {
    const tone = liveTone(s);
    return (
      <section className="hero">
        <div className="hero__kicker">
          <span className="chip chip--live">Live</span> Available now
        </div>
        <div className="hero__value num" style={{ color: TONE_COLOR[tone] }}>
          {s.available}
          <span className="hero__unit"> / {s.total} free</span>
        </div>
        <div className="hero__ahead">
          <span>See the prediction for</span>
          {ARRIVALS.filter((a) => a.value !== 0).map((a) => (
            <button key={a.value} className="link-button" onClick={() => p.onArrival(a.value)}>
              {a.short}
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (p.forecastError) {
    return (
      <section className="hero hero--muted">
        <div className="hero__kicker">
          <AlertIcon size={15} /> Prediction unavailable
        </div>
        <p className="muted">
          {p.forecastError}. The map shows live availability in the meantime.
        </p>
      </section>
    );
  }

  if (!p.forecastReady) {
    return (
      <section className="hero">
        <div className="hero__kicker">
          <span className="chip chip--predicted">Prediction</span> If you arrive in{" "}
          {arrivalText(p.arrival)}
        </div>
        <div className="skeleton skeleton--hero" />
      </section>
    );
  }

  if (p.pFree === undefined) {
    return (
      <section className="hero hero--muted">
        <div className="hero__kicker">
          <span className="chip chip--predicted">Prediction</span> If you arrive in{" "}
          {arrivalText(p.arrival)}
        </div>
        <p className="muted">No prediction: no charger is working at this station.</p>
      </section>
    );
  }

  const tone = forecastTone(p.pFree);
  return (
    <section className="hero">
      <div className="hero__kicker">
        <span className="chip chip--predicted">Prediction</span> If you arrive in{" "}
        {arrivalText(p.arrival)}
      </div>
      <div className="hero__row">
        <div className="hero__value num" style={{ color: TONE_COLOR[tone] }} key={`${p.arrival}`}>
          {pct(p.pFree)}
        </div>
        <div className="hero__words">
          <strong>{forecastWords(p.pFree)}</strong>
          <span>chance of a free charger</span>
        </div>
      </div>
      <div className="meter meter--hero" aria-hidden="true">
        <div
          className="meter__fill"
          style={{ width: pct(p.pFree), background: TONE_COLOR[tone] }}
        />
      </div>
    </section>
  );
}

function PointsBar({ s, points }: { s: Station; points: string }) {
  const parts = [
    { key: "available", n: s.available, label: "Available" },
    { key: "occupied", n: s.occupied, label: "Charging" },
    { key: "oos", n: s.out_of_service, label: "Out of service" },
  ];
  const total = Math.max(1, s.total);
  return (
    <>
      <div className="stack" aria-hidden="true">
        {parts.map(
          (part) =>
            part.n > 0 && (
              <div
                key={part.key}
                className={`stack__part stack__part--${part.key}`}
                style={{ width: `${(part.n / total) * 100}%` }}
              />
            )
        )}
      </div>
      <div className="stack-legend">
        {parts.map((part) => (
          <div key={part.key} className="stack-legend__item">
            <span className={`swatch swatch--${part.key}`} />
            <span className="stack-legend__n num">{part.n}</span>
            {part.label}
          </div>
        ))}
      </div>
      <p className="footnote">
        {s.total} {points} at this station
      </p>
    </>
  );
}

function Reliability({ s }: { s: Station }) {
  if (s.reliability === null || s.out_of_service_share === null) return null;
  const { label, tone } = RELIABILITY[s.reliability];
  return (
    <section className="panel__section">
      <div className="section-head">
        <h3>Reliability</h3>
      </div>
      <div className={`reliability tone-text-${tone}`}>
        <ShieldIcon size={18} />
        <div>
          <strong>{label}</strong>
          <div className="muted">
            Out of service <span className="num">{pct(s.out_of_service_share)}</span> of the time over the last 7 days
          </div>
        </div>
      </div>
    </section>
  );
}
