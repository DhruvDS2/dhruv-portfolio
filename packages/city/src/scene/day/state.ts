// Shared day-look state (lane R2). The sun's shadow map is redrawn only when something it depends on changed
// (DayLights: the fitted frustum; buildingsDay: the rise intro, the material swap), not every frame: at rest
// by day the shadow pass costs nothing (one draw call less, and no long frame in software GL / on phones).
export const dayShadow = {
  /** Set by anyone whose change moves a shadow; DayLights turns it into one shadow-map update. */
  dirty: true,
}
