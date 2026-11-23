// The car's one material (REALISM RUN lane R4): three's MeshStandardMaterial, lit like lane R3's platform (its
// station environment map only: the fluorescent tubes reflect in the stainless; no direct or ambient city light
// underground; the same night/day tint), with the colour, metalness, roughness and emission picked per vertex
// by `aKind` (geometry.ts KIND) from small uniform tables. The lit interior, window band, head and marker
// lights are emissive (night: bright enough for R1's threshold bloom to catch; day ×0.7). Cab details show
// only on a cab end (instanced aCab). The door-leaf variant slides each leaf along its car (aSlide × uDoors).
import * as THREE from "three"
import { themeUniforms } from "../theme"
import { DOOR } from "./consist"
import { KIND, KINDS } from "./geometry"

interface KindLook { color: string; emit?: [string, number]; metal: number; rough: number }

/** Tuning (R4): sRGB colours, emissive colour × intensity (linear), metalness, roughness. */
export const CAR_LOOK: Readonly<Record<keyof typeof KIND, KindLook>> = {
  steel: { color: "#D9D7D0", metal: 0.78, rough: 0.33 },       // brushed stainless (weathered in the shader)
  glass: { color: "#1B2026", emit: ["#FFF0D0", 1.15], metal: 0.1, rough: 0.12 }, // the lit interior through the windows
  wall: { color: "#D8DBDE", emit: ["#FFF4DE", 0.5], metal: 0, rough: 0.6 },
  ceiling: { color: "#FFFFFF", emit: ["#FFF6E6", 1.45], metal: 0, rough: 0.5 }, // the light strips
  floor: { color: "#6E6963", emit: ["#FFF4DE", 0.1], metal: 0, rough: 0.85 },
  seat: { color: "#6E72B8", emit: ["#6E72B8", 0.4], metal: 0.1, rough: 0.45 }, // the R160's periwinkle benches
  dark: { color: "#16181B", metal: 0.2, rough: 0.7 },
  cabGlass: { color: "#0A0D11", emit: ["#26313C", 0.25], metal: 0.1, rough: 0.12 },
  sign: { color: "#050505", metal: 0, rough: 0.8 },
  headlight: { color: "#FFFFFF", emit: ["#FFF8EC", 2.4], metal: 0, rough: 0.3 },
  marker: { color: "#FFB347", emit: ["#FFB347", 1.3], metal: 0, rough: 0.3 },
  innerGlass: { color: "#0E1216", emit: ["#1A2128", 0.2], metal: 0.1, rough: 0.15 },
  leaf: { color: "#D2D0C8", metal: 0.74, rough: 0.35 },
  leafGlass: { color: "#1B2026", emit: ["#FFF0D0", 0.9], metal: 0.1, rough: 0.12 },
  roof: { color: "#9A9EA3", metal: 0.6, rough: 0.5 },
  gasket: { color: "#7D6A48", metal: 0.1, rough: 0.6 },          // the gold-brown window rubber
  flagRed: { color: "#B22234", metal: 0, rough: 0.6 },
  flagWhite: { color: "#EDEDED", metal: 0, rough: 0.6 },
  flagBlue: { color: "#3C3B6E", metal: 0, rough: 0.6 },
  pole: { color: "#E2E4E6", emit: ["#FFF4DE", 0.35], metal: 0.7, rough: 0.2 },
}
/** Emission × this by day (themeUniforms.uDay = 1); night 1. */
export const DAY_EMIT = 0.7

function tables() {
  const color: THREE.Vector3[] = [], emit: THREE.Vector3[] = [], mr: THREE.Vector2[] = []
  const c = new THREE.Color()
  for (const [name, k] of Object.entries(KIND) as [keyof typeof KIND, number][]) {
    const look = CAR_LOOK[name]
    c.set(look.color)
    color[k] = new THREE.Vector3(c.r, c.g, c.b)
    if (look.emit) { c.set(look.emit[0]); emit[k] = new THREE.Vector3(c.r, c.g, c.b).multiplyScalar(look.emit[1]) }
    else emit[k] = new THREE.Vector3()
    mr[k] = new THREE.Vector2(look.metal, look.rough)
  }
  for (let i = 0; i < KINDS; i++) { color[i] ??= new THREE.Vector3(1, 0, 1); emit[i] ??= new THREE.Vector3(); mr[i] ??= new THREE.Vector2(0, 1) }
  return { color, emit, mr }
}

export interface CarUniforms {
  uKindColor: { value: THREE.Vector3[] }
  uKindEmit: { value: THREE.Vector3[] }
  uKindMR: { value: THREE.Vector2[] }
  uEmit: { value: number }
  uDoors: { value: number }
  uSlideM: { value: number }
}

export function carUniforms(): CarUniforms {
  const t = tables()
  return {
    uKindColor: { value: t.color }, uKindEmit: { value: t.emit }, uKindMR: { value: t.mr },
    uEmit: { value: 1 }, uDoors: { value: 0 }, uSlideM: { value: DOOR.slideM },
  }
}

/** The station light's tint (linear RGB × intensity), as the platform's (R3, platform/materials.ts). */
const STATION_TINT = { night: "vec3(1.00, 0.90, 0.76) * 0.98", day: "vec3(0.93, 0.97, 1.04) * 1.35" }

/** `leaves`: the door-leaf variant (instanced aSlide) instead of the body (instanced aCab). */
export function createCarMaterial(u: CarUniforms, leaves: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.4 })
  m.fog = false
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.uniforms.uDay = themeUniforms.uDay
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
attribute float aKind;
attribute float aEnd;
${leaves ? "attribute float aSlide;\nuniform float uDoors;\nuniform float uSlideM;" : "attribute vec2 aCab;"}
varying float vKind;
varying vec3 vCarPos;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
float kindV = aKind;
${leaves
    ? "transformed.x += aSlide * uDoors * uSlideM;"
    : `float cabV = aEnd > 0.5 ? aCab.x : (aEnd < -0.5 ? aCab.y : 1.0);
if (cabV < 0.5) {
  if (abs(kindV - ${KIND.cabGlass}.0) < 0.5) kindV = ${KIND.dark}.0;
  else if (abs(kindV - ${KIND.sign}.0) < 0.5 || abs(kindV - ${KIND.headlight}.0) < 0.5 || abs(kindV - ${KIND.marker}.0) < 0.5) kindV = ${KIND.steel}.0;
}`}
vKind = kindV;
vCarPos = position;`)
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform vec3 uKindColor[${KINDS}];
uniform vec3 uKindEmit[${KINDS}];
uniform vec2 uKindMR[${KINDS}];
uniform float uEmit;
varying float vKind;
varying vec3 vCarPos;`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `int kindI = int(vKind + 0.5);
vec4 diffuseColor = vec4( uKindColor[kindI], opacity );
if (kindI == ${KIND.steel} || kindI == ${KIND.leaf}) {
  // Weathering (the reference car): faint vertical streaks and grime darkening towards the skirt.
  float cell = floor(vCarPos.x * 7.0 + vCarPos.z * 3.0);
  float h = fract(sin(cell * 91.7) * 43758.5453);
  float run = smoothstep(0.0, 1.0, fract(vCarPos.x * 2.3 + h)) * 0.06;
  diffuseColor.rgb *= (0.93 + 0.08 * h - run * step(vCarPos.y, 2.0 + h)) * mix(0.8, 1.0, smoothstep(0.9, 2.3, vCarPos.y));
}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = uKindMR[kindI].y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = uKindMR[kindI].x;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += uKindEmit[kindI] * uEmit;`)
      // Station light only: the environment map (IBL) tinted night/day; no ambient, no direct (city) light.
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin
        .replace("getAmbientLightIrradiance( ambientLightColor )", "vec3( 0.0 )"))
      .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
{ vec3 stTint = mix(${STATION_TINT.night}, ${STATION_TINT.day}, uDay); iblIrradiance *= stTint; radiance *= stTint; }`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
reflectedLight.directDiffuse = vec3( 0.0 ); reflectedLight.directSpecular = vec3( 0.0 );`)
    shader.fragmentShader = "uniform float uDay;\n" + shader.fragmentShader
  }
  m.customProgramCacheKey = () => (leaves ? "r4-car-leaves" : "r4-car-body")
  return m
}
