// The clip-path growth S2's DIVE uses (a rect on screen → the full viewport), factored out so the realism
// run's doorway (lane R4: the next platform grows out of the train's open door, NAV.train.doorClip) runs the
// same maths on the DOM (clip-path: inset(…)) and on the canvas (a scissor rect). No gsap, no DOM reads.
import type { ScreenRect } from "./types"
import { px } from "./state"

/** The rect `p` of the way from `rect` (p 0) to the full W × H viewport (p 1), each edge linearly. */
export function growRect(rect: ScreenRect, W: number, H: number, p: number, out: ScreenRect = { x: 0, y: 0, width: 0, height: 0 }): ScreenRect {
  const q = 1 - Math.min(1, Math.max(0, p))
  const top = Math.max(0, rect.y) * q
  const left = Math.max(0, rect.x) * q
  const right = Math.max(0, W - rect.x - rect.width) * q
  const bottom = Math.max(0, H - rect.y - rect.height) * q
  out.x = left; out.y = top; out.width = Math.max(0, W - left - right); out.height = Math.max(0, H - top - bottom)
  return out
}

/**
 * The same growth as a CSS clip-path: inset(top right bottom left round radius); radius eases from → to.
 * `box` is the clipped element's own rect in the viewport (default: the viewport itself, e.g. S2's fixed
 * overlay); an in-flow element (the page's #content, taller than the screen) passes its bounding rect.
 */
export function growInset(rect: ScreenRect, W: number, H: number, p: number, radiusFrom = 0, radiusTo = 0, box?: ScreenRect): string {
  const r = growRect(rect, W, H, p, _r)
  const radius = radiusFrom + (radiusTo - radiusFrom) * Math.min(1, Math.max(0, p))
  const bx = box?.x ?? 0, by = box?.y ?? 0, bw = box?.width ?? W, bh = box?.height ?? H
  const top = r.y - by, left = r.x - bx, right = bx + bw - r.x - r.width, bottom = by + bh - r.y - r.height
  return `inset(${px(top)} ${px(right)} ${px(bottom)} ${px(left)} round ${px(radius)})`
}
const _r: ScreenRect = { x: 0, y: 0, width: 0, height: 0 }

