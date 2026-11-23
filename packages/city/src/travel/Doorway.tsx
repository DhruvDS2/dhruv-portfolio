"use client"
// The doorway's next platform (lane R4): lane R3's <Platforms> draws only the ACTIVE platform, but platform →
// platform needs two at once (the one the train stands at, and the next one growing out of its door). This mounts a
// second R3 <PlatformScene> for the prepared platform (CityPlatformExtras.setPlatformClip(id, null)) as soon as the
// train trip starts, so its geometry builds while the train arrives (far away, frustum-culled: 0 draw calls in the
// main pass); CityRenderer draws it in the doorway's inset pass. It stays mounted a few frames after R3's own
// scene takes that platform over (setActivePlatform at the doorway's end), so no frame misses it.
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useFrame } from "@react-three/fiber"
import type { CanvasTexture, WebGLRenderer } from "three"
import { mosaicAtlas, signAtlas, signFontReady } from "../platform/atlas"
import { platformMaterials, setEnvHeading } from "../platform/materials"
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
      if (want) { linger.current = LINGER_FRAMES; setShown(want); prepareLook(want) }
    }
    state.onVisible.add(sync)
    sync()
    return () => { state.onVisible.delete(sync) }
  }, [state])
  // The platform you stand on: its atlases built half a second after you arrive (the camera at rest, the page
  // shown), so a train trip never builds them mid-move.
  const rest = useRef(0)
  useFrame(() => {
    if (state.id && state.dive >= 1 && state.stairs >= 1 && !state.prepared) { if (++rest.current === 30) prepareLook(state.id) }
    else rest.current = 0
    if (!shown) return
    const want = state.prepared && state.prepared !== getActivePlatform() ? state.prepared : null
    if (want === shown) { linger.current = LINGER_FRAMES; return }
    // R3's scene has it now (or the trip was cut): let go after a few frames.
    if (--linger.current <= 0) setShown(want)
  })
  const def = shown ? (getPlatformDef(shown) as PlatformRecord | null) : null
  return def ? <PlatformScene def={def} /> : null
}

// ── Two platforms, one set of materials ────────────────────────────────────
// Lane R3's materials are shared per renderer (platform/materials.ts): the sign and mosaic atlases and the
// environment heading belong to ONE station at a time, and each <PlatformScene> sets them to its own on mount.
// While two platforms are in play (the train trip: the current one and the doorway's next one), CityRenderer sets
// them per pass with stationLook(): this station's own atlases (built here with R3's atlas functions, cached per
// station once the sign font is in) and heading.
const looks = new Map<SectionId, { sign: CanvasTexture; mosaic: CanvasTexture }>()
let fontAsked = false
/** Builds (once, cached) a station's sign + mosaic atlases; rebuilt once when the sign font arrives. */
export function prepareLook(id: SectionId | null) {
  if (!id) return null
  const def = getPlatformDef(id) as PlatformRecord | null
  if (!def) return null
  if (!fontAsked) {
    fontAsked = true
    void signFontReady().then(() => { for (const l of looks.values()) { l.sign.dispose(); l.mosaic.dispose() } looks.clear() })
  }
  let look = looks.get(id)
  if (!look) {
    const bullets = def.bullets ?? def.routes.map(r => ({ label: r, color: "#808183" }))
    const sign = signAtlas(bullets), mosaic = mosaicAtlas(def.name, bullets[0]?.color ?? "#808183")
    sign.channel = 1
    mosaic.channel = 1
    look = { sign, mosaic }
    looks.set(id, look)
  }
  return { def, look }
}
export function stationLook(gl: WebGLRenderer, id: SectionId | null): void {
  const p = prepareLook(id)
  if (!p) return
  const { def, look } = p
  const mats = platformMaterials(gl)
  if (mats.sign.map !== look.sign) mats.sign.map = look.sign
  if (mats.mosaic.map !== look.mosaic) mats.mosaic.map = look.mosaic
  setEnvHeading(mats, def.platform.heading)
}
