import type { CSSProperties, ReactNode } from "react"
import { projects } from "@/content/projects"
import { profile } from "@/content/site"
import { BAND_HEIGHT, ShellBand, ShellFooter, StationFocus } from "@/components/page-shell"
import { RouteSign } from "@/components/station-sign"
import { DEV_STATIONS, type NestedStationNames } from "@/lib/stations"
import { PLATFORM_INFO, PlatformOverlay } from "@/components/platform"

// Section page shell (Lane S3; docs/TRANSITIONS-RUN.md §A FOLD end state, PAGES-RUN.md §C).
// Server-rendered; a deep link renders exactly this with no animation:
//
//   [data-shell=root]         relative, z 1 (Lane F's fixed canvas sits behind at z 0)
//     [data-shell=band]       transparent window onto the canvas, 38vh (30vh under 768px)
//     [data-shell=panel]      solid #050607, 3px white top rule, scrolls with the page
//       <main id="main">
//         [data-shell=sign]   station sign = the page's ONLY <h1 id="station-h1">
//         [data-shell=content] 12-col grid, max 1100px: {children}
//       [data-shell=footer]   name + "Back to the map"
//
// RULES FOR PAGE FILES (app/(sections)/<route>/page.tsx):
//   - No <h1> and no <main>: the shell has both. Headings start at <h2>.
//   - Return rows: each direct child of the page is a full-width grid row; narrow one with
//     Tailwind on the row itself, e.g. `md:col-span-8` or `md:col-span-6 md:col-start-7`.
//   - Don't render a sign. The station comes from the route (lib/stations.ts). On
//     /projects/[slug] the sign shows the project's `name` from content/projects.ts (NESTED
//     below) with the Projects bullet; a slug missing there falls back to "Union Sq".
//   - Don't hide rows by default: the FOLD stagger (S2) sets its own from-states.
//   - Never hijack scroll; the panel scrolls with the document.

// Nested stations, built on the server so no content ships to the client island.
const NESTED: NestedStationNames = {
  projects: Object.fromEntries(projects.map(p => [p.slug, p.name])),
}
// /dev-shell gets its sign only outside production (its page calls notFound() in production).
const EXTRA = process.env.NODE_ENV === "production" ? undefined : DEV_STATIONS

export default function SectionsLayout({ children }: { children: ReactNode }) {
  const bandVars = { "--band-h": BAND_HEIGHT.desktop, "--band-h-phone": BAND_HEIGHT.phone } as CSSProperties
  return (
    <div data-shell="root" className="relative z-[1]" style={bandVars}>
      <ShellBand />
      <div
        data-shell="panel"
        className="flex min-h-[calc(100vh-var(--band-h-phone))] flex-col border-t-[3px] border-[var(--sg-rule)] bg-[var(--sg-bg)] text-[var(--sg-ink)] md:min-h-[calc(100vh-var(--band-h))]"
      >
        <main id="main" className="flex-1 px-4 pb-20 pt-7 md:px-8 md:pb-28 md:pt-10">
          <div className="mx-auto max-w-[1100px]">
            <RouteSign nested={NESTED} extra={EXTRA} className="mb-10 md:mb-16" />
            <div data-shell="content" className="ps-grid grid grid-cols-12 gap-x-4 gap-y-12 md:gap-x-6 md:gap-y-16">
              {children}
            </div>
          </div>
        </main>
        <ShellFooter name={profile.name} />
      </div>
      <StationFocus />
      {/* R3: on the station platform the content becomes posters on the far wall, plus the LED board + Exit (JS + WebGL only) */}
      <PlatformOverlay info={PLATFORM_INFO} />
    </div>
  )
}
