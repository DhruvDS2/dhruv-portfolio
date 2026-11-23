// Crown lights (C3; CITY-FINAL-RUN decision 6: "landmarks lit up, like the real skyline at night").
//
// Each lit model lists its lights in ModelSpec.lights (models.ts); its builder tags the pieces a
// light covers with ModelMesh.lit(slot, …), so every light is keyed to the model's real geometry
// (the setbacks, terraces and spires already sourced in models.ts). The lit parts are drawn by the
// landmark shader (modelShader.ts) inside the same merged mesh: no extra draw call, no per-frame JS.
//
// Colours and patterns are the documented defaults of decision 6, nothing else:
//   Empire State  stacked crown tiers in red / white / blue (the "patriotic" default) + a white spire
//   One WTC       a bright white spire beacon + a light edge along the chamfered corners
//   270 Park      a bright white crown band
//   Chrysler      gold-white chevrons on the terraced crown
// The hex values are rendering choices for those named colours (sRGB, written straight to the
// framebuffer like every other city colour).
//
// `glow` is the share of a light that feeds the crown bloom (CrownGlow.tsx). Decision 47 (+53): a
// soft glow on these four crowns ONLY; lights with glow 0 (One WTC's facade edges) never bloom.

export const CROWN_COLORS = {
  red: "#E23B2E",
  white: "#F4F1E8",
  blue: "#2D62E0",
  ledWhite: "#EEF3F8",   // One WTC's spire and edges, 270 Park's crown: cool LED white
  goldWhite: "#F7DFA6",  // Chrysler's crown
} as const

interface LightBase {
  color: string
  /** Emissive amount at night, 0..1 (mixed over the face; uDay fades it to ~6%). */
  intensity: number
  /** Lit height range in REAL metres (unscaled; the shader scales y by verticalScale). */
  y: readonly [number, number]
  /** Share of this light in the crown bloom (0 = no glow). */
  glow: number
}

/** Side faces lit as a band (floodlit setbacks): sharp top/bottom edges, optional pier lines. */
export interface FloodLight extends LightBase {
  kind: "flood"
  /** Brightness at the band's bottom and top (linear in between): floodlights on the terrace
   *  below read bottom-bright (ESB); a lit crown reads top-bright (270 Park). */
  bottom: number
  top: number
  /** Vertical pier lines: (spacing m, width share of a bay, how much darker than the bays). */
  piers?: readonly [number, number, number]
}

/** Every face lit, ramping up the mast to the tip; an optional beacon (and blink) at the very top. */
export interface SpireLight extends LightBase {
  kind: "spire"
  /** Brightness at y[0] relative to the tip. */
  base: number
  /** Metres below the tip drawn at full white (0 = none). */
  beaconM: number
  /** Subtle slow blink on the beacon (frozen under reduced motion). */
  blink: boolean
}

/** A ~1 px light line along the slanted edges of an antiprism's triangles (One WTC). */
export interface EdgeLight extends LightBase {
  kind: "edge"
  /** +1: triangles standing on their bottom edge (narrowing up); −1: hanging from their top edge. */
  dir: 1 | -1
  /** Line width in CSS px. */
  widthPx: number
}

/** Lit masts (spire kind) are drawn at least this wide on screen (CSS px): a sub-pixel antenna
 *  would otherwise flicker in and out; the shader widens only the thin top of the mast. */
export const SPIRE_MIN_PX = 2

/** One chevron per face on each of `count` stacked rings (Chrysler's terraced crown). */
export interface ChevronLight extends LightBase {
  kind: "chevron"
  count: number
  /** Share of each ring's height that is its vertical wall (the rest is the sloped shoulder). */
  wallFrac: number
  /** Chevron stroke, as a share of the wall's height. */
  thickness: number
  /** Dim fill under each chevron (the lit triangular windows), 0..1. */
  fill: number
}

export type CrownLight = FloodLight | SpireLight | EdgeLight | ChevronLight

export const LIGHT_KIND = { flood: 1, spire: 2, edge: 3, chevron: 4 } as const

type V4 = [number, number, number, number]

/** GLSL table rows for one light: A = (kind, intensity, y0, y1), B and C = kind params. */
export function packLight(l: CrownLight): { a: V4; b: V4; c: V4 } {
  const a: V4 = [LIGHT_KIND[l.kind], l.intensity, l.y[0], l.y[1]]
  const z: V4 = [0, 0, 0, 0]
  switch (l.kind) {
    case "flood": return { a, b: [l.top, l.piers?.[0] ?? 0, l.piers?.[1] ?? 0, l.bottom], c: [l.piers?.[2] ?? 0, 0, 0, 0] }
    case "spire": return { a, b: [l.base, l.beaconM, l.blink ? 1 : 0, 0], c: z }
    case "edge": return { a, b: [l.dir, l.widthPx, 0, 0], c: z }
    case "chevron": return { a, b: [l.count, l.wallFrac, l.thickness, l.fill], c: z }
  }
}

// ── Crown glow (CrownGlow.tsx) ──────────────────────────────────────────────
// Kept here (not in CrownGlow.tsx) so LandmarkModels can read the flag and the layer without
// loading postprocessing: CrownGlow is a lazy chunk.

/** The glow source lives on this layer only: the camera never sees it in the city's own passes. */
export const GLOW_LAYER = 13

/**
 * Buildings at least this tall (roof, m) occlude the glow source (occluders.ts). The lowest glowing
 * light is Chrysler's crown base, floor 65 ≈ 235 m (models.ts), and the camera always looks down,
 * so nothing lower can stand in front of a crown; 200 m leaves a margin.
 */
export const GLOW_OCCLUDER_M = 200

/**
 * Bloom look (tuning, C3). levels: mip steps (reach ≈ 2^levels source px), radius: their mix
 * (postprocessing MipmapBlurPass), intensity: × the blurred crown light added to the frame,
 * core: the share of it kept on the lit crown itself (its colours stay readable), farBoost: × the
 * intensity at the default overview (zoomFactor ≤ 1, crowns a few px wide), easing to × 1 by
 * zoomFactor 3, dayCutoff: the pass is skipped from this uDay on.
 */
export const GLOW = { levels: 3, radius: 0.85, intensity: 6, core: 0.3, farBoost: 1.8, dayCutoff: 0.995 } as const

/**
 * The glow source is drawn at this share of the canvas resolution (CrownGlow.tsx): a quarter of the
 * pixels to clear and blur. Its lit masts are drawn 1 / GLOW_SOURCE_SCALE × wider so they stay
 * ≥ 2 px there too (no flicker while the camera moves). Draw calls: source 1 + bloom 2 × levels − 1
 * + composite 1 = 7, so C2's ≤ 41 during a trip stays < 50.
 */
export const GLOW_SOURCE_SCALE = 0.5

/** Reads ?landmarkGlow once: 0 / false / off / no turn the glow off; anything else = `defaultOn`. */
export function readGlowFlag(param: string, defaultOn: boolean): boolean {
  if (typeof window === "undefined") return defaultOn
  const v = new URLSearchParams(window.location.search).get(param)
  if (v === null) return defaultOn
  return !["0", "false", "off", "no"].includes(v.trim().toLowerCase())
}
