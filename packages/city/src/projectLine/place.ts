// Screen-space label placement for the project stations. CSS px, y up.

/** [x0, y0, x1, y1] */
export type Box = [number, number, number, number]

export const hit = (a: Box, b: Box, grow: number) =>
  a[0] - grow < b[2] && a[2] + grow > b[0] && a[1] - grow < b[3] && a[3] + grow > b[1]

const ptBoxDist = (x: number, y: number, b: Box) =>
  Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]))

/** Distance from a circle's centre (x, y) to the box: 0 inside. */
export const circleBoxDist = ptBoxDist

function ptSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
  const t = L > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L)) : 0
  return Math.hypot(ax + t * dx - px, ay + t * dy - py)
}

/** Does segment a→b come within `clear` px of the box (exact distance, not a grown square)? */
export function segNearBox(ax: number, ay: number, bx: number, by: number, b: Box, clear: number): boolean {
  // Crossing: Liang–Barsky clip against the box.
  const dx = bx - ax, dy = by - ay
  let t0 = 0, t1 = 1, inside = true
  const edges: [number, number][] = [[-dx, ax - b[0]], [dx, b[2] - ax], [-dy, ay - b[1]], [dy, b[3] - ay]]
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) { inside = false; break } continue }
    const r = q / p
    if (p < 0) { if (r > t1) { inside = false; break } if (r > t0) t0 = r }
    else { if (r < t0) { inside = false; break } if (r < t1) t1 = r }
  }
  if (inside && t0 <= t1) return true
  if (clear <= 0) return false
  // Otherwise the nearest pair involves an endpoint or a box corner.
  if (ptBoxDist(ax, ay, b) < clear || ptBoxDist(bx, by, b) < clear) return true
  for (const [cx, cy] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]] as const) {
    if (ptSegDist(cx, cy, ax, ay, bx, by) < clear) return true
  }
  return false
}

/**
 * Label spots: beside the station, across the line. Spot k: side = k & 1 (0 = the screen
 * normal of the line that points right, 1 = the other one), level = k >> 1 (0, 1, 2 label
 * heights further out, for crowded stretches). Stations sit along the line, so stepping
 * across it keeps a label clear of its neighbours and of the line itself.
 */
export const SPOT_COUNT = 6

/**
 * Baseline-left of a label (width w) at spot k for a station at (sx, sy), radius r, where
 * (nx, ny) is the unit screen normal of the line with nx ≥ 0. Snapped to whole CSS px.
 */
export function spotAt(
  k: number, sx: number, sy: number, nx: number, ny: number,
  r: number, w: number, cap: number, halfH: number, gap: number, step: number,
): [number, number] {
  const side = k & 1 ? -1 : 1
  const ux = nx * side, uy = ny * side
  const off = r + gap + Math.abs(uy) * halfH + (k >> 1) * step
  const cx = sx + ux * off, cy = sy + uy * off
  const x0 = ux >= 0 ? cx : cx - w
  return [Math.round(x0), Math.round(cy - cap / 2)]
}
