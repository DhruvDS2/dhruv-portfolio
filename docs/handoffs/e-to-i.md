# zones Lane E (zone rendering) → I

Branch `lane/e-zone-rendering` (from `next` @7356196). Files: `packages/city/src/zones/{index.tsx,
state.ts, data.ts, labelAnchor.ts}`, `packages/city/src/scene/SectionSlabs.tsx`. Captures + perf:
`docs/screens/e/`.

**PROGRESS line:** `zones v2 Lane E: zone tints (zones.json, teal 0.18 → 0.30 on hover/focus), dashed
street/park edges, label slabs (route bullet + name + subtitle, over the buildings, collision-placed)
replacing the teal SectionSlabs; 3 draw calls; getLabelRect contract in zones/labelAnchor.ts (lane/e-zone-rendering).`

## Perf and checks
- `npm run shots -- --task e` (ANGLE/Metal, M2): **23 draw calls desktop and 390×844 (was 26 on
  merge-wave1: the six slab boxes are gone, zones add 3), 60 fps both, no console errors**. Reduced
  motion (`docs/screens/e-rm/`): 22 draw calls, 60 fps, slabs and tint at full state immediately.
- Captures in `docs/screens/e/`: default view (t = 0.5/2/5 s), phones, `zoneHover=projects` and
  `zoneHover=say-hi` (hover held by a dev-only param), `gap=0`, `gap=0&zoneDebug` (dev-only: tint 0.6,
  solid edges) at the default view and zoomed on Canal–Chambers, and `topdown-tint-edges.png` (the tint
  exactly as triangulated, top-down, with the drawn edges and the boroughs.json coast: triangle area =
  polygon area for every zone, no overlaps, Central Park and the Canal–Chambers buffer empty).
- `npm run check` passes.
- Dev-only URL params (stripped from production by `process.env.NODE_ENV`): `?zoneHover=<id>` holds a
  zone hovered, `?zoneDebug` shows the zone geometry strongly for footprint checks.

## What renders (3 draw calls)
| Draw | What | Where |
|---|---|---|
| tint mesh | every zone polygon triangulated with a per-vertex zone index (tint `#2E6E5E` at 0.18, 0.30 hovered/focused) **plus** each zone's label-slab face, side band and stem as screen-space quads | `zones/index.tsx`, renderOrder 42.5 |
| edge lineSegments | street + park boundaries, dashed 4/4 CSS px, 1 device px, `#4FD1B5` at 0.25; shared edges once; coast left out (Boroughs draws it) | `zones/index.tsx`, renderOrder −2.4 |
| label batch | bullet letter + name + subtitle, one troika `BatchedText`, depthTest off | `scene/SectionSlabs.tsx`, renderOrder 43 |

- **Label slab:** teal top face (`COLORS.slab`), the route bullet as a disc in the zone's GTFS accent with
  its letter (black on `#F6BC26`, white otherwise, like `bulletInk`), the name in ink 13 px and the
  subtitle in ink 11 px at 0.95 (4.8:1 on the teal; 5.1:1 for the name), a 4 px `COLORS.sideA` side band
  (the slab's thickness) and a 1 px `COLORS.slabHover` stem down to the ZONES anchor at street level.
  Constant CSS px at every zoom, drawn over the buildings (the faces' depth is forced to the near plane,
  the text has depthTest off). Phones: bullet + name only (11 px), 14 px bullet.
- **Hover:** the tint goes 0.18 → 0.30 and the slab face lifts `labelLiftPx` (6) while its side band grows
  under it, eased 0.18 per frame (instant under reduced motion); pointer cursor. Hover state is a ref on
  the scene (`zones/state.ts`), never React state. Touch: no hover, a tap opens. Click (≤ 6 px drag) →
  `onOpen(id)` (unchanged wiring; T4 owns what it does).
- **Pick:** the slab under the pointer (screen boxes), else the zone polygon under the pointer on the
  street plane. Project-line hits (distance 0) still win outside the slabs.
- **Placement:** slabs are placed in nav order (About first) at the first free spot around the anchor
  (above centre/right/left, then below), dropping to bullet + name, then the bullet alone, when two would
  overlap; each keeps its last spot while it fits (no flicker). Off the hero copy like the landmark labels,
  off the desktop nav bar (top 72 px) and off the phone bottom sheet (FRAMING.phoneSheetPx). A slab whose
  anchor leaves the canvas fades out (the zone tint stays clickable).
- **Intro:** tint, edges and slabs fade in after the rise (INTRO.riseMs + labelsMs), like the landmark
  labels; instant under reduced motion.
- Central Park, the Canal–Chambers buffer and the scenery have no tint (they aren't in zones.json).

## 1. City.tsx: pass the keyboard focus to the zones (lane S1 owns City.tsx now)
- **File:** `packages/city/src/City.tsx`
- **Change:** add `focus` to the destructured props of `City` (it is already `CityProps.focus`, and
  CityHero already passes `focus={zoneFocus}` from ZoneKeys), and pass it on:
  ```tsx
  export function City({
    ref,
    data,
    sections,
    focus,          // ← add
    onFocus,
  ```
  ```tsx
  {data.zones && <Zones url={data.zones} verticalScale={vs} reducedMotion={reducedMotion} onOpen={onSectionOpen} focus={focus} />}
  ```
- **Why:** ZoneKeys (Lane F) hands the focused zone to the map "for Lane E to highlight". `ZonesProps.focus`
  is a new OPTIONAL prop (the frozen four are unchanged): the focused zone gets the hover look.
- **Blocking?** No. Without it, keyboard focus just isn't mirrored on the map.

## 2. getLabelRect: the label-slab contract for lane S1 (`travel/dive.ts`)
The slab is a screen-space sign, not a world box: its anchor is the ZONES anchor **at street level**
(world `(x, gap, z)`, no verticalScale), and its rect is a fixed CSS px offset from that point's
projection. Replace `LABEL_SLAB`, `labelSlabCorners` and the body of `slabRect` with:
```ts
import { zoneLabelAnchor, zoneLabelRect } from "../zones/labelAnchor"

const _anchor: [number, number, number] = [0, 0, 0]
/** The zone label slab's rect (canvas CSS px, y down) under params p, or null. Pure (no DOM). Lane E. */
export function slabRect(id: SectionId, p: Readonly<CamParams>, width: number, height: number, gap: number): ScreenRect | null {
  const a = zoneLabelAnchor(id, gap, _anchor)
  if (!a) return null
  projectPoint(p, width, height, a[0], a[1], a[2], _pt)
  return zoneLabelRect(id, _pt.x, _pt.y, width < TRANSITION.phoneBreakpointPx)
}
```
(and drop `labelSlabCorners` / `LABEL_SLAB` from `travel/index.ts`'s exports; `labelRect` is unchanged.)
- `zoneLabelAnchor(id, gap)` → `[x, gap, z]` from ZONES + the shared projection.
- `zoneLabelRect(id, ax, ay, phone)` → the top face + side band (no stem) at rest (no hover lift), in
  the default placement (centred above the anchor, 14 px up; phones 10 px): desktop = the full slab
  (bullet + name + subtitle), phones = bullet + name. It is exactly what the scene draws there (same
  function, same rounding).
- Known difference: when two slabs collide the scene may move one (e.g. below its anchor) or shrink it;
  getLabelRect keeps the designed rect. If S1 needs the live rect in the map pose later, ask Lane E for
  a `liveLabelRect(scene, id)` (the live boxes are on `zoneScene(scene).slots[i].boxes`).

## 3. Window boost on hover: request for lane P6 (`Buildings.tsx`, `shaders/*`)
Lane E did not touch the buildings. Everything P6 needs is ready in `zones/state.ts`:
- `buildingZones(scene, data, count, stride): Uint8Array | null`: ZONES index per building by footprint
  centre (255 = no zone), cached per city data array; null until the zone layer has loaded zones.json.
  `data` = `city.data` (cx, cz are the first two floats of each record in CTY2 and CTY3).
- `zoneLevels(scene): Float32Array(6)`: eased hover/focus level per ZONES index, 0..1, updated in place
  every frame (reduced motion: 0/1 instantly).

Exact change (names to taste):
```ts
// Buildings.tsx
import { buildingZones, zoneLevels } from "../zones/state"
import { ZONE_STYLE } from "../constants"
// material uniforms: uZoneLevel: { value: zoneLevels(scene) }   // same array object every frame
//                    uZoneBoost: { value: ZONE_STYLE.windowBoostHover }
// geometry: geo.setAttribute("aZone", new THREE.InstancedBufferAttribute(new Uint8Array(count).fill(255), 1))
// once, in useFrame, until filled:
if (!zoneFilled.current) {
  const z = buildingZones(scene, city.data, city.count, stride)
  if (z) { (geo.getAttribute("aZone") as THREE.InstancedBufferAttribute).copyArray(z).needsUpdate = true; zoneFilled.current = true }
}
```
```glsl
// vertex
attribute float aZone;                 // ZONES index, 255 = none
uniform float uZoneLevel[6];
flat varying float vZoneLevel;
...
vZoneLevel = aZone < 6.0 ? uZoneLevel[int(aZone)] : 0.0;
// fragment, where the window colour from windowLight() is composed (before mixing it into the face):
uniform float uZoneBoost;
flat varying float vZoneLevel;
win.rgb = min(win.rgb * mix(1.0, uZoneBoost, vZoneLevel), vec3(0.95)); // still below white, no glow
```
The hand-built landmark models (`landmarks/LandmarkModels.tsx`) can do the same with one uniform
`uZoneLevelSelf` = `zoneLevels(scene)[zoneAt(polys, origin)]` per model. No extra draw calls.

## 4. Other labels keep off the zone slabs (optional, lanes P6 + C)
The slab faces draw over the landmark markers/labels and the project line (by design: a zone sign
always wins), so a landmark or project label that lands on a slab is hidden under it. Every frame the
zone layer publishes the visible slab boxes as `camera.userData.zoneLabelBoxes` (CSS px, **y up**,
`[x0, y0, x1, y1][]`, same convention as `landmarkLabelBoxes`). One line each:
- `scene/LandmarkLabels.tsx` (P6): treat every box in `cam.userData.zoneLabelBoxes ?? []` like a placed
  label in the placement loop (`for (const b of zoneBoxes) if (hit(box, b, grow)) clear = false`).
- `projectLine/index.tsx` (C): the same in its label placement (it already reads `landmarkLabelBoxes`).
- **Blocking?** No.

## Decisions taken without Dhruv (GO WIDE, safe defaults)
1. **Edge colour:** ZONE_STYLE.edge has no colour; the edges use the teal marker `#4FD1B5` at 0.25. White
   would read as a borough line; `#2E6E5E` at 0.25 is invisible on `#050607`.
2. **Coast edges dropped:** zone rings follow the true coast (4 m) with every pier; Boroughs already
   draws the coast (50 m). A segment within 60 m of boroughs.json's Manhattan rings at both ends and its
   middle counts as coast (zones/data.ts). The tint itself is NOT clipped to the 50 m coast (≤ 50 m off
   in places; zd-to-i allows it).
3. **Tint blending:** drawn late (over the project line and labels) because the slab faces share its draw
   call, so the ground part is ADDITIVE (premultiplied blend, alpha 0): on the dark street it matches a
   0.18 alpha tint within ±2/255, and it never veils the lines and labels on top.
4. **No hover colour change on the slab face:** `#3B8F79` (DESIGN.md's hover teal) would drop the name to
   3.4:1. Hover = the lift + the brighter tint.
5. **Slab anchor at street level, lift in px:** no verticalScale in the contract (S1's dive.ts doesn't
   have it). E1's "14 m × verticalScale" box is gone.
6. **Phones:** compact slabs (bullet + name), never the subtitle on the map.
7. **Pick ignores buildings:** a pointer over a tower picks the zone of the street point behind it (no
   building raycast at 60 fps). Usually the same zone; differs near a zone edge with tall towers.
8. **`sections` prop:** SectionSlabs reads ZONES for text and anchors (one source with the slab faces and
   getLabelRect); `sections` only selects which zones get text. `onFocus` stays in the props, unused.
9. No new references (details MCP): the look is the groma reference + docs/reference/preview.html's
   section slabs (teal top, mono name + dim subtitle), both already logged.

## Gaps vs docs/reference/groma-reference.png
1. Groma's slabs are 3D boxes lying on their layer (parallelogram tops, two dark side faces, sized to the
   content); ours are screen-aligned signs with a thin bottom band. Legible at every zoom, but flatter.
2. Groma's slabs hang amber dashed connectors down to the lower layer; ours have a short 1 px teal stem to
   street level only.
3. The ground tint is very quiet at the contract's 0.18 (0.30 hovered): at the default view the zones
   read mostly from the slabs; the dashed edges (0.25) show from about 2× zoom.
4. Landmark and project labels that land under a slab are hidden (432 Park under Life, One WTC partly
   under Projects; Empire State, Chrysler and Faxtract on phones) until #4 lands.
5. No window boost on hover yet (#3, lane P6).
6. Slab bullets are 16 px (14 on phones) against the nav's 24 px bullets.
