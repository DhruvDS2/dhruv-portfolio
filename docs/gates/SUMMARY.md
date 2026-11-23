# GO WIDE summary: Nov 21, 2026, written 22:05 (usage limit reached; run stopped early)

## Merged into `next` (master is frozen at 0ae6e65 = parts 1, 2, 4)
- `4a4f55e` Phase 0: zones v2 + station dive + pages + globe v2 contracts and stubs; run docs; decisions.
- `cd32b8c` part 5: landmark labels + outer-borough scenery.
- `c8d8d55` harness `--path`; `dec3fed` PhoneNav stub.

## Done on lane branches, NOT yet merged into `next`
Suggested merge order:
1. `lane/zh-content` (09ff50c)
2. `lane/zd-zone-data` (f69a527)
3. `lane/zc-project-line` (bc853d8)
4. `lane/s3-page-shell` (7abfd40)
5. `lane/s2-page-layer` (c220a79)
6. `lane/pa-pages-about` (84017c1)
7. `lane/pb-pages-work` (126f284)
8. `lane/f-f2` (00be59c; ccd1452 is an optional typeRoots workaround)
9. `v1/p3-iconic` (b0fe164)

Merge each branch, not the dp-b worktree, which is in a messy state.
- PA and PB use local content shims: swap them to `content/pages.ts` after zh merges.
- Apply the handoffs in `docs/handoffs/*-to-i.md`.

## Still running / not started
- **S5 phone is done** on `lane/s5-phone` (cef8b57, 3aea2fa): portrait framing, touch gestures without scroll hijack, the PhoneNav bottom sheet, `useSwipeBack`, 60 fps at both phone sizes, desktop pixel-identical. Merge it after f-f2 and s3; then apply docs/handoffs/s5-to-i.md (mount PhoneNav, hide the top nav on phones) and rerun its strips on `next`.
- **Not started:**
  - the ride run (save your prompt as docs/RIDE-RUN.md; T1–T4)
  - the Staten Island scenery lane (you rejected the skip)
  - globe v2 G1–G4 (npm Natural Earth approved)
  - zones Lane E
  - map part 6
  - the mobile console error + 53-draw-call spike investigation
  - fallback image, tests/verify, SEO, accessibility, deploy prep
- **Blocked:** S1 and S4 (need the ride lanes).

## Decisions without you
- docs/gates/decisions.md #1–14 (on `next`). You approved #2–9, Downtown Brooklyn/LIC ≥ 20 m, /life = 77 St (6) and the globe npm fallback.
- S2 made gsap an injected option, to keep 27 KB gz off every page.
- PB moved `/projects/[slug]` into `(sections)` (same URL).

## Environment (read this first)
- **Worktrees** now live in `.worktrees/`; git links are repaired.
- **iCloud-offloaded files read as EMPTY, with no error.**
  - `.git` had 714 offloaded objects, 541 at 22:04 and falling after a `brctl download` request.
  - The main `node_modules` is now a symlink to `node_modules.nosync` (a healthy clone). The old one is parked as `node_modules.offloaded-2026-11-21`; delete it when you like.
- **Retired:** `dp-i` was removed; a `dp-int` attempt hung and was cleaned up.
- **`.git/info/exclude`** now ignores `node_modules.nosync/`, `node_modules.offloaded-*/` and `.worktrees/`.

## Screenshot grid
- Latest `next` state: `.worktrees/_keep/v1-merge-p5/compare.png` (desktop 22 draw calls / 60 fps; mobile 22 with a 53 spike / 49 fps, 1 console error).
- Per-lane grids are in each lane's `docs/screens/<lane>/` on its branch.

## Preview `next` locally
```
cd ~/Desktop/dhruv-portfolio/.worktrees/dp-zd && git switch next && npm run dev -w @dhruv/web -- -p 3200
```
Then open http://localhost:3200. dp-zd's own work stays committed on `lane/zd-zone-data`.
