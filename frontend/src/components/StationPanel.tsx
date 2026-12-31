// Details of the selected station: actions, prediction, live status, chargers, reliability, best times.
import { useEffect, useState } from "react";
import { ARRIVALS, type Arrival, type Station } from "../lib/api";
import { formatPct, useLang } from "../lib/i18n";
import { copyText, googleMapsDirections, stationLink, wazeDirections } from "../lib/share";
import { TONE_COLOR, forecastTone } from "../lib/status";
import AvailabilityChart from "./AvailabilityChart";
import { CheckIcon, CloseIcon, LinkIcon, RouteIcon, ShieldIcon, StarIcon } from "./Icons";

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
  backToNearby: string | null; // the searched place, if the user came from the list
  isFavourite: boolean;
  onToggleFavourite: () => void;
};

export default function StationPanel(p: Props) {
  const { t } = useLang();
  const s = p.station;
  const filtered = p.connector !== "" || p.fastOnly;

  return (
    <aside className="panel" aria-label={t.stationDetails}>
      {p.backToNearby && (
        <button type="button" className="panel__back" onClick={p.onClose}>
          {t.backTo(p.backToNearby)}
        </button>
      )}
      <div className="panel__head">
        <div>
          {s.arrondissement && <span className="panel__place">{s.arrondissement}</span>}
          <h2 className="panel__title">{s.adresse}</h2>
        </div>
        <div className="panel__head-actions">
          <button
            type="button"
            className={`icon-button fav-button ${p.isFavourite ? "is-on" : ""}`}
            onClick={p.onToggleFavourite}
            aria-pressed={p.isFavourite}
            aria-label={p.isFavourite ? t.removeFavourite : t.addFavourite}
            title={p.isFavourite ? t.removeFavourite : t.addFavourite}
          >
            <StarIcon size={18} filled={p.isFavourite} />
          </button>
          <button type="button" className="icon-button" onClick={p.onClose} aria-label={t.closeDetails}>
            <CloseIcon size={18} />
          </button>
        </div>
      </div>

      <div className="panel__scroll">
        <Actions s={s} />

        <Hero {...p} />

        <section className="panel__section">
          <div className="section-head">
            <h3>{t.rightNow}</h3>
            <span className="section-head__note">{t.live}</span>
          </div>
          <PointsBar s={s} fast={p.fastOnly} />
        </section>

        <section className="panel__section">
          <div className="section-head">
            <h3>{t.chargers}</h3>
          </div>
          {s.max_power_kw === null ? (
            <p className="muted">{t.chargerDetailsUnavailable}</p>
          ) : (
            <>
              <dl className="facts">
                <div className="fact">
                  <dt>{t.maxPower}</dt>
                  <dd className="num">{s.max_power_kw} kW</dd>
                </div>
                <div className="fact">
                  <dt>{t.fastFree}</dt>
                  <dd className="num">
                    {s.fast_total > 0 ? `${s.fast_available} / ${s.fast_total}` : t.none}
                  </dd>
                </div>
              </dl>
              <div className="badges" aria-label={t.connectors}>
                {s.connectors.map((c) => (
                  <span key={c} className={`badge ${c === p.connector ? "badge--match" : ""}`}>
                    {t.connectorName(c)}
                  </span>
                ))}
              </div>
            </>
          )}
        </section>

        <Reliability s={s} />

        <AvailabilityChart adresse={s.adresse} />

        {p.arrival !== 0 && filtered && <p className="note">{t.filtersNote}</p>}
      </div>
    </aside>
  );
}

// Directions in Google Maps or Waze, and a link to share this station
function Actions({ s }: { s: Station }) {
  const { t } = useLang();
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");

  // The confirmation fades after two seconds
  useEffect(() => {
    if (copied === "idle") return;
    const id = setTimeout(() => setCopied("idle"), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => setCopied((await copyText(stationLink(s.adresse))) ? "ok" : "failed");

  return (
    <div className="actions">
      <a
        className="action action--primary"
        href={googleMapsDirections(s.lat, s.lon)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <RouteIcon size={16} /> {t.directions}
      </a>
      <a className="action" href={wazeDirections(s.lat, s.lon)} target="_blank" rel="noopener noreferrer">
        Waze
      </a>
      <button type="button" className="action" onClick={copy} aria-live="polite">
        {copied === "ok" ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
        {copied === "ok" ? t.linkCopied : copied === "failed" ? t.copyFailed : t.copyLink}
      </button>
    </div>
  );
}

function Hero(p: Props) {
  const { t, lang } = useLang();
  const s = p.station;
  const question = t.ifYouArrive(p.arrival);

  if (p.arrival === 0) {
    return (
      <section className="hero" aria-label={t.availableNow}>
        <div className="hero__question">{t.availableNow}</div>
        <div className="hero__row">
          <div className="hero__value num">
            {s.available}
            <span className="hero__unit">{t.ofFree(s.total)}</span>
          </div>
        </div>
        <div className="hero__ahead">
          <span>{t.arrivingLater}</span>
          {ARRIVALS.filter((a) => a.value !== 0).map((a) => (
            <button key={a.value} type="button" className="link-button" onClick={() => p.onArrival(a.value)}>
              {t.arrivalShort(a.value)}
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (p.forecastError) {
    return (
      <section className="hero">
        <div className="hero__question">{question}</div>
        <p className="muted">{t.predictionError(p.forecastError)}</p>
      </section>
    );
  }

  if (!p.forecastReady) {
    return (
      <section className="hero">
        <div className="hero__question">{question}</div>
        <div className="skeleton skeleton--hero" />
      </section>
    );
  }

  if (p.pFree === undefined) {
    return (
      <section className="hero">
        <div className="hero__question">{question}</div>
        <p className="muted">{t.noPrediction}</p>
      </section>
    );
  }

  const tone = forecastTone(p.pFree);
  return (
    <section className="hero" aria-label={t.predictionLabel}>
      <div className="hero__question">{question}</div>
      <div className="hero__row">
        <div className="hero__value num" key={p.arrival}>
          {formatPct(p.pFree, lang)}
        </div>
        <div className="hero__words">
          <span className="hero__level">
            <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
            {t.likelihood(p.pFree)}
          </span>
          <span>{t.chanceOfFree}</span>
        </div>
      </div>
      <div className="meter meter--hero" aria-hidden="true">
        <div className="meter__fill" style={{ transform: `scaleX(${p.pFree})`, background: TONE_COLOR[tone] }} />
      </div>
    </section>
  );
}

function PointsBar({ s, fast }: { s: Station; fast: boolean }) {
  const { t } = useLang();
  const parts = [
    { key: "available", n: s.available, label: t.available },
    { key: "occupied", n: s.occupied, label: t.charging },
    { key: "oos", n: s.out_of_service, label: t.outOfService },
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
            <span className={`swatch swatch--${part.key}`} aria-hidden="true" />
            <span className="stack-legend__n num">{part.n}</span>
            {part.label}
          </div>
        ))}
      </div>
      <p className="footnote">{t.pointsAtStation(s.total, fast)}</p>
    </>
  );
}

const RELIABILITY_TONE = { reliable: "green", sometimes: "amber", often: "red" } as const;

function Reliability({ s }: { s: Station }) {
  const { t, lang } = useLang();
  if (s.reliability === null || s.out_of_service_share === null) return null;
  return (
    <section className="panel__section">
      <div className="section-head">
        <h3>{t.reliability}</h3>
        <span className="section-head__note">{t.last7Days}</span>
      </div>
      <div className={`reliability tone-panel-${RELIABILITY_TONE[s.reliability]}`}>
        <ShieldIcon size={18} />
        <div>
          <strong>{t.reliabilityLabel(s.reliability)}</strong>
          <span className="muted">
            {t.outOfServiceShare} <span className="num">{formatPct(s.out_of_service_share, lang)}</span>{" "}
            {t.ofTheTime}
          </span>
        </div>
      </div>
    </section>
  );
}
