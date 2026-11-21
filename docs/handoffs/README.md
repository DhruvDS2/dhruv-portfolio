# Handoffs

A lane that needs a change in a file it doesn't own writes a request here instead of
editing the file (CITY-BUILD.md §0.1). File name: `<from-lane>-to-<to-lane>.md`
(lowercase letters, e.g. `b-to-d.md`, `a-to-i.md`). Shared/frozen files
(constants.ts, types.ts, projection files, package.json files, CLAUDE.md, RULES.md,
DESIGN.md, next.config.ts) go to **I** (the integrator).

Each request:

```md
## <short title>
- **File(s):** path(s) you need changed
- **Change:** exactly what (code snippet if it's small)
- **Why:** what it unblocks
- **Blocking?** yes / no — and what you did meanwhile
```

The integrator applies it or routes it to the owning lane, then marks it `**Done:** <commit>`.
