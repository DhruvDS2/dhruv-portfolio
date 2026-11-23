# Phase −1 reconcile: REALISM RUN (Nov 22, 2026 21:30, orchestrator)

Against `next` after the CITY-FINAL gate (206da58). KEEP / PARTIAL / CONFLICT → replaced (this run wins; decisions #65–72) / TODO.

| Item | Status | Action |
|---|---|---|
| Scope Battery → 110th, haze (C1) | KEEP | R2 may drop the smallest ~40% of buildings outside Midtown/FiDi |
| One-screen home, light/dark toggle (C5) | KEEP | light = R2's "Google Earth morning"; dark = R1's night |
| Facade windows 38% lit (C2) | PARTIAL | R1: 55–70% lit in Midtown/FiDi, brighter, warm/cool, per-facade-type emissive atlas + bloom |
| Street + car lights (C2, points) | PARTIAL | R1: avenues + major streets GLOW amber (continuous lines from the centerlines), dimmer cross streets, cars kept |
| Fog / tiles / adaptive DPR (C2) | KEEP | |
| Lit landmarks (C3) | PARTIAL | R1: One WTC lit tower (bright edges) + beacon (no streak); ESB floodlit facade + crown + spire; Chrysler + 270 Park crowns visible; 432 Park + One Vanderbilt top lights |
| Crown-only bloom, "no glow" rule | CONFLICT → replaced | night threshold bloom on windows/streets/crowns/train; day none (decision 65) |
| Parks / water | TODO | R1 night (dark green + path lights, reflective water); R2 day (orthoimagery) |
| Ground (flat land fill) | CONFLICT → replaced by day | R2 drapes NYC/NYS orthoimagery by day |
| Grayscale-only buildings (DESIGN) | CONFLICT → replaced | PBR facades by type by day (R2); realistic night emissive (R1) |
| Layer-split travel (C4) | CONFLICT → dormant | behind `?travel=split`; the platform model replaces it (R4) |
| S1 dive + S2/S3 band-and-fold page | CONFLICT → replaced | dive to the street entrance → down the stairs → platform; content as posters on the platform wall (R3/R4) |
| T1 routes, T3 HUD | KEEP (T1 for data; T3 optional) | the train's front sign/countdown board use T1's routes |
| Pages as plain HTML routes (RULES 4) | KEEP | no-WebGL/no-JS still get the plain pages |
| Tests (52), verify.mjs | KEEP, update later | travel/keyboard specs change with R4 |
