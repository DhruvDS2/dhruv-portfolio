# Lane G → Lane F

From branch `lane/g-g1-g2` (G1 + G2). These need Lane I's wiring first (`g-to-i.md`: the
`apps/web/package.json` dependency, `npm install` and `transpilePackages`).

## Tailwind @source for the globe package
- **File(s):** `apps/web/src/app/globals.css`
- **Change:** after the existing `@source "../../../../packages/city/src";` line:
  ```css
  @source "../../../../packages/globe/src";
  ```
- **Why:** CLAUDE.md's rule for new `@dhruv/*` packages. The package has no Tailwind classes today (only inline styles on the wrapper), so this is for G3–G5 controls (World / USA / India / + / −).
- **Blocking?** no.

## A dev route so the harness can screenshot the globe
- **File(s):** new `apps/web/src/app/dev/globe/page.tsx` and `apps/web/src/app/dev/globe/GlobeDev.tsx` (or wherever you keep dev-only routes)
- **Change:**
  ```tsx
  // GlobeDev.tsx
  "use client"
  import dynamic from "next/dynamic"
  import type { GlobeProps } from "@dhruv/globe"

  const Globe = dynamic<GlobeProps>(
    () => import("@dhruv/globe").then((m) => ({ default: m.Globe })),
    { ssr: false, loading: () => <div style={{ width: "100%", height: "100%" }} /> },
  )

  // ?lon=&lat=&zoom= pick the view (defaults: the mock's opening view, lon 75 / lat 18 / zoom 1).
  export function GlobeDev({ lon, lat, zoom }: { lon?: number; lat?: number; zoom?: number }) {
    const view = lon !== undefined && lat !== undefined ? { lon, lat, zoom } : undefined
    return (
      <div style={{ width: 720, height: 720, background: "#050607" }}>
        <Globe landmask="/data/landmask.json" view={view} />
      </div>
    )
  }
  ```
  ```tsx
  // page.tsx (server component)
  import { notFound } from "next/navigation"
  import { GlobeDev } from "./GlobeDev"

  export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
    if (process.env.NODE_ENV === "production") notFound()
    const q = await searchParams
    const n = (v: string | undefined) => (v === undefined ? undefined : Number(v))
    return <GlobeDev lon={n(q.lon)} lat={n(q.lat)} zoom={n(q.zoom)} />
  }
  ```
- **Why:** G2 could only be checked with a throwaway static page (the same shader and decoder modules, with plain three.js instead of the r3f wrapper). A route lets `npm run shots` capture the real `<Globe>` component, and G3–G5 need it anyway until the About panel mounts the globe.
- **Blocking?** no. If you'd rather not add a dev route, the first real mount (About section / panel, Phase 3) does the same job.
