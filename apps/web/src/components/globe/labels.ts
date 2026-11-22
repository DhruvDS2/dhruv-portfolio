// UI strings for the About globe (G4). Copy belongs in content/ (RULES 13), and this lane may not
// edit content/*.ts: docs/handoffs/g34-to-i.md asks Lane I to move these into
// content/pages.ts as `pageLabels.about.globe` and pass them from TheLine. Until then they are the
// defaults; TheLine already passes the existing `pageLabels.about.now`. None of them is a personal
// detail or a number.
export interface AboutGlobeLabels {
  /** aria-label of the stop list / strip (the stub's wording) */
  list: string
  /** aria-label of the chip group */
  views: string
  world: string
  usa: string
  /** live region: "Stop 3 of 10: Mumbai" */
  stop: string
  of: string
  now: string
  /** how to move the globe, pointer devices / phones */
  hintPointer: string
  hintTouch: string
}

export const ABOUT_GLOBE_LABELS: AboutGlobeLabels = {
  list: "Cities I've lived in, in order",
  views: "Globe view",
  world: "World",
  usa: "USA",
  stop: "Stop",
  of: "of",
  now: "now",
  hintPointer: "Drag to turn · pinch or ⌘/Ctrl + scroll to zoom",
  hintTouch: "Swipe sideways to turn · pinch to zoom",
}
