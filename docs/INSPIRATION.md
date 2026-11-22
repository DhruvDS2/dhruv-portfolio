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

### ZF: persistent map, nav to pages, home index, keyboard zone layer (Lane F, zones v2, 2026-11-21)
Searches: "Keyboard navigation", "Drawer Navigation", "Page Transition" (details MCP, ~10 min). Dhruv asked the lane to choose and continue.
| Site | Category | What we took | Where in the code |
|---|---|---|---|
| [Please Call Me Champ Studio](https://www.details.so/inspo/pleasecallmechamp-j9zonk) | Page Transition | The header and the WebGL layer live outside the swapped page subtree, so they never tear down between routes; only the content below changes. Left out: the loader curtain, texture-mutation pass, SPA HTML cache | `components/hero/CityStage.tsx` + `SiteNav` mounted once in `app/layout.tsx`, pages in `.sg-page` |
| [The Creative Website Manual](https://www.details.so/inspo/creativewebmanual-4bqgy6) (saved, All saved) | Drawer Navigation | The active row turns into a solid light bar with near-black text, plus small mono sub-labels under each heading. We use it as the keyboard focus state of the zone keys (`--sg-ink` fill, 17:1) and the focused zone's place in a mono hint line. Left out: the drawer panel, text scramble, barcode art, page dimming | `.sg-zonekey:focus-visible`, `.sg-zonekeys__hint` in `packages/ui/src/styles.css`; `components/hero/ZoneKeys.tsx` |
| [Martín Briceno](https://www.details.so/inspo/martinbriceno-0of3po) | Drawer Navigation | Numbered, ruled rows with a dim index before each label. We use it for the home section index (dim mono "01"–"06", 1px rules, route bullet, place). Left out: the white drawer, hero blur, crosshair icons, hover indent | `components/home/HomeSections.tsx`, `.sg-index*` in `packages/ui/src/styles.css` |
