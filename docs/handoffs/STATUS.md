# Handoff status (Lane I), Phase 1 integration, 2026-11-21

## Applied by Lane I
| Handoff | What | Where |
|---|---|---|
| a/b/c/d/f-to-i: harness blank canvas | `shots.mjs` opens `localhost` (Next 16 blocks `127.0.0.1` dev assets); warns on 0 draw calls | `527d734` |
| a-to-i: plane-edge alphas | `COLORS.planeEdgeL1/L2`; City.tsx uses them | integration commit |
| b-to-i: export LANDMARKS | `export { LANDMARKS }` from the index + `@dhruv/city/landmarks` subpath | integration commit |
| d-to-i: stats in the pipeline | `npm run data` ends with `stats.mjs`; `npm run data:stats` | integration commit |
| f-to-i #1: constants-only entry | `@dhruv/city/constants` subpath; page.tsx imports it (eager JS for `/` 177.6 KB gz, no three.js) | integration commit |
| g-to-i: lockfile | `package-lock.json` knows the `packages/globe` workspace (`npm install --package-lock-only`) | integration commit |

## Resolved by merged code (no action)
- b-to-a "camera fit should include verticalScale" and d-to-a "max height is now metres": Lane A's fit uses the core's building tops × verticalScale × UNITS_PER_METRE.
- d-to-b "heights are metres": Lane B's shader multiplies metres by `uVScale`.

## Open, routed to Phase 2 (after Gate 1)
- **a-to-b:** use `city.stride` instead of the literal 7 (Lane B).
- **a-to-c:** optionally fade subway ribbons beyond the plane rect (Lane C).
- **b-to-a:** first frames render before the camera fit (t=0.5s shows an empty canvas); hold the first frame until fit + data (Lane A, with F2 loading screen).
- **c-to-a:** publish the fit zoom on the camera for the √zoom ribbon width; wire the entrance `progress` drop into the intro timeline (Lane A).
- **d-to-b / d-to-i / b-to-d:** four §2.5 landmark points sit 8–17 m off their tower footprints (30 Rock, 30 HY, 270 Park; One WTC still matches). Fix the coordinates before B4 markers; needs a source check (Dhruv or an allowed source).
- **f-to-i #2:** self-host Inter Tight + JetBrains Mono (`/fonts/`, also needed as `.ttf` for drei `<Text>` in B4).
- **g-to-i / g-to-f:** wire `@dhruv/globe` into the app (`apps/web` dependency, `transpilePackages`, `@source`, a dev route) when it gets mounted (Phase 3), or earlier if Dhruv wants a `/dev/globe` preview.
