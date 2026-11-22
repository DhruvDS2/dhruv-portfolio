# Lane S1 (station dive, camera) → Lane I

Branch `lane/s1-dive-camera` (from `next` @8c6ff79). Never merged by S1.

## What landed
- **`packages/city/src/travel/dive.ts`** (new): pure maths and state (no three.js, no React, no time of its own).
  - `setDivePose(id, {dive, band})`: stores the pose and calls `invalidate()`. CameraRig evaluates it in the next frame (`stepDive`).
  - `frameBand(id, rect)`: records the band rect and resolves.
  - `setRenderRegion(rect | null)`: records the band (plus the scrollY and canvas size at that moment).
  - `getLabelRect(id)`: the label slab in the MAP pose.
  - Two extras that aren't in the frozen `CityApi` yet (see #1): `getStationRect(id)` and `setDiveStation(target)`.
  - App helpers: `deepLinkDive(api, target, {band?, region?})`, `defaultBandRect()`, `hasDiveExtras(api)`.
- **`travel/cityApi.ts`:** the four S1 stubs are now real, and the two extras are added. Nothing else changed.
- **`scene/CameraRig.tsx`:** the dive is a second blend after T2's ride blend. S5's phone framing and T2's ride are untouched. CameraRig also publishes the map pose (for `getLabelRect`) and the applied camera every frame.
- **`City.tsx`:** creates the dive state and passes it to CameraRig and LayerRenderer. It also handles the region loop:
  - a region is set: `frameloop="demand"`, and a `RegionClock` invalidates at 30 fps (`DIVE_REGION_FPS`);
  - the band is scrolled off-screen: `"never"` (paused);
  - no region: `"always"`, as before.
  - No mounts were reordered (P6).
- **`travel/RideLayer.tsx` `LayerRenderer` (T2's file; ownership note #3):**
  - With a region, every pass is scissored to the band.
  - The L1 copy of T2's 2-pass L2 crossfade copies only the band's box. Its texel origin is passed as `uOrigin`.
  - While the band is off-screen, nothing is drawn.
  - While a dive is active, its `l2` replaces the ride's.
- **`travel/index.ts`:** one more export block (the helpers above), so the app gets them from `@dhruv/city/travel`.
- **App:** `apps/web/src/app/dev/dive/*` (404 in production). It has its own live `<City>`, because `CityStage`'s dev-route list is T4's file.
  - It runs ONE paused gsap timeline that you can scrub: T2's ride (`rideSchedule` + `setRidePose`) nested in S2's `buildStationTimeline(["ride","dive","fold"])` with the real `StationLayer`.
  - It also has Back (unfold → undive), Deep link and Map.
- **QA:** see "Verification" below.
  - `docs/screens/s1/dive-check.mjs` (494 Node checks, including `projectPoint` against three's `Vector3.project`).
  - `docs/screens/s1/strips.mjs` → `strip-about-experience-{desktop,phone}.png` and `dive-perf.json`.

## How the dive works (for T4 and S2)
- **Pose 0/0** returns the camera it was given, untouched. That is the map view, or the ride camera if a ride is active.
- **DIVE** blends from the current camera into the dive pose (`dive` 0 → 1):
  - **Zoom:** `TRANSITION.diveZoom` × the ride's zoom (framing width / `RIDE_VIEW.spanM`). After a ride that is exactly a 3× dolly.
  - **Pitch:** eases to `TRANSITION.divePitch` (−60°).
  - **Focus:** glides in screen space onto the station on L1. The station ends at the viewport centre (S2: band 0 = viewport centre).
  - **Yaw:** kept, so it is a dolly, not a turn.
  - **L2:** fades to `RIDE.l2Opacity`, so the band shows the station under the ghosted street.
- **FOLD** (`band` 0 → 1): the station moves to the centre of the `frameBand` rect. With no rect, it uses the default band (`bandVh` / `bandVhPhone`).
- **Latch:** when the dive starts it locks the station point and the yaw.
  - After a ride, the station point is the ride's arrival platform, so project trips dive into the project's station.
  - Otherwise it is the section's GTFS stop from `RIDE_STATIONS`, falling back to the ZONES anchor until the data loads.
  - At `dive 1` the camera depends only on the latch, never on the live base camera.
- **Undive:** the same setter run backwards. It ends exactly on the base camera of that moment.

## For T4 (travelTo)
1. **Reset the ride whenever the camera is fully dived.** Call `setRidePose(path, {0,0})` at FOLD start or at UNFOLD start; it is invisible then. Never reset while `0 < dive < 1`, because the base would jump under a partial dive. After the reset, UNDIVE returns to the map.
2. **Page → page needs no undive.** A ride that starts while `dive = 1` parks the dived pose, and the descend starts from it. Don't call `setDivePose(old, {0,0})` before the ride: that cuts to the map.
3. **DIVE after a ride:** pass `fromRect: () => api.getStationRect(id)`. That is the arrival platform on screen (a 20 px square). The slab's map-pose rect is usually off-screen in the ride camera. Keep S2's default (`getLabelRect`, map pose) for UNDIVE.
4. **Project trips with no ride arrival** (reduced motion, deep link): call `setDiveStation("project:<slug>")` before the dive so the band centres the project's station. `deepLinkDive` does this.
5. **Deep link:** `deepLinkDive(api, target, { band })`, or S2's `deepLink: true`, which gives the same camera. Either can be called before the data loads.
6. **Reduced motion:** `setDivePose` still works. The end pose is a cut, and S2's crossfade path already sets it.
7. **`setRenderRegion`:** pass the band at scroll 0 in viewport px (S2's `currentBand()`). The renderer follows the page scroll and pauses on its own. A resize scales the rect with the canvas.

## Changes for Lane I
### 1. Freeze the two extras into `CityApi`
- **File(s):** `packages/city/src/types.ts`
- **Change:**
  ```ts
  /** The station the dive dollies into, on screen in the CURRENT camera: a TRANSITION.phoneDiveRadiusPx square
   *  (viewport px). After a ride, the arrival platform. DIVE after a ride grows from here. */
  getStationRect(id: SectionId): ScreenRect | null
  /** Dive into a project's station ("project:<slug>") instead of the section's own; null = the section's. Sticky. */
  setDiveStation(target: TravelTarget | null): void
  ```
  Then `CityDiveExtras` / `hasDiveExtras` in dive.ts can go.
- **Why:**
  - The DIVE origin after a ride: S2's builder falls back to `getLabelRect`, which is the map pose, often off-screen.
  - A project page needs its own station without a ride (reduced motion, deep links).
- **Blocking?** No. `<City>`'s ref object already has both; `hasDiveExtras(api)` detects them.

### 2. Document `getLabelRect` as always the MAP pose
- **File(s):** `types.ts` (doc comment)
- **Change:** "Always the MAP pose: the map params before any ride or dive (the UNDIVE target)."
- **Why:** That's what the brief and S2 #2 ask for, and it's what's implemented (it's also the map pose during a ride).
- **Blocking?** No.

### 3. Ownership: files edited outside S1's list
- `travel/RideLayer.tsx` `LayerRenderer` (T2's file, merged).
  - The brief says to do the region "in the existing LayerRenderer", and it lives here, not in City.tsx.
  - Changes: an optional `dive` prop, the scissor, the band-box copy (`uOrigin`) and the dive's `l2`. No other part of the file changed.
- `travel/index.ts`: one export block.

### 4. Optional constant
- **File(s):** `constants.ts`
- **Change:** `TRANSITION.regionFps: 30`. It is `DIVE_REGION_FPS` in dive.ts today.
- **Blocking?** No.

### 5. Lane E
When the zone label slabs replace `SectionSlabs`, update `LABEL_SLAB` / `labelSlabCorners(id, gap)` in dive.ts to match. Today that is a 300 × 150 m top face, 20 m above street level, at the ZONES anchor. `getLabelRect` projects only that.

## Decisions (GO WIDE defaults, for Dhruv)
- **Dive zoom:** absolute (3 × the ride zoom), so a deep link and a ride frame the band the same way. From the map (About from home, deep links), that is about 7.5× the map zoom.
- **The band shows the station underground** (on L1, L2 at 25%), continuing the ride; UNDIVE restores L2. The other option, rising to street level, would be the "ascend" that TRANSITIONS-RUN replaced.
- **Yaw is kept**, so a band looks along the arrival direction. Deep links use the map's yaw.

## Numbers (perf note)
Measured on chromium new-headless with the M2 GPU (ANGLE/Metal). Source: `docs/screens/s1/dive-perf.json`. Draw calls are counted on DOM canvases only. GPU time comes from `EXT_disjoint_timer_query_webgl2` (available here), one query per rendered frame.

| state | 1440×900 | 390×844 (DPR 2) |
|---|---|---|
| map view (pose 0/0) | **26 calls**, 60 fps, GPU 5.8 ms/frame = 339 ms/s | 26 calls, 60 fps, 7.4 ms/frame = 444 ms/s |
| ride → dive → fold playback | 56–60 fps, 22–27 calls (dive + fold ≤ 25) | 60 fps, 22–27 calls |
| folded, **band region** (scissor + 30 fps) | 30 fps rendered, 22 calls/frame (660/s), GPU 3.5 ms/frame = **98 ms/s** | 30 fps, 22 calls, 3.0 ms/frame = **89 ms/s** |
| folded, full canvas (same pose, region off) | 60 fps, 22 calls (1320/s), 4.4 ms/frame = 267 ms/s | 60 fps, 22 calls, 4.3 ms/frame = 261 ms/s |
| folded, band scrolled off-screen | **0 frames** (loop paused) | 0 frames |
| back at the map (after BACK) | 26 calls, 60 fps | 26 calls, 60 fps |

- **The map view is unchanged at 26 calls.** At rest there is no extra pass and no extra draw.
- **While a page is open, the band region uses about 63–66% less GPU time per second than the full canvas at the same pose,** and about 71–80% less than the map view.
  - Per frame, the scissor (plus the band-only L1 copy) cuts GPU time by about 22–29%. The vertex work and the per-pass fixed costs remain.
  - The 30 fps cap halves the frame count.
- Draw calls per second fall from 1320 to 660.
- **Draw calls per frame while dived** are below the map view's 26:
  - L2 at 25% runs T2's 2-pass crossfade: the L1 pass + the L2 pass + 1 quad, 22–25 in total.
  - The tighter view culls more.

## FYI: the nav over the band (S3 / F)
The site nav (68 px) covers the top of the 38vh band. The station sits at the band's centre (171 px on 900), which is still inside the visible 68–342 px. If the nav should count, pass `frameBand` the band minus the nav (`y: 68, height: band − 68`). The camera centres on whatever rect it gets.

## PROGRESS.md line
```
- **S1 dive camera:** `travel/dive.ts` (setDivePose from the current camera → 3× ride zoom, −60°, station on L1 at the viewport centre, band → band centre; latched so T4 can reset the ride while dived; page → page parks the dive for the next descend), getLabelRect (map pose, Lane E's `labelSlabCorners`), setRenderRegion (band scissor + band-only L1 copy, demand loop at 30 fps, paused off-screen), `deepLinkDive`, `/dev/dive` scrubber. Strips: `docs/screens/s1/strip-*.png`.
```

## Verification
- `npm run check`: pass.
- `node docs/screens/s1/dive-check.mjs`: 494 checks pass. They cover:
  - projection vs three's `Vector3.project`;
  - pose 0/0 is bit-exact;
  - dive 1 is independent of the base;
  - the station lands at the viewport centre (band 0) and at the band centre (band 1);
  - continuity and an exact undive;
  - a ride reset while dived;
  - page → page parking;
  - `getLabelRect` while dived = the map pose;
  - region box, scroll and pause;
  - stations (including `project:<slug>`);
  - `deepLinkDive`.
- `node packages/city/src/travel/selfcheck.mjs`: T2's 843 checks still pass.
- Lock-held capture (port 3141, about 5 min): `node docs/screens/s1/strips.mjs --url http://localhost:3141`. Output:
  - `docs/screens/s1/strip-about-experience-{desktop,phone}.png`, each with 11 frames: map, arrival, dive ¼ ½ ¾, dived, fold ½, folded, undive ½, back at the map, deep link;
  - `dive-perf.json`.
  - The raw frames go to `docs/screens/s1/frames/` (git-ignored).
