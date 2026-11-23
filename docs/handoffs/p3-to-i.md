# P3 → I (QA lane for the city final run: a11y in both themes, the suite, `npm run verify`; 2026-11-22)

Branch `lane/p3-qa` (from `next` @c08d164). P3 never merged anything. No new dependency, and no package.json or lockfile edit. Nothing in `packages/city/**` (C2, C3 and C4 are working there) or in `tests/travel.spec.ts` (C4's). `npm run check` passes.

Report: **docs/gates/a11y-1122.md** (pass/fail per check, both themes, contrast tables, the `networkidle` finding, Lighthouse, suite). Captures: **docs/screens/p3/** (`shots.mjs`, both themes).

## What landed (this branch, on top of the earlier P3 work already in `next`)
- **`packages/ui/src/transition/style.ts`:** the page reveal's big name takes `--sg-ink`.
  - By day it was the night ink over a 25% teal tint on the light map: 1.34:1.
  - Now ≥ 3.23:1 (large text) across the whole dive, in both themes.
- **Tests:**
  - `tests/a11y.spec.ts`:
    - the every-route audit and the open phone sheet, in both themes;
    - the theme toggle's name, state and ring;
    - a mid-ride HUD contrast check in both themes;
    - the reveal's ink;
    - axe-core in both themes.
  - `tests/reduced-motion.spec.ts`: the theme switch is a cut.
  - `tests/nowebgl.spec.ts`: light theme.
  - `tests/helpers.ts`: `trackRequests()` replaces `networkidle` (see §6 of the report).
  - `tests/smoke.spec.ts`: now fails if an http(s) request never finishes.
- **`scripts/verify.mjs`:**
  - Lighthouse runs per theme through C5's one-visit `?theme=`: budgets on / and /about by night, a11y on both by day, and both themes on the other sections;
  - the lock poll is now every 2 s.
- **Probes:** `docs/screens/p3/probe-requests.mjs` (the stuck request) and `probe-esc.mjs` (focus after Esc).

## Requests
{{REQUESTS}}

## PROGRESS line
{{PROGRESS}}
