# CLAUDE.md: instructions for AI coding agents

**Active build brief: docs/CITY-BUILD.md. Every agent reads it at the start of every session.**

## Orchestrator job (docs/ORCHESTRATOR.md)
Phase 1 of docs/CITY-BUILD.md was started on 2026-11-21 after Dhruv's code word. Lanes run in git worktrees at `../dp-<lane>` on `lane/<lane>-<task>` branches; only Lane I (the integrator) merges to `master`. The job stops at **Gate 1**: post the packet and wait for Dhruv. Don't start Phase 2 until he approves Gate 1.

You're working on Dhruv Sharma's portfolio. **In your first session, follow docs/KICKOFF.md.** Read this file and RULES.md before any change.

## Context in 30 seconds
- **What we're building:** a layered 3D NYC hero (docs/HERO-NYC.md) in the groma.md style.
  - The subway runs on the underground layer.
  - Manhattan, FiDi and Downtown Brooklyn rise as blocks at street level.
  - Amber station entrances connect the two layers.
- **The boroughs are the navigation:**
  - About = Manhattan (includes a 3D globe of the 10 cities he's lived in)
  - Projects = Brooklyn
  - Experience = The Bronx
  - Travel = Queens
  - Interests = Staten Island
  - Say hi = the last stop
- **Stack:** Next.js 16, React 19, Tailwind 4 and TS strict, in an npm-workspaces monorepo. New packages: `@dhruv/city` and `@dhruv/globe` (react-three-fiber). `@dhruv/ui` holds tokens and signage components.
- **Current state:** the code is still v0.2, the pixel skyline. It's legacy and gets replaced. The content files in `apps/web/src/content/` are current and valuable; keep them.
- **Docs map:**
  - PRD.md: what and why
  - DESIGN.md: the look
  - ARCHITECTURE.md: how
  - TASKS.md: order of work
  - docs/CONTENT.md: every piece of copy, and what's still missing
  - docs/TOOLING.md: tools and libraries
  - docs/INSPIRATION.md: references
  - PROGRESS.md: the log

## Hard rules (summary of RULES.md)
1. Never invent numbers or personal details. Unknown → `[PLACEHOLDER]`.
2. No Texas A&M. No puns. Don't copy other people's signature lines.
3. Color only means something: MTA route colors, section accents, amber entrances and teal slabs, plus small, dim, pixel-sharp window and train lights. Everything else is grayscale. No glow, bloom or halos.
4. Every section must also work as plain HTML without WebGL.
5. Performance budget: fewer than 50 draw calls, 60fps on a MacBook Air, city.bin under about 3 MB gzipped.
6. Builds never hit the network. Data is preprocessed by `npm run data` and committed.
7. Respect reduced motion. Pause the scene when it's off-screen.
8. `npm run check` must pass before you say you're done.

## How to work
- **Match the references.** For any visual work, compare a screenshot against `docs/reference/groma-reference.png` and the mocks in `docs/reference/canvas-designs/`. Post the comparison to Dhruv.
- **Data:** verify dataset IDs and field names when you download. Write them in the script header. Never guess.
- **UI around the city** (panels, loading screen, nav, cards): if the `details` MCP is connected, search 3–5 references first. Start from docs/INSPIRATION.md. Summarize what's good, propose one direction, then build. Take ideas, never copy code or assets.
- **Architecture map:** after structural changes, run `groma web` and keep the map current (docs/TOOLING.md).
- **Adding a project:** use `/add-project` or follow [docs/ADDING-A-PROJECT.md](docs/ADDING-A-PROJECT.md). Set both `category` and `date`; see HERO-NYC.md for the category → subway line mapping.
- **Copy** goes in `content/*.ts`. **Reusable visuals** go in `packages/*`. **Page composition** goes in `apps/web`.
- When you finish something, tick it in TASKS.md and add one line to PROGRESS.md.

## Design research with details.so

Use the `details` MCP **before building or restyling any visible UI**: sections, panels, the loading screen, nav, cards, transitions, hover states. Skip it only for pure logic or data work.

**Search by interaction or section category, not by product type.**
Good queries: `Page Transition`, `Pinned Scroll`, `Preloader`, `Card Hover`, `Cursor Interaction`, `Text Reveal`, `Steps Features`, `Stats`, `Hero`, `Footer`.
Queries like "analytics dashboard" return irrelevant e-commerce pages — avoid them.

**My boards come first.** Before any broad search, check my saved boards: "portfolio inspo", "Faxtract", and "Kindling", plus everything under All saved (listed in docs/INSPIRATION.md). Read my notes on each item; they say what to take from it.

**Pull 3–5 references at most per piece of UI.** More than that blurs the direction.

**Prefer Vault items when code exists.** Use the Vault's code and context as a starting point, then rewrite it into our design system (tokens, two fonts, no glow, MTA colors only). Never paste third-party code or assets as-is.

**Always report before building**, in this format:
- **Reference → what we take → what we leave out**, one line each
- **Chosen direction:** 2–3 sentences
- **Fit check:** how it obeys DESIGN.md and RULES.md

Then build only after Dhruv says go, unless he's already said "just build it".

**After building,** take screenshots via claude-in-chrome on localhost:3000 and compare them with the main reference. List any gaps, and fix them before showing Dhruv.

**Log every reference used** in docs/INSPIRATION.md under the right section: site, category, what we took, and where in the code.

**Time-box research to about 15 minutes per piece.** Building beats browsing.

Use `/inspo` to run this workflow for a specific piece of UI. Use `/inspo-notes` to annotate a board.

## Commands
```bash
make dev          # localhost:3000
make check        # typecheck + build
npm run data      # (to add in M0) rebuild public/data/* from data-raw/
groma web         # architecture map at localhost:4747
```

## Gotchas
- `@dhruv/*` packages ship TS source. Next compiles them via `transpilePackages`; add new packages there and add an `@source` line in `globals.css`.
- r3f: keep per-frame work in `useFrame` with refs, never React state. Hover state lives in the raycaster, not in React.
- Lazy-load the scene with `next/dynamic({ ssr: false })` and keep the HTML hero copy server-rendered.
- The legacy `SkylineEngine` is `@ts-nocheck`. Don't spread that into the new packages.

<!-- groma:start -->
## Groma

This project uses Groma. Before you scan, inspect, or curate architecture, or change files for a Backlog task, run `groma agent-instructions` and read the guide it names for that job. When it reports a first scan, ask the user whether they want you to curate the architecture. Do not edit Groma-owned architecture files directly.
<!-- groma:end -->
