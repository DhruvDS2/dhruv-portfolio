# Lane C4 (travel choreography) → Lane I

Branch `lane/c4-travel` (from `next` b5bee97, merged `next` e22e459 after the hold; decisions 52 and 56). C4 never merged into `next`. No new npm package, no package.json or lockfile edit, no edit to types.ts. The only constants.ts edit is one tuning value (`TRAVEL.sideCam`, see "Tuning").

## What landed (CITY-FINAL-RUN decisions 3 + 4)
- **Layers at rest.**
  - The street layer (L2) rests on the subway slab (L1). `restGap = 0`, so every street-level position is y = 0: the camera fit, the zoom-out floor, the parallax pivot, `?cam=` and S1's `getLabelRect` all use it.
  - During a trip, L2 lifts by `TRAVEL.liftFrac × layerGap` (275 with the default gap), as one group transform. `TripDriver` writes `position.y` and updates the world matrix, so every L2 child lifts with it in the same frame: buildings, zones, project line, labels, landmarks, and C1's haze if it mounts inside the L2 group.
  - The subway network (SubwayLines), the ambient trains (Trains) and the trip parts are `visible = false` at rest, so they cost 0 draw calls.
  - The entrances are no longer drawn (decision 51). `scene/Entrances.tsx` keeps only `entranceStations` (loaders.ts still reads it) and the dash style.
- **`setTripPose(path, {separate, ride, rejoin})` is real.** Code: `travel/TripLayer.tsx`, `travel/pose.ts`, `travel/camera.ts`, `travel/schedule.ts`. CameraRig applies it.
  - **SEPARATE.**
    - The city lifts, and the network fades in to `TRAVEL.networkOpacity` (an opaque mix toward the slab, theme-aware, so bundles never darken where they overlap).
    - The 1 px slab edges appear on both layers. The edge is Manhattan's coastline (boroughs.json borough 1), with the plane rect as the fallback.
    - Amber dashed shafts (the entrances' 3/3 px dash) run from the slab up to the street layer at the origin and destination.
    - The street layer's plane fill and grid fade to 15%, so the slab shows between the layers.
    - The camera blends from the map (or a parked dive or an interrupted trip) to the side view, using S1's `blendDive`.
  - **RIDE.**
    - The route draws itself on the lower slab in each leg's colour, snapped into its own bundled lane (T2's `geometry.ts`), with grey walk bridges.
    - A lead train light (the trains' look: the colour 40% toward white, hard-edged, no halo) sits at the draw head. It starts on the platform and ends at the buffer.
    - Stops map through T2's `rideCursor` (stationM/lengthM).
    - The camera tracks the train from the side. Its focus runs along a `THREE.CatmullRomCurve3` (centripetal, control points 320 m apart) through the route.
  - **REJOIN + SWOOP.**
    - The city lowers and the lines, edges and shafts fade.
    - The camera follows ONE `THREE.QuadraticBezierCurve3` for the eye, plus a straight line for the target. It goes from the side view at the destination to `TRAVEL.closeCam` over the destination station: map yaw (as a deep link frames it), station at the viewport centre.
    - Zoom log-lerps and the anchor lerps. The selfcheck asserts no steps.
  - **Pose 0/0/0** is inactive: CameraRig applies its map view untouched.
- **Interrupts.**
  - A new path while a trip still shows parks the applied camera, the lift, the network and the lines. The new trip's SEPARATE blends from there.
  - `separate` is the overall weight away from the map. So `separate 1 → 0` at `rejoin 1` pulls a rejoined view back to the map with no split.
- **S1 hand-off.**
  - The dive starts from the close street view (`setDivePose` blends from the current camera). The latch takes the arrival station, which is the close view's focus.
  - `dive.ts` changes:
    - `stepDive` takes a `TripArrival {active, arrived, cam}` instead of `RideFrame`;
    - the dive no longer fades L2, since the street-level close view continues into the band;
    - comments.
  - The band framing still centres the station; see the tests.
- **CityRenderer** (it replaces `LayerRenderer`) does one `gl.render` per frame. It keeps S1's band scissor, the 30 fps demand loop and the off-screen pause. T2's 2-pass L2 crossfade is deleted.
- **Theme.** The slab fills and grids (GridPlane), the slab edges, the route/light, the ribbon fade target and lane gap, and the trains read `themeUniforms.uDay`. The line colours are unchanged. In light mode the light reads darker (40% toward THEME.light.ink) instead of whiter.
- **App (`apps/web/src/lib/travel.ts`).**
  - Segments are now `separate → ride → rejoin`, then S1/S2's `dive → fold`.
  - Page → page: `unfold → separate` (from the parked dive, with the overlay fading) `→ ride → rejoin → dive → fold`.
  - Back: `unfold → undive` (a pull-out to the overview, no split).
  - New rest state `close`: rejoined over the destination.
  - New segment `return`: an interrupted trip going home (separate 1 → 0).
  - The HUD rises with `separate` and sinks during DIVE.
  - Unchanged: the T4 entry points, popstate, deep links (`deepLinkDive`), and reduced motion (0.2 s crossfade, no trip).
- **Removed.**
  - `travel/RideLayer.tsx` (RideDriver, LeadLight, the 2-pass L2 crossfade).
  - T2's descend/ride camera and `blendRideCamera`.
  - `rideSchedule` (replaced by `tripSchedule`).
  - The `uDim` ride dimming in SubwayLines and Trains.
  - The entrance mesh, the train → entrance pulse link and the origin-entrance hold.
  - `/dev/ride` (T2's proof route).
  - `CityApi.setRidePose` stays in the frozen type, as a documented no-op.

## Tuning (TRAVEL values marked "tuning", plus C4's locals)
- `TRAVEL.sideCam`: `{ yawOffsetDeg: 70, pitchDeg: −12, zoomFactor: 2.4 }`. It was −10 / 1.4: at ×1.4 the 275 m gap was ~40 px on desktop and didn't read.
- `yawOffsetDeg` is taken off the map's yaw (`CAMERA.yawDeg`). The map looks up the island, so ±70° looks across it, from whichever shore the route is nearer (`scene/hull.ts` `hullExit`). On a near-tie, the train runs left → right.
- `TRAVEL.closeCam` and `TRAVEL.liftFrac`: unchanged (−30°, ×5; 0.5).
- Local values:
  - `camera.ts SIDE` = train at 50% / 64% of the canvas, 320 m spline spacing, phones ×2.6;
  - `camera.ts CLOSE.phoneZoom` = 1.2;
  - `TripLayer.tsx`: route 1.6× the ribbon core; light 1.35× that, 1.3 trains long, ≥ 26 px; x-ray 0.4 for the route and 0.85 for the light and shafts; street plane fade 85%.

## Design note: the x-ray pass
From any oblique side view, a route deep inside Manhattan sits under the lifted city's buildings (at −12° a ray from the slab clears the 275 m gap within ~1.3 km, then meets the towers). So RouteDraw draws its mesh twice:
- normally, depth-tested;
- once more with `depthFunc: GreaterDepth`, which draws only where a building stands in front, at 40% for the route and 85% for the light and shafts.

The route, train and shafts are never lost. It's 1 extra draw call, and only during a trip.

## Numbers (prod build `next start`, chromium new-headless, M2 GPU via ANGLE/Metal; docs/screens/c4/perf.json, trips.json)
| Trip | Segments (planned s) | Desktop 1440×900 | Phone 390×844 |
|---|---|---|---|
| About → Experience (map → page, the 2) | separate 1.1 · ride 1.90 / 1.33 · rejoin 1.4 · dive 0.95 · fold 1.29 | **6.64 s** | **6.07 s** |
| Interests → Life (page → page, 1 > Q > 6) | unfold 0.65 · separate 1.1 · ride 2.12 / 1.49 · rejoin 1.4 · dive 0.95 · fold 1.29 | **7.51 s** | **6.88 s** |
| page → map (back) | unfold 0.65 · undive 0.85 | 1.5 s | 1.5 s |
| reduced motion | one fade | 0.2 s | 0.2 s |

- The ride runs from `TRAVEL.rideMin` to `rideMax` (1.3–2.6 s) by length, and 0.91–1.82 s on phones. The shortest section trip, About ↔ Projects, is 3.8 s before the dive; the longest, Life ↔ Say hi, is 5.1 s.
- **Draw calls:**
  - At rest (the map): **17**. The old map view was 26: the ribbons, trains and both entrance meshes are gone at rest.
  - During a trip: **17–22**, which is rest + 5. The network accounts for 2 (ribbons and ambient trains). The trip's own parts account for 3: the route, light and shafts (1), their x-ray (1) and the slab edges (1).
  - On a page: the same 17, in the 30 fps band region.
- **fps:**
  - Desktop: 60 at rest and **58–60 during trips**.
  - 390×844 at DPR 2: 60 at rest and **58–60 during trips**.
  - The 30 fps on a page is S1's band-region cap, as designed.
- **Camera hand-off:**
  - At the end of the swoop the station is at the viewport centre: 720,450 on desktop and 195,422 on phones. This is where DIVE starts (`diveFrom: "station"`, the 20 px square).
  - At the end of FOLD it is at the band centre: 720,171 and 195,127.
- 0 console errors on either viewport.

## For C3 (SelectiveBloom): the post-processing hook
`CityRenderer` owns the frame (useFrame priority 1) and is the only thing that renders.
- **Hook:** mount the composer with `enabled={false}` (no render loop of its own). Then:
  ```ts
  import { setCityRender } from "../../travel/TripLayer"   // from scene/landmarks/*
  useEffect(() => { setCityRender(scene, (gl, s, cam, dt) => { sizeSync(); composer.render(dt) }); return () => setCityRender(scene, null) }, [])
  ```
- `CityRenderer` calls it once per frame, inside the band region's scissor while a page is open. So the bloom works at rest, during the split (the crowns ride the lifted L2 group) and under a page's band (30 fps, paused off-screen).
- `gl.info.autoReset` is off and reset once per frame, so `?perf` counts every composer pass.
- A disabled EffectComposer doesn't sync its size: call `composer.setSize(w, h)` when the canvas size changes.

## For C1
Mount the haze inside the L2 group (City.tsx, the `l2Ref` group) so it lifts with the streets. Or keep it at the root if it should stay on the "beyond the edge" plane during the split.

## Changes for Lane I
1. **constants.ts (tuning, already on the branch):** `TRAVEL.sideCam` −12° / ×2.4. Record it in decisions.md.
2. **`RIDE` constants** (`descend`, `l2Opacity`, `otherLines`, `ridePitch`, `maxExtraDrawCalls`) and `RidePose` are now unused (`RIDE.transferPause`, `transferPenaltyStops` and `simplifyM` are still used). Delete or mark them deprecated when convenient. Not blocking.
3. **CityStage.tsx `DEV_MAP_ROUTES = ["/dev/ride"]`:** the route is gone, so drop the entry. Harmless meanwhile.
4. **Files edited outside C4's list (dev-only or QA, needed for the typecheck or the checks):**
   - `apps/web/src/app/dev/dive/{DiveDemo,page}.tsx` (`rideSchedule`/`setRidePose` → `tripSchedule`/`setTripPose`);
   - `docs/screens/s1/dive-check.mjs` (`RideFrame` → `TripFrame`, the L2 checks dropped: 480/480);
   - `scene/hull.ts` (new; Manhattan's hull moved out of CameraRig).
5. **Merge note (City.tsx):** C4 changed the layer block. There's no `l1Ref`/`betweenRef` any more, and the L2 group has no `position` (TripDriver owns it). Other lanes' mount lines go inside the same groups.

## Decisions (GO WIDE defaults)
- **Close view yaw = the map's yaw**, not the side view's. The page band then frames the station the way a deep link does, and BACK (undive) is a pure pull-out with no turn.
- **Ambient trains show during a trip** with the network (45%), and are hidden at rest.
- **Ride duration** is `TRAVEL.rideMin…rideMax` by length including the transfer pauses (≤ 25% of it). Phones apply ×0.7 to the ride only; separate and rejoin are not scaled.
- details.so wasn't used: this lane changes scene choreography, not UI around the city.

## Verification
- `npm run check` (typecheck + `next build`): pass.
- `node packages/city/src/travel/selfcheck.mjs`: **1195/1195**. It covers:
  - the schedule (every section and project pair, desktop and phone);
  - pose 0/0/0 inactive;
  - separate 1 = the side view (pitch, yaw, zoom) on the boarding platform;
  - separate → 0 = the map;
  - a monotone route head;
  - the rejoin starts where the ride ended;
  - **the swoop is continuous** (no zoom, yaw or pitch steps over 100 samples);
  - rejoin 1 = the close view over the destination at the map yaw, station centred;
  - rejoined + separate → 0 = the map;
  - an interrupted trip's lift, network and lines held.
- `node docs/screens/s1/dive-check.mjs`: **480/480**. It was 494 before; the 14 removed checks were L2-fade checks.
- `BASE_URL=http://localhost:3164 npx playwright test tests/travel.spec.ts` on the prod build: **5/5 pass** (1.3 min). The tests cover:
  - nav = keys = zone click: same path, same 6.64 s, segments `separate, ride, rejoin, dive, fold`, the station in the band;
  - back, forward, Esc, footer;
  - page → page: `unfold, separate, ride, rejoin, dive, fold`;
  - interrupt: the new trip separates from the cut state;
  - project: the line to `/projects/faxtract`;
  - deep link;
  - reduced motion: one 0.2 s fade, no trip, no HUD;
  - phone: ride ×0.7 = 1.33 s, total 6.07 s.
- **Strips:** `node docs/screens/c4/strips.mjs --url …` writes `docs/screens/c4/strip-{about-experience,interests-life}-{desktop,phone}.png`, `trips.json` and `perf.json`. The raw frames go to `frames/` (git-ignored).
  - Each strip has 15–17 frames: start, separate ½, split, ride 25/50/75%, arrive, swoop ¼ ½ ¾, close street view, dive ½, dive end, fold ½, the page.
- Lock held twice for looks (19:33–19:38, 19:46–19:49) and once for tests, strips and perf (20:06–20:10), on port 3164.

## PROGRESS.md line
```
- **C4 travel choreography (layer split):** the street layer rests on the subway slab and lifts TRAVEL.liftFrac × the gap only during a trip; the subway network/trains/entrances are hidden at rest (0 calls; map 26 → 17). travelTo = separate (lift, coastline slab edges, amber shafts, network to 45%, camera to a side view across the island from the nearer shore, −12° ×2.4) → ride (the route draws itself in each line's lane with a lead train light, x-rayed through the lifted city; camera tracks the train on a CatmullRom spline; HUD) → rejoin + swoop (one quadratic bezier to the close street view, map yaw, station centred) → S1 dive → S2 fold. About→Experience 6.64 s / 6.07 s phone; Interests→Life 7.51 s / 6.88 s. 17 calls at rest, ≤ 22 during a trip, 58–60 fps desktop + 390×844. T2's RideLayer / 2-pass crossfade / descend camera and /dev/ride removed; setCityRender hook for C3's bloom. travel.spec 5/5, selfcheck 1195, dive-check 480. Strips `docs/screens/c4/`.
```
