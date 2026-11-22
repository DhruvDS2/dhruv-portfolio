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
