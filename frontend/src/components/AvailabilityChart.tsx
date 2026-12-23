// Chance of finding a free charger at each hour, weekdays or weekend.
import { useEffect, useState } from "react";
import { getJson, type DayType, type StationProfile } from "../lib/api";
import { TONE_COLOR, forecastTone, pct } from "../lib/status";

// Below this gap between the best and the worst hour, the hour does not matter
const FLAT_GAP = 0.05;

// Profiles change slowly (recomputed hourly): keep each station's result for the visit
const profileCache = new Map<string, StationProfile>();

export default function AvailabilityChart({ adresse }: { adresse: string }) {
  const today = new Date().getDay(); // 0 = Sunday, 6 = Saturday
  const todayType: DayType = today === 0 || today === 6 ? "weekend" : "weekday";
  const nowHour = new Date().getHours();

  const [profile, setProfile] = useState<StationProfile | null>(
    profileCache.get(adresse) ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [dayType, setDayType] = useState<DayType>(todayType);

  useEffect(() => {
    setError(null);
    const cached = profileCache.get(adresse);
    setProfile(cached ?? null);
    if (cached) return; // already loaded once
    const controller = new AbortController();
    getJson<StationProfile>(
      `/stations/profile?adresse=${encodeURIComponent(adresse)}`,
      controller.signal
    )
      .then((result) => {
        profileCache.set(adresse, result);
        setProfile(result);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort(); // another station selected before the answer
  }, [adresse]);

  return (
    <section className="panel__section">
      <div className="section-head">
        <h3>Best times to charge</h3>
        <div className="segmented segmented--small" role="tablist" aria-label="Day type">
          {(["weekday", "weekend"] as DayType[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={dayType === t}
              className={`segmented__option ${dayType === t ? "is-active" : ""}`}
              onClick={() => setDayType(t)}
            >
              {t === "weekday" ? "Weekdays" : "Weekend"}
            </button>
          ))}
        </div>
      </div>
      <ChartBody
        profile={profile}
        error={error}
        dayType={dayType}
        showNow={dayType === todayType}
        nowHour={nowHour}
      />
    </section>
  );
}

function ChartBody({
  profile,
  error,
  dayType,
  showNow,
  nowHour,
}: {
  profile: StationProfile | null;
  error: string | null;
  dayType: DayType;
  showNow: boolean;
  nowHour: number;
}) {
  if (error) return <p className="muted">Best times unavailable ({error}).</p>;
  if (!profile) return <div className="skeleton skeleton--chart" />;

  const hours = profile[dayType];
  if (hours.length === 0) return <p className="muted">Not enough data yet for this day type.</p>;

  const byHour = new Map(hours.map((h) => [h.hour, h.p_free]));
  const best = [...hours].sort((a, b) => b.p_free - a.p_free)[0];
  const worst = [...hours].sort((a, b) => a.p_free - b.p_free)[0];
  const flat = best.p_free - worst.p_free < FLAT_GAP; // same chance all day

  return (
    <>
      <p className="chart__caption">Chance of finding a free charger, by hour</p>
      <div className="chart" role="img" aria-label="Hourly chance of a free charger">
        {Array.from({ length: 24 }, (_, hour) => {
          const p = byHour.get(hour);
          const isNow = showNow && hour === nowHour;
          return (
            <div
              key={hour}
              className={`chart__col ${isNow ? "is-now" : ""}`}
              title={p === undefined ? `${hour} h: no data` : `${hour} h: ${pct(p)}`}
            >
              <div
                className={`chart__bar ${p === undefined ? "is-empty" : ""}`}
                style={{
                  height: p === undefined ? "4%" : `${Math.max(4, p * 100)}%`,
                  background: p === undefined ? undefined : TONE_COLOR[forecastTone(p)],
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="chart__axis num">
        {[0, 6, 12, 18, 23].map((h) => (
          <span key={h} style={{ left: `${((h + 0.5) / 24) * 100}%` }}>
            {h}h
          </span>
        ))}
      </div>

      {flat ? (
        <dl className="insights">
          <div className="insight insight--wide">
            <dt>Any time</dt>
            <dd>
              <span className="insight__detail">
                About <span className="num">{pct(best.p_free)}</span> chance of a free charger at
                every hour: the time of day makes no real difference here.
              </span>
            </dd>
          </div>
        </dl>
      ) : (
        <dl className="insights">
          <div className="insight">
            <dt>Best time</dt>
            <dd>
              <span className="insight__value num">{String(best.hour).padStart(2, "0")}:00</span>
              <span className="insight__detail">
                <span className="num">{pct(best.p_free)}</span> chance of a free charger
              </span>
            </dd>
          </div>
          <div className="insight">
            <dt>Busiest time</dt>
            <dd>
              <span className="insight__value num">{String(worst.hour).padStart(2, "0")}:00</span>
              <span className="insight__detail">
                <span className="num">{pct(worst.p_free)}</span> chance of a free charger
              </span>
            </dd>
          </div>
        </dl>
      )}
      <p className="footnote">
        {showNow && <span className="now-key" aria-hidden="true" />}
        {showNow ? "The line marks the current hour. " : ""}Based on past days.
      </p>
    </>
  );
}
