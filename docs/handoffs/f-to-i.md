# Lane F → Lane I

## 1. A constants-only entry for `@dhruv/city`
- **File(s):** `packages/city/package.json` (frozen)
- **Change:** add a subpath export for the contract constants (and, optionally, mark the package side-effect free):
  ```json
  "exports": { ".": "./src/index.ts", "./constants": "./src/constants.ts" },
  "sideEffects": false
  ```
  Then in `apps/web/src/app/page.tsx` replace
  `import { FRAMING, LAYERS, VERTICAL } from "../../../../packages/city/src/constants"`
  with `import { FRAMING, LAYERS, VERTICAL } from "@dhruv/city/constants"` (Lane F can do that one-line swap after the merge).
- **Why:** importing the constants from the `@dhruv/city` index (as the brief says) puts three.js in the eager JS for `/`. The index re-exports the `"use client"` `<City>`, so the page's client entry pulls in three + r3f, about **247 KB gzip**, before `next/dynamic` ever runs. Measured on `lane/f-f1` with `npm run build`: the eager scripts in `.next/server/app/index.html` total 182 KB gz without the index import, and three.js shows up in them with it. That would blow I2's 350 KB budget for `/`. Every lane that imports a constant by value from a client or server component hits the same thing.
- **Blocking?** No. Meanwhile `page.tsx` imports the frozen `packages/city/src/constants.ts` by relative path (read-only, no fork of values) and passes `layerGap` / `verticalScale` to `<CityHero>` as props, so the client island never imports `@dhruv/city` by value.

## 2. Self-host the two fonts (optional, for Gate 3 / launch)
- **File(s):** `apps/web/public/fonts/*` (new files), `apps/web/package.json` if a font package is used
- **Change:** self-host Inter Tight (400/500/700) and JetBrains Mono (400/500/700) as committed `.woff2` files with `@font-face` in `@dhruv/ui/styles.css`, then drop the Google Fonts `<link>` in `layout.tsx`. Lane B already needs a JetBrains Mono `.ttf` in `/fonts/` for drei `<Text>`, so it could be one download step in `npm run data` or a one-time commit.
- **Why:** DESIGN.md §3 says to self-host. `next/font/google` downloads at build time, which breaks the "builds never hit the network" rule, so Lane F kept the runtime stylesheet, now trimmed to just these two families.
- **Blocking?** No. `layout.tsx` loads only Inter Tight + JetBrains Mono at runtime (Playwrite, Caveat and Cormorant are gone).

## 3. Doc conflicts for Dhruv (Gate 1 questions; nothing changed)
- **Yellow:** DESIGN.md §7 says "No more than one yellow element in the hero", and §4 calls the UNDER CONSTRUCTION badge "the hero's only yellow block". But the About nav bullet is `#FCCC0A` (§2 accents, CITY-BUILD §2.6), so the first viewport has two yellow elements (badge + A bullet), and a third once Lane E's About slab label bullet appears. F1 ships both as specified. Options: (a) read the rule as "one yellow *block*" and the bullet as signage; (b) give the badge a non-yellow treatment; (c) render the A bullet as a yellow ring instead of a filled disc in the hero nav.
- **Route-bullet letter contrast:** DESIGN.md §4 says white letters on the bullets (black on yellow), as MTA does, but white on `#00933C` is 4.0:1, on `#EE352E` 4.1:1, on `#808183` 4.0:1 and on `#FF6319` 3.0:1. That's under RULES 17's 4.5:1. In the nav the bullets are `aria-hidden` and every bullet has its text label next to it (desktop) or under it (mobile), so the letter is decorative. Flagging it in case Dhruv wants black letters on orange/grey.
- **Copy position:** CITY-BUILD F1 says top ≈ 30%; `preview.html` places the copy at `top: 110px`. F1 follows CITY-BUILD (`top: max(6.5rem, 30%)`).

## 4. Shots harness: its own dev server renders no scene (Next 16 dev-origin block)
- **File(s):** `scripts/shots.mjs` (Lane I) or `apps/web/next.config.ts` (frozen)
- **Change:** when the harness starts `next dev` itself, open the app at `http://localhost:<port>` instead of `http://127.0.0.1:<port>` (line ~227, `base = …`). The alternative is adding `allowedDevOrigins: ["127.0.0.1"]` to `next.config.ts`.
- **Why:** `npm run shots -- --task f1 --port 3150` captured **0 draw calls** and the console showed `WebSocket connection to 'ws://127.0.0.1:3150/_next/hmr…' failed`. Next 16 blocks dev resources from the 127.0.0.1 origin, and the client code appears not to run: no canvas, and no Next dev badge in the capture, so `<City>` never mounts. The baseline worked because it used `--url http://localhost:3000`. Every lane that relies on the harness starting its own server will get an empty scene.
- **Blocking?** No. Lane F started its own `next dev -p 3151` and ran `npm run shots -- --task f1 --url http://localhost:3151`: 88 / 106 draw calls, 60 fps, no console errors.

## 5. UI wording into content/ (zones v2 Lane F, for Lane H)
- **File(s):** `apps/web/src/components/hero/uiCopy.ts` (Lane F) → `apps/web/src/content/site.ts` (Lane H)
- **Change:** move the `UI_COPY` object (skip link, nav labels, zone-key hint and announcement, "Open the X page", 404 text, "Back to the map") into `content/site.ts` and re-point the four imports.
- **Why:** RULES 13 wants all copy in `content/`; Lane F doesn't own that folder, so the strings sit in one file next to the components for now. None of them are personal facts.
- **Blocking?** No.

## 6. Worktrees nested inside the main repo: `tsc` and `next build` hang (env, 21:20)
- **File(s):** `apps/web/tsconfig.json` (not in Lane F's list; changed in its own commit on `lane/f-f2` so it can be dropped)
- **Change:** `"typeRoots": ["../../node_modules/@types"]` in `compilerOptions`.
- **Why:** since the worktrees moved to `dhruv-portfolio/.worktrees/`, TypeScript's default type roots include every ancestor `node_modules/@types`, so it also reads `/Users/dhruvsharma/Desktop/dhruv-portfolio/node_modules/@types`, where 1,062 of 1,107 files are iCloud-evicted (dataless). `tsc` blocks at 0% CPU on `@types/offscreencanvas/package.json` there (seen in every lane's `tsc`, `lsof`). With the root pinned, `tsc --noEmit` takes 3 s. The worktree's own copies of the same `@types` packages are used either way.
- **Also:** `git diff` against old blobs hangs too (dataless loose objects in `.git/objects`). The lane restored its own 151 evicted working-tree files by copying byte-identical (hash-checked) copies from sibling worktrees.
- **Blocking?** Yes for `npm run check` in nested worktrees, until this lands in `next` or iCloud re-downloads the main repo's `node_modules`.

## 7. Notes for S3 (page shell) and S1/S4 (dive) about the persistent map
- `<CityStage>` is mounted once in `app/layout.tsx`, outside `{children}`; pages render above it inside `div#content.sg-page` (`position: relative; z-index: 1`). The wrapper is click-through and each page root takes pointer events again (`.sg-page > *`). **S3:** if the 38vh band should let the map receive hover/clicks, give the band `pointer-events-none` (Tailwind's utility wins over that rule). The page root needs no positioning of its own.
- Route behaviour: `"/"` absolute (first viewport, scrolls away, paused off-screen); `/about` … `/say-hi` and `/projects/<slug>` fixed full-viewport behind the page, paused once `scrollY` passes the band (`TRANSITION.bandVh`, `bandVhPhone` under 768px); any other route hidden + paused. The stage element carries `data-city-stage="home|section|off"`.
- Navigation must be client-side (`next/link`, `router.push`) or the canvas reloads. Map clicks currently call `router.push('/' + id)` and `router.push('/projects/' + slug)`; S4's `travelTo` replaces both in `CityStage.tsx`.
- `<City>` doesn't accept a ref yet (`CityApi` is only a type). When S1 implements it, `CityStage` should own the ref and expose it (for example a `useCityApi()` context) for S2/S4; Lane F can add that in one small change.
- Esc on a section route → `router.push("/")` (skipped in inputs, open dialogs, or if `defaultPrevented`). The dive's "back = unfold → undive" should call `preventDefault()` on that keydown when it takes over.
- The legacy `<Nav />` export now renders nothing; the root layout owns the single `SiteNav`. Pages must not mount another nav.
