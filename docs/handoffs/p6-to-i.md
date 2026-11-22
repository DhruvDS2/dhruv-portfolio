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

## 4. Startup stall (Lanes T2 + C; not blocking)
Production, desktop: one ~210 ms long task + one ~66 ms at t≈0.36–0.64 s, before the first frame (CPU profile `docs/screens/p6/base/profile.json`). It is not the city.bin parse (a Float32Array view + one 43k loop, < 1 ms). It is the React commit that mounts the data meshes, building geometry in `useMemo`, then the first render:

| Where | ms (M2, prod) |
|---|---|
| `SubwayLines` route bundling (`bundle`/lanes, `cellsNear`, JSON.stringify dedupe) | ~57 |
| `Trains` paths + `nearest()` station matching | ~55 |
| `CityBuildings` instance attributes (43k) | ~26 |
| `landmarks/sites.ts` footprint matching (point-in-polygon over city.bin) | ~21 |
| first `gl.render` (incl. ~18 ms synchronous program link via `getProgramInfoLog`) | ~37 |
| r3f `configure` | ~9 |

Cheap options for the owners, in order of payoff: (a) precompute the route bundles / train lanes in `npm run data` (subway.json grows; removes ~110 ms); (b) mount `Trains` and `LandmarkModels` one frame after the ribbons and buildings (splits the task; no visual change since the intro starts with planes and lines); (c) `await gl.compileAsync(scene, camera)` before the first data frame (KHR_parallel_shader_compile; saves the ~18 ms link wait). Not done in part 6: all in T2/C files and not needed for the budgets (60 fps after it).

## 5. "Map paints later after wave 1" was dev-only (Lane I, harness)
Production: first frame with draw calls at ~0.6 s on desktop and mobile, with the data in that same frame; the harness's t=0.5 s capture shows the map on both (`docs/screens/p6-base/grid.png`). merge-wave1's blank frames came from `next dev`. Use `npm run shots -- --prod …` (new, part 6) for any timing claim; perf.json now has `firstDrawMs` and `longestFrameGapMs`.

## 6. Console warning of ours on "/" (Lane S3 / I)
- `The resource …/_next/static/chunks/<hash>.css was preloaded using link preload but not used within a few seconds`: Next's `<Link>` prefetch of the section pages preloads `components/page-shell/shell.css` (one rule, `.ps-grid > *`) on "/". Move that rule into `app/globals.css` (or `@dhruv/ui` styles) and delete the import from `app/(sections)/layout.tsx`.
- `THREE.Clock: This module has been deprecated`: inside @react-three/fiber, not our code; no action.

## 7. Latent network risks (Lane I)
- troika falls back to `cdn.jsdelivr.net` (unicode-font-resolver) for any label glyph JetBrains Mono lacks. Today every label is printable ASCII (and part 6 preloads exactly that set). `/add-project`: keep project names in printable ASCII, or extend `LABEL_GLYPHS` (`scene/labels/preload.ts`) after checking the font covers the new characters.
- `apps/web` `prebuild` (`scripts/fetch-github.mjs`) calls api.github.com when `GITHUB_TOKEN` is set (RULES: builds never hit the network). Unset in every run so far. Decide: move it into `npm run data` and commit the JSON, or drop it.

## 8. PROGRESS line
- **Part 6, perf + safety (Lane P6):** production audit (`docs/gates/part6-1646.md`): 26 draw calls on every route at 1440×900 and 390×844, 60 / 54–60 fps, city.bin 1.12 MB gz, eager JS for "/" 182.5 KB gz with no three.js; 0 external requests, 0 console errors; reduced motion static, off-screen pause, context loss and (after FB) no-WebGL pass. The wave-1 "map paints later" was dev-only (prod first frame 0.6–0.75 s; harness `--prod`). Phone hero 24 px from the top with a fade sized to the copy, labels' phone band measured from it (432 Park's label shows); label glyphs preloaded before the first frame. Decision 13: window lights + iconic buildings verified → zones Lane E can start.
