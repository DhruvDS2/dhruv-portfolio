// /dev/mapbox: lane MB comparison spike (spike/mapbox only, never merged). Mapbox GL JS v3 Standard
// (night) recreating the About → Experience trip. Dev only: production builds 404 here.
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { MapboxDemo } from "./MapboxDemo"

export const metadata: Metadata = { title: "Mapbox spike (dev)", robots: { index: false, follow: false } }

export default function DevMapboxPage() {
  if (process.env.NODE_ENV === "production") notFound()
  return <MapboxDemo />
}
