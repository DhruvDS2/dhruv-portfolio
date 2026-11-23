# City final run: perf (Lane C2, Nov 22, 2026)

Decision 5 of docs/CITY-FINAL-RUN.md (close-up quality) and the QA gate's perf lines (60 fps desktop during travel, > 45 fps phone, Lighthouse mobile ≥ 85 on `/`, before and after). Decision 55 asked C2 to attribute the drop from 92 to ~71 first.

Every number is from a **production build** (`npm run build -w @dhruv/web`, `next start` on :3152 under the shared lock), Playwright's Chromium, new headless, ANGLE/Metal on an Apple M2, unless marked otherwise. Lighthouse 13.6.0, mobile preset (simulated 4× CPU, slow 4G; its headless Chrome has no GPU flags), runner `docs/screens/p6/lh.mjs`. Long tasks: `docs/screens/p6/probe.mjs longtasks` (CDP 4× CPU, real GPU, CPU-profile attribution, 12 s from navigation). FPS / draw calls / canvas DPR / reduced motion: `docs/screens/c2/probe.mjs` (views, travel, rm).

- **Before** = this branch at `next` @4b7487b (C1 merged, nothing of C2): `docs/screens/c2/perf-before/`, `docs/screens/c2/before/`.
- **After** = this branch with C2 complete: `docs/screens/c2/perf-after/`, `docs/screens/c2/*.json|png`.

## 1. Attribution first (decision 55): the "92 → 71" is mostly run-to-run noise, not a regression on this build

Lighthouse mobile on `/`, BEFORE (the same build three times in a row):

| Run | Perf | TBT | SI | TTI | Long tasks (simulated, Σ) | Biggest task |
|---|---|---|---|---|---|---|
| 1 | 72 | 1,930 ms | 1.9 s | 8.1 s | 14, 3,153 ms | 1,593 ms attributed to the gsap chunk (`17s2sxopx61_b.js`) |
| 2 | 92 | 360 ms | 1.9 s | 6.4 s | 12, 1,312 ms | 293 ms, react-dom chunk |
| 3 | 94 | 290 ms | 1.9 s | 6.3 s | 12, 1,214 ms | 280 ms, react-dom chunk |
| **median** | **92** | 360 ms | | | | |

- FCP/LCP 0.9 s and CLS 0 in every run. The low score is one cold run: its "Script Evaluation" for the three.js/r3f chunk is 2,974 ms against 1,736–1,867 ms in the next two runs (same bytes), and its 1.6 s task is a whole animation frame that Lighthouse pins on the first script with a rAF callback in it (gsap's ticker, T4). Lighthouse's Chrome renders WebGL in software, so one slow frame there is a CPU stall on the main thread. Decision 55's 71/70 baseline (70, 87, 71) and P6's 71/84/90 have the same shape: a ±20-point spread on one build. **On this build (with C1's crop to 29,650 buildings) the median is back at 92.**
- What really blocks the main thread on `/` (4× CPU, real GPU, profile-attributed; TBT 457 ms desktop / 382 ms phone):

| Task (desktop, ms from navigation) | Blocking | What it is | Owner |
|---|---|---|---|
| 1285 + 235 | 185 | the React commit that mounts stage 0's layers; ~50 ms of samples in `zones/data.ts edgeSegments()` (every zone edge's coast test against every coast segment, twice: with and without the coast) | zones (C5) |
| 944 + 193 | 143 | React commit + r3f `Canvas` creation (WebGLRenderer, context, `setSize`) | framework |
| 708 + 126 | 76 | evaluating the scene chunks (three.js, r3f, drei, @dhruv/city) | framework |
| 446 + 74 | 24 | framework chunks (turbopack `registerChunk`) | framework |
| 1137 + 60, 1861 / 1916 / 1973 / 2042 + 50–61 | 10 + 19 | r3f frames; ~11 ms of each later one is **the building → zone assignment in `Buildings.tsx`** (Lane E's window boost): its 4 ms time slice was only checked every 1,024 `zoneAt` calls, ~11 ms at 4× | **C2: fixed** |

  So in C2's files the only main-thread cost was the zone-fill overshoot; it now checks the clock every 128 records against a 2 ms slice (§3). The rest is framework start-up plus the zone layer's edge build (handoff c2-to-i §2.6).

## 2. After: draw calls, fps, DPR (this branch merged with `next` @b907f98: C4's layer split + C5's theme)

`docs/screens/c2/views.json`, `travel.json`, `rm.json` (production build, real GPU). Close-ups are `?cam=` at the close camera's zoom (TRAVEL.closeCam ×5): About = Times Sq (−73.9855, 40.7580), Experience = Wall St (−74.0091, 40.7068). The trip is `/` → `window.__travel.openZone("experience")` (separate → ride → rejoin + swoop → dive → fold).

| View | Desktop 1440×900: draw calls / fps | Phone 390×844 @2×: draw calls / fps | Building draws |
|---|---|---|---|
| Overview, dark | 21 / 60 | 21 / 60 | 1 (the whole mesh) |
| Overview, light | 21 / 60 | 21 / 60 | 1 |
| About (Times Sq) close-up, dark / light | 34 / 60 · 34 / 60 | 34 / 60 · 34 / 60 | 14 of 25 tiles |
| Experience (Wall St) close-up, dark / light | 29 / 59.5 · 29 / 60 | 28 / 60 · 28 / 60 | 9 of 25 tiles |
| Trip About → Experience (median / max calls) | 26 / 41, **59.7 fps**, worst frame 50 ms | 28 / 39, **59.4 fps**, worst frame 83 ms | whole mesh or ≤ 16 tiles |
| At rest before the trip | 21 / 60 | 21 / 60 | |

- **Budget < 50 ✅** everywhere (max 41, mid-trip). C2 adds 2 draw calls at rest (street lights, car lights; 25 → 27 on the pre-merge base with the same probe; C4 reports 17 for `next` with its own counter); zoomed in, the buildings cost the tiles in view, never more than `MAX_TILE_DRAWS` = 16 (more than that in view → the whole mesh, 1 call). Culling at the close-ups: Times Sq draws 14 of 25 tiles, Wall St 9 of 25.
- 0 console errors / page errors in every capture after 0ddb369 (`docs/screens/c2/final-check` was the re-run; before it, three warned once per load about a NaN bounding sphere on the street-light points, fixed by giving them real bounds).
- **FPS ✅** 60 desktop and > 45 phone (59.4) during the trip and at rest.
- **Adaptive DPR ✅** phone canvas: 2 at rest, 1.5 while the camera moves (sampled every 100 ms during the trip: {1.5, 2}), back to 2 after it stops; desktop (1×) stays 1.
- **Reduced motion ✅** two frames 2.5 s apart pixel-identical (0 px) at the overview and the Times Sq close-up: windows frozen, cars hidden, lights static.
- `tests/travel.spec.ts` against this server: **5/5 passed** (`docs/screens/c2/travel-spec.txt`).
- C2 alone (before the merge, `docs/screens/c2/perf-after-c2only/`): 27 calls at the overview, ≤ 35 at the close-ups, trip 29 / 40, 59–60 fps.

## 3. After: long tasks (4× CPU, real GPU)

| `/` | Before (next @4b7487b) | C2 alone | C2 + C4 + C5 (`next` @b907f98 merged) |
|---|---|---|---|
| TBT desktop | 457 ms (9 tasks) | 333 ms (7) | 374 ms (4 after FCP) |
| TBT phone | 382 ms (9) | 307 ms (5) | 365 ms (3) |
| Zone-fill frames (C2's file) | 4–5 × 50–61 ms | none | none |

The remaining tasks after FCP are all start-up: framework chunks (26–65 ms blocking), r3f's Canvas creation (106–118), and the zone layer's commit with `edgeSegments` (177–189; handoff §2.6). The C2 fix: the building → zone assignment (Lane E's window boost) checked its 4 ms slice only every 1,024 `zoneAt` calls (~11 ms at 4×), pushing every frame of its first 2 s over 50 ms; it now checks every 128 records against 2 ms. New C2 work at load stays off the main thread: tiles are built in the loader worker, the building program compiles with `compileAsync`, street/car lights mount at stage 2 and compile async, the far-tile program compiles only after the first zoom-in, and adaptive DPR starts 3 s after the first draw.

## 4. After: Lighthouse mobile on `/`

| Build (all production, `next start`) | Runs (Perf) | Median | TBT median | When |
|---|---|---|---|---|
| **Before**: `next` @4b7487b (C1, no C2) | 72, 92, 94 | **92** | 360 ms | 19:11 |
| **C2 alone** (this branch before merging C4/C5) | 88, 95, 96 | **95** | 250 ms | 20:12 |
| C2 alone, earlier build (tiles 1.2 km, far program at mount) | 73, 92, 87 | 87 | 500 ms | 20:04 |
| **C2 + C4 + C5** (`next` @b907f98 merged) | 75, 91, 83 | **83** | 670 ms | 20:27 |
| A/B, interleaved in one lock session: **C2 + C4 + C5** | 83, 81, 78, 80 | 80.5 | 830 ms | 20:38 |
| A/B, interleaved: **`next` @b907f98 alone** (no C2) | 83, 80, 79, 83 | 81.5 | 750 ms | 20:38 |

Raw: `docs/screens/c2/perf-before/lh*`, `perf-after-c2only/lh*` (+ the earlier build's in the table above from the round log), `perf-after/lh*`, `perf-ab/ab.json` (all eight A/B runs). FCP/LCP 0.9 s and CLS 0 in every run.

**Verdict.**
- **C2 itself costs nothing measurable in Lighthouse:** alone it scored a median of 95 (≥ 85 ✅, up from 92), and in the interleaved A/B on top of C4 + C5 it is within a point of `next` without it (80.5 vs 81.5, inside the ±5 spread of either build).
- **On top of C4 + C5 the page measures 80–83 for BOTH builds right now**, below the 85 target. The A/B was run while macOS's iCloud daemons (cloudd ~95% CPU, fileproviderd ~84%, bird ~43%) were busy, and Lighthouse's simulated throttling scales the observed main-thread time by 4, so absolute scores in that window are low for everyone; the same interleaved method on an idle machine is the next check (Lane I).
- Where the merged page's TBT goes (Lighthouse's own long-task list, every run): the react-dom commit that creates the Canvas and mounts stage 0 (348–516 ms simulated, incl. the zones edge build, §1), three.js's chunk evaluation (197–269 ms), the page's own hydration (`/`, 134–182 ms), then gsap-ticker frames under software WebGL. None is in C2's files; handoff c2-to-i §2.6 has the one concrete fix outside them (zones `edgeSegments`).

