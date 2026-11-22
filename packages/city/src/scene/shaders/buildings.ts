// Building shader (Lane B, CITY-BUILD.md B1/B2). Flat face-by-normal shading, no
// lighting model: three tones per block (top, lit side, shaded side), all from
// COLORS in constants.ts (passed in as uniforms; no color literals here).
//
// Geometry: a unit box with its base at local y = 0 (translated +0.5). The instance
// matrix carries position, rotation.y and the footprint (w, 1, d); height is NOT in
// the matrix. The vertex shader scales local y by aHeight × uVScale, so changing
// verticalScale is a uniform write, never a matrix rebuild.
//
// Colors are passed as sRGB components and written straight to gl_FragColor (no
// <colorspace_fragment>, no tone mapping), so the hex tokens land on screen as-is.

export const buildingsVertexShader = /* glsl */ `
  attribute float aDelay;   // 0-1 distance from Times Square (rise stagger)
  attribute float aHeight;  // height as stored in city.bin field 5 (metres per the contract)
  uniform float uRise;      // intro progress 0 → 1; holds at 1
  uniform float uVScale;    // verticalScale × UNITS_PER_METRE
  varying vec3 vWorldNormal;
  varying float vHeight;
  varying float vY;         // 0 at the ground, 1 at the roof

  void main() {
    vHeight = aHeight;
    vY = position.y;
    // world-space normal including the per-instance rotation. The footprint scale
    // (w, 1, d) is along the box's own axes, so normalize() restores the true
    // face normal for every face.
    vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);

    // Rise: staggered by distance from Times Square. At uRise = 1 every building's
    // progress is (1 - 0.6·delay) / 0.4 ≥ 1, so all are fully risen.
    float progress = clamp((uRise - aDelay * 0.6) / 0.4, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);

    vec3 pos = position;
    pos.y *= aHeight * uVScale * eased;

    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
  }
`

export const buildingsFragmentShader = /* glsl */ `
  uniform vec3 uTop;        // COLORS.top
  uniform vec3 uTopTall;    // COLORS.topTall
  uniform vec3 uSideA;      // COLORS.sideA (lit side: the narrow oblique face at the base view)
  uniform vec3 uSideB;      // COLORS.sideB (shaded side: the camera-facing front)
  uniform float uP90;       // 90th-percentile height, same units as aHeight, computed from the data
  uniform vec2 uLightXZ;    // unit vector in world xz; sides facing it are lit
  varying vec3 vWorldNormal;
  varying float vHeight;
  varying float vY;

  // Base darkening (contact-shadow feel): -8% at the ground, fading to 0 at 15% of the height.
  const float BASE_FRAC = 0.15;
  const float BASE_DARK = 0.08;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 color;
    if (abs(n.y) > 0.5) {
      // Top: lerp top → topTall by height; p90 and above are fully topTall.
      color = mix(uTop, uTopTall, clamp(vHeight / uP90, 0.0, 1.0));
    } else {
      // Sides: two tones keyed off the world normal. uLightXZ sits at 45° to the
      // dominant street grid, so grid-aligned faces (|dot| ≈ 0.71) land fully on
      // sideA or sideB; only off-grid faces fall in the narrow blend band.
      float lit = smoothstep(-0.35, 0.35, dot(normalize(n.xz), uLightXZ));
      color = mix(uSideB, uSideA, lit);
      color *= 1.0 - BASE_DARK * clamp(1.0 - vY / BASE_FRAC, 0.0, 1.0);
    }
    gl_FragColor = vec4(color, 1.0);
  }
`
