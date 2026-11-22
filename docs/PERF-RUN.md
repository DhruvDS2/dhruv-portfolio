# PERF-RUN.md: part 6 perf priorities (the ~10 s main-thread block)

Saved verbatim from Dhruv's prompt on Nov 22, 2026. Runs under the GO WIDE rules: gates write to `docs/gates/`, merges go to `next`, never `master` until Dhruv approves. Context: lane FB's Lighthouse run on a production build scored mobile Performance 64 (/) and 66 (/about), with TBT ~10 s / ~8 s under 4× CPU throttle while the scene builds (FCP/LCP 0.9 s). `docs/screens/fb/lighthouse.json`.

Part 6 perf priorities for the ~10s main-thread block (target: Lighthouse mobile ≥ 85):
1. Precompute at build time: city.bin should already be GPU-ready typed arrays (instance matrices/attributes), so the load step is a straight upload with no per-building JS math.
2. Move any remaining parsing and geometry building (buildings, subway ribbons, labels) into a Web Worker, with transferable ArrayBuffers back to the main thread.
3. Build progressively: show the poster → draw the land + subway first → stream buildings in chunks (by distance from Times Sq, matching the rise animation) inside requestIdleCallback/scheduler.yield slices of ≤ 50 ms.
4. Defer non-critical work until after the first interaction or idle: trains, window-light setup, iconic models, troika label fonts.
5. Report each long task before and after (Performance panel or a PerformanceObserver 'longtask' log) in docs/gates/.

---

## Orchestrator notes (Nov 22, 2026)
- **Who:** lane P6 (`lane/p6-perf-safety`, already running the part 6 audit) takes this.
- **Split around lane T2** (ride camera, running; owns `City.tsx`, `scene/CameraRig.tsx`, `scene/SubwayLines.tsx`, `scene/subwayStyle.ts`, `scene/Trains.tsx`, `scene/Entrances.tsx`, `components/hero/CityStage.tsx` until it merges):
  - **Now (P6):** item 1 (`scripts/data/build-city.mjs`, `loaders.ts`, `scene/Buildings.tsx`, `scene/shaders/*`, and the city.bin readers `check-orientation.mjs` / `stats.mjs` / `scene/landmarks/sites.ts`); item 2 for buildings and labels (a new `packages/city/src/workers/*`); item 4 for window lights, iconic models and troika fonts; item 5 (the "before" longtask log first); item 3's poster-as-loading-state (`components/fallback/*`, `LoadingScreen.tsx`).
  - **After T2 merges:** item 2 for subway ribbons, item 3's build order in `City.tsx` (land + subway first, buildings streamed by distance from Times Sq), and item 4 for trains.
- **Contract:** a city.bin format change (CTY2 → a GPU-ready layout) is a CITY-BUILD §2.4 contract change, approved here by the orchestrator. `CityData` must keep serving its current readers (stride/borough for landmark matching, check-orientation, stats) or they move in the same change. Manhattan's records must stay bit-identical in meaning (same buildings, same order), and city.bin stays < 3 MB gzip.
- **Poster vs FB's rule:** item 3 shows the poster while the scene loads, so with WebGL on the poster now downloads as the loading state. This supersedes lane FB's "never fetched with WebGL" (Dhruv's newer instruction wins).
