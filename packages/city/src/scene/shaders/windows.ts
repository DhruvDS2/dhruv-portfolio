// Window lights (v1 part 2; DESIGN.md §1: small, dim, pixel-sharp, no glow). Procedural,
// inside the existing building shader: zero extra draw calls. All numbers live in
// WINDOWS (constants.ts).
//
// Reuse (part 3, hand-built landmark models, non-instanced):
//   vertex   ${WINDOW_COMMON_GLSL}  → windowSeed(originXZ), windowDensity(heightM, originXZ, outer)
//   fragment ${WINDOW_LIGHTS_GLSL}  → windowLight(...) (includes the common chunk)
//   material uniforms: { ...createWindowUniforms() }, or share one object between materials
//   per frame: updateWindowUniforms(u, renderer, camera, streetY, time), e.g. in onBeforeRender
//
//   vec4 windowLight(
//     vec3 worldPos,     // fragment world position
//     vec3 worldNormal,  // normalized; only near-horizontal normals (side faces) get windows
//     vec2 originXZ,     // building origin, world xz: columns are centred on it
//     float faceHalfW,   // half the face's width (world units); ≤ 0 = unbounded, no corner margins
//     uint seed,         // per building: windowSeed(originXZ), or any constant
//     float heightM,     // roof height in metres (the last half floor stays dark)
//     float streetY,     // world y of the building's base
//     float vScale,      // verticalScale × UNITS_PER_METRE
//     float density,     // lit share 0..1: windowDensity(...) × any landmark multiplier
//     vec3 grid,         // (cellM, floorM, strict): WINDOW_GRID is the default. strict = 1 tiles
//                        //   the face exactly (cell width adjusted to whole columns) and drops the
//                        //   per-window brightness jitter (432 Park)
//     vec3 boost)        // (fromM, toM, factor): brightness × factor for windows between those
//                        //   heights (ESB top floors); vec3(0, 0, 1) = none. Capped below white.
//   → vec4(sRGB colour, amount): colour = mix(faceColour, rgb, amount)
//
// How a pane stays pixel-sharp (the default view is ~0.09 px per metre, so a 4 m window
// is ~0.3 px wide):
//  1. Face coordinates in cells: u across the face (world xz along the face tangent, columns
//     centred on the face), v in floors up from streetY.
//  2. The camera is orthographic, so a face maps to the framebuffer by one constant 2×2
//     matrix, built from uWinScreenX/Y (camera right/up × px per unit). No derivatives:
//     nothing breaks at face edges.
//  3. LOD: per axis, the smallest power-of-two block of cells that is ≥ uWinMinPx
//     (WINDOWS.minBlockPx × DPR) apart on screen. A block is lit with the window
//     probability, so the lit share is the same at every zoom.
//  4. A block is drawn as ONE pane: its representative window's, sized max(1 px, its real
//     size), rounded to whole pixels and snapped to the pixel grid, kept inside its block.
//     Hard edges, no blur.
//  5. The representative is found by walking down the face's zoom staircase (as you zoom
//     in, the per-axis LOD steps down in a fixed order, because the ratio of the two
//     axes' screen sizes doesn't change with an ortho zoom). A block's representative is
//     also its chosen child's, so zooming in resolves a lit dot into its own window and the
//     dot never jumps; new panes appear only in the other children.
//
// Flicker: each window has a random epoch (WINDOWS.epochS); at each epoch end it re-rolls
// its state with the same probability, fading over WINDOWS.fadeS. uWinTime is frozen under
// reduced motion.
//
// City final run (lane C2, decision 5: "about 35–40% lit, mostly warm with a few cool"):
//  - The lit share is THEME[theme].windowsLit (dark 0.38, light 0.05), mixed by themeUniforms.uDay
//    into uWinLit every frame; tall towers a little more, low blocks a little less (× FACADE.heightMix).
//    At the default view it is × WINDOWS.lowZoomDensity (the overview stays a city, not a speckle),
//    rising to × 1 by WINDOWS.fullZoom; close-ups get the full share.
//  - Clustering for a high lit share (FACADE.cluster): buildings × 0.55–1.45, a few dark floors and
//    busy/quiet bays of 4 columns along each floor, all mean 1, so the share holds and facades read as
//    lit offices in short bands with some floors out.
//  - By day (uWinDay = 1) a "lit" pane is dark glass (FACADE.glass), not a light: windows mostly off.
//  - uWinFar (metres from the view's focus): the density fades to 0 there. It follows the visible
//    extent (updateWindowUniforms), so the far, fogged tiles of a close-up can drop the window
//    shader (Buildings.tsx FAR tiles) with nothing to pop.
// New uniforms are all uWin* and come from createWindowUniforms(), so the landmark models (C3) get
// the same lit share with no change on their side.
import * as THREE from "three"
import { FRAMING, THEME, UNITS_PER_METRE, WINDOWS } from "../../constants"
import { themeUniforms } from "../../theme"
import { srgbOf } from "../subwayStyle"

// Tuning (lane C2). The look on top of WINDOWS (constants.ts, frozen): the facade clustering for a
// ~38% lit share, the height bias, the by-day glass and the far fade (× the visible ground radius).
export const FACADE = {
  heightMix: [0.85, 1.15] as const,                  // × lit share from WINDOWS.lowM to WINDOWS.tallM roofs
  cluster: { building: [0.55, 1.45] as const, darkFloorShare: 0.15, darkFloorMul: 0.3, bayCols: 4, bayMul: [0.4, 1.6] as const },
  glass: "#8F9AA6",                                  // by day: a "lit" pane is this darker glass grey
  glassAmount: 0.55,
  farFade: [1.35, 2.0] as const,                     // density → 0 between these × the visible ground radius
} as const

const glf = (v: number) => {
  const s = String(Number(v.toFixed(6)))
  return s.includes(".") || s.includes("e") ? s : `${s}.0`
}
const glv3 = (hex: string, scale = 1) => `vec3(${srgbOf(hex, scale).map(glf).join(", ")})`
const W = WINDOWS

/** Uniforms + hashing + per-building helpers. Safe in vertex and fragment shaders. */
export const WINDOW_COMMON_GLSL = /* glsl */ `
  uniform float uWinTime;     // seconds; frozen under reduced motion
  uniform vec2  uWinFocusXZ;  // where the camera's view meets street level (world xz)
  uniform float uWinDensity;  // global × (mobile, low zoom)
  uniform vec3  uWinScreenX;  // framebuffer px per world unit along screen x (ortho camera)
  uniform vec3  uWinScreenY;  // … along screen y (gl_FragCoord, up)
  uniform float uWinMinPx;    // smallest block on screen, framebuffer px
  uniform float uWinPanePx;   // smallest pane, framebuffer px (1 CSS px)
  uniform float uWinLit;      // lit share: THEME.dark/light.windowsLit by themeUniforms.uDay (C2)
  uniform vec2  uWinFar;      // metres from uWinFocusXZ: the density fades to 0 between x and y (C2)
  uniform float uWinDay;      // 0 night, 1 day: a lit pane becomes dark glass (C2)

  const float WIN_UPM = ${glf(UNITS_PER_METRE)};
  const vec3 WINDOW_GRID = vec3(${glf(W.cellM)}, ${glf(W.floorM)}, 0.0);

  // pcg4d (Jarzynski & Olano 2020): integer hash, no visible lattice or diagonal patterns.
  uvec4 winHash(uvec4 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    v ^= v >> 16u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    return v;
  }
  float winU01(uint h) { return float(h >> 8u) * (1.0 / 16777216.0); }

  uint windowSeed(vec2 originXZ) {
    return winHash(uvec4(floatBitsToUint(originXZ), 0x9E3779B9u, 0x7F4A7C15u)).x;
  }

  // Lit share for a building: the theme's share (uWinLit) by roof height, × outer borough,
  // × the far fade from the camera focus (uWinFar), × uWinDensity (the overview's quieter share).
  float windowDensity(float heightM, vec2 originXZ, float outer) {
    float p = uWinLit * mix(${glf(FACADE.heightMix[0])}, ${glf(FACADE.heightMix[1])}, smoothstep(${glf(W.lowM)}, ${glf(W.tallM)}, heightM));
    p *= mix(1.0, ${glf(W.outerDensity)}, clamp(outer, 0.0, 1.0));
    float d = length(originXZ - uWinFocusXZ) / WIN_UPM;
    p *= 1.0 - smoothstep(uWinFar.x, uWinFar.y, d);
    return p * uWinDensity;
  }
`

/** Fragment-only: windowLight(). Includes WINDOW_COMMON_GLSL. */
export const WINDOW_LIGHTS_GLSL = /* glsl */ `
  ${WINDOW_COMMON_GLSL}

  const float WIN_KMAX = 10.0;          // blocks up to 1024 cells per axis
  const int WIN_OFS = 1073741824;       // keeps cell indices positive before uint casts
  const vec2 WIN_PANE = vec2(${glf(W.paneFrac[0])}, ${glf(W.paneFrac[1])});
  const vec3 WIN_WARM = ${glv3(W.warm)};
  const vec3 WIN_COOL = ${glv3(W.cool)};
  const vec3 WIN_AMBER = ${glv3(W.amber)};
  const vec3 WIN_GLASS = ${glv3(FACADE.glass)};

  vec4 windowLight(vec3 worldPos, vec3 worldNormal, vec2 originXZ, float faceHalfW, uint seed,
                   float heightM, float streetY, float vScale, float density, vec3 grid, vec3 boost) {
    if (density <= 0.0 || abs(worldNormal.y) > 0.3) return vec4(0.0);
    vec2 nxz = normalize(worldNormal.xz);
    vec2 t = vec2(-nxz.y, nxz.x);
    // Per-face seed: the normal's heading in 32 steps (a box's faces are 8 steps apart).
    uint face = uint(int(floor(atan(nxz.y, nxz.x) * (16.0 / 3.14159265) + 0.5)) & 31);
    uint fseed = winHash(uvec4(seed, face, 0x632BE5ABu, 0x1B873593u)).x;
    bool strict = grid.z > 0.5;

    // 1. Face coordinates in cells.
    float cellW = grid.x * WIN_UPM;
    float floorH = grid.y * vScale;
    float cols = 1e6, u0 = 0.0, colMin = -1e6;
    if (faceHalfW > 0.0) {
      float n = floor(2.0 * faceHalfW / cellW + (strict ? 0.5 : 0.0));
      if (n < 1.0) return vec4(0.0);
      if (strict) cellW = 2.0 * faceHalfW / n;
      cols = n; u0 = 0.5 * n * cellW; colMin = 0.0;
    }
    float rows = heightM / grid.y - 0.5;  // the last half floor stays dark
    vec2 f = vec2((dot(worldPos.xz - originXZ, t) + u0) / cellW, (worldPos.y - streetY) / floorH);

    // 2. Framebuffer px per cell along each face axis, and the spacing of block lines.
    vec3 T = vec3(t.x, 0.0, t.y);
    vec2 mu = vec2(dot(T, uWinScreenX), dot(T, uWinScreenY)) * cellW;
    vec2 mv = vec2(uWinScreenX.y, uWinScreenY.y) * floorH;
    float det = mu.x * mv.y - mu.y * mv.x;
    vec2 spacing = abs(det) / max(vec2(length(mv), length(mu)), vec2(1e-6));  // (column, row) px

    // 3. LOD: smallest power-of-two block ≥ uWinMinPx per axis. Edge-on faces get none.
    vec2 lod = log2(uWinMinPx / max(spacing, vec2(1e-6)));
    vec2 k = clamp(ceil(lod), 0.0, WIN_KMAX);
    vec2 L = exp2(k);
    if (any(lessThan(L * spacing, vec2(uWinMinPx * 0.999)))) return vec4(0.0);
    ivec2 b = ivec2(floor(f / L));

    // 5. Representative window: walk the zoom staircase down to single cells. x steps
    // first while kx − (lodX − lodY) > ky, i.e. in the order zooming in would split them.
    float D = lod.x - lod.y;
    ivec2 r = b;
    int kx = int(k.x), ky = int(k.y);
    for (int i = 0; i < 20; i++) {
      if (kx == 0 && ky == 0) break;
      uvec4 h = winHash(uvec4(uvec2(r + WIN_OFS), fseed, uint(kx * 64 + ky)));
      if (ky == 0 || (kx > 0 && float(kx) - D > float(ky))) { kx--; r.x = 2 * r.x + int(h.x & 1u); }
      else { ky--; r.y = 2 * r.y + int(h.y & 1u); }
    }
    if (float(r.x) < colMin || float(r.x) >= cols || r.y < 1 || float(r.y) + 1.0 > rows) return vec4(0.0);

    // Clustering, mean 1 (C2, for a ~38% share): buildings differ (× ${FACADE.cluster.building[0]}–${FACADE.cluster.building[1]}) and
    // ${Math.round(FACADE.cluster.darkFloorShare * 100)}% of floors are mostly dark (× ${FACADE.cluster.darkFloorMul}; the rest a little more), so
    // facades read as lit offices with some floors out instead of an even speckle. Per building and
    // floor, so a dark floor is dark on every face.
    uvec4 cl = winHash(uvec4(seed, uint(r.y + WIN_OFS), 0x2C1B3C6Du, 0x297A2D39u));
    float pb = mix(${glf(FACADE.cluster.building[0])}, ${glf(FACADE.cluster.building[1])}, winU01(winHash(uvec4(seed, 0x3C6EF372u, 0xA54FF53Au, 0x510E527Fu)).x));
    float pf = winU01(cl.x) < ${glf(FACADE.cluster.darkFloorShare)} ? ${glf(FACADE.cluster.darkFloorMul)} : ${glf((1 - FACADE.cluster.darkFloorShare * FACADE.cluster.darkFloorMul) / (1 - FACADE.cluster.darkFloorShare))};
    // Offices: along a floor, bays of ${FACADE.cluster.bayCols} columns are busy (× ${FACADE.cluster.bayMul[1]}) or quiet (× ${FACADE.cluster.bayMul[0]}), half each, so
    // lights run in short horizontal bands like lit offices instead of single dots.
    float pbay = winU01(winHash(uvec4(seed, uint(r.y + WIN_OFS), uint(r.x + WIN_OFS) / ${FACADE.cluster.bayCols}u, 0x7A3B19E5u)).x) < 0.5
      ? ${glf(FACADE.cluster.bayMul[0])} : ${glf(FACADE.cluster.bayMul[1])};
    density = min(density * pb * pf * pbay, 0.95);

    // Lit state with a slow flicker. A soft threshold (the top 20% of the lit range fades in)
    // keeps density changes (camera moves, rise intro) from popping panes on or off.
    uvec2 ri = uvec2(r + WIN_OFS);
    uvec4 w = winHash(uvec4(ri, fseed, 0xA511E9B3u));
    float epoch = mix(${glf(W.epochS[0])}, ${glf(W.epochS[1])}, winU01(w.x));
    float fade = mix(${glf(W.fadeS[0])}, ${glf(W.fadeS[1])}, winU01(w.y));
    float tt = uWinTime + winU01(w.z) * epoch;
    float ep = floor(tt / epoch);
    uint fe = fseed ^ 0x68E31DA4u;
    float soft = 0.2 * density;
    float before = clamp((density - winU01(winHash(uvec4(ri, fe, uint(ep))).x)) / soft, 0.0, 1.0);
    float now = clamp((density - winU01(winHash(uvec4(ri, fe, uint(ep) + 1u)).x)) / soft, 0.0, 1.0);
    float on = mix(before, now, smoothstep(0.0, fade, tt - ep * epoch));
    if (on <= 0.0) return vec4(0.0);

    // 4. The pane: its real size in whole pixels (≥ 1 CSS px, and ≥ 1 px short of its block),
    // centred on its window but kept inside the block and the face, snapped to the pixel grid.
    vec2 n = max(vec2(uWinPanePx), floor(WIN_PANE * vec2(abs(mu.x), abs(mv.y)) + 0.5));
    n = min(n, max(vec2(1.0), floor(L * spacing) - 1.0));
    mat2 M = mat2(mu, mv);
    mat2 Mi = inverse(M);
    vec2 inset = abs(Mi[0]) * (0.5 * n.x) + abs(Mi[1]) * (0.5 * n.y);
    vec2 lo = max(vec2(b) * L, vec2(colMin, 1.0)) + inset;
    vec2 hi = min(vec2(b) * L + L, vec2(cols, rows)) - inset;
    vec2 c = clamp(vec2(float(r.x) + 0.5, float(r.y) + 0.55), min(lo, hi), max(lo, hi));
    c = mix(0.5 * (lo + hi), c, step(lo, hi));
    vec2 i0 = floor(gl_FragCoord.xy + M * (c - f) - 0.5 * n + 0.5);
    vec2 px = floor(gl_FragCoord.xy) - i0;
    if (any(lessThan(px, vec2(0.0))) || any(greaterThanEqual(px, n))) return vec4(0.0);

    // Colour: mostly warm, ${Math.round(W.coolShare * 100)}% cool, a rare amber; ${W.brightness[0]}–${W.brightness[1]} brightness.
    float pick = winU01(w.w);
    vec3 col = pick < ${glf(W.amberShare)} ? WIN_AMBER : (pick < ${glf(W.amberShare + W.coolShare)} ? WIN_COOL : WIN_WARM);
    float bright = strict ? ${glf((W.brightness[0] + W.brightness[1]) / 2)}
                          : mix(${glf(W.brightness[0])}, ${glf(W.brightness[1])}, winU01(winHash(w).x));
    float hM = (float(r.y) + 0.5) * grid.y;
    if (hM >= boost.x && hM <= boost.y) bright *= boost.z;
    // By day a pane is dark glass on the light facade (no light), at a fixed strength.
    return mix(vec4(col * min(bright, 0.95), on), vec4(WIN_GLASS, on * ${glf(FACADE.glassAmount)}), uWinDay);
  }
`

export interface WindowUniforms {
  uWinTime: THREE.IUniform<number>
  uWinFocusXZ: THREE.IUniform<THREE.Vector2>
  uWinDensity: THREE.IUniform<number>
  uWinScreenX: THREE.IUniform<THREE.Vector3>
  uWinScreenY: THREE.IUniform<THREE.Vector3>
  uWinMinPx: THREE.IUniform<number>
  uWinPanePx: THREE.IUniform<number>
  uWinLit: THREE.IUniform<number>
  uWinFar: THREE.IUniform<THREE.Vector2>
  uWinDay: THREE.IUniform<number>
}

export function createWindowUniforms(): WindowUniforms {
  return {
    uWinTime: { value: 0 },
    uWinFocusXZ: { value: new THREE.Vector2() },
    uWinDensity: { value: 1 },
    uWinScreenX: { value: new THREE.Vector3() },
    uWinScreenY: { value: new THREE.Vector3() },
    uWinMinPx: { value: W.minBlockPx },
    uWinPanePx: { value: 1 },
    uWinLit: { value: THEME.dark.windowsLit },
    uWinFar: { value: new THREE.Vector2(1e9, 2e9) },
    uWinDay: { value: 0 },
  }
}

const _vp = new THREE.Vector4()
const _dir = new THREE.Vector3()
const _pos = new THREE.Vector3()
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Per-frame window uniforms from the renderer and the (orthographic) camera. Call it right
 * before drawing (onBeforeRender), so it sees this frame's camera.
 *   streetY  world y of street level (the buildings' base)
 *   time     seconds for the flicker; pass a constant under reduced motion
 * Reads camera.userData.focus (CameraRig: the world point framed at the view's centre) and
 * camera.userData.zoomFactor (1 = the default view).
 */
export function updateWindowUniforms(
  u: WindowUniforms, renderer: THREE.WebGLRenderer, camera: THREE.Camera, streetY: number, time: number,
) {
  renderer.getCurrentViewport(_vp) // framebuffer px
  const pr = renderer.getPixelRatio()
  const p = camera.projectionMatrix.elements
  const m = camera.matrixWorld.elements
  // Ortho: framebuffer px per world unit = P00 × width / 2 (and P11 × height / 2) along the
  // camera's right / up axes (matrixWorld columns 0 and 1).
  u.uWinScreenX.value.set(m[0], m[1], m[2]).normalize().multiplyScalar((p[0] * _vp.z) / 2)
  u.uWinScreenY.value.set(m[4], m[5], m[6]).normalize().multiplyScalar((p[5] * _vp.w) / 2)
  u.uWinMinPx.value = W.minBlockPx * pr
  u.uWinPanePx.value = Math.max(1, Math.round(pr))

  // Where the view direction through the framed focus meets street level.
  const focus = camera.userData.focus
  const o = focus instanceof THREE.Vector3 ? focus : _pos.setFromMatrixPosition(camera.matrixWorld)
  camera.getWorldDirection(_dir)
  const s = Math.abs(_dir.y) > 1e-6 ? (streetY - o.y) / _dir.y : 0
  u.uWinFocusXZ.value.set(o.x + _dir.x * s, o.z + _dir.z * s)

  const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
  const mobile = _vp.z / pr < FRAMING.mobileBreakpointPx ? MOBILE_DENSITY : 1
  const quiet = W.lowZoomDensity + (1 - W.lowZoomDensity) * smooth(1, W.fullZoom, zf)
  u.uWinDensity.value = mobile * quiet
  u.uWinTime.value = time

  // Theme (C2): the lit share and the by-day glass follow themeUniforms.uDay (C5 sets it).
  const day = themeUniforms.uDay.value
  u.uWinLit.value = THEME.dark.windowsLit + (THEME.light.windowsLit - THEME.dark.windowsLit) * day
  u.uWinDay.value = day
  // Far fade (C2): × the visible ground radius around the focus (metres), so it follows the zoom.
  const r = Math.min(1e8, visibleGroundRadius(camera) / UNITS_PER_METRE) // finite for the shader (no fade off-ortho)
  u.uWinFar.value.set(FACADE.farFade[0] * r, FACADE.farFade[1] * r)
}

// Phones: the old × WINDOWS.mobileDensity (0.5) halved a 4–12% share; at the run's ~38% the phone keeps
// most of it (its blocks are 2 CSS px like the desktop's, so the speckle reads the same).
const MOBILE_DENSITY = 0.8

/**
 * Radius (world units) of the ground the camera shows around its focus: half the view's width, or the
 * ground distance from the focus to the top edge (half the view's height / sin(pitch)), the larger.
 * Orthographic cameras only (the map's); Infinity otherwise.
 */
export function visibleGroundRadius(camera: THREE.Camera): number {
  const o = camera as THREE.OrthographicCamera
  if (!o.isOrthographicCamera) return Infinity
  const hv = (o.top - o.bottom) / o.zoom, wv = (o.right - o.left) / o.zoom
  camera.getWorldDirection(_dir)
  return Math.max(wv / 2, hv / 2 / Math.max(0.15, Math.abs(_dir.y)))
}
