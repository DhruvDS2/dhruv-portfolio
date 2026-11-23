// Shared theme state for the scene (city final run, decision 7). OWNED BY C5.
//
// The app owns the choice (<html data-theme>, apps/web lib/theme.ts) and passes it down as
// CityProps.theme; <City> calls setTheme(). Every material reads it the same way, without
// per-frame React work:
//   - shaders: put `uDay: themeUniforms.uDay` in the material's uniforms (the SAME object, so a
//     switch reaches every material at once; ShaderMaterial keeps the reference) and mix the
//     dark/light colours with it: 0 = dark (night), 1 = light (day). Tokens: THEME.dark /
//     THEME.light (constants.ts), or the light companions in THEME_SCENE below;
//   - JS-side colours (troika label ink, the clear colour): useThemeName() in a component (it
//     re-renders only on a switch), or palette() / onTheme(fn) outside React.
// The switch is instant (no tween): the DOM palette flips in the same frame, and reduced motion
// needs an instant cut anyway.
import { useSyncExternalStore } from "react"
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

const darkSnapshot = (): ThemeName => "dark"
/** The current theme in a component; re-renders only when it switches. */
export function useThemeName(): ThemeName {
  return useSyncExternalStore(onTheme, getTheme, darkSnapshot)
}

/**
 * Light companions for the scene colours that are not THEME tokens (C5 tuning, Nov 22). Dark keeps
 * COLORS (constants.ts). Teal stays teal and route colours stay the GTFS hexes in both themes; on
 * the light land the small teal marks get a deeper teal so they keep ≥ 3:1 (WCAG 1.4.11).
 */
export const THEME_SCENE = {
  light: {
    /** Labels (landmarks, project line): THEME.light.ink at LABEL_STYLE.opacity. */
    labelInk: THEME.light.ink,
    /** Coast / borough dashes: ink, at the dark layer's opacity × lineK. */
    coast: "#3A424B", coastK: 1.2,
    /** Land fill (L2): THEME.light.land, nearly opaque, so the land reads lighter than the water. */
    landFillOpacity: 0.92,
    /** Markers, zone edges and the project line: deep teal (4.3:1 on THEME.light.land). */
    marker: "#17806A",
    /** Zone ground tint: alpha-blended (additive teal washes out on a light ground). */
    zoneTint: "#2E8C76", zoneOpacity: 0.12, zoneHoverOpacity: 0.22,
    zoneEdgeOpacity: 0.5,
    /** The label slab's side band (dark: COLORS.sideA): a deeper teal under the teal face. */
    slabBand: "#24574A",
    /** Casing of the project line and its stations (dark: COLORS.lineGap). */
    casing: "#FFFFFF",
  },
} as const
