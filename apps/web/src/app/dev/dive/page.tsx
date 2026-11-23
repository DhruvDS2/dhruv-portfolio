// /dev/dive: the station dive's camera half (lane S1) on a live map, driven by ONE gsap timeline:
// C4's trip (tripSchedule + setTripPose: separate → ride → rejoin) → S2's DIVE and FOLD (buildStationTimeline, which calls
// setDivePose with the same eased numbers it writes to the DOM), with a scrubber and BACK. A demo, not
// the real wiring (lane T4 owns travelTo). Dev only: production builds 404 here.
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { DiveDemo } from "./DiveDemo"

export const metadata: Metadata = { title: "Station dive (dev)", robots: { index: false, follow: false } }

export default function DevDivePage() {
  if (process.env.NODE_ENV === "production") notFound()
  return <DiveDemo />
}
