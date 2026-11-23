"use client"
// The trip inside the canvas (lane C4, docs/CITY-FINAL-RUN.md decisions 3 + 4). Refs only, no React state.
// Replaces T2's RideLayer (the descend/ride camera, the lead light mesh and the 2-pass L2 crossfade).
//
//   TripDriver    useFrame −1 (before everything else): the pose the master timeline last set
//                 (setTripPose) → this frame's TripFrame (pose.ts). Lifts the street layer group, sets
//                 the network opacity the ribbons and trains read, and shows or hides them. CameraRig
//                 then builds the camera from it (travel/camera.ts).
//   RouteDraw     the route drawing itself on the subway slab in each leg's line colour (walk bridges in
//                 grey), with the lead train light as its bright head: the ambient trains' look (route
//                 colour 40% toward white, hard-edged, no halo), in the same mesh. Lanes as the ribbons
//                 (geometry.ts snaps the route onto them). The same mesh carries the amber dashed SHAFTS at
//                 the origin and destination stations (the entrances' dashed style, decision 51), from the
//                 slab up to the lifted street layer. Plus its x-ray: the same geometry again, drawn only
//                 where the lifted street layer's buildings stand in front of it (depthFunc GREATER), at
//                 XRAY_ROUTE / XRAY_LIGHT, so the trip is never lost under Midtown. 2 draw calls, only
//                 during a trip.
//   TripLines     the slab edges (1 px, THEME slabEdge, both slabs: the lower one at rest, the upper one
//                 lifted). ONE draw call, only during a trip. The slab edge is Manhattan's own coastline
//                 (boroughs.json, borough 1: the scope C1 crops to), so the island reads as lifting off its
//                 subway slab; the plane rect is the fallback until boroughs.json is in.
//   CityRenderer  useFrame 1 (r3f's render, taken over): ONE gl.render per frame, scissored to the page's
//                 header band while a page is open (S1's render region, dive.ts); nothing while the band
//                 is off-screen. Post-processing hook: setCityRender(scene, fn) (see below).
//
//   Draw calls: at rest the subway layer costs 0 (ribbons, trains, route, lines all visible = false).
//   During a trip: the network (ribbons 1 + ambient trains 1) + the trip's own (route/light/shafts 1 + its
//   x-ray 1 + slab edges 1) = 5.
import { useEffect, useMemo, type RefObject } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { BoroughData, SubwayData, TravelPath } from "../types"
import { COLORS, THEME, TRANSITION } from "../constants"
import { themeUniforms } from "../theme"
import { RIBBON_MAX_LIFT, ROUTE_ALIAS, buildRoutePaths, ribbonWidth, useDefaultZoom, type RibbonWidth } from "../scene/SubwayLines"
import { RENDER_ORDER, TRAIN_LOOK, trainColor } from "../scene/Trains"
import { SUBWAY_BRIGHTNESS, srgbOf } from "../scene/subwayStyle"
import type { PlaneRect } from "../scene/GridPlane"
import { ENTRANCE_DASH } from "../scene/Entrances"
import type { TravelIndex } from "./data"
import { rideGeometry, sampleRide, type RideGeometry, type RideSample, type RideTrack } from "./geometry"
import { scheduleFor, tripSchedule, type TripSchedule } from "./schedule"
import { camParams, evalTrip, tripFrame, tripFrom, type CamParams, type TripFrame, type TripFrom } from "./pose"
import { regionBox, regionBoxOf, type DiveState } from "./dive"
import type { PlatformState } from "./platform"
import { setViewCamera } from "../view"
import { registerPlatformView } from "../platform/runtime"
import { stationLook } from "./Doorway"
import { FOG_PERSP } from "../scene/shaders/fog"

// ── State ───────────────────────────────────────────────────────────────────
/** Shared, mutable trip state: one per <City>. setTripPose writes the pose; the frame loop reads it. */
export interface TripState {
  path: TravelPath | null
  pose: { separate: number; ride: number; rejoin: number }
  frame: TripFrame
  geom: RideGeometry | null
  /** An interrupted trip's camera / layers: the new trip separates from these instead of the map. */
  park: CamParams | null
  from: TripFrom | null
  /** Published by CameraRig every frame: the camera it applied. */
  applied: CamParams
  /** The full lift (TRAVEL.liftFrac × the layer gap), world units; set by <City>. */
  lift: number
  /** Shared uniforms: the network's opacity (ribbons + trains) and the street layer plane's fade. */
  network: { value: number }
  planeFade: { value: number }
  invalidate: (() => void) | null
}

export function createTripState(): TripState {
  return {
    path: null, pose: { separate: 0, ride: 0, rejoin: 0 }, frame: tripFrame(), geom: null, park: null, from: null,
    applied: camParams(), lift: 0, network: { value: 0 }, planeFade: { value: 1 }, invalidate: null,
  }
}

const finite01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/**
 * CityApi.setTripPose: store the pose, ask for a frame. No tween, no timer.
 * A new path while a trip is still showing (an interrupt) parks the camera and layers as they are, and
 * the new trip's SEPARATE blends from there. Separate reaching 1 (or a null path) drops the park.
 */
export function setTripPose(state: TripState, path: TravelPath | null, pose: { separate: number; ride: number; rejoin: number }) {
  if (path !== state.path) {
    const f = state.frame
    if (path && f.active) {
      state.park = { ...state.applied }
      state.from = { ...tripFrom(), lift: f.lift, network: f.network, lines: f.lines }
    } else { state.park = null; state.from = null }
    state.path = path
  }
  state.pose.separate = finite01(pose.separate)
  state.pose.ride = finite01(pose.ride)
  state.pose.rejoin = finite01(pose.rejoin)
  if (!path || state.pose.separate >= 1) { state.park = null; state.from = null }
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
const ownSchedule = new WeakMap<TravelPath, { phone: boolean; s: TripSchedule }>()

/** Street layer fill + grid at most this faded while split (its slab edge takes over: TripLines). */
const PLANE_FADE = 0.85

export function TripDriver({ state, subway, travel, lift, street }: {
  state: TripState
  subway: SubwayData | null
  travel: RefObject<TravelIndex | null>
  lift: number
  street: RefObject<THREE.Object3D | null>
}) {
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => { state.invalidate = invalidate; return () => { state.invalidate = null } }, [state, invalidate])
  useEffect(() => { state.lift = lift }, [state, lift])

  useFrame(({ camera, size }) => {
    const path = state.path, p = state.pose
    const phone = size.width < TRANSITION.phoneBreakpointPx
    const idle = !path || (p.separate <= 0 && p.ride <= 0 && p.rejoin <= 0 && !state.park)
    const geom = idle ? null : rideGeometry(path, subway ? rideTrack(subway) : null)
    let sched: TripSchedule | null = null
    if (!idle) {
      sched = scheduleFor(path) ?? null
      if (!sched) {
        const own = ownSchedule.get(path)
        if (own && own.phone === phone) sched = own.s
        else {
          const range = travel.current?.range ?? { minM: path.lengthM, maxM: path.lengthM }
          sched = tripSchedule(path, { phone, range, remember: false })
          ownSchedule.set(path, { phone, s: sched })
        }
      }
    }
    const f = evalTrip(path, geom, sched, p, state.lift, state.from, !!state.park, state.frame)
    state.geom = geom

    // The street layer lifts as one group: everything on it (buildings, zones, project line, labels,
    // landmarks, haze) rides along. Its world matrix is updated now, so this frame's readers see it.
    const g = street.current
    if (g && g.position.y !== f.lift) { g.position.y = f.lift; g.updateMatrixWorld() }
    state.network.value = f.network
    state.planeFade.value = 1 - PLANE_FADE * f.lines
    camera.userData.trip = f
  }, -1)
  return null
}

// ── RouteDraw: the route + the lead light, one mesh ─────────────────────────
const LEAD_LENGTH = 1.3     // × an ambient train's length
const LEAD_MIN_PX = 26      // … and never shorter than this on screen
const ROUTE_WIDTH = 1.6     // × the ribbon's colour core: the trip's route reads over the 45% network
const LEAD_WIDTH = 1.35     // × the route's width
const WALK_COLOR = COLORS.ink2 // a transfer walk is not a line: grey
const ROUTE_LIFT = RIBBON_MAX_LIFT + 3.0e-5 // just above every ribbon band and the ambient trains
const ROUTE_ORDER = RENDER_ORDER + 0.05
const XRAY_ROUTE = 0.4      // the route's opacity where buildings stand in front of it
const XRAY_LIGHT = 0.85     // the light's and the shafts'
const SHAFT_PX = 1          // the shafts' width (the entrances' 1 px dash)
const { dashPx: DASH_PX, gapPx: GAP_PX } = ENTRANCE_DASH // the entrances' dashed style (decision 51)

const routeVertex = /* glsl */ `
  attribute vec2 aTan;        // the ribbon's own direction at this sample (lane offsets are along its right-hand normal)
  attribute float aLane;
  attribute float aSide;      // −1 / +1
  attribute float aS;         // arc length on the ride polyline (m); −1 on a shaft
  attribute vec3 aColor;      // the leg's line colour, sRGB
  attribute vec3 aLight;      // the lead light's colour, sRGB (the line colour 40% toward white)
  attribute float aUp;        // shafts: 1 at the street end (+uLift)
  uniform vec2 uViewport;
  uniform float uHalf;        // px: half the route's width
  uniform float uSpacing;     // px: lane spacing
  uniform float uHead;        // m: drawn up to here
  uniform float uLightLen;    // m: the light's length behind the head
  uniform float uLift;        // the street layer's lift (the shafts' height)
  varying float vS;
  varying float vDown;
  varying vec3 vColor;
  varying vec3 vLight;
  void main() {
    mat4 mvp = projectionMatrix * modelViewMatrix;
    bool shaft = aS < 0.0;
    vec3 p = position + vec3(0.0, aUp * uLift, 0.0);
    vec4 c = mvp * vec4(p, 1.0);
    vec2 d = (mvp * (shaft ? vec4(0.0, 1.0, 0.0, 0.0) : vec4(aTan.x, 0.0, aTan.y, 0.0))).xy * uViewport;
    float l = length(d);
    d = l > 1e-6 ? d / l : vec2(1.0, 0.0);
    vec2 n = vec2(d.y, -d.x);
    float inLight = smoothstep(uHead - uLightLen - 6.0, uHead - uLightLen, aS);
    float hw = shaft ? ${(SHAFT_PX / 2).toFixed(2)} : uHalf * mix(1.0, ${LEAD_WIDTH.toFixed(2)}, inLight);
    c.xy += n * ((shaft ? 0.0 : aLane * uSpacing) + aSide * hw) / (0.5 * uViewport) * c.w;
    c.z -= ${ROUTE_LIFT.toExponential(4)} * c.w;
    gl_Position = c;
    vS = aS; vColor = aColor; vLight = aLight;
    vDown = (1.0 - aUp) * uLift;
  }
`
const routeFragment = /* glsl */ `
  uniform float uHead;
  uniform float uLightLen;
  uniform float uOpacity;
  uniform float uLightAlpha;
  uniform float uDay;
  uniform vec3 uInk;          // light theme: the light reads darker than its line on the pale slab
  uniform float uShaft;       // shafts' opacity (the trip's lines: TripFrame.lines)
  uniform float uPxPerUnit;   // screen px per world unit along a vertical (screen-space dashes)
  varying float vS;
  varying float vDown;
  varying vec3 vColor;
  varying vec3 vLight;
  void main() {
    if (vS < 0.0) {
      // A shaft: the entrances' amber dash, from the street layer down to the slab.
      if (mod(vDown * uPxPerUnit, ${(DASH_PX + GAP_PX).toFixed(1)}) > ${DASH_PX.toFixed(1)}) discard;
      float sa = ${COLORS.entranceOpacity.toFixed(2)} * uShaft;
      #ifdef XRAY
        sa *= ${XRAY_LIGHT.toFixed(2)};
      #endif
      if (sa < 0.004) discard;
      gl_FragColor = vec4(vColor, sa);
      return;
    }
    if (vS > uHead) discard;
    bool lit = vS > uHead - uLightLen && uLightAlpha > 0.004;
    vec3 light = mix(vLight, mix(vColor, uInk, 0.4), uDay);
    vec3 col = lit ? mix(vColor, light, uLightAlpha) : vColor;
    float a = lit ? max(uOpacity, uLightAlpha) : uOpacity;
    #ifdef XRAY
      a *= lit ? ${XRAY_LIGHT.toFixed(2)} : ${XRAY_ROUTE.toFixed(2)};
    #endif
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
  }
`

function buildRouteGeometry(path: TravelPath, g: RideGeometry): THREE.BufferGeometry {
  const n = g.n
  const pos = new Float32Array(n * 2 * 3), tan = new Float32Array(n * 2 * 2), lane = new Float32Array(n * 2)
  const side = new Float32Array(n * 2), arc = new Float32Array(n * 2), col = new Float32Array(n * 2 * 3), light = new Float32Array(n * 2 * 3)
  const legColor = path.legs.map(l => srgbOf(l.color, SUBWAY_BRIGHTNESS))
  const legLight = path.legs.map(l => trainColor(l.color))
  const walk = srgbOf(WALK_COLOR), walkLight = trainColor(WALK_COLOR)
  let leg = 0
  for (let i = 0; i < n; i++) {
    const s = g.s[i]
    while (leg < g.legs.length - 1 && s > g.legs[leg].s1 + 1e-6) leg++
    const w = g.legs[leg]
    const onLeg = s >= w.s0 - 1e-6 && s <= w.s1 + 1e-6
    const c = onLeg ? legColor[leg] : walk, lc = onLeg ? legLight[leg] : walkLight
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k
      pos.set([g.x[i], 0, g.z[i]], v * 3)
      tan.set([g.tx[i], g.tz[i]], v * 2)
      lane[v] = g.lane[i]
      side[v] = k ? 1 : -1
      arc[v] = s
      col.set(c, v * 3)
      light.set(lc, v * 3)
    }
  }
  const idx: number[] = []
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2) }
  // The two shafts (origin, destination): a 1 px quad each, from the slab (aUp 0) to the street layer (aUp 1).
  const up = new Float32Array(n * 2 + 8)
  const sh = { pos: [] as number[], side: [] as number[], up: [] as number[] }
  const ends = [path.legs[0].points[0], path.legs[path.legs.length - 1].points.at(-1)!]
  ends.forEach(([x, z], k) => {
    const v = n * 2 + k * 4
    for (const [sd, u] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { sh.pos.push(x, 0, z); sh.side.push(sd); sh.up.push(u) }
    idx.push(v, v + 1, v + 3, v, v + 3, v + 2)
  })
  const amber = srgbOf(COLORS.entrance)
  const grow = (a: Float32Array, extra: number[]) => { const b = new Float32Array(a.length + extra.length); b.set(a); b.set(extra, a.length); return b }
  up.set(sh.up, n * 2)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(grow(pos, sh.pos), 3))
  geo.setAttribute("aTan", new THREE.BufferAttribute(grow(tan, new Array(16).fill(0)), 2))
  geo.setAttribute("aLane", new THREE.BufferAttribute(grow(lane, new Array(8).fill(0)), 1))
  geo.setAttribute("aSide", new THREE.BufferAttribute(grow(side, sh.side), 1))
  geo.setAttribute("aS", new THREE.BufferAttribute(grow(arc, new Array(8).fill(-1)), 1))
  geo.setAttribute("aColor", new THREE.BufferAttribute(grow(col, new Array(8).fill(amber).flat()), 3))
  geo.setAttribute("aLight", new THREE.BufferAttribute(grow(light, new Array(8).fill(amber).flat()), 3))
  geo.setAttribute("aUp", new THREE.BufferAttribute(up, 1))
  geo.setIndex(idx)
  return geo
}

const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3()
/** The drawn route and its lead light. Mount inside the subway (L1) group. */
export function RouteDraw({ state }: { state: TripState }) {
  const { mesh, xray, material, xrayMaterial } = useMemo(() => {
    const uniforms = {
      uViewport: { value: new THREE.Vector2(1, 1) }, uHalf: { value: 1 }, uSpacing: { value: 1 },
      uHead: { value: 0 }, uLightLen: { value: 0 }, uOpacity: { value: 0 }, uLightAlpha: { value: 0 },
      uDay: themeUniforms.uDay, uInk: { value: new THREE.Vector3(...srgbOf(THEME.light.ink)) },
      uLift: { value: 0 }, uShaft: { value: 0 }, uPxPerUnit: { value: 1 },
    }
    const opts = { vertexShader: routeVertex, fragmentShader: routeFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms }
    const material = new THREE.ShaderMaterial(opts)
    const xrayMaterial = new THREE.ShaderMaterial({ ...opts, defines: { XRAY: 1 }, depthFunc: THREE.GreaterDepth })
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    const xray = new THREE.Mesh(mesh.geometry, xrayMaterial)
    for (const m of [mesh, xray]) { m.frustumCulled = false; m.renderOrder = ROUTE_ORDER; m.visible = false }
    return { mesh, xray, material, xrayMaterial }
  }, [])
  useEffect(() => () => { mesh.geometry.dispose(); material.dispose(); xrayMaterial.dispose() }, [mesh, material, xrayMaterial])
  const built = useMemo(() => ({ geom: null as RideGeometry | null }), [])
  const defaultZoom = useDefaultZoom()
  const width = useMemo<RibbonWidth>(() => ribbonWidth(1, 1440), [])
  const sample = useMemo<RideSample>(() => ({ x: 0, z: 0, heading: 0, lane: 0, tx: 1, tz: 0 }), [])

  useFrame(({ camera, size }) => {
    const f = state.frame, g = state.geom, path = state.path
    if (!f.active || !g || !path || (f.route <= 0.002 && f.light.alpha <= 0.002 && f.lines <= 0.002)) { mesh.visible = xray.visible = false; return }
    if (built.geom !== g) {
      mesh.geometry.dispose()
      mesh.geometry = xray.geometry = buildRouteGeometry(path, g)
      built.geom = g
    }
    mesh.visible = xray.visible = true
    const u = material.uniforms
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const zf = zoom / defaultZoom(camera)
    const w = ribbonWidth(zf, size.width, width)
    u.uViewport.value.set(size.width, size.height)
    u.uHalf.value = 0.5 * w.core * w.scale * ROUTE_WIDTH
    u.uSpacing.value = w.spacing
    u.uOpacity.value = f.route
    u.uLightAlpha.value = f.light.alpha
    u.uLift.value = f.lift
    u.uShaft.value = f.lines
    // Screen-space dash on the shafts: px per world unit along a vertical (zoom and pitch change it).
    _a.set(0, 0, 0).project(camera)
    _b.set(0, 100, 0).project(camera)
    u.uPxPerUnit.value = Math.hypot(((_b.x - _a.x) * size.width) / 2, ((_b.y - _a.y) * size.height) / 2) / 100
    // The light's length: an ambient train's × LEAD_LENGTH, never under LEAD_MIN_PX on screen along the track.
    sampleRide(g, f.head, sample)
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    const along = Math.max(0.15, Math.hypot(sample.tx * _right.x + sample.tz * _right.z, sample.tx * _up.x + sample.tz * _up.z))
    const len = Math.min(g.length, Math.max((TRAIN_LOOK.trainM * LEAD_LENGTH * w.scale) / zf, LEAD_MIN_PX / (zoom * along)))
    u.uLightLen.value = len
    // The train occupies [head − len, head]: on the platform at the start, at the buffer stop at the end.
    u.uHead.value = Math.min(g.length, f.head + len * (1 - f.head / Math.max(1, g.length)))
  })
  return <><primitive object={mesh} /><primitive object={xray} /></>
}

// ── TripLines: both slabs' edges, one mesh ──────────────────────────────────
const linesVertex = /* glsl */ `
  attribute float aUp;        // 1: rides with the street layer (+uLift)
  uniform float uLift;
  void main() {
    vec3 p = position;
    p.y += aUp * uLift;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const linesFragment = /* glsl */ `
  uniform vec3 uEdgeDark;     // sRGB
  uniform vec3 uEdgeLight;
  uniform vec2 uEdgeAlpha;    // dark, light (THEME slabEdge)
  uniform float uDay;
  uniform float uOpacity;
  void main() { gl_FragColor = vec4(mix(uEdgeDark, uEdgeLight, uDay), mix(uEdgeAlpha.x, uEdgeAlpha.y, uDay) * uOpacity); }
`
const EDGE_Y = -1 // the land outlines' y on both layers (City: Boroughs y −1)
/** Manhattan's rings (borough 1), or every ring when the data holds one borough (C1's scope crop). */
function slabRings(b: BoroughData | null): [number, number][][] | null {
  if (!b?.boroughs.length) return null
  const mn = b.boroughs.find(x => x.id === "1" || x.name === "Manhattan") ?? (b.boroughs.length === 1 ? b.boroughs[0] : null)
  return mn?.rings.length ? mn.rings : null
}

/** Slab edges (Manhattan's coastline, else `rect`) on both layers. Mount at the scene root (not in a layer group). */
export function TripLines({ state, rect, boroughs = null }: { state: TripState; rect: PlaneRect; boroughs?: BoroughData | null }) {
  const geometry = useMemo(() => {
    const pos: number[] = [], up: number[] = []
    const { minX, maxX, minZ, maxZ } = rect
    const rings = slabRings(boroughs) ?? [[[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]]]
    for (const lifted of [0, 1]) for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      if (a[0] === b[0] && a[1] === b[1]) continue
      pos.push(a[0], EDGE_Y, a[1], b[0], EDGE_Y, b[1]); up.push(lifted, lifted)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute("aUp", new THREE.Float32BufferAttribute(up, 1))
    return g
  }, [rect, boroughs])
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: linesVertex, fragmentShader: linesFragment, transparent: true, depthWrite: false,
    uniforms: {
      uLift: { value: 0 }, uOpacity: { value: 0 }, uDay: themeUniforms.uDay,
      uEdgeDark: { value: new THREE.Vector3(1, 1, 1) }, uEdgeLight: { value: new THREE.Vector3(...srgbOf(THEME.light.ink)) },
      uEdgeAlpha: { value: new THREE.Vector2(THEME.dark.slabEdge, THEME.light.slabEdge) },
    },
  }), [])
  const lines = useMemo(() => {
    const l = new THREE.LineSegments(geometry, material)
    l.frustumCulled = false
    l.visible = false
    l.renderOrder = ROUTE_ORDER
    return l
  }, [geometry, material])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    const f = state.frame
    if (!f.active || f.lines <= 0.002) { lines.visible = false; return }
    lines.visible = true
    material.uniforms.uLift.value = f.lift
    material.uniforms.uOpacity.value = f.lines
  })
  return <primitive object={lines} />
}

// ── CityRenderer: one pass, the band region, the post-processing hook ───────
/**
 * A frame renderer that replaces the plain `gl.render(scene, camera)` (C3's SelectiveBloom composer):
 * CityRenderer calls it once per frame inside the render region's scissor, so a composer works at rest,
 * during a trip and under a page's band (30 fps, paused off-screen) with no second loop.
 *
 *   <EffectComposer enabled={false} ref={c}>…</EffectComposer>   // no render loop of its own
 *   useEffect(() => setCityRender(scene, (gl, s, cam, dt) => c.current?.render(dt)), [])  // + null on unmount
 *
 * (The composer's own size sync lives in its disabled loop: call composer.setSize on resize yourself.)
 */
export type CityRenderFn = (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, delta: number) => void
const RENDER_KEY = "cityRender"
export function setCityRender(scene: THREE.Scene, fn: CityRenderFn | null) {
  if (fn) scene.userData[RENDER_KEY] = fn
  else delete scene.userData[RENDER_KEY]
}

/** Takes over r3f's render (priority 1). See the file header. */
export function CityRenderer({ dive = null, platform = null, street = [] }: {
  dive?: DiveState | null
  /** Map ↔ platform (lane R4, travel/platform.ts): while active, the frame is drawn through its perspective
   *  camera (fog shifted to the same depth; off and the street layers skipped once the eye is underground),
   *  and the doorway draws the next platform's view inside its rect, over the first pass. */
  platform?: PlatformState | null
  /** Groups not drawn while the platform camera is underground (the street and subway-slab layers). */
  street?: readonly RefObject<THREE.Object3D | null>[]
}) {
  const gl = useThree(s => s.gl)
  const box = useMemo(() => regionBoxOf(), [])
  // A composer renders several passes per frame: count them all (the ?perf probe reads gl.info).
  useEffect(() => {
    const prev = gl.info.autoReset
    gl.info.autoReset = false
    return () => { gl.info.autoReset = prev }
  }, [gl])

  useFrame(({ gl, scene, camera }, delta) => {
    gl.info.reset()
    let scissor = false
    if (dive?.region && !platform?.active) {
      const rect = gl.domElement.getBoundingClientRect()
      const region = regionBox(dive, rect, window.scrollY, gl.getPixelRatio(), box)
      if (region && !region.visible) return
      if (region) { gl.setScissorTest(true); gl.setScissor(region.x, region.y, region.w, region.h); scissor = true }
    }
    const p = platform?.active ? platform : null
    const fog = scene.fog instanceof THREE.Fog ? scene.fog : null
    const fogNear = fog?.near ?? 0, fogFar = fog?.far ?? 0
    // Hide = skip the groups for this frame's pass(es) only; their own visibility comes back after.
    const was = street.map(r => r.current?.visible ?? false)
    const hide = (on: boolean) => { street.forEach((r, i) => { if (r.current) r.current.visible = on ? false : was[i]! }) }
    try {
      let cam: THREE.Camera = camera
      if (p) {
        cam = p.camera
        // What scene parts read off the camera they are drawn with (zoomFactor, focus, fitZoom: CameraRig).
        Object.assign(cam.userData, camera.userData)
        if (fog) {
          if (p.underground) { fog.near = 1e8; fog.far = 2e8 }
          else {
            // Lane R1's perspective fog (scene/shaders/fog.ts FOG_PERSP): by the eye's distance to the focus, so the
            // city fades into the horizon haze. (SceneFog sees r3f's orthographic parameter camera.)
            const f = camera.userData.focus
            const d = f instanceof THREE.Vector3 ? cam.position.distanceTo(f) : p.fogOffset + 3000
            fog.near = d * FOG_PERSP.near; fog.far = d * FOG_PERSP.far
          }
        }
        if (p.underground) hide(true)
      }
      setViewCamera(cam, gl) // view.ts: the pass's camera for shaders sized in screen px
      // Lane R3's getPlatformRect measures in the camera that draws its platform: this one (R3's scene registers
      // r3f's default camera in its useFrame; this runs after, at priority 1).
      if (p) {
        const cr = gl.domElement.getBoundingClientRect()
        registerPlatformView(cam, { width: cr.width, height: cr.height, left: cr.left, top: cr.top })
      }
      // Two platforms in play (the train trip): R3's shared materials wear the main pass's station.
      const two = !!platform?.prepared && platform.prepared !== platform.id
      if (two) stationLook(gl, platform!.id)
      const fn = scene.userData[RENDER_KEY] as CityRenderFn | undefined
      if (fn) fn(gl, scene, cam, delta)
      else gl.render(scene, cam)

      // The doorway (platform → platform): the next platform's end view inside the door rect, over the first
      // pass (its own clear inside the scissor). No post-processing in the inset.
      const inset = platform?.inset
      if (inset) {
        const c = gl.domElement.getBoundingClientRect()
        const x = Math.max(0, inset.rect.x - c.left), y = Math.max(0, inset.rect.y - c.top)
        const w = Math.min(c.width - x, inset.rect.width), h = Math.min(c.height - y, inset.rect.height)
        if (w > 0.5 && h > 0.5) {
          hide(platform!.insetUnderground)
          if (fog && platform!.insetUnderground) { fog.near = 1e8; fog.far = 2e8 }
          Object.assign(platform!.insetCamera.userData, camera.userData)
          gl.setScissorTest(true)
          gl.setScissor(x, c.height - y - h, w, h)
          scissor = true
          setViewCamera(platform!.insetCamera, gl)
          stationLook(gl, inset.id) // the next station's signs, mosaic and environment heading
          gl.render(scene, platform!.insetCamera)
          if (two) stationLook(gl, platform!.id)
          setViewCamera(cam, gl)
        }
      }
    } finally {
      if (scissor) { gl.setScissorTest(false); gl.setScissor(0, 0, gl.domElement.clientWidth, gl.domElement.clientHeight) }
      hide(false)
      if (fog) { fog.near = fogNear; fog.far = fogFar }
    }
  }, 1)
  return null
}
