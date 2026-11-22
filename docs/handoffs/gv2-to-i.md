# Lane G v2 → Lane I

From branch `lane/g-v2-g1-g2` (globe v2, G1 data + G2 render; GLOBE-RUN.md). Research and the
measured spec: `docs/GLOBE.md`. Package docs + file format: `packages/globe/README.md`.
Nothing here blocks G3/G4; they can start from this branch.

## 1. `npm run data`: add the globe step
- **File(s):** root `package.json`
- **Change:** insert `node scripts/data/globe.mjs` just before `node scripts/data/stats.mjs`. On
  `next` today that makes the line:
  ```json
  "data": "node scripts/data/fetch.mjs && node scripts/data/build-city.mjs && node scripts/data/build-subway.mjs && node scripts/data/travel.mjs && node scripts/data/build-boroughs.mjs && node scripts/data/zones.mjs --fetch && node scripts/data/check-orientation.mjs && node scripts/data/globe.mjs && node scripts/data/stats.mjs",
  ```
  (On this branch's base, without travel/zones: `… && node scripts/data/check-orientation.mjs && node scripts/data/globe.mjs && node scripts/data/stats.mjs`.)
  Optional alias: `"data:globe": "node scripts/data/globe.mjs"`.
- **Why:** globe.bin is rebuilt with everything else. The step is offline (pinned devDependencies
  world-atlas 2.0.2 + topojson-client 3.1.0, decision 23, plus `content/site.ts`) and takes ~0.2 s.
- **Blocking?** no. `globe.bin` is committed.

## 2. Swap the AboutGlobe stub for the real globe (G4's job; recipe)
- **File(s):** `apps/web/src/components/globe/index.tsx` (not edited by this lane)
- **Change:** keep the `<ol>` as the plain-HTML content (RULES 11) and mount the canvas above it,
  lazily, client-only. The contract `GlobeStop` is already the same shape as `@dhruv/globe`'s:
  ```tsx
  "use client"
  import dynamic from "next/dynamic"
  import type { GlobeStop } from "@dhruv/globe"
  const Globe = dynamic(() => import("@dhruv/globe").then((m) => m.Globe), { ssr: false })

  export function AboutGlobe({ stops, activeId, onActiveChange }: { stops: GlobeStop[]; activeId?: string; onActiveChange?: (id: string) => void }) {
    const active = Math.max(0, stops.findIndex((s) => s.id === activeId))
    return (
      <>
        <div className="relative h-[520px] overflow-hidden max-md:h-[min(100vw,420px)]">
          <Globe
            stops={stops}
            activeStop={activeId ? active : undefined}
            framing={{ radius: 0.62, offsetY: 0.3 }}   // desktop: cropped by the section (Dub); omit on phones
            onStopClick={(_, s) => { onActiveChange?.(s.id); document.getElementById(`chapter-${s.id}`)?.scrollIntoView({ behavior: "smooth" }) }}
          />
        </div>
        {/* the existing <ol> list stays below as the real content */}
      </>
    )
  }
  ```
  The component file must become a client component (or wrap the canvas in one).
- **Why:** /about shows the globe; the list keeps working without WebGL.
- **Blocking?** no.

## 3. Props and hooks left for G3 (camera + interaction) and G4 (UI)
- **Props:** `stops`, `activeStop` (index; default the `now` stop), `drawProgress` (legs drawn,
  0 … 9, fractional ok; default all), `onStopClick(index, stop)`, `onStopHover(index | null)`,
  `view {lat, lon, zoom}`, `framing {radius, offsetY}`, `quality`, `reducedMotion`, `accent`,
  `ariaLabel`.
- **Handle** (`ref`, `GlobeHandle`), for per-frame work with no React re-render:
  `setView`, `getView`, `setFraming`, `setDrawProgress`, `setActiveStop`,
  `getStopScreen(i) → {x, y, visible}` (CSS px; for G4's chapter card anchor),
  `getCanvas()` (G3 attaches drag/pinch/ctrl+wheel there), `invalidate()`.
- **Presets:** `VIEW_PRESETS.world/usa/india` in constants (suggested; G3 owns the numbers).
- **Not done here (by design):** drag/inertia, auto-rotate, zoom clamps, fly-tos, the World/USA
  chips, chapter card, strip, intro choreography. `/dev/globe?intro=1` shows the 0.25 s/leg draw
  through the handle as a smoke test.

## 4. Types for troika (FYI, small cleanup)
- **File(s):** `packages/city/src/scene/labels/troika.d.ts` (Lane B/C's)
- **Change (optional):** move the ambient `declare module "troika-three-text"` to a shared place
  both packages' standalone typechecks see (e.g. `packages/ui/src/troika.d.ts` referenced by
  both tsconfigs). Until then `@dhruv/globe` imports troika untyped behind one `@ts-ignore`
  (`packages/globe/src/troika.ts`) and narrows it to a local interface; declaring the module a
  second time would clash in the app's typecheck.
- **Blocking?** no.

## 5. Doc fixes
- **File(s):** `docs/GLOBE-RUN.md` (G1 line), `docs/CITY-BUILD.md` §3 Lane G
- **Change:** GLOBE-RUN's "site accent" for the line is About's `#F6BC26` (decision 29). G1's script is `scripts/data/globe.mjs` (next to the other data scripts), not
  `scripts/globe.mjs`; land is a 1-bit-per-point mask over a Fibonacci lattice (15.8 KB gzip),
  not a Float32 position bin. `landmask.json` stays as the `quality="low"` / failure fallback.
- **Blocking?** no.

## 6. Screenshots and perf (docs/screens/g-v2/perf.json)
- `docs/screens/g-v2/grid.png`: `/dev/globe` at 1440×900 and 390×844, t = 0.5 / 2 / 5 s.
  **6 draw calls (max 6), 60 fps** on both (Apple M2, ANGLE Metal, harness GPU mode). 0 console errors.
- `docs/screens/g-v2/variants.png`: active stop 3 (legs after Mumbai at 30%), USA view + stop 8,
  Dub-style crop, India view + stop 4, reduced motion (USA), half-drawn line (`progress=4.5`).
  The India / reduced-motion / half-drawn variants report 0 draw calls while sampled: nothing
  animates there (no visible pulse), so on-demand rendering draws no frames. That's the point.
- `docs/screens/g-v2-interact/`: scripted pointer check at the USA view. Hover lift, 120 × 120 px
  around the cursor: 1,298 px change on hover (mean luma 11.06 → 11.52), still 1,086 px at 250 ms
  after the cursor left (11.28), back to identical at 950 ms (the 600 ms ease). Hover over 06 →
  `onStopHover(5)`; click → `onStopClick(5)` (the dev page's active stop became 06 Charlotte).
- Per-frame `app-*.png` are git-ignored by the repo (`.gitignore` line 16); `grid.png` holds them.

## 7. Palette (decision 29, resolved)
- The journey is About's accent in the GTFS palette, `#F6BC26` (was `#FCCC0A`), matching the About
  page's TheLine; the "now" ring + pulse are the GTFS 1 2 3 red `#D82233` (was `#EE352E`). Both in
  `GLOBE_COLORS` (`packages/globe/src/constants.ts`); `accent` stays a prop.

## 8. PROGRESS.md line (add under a "Lane G v2" heading)
- **G1 + G2 v2 (`lane/g-v2-g1-g2`):** `scripts/data/globe.mjs` samples NE 110m land (world-atlas 2.0.2) on a Fibonacci lattice with its own antimeridian/pole-aware point-in-polygon: 39,825 points (24,840 mobile), 99.06% agreement with the 1.25° global-land-mask grid; `globe.bin` 32 KB / 15.8 KB gz also carries the 10 stops and 9 great-circle legs lifted 0.08·θ. `<Globe>` draws it in 6 draw calls at 60 fps (1440×900 and 390×844): pixel-snapped #3A3F47 points (2 px desktop, 1 px phones; lighter near stops; 8° cursor lift easing back over 600 ms), a 1 px #2A2F36 rim, the line as a #F6BC26 screen-space ribbon (draw progress, 30% after the active stop, hidden behind the globe), white-ringed numbered stops with a #D82233 "now" ring + pulse, troika labels (knockout outline) for the active stop and its neighbours; on-demand rendering, paused off-screen; props + `GlobeHandle` for G3/G4; `/dev/globe` (404 in prod). Shots: `docs/screens/g-v2`, `docs/screens/g-v2-interact`.

## 9. docs/INSPIRATION.md rows (new subsection under "Used in the build")
```md
### Globe v2 (Lane G v2, G1 + G2, 2026-11-22)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| Cloudflare "Region: Earth" (details: cloudflare-20cde6) | 3D globe | One instanced dot cloud; facing hysteresis 0.12 in / 0.02 out for markers + labels; IntersectionObserver (160 px) to pause rendering; arcs lifted off the surface | `packages/globe/src/Globe.tsx` (visibility), `labels.ts` (hysteresis), `journey.ts` |
| Heidelberg Materials (heidelbergmaterials-yh1qyp) | 3D, Cursor Interaction | Point-cloud land in a custom vertex shader that displaces along the normal; the cursor lift (kept to 2%, 8°, 600 ms ease back) | `packages/globe/src/materials.ts`, `cursor.ts` |
| Dub (dub-95cc6f) | 3D globe | Globe cropped by its section; projected markers with an occlusion test | `framing` prop (`types.ts`), ribbon ray–sphere test (`journey.ts`) |
| Flabbergast / World (flabbergast-unvlpn) | 3D globe | Square, flat, crisp markers; per-frame back-side hiding | `journey.ts` (stops), `materials.ts` (square points) |
| Seasats (seasats-b51c6c) | 3D globe | Route lines with stop markers on the globe; drag inertia numbers for G3 | `journey.ts`; docs/GLOBE.md (G3 numbers) |
| White Desert (white-desert-ebba29) | Map, Scroll Animations | A single route drawn over a dark grayscale map, base + drawn progress | `drawProgress` / `uProgress` in `journey.ts` |
| Iceberg (icebergdoc-9rmhp1) | 3D, Portfolio | Grayscale markers with one active marker in colour; list ↔ globe sync (for G4) | `activeStop` (`journey.ts` dot size, `labels.ts`) |
| Horizonte Village (horizonte-village-xlynia) | Map, Card Hover | Numbered places in a strip synced with the pins; small uppercase mono labels (for G4) | `labels.ts` numbers; G4 strip |
```
