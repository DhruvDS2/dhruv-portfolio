# T3 → I (ride HUD, 2026-11-22)

Branch `lane/t3-hud` (from `next` @cd6bb9b). Lane T3 of docs/RIDE-RUN.md: `packages/ui/src/travel/*` (`hudStateAt` + `<RideHud>`), the dev proof `/dev/travel`, docs/TRAVEL-HUD.md (research, API, motion, integration). `npm run check` passes. No new dependency; no change to frozen files.

## 1. `@dhruv/ui` package.json: a `./travel` subpath
- **File(s):** `packages/ui/package.json`
- **Change:** add `"./travel": "./src/travel/index.ts"` to `exports`. As in S2's request (#4 of s2-to-i.md): `"sideEffects": ["*.css"]` and `"@dhruv/city": "*"` in `peerDependencies` (the travel module imports `TRANSITION` from `@dhruv/city/constants` at runtime and `TravelPath`/`RidePose` types from `@dhruv/city`). Then, in `apps/web/src/app/dev/travel/Demo.tsx`, replace the by-path import `../../../../../../packages/ui/src/travel` with `@dhruv/ui/travel` (marked `TODO(I)`).
- **Why:** T4 and S5 import the HUD without pulling the legacy barrel; the dev route stops reaching into the package by path. I didn't add `export * from "./travel"` to `packages/ui/src/index.ts` (not my file, and the subpath keeps `/` lighter); add it only if you prefer the barrel.
- **Blocking?** No. The dev route imports the source by path meanwhile (works with Turbopack and `tsc`).

## 2. S5 swap: the phone "Next stop" strip becomes `<RideHud variant="phone">`
- **File(s):** `apps/web/src/components/phone/index.tsx` (Lane S5, on `lane/s5-phone`; I did not edit it)
- **Change:** replace the `nextStop?: SectionId | null` prop and `NextStopStrip` with a slot that keeps S5's fixed wrapper:
  ```tsx
  export interface PhoneNavProps {
    /** The ride HUD while a ride runs (T4 passes <RideHud ref={hudRef} path={path} variant="phone" />). */
    hud?: ReactNode
  }
  // …in PhoneNav, where {nextStop && <NextStopStrip id={nextStop} />} was:
  {hud && (
    <div className="fixed inset-x-0 z-50" style={{ bottom: `calc(${SHEET_PX}px + ${SAFE_BOTTOM})`, height: NEXT_STOP_PX }}>
      {hud}
    </div>
  )}
  ```
  and delete `NextStopStrip` (its static section bullet + label is replaced by the live route bullet + GTFS station name; RESUME-PLAN §2: "Station names appear only in the ride HUD").
- **Why:** TRANSITIONS-RUN §B: "the HUD becomes a single 'Next stop' strip above the sheet". The phone variant is exactly that strip: 44px tall (`NEXT_STOP_PX`), 1px `--sg-chip-line` top border, `--sg-bg`, mono 11px "NEXT STOP" in `--sg-ink-2`, 22px bullet, 15px bold name, mono counter, plus a 2px progress hairline in the route colour. The slot keeps PhoneNav ignorant of rides (T4 owns the path and the ref and drives it per frame).
- **Blocking?** No. Until S5 changes, T4 can mount the HUD in its own fixed wrapper at the same position.

## 3. T4 / T2 wiring notes (no file change requested)
- T4: per frame, `hudRef.current?.setRidePose(pose)` right after `city.setRidePose(path, pose)`; hold `ride` at `legRanges(path)[i].ride1` for `RIDE.transferPause`; at DIVE `setReveal(1 − dive)` or unmount; under reduced motion don't mount it (no ride). Desktop placement in the demo: fixed, bottom 40px, left 80px, 440px wide.
- T2: place the camera with `locateRide(path, ride)` / `legRanges(path)` from `@dhruv/ui/travel` (pure, no React) so the followed train and the sign agree. Both use the legs concatenated by `lengthM`, not `path.lengthM`.
- T1: the fixtures in `apps/web/src/app/dev/travel/fixtures.ts` have the exact `TravelPath` shape; `stationM[last] === lengthM`, `stationM[0] === 0`, transfer legs start at the previous leg's transfer stop (e.g. 1 ends at Times Sq-42 St 127, the S starts at 902). The HUD assumes those three things.

## 4. `bulletInk()` should know the map's yellow
- **File(s):** `packages/ui/src/signage.tsx`
- **Change:** `const BLACK_LETTER_BULLETS = new Set(["#FCCC0A", "#F6BC26"])`
- **Why:** `TravelLeg.color` (and subway.json, which the map draws) carries GTFS `route_color`, where N Q R W are `#F6BC26` with `route_text_color` 000000. `RouteBullet` would print a white letter on it. The HUD forces black on N/Q/R/W with a utility class meanwhile (`routeSign().ink`).
- **Blocking?** No.

## 5. Palette decision to log (no change made)
- DESIGN.md §2 lists the official MTA hexes (`#EE352E` for the 1/2/3 …), but subway.json and therefore `TravelLeg.color` carry GTFS `route_color` (`#D82233` …). The HUD uses `leg.color` so the bullet matches the line on the map. If DESIGN.md's table should win everywhere, that's a data change for build-subway.mjs + T1, not the HUD.

## 6. Screenshots (harness, lock held 16:03–16:08, no server left running)
- `docs/screens/t3/` (`--params "trip=interests-life&ride=0.43"`):
  - `app-desktop-t3s.png` (1440×900) and `app-mobile-t3s.png` (390×844): **mid-transfer**, Interests → Life on the 1 approaching Times Sq-42 St, bullets 1 → S, "Next stop · Transfer"; desktop HUD bottom-left at the 80px inset, phone strip above a mock 72px S5 sheet.
  - `variant-specimen=1-desktop-t3s.png`: every state in one frame (boarding, mid-ride, 1 → S, the transfer pause at the leg boundary, S → 6 on the shuttle, on the 6, arrived "This stop", the 18-stop leg).
  - `variant-trip=about-experience_ride=0.42-desktop-t3s.png` (2 train, next stop Chambers St), `variant-trip=interests-life_ride=0.53-desktop-t3s.png` (S → 6, Grand Central-42 St).
  - `grid.png`: the app frames next to `groma-reference.png`; `variants.png`. (`app-*.png` are gitignored by the repo's `docs/screens/**/app-*.png` rule; the grids carry those frames.)
- `docs/screens/t3/mobile/` (390×844): `grid.png` = S → 6 mid-transfer; `variant-specimen=1-mobile-t3s.png` = every state as the one-line phone strip; About → Experience mid-ride.
- Against the groma reference: same black ground, thin lines, small mono labels, colour only from the routes; the HUD adds no glow, shadow or gradient. Gaps found and fixed before this run: the phone strip truncated "Grand Central-…" during a transfer (the counter now hides while two bullets show); the dev page read the first of a repeated query key, so variants showed the base state (now the last value wins).
- `/dev/travel` has no WebGL, so the harness prints "0 draw calls … captures are not valid": expected for this route; the HTML captures are valid.

## 7. Paste for the integrator
**PROGRESS.md** (under the Nov 22 ride run):
- **T3 ride HUD (lane/t3-hud):** `@dhruv/ui` travel module: pure `hudStateAt(path, ride)` (legs concatenated by lengthM; next stop = first stop at or ahead; transfer window shows both bullets; boundary snapping for the 150 ms pause) + `locateRide`/`legRanges` for T2/T4, and `<RideHud>` (desktop signage strip with a strip map, phone 44px "Next stop" line for S5's slot; imperative `setRidePose`/`setRide`/`setReveal`, React state only on stop change; name swap 300 ms → 90 ms adaptive, instant under reduced motion; one polite live region per stop). `/dev/travel` (404 in prod) over GTFS-built fixtures (2 train to Wall St; 1 → S → 6 with two transfers; 1 to South Ferry). 5 details.so references measured in docs/TRAVEL-HUD.md. No new dependency. Shots `docs/screens/t3/`.

**docs/INSPIRATION.md**, new section "T3: ride HUD (Lane T3, 2026-11-22)":

| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Monolith Studio](https://www.details.so/inspo/monolith-jjnkzw) (saved, All saved) | Navigation / status row | The clipped-line text swap (old line out −105%, new in from 105%), dim mono + bright sans in one row, 22px for the name. Left out: its 1.2 s duration, Neue Haas, the drawer | `Ticker` + swap effect in `packages/ui/src/travel/RideHud.tsx`, `RIDE_HUD_MOTION.travelPct` |
| [Bürocratik](https://www.details.so/inspo/burocratik-22de38) | Status bar | Change the label only when an event fires (0.25–0.45 s, strong ease-out), never per frame. Left out: the rounded pill, the game, the copy | `apply()` (state only on `HudState.key` change), `RIDE_HUD_MOTION.swapMs` |
| [TitanGate Equity](https://www.details.so/inspo/titangatequity-x9q7zg) | Preloader / status labels | Small uppercase mono labels tracked +0.08em, dim with one bright value; reduced motion = final state. Left out: scramble, blinking square, the violet colour | `LABEL` class, reduced-motion branch in `RideHud.tsx` |
| [Ford M-Sport Raptor](https://www.details.so/inspo/msport-raptor-ahytcm) (saved, All saved) | Bottom bar | A flat, square bar on the bottom edge that rises out of its baseline (translateY 100% → 0), 1px dividers. Left out: the red block, the hamburger, Aeonik/Monda | reveal transform (`--reveal`) in `RideHud.tsx`, `PhoneStrip` |
| [WES](https://www.details.so/inspo/directedbywes-adxfna) | Preloader / counter | A small mono readout with tabular figures that tracks progress ("03/07"), a mark that follows progress. Left out: corner-bracket sprites, the fake load timer, the video | `stopCounter()` in `state.ts`, `StripMap` mark in `RideHud.tsx` |
