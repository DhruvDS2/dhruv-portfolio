import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { SubwayRoute } from "../types"
import { COLORS } from "../constants"
import { themeUniforms } from "../theme"
import { project } from "../projection"
import { SUBWAY_BRIGHTNESS, SUBWAY_FADE_GLSL, srgbOf } from "./subwayStyle"

// All routes become ONE ribbon mesh (one draw call), bundled like
// docs/reference/dark-subway-map.png: routes that share a corridor run side by
// side in a stable order, each with a 1px dark gap (COLORS.lineGap) between lanes.
//
// Pipeline (runtime, once per subway.json, pure JS below):
//   1. Express variants fold into their parent line (6X→6, 7X→7, FX→F).
//   2. Each GTFS shape gets rounded corners (quadratic bends) and is densified.
//   3. Per route, overlapping shapes are deduplicated into fragments, all running
//      the same way.
//   4. Routes that share track get a common direction (max spanning forest over
//      "runs alongside" counts), so "left" means the same thing for every route
//      in a corridor and lanes never swap sides.
//   5. At every vertex: which other routes run alongside (soft weight by lateral
//      distance and angle) → a lane slot from ROUTE_ORDER, plus a small lateral
//      snap onto the corridor's shared centre line. Both are smoothed along the
//      path so merges and splits are gentle S-curves, not jumps.
//   6. Ribbons are extruded in SCREEN space in the vertex shader (constant pixel
//      width in every direction, miter joins + round end caps), with lane offsets
//      in pixels; the fragment shader paints the outer 1px as the dark gap.
//   7. Tone (subwayStyle.ts): route colours × SUBWAY_BRIGHTNESS, faded with
//      distance from the core toward the L1 background (opaque, so bundles never
//      darken where lanes overlap). The dark gap colour is never dimmed or faded.
//
// Widths are pixels at the DEFAULT zoom and grow with √(zoom / default zoom).
//
// Shared with the train lights (Trains.tsx, v1 part 4): buildRoutePaths() returns
// the exact centre lines + lane offsets the ribbon is drawn from (cached with the
// bundling pass, so it runs once), and ribbonWidth() is the width rule above.
//
// Lines only during a trip (city final run, decisions 3 + 4a; C4): `opacity` (a shared uniform the
// trip driver writes, travel/TripLayer.tsx) is 0 at rest, TRAVEL.networkOpacity while split. The
// colours AND the dark lane gap mix toward the slab behind them by it, the same opaque mix as the
// distance fade, so bundles never darken where lanes overlap. At 0 the mesh is not drawn at all.

// ── bundling: scene/subwayBundle.ts (pure, shared with the subway loader worker, part 6) ──
export * from "./subwayBundle"
import { buildRibbons } from "./subwayBundle"
type P2 = [number, number]
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

const CORE_PX = 2.625        // ribbon colour width at the default zoom (desktop; v1 part 1: 3.5 → −25%)
const GAP_PX = 1             // dark gap between bundled lanes (and casing on a lone line)
// Narrow canvases frame the city much smaller, so the colour core thins with
// √(width / 1440), floored at 0.6 (390px phone → 1.6px core). The gap stays 1px.
const REF_WIDTH_PX = 1440
const MIN_VIEWPORT_FACTOR = 0.6
const MAX_ROUTES = 32
// Depth lift of the topmost ribbon band (route rank 31, centre), in NDC × w; anything
// drawn ON the ribbons (train lights) lifts above this.
export const RIBBON_MAX_LIFT = 1.0e-4 + (MAX_ROUTES - 1) * 1.0e-5 + 5.0e-6

/** Screen widths of the ribbon this frame (px). Lanes sit `spacing` px apart. */
export interface RibbonWidth { scale: number; core: number; gap: number; spacing: number }
/**
 * The ribbon width rule, shared with Trains.tsx. zoomFactor = ortho zoom / default
 * zoom; canvasWidth in CSS px. Colour core = CORE_PX × √(canvasWidth / 1440)
 * (floored at 0.6), all widths × scale = √zoomFactor (clamped 0.7…3).
 */
export function ribbonWidth(zoomFactor: number, canvasWidth: number, out: RibbonWidth = { scale: 1, core: CORE_PX, gap: GAP_PX, spacing: CORE_PX + GAP_PX }): RibbonWidth {
  out.scale = clamp(Math.sqrt(zoomFactor), 0.7, 3)
  out.core = CORE_PX * clamp(Math.sqrt(canvasWidth / REF_WIDTH_PX), MIN_VIEWPORT_FACTOR, 1)
  out.gap = GAP_PX
  out.spacing = (out.core + out.gap) * out.scale
  return out
}

const vertexShader = /* glsl */ `
  attribute vec2 aPrev;
  attribute vec2 aNext;
  attribute float aLane;
  attribute vec3 aEdge;      // (side −1/0/1, capX, capY)
  attribute float aRoute;
  uniform vec2 uViewport;    // CSS px
  uniform float uScale;      // √(zoom / default zoom)
  uniform float uCore;       // px (already × viewport factor)
  uniform float uGap;        // px
  uniform float uLift;       // dev x-ray: extra NDC depth lift (0 in normal use)
  uniform vec3 uColors[${MAX_ROUTES}];   // sRGB, already × SUBWAY_BRIGHTNESS
  uniform float uOpacity;    // the network's opacity (0 at rest, TRAVEL.networkOpacity during a trip)
  varying vec3 vColor;
  varying float vDist;
  varying float vFade;
  ${SUBWAY_FADE_GLSL}

  vec2 toPx(vec4 c) { return c.xy / c.w * 0.5 * uViewport; }

  void main() {
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 c = mvp * vec4(position, 1.0);
    vec2 sc = toPx(c);
    vec2 d0 = sc - toPx(mvp * vec4(aPrev.x, 0.0, aPrev.y, 1.0));
    vec2 d1 = toPx(mvp * vec4(aNext.x, 0.0, aNext.y, 1.0)) - sc;
    float l0 = length(d0), l1 = length(d1);
    d0 = l0 > 1e-5 ? d0 / l0 : (l1 > 1e-5 ? d1 / l1 : vec2(1.0, 0.0));
    d1 = l1 > 1e-5 ? d1 / l1 : d0;
    vec2 n0 = vec2(d0.y, -d0.x), n1 = vec2(d1.y, -d1.x);   // right-hand normals
    vec2 m = n0 + n1;
    float ml = length(m);
    m = ml > 1e-5 ? m / ml : n0;
    float miter = 1.0 / max(dot(m, n0), 0.5);               // miter limit 2×

    float halfCore = 0.5 * uCore * uScale;
    float halfAll = halfCore + uGap * uScale;
    float spacing = (uCore + uGap) * uScale;
    vec2 off = m * miter * (aLane * spacing + aEdge.x * halfAll) + aEdge.yz * halfAll;
    c.xy += off / (0.5 * uViewport) * c.w;

    // Depth: the subway sits just above the L1 plane; each route gets its own
    // depth band (crossings draw cleanly, never z-fight), and inside a band the
    // ribbon is a ridge (centre nearest) so a route's colour always wins over its
    // own dark edge where fragments overlap.
    float rho = abs(aEdge.x) + length(aEdge.yz);
    c.z -= (uLift + 1.0e-4 + aRoute * 1.0e-5 + (1.0 - rho) * 5.0e-6) * c.w;
    gl_Position = c;

    vColor = uColors[int(aRoute + 0.5)];
    vDist = aEdge.x + length(aEdge.yz);
    vFade = subwayFade((modelMatrix * vec4(position, 1.0)).xz) * uOpacity;
  }
`
// sRGB in, sRGB out (no <colorspace_fragment>): the fade imitates the framebuffer's
// sRGB alpha blend, so it has to be computed in the same space.
const fragmentShader = /* glsl */ `
  uniform vec3 uGapColor;    // sRGB
  uniform float uOpacity;
  uniform float uCoreFrac;   // core half-width / total half-width
  varying vec3 vColor;
  varying float vDist;
  varying float vFade;
  ${SUBWAY_FADE_GLSL}
  void main() {
    float d = abs(vDist);
    float aa = fwidth(d);
    float t = smoothstep(uCoreFrac - aa * 0.5, uCoreFrac + aa * 0.5, d);
    vec3 gap = mix(subwayFadeTarget(), mix(uGapColor, subwayFadeTarget(), uDay), uOpacity);
    gl_FragColor = vec4(mix(subwayFadeMix(vColor, vFade), gap, t), 1.0);
  }
`

// Default zoom for the √zoom width rule. Prefers camera.userData.fitZoom if the
// camera rig publishes it (handoff c-to-a.md); otherwise re-captures the camera
// zoom on the first frame and whenever the rig reports the default view
// ("city:viewstate" with atDefault, fired on fit, resize and reset).
export function useDefaultZoom() {
  const base = useRef<number | null>(null)
  const recapture = useRef(true)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ atDefault?: boolean }>).detail
      if (d?.atDefault) recapture.current = true
    }
    window.addEventListener("city:viewstate", on)
    return () => window.removeEventListener("city:viewstate", on)
  }, [])
  return (camera: THREE.Camera): number => {
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const fit = (camera.userData as { fitZoom?: unknown }).fitZoom
    if (typeof fit === "number" && fit > 0) return fit
    if (recapture.current || base.current === null) { base.current = zoom; recapture.current = false }
    return base.current
  }
}

// Dev-only x-ray for the screenshot harness: `/?subwayXray=1` lifts the subway in
// front of the buildings so bundling can be checked where L2 towers cover L1.
export function devXray(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false
  return new URLSearchParams(window.location.search).get("subwayXray") === "1"
}

// Dev-only evidence probe for the screenshot harness: `/?subwayZoom=6` zooms the
// camera 6× toward Lexington Av / 51 St (or `&subwayAt=lon,lat`) by sending the
// same ctrl+wheel event a user would, through the camera rig's own handler.
function useDevZoomProbe() {
  const { camera, gl } = useThree()
  const probe = useRef<{ factor: number; at: P2; armedAt: number; done: boolean } | null>(null)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    const q = new URLSearchParams(window.location.search)
    const factor = Number(q.get("subwayZoom"))
    if (!(factor > 1)) return
    const ll = (q.get("subwayAt") ?? "-73.9722,40.7575").split(",").map(Number)
    probe.current = { factor, at: [ll[0], ll[1]], armedAt: performance.now(), done: false }
    const rearm = (e: Event) => {
      const p = probe.current
      if (p && (e as CustomEvent<{ atDefault?: boolean }>).detail?.atDefault) { p.done = false; p.armedAt = performance.now() }
    }
    window.addEventListener("city:viewstate", rearm)
    return () => window.removeEventListener("city:viewstate", rearm)
  }, [])
  useFrame(() => {
    const p = probe.current
    if (!p || p.done || performance.now() - p.armedAt < 1200) return
    p.done = true
    const [x, z] = project(p.at[0], p.at[1])
    const ndc = new THREE.Vector3(x, 0, z).project(camera)
    const r = gl.domElement.getBoundingClientRect()
    gl.domElement.dispatchEvent(new WheelEvent("wheel", {
      deltaY: -Math.log(p.factor) / Math.log(1.0015), ctrlKey: true, bubbles: true, cancelable: true,
      clientX: r.left + ((ndc.x + 1) / 2) * r.width, clientY: r.top + ((1 - ndc.y) / 2) * r.height,
    }))
  })
}

export function SubwayLines({ routes, opacity }: { routes: SubwayRoute[]; opacity?: { value: number } }) {
  const ribbons = useMemo(() => buildRibbons(routes), [routes])
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(ribbons.position, 3))
    g.setAttribute("aPrev", new THREE.BufferAttribute(ribbons.prev, 2))
    g.setAttribute("aNext", new THREE.BufferAttribute(ribbons.next, 2))
    g.setAttribute("aLane", new THREE.BufferAttribute(ribbons.lane, 1))
    g.setAttribute("aEdge", new THREE.BufferAttribute(ribbons.edge, 3))
    g.setAttribute("aRoute", new THREE.BufferAttribute(ribbons.route, 1))
    g.setIndex(new THREE.BufferAttribute(ribbons.index, 1))
    return g
  }, [ribbons])
  const material = useMemo(() => {
    const colors = Array.from({ length: MAX_ROUTES }, (_, i) =>
      new THREE.Vector3(...srgbOf(ribbons.colors[i] ?? "#7C858C", SUBWAY_BRIGHTNESS))) // GTFS L/S grey (decision 29)
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      uniforms: {
        uViewport: { value: new THREE.Vector2(1, 1) },
        uScale: { value: 1 },
        uCore: { value: CORE_PX },
        uGap: { value: GAP_PX },
        uLift: { value: devXray() ? 0.5 : 0 },
        uCoreFrac: { value: (CORE_PX / 2) / (CORE_PX / 2 + GAP_PX) },
        uColors: { value: colors },
        uOpacity: opacity ?? { value: 1 },
        uDay: themeUniforms.uDay,
        uGapColor: { value: new THREE.Vector3(...srgbOf(COLORS.lineGap)) },
      },
    })
  }, [ribbons, opacity])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  const defaultZoom = useDefaultZoom()
  useDevZoomProbe()
  const width = useMemo(() => ribbonWidth(1, REF_WIDTH_PX), [])
  const drawn = useRef(false)
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(({ camera, size }) => {
    // Build order (PERF-RUN item 3): the ribbons draw in the first data frame, with the land, so
    // the page's loading poster gives way here and the buildings then rise into the live map
    // (Buildings.tsx sets the same attribute if the subway never loads).
    if (!drawn.current) { drawn.current = true; document.documentElement.setAttribute("data-city", "drawn") }
    const m = mesh.current
    const shown = material.uniforms.uOpacity.value > 0.002
    if (m) m.visible = shown
    if (!shown) return
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const u = material.uniforms
    const w = ribbonWidth(zoom / defaultZoom(camera), size.width, width)
    u.uViewport.value.set(size.width, size.height)
    u.uScale.value = w.scale
    u.uCore.value = w.core
    u.uCoreFrac.value = (w.core / 2) / (w.core / 2 + w.gap)
  })

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} visible={false} />
}
