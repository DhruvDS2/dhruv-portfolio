"use client"
// The platforms inside <City> (lane R3): one mount line in City.tsx. Draws only the ACTIVE platform
// (setActivePlatform, called by R4's camera move / the dev route): 0 draw calls while none is active.
// platforms.json (5 KB) is fetched at the first idle moment; textures load when a platform first shows.
import { useEffect, useSyncExternalStore } from "react"
import { getActivePlatform, getPlatformDef, loadPlatforms, onPlatformChange } from "./runtime"
import { PlatformScene } from "./PlatformScene"
import type { PlatformRecord } from "./layout"

let version = 0
const subscribe = (fn: () => void) => onPlatformChange(() => { version++; fn() })
const snapshot = () => version

export function Platforms({ url }: { url?: string }) {
  useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => {
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
    if (idle) idle(() => { void loadPlatforms(url) })
    else setTimeout(() => { void loadPlatforms(url) }, 500)
  }, [url])
  const active = getActivePlatform()
  const def = active ? (getPlatformDef(active) as PlatformRecord | null) : null
  if (!def) return null
  return <PlatformScene def={def} />
}
