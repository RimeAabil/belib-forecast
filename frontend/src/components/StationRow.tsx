// One clickable station in a list: status dot, name, a detail line and the figure that matters.
import type { ReactNode } from "react";
import type { Station } from "../lib/api";
import { formatPct, useLang } from "../lib/i18n";
import { forecastTone, liveTone } from "../lib/status";

type Props = {
  station: Station;
  predicted: boolean;
  pFree: number | undefined;
  meta: ReactNode;
  onSelect: (adresse: string) => void;
};

export default function StationRow({ station: s, predicted, pFree, meta, onSelect }: Props) {
  const { lang } = useLang();
  const tone = predicted ? forecastTone(pFree) : liveTone(s);
  return (
    <li>
      <button type="button" className="nearby__row" onClick={() => onSelect(s.adresse)}>
        <span className={`swatch-dot tone-${tone}`} aria-hidden="true" />
        <span className="nearby__main">
          <span className="nearby__name">{s.adresse}</span>
          <span className="nearby__meta">{meta}</span>
        </span>
        <span className="nearby__status num">
          {predicted ? (pFree === undefined ? "–" : formatPct(pFree, lang)) : `${s.available}/${s.total}`}
        </span>
      </button>
    </li>
  );
}
