# Lane G → Lane I

From branch `lane/g-g1-g2` (G1 + G2). `@dhruv/globe` exists as TS source in `packages/globe/`
but isn't wired into the workspace or the app yet. None of these block G1–G2; they're needed
before anything imports the globe (G3–G5, Phase 3).

## Wire @dhruv/globe into the app
- **File(s):** `apps/web/package.json`, `package-lock.json` (via install), `apps/web/next.config.ts`
- **Change:**
  1. `apps/web/package.json` → `dependencies`, next to `"@dhruv/city": "*"`:
     ```json
     "@dhruv/globe": "*",
     ```
  2. From the repo root: `npm install` (creates the `node_modules/@dhruv/globe` workspace link and
     adds the package to `package-lock.json`). No new third-party packages: its peers (react, three,
     @react-three/fiber, @react-three/drei) are already app dependencies.
  3. `apps/web/next.config.ts`:
     ```ts
     transpilePackages: ["@dhruv/ui", "@dhruv/skyline", "@dhruv/city", "@dhruv/globe"],
     ```
  4. The globals.css `@source` line and a dev route are Lane F's files: see `g-to-f.md`.
- **Why:** lets the app (and the screenshot harness) import `<Globe>`.
- **Blocking?** no. Meanwhile G2 was verified with a throwaway static page (see `docs/screens/g2/perf.json`).

## Optional: npm script for the land mask
- **File(s):** root `package.json`
- **Change:** add a script, deliberately *not* chained into `npm run data` (it needs a Python venv):
  ```json
  "data:landmask": ".venv-landmask/bin/python scripts/data/build-landmask.py"
  ```
  Setup is in the script header (`python3 -m venv .venv-landmask && .venv-landmask/bin/pip install global-land-mask==1.0.0 numpy`).
- **Why:** makes the output reproducible from a named command. The output is committed, so builds never need it.
- **Blocking?** no.

## Optional: ignore the land-mask venv
- **File(s):** root `.gitignore`
- **Change:** add `.venv-landmask/`
- **Why:** Python ≥ 3.13 venvs already contain their own `.gitignore` (`*`), so it's untracked today; this covers older Pythons.
- **Blocking?** no.

## Docs: the point count in CITY-BUILD.md §3 Lane G
- **File(s):** `docs/CITY-BUILD.md` (Lane G, G2)
- **Change:** "a 1.25° land grid from `global-land-mask` gives about 15k points" →
  "a 1.25° land grid from `global-land-mask` gives 9,627 points (288 × 109 cells, 78°N → 58.25°S, the Metro3D mock's grid; it leaves out the high Arctic and Antarctica)".
- **Why:** measured. The script reproduces the mock's grid bit for bit (9,627 cells). The full 90°N → 90°S grid at 1.25° would be 13,752 cells, so "about 15k" assumed Antarctica and the Arctic were included. If Dhruv wants them, it's two constants in `build-landmask.py` (`ROWS`, `LAT_TOP`) and the mock check has to be skipped (`--mock ''`).
- **Blocking?** no.

## Ownership note: apps/web/public/data/landmask.json
- **File(s):** `docs/CITY-BUILD.md` §0.1 / Lane D
- **Change:** none needed in code. §0.1 says `apps/web/public/data/*` is written only by Lane D, while §3 gives `landmask.json` to Lane G. I wrote only `landmask.json`, and I checked that no Lane D script deletes or rewrites files in that folder. Consider adding "(except `landmask.json`, Lane G)" to §0.1.
- **Blocking?** no.
