# Lane C2 (city final run: close-up look + perf) → Lane I

Branch `lane/c2-closeup-perf` (from `next` @4b7487b, C1 merged; `next` @b907f98 with C4 + C5 merged in at d3df3aa, one conflict in City.tsx resolved: C4's TripDriver/CityRenderer kept, C2's mount lines added). Decision 5 of docs/CITY-FINAL-RUN.md. Perf report: `docs/gates/perf-city-final.md`. Captures: `docs/screens/c2/`.

**PROGRESS line:** `Nov 22 · C2 close-up look + perf: facade windows at THEME.windowsLit (38% night, 5% day as glass), roofs THEME.roof, THEME day/night tones; 29,114 street lights + 3,586 car lights from NYC Street Centerline inkn-q76z (streets.bin 76 KB gz, 1 draw call each; cars move in the shader by trafdir); view-relative three Fog into THEME.haze; 25 building tiles (1 whole mesh at the overview, ≤ 16 box-culled tiles + a window-less far program zoomed in); drei AdaptiveDpr + PerformanceMonitor (phone 2 → 1.5 while moving); zone-fill long tasks fixed. 21 draw calls at rest, ≤ 41 in a trip, 59–60 fps desktop/390×844; Lighthouse / median 95 alone, 80.5 vs next's 81.5 interleaved on top of C4+C5 (busy machine).`

## 1. What's in the branch
| Piece | Files | Draw calls |
|---|---|---|
| Facade windows: lit share = THEME[theme].windowsLit (dark 0.38, light 0.05) mixed by `themeUniforms.uDay`; clustering re-tuned for ~38% (buildings × 0.55–1.45, 15% of floors mostly dark, mean 1); by day a "lit" pane is dark glass; far fade follows the zoom (`uWinFar`). Same world-space grid, LOD blocks and pixel snapping as part 2; flicker frozen under reduced motion; Lane E's zone boost kept (night only). | `scene/shaders/windows.ts` (+ `FACADE` tuning) | 0 (in the building shader) |
| Buildings: THEME dark/light tones by `uDay`, roofs start at THEME.roof (lighter grey) → topTall with height, three's fog chunks, `FAR_TILE` program | `scene/shaders/buildings.ts` | |
| Tiles: records grouped into 25 tiles of 1.5 km on the street grid (in the loader worker, `scene/tiles.ts`); ONE whole mesh below zoom factor 1.6 or when more than 16 tiles are in view, otherwise one InstancedBufferGeometry mesh per tile in view (box test with three's `Frustum.intersectsBox` + three's own sphere culling on real bounds); tiles beyond the window fade draw with the window-less program (compiled after the first zoom-in). Rise from Times Sq, aHidden, aZone, GPU placement unchanged (same shader, tile-ordered copy of the records; city.bin's own order is untouched for landmarks/labels/zones). | `scene/Buildings.tsx`, `scene/tiles.ts`, `workers/city.worker.ts`, `loaders.ts` (CityDerived.tiles) | overview 1, close-up = visible tiles |
| Street lights: 29,114 poles, 36 m per kerb, kerbs staggered, set back by half the paved width + 1.5 m, none inside a junction; LOD by screen spacing; amber (WINDOWS.amber), 1 CSS px, snapped, no glow; off by day | `scene/StreetLights.tsx` (+ streets.bin loader), `scene/shaders/points.ts` | 1 |
| Car lights: 3,586 cars on 492 straight avenue runs (174.5 km of driving direction), each moving along its run in the vertex shader by time; red tail lights when driving away from the camera, white headlights toward it; grey dots by day; hidden under reduced motion | `scene/CarLights.tsx` | 1 |
| Fog: ONE `THREE.Fog` on the scene, colour THEME[theme].haze (onTheme), near/far follow the view every frame (the camera is orthographic: zoom never changes depth) | `scene/shaders/fog.ts` (`SceneFog`, `fogUniforms()`, chunk names) | 0 |
| Adaptive DPR: drei `<AdaptiveDpr>` + `<PerformanceMonitor>` over r3f's performance store; camera motion → `performance.regress()` (× 0.75 while moving, never under DPR 1), a sustained decline lowers the resting DPR the same way; starts 3 s after the first draw | `scene/AdaptiveResolution.tsx` (new, mine) | 0 |
| Data: `scripts/data/streets.mjs` → `apps/web/public/data/streets.bin` (STR1); fetch source `streets` in fetch.mjs | | |
| City.tsx: 4 imports, `<SceneFog />` + `<AdaptiveResolution />` after the CameraRig, `<StreetLights>` + `<CarLights>` in the street group (`l2Ref`, so they lift with the city in C4's split) at stage ≥ 2. Nothing else; the Canvas `dpr={[1, 2]}` is unchanged (AdaptiveDpr works from it). | | |
| Results | `docs/gates/perf-city-final.md` | 21 at rest, 34 / 29 at the Times Sq / Wall St close-ups, ≤ 41 in a trip |

## 2. Requests
### 2.1 `npm run data` runs streets.mjs (Lane I, package.json)
- **Change:** in the root `data` script, after `node scripts/data/build-boroughs.mjs` (it needs bounds.json): `&& node scripts/data/streets.mjs`. Its raw file comes from fetch.mjs (`streets` is in the default sources now), and `node scripts/data/streets.mjs --check` fails if the committed streets.bin is stale (optional: call it from check-orientation, C1's file).
- **Blocking?** No. streets.bin is committed and rebuilds byte-identically.

### 2.2 Optional contract: `CityProps.data.streets` / constants (Lane I, next contracts pass)
- StreetLights / CarLights derive `/data/streets.bin` from `SCOPE.boundsUrl` (as Haze does for haze.bin). A `data.streets` key would make it explicit.
- Tuning values local to my files that could become constants: `FACADE` (windows.ts), `FOG` (fog.ts), the street-light and car constants at the top of StreetLights.tsx / CarLights.tsx, `TILE_M` (tiles.ts), `TILE_ZOOM` (Buildings.tsx).

### 2.3 Fog reaches three's built-in materials by default (owners: labels P6/C5)
- `scene.fog` applies to every material with `fog: true`. ShaderMaterials default to false, so the zones, boroughs, C4's slabs/edges/routes/shafts, subway, trains and project-line ribbons are untouched. Built-ins default to true: only the troika label text is left (`LandmarkLabels`, `projectLine`, `SectionSlabs`: MeshBasicMaterial bases). Labels near the top of a pitched view fade toward the haze (≤ ~30% at the top edge, more in C4's side view). If the owners want labels crisp everywhere: `fog: false` on those three base materials (one word each).
- To fog a ShaderMaterial (C3's landmark models, C4's slabs if wanted): `fog: true`, `...fogUniforms()` in the uniforms, `#include <fog_pars_vertex>` / `<fog_vertex>` after `vec4 mvPosition = …`, `#include <fog_pars_fragment>` / `<fog_fragment>` after gl_FragColor (constants in `scene/shaders/fog.ts`). C3: without it the landmark models stay crisp while the boxes around them fade; at the overview and close-ups that's ≤ 32% at the top edge.

### 2.4 C3: the landmark models' windows follow the new share
- `modelShader.ts` calls `windowDensity()` / `windowLight()` and spreads `createWindowUniforms()`, so the models now get ~38% lit at night, glass by day and the far fade with no change on C3's side. The new uniforms are all `uWin*` (no clash with a `uDay` of their own).

### 2.5 C1: the haze and the fog
- Haze.tsx has `fog: true` + three's chunks, so the scene fog now applies on top of its own edge fade, in the same colour (THEME[theme].haze, sRGB as three hands fogColor to the canvas). At the default view the field beyond 110th St and across the East River stays visible (the fog is ~32% at the top edge of the screen); in C4's side view (−12°) the far shore fades further, as it should. No change needed in Haze.tsx; if a future view hides the field entirely, raise `FOG.far` (fog.ts) or set `fog: false` on the haze materials.

### 2.6 Zones (C5): the remaining long task on "/" that isn't the framework
- **File:** `packages/city/src/zones/data.ts` `edgeSegments()` (called from `zones/index.tsx` `buildEdges`, in a `useMemo`).
- **What:** the biggest long task on "/" after start-up (235 ms at 4× CPU, 185 ms blocking, desktop and phone) is the React commit that mounts the zone layer; ~50 ms of its samples are `edgeSegments`' coast test: for each of the 755 zone-ring segments, 3 points × a distance to every one of the 628 coast segments (and it runs twice: first with `coast = null`, then again when boroughs.json arrives).
- **Change (either):** (a) build the edges once, when both polys and coast are in (skip the `coast = null` pass), and prefilter coast segments with a coarse grid or bbox; or (b) precompute the edge segments in `scripts/data/zones.mjs` and ship them in zones.json.
- **Blocking?** No. Lighthouse `/` is ≥ 85 without it (perf-city-final.md §2).

## 3. Defaults taken (GO WIDE)
1. **Light captures** use a temporary, never-committed shim (`?theme=light` → `setTheme("light")` in City.tsx), because C5's `CityProps.theme` isn't on `next` yet. Only the scene follows it in those captures (the page chrome stays dark); C3's landmark models stay dark (theirs to theme).
2. **Overview window share:** the full ~38% applies from zoom factor 2.5 (WINDOWS.fullZoom); the default view keeps × WINDOWS.lowZoomDensity (0.5), so the overview reads as a city, not a speckle (decision 5 is about close-ups). Phones: × 0.8 (was × 0.5 of a 4–12% share).
3. **Street lights** are one point per pole at 8 m × verticalScale, 1 CSS px, WINDOWS.amber (the entrance amber); the LOD keeps the share whose spacing on screen is ≥ 5 CSS px (all of them from about zoom 2.5), alpha 0.42 → 0.7 with zoom. Off by day.
4. **Cars:** avenues = post_type AVE + BROADWAY, AVE OF THE AMERICAS, W BROADWAY, BOWERY, AVE A–D, CENTRAL PARK W, FRANKLIN D ROOSEVELT DR, WEST ST, HENRY HUDSON PKWY (rw_type 1/2, trafdir ≠ NV). One car per 150 m of lane, 9–14 m/s (20–31 mph; posted 25 mph). Colour by what the camera sees (tail lights going away, headlights coming), not a fixed "northbound = red". Tail red `#C8343A`, headlights COLORS.ink (never pure white). Grey dots by day. Hidden under reduced motion (no drift on the map).
5. **Fog:** linear `THREE.Fog`, 0 at the focus depth + 0.25 × dTop, 1 at + 2.6 × dTop (dTop = the view depth from the focus to the ground at the top edge): ~32% at the top edge, more behind it. Exp2 was not needed.
6. **Tiles:** 1.5 km on the street grid (25 tiles); the per-tile meshes take over from zoom factor 1.6 and only while ≤ 16 tiles are in view, so the buildings never cost more than 16 draw calls; the far-tile program compiles at the first idle moment after the view first zooms in (a visit that stays at the overview never compiles it).
7. **Adaptive DPR** never goes under DPR 1 (a 1× desktop canvas is never softened) and starts 3 s after the first draw.
8. **Zone fill** (Lane E's window boost) stays on the main thread but in 2 ms slices checked every 128 records (the worker would need zones.json and a three-free zoneAt).
9. **Shared scratchpad:** the lanes' agents share one scratchpad directory; another lane's `round.sh` replaced mine mid-run (no harm done: my round had finished its commands, and the lock was released by my own trap). For Lane I: tell lanes to prefix scratch files with their lane id.

## 4. Verify
- `npm run check` (typecheck + production build): passes on the merged branch.
- Data (offline, data-raw present): `build-city → build-subway → travel → build-boroughs → zones → check-orientation → globe → stats` pass and leave public/data byte-identical; `node scripts/data/streets.mjs --check`: ✓ streets.bin matches a fresh build. `node docs/screens/c2/streets-qa.mjs apps/web/public/data/streets.bin apps/web/public/data/bounds.json out.svg out.png [crop]` draws the poles and runs for a look.
- `BASE_URL=http://localhost:<port> npx playwright test tests/travel.spec.ts`: 5/5 (on the merged build).
- Probe: `node docs/screens/c2/probe.mjs <url> <out> views,travel,tripshots,rm,travelprof --themes dark,light` (draw calls, fps, canvas DPR during a trip, pixel diff under reduced motion). Lighthouse: `node docs/screens/p6/lh.mjs <url> <out> /`.
- Captures (`docs/screens/c2/`): `views-desktop.png` / `views-mobile.png` (overview, Times Sq and Wall St close-ups, dark and light, each labelled with its draw calls and fps; the single PNGs next to them), `trip-desktop.png` / `trip-mobile.png` (C4's split side view and the ride, dark and light), `travel-end-*.png`, `before/` (the same views on `next` @4b7487b).
