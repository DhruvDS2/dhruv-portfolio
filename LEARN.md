# LEARN: how this site works, in plain English

Read this once and you'll be able to explain every part of the site in an interview.

## v0.3: the 3D city, in plain English (read this first)
The sections further down describe the v0.2 pixel skyline. That's legacy now, but the Next.js basics still apply.

**The 3-sentence version.** The hero is a real 3D model of New York, drawn in the browser with Three.js (WebGL). The subway sits on a see-through layer underneath and the buildings rise on a layer above, with the five boroughs working as buttons that fly the camera to each section. All the heavy data (building shapes, subway routes) is downloaded and shrunk ahead of time by scripts, so visitors download one small file instead of the city's raw data.

1. **WebGL and Three.js.** The GPU draws triangles very fast. Three.js turns "a box this tall here" into triangles. react-three-fiber lets you write that scene as React components (`<mesh>`, `<group>`).
2. **Draw calls are the real cost.** Drawing 40,000 buildings one at a time would be 40,000 calls and the page would crawl. Merging them into a few big meshes (or instancing one box many times) means about 10 calls, so it stays smooth. This is the number to watch in r3f-perf.
3. **Projection.** The data comes in longitude/latitude. A fixed formula centered on Times Square turns that into flat x/y meters. Height comes from each building's roof-height field. The scripts do this once, at build time.
4. **The rise animation is one number.** Every building vertex stores a "delay" (its distance from Times Square). A shader compares that to one moving value, `uRise`, so the whole city animates in a single draw.
5. **Orthographic camera.** No perspective shrinking, so it looks like a diagram (the groma look), not a video game.
6. **Progressive enhancement.** The page is normal HTML first: copy and sections. The 3D scene loads after, and devices without WebGL get a still image. Recruiters on slow phones still see everything.
7. **The globe.** Each land cell on a 1.25° grid becomes a dot on a sphere. A move between cities is a "great-circle" arc, the shortest path over the sphere, lifted off the surface by an amount proportional to its length.

## v0.2 (legacy): the pixel skyline

## The 3-sentence version
It's a static Next.js site: every page is pre-built into plain HTML, so it's fast
and costs nothing to host. The hero is a hand-written canvas animation that draws
a pixel-art New York skyline and crossfades between day and night when you flip
the theme. All the words and numbers live in two data files, so the components
are just templates.

## 1. Why Next.js, and what "static" means
Next.js turns React components into HTML at build time. `npm run build` visits
every page (`/`, `/projects/faxtract`, …), renders it once and saves the HTML.
When someone visits, Vercel just serves files. No server code runs, so there's
nothing to break and nothing to pay for.

`generateStaticParams` in `app/projects/[slug]/page.tsx` is how Next knows which
project pages to pre-build: it returns one `{ slug }` per project in `projects.ts`.

## 2. Server vs client components
By default every component runs at **build time** (server component) and ships
zero JavaScript. A file starting with `"use client"` runs **in the browser** too,
because it needs things like state, scroll position or the clipboard. We keep
those small: the hero (to watch the theme), the life path (to watch scrolling),
the contact button (clipboard), the theme toggle and the scroll-reveal wrapper.

## 3. How light/dark works
- The `<html>` tag carries `data-theme="light"` or `"dark"`.
- A tiny script in `<head>` sets it **before the page paints**, from your saved
  choice or your OS setting. That's why there's no white flash in dark mode.
- All colors are CSS variables (`--paper`, `--ink`, …). The dark theme just
  redefines them, so every component re-colors itself for free.
- The toggle changes the attribute and saves it. `useTheme()` watches the
  attribute with a `MutationObserver`, so the hero tells the skyline `night=true`.

## 4. How the skyline is drawn
It's one `<canvas>` and about 25 frames a second of drawing rectangles. No images,
no video, no WebGL.

1. **Pixels:** everything snaps to a grid of 5×5 CSS-pixel "cells," which is what
   makes it look like pixel art.
2. **Dithering:** to blend two colors without gradients (very 8-bit), each cell
   compares a fixed 4×4 pattern (a *Bayer matrix*) against how far between the
   colors it is. That gives the checkerboard texture in the sky.
3. **Noise:** the haze uses *value noise* stacked at a few scales (*fBm*), the
   classic trick for cloud-like shapes. Moving it slowly over time makes it drift.
4. **Pre-rendering:** buildings don't change, so each layer of the city is drawn
   **once** onto a hidden canvas and then stamped onto the screen each frame.
   That keeps it cheap.
5. **Landmarks** are little hand-written drawing functions: the Empire State is
   stacked boxes with setbacks plus a mast; One WTC is a tapering shape with a
   front facet that shrinks as it rises; the Chrysler crown is shrinking arches
   with lit triangle windows.
6. **Day/night:** the city is pre-rendered in both materials. A number `n` slides
   from 0 to 1, the sky colors are blended by `n`, the night city is drawn on top
   of the day city at opacity `n`, and the lights fade in with `n`. That's the
   "lights coming up" moment.
7. **The river** copies rows of the already-drawn city upside-down below the
   waterline, shifted by a sine wave so it shimmers, then darkens it.
8. **Parallax:** each layer shifts a few cells with your mouse, more for the
   front, so the city has depth.
9. **Accessibility:** with reduced motion turned on, it draws one frame and stops.

## 5. Where to change things
| I want to… | Edit |
| --- | --- |
| change my bio, cities, jobs | `apps/web/src/content/site.ts` |
| add/edit a project | `apps/web/src/content/projects.ts` |
| restyle a component everywhere | `packages/ui/src/styles.css` |
| change skyline colors/landmarks | `packages/skyline/src/presets.ts` |
| change section order | `apps/web/src/app/page.tsx` |

## 6. Interview talking points
- "The hero is a custom canvas renderer: dithered sky, value-noise haze, layered
  pre-rendered city, hand-drawn landmarks and a reflection pass. It crossfades
  day to night tied to the site theme, and it renders in about 4ms a frame."
- "Content is data-driven: adding a project is one typed object, and it gets a
  card and a pre-rendered case-study page automatically."
- "The design system is a separate package, so my other projects reuse the same
  look."
