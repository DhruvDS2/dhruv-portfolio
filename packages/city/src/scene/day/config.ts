// Day look ("Google Earth morning", lane R2, REALISM RUN). Every value here is R2 tuning; the frozen
// contracts stay in constants.ts (THEME.light, ASSET_BUDGET, SCOPE). Light = this look; night (uDay 0)
// is R1's and none of this draws then.
//
// Light calibration (three's physical lights: a Lambert surface returns albedo × irradiance / π):
// flat ground in full sun gets sun.intensity × sin(elevation) + hemi.intensity ≈ π, so the orthoimagery
// (already a photo of a sunlit city) comes out at its own brightness, and a shadow leaves
// hemi.intensity / π of it (the "soft" morning shadow).
export const DAY = {
  sun: {
    // From north, clockwise: a south-east morning sun (JUDGE round 0: azimuth ~120°, elevation 25–35°; the
    // 2018 photo's own shadows point north-west too, so drawn and photographed shadows agree).
    azimuthDeg: 125,
    elevationDeg: 32,
    color: "#FFF1DC",
    // Flat ground: 2.2 × sin(32°) = 1.17, + hemi 1.95 = 3.12 ≈ π (the photo at its own brightness); a street
    // in shadow keeps 62%; a shaded wall ≈ 45% of a sunlit one (JUDGE: ~50%).
    intensity: 2.2,
  },
  hemi: { sky: "#E2EAF3", ground: "#ADA699", intensity: 1.95 },
  shadow: {
    mapSize: 2048, mapSizePhone: 1536,
    radius: 2.5,       // PCF softness, shadow-map texels
    intensity: 1,      // three's shadow.intensity: 1 = full shadow (the hemisphere fill keeps it soft)
    bias: -0.0004,
    normalBias: 1.2,   // scene units
    // Casters use the real height × this (not × the drawn verticalScale): the boxes stand 4× tall, and a 4×
    // shadow would put most of Midtown in shade. 2 keeps the morning shadows long but readable.
    heightScale: 2,
    padM: 150,         // shadow frustum margin around the view's ground footprint
    maxDistanceM: 7000, // no shadow beyond this distance from the view's anchor (a perspective horizon; fog hides it)
  },
  // Screen-space sky behind the ground (an orthographic camera has no real horizon): the horizon tone is the
  // fog's day colour (THEME.light.haze), so the far ground fades into it seamlessly.
  sky: { zenith: "#8FB0D2", top: "#C3D6E8", mid: "#DCE5EE" },
  env: { url: "/textures/env-canary-wharf-256.hdr", intensity: 0.85 },
  textures: { brick: "/textures/brick.webp", stone: "/textures/stone.webp", panel: "/textures/panel.webp" },
  ortho: {
    url: "/ortho",
    y: -0.45,          // under the buildings (y 0), above the land / water fills (y −1, −2)
    zoomLift: 0.08,    // each finer zoom sits this much higher, so it wins the depth test over its parents
    slots: 96, slotsPhone: 56, // texture-array layers (256² RGBA each, ~0.35 MB with mips)
    texelPerCssPx: 1.15, // pick the zoom whose texel is ≤ this many CSS px (≈ 1 texel per 2 device px on retina)
    maxLoads: 6,       // concurrent tile fetches
    uploadsPerFrame: 3,
    gain: 1.04, saturation: 1.08, // a light grade toward the clear-morning look
  },
  facade: {
    floorM: 3.5,       // real storey height; drawn × max(1, verticalScale × floorStretch)
    floorStretch: 0.5,
  },
} as const
