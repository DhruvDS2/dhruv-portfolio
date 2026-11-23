# P4 → I: deploy prep (no deploy)

**Nothing was deployed.** No Vercel project, no `vercel` CLI, no account, no secret read or set,
no new package, no push. Branch `lane/p4-deploy-prep` (`next` @31299f8 merged in). Don't merge it
as-is into `master`; it goes through `next` like every lane.

## 1. What changed
| File | Change |
| --- | --- |
| `apps/web/vercel.json` (new) | `framework: nextjs`, `installCommand: cd ../.. && npm ci`, `buildCommand: NEXT_TELEMETRY_DISABLED=1 npm run build`. It's in `apps/web` because Vercel's Root Directory must be `apps/web`. No data step and no GitHub fetch. |
| `apps/web/next.config.ts` | Added `headers()` only. `transpilePackages` and `reactStrictMode` are untouched. |
| `.env.example` | Production comments: build vs runtime, the Vercel scopes, GITHUB_* local-only. |
| `docs/INTEGRATIONS.md` | Fixed the stale "the build fetches GitHub" line (decision 38). Points to DEPLOY.md. |
| `docs/DEPLOY.md` (new) | Preconditions, Vercel settings, env table, caching, security/CSP, the `.bin` finding, Analytics later, local verification, post-deploy smoke list, rollback. |

## 2. Requests for Lane I (files P4 may not edit)
1. **`apps/web/package.json`:** add `"engines": { "node": "22.x" }`. Vercel reads `engines` from the Root Directory and it overrides the dashboard. vercel.json can't pin Node and Vercel doesn't read `.nvmrc`. DEPLOY.md §2.3 also says to set 22.x in the dashboard.
2. **PROGRESS.md** (one line): `- Nov 22 · P4 deploy prep: apps/web/vercel.json (Root Directory apps/web, offline build), next.config headers() (cache /data 1h+SWR, poster/og 1w, fonts 1y; nosniff, Referrer-Policy, Permissions-Policy, X-Frame-Options, CSP Report-Only, 0 violations), .env.example, docs/DEPLOY.md. Nothing deployed.`
3. **TASKS.md M3:** leave "Domain, Vercel deploy and Vercel Analytics" unticked. Only the prep is done.
4. When P3's `npm run verify` lands, DEPLOY.md §2.1 already names it as the gate. No change needed.

## 3. Verified (DEPLOY.md §8 has the tables)
- `npm run check`: pass.
- `curl -I` under `next start -p 3144` (shared lock, not 3200, stopped by port, lock removed): every header on `/`, `/about`, `/data/city.bin`, `/data/subway.json`, `/data/globe.bin`, a `/_next/static` chunk (still Next's `immutable`), `/poster/desktop.webp`, `/og.png` and `/fonts/…ttf`.
- **`.bin`:** served as `application/octet-stream` and not compressed. city.bin goes out at 1,388,809 B, where gzip would be 1,120,458 and brotli 999,191; subway.json is gzipped by the server. Vercel's MIME list (docs, not checked live) also skips octet-stream. Fix is P6's stretch task (pre-gzip + `DecompressionStream`). DEPLOY.md §6 has the numbers.
- **CSP Report-Only, production only:** 0 reports, checked in Playwright Chromium (GPU) on `/`, a ride to Experience, `/about` (globe) and `/projects/faxtract`, then `/` and `/about` with WebGL off. Channels: the document's `securitypolicyviolation` event, the page console, every worker console. Positive controls (cross-origin image and fetch, plus a fetch from a `blob:` worker) are all caught. The scripts were ad hoc and not committed. A permanent `tests/csp.spec.ts` would be a P3-style follow-up if wanted.
- **vercel.json:** parsed as JSON, its keys matched against Vercel's documented properties, and the equivalent commands run locally. It can't be exercised without the CLI.

## 4. GO WIDE defaults taken (all reversible in next.config.ts)
- Poster and OG cache a week with SWR, not immutable, because `npm run poster`/`og` rewrite the same names. Fonts are a year and immutable, with a rule that a new font gets a new name.
- `/data/*`: the brief's safe default (`max-age=3600, stale-while-revalidate=86400`). Content-hashed names are proposed in DEPLOY.md §4, not built.
- `X-Frame-Options: DENY`. Nothing frames the site.
- No HSTS: Vercel sends its own. Add `includeSubDomains`/`preload` only once the domain is final.
- No `report-to` endpoint; violations show in the console only.
- Previews of `lane/*` branches aren't disabled. DEPLOY.md §3.1 shows the optional `git.deploymentEnabled` setting.
- The local build ran on Node 24.16.0; `.nvmrc` and Vercel say 22.

## 5. FOR DHRUV (before a deploy; DEPLOY.md §2–3)
- Decide the domain. Then change `SITE_URL` in `lib/seo.ts` and `sayHiPage.askAi.siteUrl` in `content/pages.ts`, and add the domain in Vercel.
- Create the Vercel project from the dashboard with:
  - Root Directory `apps/web`;
  - "Include files outside the Root Directory" on;
  - Node 22.x;
  - Production Branch `master`.
- Env vars are optional: Spotify and Upstash runtime vars, Sensitive, only if he wants those routes live (no page calls them today). Don't put GITHUB_* in Vercel.
- Vercel Analytics: the two steps are in DEPLOY.md §7, for when he wants it.
