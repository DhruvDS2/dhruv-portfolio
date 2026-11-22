// @dhruv/globe constants. Lane G owns this file (it is not the city's frozen constants.ts).
// Values marked "mock" come from _drawGlobe in docs/reference/canvas-designs/Metro3D.dc.html.

// Dark palette (DESIGN.md §2). Land dots are grayscale; the only color on the globe will be
// the route arcs (#FF6319), added in G3.
export const GLOBE_COLORS = {
  ink: "#EDEDED",          // --ink: land dots
  oceanFillAlpha: 0.045,   // --layer-fill: white at 0.015–0.045, the sphere's disc
  rimAlpha: 0.16,          // --layer-line: white at 0.16–0.22, 1px outline of the sphere
} as const

// Land dot size and alpha by facing (mock: alpha 0.12 + 0.55·f, size ds·(0.55 + 0.45·f),
// ds = clamp(R / 150, 1, 3.2) with R the sphere radius in CSS px, f = facing 0..1).
export const DOTS = {
  alphaBase: 0.12,
  alphaFacing: 0.55,
  sizeBase: 0.55,
  sizeFacing: 0.45,
  radiusPxPerSize: 150,
  sizeMin: 1,
  sizeMax: 3.2,
} as const

// Screen framing (mock: R = W · 0.42 · zoom). We use the shorter side so non-square
// containers still fit the whole sphere at zoom 1.
export const FRAME = { radiusFrac: 0.42 } as const

// Default view: the mock's opening view (lon 75, lat 18, over India) at zoom 1.
export const DEFAULT_VIEW = { lon: 75, lat: 18, zoom: 1 } as const
