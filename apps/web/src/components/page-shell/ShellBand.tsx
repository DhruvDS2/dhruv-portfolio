// The band (Lane S3): a transparent window onto the live map canvas, which Lane F keeps fixed
// behind every route. No background, no content: the camera frames the station inside it
// (S1 frameBand with getBandRect()). Height from TRANSITION.bandVh / bandVhPhone via the
// --band-h / --band-h-phone variables set on [data-shell="root"]. Decorative for assistive
// tech; the station name is in the sign's h1 below.
export function ShellBand() {
  return <div data-shell="band" aria-hidden="true" className="h-[var(--band-h-phone)] md:h-[var(--band-h)]" />
}
