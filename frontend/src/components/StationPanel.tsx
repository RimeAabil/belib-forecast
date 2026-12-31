// Details of the selected station, in the order a driver decides:
// free now, chances on arrival (15, 30, 60 min), how to get there, chargers, reliability, best times.
import { useEffect, useId, useState } from "react";
import type { Arrival, Station } from "../lib/api";
import type { Horizon } from "../lib/hooks";
import { formatPct, useLang } from "../lib/i18n";
import { copyText, googleMapsDirections, stationLink, wazeDirections } from "../lib/share";
import { TONE_COLOR, forecastTone, liveTone } from "../lib/status";
import AvailabilityChart from "./AvailabilityChart";
import { CheckIcon, CloseIcon, LinkIcon, RouteIcon, ShieldIcon, StarIcon } from "./Icons";

type Props = {
  station: Station;
  arrival: Arrival;
  onArrival: (a: Arrival) => void;
  horizons: { values: Partial<Record<Horizon, number>>; loading: boolean; error: string | null };
  connectors: string[];
  fastOnly: boolean;
  onClose: () => void;
  backToNearby: string | null; // the searched place, if the user came from the list
  isFavourite: boolean;
  onToggleFavourite: () => void;
};

export default function StationPanel(p: Props) {
  const { t } = useLang();
  const s = p.station;
  const filtered = p.connectors.length > 0 || p.fastOnly;

  return (
    <aside className="detail" aria-label={t.stationDetails}>
      {p.backToNearby && (
        <button type="button" className="detail__back" onClick={p.onClose}>
          ← {t.backTo(p.backToNearby)}
        </button>
      )}
      <div className="detail__head">
        <div className="detail__title-block">
          {s.arrondissement && <span className="eyebrow">{s.arrondissement}</span>}
          <h2 className="detail__title">{s.adresse}</h2>
        </div>
        <div className="detail__head-actions">
          <button
            type="button"
            className={`icon-button fav-button ${p.isFavourite ? "is-on" : ""}`}
            onClick={p.onToggleFavourite}
            aria-pressed={p.isFavourite}
            aria-label={p.isFavourite ? t.removeFavourite : t.addFavourite}
            title={p.isFavourite ? t.removeFavourite : t.addFavourite}
          >
            <StarIcon size={17} filled={p.isFavourite} />
          </button>
          <button type="button" className="icon-button" onClick={p.onClose} aria-label={t.closeDetails}>
            <CloseIcon size={17} />
          </button>
        </div>
      </div>

      <div className="detail__scroll">
        <NowBlock s={s} fast={p.fastOnly} />
        <Horizons {...p} filtered={filtered} />
        <Actions s={s} />

        <section className="card">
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
                  <dd className="num">
                    {s.max_power_kw}
                    <span className="fact__unit"> kW</span>
                  </dd>
                </div>
                <div className="fact">
                  <dt>{t.fastFree}</dt>
                  <dd className="num">
                    {s.fast_total > 0 ? `${s.fast_available}/${s.fast_total}` : t.none}
                  </dd>
                </div>
              </dl>
              <div className="badges" aria-label={t.connectors}>
                {s.connectors.map((c) => (
                  <span key={c} className={`badge ${p.connectors.includes(c) ? "badge--match" : ""}`}>
                    {t.connectorName(c)}
                  </span>
                ))}
              </div>
            </>
          )}
        </section>

        <Reliability s={s} />

        <section className="card">
          <AvailabilityChart adresse={s.adresse} />
        </section>
      </div>
    </aside>
  );
}

// Free now, with the split of the station's points
function NowBlock({ s, fast }: { s: Station; fast: boolean }) {
  const { t } = useLang();
  const tone = liveTone(s);
  const parts = [
    { key: "free", n: s.available, label: t.available },
    { key: "occupied", n: s.occupied, label: t.charging },
    { key: "unavailable", n: s.out_of_service, label: t.outOfService },
  ];
  const total = Math.max(1, s.total);
  return (
    <section className={`now now--${tone}`} aria-label={t.rightNow}>
      <div className="now__row">
        <div>
          <span className="eyebrow">
            <span className="pulse-dot" aria-hidden="true" /> {t.rightNow}
          </span>
          <div className="now__figure num">
            {s.available}
            <span className="now__total"> / {s.total}</span>
          </div>
          <div className="now__caption">{t.pointsAtStation(s.total, fast)}</div>
        </div>
      </div>
      <div className="segbar segbar--thin" aria-hidden="true">
        {parts.map(
          (part) =>
            part.n > 0 && (
              <span
                key={part.key}
                className={`segbar__part segbar__part--${part.key}`}
                style={{ flexGrow: part.n / total }}
              />
            )
        )}
      </div>
      <div className="now__legend">
        {parts.map((part) => (
          <span key={part.key} className="now__item">
            <span className={`dot dot--${part.key}`} aria-hidden="true" />
            <span className="num">{part.n}</span> {part.label}
          </span>
        ))}
      </div>
    </section>
  );
}

// The three arrival times side by side; choosing one also colours the map with it
function Horizons(p: Props & { filtered: boolean }) {
  const { t, lang } = useLang();
  const hs: Horizon[] = [15, 30, 60];
  const { values, loading, error } = p.horizons;
  const empty = !loading && !error && Object.keys(values).length === 0;

  return (
    <section className="card card--forecast" aria-label={t.atArrival}>
      <div className="section-head">
        <h3>{t.atArrival}</h3>
        <span className="section-head__note">{t.chanceOfFree}</span>
      </div>

      {error ? (
        <p className="muted">{t.forecastsUnavailable(error)}</p>
      ) : empty ? (
        <p className="muted">{t.noForecastStation}</p>
      ) : (
        <div className="horizons">
          {hs.map((h) => {
            const v = values[h];
            const active = p.arrival === h;
            return (
              <button
                key={h}
                type="button"
                className={`horizon ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => p.onArrival(active ? 0 : h)}
                title={t.showOnMap}
              >
                <Ring value={v} />
                <span className="horizon__when">{t.horizonIn(h)}</span>
                <span className={`horizon__words tone-text-${forecastTone(v)}`}>
                  {v === undefined ? (loading ? "…" : "–") : t.likelihood(v)}
                </span>
                <span className="sr-only">{v === undefined ? "" : formatPct(v, lang)}</span>
              </button>
            );
          })}
        </div>
      )}
      {p.filtered && <p className="note">{t.forecastNote}</p>}
    </section>
  );
}

// A thin violet progress ring with the percentage in the middle
// (the word under it carries the availability colour)
function Ring({ value }: { value: number | undefined }) {
  const { lang } = useLang();
  const gradient = useId();
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="ring" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="64" height="64">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c4b5fd" />
            <stop offset="55%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
        <circle className="ring__track" cx="32" cy="32" r={r} />
        <circle
          className="ring__value"
          cx="32"
          cy="32"
          r={r}
          stroke={`url(#${gradient})`}
          strokeDasharray={c}
          strokeDashoffset={value === undefined ? c : c * (1 - value)}
        />
      </svg>
      <span className="ring__label num">
        {value === undefined ? (
          <span className="ring__skeleton" />
        ) : (
          formatPct(value, lang).replace(/\s?%/, "")
        )}
        {value !== undefined && <span className="ring__pct">%</span>}
      </span>
    </span>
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
        <RouteIcon size={15} /> {t.directions}
      </a>
      <a className="action" href={wazeDirections(s.lat, s.lon)} target="_blank" rel="noopener noreferrer">
        Waze
      </a>
      <button type="button" className="action" onClick={copy} aria-live="polite">
        {copied === "ok" ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
        {copied === "ok" ? t.linkCopied : copied === "failed" ? t.copyFailed : t.copyLink}
      </button>
    </div>
  );
}

const RELIABILITY_TONE = { reliable: "green", sometimes: "amber", often: "red" } as const;

function Reliability({ s }: { s: Station }) {
  const { t, lang } = useLang();
  if (s.reliability === null || s.out_of_service_share === null) return null;
  const tone = RELIABILITY_TONE[s.reliability];
  const inService = 1 - s.out_of_service_share;
  return (
    <section className="card">
      <div className="section-head">
        <h3>{t.reliability}</h3>
        <span className="section-head__note">{t.last7Days}</span>
      </div>
      <div className="reliability">
        <span className={`reliability__icon tone-text-${tone}`}>
          <ShieldIcon size={18} />
        </span>
        <div className="reliability__body">
          <div className="reliability__row">
            <strong>{t.reliabilityLabel(s.reliability)}</strong>
            <span className="num reliability__value">
              {formatPct(inService, lang)} <span className="muted">{t.inService.toLowerCase()}</span>
            </span>
          </div>
          <div className="meter" aria-hidden="true">
            <div
              className="meter__fill"
              style={{ transform: `scaleX(${inService})`, background: TONE_COLOR[tone] }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
