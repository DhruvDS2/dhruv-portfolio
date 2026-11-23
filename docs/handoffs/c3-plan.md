# Lane C3 (landmarks lit up): plan saved at the hold (Nov 22, 2026)

C3 was held (decision 52) during its read-through, so nothing is on `lane/c3-landmarks` yet (it equals `next` b5bee97). Its plan for when it resumes, from its hand-back:

- **Lit crowns, 0 extra draw calls:** a light slot packed into the existing per-vertex style value (part + 8 × slot), so the shared data type in loaders.ts and the worker path don't change. Each model's lights are listed in models.ts and tied to its real geometry:
  - ESB: the 73–81 tier red, 82–86 white, the four mast tiers blue, and the cylinder, cone and antenna white.
  - One WTC: the spire white, brightening to a beacon at the tip, plus a ~1 px light edge on the 8 chamfered corners, drawn in the shader.
  - 270 Park: the upper top mass bright white, with the fins showing through.
  - Chrysler: one gold-white chevron per face on each of the 7 crown rings, fading to an even gold-white when the rings are too small on screen (no flicker).
- **Independent of the window lights:** the window fade by distance and zoom doesn't dim the crowns.
- **Light mode:** the crown lights fade to about 6% via `themeUniforms.uDay`. The landmark towers' own colours also blend toward the light greys, since nobody else owns modelShader.ts. Window dimming in light mode stays with C2.
- **Glow:** postprocessing SelectiveBloom on the 4 crowns once Lane I installs `postprocessing` (decision 53). Two things to measure then:
  - Bloom must select only the lit parts of the merged mesh, so likely a second bloom-only mesh with only the lit parts (+1 draw call) or a brightness threshold; check the frame time of the full-screen passes against the ≤ 1 ms bar.
  - LayerRenderer takes over r3f's render during rides and the dive, so the composer has to fit into its passes.
- **Flag:** `?landmarkGlow=0`, read once on mount, keeps the crowns lit and turns the glow off.
- **Captures:** `?cam=` close-ups centred at crown height; the ESB and One WTC values from docs/screens/v1-p3 are a starting point, and the other two get worked out.
