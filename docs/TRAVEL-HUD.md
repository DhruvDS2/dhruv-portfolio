# TRAVEL-HUD.md: the ride HUD (Lane T3)

Lane T3 of docs/RIDE-RUN.md: the MTA-style strip that shows the route bullet and "Next stop: <name>" while the camera rides the subway (T2), driven by T4's master timeline. Written Nov 22, 2026, under the GO WIDE rules (research report first, then build).

## 1. Research: the "Subway HUD" set

The details MCP has no save-to-collection tool (decisions.md #11), so the set is recorded here. Searches: Dhruv's All saved board first (Monolith Studio, Ford M-Sport Raptor), then `wayfinding`, `status bar` and `ticker` (all three returned weak, off-topic matches: 404 pages and footers; none was a transit UI), then the category searches CLAUDE.md recommends, `Text Reveal` and `Preloader`. Five picked; ideas only, no code or assets copied.

| # | Reference | Category | Why it's in the set |
|---|---|---|---|
| 1 | [Monolith Studio](https://www.details.so/inspo/monolith-jjnkzw) (saved, All saved) | Navigation, status row | A one-line status row ("8:15 New York, NY 00%"): dim mono digits next to a bright sans label, and text that swaps through a clipped mask |
| 2 | [Bürocratik](https://www.details.so/inspo/burocratik-22de38) | Status bar | A bottom-centred status bar whose badge swaps **only when an event fires**, never per frame |
| 3 | [TitanGate Equity](https://www.details.so/inspo/titangatequity-x9q7zg) | Preloader, status labels | Tiny uppercase mono status labels laid along one axis, the active one bright and the rest dim; a full reduced-motion fallback |
| 4 | [Ford M-Sport Raptor](https://www.details.so/inspo/msport-raptor-ahytcm) (saved, All saved) | Bottom bar | A flat, square, segmented bar pinned to the bottom edge with 1px dividers; it enters by rising out of the edge |
| 5 | [WES](https://www.details.so/inspo/directedbywes-adxfna) | Preloader, counter | A small mono readout (00:05:89) that tracks progress; brackets that grow with progress |

### Measured specs (from each reference's captured stylesheet and verified source map)

| Reference | Type | Motion |
|---|---|---|
| Monolith | Neue Haas Grotesk 500 (base 16px); mono labels ABC Monument Grotesk Mono 12px/12px; the most used text size is 22px; one weight (500) | ContentMask: each line sits in `overflow:hidden`, its inner span moves `translateY ±105% → 0`; 1.2 s power3.out in, 0.8 s out, 0.1 s stagger. Site CSS: 0.3 / 0.4 s, `cubic-bezier(.16,1,.3,1)` |
| Bürocratik | Gräphik 400, 16px base, tight tracking (−0.04 to −0.07em); navbar radius 20px | The badge label swaps by GSAP `yPercent` tweens of **0.25–0.45 s** (power2/power3) fired by the score event. Site CSS: 0.2 / 0.3 / 0.4 s, `cubic-bezier(.215,.61,.355,1)` |
| TitanGate | Micro text in PP Supply Sans (mono-like) 12px, uppercase, tracked +0.2rem; body 14px | Status columns scramble in 0.64 s each, 0.108 s apart; blinking square 0.9 s `step-start`. Every entrance sits in `prefers-reduced-motion: no-preference`, with a reduced-motion rule that sets the final state |
| Ford M-Sport Raptor | Aeonik 16px base, 12px small labels, uppercase in 8 rules; countdown digits in a mono face (Monda) | Bottom bar enters `translateY(100%) → 0`, 0.4 s `cubic-bezier(.65,0,.35,1)`; 0.2 s for the 159 small hover transitions |
| WES | Counter in Messina ≈12px (12/1920 vw), weights 400–600 | Brackets tween 1 s `sine.inOut` per progress change; the readout updates every 50 ms; site CSS 0.3 s |

**Takeaways for timing:** event-driven label swaps in these references take 0.25–0.45 s with a strong ease-out; small UI transitions 0.2–0.4 s. A ride lasts 1.2–2.4 s (RIDE) and the longest trip (79 St → South Ferry on the 1) passes 18 stops in that time, about one stop every 0.13 s, so a fixed 0.3 s swap would always be cut off. The swap time therefore adapts (below).

### Reference → what we take → what we leave out

- **Monolith Studio** → the clipped-line text swap (old name leaves upward through a mask, new name rises from below, ±105%), dim mono + bright sans on one row, 22px for the name → the 1.2 s duration (far too slow for a stop every 0.13–0.4 s), Neue Haas, the drawer and product images.
- **Bürocratik** → change the text only when the stop changes (an event), never per frame; a short 0.25–0.45 s swap with a strong ease-out → the rounded 20px pill, the game, the score copy, the white theme.
- **TitanGate Equity** → small uppercase mono labels tracked +0.08em, dim (`--sg-ink-2`) with one bright value; reduced motion = final state, no motion → the scramble decode, the blinking square and dots, the blue-violet "lightning" colour, PP Supply Sans.
- **Ford M-Sport Raptor** → a flat, square-cornered bar on the bottom edge that rises out of its baseline (here driven by the ride's DESCEND progress), 1px dividers → the red block, the hamburger segment, Aeonik/Monda, the scroll-scrubbed image sequence.
- **WES** → a small mono stop counter with tabular figures ("03/07"), a progress mark that tracks the ride → the corner-bracket sprites, the fake loading timer (our progress comes from the master timeline), the video reveal.

### Chosen direction

A signage band in miniature: black strip, 1.5px white rule near the top (DESIGN.md §4), the MTA route bullet on the left, a mono "NEXT STOP" label over the station name in bold sans, and a mono stop counter on the right. On desktop a thin strip map underneath draws the trip in its route colours with white station dots and a position mark; on phones (< 768px) it collapses to the single 44px "Next stop" line S5 already reserved above the bottom sheet. The name swaps like a station sign rolling over, only when the stop changes, at a speed that follows the ride; reduced motion swaps it instantly.

### Fit check (DESIGN.md, RULES.md)

- **Two typefaces:** Helvetica Neue / Inter Tight (`--font-sans`) for the name and bullets, JetBrains Mono (`--font-mono`) for the label and counter. Mono never under 11px, name 22px desktop / 15px phone.
- **Colour only means something:** route colours (the bullet, the strip-map line, the phone progress hairline) come from `TravelLeg.color`, i.e. the GTFS `route_color` the map draws. Everything else uses the grayscale signage tokens (`--sg-bg`, `--sg-ink`, `--sg-ink-2`, `--sg-chip-line`, `--sg-rule`). No glow, shadow, blur or gradient.
- **Signage:** reuses `RouteBullet` from `@dhruv/ui`; black letter on the yellow N Q R W bullet (GTFS `route_text_color` 000000), white elsewhere.
- **Reduced motion (RULES 16):** instant text swap, no reveal translate.
- **Accessibility (RULES 17):** one visually hidden `role="status"` / `aria-live="polite"` region announces each new stop once; the visual strip is `aria-hidden`. Ink on `#050607`: `#EDEDED` 17.4:1, `#7C828C` 5.3:1.
- **No copy invented:** station names come from GTFS `stop_name` via `TravelLeg.stationNames`; interface labels ("Next stop", "Transfer") are props with defaults from the RIDE-RUN spec.
- **No new dependency, no network at build.**

## 2. API (`packages/ui/src/travel/*`)

Import from `@dhruv/ui/travel` once the integrator adds the subpath (handoff t3-to-i #1).

### Pure state (`state.ts`, no React, safe per frame)
| Function | What it returns |
|---|---|
| `hudStateAt(path, ride)` | `HudState \| null`: `leg`, `legIndex`, `stopIndex`, `nextStop` (GTFS stop_name), `transfer`, `toLeg`, `arrived`, `stopNumber`/`stopCount`, and `key`, which changes exactly when what the HUD shows changes. null for a path without legs. |
| `locateRide(path, ride)` | `{ legIndex, m, s, totalM }`: which leg and how many metres along it. **T2 should use this too**, so the camera and the HUD agree. |
| `legRanges(path)` | per leg `{ start, end, ride0, ride1 }`. T4 holds `ride` at `ride1` for `RIDE.transferPause`. |
| `tripLengthM`, `tripStops`, `routeSign`, `stopCounter` | trip length; every stop once with its ride fraction; bullet letter/colour/ink for a leg; "03/07". |

Rules (all in `state.ts`):
- `ride` is 0..1 along the legs laid end to end by `lengthM` (not `path.lengthM`, which T1 may define differently). NaN and out-of-range values clamp.
- A leg owns (start, end], leg 0 also owns 0, and a boundary within 1 cm counts as the arriving leg. So during the transfer pause the train is at the transfer station on the leg that brought it, and float noise in `ride × total` can't flicker between legs.
- **Next stop** = the first stop at or ahead of the train on the current leg (never the boarding stop). At a station, the sign still reads that station until the train leaves it.
- **Transfer under way** = the next stop is the last stop of a leg that isn't the last leg: from leaving the stop before the transfer station until leaving the transfer station on the next leg. Both bullets show (`leg` → `toLeg`). On a two-stop leg such as the 42 St shuttle, the whole leg is a transfer.
- **Arrived** = `ride ≥ 1`: the label reads "This stop".

### `<RideHud>` (`RideHud.tsx`, client component)
```tsx
<RideHud ref={hudRef} path={path} variant="auto" />       // per frame: hudRef.current.setRidePose(pose)
<RideHud path={path} ride={0.4} />                        // declarative (slider, static frame)
```
| Prop | |
|---|---|
| `path: TravelPath \| null` | null → empty; the live region stays mounted |
| `ride?: number` | declarative progress (low frequency only) |
| `reveal?: number` | declarative 0..1 (default shown) |
| `variant?: "auto" \| "desktop" \| "phone"` | auto switches with CSS at 768px (Tailwind `md` = `TRANSITION.phoneBreakpointPx`) |
| `reducedMotion?: boolean` | default: `prefers-reduced-motion` |
| `labels?: Partial<RideHudLabels>` | "Next stop", "This stop", "Transfer", "Transfer to the" |
| `className?` | positioning is the parent's (fixed, absolute or in flow) |

Handle (`RideHudHandle`): `setRidePose({ descend, ride })` (the same pose T4 passes to `CityApi.setRidePose`: reveal follows `descend`, progress follows `ride`), `setRide(ride)`, `setReveal(0..1)`.

**Hot path:** per frame the HUD computes `hudStateAt` (a few dozen comparisons) and writes two custom properties on its root, `--ride` and `--reveal`; the strip-map veil, the position mark and the phone hairline read them in CSS (`scaleX`, `translateX`). React state changes only when `HudState.key` changes, so the parent never re-renders per frame and nothing runs on a timer.

### Look
| Part | Desktop | Phone (< 768px) |
|---|---|---|
| Frame | black band, 1.5px white rule 10px below the top (`SignageBand` language), 16px side padding; width set by the parent (440px in the demo) | one 44px line (S5's `NEXT_STOP_PX`), 1px `--sg-chip-line` top border |
| Bullet | `RouteBullet` 34px; transfer: bullet → bullet | 22px |
| Label | JetBrains Mono 11px, uppercase, +0.08em, `--sg-ink-2`; "· Transfer" in `--sg-ink` | same |
| Name | 22px / 700 / −0.01em, `--sg-ink`, ellipsis | 15px / 700 |
| Counter | mono 11px, tabular, "03/07" | same, hidden during a transfer (the second bullet needs the room at 390px) |
| Progress | strip map: legs 3px in route colour, white 8px station dots (11px at transfers) ringed in `--bg`, passed part veiled `rgba(5,6,7,0.62)`, 2×17px white mark | 2px hairline in the route colour along the top |

### Motion (measured references in §1)
| What | Spec |
|---|---|
| Name swap | old name `0 → −105%`, new name `105% → 0` inside a clipping line (Monolith ContentMask). **300 ms**, `TRANSITION.easeOut` `cubic-bezier(.22,1,.36,1)`. If stops come faster, a swap takes 0.8 × the time since the last one, never under **90 ms**, and a new stop cancels the running swap. Web Animations, triggered only by a stop change. |
| Reveal | the strip rises out of its own baseline, `translateY((1 − reveal) × 100%)` inside an `overflow:hidden` root (Ford's bottom bar). No duration of its own: `reveal` comes from the timeline (`descend` with `setRidePose`). |
| Reduced motion | instant name swap; reveal by opacity only. (T4 skips the ride entirely under reduced motion and crossfades.) |

### Accessibility
One visually hidden `<p role="status" aria-live="polite" aria-atomic="true">` per HUD, outside the hidden/revealed strip so it never leaves the accessibility tree. It is filled after mount (so the first stop is announced too) and rewritten only when the announced text changes: `Next stop: Times Sq-42 St. Transfer to the S`. Arrival does not re-announce the same stop. The visual strip is `aria-hidden`.

## 3. Integration

- **T4 (master timeline):** mount `<RideHud ref={hudRef} path={path} />` where the ride plays (desktop: bottom-left at the 80px inset, as in the demo; phone: S5's slot, below). Every frame call `hudRef.current?.setRidePose(pose)` right after `city.setRidePose(path, pose)`. Hold `ride` at `legRanges(path)[i].ride1` for `RIDE.transferPause` at each transfer. When the DIVE starts, `setReveal(1 − dive)` or unmount. Under reduced motion there is no ride: don't mount the HUD.
- **T2 (camera):** use `locateRide(path, ride)` (or `legRanges`) to place the camera, so the train the camera follows and the stop on the sign are the same.
- **S5 (phone):** the HUD's phone variant is the "Next stop" strip; see the swap proposal in docs/handoffs/t3-to-i.md.

## 4. Known gaps
- Express routes (6X, 7X, FX) print the base letter in a circle; MTA uses a diamond. `RouteBullet` has no diamond shape.
- `bulletInk()` in `signage.tsx` only knows `#FCCC0A`; the map's GTFS yellow is `#F6BC26`, so the HUD forces black ink on N Q R W with a class (handoff #4).
- Colours: `TravelLeg.color` is the GTFS `route_color` the map draws (`#D82233` for the 1/2/3), not DESIGN.md's `#EE352E` table. The HUD follows the leg so the bullet matches the line on the map.

## 5. The proof route: `/dev/travel` (404 in production)
- Fixtures: `apps/web/src/app/dev/travel/fixtures.ts`, generated by `node apps/web/src/app/dev/travel/build-fixtures.mjs` from `data-raw/gtfs` (the method is in the script header: most common Weekday stop pattern and shape per leg, stops snapped forward onto the shape, haversine metres, shared projection, 3 m simplification; transfers asserted against transfers.txt). Hand-picked trips, same `TravelPath` shape as T1's travel.json:
  - About → Experience: 2 train, Times Sq-42 St → Wall St, 7 stops, 6.1 km.
  - Interests → Life: 1 train 79 St → Times Sq-42 St, S shuttle → Grand Central-42 St, 6 train → 77 St; two transfers (127→902, 901→631), 6.9 km.
  - Interests → Say hi: 1 train 79 St → South Ferry, 19 stops, 9.8 km (the fastest ticker).
- Controls: trip buttons, Play/Stop (a stand-in master timeline: DESCEND 0.5 s, ride 1.2–2.4 s by length × 0.7 on phones, one `TRANSITION.easeInOut` move per leg, 150 ms hold per transfer, 0.6 s arrival hold), a ride slider, variant, reduced motion, ¼ speed.
- Query parameters: `trip=<id>&ride=0..1`, `play=1`, `speed=0.25`, `rm=1`, `variant=desktop|phone`, `specimen=1` (every state at once).
