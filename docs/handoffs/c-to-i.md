## Harness: self-started dev server renders a blank canvas (127.0.0.1 is blocked)
- **File(s):** `scripts/shots.mjs` (or `apps/web/next.config.ts`)
- **Change:** use `base = \`http://localhost:${port}\`` instead of `127.0.0.1` when the
  harness starts `next dev`. The alternative is
  `allowedDevOrigins: ["127.0.0.1"]` in next.config.ts.
- **Why:** Next 16 dev logs "Blocked cross-origin request to Next.js dev resource
  /_next/hmr from 127.0.0.1". Loaded from 127.0.0.1, the page never hydrates: no
  `<canvas>`, and perf.json reports 0 draw calls. The baseline only worked because it
  used `--url http://localhost:3000`.
- **Blocking?** no. Workaround used for `docs/screens/c-phase1/`: start
  `next dev -p 3141` in the worktree, then run
  `npm run shots -- --task c-phase1 --url http://localhost:3141 --variants ...`.

## Harness evidence hooks (dev only, already in SubwayLines.tsx)
- `?subwayZoom=6[&subwayAt=lon,lat]` sends the same ctrl+wheel a user would, through
  CameraRig's own handler. It zooms 6× toward Lexington Av / 51 St (default) or the
  given point about 1.2s after load, and again after a refit.
- `?subwayXray=1` lifts the subway in front of the L2 buildings, so bundling can be
  checked under Midtown.
- Both are dead in production (`process.env.NODE_ENV`). A built-in `--zoom` option in the
  harness would make the first one unnecessary.

## Decision needed: route colours
- `subway.json` colours come from the MTA GTFS `routes.txt` (e.g. 1/2/3 `#D82233`,
  4/5/6 `#009952`, A/C/E `#0062CF`, L `#7C858C`). DESIGN.md lists the older official
  palette (`#EE352E`, `#00933C`, `#0039A6`, `#A7A9AC`, ...), and the nav bullets use
  DESIGN.md's. Should `build-subway.mjs` (Lane C) map route ids to the DESIGN.md hexes,
  with Lane D then regenerating `subway.json`? Or should DESIGN.md adopt the GTFS values?
  Nothing has changed yet.
