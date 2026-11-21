# /add-project

Add a new project to `apps/web/src/content/projects.ts`.

## What to do

Ask Dhruv for all of the following in a **single message** (don't send them one at a time):

1. **name** — the display name
2. **tagline** — one line, shown on cards (no puns, no invented claims)
3. **category** — one of: `agents`, `ml-research`, `infra`, `product`, `graphics`, `hackathon`
4. **date** — `YYYY-MM` format; this sorts the station on its subway line. Don't guess — ask if unsure.
5. **status** — `shipped`, `building`, or `planned`
6. **stats** — up to 4 real metrics as `{ value, label }` pairs. Use `[ADD]` for any metric you don't have yet. Never invent numbers.
7. **stack** — comma-separated list of technologies
8. **links** — zero or more `{ label, href }` pairs (GitHub, demo, paper, etc.)
9. **featured** — yes or no. If yes, which style: `light` or `dark`? If there are already 4 featured projects, ask which one to un-feature.
10. **case-study bullets** — a few sentences per section heading (`The problem`, `What I built`, `Results`). Leave a `[PLACEHOLDER]` for anything unknown.
11. **media** — optional path to an image or video under `public/` (e.g. `/media/faxtract-demo.mp4`), plus alt text.

## Rules before writing

- Every number must be real (RULES.md §1). If a stat is unknown, write `[ADD]` as the value.
- No Texas A&M (RULES.md §3).
- Do not invent feelings, memories, or personal details (RULES.md §4).
- Maximum 4 featured projects at once. Un-feature one before featuring a new one if already at 4.

## After Dhruv answers

1. Build the new `Project` object following the shape in `apps/web/src/content/types.ts`.
2. Append it to the `projects` array in `apps/web/src/content/projects.ts` (newest at the bottom).
3. Run `npm run check` from the repo root. Fix any type errors before continuing.
4. Append one line to `PROGRESS.md`: `Added project <name> (category, YYYY-MM)`.
5. If `groma` is running (`curl -s http://localhost:4747` returns HTML), run `groma scan` to refresh the architecture map.
6. Tell Dhruv:
   - which subway **line** the project landed on (category → line mapping from `docs/HERO-NYC.md`)
   - which **station number** it is on that line (count projects with the same category, sorted by date)
   - whether it is **featured** and what its card style is
