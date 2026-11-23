import * as THREE from "three"
import { COLORS, CORE_BOUNDS_LATLON, THEME } from "../constants"
import { project } from "../projection"

// The subway's tone, shared by the ribbons (SubwayLines.tsx) and anything drawn on
// them later (train lights, v1 part 4), so both dim and fade the same way.
//
//   brightness  route colour × SUBWAY_BRIGHTNESS in sRGB (−15%; hue and saturation kept)
//   fade        1 around the Manhattan core → SUBWAY_FADE.far far out (deep Brooklyn,
//               Queens, the Bronx), smooth, by distance on L1
//   method      OPAQUE: colours are mixed toward SUBWAY_FADE_TARGET_SRGB, the colour
//               that sits behind the ribbons on L1 (COLORS.bg under the L1 plane fill).
//               Same look as alpha over that background, without sorting or darker
//               overlaps inside bundles; the L2 fill then veils ribbon and ground alike.
//   theme       (city final run, C4) the target follows the theme: the dark slab, or THEME.light's
//               (bg under the land fill), mixed by `uDay` (themeUniforms; shaders using the GLSL
//               below must pass it, else they stay dark). Line colours never change.
//
// All maths is in sRGB, like the framebuffer blend it imitates: shaders using this
// write sRGB straight to gl_FragColor (no <colorspace_fragment>), as the buildings do.

export const SUBWAY_BRIGHTNESS = 0.85

// Distance is measured on the XZ plane in units of the core's half extents (an
// ellipse fitted to CORE_BOUNDS_LATLON through the shared projection): d = 1 on the
// ellipse through the box's edge midpoints. Reference points (d): Times Sq 0.79,
// Battery 1.06, Atlantic Av–Barclays 1.11, Court Sq 1.41, 96 St 1.74,
// 125 St–Lexington 2.4, Jackson Hts 2.7, 149 St–Grand Concourse 2.9, Coney Island 3.8,
// Flushing 4.5.
const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
export const SUBWAY_FADE = {
  centerX: (xW + xE) / 2,
  centerZ: (zN + zS) / 2,
  halfX: Math.abs(xE - xW) / 2,
  halfZ: Math.abs(zS - zN) / 2,
  start: 0.8, // normalised distance where the fade begins (full strength inside)
  end: 2.4,   // …and where it reaches `far`
  far: 0.35,  // effective alpha far out
} as const

/** Fade factor (SUBWAY_FADE.far … 1) at scene position (x, z). Mirrors the GLSL. */
export function subwayFade(x: number, z: number): number {
  const f = SUBWAY_FADE
  const d = Math.hypot((x - f.centerX) / f.halfX, (z - f.centerZ) / f.halfZ)
  const t = Math.min(1, Math.max(0, (d - f.start) / (f.end - f.start)))
  return 1 + (f.far - 1) * t * t * (3 - 2 * t)
}

/** sRGB components (0–1) of a CSS colour, optionally scaled (e.g. by SUBWAY_BRIGHTNESS). */
export function srgbOf(color: THREE.ColorRepresentation, scale = 1): [number, number, number] {
  const c = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [c.r * scale, c.g * scale, c.b * scale]
}

// What L1 looks like behind the ribbons: COLORS.bg under the L1 plane fill (the
// fill blends in sRGB in the framebuffer, so the mix is in sRGB too).
function slabColour(bgHex: string, fillHex: string): [number, number, number] {
  const bg = srgbOf(bgHex), fill = srgbOf(fillHex), a = COLORS.planeFillOpacity
  return [bg[0] + (fill[0] - bg[0]) * a, bg[1] + (fill[1] - bg[1]) * a, bg[2] + (fill[2] - bg[2]) * a]
}
export const SUBWAY_FADE_TARGET_SRGB: readonly [number, number, number] = slabColour(COLORS.bg, COLORS.planeFill)
/** The same for the light theme (THEME.light bg under its land fill). */
export const SUBWAY_FADE_TARGET_LIGHT_SRGB: readonly [number, number, number] = slabColour(THEME.light.bg, THEME.light.land)

const glf = (v: number) => v.toFixed(5)
/**
 * GLSL for shaders that draw on the subway (paste into vertex or fragment source):
 *   float subwayFade(vec2 worldXZ)              → SUBWAY_FADE.far … 1
 *   vec3  subwayFadeMix(vec3 srgb, float fade)  → opaque fade toward the L1 background (theme: uDay)
 * Additive or transparent overlays (train lights) can use subwayFade() as alpha. Declares `uDay`.
 */
export const SUBWAY_FADE_GLSL = /* glsl */ `
  uniform float uDay;
  const vec2 SUBWAY_FADE_CENTER = vec2(${glf(SUBWAY_FADE.centerX)}, ${glf(SUBWAY_FADE.centerZ)});
  const vec2 SUBWAY_FADE_HALF = vec2(${glf(SUBWAY_FADE.halfX)}, ${glf(SUBWAY_FADE.halfZ)});
  const vec3 SUBWAY_FADE_TARGET_DARK = vec3(${SUBWAY_FADE_TARGET_SRGB.map(glf).join(", ")});
  const vec3 SUBWAY_FADE_TARGET_LIGHT = vec3(${SUBWAY_FADE_TARGET_LIGHT_SRGB.map(glf).join(", ")});
  vec3 subwayFadeTarget() { return mix(SUBWAY_FADE_TARGET_DARK, SUBWAY_FADE_TARGET_LIGHT, uDay); }
  float subwayFade(vec2 xz) {
    float d = length((xz - SUBWAY_FADE_CENTER) / SUBWAY_FADE_HALF);
    return mix(1.0, ${glf(SUBWAY_FADE.far)}, smoothstep(${glf(SUBWAY_FADE.start)}, ${glf(SUBWAY_FADE.end)}, d));
  }
  vec3 subwayFadeMix(vec3 srgb, float fade) { return mix(subwayFadeTarget(), srgb, fade); }
`
