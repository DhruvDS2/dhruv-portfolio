# CITY + TRANSITIONS FINAL RUN: gate report (Nov 22, 2026, 21:15)

`next` @c17c5e4 (all five lanes merged: C1 scope, C5 home + theme, C4 travel, C2 close-up + perf, C3 landmarks; plus P3 QA). `master` untouched. Never blocking (GO WIDE). Spec: docs/CITY-FINAL-RUN.md. Decisions: docs/gates/decisions.md #46–64.

## Screens (production build, `next start`, GPU Chromium; no console errors on any view)
- Dark: ![dark](city-final/grid-dark.png)
- Light: ![light](city-final/grid-light.png)

Each grid: overview · close-up at About (Times Sq) · close-up at Experience (Wall St) · the split mid-ride (side view) · the swoop (mid-rejoin) · the page reveal (mid-fold) · mobile 390×844 overview + mid-ride.
- MP4 (dark): [city-final/trip-dark.mp4](city-final/trip-dark.mp4), home → About → Experience → back (Esc), no console errors.
- Per-lane captures: docs/screens/c1, c2, c3, c4, c5, p3 on `next`.

## Gate checks
| Check | Result |
|---|---|
| 60 fps desktop during travel | ✅ 58–60 (C4), 59.7 (C2), 60 at vsync with the crown bloom (C3) |
| > 45 fps mobile (390×844) | ✅ 59.4 during a trip (C2), 60 at rest |
| Draw calls < 50 | ✅ 28 at rest (desktop + mobile, this run); trip max 47 with a crown in view (C3), 41 without |
| Lighthouse mobile ≥ 85 on `/` | ✅ before 92 → after **94** (median of 3: 72 cold, 94, 95; TBT 2.1 s / 286 / 256 ms). `/about` 89 (89, 92, 78). a11y 100, BP 100, SEO 100 on both. Machine load 4.3 → 11–16 during the runs (iCloud's fileproviderd/bird busy); the "before 71" (decision 55) was a cold-run outlier, re-measured at 92 by C2 |
| Home can't scroll (document height = viewport) | ✅ tests/home.spec.ts at 1440×900 and 390×844 (part of 52/52) |
| Lines hidden at rest | ✅ pixel check in tests/home.spec.ts (P3) |
| Playwright suite | ✅ 52/52 against the production preview (smoke, no-WebGL, no-JS, reduced motion, keyboard, a11y + axe both themes, home, travel) |
| `npm run check`, data rebuilds byte-identical | ✅ |

## Delivered (decisions in the run)
1. Scope: Manhattan Battery → 110th St (29,650 buildings, 0.77 MB gz), haze of 5,898 real out-of-scope footprints (C1).
2. Home = one screen; light/dark toggle (no flash, remembered, follows the OS until chosen) (C5).
3. Lines only during a trip (C4).
4. Travel = layer split: separate → ride (route draws, train light, HUD) → rejoin + one bezier swoop → dive → fold; back = unfold → pull out (C4). About→Experience 6.64 s desktop / 6.07 s phone.
5. Close-ups: facade windows (38% night / 5% day), 29,114 street lights + 3,586 car lights from NYC street data, fog, 25 tiles, adaptive DPR (C2).
6. Lit landmarks + soft bloom on 4 crowns only, `?landmarkGlow=0` (C3).
7. Light / dark everywhere incl. page reveal (C5 + each lane's materials).

## Gaps and open items (none blocking)
- **Bloom over labels:** the About slab covers the Empire State crown at the overview; One WTC's label marker covers its beacon (C3 handoff §5).
- **Bloom class:** postprocessing BloomEffect via C4's render hook instead of `<SelectiveBloom>` (decision 64): same library; SelectiveBloom's mask washed out the city shaders.
- **Light overview contrast:** white/grey buildings sit close to the light background at the overview; THEME.light tuning (C5) could deepen the land or side tones.
- **Street/car lights** read only in close-ups (by design: tiny, dim, pixel-sharp); a tad brighter at night would help in the side view.
- **Trip draw calls** peak at 47 of 50 with a crown in view.
- **Poster** is still the night image in light mode (needs `npm run poster` once the light look is final).
- **Perf follow-up:** the zones' `edgeSegments` long task (C2's note); Lighthouse variance on a busy machine (one cold run at 72).
- **Data defaults:** the three 110th St stations stay dropped (Dhruv); nothing across the Hudson (NJ isn't in NYC Open Data).
- **From Dhruv later:** content for the [PLACEHOLDER]s (after this gate), the domain (before launch).

## Preview
```
cd ~/personal-projects/dhruv-portfolio/.worktrees/dp-int && npm run build && npm run start -w @dhruv/web -- -p 3200
```
Already running at http://localhost:3200 (this build). `?theme=light` for one visit; `?landmarkGlow=0` to see the crowns without bloom.
