// Light / dark (city final run, decision 7; lane C5): the client half. Import from client
// components only (it uses React's useSyncExternalStore); the head script is lib/theme-init.ts.
//
//   - The CSS palettes (packages/ui styles.css --sg-*) key off <html data-theme>; without JS the
//     attribute is never set and the same tokens follow prefers-color-scheme through a media query.
//   - The map: <CityStage> reads useTheme() and passes it down as CityProps.theme (→ @dhruv/city
//     theme.ts setTheme, the shaders' uDay). No three.js in this module.
//   - The toggle (components/theme/ThemeToggle) calls chooseTheme(): saved, so it wins from then on.
//     Until someone chooses, the site keeps following the OS setting live.
// The switch is instant: no tween in the DOM or the scene (and reduced motion needs a cut anyway).
import { useSyncExternalStore } from "react"
import { LIGHT_QUERY, THEME_ATTR, THEME_COLOR, THEME_STORAGE_KEY, type ThemeName } from "./theme-init"

export type { ThemeName }

const isTheme = (v: unknown): v is ThemeName => v === "light" || v === "dark"

/** The theme on the page now (dark until the attribute says otherwise). */
export function readTheme(): ThemeName {
  return document.documentElement.getAttribute(THEME_ATTR) === "light" ? "light" : "dark"
}

/** The visitor's saved choice, or null while the site follows the OS. */
export function savedTheme(): ThemeName | null {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(v) ? v : null
  } catch {
    return null
  }
}

function systemTheme(): ThemeName {
  try { return window.matchMedia(LIGHT_QUERY).matches ? "light" : "dark" } catch { return "dark" }
}

function apply(t: ThemeName) {
  document.documentElement.setAttribute(THEME_ATTR, t)
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", THEME_COLOR[t])
}

/** The toggle: apply and remember (storage can be unavailable; the switch still happens). */
export function chooseTheme(t: ThemeName) {
  apply(t)
  try { localStorage.setItem(THEME_STORAGE_KEY, t) } catch { /* private mode, blocked storage */ }
}

// One shared watcher for every subscriber: the attribute (MutationObserver), and the OS setting,
// which is followed only while nothing is saved.
const listeners = new Set<() => void>()
let stop: (() => void) | null = null

function start() {
  const html = document.documentElement
  const mo = new MutationObserver(() => { for (const l of listeners) l() })
  mo.observe(html, { attributes: true, attributeFilter: [THEME_ATTR] })
  let mq: MediaQueryList | null = null
  const onSystem = () => { if (!savedTheme()) apply(systemTheme()) }
  try {
    mq = window.matchMedia(LIGHT_QUERY)
    mq.addEventListener("change", onSystem)
  } catch { mq = null }
  return () => { mo.disconnect(); mq?.removeEventListener("change", onSystem) }
}

export function subscribeTheme(cb: () => void): () => void {
  listeners.add(cb)
  if (!stop) stop = start()
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0 && stop) { stop(); stop = null }
  }
}

const serverTheme = (): ThemeName => "dark"

/** The current theme; re-renders on a switch. Server render and hydration see "dark", then the real one. */
export function useTheme(): ThemeName {
  return useSyncExternalStore(subscribeTheme, readTheme, serverTheme)
}
