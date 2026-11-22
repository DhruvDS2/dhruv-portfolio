import Link from "next/link";
import { UI_COPY } from "@/components/hero/uiCopy";

// v1 404 in the section-page layout: a clear window at the top (the band height from
// TRANSITION.bandVh / bandVhPhone; the map shows through it on section routes), then a solid
// panel with the 3px white top rule. Replaces the v0.2 script heading (two typefaces only).
export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col">
      <div className="h-[30vh] shrink-0 md:h-[38vh]" aria-hidden="true" />
      <section className="flex-1 border-t-[3px] border-[var(--sg-ink)] bg-[var(--sg-bg)] px-4 pb-24 pt-10 md:px-20 md:pt-14">
        <p className="m-0 font-mono text-[12px] tracking-[0.08em] text-[var(--sg-ink-2)]">{UI_COPY.notFoundCode}</p>
        <h1 className="m-0 mt-3 text-[40px] font-bold leading-none tracking-[-0.03em] text-[var(--sg-ink)] md:text-[56px]">
          {UI_COPY.notFoundTitle}
        </h1>
        <p className="m-0 mt-4 text-[17px] leading-snug text-[var(--sg-ink-2)]">{UI_COPY.notFoundBody}</p>
        <Link href="/" className="sg-chip mt-8 inline-flex min-h-11 items-center no-underline">
          {UI_COPY.backToMap}
        </Link>
      </section>
    </main>
  );
}
