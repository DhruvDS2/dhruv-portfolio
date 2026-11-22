"use client"
// <Globe>: the About globe (GLOBE-RUN.md G2). One small canvas, 6 draw calls:
//   rim (1 quad) · land (1 THREE.Points) · journey (1 ribbon mesh) · stops (1 instanced mesh)
//   · labels (1 troika BatchedText = outline pass + fill pass)
//
// The camera is orthographic and fixed on +z; the globe group turns (view lat/lon) and the
// camera zoom sets the radius in CSS px. G3 (camera + interaction, controls.ts) runs inside the
// scene's frame: drag/inertia, pinch + ctrl/⌘+wheel zoom, idle spin, flights and the intro, on
// when the `controls` prop is set. The app (G4) drives it through the handle (flyToPreset,
// focusStop) and activeStop/onStopClick. Per-frame state lives in a plain store object
// (store.ts), never in React state. frameloop="demand": a frame is drawn only when something changes, or while
// the pulse / cursor trail / a label fade runs AND the canvas is on screen and the tab visible.
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import {
  Suspense, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type HTMLAttributes,
} from "react"
import * as THREE from "three"
import { CONTROLS, CURSOR, FRAME, GLOBE_COLORS, LABELS, ORDER, QUALITY, STOPS } from "./constants"
import { GlobeControls } from "./controls"
import { CursorTrail } from "./cursor"
import { latticePositions, loadGlobeBin, type GlobeBin } from "./globebin"
import {
  createRibbonGeometry, createRibbonMaterial, createStopsMesh, pulseAt, resolveJourney, type Journey,
} from "./journey"
import { decodeLandmask, loadLandmask } from "./landmask"
import { createLabelState, placeLabels } from "./labels"
import {
  createLandGeometry, createLandMaterial, createRimGeometry, createRimMaterial, setLandStops, setPointSize,
  setViewportUniforms,
} from "./materials"
import { orthoZoomFor } from "./sphere"
import { createStore, type GlobeStore } from "./store"
import { BatchedText, onSyncComplete, type TroikaText } from "./troika"
import type { GlobeHandle, GlobeProps, GlobeStop } from "./types"

const D2R = Math.PI / 180
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduce(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduce
}

// Scratch (no per-frame allocation).
const _v = new THREE.Vector3()
const _n = new THREE.Vector3()
const _toCam = new THREE.Vector3()
const _center = new THREE.Vector3()
const _buf = new THREE.Vector2()

interface SceneProps {
  store: GlobeStore
  ctl: GlobeControls
  land: Float32Array | null
  pitchRad: number          // land point spacing, radians
  journey: Journey | null
  names: readonly string[]
  nowIndex: number
  accent: string
}

function GlobeScene({ store, ctl, land, pitchRad, journey, names, nowIndex, accent }: SceneProps) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const groupRef = useRef<THREE.Group>(null)
  const n = journey ? journey.units.length / 3 : 0

  const landGeometry = useMemo(() => (land ? createLandGeometry(land) : null), [land])
  const landMaterial = useMemo(() => createLandMaterial(), [])
  const rimGeometry = useMemo(() => createRimGeometry(), [])
  const rimMaterial = useMemo(() => createRimMaterial(), [])
  const ribbonGeometry = useMemo(() => (journey ? createRibbonGeometry(journey.legs) : null), [journey])
  const ribbonMaterial = useMemo(() => createRibbonMaterial(accent), [accent])
  const stops = useMemo(() => (journey ? createStopsMesh(journey.units, nowIndex) : null), [journey, nowIndex])

  useEffect(() => () => landGeometry?.dispose(), [landGeometry])
  useEffect(() => () => ribbonGeometry?.dispose(), [ribbonGeometry])
  useEffect(() => () => ribbonMaterial.dispose(), [ribbonMaterial])
  useEffect(() => () => stops?.dispose(), [stops])
  useEffect(() => () => {
    landMaterial.dispose()
    rimGeometry.dispose()
    rimMaterial.dispose()
  }, [landMaterial, rimGeometry, rimMaterial])

  useEffect(() => {
    if (journey) setLandStops(landMaterial, journey.units)
    store.journey = journey
    store.stopCount = n
    store.sx = new Float32Array(n)
    store.sy = new Float32Array(n)
    store.dotAlpha = new Float32Array(n)
    invalidate()
  }, [journey, landMaterial, n, store, invalidate])

  // Labels: one BatchedText, two members per stop (number, name).
  const { batch, baseMaterial } = useMemo(() => {
    const baseMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
    const batch = new BatchedText()
    batch.material = baseMaterial
    batch.frustumCulled = false
    batch.renderOrder = ORDER.labels
    return { batch, baseMaterial }
  }, [])
  useEffect(() => () => { batch.dispose(); baseMaterial.dispose() }, [batch, baseMaterial])
  // The batch repacks its glyphs asynchronously after its members sync; with frameloop="demand"
  // nothing else would draw the next frame (labels would stay hidden under reduced motion).
  useEffect(() => onSyncComplete(batch, () => invalidate()), [batch, invalidate])
  const members = useRef<(TroikaText | null)[]>([])
  const labelState = useMemo(() => createLabelState(n), [n])
  const frame = useMemo(() => ({
    facing: new Float32Array(n),
    reached: new Float32Array(n),
  }), [n])

  // Cursor: trail for the land lift, hover + click on stops. Listeners on the canvas element;
  // the controls (G3) add drag/zoom on the same element (a click is a press that moved < 5 px).
  const trail = useMemo(() => new CursorTrail(), [])
  useEffect(() => {
    const el = gl.domElement
    store.canvas = el
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
    const hitP = new THREE.Vector3()
    let down: { x: number; y: number } | null = null

    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }
    }
    const nearest = (x: number, y: number) => {
      let best = -1
      let bestD: number = STOPS.hitPx
      for (let i = 0; i < store.stopCount; i++) {
        if ((store.dotAlpha[i] ?? 0) < 0.5) continue
        const d = Math.hypot((store.sx[i] ?? 0) - x, (store.sy[i] ?? 0) - y)
        if (d < bestD) { bestD = d; best = i }
      }
      return best
    }
    const setHover = (i: number) => {
      if (i === store.hover) return
      store.hover = i
      if (!store.dragging) el.style.cursor = i >= 0 ? "pointer" : store.idleCursor
      store.onStopHover?.(i >= 0 ? i : null)
    }
    const onMove = (e: PointerEvent) => {
      const p = local(e)
      const now = performance.now()
      const g = groupRef.current
      if (!store.reducedMotion && g) {
        ndc.set((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        sphere.center.setFromMatrixPosition(g.matrixWorld)
        if (ray.ray.intersectSphere(sphere, hitP)) {
          g.worldToLocal(hitP).normalize()
          trail.move(hitP.x, hitP.y, hitP.z, now)
        } else trail.leave(now)
      }
      setHover(nearest(p.x, p.y))
      invalidate()
    }
    const onLeave = () => {
      trail.leave(performance.now())
      setHover(-1)
      down = null
      invalidate()
    }
    const onDown = (e: PointerEvent) => {
      const p = local(e)
      down = { x: p.x, y: p.y }
    }
    const onUp = (e: PointerEvent) => {
      const p = local(e)
      if (down && Math.hypot(p.x - down.x, p.y - down.y) < 5) {
        const i = nearest(p.x, p.y)
        if (i >= 0) store.onStopClick?.(i)
      }
      down = null
    }
    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerleave", onLeave)
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    return () => {
      el.removeEventListener("pointermove", onMove)
      el.removeEventListener("pointerleave", onLeave)
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
      store.canvas = null
    }
  }, [gl, camera, store, trail, invalidate])
  useEffect(() => ctl.attach(gl.domElement), [ctl, gl])

  useFrame((state, delta) => {
    const g = groupRef.current
    if (!g) return
    const cam = state.camera
    const { width, height } = state.size
    const dpr = state.viewport.dpr
    const now = performance.now()
    store.width = width
    store.height = height
    store.baseRadiusPx = orthoZoomFor(width, height, 1, store.framing.radius)
    const moving = ctl.update(delta) // G3: flights, inertia, zoom easing, idle spin, intro
    const v = store.view

    // View: zoom = sphere radius in CSS px; the camera moves up to push the globe down (crop).
    const zoom = orthoZoomFor(width, height, v.zoom, store.framing.radius)
    const camY = (store.framing.offsetY * height) / zoom
    if (cam instanceof THREE.OrthographicCamera && cam.zoom !== zoom) {
      cam.zoom = zoom
      cam.updateProjectionMatrix()
    }
    cam.position.set(0, camY, 10)
    cam.updateMatrixWorld()
    g.rotation.set(v.lat * D2R, -v.lon * D2R, 0)
    g.updateMatrixWorld()

    // Uniforms that follow the canvas.
    gl.getDrawingBufferSize(_buf)
    setViewportUniforms(landMaterial, _buf.x, _buf.y, dpr)
    setPointSize(landMaterial, zoom, pitchRad)
    rimMaterial.uniforms.uDpr!.value = dpr
    const ru = ribbonMaterial.uniforms
    ;(ru.uViewport!.value as THREE.Vector2).set(width, height)
    _center.setFromMatrixPosition(g.matrixWorld).applyMatrix4(cam.matrixWorldInverse)
    ;(ru.uCenter!.value as THREE.Vector3).copy(_center)
    ru.uOrtho!.value = cam instanceof THREE.OrthographicCamera ? 1 : 0
    const legs = Math.max(0, n - 1)
    const progress = clamp(store.drawProgress, 0, legs)
    ru.uProgress!.value = progress >= legs ? 1e9 : progress
    const active = store.activeStop >= 0 && store.activeStop < n ? store.activeStop : Math.max(0, n - 1)
    ru.uActive!.value = store.sweep >= 0 ? clamp(store.sweep, 0, Math.max(0, n - 1)) : active

    // Stops: screen positions, facing, draw progress → dot alpha.
    _toCam.set(0, 0, 1).applyQuaternion(cam.quaternion)
    let nowAlpha = 0
    if (journey && stops && store.sx.length === n) {
      const alpha = stops.alpha.array as Float32Array
      for (let i = 0; i < n; i++) {
        _v.fromArray(journey.units, i * 3).applyMatrix4(g.matrixWorld)
        _n.copy(_v).sub(_center.setFromMatrixPosition(g.matrixWorld)).normalize()
        const facing = cam instanceof THREE.OrthographicCamera
          ? _n.dot(_toCam)
          : _n.dot(_center.copy(cam.position).sub(_v).normalize())
        _v.project(cam)
        store.sx[i] = (_v.x * 0.5 + 0.5) * width
        store.sy[i] = (0.5 - _v.y * 0.5) * height
        const reached = smooth(i - 0.05, i, progress)
        const a = smooth(0, 0.15, facing) * reached
        store.dotAlpha[i] = a
        frame.facing[i] = facing
        frame.reached[i] = reached
        alpha[i] = a
        if (i === nowIndex) nowAlpha = a
      }
      if (stops.nowRing >= 0) alpha[stops.nowRing] = nowAlpha
      if (stops.pulse >= 0) alpha[stops.pulse] = store.reducedMotion ? 0 : nowAlpha
      stops.alpha.needsUpdate = true
      const su = stops.material.uniforms
      ;(su.uViewport!.value as THREE.Vector2).copy(_buf)
      su.uDpr!.value = dpr
      su.uActive!.value = active
      if (!store.reducedMotion) {
        const p = pulseAt(now / 1000)
        su.uPulseR!.value = p.radius
        su.uPulseAlpha!.value = p.alpha
      } else su.uPulseAlpha!.value = 0
    }

    // Cursor lift (nothing under reduced motion).
    const cursorU = landMaterial.uniforms.uCursor!.value as THREE.Vector4[]
    let lifting = false
    if (store.reducedMotion) {
      trail.clear()
      for (let i = 0; i < CURSOR.samples; i++) cursorU[i]!.set(0, 0, 1, 0)
    } else lifting = trail.write(cursorU, now)

    // Labels.
    let fading = false
    if (n > 0 && labelState.vis.length === n) {
      fading = placeLabels({
        n, active, now: nowIndex, width, height, zoom, camX: 0, camY,
        sx: store.sx, sy: store.sy, facing: frame.facing, reached: frame.reached,
        names, members: members.current,
        step: store.reducedMotion ? 1 : Math.min(1, delta / LABELS.fadeS),
      }, labelState)
    }

    const pulsing = nowIndex >= 0 && !store.reducedMotion && nowAlpha > 0
    if (store.visible && (pulsing || lifting || fading || moving)) invalidate()
  })

  return (
    <>
      <mesh geometry={rimGeometry} material={rimMaterial} renderOrder={ORDER.rim} frustumCulled={false} />
      <group ref={groupRef}>
        {landGeometry && (
          <points geometry={landGeometry} material={landMaterial} renderOrder={ORDER.land} frustumCulled={false} />
        )}
        {ribbonGeometry && (
          <mesh geometry={ribbonGeometry} material={ribbonMaterial} renderOrder={ORDER.ribbon} frustumCulled={false} />
        )}
        {stops && <primitive object={stops.mesh} />}
      </group>
      <Suspense fallback={null}>
        <primitive object={batch}>
          {names.flatMap((name, i) => [
            <Text
              key={`n${i}`}
              ref={(m: unknown) => setMember(members.current, i * 2, m)}
              font={LABELS.fontUrl}
              fontSize={LABELS.fontPx}
              outlineWidth={LABELS.outlinePx}
              outlineBlur={0}
              anchorX="left"
              anchorY="bottom-baseline"
            >
              {String(i + 1).padStart(2, "0")}
            </Text>,
            <Text
              key={`c${i}`}
              ref={(m: unknown) => setMember(members.current, i * 2 + 1, m)}
              font={LABELS.fontUrl}
              fontSize={LABELS.fontPx}
              outlineWidth={LABELS.outlinePx}
              outlineBlur={0}
              anchorX="left"
              anchorY="bottom-baseline"
            >
              {name}
            </Text>,
          ])}
        </primitive>
      </Suspense>
    </>
  )
}

function setMember(list: (TroikaText | null)[], i: number, m: unknown) {
  const t = (m ?? null) as TroikaText | null
  if (t && list[i] !== t) t.fillOpacity = t.outlineOpacity = 0 // hidden until placed
  list[i] = t
}

const stopsKey = (stops: readonly GlobeStop[]) => stops.map((s) => `${s.id}:${s.lat}:${s.lon}`).join("|")

/**
 * The dotted globe with the ten-city line. Mount it with next/dynamic({ ssr: false }); the
 * numbered city list on the page is the real (HTML) content, so the canvas is decorative
 * unless the app passes an ariaLabel.
 */
export function Globe({
  stops, data = "/data/globe.bin", fallback = "/data/landmask.json", view, framing, activeStop, drawProgress,
  onStopClick, onStopHover, quality = "auto", reducedMotion, accent = GLOBE_COLORS.accent,
  className, style, ariaLabel, controls, intro = false, onInteract, ref,
}: GlobeProps) {
  const storeRef = useRef<GlobeStore | null>(null)
  if (!storeRef.current) storeRef.current = createStore()
  const store = storeRef.current
  const ctlRef = useRef<GlobeControls | null>(null)
  if (!ctlRef.current) ctlRef.current = new GlobeControls(store)
  const ctl = ctlRef.current
  const containerRef = useRef<HTMLDivElement>(null)
  const prefersReduced = usePrefersReducedMotion()

  // globe.bin (undefined = loading, null = failed) and the 1.25° fallback grid when needed.
  const [bin, setBin] = useState<GlobeBin | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    loadGlobeBin(data).then((b) => { if (alive) setBin(b) })
    return () => { alive = false }
  }, [data])
  const [mask, setMask] = useState<Float32Array | null>(null)
  const needMask = quality === "low" || bin === null
  useEffect(() => {
    if (!needMask) return
    let alive = true
    loadLandmask(fallback).then((m) => { if (alive && m) setMask(decodeLandmask(m).positions) })
    return () => { alive = false }
  }, [needMask, fallback])

  // Narrow canvases use the 25k lattice (re-renders only when crossing the threshold).
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < QUALITY.mobileMaxCssPx))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const lattice = bin
    ? (quality === "mobile" || (quality === "auto" && narrow)) && bin.landMobile ? bin.landMobile : bin.land
    : null
  const land = useMemo(
    () => (quality === "low" ? mask : lattice ? latticePositions(lattice) : mask),
    [quality, mask, lattice],
  )
  // Point spacing (radians): the lattice's √(4π/n); the 1.25° grid's cell size.
  const pitchRad = quality !== "low" && lattice ? Math.sqrt((4 * Math.PI) / lattice.n) : 1.25 * D2R

  const key = stopsKey(stops)
  const stopsRef = useRef(stops)
  stopsRef.current = stops
  const journey = useMemo(
    () => (bin === undefined ? null : resolveJourney(stopsRef.current, bin)),
    [key, bin], // keyed on the stops' content, not the array's identity
  )
  useEffect(() => {
    if (journey && !journey.fromBin && process.env.NODE_ENV !== "production") {
      console.warn("[@dhruv/globe] globe.bin doesn't match these stops; legs built at runtime. Run `node scripts/data/globe.mjs`.")
    }
  }, [journey])
  const namesKey = stops.map((s) => s.name).join("\n")
  const names = useMemo(() => namesKey.split("\n"), [namesKey])
  const nowIndex = stops.findIndex((s) => s.now)
  useLayoutEffect(() => {
    const list = stopsRef.current
    store.stopLat = Float32Array.from(list, (s) => s.lat)
    store.stopLon = Float32Array.from(list, (s) => s.lon)
    store.nowIndex = nowIndex
  }, [store, key, nowIndex])

  // Props → store (then one frame).
  useLayoutEffect(() => {
    store.reducedMotion = reducedMotion ?? prefersReduced
    store.onStopClick = onStopClick ? (i) => { const s = stopsRef.current[i]; if (s) onStopClick(i, s) } : undefined
    store.onStopHover = onStopHover
    ctl.onInteract = onInteract
    store.invalidate()
  })
  // Controls (G3). The options object is compared by value so an inline literal is fine.
  const controlsKey = JSON.stringify(controls ?? false)
  useLayoutEffect(() => {
    ctl.configure(JSON.parse(controlsKey) as GlobeProps["controls"])
    store.invalidate()
  }, [ctl, store, controlsKey])
  useLayoutEffect(() => {
    if (view) store.view = { lat: view.lat, lon: view.lon, zoom: view.zoom ?? 1 }
    store.invalidate()
  }, [store, view?.lat, view?.lon, view?.zoom])
  useLayoutEffect(() => {
    store.framing = { radius: framing?.radius ?? FRAME.radiusFrac, offsetY: framing?.offsetY ?? 0 }
    store.invalidate()
  }, [store, framing?.radius, framing?.offsetY])
  // Separate on purpose: a new activeStop must not reset a drawProgress the handle is animating.
  // A stop flight (focusStop) sweeps the lit line itself; a bare prop change cuts to it.
  useLayoutEffect(() => {
    store.activeStop = activeStop ?? (nowIndex >= 0 ? nowIndex : stops.length - 1)
    if (!ctl.flying) store.sweep = store.activeStop
    store.invalidate()
  }, [store, ctl, activeStop, nowIndex, stops.length])
  useLayoutEffect(() => {
    store.drawProgress = drawProgress ?? 1e9
    store.invalidate()
  }, [store, drawProgress])
  // The intro is armed once (after drawProgress, which it overrides) and plays when ≥ 35% of the
  // canvas is in view; under reduced motion it only sets the end state.
  const controlsOn = !!controls
  useLayoutEffect(() => {
    if (intro && controlsOn) {
      ctl.armIntro()
      store.invalidate()
    }
  }, [ctl, store, intro, controlsOn])
  useEffect(() => {
    const el = containerRef.current
    if (!el || !intro) return
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1]
      if (!e) return
      ctl.introVisible = e.intersectionRatio >= CONTROLS.introVisible
      if (ctl.introVisible) store.invalidate()
    }, { threshold: [0, CONTROLS.introVisible, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [ctl, store, intro])

  // Pause off-screen (160 px early, like Cloudflare) and in hidden tabs.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const v = store.onScreen && document.visibilityState === "visible"
      if (v !== store.visible) {
        store.visible = v
        if (v) store.invalidate()
      }
    }
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1]
      if (e) store.onScreen = e.isIntersecting
      update()
    }, { rootMargin: "160px" })
    io.observe(el)
    document.addEventListener("visibilitychange", update)
    return () => {
      io.disconnect()
      document.removeEventListener("visibilitychange", update)
    }
  }, [store])

  useImperativeHandle(ref, (): GlobeHandle => ({
    setView(v) {
      store.view = {
        lat: v.lat ?? store.view.lat,
        lon: v.lon ?? store.view.lon,
        zoom: v.zoom ?? store.view.zoom,
      }
      store.invalidate()
    },
    getView: () => ({ ...store.view }),
    setFraming(f) {
      store.framing = { radius: f.radius ?? store.framing.radius, offsetY: f.offsetY ?? store.framing.offsetY }
      store.invalidate()
    },
    setDrawProgress(p) {
      store.drawProgress = p
      store.invalidate()
    },
    setActiveStop(i) {
      store.activeStop = i
      store.invalidate()
    },
    getStopScreen(i) {
      if (i < 0 || i >= store.stopCount) return null
      return { x: store.sx[i] ?? 0, y: store.sy[i] ?? 0, visible: (store.dotAlpha[i] ?? 0) > 0.5 }
    },
    getCanvas: () => store.canvas,
    invalidate: () => store.invalidate(),
    flyTo: (v, o) => ctl.flyTo(v, o?.duration),
    flyToPreset: (name, o) => ctl.flyToPreset(name, o?.duration),
    focusStop: (i, o) => ctl.focusStop(i, o?.duration, o?.zoom),
    playIntro: () => ctl.playIntro(),
    stopAutoRotate: () => ctl.stopAutoRotate(),
  }), [store, ctl])

  const a11y: HTMLAttributes<HTMLDivElement> = ariaLabel
    ? { role: "img", "aria-label": ariaLabel }
    : { "aria-hidden": true }

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: "relative", width: "100%", height: "100%", ...style }}
      data-globe-ready={land && journey ? "" : undefined}
      {...a11y}
    >
      <Canvas
        orthographic
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        camera={{ position: [0, 0, 10], near: 0.1, far: 100 }}
        onCreated={(s) => { store.invalidate = s.invalidate }}
        style={{ width: "100%", height: "100%" }}
      >
        <GlobeScene store={store} ctl={ctl} land={land} pitchRad={pitchRad} journey={journey} names={names} nowIndex={nowIndex} accent={accent} />
      </Canvas>
    </div>
  )
}
