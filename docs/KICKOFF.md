# KICKOFF: the first Claude Code session

Paste this into Claude Code from the repo root to start.

---

> Read CLAUDE.md, then README.md, docs/HERO-NYC.md, DESIGN.md, ARCHITECTURE.md, RULES.md, TASKS.md, docs/TOOLING.md and docs/CONTENT.md. Look at the reference images in docs/reference/. Open docs/reference/canvas-designs/Groma.dc.html and Metro3D.dc.html to understand the mocks; don't copy their code.
>
> Then, before writing any code, give me:
> 1. A 5-line summary of what we're building, to confirm you understood.
> 2. A setup checklist covering everything I need to install, sign into or provide: Node version, groma.md and Backlog.md, the details.so MCP, Python with global-land-mask, the dataset downloads, and any accounts. Split it into the steps you'll do and the steps I have to do.
> 3. Your plan for M0 in TASKS.md, with the files you'll create and the order you'll go in.
> 4. Any questions or risks. Data size and dataset field names especially.
>
> Then start on M0. Stop and show me a screenshot of the first render of Manhattan next to docs/reference/groma-reference.png before going further.

---

## What a good first session ends with
- `groma web` runs and maps the repo
- The details.so MCP is connected
- `npm run data` has produced `subway.json`, `boroughs.json` and a Manhattan-only `city.bin`
- `<City/>` renders two layers, the subway and Manhattan's buildings in the groma colors
- A screenshot comparison has been posted, and PROGRESS.md is updated
