# Lane A → Lane I (integrator)

## Harness renders a blank page when it starts its own dev server
- **File(s):** `scripts/shots.mjs` (or `apps/web/next.config.ts`)
- **Change:** use `http://localhost:${port}` instead of `http://127.0.0.1:${port}` as `base` (and in `waitHttp`). Alternative: `allowedDevOrigins: ["127.0.0.1"]` in next.config.ts.
- **Why:** Next 16 blocks cross-origin dev resources from `127.0.0.1` ("Blocked cross-origin request to Next.js dev resource"). The client never boots, so every app capture is empty and perf.json says 0 draw calls (seen on `--port 3120`). The baseline worked only because it used `--url http://localhost:3000`.
- **Blocking?** no. Lane A ran its own `next dev -p 3121` and used `--url http://localhost:3121`.

## Plane-edge alphas as shared constants
- **File(s):** `packages/city/src/constants.ts`
- **Change:** add `planeEdgeL1: 0.16, planeEdgeL2: 0.18` to `COLORS` (preview.html's plane strokes; DESIGN.md `--layer-line` 0.16–0.22).
- **Why:** GridPlane now draws each layer's outline, like the mock. The values live as local `PLANE_EDGE_L1/L2` in `City.tsx` until then; swap them for `COLORS.*` once this lands.
- **Blocking?** no.
