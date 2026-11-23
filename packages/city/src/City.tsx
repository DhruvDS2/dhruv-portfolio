"use client"
import { Canvas, events as createPointerEvents, useFrame, useThree, type EventManager, type RootState } from "@react-three/fiber"
import type { UseBoundStore, StoreApi } from "zustand"
import { Suspense, lazy, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react"
import type * as THREE from "three"
import type { BoroughData, CityProps, CityBounds, ProjectStation, SectionDef, SubwayData } from "./types"
import type { CityData } from "./loaders"
import { CameraRig } from "./scene/CameraRig"
import { project } from "./projection"
import { GridPlane, type PlaneRect } from "./scene/GridPlane"
import { SubwayLines } from "./scene/SubwayLines"
import { Trains } from "./scene/Trains"
import { CityBuildings } from "./scene/Buildings"
import { StreetLights } from "./scene/StreetLights"
import { CarLights } from "./scene/CarLights"
import { StreetGlow } from "./scene/StreetGlow"
import { Water } from "./scene/Water"
import { Parks } from "./scene/Parks"
import { SceneFog } from "./scene/shaders/fog"
import { AdaptiveResolution } from "./scene/AdaptiveResolution"
import { LandmarkModels } from "./scene/landmarks/LandmarkModels"
import { Boroughs } from "./scene/Boroughs"
import { Haze } from "./scene/Haze"
import { NightBloom } from "./scene/NightBloom"
import { NightSky } from "./scene/NightSky"
import { SectionSlabs } from "./scene/SectionSlabs"
import { Zones } from "./zones"
import { ProjectLine } from "./projectLine"
import { LandmarkLabels } from "./scene/LandmarkLabels"
import { CAMERA, COLORS, CORE_BOUNDS_LATLON, LAYERS, THEME, TRAVEL, UNITS_PER_METRE, VERTICAL } from "./constants"
import { useDevParams } from "./hooks/useDevParams"
import { useCityData } from "./hooks/useCityData"
import { whenIdle } from "./scene/landmarks/state"
import { useOnScreen } from "./hooks/useOnScreen"
import { PerfOverlay, PerfProbe } from "./controls/Perf"
import type { TuneValues } from "./controls/TunePanel"
import { loadTravel, type TravelIndex } from "./travel/data"
import { CityRenderer, RouteDraw, TripDriver, TripLines, createTripState } from "./travel/TripLayer"
import { createCityApi } from "./travel/cityApi"
import { DIVE_REGION_FPS, createDiveState, regionMode, type DiveState, type RegionMode } from "./travel/dive"
import { palette, setTheme } from "./theme"
import { createPlatformState, setPlatformData, stubPlatforms } from "./travel/platform"
import { loadPlatforms } from "./platform/runtime"
import { DoorwayPlatform } from "./travel/Doorway"
import { PlatformWarmup } from "./travel/Warmup"
import { Train, createTrainState } from "./train"
import { DayLights, OrthoGround } from "./scene/day" // lane R2: the day look (sun, sky, shadows, orthoimagery)
import { Platforms } from "./platform/Platforms"

// The Leva panel (and leva itself) is a separate chunk, only in development and only
// rendered with ?tune. `process.env.NODE_ENV` is inlined at build time, so the
// production bundle has no reference to it.
const TunePanel = process.env.NODE_ENV !== "production" ? lazy(() => import("./controls/TunePanel")) : null

// Plane-edge alphas: COLORS.planeEdgeL1/L2 (preview.html; DESIGN.md --layer-line).
const PLANE_EDGE_L1 = COLORS.planeEdgeL1
const PLANE_EDGE_L2 = COLORS.planeEdgeL2
const PLANE_PAD = 0.075   // each side → planes are the land bounds + 15% (CITY-BUILD A3)
const GRID_STEP = 250     // scene units (metres) between grid lines; ~25px at the desktop core fit

// Axis-aligned bounds of the LAND: every ring of every borough in boroughs.json, so all
// five boroughs (Staten Island included, lane SI) sit on the planes and under their land
// tint. Sizing from the land instead of the buildings (part 5) means sparse scenery
// towers never move a plane edge: each edge is NYC's own land (2026-11-22 rings: W and S
// Staten Island's Tottenville tip, E the Queens–Nassau line, N the Bronx–Westchester line),
// never a building. null until boroughs.json loads (or if it fails).
function landRect(boroughs: BoroughData | null): PlaneRect | null {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const b of boroughs?.boroughs ?? []) for (const ring of b.rings) for (const [x, z] of ring) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return minX <= maxX && minZ <= maxZ ? { minX, maxX, minZ, maxZ } : null
}

// Bounds of the whole map for the zoom-out floor: the land's XZ rectangle when it's known
// (else the buildings' footprint), and the tallest roof (× verticalScale × units/metre)
// for the height. Nothing is hardcoded.
function computeBounds(city: CityData | null, layerGap: number, vs: number, land: PlaneRect | null = null): CityBounds | null {
  if (!city) return null
  if (city.meta) { // CTY3: the same min/max, precomputed from the records by build-city.mjs (part 6)
    const b = city.meta.bounds, maxY = layerGap + b.maxHM * vs * UNITS_PER_METRE
    return land ? { ...land, maxY } : { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxY }
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0
  const { count, stride, data } = city
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const cx = data[o], cz = data[o + 1]
    const halfW = data[o + 2] * 0.5, halfD = data[o + 3] * 0.5, h = data[o + 5]
    if (cx - halfW < minX) minX = cx - halfW
    if (cx + halfW > maxX) maxX = cx + halfW
    if (cz - halfD < minZ) minZ = cz - halfD
    if (cz + halfD > maxZ) maxZ = cz + halfD
    if (h > maxH) maxH = h
  }
  const maxY = layerGap + maxH * vs * UNITS_PER_METRE
  return land ? { ...land, maxY } : { minX, maxX, minZ, maxZ, maxY }
}

// The default "tight core" frame (CORE_BOUNDS_LATLON: 59th St → FiDi + Downtown Brooklyn),
// projected with the shared projection.
function coreRect(): PlaneRect {
  const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
  const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
  return { minX: Math.min(xW, xE), maxX: Math.max(xW, xE), minZ: Math.min(zN, zS), maxZ: Math.max(zN, zS) }
}
const CORE = coreRect()

// Planes: the land (landRect; the buildings' footprint only if boroughs.json is missing)
// plus every section anchor (so the Say hi slab at Flushing sits on the plane), padded to
// +15%. Falls back to the core before data loads.
function planeRect(bounds: PlaneRect | null, sections: SectionDef[] | undefined): PlaneRect {
  let { minX, maxX, minZ, maxZ } = bounds ?? CORE
  for (const s of sections ?? []) {
    const [x, z] = project(s.lon, s.lat)
    minX = Math.min(minX, x); maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z)
  }
  const px = (maxX - minX) * PLANE_PAD, pz = (maxZ - minZ) * PLANE_PAD
  return { minX: minX - px, maxX: maxX + px, minZ: minZ - pz, maxZ: maxZ + pz }
}

// What the default view must show: the core rectangle on BOTH layers (so the layer
// gap is part of the fit), plus the real tops of the buildings standing inside the
// core (Billionaires' Row sits on its north edge, so the supertalls are never cropped
// under the nav). Towers elsewhere don't inflate the fit.
function corePoints(city: CityData | null, layerGap: number, vs: number): Float32Array {
  const pts: number[] = []
  for (const x of [CORE.minX, CORE.maxX]) for (const z of [CORE.minZ, CORE.maxZ]) pts.push(x, 0, z, x, layerGap, z)
  if (city) {
    const { count, stride, data } = city
    for (let i = 0; i < count; i++) {
      const o = i * stride
      const cx = data[o], cz = data[o + 1], h = data[o + 5]
      if (cx < CORE.minX || cx > CORE.maxX || cz < CORE.minZ || cz > CORE.maxZ) continue
      pts.push(cx, layerGap + h * vs * UNITS_PER_METRE, cz)
    }
  }
  return new Float32Array(pts)
}

function boxPoints(b: CityBounds): Float32Array {
  const pts: number[] = []
  for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) pts.push(x, 0, z, x, b.maxY, z)
  return new Float32Array(pts)
}

// ?perf only: lifecycle trace for the harness/debugging (progress samples, ready time).
declare global {
  interface Window { __cityLifecycle?: { progress: number[]; readyAt: number | null } }
}
function lifecycleLog() {
  return (window.__cityLifecycle ??= { progress: [], readyAt: null })
}

// Build order (PERF-RUN item 3, part 6). Stage 0 is everything that draws the map's ground: the
// planes, land, subway ribbons and entrances (plus the slabs and zones). Stage 1 mounts the
// buildings, whose GPU rise then reveals them outward from Times Square (aDelay = distance), so
// they stream in by distance with no per-building JS. Stage 2 mounts the iconic models, the
// project line and the landmark labels. Each stage waits for an idle moment after the previous
// one committed, so no single commit holds the main thread (trains, the models' geometry and
// the label text defer themselves further). Every stage mounts inside the same L1 / L2 groups.
const LAST_STAGE = 2
function useBuildStage(ready: boolean): number {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    if (!ready || stage >= LAST_STAGE) return
    return whenIdle(() => setStage(s => s + 1), 300)
  }, [ready, stage])
  return stage
}

// Fires onReady after the first frame that rendered with all data settled.
function ReadyProbe({ ready, onReady }: { ready: boolean; onReady: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (!ready) { frames.current = 0; return }
    if (frames.current > 1) return
    frames.current++
    // frame 1: the data's meshes are committed and about to render; frame 2: it has rendered.
    if (frames.current === 2) onReady()
  })
  return null
}

// Station dive (lane S1): while a page's header band is the render region (CityApi.setRenderRegion),
// the loop runs on demand at DIVE_REGION_FPS, and stops while the band is scrolled off-screen.
function useRegionMode(dive: DiveState): RegionMode {
  const [mode, setMode] = useState<RegionMode>("off")
  useEffect(() => {
    const update = () => setMode(regionMode(dive, window.innerWidth, window.innerHeight, window.scrollY))
    dive.onRegion = update
    update()
    return () => { if (dive.onRegion === update) dive.onRegion = null }
  }, [dive])
  const regionOn = mode !== "off"
  useEffect(() => {
    if (!regionOn) return
    const update = () => setMode(regionMode(dive, window.innerWidth, window.innerHeight, window.scrollY))
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update) }
  }, [dive, regionOn])
  return mode
}

// The 30 fps clock for frameloop "demand": one invalidate() per 1/fps (rAF-aligned; 4 ms jitter slack,
// so 60 Hz renders every 2nd frame and 120 Hz every 4th).
function RegionClock({ fps }: { fps: number }) {
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => {
    let raf = 0, last = -Infinity
    const step = 1000 / fps
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (now - last < step - 4) return
      last = now
      invalidate()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [invalidate, fps])
  return null
}

// travel.json (lane T2) sits next to subway.json; CityProps.data has no `travel` key yet
// (docs/handoffs/t2-to-i.md #2).
const travelUrlFor = (subwayUrl: string) => subwayUrl.replace(/[^/]*$/, "travel.json")

export function City({
  ref,
  data,
  sections,
  focus,          // keyboard zone focus (ZoneKeys → CityHero), mirrored by the zone layer (e-to-i #1)
  onFocus,
  onSectionOpen,
  projects,
  onProjectOpen,
  layerGap = LAYERS.gapDefault,
  verticalScale = VERTICAL.scaleDefault,
  reducedMotion = false,
  paused: pausedProp,
  onReady,
  onProgress,
  theme = "dark", // C5: the app's <html data-theme> → theme.ts (themeUniforms.uDay, palette, onTheme)
}: CityProps) {
  useLayoutEffect(() => { setTheme(theme) }, [theme])
  const dev = useDevParams()
  const [tune, setTune] = useState<TuneValues | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  // `paused` from the page wins; without it, City pauses itself when scrolled off-screen.
  const onScreen = useOnScreen(wrapRef, pausedProp === undefined)
  const paused = pausedProp ?? !onScreen

  const progress = useCallback((p: number) => {
    if (dev.perf) lifecycleLog().progress.push(Math.round(p * 1000) / 1000)
    onProgress?.(p)
  }, [dev.perf, onProgress])
  const { city: cityData, subway: subwayData, boroughs: boroughData, settled } = useCityData(data, progress)
  const stage = useBuildStage(settled)

  // ── The trip (T2's data, C4's layer split) + the CityApi ref ─────────────
  // travel.json loads once the map's own data has settled (it never competes with city.bin).
  const travelRef = useRef<TravelIndex | null>(null)
  const travelUrl = data.travel ?? travelUrlFor(data.subway)
  useEffect(() => {
    if (!settled) return
    let live = true
    loadTravel(travelUrl).then(t => { if (live) travelRef.current = t })
    return () => { live = false }
  }, [settled, travelUrl])
  const subwayRef = useRef<SubwayData | null>(null)
  const projectsRef = useRef<readonly ProjectStation[] | undefined>(projects)
  useEffect(() => { subwayRef.current = subwayData; projectsRef.current = projects })
  const trip = useMemo(() => createTripState(), [])
  // Station dive (lane S1): setDivePose / frameBand / setRenderRegion / getLabelRect state.
  const dive = useMemo(() => createDiveState({ subway: subwayRef, travel: travelRef, projects: projectsRef }), [])
  const region = useRegionMode(dive)
  // Map ↔ platform + the train (lane R4): platforms.json (lane R3) once the map has settled; until it is in (or
  // if it is missing) stand-ins from travel.json's stations.
  const platform = useMemo(() => createPlatformState(), [])
  const train = useMemo(() => createTrainState(), [])
  useEffect(() => {
    if (!settled) return
    let live = true
    loadPlatforms(data.subway.replace(/[^/]*$/, "platforms.json")).then(p => {
      if (!live) return
      if (p) setPlatformData(platform, p, "file")
      else loadTravel(travelUrl).then(t => { if (live && t) setPlatformData(platform, stubPlatforms(t.data), "stub") })
    })
    return () => { live = false }
  }, [settled, platform, travelUrl, data.subway])
  useImperativeHandle(ref, () => createCityApi({ trip, dive, travel: travelRef, subway: subwayRef, projects: projectsRef, platform, train }), [trip, dive, platform, train])
  const l1Ref = useRef<THREE.Group>(null)
  const l2Ref = useRef<THREE.Group>(null)
  const streetLayers = useMemo(() => [l1Ref, l2Ref] as const, [])
  // Pointer rays go through the camera that draws the frame (decision 77: the perspective map / platform
  // camera), not r3f's orthographic parameter camera.
  const pointerEvents = useCallback((store: UseBoundStore<StoreApi<RootState>>): EventManager<HTMLElement> => {
    const e = createPointerEvents(store)
    return {
      ...e,
      compute(event, state) {
        state.pointer.set((event.offsetX / state.size.width) * 2 - 1, -(event.offsetY / state.size.height) * 2 + 1)
        state.raycaster.setFromCamera(state.pointer, platform.active ? platform.camera : state.camera)
      },
    }
  }, [platform])

  // Precedence: live ?tune panel > URL (?gap, ?vs) > props > defaults.
  // City final run (decisions 3 + 4, lane C4): the street layer RESTS on the subway slab (rest gap 0:
  // every street-level position below is y = 0) and lifts TRAVEL.liftFrac × the layer gap only during
  // a trip's split (TripDriver moves its group). `gap` keeps its meaning, the earlier layer gap.
  const gap = tune?.layerGap ?? dev.gap ?? layerGap
  const restGap = 0
  const lift = TRAVEL.liftFrac * gap
  const vs = tune?.verticalScale ?? dev.vs ?? verticalScale
  const startView = useMemo(() => {
    if (!dev.cam) return null
    const [x, z] = project(dev.cam.lon, dev.cam.lat)
    return { x, y: restGap + dev.cam.heightM * vs * UNITS_PER_METRE, z, zoom: dev.cam.zoom }
  }, [dev.cam, vs])
  const pitchDeg = tune?.pitchDeg ?? CAMERA.pitchDeg
  const yawDeg = tune?.yawDeg ?? CAMERA.yawDeg
  // Light theme (C5, provisional until C4 themes the slabs): the planes are the day water, the grid ink.
  const day = theme === "light"
  // Lane R2: the orthoimagery ground mounts the first time the day look is shown (then stays, hidden by night).
  const [dayUsed, setDayUsed] = useState(day)
  useEffect(() => { if (day) setDayUsed(true) }, [day])
  // Lane R2 (day = "Google Earth morning"): by day the planes draw nothing (no fill, grid or slab edge), so
  // where the orthoimagery fades out the ground melts into the sky / haze instead of a gridded slab.
  const look = {
    planeColor: tune?.planeColor ?? (day ? THEME.light.haze : COLORS.planeFill),
    planeOpacity: tune?.planeOpacity ?? (day ? 0 : COLORS.planeFillOpacity),
    gridColor: tune?.gridColor ?? (day ? THEME.light.ink : "#ffffff"),
    gridL1: tune?.gridL1 ?? (day ? 0 : COLORS.gridL1),
    gridL2: tune?.gridL2 ?? (day ? 0 : COLORS.gridL2),
    boroughLineL1: tune?.boroughLineL1 ?? COLORS.boroughLineL1,
    boroughLine: tune?.boroughLine ?? COLORS.boroughLine,
  }

  const land = useMemo(() => landRect(boroughData), [boroughData])
  const bounds = useMemo(() => computeBounds(cityData, restGap, vs, land), [cityData, vs, land])
  const footprint = useMemo(() => land ?? computeBounds(cityData, 0, 0), [land, cityData])
  const plane = useMemo(() => planeRect(footprint, sections), [footprint, sections])
  const fitPoints = useMemo(() => corePoints(cityData, restGap, vs), [cityData, vs])
  const islandPoints = useMemo(() => (bounds ? boxPoints(bounds) : null), [bounds])
  const pivot = useMemo<[number, number, number]>(
    () => [(CORE.minX + CORE.maxX) / 2, restGap / 2, (CORE.minZ + CORE.maxZ) / 2], [])

  // Lifecycle: onReady once per data set, after the first rendered frame with everything.
  const readyFired = useRef(false)
  const onReadyRef = useRef(onReady)
  useEffect(() => { onReadyRef.current = onReady })
  useEffect(() => { if (!settled) readyFired.current = false }, [settled])
  const fireReady = useCallback(() => {
    if (readyFired.current) return
    readyFired.current = true
    if (dev.perf) lifecycleLog().readyAt = Math.round(performance.now())
    onReadyRef.current?.()
  }, [dev.perf])
  // Paused (off-screen) at load: no frame will render, so don't hold the loader hostage.
  useEffect(() => { if (settled && paused) fireReady() }, [settled, paused, fireReady])

  const perfRef = useRef<HTMLDivElement>(null)
  const tuneInitial: TuneValues = { verticalScale: vs, layerGap: gap, pitchDeg, yawDeg, ...look }

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%", height: "100%" }}>
      <Canvas
        orthographic
        events={pointerEvents}
        frameloop={paused || region === "hidden" ? "never" : region === "on" ? "demand" : "always"}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false }}
        style={{ background: palette(theme).bg, width: "100%", height: "100%" }}
      >
        {/* Clear to the page background (r3f's default clear is pure black); follows the theme (C5). By day
            lane R2's DayLights draws the sky gradient instead. */}
        {!day && <color attach="background" args={[palette(theme).bg]} />}
        <Suspense fallback={null}>
          {!day && <>
            <ambientLight intensity={0.5} />
            <directionalLight position={[300, 500, 300]} intensity={0.9} />
            <directionalLight position={[0, -200, 0]} intensity={0.15} color={COLORS.top} />
          </>}
          {/* Lane R2: the morning sun (fitted soft shadows), the sky fill and the sky gradient, by day only. */}
          <DayLights maxHeightM={cityData?.meta?.bounds.maxHM ?? 472} verticalScale={vs} nightBackground={palette(theme).bg} />
          <CameraRig
            reducedMotion={reducedMotion}
            pitchDeg={pitchDeg}
            yawDeg={yawDeg}
            fitPoints={fitPoints}
            islandPoints={islandPoints}
            pivot={pivot}
            startView={startView}
            trip={trip}
            dive={dive}
            platform={platform}
          />
          {/* C2: distance fog into the haze (after the rig: reads this frame's camera) + adaptive DPR */}
          <SceneFog />
          <AdaptiveResolution />
          {/* The trip (lane C4): pose → frame (and the street layer's lift) before everything else; the
              single render pass (band region, post-processing hook) after. */}
          <TripDriver state={trip} subway={subwayData} travel={travelRef} lift={lift} street={l2Ref} />
          <CityRenderer dive={dive} platform={platform} street={streetLayers} />
          <NightBloom />{/* R1: the night threshold bloom, through CityRenderer's frame hook (off by day / ?bloom=0) */}
          <NightSky />{/* R1: night sky + horizon haze, perspective cameras only (decision 77) */}
          {region === "on" && !paused && <RegionClock fps={DIVE_REGION_FPS} />}
          {/* L1 — the subway slab. Plane and outlines sit just below the ribbons (y −2/−1). The network,
              trains and the trip's route are hidden at rest (decision 3: 0 draw calls) and fade in only
              while the street layer is lifted. */}
          <group ref={l1Ref} position={[0, 0, 0]}>
            <GridPlane rect={plane} step={GRID_STEP} y={-2} order={-10}
              fillColor={look.planeColor} fillOpacity={look.planeOpacity}
              gridColor={look.gridColor} gridOpacity={look.gridL1} edgeOpacity={day ? 0 : PLANE_EDGE_L1} />
            {boroughData && <Boroughs data={boroughData} rect={plane} y={-1} order={-8} lineOpacity={look.boroughLineL1} />}
            {subwayData && <SubwayLines routes={subwayData.routes} opacity={trip.network} />}
            {subwayData && <Trains subway={subwayData} reducedMotion={reducedMotion} opacity={trip.network} />}
            <RouteDraw state={trip} />
          </group>
          {/* Both slabs' 1 px edges + the trip's amber shafts (one mesh, only during a trip). */}
          <TripLines state={trip} rect={plane} boroughs={boroughData} />
          {/* L2 — the street layer: rests on the slab (y 0), lifted as one group during a trip (TripDriver).
              Everything that belongs to the streets mounts here so it lifts with them. */}
          <group ref={l2Ref}>
            <GridPlane rect={plane} step={GRID_STEP} y={-2} order={-6}
              fillColor={look.planeColor} fillOpacity={look.planeOpacity}
              gridColor={look.gridColor} gridOpacity={look.gridL2} edgeOpacity={day ? 0 : PLANE_EDGE_L2} fade={trip.planeFade} />
            {boroughData && <Boroughs data={boroughData} rect={plane} y={-1} order={-4}
              lineOpacity={look.boroughLine} fillOpacity={COLORS.boroughFill} />}
            {dayUsed && stage >= 1 && <OrthoGround />}{/* lane R2: the 2018 orthoimagery under the buildings, by day */}
            {stage >= 1 && <Haze verticalScale={vs} />}{/* the "more city" beyond the scope edge (C1), never interactive */}
            {cityData && stage >= 1 && <CityBuildings city={cityData} reducedMotion={reducedMotion} verticalScale={vs} />}
            {stage >= 2 && <StreetGlow reducedMotion={reducedMotion} />}{/* R1: avenues glow amber at night */}
            {stage >= 2 && <Water reducedMotion={reducedMotion} fade={trip.planeFade} />}{/* R1: night water + park ground (one quad) */}
            {stage >= 2 && <Parks verticalScale={vs} />}{/* R1: park trees + path lamps (one draw) */}
            {stage >= 2 && <StreetLights verticalScale={vs} reducedMotion={reducedMotion} />}
            {stage >= 2 && <CarLights verticalScale={vs} reducedMotion={reducedMotion} />}
            {cityData && stage >= 2 && <LandmarkModels city={cityData} reducedMotion={reducedMotion} verticalScale={vs} />}
            {sections && <SectionSlabs sections={sections} onFocus={onFocus} />}
            {/* Zones v2 mount points (contract): Lane E owns ./zones, Lane C owns ./projectLine. */}
            {data.zones && <Zones url={data.zones} verticalScale={vs} reducedMotion={reducedMotion} onOpen={onSectionOpen} focus={focus} />}
            {projects && projects.length > 0 && stage >= 2 && <ProjectLine projects={projects} reducedMotion={reducedMotion} onOpen={onProjectOpen} subway={subwayData} />}
            {cityData && stage >= 2 && <LandmarkLabels city={cityData} landmarks={data.landmarks} verticalScale={vs} reducedMotion={reducedMotion} stations={subwayData?.stations} />}
          </group>
          {/* The train (lane R4): at the section's platform, 0 draw calls unless setTrainPose shows it. */}
          <Train train={train} platform={platform} />
          <Platforms />{/* R3: the active station platform underground (0 draw calls while none is active) */}
          <DoorwayPlatform state={platform} />{/* R4: the doorway's next platform (0 calls except platform → platform) */}
          <PlatformWarmup ready={settled && stage >= 2} />{/* R4: platform + car shaders compiled at idle */}
          <ReadyProbe ready={settled} onReady={fireReady} />
          {dev.perf && <PerfProbe overlay={perfRef} />}
        </Suspense>
      </Canvas>
      {dev.perf && <PerfOverlay overlay={perfRef} />}
      {TunePanel && dev.tune && (
        <Suspense fallback={null}>
          <TunePanel initial={tuneInitial} onChange={setTune} />
        </Suspense>
      )}
    </div>
  )
}
