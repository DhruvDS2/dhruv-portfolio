# Phase −1 reconcile, Nov 21, 2026 21:05 (orchestrator)

Judged from the code on `next` (0ae6e65 + Phase 0) and the latest render (`docs/screens/v1-merge-p4/`), not from commit messages. Statuses: DONE (skip), PARTIAL (finish only what's missing), TODO, CONFLICT (kept existing code; see decisions.md), BLOCKED, RUNNING (owned by a live lane; left alone).

| Item | Status | Evidence / action |
|---|---|---|
| **Map polish run** part 1 subway balance | DONE | `67d440f` |
| part 2 window lights | DONE | `370772f` (`scene/shaders/windows.ts`) |
| part 3 iconic buildings | RUNNING | `v1/p3-iconic` in ../dp-b |
| part 4 train lights | DONE | `b3a5f55` + merge `0ae6e65` |
| part 5 landmark labels + outer-borough scenery | RUNNING | `v1/p5-labels` in ../dp-d (labels, pulse, outer boroughs) |
| part 6 perf + safety check | TODO | orchestrator, after parts 3 + 5 merge into `next` |
| **Zones v2 P0** SectionId (`life`, `say-hi`; no `travel`) | DONE in Phase 0 | `types.ts`; consumers (`CityHero`, `lib/sections.ts`) derive from `ZONES` |
| P0 `ZONES` / `ZONE_STYLE` | DONE in Phase 0 | `constants.ts` (decisions 2–5) |
| P0 zones.json contract | DONE in Phase 0 | `ZoneRings` in `types.ts`; `CityProps.data.zones` |
| P0 HERO-NYC + CITY-BUILD §2.6 | DONE in Phase 0 | zone table in both |
| Lane D zone data | TODO | spawn lane ZD |
| Lane E zone rendering | TODO, HELD | waits for the part 6 report (decision 13); mount stub `src/zones/index.tsx` |
| Lane C project line | TODO (+CONFLICT, docs only) | spawn lane ZC; decision 7; mount stub `src/projectLine/index.tsx` |
| Lane F nav in ZONES order | PARTIAL | Nav + SignageBand + hash wiring exist (`lane/f-f1`); ids/order now from `ZONES`. Spawn lane ZF to extend it |
| Lane F HTML sections below hero | TODO | ZF, using `components/section-body` |
| Lane F panels | CONFLICT → superseded | pages replace panels (decision 8) |
| Lane F keyboard Tab/Enter/Esc | PARTIAL | Esc resets the view (CameraRig); Tab/Enter on zones TODO → ZF |
| Lane F mobile bottom sheet | moved | to S5 (decision 9) |
| Lane H project date + category | PARTIAL | category set on all 8; dates are `[PLACEHOLDER]` (real dates unknown, never invented) → lane ZH |
| Lane H life / interests entries | TODO | ZH (`[PLACEHOLDER]` unless CONTENT.md has it) |
| "You are here" pulse at Times Sq | RUNNING | part 5 owns it |
| Zones Phase 2 QA + merge | TODO | orchestrator, into `next` |
| **Transitions** contracts (`TransitionPhase`, `TRANSITION`, CityApi additions) | DONE in Phase 0 | `types.ts`, `constants.ts`; gsap installed |
| S1 camera dive | BLOCKED | no ride lanes exist (decision 10) |
| S2 page layer | TODO | spawn lane S2 (stub camera) |
| S3 page shell | TODO | spawn lane S3 |
| S4 orchestration | BLOCKED | decision 10 |
| S5 phone | TODO | spawn lane S5 |
| **Pages** /projects/[slug] | PARTIAL | legacy v0.2 case-study route works (`app/projects/[slug]`); restyle to the new spec, keep the data and static params |
| /about, /projects, /experience, /interests, /life, /say-hi | TODO | lanes PA (/about, /life, /say-hi) and PB (/projects, /projects/[slug], /experience, /interests) |
| /now, /uses (legacy) | DONE (legacy) | untouched |
| **Globe v2** package + land points | PARTIAL / CONFLICT | `@dhruv/globe` with 1.25° grid (9,627 pts) from `lane/g-g1-g2` (`ffd83c1`); v2 wants ~40k NE-110m points (decision 12). Extend, don't restart |
| Globe G1 data, G2 render, G3 camera, G4 UI | TODO | spawn as capacity allows; mount stub `components/globe` (AboutGlobe) |
| No-WebGL fallback | TODO | no poster, no detection; lane FB (queued) |
| SEO + metadata | PARTIAL | `layout.tsx` has generic metadata (`metadataBase` example.com); sitemap/robots/OG TODO; queued after the page lanes |
| Accessibility pass | TODO | queued after pages + F merge |
| Test harness | PARTIAL | `scripts/shots.mjs` screenshot harness exists; Playwright suite + Lighthouse + `npm run verify` TODO; queued |
| Deploy prep | TODO | queued (P4) |

**Wave 1 (21:10):** ZD, ZC, ZH, ZF, S2, S3, S5, PA, alongside running parts 3 + 5 (10 agents).
**Next as slots free:** PB → globe (G1+G2, then G3+G4) → FB → tests → SEO → a11y → deploy prep; Lane E after part 6.
