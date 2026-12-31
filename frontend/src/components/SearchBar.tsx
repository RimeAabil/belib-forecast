// Search an address, a place or a station; or use the device's location.
import { useEffect, useId, useRef, useState } from "react";
import type { Station } from "../lib/api";
import { locateMe, searchPlaces, type Place } from "../lib/geo";
import { useLang } from "../lib/i18n";
import { CloseIcon, CrosshairIcon, SearchIcon } from "./Icons";

export type Origin = { lat: number; lon: number; label: string };

type Props = {
  stations: Station[];
  origin: Origin | null;
  onOrigin: (o: Origin | null) => void;
  onStation: (adresse: string) => void;
  onActivate?: () => void; // the user starts searching (mobile: open the sheet)
};

type Option =
  | { kind: "station"; station: Station }
  | { kind: "place"; place: Place };

// Accents and case ignored: "etoile" finds "Étoile"
const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function SearchBar({ stations, origin, onOrigin, onStation, onActivate }: Props) {
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLang();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Show the chosen place in the box (and empty it when the place is cleared)
  useEffect(() => {
    setQuery(origin ? origin.label : "");
  }, [origin]);

  // Address suggestions, 250 ms after the user stops typing
  const typed = query.trim();
  useEffect(() => {
    if (typed.length < 3 || typed === origin?.label) {
      setPlaces([]);
      return;
    }
    const controller = new AbortController();
    const id = setTimeout(() => {
      searchPlaces(typed, controller.signal)
        .then((found) => {
          setPlaces(found);
          setError(null);
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(t.searchUnavailable);
        });
    }, 250);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [typed, origin?.label]);

  const matchingStations =
    typed.length >= 2 && typed !== origin?.label
      ? stations.filter((s) => fold(s.adresse).includes(fold(typed))).slice(0, 3)
      : [];
  const options: Option[] = [
    ...matchingStations.map((station) => ({ kind: "station" as const, station })),
    ...places.map((place) => ({ kind: "place" as const, place })),
  ];
  const showList = open && options.length > 0;

  const choose = (o: Option) => {
    setOpen(false);
    setError(null);
    if (o.kind === "station") {
      onOrigin({ lat: o.station.lat, lon: o.station.lon, label: o.station.adresse });
      onStation(o.station.adresse);
    } else {
      onOrigin({ lat: o.place.lat, lon: o.place.lon, label: o.place.label });
    }
    inputRef.current?.blur();
  };

  const useMyLocation = () => {
    setBusy(true);
    setError(null);
    locateMe()
      .then((pos) => onOrigin({ ...pos, label: t.yourLocation }))
      .catch((e: Error) => {
        const why =
          e.message === "denied"
            ? t.locationDenied
            : e.message === "unsupported"
              ? t.locationUnsupported
              : t.locationUnavailable;
        setError(t.locationFailed(why));
      })
      .finally(() => setBusy(false));
  };

  const clear = () => {
    setQuery("");
    setPlaces([]);
    setError(null);
    onOrigin(null);
    inputRef.current?.focus();
  };

  return (
    <div className="search">
      <div className={`search__box ${showList ? "is-open" : ""}`}>
        <SearchIcon size={16} />
        <input
          ref={inputRef}
          type="search"
          name="place"
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setError(null);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            onActivate?.();
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (!showList) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % options.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i - 1 + options.length) % options.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(options[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {query && (
          <button type="button" className="search__icon-btn" onClick={clear} aria-label={t.clearSearch}>
            <CloseIcon size={15} />
          </button>
        )}
        <span className="search__rule" aria-hidden="true" />
        <button
          type="button"
          className="search__icon-btn"
          onClick={useMyLocation}
          disabled={busy}
          aria-label={t.useMyLocation}
          title={t.useMyLocation}
        >
          {busy ? <span className="spinner" /> : <CrosshairIcon size={16} />}
        </button>
      </div>

      {showList && (
        <ul className="search__list" id={listId} role="listbox" aria-label={t.suggestions}>
          {options.map((o, i) => (
            <li
              key={o.kind === "station" ? `s-${o.station.adresse}` : `p-${o.place.label}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`search__option ${i === active ? "is-active" : ""}`}
              onMouseDown={(e) => e.preventDefault()} // keep focus until the click lands
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(o)}
            >
              <span className="search__kind">{o.kind === "station" ? t.kindStation : t.kindPlace}</span>
              <span className="search__text">
                <span className="search__label">
                  {o.kind === "station" ? o.station.adresse : o.place.label}
                </span>
                {o.kind === "place" && o.place.detail && (
                  <span className="search__detail">{o.place.detail}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="search__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
