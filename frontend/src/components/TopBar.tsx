// Top navigation: brand, search (passed in), live indicator and language switch.
import type { ReactNode } from "react";
import { formatTime } from "../lib/api";
import { useLang } from "../lib/i18n";
import { useTheme } from "../lib/theme";
import { BrandIcon, MoonIcon, PulseIcon, SunIcon } from "./Icons";

type LiveProps = { updatedAt: Date | null; refreshing: boolean; error: string | null };

export function LiveText({ updatedAt, refreshing, error }: LiveProps) {
  const { t } = useLang();
  if (error) return <span className="live live--error">{t.liveUnavailable}</span>;
  if (refreshing && !updatedAt) return <span className="live">{t.liveLoading}</span>;
  return (
    <span className="live">
      <span className="pulse-dot" aria-hidden="true" />
      <span className="live__text">{t.liveUpdated}</span>{" "}
      <span className="num">{formatTime(updatedAt)}</span>
    </span>
  );
}

// FR | EN: the active language is marked; the other one switches
export function LangSwitch() {
  const { lang, setLang, t } = useLang();
  return (
    <div className="lang-switch" role="group" aria-label={t.switchTo}>
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          className={`lang-switch__option ${lang === l ? "is-active" : ""}`}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

// Sun in dark mode (switch to light), moon in light mode (switch to dark)
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const { t } = useLang();
  const label = theme === "dark" ? t.toLight : t.toDark;
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
      {theme === "dark" ? <SunIcon key="sun" size={15} /> : <MoonIcon key="moon" size={15} />}
    </button>
  );
}

// Link to the monitoring page (pipeline and model health)
function MonitoringLink() {
  const { t } = useLang();
  return (
    <a className="theme-toggle" href="/monitoring" aria-label={t.monitoring} title={t.monitoring}>
      <PulseIcon size={15} />
    </a>
  );
}

export default function TopBar({ search, ...live }: LiveProps & { search: ReactNode }) {
  return (
    <header className="topnav">
      <div className="brand">
        <span className="brand__mark" aria-hidden="true">
          <BrandIcon size={19} />
        </span>
        <span className="brand__name">
          Belib'<span className="brand__suffix"> Forecast</span>
        </span>
      </div>
      <div className="topnav__search">{search}</div>
      <div className="topnav__end">
        <div aria-live="polite" className="topnav__live">
          <LiveText {...live} />
        </div>
        <MonitoringLink />
        <ThemeToggle />
        <LangSwitch />
      </div>
    </header>
  );
}
