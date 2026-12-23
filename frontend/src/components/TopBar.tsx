// Sidebar header: product name, and when the live data was last updated.
import { formatTime } from "../lib/api";
import { BoltIcon } from "./Icons";

type Props = { updatedAt: Date | null; refreshing: boolean; error: string | null };

export function LiveText({ updatedAt, refreshing, error }: Props) {
  if (error) return <span className="live live--error">Live data unavailable</span>;
  if (refreshing && !updatedAt) return <span className="live">Loading live data</span>;
  return (
    <span className="live">
      <span className="live__dot" aria-hidden="true" />
      Paris, updated <span className="num">{formatTime(updatedAt)}</span>
    </span>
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
    </header>
  );
}
