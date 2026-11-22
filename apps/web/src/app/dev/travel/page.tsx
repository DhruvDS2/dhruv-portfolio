// /dev/travel: the ride HUD (Lane T3) over hand-built GTFS fixture trips, with a slider and a
// play button standing in for T4's master timeline. Dev only: production builds 404 here,
// like /dev/transition. docs/TRAVEL-HUD.md explains the controls and the query parameters.
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { TravelDemo } from "./Demo"

export const metadata: Metadata = { title: "Ride HUD (dev)", robots: { index: false, follow: false } }

export default function DevTravelPage() {
  if (process.env.NODE_ENV === "production") notFound()
  return <TravelDemo />
}
