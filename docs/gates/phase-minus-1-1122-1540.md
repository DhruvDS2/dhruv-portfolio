# Phase −1 reconcile, Nov 22, 2026 15:40 (orchestrator, after the iCloud recovery)

Across every run: map polish (parts 1–6), zones v2, TRANSITIONS-RUN, PAGES-RUN, GLOBE-RUN, RIDE-RUN. Judged from code on `next` (da58b16 + ride contracts) and the lane branches. Statuses: DONE, DONE-UNMERGED (finished on its branch, waits for Lane I), PARTIAL, TODO, BLOCKED, HELD, CONFLICT (see decisions.md). Yesterday's table: `phase-minus-1-2105.md`.

| Run / item | Status | Evidence / next action |
|---|---|---|
| **Map** part 1 subway, 2 windows, 4 trains, 5 labels + outer boroughs | DONE | in `next` |
| part 3 iconic buildings | DONE-UNMERGED | `v1/p3-iconic` rebased onto `next` today (8103f61), `npm run check` green; merge in wave 1 |
| part 6 perf + safety check | TODO | Lane I after wave 1 merges (needs parts 3 + 5 in `next`) |
| Mobile console error + 53-draw-call spike | TODO, gates wave 1 | Dhruv: investigate BEFORE wave 1 merges; root cause to docs/gates/ |
| **Zones v2** P0 contracts | DONE | `next` |
| Lane D zone data | DONE-UNMERGED | `lane/zd-zone-data`; apply zd-to-i (`zones.mjs --fetch` in `npm run data`) |
| Lane C project line | DONE-UNMERGED | `lane/zc-project-line`; apply zc-to-i (subway prop, CityHero wiring, label boxes) |
| Lane F nav, home index, keyboard, persistent map | DONE-UNMERGED | `lane/f-f2` (00be59c; ccd1452 optional typeRoots pin) |
| Lane H content model + CONTENT.md ❓ list | DONE-UNMERGED | `lane/zh-content`; dates/About stay [PLACEHOLDER] (Dhruv) |
| Lane E zone rendering | HELD | decision 13: after the part 6 report |
| Staten Island land + SIR + towers ≥ 30 m | TODO | new lane SI (decision 21) |
| **Transitions** contracts | DONE | + `setDivePose`/`DivePose` today (decision 19) |
| S2 page layer | DONE-UNMERGED | `lane/s2-page-layer`; handoff #1 applied, #2–4 at merge |
| S3 page shell | DONE-UNMERGED | `lane/s3-page-shell`; s3-to-i at merge |
| S5 phone | DONE-UNMERGED | `lane/s5-phone`; merge after f-f2 + s3, then s5-to-i |
| S1 camera dive | BLOCKED → unblocks after T2 | ride lanes now exist (RIDE-RUN) |
| S4 orchestration | BLOCKED → folds into T4 | T4 builds `travelTo`'s master timeline (decision 19) |
| **Pages** /about, /life, /say-hi | DONE-UNMERGED | `lane/pa-pages-about` (content shim → `content/pages.ts` after zh) |
| /projects, /projects/[slug], /experience, /interests | DONE-UNMERGED | `lane/pb-pages-work` (same shim swap; legacy `app/projects/[slug]` goes) |
| **Globe v2** G1 data, G2 render, G3 camera, G4 UI | TODO | `@dhruv/globe` 1.25° grid stays as fallback; npm Natural Earth approved |
| **Ride** Phase 0 contracts | DONE today | `TravelLeg/TravelPath/TravelData/RideStation/RidePose`, `RIDE`, `RIDE_STATIONS`, CityApi `travelTo/getTravelPath/setRidePose` |
| T1 routes (`scripts/travel.mjs` → travel.json) | TODO | start now |
| T2 ride camera | TODO | after T1 + wave 1 (needs S2's timeline in `next`) |
| T3 HUD | TODO | start now (details refs first) |
| T4 wiring | TODO | after T2 + T3 |
| No-WebGL fallback, tests/verify, SEO, a11y | TODO | P3, queued |
| Deploy prep (no deploy) | TODO | P4, queued |

**Wave A (now, 4 agents):** M (mobile investigation, read-only + report), T1, T3, SI. Lane I meanwhile: ride contracts, then wave 1 merges as soon as M reports.
**Then, as slots free:** T2 → S1 → T4 (absorbs S4) → part 6 → Lane E → G1+G2 → G3+G4 → FB → tests → SEO → a11y → deploy prep.
