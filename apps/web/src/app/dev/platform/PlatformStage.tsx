"use client"
// A full-viewport canvas with one platform and a static perspective camera (lane R3 dev route). Follows
// <html data-theme> (day = brighter, cooler; night = warmer, dimmer). window.__platformPerf = { calls, triangles,
// fps } for the capture script.
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import type { PerspectiveCamera } from "three"
import { EffectComposer, Bloom } from "@react-three/postprocessing"
import {
  BLOOM, PLATFORM_LAYOUT as L, PlatformScene, columnXs, getPlatformDef, loadPlatforms, platformEstablishingView, platformView,
  setActivePlatform, setTheme, stairFootLocal, viewX, worldFromLocal, type PlatformRecord, type PlatformView, type SectionId,
} from "@dhruv/city"

export type DevView = "content" | "along" | "detail" | "ceiling" | "stair-foot" | "stair-mid" | "stair-top"

/** Close-up for the JUDGE: a hanging station sign, a column base and the tactile edge in one frame. */
function detailView(def: PlatformRecord, aspect: number): PlatformView {
  const w = worldFromLocal(def), d = stairFootLocal(def).dir, vx = viewX(def)
  const col = columnXs(def).reduce((a, b) => (Math.abs(b - (vx + d * 14.7)) < Math.abs(a - (vx + d * 14.7)) ? b : a))
  return { position: w(col - d * 3.2, 1.45, L.edgeZ + 2.6), target: w(col + d * 0.4, 1.35, L.edgeZ - 0.2), fov: aspect < 1 ? 68 : 50 }
}

/** The stair, as platforms.json + layout.ts place it: foot on the platform at local (foot.x, 0, L.stairZ), rising
 *  towards −dir to the street (local y = L.depth). Heights are linear along the flight (good enough for a camera). */
function stairAt(def: PlatformRecord, s: number) {
  const foot = stairFootLocal(def), [tx, , tz] = def.stairs.top, [bx, , bz] = def.stairs.bottom
  const run = Math.hypot(tx - bx, tz - bz)
  return { x: foot.x - foot.dir * s, y: L.depth * Math.min(1, Math.max(0, s / run)), run, dir: foot.dir, footX: foot.x }
}
function captureView(def: PlatformRecord, view: DevView, aspect: number): PlatformView | null {
  const w = worldFromLocal(def), fov = aspect < 1 ? 70 : 56
  if (view === "ceiling") {
    // from the resting eye point, pitched ~30° up, looking down the platform at the strip rows and the beams
    const rest = platformView(def, aspect), d = stairFootLocal(def).dir, vx = viewX(def)
    return { position: rest.position, target: w(vx + d * 6, 1.7 + 9.6 * Math.tan(Math.PI / 6), L.edgeZ + 0.5), fov }
  }
  if (view === "stair-foot") {
    const f = stairAt(def, 0)
    return { position: w(f.footX + f.dir * 7.5, 1.6, L.edgeZ + 1.2), target: w(f.footX - f.dir * 3, 2.4, L.stairZ), fov }
  }
  if (view === "stair-mid") {
    const m = stairAt(def, stairAt(def, 0).run * 0.5)
    return { position: w(m.x, m.y + 1.6, L.stairZ - 0.3), target: w(m.footX + m.dir * 3, 0.6, L.stairZ - 0.8), fov }
  }
  if (view === "stair-top") {
    const t = stairAt(def, stairAt(def, 0).run + 1.6)
    return { position: w(t.x, L.depth + 1.65, L.stairZ), target: w(stairAt(def, t.run * 0.55).x, L.depth * 0.5, L.stairZ), fov }
  }
  return null
}

/** Night bloom for captures (BLOOM constants, decision 65): R1's real bloom isn't on `next` yet, so this dev-only pass
 *  stands in for it. ?bloom=0 turns it off; never by day. */
function useBloomParam(): boolean {
  const [on, setOn] = useState(true)
  useEffect(() => { setOn(new URLSearchParams(window.location.search).get(BLOOM.param) !== "0") }, [])
  return on
}

declare global {
  interface Window { __platformPerf?: { calls: number; triangles: number; fps: number; ready: boolean } }
}

function DevCamera({ def, view }: { def: PlatformRecord; view: DevView }) {
  const camera = useThree(s => s.camera) as PerspectiveCamera
  const size = useThree(s => s.size)
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const v = captureView(def, view, aspect)
      ?? (view === "along" ? platformEstablishingView(def, aspect) : view === "detail" ? detailView(def, aspect) : platformView(def, aspect))
    camera.position.set(...v.position)
    camera.fov = v.fov
    camera.near = 0.05
    camera.far = 500
    camera.lookAt(...v.target)
    camera.updateProjectionMatrix()
  }, [camera, size, def, view])
  return null
}

function Probe() {
  const gl = useThree(s => s.gl)
  const t = useRef({ last: performance.now(), frames: 0, fps: 0, n: 0 })
  useFrame(() => {
    const s = t.current, now = performance.now()
    s.frames++; s.n++
    if (now - s.last >= 1000) { s.fps = (s.frames * 1000) / (now - s.last); s.frames = 0; s.last = now }
    window.__platformPerf = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, fps: Math.round(s.fps), ready: s.n > 30 }
  })
  return null
}

export default function PlatformStage({ section, view }: { section: SectionId; view: DevView }) {
  const [def, setDef] = useState<PlatformRecord | null>(null)
  useEffect(() => {
    let live = true
    void loadPlatforms().then(() => {
      if (!live) return
      setActivePlatform(section)
      setDef(getPlatformDef(section) as PlatformRecord | null)
    })
    return () => { live = false; setActivePlatform(null) }
  }, [section])
  const bloomParam = useBloomParam()
  const [night, setNight] = useState(true)
  useEffect(() => {
    const apply = () => {
      const day = document.documentElement.dataset.theme === "light"
      setTheme(day ? "light" : "dark")
      setNight(!day)
    }
    apply()
    const mo = new MutationObserver(apply)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
    return () => mo.disconnect()
  }, [])
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 0 }} aria-hidden="true">
      <Canvas dpr={[1, 2]} gl={{ antialias: true, alpha: false }} camera={{ fov: 40, near: 0.05, far: 500 }}>
        <color attach="background" args={["#000000"]} />
        {def && <DevCamera def={def} view={view} />}
        {def && <PlatformScene def={def} />}
        <Probe />
        {def && night && bloomParam && (
          <EffectComposer multisampling={4}>
            <Bloom luminanceThreshold={BLOOM.threshold} intensity={BLOOM.intensity} radius={BLOOM.radius} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  )
}
