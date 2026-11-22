# RESUME PLAN
Decisions and runs that existed only in the session that crashed on Nov 21. Read together with docs/ORCHESTRATOR.md and docs/*-RUN.md. If something here duplicates the repo, the repo wins unless stated.

## 1. GO WIDE rules (always on)
- Gates never block: write the gate report (screenshots, Phase −1 table, lane statuses) to docs/gates/<run>-<time>.md, merge to `next`, keep going. `master` only changes after Dhruv approves. Default branch is `master`.
- CONFLICT items: keep the existing working code, log the choice in docs/gates/decisions.md, continue.
- Phase −1 reconcile before every lane. Skip DONE; finish only the missing part of PARTIAL.
- At most 4 agents at once on the MacBook Air, one shared dev server, screenshots one at a time. On a rate limit, pause the lowest-priority lane instead of failing.
- Worktrees live in ./.worktrees/<name>. Never ~/Desktop.
- Security as before: no deploys, no new accounts, no force-push, never touch secrets; network only for package installs, fetch.mjs data, the details MCP and localhost.
- Hard rules: no glow or bloom, never drei <Html>, real data only, [PLACEHOLDER] for unknowns, no Texas A&M, no puns.
- Priority: P1 transitions, zones v2, ride. P2 pages, globe. P3 SEO, a11y, tests. P4 deploy prep (no deploy).
- When finished: docs/gates/SUMMARY.md, one screen: what merged into next, what's blocked, decisions made, screenshot grid, preview command.

## 2. Answers to the 21:08 status check
- Approve decisions 2–9 (pages replace zones F's panels; S5's phone sheet replaces F's mobile sheet; order (north→south) vs navOrder (About first)).
- Part 5: APPROVE Downtown Brooklyn and LIC ≥ 20 m. REJECT skipping Staten Island: add it as land + the SIR line + sparse towers ≥ 30 m. All 5 boroughs must exist as land.
- /life anchors on the real 77 St (6) station; the zone label can stay at E 79th.
- Globe land data: OK the npm fallback (world-atlas / topojson-client or any Natural Earth-derived package); bake the points at build time.
- Mobile: before wave 1 merges, investigate the console error and the 53-draw-call spike; log the root cause in docs/gates/.
- Page station signs: line bullet + section name only. Station names appear only in the ride HUD.
- Project dates and About content come from Dhruv later; keep [PLACEHOLDER].

## 3. SUBWAY RIDE: save as docs/RIDE-RUN.md (lanes T1–T4; unblocks S1/S4)
Every navigation is a real subway trip, through one function used by nav, zone clicks, project stations, links and the keyboard: CityApi.travelTo(sectionId | "project:<slug>").
1. DESCEND (0.5 s): the camera drops through the origin station's amber entrance from L2 to L1; L2 fades to 0.25.
2. RIDE (1.2–2.4 s, scaled by distance and capped; mobile 30% shorter): the camera follows the real GTFS track shape on L1, slightly behind and above a lead train light, looking along the smoothed tangent. The active line stays at full strength, other lines dim to 40%, each transfer pauses 150 ms.
3. ARRIVE: hand off to the station dive (TRANSITIONS-RUN). The dive replaces any "ascend to the zone view".

Section stations (real GTFS stops):
- about: Times Sq–42 St (start position)
- interests: 79 St (1)
- life: 77 St (6)
- projects: 14 St–Union Sq, then along the project line
- experience: Wall St (2/3)
- say-hi: South Ferry (1)

Contracts (Phase 0): TravelLeg { routeId, color, stationNames[], points: [x,z][] }; TravelPath { from, to, legs[], lengthM }; public/data/travel.json with all 30 section pairs, precomputed; RIDE constants: descend 0.5, rideMin 1.2, rideMax 2.4, transferPause 0.15, l2Opacity 0.25, otherLines 0.4, ridePitch −18, mobileScale 0.7.

Lanes:
- T1 routes (scripts/travel.mjs): station graph from GTFS (stops, shapes split at stops, transfers.txt); Dijkstra with a penalty of about 2 stops per transfer; polylines simplified to about 3 m and projected; add to `npm run data`. Check: Interests ↔ Life uses a real transfer across town.
- T2 ride camera (packages/city/src/travel/ride.ts): descend and ride as tweens on the SAME master timeline the dive uses; lead train light; line dimming; at most 2 extra draw calls.
- T3 HUD (packages/ui/src/travel/*): MTA-style strip with the route bullet + "Next stop: <name>"; transfers show both bullets; aria-live. Use the details MCP: search "wayfinding", "status bar" and "ticker", save the 5 best to "Subway HUD", and match their type and motion timing.
- T4 wiring: replaces any flyTo. travelTo = [unfold if a page is open] → descend → ride → dive → fold. A click mid-ride retargets from the current position. Browser back/forward work. Reduced motion skips the ride and crossfades.
Merge order: T1 → T2 → T3 → T4, then unblock S1 and S4.
QA: the nav and a zone click give the same path, duration and URL (assert it in a test); frame strips About→Experience and Interests→Life; mobile at 390×844.
