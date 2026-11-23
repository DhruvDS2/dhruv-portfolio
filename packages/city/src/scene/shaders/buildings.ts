// Building shader (Lane B, CITY-BUILD.md B1/B2). Flat face-by-normal shading, no
// lighting model: three tones per block (top, lit side, shaded side), all from
// COLORS in constants.ts (passed in as uniforms; no color literals here).
//
// Geometry: a unit box with its base at local y = 0 (translated +0.5), instanced once per
// city.bin record. Since part 6 (PERF-RUN item 1) there is no instance matrix: the record is
// bound as is (aBox = cx, cz, w, d; aMeta = angle, hM, delay, borough) and this shader does the
// placement three's Object3D did per building on the main thread: scale (w, ·, d), rotation.y =
// angle, translate (cx, 0, cz). The same matrix maths, so every box lands where it did. Height is
// local y × hM × uVScale, so changing verticalScale is a uniform write.
//
// Colors are passed as sRGB components and written straight to gl_FragColor (no
// <colorspace_fragment>, no tone mapping), so the hex tokens land on screen as-is.
//
// Window lights (v1 part 2): side faces add windowLight() from ./windows.ts. Per building
// the vertex shader passes the origin, seed, face half-width and lit share (flat varyings).
//
// REALISM RUN (lane R1): night tones are NIGHT_TONES (windows.ts, darker than THEME.dark: the lights carry the
// night), windows come from the facade atlas (windowLight's type, per building from facadeType()), roofs vary
// a little per building at night. The day look is R2's separate material (dayBuildings.ts); until it lands
// this material keeps drawing the THEME.light tones by day.
// City final run (lane C2, decision 5 + 7):
//  - Theme: every tone is a (dark, light) pair from THEME mixed by uDay (themeUniforms, C5); roofs
//    start at THEME.roof (a lighter grey than the old top tone) and lerp to topTall with height.
//  - Fog: three's fog chunks (fog.ts SceneFog), mixed in last, windows included.
//  - FAR tiles (Buildings.tsx): the same program compiled with FAR_TILE skips the window shader. It is
//    used only where windowDensity is already 0 (uWinFar), so the swap is pixel-identical.
import { WINDOW_COMMON_GLSL, WINDOW_LIGHTS_GLSL } from "./windows"
import { FOG_FRAGMENT, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX } from "./fog"

export const buildingsVertexShader = /* glsl */ `
  attribute vec4 aBox;      // city.bin fields 1–4: centre x, z (scene units), width, depth
  attribute vec4 aMeta;     // fields 5–8: angle (rotation.y), height (m), delay 0–1 from Times Square, borough code
  attribute float aHidden;  // 1 = replaced by a landmark model (B5): collapsed once the model is drawn
  attribute float aZone;    // ZONES index (zones/state.ts buildingZones), 255 = in no zone
  uniform float uZoneLevel[6]; // hover/focus level per ZONES index, 0..1 (zones/state.ts zoneLevels)
  flat varying float vZoneLevel;
  uniform float uHideReplaced; // 1 once the landmark models are on screen (they mount at idle, part 6)
  uniform float uRise;      // intro progress 0 → 1; holds at 1
  uniform float uVScale;    // verticalScale × UNITS_PER_METRE
  varying vec3 vWorldNormal;
  varying float vHeight;
  varying float vY;         // 0 at the ground, 1 at the roof
  varying vec3 vWorldPos;
  flat varying vec2 vOrigin;      // building origin, world xz
  flat varying float vStreetY;    // world y of the building's base
  flat varying float vFaceHalfW;  // half this face's width (world units)
  flat varying float vWinP;       // lit window share
  flat varying uint vSeed;
  flat varying float vOuter;      // 1 = outer borough (−10% face brightness, v1 part 5)
  flat varying float vType;       // facade atlas type (windows.ts facadeType: 0 glass, 1 masonry, 2 residential)
  ${WINDOW_COMMON_GLSL}
  ${FOG_PARS_VERTEX}

  void main() {
    if (aHidden * uHideReplaced > 0.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } // outside the clip volume, zero area
    float aHeight = aMeta.y;
    float aDelay = aMeta.z;
    float aOuter = abs(aMeta.w - 1.0) > 0.5 ? 1.0 : 0.0; // borough ≠ 1 (Manhattan) = outer-borough scenery
    // three's rotation.y = angle: local (x, z) → (x·c + z·s, −x·s + z·c).
    float c = cos(aMeta.x), s = sin(aMeta.x);
    mat3 rotY = mat3(c, 0.0, -s,  0.0, 1.0, 0.0,  s, 0.0, c); // columns
    vHeight = aHeight;
    vY = position.y;
    // World-space normal: the footprint scale (w, 1, d) is along the box's own axes, so the
    // rotated face normal is already the true one.
    vWorldNormal = normalize(mat3(modelMatrix) * rotY * normal);

    // Rise: staggered by distance from Times Square. At uRise = 1 every building's
    // progress is (1 - 0.6·delay) / 0.4 ≥ 1, so all are fully risen.
    float progress = clamp((uRise - aDelay * 0.6) / 0.4, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);

    vec3 pos = position;
    pos.y *= aHeight * uVScale * eased;
    // Instance transform: T(cx, 0, cz) · R_y(angle) · S(w, 1, d).
    vec3 local = vec3(aBox.x, 0.0, aBox.y) + rotY * vec3(pos.x * aBox.z, pos.y, pos.z * aBox.w);

    // Window inputs. Box faces with a local ±x normal span the depth, the others the width.
    // Lights come up as each building finishes rising.
    vec4 base = modelMatrix * vec4(aBox.x, 0.0, aBox.y, 1.0);
    vOrigin = base.xz;
    vStreetY = base.y;
    vSeed = windowSeed(vOrigin);
    vFaceHalfW = 0.5 * (abs(normal.x) > 0.5 ? aBox.w : aBox.z);
    vWinP = windowDensity(aHeight, vOrigin, aOuter) * smoothstep(0.85, 1.0, eased);
    vType = facadeType(aHeight, aBox.z * aBox.w, windowCore(vOrigin), vSeed);
    vWorldPos = (modelMatrix * vec4(local, 1.0)).xyz;
    vOuter = aOuter;
    vZoneLevel = aZone < 6.0 ? uZoneLevel[int(aZone)] : 0.0;

    vec4 mvPosition = modelViewMatrix * vec4(local, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    ${FOG_VERTEX}
  }
`

export const buildingsFragmentShader = /* glsl */ `
  uniform float uDay;       // themeUniforms.uDay: 0 dark (night), 1 light (day)
  uniform vec3 uRoof[2];    // THEME.dark / light .roof (low roofs; lighter than the old top tone)
  uniform vec3 uTopTall[2]; // .topTall (roofs at p90 and up)
  uniform vec3 uSideA[2];   // .sideA (lit side: the narrow oblique face at the base view)
  uniform vec3 uSideB[2];   // .sideB (shaded side: the camera-facing front)
  uniform float uP90;       // 90th-percentile height, same units as aHeight, computed from the data
  uniform vec2 uLightXZ;    // unit vector in world xz; sides facing it are lit
  uniform float uVScale;
  varying vec3 vWorldNormal;
  varying float vHeight;
  varying float vY;
  varying vec3 vWorldPos;
  flat varying vec2 vOrigin;
  flat varying float vStreetY;
  flat varying float vFaceHalfW;
  flat varying float vWinP;
  flat varying uint vSeed;
  flat varying float vOuter;
  flat varying float vZoneLevel;
  flat varying float vType;
  uniform float uZoneBoost;     // ZONE_STYLE.windowBoostHover: window brightness × this in the hovered zone
  ${WINDOW_LIGHTS_GLSL}
  ${FOG_PARS_FRAGMENT}

  // Base darkening (contact-shadow feel): -8% at the ground, fading to 0 at 15% of the height.
  const float BASE_FRAC = 0.15;
  const float BASE_DARK = 0.08;
  // Outer-borough scenery (v1 part 5): faces −10% in sRGB (tops and sides; window lights
  // keep their own brightness, at half density via windowDensity's aOuter term).
  const float OUTER_DIM = 0.10;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 color;
    if (abs(n.y) > 0.5) {
      // Roof: lerp roof → topTall by height; p90 and above are fully topTall.
      color = mix(mix(uRoof[0], uRoof[1], uDay), mix(uTopTall[0], uTopTall[1], uDay), clamp(vHeight / uP90, 0.0, 1.0));
      color *= 1.0 - OUTER_DIM * vOuter;
      // Night (R1): roofs vary a little per building (tar, gravel, a lit bulkhead's spill), so the dark
      // roofscape isn't one flat tone.
      color *= 1.0 + (1.0 - uDay) * (winU01(winHash(uvec4(vSeed, 0x1B56C4E9u, 0x85EBCA6Bu, 0x27D4EB2Fu)).x) - 0.5) * 0.35;
    } else {
      // Sides: two tones keyed off the world normal. uLightXZ sits at 45° to the
      // dominant street grid, so grid-aligned faces (|dot| ≈ 0.71) land fully on
      // sideA or sideB; only off-grid faces fall in the narrow blend band.
      float lit = smoothstep(-0.35, 0.35, dot(normalize(n.xz), uLightXZ));
      color = mix(mix(uSideB[0], uSideB[1], uDay), mix(uSideA[0], uSideA[1], uDay), lit);
      color *= 1.0 - BASE_DARK * clamp(1.0 - vY / BASE_FRAC, 0.0, 1.0);
      color *= 1.0 - OUTER_DIM * vOuter;
#ifndef FAR_TILE
      vec4 win = windowLight(vWorldPos, n, vOrigin, vFaceHalfW, vSeed, vHeight, vStreetY,
                             uVScale, vWinP, facadeGrid(vType), vec3(0.0, 0.0, 1.0), vType);
      // Lane E's zone hover/focus: the windows of the hovered zone brighten (R1: up to white at night).
      win.rgb = min(win.rgb * mix(1.0, uZoneBoost, vZoneLevel * (1.0 - uDay)), vec3(1.0));
      color = mix(color, win.rgb, win.a);
      // R1: coloured crowns + the Times Square billboards (night only).
      vec4 acc = facadeAccent(vWorldPos, n, vOrigin, vFaceHalfW, vSeed, vHeight, vStreetY, uVScale);
      color = mix(color, acc.rgb, acc.a);
#endif
    }
    gl_FragColor = vec4(color, 1.0);
    ${FOG_FRAGMENT}
  }
`
