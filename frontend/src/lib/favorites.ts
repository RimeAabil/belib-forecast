// Favourite stations, saved in this browser (no account needed).
import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "belib-favourites";

function load(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return []; // storage blocked or damaged: start empty
  }
}

export function useFavourites() {
  const [favourites, setFavourites] = useState<string[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(favourites));
    } catch {
      // not saved: favourites still work for this visit
    }
  }, [favourites]);

  const toggle = useCallback((adresse: string) => {
    setFavourites((list) =>
      list.includes(adresse) ? list.filter((a) => a !== adresse) : [...list, adresse]
    );
  }, []);

  return { favourites, isFavourite: (a: string) => favourites.includes(a), toggle };
}
