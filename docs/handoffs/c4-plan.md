# Lane C4 (travel choreography): plan saved at the hold (Nov 22, 2026)

C4 was held (decision 52) during its read-through. `lane/c4-travel` has one empty commit (a4569b0, "wip: c4 held (direction pending)") on `next` b5bee97. Design notes from its hand-back, for when it resumes:

1. **Layers at rest:** the street layer (L2) rests at y = 0 on the subway slab (L1). During a trip it lifts by liftFrac × gap (275) as one group transform. The overview fit changes, because the 550 gap no longer counts.
2. **Delete T2's 2-pass L2 crossfade:** the dive's L2 fade to 25% goes too, and only S1's region scissor stays. The dive happens at street level from the close oblique view.
3. **dive.ts:** a minimal input change, from `RideFrame` to `{active, arrived}`.
4. **Draw calls during a trip:** slab edges and amber shafts in one line mesh. The route draw and lead train light in one mesh: the head is a brighter segment, route colour mixed 40% toward white, no halo.
5. **Interrupts:** snapshot the current camera when a new path starts mid-trip and blend from it. `separate` is the overall weight away from the map, so a trip interrupted after the rejoin pulls out to the map with no split.
6. **Open risk:** at pitch −10° the lines are mostly seen through the lifted L2 fill (0.42 opacity). Check the sideCam yaw/pitch on screen.
- **Libraries (decision 53):** GSAP for the timeline; drei/three-stdlib helpers and troika where they fit.
