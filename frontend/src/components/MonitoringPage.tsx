// The monitoring page (/monitoring): health of the data pipeline and of the model.
// Reads GET /monitoring every minute. No map here, so the page loads fast.
import { useEffect, type ReactNode } from "react";
import { formatNumber, useLang } from "../lib/i18n";
import { gainOverRules, useMonitoring, type Monitoring } from "../lib/monitoring";
import { ArrowLeftIcon, BrandIcon, DatabaseIcon, PulseIcon, SparkIcon } from "./Icons";
import QualityChart from "./QualityChart";
import { LangSwitch, ThemeToggle } from "./TopBar";

type CardProps = { title: string; icon: ReactNode; ok: boolean; lead: ReactNode; children?: ReactNode };

function Card({ title, icon, ok, lead, children }: CardProps) {
  const { t } = useLang();
  return (
    <section className={`mcard ${ok ? "" : "mcard--alert"}`}>
      <header className="mcard__head">
        <span className="mcard__icon" aria-hidden="true">
          {icon}
        </span>
        <h2 className="mcard__title">{title}</h2>
        <span className={`mstatus ${ok ? "mstatus--ok" : "mstatus--alert"}`}>
          <span className="mstatus__dot" aria-hidden="true" />
          {ok ? t.statusOk : t.statusAlert}
        </span>
      </header>
      <p className="mcard__lead">{lead}</p>
      {children}
    </section>
  );
}

function Row({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="mrow">
      <dt className="mrow__label">
        {label}
        {hint && <span className="mrow__hint">{hint}</span>}
      </dt>
      <dd className="mrow__value num">{value}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="mstat">
      <span className="mstat__value num">{value}</span>
      <span className="mstat__label">{label}</span>
    </div>
  );
}

function Overview({ m }: { m: Monitoring }) {
  const { t, lang } = useLang();
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  const dateTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const score = (v: number | null) => (v === null ? "—" : v.toFixed(3).replace(".", lang === "fr" ? "," : "."));
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}${lang === "fr" ? "\u00a0%" : "%"}`);

  const latest = m.history[m.history.length - 1] ?? null;
  const spanDays =
    m.history.length > 1
      ? Math.round(
          (new Date(m.history[m.history.length - 1].trained_at).getTime() - new Date(m.history[0].trained_at).getTime()) /
            86_400_000,
        )
      : 0;
  const recent = [...m.history].reverse().slice(0, 7);

  return (
    <>
      {m.alerts.length > 0 && (
        <div className="mbanner" role="alert">
          <ul>
            {m.alerts.map((a) => (
              <li key={a}>{t.alerts[a]}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="monitor__cards">
        <Card
          title={t.modelCard}
          icon={<SparkIcon size={18} />}
          ok={m.model !== null && !m.model.stale}
          lead={m.model ? t.trainedAgo(m.model.age_hours) : t.noModel}
        >
          {m.model && (
            <>
              <dl className="mrows">
                <Row label={t.dataUntil} value={dateTime(m.model.data_until)} />
                <Row label={t.brierScore} hint={t.brierHint} value={score(m.model.brier)} />
                <Row label={t.aucFull} hint={t.aucHint} value={score(m.model.auc_full_now)} />
              </dl>
              <p className="mcard__note">{m.model.source === "database" ? t.sourceDatabase : t.sourceLocal}</p>
            </>
          )}
        </Card>

        <Card
          title={t.dataCard}
          icon={<DatabaseIcon size={18} />}
          ok={m.data !== null && !m.data.stale}
          lead={m.data ? (m.data.age_minutes === null ? "—" : t.ago(m.data.age_minutes)) : t.noDatabase}
        >
          {m.data && (
            <>
              <dl className="mrows">
                <Row label={t.lastLoad} value={dateTime(m.data.last_run_at)} />
                <Row label={t.runs24h} value={formatNumber(m.data.runs_last_24h, lang)} />
                <Row label={t.events24h} value={formatNumber(m.data.new_events_last_24h, lang)} />
                {m.data.points_in_last_run !== null && (
                  <Row label={t.pointsLastRun} value={formatNumber(m.data.points_in_last_run, lang)} />
                )}
              </dl>
              {m.data.last_run_error && <p className="mcard__error">{`${t.lastRunError}: ${m.data.last_run_error}`}</p>}
            </>
          )}
        </Card>

        <Card
          title={t.liveCard}
          icon={<PulseIcon size={18} />}
          ok={m.live.ok}
          lead={m.live.ok ? t.liveOk : t.liveDown}
        >
          <dl className="mrows">
            <Row label={t.pointsLive} value={formatNumber(m.live.n_points, lang)} />
          </dl>
        </Card>
      </div>

      <section className="mcard mcard--wide">
        <header className="mquality__head">
          <div>
            <h2 className="mquality__title">{t.qualityTitle}</h2>
            <p className="mcard__intro">{t.qualityIntro}</p>
          </div>
        </header>

        <div className="mstats">
          <Stat label={t.statTrainings} value={formatNumber(m.history.length, lang)} />
          <Stat label={t.statLatest} value={score(latest?.brier_lightgbm ?? null)} />
          <Stat label={t.statGain} value={latest ? pct(gainOverRules(latest)) : "—"} />
          <Stat label={t.statSpan} value={t.spanDays(spanDays)} />
        </div>

        <QualityChart history={m.history} />

        {recent.length > 0 && (
          <div className="mtable-wrap">
            <table className="mtable">
              <caption>{t.recentTrainings}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.colTrained}</th>
                  <th scope="col">{t.brierScore}</th>
                  <th scope="col">{t.colGain}</th>
                  <th scope="col">{t.colRows}</th>
                  <th scope="col">{t.colTrees}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((v) => {
                  const gain = gainOverRules(v);
                  return (
                    <tr key={v.trained_at}>
                      <td>{dateTime(v.trained_at)}</td>
                      <td className="num">{score(v.brier_lightgbm)}</td>
                      <td>
                        <span className="mgain">
                          <span className="mgain__bar" aria-hidden="true">
                            <span style={{ width: `${Math.max(0, Math.min(1, (gain ?? 0) / 0.5)) * 100}%` }} />
                          </span>
                          <span className="num">{pct(gain)}</span>
                        </span>
                      </td>
                      <td className="num">{v.final_rows === null ? "—" : formatNumber(v.final_rows, lang)}</td>
                      <td className="num">{v.n_trees ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function MonitoringPage() {
  const { t, lang } = useLang();
  const { data, error, loading } = useMonitoring();

  useEffect(() => {
    document.title = `${t.monitoringTitle} · ${t.pageTitle}`;
  }, [t]);

  const checked = data
    ? new Date(data.checked_at).toLocaleTimeString(lang === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" })
    : null;
  const healthy = data !== null && data.alerts.length === 0;

  return (
    <div className="monitor">
      <header className="monitor__nav">
        <a className="monitor__back" href="/">
          <ArrowLeftIcon size={16} />
          <span>{t.backToMap}</span>
        </a>
        <span className="brand__mark" aria-hidden="true">
          <BrandIcon size={17} />
        </span>
        <div className="monitor__nav-end">
          <ThemeToggle />
          <LangSwitch />
        </div>
      </header>

      <main className="monitor__main">
        <div className="mhero">
          <div className="mhero__text">
            <h1>{t.monitoringTitle}</h1>
            <p>{t.monitoringIntro}</p>
          </div>
          {data && (
            <div className={`mhero__status ${healthy ? "is-ok" : "is-alert"}`} role="status">
              <span className="mhero__beacon" aria-hidden="true" />
              <span className="mhero__status-text">
                <strong>{healthy ? t.summaryOk : t.summaryAlerts(data.alerts.length)}</strong>
                {checked && (
                  <span>
                    {t.checkedAt} <span className="num">{checked}</span>
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        {loading && !data && <p className="monitor__empty">{t.loadingMonitoring}</p>}
        {error && (
          <p className="mbanner" role="alert">
            {t.monitoringError(error)}
          </p>
        )}
        {data && <Overview m={data} />}
      </main>
    </div>
  );
}
