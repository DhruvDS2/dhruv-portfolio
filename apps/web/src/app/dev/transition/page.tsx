// /dev/transition: the station dive page layer against a stub camera (Lane S2).
// Dev only: production builds 404 here. docs/TRANSITIONS.md explains the controls.
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { TransitionDemo } from "./Demo"

export const metadata: Metadata = { title: "Station dive (dev)", robots: { index: false, follow: false } }

export default function DevTransitionPage() {
  if (process.env.NODE_ENV === "production") notFound()
  return <TransitionDemo />
}
