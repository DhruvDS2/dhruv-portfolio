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
//
// Crown lights (C3, lights.ts): a light slot rides in aStyle.y (part + PART_STRIDE × slot);
// crownLight() draws flood bands, spires + beacon, chamfer edges and chevrons keyed to the
// model's real heights. Theme: uDay (theme.ts, 0 night / 1 day) mixes the body colours to the
// light palette and fades the crown lights to DAY_LIGHT.
// Glow: since the REALISM RUN (R1) the night bloom (NightBloom.tsx) thresholds the whole frame, so the crowns
// only need to be bright; the { glow } source variant below is unused (kept for C3's history, never compiled).
// Fog (C2's scene fog, shaders/fog.ts): the main material opts in (fog: true) so the bodies fade
// like the boxes around them; the crown lights are mixed in AFTER the fog (lights carry through
// haze, and the skyline reads at the top of the view, like the unfogged bloom).
import { WINDOW_COMMON_GLSL, WINDOW_LIGHTS_GLSL } from "../shaders/windows"
import { FOG_FRAGMENT, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX } from "../shaders/fog"
import { PART, PART_STRIDE } from "./mesh"
import type { ModelSpec } from "./models"
import { SPIRE_MIN_PX, packLight } from "./lights"

const f = (v: number) => {
  const s = String(Number(v.toFixed(5)))
  return s.includes(".") || s.includes("e") ? s : `${s}.0`
}

/** Display-space (sRGB byte / 255) GLSL vec3 of a hex colour, like every city colour. */
const hexVec3 = (hex: string) => {
  const v = parseInt(hex.replace("#", ""), 16)
  return `vec3(${[(v >> 16) & 255, (v >> 8) & 255, v & 255].map(c => f(c / 255)).join(", ")})`
}

/** Crown light tables: per model the index of its first light; per light colour, A, B, glow. */
function lightTables(specs: ModelSpec[]) {
  const nM = Math.max(1, specs.length)
  const base: number[] = []
  const col: string[] = [], a: string[] = [], b: string[] = [], c: string[] = [], glow: string[] = []
  for (const s of specs) {
    base.push(col.length)
    for (const l of s.lights ?? []) {
      const p = packLight(l)
      col.push(hexVec3(l.color))
      a.push(`vec4(${p.a.map(f).join(", ")})`)
      b.push(`vec4(${p.b.map(f).join(", ")})`)
      c.push(`vec4(${p.c.map(f).join(", ")})`)
      glow.push(f(l.glow))
    }
  }
  const nL = Math.max(1, col.length)
  if (col.length === 0) { col.push("vec3(0.0)"); a.push("vec4(0.0)"); b.push("vec4(0.0)"); c.push("vec4(0.0)"); glow.push("0.0") }
  if (base.length === 0) base.push(0)
  return /* glsl */ `
  const int LM_LIGHT_BASE[${nM}] = int[${nM}](${base.join(", ")});
  const vec3 LM_LIGHT_COL[${nL}] = vec3[${nL}](${col.join(", ")});
  const vec4 LM_LIGHT_A[${nL}] = vec4[${nL}](${a.join(", ")});
  const vec4 LM_LIGHT_B[${nL}] = vec4[${nL}](${b.join(", ")});
  const vec4 LM_LIGHT_C[${nL}] = vec4[${nL}](${c.join(", ")});
  const float LM_LIGHT_GLOW[${nL}] = float[${nL}](${glow.join(", ")});
  `
}

/** GLSL const tables indexed by model (aStyle.x), built from the placed models' specs. */
function tables(specs: ModelSpec[]) {
  const n = Math.max(1, specs.length)
  const pad = <T,>(arr: T[], d: T) => (arr.length ? arr : [d])
  const dens = pad(specs.map(s => f(s.windows.density)), "0.0")
  const grid = pad(specs.map(s => s.windows.grid ? `vec3(${s.windows.grid.map(f).join(", ")})` : "WINDOW_GRID"), "WINDOW_GRID")
  const boost = pad(specs.map(s => s.windows.boost ? `vec3(${s.windows.boost.map(f).join(", ")})` : "vec3(0.0, 0.0, 1.0)"), "vec3(0.0, 0.0, 1.0)")
  const warm = pad(specs.map(s => s.windows.warm ? `vec3(${s.windows.warm.map(f).join(", ")})` : "vec3(0.0)"), "vec3(0.0)")
  const type = pad(specs.map(s => f(s.windows.type ?? 0)), "0.0")
  return /* glsl */ `
  const float LM_DENSITY[${n}] = float[${n}](${dens.join(", ")});
  const vec3 LM_GRID[${n}] = vec3[${n}](${grid.join(", ")});
  const vec3 LM_BOOST[${n}] = vec3[${n}](${boost.join(", ")});
  const vec3 LM_WARM[${n}] = vec3[${n}](${warm.join(", ")});
  const float LM_TYPE[${n}] = float[${n}](${type.join(", ")});
  `
}

export function landmarkVertexShader() {
  return /* glsl */ `
  attribute vec4 aSite;   // model origin x, z (L2 group space), roof metres, rise delay
  attribute vec3 aFace;   // window face: x, z of a point on its centre line, half width (0 = unbounded; < 0 = unbounded, |z| for crown edges)
  attribute vec2 aStyle;  // model index, part + ${PART_STRIDE} × crown light slot
  uniform float uRise;
  uniform float uVScale;
  uniform float uMinPxScale; // × SPIRE_MIN_PX (the glow source draws at half resolution: 2)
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
  flat varying int vLight;
  ${WINDOW_COMMON_GLSL}
  ${FOG_PARS_VERTEX}

  void main() {
    // Rise intro, identical to the boxes (same uRise clock and stagger).
    float progress = clamp((uRise - aSite.w * 0.6) / 0.4, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);
    vec3 pos = position;
    pos.y *= uVScale * eased;
    // Lit masts (C3) at least SPIRE_MIN_PX wide on screen: push their thin top out from the
    // model's axis (aSite.xy, where both spires stand). Identical in the glow source's program.
    int ps0 = int(aStyle.y + 0.5);
    float ppu = length(uWinScreenX) * winDepthScale((modelViewMatrix * vec4(pos, 1.0)).xyz); // framebuffer px per world unit (0 before the first frame)
    if (ppu > 1e-6 && ps0 >= ${PART_STRIDE} && ps0 - (ps0 / ${PART_STRIDE}) * ${PART_STRIDE} == ${PART.mast}) {
      vec2 off = pos.xz - aSite.xy;
      float r = length(off);
      float minR = 0.5 * ${f(SPIRE_MIN_PX)} * uMinPxScale * uWinPanePx / ppu;
      if (r > 1e-4 && r < minR) pos.xz = aSite.xy + off * (minR / r);
    }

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
    int ps = int(aStyle.y + 0.5);
    vLight = ps / ${PART_STRIDE};
    vPart = ps - vLight * ${PART_STRIDE};
    vSeed = windowSeed(origin);
    vWinP = vPart == ${PART.mast} ? 0.0 : windowDensity(aSite.z, origin, 0.0) * smoothstep(0.85, 1.0, eased);

    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    ${FOG_VERTEX}
  }
`
}

/**
 * `glow`: the bloom source variant; per placed model (same order as `specs`), whether it may glow
 * (LANDMARK_GLOW.ids): every other model draws black there (it still occludes).
 */
export function landmarkFragmentShader(specs: ModelSpec[], opts: { glow?: readonly boolean[] } = {}) {
  const glowModel = specs.map((_, i) => (opts.glow?.[i] ? "1.0" : "0.0"))
  return /* glsl */ `
  ${opts.glow ? `#define LM_GLOW
  const float LM_GLOW_MODEL[${Math.max(1, specs.length)}] = float[${Math.max(1, specs.length)}](${(glowModel.length ? glowModel : ["0.0"]).join(", ")});` : ""}
  uniform vec3 uTop;
  uniform vec3 uTopTall;
  uniform vec3 uSideA;
  uniform vec3 uSideB;
  uniform vec3 uTopDay;     // THEME.light (uDay = 1)
  uniform vec3 uTopTallDay;
  uniform vec3 uSideADay;
  uniform vec3 uSideBDay;
  uniform float uDay;       // theme.ts: 0 night, 1 day
  ${FOG_PARS_FRAGMENT}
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
  flat varying int vLight;
  ${WINDOW_LIGHTS_GLSL}
  ${tables(specs)}
  ${lightTables(specs)}

  const float BASE_FRAC = 0.15;
  const float BASE_DARK = 0.08;
  const float CROWN_LIFT = 0.4;    // crown faces: this far from their tone toward topTall
  const float CROWN_DENSITY = 2.5; // × window density on the crown: a few lit pixels
  const float FIN_SPACING_M = 3.0; // 270 Park's vertical fins (estimated from the photo)
  const float FIN_WIDTH = 0.28;    // share of a fin bay that catches light
  const float FIN_LIFT = 0.22;
  const float GRID_FRAME = 0.35;   // 432 Park: frame share of each 15 ft 6 in bay (10 ft openings)
  const float GRID_LIFT = 0.4;
  const float DAY_LIGHT = 0.06;    // crown lights in daytime (uDay = 1): near-off
  const float BEACON_BLINK = 0.35; // One WTC's beacon dips this far …
  const float BEACON_PERIOD_S = 2.4; // … once per period (uWinTime: frozen under reduced motion)

  // An anti-aliased stripe (1 inside, 0 outside, width w of each unit cell along x) that fades
  // to its mean coverage once the cells get too small on screen.
  float stripe(float x, float w) {
    float fw = fwidth(x);
    float d = abs(fract(x) - 0.5);
    float s = 1.0 - smoothstep(0.5 * w - fw, 0.5 * w + fw, d);
    return mix(s, w, smoothstep(0.25, 0.6, fw));
  }

  // Crown light li on this fragment → (display colour, amount). u: metres across the face from
  // its centre line, hw: the face's half width (m), lit: the face's light-side factor, dH / dU:
  // screen derivatives of vHM and u (taken in uniform control flow by main()).
  vec4 crownLight(int li, vec3 n, float u, float hw, float lit, vec2 dH, vec2 dU) {
    vec4 A = LM_LIGHT_A[li];          // kind, intensity, y0, y1 (metres)
    vec4 B = LM_LIGHT_B[li];          // kind params (lights.ts packLight)
    int kind = int(A.x + 0.5);
    float span = max(A.w - A.z, 1e-3);
    float h = (vHM - A.z) / span;
    bool side = abs(n.y) < 0.5;
    float amt = 0.0;
    vec3 col = LM_LIGHT_COL[li] * (0.86 + 0.14 * lit);
    if (kind == 1) {                  // flood: a band on the side faces, sharp edges, piers
      if (!side) return vec4(0.0);
      float fh = abs(dH.x) + abs(dH.y);
      float band = smoothstep(A.z - fh, A.z + fh, vHM) * (1.0 - smoothstep(A.w - fh, A.w + fh, vHM));
      amt = band * mix(B.w, B.x, clamp(h, 0.0, 1.0));
      if (B.y > 0.0) amt *= 1.0 - LM_LIGHT_C[li].x * stripe(u / B.y, B.z);
    } else if (kind == 2) {           // spire: every face, ramping up to the tip; beacon on top
      float r = clamp(h, 0.0, 1.0);
      amt = mix(B.x, 1.0, r * r);
      if (B.y > 0.0 && vHM >= A.w - B.y) {
        float beacon = 1.0 - B.z * BEACON_BLINK * (0.5 - 0.5 * cos(uWinTime * 6.2831853 / BEACON_PERIOD_S));
        return vec4(vec3(1.0), beacon * A.y);
      }
    } else if (kind == 3) {           // edge: ~1 px line along a triangle's two slanted edges
      if (n.y > 0.95) return vec4(0.0);
      float v = clamp(h, 0.0, 1.0);
      float w = B.x > 0.0 ? hw * (1.0 - v) : hw * v;
      float d = w - abs(u);                                       // metres inside the edge
      vec2 dd = (B.x > 0.0 ? -hw : hw) / span * dH - sign(u) * dU;
      float px = d / max(abs(dd.x) + abs(dd.y), 1e-5);            // framebuffer px inside the edge
      float lw = B.y * uWinPanePx;
      amt = (1.0 - smoothstep(lw - 0.5, lw + 0.5, px)) * step(0.0, d);
      // R1: the lit glass between the edges, brighter toward the top, behind vertical mullions.
      if (B.z > 0.0) {
        float fill = B.z * mix(0.75, 1.0, v);
        if (B.w > 0.0) fill *= 1.0 - LM_LIGHT_C[li].x * stripe(u / B.w + 0.5, 0.3);
        amt = max(amt, fill);
      }
    } else if (kind == 4) {           // chevron: one per face on each ring's wall
      if (!side) return vec4(0.0);
      float ring = clamp(h, 0.0, 0.99999) * B.x;
      float fr = fract(ring);
      float vw = fr / B.y;                                        // 0..1 up the ring's wall
      float x = clamp(abs(u) / max(hw, 1e-3), 0.0, 1.0);
      float dl = vw - (0.15 + 0.7 * (1.0 - x));                   // + above / − below the chevron
      vec2 ddl = dH * (B.x / (span * B.y)) + (0.7 / max(hw, 1e-3)) * sign(u) * dU;
      float fw = abs(ddl.x) + abs(ddl.y);
      float halfT = 0.5 * B.z;
      float stroke = 1.0 - smoothstep(halfT - fw, halfT + fw, abs(dl));
      float fill = B.w * (1.0 - smoothstep(-fw, fw, dl));
      // Too small to resolve → its mean coverage (no shimmer at the overview).
      // R1: unresolved, the crown reads as one bright gold-white spot (as it does in night aerials), not as
      // the chevrons' mean coverage (~0.56, which left it too dim to see at the overview).
      amt = mix(max(stroke, fill), 0.92, smoothstep(0.25, 0.6, fw / max(B.z, 1e-3)));
      amt *= step(fr, B.y);                                       // walls only, shoulders stay steel
    }
    return vec4(col, amt * A.y);
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    bool top = n.y > 0.5;
    vec2 nxz = dot(n.xz, n.xz) > 1e-8 ? normalize(n.xz) : vec2(1.0, 0.0);
    vec2 t = vec2(-nxz.y, nxz.x);
    float u = dot(vWorldPos.xz - vFaceO, t); // metres across the face from its centre line
    float hw = abs(vFaceHalfW);
    float lit = top ? 1.0 : smoothstep(-0.35, 0.35, dot(nxz, uLightXZ));
    vec2 dH = vec2(dFdx(vHM), dFdy(vHM));
    vec2 dU = vec2(dFdx(u), dFdy(u));

  #ifdef LM_GLOW
    // Bloom source: the crown light alone, faded by day; everything else black (still occludes).
    vec3 glow = vec3(0.0);
    if (vLight > 0 && LM_GLOW_MODEL[vModel] > 0.5) {
      int li = LM_LIGHT_BASE[vModel] + vLight - 1;
      vec4 e = crownLight(li, n, u, hw, lit, dH, dU);
      glow = e.rgb * (e.a * LM_LIGHT_GLOW[li] * (1.0 - uDay));
    }
    gl_FragColor = vec4(glow, 1.0);
  #else
    vec3 cTop = mix(uTop, uTopDay, uDay);
    vec3 cTopTall = mix(uTopTall, uTopTallDay, uDay);
    vec3 color;
    if (top) {
      color = mix(cTop, cTopTall, clamp(vRoofM / uP90, 0.0, 1.0));
      if (vPart == ${PART.crown}) color = mix(color, cTopTall * 1.25, CROWN_LIFT);
    } else {
      color = mix(mix(uSideB, uSideBDay, uDay), mix(uSideA, uSideADay, uDay), lit);
      color *= 1.0 - BASE_DARK * clamp(1.0 - vY / BASE_FRAC, 0.0, 1.0);

      float density = vWinP * LM_DENSITY[vModel];
      if (vPart == ${PART.crown}) {
        color = mix(color, cTopTall, CROWN_LIFT);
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
      if (warm.z > 0.0 && vHM >= warm.x && vHM <= warm.y) color = mix(color, uWarm * 0.32, warm.z * (1.0 - uDay));

      vec4 win = windowLight(vWorldPos, n, vFaceO, max(vFaceHalfW, 0.0), vSeed, vRoofM, vStreetY,
                             uVScale, density, LM_GRID[vModel], LM_BOOST[vModel], LM_TYPE[vModel]);
      color = mix(color, win.rgb, win.a);
    }
    gl_FragColor = vec4(color, 1.0);
    ${FOG_FRAGMENT}
    if (vLight > 0) { // after the fog: the crowns carry through the haze
      vec4 e = crownLight(LM_LIGHT_BASE[vModel] + vLight - 1, n, u, hw, lit, dH, dU);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, e.rgb, clamp(e.a * mix(1.0, DAY_LIGHT, uDay), 0.0, 1.0));
    }
  #endif
  }
`
}
