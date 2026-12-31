// Sidebar header: product name, when the live data was last updated, and the language switch.
import { formatTime } from "../lib/api";
import { useLang } from "../lib/i18n";
import { BoltIcon } from "./Icons";

type Props = { updatedAt: Date | null; refreshing: boolean; error: string | null };

export function LiveText({ updatedAt, refreshing, error }: Props) {
  const { t } = useLang();
  if (error) return <span className="live live--error">{t.liveUnavailable}</span>;
  if (refreshing && !updatedAt) return <span className="live">{t.liveLoading}</span>;
  return (
    <span className="live">
      <span className="live__dot" aria-hidden="true" />
      {t.liveUpdated} <span className="num">{formatTime(updatedAt)}</span>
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

export default function TopBar(p: Props) {
  return (
    <header className="topbar">
      <span className="brand__mark">
        <BoltIcon size={18} />
      </span>
      <div className="brand__text">
        <div className="brand__name">Belib' Forecast</div>
        <div aria-live="polite">
          <LiveText {...p} />
        </div>
      </div>
      <LangSwitch />
    </header>
  );
}
