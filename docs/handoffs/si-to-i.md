# Lane SI (Staten Island) → I (integrator)

Branch `lane/si-staten-island` (from `next` @cd6bb9b). Decision 21: Staten Island as land +
the SIR + sparse towers ≥ 30 m, with the planes sized from the land instead of the buildings.

What's on the branch (no files outside lane SI's list were touched):
- `scripts/data/outer.mjs`: Staten Island (5) is in `OUTER_BOROUGHS`. There's no box, so only
  towers ≥ 30 m are kept.
- `scripts/data/fetch.mjs`: 5zhs-2jue was re-verified live on 2026-11-22 (the same 16 fields;
  rows last updated 2026-11-18). The server filter is now borough 2/3/4/5. Only `--only outer`
  was re-fetched: 3,309 rows, and the 3,269 Bronx/Brooklyn/Queens rows are byte-identical to
  part 5's.
- `apps/web/public/data/city.bin` has 43,391 records (Staten Island 40, 30.2–64.6 m) and is
  1,388,524 B raw / 1.12 MB gzip. Part 5's 43,351 records are a byte-identical prefix of the new
  file, so Manhattan's 40,149 records keep their order and are bit-identical in all 8 fields.
- `scripts/data/build-boroughs.mjs` and `boroughs.json`:
  - Fix: the script now reads gthc-hcne's lowercase `borocode`/`boroname`. Before this,
    `BoroughOutline.name` was missing from the JSON.
  - The rings are unchanged. Staten Island already had its 4 rings.
- `subway.json` is unchanged. The SIR (`SI`, `#08179C`, 7 shapes, 21 stations) was never
  filtered out. `SubwayLines.tsx` is unchanged too: the colour comes from GTFS, and `SI` already
  has the last `ROUTE_ORDER` slot (it shares no track).
- `scripts/data/check-orientation.mjs`: the lane SI block is appended at the end. It checks:
  - Staten Island land exists.
  - 40/40 Staten Island centres are strictly inside Staten Island.
  - The SIR colour matches GTFS.
  - 237/237 SIR shape vertices are on the island (±300 m).
  - 21/21 SIR stations (from GTFS trips → stop_times → parent stations) are strictly inside.
- `packages/city/src/City.tsx`, bounds/planes only (the mount lines are untouched):
  - `landRect(boroughData)` takes the bbox of every borough ring. The planes are that bbox
    + 15%, and the zoom-out floor (`islandPoints`) is the land box, using the tallest roof for
    its height.
  - If boroughs.json is missing, it falls back to the building footprint, as before.
  - `fitPoints` (the core) is unchanged.
- `scripts/data/stats.mjs`: only a name-column width change. The per-borough table already
  picks up Staten Island.

## PROGRESS.md line
- **File(s):** `PROGRESS.md`
- **Change:** add
  `- 2026-11-22 lane SI: Staten Island as land + SIR + 40 towers ≥ 30 m (city.bin 43,391, 1.12 MB gzip; Manhattan bit-identical); planes + zoom floor sized from the borough land rings; 22/22 draw calls, 60 fps (docs/screens/si/)`
- **Why:** lanes don't edit PROGRESS.md.
- **Blocking?** no.

## Decision log: planes from the land rings, and New Jersey
- **File(s):** `docs/gates/decisions.md`
- **Change:** a row like this: "Planes = bbox of every borough ring + 15% (lane SI). Every edge
  is NYC land: W/S the Tottenville tip (−74.2555, 40.4961), E the Queens–Nassau line (−73.7000),
  N the Bronx–Westchester line (40.9155). An axis-aligned rect that holds Staten Island and the
  Bronx always spans the Jersey City/Newark Bay longitudes in its NW quadrant. That area is
  bare plane, with no land tint."
- **Why:** decision 21 assumed the land rings keep the planes off New Jersey. They do keep any
  building from moving an edge. But the land box reaches further west than the buildings do:
  - Plane W edge, part 5 (no SI): −74.073
  - Plane W edge, buildings + SI: −74.238
  - Plane W edge, land: −74.297
  
  The other suggested option (borough 1 + the skyline boxes) would hide Staten Island's land.
  `Boroughs` fades its fill and lines outside the plane rect over 10% of the span, which breaks
  "all 5 boroughs as land". If Dhruv wants no plane at all over New Jersey, that needs a
  non-rectangular plane (a land-clipped fill or a second rect in GridPlane), which is Lane A's
  call. It can't be done in City.tsx's sizing code.
- **Blocking?** no.

## Stale comments (optional, Lane A)
- **File(s):** `packages/city/src/scene/GridPlane.tsx` (line 4: "Sized by <City> from the data
  bounds + 15%") and `scene/CameraRig.tsx` (lines 74 and 87: "the whole island").
- **Change:** change them to "the land bounds (every borough ring) + 15%" and "the whole land
  (all 5 boroughs)".
- **Blocking?** no.

## FYIs
- **Default view:** the framing is unchanged. A pixel diff of `si-base` against `si` at 1440×900
  and 390×844 (t = 5 s) shows only three changes: trains, the Times Sq ring phase, and the old
  plane's south-west edge. At `next` that edge showed in the lower-left under the hero copy; now
  it's off-frame. So the default view shows **no plane edge at all**, which is a gap against
  groma-reference's visible slab edges. Fixing it is a framing/plane-style question for Lane A,
  not a sizing one.
- **SIR tone:** the SIR sits at `SUBWAY_FADE.far` (0.35, d ≈ 3.3 at St George) and is now also
  under the L2 veil, so it reads as a dim navy line. That's correct per the shared tone rules.
  Making it more legible would be a `subwayStyle.ts` change (Lane C).
- **Merging `check-orientation.mjs`:** another lane also appends a block at the end. Keep both
  blocks. Lane SI's block is self-contained in `{ … }` and only reuses the module-level helpers.
- **Draw calls:** unchanged, 22/22 desktop/mobile both at cd6bb9b (`docs/screens/si-base/`) and
  after. Triangles go up by 480 (40 boxes × 12).

## Screenshots and gaps vs docs/reference/groma-reference.png
Shots are in `docs/screens/si/`:
- `grid.png`: the app vs preview.html vs the reference.
- `compare.png`: before/after against `docs/screens/si-base/`, which is `next` cd6bb9b with the
  same variants.
- `variants.png` and the four `variant-*.png`: St George at 2.5, the island at 1.2 and 0.6, and
  the whole city at 0.2.
- `perf.json`: 22/22 draw calls and 60 fps on desktop and mobile; close-ups are 16; city.bin is
  1,388,524 B raw / 1,120,203 B gzip.

The first run's 0.6 variant was black because the machine was overloaded (load average about
100; 3 calls, 33 fps). The second run is clean.

Gaps against the reference:
1. **No slab edges in the default view.** The reference reads as two stacked slabs with visible
   edges. Our planes now run past the frame on every side, so the layer read depends on the
   grids, the entrances and the veil alone. Lane A could fix this with framing or an edge style.
2. **The zoomed-out plane is a big rectangle.** About a quarter of it is bare plane where New
   Jersey is (NW), and more is ocean or Long Island Sound (SE/NE). The reference's slabs hug
   their content.
3. **The L1 layer is weaker.** The reference's lower grid and amber verticals carry the depth.
   Ours shows it only in the core: entrances are core-only, and the outer lines fade to 0.35
   under the L2 veil. The SIR is a dim navy line.
4. **Staten Island is quiet.** It has 40 grey boxes, no labels and no entrances. That's correct
   per the rules ("sparse towers"), but it reads as empty land next to the reference's
   annotated blocks.
