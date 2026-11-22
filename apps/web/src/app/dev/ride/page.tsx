// /dev/ride: the subway ride's camera half (lane T2) on the live persistent map, driven by a gsap
// timeline built from rideSchedule(), with a scrub slider. Dev only: production builds 404 here
// (and CityStage only shows the map on this route outside production).
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { RideDemo } from "./RideDemo"

export const metadata: Metadata = { title: "Subway ride (dev)", robots: { index: false, follow: false } }

export default function DevRidePage() {
  if (process.env.NODE_ENV === "production") notFound()
  return <RideDemo />
}
