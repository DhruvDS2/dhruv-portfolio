# PERF-RUN item 5: long tasks AFTER (Lane P6, Nov 22, 2026)

Same method, viewports and machine as `docs/gates/perf-longtasks-before.md` (production build, 4× CPU via CDP, real GPU, profile-attributed; Lighthouse 13.6.0 mobile preset). Build: `lane/p6-perf-safety` @fd59ecd (on `next` @8c6ff79 with T2). Raw: `docs/screens/p6/perf-after/`.

## Lighthouse mobile (simulated 4× CPU, slow 4G)
| Page | Perf before → after | TBT | SI | TTI | FCP / LCP | Long tasks (simulated, Σ) |
|---|---|---|---|---|---|---|
| / | 67 → **89** | 5,000 → **440 ms** | 4.5 → 2.0 s | 10.8 → 5.9 s | 0.9 / 0.9 s | 8 tasks, 5,627 ms → 11 tasks, 1,229 ms (largest 191) |
| /about | 71 → **93** | 2,600 → **320 ms** | 3.1 → 1.7 s | 9.1 → 5.7 s | 0.9 / 0.9 s | 8 tasks, 3,349 ms → 9 tasks, 1,131 ms |

With the poster as the loading state (ce1d518, PERF-RUN item 3), median of 3 runs: **/ 92** (83, 92, 95; TBT 270–660 ms), **/about 92** (87, 92, 93; TBT 320–520 ms); LCP stays 0.9 s, CLS 0. Identical runs vary by ±6 points, so read single runs with care (`lh-home-poster.json`, `lh-about-poster.json` are one run each).

The PRD target (mobile Performance ≥ 85) is met on both pages without the City.tsx steps.

## Every long task, "/", 4× CPU
TBT **935 → 135 ms** desktop, **904 → 168 ms** phone. First frame with the scene: 0.60–0.75 s → **0.41–0.45 s**.

| # | Before (desktop, ms) | After (desktop, ms) | What it is now |
|---|---|---|---|
| 1–3 | 80+114, 195+163, 367+71 | 49+50, 99+64, 169+63 | Page HTML parse, style, layout; framework chunk evaluation (native + Turbopack runtime). Not scene work. |
| 4 | 444+73 | 237+66 | React hydration of the page |
| 5 | 641+141 | 407+108 | Scene chunk evaluation (three.js + r3f + drei module init). The troika SDF warm-up and glyph pass are gone from it (idle now). |
| 6 | **896+765** | **606+111** | The commit that mounts the data meshes. What is left: r3f `configure` (WebGL context), `Boroughs` land rings (`useMemo`), React. Gone from it: ribbon bundling + geometry (worker), train lines (worker), landmark footprint matching + model geometry (worker), label roofs (worker), every per-building array and the 43,391 matrix writes (records bound as is, placed in the vertex shader) |
| 7 | 1,661+156 | 717+50 | First frame: what remains of the synchronous program links (planes, ribbons, entrances, labels). Buildings and the iconic models now compile with `compileAsync` and draw when ready. |

No per-frame long tasks in the 12 s window, before or after.

## What changed (all P6 files, commits 5c… → fd59ecd)
1. **city.bin CTY3** (`scripts/data/build-city.mjs`): records byte-identical to CTY2 (same buildings, same order) plus a 277-byte META trailer (Manhattan p90, grid angles, bounds), computed from the packed Float32 records with the client's formulas. `check-orientation.mjs` recomputes and fails on any bit of difference; `stats.mjs` prints it. 1.12 MB gzip.
2. **Buildings without per-building JS** (`Buildings.tsx`, `shaders/buildings.ts`): the records are bound as two interleaved instanced vec4 attributes and the vertex shader applies T·R_y·S itself. Reduced-motion frames before vs after: 31 of 1.3 M px differ on desktop and 14 on the phone (float rounding at box edges).
3. **Workers** (`workers/city.worker.ts`, `workers/subway.worker.ts`, `workers/parse.ts`): fetch, parse, landmark matching, label roofs, ribbon bundling and train lines off the main thread. Results are transferred and installed into the existing caches, so SubwayLines, Trains, the ride (T2) and the labels read them unchanged. If a worker can't start or fails, the main thread loads the data itself.
4. **Deferred to idle** (item 4): the iconic models (rise on the buildings' clock; the boxes they replace stay until they draw), the label text and troika's glyph pass, and the trains. Buildings and models compile without blocking.

## Still on the table (City.tsx / other lanes; plan in docs/handoffs/p6-to-i.md §9)
- City.tsx build order (after S1): land + subway, then buildings in ≤ 50 ms slices by distance from Times Sq; `compileAsync` for the remaining programs; `city.meta.bounds` for `computeBounds`.
- `Boroughs` ring geometry (~10–30 ms at 4×) could ship pre-triangulated in boroughs.json.
- Tasks 1–5 are page/framework/three.js init: ~370 ms at 4× in all, the floor without a smaller bundle.
