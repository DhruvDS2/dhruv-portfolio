import { RouteBullet, SignageBand } from "@dhruv/ui"
import type { StationMeta } from "@/lib/stations"
import { STATION_H1_ID } from "@/components/page-shell/contract"

// MTA-style station sign (DESIGN.md §4): a black signage band with a thin white rule, the
// section name (or a project's name) in white Helvetica, the section's route bullet(s) in its
// accent colour, and a small mono line (the parent section on nested pages, a subtitle like
// "End of the line"). Station names ("Times Sq") are for the ride HUD only (Dhruv, Nov 21). Server-safe (no hooks); also used by the client
// <RouteSign> island in the (sections) layout.
//
// THE SIGN RENDERS THE PAGE'S ONLY <h1>. Section pages under app/(sections)/ must not render
// another <h1>; start their own headings at <h2>. The h1 reads "<station>, <section>"
// ("About"; "Faxtract, Projects" on a nested page); bullets are decorative. `as="h2" | "h3"` is for previews only
// (dev-shell): no id, not focusable.
//
// details.so: Eladio Dieste (hairline rule with small labels set right under it, one big name),
// Alexandre Araujo (a plain heading set flush on the content edge). Log: docs/INSPIRATION.md.
export function StationSign({ station, as = "h1" }: { station: StationMeta; as?: "h1" | "h2" | "h3" }) {
  const Heading = as
  const isPageHeading = as === "h1"
  const nested = station.name !== station.sectionLabel
  const line = [nested ? station.sectionLabel : null, station.subtitle].filter(Boolean).join(" · ")
  return (
    <SignageBand as="div" innerClassName="pt-5 md:pt-6">
      <Heading
        id={isPageHeading ? STATION_H1_ID : undefined}
        tabIndex={isPageHeading ? -1 : undefined}
        className="m-0 font-sans font-bold text-[var(--sg-ink)] outline-offset-[6px] focus-visible:outline-2 focus-visible:outline-[var(--sg-ink)]"
      >
        <span className="flex flex-wrap items-center gap-x-[0.28em] gap-y-2 text-[clamp(40px,6.2vw,76px)] leading-[0.98] tracking-[-0.035em] [--bullet-size:clamp(30px,4.4vw,54px)]">
          <span className="text-balance">
            {station.name}
            <span className="sr-only">,</span>
          </span>
          <span className="inline-flex gap-[0.12em] tracking-normal" aria-hidden="true">
            {station.bullets.map(b => (
              <RouteBullet key={b.letter + b.accent} letter={b.letter} color={b.accent} />
            ))}
          </span>
        </span>
        {line && (
          <span className="mt-4 block font-mono text-[12px] font-medium uppercase leading-[1.4] tracking-[0.08em] text-[var(--sg-ink-2)] md:mt-5 md:text-[13px]">
            <span className="sr-only">, </span>{line}
          </span>
        )}
      </Heading>
    </SignageBand>
  )
}
