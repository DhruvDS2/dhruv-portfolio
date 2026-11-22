# PERF-RUN item 5: long tasks BEFORE (Lane P6, Nov 22, 2026)

Build: `next` @d96d264 + P6's audit commits (label glyph preload, phone hero), production (`next start`). The build was archived and re-served for these runs, so "after" logs compare against exactly this.

How it was measured:
- **Long tasks:** `docs/screens/p6/probe.mjs` suite `longtasks` on "/". PerformanceObserver `longtask` from navigation start, 12 s window, CDP `Emulation.setCPUThrottlingRate(4)` (Lighthouse's mobile factor), new-headless Chromium. Runs: real GPU (ANGLE/Metal, M2) and SwiftShader (no GPU flags, as Lighthouse's headless Chrome). 1440×900 and 390×844 @2×.
- **Attribution:** a CPU profile per run (100 µs; `longtasks-*.cpuprofile`, kept out of git), aligned to `performance.now()` with a marker call, then `docs/screens/p6/attribute.mjs`. Under throttling the profiler samples ~1/3.1 of the wall time, so the "≈ throttled ms" column scales each sampled share by the task's duration.
- **Lighthouse:** `docs/screens/p6/lh.mjs` (lighthouse 13.6.0 from @lhci/cli, mobile preset: simulated 4× CPU + slow 4G, headless Playwright Chromium = SwiftShader).

## Lighthouse mobile (simulated)
| Page | Perf | FCP | LCP | TBT | SI | TTI | Long tasks (simulated) |
|---|---|---|---|---|---|---|---|
| / | **67** | 0.9 s | 0.9 s | **5,000 ms** | 4.5 s | 10.8 s | scene vendor chunk 1,492 + 1,331 + 526, React 1,047, document 883 + 180, runtime 97, other 71 |
| /about | **71** | 0.9 s | 0.9 s | **2,600 ms** | 3.1 s | 9.1 s | scene vendor chunk 1,538 + 179 + 97, React 1,014, document 227 + 122, other 111 + 61 |

(Lane FB's lhci run on another machine: 64 / 66 with TBT 10.2 s / 8.3 s. Same shape; Lighthouse's simulation scales with the host.)

## Every long task, "/", 4× CPU (PerformanceObserver)
TBT (Σ over tasks after FCP of duration − 50): **935 ms** desktop / **904 ms** phone on the GPU; **931 / 916 ms** on SwiftShader. The same seven tasks appear in every run:

| # | t (ms) desktop GPU | Duration desktop / phone / SwiftShader desktop (ms) | What it is (attribution) |
|---|---|---|---|
| 1 | 80 | 114 / 72 / 52 | HTML parse, style, layout, first paint of the server HTML (native "(program)" time) |
| 2 | 195 | 163 / 58 / 75 | Style and layout again after the CSS and fonts arrive (native) |
| 3 | 367 | 71 / 67 / 65 | Framework chunks evaluate (Turbopack runtime `registerChunk`) |
| 4 | 444 | 73 / (merged) / 69 | React hydration of the page (`hydrate`) |
| 5 | 641 | 141 / 120 / 126 | **Scene chunk evaluates**: three.js + r3f + drei module init (Turbopack `I`), r3f `configure` creates the WebGL context, troika's SDF generator warm-up (`webgl.isSupported` → `readPixels`) |
| 6 | 896 | **765 / 776 / 786** | **The React commit that mounts the data meshes** (city.bin, subway.json, boroughs.json all arrived): ≈ 300 ms SubwayLines route bundling + ribbon build (`bundle`/lanes, `cellsNear`, JSON.stringify dedupe); ≈ 130 ms landmark footprint matching (`landmarks/sites.ts`: oriented-box and point-in-polygon tests over 43,391 records); ≈ 105 ms Trains paths + station `nearest()`; ≈ 25 ms Buildings attribute arrays (heights, delays, outer mask, p90 sort); ≈ 200 ms in per-building `Object3D.updateMatrix` / `setMatrixAt` (43,391×), City's `computeBounds`/`corePoints` loops, label anchors (`roofAt` 11 × 43k), the project line and React itself |
| 7 | 1,661 | 156 / 141 / 150 | **First frame**: shader compile + link waited on synchronously (`getProgramInfoLog` via three's `checkShaderErrors`), 1.4 MB `bufferData` uploads, `computeBoundingSphere` |

Nothing after t ≈ 1.8 s: no per-frame long tasks in the 12 s window (the render loop stays under 50 ms at 4×). The TBT is all startup.

## What has to go for TBT < ~600 ms (Lighthouse's simulation multiplies every main-thread task > 12.5 ms)
- Task 6 is ~80% of it. Per PERF-RUN: zero per-building JS (vertex-shader placement straight from city.bin's records: removes the 43k matrix loop and the attribute arrays), the landmark matching and label roofs in a worker, subway ribbons + train paths in a worker (now P6's files), and the remaining mounts spread over frames (City.tsx build order, after S1 merges).
- Task 7: compile shaders without blocking (`renderer.compileAsync`, KHR_parallel_shader_compile), per mesh, before it is shown.
- Task 5: defer troika's warm-up and the label glyphs to idle; the rest is three.js's own module init (unavoidable without a smaller bundle).
- Tasks 1–4 are the page itself (~300 ms at 4×, about 0.9 s in Lighthouse's simulation): hydration and style. Out of the scene's scope; noted for the integrator.

Raw: `docs/screens/p6/perf-before/longtasks.json`, `swiftshader/longtasks.json`, `lh-home.json`, `lh-about.json`.
