"use client"
// The day light (lane R2, REALISM RUN): a morning sun with soft shadows, a sky fill, and a sky gradient
// behind the ground. Mounted once in City.tsx; by night (uDay 0) the lights are hidden (no shadow pass, no
// light in any program) and the background is the night colour again.
//
//   Sun     THREE.DirectionalLight from DAY.sun (azimuth / elevation: an east-south-east mid-morning sun),
//           castShadow; PCF shadows (three's PCFShadowMap with shadow.radius = soft edges). The shadow camera
//           draws LAYER 1 only: the buildings' one-mesh shadow caster (buildingsDay.ts), so the shadow pass
//           is one draw call at any zoom.
//   Fitted  every frame the shadow camera's ortho box is fitted to the view: the camera's ground footprint
//           (view.ts) widened toward the sun by the longest shadow a caster can throw, in light space, with
//           its centre snapped to whole shadow texels (no shimmer while panning) and its size stepped (no
//           crawl while zooming). Close-ups get sharp shadows, the overview soft ones.
//   Fill    THREE.HemisphereLight (sky / ground), calibrated with the sun so that sunlit flat ground returns
//           the orthoimagery at its own brightness (config.ts).
//   Sky     scene.background, drawn by three behind everything (one draw call). Perspective camera (decision
//           77: the aerial has a horizon): an equirectangular gradient by elevation, zenith blue → bluish-white
//           → the fog's day haze at the horizon and below, so the far ground fades into the same tone as the
//           sky meets it (the Google Earth oblique). Orthographic: a screen-space vertical gradient (no horizon).
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { THEME, UNITS_PER_METRE } from "../../constants"
import { themeUniforms } from "../../theme"
import { DAY } from "./config"
import { dayShadow } from "./state"
import { GROUND_POINTS, groundRect, type GroundRect } from "./view"
import { viewCamera, viewIsPerspective } from "../../view" // R4's shared view scale (decision 78)

const _p = new THREE.Vector3()
const _m = new THREE.Matrix4()

/** Equirectangular sky by elevation (v = 0.5 is the horizon): sampled by view direction, so it holds a horizon. */
function skyDome(): THREE.Texture {
  const c = document.createElement("canvas")
  c.width = 4
  c.height = 512
  const g = c.getContext("2d")!
  const grad = g.createLinearGradient(0, 0, 0, 512) // canvas top = zenith (v = 1 after the default flipY)
  grad.addColorStop(0, DAY.sky.zenith)
  grad.addColorStop(0.32, DAY.sky.top)
  grad.addColorStop(0.44, DAY.sky.mid)
  grad.addColorStop(0.5, THEME.light.haze)
  grad.addColorStop(1, THEME.light.haze)
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 512)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.mapping = THREE.EquirectangularReflectionMapping
  return t
}

function skyTexture(): THREE.Texture {
  const c = document.createElement("canvas")
  c.width = 2
  c.height = 256
  const g = c.getContext("2d")!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, DAY.sky.top)
  grad.addColorStop(0.55, DAY.sky.mid)
  grad.addColorStop(1, THEME.light.haze)
  g.fillStyle = grad
  g.fillRect(0, 0, 2, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The sun's unit direction (toward the sun), scene axes: east +x, north −z, up +y. */
export function sunDirection(out = new THREE.Vector3()) {
  const az = (DAY.sun.azimuthDeg * Math.PI) / 180, el = (DAY.sun.elevationDeg * Math.PI) / 180
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
}

export function DayLights({ maxHeightM, verticalScale, nightBackground }: {
  /** Tallest roof in metres (CTY3 META bounds.maxHM): how far a shadow can reach into the view. */
  maxHeightM: number
  verticalScale: number
  /** The clear colour to restore by night (City.tsx's palette(theme).bg). */
  nightBackground: string
}) {
  const { gl, scene, size } = useThree()
  const phone = size.width < 768
  const parts = useMemo(() => {
    const sun = new THREE.DirectionalLight(DAY.sun.color, DAY.sun.intensity)
    sun.castShadow = true
    const res = phone ? DAY.shadow.mapSizePhone : DAY.shadow.mapSize
    sun.shadow.mapSize.set(res, res)
    sun.shadow.radius = DAY.shadow.radius
    sun.shadow.intensity = DAY.shadow.intensity
    sun.shadow.bias = DAY.shadow.bias
    sun.shadow.normalBias = DAY.shadow.normalBias
    sun.shadow.camera.layers.set(1) // only the buildings' shadow caster (buildingsDay.ts)
    sun.visible = false
    const hemi = new THREE.HemisphereLight(DAY.hemi.sky, DAY.hemi.ground, DAY.hemi.intensity)
    hemi.visible = false
    const sky = skyTexture()
    const dome = skyDome()
    return { sun, hemi, sky, dome }
  }, [phone])
  useEffect(() => () => { parts.sun.dispose(); parts.sky.dispose(); parts.dome.dispose() }, [parts])

  // Shadows on, once: three's PCF (soft with shadow.radius). Only the day materials are lit, and they are
  // compiled after this; the night shaders don't read lights, so nothing else recompiles.
  useLayoutEffect(() => {
    gl.shadowMap.enabled = true
    gl.shadowMap.type = THREE.PCFShadowMap
    gl.shadowMap.autoUpdate = false // redrawn on demand (state.ts dayShadow / a new fit), see below
  }, [gl])

  // Background: the sky gradient by day, the night colour otherwise (City.tsx's <color> by night).
  const night = useMemo(() => new THREE.Color(nightBackground), [nightBackground])
  const wasDay = useRef<boolean | null>(null)

  const st = useRef({ g: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 } as GroundRect, fp: new Float64Array(GROUND_POINTS * 2), dir: new THREE.Vector3(), size: 0, fit: "" })
  useFrame(({ camera: r3fCamera }) => {
    const { sun, hemi, sky, dome } = parts
    const day = themeUniforms.uDay.value > 0.5
    // This frame's drawing camera (R4's view.ts); the shadow frustum is fitted to what IT sees.
    const drawing = viewCamera()
    const camera = drawing ?? r3fCamera
    const persp = drawing ? viewIsPerspective() : (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true
    const bg = day ? (persp ? dome : sky) : night
    if (wasDay.current !== day || (day && scene.background !== bg)) {
      wasDay.current = day
      scene.background = bg
    }
    if (sun.visible !== day) dayShadow.dirty = true
    sun.visible = hemi.visible = day
    if (!day) return
    const s = st.current
    if (!groundRect(camera, 0, s.g, DAY.shadow.maxDistanceM, s.fp)) return
    const dir = sunDirection(s.dir)

    // The view's ground footprint (its 8 points, padded outward from the centre), widened toward the sun by
    // the longest shadow a caster can throw (casters at heightScale × h).
    const hs = Math.min(verticalScale, DAY.shadow.heightScale) * UNITS_PER_METRE
    const reach = (maxHeightM * hs) / Math.tan((DAY.sun.elevationDeg * Math.PI) / 180)
    const g = s.g, pad = DAY.shadow.padM, fp = s.fp
    const cx = (g.minX + g.maxX) / 2, cz = (g.minZ + g.maxZ) / 2
    const hx = dir.x / Math.hypot(dir.x, dir.z), hz = dir.z / Math.hypot(dir.x, dir.z)
    const pts: [number, number, number][] = []
    for (let k = 0; k < GROUND_POINTS; k++) {
      let x = fp[k * 2], z = fp[k * 2 + 1]
      const r = Math.hypot(x - cx, z - cz) || 1
      x += ((x - cx) / r) * pad; z += ((z - cz) / r) * pad
      pts.push([x, 0, z], [x + hx * reach, 0, z + hz * reach], [x, maxHeightM * hs, z])
    }

    // Light space: the light sits along `dir` from the view's centre and looks at it (three's
    // DirectionalLightShadow does the same lookAt from the light's world position to its target's).
    const D = 40000
    sun.target.position.set(cx, 0, cz)
    sun.position.set(cx + dir.x * D, dir.y * D, cz + dir.z * D)
    sun.target.updateMatrixWorld()
    sun.updateMatrixWorld()
    const cam = sun.shadow.camera
    cam.position.copy(sun.position)
    cam.lookAt(sun.target.position)
    cam.updateMatrixWorld()
    _m.copy(cam.matrixWorld).invert()
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const [x, y, z] of pts) {
      _p.set(x, y, z).applyMatrix4(_m)
      minX = Math.min(minX, _p.x); maxX = Math.max(maxX, _p.x)
      minY = Math.min(minY, _p.y); maxY = Math.max(maxY, _p.y)
      minZ = Math.min(minZ, _p.z); maxZ = Math.max(maxZ, _p.z)
    }
    // Step the size (powers of 2^(1/4)) so zooming doesn't crawl the texels, and snap the centre to texels.
    const span = Math.max(maxX - minX, maxY - minY)
    const step = 2 ** (Math.ceil(Math.log2(span) * 4) / 4)
    if (Math.abs(step - s.size) > 1e-6) s.size = step
    const texel = s.size / sun.shadow.mapSize.x
    const mx = Math.round((minX + maxX) / 2 / texel) * texel, my = Math.round((minY + maxY) / 2 / texel) * texel
    cam.left = mx - s.size / 2
    cam.right = mx + s.size / 2
    cam.bottom = my - s.size / 2
    cam.top = my + s.size / 2
    cam.near = Math.max(1, -maxZ - 500)
    cam.far = -minZ + 500
    cam.updateProjectionMatrix()
    // Redraw the shadow map only when the fit moved or a caster changed.
    const fit = `${cam.left.toFixed(1)},${cam.bottom.toFixed(1)},${s.size},${cam.near.toFixed(0)},${cam.far.toFixed(0)},${Math.round(cx)},${Math.round(cz)}`
    if (fit !== s.fit || dayShadow.dirty) {
      s.fit = fit
      dayShadow.dirty = false
      gl.shadowMap.needsUpdate = true
    }
  })

  return (
    <>
      <primitive object={parts.sun} />
      <primitive object={parts.sun.target} />
      <primitive object={parts.hemi} />
    </>
  )
}
