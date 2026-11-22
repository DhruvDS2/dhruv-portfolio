"use client"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useLayoutEffect, useMemo, useState, type HTMLAttributes } from "react"
import { DEFAULT_VIEW } from "./constants"
import { decodeLandmask, loadLandmask, type LandPoints } from "./landmask"
import {
  createLandGeometry, createLandMaterial, createOceanGeometry, createOceanMaterial, setViewportUniforms,
} from "./materials"
import { orthoZoomFor, viewRotation } from "./sphere"
import type { GlobeProps, GlobeView } from "./types"

// The scene: an orthographic camera on +z looking at a radius-1 sphere. The globe itself
// turns (viewRotation) so the camera never moves; that keeps the ocean disc a plain quad.
// G2 is static, so the canvas renders on demand (resize, new data, a new view) and costs
// nothing between changes. Draw calls: land 1, ocean disc 1 (ocean={false} → 1 total).
function GlobeScene({ points, view, ocean }: { points: LandPoints | null; view: GlobeView; ocean: boolean }) {
  const camera = useThree((s) => s.camera)
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)
  const dpr = useThree((s) => s.viewport.dpr)
  const invalidate = useThree((s) => s.invalidate)

  const landGeometry = useMemo(() => (points ? createLandGeometry(points) : null), [points])
  const landMaterial = useMemo(() => createLandMaterial(), [])
  const oceanGeometry = useMemo(() => createOceanGeometry(), [])
  const oceanMaterial = useMemo(() => createOceanMaterial(), [])

  useEffect(() => () => landGeometry?.dispose(), [landGeometry])
  useEffect(() => () => {
    landMaterial.dispose()
    oceanGeometry.dispose()
    oceanMaterial.dispose()
  }, [landMaterial, oceanGeometry, oceanMaterial])

  // Fit the sphere to the container and tell the shaders the drawing-buffer size, so dot
  // size follows the sphere's on-screen radius like the mock.
  const zoom = view.zoom ?? 1
  useLayoutEffect(() => {
    camera.zoom = orthoZoomFor(width, height, zoom)
    camera.updateProjectionMatrix()
    const bufferHeight = Math.floor(height * dpr)
    setViewportUniforms(landMaterial, bufferHeight, dpr)
    setViewportUniforms(oceanMaterial, bufferHeight, dpr)
    invalidate()
  }, [camera, width, height, dpr, zoom, landMaterial, oceanMaterial, invalidate])

  const rotation = useMemo(() => viewRotation(view.lat, view.lon), [view.lat, view.lon])
  useEffect(() => { invalidate() }, [landGeometry, rotation, ocean, invalidate])

  return (
    <>
      {ocean && <mesh geometry={oceanGeometry} material={oceanMaterial} renderOrder={0} />}
      <group rotation={rotation}>
        {landGeometry && (
          <points geometry={landGeometry} material={landMaterial} renderOrder={1} frustumCulled={false} />
        )}
      </group>
    </>
  )
}

/**
 * The dotted globe: every 1.25° land cell of landmask.json as one points cloud on a sphere.
 * Mount it with next/dynamic({ ssr: false }); the numbered city list beside it is the real
 * (HTML) content, so the canvas is decorative unless the app passes an ariaLabel.
 */
export function Globe({ landmask, view = DEFAULT_VIEW, ocean = true, className, style, ariaLabel }: GlobeProps) {
  const [points, setPoints] = useState<LandPoints | null>(null)

  useEffect(() => {
    let alive = true
    loadLandmask(landmask).then((mask) => {
      if (alive && mask) setPoints(decodeLandmask(mask))
    })
    return () => { alive = false }
  }, [landmask])

  const a11y: HTMLAttributes<HTMLDivElement> = ariaLabel
    ? { role: "img", "aria-label": ariaLabel }
    : { "aria-hidden": true }

  return (
    <div className={className} style={{ position: "relative", width: "100%", height: "100%", ...style }} {...a11y}>
      <Canvas
        orthographic
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ position: [0, 0, 10], near: 0.1, far: 100 }}
        style={{ width: "100%", height: "100%" }}
      >
        <GlobeScene points={points} view={view} ocean={ocean} />
      </Canvas>
    </div>
  )
}
