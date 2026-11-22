// Label glyph preload (part 6; docs/gates/mobile-investigation-1122.md §1).
//
// troika builds each glyph's SDF on a detached WebGL canvas, one draw per new glyph. Without a
// preload the landmark and project-line labels (both JetBrains Mono, LABEL_STYLE.fontUrl, drei's
// default sdfGlyphSize 64) asked for their glyphs when they mounted, after city.bin arrived, so
// ~40 glyph draws landed in the middle of the intro. Preloading every printable ASCII glyph
// once puts them in the shared atlas in one pass; the labels then sync with no new glyphs.
// When: LandmarkLabels calls it at the first idle moment after the scene appears (PERF-RUN
// item 4), well before the labels fade in after the rise.
//
// Printable ASCII covers every label today (landmark names in config.ts, project names in
// content/projects.ts) and drei's own preload text, and JetBrains Mono has all of it, so troika
// never asks its unicode fallback resolver (a CDN) for a missing glyph.
import { preloadFont } from "troika-three-text"
import { LABEL_STYLE } from "./config"

export const LABEL_GLYPHS = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join("")
const SDF_GLYPH_SIZE = 64 // drei <Text>'s default; the atlas is per glyph size, so it must match

let started = false
export function preloadLabelGlyphs(): void {
  if (started || typeof window === "undefined") return
  started = true
  preloadFont({ font: LABEL_STYLE.fontUrl, characters: LABEL_GLYPHS, sdfGlyphSize: SDF_GLYPH_SIZE }, () => {})
}
