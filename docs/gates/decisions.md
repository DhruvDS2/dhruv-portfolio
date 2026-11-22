# Decisions made without Dhruv (GO WIDE, Nov 21, 2026)

Rule: on a CONFLICT, pick the option that keeps existing working code, log it here, keep going. Newest at the bottom.

| # | When | Area | Decision | Why |
|---|---|---|---|---|
| 1 | 20:50 | branches | Integration branch `next` created from `v1/city` (0ae6e65). `master` frozen at 0ae6e65 until Dhruv approves the gate reports. | GO WIDE rule 1 |
| 2 | 20:55 | zones order | `ZONES.order` = north→south band (interests and life share band 0, west/east); a separate `navOrder` keeps About first. | The spec asks for both "follow ZONES.order north→south" (check-orientation) and "nav follows ZONES order, About first"; one field can't do both. |
| 3 | 20:55 | Life bullet | Life = "L" bullet in MTA L-train grey `#A7A9AC`; Say hi keeps "S" `#808183`. | Every section bullet is a real MTA route bullet (DESIGN.md §2); Travel's orange freed up but "L" on orange isn't an MTA bullet. |
| 4 | 20:55 | zone subtitles | Only Life's subtitle was specified; the others use the place name (Midtown · Times Square, Union Square, Wall Street, Upper West Side, Battery · last stop). | No invented personal facts; place names only. |
| 5 | 20:55 | anchors | Zone anchors are approximate street-corner coordinates (≈) from the spec's landmarks (W 79th, E 79th, Times Sq, Union Sq, Wall St, Battery); Lane D verifies them against footprints. | The spec marks them ≈. |
| 6 | 20:55 | slabs | The existing teal SectionSlabs (working code) stay, moved to the `ZONES` anchors, until zones Lane E replaces them with zone label slabs. | Keep working code. |
| 7 | 21:05 | project line | The Broadway project line (zones C) supersedes HERO-NYC's "Brooklyn category branch lines". Docs only; no code existed. | No working code lost; the newer spec wins. |
| 8 | 21:05 | panels | Section **pages** with the station dive (TRANSITIONS-RUN A, PAGES-RUN C) replace zones Lane F's side **panels**. Lane F does the nav, home, keyboard and map → page wiring; no panels. | Panels were never built. The newer specs define the page as the destination. |
| 9 | 21:05 | phone nav | S5's bottom sheet of station chips is the phone nav; zones Lane F's "mobile bottom-sheet list" is folded into S5. | Same UI, one owner. |
| 10 | 21:05 | ride | S1 (camera dive) and S4 (travel orchestration) are BLOCKED: both start "after the ride lanes merge", and no ride (descend → ride → ascend) exists in the repo. S2/S3/S5 use a stub ride (instant cut). | Don't invent a ride spec. |
| 11 | 21:05 | collections | The details MCP has no "save to collection" tool, so references are recorded in docs/INSPIRATION.md plus docs/TRANSITIONS.md / docs/GLOBE.md. | Tool limitation. |
| 12 | 21:05 | globe land | Globe v2 wants ~40k points from Natural Earth 110m. Its download host isn't in the session's network allowlist, so G1 must use an npm package that ships NE 110m land (npm allowed), or fall back to `global-land-mask` (pip) at a finer grid. The existing 1.25° grid stays as the low-power fallback. | Keep working code; security limits still apply. |
| 13 | 21:05 | Lane E | Zones Lane E (zone rendering) is held until the map-polish part 6 report confirms window lights + iconic buildings (Dhruv's instruction earlier today). | Dependency on window lights. |
| 14 | 21:05 | deps | Shared dev tools pre-installed by the orchestrator to avoid lockfile conflicts: `polygon-clipping` 0.15.7 (zone polygons), `@playwright/test` 1.65.1 (test suite), `@lhci/cli` 0.16.1 (local Lighthouse budgets). Runtime: `gsap` 3.15.1 (one timeline for camera + DOM, TRANSITIONS-RUN A). `@dhruv/globe` is wired into the app (dependency, transpilePackages, `@source`). | RULES 18: reason recorded. |
