## Screenshot harness: 127.0.0.1 is blocked by Next 16 dev
- **File(s):** `scripts/shots.mjs` (or `apps/web/next.config.ts`)
- **Change:** when the harness starts its own `next dev`, open `http://localhost:${port}/` instead of `http://127.0.0.1:${port}/`. The alternative is `allowedDevOrigins: ["127.0.0.1"]` in next.config.ts.
- **Why:** Next 16 blocks cross-origin dev resources: the dev log says `Blocked cross-origin request to Next.js dev resource /_next/hmr from "127.0.0.1"`. The HMR socket fails, the page keeps reloading, and the canvas never mounts. `--task b2 --port 3130` gave **0 draw calls** and an empty hero at every timestamp.
- **Blocking?** no. Workaround used for every Lane B capture: start my own `next dev -p 3131` and pass `--url http://localhost:3131/`.

## Gate 1 note: the base yaw looks straight up the avenues
- **File(s):** none (decision input for the Gate 1 packet)
- **Change:** none requested. Possibly add a Gate 1 question: "Keep yaw −32°, or turn it ~15° or more off the street grid so blocks show two side faces like the groma reference?"
- **Why:** the dominant footprint rotation in city.bin is −28.4° (area-weighted, mod 90°), so Manhattan's avenues have a bearing of ~28° and the camera heading is 32°. Grid-aligned blocks therefore show the top, a large camera-facing front and only a thin sliver of the second side face. At the committed default the city region measures about 15% top, 20% front (sideB) and 2.5% oblique face (sideA). This is why B2's "three distinct values on every block" is only partly met. Side effect: subway ribbons on L1 show through the avenue canyons.
- **Blocking?** no.

## Export LANDMARKS from @dhruv/city (when B4/E need it)
- **File(s):** `packages/city/src/index.ts`
- **Change:** `export { LANDMARKS } from "./data/landmarks"`
- **Why:** the §2.5 list now lives in `src/data/landmarks.ts` as `LandmarkDef[]`, but nothing outside the package can import it yet (`CityProps.data.landmarks`).
- **Blocking?** no. Nothing imports it today.

## Add "jpmc" to `LandmarkDef.model` (v1 part 3)
- **File(s):** `packages/city/src/types.ts`
- **Change:** `model?: "esb" | "chrysler" | "owtc" | "432park" | "vanderbilt" | "flatiron" | "jpmc"`, then set `model: "jpmc"` on the 270 Park entry in `src/data/landmarks.ts`.
- **Why:** part 3 models 270 Park Avenue too (Dhruv's list). The builders in `scene/landmarks/models.ts` are keyed by landmark id, so nothing is blocked; the union just doesn't describe it yet.
- **Blocking?** no.
