# Dhruv Sharma: Portfolio

A personal site built around a layered 3D model of New York City:

- The subway runs on the bottom layer, underground.
- Manhattan, FiDi and Downtown Brooklyn rise up from the street layer above it.
- Amber station entrances connect the two layers.

The five boroughs are the five sections of the site, and the last subway stop is the contact page. Click a borough and the camera flies there and opens that section.

| Borough | Section |
|---|---|
| Manhattan (Times Square) | **About**: includes a 3D globe of the 10 cities I've lived in, from Ahmedabad to Dallas |
| Brooklyn (Downtown) | **Projects** |
| The Bronx | **Experience**: work and research |
| Queens (JFK / LGA) | **Travel**: places I've visited |
| Staten Island | **Interests** |
| The last stop | **Say hi** |

**Status: rebuilding.** The direction changed on Nov 20, 2026. The current code (v0.2) still renders the old pixel-skyline page. [TASKS.md](TASKS.md) says what gets built next and in what order.

## Read these first

| File | What it's for |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Instructions for AI coding agents. Start here if you're Claude Code. |
| [docs/HERO-NYC.md](docs/HERO-NYC.md) | **The spec for the 3D city hero.** The single most important doc. |
| [PRD.md](PRD.md) | What the site is, who it's for, and what success looks like |
| [DESIGN.md](DESIGN.md) | Visual language: color, type, motion, the layers |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Code structure, packages, data pipeline, rendering |
| [RULES.md](RULES.md) | Non-negotiables (content truth, design, code) |
| [TASKS.md](TASKS.md) | Ordered backlog |
| [PROGRESS.md](PROGRESS.md) | Log of what's done |
| [docs/CONTENT.md](docs/CONTENT.md) | Every piece of content on the site: what I have, and what's still `[PLACEHOLDER]` |
| [docs/ADDING-A-PROJECT.md](docs/ADDING-A-PROJECT.md) | How to add a project: `/add-project` command or by hand |
| [docs/INSPIRATION.md](docs/INSPIRATION.md) | References, including the saved details.so examples |
| [LEARN.md](LEARN.md) | Concepts behind the build, for me |
| [docs/REUSE.md](docs/REUSE.md) | Reusing the design system in Faxtract, Kindling, PhoneGym |

## Quick start

```bash
nvm use            # Node 22 (see .nvmrc); Node >= 20.9 works
make install       # npm install for every workspace
make dev           # http://localhost:3000
make check         # typecheck + production build: run before every push
```

No env vars are needed to run the site. The optional integrations are described in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Stack

- Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind 4
- Three.js via react-three-fiber and drei for the city and the globe
- Build-time data pipeline in `scripts/`. It turns the NYC Open Data and MTA GTFS files into compact assets under `apps/web/public/data/`.
- An npm-workspaces monorepo, so the design system can be shared with other projects

## Mocks

The design mocks are in `docs/reference/canvas-designs/`:

- `Groma.dc.html` is the target look.
- `Metro3D.dc.html` has the interactions and the globe.

They're hand-drawn 2D canvas prototypes, so use them as references and don't copy their code.
