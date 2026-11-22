# S3 (page shell) → I

Lane S3 built the section page shell: `apps/web/src/app/(sections)/layout.tsx`, `components/page-shell/*`, `components/station-sign/*`, `lib/stations.ts`, and a dev-only `/dev-shell` proof route (404 in production). The contract for S2/S4/F/PA/PB is in `components/page-shell/contract.ts` and the layout's header comment.

## Add `data-scroll-behavior="smooth"` to `<html>`
- **File(s):** `apps/web/src/app/layout.tsx` (root layout; Lane F / I)
- **Change:** `<html lang="en" data-theme="dark" data-scroll-behavior="smooth">`
- **Why:** `globals.css` sets `html { scroll-behavior: smooth }`. On every client route change Next 16 warns ("Detected `scroll-behavior: smooth` on the `<html>` element…") and smooth-scrolls its scroll-to-top, so page → page navigation animates the scroll. With the attribute Next turns smooth scrolling off during route transitions.
- **Blocking?** no. The shell works; the warning shows in the console on client navigations.

## Canvas stacking + landmarks (for Lane F's persistent canvas)
- **File(s):** root layout / canvas mount (Lane F)
- **Change:** mount the persistent canvas `position: fixed; inset: 0; z-index: 0` (not negative: `<html>` has its own background, so `<body>`'s background would paint over a `z-index: -1` canvas). The shell root is `relative z-[1]`, its band is transparent, and its panel is opaque. Don't wrap `{children}` in a `<main>` in the root layout: the shell renders `<main id="main">` (a skip link can target `#main`).
- **Why:** the band must show the live canvas; one `<main>` per page.
- **Blocking?** no. Until F lands, the band shows the page background (dev-shell draws a grid stand-in).

## Optional: freeze the shell's transition hooks in constants.ts
- **File(s):** `packages/city/src/constants.ts`
- **Change:** if S2 prefers importing over mirroring strings: `export const SHELL = { foldEndEvent: "station:fold-end", phaseAttr: "data-station-phase", h1Id: "station-h1" } as const`; S3 would then import them in `contract.ts`.
- **Why:** `packages/ui/src/transition/*` can't import app code.
- **Blocking?** no. The literals are documented in `contract.ts`.

## FYI
- PB: when `app/(sections)/projects/[slug]/page.tsx` lands, the legacy `app/projects/[slug]/page.tsx` must go (two routes for one path fail the build). The shell resolves `/projects/<slug>` to the project's `name` from `content/projects.ts` with the Projects bullet.
- `/favicon.ico` 404s on every page (no favicon yet; predates S3).
