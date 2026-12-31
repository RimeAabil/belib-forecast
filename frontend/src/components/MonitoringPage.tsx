// The monitoring page (/monitoring): health of the data pipeline and of the model.
// Reads GET /monitoring every minute. Laid out like a short report: a one-line verdict,
// the model's quality over time as the main element, the three checks beside it,
// and the training log below. Clicking a night in the chart or the log selects it in both.
import { useEffect, useState, type ReactNode } from "react";
import { formatNumber, useLang } from "../lib/i18n";
import { gainOverRules, useMonitoring, type Alert, type Monitoring, type ModelVersionScores } from "../lib/monitoring";
import { ArrowLeftIcon } from "./Icons";
import QualityChart from "./QualityChart";
import { LangSwitch, ThemeToggle } from "./TopBar";

const RUNS_PER_DAY = 288; // the collector runs every 5 minutes
const LOG_PREVIEW = 7;
const CHECK_OF_ALERT: Record<Alert, "model" | "data" | "live"> = {
  no_model: "model",
  model_stale: "model",
  data_stale: "data",
  database_down: "data",
  live_down: "live",
};

function useFormat() {
  const { lang } = useLang();
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  return {
    score: (v: number | null) => (v === null ? "—" : v.toFixed(3).replace(".", lang === "fr" ? "," : ".")),
    pct: (v: number | null) => {
      if (v === null) return "—";
      const n = Math.round(Math.abs(v) * 100);
      return `${v < 0 ? "\u2212" : ""}${n}${lang === "fr" ? "\u00a0%" : "%"}`;
    },
    date: (iso: string | null) =>
      iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" }) : "—",
    dateTime: (iso: string | null) =>
      iso
        ? new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
        : "—",
    longDate: (iso: string) =>
      new Date(iso).toLocaleString(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }),
    time: (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
    number: (n: number) => formatNumber(n, lang),
  };
}

function Check({ name, ok, children, alert }: { name: string; ok: boolean; children: ReactNode; alert?: string }) {
  const { t } = useLang();
  return (
    <div className={`check ${ok ? "" : "check--alert"}`}>
      <div className="check__head">
        <h3 className="check__name">{name}</h3>
        <span className="check__state">
          <span className="check__mark" aria-hidden="true" />
          {ok ? t.statusOk : t.statusAlert}
        </span>
      </div>
      {children}
      {alert && <p className="check__alert">{alert}</p>}
    </div>
  );
}

function Checks({ m }: { m: Monitoring }) {
  const { t } = useLang();
  const f = useFormat();
  const alertFor = (...codes: Alert[]) => {
    const code = m.alerts.find((a) => codes.includes(a));
    return code ? t.alerts[code] : undefined;
  };

  return (
    <aside className="checks" aria-label={t.monitoringTitle}>
      <Check name={t.checkModel} ok={m.model !== null && !m.model.stale} alert={alertFor("no_model", "model_stale")}>
        {m.model && (
          <>
            <p className="check__main">{t.modelTrained(t.ago(m.model.age_hours * 60))}</p>
            <p className="check__sub">{t.modelDataUntil(f.dateTime(m.model.data_until))}</p>
            {m.model.source !== "database" && <p className="check__sub">{t.modelLocal}</p>}
          </>
        )}
      </Check>

      <Check name={t.checkData} ok={m.data !== null && !m.data.stale} alert={alertFor("data_stale", "database_down")}>
        {m.data ? (
          <>
            <p className="check__main">{t.dataNewest(m.data.age_minutes === null ? "—" : t.ago(m.data.age_minutes))}</p>
            <p className="check__sub">{t.dataRuns(f.number(m.data.runs_last_24h), f.number(RUNS_PER_DAY))}</p>
            <div className="check__meter" aria-hidden="true">
              <span style={{ width: `${Math.min(1, m.data.runs_last_24h / RUNS_PER_DAY) * 100}%` }} />
            </div>
            <p className="check__sub">{t.dataEvents(f.number(m.data.new_events_last_24h))}</p>
            {m.data.last_run_error && (
              <p className="check__alert">{`${t.lastRunError}: ${m.data.last_run_error}`}</p>
            )}
          </>
        ) : (
          !alertFor("database_down") && <p className="check__sub">{t.noDatabase}</p>
        )}
      </Check>

      <Check name={t.checkLive} ok={m.live.ok} alert={alertFor("live_down")}>
        <p className="check__main">{m.live.ok ? t.liveOk : t.liveDown}</p>
        {m.live.ok && <p className="check__sub">{t.livePoints(f.number(m.live.n_points))}</p>}
      </Check>
    </aside>
  );
}

function Readout({ v }: { v: ModelVersionScores }) {
  const { t } = useLang();
  const f = useFormat();
  const gain = gainOverRules(v);
  const items: [string, string, string?][] = [
    [t.seriesModel, f.score(v.brier_lightgbm), "readout__value--model"],
    [t.seriesHistory, f.score(v.brier_history)],
    [t.seriesSame, f.score(v.brier_same_as_now)],
    [t.colGain, f.pct(gain), gain !== null && gain < 0 ? "readout__value--worse" : undefined],
    [t.aucFull, f.score(v.auc_full_now)],
    [t.tipRows, v.final_rows === null ? "—" : f.number(v.final_rows)],
  ];
  return (
    <div className="readout" aria-live="polite">
      <p className="readout__date">{f.longDate(v.trained_at)}</p>
      <dl className="readout__values">
        {items.map(([label, value, cls]) => (
          <div key={label} className="readout__item">
            <dt>{label}</dt>
            <dd className={cls}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TrainingLog({ history, selected, onSelect }: { history: ModelVersionScores[]; selected: number; onSelect: (i: number) => void }) {
  const { t } = useLang();
  const f = useFormat();
  const [showAll, setShowAll] = useState(false);
  const rows = history.map((v, i) => ({ v, i })).reverse();
  const shown = showAll ? rows : rows.slice(0, LOG_PREVIEW);

  return (
    <section className="log" aria-labelledby="log-title">
      <div className="log__head">
        <h2 id="log-title" className="section-title">
          {t.logTitle}
        </h2>
        <p className="log__note">{t.logNote}</p>
      </div>
      <div className="log__scroll">
        <table className="log__table">
          <thead>
            <tr>
              <th scope="col">{t.colTrained}</th>
              <th scope="col" className="col-optional">
                {t.colDataUntil}
              </th>
              <th scope="col" className="num-col">
                {t.colModel}
              </th>
              <th scope="col" className="num-col col-optional">
                {t.colHistory}
              </th>
              <th scope="col" className="num-col col-optional">
                {t.colSame}
              </th>
              <th scope="col" className="num-col">
                {t.colGain}
              </th>
              <th scope="col" className="num-col col-optional">
                {t.colAuc}
              </th>
              <th scope="col" className="num-col col-optional">
                {t.colRows}
              </th>
              <th scope="col" className="num-col col-optional">
                {t.colTrees}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ v, i }) => {
              const gain = gainOverRules(v);
              return (
                <tr key={v.trained_at} className={i === selected ? "is-selected" : undefined}>
                  <td>
                    <button type="button" className="log__pick" aria-pressed={i === selected} onClick={() => onSelect(i)}>
                      {f.dateTime(v.trained_at)}
                    </button>
                  </td>
                  <td className="col-optional muted">{f.dateTime(v.data_until)}</td>
                  <td className="num-col strong">{f.score(v.brier_lightgbm)}</td>
                  <td className="num-col col-optional muted">{f.score(v.brier_history)}</td>
                  <td className="num-col col-optional muted">{f.score(v.brier_same_as_now)}</td>
                  <td className={`num-col ${gain !== null && gain < 0 ? "worse" : ""}`}>{f.pct(gain)}</td>
                  <td className="num-col col-optional">{f.score(v.auc_full_now)}</td>
                  <td className="num-col col-optional muted">{v.final_rows === null ? "—" : f.number(v.final_rows)}</td>
                  <td className="num-col col-optional muted">{v.n_trees ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > LOG_PREVIEW && (
        <button type="button" className="log__more" onClick={() => setShowAll((s) => !s)}>
          {showAll ? t.showFewer : t.showAll(rows.length)}
        </button>
      )}
    </section>
  );
}

function Report({ m }: { m: Monitoring }) {
  const { t } = useLang();
  const f = useFormat();
  const [picked, setPicked] = useState<number | null>(null);
  const last = m.history.length - 1;
  const selected = picked !== null && picked <= last ? picked : last;
  const latest = m.history[last] ?? null;
  const gain = latest ? gainOverRules(latest) : null;
  const headline = gain === null ? t.qualityFallback : t.qualityHeadline(f.pct(Math.abs(gain)), gain >= 0);

  return (
    <>
      <div className="mon-body">
        <section className="quality" aria-labelledby="quality-title">
          <h2 id="quality-title" className="quality__headline">
            {headline}
          </h2>
          <p className="quality__explain">{t.qualityExplain}</p>
          {m.history.length >= 2 && <Readout v={m.history[selected]} />}
          <QualityChart history={m.history} selected={selected} onSelect={setPicked} />
        </section>
        <Checks m={m} />
      </div>
      {m.history.length > 0 && <TrainingLog history={m.history} selected={selected} onSelect={setPicked} />}
    </>
  );
}

export default function MonitoringPage() {
  const { t, lang } = useLang();
  const f = useFormat();
  const { data, error, loading } = useMonitoring();

  useEffect(() => {
    document.title = `${t.monitoringTitle} · ${t.pageTitle}`;
  }, [t]);

  let verdict: string | null = null;
  if (data) {
    if (data.alerts.length) {
      // Name the failing checks, not the alert codes: two data alerts are one check
      const failing = (["model", "data", "live"] as const).filter((check) =>
        data.alerts.some((a) => CHECK_OF_ALERT[a] === check),
      );
      const which = new Intl.ListFormat(lang, { type: "conjunction" }).format(failing.map((c) => t.checkNames[c]));
      verdict = t.verdictAlert(failing.length, which);
    }
    else if (data.model && data.data?.age_minutes != null)
      verdict = t.verdictOk(t.ago(data.model.age_hours * 60), t.ago(data.data.age_minutes));
    else verdict = t.verdictOkShort;
  }

  return (
    <div className="mon">
      <nav className="mon-nav" aria-label={t.monitoringTitle}>
        <a className="mon-back" href="/">
          <ArrowLeftIcon size={15} />
          <span>{t.backToMap}</span>
        </a>
        <div className="mon-nav__end">
          <ThemeToggle />
          <LangSwitch />
        </div>
      </nav>

      <main className="mon-main">
        <header className="mon-head">
          <h1 className="mon-title">{t.monitoringTitle}</h1>
          {verdict && (
            <p className={`mon-verdict ${data && data.alerts.length ? "is-alert" : "is-ok"}`} role="status">
              <span className="mon-verdict__mark" aria-hidden="true" />
              {verdict}
            </p>
          )}
          {data && <p className="mon-checked">{t.checkedAt(f.time(data.checked_at))}</p>}
        </header>

        {loading && !data && <p className="mon-empty">{t.loadingMonitoring}</p>}
        {error && (
          <p className="mon-error" role="alert">
            {t.monitoringError(error)}
          </p>
        )}
        {data && <Report m={data} />}
      </main>
    </div>
  );
}
