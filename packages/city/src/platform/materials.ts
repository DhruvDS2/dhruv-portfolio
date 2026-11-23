// Platform materials (lane R3): CC0 PBR textures (ambientCG, apps/web/public/textures/platform/SOURCES.md),
// lit ONLY by a station environment map (fluorescent tubes in a tiled box, PMREM), so the city's sun/ambient
// lights never reach underground and the platform's light follows the theme:
//   night (uDay 0): warmer, dimmer;  day (uDay 1): cooler, brighter (themeUniforms.uDay, theme.ts).
// Every material is built once per renderer and shared by all six platforms (one is drawn at a time).
import {
  BackSide, BoxGeometry, CanvasTexture, Color, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PMREMGenerator, RepeatWrapping, SRGBColorSpace, Scene, ShaderChunk, TextureLoader, type Texture, type WebGLRenderer,
} from "three"
import { themeUniforms } from "../theme"

export const TEXTURE_BASE = "/textures/platform/"
export const SIGN_FONT_URL = `${TEXTURE_BASE}inter-tight-700.woff`

// Light tints (linear RGB × intensity). Tuning (R3).
const NIGHT = "vec3(1.00, 0.90, 0.76) * 0.98"
const DAY = "vec3(0.93, 0.97, 1.04) * 1.35"
const TUBE_NIGHT = "vec3(0.97, 0.98, 1.00) * 2.6"   // cool white in both themes (JUDGE r0); the room light carries the warmth
const TUBE_DAY = "vec3(0.92, 0.97, 1.04) * 3.4"

/** Lit by the station env map only: no direct lights, no ambient; IBL tinted by the theme. */
function stationLit(mat: MeshStandardMaterial): MeshStandardMaterial {
  mat.fog = false
  mat.onBeforeCompile = shader => {
    shader.uniforms.uDay = themeUniforms.uDay
    shader.fragmentShader = "uniform float uDay;\n" + shader.fragmentShader
      .replace("#include <lights_fragment_begin>", ShaderChunk.lights_fragment_begin
        .replace("getAmbientLightIrradiance( ambientLightColor )", "vec3( 0.0 )"))
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
        { vec3 pTint = mix(${NIGHT}, ${DAY}, uDay); iblIrradiance *= pTint; radiance *= pTint; }`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        reflectedLight.directDiffuse = vec3( 0.0 ); reflectedLight.directSpecular = vec3( 0.0 );`)
  }
  mat.customProgramCacheKey = () => "r3-platform-lit"
  return mat
}

/** Fluorescent tubes: unlit, warm at night, cool and brighter by day (R1's night bloom catches them). */
function tubeMaterial(): MeshBasicMaterial {
  const mat = new MeshBasicMaterial({ color: 0xffffff, fog: false })
  mat.onBeforeCompile = shader => {
    shader.uniforms.uDay = themeUniforms.uDay
    shader.fragmentShader = "uniform float uDay;\n" + shader.fragmentShader
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `vec4 diffuseColor = vec4( diffuse * mix(${TUBE_NIGHT}, ${TUBE_DAY}, uDay), opacity );`)
  }
  mat.customProgramCacheKey = () => "r3-platform-tube"
  return mat
}

// ── The station environment: a tiled box with three rows of tubes on the ceiling, along local X ─────────
function stationEnvironment(gl: WebGLRenderer): Texture {
  const scene = new Scene()
  const room = new Mesh(new BoxGeometry(40, 4, 16), [
    new MeshBasicMaterial({ color: 0x8c8a85, side: BackSide }), new MeshBasicMaterial({ color: 0x8c8a85, side: BackSide }),
    new MeshBasicMaterial({ color: 0x3a3936, side: BackSide }), new MeshBasicMaterial({ color: 0x24231f, side: BackSide }),
    new MeshBasicMaterial({ color: 0x9a9893, side: BackSide }), new MeshBasicMaterial({ color: 0x9a9893, side: BackSide }),
  ])
  room.position.y = 0.4
  scene.add(room)
  const tube = new MeshBasicMaterial({ color: new Color(1, 1, 1).multiplyScalar(14) })
  const tubes = new Group()
  for (const z of [-4, -1, 2, 5]) for (let x = -18; x <= 18; x += 2.6) {
    const t = new Mesh(new BoxGeometry(2.2, 0.06, 0.16), tube)
    t.position.set(x, 2.3, z)
    tubes.add(t)
  }
  scene.add(tubes)
  const pmrem = new PMREMGenerator(gl)
  const env = pmrem.fromScene(scene, 0.035).texture
  pmrem.dispose()
  scene.traverse(o => { if (o instanceof Mesh) o.geometry.dispose() })
  return env
}

// ── Canvas textures ───────────────────────────────────────────────────────────────────────────────────
/** Column base stripes (right half) + plain white (left half), so one map serves the whole column. */
function stripeAtlas(): CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 256; c.height = 128
  const g = c.getContext("2d")!
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128)
  g.fillStyle = "#121212"; g.fillRect(128, 0, 128, 128)
  g.fillStyle = "#E9B417"
  g.save(); g.beginPath(); g.rect(128, 0, 128, 128); g.clip()
  for (let k = -8; k < 12; k++) {
    g.beginPath()
    const x = 128 + k * 24
    g.moveTo(x, 128); g.lineTo(x + 12, 128); g.lineTo(x + 12 + 128, 0); g.lineTo(x + 128, 0); g.closePath(); g.fill()
  }
  g.restore()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  t.channel = 1 // atlas UVs (uv1); the normal/roughness maps use the metre UVs
  return t
}

export interface PlatformMaterials {
  env: Texture
  tile: MeshStandardMaterial
  concrete: MeshStandardMaterial
  ballast: MeshStandardMaterial
  steel: MeshStandardMaterial
  column: MeshStandardMaterial
  tube: MeshBasicMaterial
  sign: MeshStandardMaterial      // sign panels, bullets, poster backing: map = the per-station sign atlas
  mosaic: MeshStandardMaterial    // the mosaic band + name tablets: map = the per-station mosaic atlas
  envRotation: Euler
}

const cache = new WeakMap<WebGLRenderer, PlatformMaterials>()

/** Texture repeats in metres per tile of the texture (UVs are generated in metres). */
export const REPEAT_M = {
  tile: [0.61, 0.46] as const,   // 4 tiles × 6 rows per texture: 6" × 3" subway tile
  concrete: [2.4, 2.4] as const,
  ballast: [1.6, 1.6] as const,
  steel: [1.2, 1.2] as const,
}

export function platformMaterials(gl: WebGLRenderer): PlatformMaterials {
  const hit = cache.get(gl)
  if (hit) return hit
  const loader = new TextureLoader()
  const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy())
  const tex = (name: string, repeat: readonly [number, number], color = false) => {
    const t = loader.load(`${TEXTURE_BASE}${name}.webp`)
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(1 / repeat[0], 1 / repeat[1])
    t.anisotropy = aniso
    if (color) t.colorSpace = SRGBColorSpace
    return t
  }
  const env = stationEnvironment(gl)
  const envRotation = new Euler()
  const withEnv = (m: MeshStandardMaterial, intensity = 1): MeshStandardMaterial => {
    m.envMap = env
    m.envMapIntensity = intensity
    m.envMapRotation = envRotation
    return stationLit(m)
  }
  const mats: PlatformMaterials = {
    env,
    envRotation,
    tile: withEnv(new MeshStandardMaterial({
      map: tex("tile_color", REPEAT_M.tile, true), normalMap: tex("tile_normal", REPEAT_M.tile),
      roughnessMap: tex("tile_rough", REPEAT_M.tile), roughness: 0.55, metalness: 0, color: 0xf3f1ea, vertexColors: true,
    }), 1.0),
    concrete: withEnv(new MeshStandardMaterial({
      map: tex("concrete_color", REPEAT_M.concrete, true), normalMap: tex("concrete_normal", REPEAT_M.concrete),
      roughnessMap: tex("concrete_rough", REPEAT_M.concrete), roughness: 1, metalness: 0, vertexColors: true,
    })),
    ballast: withEnv(new MeshStandardMaterial({
      map: tex("ballast_color", REPEAT_M.ballast, true), normalMap: tex("ballast_normal", REPEAT_M.ballast),
      roughnessMap: tex("ballast_rough", REPEAT_M.ballast), roughness: 1, metalness: 0, vertexColors: true,
    }), 0.8),
    steel: withEnv(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.85, vertexColors: true })),
    column: withEnv(new MeshStandardMaterial({
      map: stripeAtlas(), normalMap: tex("steel_normal", REPEAT_M.steel), roughnessMap: tex("steel_rough", REPEAT_M.steel),
      roughness: 0.75, metalness: 0.25, vertexColors: true,
    })),
    tube: tubeMaterial(),
    sign: withEnv(new MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, vertexColors: true })),
    mosaic: withEnv(new MeshStandardMaterial({ roughness: 0.42, metalness: 0, vertexColors: true }), 1.05),
  }
  mats.column.normalScale.set(0.35, 0.35)
  mats.concrete.normalScale.set(0.8, 0.8)
  cache.set(gl, mats)
  return mats
}

/** The env map is built along local X; turn it with the active platform so the tube reflections run along its track. */
export function setEnvHeading(mats: PlatformMaterials, heading: number): void {
  // three negates material.envMapRotation into the uniform, so +heading samples with R(−heading): world → local.
  mats.envRotation.set(0, heading, 0)
}
