// The monitoring page (/monitoring): health of the data pipeline and of the model.
// Reads GET /monitoring every minute. No map here, so the page loads fast.
import { useEffect, type ReactNode } from "react";
import { formatNumber, useLang } from "../lib/i18n";
import { gainOverRules, useMonitoring, type Monitoring } from "../lib/monitoring";
import { ArrowLeftIcon, BrandIcon } from "./Icons";
import QualityChart from "./QualityChart";
import { LangSwitch, ThemeToggle } from "./TopBar";

function Card({ title, ok, children }: { title: string; ok: boolean; children: ReactNode }) {
  const { t } = useLang();
  return (
    <section className="mcard">
      <header className="mcard__head">
        <h2 className="mcard__title">{title}</h2>
        <span className={`mstatus ${ok ? "mstatus--ok" : "mstatus--alert"}`}>
          <span className="mstatus__dot" aria-hidden="true" />
          {ok ? t.statusOk : t.statusAlert}
        </span>
      </header>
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

function Overview({ m }: { m: Monitoring }) {
  const { t, lang } = useLang();
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  const dateTime = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const score = (v: number | null) => (v === null ? "—" : v.toFixed(3).replace(".", lang === "fr" ? "," : "."));
  const pct = (v: number | null) =>
    v === null ? "—" : `${Math.round(v * 100)}${lang === "fr" ? "\u00a0%" : "%"}`;
  const recent = [...m.history].reverse().slice(0, 7);

  return (
    <>
      <div className={`mbanner ${m.alerts.length ? "mbanner--alert" : "mbanner--ok"}`} role="status">
        {m.alerts.length === 0 ? (
          <p>{t.allGood}</p>
        ) : (
          <ul>
            {m.alerts.map((a) => (
              <li key={a}>{t.alerts[a]}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="monitor__cards">
        <Card title={t.modelCard} ok={m.model !== null && !m.model.stale}>
          {m.model ? (
            <>
              <p className="mcard__lead">{t.trainedAgo(m.model.age_hours)}</p>
              <dl className="mrows">
              <Row label={t.dataUntil} value={dateTime(m.model.data_until)} />
              <Row label={t.brierScore} hint={t.brierHint} value={score(m.model.brier)} />
              <Row label={t.aucFull} hint={t.aucHint} value={score(m.model.auc_full_now)} />
              </dl>
              <p className="mcard__note">{m.model.source === "database" ? t.sourceDatabase : t.sourceLocal}</p>
            </>
          ) : (
            <p className="mcard__lead">{t.noModel}</p>
          )}
        </Card>

        <Card title={t.dataCard} ok={m.data !== null && !m.data.stale}>
          {m.data ? (
            <>
              <p className="mcard__lead">
                {m.data.age_minutes === null ? "—" : t.ago(m.data.age_minutes)}
              </p>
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
          ) : (
            <p className="mcard__lead">{t.noDatabase}</p>
          )}
        </Card>

        <Card title={t.liveCard} ok={m.live.ok}>
          <p className="mcard__lead">{m.live.ok ? t.liveOk : t.liveDown}</p>
          <dl className="mrows">
            <Row label={t.pointsLive} value={formatNumber(m.live.n_points, lang)} />
          </dl>
        </Card>
      </div>

      <section className="mcard mcard--wide">
        <header className="mcard__head">
          <h2 className="mcard__title">{t.qualityTitle}</h2>
        </header>
        <p className="mcard__intro">{t.qualityIntro}</p>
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
                {recent.map((v) => (
                  <tr key={v.trained_at}>
                    <td>{dateTime(v.trained_at)}</td>
                    <td className="num">{score(v.brier_lightgbm)}</td>
                    <td className="num">{pct(gainOverRules(v))}</td>
                    <td className="num">{v.final_rows === null ? "—" : formatNumber(v.final_rows, lang)}</td>
                    <td className="num">{v.n_trees ?? "—"}</td>
                  </tr>
                ))}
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
        <div className="monitor__heading">
          <h1>{t.monitoringTitle}</h1>
          <p>{t.monitoringIntro}</p>
          {checked && (
            <p className="monitor__checked">
              {t.checkedAt} <span className="num">{checked}</span>
            </p>
          )}
        </div>

        {loading && !data && <p className="monitor__empty">{t.loadingMonitoring}</p>}
        {error && <p className="mbanner mbanner--alert" role="alert">{t.monitoringError(error)}</p>}
        {data && <Overview m={data} />}
      </main>
    </div>
  );
}
