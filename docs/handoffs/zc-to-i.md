# Handoffs from zones Lane C (project line) to I

## Pass the loaded subway.json to `<ProjectLine>` (saves a second fetch)
- **File(s):** `packages/city/src/City.tsx` (the frozen mount line)
- **Change:**
  ```tsx
  {projects && projects.length > 0 && <ProjectLine projects={projects} reducedMotion={reducedMotion} onOpen={onProjectOpen} subway={subwayData} />}
  ```
  `subway?: SubwayData | null` is a new **optional** prop on `ProjectLineProps`; the three
  contract props (`projects`, `reducedMotion`, `onOpen`) are unchanged.
- **Why:** the line is cut from the R train's shape in subway.json. Without the prop,
  `ProjectLine` loads `/data/subway.json` itself through `loaders.ts`' `loadSubway`, which is
  usually served from the HTTP cache but can mean a second ~430 KB request, and it ignores a
  non-default `data.subway` URL.
- **Blocking?** no. It works today with the built-in fetch (screenshots in `docs/screens/zc/`).

## CityHero wiring (Lane F owns `CityHero.tsx`; listed here so it isn't lost)
- **File(s):** `apps/web/src/components/hero/CityHero.tsx`
- **Change:** pass the project stations and the open handler (exact snippet in the
  PROGRESS line for zones C and in the Lane C report):
  ```tsx
  import type { CityProps, ProjectStation, SectionDef } from "@dhruv/city"
  import { projects } from "@/content/projects"

  // Module scope, so the array is stable between renders.
  const PROJECT_STATIONS: ProjectStation[] = projects.map(p => ({
    slug: p.slug, name: p.name, tagline: p.tagline, date: p.date, featured: !!p.featured,
  }))
  // in <City …>:
  //   projects={PROJECT_STATIONS}
  //   onProjectOpen={(slug) => router.push(`/projects/${slug}`)}   // or window.location.assign
  ```
- **Why:** `City` mounts `<ProjectLine>` only when `projects.length > 0`.
- **Blocking?** no. Lane C tested with this exact mapping as an uncommitted local edit.

## Landmark labels publish their boxes, so project labels keep off them
- **File(s):** `packages/city/src/scene/LandmarkLabels.tsx` (v1 part 5 / Lane B)
- **Change:** at the end of step 2 (label placement), publish the placed label boxes:
  ```ts
  cam.userData.landmarkLabelBoxes = s.boxes   // CSS px, y up, [x0, y0, x1, y1] (already padded)
  ```
  Optionally (only if the landmark labels should also yield): treat
  `cam.userData.projectLabelBoxes` (same format, published by `projectLine/index.tsx`) as
  obstacles. Keep it one-way if in doubt: landmarks win, project labels avoid them.
- **Why:** the two label systems are placed independently. In the 30-station stress capture
  (`docs/screens/zc-stress/variant-…plHover=fake-3…png`) a hovered project label lands on
  "Flatiron". `ProjectLine` already reads `landmarkLabelBoxes` (no-op until it exists).
- **Blocking?** no. At rest with the real 8 projects nothing overlaps (`docs/screens/zc/`).
