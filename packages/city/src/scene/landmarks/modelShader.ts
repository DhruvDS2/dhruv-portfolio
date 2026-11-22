// Landmark model shader (Lane B, B5). The same look as the instanced boxes
// (shaders/buildings.ts): flat three-tone faces keyed off the world normal (top lerps
// top → topTall by height, sides sideA/sideB from uLightXZ), the −8% base darkening, colours
// from COLORS as sRGB uniforms, and part 2's window lights (shaders/windows.ts) on side faces.
//
// Differences from the boxes:
// - The geometry is pre-placed (non-instanced) with REAL metre heights; the vertex shader
//   scales y by verticalScale and corrects the normals for that scale (sloped faces stay right).
// - Per-model window settings (density, grid, height-range boost) and per-part touches:
//   crown = lighter tone + sparse lit pixels (Chrysler), fins = vertical fin texture (270 Park),
//   grid = regular frame texture + strict window grid (432 Park), mast = no windows.
// - Textures fade to their average once a stripe is under ~1.5 px (fwidth), so the default
//   view stays as quiet as the boxes (noise rule).
import { WINDOW_COMMON_GLSL, WINDOW_LIGHTS_GLSL } from "../shaders/windows"
import { PART } from "./mesh"
import type { ModelSpec } from "./models"

const f = (v: number) => {
  const s = String(Number(v.toFixed(5)))
  return s.includes(".") || s.includes("e") ? s : `${s}.0`
}

/** GLSL const tables indexed by model (aStyle.x), built from the placed models' specs. */
function tables(specs: ModelSpec[]) {
  const n = Math.max(1, specs.length)
  const pad = <T,>(arr: T[], d: T) => (arr.length ? arr : [d])
  const dens = pad(specs.map(s => f(s.windows.density)), "0.0")
  const grid = pad(specs.map(s => s.windows.grid ? `vec3(${s.windows.grid.map(f).join(", ")})` : "WINDOW_GRID"), "WINDOW_GRID")
  const boost = pad(specs.map(s => s.windows.boost ? `vec3(${s.windows.boost.map(f).join(", ")})` : "vec3(0.0, 0.0, 1.0)"), "vec3(0.0, 0.0, 1.0)")
  const warm = pad(specs.map(s => s.windows.warm ? `vec3(${s.windows.warm.map(f).join(", ")})` : "vec3(0.0)"), "vec3(0.0)")
  return /* glsl */ `
  const float LM_DENSITY[${n}] = float[${n}](${dens.join(", ")});
  const vec3 LM_GRID[${n}] = vec3[${n}](${grid.join(", ")});
  const vec3 LM_BOOST[${n}] = vec3[${n}](${boost.join(", ")});
  const vec3 LM_WARM[${n}] = vec3[${n}](${warm.join(", ")});
  `
}

export function landmarkVertexShader() {
  return /* glsl */ `
  attribute vec4 aSite;   // model origin x, z (L2 group space), roof metres, rise delay
  attribute vec3 aFace;   // window face: x, z of a point on its centre line, half width (0 = unbounded)
  attribute vec2 aStyle;  // model index, part
  uniform float uRise;
  uniform float uVScale;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vY;               // 0 at the ground, 1 at the main roof
  varying float vHM;              // height in real metres (unscaled)
  flat varying vec2 vFaceO;
  flat varying float vFaceHalfW;
  flat varying float vRoofM;
  flat varying float vStreetY;
  flat varying float vWinP;
  flat varying uint vSeed;
  flat varying int vModel;
  flat varying int vPart;
  ${WINDOW_COMMON_GLSL}

  void main() {
    // Rise intro, identical to the boxes (same uRise clock and stagger).
    float progress = clamp((uRise - aSite.w * 0.6) / 0.4, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);
    vec3 pos = position;
    pos.y *= uVScale * eased;

    // Normals under the y scale: inverse transpose of diag(1, s, 1).
    vec3 n = normal;
    n.y /= max(uVScale, 1e-3);
    vWorldNormal = normalize(mat3(modelMatrix) * n);

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vY = position.y / aSite.z;
    vHM = position.y;
    vStreetY = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y;
    vec2 origin = (modelMatrix * vec4(aSite.x, 0.0, aSite.y, 1.0)).xz;
    vFaceO = (modelMatrix * vec4(aFace.x, 0.0, aFace.y, 1.0)).xz;
    vFaceHalfW = aFace.z;
    vRoofM = aSite.z;
    vModel = int(aStyle.x + 0.5);
    vPart = int(aStyle.y + 0.5);
    vSeed = windowSeed(origin);
    vWinP = vPart == ${PART.mast} ? 0.0 : windowDensity(aSite.z, origin, 0.0) * smoothstep(0.85, 1.0, eased);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
}

export function landmarkFragmentShader(specs: ModelSpec[]) {
  return /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uTopTall;
  uniform vec3 uSideA;
  uniform vec3 uSideB;
  uniform vec3 uWarm;       // WINDOWS.warm (the ESB top's faint facade lift)
  uniform float uP90;
  uniform vec2 uLightXZ;
  uniform float uVScale;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vY;
  varying float vHM;
  flat varying vec2 vFaceO;
  flat varying float vFaceHalfW;
  flat varying float vRoofM;
  flat varying float vStreetY;
  flat varying float vWinP;
  flat varying uint vSeed;
  flat varying int vModel;
  flat varying int vPart;
  ${WINDOW_LIGHTS_GLSL}
  ${tables(specs)}

  const float BASE_FRAC = 0.15;
  const float BASE_DARK = 0.08;
  const float CROWN_LIFT = 0.4;    // crown faces: this far from their tone toward topTall
  const float CROWN_DENSITY = 2.5; // × window density on the crown: a few lit pixels
  const float FIN_SPACING_M = 3.0; // 270 Park's vertical fins (estimated from the photo)
  const float FIN_WIDTH = 0.28;    // share of a fin bay that catches light
  const float FIN_LIFT = 0.22;
  const float GRID_FRAME = 0.35;   // 432 Park: frame share of each 15 ft 6 in bay (10 ft openings)
  const float GRID_LIFT = 0.16;

  // An anti-aliased stripe (1 inside, 0 outside, width w of each unit cell along x) that fades
  // to its mean coverage once the cells get too small on screen.
  float stripe(float x, float w) {
    float fw = fwidth(x);
    float d = abs(fract(x) - 0.5);
    float s = 1.0 - smoothstep(0.5 * w - fw, 0.5 * w + fw, d);
    return mix(s, w, smoothstep(0.25, 0.6, fw));
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 color;
    if (n.y > 0.5) {
      color = mix(uTop, uTopTall, clamp(vRoofM / uP90, 0.0, 1.0));
      if (vPart == ${PART.crown}) color = mix(color, uTopTall * 1.25, CROWN_LIFT);
    } else {
      float lit = smoothstep(-0.35, 0.35, dot(normalize(n.xz), uLightXZ));
      color = mix(uSideB, uSideA, lit);
      color *= 1.0 - BASE_DARK * clamp(1.0 - vY / BASE_FRAC, 0.0, 1.0);

      vec2 t = normalize(vec2(-n.z, n.x));
      float u = dot(vWorldPos.xz - vFaceO, t); // metres across the face from its centre line
      float density = vWinP * LM_DENSITY[vModel];
      if (vPart == ${PART.crown}) {
        color = mix(color, uTopTall, CROWN_LIFT);
        density *= CROWN_DENSITY;
      } else if (vPart == ${PART.fins}) {
        color *= 1.0 + FIN_LIFT * stripe(u / FIN_SPACING_M, FIN_WIDTH);
      } else if (vPart == ${PART.grid}) {
        vec2 g = LM_GRID[vModel].xy;
        // Frame lines on the bay and floor boundaries (where windowLight's strict cells meet).
        float frame = max(stripe(u / g.x + 0.5, GRID_FRAME), stripe(vHM / g.y + 0.5, GRID_FRAME));
        color *= 1.0 + GRID_LIFT * frame;
      }
      vec3 warm = LM_WARM[vModel];
      if (warm.z > 0.0 && vHM >= warm.x && vHM <= warm.y) color = mix(color, uWarm * 0.32, warm.z);

      vec4 win = windowLight(vWorldPos, n, vFaceO, vFaceHalfW, vSeed, vRoofM, vStreetY,
                             uVScale, density, LM_GRID[vModel], LM_BOOST[vModel]);
      color = mix(color, win.rgb, win.a);
    }
    gl_FragColor = vec4(color, 1.0);
  }
`
}
