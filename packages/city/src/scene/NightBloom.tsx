"use client"
// Night bloom (REALISM RUN decision 65; lane R1). ONE threshold bloom over the whole night frame: lit windows,
// street glow, car lights, landmark crowns and facades, park lamps and (R4) the train all catch it the same
// way, by brightness. Day: no bloom (uDay ≥ 0.5 → the frame is drawn exactly as before, one gl.render).
// `?bloom=0` (alias `?landmarkGlow=0`) turns it off. Replaces C3's crown-only CrownGlow (decisions 47/53/64).
//
// Library: postprocessing's MipmapBlurPass (the blur inside its BloomEffect) does the blur; the threshold and
// the composite are two tiny full-screen draws here, because:
//   - postprocessing's LuminancePass thresholds LUMINANCE, which drops saturated lights (the ESB's red crown
//     tier is luminance 0.37, amber 0.67): the bright-pass here thresholds the brightest CHANNEL instead;
//   - the city's ShaderMaterials write display-referred sRGB straight to the framebuffer while three's
//     built-in materials (troika labels, R2/R3/R4's PBR materials) are colour-managed. An EffectComposer
//     renders into a linear target, where those two disagree (C3's washed-out / darkened labels).
//
// How the frame is drawn at night, all through C4's frame hook (travel/TripLayer.tsx setCityRender; CityRenderer
// calls it once per frame instead of gl.render, inside the page band's scissor when a page is open):
//   1. The scene WITHOUT the overlays, into an offscreen MSAA target that stores exactly what the canvas would:
//      8-bit RGBA, no hardware sRGB (texture.internalFormat RGBA8), and flagged `isXRRenderTarget` with an sRGB
//      colour space, which is three's (only) switch for "encode built-in materials to the target's colour
//      space and apply tone mapping like the canvas" (WebGLRenderer.setProgram, WebGLPrograms, UniformsUtils
//      getUnlitUniformColorSpace; nothing else in the WebGL path reads the flag in three r187). So every
//      material lands in the target with the same bytes it writes to the canvas by day, and the programs are
//      shared (same parameters: no recompiles).
//   2. Bright-pass at half resolution: each full-res texel whose brightest channel is over BLOOM.threshold
//      (smooth over SOFT) keeps its colour, 2×2 averaged (a 1 px window light still counts).
//   3. MipmapBlurPass (postprocessing): LEVELS down + LEVELS − 1 up.
//   4. Composite onto the canvas: scene + bloom × intensity (more at the overview, where lights are a few px),
//      and the scene's DEPTH (the target's resolved depth texture, written with gl_FragDepth), so whatever is
//      drawn after it is occluded by the city exactly as in one pass.
//   5. The map UI is drawn onto the canvas AFTER the composite, in its renderOrder: every object in the UI band
//      (renderOrder ≥ UI_ORDER: the project line 38, stations 39, landmark markers 40, labels 41, project labels
//      42, zone tint + slabs 42.5, slab text 43) and anything else drawn "on top" (depthTest off). So the UI
//      never blooms (the zone slabs' route bullets are as bright as a window) and no glow shines through a
//      label (C3's open issue); the zone ground tint is still hidden behind the buildings (the depth from 4).
// Draw calls added at night: bright-pass 1 + blur (2 × LEVELS − 1) + composite 1 = 7. Zero by day / with ?bloom=0.
// The UI's own draws are the same ones it always had, just later in the frame.
// Memory: one MSAA colour + depth target at the drawing-buffer size (the canvas's own size) + the half-res chain.
import { useEffect, useMemo } from "react"
import { useThree } from "@react-three/fiber"
import * as THREE from "three"
import { MipmapBlurPass } from "postprocessing"
import { BLOOM } from "../constants"
import { themeUniforms } from "../theme"
import { setCityRender } from "../travel/TripLayer"
import { readGlowFlag } from "./landmarks/lights"

/** Tuning (R1). threshold / intensity / radius are BLOOM's (constants.ts). */
export const NIGHT_BLOOM = {
  soft: 0.18,        // the bright-pass ramps in over [threshold, threshold + soft] of the brightest channel
  levels: 3,         // mip levels (reach ≈ 2^(levels + 1) canvas px)
  farBoost: 1.45,    // × intensity at the default overview (zoomFactor ≤ 1), easing to × 1 by zoomFactor 3
  daySwitch: 0.5,    // uDay at and above which the bloom is off
} as const

/** Review-only overrides (read once): ?bloomT=threshold&bloomI=intensity&bloomR=radius. */
function readTuning() {
  const out = { threshold: BLOOM.threshold as number, intensity: BLOOM.intensity as number, radius: BLOOM.radius as number }
  if (typeof window === "undefined") return out
  const q = new URLSearchParams(window.location.search)
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d }
  return { threshold: num("bloomT", out.threshold), intensity: num("bloomI", out.intensity), radius: num("bloomR", out.radius) }
}

/** Review-only: ?labels=0 hides the map UI (the overlays below: labels, markers, slabs, the project line), for
 *  captures of the city alone (the JUDGE's "once with labels and slabs hidden"). Read once. */
export function uiHidden(): boolean {
  return !readGlowFlag("labels", true)
}

/** Is the night bloom on for this page (the URL flags)? Read once. */
export function bloomEnabled(): boolean {
  return readGlowFlag(BLOOM.param, true) && readGlowFlag(BLOOM.aliasParam, true)
}

/** Shared with the night water (Water.tsx): last frame's bloom texture, or null (day, off, not yet drawn). */
export const bloomShared: { texture: THREE.Texture | null; frame: number } = { texture: null, frame: -1 }

const fsVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const brightFragment = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uTexel;      // one FULL-resolution texel
  uniform float uThreshold;
  uniform float uSoft;
  varying vec2 vUv;
  vec3 pick(vec2 uv) {
    vec3 c = texture2D(tScene, uv).rgb;
    float m = max(c.r, max(c.g, c.b));
    return c * smoothstep(uThreshold, uThreshold + uSoft, m);
  }
  void main() {
    vec2 h = 0.5 * uTexel;
    vec3 s = pick(vUv + vec2(-h.x, -h.y)) + pick(vUv + vec2(h.x, -h.y)) + pick(vUv + vec2(-h.x, h.y)) + pick(vUv + h);
    gl_FragColor = vec4(0.25 * s, 1.0);
  }
`
const compositeFragment = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tDepth;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * uIntensity;
    gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
    gl_FragDepth = texture2D(tDepth, vUv).r;
  }
`

/** The map UI's render orders start here (project line 38 … zone slab text 43; scene/labels/config.ts, zones/state.ts). */
export const UI_ORDER = 38

type Overlay = THREE.Object3D & { renderOrder: number }

/** Materials that draw "on top" (depthTest off): labels, markers, slab text, the project line. */
function isOverlay(o: THREE.Object3D): boolean {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
  if (!m) return false
  const list = Array.isArray(m) ? m : [m]
  return list.length > 0 && list.every(x => x.depthTest === false)
}

/** Visible overlay roots: the UI band or "on top" (an overlay's subtree is drawn with it, never split). */
function collectOverlays(root: THREE.Object3D, out: Overlay[]): Overlay[] {
  for (const c of root.children) {
    if (!c.visible) continue
    if (c.renderOrder >= UI_ORDER || isOverlay(c)) out.push(c as Overlay)
    else if (c.children.length) collectOverlays(c, out)
  }
  return out
}

export function NightBloom() {
  const scene = useThree(s => s.scene)
  const enabled = useMemo(() => bloomEnabled(), [])
  const hideUi = useMemo(() => uiHidden(), [])
  // ?bloom=0 with ?labels=0: no bloom, just the frame without its UI.
  useEffect(() => {
    if (enabled || !hideUi) return
    const list: Overlay[] = []
    setCityRender(scene, (gl, root, camera) => {
      const overlays = collectOverlays(root, (list.length = 0, list))
      for (const o of overlays) o.visible = false
      try { gl.render(root, camera) } finally { for (const o of overlays) o.visible = true }
    })
    return () => setCityRender(scene, null)
  }, [enabled, hideUi, scene])
  const pass = useMemo(() => {
    if (!enabled) return null
    const tune = readTuning()
    const quad = new THREE.BufferGeometry()
    quad.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)) // one full-screen triangle
    const bright = new THREE.ShaderMaterial({
      vertexShader: fsVertex, fragmentShader: brightFragment,
      uniforms: {
        tScene: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() },
        uThreshold: { value: tune.threshold }, uSoft: { value: NIGHT_BLOOM.soft },
      },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    })
    const composite = new THREE.ShaderMaterial({
      vertexShader: fsVertex, fragmentShader: compositeFragment,
      uniforms: { tScene: { value: null as THREE.Texture | null }, tBloom: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, uIntensity: { value: BLOOM.intensity } },
      depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, blending: THREE.NoBlending, // writes the scene's depth
    })
    const mesh = new THREE.Mesh(quad, bright)
    mesh.frustumCulled = false
    const fs = new THREE.Scene()
    fs.add(mesh)
    const blur = new MipmapBlurPass()
    blur.levels = NIGHT_BLOOM.levels
    blur.radius = tune.radius
    return {
      quad, bright, composite, mesh, fs, blur, cam: new THREE.OrthographicCamera(), tune,
      main: null as THREE.WebGLRenderTarget | null, half: null as THREE.WebGLRenderTarget | null,
      w: 0, h: 0, samples: 0, ready: false, ok: true, size: new THREE.Vector2(), overlays: [] as Overlay[],
    }
  }, [enabled])

  useEffect(() => {
    if (!pass) return
    const setup = (gl: THREE.WebGLRenderer): boolean => {
      if (!pass.ready) {
        pass.ready = true
        // Half float for the blur chain where it can be rendered to; 8-bit otherwise (still fine for a soft bloom).
        const half = gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float")
        pass.blur.initialize(gl, false, half ? THREE.HalfFloatType : THREE.UnsignedByteType)
      }
      gl.getDrawingBufferSize(pass.size)
      const w = Math.max(1, pass.size.x), h = Math.max(1, pass.size.y)
      // MSAA like the canvas; 2 samples at DPR ≥ 2 (the pixels are already small; halves the target's memory).
      const samples = Math.min(gl.capabilities.maxSamples, gl.getPixelRatio() >= 2 ? 2 : 4)
      if (w !== pass.w || h !== pass.h || samples !== pass.samples || !pass.main || !pass.half) {
        pass.main?.depthTexture?.dispose(); pass.main?.dispose(); pass.half?.dispose()
        const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
        const main = new THREE.WebGLRenderTarget(w, h, { samples, depthBuffer: true, stencilBuffer: false, type: THREE.UnsignedByteType, depthTexture: depth })
        main.texture.colorSpace = THREE.SRGBColorSpace // with isXRRenderTarget: built-ins encode to sRGB like on the canvas …
        main.texture.internalFormat = "RGBA8"         // … into plain 8-bit storage (no hardware sRGB decode/encode)
        ;(main as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true
        const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2))
        const halfT = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false, type: pass.blur.texture.type })
        pass.blur.setSize(hw, hh)
        pass.bright.uniforms.tScene.value = main.texture
        pass.bright.uniforms.uTexel.value.set(1 / w, 1 / h)
        pass.composite.uniforms.tScene.value = main.texture
        pass.composite.uniforms.tBloom.value = pass.blur.texture
        pass.composite.uniforms.tDepth.value = depth
        pass.main = main; pass.half = halfT; pass.w = w; pass.h = h; pass.samples = samples
      }
      return true
    }

    setCityRender(scene, (gl, root, camera) => {
      if (!pass.ok || themeUniforms.uDay.value >= NIGHT_BLOOM.daySwitch || !setup(gl)) {
        bloomShared.texture = null
        const hidden = hideUi ? collectOverlays(root, (pass.overlays.length = 0, pass.overlays)) : []
        for (const o of hidden) o.visible = false
        try { gl.render(root, camera) } finally { for (const o of hidden) o.visible = true }
        return
      }
      const main = pass.main!, half = pass.half!
      const overlays = collectOverlays(root, (pass.overlays.length = 0, pass.overlays))
      const autoClear = gl.autoClear
      try {
        // 1. the scene without its overlays, offscreen
        for (const o of overlays) o.visible = false
        gl.setRenderTarget(main)
        gl.render(root, camera)
        for (const o of overlays) o.visible = true
        // 2. bright-pass, 3. blur
        pass.mesh.material = pass.bright
        gl.setRenderTarget(half)
        gl.render(pass.fs, pass.cam)
        pass.blur.render(gl, half, null)
        // 4. composite onto the canvas (the band's scissor, if any, applies again from here)
        gl.setRenderTarget(null)
        const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
        const far = 1 - Math.min(1, Math.max(0, (zf - 1) / 2))
        pass.composite.uniforms.uIntensity.value = pass.tune.intensity * (1 + (NIGHT_BLOOM.farBoost - 1) * far * far * (3 - 2 * far))
        pass.mesh.material = pass.composite
        gl.autoClear = false
        gl.render(pass.fs, pass.cam)
        // 5. the overlays on top, in their render order
        overlays.sort((a, b) => a.renderOrder - b.renderOrder)
        if (!hideUi) for (const o of overlays) gl.render(o, camera)
        bloomShared.texture = pass.blur.texture
        bloomShared.frame++
      } catch (e) {
        // Never lose the city over the bloom: fall back to the plain frame for good.
        pass.ok = false
        for (const o of overlays) o.visible = true
        gl.setRenderTarget(null)
        gl.autoClear = autoClear
        gl.render(root, camera)
        if (process.env.NODE_ENV !== "production") console.warn("[NightBloom] disabled:", e)
      } finally {
        gl.autoClear = autoClear
      }
    })
    return () => {
      setCityRender(scene, null)
      bloomShared.texture = null
      pass.main?.depthTexture?.dispose(); pass.main?.dispose(); pass.half?.dispose(); pass.blur.dispose()
      pass.bright.dispose(); pass.composite.dispose(); pass.quad.dispose()
      pass.main = null; pass.half = null; pass.w = 0; pass.h = 0; pass.ready = false
    }
  }, [scene, pass, hideUi])

  return null
}
