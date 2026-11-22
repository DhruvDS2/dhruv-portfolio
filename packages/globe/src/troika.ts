// troika-three-text (drei <Text>'s engine, installed with @react-three/drei) ships no package
// types. The city declares an ambient module for it (packages/city/src/scene/labels/troika.d.ts);
// that file is in the app's typecheck but not in this package's standalone one, and declaring it
// twice would clash. So: import untyped here, and narrow to the few members the labels use.
// @ts-ignore -- untyped in the standalone package typecheck (see above); typed in the app's.
import * as troika from "troika-three-text"
import type { Mesh } from "three"

export interface TroikaText extends Mesh {
  text: string
  fontSize: number
  color: number | string | null
  fillOpacity: number
  outlineOpacity: number   // independent of fillOpacity in troika: fade both
  outlineColor: number | string | null
  readonly textRenderInfo: { blockBounds: [number, number, number, number] } | null
  dispose(): void
}

/** Draws every child Text in ONE draw call (troika ≥ 0.50, WebGL2 float textures). */
export type TroikaBatchedText = TroikaText

/** Subscribes to troika's "synccomplete" event (not in three's Object3D event map). */
export function onSyncComplete(text: TroikaText, cb: () => void): () => void {
  const t = text as unknown as {
    addEventListener(type: string, fn: () => void): void
    removeEventListener(type: string, fn: () => void): void
  }
  t.addEventListener("synccomplete", cb)
  return () => t.removeEventListener("synccomplete", cb)
}

export const BatchedText = (troika as unknown as { BatchedText: new () => TroikaBatchedText }).BatchedText
