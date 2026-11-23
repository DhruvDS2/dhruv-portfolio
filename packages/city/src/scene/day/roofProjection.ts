// Textured roofs (lane R2): the orthoimagery seen from straight above, projected onto the building tops.
//
// NYC's 2018 imagery is a TRUE ortho (building lean removed), so each roof's own photo lies exactly inside
// its footprint on the ground. OrthoGround renders its tiles once more, unlit and top-down, into a render
// target covering the view's ground box (only when the view or the tile set changes: one extra draw call on
// those frames, none at rest), and the day building material samples it at the roof's world xz: AC units,
// skylights, gravel and membranes, not a flat colour. Outside the box, or before the first render, the roof
// keeps the ROOF chunk's sampled colour (the two agree: the colour was sampled from the same photo).
//
// The uniforms are module-level objects shared by reference with the building material (like themeUniforms).
import * as THREE from "three"

export const roofProjection = {
  uRoofProj: { value: null as THREE.Texture | null },
  /** minX, minZ, maxX, maxZ (scene metres) of the render target. */
  uRoofProjRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  /** 0 until the first render, then 1 (and 0 again by night). */
  uRoofProjOn: { value: 0 },
}

/** Render-target size: the view's ground box at ~1–6 m per texel. */
export const ROOF_PROJ_SIZE = { desktop: 2048, phone: 1024 } as const
/** Layer the unlit projection copy of the ground lives on (the main camera never draws it). */
export const ROOF_PROJ_LAYER = 2
