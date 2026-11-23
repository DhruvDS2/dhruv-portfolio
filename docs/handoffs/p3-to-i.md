# P3 → I (accessibility pass + test suite + `npm run verify`, 2026-11-22): PAUSED (city final run)

Branch `lane/p3-a11y-tests`. `next` @31299f8 is merged in, and `npm run check` passed after the merge. No new dependency, no package.json or lockfile edit, nothing in `components/pages/**`, `content/*` or `packages/city/**`.

## Done
- **Bullet-ink rule (accepted by I):** `packages/ui/src/ink.ts`. The letter is white or #0B0B0B, whichever contrasts more with the fill, and every GTFS colour comes out at 5.0:1 or better. `RouteBullet` and the ride HUD's `routeSign().ink` both use it. Lane I updates DESIGN.md §2/§4 at merge.
- **Focus fixes:**
  - **StationFocus fallback:** the timer is now cancelled on `station:fold-end`, and it never takes focus the user has moved since. Before, it pulled focus back to the h1 about 2 s after a trip.
  - **Back to the map:** a keyboard trip back to the map focuses the zone key you left. A pointer trip parks focus on `#content`.
  - **Bug (b), the Esc zone key off-screen:** not reproduced on the merged build. `docs/screens/p3/probe-esc.mjs` shows scrollY 0 and the key at y 832–868 of 900. The likely cause was the old fallback stealing focus back to the h1. The keyboard spec still needs a re-run to confirm.
  - **Phone sheet:** the open sheet collapses when focus leaves it.
  - **Zone keys:** they sit above the phone sheet, and the hint has a solid backing.
  - **Fixed bars:** `html` scroll-padding keeps focused elements out from under the fixed bars.
- **Other fixes:** the map canvas is aria-hidden. The footer's label and href come from content/pages.ts `footer.backToMap` (P2's request).
- **Suites written:** `tests/{helpers,smoke,nowebgl,nojs,reduced-motion,keyboard,a11y}.spec.ts`, alongside T4's `travel.spec.ts`.
  - **Run so far:** reduced motion 4/4. Keyboard was 7/9 before the fixes above.
  - **Not run yet:** smoke, no-WebGL, no-JS and a11y.
  - **verify:** `scripts/verify.mjs` has been run with its data steps only, offline, and those passed.

## Left (after the city lanes merge)
1. Update the keyboard, home and travel tests for the final run:
   - the one-screen home with no index below the hero (`nojs` and `keyboard` expect `.sg-index__open`);
   - the light/dark toggle in the nav (Tab order);
   - the new travel camera.
2. Run the whole suite on a production build, then `node scripts/verify.mjs --owner p3` end to end, Lighthouse included.
3. Write `docs/gates/a11y-1122.md` and capture `docs/screens/p3/shots.mjs`.
4. Requests:
   - **Root package.json:** add `"verify": "node scripts/verify.mjs"`.
   - **Scroll margins:** P2 can trim the anchors' `scroll-mt-*` by about 80px (they now add to the scroll-padding).
5. PROGRESS line, to finalise once the runs are done:
   `- **P3 a11y + tests:** bullet letters ≥ 4.5:1 (ink.ts), keyboard path fixes (h1 focus fallback, focus back on the zone key, sheet, scroll-padding), canvas aria-hidden; Playwright suite (smoke, no-WebGL, no-JS, reduced motion, keyboard, a11y) + scripts/verify.mjs.`
