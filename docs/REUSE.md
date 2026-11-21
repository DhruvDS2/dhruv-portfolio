# REUSE: using this design system in other projects

> **Nov 20 update:** the reusable pieces are now `@dhruv/ui` (tokens, route bullets, signage band, badge, stats), `@dhruv/city` (the layered 3D city; any area, any data) and `@dhruv/globe` (the dotted globe with route arcs). The `@dhruv/skyline` examples below are v0.2 and will be replaced. The three levels still apply. Example ideas: PhoneGym could use a `<City>` slab as an "environment" map, and Faxtract could use `<Globe>` to show referral sources.

Yes, this is built so Faxtract, Kindling, PhoneGym and every project after them
can share the same look. There are three levels, from easiest to most built-out.

## Level 1: a project page on the portfolio (zero setup)
Every project already gets `/projects/<slug>` here. Add an object to
`apps/web/src/content/projects.ts` with `stats`, `sections`, `stack` and `links`.
That's the right home for a case study.

## Level 2: a landing page or demo UI inside the portfolio monorepo
Add `apps/faxtract-site` (or any app) to this repo. It can import the packages
directly:

```tsx
import "@dhruv/ui/styles.css";
import { ScriptHeading, MetroStatGrid, ThemeToggle, themeInitScript } from "@dhruv/ui";
import { Skyline } from "@dhruv/skyline/react";
import { MIDTOWN_TRIO } from "@dhruv/skyline";

<section style={{ position: "relative", height: 520 }}>
  <Skyline night={isDark} layout={MIDTOWN_TRIO} pixelSize={4} />
</section>
<ScriptHeading lead="fax in," mark="order out." />
<MetroStatGrid stats={[{ value: "95.7%", label: "field accuracy" }]} />
```

Remember `transpilePackages: ["@dhruv/ui", "@dhruv/skyline"]` in that app's `next.config`.

## Level 3: separate repos (Faxtract, Kindling, PhoneGym live in their own repos)
Two options:
1. **Install from GitHub** (after TASKS M4 adds a `tsup` build):
   `npm i github:DhruvDS2/dhruv-portfolio#main` with a workspace path, or publish
   the packages to GitHub Packages as `@dhruvds2/ui` and `@dhruvds2/skyline`.
2. **Vendor it:** copy `packages/ui/src/styles.css` (tokens + components) and,
   if you want the skyline, `packages/skyline/src/*`. That's 4 files, no build
   tooling. Fine for Streamlit/FastAPI dashboards too: the CSS tokens and
   classes (`ds-card`, `ds-metro`, `ds-label`, …) work in plain HTML.

## Keeping a family look without sameness
- **Shared:** tokens (paper, ink, highlighters), type stack, MetroCard stats,
  script headings, polaroid/stamp vocabulary, light/dark behavior.
- **Per project:** one accent and one signature visual. Examples:
  - Faxtract: a dithered fax-paper texture, with the accent as the stamp red
  - Kindling: a school-calendar grid, with the accent as ember orange
  - PhoneGym: a pixel phone frame, with the accent as the MetroCard blue
- A new skyline preset per city (Dallas, Austin) is a natural extension: same
  engine, different `_landmarks` layout (TASKS M4).

## Checklist for a new project site
- [ ] `import "@dhruv/ui/styles.css"` and add `themeInitScript` to `<head>`
- [ ] Pick one accent, add it as a CSS variable override
- [ ] Hero: a ScriptHeading + one real metric in MetroStats
- [ ] Link back to the portfolio case study
- [ ] Both themes checked, reduced motion respected
