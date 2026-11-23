import { askAiHref, isPlaceholder, pageLabels } from "@/content/pages"
import type { SayHiPage } from "@/content/types"
import { displayHref, LABEL, PageBody, RULE, Row, Txt } from "../shared/ui"
import { SITE_TOKEN, type AskAiLink } from "./askAi"
import { AskAiLinks } from "./AskAiLinks"
import { CopyEmail } from "./CopyEmail"

// /say-hi (South Ferry, "End of the line" on S3's sign). Three rows: what I'm looking for →
// big link rows (email first, with a copy button) → "Ask your AI about me". Link rows are ruled
// full-width cells with a mono label (details.so: Dhruv's saved Telkom-OT footer; the oversized
// address from Simon Holm, kept to one line). Server component with two small client islands.

const EMAIL_ID = "say-hi-email"

export function SayHiBody({ page }: { page: SayHiPage }) {
  const { headings: h, email } = page
  const needsOrigin = isPlaceholder(page.askAi.siteUrl)
  const ai: AskAiLink[] = page.askAi.targets.map((t) => ({
    id: t.id,
    label: t.label,
    href: askAiHref(t.id),
    template: needsOrigin ? askAiHref(t.id, SITE_TOKEN) : undefined,
  }))

  return (
    <PageBody label="say-hi">
      <Row id="looking-for" index={1} heading={h.lookingFor}>
        <p className="m-0 max-w-[30ch] text-[clamp(24px,3.2vw,34px)] font-medium leading-[1.2] tracking-[-0.02em]">
          <Txt value={page.lookingFor} />
        </p>
      </Row>

      <Row id="links" index={2} heading={h.links}>
        <ul className="m-0 list-none p-0">
          {page.links.map((l) => {
            const isEmail = l.href === email.href
            return (
              <li
                key={l.label + l.href}
                className={`grid grid-cols-1 items-center gap-x-6 gap-y-2 border-t ${RULE} py-5 first:border-t-0 first:pt-0 sm:grid-cols-[120px_minmax(0,1fr)_auto]`}
              >
                <span className={LABEL}>{l.label}</span>
                {isPlaceholder(l) ? (
                  <span className="text-[17px]"><Txt value={l.href} /></span>
                ) : (
                  <a
                    href={l.href}
                    className="group flex min-h-11 min-w-0 items-center gap-3 text-[clamp(21px,3vw,34px)] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--sg-ink)] no-underline"
                  >
                    <span
                      id={isEmail ? EMAIL_ID : undefined}
                      className="min-w-0 break-words underline decoration-transparent decoration-2 underline-offset-[7px] transition-[text-decoration-color] duration-150 group-hover:decoration-[var(--sg-ink)] motion-reduce:transition-none"
                    >
                      {displayHref(l.href)}
                    </span>
                    {!isEmail && <span aria-hidden="true" className="text-[0.7em] text-[var(--sg-ink-2)] group-hover:text-[var(--sg-ink)]">↗</span>}
                  </a>
                )}
                {isEmail ? (
                  <div className="justify-self-start sm:justify-self-end">
                    <CopyEmail address={email.address} targetId={EMAIL_ID} copyLabel={email.copyLabel} copiedLabel={email.copiedLabel} />
                  </div>
                ) : (
                  <span aria-hidden="true" className="hidden sm:block" />
                )}
                {/* No JS: the copy button stays hidden, so the address comes again as one-click-select
                    text on its own line under the link (not in the button's column, which would
                    squeeze the big address). */}
                {isEmail && (
                  <noscript className="sm:col-span-2 sm:col-start-2">
                    <span className="inline-flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border border-dashed border-[rgb(var(--sg-line-rgb)/0.28)] px-4">
                      <span className={LABEL}>{pageLabels.sayHi.copyFallback}</span>
                      <span className="select-all font-mono text-[13px] text-[var(--sg-ink)]">{email.address}</span>
                    </span>
                  </noscript>
                )}
              </li>
            )
          })}
        </ul>
      </Row>

      <Row id="ask-ai" index={3} heading={h.askAi}>
        <p className="m-0 max-w-[60ch] text-[17px] leading-[1.55]">
          <Txt value={page.askAi.intro} />
        </p>
        <div className="mt-6">
          <AskAiLinks links={ai} note={pageLabels.sayHi.opensChat} />
        </div>
      </Row>
    </PageBody>
  )
}
