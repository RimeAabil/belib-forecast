// Light or dark theme. index.html applies the saved or system choice before the page draws
// (no flash); this hook reads it, switches it and saves the visitor's choice.
import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
const STORAGE_KEY = "belib-theme";

function current(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Browser bar colour on phones follows the theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f5f6f4" : "#0a0c0f");
  }, [theme]);

  const toggle = () =>
    setTheme((t) => {
      const next = t === "light" ? "dark" : "light";
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // not saved: the choice still applies to this visit
      }
      return next;
    });

  return { theme, toggle };
}
