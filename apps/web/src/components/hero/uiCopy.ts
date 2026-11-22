// Interface wording for the chrome around the map (nav, keyboard layer, home index, 404).
// Not personal facts, so nothing here is a [PLACEHOLDER]. Handoff (docs/handoffs/f-to-i.md §5):
// move this object into content/site.ts with Lane H so all copy lives in content/ (RULES 13).
export const UI_COPY = {
  skipToContent: "Skip to content",
  sectionsNav: "Sections",
  zonesNav: "Map zones",
  zonesHint: "Map zones · Tab next · Enter opens · Esc resets the view",
  /** aria-live text when a zone key gets focus. */
  zoneAnnounce: (label: string, place: string, n: number, total: number) =>
    `${label} zone, ${place}. ${n} of ${total}. Enter opens the page.`,
  openPage: (label: string) => `Open the ${label} page`,
  backToMap: "Back to the map",
  notFoundCode: "404",
  notFoundTitle: "Page not found",
  notFoundBody: "There is no page at this address.",
} as const
