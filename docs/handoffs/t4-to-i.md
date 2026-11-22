# T4 → I (ride wiring: travelTo, 2026-11-22)

Branch `lane/t4-ride-wiring` (from `next` @8c6ff79). This is lane T4 of docs/RIDE-RUN.md, with S4's orchestration folded in (decision #19). T4 never merged anything. No new dependency. No frozen file, package.json or lockfile was touched. `npm run check` passes.

## What landed
- **`apps/web/src/lib/travel.ts`**:
  - Exports:
    - `travelTo(target, opts)` and `travelToMap()`;
    - `openSection` / `openProject` (zone clicks);
    - `travelClick` (links);
    - `canTravel`;
    - `routeCommitted` (a route has rendered);
    - `cityApiChanged`, which installs `CityApi.travelTo` and also maps `flyTo(section)` to travelTo;
    - `bindTravel`.
  - Each trip is ONE gsap master timeline. gsap is a dynamic import, loaded on idle or on the first click, and is not in the eager bundle.
- **`apps/web/src/components/travel/`**:
  - `TravelRoot` binds the module and mounts S2's `<StationOverlay>`. It also mounts T3's `<RideHud>`: desktop at fixed bottom 40px / left 80px (24px under lg), 440px wide; phones in `<PhoneNav hud>`, which TravelRoot renders.
  - `TravelLink` is a next/link whose click becomes a trip.
- **Wiring:**
  - `Nav.tsx`: the name and the six sections.
  - `ZoneKeys.tsx`: Enter.
  - `CityStage.tsx`: `onSectionOpen` / `onProjectOpen` / Esc. T2's ref and store are untouched.
  - `phone/index.tsx`: t3-to-i §2 applied. The `hud` slot replaces `nextStop` / `NextStopStrip`, the chips are TravelLinks, and the pill calls `nav.toMap()`.
  - `phone/navigation.ts`: back goes through history (popstate becomes a trip) or `travelToMap`.
  - `page-shell/StationFocus.tsx`: reports the rendered route before paint.
  - `page-shell/ShellFooter.tsx`: "Back to the map" is a TravelLink.
  - `app/layout.tsx`: `<TravelRoot>` replaces `<PhoneNav />` in the same spot. WebGLGate and metadata are unchanged.
  - Every other same-origin `<a>` to a map route goes through one delegated capture-phase click handler: page content, the home index, plain anchors. Links with `?query` or `#hash` are left alone.
- **QA:**
  - `playwright.config.ts` (root): needs a running server, never starts one; GPU Chromium.
  - `tests/travel.spec.ts`.
  - `docs/screens/t4/strips.mjs`, plus `strip-*.png` and `trips.json`.

## Flow and timings (planned timeline seconds, from trips.json)

| Trip | Segments | Desktop | Phone (ride ×0.7) |
|---|---|---|---|
| map → page (About → Experience, the 2) | descend 0.5 → ride 1.75 → dive 0.95 → fold 0.8 + row tail 0.49 | **4.49 s** | 3.97 s |
| page → page (Interests → Life, 1 → Q → 6) | unfold 0.65 → leave 0.5 → ride 2.26 → dive 0.95 → fold 1.29 | **5.65 s** | 5.06 s |
| page → map (back) | unfold 0.65 → undive 0.85 | 1.5 s | 1.5 s |
| same station (e.g. forward to the page you left) | dive → fold | 2.24 s | 2.24 s |
| reduced motion | one crossfade (TRANSITION.reducedMotionFade) | 0.2 s | 0.2 s |

- **descend:** `setRidePose(path, {descend: easeInOut, ride: 0})`.
- **ride:** ease `"none"`, as t2-to-i says. The HUD gets `setRidePose({descend, ride})`, where its `ride` is metres along the legs, converted from T2's time-based `ride` through `rideCursor`. That conversion holds at `legRanges[i].ride1` during each 150 ms transfer.
- **dive / fold / unfold / undive:** S2's `buildStationTimeline`, nested in the master as separate builds.
- **leave (page → page):** one 0.5 s move: the camera descends from the dived pose (S1 parks it; since E2E there is no `setDivePose(from, 0)`), and the dived overlay (25% teal plus the big name) fades out.
- **URL:**
  - `router.push(url, {scroll: false})` when FOLD starts.
  - If the route hasn't rendered yet, the master holds at FOLD start, for at most 2.5 s, so FOLD always folds the real page.
  - A back trip changes the URL to "/" when UNDIVE starts. Under reduced motion it changes at the end of the fade.
- **Focus:** at FOLD end, the shell's `station:fold-end` focuses the h1. `<html data-station-phase>` holds the running phase.
- **"/" content:** the hero copy and the index fade out while the camera goes underground. After a back trip, focus goes to `#content` if it was lost.

## Interrupts, back/forward, deep link, reduced motion
- **Interrupt (S4's rule):**
  - A new destination mid-trip seeks to the end of the current segment. That segment's end callbacks fire; the next segment's start callbacks (such as a URL push) don't.
  - The layer and camera are then normalised to that resting state, and the new trip is planned from it.
  - Interrupted during descend: the new ride starts from the origin. During the ride: from the destination station.
  - The same destination mid-trip is ignored.
- **Back/forward:**
  - `popstate` is intercepted with a capture listener on window and `stopImmediatePropagation`, before Next's own listener.
  - It becomes the reverse or forward trip.
  - At the URL moment the popstate is re-dispatched, so Next traverses to its own history entry (state, cache, scroll).
- **Deep link:** when the CityApi appears, S1's `deepLinkDive(api, target, {band})` sets the camera (since E2E) and the layer is put in its folded state, which is S3's server HTML. No animation.
- **Reduced motion:** no ride, no dive, no HUD mounted. One 0.2 s crossfade (S2's `reducedMotion` build).
- **Fallbacks:** a plain `router.push` when there's no WebGL, the map isn't loaded yet, or the current route has no map (/now, /dev/*). Without JS, the links are ordinary links.

## Test (`BASE_URL=http://localhost:3141 npx playwright test`, dev server, GPU Chromium): 3/3 pass
1. **Nav click, keyboard zone layer (focus + Enter) and zone click:** all three give the same path (`2: Times Sq-42 St → Wall St`), the same planned duration (4.49 s) and the same final URL `/experience`. The h1 is focused, `#content` is at opacity 1, and the panel is on screen.
   - The zone click calls `window.__travel.openZone`, the same function CityStage hands `<City onSectionOpen>`. The raycast itself can't be aimed until S1's `getLabelRect` returns a rect.
2. **Back and forward:**
   - Browser back = unfold → undive to "/", and the rest state becomes `map:experience`.
   - Forward = dive → fold, with no ride.
   - Page → page = unfold → leave → ride → dive → fold.
   - Interrupt during the ride: trip 5 is cut at `leave` or `ride`, and trip 6 starts with `ride` and ends at `/about`.
3. **Reduced motion:** one `fade` of 0.2 s, no path, no HUD element.

## Strips (lock held 17:13–17:20, port 3141, no console errors)
`docs/screens/t4/strip-{about-experience,interests-life}-{desktop,phone}.png` and `trips.json`. Re-run with `node docs/screens/t4/strips.mjs --url …`. The frames are git-ignored.

Each strip shows the real trip through travelTo:
- the hero fading;
- the HUD rising, next stops, both bullets during transfers;
- the dive growing (from S2's centred fallback rect until S1);
- the fold onto the real page.

One bug was found and fixed in this round: on phones, a late route render could leave "/"'s fade on the new page.

## Changes for Lane I

### 1. Root `package.json`: test script
- **File(s):** `package.json`
- **Change:** `"test": "playwright test"` (optionally `"test:travel": "playwright test tests/travel.spec.ts"`)
- **Why:** RIDE-RUN QA asserts that nav = zone click. The test needs a running server (`BASE_URL`, default http://localhost:3000). `PW_SWIFTSHADER=1` drops the GPU flags.
- **Blocking?** No. Run it with `npx playwright test`.

### 2. S1 (camera dive): what travelTo does with the frozen setters
- **File(s):** `packages/city/src/travel/dive.ts` (S1). For reference: `apps/web/src/lib/travel.ts` (`enterPhases`, `addLeave`, `syncRest`).
- **Change:** none requested. These are the contract as used:
  - **Ride reset:** the ride pose goes back to `{0,0}` at **dive end**, as t2-to-i says. So S1's pose at `dive = 1` must not depend on the ride base (L1 platform vs map). Otherwise tell T4 to move the reset, which is one line.
  - **leave:** sends `setDivePose(from, {dive: 1→0, band: 0})` and `setRidePose(path, {descend: 0→1})` in the same frames.
  - **getLabelRect:** null today, so DIVE grows from S2's centred 20px rect. Once it returns a rect, travelTo uses it with no change and caches it for UNDIVE. Phones use the tapped chip's rect (S5's `city:dive-origin`).
  - **setRenderRegion:** T4 updates it to the visible band on scroll and resize while a page is open.
  - **Deep link:** swap S1's helper into `syncRest()` (marked `TODO(S1)`).
- **Blocking?** No. The stubs make the dive instant on the camera side today.

### 3. S2 (`packages/ui/src/transition`): two small options
- **File(s):** `timeline.ts`, `types.ts`
- **Change:**
  - (a) A `fromRadiusPx?: number` option for DIVE, replacing `STATION_STYLE.radiusFrom`. On phones the dive starts as a 20px rounded rect (`TRANSITION.phoneDiveRadiusPx`, S5). T4 rewrites the clip radius in a parallel tween meanwhile (`phoneRadius` in lib/travel.ts).
  - (b) `rowSource` caches the first non-empty rows for the whole sequence. In a single `PAGE_TO_PAGE` build, UNFOLD therefore caches the OLD page's rows and FOLD never staggers the new ones (the layout persists, so the panel stays the same element). Cache per FOLD instead, or document it. T4 builds UNFOLD and ENTER separately and gates the rows on the rendered route.
- **Blocking?** No.

### 4. "You are here" (S1 / E / P6, or Dhruv)
- **File(s):** scene marker (`scene/labels/*`)
- **Change:** `<html data-travel-at="<section>">` names the station the next trip leaves from. After a back trip, that's the station you left (safe default: every trip is a real ride from where you are). The scene's pulse is fixed at Times Sq; it could follow this attribute.
- **Blocking?** No.

### 5. FYI to S3, S5 and F (edits in their folders, all on T4's list)
- **S3:** `StationFocus` calls `routeCommitted(pathname)` in a layout effect, and `ShellFooter` uses `TravelLink`. The contract is unchanged; T4 uses `PHASE_ATTR`, `FOLD_END_EVENT` and `SHELL_SELECTORS` as written.
- **S5:**
  - `PhoneNav({ hud })` replaces `nextStop`; `NextStopStrip` is deleted (t3-to-i §2).
  - The chips are `TravelLink`s and still announce their dive origin first.
  - The pill has `data-travel="off"` and calls `nav.toMap()`. Both branches of `useBackNavigation` are now trips.
- **F:** CityStage's `router.push` calls are gone; Esc calls `travelToMap({source: "esc"})`.

### 6. Risk to note: the popstate interception
- Back and forward work because T4's capture listener runs before Next 16's `popstate` listener (app-router.js `handlePopState`), stops it, and later re-dispatches the event.
- If a Next upgrade changes that handler, re-run `tests/travel.spec.ts` (test 2 covers back and forward).

### 7. Debug hook
- `window.__travel` exists in production too:
  - read-only trip records;
  - `start` / `seek` / `play` for the strips;
  - `openZone` for the test.
- No personal data. Gate it behind a flag if Dhruv prefers.

### 8. Defaults taken (GO WIDE; questions get the safe default)
- "/"'s hero copy and index fade out during the descend, because the ride is full-screen. They come back on ascend or interrupt.
- Back keeps the origin at the station you left ("You are here"); see #4.
- Page → page undives while descending (the `leave` segment) instead of a separate UNDIVE. That follows the spec's order: unfold → ride → dive → fold.
- FOLD waits at most 2.5 s for the route to render.
- The reduced-motion back trip changes the URL after the fade, so the page doesn't vanish first.
- Same-station trips have no ride.
- From a project page to another section, the ride starts at Union Sq, so the camera cuts from the project station to Union Sq. There's no reverse project leg yet.
- details.so wasn't used: T4 adds no new visible UI (the overlay is S2's and the HUD is T3's), so there's no INSPIRATION entry.
- Bundle: "/" eager JS is 203.5 KB gz. gsap stays lazy. The travel chunk, including the overlay and the HUD, is 17.5 KB gz.

### 9. PROGRESS.md line (paste under today's heading)
```
- **T4 ride wiring (travelTo):** `apps/web/src/lib/travel.ts`: every navigation (nav, zone clicks, project stations, keyboard zone layer, page links, "Back to the map", Esc, phone chips/back, browser back/forward) is ONE gsap master timeline: [unfold] → descend → ride (ease none, HUD driven per frame) → dive → fold, URL at FOLD start (holds ≤ 2.5 s for the page), h1 focus at FOLD end; back = unfold → undive; interrupts finish the current phase then retarget; deep link = end state; reduced motion = 0.2 s crossfade, no HUD. `CityApi.travelTo` installed; T3's HUD mounted (desktop bottom-left, phone in S5's slot). Playwright `tests/travel.spec.ts` 3/3 (nav = zone keys = zone click: same path, 4.49 s, /experience). Strips `docs/screens/t4/` (About→Experience 4.49 s / 3.97 s phone; Interests→Life 5.65 s / 5.06 s).
```

## E2E (after S1's dive camera, 2026-11-22; queue-1122 item 1)
`next` @c688602 merged in (fast-forward). The whole loop runs on the real camera: nav / zone click / keys → descend → ride → DIVE → FOLD → page → back (footer, Esc, browser, phone pill) → map. Verified on a **production build** (`next start`, port 3141, lock 17:33–17:38).

### What changed for S1's camera (s1-to-i "For T4")
1. **Ride reset** happens only when fully dived: at DIVE end, where dive = 1. (The interrupt and reduced-motion cuts reset only from rest states.)
2. **Page → page:** `leave` no longer calls `setDivePose(from, 1→0)`. The descend starts while dive = 1, so S1 parks the dived pose and descends from it. The overlay still fades.
3. **Where DIVE grows from:**
   - After a ride: `api.getStationRect(id)`, the arrival platform in the ride camera.
   - With no ride: the tapped phone chip, else `getLabelRect` (map pose), else S2's centred rect.
   - UNDIVE keeps `getLabelRect`.
   - On phones the dive starts from S5's chip only when no ride precedes it. After a ride, the platform is where the camera dives.
4. **`setDiveStation`:** called at every DIVE start, `"project:<slug>"` for a project page and `null` for a section, because the setting is sticky. Reduced motion and deep links use the project's own station too.
5. **Deep links:** `deepLinkDive` (see Flow above). The frame is the band at scroll 0; the region is the band where it is now.
6. **Render region:** T4's scroll and resize updater is removed. S1's renderer follows the scroll and pauses off-screen.
7. **Project clicks before the map's data is in:** a project trip waits (≤ 4 s) until `CityApi.getTravelPath` answers, so an early click still rides the project line. Found by the e2e test: the ride had been skipped.

### S2 options applied (t4-to-i #3; only `packages/ui/src/transition/{timeline,types}.ts`)
- **(a)** `fromRadiusPx?: number`: the clip's corner radius at the slab end of DIVE / UNDIVE (default `STATION_STYLE.radiusFrom`, 4px). Phones pass `TRANSITION.phoneDiveRadiusPx` (20). T4's clip-path rewrite is gone.
- **(b)** Each FOLD and UNFOLD gets its own `rowSource` cache. The deep-link and reduced-motion paths keep the shared one. Callers that keep the old page mounted until FOLD (page → page) must still gate the resolver on the new route, as T4 does.

### Tests: `BASE_URL=http://localhost:3141 npx playwright test` (prod build): **5/5 pass** in 58 s
1. **Nav, keyboard zone layer, zone click:**
   - Same path (`2: Times Sq-42 St → Wall St`), same 4.49 s, same `/experience`.
   - DIVE grew from S1's platform rect (20 px, `diveFrom: "station"`).
   - The page is on screen (h1 focused, `#content` at opacity 1, panel under the band).
   - **The real camera holds the station at the band centre** (`getStationRect` within 48 px of the band's centre: 720,171 on 1440×900).
2. **Browser back** = unfold → undive to "/".
   - Rest state becomes `map:experience`.
   - Forward = dive → fold (no ride, DIVE from the slab).
   - Page → page = unfold → leave → ride → dive → fold, station in the band.
   - Esc = back (`source: "esc"`).
   - Interrupt mid-ride (Say hi → About): cut at descend or ride; the new trip starts with `ride` and ends at `/about`, station in the band.
   - Footer "Back to the map" = unfold → undive.
3. **Project station** (the same `openProject` CityStage hands `<City onProjectOpen>`):
   - The ride ends with `project: 14 St-Union Sq → Faxtract`, reaches `/projects/faxtract`, and the project's station sits in the band.
   - **Deep link** `/projects/faxtract`: no trip, rest state `page:project:faxtract`, station in the band.
4. **Reduced motion:** one 0.2 s fade, no path, no HUD element, camera cut, station in the band.
5. **Phone 390×844:**
   - Chip tap → ride ×0.7 (3.97 s), the phone HUD announces stops, DIVE from the platform, page on screen, station in the 30vh band (195,127).
   - The "Back to map" pill = history back → unfold → undive to "/".

### Strips: `docs/screens/t4-e2e/` (prod build, GPU Chromium, 0 console errors)
- **`strip-{about-experience,interests-life,experience-back,project-faxtract}-{desktop,phone}.png` + `trips.json`.** Each frame caption carries the phase, the URL, the HUD text and where the station sits on screen.
- **About → Experience:** the camera dollies in at −60° from the arrival platform (952,558). The station ends at 720,450 at DIVE end, then 720,171 in the band.
- **Interests → Life (page → page):** descends out of the parked dive and keeps both transfer states.
- **Back:** unfold → undive onto the map with the hero.
- **Project:** N to Union Sq, then the project leg to Faxtract, diving into the project's own station.
- **Re-run:** `node docs/screens/t4/strips.mjs --url … --out docs/screens/t4-e2e --trips about-experience,interests-life,experience-back,project-faxtract`

### Still open (not T4's files)
- **"You are here" (#4 above):** `<html data-travel-at>` is published. The scene's pulse is still fixed at Times Sq.
- **Nav over the band (s1-to-i FYI):** the 68 px nav covers the top of the 38vh band, but the station at the band centre stays visible. If it should count, the shell or S2 would pass `frameBand` the band minus the nav; T4 passes S2's `currentBand()` unchanged.
- **Zone click in the test** goes through `openZone` / `openProject`, not a raycast. Aiming at `getLabelRect`'s rect on the canvas is now possible; Lane E's zone labels will move it, so it was left out.

### PROGRESS.md line (E2E)
```
- **T4 E2E (travelTo on S1's dive):** the full loop on a prod build: nav / zone click / keys → descend → ride → DIVE (from S1's arrival-platform rect) → FOLD (station centred in the band) → page → back (footer, Esc, browser, phone pill) → map; page → page descends from the parked dive; project stations ride the project line into the project's station; deep links via `deepLinkDive`; reduced motion = 0.2 s cut-and-fade; S2 `fromRadiusPx` + per-FOLD row cache. `tests/travel.spec.ts` 5/5 (desktop + 390×844, camera asserted via `getStationRect`). Strips `docs/screens/t4-e2e/`.
```
