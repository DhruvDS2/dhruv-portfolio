"use client"
// The shell's sign for the current route (Lane S3). A client island only because layouts don't
// re-render on navigation (Next 16): a server-rendered sign in app/(sections)/layout.tsx would
// stay on "Times Sq" after a client navigation to /projects. It is still server-rendered HTML
// on every request, so deep links and no-JS readers get the full sign.
//
// The station comes from the segments below app/(sections)/ (lib/stations.ts resolveStation):
// ["about"] → Times Sq; ["projects", slug] → the project's own station, its name taken from
// `nested` (built by the layout on the server from content/projects.ts).
import { useSelectedLayoutSegments } from "next/navigation"
import { resolveStation, type ExtraStations, type NestedStationNames } from "@/lib/stations"
import { StationSign } from "./StationSign"

export function RouteSign({ nested, extra, className }: {
  nested?: NestedStationNames; extra?: ExtraStations; className?: string
}) {
  const segments = useSelectedLayoutSegments()
  const station = resolveStation(segments, { nested, extra })
  if (!station) return null
  return (
    <div data-shell="sign" data-station={station.section} className={className}>
      <StationSign station={station} />
    </div>
  )
}
