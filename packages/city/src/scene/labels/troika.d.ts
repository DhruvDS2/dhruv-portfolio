// Minimal types for the parts of troika-three-text (drei <Text>'s engine; installed with
// @react-three/drei, no bundled types) that the landmark labels use. BatchedText draws any
// number of Text children in ONE draw call (troika ≥ 0.50; needs WebGL2 float textures).
declare module "troika-three-text" {
  import { Mesh, type ColorRepresentation } from "three"
  export class Text extends Mesh {
    text: string
    font: string | null
    fontSize: number
    color: ColorRepresentation | null
    fillOpacity: number
    anchorX: number | string
    anchorY: number | string
    readonly textRenderInfo: { blockBounds: [number, number, number, number] } | null
    sync(callback?: () => void): void
    dispose(): void
  }
  export class BatchedText extends Text {
    addText(text: Text): void
    removeText(text: Text): void
  }
  /** Loads a font and builds the SDFs of `characters` into the shared glyph atlas (labels/preload.ts). */
  export function preloadFont(
    options: { font?: string; characters?: string | string[]; sdfGlyphSize?: number },
    callback: () => void,
  ): void
}
