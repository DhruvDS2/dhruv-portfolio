"use client"
// Crown glow (C3; decisions 47 → 53/57): a soft bloom on the Empire State, One WTC, 270 Park and
// Chrysler crowns ONLY, the one exception to RULES' no-glow. `?landmarkGlow=0` leaves the crowns
// lit (modelShader.ts) and mounts none of this.
//
// Why not <EffectComposer><SelectiveBloom/></EffectComposer>: SelectiveBloomEffect masks the
// selection against the depth texture of the composer's OWN main render pass, so the composer has
// to render the whole city into a linear render target. Every city ShaderMaterial (buildings,
// landmarks, lines, planes, windows…) writes display-referred sRGB values straight to the canvas,
// while the troika labels and the entrances are colour-managed by three: through a composer one
// of the two groups comes out wrong (washed out or too dark), and the composer would also fight
// LayerRenderer's render takeover (travel/RideLayer.tsx) during rides and dives.
//
// So the city keeps rendering exactly as before, and this pass runs right after it (useFrame
// priority 2, after any priority-1 render takeover) using postprocessing's BloomEffect (the same
// mipmap-blur bloom SelectiveBloomEffect extends) on a selection we mask ourselves:
//   1. keep the finished frame: canvas → texture (copyTexSubImage2D, not a draw call);
//   2. clear the canvas COLOUR only and draw the glow source (the lit crown triangles, the crown
//      light alone) against the frame's own depth buffer (LEQUAL, the source nudged 1.5 units
//      toward the camera): only crown pixels that are front-most in the real frame light up, so
//      towers in front occlude the glow, like SelectiveBloom's EqualDepth mask;
//   3. canvas → source texture; BloomEffect.update() blurs it (mipmap blur, no luminance pass);
//   4. one full-screen draw puts back frame + bloom × intensity (display space, no colour change).
// Skipped (zero cost) in daytime (uDay ≈ 1) and on frames that aren't frameloop "always" (S1's
// render region: only the page header band is drawn then, see the C4 notes in docs/handoffs/c3-to-i.md).
import { useEffect, useMemo, type RefObject } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { BloomEffect } from "postprocessing"
import { themeUniforms } from "../../theme"
import { GLOW, GLOW_LAYER } from "./lights"

const compositeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const compositeFragment = /* glsl */ `
  uniform sampler2D uFrame;
  uniform sampler2D uBloom;
  uniform float uIntensity;
  uniform float uCore;      // share of the bloom kept over the lit crown itself (keeps its colours)
  uniform sampler2D uSource;
  varying vec2 vUv;
  void main() {
    vec3 src = texture2D(uSource, vUv).rgb;
    float onCrown = clamp(max(src.r, max(src.g, src.b)) * 3.0, 0.0, 1.0);
    vec3 glow = texture2D(uBloom, vUv).rgb * uIntensity * mix(1.0, uCore, onCrown);
    gl_FragColor = vec4(texture2D(uFrame, vUv).rgb + glow, 1.0);
  }
`

export default function CrownGlow({ source }: { source: RefObject<THREE.Mesh | null> }) {
  const pass = useMemo(() => {
    const G = GLOW
    const bloom = new BloomEffect({ mipmapBlur: true, levels: G.levels, radius: G.radius, intensity: G.intensity, luminanceThreshold: 0 })
    bloom.luminancePass.enabled = false // the source is crown light only: no threshold needed
    const composite = new THREE.ShaderMaterial({
      vertexShader: compositeVertex,
      fragmentShader: compositeFragment,
      uniforms: { uFrame: { value: null as THREE.Texture | null }, uBloom: { value: null as THREE.Texture | null }, uIntensity: { value: G.intensity }, uCore: { value: G.core }, uSource: { value: null as THREE.Texture | null } },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite)
    quad.frustumCulled = false
    const scene = new THREE.Scene()
    scene.add(quad)
    return {
      bloom, composite, quad, scene, camera: new THREE.OrthographicCamera(),
      frame: null as THREE.FramebufferTexture | null,
      src: null as THREE.WebGLRenderTarget | null,
      size: new THREE.Vector2(), w: 0, h: 0, ready: false, intensity: G.intensity,
      clear: new THREE.Color(),
    }
  }, [])
  // Dispose AND forget the targets, so a remount (StrictMode's dev double effect) rebuilds them
  // instead of copying into a deleted texture.
  useEffect(() => () => {
    pass.bloom.dispose(); pass.composite.dispose(); pass.quad.geometry.dispose()
    pass.frame?.dispose(); pass.src?.dispose()
    pass.frame = null; pass.src = null; pass.w = 0; pass.h = 0; pass.ready = false
  }, [pass])

  useFrame((state, delta) => {
    const mesh = source.current
    // Only once the models are on screen (their mesh is hidden until its program compiled).
    if (!mesh || !mesh.parent?.visible) return
    if (state.frameloop !== "always") return
    if (themeUniforms.uDay.value >= GLOW.dayCutoff) return
    const { gl, scene, camera } = state
    // Stronger at the overview, where each crown is a few px wide (camera.userData from CameraRig).
    const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
    const far = 1 - Math.min(1, Math.max(0, (zf - 1) / 2))
    pass.composite.uniforms.uIntensity.value = pass.intensity * (1 + (GLOW.farBoost - 1) * far * far * (3 - 2 * far))

    if (!pass.ready) {
      const half = gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float")
      pass.bloom.initialize(gl, false, half ? THREE.HalfFloatType : THREE.UnsignedByteType)
      pass.ready = true
    }
    gl.getDrawingBufferSize(pass.size)
    const w = Math.max(1, Math.floor(pass.size.x)), h = Math.max(1, Math.floor(pass.size.y))
    if (w !== pass.w || h !== pass.h || !pass.frame || !pass.src) {
      pass.frame?.dispose(); pass.src?.dispose()
      pass.frame = new THREE.FramebufferTexture(w, h)
      pass.src = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: THREE.UnsignedByteType })
      gl.initRenderTarget(pass.src)
      pass.bloom.setSize(w, h)
      pass.composite.uniforms.uFrame.value = pass.frame
      pass.composite.uniforms.uBloom.value = pass.bloom.texture
      pass.composite.uniforms.uSource.value = pass.src.texture
      pass.w = w; pass.h = h
    }

    const autoClear = gl.autoClear, bg = scene.background, mask = camera.layers.mask
    const clearAlpha = gl.getClearAlpha()
    gl.getClearColor(pass.clear)
    try {
      gl.autoClear = false
      gl.setRenderTarget(null)
      // 1. The finished frame.
      gl.copyFramebufferToTexture(pass.frame)
      // 2. Glow source on the cleared colour buffer, depth-tested against the frame's depth.
      gl.setClearColor(0x000000, 1)
      gl.clear(true, false, false)
      scene.background = null // a Color background would clear the depth too
      camera.layers.set(GLOW_LAYER)
      gl.render(scene, camera)
      camera.layers.mask = mask
      scene.background = bg
      // 3. Source → bloom.
      gl.copyFramebufferToTexture(pass.src.texture)
      pass.bloom.update(gl, pass.src, delta)
      // 4. Frame + bloom back on the canvas.
      gl.setRenderTarget(null)
      gl.render(pass.scene, pass.camera)
    } finally {
      camera.layers.mask = mask
      scene.background = bg
      gl.setClearColor(pass.clear, clearAlpha)
      gl.autoClear = autoClear
    }
  }, 2)

  return null
}
