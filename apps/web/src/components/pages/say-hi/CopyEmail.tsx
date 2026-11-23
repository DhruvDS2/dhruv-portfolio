"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"

// Copy-email button (client island, RULES 14). Clipboard API first; if it's blocked (insecure
// origin, permissions), select the visible address so the visitor can press ⌘C / Ctrl+C.
// The result is announced through a polite status region; the label swap is instant (no motion).
// The server HTML has the button `hidden` (it can't do anything without JS); it shows once this
// island hydrates. No-JS visitors get SayHiBody's <noscript> select-to-copy address instead.
const noSubscribe = () => () => {}
export function CopyEmail({ address, targetId, copyLabel, copiedLabel }: {
  address: string; targetId: string; copyLabel: string; copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false)
  // false on the server and during hydration, true once the island is live.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 2000)
    } catch {
      const el = document.getElementById(targetId)
      const sel = window.getSelection()
      if (el && sel) {
        const range = document.createRange()
        range.selectNodeContents(el)
        sel.removeAllRanges()
        sel.addRange(range)
      }
    }
  }

  return (
    <>
      <button
        type="button"
        hidden={!live}
        onClick={copy}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 border border-[rgb(var(--sg-line-rgb)/0.28)] bg-transparent px-4 font-mono text-[12px] uppercase tracking-[0.08em] text-[var(--sg-ink)] outline-offset-4 hover:border-[var(--sg-ink)] focus-visible:outline-2 focus-visible:outline-[var(--sg-ink)] [&[hidden]]:hidden"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5">
          {copied ? <path d="M2 7.5 5.5 11 12 3.5" /> : <><rect x="4.5" y="4.5" width="8" height="8" /><path d="M9.5 4.5v-3h-8v8h3" /></>}
        </svg>
        {copied ? copiedLabel : copyLabel}
      </button>
      <span role="status" className="sr-only">{copied ? copiedLabel : ""}</span>
    </>
  )
}
