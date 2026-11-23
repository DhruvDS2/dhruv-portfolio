# Lane P6 (map polish part 6: perf + safety) → Lane I (routes to F, T2, C/ZC, S3)

Report: `docs/gates/part6-1646.md`. Measured on a production build (`npm run build -w @dhruv/web`, `next start`), new-headless Chromium, ANGLE/Metal, Apple M2. P6 owns `scene/LandmarkLabels.tsx`, `scene/labels/*`, `hero/HeroCopy.tsx`, `LoadingScreen.tsx`, the `.sg-hero-*` CSS and harness improvements; everything below is outside those files.

## 1. No-WebGL (RULES 4/11): fixed on `next` by lane FB, verified by P6
- On `next` @8a6f92e, Chromium with `--disable-webgl --disable-webgl2 --disable-3d-apis` showed Next's global error page "This page couldn't load" on every map route (three's "Error creating WebGL context" rethrown by r3f past every boundary; `<CityStage>` is in the root layout). Lane FB's `WebGLGate` (inline WebGL2 probe + error boundary) and `PosterFallback` (55a07db) fix it: on the rebased branch "/" and /about show the hero copy, nav and 31 links, 0 canvases, 0 page errors, at 1440×900 and 390×844 (`docs/screens/p6/nowebgl-*.png`, `nowebgl.json`). No action.

## 2. Project-line labels: same phone keep-out band as the landmark labels (Lane C / ZC, `packages/city/src/projectLine/index.tsx`)
- **Change:** part 6 replaced the phone band "top `FRAMING.mobileCopyFrac` (45%) of the screen" in `LandmarkLabels` with the band the hero copy's fade really covers, measured from the page (`scene/labels/keepout.ts`; the copy marks its fade `data-city-keepout`). The project line still uses 45%, so a project label between ~41% and 45% of the screen hides while a landmark label there shows. Make them the same:
  ```ts
  import { createKeepOutProbe } from "../scene/labels/keepout"
  // inside ProjectLine, next to widthScratch:
  const keepOutProbe = useMemo(createKeepOutProbe, [])
  // in useFrame, step 3 (lines ~307–309):
  const keepOut: Box = mobile
    ? [-Infinity, height - keepOutProbe.topBandPx(state.gl.domElement), Infinity, Infinity]
    : [-Infinity, -Infinity, FRAMING.desktopCopyPx, Infinity]
  ```
- **Blocking?** No (a few px of difference on phones only).

## 3. `FRAMING.mobileCopyFrac` (frozen constant): value unchanged; readers going away (Lane I)
- Part 6 did not change the value. After #2, its only reader is `apps/web/src/app/page.tsx` (`--copy-frac`), and no CSS reads `--copy-frac` any more (the phone fade is the copy's own, `.sg-hero-copy__fade`). Proposal for the next contracts pass: drop `heroVars` from `page.tsx` and mark `FRAMING.mobileCopyFrac` deprecated (or remove it). CameraRig's phone framing never used it.

## 4. Startup stall → PERF-RUN (done in P6's files; see §9–§12 for the rest)
Before: Lighthouse mobile / 67 (TBT 5.0 s), /about 71; after: / 92, /about 92 (median of 3), 4× TBT 935 → 135 ms. Logs: `docs/gates/perf-longtasks-before.md`, `docs/gates/perf-longtasks-after.md`.

## 5. "Map paints later after wave 1" was dev-only (Lane I, harness)
Production: first frame with draw calls at ~0.6 s on desktop and mobile, with the data in that same frame; the harness's t=0.5 s capture shows the map on both (`docs/screens/p6-base/grid.png`). merge-wave1's blank frames came from `next dev`. Use `npm run shots -- --prod …` (new, part 6) for any timing claim; perf.json now has `firstDrawMs` and `longestFrameGapMs`.

## 6. Console warning of ours on "/" (Lane S3 / I)
- `The resource …/_next/static/chunks/<hash>.css was preloaded using link preload but not used within a few seconds`: Next's `<Link>` prefetch of the section pages preloads `components/page-shell/shell.css` (one rule, `.ps-grid > *`) on "/". Move that rule into `app/globals.css` (or `@dhruv/ui` styles) and delete the import from `app/(sections)/layout.tsx`.
- `THREE.Clock: This module has been deprecated`: inside @react-three/fiber, not our code; no action.

## 7. Latent network risks (Lane I)
- troika falls back to `cdn.jsdelivr.net` (unicode-font-resolver) for any label glyph JetBrains Mono lacks. Today every label is printable ASCII (and part 6 preloads exactly that set). `/add-project`: keep project names in printable ASCII, or extend `LABEL_GLYPHS` (`scene/labels/preload.ts`) after checking the font covers the new characters.
- `apps/web` `prebuild` (`scripts/fetch-github.mjs`) calls api.github.com when `GITHUB_TOKEN` is set (RULES: builds never hit the network). Unset in every run so far. Decide: move it into `npm run data` and commit the JSON, or drop it.

## 9. City.tsx after S1 merges (PERF-RUN item 3's build order; Lane I routes to P6 or S1)
What is left on the main thread at mount is small (4× CPU: r3f configure ~35 ms, Boroughs rings ~25 ms, the remaining first-use program links ~50 ms). Buildings no longer need streaming in slices: with no per-building JS there is nothing to slice (one 1.4 MB upload), and the shader's rise already reveals them by distance from Times Square (`aDelay`). The useful City.tsx steps:
1. **Bounds from CTY3** (saves a 43k loop):
   ```ts
   function computeBounds(city: CityData | null, layerGap: number, vs: number, land: PlaneRect | null = null): CityBounds | null {
     if (!city) return null
     if (city.meta) {
       const b = city.meta.bounds, maxY = layerGap + b.maxHM * vs * UNITS_PER_METRE
       return land ? { ...land, maxY } : { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxY }
     }
     /* …the existing loop… */
   }
   ```
2. **No synchronous program links on the first data frame:** in the component that calls `gl.render` (T2's `LayerRenderer`), skip rendering the data layers until one `gl.compileAsync(scene, camera)` has resolved after `settled`:
   ```ts
   const compiled = useRef(false)
   useEffect(() => { if (!settled) return; let live = true
     gl.compileAsync(scene, camera).catch(() => {}).then(() => { if (live) compiled.current = true })
     return () => { live = false } }, [settled, gl, scene, camera])
   // in the render callback: if (!compiled.current) { gl.render(planesOnlyScene, camera); return }
   ```
   (or keep `l1Ref`/`l2Ref` invisible until then and let the planes draw.) Buildings and the iconic models already do this themselves.
3. **Order:** keep `<Boroughs>` / `<SubwayLines>` / `<Entrances>` first and everything else as is: trains, iconic models and label text already wait for idle on their own (they render `null` until then), so no reordering is needed in City.tsx.
4. **Optional:** precompute the Boroughs land triangulation in `npm run data` (boroughs.json), ~25 ms at 4×.

## 10. Contract text (CITY-BUILD §2.4, Lane I): city.bin is CTY3
"`city.bin` = magic `CTY3` (readers also accept `CTY2`), uint32 count, uint8 stride (8), 3 pad, then count × 8 float32 `[cx, cz, w, d, angle, hM, delay, borough]` (unchanged, same order), then a trailer `META` + uint32 length + UTF-8 JSON `{version, manhattanCount, p90M, gridAngleManhattan, gridAngleAll, bounds{minX,maxX,minZ,maxZ,maxHM}}`, computed by build-city.mjs from the packed records and verified bit-for-bit by check-orientation.mjs. The records are the GPU instance buffer: Buildings.tsx binds them directly and places boxes in the vertex shader." `CityData` gained `meta` (CTY3 META, null for CTY2) and optional `derived` (worker results); `loadCity2`/`loadSubway` keep their signatures.

## 11. Lane FB: the poster is now fetched with WebGL on (Dhruv's PERF-RUN item 3)
`components/fallback/poster.module.css` shows the poster on map routes until `html[data-city="drawn"]` (set by @dhruv/city's Buildings on its first drawn frame), then fades it (0.6 s, instant under reduced motion). The no-WebGL and no-JS paths are unchanged. FB's `poster:check` / check.json assertion "the poster is never fetched with WebGL" no longer holds by design; update or drop it. Note: the poster shows the finished scene (labels, project line), and the live scene then rises from flat; a re-shot poster without labels, or a longer crossfade, would smooth that hand-over.

## 12. New files and moved code (for reviewers)
- `packages/city/src/workers/{parse,city.worker,subway.worker}.ts`: Turbopack bundles both workers (`new Worker(new URL(…, import.meta.url), { type: "module" })`; it also copies the raw `.ts` into `static/media`, unused).
- `scene/subwayBundle.ts` = SubwayLines' former "bundling (pure)" block, unchanged except the ribbon cache and `primeSubwayCaches`; SubwayLines re-exports it. `scene/trainLines.ts` = Trains' former line builder, unchanged except `entranceStationsLike` (a copy of Entrances' rule; loaders.ts checks the counts match before adopting the worker's lines).
- `scene/landmarks/state.ts`: shared rise clock + "models shown" flag + `whenIdle`.

## 13. PROGRESS line
- **Part 6, perf + safety (Lane P6):** production audit (`docs/gates/part6-1646.md`): 26 draw calls on every route at 1440×900 and 390×844, 60 / 54–60 fps, city.bin 1.12 MB gz, eager JS for "/" 182.5 KB gz with no three.js; 0 external requests, 0 console errors; reduced motion static, off-screen pause, context loss and (after FB) no-WebGL pass. The wave-1 "map paints later" was dev-only (prod first frame 0.6–0.75 s; harness `--prod`). Phone hero 24 px from the top with a fade sized to the copy, labels' phone band measured from it (432 Park's label shows); label glyphs preloaded before the first frame. Decision 13: window lights + iconic buildings verified → zones Lane E can start. **PERF-RUN:** city.bin CTY3 (records unchanged + META), buildings placed in the vertex shader (no per-building JS), city.bin/subway.json parsing, landmark matching, label roofs, ribbon bundling and train lines in two module workers, models/labels/trains at idle, the poster as the loading state: Lighthouse mobile / 67 → 92, /about 71 → 92 (median of 3), 4× TBT 935 → 135 ms (`docs/gates/perf-longtasks-{before,after}.md`).

## 14. Paused (usage limit, Nov 22 ~17:50)
- **Done, committed (a69f96c; typecheck + production build pass):** City.tsx build order: idle stages (0 land + subway + entrances, 1 buildings, 2 models + project line + labels), bounds from CTY3 META, the poster fading once land + subway draw, and the "you are here" ring following `<html data-travel-at>` to that section's RIDE_STATIONS stop (none under reduced motion; `stations` prop passed in City.tsx). Plus the probe's `zoomfps` suite.
- **Not yet measured (lane E, then p3, held the lock):** the reduced-motion diff vs before, the 4× long-task log, Lighthouse mobile median of 3 (append to docs/gates/perf-longtasks-after.md), `BASE_URL=… npx playwright test tests/travel.spec.ts`, and the zoomed-phone fps experiment (`node docs/screens/p6/probe.mjs <url> <dir> zoomfps`: DPR 2 vs 1 tells whether the 31–40 fps is fill rate).
- **Next session:** run those under the lock first, then lane E's requests (e-to-i.md on `next`): the focus prop on `<Zones>` in City.tsx, the window boost via buildingZones/zoneLevels, and zoneLabelBoxes obstacles in LandmarkLabels.

## 15. Paused for the CITY + TRANSITIONS FINAL RUN (Nov 22 ~18:25): what to carry into perf lane C2
- **a69f96c, staged mounts:** City.tsx idle stages (0 land + subway + entrances, 1 buildings, 2 models + project line + labels), bounds from CTY3 META, poster fading once land + subway draw. Verified on `next` d13a95f + E: `tests/travel.spec.ts` 5/5; reduced-motion frames identical to `next` (0 px desktop, 13 px ±1 dithering on the phone); 22 draw calls; 4× CPU TBT 284/250 ms vs 477/357 ms for `next` alone (`docs/screens/p6/perf-after2/longtasks.json`).
- **a69f96c, "You are here" per station:** one ring per RIDE_STATIONS section (centroid of its GTFS stops), following `<html data-travel-at>`; none under reduced motion.
- **c6384bb, Lane E #1/#3/#4:** focus → `<Zones>`, zone-hover window boost (aZone + `uZoneLevel[6]`; the building → zone assignment is sliced to ≤ 4 ms per frame, since one 43k loop added ~500 ms of TBT), and landmark labels avoid `zoneLabelBoxes`.
- **Probe `zoomfps`** (docs/screens/p6/probe.mjs): phones zoomed into Midtown now run 58–60 fps at DPR 2 and 1 (`perf-after2/zoomfps.json`). The 31–40 fps from the audit doesn't reproduce: it was sampled during the old intro's main-thread work.
- **Not done:** the `.bin` gzip stretch (not started).
- **Open finding:** Lighthouse mobile on this build is noisy and lower than my 92/92: / 71, 84, 90 and /about 70, 72, 85 (`perf-after2/lh-*.json`). The biggest simulated tasks are React commits and gsap (the ride/dive timelines, T4), both merged after my 92/92 run. A same-build Lighthouse of `next` alone has not been run yet; C2 should start with it to attribute the drop.
- **PROGRESS line:** "P6 (paused for the final run): staged mounts + per-station 'you are here' + Lane E's zone hover, focus and label requests verified (travel.spec 5/5, 4× TBT 284/250 ms vs 477/357 on next); Lighthouse after T4/E needs re-attribution."
