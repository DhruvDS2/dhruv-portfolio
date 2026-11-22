# Lane D → Lane I

## Wire stats.mjs into `npm run data`
- **File(s):** `package.json` (root), `scripts.data`
- **Change:** append the stats step after the orientation check:
  ```json
  "data": "node scripts/data/fetch.mjs && node scripts/data/build-city.mjs && node scripts/data/build-subway.mjs && node scripts/data/build-boroughs.mjs && node scripts/data/check-orientation.mjs && node scripts/data/stats.mjs"
  ```
  Optionally also a standalone `"data:stats": "node scripts/data/stats.mjs"`.
- **Why:** D1 asks for `stats.mjs` to run with the pipeline (height distribution and §2.5 landmark matches, shared with B1). It reads only local files (city.bin, plus `data-raw/buildings.geojson` when present) and exits 0, so it can't break the pipeline.
- **Blocking?** No. It runs standalone: `node scripts/data/stats.mjs`. Output for D1 is in `docs/screens/d1/stats.txt`.

## Screenshot harness renders a blank canvas when it starts its own dev server
- **File(s):** `scripts/shots.mjs` (base URL), or `apps/web/next.config.ts` (`allowedDevOrigins`)
- **Change:** either set `base = \`http://localhost:${port}\`` instead of `http://127.0.0.1:${port}` in shots.mjs (line ~226), or add `allowedDevOrigins: ["127.0.0.1"]` to next.config.ts. The first keeps the config untouched.
- **Why:** Next 16 dev blocks dev resources requested from the `127.0.0.1` origin. The dev log says "Blocked cross-origin request to Next.js dev resource /_next/hmr from "127.0.0.1"… add it to allowedDevOrigins". The page never hydrates, so `npm run shots -- --task <id> --port N` gives **0 draw calls and an empty canvas** on every lane. I reproduced it twice with `--port 3110`, and again with a plain Playwright load of `http://127.0.0.1:3111/` (no canvas after 20 s) versus `http://localhost:3111/` (renders). The baseline only worked because it used `--url http://localhost:3000`.
- **Blocking?** No. For d1 I started my own `next dev -p 3111` and ran `npm run shots -- --task d1 --url http://localhost:3111`. Other lanes probably hit the same thing.

## §2.5 landmark coordinates: four points fall outside their tower's footprint
- **File(s):** `docs/CITY-BUILD.md` §2.5 (and later `src/data/landmarks.ts`, Lane B)
- **Change:** re-check the lat/lon of `owtc`, `30rock`, `30hy` and `jpmc` against a real source. Each lies in the street 8–17 m from the nearest footprint, so the B1 rule ("footprint containing the point, else nearest centre ≤ 60 m") gives:
  - **owtc:** still the right building (BIN 1088469, named "Tower 1 World Trade Ctr" in the data; outline 8.3 m away).
  - **30rock:** a 3.7 m structure (BIN 1090166). The footprint the data names "RCA Building" (BIN 1076262, 254.4 m) is 14.2 m away.
  - **30hy:** a 47.2 m building (BIN 1090391). An unnamed 385.6 m footprint (BIN 1088961, built 2018) is 17.7 m away; whether that's 30 Hudson Yards needs a source check.
  - **jpmc:** nothing within 60 m. The closest outline is BIN 1091010, 17.3 m away: unnamed, 700 ft / 213.4 m, `last_status_type` "Initialization", `construction_year` 2023. The data may not reflect the finished tower; I can't verify that offline.
- **Why:** Lane B's landmark markers and B5 model swaps will attach to the wrong box otherwise.
- **Blocking?** No. Lane D doesn't own §2.5. The details are in `docs/screens/d1/stats.txt`.

## `npm run check` can't pass in the dp-d worktree: iCloud evicted files in node_modules
- **File(s):** none in the repo; it's the environment (`~/Desktop` is iCloud-synced with storage optimisation).
- **Change:** have the human, or a lane allowed to, make the worktree's files local again, e.g. Finder → "Keep Downloaded" on `~/Desktop/dp-*`, or `npm ci` in the worktree. Better: move the worktrees out of `~/Desktop`. I'm not allowed to run `npm install` or force iCloud downloads, so I didn't try.
- **Why:** `next build` fails in `apps/web/src/app/globals.css` with `TypeError: B.default.CachedInputFileSystem is not a constructor` (`@tailwindcss/node`). `ls -lO node_modules/enhanced-resolve/lib/CachedInputFileSystem.js` shows `compressed,dataless`, and `require("enhanced-resolve").CachedInputFileSystem` returns an empty object instead of a class.
  - 523 files under dp-d's `node_modules` are dataless. So are some tracked files (e.g. `scripts/data/build-subway.mjs`, DESIGN.md, docs/HERO-NYC.md), and master's node_modules has them too.
  - `npm run typecheck` passes (exit 0). Lane D's changes are data, scripts and docs only and can't affect the CSS build.
- **Blocking?** It blocks DoD item 1 (`npm run check`) for D1, and probably for every lane on this machine. Please re-run `npm run check` on `lane/d-d1` after the files are local. Everything else for D1 is done.
