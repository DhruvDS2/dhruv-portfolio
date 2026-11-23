"use client"
// The ride inside the canvas (lane T2, docs/RIDE-RUN.md). Three small parts, all refs, no React state:
//
//   RideDriver     useFrame priority −1 (before everything else): turns the pose the master timeline
//                  last set (setRidePose) into this frame's RideFrame (pose.ts): camera target, L2
//                  opacity, per-rank line dimming (written into the array the ribbons and trains read),
//                  the origin entrance hold. CameraRig then blends its map view with it.
//   LeadLight      the lead train light: ONE extra draw call, the ambient trains' mesh and shader
//                  (Trains.tsx createTrainMesh), riding the ride polyline in its route's ribbon lane.
//                  Invisible (no draw call) outside a ride.
//   LayerRenderer  useFrame priority 1 (r3f's render, taken over). Outside a ride, or while L2 is at
//                  full opacity: exactly r3f's own `gl.render(scene, camera)`. While L2 fades: L1 alone
//                  → copy the frame to a texture (copyTexSubImage2D, not a draw call) → L2 and the
//                  entrances on top with the depth kept (identical to the one-pass image: L2 is always
//                  in front of L1) → the L1 copy over it at (1 − l2): exactly "L2 at opacity l2" for
//                  every L2 material (buildings, planes, labels, project line), without touching their
//                  shaders. ONE extra draw call (the full-screen quad).
//   Budget: LeadLight 1 + crossfade 1 = RIDE.maxExtraDrawCalls (2), and only during a ride.
//   Station dive (lane S1, travel/dive.ts): while the dive (or a parked dive) is active its `l2` replaces
//   the ride's. With a render region (CityApi.setRenderRegion, a page's header band) every pass is
//   scissored to the band and the L1 copy covers only the band's box; off-screen, nothing is drawn.
import { useEffect, useMemo, type RefObject } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { SubwayData, TravelPath } from "../types"
import { TRANSITION } from "../constants"
import { framingRect } from "../scene/CameraRig"
import { ROUTE_ALIAS, buildRoutePaths, ribbonWidth, useDefaultZoom, type RibbonWidth } from "../scene/SubwayLines"
import { HEAD_ALPHA, RENDER_ORDER, SAMPLES, SAMPLE_U, TAIL_ALPHA, TRAIN_LOOK, createTrainMesh, fullDim, trainColor } from "../scene/Trains"
import { entranceHold, entranceStations } from "../scene/Entrances"
import type { TravelIndex } from "./data"
import { rideGeometry, sampleRide, type RideGeometry, type RideSample, type RideTrack } from "./geometry"
import { rideSchedule, scheduleFor, type RideSchedule } from "./schedule"
import { evalRide, rideFrame, type RideFrame, type RideView } from "./pose"
import { regionBox, regionBoxOf, type DiveState, type RegionBox } from "./dive"

/** Shared, mutable ride state: one per <City>. setRidePose writes the pose; the frame loop reads it. */
export interface RideState {
  path: TravelPath | null
  descend: number
  ride: number
  frame: RideFrame
  /** Per ribbon rank (32): 1 = full strength. Referenced by the ribbon and train uniforms. */
  dim: Float32Array
  geom: RideGeometry | null
  invalidate: (() => void) | null
}

export function createRideState(): RideState {
  return { path: null, descend: 0, ride: 0, frame: rideFrame(), dim: fullDim(), geom: null, invalidate: null }
}

/** CityApi.setRidePose: store the pose, ask for a frame. No tween, no timer. */
export function setRidePose(state: RideState, path: TravelPath | null, pose: { descend: number; ride: number }) {
  state.path = path
  state.descend = Number.isFinite(pose.descend) ? pose.descend : 0
  state.ride = Number.isFinite(pose.ride) ? pose.ride : 0
  state.invalidate?.()
}

const trackCache = new WeakMap<SubwayData, RideTrack>()
export function rideTrack(subway: SubwayData): RideTrack {
  let t = trackCache.get(subway)
  if (!t) {
    const rp = buildRoutePaths(subway.routes)
    const ids = rp.ids
    t = { paths: rp.paths, rankOf: (id: string) => ids.indexOf(ROUTE_ALIAS[id] ?? id) }
    trackCache.set(subway, t)
  }
  return t
}

// The driver's own schedule when the timeline hasn't computed one (scheduleFor) for this path.
const ownSchedule = new WeakMap<TravelPath, { phone: boolean; s: RideSchedule }>()
const ORIGIN_ENTRANCE_M = 150
const originCache = new WeakMap<RideGeometry, string | null>()

export function RideDriver({ state, subway, travel, gap }: {
  state: RideState
  subway: SubwayData | null
  travel: RefObject<TravelIndex | null>
  gap: number
}) {
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => { state.invalidate = invalidate; return () => { state.invalidate = null } }, [state, invalidate])
  const view = useMemo<RideView>(() => ({ width: 1, height: 1, rect: { x0: 0, x1: 1, y0: 0, y1: 1 }, phone: false, gap: 0 }), [])
  const entrances = useMemo(() => (subway ? entranceStations(subway.stations) : []), [subway])

  useFrame(({ camera, size, scene }) => {
    const path = state.path
    const phone = size.width < TRANSITION.phoneBreakpointPx
    view.width = size.width; view.height = size.height; view.phone = phone; view.gap = gap
    view.rect = framingRect(size.width, size.height)
    const idle = !path || (state.descend <= 0 && state.ride <= 0)
    const geom = idle ? null : rideGeometry(path, subway ? rideTrack(subway) : null)
    let sched: RideSchedule | null = null
    if (!idle) {
      sched = scheduleFor(path) ?? null
      if (!sched) {
        const own = ownSchedule.get(path)
        if (own && own.phone === phone) sched = own.s
        else {
          const range = travel.current?.range ?? { minM: path.lengthM, maxM: path.lengthM }
          sched = rideSchedule(path, { phone, range, remember: false })
          ownSchedule.set(path, { phone, s: sched })
        }
      }
    }
    const f = evalRide(path, geom, sched, state.descend, state.ride, view, state.frame)
    state.geom = geom

    // Line dimming: the riding line at full strength, every other line at `others`.
    const dim = state.dim
    dim.fill(f.others)
    if (f.active) {
      if (f.rankA >= 0) dim[f.rankA] = f.rankA === f.rankB ? 1 : 1 + (f.others - 1) * f.mix
      if (f.rankB >= 0 && f.rankB !== f.rankA) dim[f.rankB] = f.others + (1 - f.others) * f.mix
    }

    // The origin entrance: the entrance station nearest the boarding platform.
    const hold = entranceHold(scene)
    if (f.active && geom) {
      let id = originCache.get(geom)
      if (id === undefined) {
        let best = ORIGIN_ENTRANCE_M
        id = null
        for (const st of entrances) {
          const d = Math.hypot(st.x - geom.x[0], st.y - geom.z[0])
          if (d < best) { best = d; id = st.id }
        }
        originCache.set(geom, id)
      }
      hold.id = id; hold.level = f.entrance
    } else { hold.id = null; hold.level = 0 }
    camera.userData.ride = f
  }, -1)
  return null
}

const LEAD_LENGTH = 1.3     // × an ambient train's length: reads as the lead without being brighter
const LEAD_MIN_PX = 26      // … and never shorter than this on screen: at RIDE.ridePitch (−18°) the
                            //   ortho view foreshortens the track ahead to sin 18° ≈ 0.31
const LEAD_WIDTH = 1.35     // × the ribbon's colour core (ambient trains: 1)
const LEAD_HEAD_ALPHA = 1   // ambient trains: HEAD_ALPHA (0.9)
const _fwd = new THREE.Vector3()
const LEAD_ORDER = RENDER_ORDER + 0.05 // just after the ambient trains, still under the L2 fill

/** The lead train light. Mount inside the L1 group. */
export function LeadLight({ state }: { state: RideState }) {
  const { mesh, texture, data, material } = useMemo(() => {
    const t = createTrainMesh(1)
    t.mesh.renderOrder = LEAD_ORDER
    t.mesh.count = 1
    t.mesh.visible = false
    return t
  }, [])
  useEffect(() => () => { mesh.geometry.dispose(); material.dispose(); texture.dispose(); mesh.dispose() }, [mesh, material, texture])
  const defaultZoom = useDefaultZoom()
  const width = useMemo<RibbonWidth>(() => ribbonWidth(1, 1440), [])
  const sample = useMemo<RideSample>(() => ({ x: 0, z: 0, heading: 0, lane: 0, tx: 1, tz: 0 }), [])
  const colorOf = useMemo(() => ({ hex: "" }), [])

  useFrame(({ camera, size }) => {
    const f = state.frame, g = state.geom, path = state.path
    if (!f.active || !g || !path || f.light.alpha <= 0.002) { mesh.visible = false; return }
    mesh.visible = true
    const leg = path.legs[Math.min(f.light.leg, path.legs.length - 1)]
    if (leg.color !== colorOf.hex) {
      colorOf.hex = leg.color
      const col = mesh.geometry.getAttribute("aColor") as THREE.InstancedBufferAttribute
      col.array.set(trainColor(leg.color), 0)
      col.needsUpdate = true
    }
    const u = material.uniforms
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const zf = zoom / defaultZoom(camera)
    const w = ribbonWidth(zf, size.width, width)
    u.uViewport.value.set(size.width, size.height)
    u.uHalf.value = 0.5 * w.core * w.scale * LEAD_WIDTH
    u.uSpacing.value = w.spacing
    u.uHeadAlpha.value = LEAD_HEAD_ALPHA * f.light.alpha
    u.uTailAlpha.value = (TAIL_ALPHA * LEAD_HEAD_ALPHA / HEAD_ALPHA) * f.light.alpha
    const along = Math.max(0.2, Math.abs(camera.getWorldDirection(_fwd).y)) // screen px per ground metre ahead = zoom × this
    const len = Math.max((TRAIN_LOOK.trainM * LEAD_LENGTH * w.scale) / zf, LEAD_MIN_PX / (zoom * along))
    const tail = TRAIN_LOOK.tailLengths * len * f.light.speed
    const front = f.light.s + len / 2
    for (let k = 0; k < SAMPLES; k++) {
      const back = k < 3 ? (len * k) / 2 : len + (tail * (k - 2)) / 4
      sampleRide(g, front - back, sample)
      const o = k * 2 * 4
      data[o] = sample.x; data[o + 1] = sample.z; data[o + 2] = sample.tx; data[o + 3] = sample.tz
      data[o + 4] = sample.lane; data[o + 5] = SAMPLE_U[k]
    }
    texture.needsUpdate = true
  })
  return <primitive object={mesh} />
}

const fadeVertex = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`
// The copied L1 frame, texel for texel (sRGB values as they sit in the framebuffer: no conversion).
// uOrigin: the copied box's corner in drawing-buffer px (0, 0 for the full canvas; the band's with a render region).
const fadeFragment = /* glsl */ `
  uniform sampler2D uL1;
  uniform float uAlpha;
  uniform vec2 uOrigin;
  void main() { gl_FragColor = vec4(texelFetch(uL1, ivec2(gl_FragCoord.xy - uOrigin), 0).rgb, uAlpha); }
`

/** Takes over r3f's render (priority 1). See the file header. */
export function LayerRenderer({ state, l1, l2, between, dive = null }: {
  state: RideState
  l1: RefObject<THREE.Object3D | null>
  l2: RefObject<THREE.Object3D | null>
  between: RefObject<THREE.Object3D | null>
  dive?: DiveState | null
}) {
  const gl = useThree(s => s.gl)
  const fade = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      vertexShader: fadeVertex, fragmentShader: fadeFragment,
      uniforms: { uL1: { value: null as THREE.Texture | null }, uAlpha: { value: 0 }, uOrigin: { value: new THREE.Vector2() } },
      transparent: true, depthTest: false, depthWrite: false,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    const scene = new THREE.Scene()
    scene.add(quad)
    return {
      material, quad, scene, camera: new THREE.OrthographicCamera(), tex: null as THREE.FramebufferTexture | null, size: new THREE.Vector2(),
      box: regionBoxOf(), at: new THREE.Vector2(),
    }
  }, [])
  useEffect(() => () => { fade.quad.geometry.dispose(); fade.material.dispose(); fade.tex?.dispose() }, [fade])
  // Several gl.render calls per frame during a ride: count them all (the ?perf probe reads gl.info).
  useEffect(() => {
    const prev = gl.info.autoReset
    gl.info.autoReset = false
    return () => { gl.info.autoReset = prev }
  }, [gl])

  useFrame(({ gl, scene, camera }) => {
    gl.info.reset()
    // The page's header band (lane S1): scissor every pass to it; off-screen → draw nothing.
    let region: RegionBox | null = null
    if (dive?.region) {
      const rect = gl.domElement.getBoundingClientRect()
      region = regionBox(dive, rect, window.scrollY, gl.getPixelRatio(), fade.box)
      if (region && !region.visible) return
    }
    if (region) { gl.setScissorTest(true); gl.setScissor(region.x, region.y, region.w, region.h) }
    try { drawLayers(gl, scene, camera, region) } finally {
      if (region) { gl.setScissorTest(false); gl.setScissor(0, 0, gl.domElement.clientWidth, gl.domElement.clientHeight) }
    }
  }, 1)

  function drawLayers(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, region: RegionBox | null) {
    const k = dive?.frame.active ? dive.frame.l2 : state.frame.active ? state.frame.l2 : 1
    const a = l1.current, b = l2.current, m = between.current
    if (k >= 0.999 || !a || !b) { gl.render(scene, camera); return }

    // 1. L1 alone (clears to the background as usual).
    b.visible = false
    if (m) m.visible = false
    gl.render(scene, camera)
    // 2. Keep it: framebuffer → texture. RGBA8, no colour space (raw sRGB bytes), nearest, no mips:
    //    the same FramebufferTexture copy three's Lensflare makes from an alpha:false canvas.
    //    With a render region only the band's box is copied (its texel (0, 0) = the box's corner).
    let w: number, h: number
    if (region) { w = Math.max(1, region.bw); h = Math.max(1, region.bh); fade.at.set(region.bx, region.by) }
    else {
      gl.getDrawingBufferSize(fade.size)
      w = Math.max(1, Math.floor(fade.size.x)); h = Math.max(1, Math.floor(fade.size.y)); fade.at.set(0, 0)
    }
    if (!fade.tex || fade.tex.image.width !== w || fade.tex.image.height !== h) {
      fade.tex?.dispose()
      fade.tex = new THREE.FramebufferTexture(w, h)
      fade.material.uniforms.uL1.value = fade.tex
    }
    fade.material.uniforms.uOrigin.value.copy(fade.at)
    gl.copyFramebufferToTexture(fade.tex, fade.at)
    // 3. L2 and the entrances on top, depth kept, no clear (a Color background always clears).
    a.visible = false
    b.visible = true
    if (m) m.visible = true
    const bg = scene.background, autoClear = gl.autoClear
    scene.background = null
    gl.autoClear = false
    gl.render(scene, camera)
    // 4. Back toward L1 alone: L2 ends at opacity k.
    fade.material.uniforms.uAlpha.value = 1 - k
    gl.render(fade.scene, fade.camera)
    gl.autoClear = autoClear
    scene.background = bg
    a.visible = true
  }
  return null
}
