# CITY-BUILD.md: master build brief (multi-agent)

**Every agent reads this file at the start of every session**, after CLAUDE.md and RULES.md. It replaces `agenttalk.md` (deleted 2026-11-21).

- docs/HERO-NYC.md: what the finished city *is*
- TASKS.md: the checklist
- PROGRESS.md: the log
- This file: **how to build the rest, and who builds what**

Last updated: Nov 21, 2026, at the start of Phase 1 (orchestrator housekeeping: contracts + status).

---

## 0. Rules for the orchestrator and every agent

### 0.1 Isolation
- **One git worktree and branch per agent:** `git worktree add ../dp-<lane> -b lane/<lane>-<task>`. Never two agents in one working tree.
- **Each lane owns specific files** (§3). An agent edits only files its lane owns.
  - Need a change in another lane's file? Write a request in `docs/handoffs/<from>-to-<to>.md` and stop that sub-task.
  - The integrator (Lane I) applies the request, or reassigns it.
- **Shared files are frozen** (§2) except through Lane I: `packages/city/src/constants.ts`, `packages/city/src/types.ts`, `scripts/data/projection.mjs`, `packages/city/src/projection.ts`, `package.json` files, `CLAUDE.md`, `RULES.md`, `DESIGN.md`. Need a new constant or type? Request it through Lane I. Don't fork it locally.
- **Data files** (`apps/web/public/data/*`) are written only by Lane D. Other lanes read them.

### 0.2 Definition of done (every task)
1. `npm run check` passes (typecheck + build).
2. `npm run data` (if touched) passes, including `check-orientation.mjs`.
3. Visual tasks: Playwright screenshots from the harness (§4, Lane I) at **1440×900 and 390×844**, at t = 0.5s, 2s and 5s, saved to `docs/screens/<task-id>/`. Compare them with `docs/reference/groma-reference.png` and `docs/reference/preview.html`. Write down what still differs; don't claim it "looks right" without images.
4. Perf (scene tasks): draw calls and FPS from `?perf`, recorded in the PR description. Budget: **under 50 draw calls total, 60fps on a MacBook Air at 1440×900.**
5. One line in PROGRESS.md and the box ticked in TASKS.md, plus a PR description with what changed, screenshots, perf and known gaps.
6. No new runtime dependency without a one-line reason in the PR.
7. RULES.md respected: no invented facts, no Texas A&M, no puns, no glow or bloom, color only means something.

### 0.3 Merge protocol
- **Lane I (integrator) is the only one who merges to `main`.** Order: data → scene core → buildings/subway → labels/interaction → page.
- **Rebase onto `main`** before opening a PR. If a rebase touches another lane's files, stop and flag it.
- **After every merge,** Lane I runs the full screenshot harness and posts a before/after.

### 0.4 Gates (Dhruv approves; nothing past a gate merges until he does)
- **Gate 1, "It looks like the mock":** after Phase 1.
- **Gate 2, "It feels alive":** after Phase 2 (intro, landmarks, interaction).
- **Gate 3, "It's a website":** after Phase 3 (sections, globe, content, mobile).
- **Gate 4, Launch.**

At each gate, Lane I posts one message containing:
- the screenshot grid (desktop and mobile, three timestamps)
- the perf numbers
- a gap list against the mock
- open decisions as numbered questions

---

## 1. Current state (Gate 0 passed)

**Done (committed):**
- 40,149 real Manhattan buildings in the CTY2 format: one record per building (center x/z, oriented width/depth, rotation, height, delay), about 1.03 MB gzipped. Drawn with one InstancedMesh.
- Face-by-normal shader: grey tops and two side tones, plus a rise-from-Times-Square uniform.
- Orthographic camera tilted down 34° from horizontal (the mock's 56° measured from straight down). Zoom fits to the data bounds. Mouse parallax.
- **One shared projection** in `projection.mjs` and `projection.ts`:
  - `x = (lon − LON0)·cosLat·K`
  - `z = −(lat − LAT0)·K`
  - `LON0 = −73.9855`, `LAT0 = 40.758`, `K = 111320`
  - east = +x, north = −z
- `check-orientation.mjs` runs after `npm run data`. It checks that Flushing is east, Coney Island south, Pelham Bay north-east, and that subway vertices fall within the boroughs (300 m tolerance).
- Borough outlines on both layers. Subway orientation verified: the 7 runs east into Queens, nothing goes to NJ.
- **A1 framing (desktop)** `7bc57bf`: default view fits the tight core in the right ~64% of the screen.
- **C1 ribbons + C2 bundling (runtime)** `225cc1b`: all 29 routes in one ribbon mesh, constant screen width, MTA colors, round joins; shared corridors bundled side by side at runtime (snapped corridor key), no `build-corridors.mjs` yet.
- **A4 zoom/pan (desktop)** `24c9cc2`: ctrl/⌘+wheel and trackpad pinch zoom to the cursor, clamped island..6×; drag-pan when zoomed; double-click 2×; Esc / RESET VIEW chip.
- **I1 harness** (`d728b38`, finished in the orchestrator commit): `npm run shots -- --task <id>`; see Lane I.
- **Contracts** live in code: `packages/city/src/constants.ts` and `packages/city/src/types.ts` (§2).

**Phase 1 baseline** (`docs/screens/baseline/`, 2026-11-21, gap 550): **88 draw calls desktop / 106 mobile** (over the 50 budget; most are the 117 borough rings drawn one `lineLoop` each, per layer), 60 fps on an M2 in headless Chromium, city.bin 1.12 MB raw / 1.03 MB gzip.

**Known gaps (these become the tasks below):**
- Heights barely show. `HEIGHT_SCALE` is 0.5 and there's no vertical exaggeration yet (D1, B1, A2).
- Draw calls are over budget (borough rings, A3).
- Mobile framing is cramped: the city sits behind the copy (A1 mobile, F1).
- A4 leftovers: one-finger/two-finger touch handling (`touch-action: pan-y`, touch pinch), eased (critically damped) camera moves, and `CityApi.resetView` (today it's a `city:reset-view` window event). Phase 2, with A6.
- No labels, landmarks or section-slab text.
- Only Manhattan has buildings.
- Mobile screenshots aren't possible through claude-in-chrome, so use the Playwright harness.
- HeroCopy and Nav polish, the left fade, reduced motion, the off-screen pause, the poster fallback and the perf overlay are incomplete.

**Decisions already made (don't reopen):**
- The camera looks from the south toward the north, with FiDi in front.
- The default framing is the **tight core**: 59th St down through FiDi, plus Downtown Brooklyn. The whole island is available by zooming out.
- **Layer gap default = 550** (Dhruv picked it from the 300 / 550 / 800 captures). `LAYERS.gapDefault = 550`, and `<City>` defaults to it.
- **Gate 1 passed (Nov 21, 2026):** verticalScale = 4 (`VERTICAL.scaleDefault`); water stays as-is (no darker L2 water); default framing approved. Tagged `v0.4-city`.
- **Window and train lights are allowed** (DESIGN.md §1): small, dim, pixel-sharp; still no bloom, glow halos or lens effects.
- Slabs stay teal (`#2E6E5E`, hover `#3B8F79`). Section accent colors appear only in label bullets and panels.
- Real data only. No procedural "fabric" blocks, ever.
- Labels use drei `<Text>` (troika) with a self-hosted JetBrains Mono `.ttf`. **Never drei `<Html>`**, which crashes on React 19.

---

## 2. Shared contracts (frozen; changed only by Lane I)

> **The code is the source of truth:** `packages/city/src/constants.ts` and `packages/city/src/types.ts`, both exported from `@dhruv/city`. The snippets below are the original brief. Reconciled differences (working values won): `LAYERS.gapDefault` 550 and `gapMax` 800; `ZOOM.marginPct` 0.08; `CORE_BOUNDS_LATLON` = the shipped `{ north: 40.7664, south: 40.688, west: -74.02, east: -73.95 }`; new `FRAMING`, `UNITS_PER_METRE = 1`, `COLORS.planeFill/planeFillOpacity`, `COLORS.entranceOpacity`, `COLORS.lineGap`; the data file is `/data/city.bin` (CTY2 inside), not `city2.bin`; `subway.json` uses `routes[].shapes` and `stations[].{x, y}` (y = scene z), not `polylines`/`z`/`routes`.

### 2.1 `packages/city/src/constants.ts`
```ts
export const COLORS = {
  bg: "#050607",
  planeL2: "rgba(12,14,16,0.42)", gridL2: 0.035, gridL1: 0.045,
  boroughFill: 0.045, boroughLine: 0.22, boroughLineL1: 0.12, njLine: 0.08,
  top: "#3A3F47", topTall: "#4A505A", sideA: "#22262B", sideB: "#1A1D21",
  landmarkTop: "#4A505A", edge: 0.08,
  slab: "#2E6E5E", slabHover: "#3B8F79", marker: "#4FD1B5",
  entrance: "#E8A33D", ink: "#EDEDED", ink2: "#7C828C",
} as const
export const CAMERA = { pitchDeg: -34, yawDeg: -32, parallaxYawDeg: 14, parallaxPitchDeg: 6, lerp: 0.05 } as const
export const LAYERS = { gapDefault: 160 /* final value set at Gate 1 */, gapMin: 0, gapMax: 600 } as const
export const VERTICAL = { scaleDefault: 4.0, min: 1, max: 8 } as const
export const ZOOM = { maxOverCore: 6, marginPct: 0.10 } as const
export const CORE_BOUNDS_LATLON = { north: 40.7681 /* 59th St */, south: 40.700, west: -74.020, east: -73.975 /* + Downtown Brooklyn */, bkEast: -73.975, bkSouth: 40.686 } as const
export const INTRO = { planesMs: 600, linesMs: 1800, separateMs: 1600, entrancesMs: 800, riseMs: 1800, labelsMs: 700 } as const
```

### 2.2 `packages/city/src/types.ts` (additions)
```ts
export type SectionId = "about" | "projects" | "experience" | "travel" | "interests" | "sayhi"
export interface SectionDef { id: SectionId; label: string; place: string; lat: number; lon: number; accent: string; letter: string }
export interface LandmarkDef { id: string; name: string; lat: number; lon: number; heightM: number; tier: 1 | 2; model?: "esb" | "chrysler" | "owtc" | "432park" | "vanderbilt" | "flatiron" }
export interface CityApi {               // exposed by <City> via ref, used by page and interaction lanes
  flyTo(id: SectionId | "home", opts?: { instant?: boolean }): Promise<void>
  setFocus(id: SectionId | null): void
  resetView(): void
  onHover?(id: SectionId | null): void
}
```

### 2.3 `<City>` props (owned by Lane A, consumed by everyone)
```ts
<City
  ref={cityApiRef}
  data={{ city: "/data/city2.bin", subway: "/data/subway.json", boroughs: "/data/boroughs.json", landmarks: LANDMARKS }}
  sections={SECTIONS}
  layerGap={LAYERS.gapDefault}
  verticalScale={VERTICAL.scaleDefault}
  reducedMotion={rm}
  paused={!onScreen}
  onFocus={(id) => ...}
  onReady={() => ...}               // fired after the first frame with data; the loading screen listens
  onProgress={(0..1) => ...}        // data-loading progress for the countdown loader
/>
```

### 2.4 Data formats (owned by Lane D)
- `city2.bin`, CTY2: header `"CTY2"`, u32 count, u8 fieldsPerRecord, 3 padding bytes, then count × N float32 values.
- **city.bin is CTY3 (part 6, Nov 22):** magic `CTY3` (readers also accept `CTY2`), uint32 count, uint8 stride (8), 3 pad, then count × 8 float32 `[cx, cz, w, d, angle, hM, delay, borough]` (unchanged, same order), then a trailer `META` + uint32 length + UTF-8 JSON `{version, manhattanCount, p90M, gridAngleManhattan, gridAngleAll, bounds{minX,maxX,minZ,maxZ,maxHM}}`, computed by build-city.mjs from the packed records and verified bit-for-bit by check-orientation.mjs. The records are the GPU instance buffer: Buildings.tsx binds them directly and places boxes in the vertex shader. `CityData` gained `meta` (null for CTY2) and optional `derived` (worker results).
  - **ROOF chunk (lane R2, REALISM RUN, Nov 23):** after META, optional: `ROOF` + uint32 length (= count × 4) + count × uint8 `[r, g, b, facade]` in record order. r, g, b = the roof colour (sRGB) sampled by `scripts/data/roofs.mjs` from the committed z17 orthoimagery tiles (`apps/web/public/ortho/`, NYC 2018 6-inch true ortho, CC BY 4.0; `scripts/data/ortho.mjs`) over the inner 60% of the footprint box: the per-channel median of the brighter half of a 5 × 5 grid, with a documented compensation for roofs in the photo's tower shadows. facade = the day wall class `ROOF_FACADE` (0 brick, 1 stone, 2 panel, 3 glass) from `construction_year` + height (`roofs.mjs facadeKind`). Records + META are byte-identical to the file without the chunk; readers that don't know it ignore it. `parse.ts` reads any trailer chunks in order (META, then ROOF) into `CityData.meta` / `CityData.roof` (a view of the same buffer; the worker transfers it). check-orientation 5b: count × 4 bytes, classes 0–3, and the colours equal a fresh roofs.mjs sample, byte for byte. 29,650 records: brick 22,529, stone 2,368, panel 2,398, glass 2,355; city.bin 1.07 MB raw / 0.86 MB gzip (was 0.95 / 0.77). No building was dropped (decision 67's optional cut: see docs/handoffs/r2-to-i.md).
  - Fields: `cx, cz, w, d, angle, hM, delay, borough`. **Height is stored in metres; scaling happens in the shader** (`verticalScale`).
  - **Field 8, `borough` (v1 part 5, fieldsPerRecord 7 → 8):** the borough code as a float, from the footprint's `base_bbl` first digit (1 Manhattan, 2 Bronx, 3 Brooklyn, 4 Queens, 5 Staten Island; the same numbering as gthc-hcne's `borocode`). Readers index records with the header's stride, never `i * 7` (`loaders.ts`, `City.tsx`, `Buildings.tsx`, `stats.mjs`, `check-orientation.mjs`); `CityData.borough` is a `Uint8Array` (null for old 7-field files) and `CTY2_FIELD`/`BOROUGH_CODE` name the indices. Manhattan comes first in the file; `delay` is normalised to Manhattan's farthest record (clamped to 1), so adding scenery doesn't change Manhattan's rise.
- **Scope (city final run, decision 1; lane C1, Nov 22): the rendered data is Manhattan from the Battery to 110th St only.** The other four boroughs, Staten Island and everything north of 110th are gone from `city.bin`, `subway.json` and `boroughs.json`; beyond the edge is the haze field. Every crop uses ONE polygon, `bounds.json`.
  - `bounds.json` (ScopeBounds, `scripts/data/bounds.mjs`): `{ clip: [x,z][] (open ring, 0.1 m), north: [[x,z],[x,z]], bbox: {minX,maxX,minZ,maxZ} }`. clip = gthc-hcne Manhattan main island (4 m coast, as the zones) minus the half-plane north of the 110th St centerline (NYC Street Centerline inkn-q76z: CATHEDRAL PKWY + CENTRAL PARK N + E 110 ST, straight on into both rivers; data-raw/scope-streets.geojson). `north` = the edge's west (Hudson) and east (East River) ends. 628 vertices, 37.71 km² (2026-11-22). build-boroughs.mjs writes it; check-orientation fails on a stale copy.
  - `city.bin` (CTY3, format unchanged): only borough-1 records whose box centre is strictly inside the clip, in the old order (fields unchanged except `delay`, re-normalised); META recomputed (gridAngleAll = gridAngleManhattan). 29,650 records, 0.95 MB raw / 0.77 MB gzip (was 43,391, 1.39 / 1.12 MB).
  - `haze.bin` (HAZ1, `scripts/data/haze.mjs`, written by build-city.mjs): `"HAZ1"`, u32 count, u32 0, then planar arrays Int16 x, Int16 z (m), Uint16 height (dm), Uint16 distance to the clip edge (m), Uint8 w, d (m), angle (mod π, /256), borough. Real footprints the scope drops (Manhattan north of 110th + the other islands, the outer-borough towers of fetch.mjs's `haze` query), ≤ 9 km from the edge, thinned to the tallest per cell (cell grows with distance) to ≤ SCOPE.haze.points, sorted nearest first. 5,898 points, 69 KB raw / 53 KB gzip. Drawn by `scene/Haze.tsx` (2 draw calls, never interactive). New Jersey has no points (not in NYC Open Data).
- `subway.json`: `{ routes: [{ id, color, shapes: [[x,z][]] }], stations: [{ id, name, x, y }] }` (as written; the older `polylines`/`z`/`routes` names were never used). Since lane C1 every shape is clipped to the scope after the 20 m simplification (in-scope vertices unchanged; a line that leaves ends at the exact crossing; pieces < 30 m dropped; identical pieces merged): 25 routes (G, FS, H, SI dropped), 111 pieces, 116 stations (parent stops strictly inside the clip).
- `boroughs.json`: `{ boroughs: [{ id, name, rings: [[x,z][]] }] }`. Since lane C1: one borough (id "1", Manhattan), one ring = the clip, so the land tint, the planes (`landRect` + 15%) and the zoom floor follow the scope.
- New in Phase 2: `corridors.json` (Lane C) for bundling, `landmarks.json` (Lane B, generated from LANDMARKS plus the matched building ids).

### 2.5 Landmark list (verify against Wikipedia, and record the source in a code comment)
| id | name | lat | lon | height m | tier | model |
|---|---|---|---|---|---|---|
| owtc | One World Trade Center | 40.71306 | −74.01333 | 541 | 1 | owtc |
| esb | Empire State Building | 40.7483 | −73.9856 | 443 | 1 | esb |
| chrysler | Chrysler Building | 40.75167 | −73.97528 | 319 | 1 | chrysler |
| vanderbilt | One Vanderbilt | 40.7530 | −73.9785 | 427 | 1 | vanderbilt |
| 432park | 432 Park Avenue | 40.76167 | −73.97194 | 426 | 1 | 432park |
| jpmc | 270 Park Avenue (JPMorgan Chase) | 40.7560 | −73.9760 | 423 | 1 | jpmc (models.ts; not yet in the `LandmarkDef.model` union) |
| 30hy | 30 Hudson Yards | 40.7541 | −74.0008 | 387 | 2 | – |
| 30rock | 30 Rockefeller Plaza | 40.75889 | −73.97917 | 259 | 2 | – |
| flatiron | Flatiron Building | 40.74111 | −73.98972 | 94 | 2 | flatiron |
| woolworth | Woolworth Building | 40.7124 | −74.0083 | 241 | 2 | – |
| tsq | Times Square | 40.7580 | −73.9855 | – | 1 | – (marker only) |

**Verified 2026-11-21 (v1 part 3)** against each building's English Wikipedia article (primary coordinates via the MediaWiki API; infobox heights). Corrected: owtc, jpmc (article "270 Park Avenue (2025–present)"), 30hy and 30rock sat 40–108 m off, outside their footprints in city.bin; esb, chrysler, vanderbilt, 432park and flatiron moved 2–20 m to Wikipedia's values (both inside the footprint); flatiron 87 → 94 m (307 ft since the 1905 expansion; 87 m was the original 285 ft). Kept: woolworth (Wikipedia's whole-second point lands outside the footprint, the brief's inside) and tsq (inside Times Square; also the projection origin and the About anchor). Sources are in `src/data/landmarks.ts`.

Tier 1 is labeled at the default zoom. Tier 2 is labeled only when zoomed in.

### 2.6 Sections → zones v2 (contract, Nov 21, 2026)
`SectionId = "about" | "projects" | "experience" | "interests" | "life" | "say-hi"` (types.ts). Zone anchors, labels, subtitles, nav order, bullet letters and accents are `ZONES` in constants.ts; tint/edge/hover numbers are `ZONE_STYLE`. Polygons: `public/data/zones.json` = `ZoneRings[]` (Lane D, zones v2). Mount points in City.tsx: `<Zones>` (`src/zones/*`, Lane E) and `<ProjectLine>` (`src/projectLine/*`, Lane C); app-side section bodies: `components/section-body` (`SectionBody({ id, variant: "page" | "home" | "panel" })`, section-pages lane).

| Zone | Area | Corners / notes |
|---|---|---|
| interests | Upper West Side, 59th–110th, Central Park West to the Hudson | CPW & 59th (≈ 40.7681, −73.9819), CPW & 110th (≈ 40.7990, −73.9580) |
| life | Upper East Side, 59th–96th, 5th Ave to the East River | 5th & 59th (≈ 40.7645, −73.9730), 5th & 96th (≈ 40.7865, −73.9565). Subtitle "Cooking, and everything else" |
| Central Park | divider, not a section | no tint, no hover |
| about | Midtown, 34th–59th, river to river | "You are here" pulse at Times Sq. Travel lives here (the globe of the 10 cities), not as its own zone |
| projects | 34th to Canal, river to river | east edge follows the Manhattan Bridge approach to the river. Holds the project line |
| buffer | Canal to Chambers | scenery, no zone |
| experience | south of Chambers | Chambers extended along the Brooklyn Bridge approach to the river; excludes the tip |
| say-hi | south of Battery Pl / State St | last stop, opens contact |
| scenery | above 110th and the other 4 boroughs | land, subway, sparse towers, Downtown Brooklyn and LIC skylines |

Each polygon is built past the shoreline into the water, clipped to the Manhattan boundary (NYC Open Data gthc-hcne) and checked at `?gap=0` against the building footprints. Polygons ship as `public/data/zones.json` (`[{ id, rings: [[x, z], …][] }]`, shared projection). Anchors, labels, nav order and style are the `ZONES` / `ZONE_STYLE` contract in `packages/city/src/constants.ts`.

The old §2.6 point anchors (Travel at LIC, Interests at Whitehall, Say hi at Flushing–Main St) are superseded. The existing teal SectionSlabs now sit at the `ZONES` anchors until Lane E replaces them with zone label slabs.

## 3. Lanes, ownership and tasks

Lanes can run in parallel unless a "depends on" says otherwise.

### Lane A: scene core (camera, framing, zoom, layers, lifecycle)
**Owns:** `packages/city/src/City.tsx`, `scene/CameraRig.tsx`, `scene/GridPlane.tsx`, `scene/Boroughs.tsx`, `src/controls/*`, `src/hooks/*`.

**A1. Framing to the tight core** (no dependencies) — ✅ desktop (`7bc57bf`); ✅ mobile + refit with the gap and tower tops (lane/a-a2-a3-a5, `docs/screens/a-phase1/`)
- Fit `CORE_BOUNDS_LATLON` (Manhattan core plus Downtown Brooklyn), projected with the layer gap included, with 10% margin.
- Place the city in the right two-thirds of the viewport: shift the target so the hero copy on the left (0–480px) never overlaps the island's main mass.
- Recompute on resize. On mobile (<768px), fit the core into the full width and leave the top 45% of the screen for the copy.
- Acceptance: Midtown and FiDi towers fill the right side at 1440×900, and nothing is cropped at 390×844.

**A2. Vertical scale plus a tuning panel** — ⏳ Lane A side done (lane/a-a2-a3-a5): prop, `?vs=`, dev-only `?tune` Leva panel, fit uses h × vs. The shader uniform is Lane B's; the vs 2/4/6 shots come after B1 merges
- `verticalScale` prop and uniform (the shader multiplies metres by verticalScale × units-per-metre).
- A `?tune` Leva panel for: verticalScale, layerGap, pitch, yaw, colors, and grid alphas. Dev only; tree-shaken out of production.
- Acceptance: screenshots at verticalScale 2, 4 and 6 for Dhruv to pick from (Gate 1 question).

**A3. Layer gap** — ✅ (lane/a-a2-a3-a5): data-bounds + 15% planes with edges, borough rings merged (1 draw call per layer), gap 300/550/800 in `docs/screens/a-phase1/variants.png`
- Make the gap configurable. Planes and grids are sized from the data bounds plus 15% and clipped or faded beyond that.
- Produce three options (subtle, mock-like, dramatic) for Gate 1.
- The L1 plane gets the borough outlines at 12%. No New Jersey on L1.

**A4. Map zoom and pan** (doesn't hijack page scroll) — ✅ desktop (`24c9cc2`); ⏳ touch handling, eased moves and `CityApi.resetView` (see §1 known gaps)
- Pinch or ctrl/⌘+wheel over the canvas: `preventDefault`, then zoom the orthographic camera **toward the cursor**. Clamp between "whole island" and 6× the core view.
- A plain wheel scrolls the page.
- Drag pans only when zoomed in, clamped to the city bounds.
- Double-click zooms in 2× toward the point. Esc or a "Reset view" chip (bottom-right, mono 12px) returns to the default view.
- Touch: two-finger pinch zooms; one finger scrolls the page (`touch-action: pan-y` on the canvas).
- All camera moves are eased (critically damped). Under reduced motion they're instant.
- Exposes `CityApi.resetView`.

**A5. Lifecycle** — ✅ (lane/a-a2-a3-a5): paused (+ IntersectionObserver fallback), reduced motion, onReady/onProgress, dependency-free `?perf` overlay + `window.__cityPerf`
- `paused` prop: switch the frameloop to "never" or "always". The page uses IntersectionObserver.
- Reduced motion: no intro, no drift and no parallax. The camera cuts instantly and uRise is 1 immediately.
- `onReady` and `onProgress` callbacks.
- A `?perf` overlay: draw calls, triangles, FPS (r3f-perf, dev and `?perf` only).

**A6. Fly-to camera** (depends on A4)
- `CityApi.flyTo(id)`: arc to the section anchor in about 1.2s, zooming to about 1.75× the core view, with a slight pitch change (−34° → −30°) for drama. It returns a promise.
- `flyTo("home")` returns to the default view.
- Must not fight user input: any drag or pinch cancels the animation.

### Lane B: buildings and landmarks
**Owns:** `scene/Buildings.tsx`, `scene/shaders/*`, `scene/Landmarks.tsx`, `scene/landmarks/*` (models), `src/data/landmarks.ts`.

**B1. Height diagnosis and fix** (do first; blocks Gate 1) — ✅ (`5c9f393`, lane/b-b1-b2)
- Print stats: count, min/median/p90/max height in metres, and the height of the building matched to each landmark's lat/lon (the nearest building whose footprint contains the point, or else the nearest center within 60 m).
- Expected: ESB about 443, One WTC about 541, 432 Park about 426. If they're about 0 or missing, ask Lane D to fix the parsing (handoff).
- Confirm `uRise` reaches 1.0 and holds there.
- The shader uses `hM × verticalScale`. Remove `HEIGHT_SCALE` from the data (it's a Lane D handoff).
- Acceptance: tall towers clearly read as towers at the core framing.

**B2. Look tuning** — ⏳ shader done (`5c9f393`, `9ef0d66`); the third tone is only a thin sliver at the base yaw (docs/handoffs/b-to-i.md)
- Tops: lerp `top` → `topTall` by height, with p90 and above at `topTall`. Sides stay `sideA`/`sideB`, keyed off each face's normal after the instance rotation.
- Add a very faint vertical darkening at the base of each building (the last 15% of height, −8%). It gives a contact-shadow feel without full ambient occlusion yet.
- Acceptance: every block shows three distinct values at the core framing, and the palette matches the mock.

**B3. Edges**
- Thin edges for the tallest 2,000 buildings and the landmarks only, using a second InstancedMesh with a wireframe box shader (or barycentric edges in the main shader if it's cheaper). Color white at 8%.
- 1–2 extra draw calls at most.
- Acceptance: the towers get crisp outlines without the noisy look across the whole city.

**B4. Landmark markers and labels** — ✅ v1 part 5 (`v1/p5-labels`): `scene/LandmarkLabels.tsx` + `scene/labels/*`, mounted in L2 with one line in City.tsx. **+2 draw calls total** (20/21): one instanced mesh for the 6px pixel-snapped teal squares and the red pulse ring, one troika `BatchedText` holding every drei `<Text>` label. Markers sit at max(LANDMARKS heightM, the tallest city.bin box containing the point) × vs, lifted 5px; both markers and labels draw on top (depthTest off) so the street-level Times Square pulse shows behind its towers. Labels: short names (One WTC, Empire State, Chrysler, One Vanderbilt, 432 Park, Times Square; tier 2: 270 Park, 30 Hudson Yards, 30 Rock, Flatiron, Woolworth; 270 Park is tier 2 per Dhruv, overriding LANDMARKS), JetBrains Mono Medium 11 CSS px (10 on phones) at every zoom, COLORS.ink at 70%, upright billboards on whole CSS px. Placement per frame, refs only, in priority order: up-right, up-left, down-right, down-left of the marker; a label fades (0.18 s) if every spot overlaps a placed label, another visible marker or the hero copy (FRAMING); the last spot is tried first and a hidden label needs 3px more room (no flicker). Tier 2 fades in above `zoomFactor` 1.6. Intro: markers and labels fade in after the rise (INTRO.riseMs → +labelsMs). Pulse: 2 s, radius 4 → 15 px, 1.5 px hard ring, fades 0.9 → 0; none under reduced motion (labels instant). Font: `apps/web/public/fonts/` (OFL, README). Shots: `docs/screens/v1-p5/`, `docs/screens/v1-p5-rm/`.
- Teal marker (`#4FD1B5`, a 6px square billboard) on top of each landmark's matched building.
- drei `<Text>`, JetBrains Mono `.ttf` from `/fonts/`, 11–12px equivalent at the default zoom. Labels are offset up and to the right and kept upright by billboarding.
- Tier 1 is visible at the core view; tier 2 when zoom > 1.6×.
- Collision avoidance: hide lower-priority labels that overlap, using a screen-space check each frame with refs only.
- The "Times Square" marker doubles as the "You are here" pulse (a red `#D82233` ring, 2s loop, off under reduced motion).

**B5. Iconic models** (Phase 2; depends on B1)
- Hide each matched box with an instance attribute `aHidden = 1` and replace it with a hand-built low-poly model, using the same three-tone shader:
  - **esb:** stacked setbacks (5 tiers) plus the mast and antenna
  - **chrysler:** 7 tiers plus a terraced crown, drawn as stepped rings (simple, no arches)
  - **owtc:** a tapered square-to-octagon prism (8 triangles per side) plus the spire
  - **432park:** a slender square tower with a slight grid of horizontal bands in the shader
  - **vanderbilt:** a tapering prism with 4 setbacks plus the crown
  - **flatiron:** a triangular prism
- Heights come from §2.5 × verticalScale. Each model is under about 300 triangles, merged into one geometry (1 draw call total).
- Acceptance: close-up screenshots, side by side with reference photos, where each one is recognizable in silhouette.
- ✅ **v1 part 3** (`scene/landmarks/`): 7 models (the six above + jpmc) in one merged geometry, **1 draw call**, 614 triangles in total (esb 168, chrysler 210, owtc 60, vanderbilt 60, jpmc 56, 432park 30, flatiron 30). Heights from Wikipedia with every number's source in `models.ts` ((W) article, (D) derived, (P) estimated from the reference photo, (F) footprint). Each model is centred and turned on its matched city.bin footprint (tallest box containing the Wikipedia point); the boxes it replaces (the match, same-height twins inside it, anything centred inside the model's plan: both 432 Park boxes) are collapsed by `aHidden` in the building vertex shader. Same look as the boxes (`landmarks/modelShader.ts`: three tones by world normal with the y-scale normal fix, top tone by height, base darkening) plus part 2's `windowLight()`: ESB 72nd floor and up brighter (×1.3) and faintly warm, 432 Park strict 15 ft 6 in grid + frame texture, Chrysler crown lighter with sparse lit pixels, 270 Park vertical fins; masts and spires unlit. Close-ups at vs=1 and vs=4 in `docs/screens/v1-p3/`.

**Window lights** (v1 part 2) — ✅ `scene/shaders/windows.ts`, numbers in `WINDOWS` (constants.ts)
- Side faces only, inside the building shader (0 extra draw calls). Grid 4 m × 3.5 m·vs, columns centred per face; ground floor and the last half floor dark. pcg4d hash per building (instance xz), face (normal heading) and window.
- Pixel-sharp at any zoom: the ortho camera maps a face to the screen by one 2×2 matrix (`uWinScreenX/Y`, no derivatives). Windows under `minBlockPx` (2 CSS px) merge into power-of-two blocks, each lit with the window probability and drawn as one pane of whole pixels (≥ 1 CSS px) snapped to the pixel grid. Each block's representative window is also its chosen child's, so zooming in resolves a dot into its window.
- Lit share by height 4% → 12% (20 → 150 m), clustered per building and per busy floor (mean 1); × distance fade from the camera's street-level focus (`camera.userData.focus`; 4.5 → 10 km, × 0.3); × 0.5 at the default view, full from 2.5× zoom; × 0.5 on mobile; × 0.5 for `aOuter = 1` (part 5 fills it from the borough code). Window-weighted share: 6.8% all Manhattan, 7.6% in the core.
- Colours: warm #E8C07A, 20% cool #BFD3E6, 2.5% amber #E8A33D, each at 55–75%. Flicker: per-window epoch 400–1200 s, 2–4 s fades (~2 changes/s at the default view); `uWinTime` frozen under reduced motion.
- Part 3 hooks: `windowLight(..., density, grid = (cellM, floorM, strict), boost = (fromM, toM, factor))`; share uniforms via `createWindowUniforms()` / `updateWindowUniforms()`.

### Lane C: subway
**Owns:** `scene/SubwayLines.tsx`, `scene/Entrances.tsx`, `scene/Trains.tsx`, `scripts/data/build-subway.mjs`, `scripts/data/build-corridors.mjs`.

**C1. Ribbons, one mesh** — ✅ (`225cc1b`); ✅ Phase 1 polish (lane/c-c1c2-c4): screen-space extrusion in the vertex shader (constant px in every direction), miter joins + round caps at real termini only, rounded bends (≤100 m quadratic corners), 3.5px core × √(zoom/default zoom) (× √(width/1440), floor 0.6, on narrow canvases), still 1 draw call. Crisp at 6×: `docs/screens/c-phase1/variants.png`
- **v1 part 1 (subway balance):** core 2.625px (was 3.5; −25%, so 1.6px on a 390px phone), gap stays 1px; colours × 0.85 in sRGB (gap colour untouched); opaque fade toward `COLORS.bg` under the L1 plane fill: 100% inside d = 0.8, 35% beyond d = 2.4 (smoothstep), d = distance in units of the projected `CORE_BOUNDS_LATLON` half extents from its centre. Shaders that draw on the lines reuse `scene/subwayStyle.ts` (`SUBWAY_FADE_GLSL`: `subwayFade(xz)`, `subwayFadeMix(srgb, fade)`; JS `subwayFade(x, z)`). Shots: `docs/screens/v1-p1/`.
- Build a single BufferGeometry of quads for all routes. The width is computed in the vertex shader from the screen-space width (3.5px at the default zoom, scaled with √zoom so lines don't get fat), with rounded joins (miter limit, then round caps).
- Vertex colors come from `routes.txt`. One draw call.
- Acceptance: lines are clearly visible in MTA colors at the core view and crisp at 6× zoom.

**C2. Bundling** — ✅ at runtime (`225cc1b`); ✅ Phase 1 polish (lane/c-c1c2-c4): 1px `COLORS.lineGap` between lanes (fragment shader, same mesh), stable ROUTE_ORDER (6X→6, 7X→7, FX→F; GS/FS/H = S; SI last), per-route common direction so lanes never swap sides, spatially smoothed merges/splits. Still runtime in `SubwayLines.tsx` (~130 ms once on load), no `corridors.json`
- `build-corridors.mjs`: detect where routes share a corridor (polylines within 30 m for more than 300 m).
- Assign each route a lane index within its corridor, ordered by a stable route order (1 2 3 | 4 5 6 | 7 | A C E | B D F M | G | J Z | L | N Q R W | S).
- Offset each route by `laneIndex × (ribbonWidth + gap)` perpendicular to the corridor, with a 1px dark gap (`#141516`) between lanes, like `docs/reference/dark-subway-map.png`.
- Output `corridors.json` (or bake the offsets into `subway.json`). One mesh still.
- Acceptance: on Lexington, the 4/5/6 read as three parallel green lines, and the 1/2/3 and the A/C/E likewise.

**C3. Stations**
- White dots with a black outline (instanced billboards) at stations on L1. Show the major interchanges at the default zoom (Times Sq, Grand Central, Union Sq, Fulton, Atlantic Av, 59 St–Columbus Circle, 34 St–Herald Sq, Jay St, Court Sq, Jackson Hts), and all stations when zoomed > 2×.
- Station names in mono on hover only.

**C4. Entrances** — ✅ (lane/c-c1c2-c4), except the intro wiring: lines + caps = 2 draw calls; 3px/3px screen-space dash; 6×4px caps; `progress` prop (0..1, draws down from L2) for Lane A's intro; stations = `CORE_BOUNDS_LATLON` + 500 m
- One merged dashed lineSegments, amber `#E8A33D` at 75% opacity, rising from each station on L1 to L2.
- The dash pattern scales with zoom.
- Small amber caps (6×4px) at the L2 end.
- During the intro they "drop" (draw downward over 800ms).

**C5. Trains** — ✅ v1 part 4 (`v1/p4-trains`, replaces the white-squares brief below): `scene/Trains.tsx`, one InstancedMesh (+1 draw call; 18/19 total, 60 fps). Each train is a 135 m segment (at the default zoom; scales with the ribbon, √zoom), plus a tail fading over 2 train lengths ∝ speed. Colour is the route colour mixed 40% toward white, with `subwayFade`, veiled by the L2 fill, hard-edged and drawn in its own bundled lane via `buildRoutePaths()` / `ribbonWidth()` exported from SubwayLines (ribbon buffers byte-identical). 57 trains (3 on routes ≥ 35 km, 2 on the others, 1 per shuttle), ping-pong on each route's longest shape, local 120 m/s, express (2 3 4 5 A D Q) 168 m/s, 1.5 s accel, 0.5 s stops at the 10 C3 interchanges (name + ≤ 40 m from the path; largest same-name cluster), 2 s turnarounds. Passing under an entrance station brightens it ×1.35 for ~1 s (per-vertex `aPulse`, still 2 calls). None under reduced motion; half (29) on canvases < `FRAMING.mobileBreakpointPx`. Shots: `docs/screens/v1-p4/`, reduced motion `docs/screens/v1-p4-rm/`.
- Instanced white 4×4px squares moving along each route polyline at a speed scaled to look real (not literal), two trains per route, ping-ponging.
- Hidden under reduced motion.
- One draw call.

### Lane D: data pipeline
**Owns:** `scripts/data/fetch.mjs`, `build-city.mjs`, `build-boroughs.mjs`, `check-orientation.mjs`, `scripts/data/stats.mjs`, `apps/web/public/data/*`.

**D1. Clean heights** — ✅ data (branch `lane/d-d1`; stats in `docs/screens/d1/stats.txt`); `npm run check`: typecheck passes, `next build` blocked in the worktree by iCloud-evicted node_modules (see `docs/handoffs/d-to-i.md`)
- Store height in metres (drop `HEIGHT_SCALE`).
- Validate the parsing of the `height_roof` field.
- Drop buildings with missing or zero height, and report the count.
- Add `stats.mjs` printing the distribution and landmark matches (shared with B1).

**D2. More boroughs** — ⛔ SUPERSEDED Nov 22 by the city final run (decision 1 / #46; lane C1): the rendered data is Manhattan from the Battery to 110th St (§2.4 "Scope"). The outer boroughs and Staten Island are no longer scenery: city.bin, subway.json and boroughs.json are cropped to `bounds.json`, `scripts/data/outer.mjs` is deleted, and fetch.mjs's outer-borough download (same query, unchanged) is now the `haze` source: their towers, plus Manhattan north of 110th, become `haze.bin`, the dim out-of-focus "more city" beyond the edge (`scene/Haze.tsx`). check-orientation's 5-borough, own-borough and Staten Island checks are replaced by strict scope checks. History of the D2-lite build, for reference: ✅ D2-lite, v1 part 5 (`v1/p5-labels`) + lane SI (`lane/si-staten-island`, decision 21): Bronx, Brooklyn, Queens and Staten Island as scenery; rules in `scripts/data/outer.mjs`. Fetch: 5zhs-2jue fields re-verified live (header of fetch.mjs; again 2026-11-22, rows updated 2026-11-18), server-side `$where` (borough 2/3/4/5 AND (height_roof ≥ 98 ft OR (in that borough's box AND ≥ 65 ft))), paginated `$order=base_bbl, :id` (Manhattan 10,000/page, outer 1,000/page; 3,309 outer rows, the 3,269 Bronx/Brooklyn/Queens rows byte-identical to part 5's). Keep: ≥ 20 m inside the Downtown Brooklyn box (40.680–40.705 N, −74.005…−73.970) and the LIC box (40.735–40.757 N, −73.965…−73.925; the Hunters Point South towers sit at −73.961), ≥ 30 m elsewhere. The boxes were first "every footprint" (13,289 buildings, mostly brownstones and 1–2-storey LIC industrial): a solid wall over the Brooklyn subway, so the noise rule set the 20 m floor (`FULL_DETAIL_MIN_HEIGHT_M`, 0 = keep all). Staten Island (part 5 skipped it; Dhruv rejected the skip): land (gthc-hcne borocode 5, 4 rings in boroughs.json, which now also carries the borough names), the SIR (route `SI`, GTFS colour `#08179C`, 7 shapes, 21 stations St George–Tottenville; build-subway never filtered it, SubwayLines already gives it the last lane slot) and its sparse towers ≥ 30 m, no box (40 footprints, 30.2–64.6 m). Result: Manhattan 40,149 (fields 0–6 bit-identical to part 5, in fact all 8 fields; part 5's 43,351 records are a byte-identical prefix of the new file), Bronx 884, Brooklyn 1,479, Queens 839, Staten Island 40 = 43,391; city.bin 1.39 MB raw / 1.12 MB gzip. check-orientation: every building centre inside its own borough polygon (150 m pier tolerance; worst 41 m), plus lane SI's block: 40/40 Staten Island centres strictly inside Staten Island, the SIR's shape vertices on the island (±300 m) and its 21 stations strictly inside. Outer buildings: −10% faces and half window density via part 2's `aOuter`. Planes: since lane SI they're sized from the LAND (every borough ring, `landRect` in City.tsx) + 15%, not from the buildings, and so is the zoom-out floor; fitZoom still uses the core, so the default desktop/mobile framing is unchanged (pixel diff: only the old plane's SW edge, now off-frame, plus trains). Every plane edge is NYC land (W/S Tottenville, E the Queens–Nassau line, N the Bronx–Westchester line); an axis-aligned rect holding Staten Island and the Bronx still spans the Jersey City/Newark Bay longitudes in its north-west quadrant (bare plane, no land tint). Draw calls unchanged (22/22 desktop/mobile at `next` cd6bb9b and after), 60 fps. Shots: `docs/screens/si/`.
- Extend `fetch.mjs` to all 5 boroughs, verifying the dataset fields again. Paginate the Socrata API; don't rely on one big request.
- Level-of-detail rules:
  - **Full detail:** Manhattan, and Downtown Brooklyn (bounding box about 40.680–40.705 N, −74.000 to −73.970 W).
  - **Simplified:** Long Island City, Williamsburg, Greenpoint and the South Bronx waterfront. Keep buildings ≥ 15 m.
  - **Sparse:** the rest of Brooklyn, Queens and the Bronx. Keep only buildings ≥ 30 m. Staten Island: ≥ 20 m near the ferry terminal only.
- Add a `boroughCode` field.
- Budget: **city2.bin under 3 MB gzipped**. Report raw and gzip sizes. If it's over, tighten the thresholds.
- Re-run `check-orientation.mjs`. Add a check that every building falls inside its borough polygon.

**D3. Water and coastline**
- Create `water.json` from the borough polygons, the inverse of the land, clipped to the core bounds plus 20%. Lane A can then draw a darker water tone (`#030405`) on L2 if Gate 1 wants it.

**D4. Poster render pipeline** (Phase 3)
- A script that renders the final scene at 1440×900 and 1080×1350 through Playwright, saving `public/city-poster.webp` and `public/og.png` (with the name). Runs manually and is committed.

### Lane E: interaction, slabs and panels
**Owns:** `scene/SectionSlabs.tsx`, `scene/Labels.tsx` (shared label utilities; Lane B uses them through imports only), `apps/web/src/components/hero/SectionPanel.tsx`, `apps/web/src/lib/sections.ts`, `apps/web/src/hooks/useFocus.ts`.

**E1. Slabs** (depends on A1)
- Six teal slabs (§2.6), each sized about 3×2 city blocks (roughly 240×160 m) and 14 m tall × verticalScale.
- Hover: lift 14 units and switch to the hover color, eased at 0.18 per frame. The cursor becomes a pointer.
- Labels (drei `<Text>`): line 1 is the section name (mono, 13px, `#F2F2F2`, 700) with a small colored square in the section's accent; line 2 is the place name (mono, 10px, 60% white).
- Rendered above the buildings, never hidden behind towers. Use `depthTest: false` for the labels only.

**E2. Focus state and URL** (depends on A6)
- `focus: SectionId | null`, synced with the URL hash (`/#projects`). The back button works.
- Nav bullets (A P E T I S) and hash links call `cityApi.flyTo(id)` and set the focus.
- Mobile: tapping a slab or a nav bullet scrolls to the HTML section instead (no fly-to). The panel opens full-screen only if the user taps "Open on map".

**E3. Section panel** (depends on E2; needs Lane F's section components)
- A left panel, 440px on desktop and full-width on mobile, sliding in from the left over 300ms, 150ms after the fly-to starts.
- It renders the **same** section component that Lane F uses for the HTML version, with props `variant="panel"`.
- "Back to the map" calls `flyTo("home")` and closes the panel. Esc closes it too. Focus is trapped inside the panel while it's open, and focus returns to the trigger on close.
- Research first with the details MCP: `/inspo section panel slide-in over a 3D scene` (Belgrade Arbor and The Creative Website Manual are already saved).

**E4. Station-to-project link** (Phase 3, depends on the ADDING-A-PROJECT spec)
- Projects appear as stations along category lines in Brooklyn (docs/HERO-NYC.md, "Projects: built to keep growing"), with procedural branch lines from fixed origins in Downtown Brooklyn.
- Hovering a station shows the project name. Clicking it opens the Projects panel scrolled to that project.
- Acceptance: test with 30 fake projects, check that labels don't collide when nothing is hovered, then remove the fakes.

### Lane F: page and UI (outside the canvas)
**Owns:** `apps/web/src/app/page.tsx`, `layout.tsx`, `globals.css`, `components/Nav.tsx`, `components/hero/HeroCopy.tsx`, `components/hero/CityHero.tsx` (the mount only; it calls the Lane A API), `components/LoadingScreen.tsx`, `components/sections/*`, `packages/ui/*`.

Use the details MCP plus the `/inspo` command before each UI piece. The frontend-design plugin is allowed, but DESIGN.md and RULES.md take precedence.

**F1. Hero composition** — ✅ `lane/f-f1` (screens: `docs/screens/f1/`; open questions in `docs/handoffs/f-to-i.md`)
- The canvas fills the first viewport. HeroCopy sits at absolute left 80px, top about 30%: the UNDER CONSTRUCTION badge, name (100px, 700, −0.045em), roles, intro and the small line.
- A left fade: `linear-gradient(to right, #050607 20%, transparent)` over 40vw, `pointer-events: none`.
- Nav: the signage band with a thin white rule, and the A P E T I S bullets wired to the focus hash.
- Mobile: the copy stacks over the top 45%, and the city sits underneath.

**F2. Loading screen**
- A segmented 7-segment counter (the Ford M-Sport Raptor reference) driven by `onProgress`, from 00% to 100%. Then it fades out over 400ms when `onReady` fires.
- Skipped when the data is cached (sessionStorage flag) and under reduced motion (show a static "Loading" label instead).

**F3. Fallbacks**
- No WebGL2 or Save-Data: show `<img src="/city-poster.webp">` with the same overlay copy. Poster from D4; use a temporary placeholder until then.
- `<noscript>`: the poster plus all the sections as HTML.

**F4. HTML sections below the hero**
- About, Projects, Experience, Travel, Interests and Say hi, each rendered from `content/*.ts`, each with `variant="page" | "panel"`.
- Follow docs/CONTENT.md exactly, and show a `[PLACEHOLDER]` wherever content is missing. Never invent content.
- Research first: `/inspo` for project cards (Roboto Studio), experience rows, and the Say hi footer (Telkom-OT).

**F5. Mobile pass**
- The whole site at 390×844: tap targets ≥ 44px, no horizontal scroll, and the city simplified (Lane A provides a `lowPower` flag: lower DPR, no edges, no trains).

### Lane G: the About globe
**Owns:** `packages/globe/*`, `apps/web/public/data/landmask.json`, `scripts/data/build-landmask.py`.

**G1. Package scaffold:** same setup as `@dhruv/city`.

**G2. Land points:** a 1.25° land grid from `global-land-mask` gives about 15k points. Draw them as one points cloud on a sphere, with size and alpha scaled by facing.

**G3. Route:** the 10 cities in order:
1. Ahmedabad
2. Toronto
3. Mumbai
4. Bangalore
5. San Jose
6. Charlotte
7. Orlando
8. St. Louis
9. Austin
10. Dallas (now)

Draw each leg as a great-circle arc, lifted off the surface in proportion to its length, revealed with a dash offset. Color `#FF6319`.

**G4. Camera:** auto-follow each leg, pulling back for long flights and zooming in for short ones, then settling on the USA (about 2.5×). Users can drag (with inertia), wheel or pinch to zoom (clamped 0.9–7×), double-click to zoom, and click a city to fly to it. Buttons: World, USA, India, +, −. Dallas gets a pulsing red "now" ring.

**G5. Labels:** the hovered city plus "Dallas · now" by default. All cities appear when zoomed > 2.4×.

Behavioral reference: the `_drawGlobe` function in `docs/reference/canvas-designs/Metro3D.dc.html`.

Acceptance: 60fps, one or two draw calls, and it works under reduced motion (static, no autoplay).

### Lane H: content (human-gated; an agent drafts, Dhruv approves)
**Owns:** `apps/web/src/content/*`, `docs/CONTENT.md`.

- **H1.** Draft the "short version" and the city chapter lines as clearly marked `[DRAFT]` suggestions. Ask Dhruv; never publish a draft.
- **H2.** Set `category` and `date` on every project (ask Dhruv if unsure).
- **H3.** Keep CONTENT.md's ✅/❓ status accurate.

### Lane I: integration and QA
**Owns:** `tests/visual/*`, `playwright.config.ts`, `docs/screens/*`, `docs/handoffs/*`, merges, all the frozen shared files (§0.1).

**I1. Screenshot harness** (do this FIRST; everyone depends on it) — ✅ `scripts/shots.mjs`, run with `npm run shots -- --task <id>` (options in the file header: `--port`, `--params`, `--variants "vs=2|vs=4|vs=6"`). Commits only `grid.png`, `variants.png`, `variant-*.png` and `perf.json`; individual frames are gitignored.
- `npm run shots -- --task <id>` starts the dev server, opens `/` with Playwright at 1440×900 and 390×844, and captures at 0.5s, 2s and 5s, plus `?tune` presets.
- It also captures `docs/reference/preview.html`, served without redirects (`npx serve docs/reference -l 4748`). The output is a side-by-side grid PNG in `docs/screens/<task>/grid.png`.

**I2. Budgets in CI:** a script that fails if city2.bin is over 3 MB gzipped, the JS for `/` is over 350 KB gzipped (excluding three.js chunks loaded lazily), or `check-orientation` fails.

**I3. Accessibility:** keyboard walkthrough (Tab through nav, Enter flies to a section, Esc returns), focus outlines, contrast checks on the hero copy, `prefers-reduced-motion` behavior, and screen-reader names on the canvas and slabs (an `aria-label` on the canvas, plus the HTML sections as the real content).

**I4. Lighthouse (mobile):** Performance ≥ 85, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95. Record the scores at each gate.

**I5. Gate packets** (§0.4).

### Lane J: launch (after Gate 3)
- **J1.** Vercel project (root `apps/web`), the domain, and Vercel Analytics.
- **J2.** OG image and favicon (an A bullet), plus metadata.
- **J3.** Delete the legacy v0.2 code (`packages/skyline` and the old sections) in one PR.
- **J4.** Final Lighthouse run and `npm run check`, then tag `v1.0`.

---

## 4. Phases and the dependency graph

```
PHASE 1: "looks like the mock"      (parallel)
  I1 harness ─┐
  D1 heights ─┼─> B1 height fix ─> B2 look ─────────┐
  A1 framing ─┤                                     │
  A2 vscale ──┤                                     ├─> GATE 1
  A3 gap ─────┤                                     │
  C1 ribbons ─┴─> C2 bundling ──────────────────────┘
  A4 zoom/pan (parallel; must be merged before Gate 1)
  F1 hero comp (parallel)
  G1–G2 globe scaffold (parallel, not gated)

PHASE 2: "feels alive"              (after Gate 1)
  B3 edges · B4 labels · B5 iconic models
  C3 stations · C4 entrances · C5 trains
  A5 lifecycle · A6 fly-to ─> E1 slabs ─> E2 focus/URL
  D2 more boroughs ─> (Lane B/C re-verify)
  F2 loading screen · F3 fallbacks (placeholder poster)
  Intro choreography (Lane A owns the timeline; B/C/E expose hooks): planes → lines → separate → entrances → rise → labels, per INTRO in constants
                                       ─> GATE 2

PHASE 3: "it's a website"           (after Gate 2)
  E3 panel · E4 project stations
  F4 sections · F5 mobile
  G3–G5 globe finished, mounted in the About panel and section
  H1–H3 content
  D4 poster + OG
  I2–I4 budgets, a11y, Lighthouse
                                       ─> GATE 3

PHASE 4: launch (Lane J)             ─> GATE 4
```

**Suggested agent allocation (up to 6 agents at once):**
- **Phase 1:** I, D, A, B, C, F (G optional)
- **Phase 2:** A, B, C, E, D, F
- **Phase 3:** E, F, G, H (with Dhruv), I, D

---

## 5. Gate 1 decision packet (questions for Dhruv) — ANSWERED Nov 21, 2026
1. verticalScale: 2, 4 or 6 (screenshots)? → **4**
2. Layer gap: subtle, mock-like or dramatic (screenshots)? → **550**
3. Water: a darker tone on L2, or keep the same plane color? → **as-is**
4. Default framing OK (59th St → FiDi + Downtown Brooklyn)? → **approved**

## 6. Gate 2 decision packet
1. Iconic models: recognizable? Which ones need another pass?
2. Intro length (about 3.5s): too long or too short?
3. Section anchors: keep Interests at the Whitehall ferry terminal and Travel at LIC, or move them?
4. Trains: keep or remove?

## 7. Risks and how to handle them
| Risk | Mitigation |
|---|---|
| Data gets too big with more boroughs | LOD thresholds in D2; hard CI budget (I2) |
| Labels collide or clutter the view | Tiering plus a screen-space collision check (B4); labels only on tier 1 at default zoom |
| Agents edit the same file | Strict ownership (§3); handoff files; Lane I merges |
| Drift from the mock look | Screenshot grid against preview.html at every task; Gate 1 is about looks only |
| React 19 + drei `<Html>` crash | Never use `<Html>`; use `<Text>` or a refs-based HTML overlay |
| Mobile performance | `lowPower` flag (lower DPR, no edges/trains/labels beyond tier 1); poster fallback |
| Mirroring or orientation regressions | `check-orientation.mjs` fails the build |
| Invented content | Lane H drafts are marked `[DRAFT]` and need Dhruv's approval; RULES.md |

## 8. Orchestrator kickoff (paste this to the orchestrator)
> Read CLAUDE.md, RULES.md, docs/HERO-NYC.md, DESIGN.md and docs/CITY-BUILD.md. Delete agenttalk.md (superseded). Through Lane I, create `packages/city/src/constants.ts` and the type additions from §2 first, and commit them to main. Then start Phase 1 with these agents, each in its own worktree and branch, following §0: Lane I (I1 first), Lane D (D1), Lane A (A1–A4), Lane B (B1–B2), Lane C (C1–C2), Lane F (F1). Each agent reports with screenshots from the harness. Lane I merges in the §0.3 order and posts the Gate 1 packet. Stop at Gate 1 and wait for Dhruv.
