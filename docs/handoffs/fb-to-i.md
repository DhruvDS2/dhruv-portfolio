# FB → I (no-WebGL fallback + SEO, 2026-11-22)

Branch `lane/fb-seo`, rebased on `next` @7116dc3 (GTFS accents), so the poster and OG still show the current palette. RESUME-PLAN P3 (RULES 11, TASKS M3: OG image, Lighthouse SEO). `npm run check` passes. No new dependency, no package.json or lockfile edit, nothing in CityStage / CityHero / HeroCopy / LoadingScreen / packages/*.

**PROGRESS line:** `2026-11-22 · FB: no-WebGL poster (inline WebGL2 probe → html[data-webgl=off], WebGLGate drops the map, PosterFallback shows our own render, 237 KB, never fetched with WebGL), per-page metadata + canonical/OG/X card from content, sitemap.xml, robots.txt, Person JSON-LD, og.png (1200×630). Lighthouse mobile SEO 100 / BP 100 on / and /about.`

## How the fallback works
1. **Probe** (`components/fallback/detect.ts`, inlined in `<head>` by `app/layout.tsx`): asks a throwaway canvas for `webgl2` (three r187 needs WebGL 2), frees it at once with `WEBGL_lose_context`, and if that fails sets `<html data-webgl="off">` before the body parses. `<html>` has `suppressHydrationWarning` for that attribute.
2. **`<WebGLGate>`** wraps `<CityStage>` in the layout: it renders nothing when the attribute is `off`, so no context is requested and no scene chunk or `/data/*` is fetched (no-WebGL `/` loads 488 KB of JS instead of 1,616 KB). Its error boundary also catches a renderer that fails after the probe passed: it sets the attribute and the poster takes over. Without the boundary, r3f rethrows "Error creating WebGL context" to the root and the whole page goes down.
3. **`<PosterFallback>`** sits beside it, in the same box (full width × 100svh, z 0) and the same modes as CityStage: absolute on `/`, fixed on section routes (the band shows it), hidden elsewhere. It's `aria-hidden`. The image is a CSS background that exists only under `html[data-webgl="off"]`, so a browser with WebGL never matches the rule and never downloads it (verified: 0 requests under `/poster/`). A `<noscript>` copy covers no-JS visitors.

## 1. package.json scripts (root)
- **File(s):** `package.json`
- **Change:** add `"poster": "node scripts/poster.mjs"`, `"poster:check": "node scripts/poster.mjs --check"` and `"og": "node scripts/og.mjs"`.
- **Why:** to regenerate the stills when the scene's look changes. Order: take the lock, `next dev` on a free port, `npm run poster -- --url http://localhost:<port>`, then `npm run og -- --url …`. `poster:check` works on dev or `next start`. Use `localhost`, not `127.0.0.1`: Next 16 dev blocks dev chunks for that origin and the map never mounts (shots.mjs notes the same thing).
- **Blocking?** No. `node scripts/…` works meanwhile.

## 2. Files outside my listed ownership (all new, so no conflicts)
- `apps/web/src/lib/seo.ts`: the ONE `SITE_URL` constant, plus every page's title, description, canonical, OG and X card, `sitePaths()` and `PERSON_JSON_LD`. Sitemap, robots, layout and pages all read it.
- `apps/web/src/components/seo/PersonJsonLd.tsx`.
- `app/page.tsx`: besides the `metadata` export, one invisible `<PersonJsonLd />` line at the end of `<main>`, because JSON-LD has to be in the body of `/`. Move it if Lane F prefers.
- The `<WebGLGate>` wrapper around `<CityStage>` in `layout.tsx` (not an edit of CityStage).

## 3. Copy (RULES 13)
Descriptions are built in `lib/seo.ts` from strings already in content/ with placeholders dropped. Nothing is invented. Examples: About = "Working on: … CS at UT Dallas, May 2027."; Projects = the project names; Experience = role, org; Life = the zone subtitle; Say hi = "End of the line: Email · GitHub · LinkedIn · X · Devpost." The OG alt is `profile.name`. If Dhruv wants hand-written descriptions or a longer alt, they belong in a `seo` block in `content/site.ts`, which `lib/seo.ts` would then read. Titles are now uniformly "<Page> · Dhruv Sharma"; they used to mix "·" and "—".

## 4. Not in the sitemap
`/now` and `/uses` (legacy v0.2 pages, metadata untouched) are left out but remain crawlable. Dev routes and `/api/` are disallowed in robots.txt; `/dev/og` 404s in production like the other dev routes.

## Questions for Dhruv
1. **The domain.** `SITE_URL` stays `https://example.com` (TODO). Canonicals, og:url, the sitemap, robots and the JSON-LD all use it, so change that one line when he has one. Never guess one.
2. Are the generated page descriptions OK, or does he want to write them (see §3)?
3. Should `/now` and `/uses` be in the sitemap, or retired?
4. The OG card is the name only (Inter Tight 700, `--sg-ink`) over the hero still. Does he want anything else on it?

## Numbers
- Poster: `public/poster/desktop.webp` 2880×1800 (2× of the 1440×900 canvas) WebP q64, 148 KB; `phone.webp` 780×1688 (2× of 390×844) q72, 88 KB. **237 KB total** (budget ~250). Captured with reduced motion at t≈6 s from the real render, canvas only. PNG would be 1.4 MB / 0.7 MB.
- `public/og.png` 1200×630, 387 KB.
- **Lighthouse** (@lhci/cli 0.16.1, `next start`, default mobile, 1 run): `/` Perf 64 · A11y 100 · **BP 100 · SEO 100**; `/about` Perf 66 · A11y 100 · **BP 100 · SEO 100**. WebGL ran in both runs (city.bin loaded, poster not requested). Performance misses the PRD's 85 because of TBT (~10 s / 8 s under 4× CPU throttle, while the scene builds). FCP and LCP are 0.9 s. That's for the perf lane, not this one. Summary: `docs/screens/fb/lighthouse.json`.

## Screenshots (`docs/screens/fb/`, production build, lock held 16:32–16:35; dev round 16:22–16:31)
- `nowebgl-desktop.png`, `nowebgl-phone.png`: `/` under `--disable-webgl`, with the poster in place of the canvas.
- `nowebgl-about-desktop.png`, `nowebgl-about-phone.png`: the section band over the poster, after navigating from the nav and the phone sheet.
- `nowebgl-sheet-phone.png`: the phone sheet, expanded, without WebGL.
- `webgl-desktop.png`, `webgl-phone.png`: WebGL on, for comparison (0 poster requests).
- `check.json`: `poster.mjs --check` results. All 6 pass: `--disable-webgl` and `--disable-3d-apis` × desktop/phone (attribute off, no canvas, no `/data/*`, poster shown and downloaded, 0 console errors, nav → /about → /projects, sheet → /about → /experience), plus WebGL on × desktop/phone (canvas, 0 poster requests, 0 errors).
