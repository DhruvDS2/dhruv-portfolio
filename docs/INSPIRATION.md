# INSPIRATION

## Primary references (in `docs/reference/`)
| File | What to take from it |
|---|---|
| `groma-reference.png` | **The look:** black background, see-through layered planes with grids, dark blocks with teal tops, amber dashed connectors, small mono labels |
| `dark-subway-map.png` | **The line style:** rounded bends, bundled parallel lines with dark outlines between them, white station dots with black outlines, MTA colors on charcoal |
| `canvas-designs/Groma.dc.html` | Mock of the layered NYC: subway on L1, city on L2, section slabs. Behavior reference only. |
| `canvas-designs/Metro3D.dc.html` | Mock of the interactions: borough hover and click-to-fly, section panels, the About globe (zoom, arcs, follow camera) |
| `canvas-designs/Lines.dc.html` | Earlier Vignelli line-map direction. The nav bullets and signage band came from here. |

## Saved on details.so (Dhruv's "All saved", Nov 20, 2026)
Search them through the details.so MCP or at details.so → Saved.

| Site | Category | Use it for |
|---|---|---|
| Iceberg | 3D, Portfolio | **About globe:** a dark globe with markers next to a list of places |
| Cloudflare | 3D | Globe: glowing location markers on a dark globe |
| Heidelberg Materials | 3D, Cursor Interaction | Globe: a dotted particle globe that reacts to the cursor |
| Metropolis | Preloader | **3D city with pins.** The closest match to the layered city. |
| Belgrade Arbor | Portfolio | **Map with a place list.** Hovering an item lights it up on the 3D map, which is the model for borough hover. |
| AIR | Media Showcase, Stats | Dark map with labeled points |
| Monolith Studio | Drawer Navigation | **The vibe:** black, big type, mono labels, a live "New York, NY" time |
| The Creative Website Manual | Section Transition | Mono labels and a section transition. Reference for the panel slide-in. |
| Roboto Studio | Features | Dark grid cards for Projects |
| Telkom-OT | Footer | Technical dark footer for Say hi |
| Ford M-Sport Raptor | Preloader | **Loading screen:** a big segmented percentage counter, like a station countdown clock |
| Segerman | Hero, Portfolio | Creative-developer portfolio, as an overall page reference |

## Content structure
- kushagrabharti.com: what to include in each section (see docs/CONTENT.md). Use it for structure only; never copy its wording.

## Used in the build (details.so log)
Each reference used, what we took from it, and where it lives in the code. Ideas only; no code or assets copied.

### F1: nav signage band + hero copy column (Lane F, 2026-11-21)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| `canvas-designs/Lines.dc.html` (local mock) | Navigation | The signage band: black bar, 1.5px white rule ~10px from the top, wordmark left at the 80px inset, 28–30px route bullets + 14px/500 labels; bullet grows on hover | `packages/ui/src/signage.tsx` (`SignageBand`, `RouteBullet`), `.sg-band` / `.sg-route` in `packages/ui/src/styles.css`, `apps/web/src/components/Nav.tsx` |
| `preview.html` (local mock) | Hero | Exact copy-column type: badge 12px/700/+0.08em with 7/12/7/9 padding, name 100px/0.92/700/−0.045em on two lines, roles 17px/700 with dim arrows, intro 22px/1.38, small line 14px `#7C828C`, 420px column | `apps/web/src/components/hero/HeroCopy.tsx`, `.sg-notice` |
| [Monolith Studio](https://www.details.so/inspo/monolith-jjnkzw) (saved, All saved) | Navigation / Drawer | A quiet single-row header over a black page: wordmark left, small numbered items right, the index/number dim and the label bright. We kept the band to one 14px row with no pill, blur or shadow | `Nav.tsx` layout (`justify-between`, 22px gaps) |
| [Michael Aust](https://www.details.so/inspo/michael-aust-d9yew6) | Navigation | The current item is marked by a thick underline under its label (we use 2px, `aria-current`); a lighter underline on hover. Left out: dimming the other links to 25% (fails 4.5:1) and the fullscreen overlay | `.sg-route__label`, `.sg-route[aria-current]` in `packages/ui/src/styles.css` |
| [Segerman](https://www.details.so/inspo/segerman-5d0696) (saved, All saved) | Hero / Portfolio | Left-column hierarchy: one oversized name block, then a single short supporting line set tight beneath it, a narrow measure, and the visual owning the right side. Left out: uppercase display face, fluid ink cursor, photo carousel, white theme | `HeroCopy.tsx` spacing (22px / 16px / 14px rhythm, 420px measure) |
| [Ecopia AI](https://www.details.so/inspo/ecopiatech-1415b1) | Hero / Navigation | Headline set straight onto a 3D extruded-building map with no card behind it; legibility comes from the scene being quiet behind the type (for us: the left fade), and the buildings fill the right. Left out: pastel green, satellite imagery, rounded frame, CTA pill, tile transition | `.sg-hero-fade` (`packages/ui/src/styles.css`), `apps/web/src/app/page.tsx` |

### S3: section page shell + station sign (Lane S3, 2026-11-21)
Searched "Wayfinding signage section header" and "Signage" (details MCP, ~10 min). The catalog has no transit wayfinding and read both queries as Hero, so these are structural references; the MTA look itself comes from DESIGN.md §4 and the existing `SignageBand` / `RouteBullet`.
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Colonia Zacamil](https://www.details.so/inspo/coloniazacamil-d924c0) | Hero / Preloader | The page owns no picture: a wide strip is a window (clip-path inset) onto one shared full-screen layer behind everything. Our band does the same over the persistent map canvas. Left out: 18px rounded corners, the photo, the display face, the Discover pill | `apps/web/src/components/page-shell/ShellBand.tsx`, `[data-shell="band"]` |
| [Eladio Dieste](https://www.details.so/inspo/eladiodieste-e8d22a) | Hero | One hairline rule across the page with small labels set right under it, and one big name. For the sign: the signage band's thin rule, the station name under it, the small mono section line under the name. Left out: 20vw type, split-character intro, brick photography, the nav row on the rule | `apps/web/src/components/station-sign/StationSign.tsx` |
| [Alexandre Araujo](https://www.details.so/inspo/alexandre-araujo-15dbc4) | Hero / Portfolio | A plain heading set flush on the content's left edge, with open space above it and the content straight after; no kicker or decoration. Left out: the white theme, the reel panel, the pill CTA | sign placement in `apps/web/src/app/(sections)/layout.tsx`, left-aligned `StationSign` |
### S2: station dive page layer (Lane S2, 2026-11-21)
Measured timings and easings are in docs/TRANSITIONS.md §1. We take pacing only: no code, assets or visuals. The details MCP has no collections tool (decision #11), so the "Station dive" collection lives here.

| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Tomoya Okada](https://www.details.so/inspo/tomoyaokada-69mk94) (main) | Page Transition / contextual | The two-step shape: a full-bleed layer, then a crop into a header band with a hard edge and the title and content below. The URL changes mid-motion (theirs mid-clip at 0.9 s power4.out; ours at FOLD start) | `packages/ui/src/transition/timeline.ts` (`foldDriver`), `StationLayer.tsx` (`StationPanel`) |
| [ONTO](https://www.details.so/inspo/studio-onto-swzj3c) | Page Transition / shared element | Grow from the clicked element's own screen rect; the big title is already inside the growing layer; content waits until the growth ends (their 2 s, ours 0.95 s) | `diveDriver` (clip from `fromRect`, label FLIP) |
| [Jam Area](https://www.details.so/inspo/jamarea-grtlz5) | Page Transition / Flip | A strong in-out for the shared move (their `.7,0,.05,1`, same family as our `.76,0,.24,1`); the overlay mounted once in the layout so it survives the route change | `StationOverlay` |
| [Exo Ape](https://www.details.so/inspo/exoape-e8b45f) | Menu / Page Transition | Close is the exact mirror of open; in-out for the clip and an out-ease for the staggered rows (their 0.1 s, ours 0.07 s); an interrupt rule | `BACK`, `finishPhase`, `sequenceTo` |
| [Cyd Stumpel](https://www.details.so/inspo/cydstumpel-xmhexv) | Page Transition / View Transitions | The title as a shared element across routes (slab label → big section name); persistent chrome; every motion gated on reduced motion. Left out: the View Transitions API (it owns its own clock, so the camera can't share the timeline) | `diveDriver` label, `reducedMotion` path |
### PA: section pages /about, /life, /say-hi + SectionBody (Lane PA, 2026-11-21)
Searched by category ("About section, dark", "Timeline", "Contact footer"); Dhruv's saved Telkom-OT came first for Say hi. Ideas only; no code, copy or assets taken.

| Site | Category | What we took | What we left out | Where in the code |
|---|---|---|---|---|
| [Simon Holm](https://www.details.so/inspo/simonholm-303f8b) | About | Full-width numbered rows split by 1px rules: a small index + label on the left, the content on the right; the beliefs as numbered statements | Sticky portrait fade, Lenis smoothing, word-split reveals, the script "S", the giant email | `Row` in `components/pages/shared/ui.tsx`; beliefs grid in `pages/about/AboutBody.tsx` |
| [Corentin Bernadou](https://www.details.so/inspo/corentinbernadou-ff3d90) | About / Contact | Small uppercase labels stacked over short lists (biography, contact, socials): our "Now" rows, transfer-station facts and "What's next" as label → value pairs | Giant orange numeral, measurement rulers, crosshair, SplitText, live clock | `FactList` in `shared/ui.tsx` |
| [Eladio Dieste](https://www.details.so/inspo/eladiodieste-09b85c) | Timeline | One thin vertical spine with entries beside it, read top to bottom on black: our 10 city chapters along the About line, white station dots, "now" ringed | Photos on the spine, scroll-scrubbed clip-path reveals, the rotating diamond, sibling dimming on hover (fails 4.5:1) | `pages/about/TheLine.tsx` |
| [Telkom-OT](https://www.details.so/inspo/telkom-ot-utl8et) (saved, All saved: "Technical dark footer for Say hi") | Footer | Dark cells divided by 1px grid lines, compact mono uppercase labels above body text: the Say hi link rows (label cell, big address, action cell) and the bordered belief / transfer cards | Coral label color (color only means something), the oversized wordmark, the IX2 sliding underline, cookie/legal row | `pages/say-hi/SayHiBody.tsx`, bordered cards in `AboutBody.tsx` |
### PB: /projects, /projects/[slug], /experience, /interests (Lane PB, 2026-11-21)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Framer](https://www.details.so/inspo/framer-677175) | Features / Card | A dark feature grid of bordered cells: 1px lines, zero-gap grids (we use `gap-px` over a line-colored background for the results metric cards), the label + arrow at the bottom of each cell, and a quiet hover that only brightens the border. Left out: rounded 25px corners, blue accents, gradient fades, the live visitor counter and pulse | `components/pages/projects/FeaturedCard.tsx`, `RestGrid.tsx`, metric grid in `CaseStudyBody.tsx` |
| [Roboto Studio, case study](https://www.details.so/inspo/robotostudio-on79fm) (Roboto Studio is in All saved) | Case Study / Features | The case-study order and rhythm: numbered rows (`01`, `02`… in mono) in a 1:3 title/body grid, full-width media between the head and the text, and a "next project" block at the end (ours is the "Next stop" sign). Corner ticks on media frames from the same site's dark service cards. Left out: photo hero, rounded tag pills, testimonials, the contact form | `CaseStudyBody.tsx` (`NumberedRow`, `StopLink`), `parts.tsx` (`MediaFrame` ticks) |
| [Eladio Dieste](https://www.details.so/inspo/eladiodieste-09b85c) | Timeline | One thin vertical spine with the dates sitting on the line and each entry hung off it; we turned the spine into a 5px subway line in the Experience route color with white station dots. Left out: scroll-scrubbed clip reveals, photos, the rotating diamond tip, Lenis, and dimming siblings to 30% on hover (fails 4.5:1) | `components/pages/experience/ExperienceBody.tsx` |
| `canvas-designs/Lines.dc.html` (local mock) | Navigation | Route bullets + label as the category filter (the nav's signage style), and the strip-map idea for "My NYC line" | `projects/CategoryFilter.tsx`, `interests/InterestsBody.tsx` |
### ZF: persistent map, nav to pages, home index, keyboard zone layer (Lane F, zones v2, 2026-11-21)
Searches: "Keyboard navigation", "Drawer Navigation", "Page Transition" (details MCP, ~10 min). Dhruv asked the lane to choose and continue.
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Please Call Me Champ Studio](https://www.details.so/inspo/pleasecallmechamp-j9zonk) | Page Transition | The header and the WebGL layer live outside the swapped page subtree, so they never tear down between routes; only the content below changes. Left out: the loader curtain, texture-mutation pass, SPA HTML cache | `components/hero/CityStage.tsx` + `SiteNav` mounted once in `app/layout.tsx`, pages in `.sg-page` |
| [The Creative Website Manual](https://www.details.so/inspo/creativewebmanual-4bqgy6) (saved, All saved) | Drawer Navigation | The active row turns into a solid light bar with near-black text, plus small mono sub-labels under each heading. We use it as the keyboard focus state of the zone keys (`--sg-ink` fill, 17:1) and the focused zone's place in a mono hint line. Left out: the drawer panel, text scramble, barcode art, page dimming | `.sg-zonekey:focus-visible`, `.sg-zonekeys__hint` in `packages/ui/src/styles.css`; `components/hero/ZoneKeys.tsx` |
| [Martín Briceno](https://www.details.so/inspo/martinbriceno-0of3po) | Drawer Navigation | Numbered, ruled rows with a dim index before each label. We use it for the home section index (dim mono "01"–"06", 1px rules, route bullet, place). Left out: the white drawer, hero blur, crosshair icons, hover indent | `components/home/HomeSections.tsx`, `.sg-index*` in `packages/ui/src/styles.css` |

### S5: phone nav sheet (Lane S5, 2026-11-21; logged by Lane I from s5-to-i.md §6)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Stas Bondar](https://www.details.so/inspo/stabondar-k6rj2y) | Navigation | One nav with two states, compact ↔ expanded, the same items in both. Left out: red type, pills over a gridded page | `components/phone/index.tsx` (collapsed chip row ↔ expanded station list) |
| [Pacôme Pertant](https://www.details.so/inspo/pacomepertant-e8d395) | Navigation | The menu opens over a dimmed live scene, never replacing it. Left out: white panel, oversized type, social buttons | `components/phone/index.tsx` (backdrop over the map while the sheet is open) |

The sheet itself is the signage band (DESIGN.md §4, `.sg-band`) turned upside down: black bar, white rule near its top, route bullets.

### T3: ride HUD (Lane T3, 2026-11-22; measured specs in docs/TRAVEL-HUD.md)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Monolith Studio](https://www.details.so/inspo/monolith-jjnkzw) (saved, All saved) | Navigation / status row | The clipped-line text swap (old line out −105%, new in from 105%), dim mono + bright sans in one row, 22px for the name. Left out: its 1.2 s duration, Neue Haas, the drawer | `Ticker` + swap effect in `packages/ui/src/travel/RideHud.tsx`, `RIDE_HUD_MOTION.travelPct` |
| [Bürocratik](https://www.details.so/inspo/burocratik-22de38) | Status bar | Change the label only when an event fires (0.25–0.45 s, strong ease-out), never per frame. Left out: the rounded pill, the game, the copy | `apply()` (state only on `HudState.key` change), `RIDE_HUD_MOTION.swapMs` |
| [TitanGate Equity](https://www.details.so/inspo/titangatequity-x9q7zg) | Preloader / status labels | Small uppercase mono labels tracked +0.08em, dim with one bright value; reduced motion = final state. Left out: scramble, blinking square, the violet colour | `LABEL` class, reduced-motion branch in `RideHud.tsx` |
| [Ford M-Sport Raptor](https://www.details.so/inspo/msport-raptor-ahytcm) (saved, All saved) | Bottom bar | A flat, square bar on the bottom edge that rises out of its baseline (translateY 100% → 0), 1px dividers. Left out: the red block, the hamburger, Aeonik/Monda | reveal transform (`--reveal`) in `RideHud.tsx`, `PhoneStrip` |
| [WES](https://www.details.so/inspo/directedbywes-adxfna) | Preloader / counter | A small mono readout with tabular figures that tracks progress ("03/07"), a mark that follows progress. Left out: corner-bracket sprites, the fake load timer, the video | `stopCounter()` in `state.ts`, `StripMap` mark in `RideHud.tsx` |

### Globe v2 (Lane G v2, G1 + G2, 2026-11-22)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| Cloudflare "Region: Earth" (details: cloudflare-20cde6) | 3D globe | One instanced dot cloud; facing hysteresis 0.12 in / 0.02 out for markers + labels; IntersectionObserver (160 px) to pause rendering; arcs lifted off the surface | `packages/globe/src/Globe.tsx` (visibility), `labels.ts` (hysteresis), `journey.ts` |
| Heidelberg Materials (heidelbergmaterials-yh1qyp) | 3D, Cursor Interaction | Point-cloud land in a custom vertex shader that displaces along the normal; the cursor lift (kept to 2%, 8°, 600 ms ease back) | `packages/globe/src/materials.ts`, `cursor.ts` |
| Dub (dub-95cc6f) | 3D globe | Globe cropped by its section; projected markers with an occlusion test | `framing` prop (`types.ts`), ribbon ray–sphere test (`journey.ts`) |
| Flabbergast / World (flabbergast-unvlpn) | 3D globe | Square, flat, crisp markers; per-frame back-side hiding | `journey.ts` (stops), `materials.ts` (square points) |
| Seasats (seasats-b51c6c) | 3D globe | Route lines with stop markers on the globe; drag inertia numbers for G3 | `journey.ts`; docs/GLOBE.md (G3 numbers) |
| White Desert (white-desert-ebba29) | Map, Scroll Animations | A single route drawn over a dark grayscale map, base + drawn progress | `drawProgress` / `uProgress` in `journey.ts` |
| Iceberg (icebergdoc-9rmhp1) | 3D, Portfolio | Grayscale markers with one active marker in colour; list ↔ globe sync (for G4) | `activeStop` (`journey.ts` dot size, `labels.ts`) |
| Horizonte Village (horizonte-village-xlynia) | Map, Card Hover | Numbered places in a strip synced with the pins; small uppercase mono labels (for G4) | `labels.ts` numbers; G4 strip |

### Globe v2 G3 + G4 (Lane G34, 2026-11-22)
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| Seasats (details: seasats-b51c6c) | 3D globe | Drag inertia: ×0.9/frame → τ 0.16 s coast; release velocity from the last 100 ms | `packages/globe/src/controls.ts` (inertia), `constants.ts` CONTROLS |
| Dub (dub-95cc6f) | 3D globe | Idle auto-rotate that stops once the visitor takes over; the section crop | `controls.ts` (idle spin), `components/globe/index.tsx` FRAMING |
| Flabbergast / World (flabbergast-unvlpn) | 3D globe | Select = stop the spin + a ~1 s camera tween to the place | `controls.ts` focusStop / fly |
| Iceberg (icebergdoc-9rmhp1) | 3D, Portfolio | List ↔ globe sync with one active marker | `components/globe/index.tsx` (select, chapter observer) |
| Horizonte Village (horizonte-village-xlynia) | Map | Numbered strip of places under the map, active in full ink | `components/globe/index.tsx` (strip) |
| Heidelberg Materials (heidelbergmaterials-yh1qyp) | 3D | ctrl+wheel as the zoom modifier; a plain wheel stays the page's | `controls.ts` onWheel |
| Alexandre Araujo, About (alexandre-araujo-a4950e) | List, About | Scroll-driven active entry in full ink with a small date badge, the rest gray | chapter sync (`data-active`), strip active stop, `GlobeCard` "03 / 10" |
