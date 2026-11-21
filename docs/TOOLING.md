# TOOLING

These are the tools this project uses, what each one is for, and when to set it up. Claude Code: read this during the first session, then walk Dhruv through any setup step you can't do yourself, such as installing a global CLI or signing in to an MCP server.

## Development tools (not shipped to visitors)

| Tool | What it does here | Setup | When |
|---|---|---|---|
| **groma.md** | Keeps a live C4 architecture map of this repo: `apps/web`, `@dhruv/city`, `@dhruv/globe`, `@dhruv/ui`, `scripts/data`. It's stored as Markdown in `groma/`. It's also where the site's look came from (`docs/reference/groma-reference.png`). | `npm i -g groma.md backlog.md`, then in the repo `groma web` (map at localhost:4747). Run `groma agent-instructions` and add its block to CLAUDE.md. | Session 1. Re-run `groma web` after big structural changes and keep the map tidy: name, merge and connect components. |
| **Backlog.md** | Tasks that groma pins to the components they touch. Optional: TASKS.md is the source of truth unless Dhruv switches. | Installed with groma (above) | Only if Dhruv wants tasks on the map |
| **details.so MCP** | Searches real-site references for UI around the city: loading screen, panel transitions, nav, project cards, footer | `claude mcp add details --scope user --transport http https://api.details.so/mcp` (the command shown on details.so; Dhruv signs in) | M2, before building each panel or transition. Start from docs/INSPIRATION.md |
| **r3f-perf** | On-screen draw calls, triangles and frame times | dev dependency only, shown with `?perf` in the URL | M0 onward, to enforce the performance budget |
| **Leva** | Live sliders for tuning the scene: layer gap, colors, camera angle, rise timing | dev dependency only, shown with `?tune` | M0–M1, while matching the groma look |
| **Playwright** | Screenshots of the hero at fixed times (0.5s, 2s, 4s) for visual checks | dev dependency | Every visual change: compare against the reference |
| **Python + `global-land-mask`** | Generates the globe's land grid | `pip install global-land-mask` | Once (M2) |

## Libraries (shipped to visitors). Add each one with a reason, per RULES.

| Library | Why |
|---|---|
| `three`, `@react-three/fiber`, `@react-three/drei` | The city and globe (ADR 0004). Drei provides CameraControls, Html labels, Instances and Line. |
| `@react-three/postprocessing` (only N8AO + SMAA) | **Ambient occlusion** gives the blocks real contact shadows and depth with no glow. It's the biggest single step up in quality. SMAA gives crisp edges. **No bloom** (DESIGN §7). |
| `troika-three-text` (through drei `<Text>`) | Crisp SDF mono labels inside the 3D scene that stay sharp at any zoom |
| `gsap` (or `motion`) | Choreographs the intro timeline and the panel transitions |
| `lenis` | Smooth scrolling for the HTML sections below the hero (optional; test that it feels right) |

## Ways to raise the quality further (ranked by impact for the effort)

1. **Ambient occlusion and one soft directional shadow.** Blocks stop looking pasted on, and the street layer reads as a real surface.
2. **Thin edge lines on buildings** (EdgesGeometry, about 8% white). That crisp, line-drawn feel is a large part of why the groma view looks premium.
3. **Fly-to choreography.** The camera arcs slightly upward, the panel slides in 150ms after, and the borough's subway lines brighten while the others dim. Timing matters more than effects.
4. **Real data detail.** Real footprints, real routes and real station positions. People recognize their own neighborhood, and that's the wow.
5. **The station countdown loading screen.** A segmented counter while the city loads. It turns waiting into part of the experience.
6. **Live touches (later):** NYC time sets the window lights, trains move at roughly real headways, and the ESB follows its real light schedule.
7. **Sound (opt-in, off by default):** a quiet subway chime when a panel opens. A small touch, but people remember it. Always muted until the visitor turns it on.
8. **A custom cursor over the map:** a small crosshair with the mono coordinates of the hovered spot (the Cursor Interaction category on details.so).

What **not** to add: bloom, particles, glow, lens effects, parallax photos or 3D text. All of them would undercut the clean diagram look.
