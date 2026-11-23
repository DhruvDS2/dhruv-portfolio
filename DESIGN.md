# DESIGN: the visual system

Last updated: Nov 20, 2026. This replaces the "paper travel journal" system from v0.2.

In one sentence: **a night-mode map of New York drawn like a systems diagram.** The layers are see-through, the lines are thin, the blocks are dark, the labels are small monospace, and the only color comes from the subway itself.

The full spec for the hero city is [docs/HERO-NYC.md](docs/HERO-NYC.md). This file covers the system around it.

---

## 1. Principles
1. **The city is the signature.** Nobody else has it. It's the hero and the navigation. Never cover it with heavy UI. Panels slide over one side only.
2. **Color only means something.** The page is grayscale. Color appears only for MTA route colors, section accents (which are route colors too), amber station entrances, and teal on interactive slabs.
3. **Diagram, not illustration.** The look comes from the groma.md architecture view: thin 1px lines, grids, dashed connectors and small mono labels. No gradients, glows, bloom or neon.
   **Exception (Nov 21, 2026):** Window lights and moving train lights are allowed. They are small, dim, pixel-sharp points of light. Still no bloom, no glow halos, no lens effects. Keep the night-diagram look.
4. **Numbers do the bragging.** Each role and project gets one large, true number. Never use an adjective where a metric works.
5. **Plain words.** Headings are plain ("Projects", "Experience"). No puns.

## 2. Color

### Base (dark, the default)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#050607` | page and scene background |
| `--layer-fill` | `rgba(255,255,255,0.015–0.045)` | translucent planes |
| `--layer-line` | `rgba(255,255,255,0.16–0.22)` | plane edges, borough outlines (dashed) |
| `--grid` | `rgba(255,255,255,0.035–0.05)` | grid lines on planes |
| `--block-top` | `#3A3F47` | building tops (lighter as they get taller) |
| `--block-side-a` | `#22262B` | building side |
| `--block-side-b` | `#1A1D21` | building side |
| `--landmark-top` | `#4A505A` | landmark tops |
| `--slab` | `#2E6E5E` | section slab top (hover `#3B8F79`) |
| `--marker` | `#4FD1B5` | small landmark markers |
| `--entrance` | `#E8A33D` | station entrances (dashed amber) |
| `--window-warm` | `#E8C07A` at 55–75% | most lit windows (small, dim, pixel-sharp) |
| `--window-cool` | `#BFD3E6` | ~20% of lit windows |
| train light | route color mixed 40% toward white | moving train pulses on L1, kept dim |
| `--ink` | `#EDEDED` | primary text |
| `--ink-2` | `#7C828C` | secondary text, mono labels |

### MTA route colors (GTFS)
The map, the train lights and the ride HUD all draw the GTFS colours, so a bullet always matches its line (Dhruv, Nov 22: decision 29 in docs/gates/decisions.md). Source: `route_color` / `route_text_color` in MTA's `gtfs_subway.zip` `routes.txt`, checked Nov 22, 2026; `scripts/data/build-subway.mjs` copies them into `public/data/subway.json`. MTA's brand-guide hexes (e.g. `#EE352E` for the 1 2 3) are not used for lines.

| Lines | Hex | Letter (contrast) |
|---|---|---|
| 1 2 3 | `#D82233` | white (5.0:1) |
| 4 5 6 | `#009952` | black (#0B0B0B) (5.3:1) |
| 7 | `#9A38A1` | white (6.1:1) |
| A C E | `#0062CF` | white (5.8:1) |
| B D F M | `#EB6800` | black (#0B0B0B) (6.1:1) |
| G | `#799534` | black (#0B0B0B) (5.8:1) |
| J Z | `#8E5C33` | white (5.6:1) |
| L, and the S shuttles (GS FS H) | `#7C858C` | black (#0B0B0B) (5.2:1) |
| N Q R W | `#F6BC26` | black (#0B0B0B) (11.4:1) |
| SIR (Staten Island Railway) | `#08179C` | white (13.0:1) |

### Section accents
Each section's accent and nav bullet letter live in `ZONES` (`packages/city/src/constants.ts`); this table mirrors it. Accents use the same GTFS hexes as the map, so a section's bullet matches its line (Dhruv, Nov 22: decision 29). GTFS gives the L and the S shuttle one grey, so Life and Say hi share `#7C858C` and are told apart by their letter.

| Section | Accent | Bullet |
|---|---|---|
| About | `#F6BC26` (N Q R W), with black text | A |
| Projects | `#009952` (4 5 6) | P |
| Experience | `#0062CF` (A C E) | E |
| Interests | `#D82233` (1 2 3) | I |
| Life | `#7C858C` (L) | L |
| Say hi | `#7C858C` (S) | S |

Bullet letters follow the route-bullet rule (§4): black on About, Projects, Life and Say hi; white on Experience and Interests.

Travel has no section of its own in zones v2: it lives in About as the globe of the 10 cities.

### Light mode (optional, v1.1)
A day palette exists in the Metro3D mock (paper `#F4F1EA`, water `#B9D4EA`), but dark is the identity. Ship dark first.

## 3. Type
| Role | Font | Use |
|---|---|---|
| Display / UI | Helvetica Neue → Inter Tight fallback | hero name (100px, 700, −0.045em), headings, body |
| Mono | JetBrains Mono | map labels, layer labels ("L1 underground · subway"), dates, stat captions, small metadata |

- Two typefaces only. Script, serif and handwriting fonts from v0.2 are retired.
- Body text is never under 15px, and mono labels never under 11px (on the map: at least 10px after scaling).
- Self-host both fonts with `next/font` (Inter Tight from Google; Helvetica Neue is a system font and falls back to Inter Tight).

## 4. Signage elements (Vignelli / MTA)
- **Route bullets:** filled circles with one bold letter, white or near-black `#0B0B0B`, whichever contrasts more with the fill (`packages/ui/src/ink.ts`, lane P3, Nov 22): every GTFS colour reads at ≥ 5:1. MTA prints white on most; we favour legibility (WCAG AA).
- **Signage band:** a black bar with a thin white rule near the top. Used on the nav.
- **UNDER CONSTRUCTION badge:** a yellow `#FCCC0A` block, a black warning triangle and black text tracked at +0.08em. It's the hero's only yellow block.
- **The countdown loading screen:** a big segmented percentage counter, like a station countdown clock. See the Ford M-Sport Raptor reference in docs/INSPIRATION.md.

## 5. Motion
| Moment | Spec |
|---|---|
| Intro | Layers fade in → lines draw (1.8s) → street layer separates (1.6s) → entrances drop → buildings rise outward from Times Square (back-ease, staggered by distance) → labels fade in. About 3.5s in total, skippable, once per session. |
| Hover slab | Lifts 14 units and the top turns brighter teal. Ease 0.18 per frame. |
| Fly-to | The camera eases to the borough's center and zooms in about 1.75×, over 1.2s. The panel slides in from the left at the same time. |
| Ambient | Very slow camera drift (±2°), trains moving along the lines, mouse parallax ±14° yaw / ±6° tilt. |
| Globe | Each leg draws in about 0.8s, and the camera follows: it pulls back for long flights and zooms in for short ones, then settles on the USA. |
| Reduced motion | No intro and no drift. The scene starts in its final state and fly-to becomes an instant cut. |

## 6. Layout
- **Hero:** full viewport. The copy column sits on the left (80px inset, about 420px wide). The scene fills the rest and extends under the copy, which keeps a subtle fade behind it.
- **Section panel:** replaces the copy column on the left (about 440px; full width on mobile), with the scene still visible on the right.
- **Below the hero:** the same sections also exist as normal scrollable HTML, for SEO, screen readers, no-WebGL devices and people who just scroll. The 3D city is the fancy front door, not the only door.

## 7. Don'ts
- No glow, bloom, lens flare or neon. The groma reference is flat and crisp.
- Window lights and moving train lights are allowed. They are small, dim, pixel-sharp points of light. Still no bloom, no glow halos, no lens effects. Never pure white, nothing blinks fast.
- No photos on the map itself.
- No more than one yellow element in the hero.
- Don't label every building. Labels go on landmarks and section slabs only.
