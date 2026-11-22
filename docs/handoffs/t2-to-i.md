# Lane T2 (ride camera) → Lane I (integrator)

Branch `lane/t2-ride-camera` (from `next` @8a6f92e, plus `apps/web/public/data/travel.json` copied from `next` @7116dc3: transfer penalty 3). Never merged by T2.

## What landed
- **`packages/city/src/travel/`** (new):
  - `data.ts`: `loadTravel(url?)` (cached per URL, null on failure), `indexTravel`, `travelRange`, `parseTarget`, `getTravelPath(index, from, to, { subway, projects })`. `"project:<slug>"` = the trip to `projects` + an appended leg along the project line: the same `broadwayPath` + `layoutStations` the line draws, from Union Sq's point on the line to the project's station. Its `routeId` is `"project"` (`PROJECT_LEG_ROUTE`), colour the project-line teal, `stationNames` `["14 St-Union Sq", <project name>]`. Project paths are memoised, so the same trip returns the same object.
  - `schedule.ts`: `rideSchedule(path, { phone, range })` → `{ descend, ride, total, moving, transfers, legs[{t0,t1,r0,r1}], pauses[{from,to,t0,t1,r0,r1}] }`. Also `rideCursor(schedule, ride)` → `(leg | transfer, u, legM)`, `nextStop(...)` for T3's HUD, and `scheduleFor(path)`.
  - `geometry.ts`: one ride polyline per path. Each leg is resampled every 10 m and snapped onto its own route's ribbon centre line and lane (`buildRoutePaths`), so the light rides its coloured lane through the rounded corners. Transfers get straight walk bridges (0–293 m). The heading is unwrapped and smoothed over ±250 m, so U-turns (Experience → Say hi at Chambers) turn instead of snapping.
  - `pose.ts`: `evalRide` (pose → frame) and `blendRideCamera(map, frame)`. Pure maths.
  - `RideLayer.tsx`: `RideDriver` (useFrame −1), `LeadLight`, `LayerRenderer` (useFrame 1, takes over r3f's render).
  - `cityApi.ts`: the ref object. `index.ts` is the pure barrel; `selfcheck.mjs` holds 843 Node checks.
- **Scene edits:**
  - `City.tsx`: `ref` + `useImperativeHandle`, loads travel.json after `settled`, mounts the ride parts, and refs the L1, between (Entrances) and L2 groups.
  - `CameraRig.tsx`: blends the ride after computing its map params. When inactive it applies the identical numbers.
  - `SubwayLines.tsx`: `uDim[32]` multiplies the distance fade (all 1 at rest). The fallback grey is now #7C858C (decision 29).
  - `Trains.tsx`: `createTrainMesh()` is exported and shared with the lead light; it adds `aRank` and `uDim`.
  - `Entrances.tsx`: `entranceHold(scene)` brightens the origin entrance during the drop.
- **App:**
  - `CityStage.tsx`: owns the ref, exports `useCityApi()` / `getCityApi()`, and adds a dev-only `"dev"` stage mode for `/dev/ride`.
  - `CityHero.tsx`: a `cityRef` prop (see #4).
  - `app/dev/ride/*`: the proof route, which 404s in production.
- **QA:** `docs/screens/t2/strips.mjs`, `strip-*.png` (×4), `ride-perf.json`, plus shots `grid.png` / `perf.json`.

## CityApi (what `<City ref>` exposes now)
| method | status |
|---|---|
| `getTravelPath(from, to)` | **real**: travel.json + project leg; null for the same section, an unknown target, data not loaded yet, or an unknown slug |
| `setRidePose(path, {descend, ride})` | **real**: stores the pose and calls `invalidate()`. No tween or timer. Evaluated in the next frame |
| `resetView()`, `flyTo("home")` | real (`city:reset-view`) |
| `flyTo(section)`, `travelTo(target)` | STUB(T4): resolved promise |
| `getLabelRect` → null, `frameBand` → resolved, `setRenderRegion` / `setDivePose` no-op | STUB(S1) |
| `setFocus` | STUB(E/F): the zone focus still comes from the `focus` prop |

## Numbers
- **rideSchedule** (range = the 30 pairs: 2,131.6 m about ↔ projects … 10,769.1 m life ↔ say-hi):
  - Moving time is 1.2–2.4 s on desktop and 0.84–1.68 s on phones. Add 0.15 s per transfer and the 0.5 s descend.
  - Shortest trip: 1.70 s in total on desktop, 1.34 s on phones.
  - Longest trip (3 transfers): 3.35 s on desktop, 2.63 s on phones.
  - About → Experience: 2.25 s / 1.73 s.
  - Interests → Life (1 > Q > 6, 2 transfers): 2.76 s / 2.17 s.
- **Draw calls:**
  - Default map view: **26** on desktop and mobile, 60 fps (`docs/screens/t2/perf.json`, M2 ANGLE/Metal). No change: the extras are invisible or skipped at rest.
  - During a ride the budget is **+2 at most**: the lead light (1) and the L2 crossfade quad (1). Measured 22–27 per frame (ride-perf.json), 60 fps playback on both viewports.

## How the L2 fade works (no edits to other lanes' materials)
- `LayerRenderer` takes over r3f's render (useFrame priority 1). At rest, and while L2 is at 1, it calls exactly `gl.render(scene, camera)`.
- While L2 fades, each frame:
  1. Render L1 alone.
  2. Copy the canvas to a `FramebufferTexture` (`copyTexSubImage2D`, not a draw call).
  3. Draw L2 and the entrances over it, keeping the depth buffer. This matches the one-pass image, because L2 is always in front of L1.
  4. Draw the L1 copy on top at `1 − l2`.
- The result is exactly "L2 at opacity l2" for every L2 material: buildings, planes, labels, project line. `gl.info.autoReset` is off, and the renderer resets it once per frame, so `?perf` still counts every pass.

### For P6 (City.tsx build-order restructure) and anyone adding scene content
- **No buildings uniform or hook is needed.** The L2 fade is the render-pass crossfade above, so T2 never touched `Buildings.tsx`, `scene/shaders/*`, `scene/landmarks/*` or `loaders.ts`. Streamed building chunks fade for free as long as they're mounted inside the L2 group.
- **T2 didn't reorder City.tsx's existing mounts.** It only added `ref={l1Ref}` and `ref={l2Ref}` to the two layer groups, wrapped `<Entrances>` in `<group ref={betweenRef}>` at the same spot, and added three mounts: `<RideDriver>` / `<LayerRenderer>` after `<CameraRig>`, and `<LeadLight>` at the end of the L1 group.
- **Invariant for the restructure:** every drawable must live inside exactly one of the three ref'd groups:
  - L1 (`l1Ref`);
  - between-layers (`betweenRef`, drawn with L2);
  - L2 (`l2Ref`).
  
  A mesh mounted at the scene root would be drawn in both passes during a ride. Non-drawing helpers (lights, CameraRig, probes) can stay anywhere.

## Changes for Lane I

### 1. Export the pure ride module (needed by T3/T4; not blocking T2)
- **File:** `packages/city/package.json` `exports`: add `"./travel": "./src/travel/index.ts"`. Optionally also `export * from "./travel"` in `packages/city/src/index.ts`. The barrel has no three.js.
- **Then:** in `apps/web/src/app/dev/ride/RideDemo.tsx`, replace the relative import `../../../../../../packages/city/src/travel` with `@dhruv/city/travel`.

### 2. `CityProps.data.travel?: string` (not blocking)
- **File:** `packages/city/src/types.ts`.
- **Why:** City currently derives the travel URL as the sibling of `data.subway` (`/data/travel.json`, `travelUrlFor` in City.tsx).

### 3. Optional RIDE constants (not blocking)
- **File:** `constants.ts`.
- **Change:** move T2's local ride framing into `RIDE` if Dhruv wants to tune it:
  - `pose.ts RIDE_VIEW`: `spanM: 2600`, `spanMPhone: 1500`, `lightY: 0.62`.
  - `geometry.ts`: `HEADING_HALF_M: 250`.
  - `RideLayer.tsx`: lead light `LEAD_LENGTH 1.3`, `LEAD_MIN_PX 26`, `LEAD_WIDTH 1.35`.

### 4. Ownership note: `CityHero.tsx` (3 lines)
- CityHero isn't on T2's list, but it's the only path from CityStage to `<City>`. It gained `cityRef?: Ref<CityApi>`, passed as `ref` (React 19 ref-as-prop goes through `next/dynamic`'s `{...props}`).
- `useCityApi()` is a module store (`useSyncExternalStore`), not a context. CityStage is a sibling of `{children}` in the root layout, so a context would mean wrapping `{children}` in layout.tsx.

### 5. PROGRESS.md line (paste under today's heading)
```
- **T2 ride camera:** `packages/city/src/travel/*`: loadTravel/getTravelPath (incl. `project:<slug>` along the project line), rideSchedule (1.2–2.4 s moving by distance, ×0.7 phone, +0.15 s/transfer, +0.5 s descend; About→Experience 2.25 s, Interests→Life 2.76 s), setRidePose (descend through the origin entrance, ride behind a lead train light on the snapped ribbon lane at −18°, smoothed heading, other lines 40%, L2 crossfaded to 0.25 in a 2-pass render), CityApi via ref + `useCityApi()` (S1/T4 stubs), `/dev/ride` scrubber. Default view unchanged (26 calls, 60 fps); ride ≤ +2 calls, 60 fps. Strips: `docs/screens/t2/strip-*.png`.
```

## For T4 (travelTo, the master timeline)
- **Build:**
  ```ts
  const path = api.getTravelPath(current, target)                        // null → no trip (same station)
  const s = rideSchedule(path, { phone: innerWidth < TRANSITION.phoneBreakpointPx, range: (await loadTravel())!.range })
  const pose = { descend: 0, ride: 0 }
  tl.to(pose, { descend: 1, duration: s.descend, ease: <TRANSITION.easeInOut>, onUpdate: () => api.setRidePose(path, pose) })
    .to(pose, { ride: 1, duration: s.ride, ease: "none", onUpdate: () => api.setRidePose(path, pose) })
  ```
- Use **ease "none" for `ride`**. The speed profile (accelerate 25% / brake 25% of each leg, 150 ms stops at transfers) is in the mapping, so a global ease would warp the transfer pauses. Call `rideSchedule` before the first `setRidePose`; the camera then reuses that exact schedule (`scheduleFor`).
- **Reset:** the ride state is sticky. After the dive (or on interrupt), call `setRidePose(path, { descend: 0, ride: 0 })` to return to the map view exactly. Pose 0/0 = the live map view, untouched.
- **Mid-ride retarget:** there's no "from the current position" path yet (paths start at section stations). Suggest: finish the current leg (`rideCursor`), then cut to the new trip, or fall back to the reduced-motion crossfade.
- **Reduced motion:** skip the ride. `setRidePose` still works if called. Trains aren't mounted under reduced motion, but the lead light is.
- **HUD (T3):** `nextStop(schedule, path, ride)` and `rideCursor(...).legM` against `TravelLeg.stationM`. The project leg has `routeId "project"`.

## For S1 (dive)
- The ride ends at `descend 1, ride 1`: camera on L1 at the arrival platform, pitch −18°, L2 at 0.25, other lines at 40%.
- `camera.userData.ride` is the live `RideFrame`; `frame.cam` holds the CamParams (focus, anchor, zoom, pitch, yaw).
- `CameraRig` applies `blendRideCamera(map, frame)`. Add the dive as a second blend after it, from the post-ride params to the dive pose.
- Hook `setRenderRegion` (scissor + 30 fps) into `LayerRenderer`. It already owns the render call.
- L2 opacity during and after the dive is S1's to decide: write `frame.l2` after `RideDriver`, or extend `LayerRenderer`.

## Verification
- `npm run check` (typecheck + `next build`): pass.
- `node packages/city/src/travel/selfcheck.mjs`: 843 checks pass, covering:
  - all 30 pairs, plus project trips and nulls;
  - durations within the range, phone ×0.7, pauses;
  - monotone cursor;
  - pose 0/0 equals the map params bit for bit;
  - descend 1 equals the ride camera;
  - continuity between the descend and the ride.
- Lock-held captures (port 3117, chromium new-headless on the M2 GPU):
  - `node docs/screens/t2/strips.mjs --url http://localhost:3117` → `docs/screens/t2/strip-{about-experience,interests-life}-{desktop,phone}.png` and `ride-perf.json`;
  - `npm run shots -- --task t2 --url http://localhost:3117 --no-preview` → `perf.json`, `grid.png`.
- Ride dimming was checked by pixel sampling:
  - inactive orange line (81, 40, 12), about 40% of its ribbon colour;
  - active 2 line (177, 51, 54), full strength.
- The full frames live in `docs/screens/t2/frames/` (git-ignored; rerun the script).
