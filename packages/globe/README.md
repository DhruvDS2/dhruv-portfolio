# @dhruv/globe

The About globe (docs/GLOBE-RUN.md, docs/GLOBE.md): about 40k pixel-sharp land points from
Natural Earth 110m, a 1 px silhouette line, and the ten lived-in cities as one subway-style line.
React-three-fiber, TS source (Next compiles it via `transpilePackages`).

```tsx
const Globe = dynamic(() => import("@dhruv/globe").then((m) => m.Globe), { ssr: false })

<Globe
  stops={stops}                 // GlobeStop[] = { id, name, lat, lon, now? }, in order
  activeStop={i}                // default: the `now` stop
  drawProgress={p}              // legs drawn, 0 … stops.length − 1 (default: all)
  onStopClick={(i, stop) => …}
  onStopHover={(i) => …}        // index or null
  view={{ lat, lon, zoom }}     // default DEFAULT_VIEW
  framing={{ radius, offsetY }} // radius = fraction of the shorter side; offsetY = crop (down)
  controls={{ anchor, stopZoom, autoRotate, zoomRange, presets }} // G3; `true` = defaults
  intro                         // first view: line draws leg by leg, camera follows, settles on now
  onInteract={() => …}          // a drag or zoom on the canvas started
  ref={handle}                  // GlobeHandle: setView / setFraming / setDrawProgress /
                                //   setActiveStop / getStopScreen / getCanvas / invalidate /
                                //   flyTo / flyToPreset / focusStop / playIntro / stopAutoRotate
/>
```

## Camera + interaction (G3, `src/controls.ts`)

On when `controls` is set (off by default: a static globe, as in G2). Numbers in
`constants.ts` `CONTROLS`; spec and references in docs/GLOBE.md "G3 + G4".
- Drag to rotate (surface under the pointer) with inertia (τ 0.16 s); pinch, Safari gesture
  events or ctrl/⌘ + wheel to zoom, clamped [1, 4.5]. A plain wheel always scrolls the page.
- Idle spin 2°/s that stops for good on the first interaction (or any flight the app starts).
- `flyTo(view)`, `flyToPreset("world" | "usa" | "india")`: 1.1 s, ease [.76,0,.24,1].
  Presets follow the framing: `VIEW_PRESETS` (crop) or `VIEW_PRESETS_WHOLE` (whole disc).
- `focusStop(i)`: the stop lands on `controls.anchor`; the lit part of the line sweeps to it and
  the legs after it stay at 30%. Called before the data is in, it cuts to the stop once it is.
- `intro`: plays once at ≥ 35% in view. Reduced motion: no intro, flights, spin or inertia.
- **Phones:** the canvas sets `touch-action: pan-y`; a one-finger touch turns the globe only if
  its first 8 px are mostly sideways (|dx| > 1.2·|dy|), so a vertical swipe always scrolls the page.

- 6 draw calls: rim, land, journey ribbon, stop dots (+ "now" rings), labels (troika BatchedText:
  a 2 px knockout outline pass + the fill pass). The controls add none.
- `frameloop="demand"`; frames only while the pulse, cursor trail or a label fade runs, and only
  while the canvas is on screen (IntersectionObserver, 160 px margin) and the tab is visible.
- Reduced motion (prop or media query): no pulse, no cursor lift, instant label fades.
- Quality: `auto` uses the 25k-point lattice below 640 CSS px wide; `low` uses the old 1.25° grid
  (`public/data/landmask.json`, 9,627 points), which is also the fallback if globe.bin fails.
- Labels use the self-hosted `/fonts/JetBrainsMono-Medium.ttf` (no CDN font). Never drei `<Html>`.

## Data: `apps/web/public/data/globe.bin`

Written by `scripts/data/globe.mjs` (offline; world-atlas 2.0.2 `land-110m.json` +
topojson-client 3.1.0, and the stops from `apps/web/src/content/site.ts`). Read by
`src/globebin.ts`. Little-endian; every section is 4-byte aligned; readers skip unknown tags.

| Part | Layout |
|---|---|
| header (16 B) | `u8[4]` magic `DPGB` · `u16` version (1) · `u16` sectionCount · `u32` totalBytes · `u32` reserved |
| section | `u8[4]` tag · `u32` payloadBytes · payload · zero padding to a multiple of 4 |
| `LAND` | desktop land: `u32` n (lattice size) · `u32` landCount · `u8` bits[ceil(n/8)]; lattice point i is land when bit (i & 7) of byte (i >> 3) is set |
| `LMOB` | mobile land: same layout, its own n |
| `STOP` | `u32` count · `f32` lat[count] · `f32` lon[count] · `u32` byteLength · UTF-8 slugs joined by `\n` |
| `ARCS` | `u32` legCount · `u32` pointCount[legCount] · `f32` theta[legCount] (rad) · `f32` peakLift[legCount] · `f32` xyz[3·Σ pointCount] |

The lattice is `fibonacci-v1` in `src/geo.mjs` (shared by the script and the browser, so the bits
always index the same points): point i of n is `y = 1 − (2i+1)/n`, `θ = i·π(3−√5)`,
`x = √(1−y²)·sin θ`, `z = √(1−y²)·cos θ`. Axes: +y north, (0°, 0°) on +z, 90°E on +x.
Arcs: great circles lifted by `h(t) = 0.08·θ·sin(πt)`, one sample per 1.5° (12–128 segments).

Current file: 39,825 desktop / 24,840 mobile land points, 32,240 B raw, 15,849 B gzip.
Rebuild: `node scripts/data/globe.mjs` (also part of `npm run data` once Lane I adds it).
