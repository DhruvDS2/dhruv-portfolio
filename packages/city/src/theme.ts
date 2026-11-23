// Shared theme state for the scene (city final run, decision 7). Phase 0 stub by Lane I; OWNED BY C5.
//
// Every lane's material reads the theme the same way, without React re-renders:
//   - shaders: add `uDay` from `themeUniforms` to their uniforms (0 = dark/night, 1 = light/day) and mix
//     their dark/light colours with it (THEME.dark / THEME.light in constants.ts);
//   - JS-side colours: `palette()` for the current tokens, `onTheme(fn)` to react to a switch.
// C5 wires CityProps.theme → setTheme() in <City>, adds the nav toggle and the app palettes.
import { THEME } from "./constants"
import type { ThemeName } from "./types"

export const themeUniforms = { uDay: { value: 0 } }

let current: ThemeName = "dark"
const subscribers = new Set<(t: ThemeName) => void>()

export function getTheme(): ThemeName { return current }

export function setTheme(t: ThemeName): void {
  if (t === current) return
  current = t
  themeUniforms.uDay.value = t === "light" ? 1 : 0
  for (const fn of subscribers) fn(t)
}

export function onTheme(fn: (t: ThemeName) => void): () => void {
  subscribers.add(fn)
  return () => { subscribers.delete(fn) }
}

export function palette(t: ThemeName = current) { return THEME[t] }
