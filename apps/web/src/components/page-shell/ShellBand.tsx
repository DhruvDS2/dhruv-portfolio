"use client"
import { useRef } from "react"
import { useSwipeBack } from "@/components/phone/useSwipeBack"

// The band (Lane S3): a transparent window onto the live map canvas, which Lane F keeps fixed
// behind every route. No background, no content: the camera frames the station inside it
// (S1 frameBand with getBandRect()). Height from TRANSITION.bandVh / bandVhPhone via the
// --band-h / --band-h-phone variables set on [data-shell="root"]. Decorative for assistive
// tech; the station name is in the sign's h1 below.
// Phones: a one-finger pull down on the band goes back (Lane S5's useSwipeBack, s5-to-i #4). The
// hook never styles the band (the station timeline owns its transform) and never takes page scroll.
export function ShellBand() {
  const band = useRef<HTMLDivElement>(null)
  useSwipeBack(band)
  return <div ref={band} data-shell="band" aria-hidden="true" className="h-[var(--band-h-phone)] md:h-[var(--band-h)]" />
}
