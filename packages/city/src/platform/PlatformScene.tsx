"use client"
// One station platform (lane R3), drawn in the world under its station: tile walls with the mosaic band and
// name tablets, the black station signs with GTFS bullets, green columns with yellow/black bases and ID plates,
// continuous fluorescent strips,
// the yellow tactile edge, the track bed (ballast, ties, rails, third rail + cover board), and the stairs up to
// the real street entrance. ~9 draw calls (one per material + one BatchedText for every sign's words).
//
// Registers the camera that draws it every frame (runtime.ts), so CityApi.getPlatformRect measures in that
// camera. Text: troika (Inter Tight woff, self-hosted), never drei <Html>.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import { MeshBasicMaterial, type BufferGeometry, type Group } from "three"
import { BatchedText } from "troika-three-text"
import { buildPlatform } from "./build"
import { L, columnXs, isNarrow, type PlatformRecord } from "./layout"
import { SIGN_FONT_URL, platformMaterials, platformUniforms, setEnvHeading } from "./materials"
import { mosaicAtlas, signAtlas, signFontReady } from "./atlas"
import { clearPlatformView, registerPlatformView } from "./runtime"

const KEYS = ["tile", "concrete", "ballast", "steel", "column", "tube", "sign", "mosaic"] as const

export function PlatformScene({ def }: { def: PlatformRecord }) {
  const gl = useThree(s => s.gl)
  const narrow = useThree(s => isNarrow(s.size.width / Math.max(1, s.size.height)))
  const mats = useMemo(() => platformMaterials(gl), [gl])

  // Geometry: rebuilt only for another platform or a portrait ↔ landscape flip (the wall furniture moves).
  const built = useMemo(() => buildPlatform(def, narrow), [def, narrow])
  const geoms = useMemo(() => Object.fromEntries(KEYS.map(k => [k, built[k].build()])) as Record<(typeof KEYS)[number], BufferGeometry>, [built])
  useEffect(() => () => { for (const g of Object.values(geoms)) g.dispose() }, [geoms])

  // Per-station canvases (redrawn once the sign font is in).
  const [fontTick, setFontTick] = useState(0)
  useEffect(() => { let live = true; void signFontReady().then(() => { if (live) setFontTick(1) }); return () => { live = false } }, [])
  const bullets = useMemo(() => def.bullets ?? def.routes.map(r => ({ label: r, color: "#808183" })), [def])
  const atlases = useMemo(() => {
    void fontTick
    const sign = signAtlas(bullets), mosaic = mosaicAtlas(def.name, bullets[0]?.color ?? "#808183")
    sign.channel = 1
    mosaic.channel = 1
    return { sign, mosaic }
  }, [def, bullets, fontTick])
  useLayoutEffect(() => {
    mats.sign.map = atlases.sign; mats.sign.needsUpdate = true
    mats.mosaic.map = atlases.mosaic; mats.mosaic.needsUpdate = true
    return () => { atlases.sign.dispose(); atlases.mosaic.dispose() }
  }, [mats, atlases])
  useLayoutEffect(() => {
    setEnvHeading(mats, def.platform.heading)
    // the column / beam rhythm for the shader's AO (beams sit over every column and half way between)
    const xs = columnXs(def)
    platformUniforms.uCols.value.set(xs[0] ?? 0, L.columnStep, L.columnZ, xs[0] ?? 0)
  }, [mats, def])
  const group = useRef<Group>(null)

  // Every word on every sign in one draw call.
  const { batch, textMat } = useMemo(() => {
    const textMat = new MeshBasicMaterial({ fog: false, toneMapped: false })
    const batch = new BatchedText()
    batch.material = textMat
    return { batch, textMat }
  }, [])
  useEffect(() => () => { batch.dispose(); textMat.dispose() }, [batch, textMat])

  const camera = useThree(s => s.camera)
  useFrame(({ camera: cam, size }) => {
    registerPlatformView(cam, { width: size.width, height: size.height, left: size.left, top: size.top })
    // the camera in the platform's local frame: the strip reflections in the station shader
    const g = group.current
    if (g) { g.updateWorldMatrix(true, false); g.worldToLocal(cam.getWorldPosition(platformUniforms.uCamLocal.value)) }
  })
  useEffect(() => () => clearPlatformView(camera), [camera])

  const { x, y, z, heading } = def.platform
  return (
    <group ref={group} position={[x, y, z]} rotation-y={heading}>
      {KEYS.map(k => <mesh key={k} geometry={geoms[k]} material={mats[k]} />)}
      <Suspense fallback={null}>
        <primitive object={batch}>
          {built.texts.map((t, i) => (
            <Text
              key={`${i}-${t.text}`}
              font={SIGN_FONT_URL}
              fontSize={t.fontSize}
              color={t.color}
              anchorX={t.anchorX}
              anchorY="middle"
              maxWidth={t.maxWidth}
              position={t.position}
              letterSpacing={-0.01}
            >
              {t.text}
            </Text>
          ))}
        </primitive>
      </Suspense>
    </group>
  )
}
