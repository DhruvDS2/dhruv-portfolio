# Unattended queue, Nov 22, 2026 (Dhruv away ~45 min from ~16:44)

Saved verbatim from Dhruv's message, so a crash can't lose it (the Nov 21 queue lived only in the session).

> I'm away about 45 min. Keep going unattended under GO WIDE rules (gates never block, merges go to next, never master).
>
> QUEUE once the current lanes finish (max 4 at once; P1 always takes free slots first):
> 1. P1 (starts as soon as it's unblocked): S1 dive camera + T4 ride wiring together after T2 merges; zones Lane E once part 6 confirms. Then wire them end to end: nav/zone click → ride → dive → fold → page → back.
> 2. Part 6 perf follow-ups (the 5 priorities I sent). Re-run Lighthouse mobile and log the before/after.
> 3. P2: finish every section page with real content from content/* ([PLACEHOLDER] where missing), plus the /projects/[slug] detail pages.
> 4. P3: accessibility pass (keyboard path through map → ride → page → back, focus, reduced motion), then the Playwright test suite + `npm run verify`.
> 5. P4: deploy prep only (vercel.json, caching headers). No deploy.
>
> RULES:
> - Questions: pick the recommended/safe default, log it in docs/gates/decisions.md, and continue. Never wait on me.
> - If a lane fails twice, park it, log why, and move to the next item.
> - No new runs beyond this queue.
>
> WHEN I'M BACK, write docs/gates/SUMMARY.md, one screen:
> - what merged into next
> - what's running
> - what's blocked
> - decisions you made without me
> - the Lighthouse score
> - a screenshot grid of: map, a ride mid-way, a station dive, each page, the globe, and mobile
> - the command to preview next locally

## Orchestrator plan (Lane I)
- Running at ~16:44: T2 ride camera, P6 part 6 perf (expanded by PERF-RUN.md), G34 globe camera + UI. One free slot → the P2 pages lane now (no P1 lane is unblocked yet).
- When T2 merges: start S1 + T4 together. If no second slot is free, pause the lowest-priority lane (P2 pages: commit WIP, stop) and resume it later.
- When P6's audit confirms window lights + iconic buildings: start zones Lane E (decision 30).
- When S1 + T4 are merged: end-to-end wiring (nav/zone click → ride → dive → fold → page → back), by resuming T4 on the merged code.
- Then P3 a11y → tests + `npm run verify`, then P4 deploy prep, as slots free.
- Lane status lives in this file's log below and in docs/gates/decisions.md.

## Log
- 16:44 queue saved.
- 16:49 T2 merged (8c6ff79, + t2-to-i). P2 pages lane paused after its audit (wip 5c44fa1; plan in its p2-to-i.md). S1 (dive camera) + T4 (ride wiring) started together. P6 verdict for decision 13: PASS (docs/gates/part6-1646.md on lane/p6-perf-safety) → Lane E cleared, waits for the next free slot. P6 now also owns SubwayLines/subwayStyle/Trains; City.tsx build order waits for S1.
- 17:12 G34 (globe G3+G4) merged; Lane E started in its slot. Running: P6, S1, T4, E. Paused: P2 pages.
- 17:16 P6 merged (Lighthouse mobile 92/92). Running: S1, T4, E. Free slot → resume P2 pages.
- 17:22 T4 merged (travelTo). Running: S1, E, P2. Free slot → P3 a11y pass. E2E wiring = resume T4 after S1 merges.
- 17:28 S1 merged. SUMMARY captures done on d26bb1e (docs/gates/summary-grid.png; Lighthouse mobile median / 97, /about 92; a11y/BP/SEO 100). Next: resume T4 for end-to-end wiring with S1's real dive.
- 17:38 T4 E2E merged: nav/zone click → ride → dive → fold → page → back on S1's real dive; tests/travel.spec.ts 5/5. Free slot → resume P6 for the City.tsx build order (PERF-RUN item 3).
- 17:44 P2 merged. Running: E, P3, P6. Free slot → P4 deploy prep.
- 17:50 Lane E merged. USAGE LIMIT: P3, P6 (City.tsx build order), P4 told to commit WIP and stop on their branches; nothing of theirs merged.
- 18:01 usage limit reset: resumed P6 (verify staged mounts + Lane E follow-ups + .bin gzip stretch), P3 (2 keyboard bugs, footer label, full suite + verify), P4 (deploy prep 1–7). Paused WIPs: P6 49ac03a, P3 c380671, P4 3b4093e.
- 18:11 P4 merged (deploy prep, no deploy). Running: P6, P3.
- 18:17 CITY FINAL RUN (P0) started: P6 + P3 paused and their WIP merged; Phase −1 + Phase 0 contracts committed; next: C1, C3, C4, C5 (C2 after C1).
- 18:26 Dhruv: HOLD C2/C3/C4 (C3, C4 told to commit WIP + stop); C1 + C5 continue; Mapbox spike MB (45 min, dp-mb, spike/mapbox, never merged). Lighthouse before: / 71, /about 70.
- 18:53 Dhruv chose r3f. Resuming C3 (postprocessing installed) + C4; C2 starts when C1 lands.
- 18:57 C1 merged. Next: C2 (needs C1's data) takes C1's slot.
- 19:21 C5 merged (one-screen home, theme). Running: C2, C3, C4. Free slot → P3 resumes as QA (a11y in both themes, tests, verify).
- 19:46 Dhruv: copy Mapbox screenshots to next + remove dp-mb (done); 110th stations stay dropped; domain + content stay placeholders until after the gate.
- 20:11 C4 merged (layer split; conflict = City.tsx imports only). Running: C2, C3, P3 (QA).
- 20:45 C2 merged (+ streets.mjs in npm run data; labels fog:false). Running: C3, P3.
- 21:00 P3 merged (verify all passed). Running: C3 only. Then the CITY-FINAL gate.
- 21:04 C3 merged. All city lanes in. Running the CITY-FINAL gate captures.
- 21:15 CITY-FINAL gate report written: docs/gates/city-final.md (all checks pass; Lighthouse / 92 → 94).
- 21:30 REALISM RUN (P0) started: run doc + Phase −1 + decisions 65–70; target photos missing (asked Dhruv).
- 21:38 **PAUSED by Dhruv ("STOP all the work for now").** R1 (night), R2 (day), R3 (platform), R4 (train) told to commit WIP as "wip: rX stopped" and stop; the :3200 preview stopped. To resume: send each lane "resume" (they keep their context), or restart them from their branches lane/r1-night, lane/r2-day, lane/r3-platform, lane/r4-train (all from next b6fab0d). The JUDGE still waits for docs/reference/target/ photos. Everything merged so far is on `next`; `master` untouched at 0ae6e65.
- 22:58 RESUMED by Dhruv: R1–R4 resumed (contexts kept). Target photos still missing (JUDGE blocked). data.ny.gov not approved → R3 approximates entrances at the nearest street corner (flagged; switch to MTA i9wp-a4ja if approved).
- 23:25 Reference photos in (local-only, git-ignored): JUDGE unblocked (starts in the first free slot; no day reference).
- 23:30 JUDGE started (round 0 baseline on next's captures; 5 agents incl. 4 builders).
- 00:02 R3 merged (platform). JUDGE round 1 (platform) next; R1, R2, R4 running.
- 00:39 R2 merged (day). JUDGE day round 1 next; R1 + R4 running, R3 on platform round 2.
- 00:58 R1 merged (night) + R3 round-2 fixes merged; Dhruv: vertical scale 1.5 (#81). JUDGE: night r1 + platform r2 next; R2 round 2 (shadows); R4 running.
- 01:02 PAUSED by Dhruv (usage limit): R4, R2 and the JUDGE stopped; R4's work committed as wip; see the PROGRESS checkpoint.
