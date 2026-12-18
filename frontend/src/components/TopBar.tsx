// Top navigation: product name, city, and when the live data was last updated.
import { formatTime } from "../lib/api";
import { BoltIcon, MapPinIcon } from "./Icons";

type Props = { updatedAt: Date | null; refreshing: boolean; error: string | null };

export default function TopBar({ updatedAt, refreshing, error }: Props) {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="brand">
          <span className="brand__mark">
            <BoltIcon size={18} />
          </span>
          <div>
            <div className="brand__name">Belib' Forecast</div>
            <div className="brand__tagline">Smart charging availability</div>
          </div>
        </div>

        <div className="topbar__meta">
          <span className="topbar__city">
            <MapPinIcon size={14} /> Paris
          </span>
          <span className="topbar__rule" aria-hidden="true" />
          <span className={error ? "live live--error" : "live"} aria-live="polite">
            {error ? (
              "Live data unavailable"
            ) : refreshing && !updatedAt ? (
              "Loading live data"
            ) : (
              <>
                <span className="live__long">Live data, updated </span>
                <span className="live__short">Updated </span>
                <span className="num">{formatTime(updatedAt)}</span>
              </>
            )}
          </span>
        </div>
      </div>
    </header>
  );
}
