"use client"
// The subway train (REALISM RUN lane R4, decision 68): a short consist of low-poly NYC cars that pulls into the
// section's platform, brakes to a stop at the viewpoint and opens its doors (CityApi.setTrainPose).
//
//   look     stainless body, door pairs (open on the platform side), lit window band and interior (emissive:
//            R1's night bloom catches it), cab glass, head + marker lights on the lead and tail cabs, a side
//            sign on every car and a front sign on the lead cab: the route bullet (GTFS colour, letter in
//            the bullet ink rule: white or #0B0B0B, whichever contrasts more) + the destination in amber LED.
//   motion   TrainPose.arrive (linear time) → consist.ts's braking curve; TrainPose.doors (eased) → the
//            leaves slide 0.62 m into their pockets. Refs only, no React state per frame.
//   cost     body 1 + door leaves 1 + bullets 1 + sign text 1 (troika BatchedText) = 4 draw calls while
//            visible; 0 when the pose is 0/0 (the group is hidden). The text re-renders only when the sign
//            changes (once per trip).
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import { BatchedText } from "troika-three-text"
import * as THREE from "three"
import { WINDOWS } from "../constants"
import { themeUniforms } from "../theme"
import { LABEL_STYLE } from "../scene/labels/config"
import { CARS, CAR_Y, CONSIST_CARS, DOOR, carCentreU, routeLetter, type CarFamily, type CarSpec } from "./consist"
import { FRONT_SIGN_HALF, buildCarBody, buildDoorLeaf, sideSign } from "./geometry"
import { DAY_EMIT, carUniforms, createCarMaterial } from "./material"
import { specFor, trainNoseX, trainStop, type TrainState } from "./state"
import { toWorld, type PlatformState } from "../travel/platform"
import { platformMaterials } from "../platform/materials"

// troika reads a member's colour as sRGB hex bytes but unpacks them as linear (as SectionSlabs notes).
function batchHex(css: string) {
  const c = new THREE.Color(css)
  const b = (v: number) => Math.min(255, Math.round(v * 256))
  return (b(c.r) << 16) | (b(c.g) << 8) | b(c.b)
}
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}
/** @dhruv/ui ink.ts bulletInk (inlined: @dhruv/ui imports @dhruv/city). */
export const bulletInk = (accent: string) => (1.05 / (lum(accent) + 0.05) >= (lum(accent) + 0.05) / (lum("#0B0B0B") + 0.05) ? "#FFFFFF" : "#0B0B0B")

/** The LED destination colour (the window amber, DESIGN.md --entrance family; a train light). */
const LED = WINDOWS.amber
const BULLET_R = 0.105
const SIDE_BULLET_R = 0.085
const SIGN_Y = (CAR_Y.signLow + CAR_Y.signHigh) / 2

/** Per-family meshes, built once and kept (two families at most). */
interface FamilyMeshes { body: THREE.BufferGeometry; leaf: THREE.BufferGeometry }
const meshCache = new Map<CarFamily, FamilyMeshes>()
function meshesFor(spec: CarSpec): FamilyMeshes {
  let m = meshCache.get(spec.family)
  if (!m) { m = { body: buildCarBody(spec), leaf: buildDoorLeaf() }; meshCache.set(spec.family, m) }
  return m
}

const _m = new THREE.Matrix4(), _leaf = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1)
const Y_AXIS = new THREE.Vector3(0, 1, 0)

/** Car i in the nose group (the lead nose at x 0, travelling along tau × x). */
function carMatrix(spec: CarSpec, tau: 1 | -1, i: number, out: THREE.Matrix4) {
  _q.setFromAxisAngle(Y_AXIS, tau === 1 ? 0 : Math.PI)
  _p.set(tau * carCentreU(spec, i), 0, 0)
  return out.compose(_p, _q, _s)
}

function useSign(train: TrainState) {
  return useSyncExternalStore(
    (cb) => { train.listeners.add(cb); return () => { train.listeners.delete(cb) } },
    () => train.version, () => 0,
  )
}

export function Train({ train, platform }: { train: TrainState; platform: PlatformState }) {
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => { train.invalidate = invalidate; return () => { train.invalidate = null } }, [train, invalidate])
  useSign(train) // re-render on a sign change only
  const sign = train.sign
  const spec = specFor(train)
  const meshes = meshesFor(spec)

  const group = useRef<THREE.Group>(null)
  const nose = useRef<THREE.Group>(null)
  const uniforms = useMemo(() => carUniforms(), [])
  const gl = useThree(s => s.gl)
  const mats = useMemo(() => {
    const body = createCarMaterial(uniforms, false), leaves = createCarMaterial(uniforms, true)
    // Lane R3's station environment (the tiled room with its tube rows), turned with the platform's heading.
    const station = platformMaterials(gl)
    for (const m of [body, leaves]) { m.envMap = station.env; m.envMapRotation = station.envRotation; m.envMapIntensity = 1.1 }
    return { body, leaves }
  }, [uniforms, gl])
  const bulletMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#D82233", toneMapped: false }), [])
  const textMat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), [])
  const batch = useMemo(() => { const b = new BatchedText(); b.material = textMat; b.renderOrder = 2; return b }, [textMat])
  useEffect(() => () => { mats.body.dispose(); mats.leaves.dispose(); bulletMat.dispose(); textMat.dispose(); batch.dispose() }, [mats, bulletMat, textMat, batch])

  // Instanced meshes for this family/direction. tau (the travel direction) depends on the platform, so the
  // instances are rebuilt when the platform changes (cheap: ≤ 32 matrices).
  const tauRef = useRef<1 | -1 | 0>(0)
  // The sign text is laid out for the travel direction: a new direction (another platform) re-renders it once.
  const [tauText, setTauText] = useState<1 | -1>(1)
  const leafCount = CONSIST_CARS * spec.doors.length * 4
  const body = useMemo(() => {
    const cab = new Float32Array(CONSIST_CARS * 2)
    cab[0] = 1                              // the lead car's front cab
    cab[(CONSIST_CARS - 1) * 2 + 1] = 1     // the tail car's rear cab
    const g = meshes.body.clone()
    g.setAttribute("aCab", new THREE.InstancedBufferAttribute(cab, 2))
    const m = new THREE.InstancedMesh(g, mats.body, CONSIST_CARS)
    m.frustumCulled = false
    return m
  }, [meshes, mats])
  const leaves = useMemo(() => {
    const g = meshes.leaf.clone()
    g.setAttribute("aSlide", new THREE.InstancedBufferAttribute(new Float32Array(leafCount), 1))
    const m = new THREE.InstancedMesh(g, mats.leaves, leafCount)
    m.frustumCulled = false
    return m
  }, [meshes, mats, leafCount])
  const bullets = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.CircleGeometry(BULLET_R, 28), bulletMat, CONSIST_CARS + 1)
    m.frustumCulled = false
    m.renderOrder = 1
    return m
  }, [bulletMat])
  useEffect(() => {
    tauRef.current = 0 // new meshes: lay them out on the next frame
    return () => { body.geometry.dispose(); leaves.geometry.dispose(); bullets.geometry.dispose() }
  }, [body, leaves, bullets])
  useEffect(() => { bulletMat.color.set(sign?.color ?? "#808183"); invalidate() }, [bulletMat, sign, invalidate])

  function layout(tau: 1 | -1) {
    const hw = spec.widthM / 2
    for (let i = 0; i < CONSIST_CARS; i++) body.setMatrixAt(i, carMatrix(spec, tau, i, _m))
    body.instanceMatrix.needsUpdate = true
    const slide = leaves.geometry.getAttribute("aSlide") as THREE.InstancedBufferAttribute
    let k = 0
    const quarter = DOOR.widthM / 4
    for (let i = 0; i < CONSIST_CARS; i++) {
      carMatrix(spec, tau, i, _m)
      for (const d of spec.doors) for (const sz of [1, -1]) for (const e of [-1, 1]) {
        // Leaf-local +z is its outer face: a −z side leaf is turned half round (its x flips with it).
        _q.setFromAxisAngle(Y_AXIS, sz === 1 ? 0 : Math.PI)
        _p.set(d + e * quarter, CAR_Y.floor, sz * (hw - 0.03))
        _leaf.compose(_p, _q, _s).premultiply(_m)
        leaves.setMatrixAt(k, _leaf)
        // Only the platform side opens: car-local side sz faces the platform (+Z) when sz × tau > 0.
        const open = sz * tau > 0 ? 1 : 0
        slide.setX(k, e * sz * open)
        k++
      }
    }
    leaves.instanceMatrix.needsUpdate = true
    slide.needsUpdate = true
    // Bullets: one per car side sign (platform side), one on the lead cab's front sign.
    const ss = sideSign(spec)
    for (let i = 0; i < CONSIST_CARS; i++) {
      const cx = tau * carCentreU(spec, i) + tau * ss.x
      _p.set(cx - ss.half + SIDE_BULLET_R + 0.05, (ss.y0 + ss.y1) / 2, hw + 0.006)
      _s.setScalar(SIDE_BULLET_R / BULLET_R)
      bullets.setMatrixAt(i, _m.compose(_p, _q.identity(), _s))
    }
    _s.setScalar(1)
    _q.setFromAxisAngle(Y_AXIS, tau * Math.PI / 2)
    _p.set(tau * (0.006), SIGN_Y, tau * (FRONT_SIGN_HALF - 0.17))
    bullets.setMatrixAt(CONSIST_CARS, _m.compose(_p, _q, _s))
    bullets.instanceMatrix.needsUpdate = true
  }

  useFrame(() => {
    const g0 = group.current, n0 = nose.current
    if (!g0 || !n0) return
    const id = train.id
    const geo = id ? platform.geo.get(id) : undefined
    if (!geo || (train.arrive <= 0 && train.doors <= 0)) { g0.visible = false; return }
    const st = trainStop(geo, spec)
    if (tauRef.current !== st.tau) { tauRef.current = st.tau; layout(st.tau); if (st.tau !== tauText) setTauText(st.tau) }
    // The group: on the track centre at the rail top, turned like the platform (+X along, +Z the platform).
    const w = toWorld(geo, 0, geo.railY - geo.origin[1], geo.trackZ)
    g0.position.set(w[0], w[1], w[2])
    g0.rotation.set(0, geo.def.platform.heading, 0)
    n0.position.set(trainNoseX(geo, spec, train.arrive), 0, 0)
    uniforms.uDoors.value = train.doors
    uniforms.uEmit.value = 1 + (DAY_EMIT - 1) * themeUniforms.uDay.value
    g0.visible = true
  })

  // Sign text (nose-local), one BatchedText: per car the side sign's letter + destination, and the front's.
  const tau = tauText
  const letter = sign ? routeLetter(sign.routeId) : ""
  const ink = batchHex(bulletInk(sign?.color ?? "#808183"))
  const led = batchHex(LED)
  const dest = sign?.destination ?? ""
  const ss = sideSign(spec)
  const sideY = (ss.y0 + ss.y1) / 2
  const sideText0 = -ss.half + 2 * SIDE_BULLET_R + 0.1
  const destPx = Math.min(0.095, (ss.half - 0.04 - sideText0) / Math.max(1, dest.length * 0.6))
  const frontPx = Math.min(0.11, (2 * FRONT_SIGN_HALF - 0.42) / Math.max(1, dest.length * 0.6))
  const hw = spec.widthM / 2
  const texts: { key: string; text: string; color: number; size: number; pos: [number, number, number]; rotY: number; anchorX: "center" | "left" }[] = []
  if (sign) {
    for (let i = 0; i < CONSIST_CARS; i++) {
      const cx = tau * carCentreU(spec, i) + tau * ss.x
      texts.push({ key: `l${i}`, text: letter, color: ink, size: 0.105, pos: [cx - ss.half + SIDE_BULLET_R + 0.05, sideY, hw + 0.008], rotY: 0, anchorX: "center" })
      texts.push({ key: `d${i}`, text: dest, color: led, size: destPx, pos: [cx + sideText0, sideY, hw + 0.008], rotY: 0, anchorX: "left" })
    }
    texts.push({ key: "fl", text: letter, color: ink, size: 0.13, pos: [tau * 0.008, SIGN_Y, tau * (FRONT_SIGN_HALF - 0.17)], rotY: tau * Math.PI / 2, anchorX: "center" })
    texts.push({ key: "fd", text: dest, color: led, size: frontPx, pos: [tau * 0.008, SIGN_Y, tau * (FRONT_SIGN_HALF - 0.34)], rotY: tau * Math.PI / 2, anchorX: "left" })
  }

  return (
    <group ref={group} visible={false}>
      <group ref={nose}>
        <primitive object={body} />
        <primitive object={leaves} />
        <primitive object={bullets} />
        <Suspense fallback={null}>
          <primitive object={batch}>
            {texts.map(t => (
              <Text key={t.key} font={LABEL_STYLE.fontUrl} fontSize={t.size} color={t.color}
                anchorX={t.anchorX} anchorY="middle" position={t.pos} rotation={[0, t.rotY, 0]}>
                {t.text}
              </Text>
            ))}
          </primitive>
        </Suspense>
      </group>
    </group>
  )
}

/** QA: what the train draws (draw calls while visible). */
export const TRAIN_DRAW_CALLS = 4
export { CARS }
