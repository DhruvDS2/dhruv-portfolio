# Lane A → Lane C

## (Optional, Gate 1 call) Fade subway ribbons beyond the plane rect
- **File(s):** `packages/city/src/scene/SubwayLines.tsx` (+ a stubbed optional prop via Lane I so `<City>` typechecks)
- **Change:** accept an optional `planeRect?: { minX; maxX; minZ; maxZ }` and fade alpha to 0 beyond it, as `Boroughs.tsx` does. Its `rectFade()` GLSL chunk: fade distance = 10% of the larger plane span. Lane A will pass `planeRect={plane}` from `City.tsx`.
- **Why:** CITY-BUILD A3 says "planes sized from data bounds + 15%, fade beyond". Borough outlines already fade at the plane edge. The ribbons still run past it into the void (Coney Island, Jamaica, Staten Island).
- **Blocking?** no. Only matters when zoomed out. In the default core view the plane edge is off-screen on the east and south.
