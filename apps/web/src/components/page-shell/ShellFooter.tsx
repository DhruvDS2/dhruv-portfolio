import { TravelLink } from "@/components/travel/TravelLink"
import { footer } from "@/content/pages"

// Footer on every section page (PAGES-RUN §C): the name + "Back to the map". Grayscale only.
// "Back to the map" is a trip (lane T4): UNFOLD → UNDIVE through lib/travel.ts; a plain client
// navigation when the map isn't live, and an ordinary link without JS.
// Copy from content/pages.ts `footer` (RULES 13; p2-to-i): the label and its href.
export function ShellFooter({ name, back = footer.backToMap }: { name: string; back?: { label: string; href: string } }) {
  return (
    <footer data-shell="footer" className="border-t border-[var(--sg-chip-line)] px-4 md:px-8">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-x-8 gap-y-1 py-5 md:py-7">
        <p className="m-0 text-[15px] font-bold tracking-[-0.01em] text-[var(--sg-ink)]">{name}</p>
        <TravelLink
          href={back.href}
          source="footer"
          className="inline-flex min-h-11 items-center gap-2.5 font-mono text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--sg-ink)] no-underline decoration-2 underline-offset-[6px] hover:underline focus-visible:underline"
        >
          <span aria-hidden="true">←</span>
          {back.label}
        </TravelLink>
      </div>
    </footer>
  )
}
