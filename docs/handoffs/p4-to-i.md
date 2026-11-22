# P4 → I: deploy prep (PAUSED, usage limit, Nov 22). Nothing was deployed.

- **Done (research only, no files changed yet):**
  - Vercel needs Root Directory = `apps/web`, so the vercel.json goes in `apps/web/vercel.json` with `installCommand: cd ../.. && npm ci` and `buildCommand: NEXT_TELEMETRY_DISABLED=1 npm run build`. "Include files outside the Root Directory" must stay on.
  - vercel.json can't pin Node. Lane I should add `"engines": {"node": "22.x"}` to apps/web/package.json, or Dhruv sets 22.x in the dashboard.
  - Install is safe: the lockfile has no install scripts and already has the Linux swc/oxide/lightningcss binaries.
  - Headers go in next.config `headers()`: Next 16's docs allow Cache-Control on public/ files, and `next start` can verify them. `.bin` is application/octet-stream, which isn't compressible for Next's `compression` or (from memory) Vercel. The fix is to pre-gzip and use `DecompressionStream` in packages/city (not P4's files).
  - CSP-RO needs `script-src 'self' 'unsafe-inline' blob:` and `worker-src 'self' blob:`. troika uses blob workers and `importScripts(blob:)`.
  - Env: GITHUB_* is local only (`npm run data:github`). SPOTIFY_* and UPSTASH_* are optional runtime vars for routes that no mounted UI calls yet.
- **Left (all of TASK 1–7):** write apps/web/vercel.json, next.config `headers()` (data `public, max-age=3600, stale-while-revalidate=86400`; fonts 1y immutable; poster/og 1 week; nosniff, Referrer-Policy, Permissions-Policy camera/mic/geo off, X-Frame-Options DENY; optional CSP-RO, prod only, checked with Playwright), the .env.example comments, docs/DEPLOY.md and the INTEGRATIONS.md fix (it still says `npm run build` fetches GitHub; decision 38 changed that). Then run `npm run check` and `curl -I` under `next start` (dev-server lock; P3 held it at pause time, never port 3200).
- **PROGRESS line (when finished):** `P4: deploy prep (apps/web/vercel.json, next.config headers, .env.example, docs/DEPLOY.md); nothing deployed.`
