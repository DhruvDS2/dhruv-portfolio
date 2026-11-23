# Lane R3 (PLATFORM SCENE) → Lane I

Branch `lane/r3-platform` (from `next` b6fab0d, `next` merged at 74292cb/71392fc). REALISM RUN, docs/REALISM-RUN.md. Never merged by R3.

**PROGRESS line:** `R3 platform: each section's station platform in 3D under its real MTA entrance (platforms.json from GTFS + i9wp-a4ja), CC0 PBR tile/concrete/ballast/steel (1.09 MB), troika signs, posters + LED countdown board + Exit link as DOM over getPlatformRect; ≤ 10 draw calls, captures in docs/screens/r3/.`

## 1. platforms.json (`scripts/data/platforms.mjs`)
- **Add to `npm run data`** (package.json is frozen for R3), after `travel.mjs` and `streets.mjs`:
  `… && node scripts/data/streets.mjs && node scripts/data/platforms.mjs && node scripts/data/platform-textures.mjs && …`
  `platforms.mjs --check` confirms the committed file matches a fresh build (byte-identical rebuilds).
- **Station:** travel.json's stopId per section (T1's choice, so the platform is where R4's train arrives); GTFS `stop_name`; `routes` = route_ids with ≥ 5 weekday trips leaving that stop 10:00–15:00.
- **Track heading:** the shape_id those trips use most; the chord ±40 m around the stop's nearest point on it.
- **Entrance (decision 73):** MTA Subway Entrances and Exits: 2024, **data.ny.gov `i9wp-a4ja`**, rows updated 2025-12-05, 2,120 rows, downloaded once into `data-raw/subway-entrances.json` (gitignored; `--fetch` re-downloads and re-checks every field name + type). Fields: `gtfs_stop_id` (text, several ids joined by "; "), `entrance_type` (text), `entry_allowed` (text YES/NO), `entrance_latitude` / `entrance_longitude` (number). Pick: entry allowed, a Stair when the stop has one, nearest the GTFS stop. All 6 are stairs, 12–108 m from the stop (South Ferry's only stair is 108 m away; its platform slides 55 m along the track to meet it). `entrance.source = "mta"`.
- **Stairs:** NYC risers 7" / treads 11" + one 1.5 m landing: 18.79 m run for `PLATFORM.depthM` 11, descending along the street the entrance stands on (NYC Street Centerline, ≤ 20° from the track), towards the station.
- **Platform:** a side platform whose back strip (local z +3.0) sits under the stair foot; the track 6.05 m beyond the platform centre (0.5–10.1 m off the GTFS shape, like an outer local track).
- **Sidecars** (the frozen PlatformDef is unchanged): `entrance.{source, type, street}`, `track {x, y, z, offsetM}` (rail-top centre opposite the platform centre), `shapeId`, `bullets [{label, color}]` (routes.txt short name + route_color; 6X shows as 6), `next [{to, minutes}]` (LED board: scheduled in-train minutes along T1's route, median of midday trips per leg, transfers add 0, rounded up).
- **Conventions** (also in `meta`): headings are three.js `rotation.y`; direction(h) = (cos h, 0, −sin h). A group at `platform.{x,y,z}` with `rotation.y = platform.heading` has local +X along the track, +Z from the track to the back wall; a camera looking along local −Z faces the poster wall. `entrance.heading` = the descent direction.

## 2. Scene (`packages/city/src/platform/*`)
- `layout.ts` (pure): local frame; `platformView(def, aspect)` = the resting camera (landscape: eye height 1.6 m, ~23° down the platform from square-on, fov 38, so columns and the edge recede to a vanishing point; portrait: square-on and close, fov 66); `platformEstablishingView` (the photo's 3/4 view down the platform: the money-shot framing for R4's train); `wallLayout(aspect, dir)` (posters on the far wall; landscape: station sign + Exit + LED board hang in a row at `HANG_Z`, in front of the column line, so no column stands between the camera and a DOM-covered sign; portrait: all wall-mounted above the posters); `columnXs(def)` (column phase chosen so no column crosses a sight line to the posters); `regionCorners`, `viewX`, `stairFootLocal`, `worldFromLocal`.
- `runtime.ts`: `loadPlatforms`, `setActivePlatform(id | null)`, `platformRect(id, region)` = **`CityApi.getPlatformRect`** (travel/cityApi.ts calls it). Rects are measured with the camera that last drew the platform (registered every frame by the scene); null unless `id` is the active, drawn platform. **Extra fields on the frozen ScreenRect** (readers of the contract can ignore them): `quad` = the region's 4 screen corners (tl, tr, br, bl; the rect is their bounds) and `logical` = its size at the resting camera. FOR LANE I: worth typing into CityApi later (`PlatformScreenRect` in layout.ts).
- `PlatformScene.tsx` + `build.ts`: one merged geometry per material: tile, concrete, ballast, steel, column, tube, sign, mosaic + one troika BatchedText. `Platforms.tsx` (one line in City.tsx) draws only the active platform: 0 calls otherwise.
- `materials.ts`: the station shader (MeshStandardMaterial + onBeforeCompile, 0 extra draw calls). The city's sun and ambient lights are zeroed, so they never reach underground; lighting comes from:
  - a PMREM station environment;
  - analytic **line lights** from the three continuous tube rows (`TUBE_ROWS`: above the yellow edge, over the back half, over the track). They give a diffuse falloff (brighter under the strips, darker between) and a soft specular **floor sheen**;
  - a small floor bounce on down-facing surfaces;
  - analytic **AO** at wall/floor joins, column feet and beam/ceiling joins, from `platformUniforms.uCols` (column + beam rhythm);
  - `platformUniforms.uCamLocal` (the camera in the platform frame), set by PlatformScene each frame.

  `themeUniforms.uDay` tints everything (night warm/dim, day cool/bright, the ceiling included). The tubes are unlit and bright, so R1's night bloom catches them.
- Textures: `apps/web/public/textures/platform/` (`SOURCES.md`): ambientCG CC0 Tiles010, Concrete047A, Gravel024, PaintedMetal006 → webp 1.06 MB + Inter Tight Bold woff (OFL, from @fontsource) for troika = 1.09 MB (budget 6).
- `index.ts` of @dhruv/city got one `export * from "./platform"` line (needed by the app; not in R3's list, please keep).

## 3. DOM (`apps/web/src/components/platform/*`)
- `PlatformOverlay` (mounted by the (sections) layout, 1 line): when `getPlatformRect(section, "wall")` is non-null it puts `.on` + `data-platform="on"` on `[data-shell="root"]`; `platform.module.css` then turns the shell's panel into a scroll box and each content row into a poster (one per row, full wall width: the rows are desktop layouts). The panel, the LED board and the Exit link each keep a stable layout size (`logical`) and are mapped onto their `quad` with a CSS `matrix3d` (square → quad homography), so they sit on the wall in perspective and stay interactive (scroll, links, focus). The same server-rendered page, so no-JS / no-WebGL still get the plain page (RULES 4). LED board = `<nav>` of TravelLinks (bullet, section, minutes), keyboard reachable; Exit = a TravelLink to "/" over the 3D Exit sign. Positions are written through refs every frame while a platform shows, a 4 Hz poll otherwise.
- `/dev/platform?id=<section>&view=content|along&theme=dark|light`: static camera, 404 in production.

## 4. For R4
- Call `setActivePlatform(id)` when the camera starts down the stairs (the platform draws from then on) and `setActivePlatform(null)` after the Exit pull-out. The camera must be perspective on the platform.
- End pose of the stairs move: `platformView(def, aspect)`. The stair: `stairs.top` → `stairs.bottom`, foot at local (stairFootLocal(def).x, 0, +3.0).
- `getPlatformRect(id, "door")` returns the rect of a 1.27 m door pair centred on the view, car floor at platform level, car side at local z = track + 1.335. Stop a door pair there, or override "door" in your code.
- Train path: the `track` sidecar + local ±X.

## 4b. JUDGE round 1 → round 2 (docs/gates/judge/round-1-platform.md)
- **Ceiling and beams:** warm brown-grey (CEIL/BEAM albedo ≈ #4A3B28 through the concrete map); between-beam median rendered #362618 (rest) / #2B1E13 (along) at night, target #2A2012–#33281A. Beam undersides near a tube are lit.
- **Strips:** continuous rows of 4 ft tubes (1.22 m, 0.06 m gaps) hung just under the beams.
- **Track gap:** the far wall is soot concrete below +0.3 m with tile above; a dark edge lip and a sooty edge face. Rest-view band median #140D06.
- **Cameras:** the resting eye is 1.7 m, pitched ~2° down. The along camera moved 3 m from the edge (same ~23° yaw), so the far rail and ballast show.
- **Columns:** albedo #38503F (×1.7), rendered #293C26 (target ≈ #323E2F).
- **Tactile edge:** safety-yellow #E8B800 truncated-dome tiles (sign atlas cell 7, relief baked in), rendered #DEC05A at night. By day it stays yellow; it is no longer on the beige concrete map.
- **Street entrance:** a sidewalk patch + an open-ironwork railing (painted steel) around the stair opening. Stairwell walls are trapezoids under a smooth soffit.
- **Dev route:** new views `ceiling`, `stair-foot`, `stair-mid`, `stair-top`. Night bloom with the frozen `BLOOM` constants (`?bloom=0` off) stands in for R1's bloom until it lands on `next` (dev route only; the composer's passes aren't counted in the 9 calls).

## 5. Numbers, captures, open items
- **Round 2 (docs/screens/r3/round-2/):**
  - the round-1 set again: `{about,projects}-rest-{night,day}-{desktop,phone}`, `about-along-{night,day}-desktop`, `about-detail-{night,day}-desktop`, `about-board-night-desktop`, `about-nowebgl-desktop` (night shots taken with `?bloom=0` so they diff cleanly against round 1);
  - `about-along-night-bloom-desktop` (bloom on);
  - `about-ceiling-{night,day}-desktop`;
  - `about-stair-{foot,mid,top}-night-desktop`;
  - `perf.json`. Still 9 draw calls, 60 fps desktop + 390×844 @3×.
- **Draw calls:** 9 while a platform is drawn (tile, concrete, ballast, steel, column, tube, sign, mosaic + 1 troika BatchedText for every word on every sign, column plate and LED row), 0 when none is active. ~15k triangles. **60 fps** desktop 1440×900 and 390×844 @3× in every capture (`docs/screens/r3/round-1/perf.json`, Chromium new-headless on the Metal GPU). Real-phone fps not measured (no device); the scene is static geometry with 9 calls, so ≥ 45 is expected.
- **Captures (JUDGE round 0's list), `docs/screens/r3/round-1/`:**
  1. at rest, `about-rest-{night,day}-{desktop,phone}.png`, `projects-rest-{night,day}-{desktop,phone}.png` (8);
  2. the money-shot framing without a train, `about-along-{night,day}-desktop.png`. The train with open doors is R4's: frame it with `platformEstablishingView`;
  3. sign + column base + tactile edge, `about-detail-{night,day}-desktop.png`;
  4. the LED board, `about-board-night-desktop.png`;
  5. no WebGL (RULES 4), `about-nowebgl-desktop.png` (/about with `--disable-webgl`: `data-webgl="off"`, overlay off, plain page).
- `npm run check` passes (the build prerenders /dev/platform as a 404 in production).
- **Open / FOR DHRUV:**
  - Column ID plates show the bay number counted from the station's end. NYC stencils station codes ("W4"), but there is no official code list in our data, so none is invented.
  - The LED board's minutes are the scheduled ride time, not a live countdown.
  - `signStreet` is duplicated in `apps/web/src/components/platform/boards.ts` (server-safe, no three.js) and `packages/city/src/platform/build.ts`.
  - Inter Tight woff lives in `public/textures/platform/` (R3's folder); move it to `public/fonts/` if preferred (one constant, `SIGN_FONT_URL`).
