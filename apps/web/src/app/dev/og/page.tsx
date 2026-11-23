// /dev/og: the Open Graph card, 1200×630 (lane FB). DEV ONLY: 404 in production.
// scripts/og.mjs opens it with Playwright, screenshots #og and writes public/og.png, which
// lib/seo.ts wires into every page's metadata. Nothing here runs at build time, so there is no
// next/og and no font fetch: the name is set in the self-hosted Inter Tight from the root layout.
//
// Composition = the hero's (DESIGN.md §3, §6): the no-WebGL poster still (our own render,
// scripts/poster.mjs) with the island right of centre, the hero fade on the left, and the name
// in Inter Tight 700 at −0.045em in --sg-ink. Nothing else: "a still of the city with my name".
import type { CSSProperties } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { profile } from "@/content/site"

const isProd = process.env.NODE_ENV === "production"

// No dev title in the production 404.
export function generateMetadata(): Metadata {
  return isProd ? {} : { title: "OG card (dev)", robots: { index: false, follow: false } }
}

const OG_SIZE = { width: 1200, height: 630 } as const

const frame: CSSProperties = {
  position: "fixed", left: 0, top: 0, ...OG_SIZE, zIndex: 9999, overflow: "hidden",
  backgroundColor: "var(--sg-bg)",
  // The desktop still (2880×1800), cropped like the hero (island centre at 66% of the width).
  backgroundImage: "url(/poster/desktop.webp)",
  backgroundSize: "cover",
  backgroundPosition: "66% 50%",
  backgroundRepeat: "no-repeat",
}

const name: CSSProperties = {
  position: "absolute", left: 80, top: "50%", transform: "translateY(-50%)", margin: 0,
  fontFamily: '"Inter Tight", sans-serif', fontWeight: 700, fontSize: 116, lineHeight: 0.92,
  letterSpacing: "-0.045em", color: "var(--sg-ink)",
}

export default function DevOgPage() {
  if (isProd) notFound()
  const [first, ...rest] = profile.name.split(" ")
  return (
    // data-theme="dark": the card is a night still, so it keeps the night tokens whatever the
    // visitor's (or the capturing browser's) theme is (lane C5).
    <div id="og" data-theme="dark" style={frame}>
      {/* Same fade as the hero copy (@dhruv/ui .sg-hero-fade: 40vw = 480px at this width). */}
      <div className="sg-hero-fade" aria-hidden="true" />
      <p style={name}>
        <span style={{ display: "block" }}>{first}</span>
        {rest.length > 0 && <span style={{ display: "block" }}>{rest.join(" ")}</span>}
      </p>
    </div>
  )
}
