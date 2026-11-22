import { TravelLink } from "@/components/travel/TravelLink"

// Footer on every section page (PAGES-RUN §C): the name + "Back to the map". Grayscale only.
// "Back to the map" is a trip (lane T4): UNFOLD → UNDIVE through lib/travel.ts; a plain client
// navigation when the map isn't live, and an ordinary link without JS.
export function ShellFooter({ name }: { name: string }) {
  return (
    <footer data-shell="footer" className="border-t border-[var(--sg-chip-line)] px-4 md:px-8">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-x-8 gap-y-1 py-5 md:py-7">
        <p className="m-0 text-[15px] font-bold tracking-[-0.01em] text-[var(--sg-ink)]">{name}</p>
        <TravelLink
          href="/"
          source="footer"
          className="inline-flex min-h-11 items-center gap-2.5 font-mono text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--sg-ink)] no-underline decoration-2 underline-offset-[6px] hover:underline focus-visible:underline"
        >
          <span aria-hidden="true">←</span>
          Back to the map
        </TravelLink>
      </div>
    </footer>
  )
}
