"use client"

import { useSyncExternalStore } from "react"
import { SITE_TOKEN, type AskAiLink } from "./askAi"

// "Ask your AI about me": plain links to ChatGPT / Claude / Grok whose URL carries the prefilled
// prompt (content model: sayHiPage.askAi + askAiHref). They are server-rendered and work with no
// JS. While the model's siteUrl is still "[PLACEHOLDER]" (no domain yet), the server also sends a
// template with SITE_TOKEN in place of the URL, and this island swaps in window.location.origin
// after hydration, so the prompt points at the site the visitor is actually on.
const noop = () => () => {}
const readOrigin = () => window.location.origin
const serverOrigin = () => null

export function AskAiLinks({ links, note }: { links: AskAiLink[]; note: string }) {
  const origin = useSyncExternalStore(noop, readOrigin, serverOrigin)
  return (
    <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
      {links.map((l) => {
        const href = origin && l.template ? l.template.split(SITE_TOKEN).join(encodeURIComponent(origin)) : l.href
        return (
          <li key={l.id}>
            <a
              href={href}
              className="inline-flex min-h-11 items-center gap-2 border border-[rgb(var(--sg-line-rgb)/0.28)] px-4 font-mono text-[13px] uppercase tracking-[0.06em] text-[var(--sg-ink)] no-underline outline-offset-4 hover:border-[var(--sg-ink)] focus-visible:outline-2 focus-visible:outline-[var(--sg-ink)]"
            >
              {l.label}
              <span className="sr-only">, {note}</span>
              <span aria-hidden="true" className="text-[var(--sg-ink-2)]">↗</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}
