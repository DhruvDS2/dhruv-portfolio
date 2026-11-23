// Day facades (lane R2, REALISM RUN, decision 70): the buildings' material when uDay = 1 ("Google Earth
// morning"). Night (uDay 0) stays R1's shader in ../shaders/buildings.ts; Buildings.tsx swaps this in by
// theme (R1's hook; until it lands, a ≤ 10-line R2-LOCAL call to useDayBuildings below).
//
// three's MeshStandardMaterial (PBR: the sun, the hemisphere fill, the HDRI reflections, shadows, fog) +
// onBeforeCompile for the SAME GPU placement as the night shader: city.bin's records are the instance
// buffer (aBox = cx, cz, w, d; aMeta = angle, hM, delay, borough), the vertex shader scales, turns and
// moves a unit box per building, and shares the night material's uVScale / uRise / uHideReplaced uniform
// objects, so the vertical scale, the rise intro and the landmark hide stay in step in both themes.
//
// Per building (city.bin's ROOF chunk, aRoof): the roof colour sampled from the 2018 orthoimagery, and the
// facade class (brick / stone / panel / glass, scripts/data/roofs.mjs). Walls:
//   brick, stone, panel  Poly Haven CC0 textures (public/textures/README.md) as the wall, tinted per
//                        class with a per-building jitter, + a box-filtered grid of punched windows
//                        (dark glass: low roughness, so the environment reflects in them at grazing views);
//   glass                a curtain wall: reflective blue-grey glass (metalness + the HDRI), floor
//                        spandrels and mullions.
// Every pattern is box-filtered with fwidth (no shimmer when a storey is a pixel tall at the overview).
//
// Shadows: a second mesh over the whole city on layer 1 only (DaySun puts the sun's shadow camera on layer
// 1, the main camera never draws it), with a depth material that places the same boxes at
// DAY.shadow.heightScale × the real height: ONE shadow draw call at any zoom.
import { useEffect, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js"
import type { CityData } from "../../loaders"
import { ROOF_FACADE } from "../../loaders"
import { TILE_FIELDS, type CityTiles } from "../tiles"
import { themeUniforms } from "../../theme"
import { DAY } from "./config"
import { roofProjection } from "./roofProjection"
import { whenIdle } from "../landmarks/state"
import { dayShadow } from "./state"

/** The night material's uniform OBJECTS this material shares (Buildings.tsx `material.uniforms`). */
export interface SharedBuildingUniforms {
  uVScale: THREE.IUniform<number>
  uRise: THREE.IUniform<number>
  uHideReplaced: THREE.IUniform<number>
}

export interface DayBuildings {
  /** Main material for every building mesh (the whole-city mesh and the tiles) by day. */
  material: THREE.MeshStandardMaterial
  /** customDepthMaterial for the shadow caster (placement at DAY.shadow.heightScale × the real height). */
  depthMaterial: THREE.MeshDepthMaterial
  /** Wall textures + the environment map, loaded once (also called by useDayBuildings). */
  load(gl: THREE.WebGLRenderer): Promise<void>
  dispose(): void
}

const PLACEMENT_PARS = /* glsl */ `
  attribute vec4 aBox;      // city.bin: cx, cz, w, d
  attribute vec4 aMeta;     // angle, hM, delay, borough
  attribute float aHidden;  // 1 = replaced by a landmark model
  uniform float uVScale;
  uniform float uRise;
  uniform float uHideReplaced;
  mat3 r2RotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  float r2Rise() {
    float p = clamp((uRise - aMeta.z * 0.6) / 0.4, 0.0, 1.0);
    return 1.0 - pow(1.0 - p, 3.0);
  }
`

// The night shader's transform: T(cx, 0, cz) · R_y(angle) · S(w, h, d) on a unit box with its base at y 0.
const placement = (heightExpr: string, hide: boolean) => /* glsl */ `
  mat3 r2Rot = r2RotY(aMeta.x);
  float r2H = ${heightExpr} * r2Rise();
  vec3 transformed = vec3(aBox.x, 0.0, aBox.y) + r2Rot * vec3(position.x * aBox.z, position.y * r2H, position.z * aBox.w);
  ${hide ? "if (aHidden * uHideReplaced > 0.5) transformed = vec3(aBox.x, -50.0, aBox.y); // zero-area: collapsed" : ""}
`

const DAY_VERTEX_PARS = /* glsl */ `
  ${PLACEMENT_PARS}
  attribute vec4 aRoof;     // ROOF chunk: roof sRGB, facade class / 255 (normalized uint8)
  uniform float uFloorH;    // drawn storey height
  flat varying vec3 vR2Roof;
  flat varying float vR2Facade;
  flat varying float vR2Seed;
  flat varying float vR2Top;      // 1 on the roof face
  flat varying float vR2Height;   // drawn height
  flat varying vec2 vR2Size;      // roof: w, d; walls: face width, 0
  varying vec3 vR2P;              // walls: (metres along the face, drawn height, 0); roof: (u, v metres, 0)
  varying vec2 vR2World;          // world xz (the roof projection)
`

const DAY_FRAGMENT_PARS = /* glsl */ `
  uniform sampler2D uBrickMap;
  uniform sampler2D uStoneMap;
  uniform sampler2D uPanelMap;
  uniform float uFloorH;
  uniform float uVScaleF;
  flat varying vec3 vR2Roof;
  flat varying float vR2Facade;
  flat varying float vR2Seed;
  flat varying float vR2Top;
  flat varying float vR2Height;
  flat varying vec2 vR2Size;
  varying vec3 vR2P;
  varying vec2 vR2World;
  uniform sampler2D uRoofProj;    // roofProjection.ts: the orthoimagery top-down over the view
  uniform vec4 uRoofProjRect;     // minX, minZ, maxX, maxZ
  uniform float uRoofProjOn;
  vec3 r2Lin(vec3 c) { return pow(c, vec3(2.2)); }
  float r2Hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  // Box-filtered pulse train: share of [x − fw/2, x + fw/2] inside the "on" span [a, a + w) of every unit cell.
  float r2PulseI(float x, float a, float w) { return floor(x) * w + clamp(fract(x) - a, 0.0, w); }
  float r2Pulse(float x, float a, float w, float fw) {
    fw = max(fw, 1e-4);
    return clamp((r2PulseI(x + 0.5 * fw, a, w) - r2PulseI(x - 0.5 * fw, a, w)) / fw, 0.0, 1.0);
  }
`

// Wall + window shading. Writes diffuseColor.rgb, r2Rough, r2Metal.
const DAY_FRAGMENT_MAP = /* glsl */ `
  float r2Rough = 0.9;
  float r2Metal = 0.0;
  {
    float jit = r2Hash(vR2Seed);
    float jit2 = r2Hash(vR2Seed + 7.31);
    vec3 albedo;
    if (vR2Top > 0.5) {
      // Roof: the orthoimagery's own colour, a touch darker toward the parapet (1.2 m).
      albedo = r2Lin(vR2Roof);
      // The roof's own photo (true ortho: it lies inside the footprint), 70% over the sampled colour so the
      // 2018 photo's tower shadows on roofs stay softened.
      vec2 ruv = vec2((vR2World.x - uRoofProjRect.x) / (uRoofProjRect.z - uRoofProjRect.x),
                      (uRoofProjRect.w - vR2World.y) / (uRoofProjRect.w - uRoofProjRect.y));
      if (uRoofProjOn > 0.5 && ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
        vec4 rp = texture2D(uRoofProj, ruv);
        albedo = mix(albedo, rp.rgb, 0.7 * rp.a);
      }
      vec2 e = min(vR2P.xy, vR2Size - vR2P.xy);
      float edge = min(e.x, e.y);
      albedo *= mix(0.86, 1.0, smoothstep(0.2, 1.2, edge));
      r2Rough = 0.85;
    } else {
      float kind = vR2Facade;
      float s = vR2P.x;                        // metres along the face
      float y = vR2P.y;                        // drawn height
      float fy = y / uFloorH;                  // storeys
      float realY = y / uVScaleF;              // metres (texture scale)
      vec2 dS = vec2(fwidth(s), fwidth(fy));
      if (kind > 2.5) {
        // GLASS curtain wall: mullions every 1.5 m, a spandrel band per storey.
        float bay = s / 1.5;
        float mull = 1.0 - r2Pulse(bay, 0.06, 0.94, fwidth(bay));
        float span = 1.0 - r2Pulse(fy, 0.0, 0.8, dS.y);
        float frame = max(mull * 0.7, span);
        vec3 tint = jit < 0.4 ? vec3(0.42, 0.50, 0.57) : jit < 0.75 ? vec3(0.40, 0.49, 0.50) : vec3(0.50, 0.51, 0.53);
        vec3 glass = r2Lin(tint * mix(0.88, 1.12, jit2));
        vec3 spandrel = r2Lin(vec3(0.66, 0.67, 0.68) * mix(0.88, 1.1, jit2));
        albedo = mix(glass, spandrel, frame);
        r2Rough = mix(0.1, 0.5, frame);
        r2Metal = mix(0.55, 0.1, frame);
      } else {
        // MASONRY: brick, stone or panel wall with punched windows. The textures give the wall its grain
        // (luminance detail around 1, contrast halved), the class tint its colour (JUDGE round 0: tan / brown /
        // brick about #8A7560 #A08770 #7A5A48, limestone about #B8AE9C).
        vec2 uv = vec2(s, realY);
        vec3 tint;
        float detail;
        float cell;
        const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
        if (kind < 0.5) {
          detail = dot(texture2D(uBrickMap, uv / 3.2).rgb, LUM) / 0.057;
          tint = jit < 0.35 ? vec3(0.48, 0.35, 0.28) : jit < 0.7 ? vec3(0.54, 0.40, 0.31) : vec3(0.43, 0.33, 0.28); // #7A5A48 …
          cell = 3.4;
        } else if (kind < 1.5) {
          detail = dot(texture2D(uStoneMap, uv / 6.0).rgb, LUM) / 0.095;
          tint = jit < 0.5 ? vec3(0.72, 0.68, 0.61) : vec3(0.63, 0.53, 0.44);                                    // #B8AE9C, #A08770
          cell = 3.0;
        } else {
          detail = dot(texture2D(uPanelMap, uv / 9.0).rgb, LUM) / 0.125;
          tint = jit < 0.5 ? vec3(0.76, 0.74, 0.70) : vec3(0.54, 0.46, 0.38);                                    // light panel, #8A7560
          cell = 2.8;
        }
        vec3 wall = r2Lin(tint * mix(0.9, 1.1, jit2)) * clamp(mix(1.0, detail, 0.5), 0.6, 1.4);
        float bay = s / cell;
        float win = r2Pulse(bay, 0.22, 0.56, fwidth(bay)) * r2Pulse(fy, 0.28, 0.5, dS.y);
        win *= step(1.0, fy);                                                         // no windows on the ground floor
        vec3 glass = r2Lin(vec3(0.20, 0.23, 0.26));
        albedo = mix(wall, glass, win);
        r2Rough = mix(0.88, 0.12, win);
        // Ground floor: storefronts, darker; a faint base darkening like the night shader's.
        albedo *= mix(0.7, 1.0, smoothstep(0.6, 1.0, fy));
      }
      albedo *= 1.0 - 0.08 * clamp(1.0 - (y / max(vR2Height, 1.0)) / 0.15, 0.0, 1.0);
    }
    diffuseColor.rgb = albedo;
  }
`

function patchDay(shader: THREE.WebGLProgramParametersWithUniforms, shared: SharedBuildingUniforms, own: Record<string, THREE.IUniform>) {
  Object.assign(shader.uniforms, shared, own, roofProjection)
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${DAY_VERTEX_PARS}`)
    .replace("#include <beginnormal_vertex>", /* glsl */ `
      vec3 objectNormal = r2RotY(aMeta.x) * normal;
      #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
      #endif`)
    .replace("#include <begin_vertex>", `${placement("aMeta.y * uVScale", true)}
      // Facade coordinates: faces with a local ±x normal span the depth (aBox.w), the others the width.
      bool r2XFace = abs(normal.x) > 0.5;
      vR2World = (modelMatrix * vec4(transformed, 1.0)).xz;
      vR2Top = normal.y > 0.5 ? 1.0 : 0.0;
      vR2Height = r2H;
      vR2Facade = floor(aRoof.a * 255.0 + 0.5);
      vR2Roof = aRoof.rgb;
      vR2Seed = fract(sin(dot(aBox.xy, vec2(12.9898, 78.233))) * 43758.5453) * 97.0;
      if (vR2Top > 0.5) {
        vR2Size = aBox.zw;
        vR2P = vec3((position.x + 0.5) * aBox.z, (position.z + 0.5) * aBox.w, 0.0);
      } else {
        vR2Size = vec2(r2XFace ? aBox.w : aBox.z, 0.0);
        vR2P = vec3(r2XFace ? (position.z + 0.5) * aBox.w : (position.x + 0.5) * aBox.z, position.y * r2H, 0.0);
      }`)
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${DAY_FRAGMENT_PARS}`)
    // The HDRI only reflects (glass, windows): the hemisphere light is the diffuse fill (config.ts calibration).
    .replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", ""))
    .replace("#include <map_fragment>", DAY_FRAGMENT_MAP)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = r2Rough;")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = r2Metal;")
}

function patchDepth(shader: THREE.WebGLProgramParametersWithUniforms, shared: SharedBuildingUniforms, own: Record<string, THREE.IUniform>) {
  Object.assign(shader.uniforms, shared, own)
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${PLACEMENT_PARS}\nuniform float uShadowVScale;`)
    .replace("#include <begin_vertex>", placement("aMeta.y * min(uVScale, uShadowVScale)", false))
}

const loader = { promise: null as Promise<{ brick: THREE.Texture; stone: THREE.Texture; panel: THREE.Texture; env: THREE.Texture }> | null }

/** The day material pair. `shared` = the night material's uniform objects (same references). */
export function createDayBuildingsMaterial(shared: SharedBuildingUniforms): DayBuildings {
  const blank = new THREE.DataTexture(new Uint8Array([128, 110, 100, 255]), 1, 1)
  blank.colorSpace = THREE.SRGBColorSpace
  blank.needsUpdate = true
  const own = {
    uBrickMap: { value: blank as THREE.Texture },
    uStoneMap: { value: blank as THREE.Texture },
    uPanelMap: { value: blank as THREE.Texture },
    uFloorH: { value: DAY.facade.floorM as number },
    uVScaleF: { value: 1 },
    uShadowVScale: { value: DAY.shadow.heightScale as number },
  }
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: DAY.env.intensity })
  material.toneMapped = false
  material.onBeforeCompile = shader => patchDay(shader, shared, own)
  material.customProgramCacheKey = () => "r2-day-buildings-1"
  // Storey height follows the vertical scale (× max(1, vs × floorStretch)); kept in sync before each draw.
  material.onBeforeRender = () => {
    const vs = Math.max(shared.uVScale.value, 1e-3)
    own.uVScaleF.value = vs
    own.uFloorH.value = DAY.facade.floorM * Math.max(1, vs * DAY.facade.floorStretch)
  }
  const depthMaterial = new THREE.MeshDepthMaterial()
  depthMaterial.onBeforeCompile = shader => patchDepth(shader, shared, own)
  depthMaterial.customProgramCacheKey = () => "r2-day-buildings-depth-1"

  return {
    material,
    depthMaterial,
    async load(gl) {
      loader.promise ??= (async () => {
        const tl = new THREE.TextureLoader()
        const tex = async (url: string) => {
          const t = await tl.loadAsync(url)
          t.colorSpace = THREE.SRGBColorSpace
          t.wrapS = t.wrapT = THREE.RepeatWrapping
          t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
          return t
        }
        const [brick, stone, panel, hdr] = await Promise.all([
          tex(DAY.textures.brick), tex(DAY.textures.stone), tex(DAY.textures.panel), new HDRLoader().loadAsync(DAY.env.url),
        ])
        hdr.mapping = THREE.EquirectangularReflectionMapping
        const pmrem = new THREE.PMREMGenerator(gl)
        const env = pmrem.fromEquirectangular(hdr).texture
        pmrem.dispose()
        hdr.dispose()
        return { brick, stone, panel, env }
      })()
      const t = await loader.promise
      own.uBrickMap.value = t.brick
      own.uStoneMap.value = t.stone
      own.uPanelMap.value = t.panel
      material.envMap = t.env
      material.needsUpdate = true
    },
    dispose() {
      material.dispose()
      depthMaterial.dispose()
      blank.dispose()
    },
  }
}

/**
 * The ROOF chunk in TILE order (Buildings.tsx binds records tile by tile: tiles.order[j] = the city.bin
 * index of tile record j), count × 4 uint8: roof sRGB + facade class. Without a ROOF chunk: a neutral
 * roof and a class from the height alone.
 */
export function dayRoofsInTileOrder(city: CityData, tiles: CityTiles): Uint8Array {
  const { order, count, data } = tiles
  const out = new Uint8Array(count * 4)
  const roof = city.roof
  for (let j = 0; j < count; j++) {
    if (roof) out.set(roof.subarray(order[j] * 4, order[j] * 4 + 4), j * 4)
    else {
      out.set([150, 150, 146], j * 4)
      out[j * 4 + 3] = data[j * 8 + 5] >= 60 ? ROOF_FACADE.glass : ROOF_FACADE.brick
    }
  }
  return out
}

/**
 * R2-LOCAL wiring (Lane I reconciles with R1's theme hook in Buildings.tsx). Call it in CityBuildings
 * AFTER its own useFrame, so this frame-callback runs after the night material assignment:
 *   useDayBuildings({ city, tiles, whole, parts: parts.map(p => p.mesh), uniforms: u })
 * By day it: attaches aRoof to every building geometry (once), compiles the day material off the main
 * thread, swaps it onto the drawn meshes, adds the layer-1 shadow caster, and restores the night material
 * (whatever Buildings.tsx had assigned) when the theme goes back to dark.
 */
export function useDayBuildings({ city, tiles, whole, parts, uniforms }: {
  city: CityData
  tiles: CityTiles
  whole: THREE.Mesh
  parts: THREE.Mesh[]
  /** The night ShaderMaterial's uniforms (uVScale, uRise, uHideReplaced are shared by reference). */
  uniforms: Record<string, THREE.IUniform>
}) {
  const { gl, camera, scene } = useThree()
  const st = useRef<{ day: DayBuildings | null; caster: THREE.Mesh | null; ready: boolean; started: boolean; night: THREE.Material | null }>(
    { day: null, caster: null, ready: false, started: false, night: null })

  useEffect(() => {
    const s = st.current
    return () => {
      s.caster?.removeFromParent()
      s.day?.dispose()
      s.day = null; s.caster = null; s.ready = false; s.started = false
    }
  }, [city, tiles, whole])

  useFrame(() => {
    const s = st.current
    const isDay = themeUniforms.uDay.value > 0.5
    if (isDay && !s.started) {
      s.started = true
      const day = createDayBuildingsMaterial({ uVScale: uniforms.uVScale, uRise: uniforms.uRise, uHideReplaced: uniforms.uHideReplaced })
      s.day = day
      // aRoof on the whole mesh and every tile (views of one tile-ordered array).
      const roofs = dayRoofsInTileOrder(city, tiles)
      whole.geometry.setAttribute("aRoof", new THREE.InstancedBufferAttribute(roofs, 4, true))
      for (let k = 0; k < parts.length; k++) {
        const start = tiles.tiles[k * TILE_FIELDS], n = tiles.tiles[k * TILE_FIELDS + 1]
        parts[k].geometry.setAttribute("aRoof", new THREE.InstancedBufferAttribute(roofs.subarray(start * 4, (start + n) * 4), 4, true))
      }
      // The shadow caster: the whole city's geometry, drawn only by the sun's shadow camera (layer 1).
      const caster = new THREE.Mesh(whole.geometry, day.material)
      caster.customDepthMaterial = day.depthMaterial
      caster.castShadow = true
      caster.frustumCulled = false
      caster.matrixAutoUpdate = false
      caster.layers.set(1)
      caster.visible = false
      whole.parent?.add(caster)
      s.caster = caster
      // At an idle moment (the HDRI parse + PMREM and the textures stay out of the first paint's way).
      new Promise<void>(res => { whenIdle(res, 1500) }).then(() => day.load(gl)).then(() => {
        if (s.day !== day) return
        // Compile against the real scene (its lights and fog) off the main thread, then swap.
        const shown = whole.visible, mat = whole.material
        whole.material = day.material
        whole.visible = true
        const done = gl.compileAsync(whole, camera, scene)
        whole.visible = shown
        whole.material = mat
        done.catch(() => {}).then(() => { if (s.day === day) s.ready = true })
      }).catch(() => {})
    }
    const day = s.day
    if (!day) return
    const on = isDay && s.ready
    // The shadows move while the buildings rise, and when the caster appears / goes.
    if (on && (uniforms.uRise.value < 1 || !s.caster?.visible)) dayShadow.dirty = true
    if (s.caster) s.caster.visible = on
    const all = [whole, ...parts]
    if (on) {
      if (whole.material !== day.material) s.night = whole.material as THREE.Material
      for (const m of all) {
        if (m.visible) m.material = day.material
        m.receiveShadow = true
      }
    } else if (whole.material === day.material && s.night) {
      // Back to night: Buildings.tsx re-assigns the tiles every frame; the whole mesh only at mount.
      whole.material = s.night
      for (const m of parts) if (m.material === day.material) m.material = s.night
    }
  })
}
