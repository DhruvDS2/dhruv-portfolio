# Lane R4 (TRAIN + TRANSITIONS) → Lane I

Branch `lane/r4-train` (from `next` @b6fab0d; `next` merged at 71392fc, c3fbd49 and 6285bcd: R3's platforms, decision 77). REALISM RUN, docs/REALISM-RUN.md, decision 68 (navigation) and 77 (the perspective map camera). Never merged by R4. No new npm package, no package.json / lockfile / types.ts / constants.ts edit.

**PROGRESS line:** `R4 train + transitions: one master timeline per navigation on the platform model (map → street entrance → down the stairs → R3's platform, one perceived-arc-length move; platform → platform by train: arrive, doors, the next platform grows out of the door; Exit up the stairs and out), the perspective map camera (decision 77: 35° fov, perspective fit, zoom = dolly, view.ts), a low-poly R142/R160 consist (4 draw calls); C4's split dormant behind ?travel=split; travel.spec 6/6, home 15/15.`

## 1. Navigation as built (`apps/web/src/lib/travel.ts`)
ONE gsap master timeline per navigation (camera, scene and DOM in the same setters, seek-safe). Phones: every duration × `NAV.phoneScale` (0.8).

| Navigation | Segments (planned seconds, desktop) | Desktop | Phone |
|---|---|---|---|
| map → page (nav, zone click, keys, chips, links, popstate) | dive 1.2 · stairs 1.1 · reveal 0.35 | 2.65 s | 2.12 s |
| page → page, another platform (the train) | arrive 1.9 · doors 0.55 · doorclip 0.75 | 3.20 s | 2.56 s |
| page → page, same platform (/projects ↔ /projects/<slug>) | conceal 0.25 · reveal 0.35 | 0.60 s | 0.48 s |
| page → map (Exit sign, Esc, footer, browser back, phone pill) | conceal 0.25 · exit-stairs 0.9 · pullout 1.1 | 2.25 s | 1.80 s |
| reduced motion (any) | fade 0.2 (the camera cuts) | 0.2 s | 0.2 s |
| deep link | none: the camera on the page's platform, the page as served | 0 | 0 |

- **map → page.** `setPlatformPose(id, {dive, stairs})`: the master eases ONE progress u over dive + stairs with `PLATFORM_EASE_BEZIER` (0.37, 0, 0.63, 1: peak speed ~1.6× the mean) and splits it at s1 = 1.2 / 2.3, so the camera never stops at the entrance. "/"'s copy fades over the first 30%. URL at STAIRS start (the page renders hidden while the camera goes down); REVEAL fades `#content` in (held ≤ 2.5 s for the route); FOLD_END_EVENT at the end → the h1 (StationFocus).
- **The train.** ARRIVE: `setTrainPose(A, {arrive: linear time, doors 0})` (the braking curve is in the scene), the page fades over the first 30%; the camera turns from R3's resting view to R3's **along view** (`platformEstablishingView`, the platform photo's framing) over the first 35%, so the train comes in head-on and stops in that framing, cab towards the camera. DOORS: eased. DOORCLIP: URL at its start (held for the route); the next platform's resting view is drawn inside the open door's screen rect (a scissored second pass, `setPlatformClip`) and `#content` gets the same rect as a clip-path (S2's clip maths, factored into `@dhruv/ui/transition` `growRect` / `growInset`), both growing to the full viewport; the rect follows the door every frame. At the end the camera is on the new platform (`setActivePlatform` switches R3's scene) and the train is gone.
- **Exit.** CONCEAL fades the page; then the same path backwards in one eased move; URL "/" at PULLOUT start; "/"'s copy fades back over the last half (≥ 0.5 s, no pop).
- **Interrupts.** During a camera move (dive / stairs / exit-stairs / pullout) the camera stops where it IS (rest `descent:<id>` at its path parameter) and the next trip retargets from there: back up the same path, then down to the new station (no jump). During conceal / reveal / the train, S4's rule (finish the segment, then plan from there): from a stopped train the doors open and the doorway goes to the new destination.
- **Kept:** popstate interception + replay, `TravelLink` / delegated links, Esc, the phone sheet, focus (h1 at the end; the zone key or #content after an Exit), `<html data-station-phase>` (now: dive, stairs, reveal, conceal, exit, pullout, arrive, doors, doorclip, fade), `data-travel-at`, `window.__travel` (+ `mode()`, `start(path, {paused, mode})`, `probe(id).platform` = the platform camera, the train, the camera drawn last frame).
- **C4's layer split is dormant, not deleted:** `?travel=split` (read at bind) runs the old SEPARATE → RIDE → REJOIN → DIVE → FOLD; travel.spec checks it. QA's paused (scrubbed) trips default to the split model unless they pass `mode` (tests/home.spec.ts scrubs to a "ride"; it passes unchanged).

## 2. The camera (`packages/city/src/travel/platform.ts`, `scene/CameraRig.tsx`)
- **The map is perspective (decision 77):** CameraRig still owns the map's params (focus, anchor, zoom, pitch, yaw, parallax, pan, wheel/pinch zoom); the frame is drawn through a `THREE.PerspectiveCamera` (`platform.camera`, `CAMERA.fovDeg` 35°) with the same framing at the focus plane: eye D = H / (2 · zoom · tan(fov/2)) behind the look point, so **zoom = dolly distance** (clamped as before) and `?cam=lon,lat,zoom[,heightM]` keeps working. The default view is fitted through the perspective camera (`perspectiveFit`: dolly + slide until every core point and tower top lands in the framing rect, hero column respected; phones keep their portrait fit). Pointer rays (r3f events) go through the drawing camera. `?ortho=1` (dev) brings back the orthographic look; `?mapcam=persp,<fov>` tries another fov. r3f's default camera stays an orthographic parameter carrier (its zoom = px per unit at the focus), so code that reads `camera.zoom` keeps a sane value until R1 moves it to view.ts.
- **Map → platform:** keyframes K0 the live map (its fov), K1 38 m above the street entrance looking down the descent (−42°, 50°), K2 the stair top (eye 1.65 m), K3 the stair foot, K4 R3's `platformView` (resting, facing the poster wall). Channels (pitch, yaw, ln eye distance, ln tan(fov/2)) are monotone cubic Hermite (C1, no overshoot); the look point glides in screen space to the entrance (zero velocity at K1), then walks straight down the stairs (shared tangent) and turns onto the platform; from the stair top the eye follows the walking surface (street, stair line, floor; rounded joints). **Timing = perceived arc length** (256-sample table of view-height pans + |Δ ln height| + turns + ½ |Δ fov|, walking ×1.2), so the speed you see is the master's one ease: no dips at knots. Pose 0/0 = the map exactly; the Exit runs the same path backwards and lands on the live map.
- **Underground:** the street and subway-slab layers are skipped for the pass once the eye is below the street (and the fog is off); the map overlays (zone slabs + tint, landmark labels and markers, project-line labels) fade out over the first ~15% of the move (`travel/overlay.ts mapOverlay`, one multiply in zones/state.ts, LandmarkLabels.tsx, projectLine/index.tsx).
- **view.ts** (shared view scale, shipped first; R1 is moving its shaders onto it): `viewUniforms` {uViewportPx, uProjScale, uCamPos, uPerspective, uPixelRatio}, `VIEW_GLSL` `pxPerUnit(clip) = uProjScale / clip.w`, JS `pxPerUnitAt`, `projectToCanvas`, `viewDepth`, `viewCamera`. Set by CameraRig every frame and by CityRenderer before each pass.
- S1's `projectPoint` (travel/dive.ts: getLabelRect / getStationRect) is perspective when the map is (`setProjectionFov`).

## 3. The train (`packages/city/src/train/*`)
- Two NYCT families by GTFS route: **A Division R142-like** (IRT: 51 ft, 2.67 m, 3 door pairs) and **B Division R160-like** (60 ft, 2.97 m, 4 door pairs); 4 cars, instanced. Per the platform reference: brushed stainless with procedural streaks and grime, windows OPEN onto the lit interior (benches in the R160 periwinkle, grab poles, light strips, inner walls) framed by gold-brown gaskets, door leaves with dark rubber edges and windows, an amber LED side sign (bullet + destination) in the window beside the stop door, a flag decal, cab glass, head and marker lights and a front sign (bullet + destination) on the lead cab. Bullet colour = GTFS, letter = the bullet ink rule (white or #0B0B0B, whichever contrasts more). Emissive interior, windows-through-light, headlights: above R1's night bloom threshold; × 0.7 by day.
- The sign: the trip's first GTFS leg (route + the stop that train takes you to), e.g. About → Projects = "N 14 St-Union Sq".
- Arrives along R3's track (local z = track, rail top floor − 1.05, **car floor = the platform edge height**, so the sill meets the yellow edge), from the end the along view looks down, cab towards the camera, braking over 36 m with a jerk-limited stop ((1 − arrive)^2.2), and stops with a door pair at the centre of the along view. Doors slide 0.62 m into their pockets on the platform side only.
- **Draw calls: 4 while visible** (body + door leaves + bullets + one troika BatchedText for every sign), **0 when the pose is 0/0**. Measured: see §6.

## 4. CityApi
- `setPlatformPose`, `setTrainPose` implemented (cityApi.ts). `getPlatformRect` = R3's `platformRect`, plus the doorway's next platform through the inset camera (`insetPlatformRect`).
- **Extras not in the frozen CityApi** (`CityPlatformExtras`, travel/platformPose.ts, detected with `hasPlatformExtras`): `setPlatformClip(id, rect | null)` (the doorway; `rect` null = prepare `id`'s scene off screen), `getTrainDoorRect(id)`, `setTrainSign({routeId, color, destination} | null)`, `platformSource()`, `platformStatus()` (QA). **Ask:** freeze them into `CityApi` (types.ts), as S1's extras were.

## 5. Changes for Lane I / other lanes
1. **R3 (platform/**, not edited):** `<Platforms>` draws one platform; the doorway needs two, so `travel/Doorway.tsx` mounts a second `<PlatformScene>` for the next platform from the start of the train trip (its geometry builds while the train arrives) until R3's own scene has taken it over. R3's scene registers r3f's default camera every frame; CityRenderer registers the drawing (perspective) camera after it, so `getPlatformRect` is measured in the right camera. A cleaner hook would be `registerPlatformView` only from the renderer, or a `drawn: SectionId[]` in runtime.ts.
2. **R1:** the frame is drawn through a perspective camera: `pxPerUnit` in shaders/points.ts returns 0 (street/car light LOD falls to MIN_KEEP), windows.ts' `uWinScreenX/Y` and `visibleGroundRadius`, fog.ts's ortho-only near/far (CityRenderer shifts the fog by D − 3000 so the look point keeps its depth; off underground), the landmark labels' `/ cam.zoom` billboards and screen-space collision: move them to view.ts. `camera.userData` (zoomFactor, focus, fitZoom) is copied onto the perspective camera. The bloom hook `setCityRender(scene, fn)` now receives the perspective camera; the doorway's inset pass is drawn without post-processing.
3. **Zone slabs (Lane E's zones/state.ts, SectionSlabs.tsx) and the project line:** their screen-space layout and hit boxes still project through r3f's orthographic camera, so on the perspective map they sit up to ~100 px off their anchors away from the focus. Same fix as R1's labels (`projectToCanvas` + `pxPerUnitAt`); the zones are navigation, so this is worth doing first. Zone clicks in tests go through `openZone` (unaffected).
4. Edits outside R4's list: `zones/state.ts`, `scene/LandmarkLabels.tsx`, `projectLine/index.tsx` (one `× mapOverlay.value` each, the JUDGE's "no slabs in the dive"); `packages/ui/src/transition/{clip.ts (new), timeline.ts, index.ts}` (S2's clip maths shared; DIVE's output is byte-identical).

## 6. Verification and numbers
Prod build (`next start`, port 3174), Chromium new-headless on the M2 GPU (ANGLE/Metal), shared lock held 00:26–00:31, 00:36–00:40, 00:41–00:46, 00:49–00:52, 00:53–00:56 and the final capture round.
- `npm run check`: pass. `node packages/city/src/travel/platform-check.mjs`: **48,264 / 48,264** (every section, desktop + phone: pose 0/0 = the map; the ortho → perspective hand-over ≤ 1 px; no jumps over 4,000 samples; ln D C1 at the knots; the eye inside the stairs, 1–2.4 m over the steps; ends at R3's resting view facing the track; perceived speed ≥ 35% of its ±0.2 s neighbourhood through the master's ease, both ways; braking curve; the stop door inside the along view, near its centre). `travel/selfcheck.mjs` 1,195 and `docs/screens/s1/dive-check.mjs` 480 still pass.
- **Playwright** `BASE_URL=http://localhost:3174 npx playwright test tests/travel.spec.ts tests/home.spec.ts`: **21 / 21** (travel 6, home 15). keyboard + reduced-motion specs: 14 / 14 (before R3's merge; not re-run since).
  - nav = keys = zone click (same segments dive/stairs/reveal, same 2.65 s, /experience, h1 focus, camera on the platform);
  - the train About → Projects (N, "14 St-Union Sq", doors open mid-doorway, doorway from the door rect), Esc Exit, browser back / forward, an interrupt mid-dive (turns back: pullout → dive → stairs → reveal, from `descent:say-hi`), the LED board (`platform-board` → a train) and the Exit sign (`platform-exit`);
  - project station → the Projects platform, deep link (no trip, camera on the platform), same-platform swap (conceal → reveal);
  - reduced motion (one 0.2 s fade, camera cuts, no HUD), `?travel=split` (separate → ride → rejoin → dive → fold);
  - phone 390×844: chip ×0.8 (2.12 s), the train ×0.8 (2.56 s), the Back to map pill (Exit, 1.80 s).
- **Real time** (`docs/screens/r4/perf.json`, `log-<night|day>-<desktop|phone>.csv`: every rAF's dt + the camera drawn: look point, view height, angles, fov, u/s; the train), the whole journey home → About → train → Projects → Exit:

| run | frame p50 / p95 / p99 / max (ms) | camera moves (dive, stairs, exit, pullout) | train (arrive, doors, doorclip) | page fade (reveal) | perceived-speed dips (≥ 35%) |
|---|---|---|---|---|---|
| night desktop 1440×900 | 16.7 / 16.8 / 33.3 / 83 | 60 fps | 59 · 60 · 60 | 49 | pass, pass (0.73, 0.45) |
| night phone 390×844 | 16.7 / 16.8 / 49.9 / 133 | 60 fps | 59 · 60 · 60 | 37 | pass, pass (0.74, 0.67) |
| day desktop | 16.7 / 16.8 / 33.3 / 67 | 60 fps | 59 · 58 · 60 | 49 | pass, pass (0.73, 0.79) |
| day phone | 16.7 / 16.8 / 33.3 / 67 | 60 fps (exit 59) | 59 · 58 · 60 | 46 | pass, **0.18** at 1.2 s of the Exit |

  The reveal is the page's route rendering while the camera is at rest (moved there on purpose). The phone Exit's one slow frame comes as the map's labels come back (~u 0.14); open.
  Before the fixes (first log): the dive ran at 33–48 fps with 266–583 ms stalls (R3's platform shaders compiling, the platform scene mounting, the route rendering mid-move). Fixed by compiling the platform + car shaders at idle (`travel/Warmup.tsx`), a two-frame pre-roll that mounts the trip's scenes before the camera starts, station atlases built at rest, and URL pushes at camera rests.
- **Draw calls:** map 21 (day) / 28 (night, R1/C3's bloom), the platform 9 (R3), **+4 for the train** (13), the doorway 25 (both platforms + the train, two passes), all < 50.
- **Captures** (`docs/screens/r4/`, re-run with `node docs/screens/r4/strips.mjs --url …`):
  - 12-step seek strips per segment: `strip-<night|day>-<desktop|phone>-<home-about|about-projects|projects-exit>.jpg` (12);
  - stills: `still-<night|day>-{train-decel50,doors-open,doorclip50}.png` (the along view at half braking speed, doors open, the doorway at 50%);
  - 60 fps MP4s, seek-rendered (exact motion, independent of the capture machine's frame rate): `journey-<night|day>-desktop.mp4`;
  - `journey.json` (records + frame captions), `perf.json`, the CSV logs. Raw frames in `frames/` (git-ignored).

## 7. Defaults taken (GO WIDE)
- The page DOM in platform mode is `#content` itself (fade / clip-path); R3's overlay and S3's shell live inside it.
- The along view (R3's establishing view) frames the whole train trip; the stop door is where its centre meets the car (R3's "door" region, centred on the resting view, is the fallback rect).
- The train's sign shows the trip's first leg's route + where that train takes you (GTFS stop name), not the line's terminal (no headsigns in our data).
- Interrupts during a camera move turn back from where the camera is (they briefly slow at the map between the two stations).
- details.so not used: no new UI around the city; the doorway reuses S2's clip.
