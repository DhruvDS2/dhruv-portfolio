# DEPLOY: the Vercel checklist

> **Nothing has been deployed.** Lane P4 (Nov 22, 2026) prepared the config and this checklist
> only. No Vercel project exists, the `vercel` CLI was never run or linked, no account was made
> and no secret was read or set. Deploying is Dhruv's call, from the Vercel dashboard (TASKS M3).

## 1. What's in the repo

| File | What it does |
| --- | --- |
| `apps/web/vercel.json` | The build settings. It's in `apps/web` because Vercel reads vercel.json from the project's **Root Directory**, which has to be `apps/web` (§3). |
| `apps/web/next.config.ts` → `headers()` | Every response header: caching (§4) and security (§5). |
| `.env.example` | Each env var, whether it's build or runtime, and the Vercel scopes (§3.2). |

`apps/web/vercel.json`:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "installCommand": "cd ../.. && npm ci",
  "buildCommand": "NEXT_TELEMETRY_DISABLED=1 npm run build"
}
```

- **Install** runs from `apps/web`, so it `cd`s to the repo root and runs `npm ci` against the one root `package-lock.json`. That installs every workspace (`packages/*` ship TS source that Next compiles). The lockfile has no install scripts and already lists the Linux binaries (`@next/swc-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`, `lightningcss-linux-x64-gnu`). So the install only downloads registry tarballs: no postinstall downloads, and no SWC wasm fallback fetched during the build.
- **Build** is `next build` (the `apps/web` `build` script) with Next's telemetry off, so the build makes no network calls (RULES: builds never hit the network). There's no data step and no GitHub fetch: the site builds from the committed `apps/web/public/data/*` and `apps/web/src/content/generated/github.json`. `npm run data` and `npm run data:github` stay local (decision 38). Next's build already type-checks; `npm run verify` is the pre-deploy gate (§2).
- **Why the headers aren't in vercel.json:**
  - On Vercel, the next.config headers are compiled into the deployment's routes and applied at the CDN, `public/` files included. Next 16's docs allow `Cache-Control` on anything except its own hashed `/_next/static` assets.
  - `next start` serves exactly the same headers, so they can be checked locally with `curl -I` (§8), and the site stays portable to another host.
  - vercel.json headers would apply only on Vercel and can't be tested locally.
- **Why there's no Node version in it:** vercel.json has no Node field for Next.js projects. Pin it with `engines` (§2.3) and the dashboard (§3).

## 2. Preconditions (all of these before the first deploy)

1. **`npm run verify` is green.** Lane P3 is adding it. Until it lands: `npm run check`, plus `npm test` against a running `next start`.
2. **The domain is decided.** Then change it in exactly these places and nowhere else:
   - `apps/web/src/lib/seo.ts` → `SITE_URL` (today `https://example.com`, decision 34). metadataBase, canonicals, `sitemap.xml`, `robots.txt` and the JSON-LD all read it.
   - `apps/web/src/content/pages.ts` → `sayHiPage.askAi.siteUrl` (today `[PLACEHOLDER]`, decision 43).
   - Then add the domain in Vercel → Project → Settings → Domains, and run `npm run check`.
3. **Node 22** (`.nvmrc`):
   - `apps/web/package.json` gets `"engines": { "node": "22.x" }`. This is requested from Lane I, since package.json is frozen for lanes. Vercel reads `engines` from the Root Directory's package.json, and it overrides the dashboard setting.
   - Also set the dashboard's Node.js Version to 22.x (§3).
   - The root `engines` (`>=20.9`) doesn't pin anything. Vercel doesn't read `.nvmrc`.
4. **Committed data is current.** `git status` is clean after `npm run data`. Optional: `npm run poster:check`; `npm run og` if the hero changed.
5. **Env vars:** none are required (§3.2).
6. **Licence attribution (decision 80).** The day look's aerial imagery is NYC OTI's 2018 orthoimagery, CC BY 4.0, not public domain. The site must show, wherever the imagery appears (a small credit on the map in light mode and/or the footer):
   - **"Aerial imagery © City of New York (OTI), 2018, CC BY 4.0"**
   - The string is also in `apps/web/public/ortho/index.json` (`attribution`).
   - The Poly Haven and ambientCG textures are CC0 and need no credit.

## 3. Vercel project settings (Dhruv, in the dashboard)

### 3.1 Project

| Setting | Value |
| --- | --- |
| Import | the GitHub repo (Add New → Project). This creates the project and starts a production deploy of the production branch, so do it only once §2 is done. |
| Framework Preset | Next.js (vercel.json says so too) |
| Root Directory | **`apps/web`** |
| Include files outside the Root Directory in the Build Step | **Enabled** (the default). The install and `packages/*` need it. |
| Install / Build Command | leave the overrides off. vercel.json sets both. |
| Output Directory | default (Next.js) |
| Node.js Version | **22.x** |
| Production Branch | `master` (the default branch; RESUME-PLAN §1) |
| Deployment Protection | keep Vercel Authentication on for previews (the default) |
| Optional | to skip preview builds of lane branches, add `"git": { "deploymentEnabled": { "lane/*": false } }` to vercel.json. Check the branch-pattern syntax in Vercel's docs first. |

### 3.2 Environment variables

None are needed to build or run the site. Every feature falls back without them.

| Variable | Read at | Vercel? | Scopes | Without it |
| --- | --- | --- | --- | --- |
| `GITHUB_TOKEN`, `GITHUB_LOGIN` | local `npm run data:github` only | **No** | none | the committed github.json |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` | runtime, `/api/now-playing` (server only) | optional | Production (+ Preview if wanted), Sensitive | the route answers 503. No current page calls it. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | runtime, `/api/guestbook` (server only) | optional | Production (+ Preview if wanted), Sensitive | the route answers 503. No current page renders the guestbook. |

- There are no `NEXT_PUBLIC_*` variables, so nothing is inlined into the client bundle.
- A runtime var change needs a redeploy to take effect.
- Never commit values; `.env.local` is for dev.

## 4. Caching

Set in `next.config.ts`; checked under `next start` (§8).

| Path | Cache-Control | Why |
| --- | --- | --- |
| `/_next/static/*` | `public, max-age=31536000, immutable` (Next's own) | Content-hashed. Next sets this and it can't be overridden, so it's left alone. |
| `/data/*` (city.bin, globe.bin, subway.json, travel.json, zones.json, boroughs.json, landmask.json) | `public, max-age=3600, stale-while-revalidate=86400` | NOT content-hashed: fresh for an hour, then served stale for up to a day while it revalidates. |
| `/poster/*`, `/og.png` | `public, max-age=604800, stale-while-revalidate=86400` | `npm run poster` / `npm run og` rewrite them under the same names, so a week, not immutable. |
| `/fonts/*` | `public, max-age=31536000, immutable` | Rule: a changed font gets a new filename. |
| HTML, `robots.txt`, `sitemap.xml`, `/icon.svg` | Next's defaults | Prerendered pages are cached at Vercel's CDN until the next deploy. |
| `/api/*` | set per route (`s-maxage=…`) | unchanged |

- **Data/JS skew:** for up to about a day after a deploy, a returning browser can pair new JS with an old `/data` file.
  - The readers accept older formats (`parse.ts` reads CTY2 and CTY3), so this is safe today.
  - If a format ever breaks compatibility, use content-hashed names first: for example, the data scripts write `city.<hash>.bin` plus a generated manifest the loaders import. Then `/data/*` can be `immutable` too. Proposed, not built.
- `stale-while-revalidate` is honored by Chromium and Firefox. Other browsers just revalidate after the hour.

## 5. Security headers

On every path (`/:path*`). They're harmless to the WebGL map, the workers and the fonts:

| Header | Value |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` (Next serves JS, CSS and workers with correct types) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()`. Only features Chrome recognizes, so no console errors. Nothing on the site uses them. |
| `X-Frame-Options` | `DENY` (nothing frames the site; `scripts/og.mjs` opens /dev/og directly) |
| `Strict-Transport-Security` | not set here. Vercel adds HSTS on its domains. Add `includeSubDomains`/`preload` only once the domain is final. |

### 5.1 Content-Security-Policy (Report-Only, production builds only)

`Content-Security-Policy-Report-Only` is sent by `next build`/`next start` and Vercel, not by `next dev`: React's dev build needs `eval` and the HMR socket. It logs violations to the browser console and never blocks anything.

```
default-src 'self'; script-src 'self' 'unsafe-inline' blob:; worker-src 'self' blob:;
connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline';
font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- `'unsafe-inline'` scripts:
  - the no-WebGL probe in `<head>` (`components/fallback/detect.ts`) and Next's inline RSC payload.
  - Nonces would force every page to render dynamically. Next's hash-based SRI is experimental.
  - The JSON-LD is `type="application/ld+json"`, a data block that isn't executed.
- `blob:` in `script-src` and `worker-src`: troika-three-text builds its text workers from `blob:` URLs and `importScripts(blob:)` inside them.
- Our own module workers (`new Worker(new URL(...))`) are same-origin `/_next/static` files, so `'self'` covers them.
- `connect-src 'self'`: every runtime fetch is same-origin (`/data/*`, `/fonts/*`, `/api/*`).
  - troika's unicode fallback CDN (`cdn.jsdelivr.net`) is only used for glyphs the font lacks. Label text is ASCII (decision 38), so it's never called. If it ever were, the report would show it.
- The browser check (§8) found **no violations** on `/`, a ride, `/about`, a project page and the no-WebGL path. Positive controls show the harness does catch violations from the page and from a `blob:` worker.
- **To enforce later:** watch the production console for a while, then rename the header key to `Content-Security-Policy`, and add `upgrade-insecure-requests` (it's ignored in Report-Only).
- **Known Report-Only noise:**
  - Vercel's preview toolbar injects `https://vercel.live` scripts and frames on preview deployments. Allow `https://vercel.live` on previews, or turn the toolbar off.
  - Vercel Analytics (§7) is same-origin (`/_vercel/insights/*`) and needs no change.

## 6. Compression of the `.bin` files (known issue; the fix is lane P6's stretch task)

- `.bin` is served as `application/octet-stream`, which is correct for raw bytes.
- `next start` doesn't compress it: it was measured at 1,388,809 B received with `Accept-Encoding: br, gzip` (§8).
- Vercel's CDN also leaves `application/octet-stream` out of its list of compressed MIME types. That's from Vercel's docs, not checked live (localhost only), so confirm on the first deploy (§9).
- JSON is compressed normally.

| File | Raw | gzip -6 | brotli -11 | Sent today |
| --- | ---: | ---: | ---: | --- |
| `data/city.bin` | 1,388,809 B | 1,120,458 B (−19%) | 999,191 B (−28%) | **1.39 MB, uncompressed** |
| `data/globe.bin` | 32,240 B | 15,871 B | 11,673 B | 32 KB, uncompressed |
| `data/subway.json` | 434,370 B | 42,640 B | 31,285 B | compressed by the host |

- **Today:** city.bin costs 1.39 MB on the wire instead of about 1.0–1.1 MB. It's still inside the "city.bin < ~3 MB gz" budget.
- **Fix (lane P6 stretch, `packages/city`):** commit a pre-gzipped `city.bin.gz` and decode it in the loader with `new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()`. That works on any host and saves about 270 KB. Brotli would save about 390 KB, but `DecompressionStream` only supports gzip/deflate in every browser, so gzip is the portable choice.
- **Don't** fake a compressible Content-Type, and don't set `Content-Encoding` on a static file: both break caches and proxies.

## 7. Vercel Analytics (later, not added)

There's no package and no account yet (RULES 18: a new runtime dependency needs a written reason). When Dhruv wants it:

1. `npm i @vercel/analytics -w @dhruv/web`, then enable Analytics in the project's dashboard tab.
2. In `apps/web/src/app/layout.tsx`: `import { Analytics } from "@vercel/analytics/next"`, and `<Analytics />` as the last child of `<body>`.

It's cookieless and same-origin (`/_vercel/insights/*`), so the CSP needs no change. Tick TASKS M3's "Vercel Analytics" only once it's live.

## 8. Verified locally (lane P4)

Run on Nov 22, 2026: `next` @31299f8 merged into `lane/p4-deploy-prep`, then `npm run check` (pass), and `next start -p 3144` under the shared dev-server lock.

**`curl -I`** (the security headers and the Report-Only CSP were on every response below):

| Path | Cache-Control | Content-Type | Notes |
| --- | --- | --- | --- |
| `/`, `/about` | `s-maxage=31536000` (Next's default for prerendered HTML) | `text/html; charset=utf-8` | |
| `/data/city.bin` | `public, max-age=3600, stale-while-revalidate=86400` | `application/octet-stream` | no `Vary: Accept-Encoding`; a GET with `Accept-Encoding: br, gzip` received **1,388,809 B, uncompressed** |
| `/data/globe.bin` | same | `application/octet-stream` | 32,240 B, uncompressed |
| `/data/subway.json` | same | `application/json; charset=UTF-8` | `Content-Encoding: gzip`, 42,640 B |
| `/_next/static/chunks/*.js` | `public, max-age=31536000, immutable` (Next's own, untouched) | `application/javascript` | |
| `/poster/desktop.webp`, `/og.png` | `public, max-age=604800, stale-while-revalidate=86400` | `image/webp`, `image/png` | |
| `/fonts/JetBrainsMono-Medium.ttf` | `public, max-age=31536000, immutable` | `font/ttf` | `Content-Encoding: gzip`, 55,490 B |

**CSP in the browser** (Playwright Chromium with the GPU, as in `playwright.config.ts`). P4's ad-hoc scripts listened on three channels: the page's `securitypolicyviolation` events, the page console, and every worker's console.

| Flow | Result |
| --- | --- |
| `/` until `data-city="drawn"` plus 5 s for labels | 0 reports |
| a ride: Sections nav → Experience (descend, ride, dive, fold) | 0 reports |
| `/about` (globe, globe.bin, landmask, troika labels) | 0 reports |
| `/projects/faxtract` | 0 reports |
| `/` and `/about` with `--disable-3d-apis` (`data-webgl="off"`, the poster) | 0 reports |

- No other console errors either.
- Workers seen: Turbopack's module worker (`/_next/static/chunks/turbopack-worker-*.js`) and four troika `blob:` workers.
- **Positive controls** prove the harness can see a report: a cross-origin image (`127.0.0.1` ≠ `localhost`), a cross-origin `fetch` from the page and one from a `blob:` worker were all reported (6 reports). `eval` inside Playwright's injected code isn't reported, because DevTools-injected code is exempt, so it's not a usable control.

**vercel.json** can't be exercised locally (no `vercel` CLI, by rule). It was checked by:
- parsing it as JSON;
- matching every key (`$schema`, `framework`, `installCommand`, `buildCommand`) against Vercel's documented vercel.json properties;
- running the equivalent commands: this worktree was installed with `npm ci` at the root, and `NEXT_TELEMETRY_DISABLED=1 npm run check` passed (typecheck plus the same `next build` of `@dhruv/web`).

The first real check is the first deploy's build log (§9).

## 9. After a deploy: smoke list

1. `curl -sI https://<domain>/` → 200, plus the §5 headers and `content-security-policy-report-only`.
2. `curl -sI -H 'Accept-Encoding: br, gzip' https://<domain>/data/city.bin`: `content-type: application/octet-stream`, the §4 Cache-Control, and note any `content-encoding` (this confirms or corrects §6). `/data/subway.json` should show `content-encoding: br` or `gzip`.
3. The same `curl -sI` on `/poster/desktop.webp`, `/og.png`, `/fonts/JetBrainsMono-Medium.ttf` and one `/_next/static/...` file from the page source (immutable).
4. In a browser: `/` draws the city (`<html data-city="drawn">`); a nav click rides to a section; Esc or back returns; `/about`'s globe draws; a project page opens.
5. With WebGL off (Chrome `--disable-3d-apis`): the poster shows and every section reads as plain HTML (RULES 11).
6. DevTools console on `/`, a page and after a ride: no CSP reports, no errors.
7. `/robots.txt` and `/sitemap.xml` show the real domain, not example.com. `view-source:` canonicals do too.
8. Check the OG card with a social preview tool (the image is `/og.png`, 1200×630).
9. `/api/guestbook` and `/api/now-playing` answer 503 when their vars are unset, and 200 when set.
10. Run Lighthouse mobile on `/` and `/about` and compare with decision 39 (Perf 92).

## 10. Rollback

- **Instant:** Vercel → Project → Deployments → the last good production deployment → **Instant Rollback**. The domain points at it within seconds; nothing rebuilds.
  - After an instant rollback, Vercel stops auto-assigning the production domain to new deploys. Once the fix is out, promote it (or "Undo Rollback").
- **Durable:** `git revert` the bad merge on `master` and push. That builds a new production deployment.
- Data, poster and OG files roll back with the deployment, since they're committed and served per deployment. Browsers may keep the newer `/data` files for up to an hour (§4); the readers accept older and newer formats.
- Env var changes don't roll back with a deployment. Revert them in Settings → Environment Variables and redeploy.
