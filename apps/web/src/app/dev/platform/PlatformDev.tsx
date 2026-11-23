"use client"
// The dev route's client half (lane R3): the platform canvas (lazy, no SSR) + the same overlay the (sections)
// layout uses, reading rects straight from the platform runtime (no live map on /dev routes).
import dynamic from "next/dynamic"
import { platformRect, type SectionId } from "@dhruv/city"
import { PlatformOverlay, type PlatformInfo } from "@/components/platform"
import type { DevView } from "./PlatformStage"

const PlatformStage = dynamic(() => import("./PlatformStage"), { ssr: false })

export function PlatformDev({ section, view, info }: {
  section: SectionId; view: DevView; info: Readonly<Partial<Record<SectionId, PlatformInfo>>>
}) {
  return (
    <>
      <PlatformStage section={section} view={view} />
      {view === "content" && <PlatformOverlay info={info} section={section} getRect={platformRect} />}
    </>
  )
}
