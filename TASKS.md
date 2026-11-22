# TASKS

Ordered backlog for the NYC 3D direction (Nov 20, 2026). Work top to bottom. Check items off as you go, and log finished work in PROGRESS.md.

**The first goal is one slice that wows: real 3D Manhattan with the real subway, in the groma look.** Everything else waits until that looks right.

## M0: Prove the city (do this first)
- [x] Add dependencies to `apps/web` / `packages/city`: `three`, `@react-three/fiber`, `@react-three/drei`. Write the reason in the commit message, per RULES.
- [x] Scaffold `packages/city` (`@dhruv/city`) the same way as `@dhruv/ui`: TS source, `transpilePackages`, an `index.ts` export.
- [x] `scripts/data/fetch.mjs`: download into `data-raw/` (gitignored):
  - [x] NYC Open Data **Building Footprints**. Find the current dataset on data.cityofnewyork.us and record its ID and the height/elevation field names in the script header.
  - [x] NYC Open Data **Borough Boundaries**
  - [x] MTA **GTFS static** subway feed: `shapes.txt`, `trips.txt`, `routes.txt`, `stops.txt`
- [x] `build-subway.mjs` → `public/data/subway.json`: routes with official colors, simplified polylines, parent stations
- [x] `build-boroughs.mjs` → `public/data/boroughs.json`
- [x] `build-city.mjs` → `public/data/city.bin`: **Manhattan only**, CTY2 format — one oriented box per building (`cx,cz,w,d,angle,h,delay`), Midtown+FiDi dense / ≥12 m elsewhere. 40,149 buildings, 1.03 MB gzip. Per-instance `aDelay` (distance from Times Square). Heights in metres, `height_roof` validated, `scripts/data/stats.mjs` (CITY-BUILD D1)
- [x] `<City/>` v0:
  - two layers with grids
  - subway ribbons on L1
  - borough outlines on L2
  - merged buildings
  - orthographic isometric camera
  - colors from DESIGN.md
- [x] Screenshot it next to `docs/reference/groma-reference.png` and `docs/reference/canvas-designs/Groma.dc.html`. Show Dhruv. **Stop here until he says it's right.**

## M1: The full hero
- [x] Add Downtown Brooklyn at full detail, plus low-detail boxes for the rest of Brooklyn, Queens and the Bronx (v1 part 5: Downtown Brooklyn + LIC skylines ≥ 20 m, elsewhere ≥ 30 m, CTY2 field 8 = borough; CITY-BUILD D2)
- [x] Station entrances: instanced amber dashed lines connecting L1 and L2
- [x] Landmarks with teal markers and mono labels: Empire State, 270 Park (JPMC), One WTC, 432 Park, Hudson Yards, Times Square (v1 part 5: 6 tier 1 + 5 tier 2, collision-placed, Times Square pulse; CITY-BUILD B4)
- [x] Iconic landmark models replacing their boxes: Empire State, One WTC, Chrysler, One Vanderbilt, 432 Park, 270 Park, Flatiron; one merged mesh, 1 draw call, same shader look + window lights (v1 part 3, CITY-BUILD B5)
- [ ] Section slabs, using the mapping in HERO-NYC.md: hover lift, teal top, mono label and place name
- [x] Subway ribbons: all 29 routes in one mesh, constant screen width, MTA colors, parallel bundling, round joins
- [x] Map zoom/pan (desktop): ctrl/⌘+wheel + trackpad pinch zoom-to-cursor (clamped island..6×), drag-pan, dbl-click 2×, Esc/Reset. Open: touch pinch + `touch-action: pan-y`, eased moves, `CityApi.resetView` (CITY-BUILD A4)
- [x] Default framing = tight core (59th St → FiDi + Downtown Brooklyn): desktop (`7bc57bf`); mobile <768px fits the core to the full width in the bottom 55%; the fit includes the layer gap and the tower tops inside the core (CITY-BUILD A1, Lane A)
- [x] Screenshot harness: `npm run shots -- --task <id>` (1440×900 + 390×844, t = 0.5/2/5s, grid vs preview.html + groma-reference, draw calls/FPS) (CITY-BUILD I1)
- [x] Layer gap decided: 550 (`LAYERS.gapDefault`)
- [~] Intro sequence (DESIGN §5), done with the `uRise` shader uniform and the `aDelay` attribute (rise implemented; skip/replay-once polish pending)
- [x] Trains: train lights in their bundled lanes, one InstancedMesh; stops at major stations, entrance link; none under reduced motion, half on mobile (v1 part 4, CITY-BUILD C5)
- [x] Mouse parallax (ambient drift still pending)
- [ ] `CityHero` client island:
  - lazy-load the scene
  - show `city-poster.webp` as a fallback (no WebGL, Save-Data)
  - pause when off-screen
  - respect reduced motion
- [x] Hero copy overlay (HeroCopy.tsx): the UNDER CONSTRUCTION badge, name, roles and intro (copy is in CONTENT.md) (F1, lane/f-f1)
- [x] Nav signage band with the A P E T I S route bullets (F1, lane/f-f1; hash + active state only, fly-to is E2)
- [ ] Check performance: fewer than 50 draw calls, 60fps on a MacBook Air, city.bin under about 3 MB gzipped

## M2: Sections and fly-to
- [ ] Run `/inspo` before each panel, the loading screen and the project cards
- [ ] Run `/inspo-notes` on all three boards (portfolio inspo, Faxtract, Kindling)
- [ ] `focus` state, synced with the URL hash. Fly-to through drei CameraControls. "Back to the map" button.
- [ ] `SectionPanel`, which renders the same section component as the HTML version below the hero
- [ ] **Projects Brooklyn lines:** generate one subway branch per category from fixed starting points in Downtown Brooklyn (line → category mapping in HERO-NYC.md). Station position = index along the branch, sorted by `project.date`. Never hand-place stations.
- [ ] **30-project acceptance test:** add 30 fake projects across all 6 categories, confirm no labels overlap at rest (nothing hovered), then remove the fakes.
- [ ] Featured projects (max 3–4) get a teal slab in addition to the station dot. The Projects panel mono label reads "Projects · N stations".
- [ ] **About**:
  - short version
  - `<Globe/>` from `@dhruv/globe`, with the 10 cities in order and the World/USA/India/+/− controls
  - one line per city chapter (CONTENT.md)
- [ ] **Projects**: featured cards with demo video, stats and GitHub link, plus the "and the rest" grid. Projects also appear as stations in Brooklyn.
- [ ] **Experience**: cards with category tag, company, title, dates, headline metric, one line and link, plus the "also" list
- [ ] **Travel**: places visited (New York, San Francisco, and more)
- [ ] **Interests**: basketball, hiking, NYC, and more. Short write-ups.
- [ ] **Say hi**:
  - email with a copy button
  - links
  - what I'm looking for
  - "ask your AI about me" prompt links
- [ ] Mobile: a simplified city with tap-to-section. Panels go full-screen.
- [ ] Use the details.so MCP for panel transitions and the loading screen. Start from the saved references in docs/INSPIRATION.md.

## v1 runs (Nov 21–22, GO WIDE; status in docs/gates/)
- [x] Map polish parts 1–5 (subway balance, window lights, iconic buildings, train lights, labels + outer boroughs)
- [x] Staten Island as land + SIR + towers ≥ 30 m (lane SI)
- [ ] Map polish part 6: perf + safety check (lane P6)
- [x] Zones v2: content model (H), zone data (D), project line (C), nav + persistent map + keyboard (F)
- [ ] Zones v2 Lane E: zone rendering (held for part 6, decision 13)
- [x] Section pages: shell (S3), page layer (S2), /about /life /say-hi (PA), /projects /projects/[slug] /experience /interests (PB), phone nav (S5)
- [x] Ride T1: routes (`travel.json`, 30 pairs)
- [ ] Ride T2 camera, T3 HUD, T4 wiring (absorbs S4); then S1 camera dive
- [ ] Globe v2: G1 data + G2 render, then G3 camera + G4 UI
- [ ] No-WebGL fallback, tests + `npm run verify`, SEO, accessibility pass, deploy prep (no deploy)

## M3: Launch
- [ ] Fill every ❓ in docs/CONTENT.md, or make sure placeholders aren't visible on the public build
- [ ] Loading screen: segmented percentage counter (Ford M-Sport Raptor reference)
- [ ] OG image: a still of the city with my name
- [x] Favicon: an A-bullet or a single building (`app/icon.svg`, the About A-bullet; Nov 22)
- [ ] Lighthouse on mobile: Performance ≥ 85, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95
- [ ] Domain, Vercel deploy and Vercel Analytics
- [ ] Delete the legacy v0.2 code (`packages/skyline`, old sections) in one PR

## M4: Reuse across projects
- [ ] Publish `@dhruv/ui`, `@dhruv/city` and `@dhruv/globe` with tsup builds, installable from GitHub
- [ ] Faxtract, Kindling and PhoneGym landing pages using the shared packages (docs/REUSE.md)

## Later / ideas
- Day mode for the city
- Live subway arrivals at Times Square
- ESB lights that follow the real schedule
- "Ask your AI" deep links that pre-fill a summary prompt
