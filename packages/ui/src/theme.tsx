"use client";

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "ds-theme";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* storage can be unavailable */ }
}

/** Subscribes to <html data-theme>. Every component that cares (e.g. the skyline) uses this. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setState] = useState<Theme>("light");
  useEffect(() => {
    setState(readTheme());
    const obs = new MutationObserver(() => setState(readTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return [theme, setTheme];
}

/**
 * Inline script for <head>: applies the theme before paint.
 * Saved choice wins. Otherwise the site follows real New York time:
 * night after NYC sunset, day after sunrise (monthly averages).
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${KEY}');if(!t){t=nycIsNight()?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}function nycIsNight(){var d=new Date();var p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'numeric',month:'numeric',hour12:false}).formatToParts(d);var g=function(k){for(var i=0;i<p.length;i++)if(p[i].type===k)return +p[i].value;return 0};var h=g('hour')%24+g('minute')/60,m=g('month')-1;var rise=[7.2,6.9,7.0,6.5,5.8,5.4,5.5,6.1,6.6,7.1,6.6,7.1],set=[16.9,17.5,19.0,19.6,20.1,20.5,20.4,19.9,19.1,18.3,16.8,16.5];return h<rise[m]||h>=set[m]}})();`;

/** True once the visitor has picked a theme themselves. */
export function hasSavedTheme(): boolean {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

/** Applies a theme without saving it (used for live NYC daylight). */
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, set] = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={className ?? "ds-btn"}
      onClick={() => set(next)}
      aria-label={`Switch to ${next} mode`}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
      <span>{theme === "dark" ? "DAY" : "NIGHT"}</span>
    </button>
  );
}

function SunIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}
