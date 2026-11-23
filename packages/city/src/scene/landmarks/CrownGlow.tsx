"use client"
// Crown glow (C3; decisions 47 → 53/57): a soft bloom on the Empire State, One WTC, 270 Park and
// Chrysler crowns ONLY, the one exception to RULES' no-glow. `?landmarkGlow=0` leaves the crowns
// lit (modelShader.ts) and mounts none of this.
//
// Why not <EffectComposer><SelectiveBloom/></EffectComposer>: SelectiveBloomEffect masks its
// selection against the depth texture of the composer's OWN main render pass, so the composer
// would have to render the whole city into a (linear) render target. Every city ShaderMaterial
// (buildings, landmarks, lines, planes, windows…) writes display-referred sRGB values straight to
// the canvas, while the troika labels and the entrances are colour-managed by three: through a
// composer one of the two groups comes out wrong (washed out or too dark), and the frame would pay
// a full-screen copy.
//
// So the city's frame is drawn exactly as before and the bloom is postprocessing's BloomEffect (the
// mipmap-blur bloom SelectiveBloomEffect itself extends) on a selection drawn here, all through C4's
// frame hook (travel/TripLayer.tsx setCityRender: CityRenderer calls it ONCE per frame instead of
// gl.render(scene, camera), inside the page band's scissor while a page is open):
//   1. offscreen, at half resolution, into a target with its own depth: layer GLOW_LAYER = ONE mesh,
//      the landmark models with the glow-source shader (crown light × glow share, LANDMARK_GLOW
//      models only; everything else black, so the models occlude) + the tall buildings that could
//      hide a crown (occluders.ts, black); BloomEffect.update() blurs it (3 mip levels, no luminance
//      pass). Draw calls: 1 + 5 + the composite 1 = 7;
//   2. the city's frame: gl.render(scene, camera), untouched;
//   3. ONE additive full-screen draw of the bloom onto the canvas (inside the band's scissor).
// The canvas is never copied or re-opened mid-frame (an earlier version copied it twice and cost
// 1.6–3.6 ms a frame in MSAA load/stores; docs/handoffs/c3-to-i.md). Steps 1 and 3 are skipped
// (zero cost) while no glowing crown is in view and in daytime (uDay ≈ 1). The glow meshes are
// children of the landmark mesh, so they ride the street layer's lift during a trip.
import { useEffect, useMemo, type RefObject } from "react"
import { useThree } from "@react-three/fiber"
import * as THREE from "three"
import { BloomEffect } from "postprocessing"
import { themeUniforms } from "../../theme"
import { setCityRender } from "../../travel/TripLayer"
import { GLOW, GLOW_LAYER, GLOW_SOURCE_SCALE } from "./lights"

const compositeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const compositeFragment = /* glsl */ `
  uniform sampler2D uBloom;
  uniform sampler2D uSource;
  uniform float uIntensity;
  uniform float uCore;      // share of the bloom kept over the lit crown itself (keeps its colours)
  varying vec2 vUv;
  void main() {
    vec3 src = texture2D(uSource, vUv).rgb;
    float onCrown = clamp(max(src.r, max(src.g, src.b)) * 3.0, 0.0, 1.0);
    gl_FragColor = vec4(texture2D(uBloom, vUv).rgb * uIntensity * mix(1.0, uCore, onCrown), 1.0);
  }
`

interface CrownGlowProps {
  /** The glow-source mesh (a child of the landmark mesh, on GLOW_LAYER). */
  source: RefObject<THREE.Mesh | null>
  /** Per glowing crown, its box in the mesh's space with y in real metres (on-screen test). */
  boxes: THREE.Box3[]
  /** The landmark material's uVScale (verticalScale × units per metre). */
  verticalScale: THREE.IUniform<number>
}

export default function CrownGlow({ source, boxes, verticalScale }: CrownGlowProps) {
  const scene = useThree(s => s.scene)
  const pass = useMemo(() => {
    const bloom = new BloomEffect({ mipmapBlur: true, levels: GLOW.levels, radius: GLOW.radius, intensity: GLOW.intensity, luminanceThreshold: 0 })
    bloom.luminancePass.enabled = false // the source is crown light only: no threshold needed
    const composite = new THREE.ShaderMaterial({
      vertexShader: compositeVertex,
      fragmentShader: compositeFragment,
      uniforms: { uBloom: { value: null as THREE.Texture | null }, uSource: { value: null as THREE.Texture | null }, uIntensity: { value: GLOW.intensity }, uCore: { value: GLOW.core } },
      blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite)
    quad.frustumCulled = false
    const scene = new THREE.Scene()
    scene.add(quad)
    return {
      bloom, composite, quad, scene, camera: new THREE.OrthographicCamera(),
      src: null as THREE.WebGLRenderTarget | null,
      size: new THREE.Vector2(), w: 0, h: 0, ready: false,
      frustum: new THREE.Frustum(), m4: new THREE.Matrix4(), box: new THREE.Box3(), pad: new THREE.Vector3(),
      clear: new THREE.Color(),
    }
  }, [])

  useEffect(() => {
    /** Step 1: the glow source and its bloom, offscreen. false = nothing to add this frame. */
    const glowSource = (gl: THREE.WebGLRenderer, root: THREE.Scene, camera: THREE.Camera, delta: number): boolean => {
      const mesh = source.current
      // Only once the models are on screen (their mesh is hidden until its program compiled).
      if (!mesh || !mesh.parent?.visible) return false
      if (themeUniforms.uDay.value >= GLOW.dayCutoff) return false

      // Any glowing crown in view? (this frame's camera: CameraRig ran at priority 0)
      camera.updateMatrixWorld()
      pass.frustum.setFromProjectionMatrix(pass.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      mesh.updateWorldMatrix(true, false)
      const vs = verticalScale.value
      let inView = false
      for (const b of boxes) {
        const box = pass.box.copy(b)
        box.min.y *= vs; box.max.y *= vs
        box.expandByVector(box.getSize(pass.pad).multiplyScalar(0.25)) // the bloom reaches past the crown
        if (pass.frustum.intersectsBox(box.applyMatrix4(mesh.matrixWorld))) { inView = true; break }
      }
      if (!inView) return false

      if (!pass.ready) {
        const half = gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float")
        pass.bloom.initialize(gl, false, half ? THREE.HalfFloatType : THREE.UnsignedByteType)
        pass.ready = true
      }
      gl.getDrawingBufferSize(pass.size)
      const w = Math.max(1, Math.ceil(pass.size.x * GLOW_SOURCE_SCALE)), h = Math.max(1, Math.ceil(pass.size.y * GLOW_SOURCE_SCALE))
      if (w !== pass.w || h !== pass.h || !pass.src) {
        pass.src?.dispose()
        pass.src = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, type: THREE.UnsignedByteType })
        pass.bloom.setSize(w, h)
        pass.composite.uniforms.uBloom.value = pass.bloom.texture
        pass.composite.uniforms.uSource.value = pass.src.texture
        pass.w = w; pass.h = h
      }
      // Stronger at the overview, where each crown is a few px wide (camera.userData from CameraRig).
      const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
      const far = 1 - Math.min(1, Math.max(0, (zf - 1) / 2))
      pass.composite.uniforms.uIntensity.value = GLOW.intensity * (1 + (GLOW.farBoost - 1) * far * far * (3 - 2 * far))

      const autoClear = gl.autoClear, bg = root.background, mask = camera.layers.mask
      const clearAlpha = gl.getClearAlpha()
      gl.getClearColor(pass.clear)
      try {
        gl.autoClear = false
        gl.setRenderTarget(pass.src) // a render target's own scissor (off): the band's doesn't apply
        gl.setClearColor(0x000000, 1)
        gl.clear(true, true, false)
        root.background = null
        camera.layers.set(GLOW_LAYER)
        gl.render(root, camera)
        pass.bloom.update(gl, pass.src, delta)
        return true
      } finally {
        camera.layers.mask = mask
        root.background = bg
        gl.setRenderTarget(null) // back to the canvas, with the band's scissor if a page is open
        gl.setClearColor(pass.clear, clearAlpha)
        gl.autoClear = autoClear
      }
    }

    setCityRender(scene, (gl, root, camera, delta) => {
      const glow = glowSource(gl, root, camera, delta)
      gl.render(root, camera) // 2. the city's frame, exactly as CityRenderer would draw it
      if (!glow) return
      const autoClear = gl.autoClear
      gl.autoClear = false
      gl.render(pass.scene, pass.camera) // 3. + the bloom
      gl.autoClear = autoClear
    })
    // Unhook, then dispose AND forget the target, so a remount (StrictMode's dev double effect)
    // rebuilds it instead of reusing a deleted one.
    return () => {
      setCityRender(scene, null)
      pass.bloom.dispose(); pass.composite.dispose(); pass.quad.geometry.dispose(); pass.src?.dispose()
      pass.src = null; pass.w = 0; pass.h = 0; pass.ready = false
    }
  }, [scene, pass, source, boxes, verticalScale])

  return null
}
