# PROGRESS

Newest first. One line per meaningful change; link PRs once the repo is on GitHub.

## 2026-11-22 (single-session recovery + GO WIDE): integration branch `next`
- **Recovery (Lane I):** repo out of iCloud (`~/personal-projects/dhruv-portfolio`), fsck clean; copy-skipped files restored in 15 worktrees; `npm run data` byte-identical everywhere; dp-b's abandoned rebase backed up and `v1/p3-iconic` rebased cleanly; dp-int recreated; RESUME-PLAN + RIDE-RUN on `next`; ride Phase 0 contracts (`TravelLeg/TravelPath/TravelData/RidePose`, `RIDE`, `RIDE_STATIONS`, CityApi `travelTo/getTravelPath/setRidePose/setDivePose`); decisions 15–26.
- **Mobile investigation (Lane I):** the "53-call spike" was troika's glyph generator on a detached canvas (scene 22/22, 60 fps); the console error was the blocked Google Fonts CSS. Harness counts DOM canvases only; fonts self-hosted via @fontsource; favicon. `docs/gates/mobile-investigation-1122.md`.
- **Wave 1 merged into `next`:** zh, zd, zc, s3, s2, pa, pb, f-f2, p3, s5 + their handoffs; page signs show the section name only. 26 draw calls, 60 fps desktop + mobile (`docs/screens/merge-wave1/`, `wave1-page-*`).
- **Lane SI (Staten Island):** land + SIR (route SI, already in GTFS) + 40 towers ≥ 30 m from 5zhs-2jue borough 5 (city.bin 43,391 records, 1.12 MB gzip; Manhattan and part 5's records bit-identical, SI appended); planes + zoom floor sized from the five boroughs' land rings + 15%; SI checks in check-orientation; 22/22 draw calls, 60 fps; `docs/screens/si/`.
- **T1 ride routes:** `scripts/data/travel.mjs` → `public/data/travel.json` (30 section pairs, 72 legs, 25.7 KB / 2.8 KB gzip). GTFS weekday 10:00–15:00 patterns (≥ 5 trips), Dijkstra over (stop, route) with a 2-stop transfer penalty, legs cut from the real shapes.txt track and simplified to 3 m, stationM/lengthM in haversine metres. Interests → Life = 1 > 2 > Q > 6 across town under 63 St (3 real transfers). Shortest about ↔ projects 2.13 km (N), longest life ↔ say-hi 10.77 km. QA: `docs/screens/t1/paths.svg`, `summary.txt`.
- **T3 ride HUD (lane/t3-hud):** `@dhruv/ui` travel module: pure `hudStateAt(path, ride)` (legs concatenated by lengthM; next stop = first stop at or ahead; transfer window shows both bullets; boundary snapping for the 150 ms pause) + `locateRide`/`legRanges` for T2/T4, and `<RideHud>` (desktop signage strip with a strip map, phone 44px "Next stop" line for S5's slot; imperative `setRidePose`/`setRide`/`setReveal`, React state only on stop change; name swap 300 ms → 90 ms adaptive, instant under reduced motion; one polite live region per stop). `/dev/travel` (404 in prod) over GTFS-built fixtures (2 train to Wall St; 1 → S → 6 with two transfers; 1 to South Ferry). 5 details.so references measured in docs/TRAVEL-HUD.md. No new dependency. Shots `docs/screens/t3/`.

## 2026-11-21 (GO WIDE, unattended 21:55–23:30): integration branch `next`
- **Zones v2 Lane H (content):** typed page model in `content/pages.ts` (`aboutPage`, `projectsPage`, `caseStudy(slug)`, `experiencePage`, `interestsPage`, `lifePage`, `sayHiPage`, `footer`; types in `content/types.ts`), referencing site/projects/personal data. Every project has `date` (ArgusLabs 2026-11; the rest `[PLACEHOLDER]`) + `category`; case-study sections tagged `part`; `interests`/`life`/`hiking`/`aboutExtras`/`sayHi` entries added as `[PLACEHOLDER]`. docs/CONTENT.md rewritten per page with a ranked ❓ list.
- **Phase −1 + Phase 0 (orchestrator):** table in `docs/gates/phase-minus-1-2105.md`; decisions in `docs/gates/decisions.md`. Contracts frozen on `next`: zones v2 (`SectionId` with `life`/`say-hi`, `ZONES`, `ZONE_STYLE`, `ZoneRings`, `ProjectStation`, City mount stubs `src/zones` + `src/projectLine`), station dive (`TransitionPhase`, `TRANSITION`, `ScreenRect`, `CityApi.getLabelRect/frameBand/setRenderRegion`), app stubs `components/section-body` + `components/globe`. Saved docs/TRANSITIONS-RUN.md, docs/PAGES-RUN.md, docs/GLOBE-RUN.md. Wired `@dhruv/globe` into the app; installed gsap (runtime) and polygon-clipping, @playwright/test, @lhci/cli (dev). `master` frozen at 0ae6e65 until Dhruv approves.
- **Zones Lane D, zone data (`lane/zd-zone-data`):** `scripts/data/zones.mjs` (the spec's scripts/zones.mjs; data scripts live in scripts/data/) writes `public/data/zones.json`, 6 `ZoneRings` in 12.1 KB. Every edge is a real street from NYC Street Centerline inkn-q76z (`the_geom`, `stname_label`, `boroughcode`, verified live): the shortest path along the street, run 25 km on into the water, then turned into a half-plane, with the zones built by polygon-clipping ∩ the gthc-hcne main island (coast DP 4 m). 59th St jogs up W 60th St around the Time Warner Center block, which has no 59th St, and runs round Columbus Circle's rim; the island belongs to Central Park, M010. 110th stops at Riverside Dr; Battery Pl stops where it turns north. check-orientation adds: zone centroids in Manhattan, band order north → south, no overlaps (rounding hairlines ≤ 3.1 cm), Central Park (enfh-gkve M010) in no zone, anchors inside their zones, < 30 KB. Top-down overlay over the 45k footprints: `docs/screens/zd/`, where 5 small buildings are cut by an edge, 4 of them under the Manhattan Bridge. The new `npm run data` line is in `docs/handoffs/zd-to-i.md`.
- **Zones C, project line (lane ZC):** `packages/city/src/projectLine/*`: one thin teal line (`COLORS.marker`, constant screen width, 1px dark casing, drawn over the towers) on L2 along Broadway, cut from the R train's GTFS shape in subway.json between "34 St-Herald Sq" (R17) and "Canal St" (R23), 3,617 m, no hand-typed coordinates. One station per project, ordered by `date` (YYYY-MM; anything else is undated and goes south, in content order), oldest north → newest south toward Experience, evenly spaced by arc length ((k + ½)/N, so a new project re-spaces the line). Featured (max 4) = full marker + resting label; the rest = dots labelled on hover; a screen-space pick → `onOpen(slug)`. Labels are placed across the line every frame (no overlaps, off the hero copy). The intro draws the line after the rise; reduced motion shows the final state. +3 draw calls (22 → 25; 21 → 24 under reduced motion), 60 fps; 30-station stress with 4 adjacent featured: no label overlaps at rest. Screens: `docs/screens/zc/`, `zc-stress/`, `zc-rm/`, `zc-base/perf.json`. Handoff `docs/handoffs/zc-to-i.md` (City passes `subway`; CityHero wiring for Lane F).
- **S3 page shell (Lane S3):** `app/(sections)/layout.tsx` renders the FOLD end state on the server: a transparent 38vh band (30vh < 768px, from `TRANSITION`) as a window onto the canvas, then a solid #050607 panel with a 3px white rule, the MTA station sign (the page's only `<h1 id="station-h1">`: name + route bullet + mono section line), `{children}` in a 12-col grid ≤ 1100px, and a footer (name + "Back to the map"). `lib/stations.ts` maps routes to stations (Times Sq, Union Sq, Wall St, 79 St, 77 St, South Ferry "End of the line"); `/projects/<slug>` shows the project's name with the P bullet. `StationFocus` moves focus to the h1 after client navigation (not on deep links), waiting for `station:fold-end` while `<html data-station-phase>` is set. Dev-only `/dev-shell` (404 in prod); shots `docs/screens/s3/`; details refs logged; handoff `docs/handoffs/s3-to-i.md`.
- **S2, station dive page layer:** `packages/ui/src/transition/*` (from `@dhruv/ui`): `StationOverlay` + `StationPanel` (`StationLayer` = both) and `buildStationTimeline({ gsap, phase, id, fromRect, camera, layer, rows, reducedMotion, deepLink, onPhase })`. One gsap timeline; each phase is one eased proxy whose setter writes clip-path/transform/opacity and `camera.setDivePose()` in the same frame (DIVE 0.95 / FOLD 0.8 / UNFOLD 0.65 / UNDIVE 0.85 s, TRANSITION only), rows 70 ms apart on the FOLD clock; reduced motion = 0.2 s crossfade, deep link = synchronous end state, `finishPhase`/`sequenceTo` for interrupts. `createStubCamera` (fake CSS dolly) + dev-only `/dev/transition` (404 in production). Five references measured in docs/TRANSITIONS.md; strips in `docs/screens/s2/`; `/` eager JS 182.8 → 187.0 KB gz (gsap injected, not imported); handoff `docs/handoffs/s2-to-i.md` (`CityApi.setDivePose`, map-pose `getLabelRect`).
- **Lane PA, pages /about /life /say-hi + SectionBody:** server-rendered pages under `app/(sections)/` (start at h2, every top-level row has `data-row`), 12-col / 1100px rows with hairlines and mono labels (details.so: Simon Holm, Corentin Bernadou, Eladio Dieste, Dhruv's saved Telkom-OT). /about: short version, now, the line (`AboutGlobe` mount + 10 chapters `#chapter-<slug>` on an About-yellow line, `:target` highlight), transfer stations (NYC, SF), beliefs, what's next, links; /life: 6 placeholder photo frames + 3 notes; /say-hi: big link rows + copy-email island + ChatGPT/Claude/Grok links (origin swapped in after hydration). `SectionBody` teasers for all six sections × home/page/panel. Every ❓ renders [PLACEHOLDER]; content goes through one interim shim (`components/pages/shared/content.ts`) that mirrors Lane H's `content/pages.ts`. Shots `docs/screens/pa-{about,life,say-hi,sectionbody}/`.
- **Lane PB pages:** `/projects` (≤ 4 featured platform cards with demo frame, one huge metric, stack, links; "And the rest" grid with a subway-line category filter, a client island that shows everything without JS), `/projects/[slug]` (moved from `app/projects/[slug]` into `(sections)`, same static params + metadata; numbered problem → approach → results metric cards → stack → links → next/prev stop), `/experience` (vertical A/C/E-blue line, newest on top, big metric per stop; Also; Education) and `/interests` (four tiles; "My NYC line" strip map with `/?cam=` deep links once spots have coordinates). Server-rendered, every row `data-row`, starts at h2 for S3's sign; unknowns render `[PLACEHOLDER]`. Temporary page models in `components/pages/*/model.ts` mirror Lane H's `content/pages.ts` until it lands. Shots `docs/screens/pb-{projects,faxtract,experience,interests}/`, full pages + filter (JS / no JS) `docs/screens/pb-full/`.
- **Lane ZF (page + UI, `lane/f-f2`):** persistent map: `<CityStage>` is mounted once in the root layout with `SiteNav` and `<PhoneNav />`, absolute on "/", fixed behind section pages (paused past the band), hidden on other routes. The same canvas survives keyboard Enter, Esc, a nav click and browser Back. The nav (desktop) links to section pages in ZONES order with `aria-current`. Home has a plain-HTML section index (`<SectionBody variant="home">`, works with no JS) and a keyboard zone layer (Tab through zones, Enter opens, Esc resets the view or returns from a page, aria-live announcement). Map clicks call `router.push`; project stations come from content. 22 draw calls, 60 fps on "/". Screens: `docs/screens/zf/`, `docs/screens/zf-about/`. Handoffs: f-to-i §5–7.
- **S5 phone (`lane/s5-phone`):** portrait framing under 768px fits Manhattan (hull of borough 1 in boroughs.json, both layers) into the phone's height above a 72px sheet, and desktop stays pixel-identical (0 px diff vs `next`, 1440×900 reduced motion); touch gestures in `hooks/useTouchGestures.ts` (one-finger pan once zoomed, pinch toward the midpoint, double tap 2×; touch-action pan-y → none, off on content pages via `<html data-city-gestures="off">`, so page scroll is never taken); `<PhoneNav />` bottom sheet of station chips (drag/tap to expand, active route, Back to map pill, static Next stop strip behind a `nextStop` TODO prop), `useSwipeBack(ref)` for S3's band, `city:dive-origin` (chip rect, 20px radius) for S2/S4; 60 fps, 22 draw calls, canvas DPR 2 at 390×844 and 430×932 (@3x). Strips, gestures and desktop diff in `docs/screens/s5/` (captured with an uncommitted scaffold: PhoneNav mounted, top nav hidden on phones, stub `[section]` page). Handoffs: `docs/handoffs/s5-to-i.md`.

## 2026-11-21: City polish, v0.4 → v1 (parts 1–6, stops after part 6)
- **Start:** tagged `v0.4-city`; Gate 1 decisions recorded (vs = 4, water as-is, framing approved); DESIGN.md allows small, dim, pixel-sharp window and train lights. Harness gained `?cam=lon,lat,zoom[,h]` close-ups and `--compare <prev>` before/after grids; reference capture `docs/screens/v1-p0/`.
- **Part 1, subway balance (Lane C):** ribbon core 3.5 → 2.625 px at the default zoom (mobile 2.1 → 1.6 px; 1px dark gap kept, √zoom kept); route colours × 0.85 in sRGB; opaque distance fade toward the L1 background, 100% inside 0.8× the CORE_BOUNDS_LATLON half-extent ellipse → 35% at 2.4× (smoothstep), shared via `scene/subwayStyle.ts` (`subwayFade`, `SUBWAY_FADE_GLSL`) for part 4's train lights. Still 1 draw call; 17/18 draw calls, 60 fps; before/after `docs/screens/v1-p1/compare.png`.
- **Part 2, window lights (Lane B):** procedural lit windows on building sides in the existing shader (`scene/shaders/windows.ts`, `WINDOWS` in constants.ts): 4 m × 3.5 m·vs grid, pixel-snapped panes ≥ 1 CSS px with power-of-two LOD blocks (no shimmer), 4–12% lit by height (6.8% window-weighted), clustered by building and floor, distance fade from the camera focus, × 0.5 at the default view, mobile and outer boroughs; warm / 20% cool / 2.5% amber at 55–75%; slow flicker (~2 changes/s, 2–4 s fades), static under reduced motion. Canvas now clears to `COLORS.bg`. Harness `--reduced-motion`. 17/18 draw calls, 60 fps; `docs/screens/v1-p2/compare.png`, `reduced-motion/diff.json`.
- **Part 4, train lights (Lane C):** `scene/Trains.tsx` draws 57 train pulses (29 on mobile) in one InstancedMesh. Each is a 135 m segment that scales with the ribbon, with a tail fading over 2 lengths; colour is the route colour mixed 40% toward white, subway-faded and L2-veiled, with no glow. Trains ping-pong in their own bundled lane (SubwayLines now exports `buildRoutePaths()` + `ribbonWidth()`; ribbon buffers byte-identical). Local 120 m/s, express 168 m/s, 0.5 s stops at the 10 major interchanges. Passing trains brighten station entrances ×1.35 for ~1 s. None under reduced motion (harness `--reduced-motion`: t=2/t=5 pixel-identical, −1 call). 18/19 draw calls (+1), 60 fps; `docs/screens/v1-p4/`, `docs/screens/v1-p4-rm/`.
- **Part 3, iconic buildings (Lane B, B5):** `scene/landmarks/`: hand-built low-poly Empire State, One WTC, Chrysler, One Vanderbilt, 432 Park, 270 Park and Flatiron in ONE merged mesh (+1 draw call, 614 triangles; ≤ 210 each), heights and setbacks from Wikipedia with per-number sources in `models.ts` (photo estimates marked), each centred and turned on its matched city.bin footprint; the replaced boxes (both 432 Park boxes, 270 Park's stale 213 m box) collapse via `aHidden`. Same three-tone look + part 2 windows (ESB top floors ×1.3 and faintly warm, 432 Park strict grid + frame texture, Chrysler crown lighter with a few lit pixels, 270 Park fins). Landmark coordinates checked against Wikipedia: owtc, jpmc, 30hy, 30rock fixed (40–108 m off), flatiron 87 → 94 m. 19/20 draw calls, 60 fps; close-ups `docs/screens/v1-p3/`.
- **Part 5, landmark labels + outer-borough scenery (Lanes B/D):** teal 6px roof markers and JetBrains Mono labels (self-hosted OFL .ttf, `apps/web/public/fonts/`) for 6 tier-1 landmarks, plus 5 tier-2 ones above 1.6× zoom, placed every frame in screen space (4 spots, priority order, kept off the hero copy, no flicker), drawn on top; the red Times Square "you are here" ring (2 s, none under reduced motion). +2 draw calls total (troika BatchedText + one instanced mesh). city.bin CTY2 gains field 8 (borough): Bronx/Brooklyn/Queens scenery from a paginated, server-filtered 5zhs-2jue fetch, Downtown Brooklyn + LIC skylines ≥ 20 m and elsewhere ≥ 30 m (noise rule: "every footprint" in the boxes hid the Brooklyn subway), −10% faces and half windows via part 2's `aOuter`; every building checked inside its own borough. 43,351 buildings, 1.12 MB gzip; 20/21 draw calls, 60 fps; `docs/screens/v1-p5/compare.png`, `docs/screens/v1-p5-rm/`.

## 2026-11-21: Phase 1 (orchestrator run, stops at Gate 1)
- **Orchestrator housekeeping (Lane I):** deleted agenttalk.md; CLAUDE.md now names docs/CITY-BUILD.md as the active brief; contracts in code (`packages/city/src/constants.ts`, `types.ts` §2 additions, exported from `@dhruv/city`); `LAYERS.gapDefault = 550` wired as `<City>`'s default; slabs + hero SECTIONS moved to the §2.6 anchors (Say hi = Flushing–Main St, GTFS stop 701); finished the I1 harness (`npm run shots -- --task <id>`, GPU headless Chromium, draw-call/FPS counter, grid vs preview.html + groma-reference); leva 0.10.1 added as a dev dependency for A2's `?tune` panel (dev-only, React 19 compatible). Baseline: 88 draw calls desktop / 106 mobile, 60 fps, city.bin 1.03 MB gzip.

- **Integration (Lane I):** merged D → A → B → C → F → G into master (`977a0f6`, `ba434ea`, `20acab8`, `854a95b`, `fb51e81`, `ffd83c1`), each followed by `npm run check` + a harness grid (`docs/screens/merge-*`). Applied the handoffs to I (docs/handoffs/STATUS.md): `@dhruv/city/constants` + `/landmarks` subpaths (eager JS for `/` 177.6 KB gz, three.js lazy, no leva in prod), `COLORS.planeEdgeL1/L2`, LANDMARKS export, `stats.mjs` in `npm run data`, globe workspace in the lockfile. Result: **17 draw calls desktop / 18 mobile** (from 88/106), 60 fps, city.bin 1.03 MB gzip. Environment issue: iCloud offloaded files in `~/Desktop` (node_modules, .git objects, docs); integration ran in a fresh `../dp-i` worktree.

## Lane D
- **D1 clean heights:** city.bin field 5 is now roof height in metres (`HEIGHT_SCALE` dropped; same 40,149 records, every other field bit-identical). `height_roof` verified as a numeric string in feet: 74 zero dropped, 0 missing / negative / > 560 m. New `scripts/data/stats.mjs`: median 18.3 m, p90 46.3, p99 130.4, max 472.4. ESB roof 377.6 m, One WTC 429.3, 432 Park 425.5; 30 Rock, 30 HY and 270 Park mismatch because the §2.5 points sit in the street (handoffs to I/B/A). 1.12 MB raw / 1.03 MB gzip; 88 / 106 draw calls, unchanged. Typecheck passes; `next build` is blocked in the worktree by iCloud-evicted node_modules (handoff d-to-i).

## Lane A
- **A2/A3/A5 + A1 mobile** (lane/a-a2-a3-a5): borough rings merged into one dashed lineSegments per layer, with screen-px dashes and a fade beyond the plane. Planes/grids are data bounds + 15% with mock-style edges, plus an L2 land tint. **Draw calls 88→16 desktop, 106→17 mobile**, 60 fps (M2 headless). Fit-to-rect framing: the core in the right 64% on desktop and the full width of the bottom 55% on mobile; the fit includes the gap and the real tower tops in the core. `?gap/?vs/?perf/?tune` (Leva, dev-only lazy chunk, absent from the prod bundle). `onProgress` streams city.bin; `onReady` fires after the first full frame. `paused` falls back to an IntersectionObserver. Reduced motion turns parallax off. Shots: `docs/screens/a-phase1{,-perf}/`.

## Lane B
- **B1 + B2 (lane/b-b1-b2):**
  - The shader draws `aHeight × uVScale` (verticalScale × UNITS_PER_METRE, default VERTICAL.scaleDefault); height is no longer in the instance matrix.
  - uRise holds at 1 and is 1 immediately under reduced motion (verified by frame diff).
  - Tops lerp top → topTall up to a data-derived p90 (46.3 m on current data).
  - Sides are sideB (camera-facing front) and sideA (oblique face), keyed off the world normal and a light direction at 45° to the data's street grid.
  - Base darkening: −8% fading to 0 over the bottom 15%.
  - Landmarks follow the §2.5 list in `src/data/landmarks.ts`; ESB longitude fixed.
  - Shots: `docs/screens/b2`, plus `b1-vs2/vs4/vs6` (final-equivalent options).
  - 88 draw calls desktop / 106 mobile (unchanged; buildings are still 1 call).

## Lane C
- **C1/C2/C4 polish (lane/c-c1c2-c4):** subway ribbons are extruded in screen space, with a 1px `COLORS.lineGap` between lanes, a stable route order (6X/7X/FX fold into 6/7/F) and lanes that never swap sides; joins and bends are rounded, and width is 3.5px × √(zoom/default). Lexington 4/5/6 reads as three green lines (x-ray + 6× shots). Entrances are screen-space 3/3px dashes with 6×4px caps, a `progress` drop hook and a `CORE_BOUNDS_LATLON` + 500 m station filter. 89 draw calls desktop / 107 mobile (+1 for the caps). Shots: `docs/screens/c-phase1/`.

## Lane F
- **F1 hero composition** (`lane/f-f1`): signage nav band (A P E T I S bullets → URL hash, `aria-current`, back/forward), HeroCopy from `content/site.ts` (preview.html type; left 80 / top ~30%; mobile in the top 45%), left fade (top fade on mobile), dark-only page with two typefaces, `RouteBullet`/`SignageBand`/`NoticeBadge` in `@dhruv/ui`; constants imported by path to keep three.js out of the eager JS (182 KB gz); 88/106 draw calls (unchanged), 60 fps; refs Monolith Studio, Michael Aust, Segerman, Ecopia AI; handoffs in `docs/handoffs/f-to-i.md`.

## Lane G
- **G1 + G2 (`lane/g-g1-g2`):** `@dhruv/globe` package (TS source, standalone tsconfig) and `<Globe landmask>`. 9,627 land cells from global-land-mask 1.0.0 (1.25°, 288×109, 78°N→58.25°S, identical to the Metro3D mock's grid) drawn as one `THREE.Points`, with size and alpha by facing in the shader. landmask.json is 9.2 KB (1.8 KB gzip). Checked with a throwaway three.js page running the same modules: 1 draw call for the land (2 with the ocean disc), 61 fps on an M2; screens in `docs/screens/g2/`. Not mounted yet: see `docs/handoffs/g-to-i.md` and `g-to-f.md`.

## 2026-11-21: City rebuild — Gate 0 done (steps 0–4), workflow + orchestrator set up

**Where we are:** Gate 0 passed. The hero shows 40k real Manhattan buildings (one draw call), the shader look, the corrected axonometric camera, tight-core framing, subway ribbons, and map zoom/pan — all on `master`, `npm run check` green, working tree clean. `docs/CITY-BUILD.md` is now the master build brief; `agenttalk.md` is superseded (still in the tree — the orchestrator deletes it when Phase 1 starts).

**Decisions locked:** camera looks south→north (FiDi in front); default framing = tight core (59th St → FiDi + Downtown Brooklyn); **layer gap default = 550** (Dhruv picked it; still needs to be written into `constants.ts`/`City` default — currently code default is 160, overridable via `?gap=`); slabs stay teal; real data only; labels will use drei `<Text>`, never `<Html>`.

**Next session:** the orchestrator job is saved in `docs/ORCHESTRATOR.md` — run Phase 1 of CITY-BUILD.md with parallel sub-agents. **Do NOT start it until Dhruv says "do it for new york"** (noted at the top of CLAUDE.md). Open Gate 1 questions: verticalScale (2/4/6), layer gap already chosen (550), water tone, framing OK.

- **Step 0:** baseline commit; git already initialized, `.gitignore` covers node_modules/.next/data-raw/.env*.
- **agenttalk.md corrected** (10 fixes: camera tilt -34° not -56°, exact face colors, rise via geometry +0.5, metre-based Midtown/FiDi filter, no hardcoded extents, frameloop pause, teal slabs, .ttf font, real-data-only, approval gates). Committed as "fix agenttalk.md".
- **Step 1 — real buildings, one draw call:**
  - `build-city.mjs` rewritten to **CTY2** format: one oriented box per building (`cx,cz,w,d,angle,h,delay`), oriented by longest footprint edge. Filter keeps all of Midtown (40.748–40.768°N) + FiDi (<40.715°N) and only ≥12 m elsewhere.
  - Output: **40,149 buildings**, raw 1.12 MB, gzip 1.03 MB (under the 2 MB/1.5 MB target).
  - `loadCity2()` + `CityData` in loaders; `BuildingRecord` type; removed CTY1 `loadCity`/`CityBin`/`HeightBin`.
  - `Buildings.tsx` → `<CityBuildings>`: one `instancedMesh`, unit box translated +0.5, instances at y=0 scaled by height, `aDelay`/`aHeight` instanced attributes. One draw call for all 40k buildings.
  - `Landmarks.tsx` reduced to a projected data list (markers/labels come in step 5); fabric blocks deleted.
  - Screenshot at 1440×900 shows real Manhattan footprints following the street grid.
- **Step 2 — shader look:** custom `ShaderMaterial` on the buildings — flat face-by-world-normal shading (incl. instanceMatrix rotation), tops `#3A3F47`→`#4A505A` by height, sides `#1A1D21`→`#22262B` by orientation, no lighting noise. `uRise` rise intro (0→1 over 1.8s from Times Square via `aDelay`, skipped under reduced motion). Plane/grid size now computed from data bounds; dark fill `#0C0E10` @ 0.42, grids 0.045 (L1) / 0.035 (L2). Three face values visible; palette is dark with subway-only color.
- **Step 3 — camera = mock:** orthographic camera at the corrected `-34°` tilt (mock's 56°-from-straight-down) / `-32°` yaw, auto-fit zoom computed from the data bounds' 8 projected corners vs canvas size (10% margin, recomputed on resize), mouse parallax (±14° yaw / ±6° tilt, refs only, off under reduced motion).
- **Framing (tight core):** default view fits a focus box from 59th St (Central Park South) through FiDi + Downtown Brooklyn, derived from real lat/lon anchors via the shared projection; fills the right ~64% of the screen (left for HeroCopy), uptown runs off the top.
- **Step 4 — subway ribbons, one mesh:** all 29 routes merged into a single ribbon mesh (one draw call). Width + bundle spacing expressed in screen px and divided by live ortho zoom in the shader → ~constant screen width when zooming. MTA vertex colors, round join caps, and parallel bundling for shared corridors (routes offset side-by-side with a dark gap, grouped by a snapped corridor key). Amber dashed entrances unchanged.
- **Zoom/pan:** ctrl/⌘+wheel and pinch zoom the map toward the cursor (preventDefault; plain wheel still scrolls the page), clamped between whole-island and 6× the core. Drag pans when zoomed in; double-click zooms 2×; Esc or a "RESET VIEW" button (shown only when off-default, via a `city:viewstate` event) returns to default.
- **Tooling:** Playwright (dev dep) + `scripts/shots.mjs` for mobile 390×844 captures (claude-in-chrome can't resize below ~1500px). `?gap=N` URL override on CityHero to compare layer-gap values.
- **Orientation fix (data mirror):** the map was mirrored east–west (7 train appeared to run to NJ). Root cause: `z = (lat−LAT0)·K` is left-handed in a Y-up scene. Fixed to `z = −(lat−LAT0)·K` in a **single shared projection** (`scripts/data/projection.mjs` + `packages/city/src/projection.ts`) now used by build-city/subway/boroughs and Landmarks/SectionSlabs. Removed the 180° camera hack. Added `scripts/data/check-orientation.mjs` (runs at the end of `npm run data`): asserts Flushing=east, Coney Island=south, Pelham Bay Park=NE, and all 10,529 subway vertices sit on the 5 boroughs (±300 m — real coastline/bridge tolerance; 50 m fails on legit water-adjacent track, a mirror would miss by ~50×). Borough outlines now also drawn faintly on L1. Verified: Central Park reads as a vertical rectangle, lines fan east into Queens.
- **Design-research workflow (details.so):** added a "Design research with details.so" section to CLAUDE.md (search by interaction/section category, boards first, 3–5 refs max, prefer Vault, report before building, screenshot-vs-reference after, log to INSPIRATION.md, 15-min time-box). New slash commands `.claude/commands/inspo.md` (`/inspo <what> [board]`) and `.claude/commands/inspo-notes.md` (`/inspo-notes <board>`). Added the two to TASKS.md M2.
- **Gate 1 layer-gap options:** captured `?gap=300/550/800` at 1440×900 via Playwright. **Dhruv chose 550.** (Code default still 160 until the orchestrator writes `LAYERS.gapDefault = 550`.)
- **Orchestrator job saved (not started):** `docs/ORCHESTRATOR.md` holds the full Phase-1 multi-agent job (housekeeping + contracts + spawn Lanes D/A/B/C/F[/G] in worktrees + integrate + Gate 1 packet). CLAUDE.md top now has a "Pending orchestrator job" block. **Trigger phrase = "do it for new york"** — do not start before that. Memory note saved too.
- **Note:** `docs/CITY-BUILD.md` (Dhruv's master brief) was committed into the `d728b38` tooling commit by `git add -A`; it's intact in the repo.
- Commits this session: `6b66a63` fix agenttalk.md · `f4258f0` baseline · `60407cf` step 1 · `d7867a5` step 2 · `d6ed15f` step 3 + mirror fix · `7bc57bf` framing · `225cc1b` ribbons · `24c9cc2` zoom · `d728b38` tooling · `d0ba824` docs · `c56167b` save orchestrator job.

## 2026-11-20: M0 scene live + visual polish started (PAUSED — resuming later)

**What's working at localhost:3000:**
- 3D city canvas fills the full viewport (city IS the page — no scrollable sections below).
- Real MTA subway lines rendered at correct positions with route colors (red 1/2/3, green 4/5/6, blue A/C/E, yellow N/Q/R/W, etc.) — 29 routes, 496 stations from real GTFS feed.
- Amber dashed entrance connectors (Entrances.tsx) link subway layer (L1, y=0) to street layer (L2, y=160) with a single draw call.
- SectionSlabs.tsx — 6 teal borough slabs at About/Projects/Experience/Travel/Interests/Say hi positions; hover lifts; onClick fires onFocus.
- CityHero.tsx now passes all 6 SECTIONS to City so slabs render.
- Two-layer separation: layerGap=160, camera at [900,600,900] looking at [0,80,0], zoom=0.9, near/far ±10000.

**Bugs fixed this session:**
- `<Html>` from drei crashed React 19 concurrent renderer in SectionSlabs — removed, labels will be an HTML overlay instead.
- city.bin pipeline filtered to Manhattan via BoroCode which didn't exist in Socrata API → removed filter.
- Orthographic camera near/far defaulted to 1000 → buildings at distance >1000 clipped → set near=-10000, far=10000 on Canvas and in CameraRig.

**PAUSED — pending changes agreed with Dhruv:**
- **Replace 44,959-building city.bin with 10 specific NYC landmarks** (too much data was making it look noisy and unreadable):
  - One World Trade Center, Empire State Building, Chrysler Building, One Vanderbilt, Central Park Tower, 30 Hudson Yards, 30 Rockefeller Plaza, Flatiron Building, Woolworth Building, The Oculus
  - Landmarks.tsx already created with InstancedMesh fabric blocks (background) + individual BoxGeometry per landmark with correct relative heights and EdgesGeometry outlines.
  - Wire Landmarks.tsx into City.tsx replacing Buildings.tsx.
  - Brooklyn gets ~45 small fabric blocks (Downtown Brooklyn area); Queens gets ~20 (LIC area); Bronx and Staten Island get no buildings (matches user intent).
- Camera still needs fine-tuning after landmark swap (target: midtown focus showing ESB/Chrysler/1Vanderbilt/30Rock/Central Park Tower with WTC cluster visible south).
- Section slab labels: replace removed `<Html>` with a CSS/HTML overlay layer in CityHero.

**Data pipeline (all scripts in scripts/data/):**
- fetch.mjs: Socrata buildings API, borough geojson (gthc-hcne), MTA GTFS zip (rrgtfsfeeds.s3.amazonaws.com)
- build-city.mjs: CTY1 binary format → public/data/city.bin (2.86 MB gzipped, under 3 MB budget) — will be deprecated once Landmarks.tsx is wired
- build-subway.mjs: MTA GTFS → public/data/subway.json (29 routes, 496 stations)
- build-boroughs.mjs: → public/data/boroughs.json (5 boroughs)

## 2026-11-20: M0 scaffold + UI components + preview

**Code (npm run check passes):**
- Scaffolded `packages/city` (`@dhruv/city`): types, binary loader (CTY1 format), City.tsx Canvas, GridPlane, SubwayLines, Buildings, Boroughs, CameraRig scene components.
- Installed `three`, `@react-three/fiber`, `@react-three/drei`, `@types/three` into `apps/web`. Added `@dhruv/city` to `transpilePackages` and Tailwind `@source`.
- Data scripts: `scripts/data/fetch.mjs`, `build-city.mjs`, `build-subway.mjs`, `build-boroughs.mjs`. Run `npm run data` (needs network) to generate `public/data/city.bin`, `subway.json`, `boroughs.json`.
- `apps/web/src/components/hero/CityHero.tsx` — lazy-loads City via next/dynamic, useReducedMotion hook.
- `apps/web/src/components/hero/HeroCopy.tsx` — UNDER CONSTRUCTION badge, name, roles, intro, school line. Server component.
- `apps/web/src/components/Nav.tsx` — MTA-style fixed black nav bar with A/P/E/T/I/S route bullets.
- `apps/web/src/components/LoadingScreen.tsx` — 7-segment SVG countdown clock, RAF-animated, reduced-motion safe.
- `apps/web/src/lib/sections.ts` — canonical section definitions.

**Preview:**
- `docs/reference/preview.html` — full-fidelity 2D canvas preview using the same projection math, borough polygons, subway data, and building generation as `docs/reference/canvas-designs/Groma.dc.html`. Runs at localhost:4748/preview.html.

**Tooling:**
- groma initialized (`groma/`) and running at localhost:4747.
- details.so MCP registered at user scope — active after Claude Code restart.

## 2026-11-20: project extensibility + tooling setup
- Added `category` (agents/ml-research/infra/product/graphics/hackathon) and `date` (YYYY-MM) fields to the `Project` type. Set category on all 8 existing projects; dates are `[PLACEHOLDER]` pending Dhruv filling them in.
- Added "Projects: built to keep growing" section to HERO-NYC.md: each category is a subway branch line through Brooklyn, stations sorted by date, featured projects get teal slabs, 30-project label acceptance test specified.
- Created `/add-project` slash command (`.claude/commands/add-project.md`) and `docs/ADDING-A-PROJECT.md`.
- Added Brooklyn category-lines tasks to TASKS.md M2.
- groma initialized (`groma/`) and `groma web` running at localhost:4747.
- details.so MCP registered at user scope; active from next Claude Code session.

## 2026-11-20: v0.3 direction locked (docs only, no new code yet)
- **Direction:** a layered 3D NYC in the groma.md style. The subway is underground (L1), and Manhattan, FiDi and Downtown Brooklyn rise at street level (L2), connected by amber station entrances. The **boroughs are the navigation**: About (Manhattan), Projects (Brooklyn), Experience (Bronx), Travel (Queens), Interests (Staten Island), Say hi (last stop). Spec: docs/HERO-NYC.md. ADR 0004.
- **About globe:** the 10 cities lived in, in order (Ahmedabad → Toronto → Mumbai → Bangalore → San Jose → Charlotte → Orlando → St. Louis → Austin → Dallas), with flight arcs, a follow camera, zoom, and World/USA/India shortcuts.
- **Hero copy:** UNDER CONSTRUCTION badge · Engineer → Researcher → Curious, casually · "Hey, I'm Dhruv. I work at the intersection of ML research, RL environments and applied AI."
- **Mocks** (2D canvas prototypes) on the design canvas, copied to docs/reference/canvas-designs/: Lines (Vignelli), Metro3D (flat-tilt map, boroughs, globe), Groma (layered NYC).
- **Inspiration:** 12 details.so examples saved (docs/INSPIRATION.md). The content map follows kushagrabharti.com's structure (docs/CONTENT.md).
- **Docs rewritten:** README, PRD, DESIGN, ARCHITECTURE, RULES, TASKS, CLAUDE; new docs/TOOLING.md (groma.md, details MCP, r3f stack, ways to raise the quality), docs/KICKOFF.md, docs/CONTENT.md, docs/INSPIRATION.md.
- **Content:** `places` in site.ts now lists the 10 real cities with coordinates; years are still `[YEARS]`.
- **Next:** TASKS M0. Prove the city with real Manhattan footprints and real subway routes.

## 2026-11-18: v0.2 personal layer
- **Map:** pixel world map from a real land mask, lived/visited/next pins, polaroid cards, counters (cities, countries, miles moved), night city lights, moderated guestbook (Upstash + CLI approval).
- **Living skyline:** follows NYC time and sunset by default, live NYC weather (rain/snow particles), NYC clock and weather chip, click the ESB to cycle its lights, Konami-code plane.
- **San Francisco:** SF skyline preset (555 California, Transamerica, Salesforce Tower, Bay Bridge, fog bank), SF chapter in the life path and on the map, "thank you, san francisco" postcard scene.
- **Personal sections:** GitHub contribution skyline, basketball (trading cards, scouting report, mixtape), on rotation (Spotify boombox, top 5, shelf, NYC guide as subway lines, food passport), beliefs, lessons, hackathon wall, thank-you notes, local clocks, `/now`, `/uses`.
- Verified: typecheck + build pass, rendered light and dark.

## 2026-11-17: v0.1 scaffold
- Explored about 10 design directions on a design canvas (Cloud Index, Editorial, Night City, Metro, Airport, Daylight Terminal, Passport, Window Seat, Route Map, Journal). Picked **Journal** content + **NYC skyline hero** with light/dark.
- Built the **pixel NYC engine**: dithered sky, layered generic city, hand-drawn landmarks (ESB, One WTC, Chrysler, One Vanderbilt, 432 Park, 270 Park lit up, Times Square billboards), East River reflections, FDR traffic, mouse parallax, day↔night crossfade.
- Set up the monorepo: `apps/web` (Next.js 16, React 19, Tailwind v4, TS strict), `@dhruv/skyline`, `@dhruv/ui`.
- Home sections: Hero, Short version, Life path (scroll-drawn line), Work badges, Projects (light feature, dark feature, rest), Contact (copy email).
- Case-study pages for every project via `generateStaticParams`.
- Theme: persisted, no flash, OS default; the skyline follows it.
- Verified: typecheck and production build pass; rendered day, night and mobile.
- Docs: README, PRD, DESIGN, ARCHITECTURE, RULES, TASKS, LEARN, CLAUDE.md, docs/REUSE.md, ADRs.

### Status
| Area | State |
| --- | --- |
| Direction and docs | ✅ locked Nov 20 |
| Content data | ✅ projects and experience · ⏳ see docs/CONTENT.md |
| 3D city (`@dhruv/city`) | ⏳ M0 |
| Globe (`@dhruv/globe`) | ⏳ M2 (working 2D reference in the Metro3D mock) |
| Sections and fly-to | ⏳ M2 |
| Deploy | ⏳ M3 |
| v0.2 pixel skyline | legacy: remove in M3 |
