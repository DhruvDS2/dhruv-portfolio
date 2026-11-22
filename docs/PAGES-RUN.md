# PAGES-RUN.md: section pages + globe (sections C and D)

Saved verbatim from Dhruv's prompt on Nov 21, 2026. Runs under the GO WIDE rules: gates write to `docs/gates/`, merges go to `next`, never `master` until Dhruv approves. Phase −1 reconcile before every lane; `lane/f-f1` and `lane/g-g1-g2` already exist, so extend them rather than restart them. Skip anything already DONE.

════════ C. PAGES (lane F + new lanes, start now) ════════
Shell: the band, the sign, then content. Max width 1100px, 12-column grid. Anything marked ❓ in docs/CONTENT.md renders [PLACEHOLDER]. Never invent facts. No Texas A&M anywhere.

/about (Times Sq): the richest page. Its information model follows kushagrabharti.com's About: the same TYPES of information only. Don't copy his design, wording or signature lines. Sections, in order:
  1. The short version: name, optional photo ❓, roles (Engineer → Researcher → Curious, casually), 3–4 sentences on what I'm working on now (ML research on LLM in-context memory with Prof. Rishabh Iyer, RL environments, applied AI projects), one-line motto ❓.
  2. Now: building ❓, studying (CS at UT Dallas, May 2027), listening ❓, watching ❓, doing (cooking, basketball) ❓.
  3. The line (globe + chapters): one chapter per city along the globe line: place, years ❓, what I was into there ❓, an optional photo with caption ❓. Order: Ahmedabad → Toronto → Mumbai → Bangalore → San Jose → Charlotte → Orlando → St. Louis → Austin → Dallas (now). Chapters can group cities when there's no separate text.
  4. Visited: New York (the passion) and San Francisco (summer 2026; why it mattered ❓) as "transfer stations".
  5. Beliefs / outlook: views on AI and work ❓, what I value ❓, 3–4 cards.
  6. What's next: near-term goal ❓ (e.g. a summer 2027 internship), long-term ❓.
  7. Links row.
/projects (Union Sq):
  - Featured: max 4 BIG platform cards: looping muted demo ❓, one huge metric, one-liner, stack, links.
  - "And the rest": a compact grid with tags and a category filter styled as subway lines.
/projects/[slug]: sign → hero video → problem → approach → results (metric cards) → stack → links → next/prev "next stop".
/experience (Wall St): a VERTICAL subway line, newest stop on top. Each stop: role, org, dates, headline metric as a big number, one line, link. Then "Also" (clubs, hackathons, TA ❓) and Education (UT Dallas, BS CS, May 2027).
/interests (79 St):
  - Tiles: basketball ❓, hiking ❓, music ❓, shows ❓.
  - "My NYC line": favorite spots ❓ as a custom-colored line. Each stop deep-links to the 3D map.
/life (77 St): cooking photo grid ❓, then "everything else" short notes ❓.
/say-hi (South Ferry, "End of the line"):
  - What I'm looking for ❓.
  - Big link rows with a copy-email button.
  - "Ask your AI about me" buttons (ChatGPT, Claude, Grok) prefilled with a summarize-this-site prompt.
Footer on every page: name + "Back to the map".
Content lives only in apps/web/src/content/*. Update docs/CONTENT.md with the new ❓ list.

════════ D. GLOBE (extend lane/g-g1-g2) — SUPERSEDED by docs/GLOBE-RUN.md (globe v2) ════════
- r3f, a separate small canvas, lazy-loaded on scroll into view.
- Dark globe with dot-matrix land in #22262B. No glow.
- The 10 cities form one subway-style line: great-circle arcs, numbered station dots, Dallas with a red "now" pulse.
- Drag to rotate; pinch or scroll to zoom (clamped); "USA" and "World" buttons fly between views.
- Click a stop: fly to it and open that city's chapter card; the chapter on the page scrolls into sync.
- A line strip under the globe mirrors the stops, with two-way hover sync.
- First view: the line draws leg by leg (0.25s each). Reduced motion: shown fully drawn.
- Mobile: the globe sits above a swipeable strip.
- Under 15 draw calls; pauses when off-screen.

GATE (written to docs/gates/, never blocking):
- each route at desktop and 390×844
- globe desktop + mobile
- dive/fold frame strips
- one MP4: map → About → Projects → back

---

## Orchestrator notes (Nov 21, 2026; details in docs/gates/decisions.md)
- **Pages replace panels.** Section pages (the station dive folds into a page) replace zones v2 Lane F's side panels, so Lane F doesn't build panels. All pages live under `app/(sections)/` with S3's shell. Section bodies stay importable from `components/section-body` (`SectionBody({ id, variant })`) so the home page can show the plain-HTML versions (RULES 11).
- **Content first.** The content model for every page is the content lane's (zones v2 Lane H) first deliverable; page lanes code against it.
- **Globe stub.** The globe mounts in /about through `components/globe` (`AboutGlobe`), stubbed by the orchestrator until the globe lane lands.
