# agenttalk.md — City Rebuild Agent Briefing

This file is the canonical task brief for rebuilding the NYC 3D city hero. An agent should read this file at the start of a session and execute steps in order. Do not skip a step. Do not proceed past a step until the screenshot passes. Update PROGRESS.md and TASKS.md as you go.

## Corrections applied (override everything below, the docs, and memory)

1. **Camera tilt** is measured from straight down in the mock (`_proj` tilt 0 = top-down). tilt=56° means the camera looks 34° below horizontal, so use `Euler(-34°·DEG, yaw, 0, 'YXZ')`, NOT -56°. Yaw -32°; verify the sign against preview.html's street grid and flip if mirrored.
2. **Colors:** `#3A3F47` = vec3(0.227, 0.247, 0.278); `#4A505A` = vec3(0.290, 0.314, 0.353); `#22262B` = vec3(0.133, 0.149, 0.169); `#1A1D21` = vec3(0.102, 0.114, 0.129). Compute normals in world space INCLUDING the instanceMatrix rotation.
3. **Rise:** translate the unit box geometry up by +0.5 so its base sits at y=0, and position instances at y=0 (not h/2). Scaling local y by `eased` then grows buildings up from the ground.
4. **Filter in metres:** drop buildings under 12 m that are outside Midtown (≈34th–59th St) and FiDi (south of Chambers St); keep everything inside those areas. Report the final count.
5. **No hardcoded extents:** plane size, grid size and auto-fit bounds come from the actual data bounds computed at load, not 2000 or fixed x/z ranges. Recompute zoom on resize.
6. **Pause:** delete the `setAnimationLoop` snippet. Use only IntersectionObserver → Canvas `frameloop` "never" off-screen, "always" on-screen.
7. **Slabs stay teal** (`#2E6E5E`, hover `#3B8F79`). Section accent colors appear only in the label bullet and the panel, never on the slab.
8. **Font:** drei `<Text>` (troika) needs `.ttf` or `.woff`, not `.woff2`. Self-host JetBrains Mono `.ttf` in `apps/web/public/fonts/`.
9. **Real data only:** never return to procedural or fabric blocks. The earlier "real buildings are too noisy" decision is reversed. Noise gets fixed with shading, rotation and the filter.
10. **Gates:** stop for approval after step 3 and after step 5. Between those, keep going, but screenshot and commit every step. If a step makes it look worse than before, revert it and say so.

---

## Context: what the codebase looks like right now

Repo: `/Users/dhruvsharma/Desktop/dhruv-portfolio` — npm workspaces monorepo (Next.js 16, React 19, Tailwind 4, TS strict).

**Key paths:**
- `packages/city/src/City.tsx` — the r3f Canvas root; imports Landmarks, Boroughs, SubwayLines, Entrances, SectionSlabs, CameraRig, GridPlane
- `packages/city/src/scene/Landmarks.tsx` — currently has TWO things in it: (a) `buildFabric()` procedural PRNG blocks (~252 InstancedMesh instances), (b) 10 hand-placed `LANDMARKS` with hard-computed x/z values. BOTH should be deleted and replaced per step 1.
- `packages/city/src/scene/Buildings.tsx` — dead code (not imported anywhere); can be deleted
- `packages/city/src/loaders.ts` — has `loadCity()` which parses the CTY1 binary; this can be deleted once the new format is in
- `packages/city/src/types.ts` — has `CityBin` / `HeightBin` types that go away; keep `SubwayRoute`, `Station`, `SubwayData`, `BoroughData`, `SectionDef`, `CityProps`
- `apps/web/src/components/hero/CityHero.tsx` — lazy-loads City via next/dynamic ssr:false, passes subway+boroughs paths, 6 SECTIONS, reducedMotion
- `apps/web/src/components/hero/HeroCopy.tsx` — exists but is NOT rendered on the homepage
- `apps/web/src/components/Nav.tsx` — exists but wiring to homepage needs confirming
- `scripts/data/build-city.mjs` — produces CTY1 binary (44,959-building flat box extrusion); rewrite in step 1
- `scripts/data/fetch.mjs` — downloads buildings.geojson, boroughs.geojson, gtfs.zip. Keep as-is.
- `scripts/data/build-subway.mjs` — produces subway.json (29 routes, 496 stations). Keep as-is.
- `scripts/data/build-boroughs.mjs` — produces boroughs.json. Keep as-is.
- `apps/web/public/data/city.bin` — 11 MB uncompressed CTY1 binary; replace in step 1
- `apps/web/public/data/subway.json` — 428 KB; keep
- `apps/web/public/data/boroughs.json` — 109 KB; keep
- `docs/reference/groma-reference.png` — the target look. Compare every screenshot against this.
- `docs/reference/preview.html` — 2D canvas prototype of the same scene, served at localhost:4748/preview.html (or open as file://). Compare every screenshot against this too.

**npm run check must pass before every commit.** Run it. Fix errors before committing.

**Projection constants (must stay consistent across all scripts and all tsx files):**
```
LON0 = -73.9855
LAT0 = 40.758
K = 111320
cosLat = Math.cos(LAT0 * Math.PI / 180)   // ≈ 0.75684
x = (lon − LON0) × cosLat × K
z = (lat − LAT0) × K
```

---

## Step 0 — Safety: git init + .gitignore + baseline commit

1. Check if `.git` exists. If not, run `git init`.
2. Verify `.gitignore` includes at minimum: `node_modules/`, `.next/`, `data-raw/`, `.env*.local`.
3. Stage everything and commit as: `"baseline before city rebuild"`.

---

## Step 1 — Real buildings, one draw call

### 1a. Delete dead/procedural code
- In `packages/city/src/scene/Landmarks.tsx`: delete `buildFabric()`, the `zones` array, and the `InstancedMesh` that renders fabric blocks. Delete the `LANDMARKS` array and its hardcoded x/z values.
- Keep landmarks only as a data list of `{ id, name, lat, lon }` — project them in code at render time using the shared projection constants, never hand-computed. The list items are: One World Trade Center (40.7127°N 74.0134°W), Empire State Building (40.7484°N 73.9967°W), Chrysler Building (40.7516°N 73.9755°W), One Vanderbilt (40.7527°N 73.9786°W), Central Park Tower (40.7660°N 73.9808°W), 30 Hudson Yards (40.7536°N 74.0019°W), 30 Rockefeller Plaza (40.7587°N 73.9787°W), Flatiron Building (40.7411°N 73.9897°W), Woolworth Building (40.7128°N 74.0085°W), The Oculus (40.7114°N 74.0133°W). Heights in metres: 541, 443, 319, 427, 472, 387, 260, 87, 241, 50.
- Delete `packages/city/src/scene/Buildings.tsx` entirely.
- Delete the `loadCity` function from `packages/city/src/loaders.ts`. Delete `CityBin` and `HeightBin` from `packages/city/src/types.ts`. Remove any import of `loadCity` or `Buildings` from City.tsx.

### 1b. Rewrite build-city.mjs
New output format: one record per building, as a compact Float32/Int16 binary (new magic: `CTY2`).

Fields per building:
- `cx` (Float32): projected x centre
- `cz` (Float32): projected z centre
- `w` (Float32): oriented width (longest edge of footprint)
- `d` (Float32): oriented depth (perpendicular edge)
- `angle` (Float32): rotation angle in radians (direction of longest edge)
- `h` (Float32): height in scene units (hFt × 0.3048 × HEIGHT_SCALE where HEIGHT_SCALE=0.5)
- `delay` (Float32): 0–1 distance from Times Square (lon=-73.9855, lat=40.758), normalized to max distance across all buildings

Computing `angle`, `w`, `d` from the polygon footprint:
- Iterate polygon edges; find the longest edge; use `Math.atan2(dy, dx)` as the rotation angle.
- Project all vertices onto that axis and its perpendicular to get w and d.

Binary layout (CTY2 header):
```
magic:        4 bytes  "CTY2"
count:        uint32   number of buildings
per_record:   uint8    7 (number of Float32 fields)
padding:      3 bytes  0x00
data:         count × 7 × 4 bytes, all Float32 little-endian
```

Filter buildings (in METRES, per correction 4): drop buildings under 12 m that are OUTSIDE Midtown (≈34th–59th St) and FiDi (south of Chambers St); keep everything inside those two areas regardless of height. Use lat bands for the areas: Midtown ≈ 40.748–40.768°N, FiDi ≈ south of 40.715°N. Report the final building count at the end.

Print raw MB and estimated gzip size (use zlib in Node to measure) at the end. Target: raw under 2 MB, gzip under 1.5 MB.

Also update `npm run data` in package.json (root) if the script chain needs updating.

### 1c. New loader
In `packages/city/src/loaders.ts`, add `loadCity2(url)` that returns an array of buildings:
```ts
interface BuildingRecord { cx: number; cz: number; w: number; d: number; angle: number; h: number; delay: number }
```

### 1d. InstancedMesh renderer
Create (or rewrite) `packages/city/src/scene/Buildings.tsx` as a new component `<CityBuildings data={BuildingRecord[]} />` that:
- Uses one `<instancedMesh>` with a `<boxGeometry args={[1,1,1]}/>` **translated up by +0.5** (`geometry.translate(0, 0.5, 0)`) so the box base sits at local y=0 (per correction 3 — this is what lets the rise animation grow buildings up from the ground).
- Sets each instance matrix: `position.set(cx, 0, cz)` (NOT h/2), `scale.set(w, h, d)`, `rotation.y = angle`.
- Attaches a custom instanced attribute `aDelay` (Float32BufferAttribute, normalized: false).
- Uses a `MeshLambertMaterial` for now (the custom shader comes in step 2).
- One draw call total for all buildings.
- Wire it into City.tsx: load city2.bin via `loadCity2`, pass to CityBuildings. Remove the Landmarks.tsx fabric render from City.tsx, keeping only the landmark data list.

### 1e. Screenshot check
Before committing, start the dev server (`make dev` or `npm run dev -w @dhruv/web`), open chrome-in-chrome at `localhost:3000`, resize to 1440×900. Also open `docs/reference/preview.html` in another tab. Take a screenshot of each. The city should show real Manhattan block shapes following the street grid. Compare silhouette, block density, and street-grid angle. Fix until it looks directionally correct. Then commit: `"step 1: real buildings one draw call"`.

---

## Step 2 — Match the mock's look (most important)

### 2a. Custom shader material
Replace `meshLambertMaterial` on the building InstancedMesh with a custom `ShaderMaterial` (or `onBeforeCompile` on `MeshLambertMaterial`) that colors faces by their world normal, with NO lighting noise — flat output:

```glsl
// fragment pseudocode
vec3 color;
float ny = abs(vNormal.y);  // 1.0 on top faces, 0.0 on sides
if (ny > 0.5) {
  // top face: interpolate between base and bright by height
  color = mix(vec3(0.227, 0.247, 0.278), vec3(0.290, 0.314, 0.353), clamp(aHeight / 300.0, 0.0, 1.0));
  // #3A3F47 → #4A505A
} else {
  // side faces: use dot with sun direction to pick between two values
  float side = dot(normalize(vNormal.xz), vec2(0.707, 0.707));
  color = mix(vec3(0.102, 0.114, 0.129), vec3(0.133, 0.149, 0.169), clamp(side * 0.5 + 0.5, 0.0, 1.0));
  // #1A1D21 (dark side) → #22262B (lit side)
}
gl_FragColor = vec4(color, 1.0);
```

Pass building height as a per-instance attribute `aHeight` (Float32, same as the h field). The vNormal must be transformed to world space in the vertex shader **including the per-instance `instanceMatrix` rotation** (per correction 2) — `mat3(instanceMatrix) * normal`, not just the modelMatrix — otherwise rotated buildings get the wrong face colors.

Target colors:
- Top faces: `#3A3F47` (short) → `#4A505A` (tall)
- Lit side: `#22262B`
- Dark side: `#1A1D21`
- Edge lines: white opacity ~8%

### 2b. Rise intro
In the same shader, add a `uniform float uRise` (0 → 1, 0 = all buildings underground, 1 = full height). In the vertex shader, multiply y-displacement by `uRise`, starting from Times Square using `aDelay`:
```glsl
float progress = clamp((uRise - aDelay * 0.6) / 0.4, 0.0, 1.0);
float eased = 1.0 - pow(1.0 - progress, 3.0); // ease-out cubic
// scale the y component: position y *= eased
```
Animate `uRise` 0→1 over 1.8s using `useFrame` + a ref, playing once on mount (not replay on re-render). Skip entirely if `reducedMotion=true`.

### 2c. Layer planes and grids
Plane and grid size come from the **actual data bounds computed at load** (per correction 5), padded ~10–15%, NOT a fixed 2000. Compute `{ minX, maxX, minZ, maxZ }` from the building records once loaded and size both planes to span that box.
L2 ground plane: `rgba(12,14,16,0.42)` fill, grid lines at alpha ~0.035.
L1 ground plane: same size, grid lines at alpha ~0.045.
Borough outlines: filled at ~4.5% white, dashed outlines at ~22% white.
NJ area (approximate: x < -3000): slightly dimmer, no buildings.

### 2d. Screenshot check
Take screenshots at localhost:3000 and compare directly against `groma-reference.png` and `preview.html`. The key things to match:
- 3 distinct face values on every block visible
- Tall buildings (ESB, WTC, Chrysler) are clearly taller
- Street grid angle matches (~29° from the z axis in screen space)
- Overall palette: very dark background, grey blocks, no color except subway lines
Iterate until the palette matches. Then commit: `"step 2: shader look matches mock"`.

---

## Step 3 — Camera = mock

### 3a. Camera setup
Orthographic camera. **Critical (correction 1):** the mock's `tilt=56°` is measured FROM STRAIGHT DOWN (in `_proj`, tilt 0 = top-down). In three.js that is 34° below horizontal, so the X-rotation is **-34°, NOT -56°**.
- Yaw: -32° (rotate around world Y). Verify the sign by matching the street-grid direction against preview.html; flip it if the grid is mirrored.
- Tilt (X rotation): -34° (56° down from top-down = 34° below horizontal).

Set up in CameraRig.tsx via three.js Euler:
```ts
const DEG = Math.PI / 180
const euler = new THREE.Euler(-34 * DEG, -32 * DEG, 0, 'YXZ')
camera.quaternion.setFromEuler(euler)
```
Then position the camera along that direction vector at distance ~3000.

### 3b. Auto-fit zoom
On mount **and on every window resize** (per correction 5), compute the bounding box of all Manhattan buildings **from the actual loaded data bounds** (including the layer gap in y), NOT hardcoded x/z ranges. Project the box's 8 corners into NDC with the camera's view matrix. Scale `ortho.zoom` so the full extent fits inside the viewport with **~10% margin**. Verify the fit at 1440×900, 1280×720 and 390×844. Apply an x-offset so the city sits right of center (to leave room for HeroCopy on the left): shift the camera target ~600 units to the right (+x) of Times Square.

### 3c. Mouse parallax
Listen to `mousemove` on the canvas. Ease the camera angle: yaw ±14°, tilt ±6°, with a lerp factor of ~0.05 per frame. Use refs, not React state. Disable entirely when `reducedMotion=true`.

### 3d. Screenshot check
Compare the angle of the street grid, the vertical compression of buildings, and the city position relative to screen. The mock shows Manhattan tilted so the grid runs approximately from lower-left to upper-right, with a clear isometric-but-steep perspective. Iterate until the camera angle matches. Then commit: `"step 3: camera matches mock"`.

---

## Step 4 — Subway ribbons (one mesh)

The current implementation renders one `lineSegments` per route (29 draw calls). WebGL lines are always 1px.

### 4a. Ribbon geometry
Build a single `BufferGeometry` with flat quads for all subway routes. For each route's shape:
- For each segment (p0 → p1): compute the perpendicular in XZ, extrude ±halfWidth (target: 2.5–3px screen width — use a fixed scene-unit width of ~12 units, adjust by zoom).
- Add two triangles per segment quad.
- Vertex color = route color (vec3 from routes.txt hex).

One `THREE.Mesh` with `vertexColors: true` and a simple unlit material = 1 draw call for all 29 routes.

### 4b. Entrances
Keep as a single merged `lineSegments` with amber `lineDashedMaterial`. No change needed.

### 4c. Commit
Commit: `"step 4: subway ribbons one mesh"`.

---

## Step 5 — Labels without drei Html

`<Html>` from drei crashes React 19 concurrent renderer. Do not use it.

### Option A: drei `<Text>` (preferred)
`@react-three/drei` exports `<Text>` which uses troika-three-text (SDF, works in r3f). It renders in the scene, no DOM, no crash.
```tsx
import { Text } from "@react-three/drei"
<Text
  position={[x, h + 15, z]}
  fontSize={18}
  color="#ffffff"
  anchorX="center"
  anchorY="bottom"
  font="/fonts/JetBrainsMono-Regular.ttf"
>
  About
</Text>
```
**Correction 8:** troika (drei `<Text>`) needs `.ttf` or `.woff`, **NOT `.woff2`**. Self-host JetBrains Mono `.ttf` in `apps/web/public/fonts/JetBrainsMono-Regular.ttf`.

### Option B: HTML overlay (fallback if Text has issues)
In CityHero.tsx, add an absolutely-positioned `<div>` overlay. Each frame, project the slab position via:
```ts
const v = new THREE.Vector3(x, BASE_Y, z)
v.project(camera)
// then: left = (v.x + 1) / 2 * width, top = (-v.y + 1) / 2 * height
```
Use a ref + requestAnimationFrame, never React state. Update CSS `transform: translate()` on the DOM nodes.

### What needs labels
- Section slabs: `"{label}\n{borough}"` — e.g., "About\nManhattan". **Correction 7:** the slab mesh itself stays teal (`#2E6E5E`, hover `#3B8F79`). The section accent color appears ONLY in the label's bullet and the panel — never on the slab.
- Landmarks: small teal marker cube (10×10×10, color #2E6E5E) + name in small type

### Commit
Commit: `"step 5: labels without drei Html"`.

---

## Step 6 — Page: HeroCopy + Nav + fade

### 6a. Homepage wiring
In `apps/web/src/app/page.tsx` (or wherever the homepage renders), confirm that `<CityHero />` fills the viewport. Add `<HeroCopy />` and `<Nav />` over the canvas (position: absolute, z-index above canvas).

### 6b. Left fade
Add a `<div>` absolutely positioned left-0 top-0 h-full, width ~40vw, with a CSS gradient:
```css
background: linear-gradient(to right, #050607 20%, transparent 100%);
pointer-events: none;
```
This masks the city behind the hero copy.

### 6c. Commit
Commit: `"step 6: HeroCopy Nav and left fade on homepage"`.

---

## Step 7 — Requirements: reduced motion, pause, poster fallback, perf overlay

### 7a. Reduced motion actually works
In `CameraRig.tsx`: when `reducedMotion` is true, skip the mouse parallax listener and the ambient drift.
In the rise intro shader: when `reducedMotion` is true, set `uRise = 1.0` immediately on mount, no animation.
Check: toggle OS reduced motion → no intro plays, no drift.

### 7b. Pause when off-screen
Per correction 6: **do not use `gl.setAnimationLoop`.** Use only an `IntersectionObserver` on the container div that drives the Canvas `frameloop` prop: set it to `"never"` when off-screen and `"always"` when visible (store the visibility in a ref/state that the Canvas reads). Call `invalidate()` from `useThree` when switching back to visible so a frame renders immediately.

### 7c. Poster fallback
When WebGL is not available (check via `document.createElement('canvas').getContext('webgl2')`), skip rendering City entirely and show `<img src="/city-poster.webp" />`. Generate the poster by screenshotting the canvas at 1440×900 and saving to `apps/web/public/city-poster.webp`. Add a TODO comment if generating the poster must be done manually.

### 7d. `?perf` overlay
In CityHero.tsx: if `window.location.search.includes('perf')`, render a `<Stats />` from `@react-three/drei` (draw calls, FPS, memory). Report the draw call count and FPS in a comment at the top of City.tsx after this is confirmed.

### 7e. Commit
Commit: `"step 7: reduced motion pause poster fallback perf overlay"`.

---

## Screenshot discipline

At steps 1, 2, and 3, take a side-by-side screenshot:
- Left: localhost:3000 at 1440×900 (the live scene)
- Right: docs/reference/groma-reference.png (or preview.html)

Use claude-in-chrome to:
1. Open localhost:3000 in a tab, resize window to 1440×900
2. Take a screenshot and save it
3. Open `docs/reference/preview.html` in another tab
4. Take a screenshot and save it
5. Post both to the user and list what still differs from the reference

Do not say "it looks right" without screenshots.

**Approval gates (correction 10):** STOP for Dhruv's approval after **step 3** and after **step 5**. Between those gates, keep going without waiting — but still take a screenshot and commit at every step. If any step makes the scene look worse than the previous step, revert that step and tell Dhruv.

---

## Constraints (from RULES.md and CLAUDE.md)

- Never invent numbers: all lat/lon values must come from a verifiable source (Wikipedia, official city data).
- No Texas A&M. No puns. No glow or bloom.
- Color only means something: MTA route colors, section accents, amber entrances, teal slabs, everything else is grayscale.
- Performance budget: fewer than 50 draw calls, 60fps on a MacBook Air, city.bin under ~3 MB gzipped.
- Builds never hit the network: `npm run data` runs at build time, results committed.
- `npm run check` must pass before you say you're done with any step.
- Keep all r3f per-frame work in `useFrame` with refs, never React state.
- Keep HeroCopy server-rendered; lazy-load only the City canvas.
- After every step: tick items in TASKS.md and add one line to PROGRESS.md.

---

## Open questions / things to watch for

- `city.bin` currently 11 MB uncompressed (the PROGRESS.md claim of 2.86 MB gzipped is from an earlier, filtered run). The new CTY2 format targeting <1.5 MB gzip should fix this.
- `Buildings.tsx` (the old CTY1 renderer) is dead code — delete it cleanly.
- Zoom `0.15` in CameraRig is very zoomed out — it is replaced by the auto-fit zoom in step 3; do not keep the hardcoded value.
- The `data.city` prop exists in `CityProps` but is never passed from `CityHero.tsx`. Wire it up in step 1 (pass `"/data/city2.bin"`).
