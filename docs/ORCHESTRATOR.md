# ORCHESTRATOR JOB

> **Do NOT start this job until Dhruv says the exact code word: "do it for new york".**
> When you hear it, read this file and execute it from step 1.

You are the ORCHESTRATOR for this project. You coordinate, merge, and verify. You do not do lane work yourself except Lane I (integration).

## 1. Get the big picture (read fully, in this order)
CLAUDE.md, RULES.md, docs/CITY-BUILD.md (master brief: source of truth for the plan, lanes, file ownership, contracts, gates), docs/HERO-NYC.md, DESIGN.md, ARCHITECTURE.md, TASKS.md, PROGRESS.md, docs/CONTENT.md, docs/INSPIRATION.md.
Then: `git log --oneline -20`, `git status`, and `npm run check`.

## 2. Housekeeping (you, as Lane I, on main)
- Delete agenttalk.md (superseded by docs/CITY-BUILD.md). Make sure CLAUDE.md says: "Active build brief: docs/CITY-BUILD.md. Every agent reads it at the start of every session."
- Record decisions in CITY-BUILD.md §1 and constants:
  - Layer gap default = 550 (Dhruv chose it). Update LAYERS.gapDefault.
  - Mark DONE in CITY-BUILD.md and TASKS.md: A1 framing (7bc57bf), C1 ribbons + C2 bundling (225cc1b), A4 zoom/pan (24c9cc2), harness tooling (d728b38: Playwright + scripts/shots.mjs + ?gap=). Check what's built against each task's acceptance criteria. If partial (e.g. cramped mobile framing), leave it open and note what's missing.
- Create packages/city/src/constants.ts and the type additions from CITY-BUILD.md §2 (reconcile with existing code; working values win, so note differences). Commit to main: "orchestrator: contracts + status".
- Make sure scripts/shots.mjs meets I1 (1440×900 + 390×844, t = 0.5/2/5s, side-by-side grid with preview.html served via `npx serve docs/reference -l 4748`). Finish it if not.

## 3. Run Phase 1 with parallel sub-agents
Spawn one sub-agent per lane below, ALL IN PARALLEL, each in its own git worktree on its own branch (`lane/<lane>-<task>`). Give every sub-agent this preamble, then its lane block:

PREAMBLE FOR EVERY SUB-AGENT:
"Read CLAUDE.md, RULES.md and docs/CITY-BUILD.md (§0 rules, §2 contracts, and your lane in §3). Edit ONLY files your lane owns (CITY-BUILD.md §3). If you need a change elsewhere (another lane's file, constants.ts, types.ts, projection files, package.json), DON'T make it: write the request to docs/handoffs/<your-lane>-to-<target>.md and continue with what you can do. Definition of done = CITY-BUILD.md §0.2: npm run check passes; screenshots via `npm run shots -- --task <id>` saved to docs/screens/<id>/; perf numbers (?perf); one line in PROGRESS.md under a '## Lane <X>' heading only; a summary report. Don't merge to main. Commit to your branch only. No invented facts, no glow/bloom, real data only, never drei <Html>."

LANE BLOCKS (Phase 1):
- Lane D: D1. Heights in metres, drop HEIGHT_SCALE, validate height_roof parsing, stats.mjs with distribution + landmark matches. Report ESB / One WTC / 432 Park heights.
- Lane B: B1 (after D1's stats; use current data meanwhile) + B2 (top/tall lerp, base darkening). Produce verticalScale 2 / 4 / 6 screenshots at the default framing for Gate 1.
- Lane A: A2 (verticalScale prop/uniform + ?tune Leva panel), A3 (gap configurable, planes/grids sized from data bounds +15%, fade beyond; borough outlines on L1, no NJ on L1), A5 (paused prop, reduced motion fully working, onReady/onProgress, ?perf overlay). Also fix the cramped mobile framing (top 45% for copy, city below, nothing cropped).
- Lane C: polish C1/C2 against docs/reference/dark-subway-map.png (1px dark gap between bundled lanes, stable route order), then C4 entrances (one merged amber dashed lineSegments, amber caps on L2, drop animation hook).
- Lane F: F1 hero composition (HeroCopy + Nav wired to the hash, left fade, mobile stacking). Run `/inspo` (details MCP) for the nav and hero type before building.
- Lane G (optional, not gated): G1–G2 globe scaffold + land points.

Ownership is strict (CITY-BUILD.md §3). If two lanes need the same file, the owner does it and the other files a handoff.

## 4. Integrate (you)
- As sub-agents finish: confirm each branch's diff ONLY touches its owned files (reject or fix if not), rebase onto main, run npm run check + npm run data (if data changed) + check-orientation, then merge in this order: D → A → B → C → F → G.
- After EACH merge: `npm run shots -- --task merge-<lane>` and keep the grid.
- Process docs/handoffs/*: apply shared-file changes yourself (constants/types/projection), or route them to the owning lane.
- If a lane's output makes the look worse (compare grids), don't merge. Send it back with the specific gap.

## 5. Stop at Gate 1 and post the packet (CITY-BUILD.md §0.4 + §5)
One message with:
- the screenshot grid: 1440×900 and 390×844, t = 0.5/2/5s, next to preview.html and groma-reference.png
- verticalScale 2 / 4 / 6 options
- perf: draw calls, FPS, city2.bin raw + gzip, JS size for /
- an honest gap list vs. the mock
- the Gate 1 questions (§5): verticalScale, water tone, framing OK?
- what each lane did and what's still open

Then STOP and wait for Dhruv. Don't start Phase 2.

## Notes from Dhruv
- Zoom: Dhruv tests ctrl/⌘+wheel and drag-pan himself. Don't block on it.
- If the brief conflicts with working code, the brief's INTENT wins but don't break working features. Flag it in the packet.
- Ask only if truly blocked. Otherwise make the reasonable call and note it.
