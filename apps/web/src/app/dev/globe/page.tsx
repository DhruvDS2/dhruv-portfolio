// /dev/globe: the About globe v2 (lane G v2, G1 + G2) on its own, with a stop selector.
// Dev only: production builds 404 here. Query params (for the screenshot harness):
//   stop=1..10  active stop        view=world|usa|india   crop=1  Dub-style crop by the frame
//   progress=0..9  legs drawn      intro=1  draw leg by leg (0.25 s each)
//   rm=1  reduced motion           quality=auto|high|mobile|low
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { places } from "@/content/site"
import { GlobeDemo, type DemoStop } from "./Demo"

const isProd = process.env.NODE_ENV === "production"

// No dev title in the production 404.
export function generateMetadata(): Metadata {
  return isProd ? {} : { title: "Globe (dev)", robots: { index: false, follow: false } }
}

export default function DevGlobePage() {
  if (isProd) notFound()
  const stops: DemoStop[] = places
    .filter((p) => typeof p.lat === "number" && typeof p.lon === "number")
    .map((p) => ({ id: p.slug, name: p.city, lat: p.lat as number, lon: p.lon as number, now: p.current === true }))
  return <GlobeDemo stops={stops} />
}
