// The map's overlays (zone slabs + tint, landmark labels and markers, project-line labels) fade out as the
// camera dives towards a street entrance and come back on the way out (lane R4; the JUDGE's round 0: no slabs
// or giant labels in the dive). One shared number, like theme.ts's uniforms: travel/platform.ts writes it
// every frame (1 on the map), the overlays multiply their own alpha by it. No React, no per-frame allocation.
export const mapOverlay = { value: 1 }
