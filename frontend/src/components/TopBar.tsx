// Top navigation: product name, city, and when the live data was last updated.
import { formatTime } from "../lib/api";
import { BoltIcon, MapPinIcon } from "./Icons";

type Props = { updatedAt: Date | null; refreshing: boolean; error: string | null };

export default function TopBar({ updatedAt, refreshing, error }: Props) {
  return (
    <header className="topbar">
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
        <span className="chip chip--quiet">
          <MapPinIcon size={14} /> Paris
        </span>
        <span className={`live ${error ? "live--error" : ""}`} aria-live="polite">
          <span className={`live__dot ${refreshing ? "live__dot--pulse" : ""}`} />
          {error ? (
            "Live data unavailable"
          ) : (
            <>
              <span className="live__long">Live data · updated </span>
              <span className="num">{formatTime(updatedAt)}</span>
            </>
          )}
        </span>
      </div>
    </header>
  );
}
