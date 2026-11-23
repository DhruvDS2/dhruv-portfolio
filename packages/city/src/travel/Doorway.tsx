"use client"
// The doorway's next platform (lane R4): lane R3's <Platforms> draws only the ACTIVE platform, but platform →
// platform needs two at once (the one the train stands at, and the next one growing out of its door). This mounts a
// second R3 <PlatformScene> for the prepared platform (CityPlatformExtras.setPlatformClip(id, null)) as soon as the
// train trip starts, so its geometry builds while the train arrives (far away, frustum-culled: 0 draw calls in the
// main pass); CityRenderer draws it in the doorway's inset pass. It stays mounted a few frames after R3's own
// scene takes that platform over (setActivePlatform at the doorway's end), so no frame misses it.
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useFrame } from "@react-three/fiber"
import type { SectionId } from "../types"
import { PlatformScene } from "../platform/PlatformScene"
import { getActivePlatform, getPlatformDef, onPlatformChange } from "../platform/runtime"
import type { PlatformRecord } from "../platform/layout"
import type { PlatformState } from "./platform"

const LINGER_FRAMES = 4

export function DoorwayPlatform({ state }: { state: PlatformState }) {
  const [shown, setShown] = useState<SectionId | null>(null)
  const linger = useRef(0)
  // Platform data arrives once (R3's runtime); re-read the def then.
  useSyncExternalStore(onPlatformChange, getActivePlatform, () => null)
  useEffect(() => {
    const sync = () => {
      const want = state.prepared && state.prepared !== getActivePlatform() ? state.prepared : null
      if (want) { linger.current = LINGER_FRAMES; setShown(want) }
    }
    state.onVisible.add(sync)
    sync()
    return () => { state.onVisible.delete(sync) }
  }, [state])
  useFrame(() => {
    if (!shown) return
    const want = state.prepared && state.prepared !== getActivePlatform() ? state.prepared : null
    if (want === shown) { linger.current = LINGER_FRAMES; return }
    // R3's scene has it now (or the trip was cut): let go after a few frames.
    if (--linger.current <= 0) setShown(want)
  })
  const def = shown ? (getPlatformDef(shown) as PlatformRecord | null) : null
  return def ? <PlatformScene def={def} /> : null
}
