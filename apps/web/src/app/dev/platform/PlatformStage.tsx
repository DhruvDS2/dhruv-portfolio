"use client"
// A full-viewport canvas with one platform and a static perspective camera (lane R3 dev route). Follows
// <html data-theme> (day = brighter, cooler; night = warmer, dimmer). window.__platformPerf = { calls, triangles,
// fps } for the capture script.
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import type { PerspectiveCamera } from "three"
import {
  PLATFORM_LAYOUT as L, PlatformScene, columnXs, getPlatformDef, loadPlatforms, platformEstablishingView, platformView,
  setActivePlatform, setTheme, stairFootLocal, viewX, worldFromLocal, type PlatformRecord, type PlatformView, type SectionId,
} from "@dhruv/city"

export type DevView = "content" | "along" | "detail"

/** Close-up for the JUDGE: a hanging station sign, a column base and the tactile edge in one frame. */
function detailView(def: PlatformRecord, aspect: number): PlatformView {
  const w = worldFromLocal(def), d = stairFootLocal(def).dir, vx = viewX(def)
  const col = columnXs(def).reduce((a, b) => (Math.abs(b - (vx + d * 14.7)) < Math.abs(a - (vx + d * 14.7)) ? b : a))
  return { position: w(col - d * 3.2, 1.45, L.edgeZ + 2.6), target: w(col + d * 0.4, 1.35, L.edgeZ - 0.2), fov: aspect < 1 ? 68 : 50 }
}

declare global {
  interface Window { __platformPerf?: { calls: number; triangles: number; fps: number; ready: boolean } }
}

function DevCamera({ def, view }: { def: PlatformRecord; view: DevView }) {
  const camera = useThree(s => s.camera) as PerspectiveCamera
  const size = useThree(s => s.size)
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const v = view === "along" ? platformEstablishingView(def, aspect) : view === "detail" ? detailView(def, aspect) : platformView(def, aspect)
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
  useEffect(() => {
    const apply = () => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark")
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
      </Canvas>
    </div>
  )
}
