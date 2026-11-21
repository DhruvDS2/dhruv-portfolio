# Adding a project

Two ways to add a project to the site. Both end up writing one object to `apps/web/src/content/projects.ts`.

---

## Way 1 — slash command (recommended)

Type `/add-project` in a Claude Code session. It will ask you everything it needs in one message, then write the entry, run the type-check, log it in PROGRESS.md, and tell you which subway line and station number the project landed on in Brooklyn.

---

## Way 2 — by hand

Add one object to the `projects` array in `apps/web/src/content/projects.ts`. Follow this template exactly:

```ts
{
  slug: "my-project",          // kebab-case, used in the URL /projects/my-project
  name: "My Project",
  tagline: "One line shown on cards. No puns.",
  year: "2026",
  date: "2026-03",             // YYYY-MM — sorts the station on its subway line
  category: "agents",          // agents | ml-research | infra | product | graphics | hackathon
  status: "shipped",           // shipped | building | planned
  featured: "light",           // optional: "light" | "dark" — max 4 featured at once
  route: ["INPUT", "OUTPUT"],  // optional: one-line transformation shown on the card
  stats: [
    { value: "95%", label: "accuracy" },   // real numbers only; use "[ADD]" if unknown
  ],
  stack: ["Python", "FastAPI", "React"],
  links: [
    { label: "GitHub", href: "https://github.com/..." },
  ],
  media: { src: "/media/my-project.mp4", alt: "Demo of My Project" },  // optional
  sections: [
    { heading: "The problem", body: ["One paragraph. Keep scope honest."] },
    { heading: "What I built", body: ["What you did, not what the system does. Use '[PLACEHOLDER]' for anything you haven't written yet."] },
    { heading: "Results",      body: ["Real numbers only. '[PLACEHOLDER]' if unknown."] },
  ],
},
```

### Rules (from RULES.md)

- Every number must be real. Unknown → `[ADD]` for stats, `[PLACEHOLDER]` for prose.
- No Texas A&M anywhere on the site.
- Maximum 4 featured projects. Un-feature one before featuring a new one.
- Station order on the Brooklyn subway map is determined solely by `date`. Projects without a date float to the end of their line.

### After adding by hand

1. Run `npm run check` — it must pass.
2. Add one line to `PROGRESS.md`: `Added project <name> (category, YYYY-MM)`.

---

## Category → subway line reference

| Category | Lines | Color |
|---|---|---|
| `agents` | 4 / 5 / 6 | green |
| `ml-research` | B / D / F / M | orange |
| `infra` | A / C / E | blue |
| `product` | N / Q / R / W | yellow |
| `graphics` | G | light green |
| `hackathon` | 7 | purple |

The full layout spec is in [docs/HERO-NYC.md](HERO-NYC.md).
