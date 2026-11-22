# RULES

Non-negotiables for anyone changing this repo: me, a collaborator, or an AI agent.

## Content truth
1. **Every number is real.** Metrics come from my actual work. If a number isn't
   known, it stays `[PLACEHOLDER]`. Never estimate, round up, or "make it sound
   better."
2. **Say what I actually did.** At Resolution I *documented* APIs, I didn't
   build the server. ArgusLabs: I built the UI, not the whole system. Keep scope
   honest.
3. **No Texas A&M** anywhere on the site.
4. **No invented personal details.** Don't write feelings, memories or hobbies I
   didn't state. Leave a `[bracket]` for me to fill.
5. Faxtract uses synthetic data only. Always say "no PHI."

## Design
6. **The 3D NYC is the hero and the navigation** (docs/HERO-NYC.md). It's never
   replaced by a photo or a video, and never covered by more than one side panel.
7. **The five boroughs map to five sections, plus the last stop** (About = Manhattan,
   Projects = Brooklyn, Experience = Bronx, Travel = Queens, Interests = Staten
   Island, Say hi = last stop). Don't re-map them without updating HERO-NYC.md.
8. **Color only means something.** It's only allowed for MTA route colors, section
   accents (which are route colors), amber entrances and teal slabs, plus small, dim,
   pixel-sharp window and train lights (DESIGN.md §1). Everything else is grayscale
   (DESIGN.md §2).
9. **No glow, bloom or neon,** and no puns in headings or copy.
10. Two typefaces: Helvetica Neue / Inter Tight and JetBrains Mono. Nothing else.
11. **Every section must work without WebGL** as plain HTML below the hero.
12. New visual patterns that could be reused go into `@dhruv/ui`, `@dhruv/city`
    or `@dhruv/globe`, not one-off inline styles in the app.

## Code
13. Copy lives in `apps/web/src/content/`. Components take data, never hardcode copy.
14. Server components by default. Add `"use client"` only for state, effects or
    browser APIs, and keep those islands small.
15. TypeScript strict. No `any` in the app. (The legacy skyline engine's `@ts-nocheck`
    is known debt; don't spread it into the new packages.)
16. Respect `prefers-reduced-motion` in every animation.
17. Accessibility: real `<button>`/`<a>`, alt text on real photos, decorative
    things `aria-hidden`, text contrast ≥ 4.5:1 in both themes, visible focus.
18. No new runtime dependency without a reason written in the PR or commit
    message. The site should stay small.
19. `npm run check` passes before every push. Don't commit a broken build.

## Process
20. Update `PROGRESS.md` when something ships and `TASKS.md` when priorities change.
21. Big decisions get a short ADR in `docs/decisions/`.
22. When using a details.so reference, log it in `docs/reference/README.md`:
    what it was and what we took. Take ideas, never copy someone's code or assets.

## 3D-specific
- **Performance budget:** fewer than 50 draw calls, city.bin under about 3 MB gzipped, 60fps
  on a MacBook Air. Measure (r3f-perf) before and after any change to the city.
- **Builds never hit the network.** Data is preprocessed by `npm run data` and committed.
- **Verify dataset names and fields** when downloading. Never hardcode guessed IDs or columns.
- **Pause the scene off-screen,** and respect `prefers-reduced-motion` (no intro, no drift,
  instant cuts).
