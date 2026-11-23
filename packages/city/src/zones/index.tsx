"use client"
// Zones v2 (Lane E, zone rendering). Mounted inside the street layer (L2) group: y = 0 is street level.
// Contract props (url, verticalScale, reducedMotion, onOpen) are frozen; `focus` is an optional addition
// (docs/handoffs/e-to-i.md #1).
//
//   tint    ONE mesh: every zone polygon (zones.json) as a flat teal tint at ZONE_STYLE.opacity
//           (hoverOpacity on hover/focus), one zone index per vertex; plus each zone's label-slab face,
//           side band and stem (screen-space quads at the ZONES anchors, laid out by zones/state.ts).
//           Drawn late (over the project line and the landmark labels) with a premultiplied blend:
//           the ground tint is ADDITIVE (alpha 0), so it lifts the dark street teal without veiling
//           the lines and labels on top of it; the slab faces are opaque and always over the
//           buildings (depth forced to the near plane). No tint for Central Park, the Canal–Chambers
//           buffer or the scenery: they are not in zones.json.
//   edges   ONE lineSegments: the street and park boundaries, dashed 1 device px in screen space at
//           ZONE_STYLE.edge.opacity. The coast is left to Boroughs (zones/data.ts).
//   labels  the slab text is scene/SectionSlabs.tsx (one troika batch).
//   pick    a custom raycast on the tint mesh: the slab under the pointer (screen boxes), else the zone
//           polygon under the pointer on the street plane. Hover lives in refs (zones/state.ts), never
//           React state. Touch: no hover, a tap opens. Click → onOpen(id).
//
// Draw calls: 2 here + 1 for the labels = 3.
//
// Theme (C5, themeUniforms.uDay): by day the ground tint is ALPHA-blended (an additive teal washes
// out on a light ground) at THEME_SCENE.light.zoneOpacity / zoneHoverOpacity, the edges are the deep
// teal at zoneEdgeOpacity, and the slab's side band is a deeper teal. The slab face (COLORS.slab),
// its route bullet and its light text stay the same in both themes: teal slabs are a meaning colour.
import { useEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber"
import * as THREE from "three"
import type { SectionId } from "../types"
import { COLORS, ZONES, ZONE_STYLE } from "../constants"
import { edgeSegments, loadCoast, loadZones, tintTriangles, zoneAt, zoneIndex, type ZonePolygons } from "./data"
import { ZONE_ORDER, slabAt, slabBoxesYUp, stepZones, zoneScene, type ZoneScene } from "./state"
import { THEME_SCENE, themeUniforms } from "../theme"
import { viewCamera } from "../view"
import { crownObstacles } from "../scene/labels/crowns"

const DAY = THEME_SCENE.light

export interface ZonesProps {
  url: string                       // /data/zones.json (ZoneRings[])
  verticalScale: number
  reducedMotion: boolean
  onOpen?: (id: SectionId) => void  // click → page opens the section (and CityApi.flyTo when it exists)
  /** Keyboard focus from the page (ZoneKeys → CityProps.focus): highlighted like a hover. Optional. */
  focus?: SectionId | null
}

const N = ZONES.length
const TINT_Y = 0.5          // just above the street plane, so building bases hide it behind them
const EDGE_Y = 0.6
const DASH_PX = 4           // edge dashes, CSS px (Boroughs draws its coast 3/3)
const GAP_PX = 4
const CLICK_SLOP_PX = 6     // a drag (pan) longer than this is not a click

/** sRGB hex → shader vec3 (ShaderMaterial writes straight to the sRGB canvas, no conversion). */
const srgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

const tintVertex = /* glsl */ `
  attribute float aZone;
  attribute float aKind;     // 0 ground tint, 1 label slab
  attribute vec2 aCorner;    // slab quad corner, 0..1
  uniform float uLevel[${N}];
  uniform vec4 uFace[${N}];  // x, y, w, h (canvas CSS px, y down)
  uniform vec4 uBand[${N}];  // band y0, y1, stem x, slab alpha
  uniform vec4 uStem[${N}];  // stem y0, y1, bullet x, bullet y
  uniform float uBulletR[${N}];
  uniform vec3 uAccent[${N}];
  uniform float uOpacity;
  uniform float uHoverOpacity;
  uniform float uOpacityDay;
  uniform float uHoverOpacityDay;
  uniform float uDay;
  uniform float uIntro;
  uniform vec2 uViewport;    // CSS px
  uniform float uDpr;
  varying float vKind;
  varying float vAlpha;
  varying vec2 vPx;
  varying vec4 vFace;
  varying vec4 vBand;
  varying vec4 vStem;
  varying float vR;
  varying vec3 vAccent;
  void main() {
    int zi = int(aZone + 0.5);
    vKind = aKind;
    if (aKind < 0.5) {
      vAlpha = mix(mix(uOpacity, uHoverOpacity, uLevel[zi]), mix(uOpacityDay, uHoverOpacityDay, uLevel[zi]), uDay) * uIntro;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      return;
    }
    vec4 f = uFace[zi], b = uBand[zi], s = uStem[zi];
    vAlpha = b.w;
    if (b.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } // hidden: off-clip, no fragments
    float sw = 1.0 / uDpr;
    float x0 = min(f.x, b.z), x1 = max(f.x + f.z, b.z + sw);
    float y0 = min(f.y, s.x), y1 = max(b.y, s.y);
    vec2 px = vec2(mix(x0, x1, aCorner.x), mix(y0, y1, aCorner.y));
    vPx = px; vFace = f; vBand = b; vStem = s; vR = uBulletR[zi]; vAccent = uAccent[zi];
    // Screen-space quad, depth on the near plane: always over the buildings.
    gl_Position = vec4(px.x / uViewport.x * 2.0 - 1.0, 1.0 - px.y / uViewport.y * 2.0, -0.9999, 1.0);
  }
`
const tintFragment = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uTintDay;
  uniform vec3 uFaceColor;
  uniform vec3 uBandColor;
  uniform vec3 uBandColorDay;
  uniform float uDay;
  uniform vec3 uStemColor;
  uniform float uDpr;
  varying float vKind;
  varying float vAlpha;
  varying vec2 vPx;
  varying vec4 vFace;
  varying vec4 vBand;
  varying vec4 vStem;
  varying float vR;
  varying vec3 vAccent;
  void main() {
    if (vKind < 0.5) {
      if (vAlpha <= 0.001) discard;
      // Night: additive under the premultiplied blend (alpha 0). Day: a plain alpha blend.
      gl_FragColor = vec4(mix(uTint, uTintDay, uDay) * vAlpha, vAlpha * uDay);
      return;
    }
    vec2 p = vPx;
    bool inX = p.x >= vFace.x && p.x < vFace.x + vFace.z;
    vec3 col;
    if (inX && p.y >= vFace.y && p.y < vFace.y + vFace.w) {
      // Top face + the route bullet (anti-aliased over one device pixel).
      float d = length(p - vStem.zw) - vR;
      col = mix(uFaceColor, vAccent, clamp(0.5 - d * uDpr, 0.0, 1.0));
    } else if (inX && p.y >= vBand.x && p.y < vBand.y) {
      col = mix(uBandColor, uBandColorDay, uDay);
    } else if (p.x >= vBand.z && p.x < vBand.z + 1.0 / uDpr && p.y >= vStem.x && p.y < vStem.y) {
      col = uStemColor;
    } else {
      discard;
    }
    gl_FragColor = vec4(col * vAlpha, vAlpha);
  }
`

const edgeVertex = /* glsl */ `
  attribute float aDist;
  varying float vDist;
  void main() {
    vDist = aDist;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const edgeFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorDay;
  uniform float uDay;
  uniform float uOpacity;
  uniform float uZoom;
  varying float vDist;
  void main() {
    if (mod(vDist * uZoom, ${(DASH_PX + GAP_PX).toFixed(1)}) > ${DASH_PX.toFixed(1)}) discard;
    gl_FragColor = vec4(mix(uColor, uColorDay, uDay), uOpacity);
  }
`

function buildTint(polys: ZonePolygons | null): THREE.BufferGeometry {
  const ground = polys ? tintTriangles(polys) : { position: new Float32Array(0), zone: new Float32Array(0) }
  const nG = ground.zone.length
  const nV = nG + N * 6
  const position = new Float32Array(nV * 3), zone = new Float32Array(nV), kind = new Float32Array(nV), corner = new Float32Array(nV * 2)
  position.set(ground.position)
  zone.set(ground.zone)
  // One quad (two triangles) per zone's label slab, after the ground so it draws on top.
  const quad = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 6; k++) {
      const v = nG + i * 6 + k
      zone[v] = i; kind[v] = 1
      corner[v * 2] = quad[k][0]; corner[v * 2 + 1] = quad[k][1]
    }
  }
  for (let v = 0; v < nG; v++) position[v * 3 + 1] = TINT_Y
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(position, 3))
  geo.setAttribute("aZone", new THREE.BufferAttribute(zone, 1))
  geo.setAttribute("aKind", new THREE.BufferAttribute(kind, 1))
  geo.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2))
  return geo
}

function buildEdges(polys: ZonePolygons, coast: [number, number][][] | null): THREE.BufferGeometry {
  const e = edgeSegments(polys, coast)
  for (let v = 0; v < e.dist.length; v++) e.position[v * 3 + 1] = EDGE_Y
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(e.position, 3))
  geo.setAttribute("aDist", new THREE.BufferAttribute(e.dist, 1))
  return geo
}

/** Dev builds only: ?zoneHover=<id> holds that zone hovered (review captures). */
function devHover(): number {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return -1
  const q = new URLSearchParams(window.location.search).get("zoneHover")
  return q ? zoneIndex(q as SectionId) : -1
}

/** Dev builds only: ?zoneDebug draws the tint at 0.6 and the edges solid, for the ?gap=0 footprint check. */
function devDebug(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false
  return new URLSearchParams(window.location.search).has("zoneDebug")
}

// Scratch (no per-frame allocation).
const _ndc = new THREE.Vector3()
const _hit = new THREE.Vector3()
const _inv = new THREE.Matrix4()
const _boxes: [number, number, number, number][] = []

export function Zones({ url, reducedMotion, onOpen, focus = null }: ZonesProps) {
  const gl = useThree(s => s.gl)
  const scene = useThree(s => s.scene)
  const camera = useThree(s => s.camera)
  const zs: ZoneScene = useMemo(() => zoneScene(scene), [scene])
  const [polys, setPolys] = useState<ZonePolygons | null>(null)
  const [coast, setCoast] = useState<[number, number][][] | null>(null)
  useEffect(() => {
    let live = true
    loadZones(url).then(p => { if (live) setPolys(p) })
    loadCoast(url).then(c => { if (live) setCoast(c) })
    return () => { live = false }
  }, [url])

  // Props → the shared state (read every frame by stepZones and the labels).
  useEffect(() => { zs.reducedMotion = reducedMotion }, [zs, reducedMotion])
  useEffect(() => { zs.focus = focus ? zoneIndex(focus) : -1 }, [zs, focus])
  useEffect(() => { zs.forced = devHover() }, [zs])
  const debug = useMemo(() => devDebug(), [])

  const tintGeo = useMemo(() => buildTint(polys), [polys])
  const edgeGeo = useMemo(() => (polys ? buildEdges(polys, coast) : null), [polys, coast])
  useEffect(() => () => tintGeo.dispose(), [tintGeo])
  useEffect(() => () => edgeGeo?.dispose(), [edgeGeo])

  const tintMat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: tintVertex,
    fragmentShader: tintFragment,
    uniforms: {
      uLevel: { value: new Float32Array(N) },
      uFace: { value: new Float32Array(N * 4) },
      uBand: { value: new Float32Array(N * 4) },
      uStem: { value: new Float32Array(N * 4) },
      uBulletR: { value: new Float32Array(N) },
      uAccent: { value: ZONES.map(z => srgb(z.accent)) },
      uOpacity: { value: ZONE_STYLE.opacity },
      uHoverOpacity: { value: ZONE_STYLE.hoverOpacity },
      uOpacityDay: { value: DAY.zoneOpacity },
      uHoverOpacityDay: { value: DAY.zoneHoverOpacity },
      uDay: themeUniforms.uDay,
      uIntro: { value: 0 },
      uViewport: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uTint: { value: srgb(ZONE_STYLE.tint) },
      uTintDay: { value: srgb(DAY.zoneTint) },
      uFaceColor: { value: srgb(COLORS.slab) },
      uBandColor: { value: srgb(COLORS.sideA) },
      uBandColorDay: { value: srgb(DAY.slabBand) },
      uStemColor: { value: srgb(COLORS.slabHover) },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
  }), [])
  const edgeMat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: edgeVertex,
    fragmentShader: edgeFragment,
    uniforms: {
      uColor: { value: srgb(COLORS.marker) },
      uColorDay: { value: srgb(DAY.marker) },
      uDay: themeUniforms.uDay,
      uOpacity: { value: ZONE_STYLE.edge.opacity },
      uZoom: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
  }), [])
  useEffect(() => () => { tintMat.dispose(); edgeMat.dispose() }, [tintMat, edgeMat])
  useEffect(() => {
    if (!debug) return
    const u = tintMat.uniforms
    u.uOpacity.value = u.uHoverOpacity.value = u.uOpacityDay.value = u.uHoverOpacityDay.value = 0.6
  }, [debug, tintMat])

  const meshRef = useRef<THREE.Mesh>(null)
  const polysRef = useRef<ZonePolygons | null>(null)
  useEffect(() => { polysRef.current = polys; zs.polys = polys }, [zs, polys])
  const onOpenRef = useRef(onOpen)
  useEffect(() => { onOpenRef.current = onOpen })
  useEffect(() => () => {
    if (zs.hover >= 0) { zs.hover = -1; gl.domElement.style.cursor = "" }
    delete camera.userData.zoneLabelBoxes
  }, [gl, camera, zs])

  // Pick: the slab under the pointer (screen boxes, drawn on top), else the zone polygon on the
  // street plane. Reports the zone as instanceId, so r3f sends over/out when it changes.
  const raycast = useMemo(() => (raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) => {
    const mesh = meshRef.current
    const cam = raycaster.camera as THREE.Camera | undefined
    if (!mesh || !cam || zs.intro < 0.5) return
    const o = raycaster.ray.origin, d = raycaster.ray.direction
    _ndc.copy(o).project(cam)
    const slab = slabAt(zs, (_ndc.x * 0.5 + 0.5) * zs.width, (0.5 - _ndc.y * 0.5) * zs.height)
    if (slab >= 0) {
      intersects.push({ distance: 0, point: o.clone(), object: mesh, instanceId: slab })
      return
    }
    const p = polysRef.current
    if (!p) return
    const planeY = mesh.matrixWorld.elements[13] + TINT_Y
    if (Math.abs(d.y) < 1e-6) return
    const t = (planeY - o.y) / d.y
    if (t < 0) return
    _hit.copy(d).multiplyScalar(t).add(o)
    const world = _hit.clone()
    _hit.applyMatrix4(_inv.copy(mesh.matrixWorld).invert())
    const zi = zoneAt(p, _hit.x, _hit.z)
    if (zi >= 0) intersects.push({ distance: t, point: world, object: mesh, instanceId: zi })
  }, [zs])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return
    e.stopPropagation()
    if (e.pointerType === "touch") return // phones: a tap opens, no hover
    zs.hover = e.instanceId
    gl.domElement.style.cursor = "pointer"
  }
  const onOut = (e: ThreeEvent<PointerEvent>) => {
    if (zs.hover === e.instanceId) zs.hover = -1
    if (zs.hover < 0) gl.domElement.style.cursor = ""
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > CLICK_SLOP_PX) return
    e.stopPropagation()
    const id = ZONES[e.instanceId]?.id
    if (id) onOpenRef.current?.(id)
  }

  useFrame((state, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const parent = mesh.parent ?? mesh
    parent.updateWorldMatrix(true, false)
    // The camera that draws the frame (decision 77: the perspective map camera, view.ts); r3f's own otherwise.
    const cam = viewCamera() ?? state.camera
    cam.updateMatrixWorld()
    stepZones(zs, {
      camera: cam, width: state.size.width, height: state.size.height,
      layerMatrix: parent.matrixWorld, time: state.clock.elapsedTime, delta, frame: state.gl.info.render.frame,
      crowns: crownObstacles(state.scene),
    })

    const u = tintMat.uniforms
    u.uViewport.value.set(state.size.width, state.size.height)
    u.uDpr.value = state.viewport.dpr
    u.uIntro.value = zs.intro
    const level = u.uLevel.value as Float32Array, face = u.uFace.value as Float32Array
    const band = u.uBand.value as Float32Array, stem = u.uStem.value as Float32Array, rr = u.uBulletR.value as Float32Array
    for (let i = 0; i < N; i++) {
      level[i] = zs.level[i]
      const slot = zs.slots[i], l = slot.layout, b = slot.boxes
      const a = l ? zs.alpha[i] : 0
      band[i * 4 + 3] = a
      if (!l) continue
      face[i * 4] = b.faceX; face[i * 4 + 1] = b.faceY; face[i * 4 + 2] = b.faceW; face[i * 4 + 3] = b.faceH
      band[i * 4] = b.bandY0; band[i * 4 + 1] = b.bandY1; band[i * 4 + 2] = b.stemX
      stem[i * 4] = b.stemY0; stem[i * 4 + 1] = b.stemY1
      stem[i * 4 + 2] = b.faceX + l.bulletX; stem[i * 4 + 3] = b.faceY + l.bulletY
      rr[i] = l.bulletR
    }
    const zoom = (state.camera as THREE.OrthographicCamera).zoom
    if (zoom) edgeMat.uniforms.uZoom.value = zoom
    const edgeOpacity = themeUniforms.uDay.value > 0.5 ? DAY.zoneEdgeOpacity : ZONE_STYLE.edge.opacity
    edgeMat.uniforms.uOpacity.value = (debug ? 1 : edgeOpacity) * zs.intro
    // Publish the slab boxes (CSS px, y up, like landmarkLabelBoxes) so other labels can keep off them.
    state.camera.userData.zoneLabelBoxes = slabBoxesYUp(zs, _boxes)
  })

  return (
    <>
      <mesh
        ref={meshRef}
        geometry={tintGeo}
        material={tintMat}
        renderOrder={ZONE_ORDER.tint}
        frustumCulled={false}
        raycast={raycast}
        onPointerMove={onMove}
        onPointerOut={onOut}
        onClick={onClick}
      />
      {edgeGeo && <lineSegments geometry={edgeGeo} material={edgeMat} renderOrder={ZONE_ORDER.edge} frustumCulled={false} />}
    </>
  )
}
