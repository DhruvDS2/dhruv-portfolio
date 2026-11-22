// Route-bullet ink (lane P3, a11y pass). Pure: no React, no DOM, so the ride HUD's state module
// (travel/state.ts) can share it.
//
// Bullet letters are text (12–27px bold), so they follow RULES 17 / WCAG 1.4.3 (≥ 4.5:1), not
// MTA's print rule (white on every route but the yellow N Q R W). The letter is whichever of
// white or near-black contrasts more with the fill. On the GTFS palette (DESIGN.md §2) that is
// white on 1 2 3, 7, A C E, J Z and SIR (5.0–13.0:1) and black on N Q R W, 4 5 6, B D F M, G and
// L/S (5.2–11.4:1), where white measured 1.7–3.8:1 (docs/gates/a11y-1122.md §4).

export const INK_LIGHT = "#FFFFFF";
export const INK_DARK = "#0B0B0B";

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a #RRGGBB (or #RGB) colour; NaN if it isn't one. */
export function luminance(hex: string): number {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) return Number.NaN;
  const r = channel(parseInt(h.slice(0, 2), 16));
  const g = channel(parseInt(h.slice(2, 4), 16));
  const b = channel(parseInt(h.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #RRGGBB colours (1–21); NaN if either isn't one. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The letter colour for a route bullet: white or #0B0B0B, whichever contrasts more with `color`. */
export function bulletInk(color: string): string {
  if (Number.isNaN(luminance(color))) return INK_LIGHT;
  return contrastRatio(INK_LIGHT, color) >= contrastRatio(INK_DARK, color) ? INK_LIGHT : INK_DARK;
}
