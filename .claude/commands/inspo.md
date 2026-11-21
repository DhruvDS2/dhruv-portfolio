# /inspo — Design research with details.so

**Usage:** `/inspo <what I'm building> [board]`
**Example:** `/inspo section panel slide-in over the 3D city portfolio`

---

You are running design research before building a piece of UI. Follow every step in order.

## Step 1 — Restate the brief
In one sentence: what is being built and where it lives in the codebase (file path or component name).

## Step 2 — Read the board
Read the board named in the command argument (default: "portfolio inspo"). If the `details` MCP is connected, retrieve that board now. Also read the matching rows in `docs/INSPIRATION.md` for items already saved and annotated.

For every item on the board that is relevant to what's being built, note Dhruv's saved notes. Those notes say what to take. Do not ignore them.

## Step 3 — Search for more references
Search details.so for **3 more references** using the most relevant **interaction or section category** — not a product-type query.

Good category queries: `Page Transition`, `Pinned Scroll`, `Preloader`, `Card Hover`, `Cursor Interaction`, `Text Reveal`, `Steps Features`, `Stats`, `Hero`, `Footer`.

Stop at 3 new results. Total references (board + search) must not exceed 5.

## Step 4 — Report (required before any code)
Output the following, then stop:

```
## Inspo report: <what's being built>

| Reference | What we take | What we leave out |
|-----------|-------------|-------------------|
| …         | …           | …                 |
| …         | …           | …                 |

**Chosen direction:** 2–3 sentences describing the specific visual and interaction approach.

**Fit check:** How this obeys DESIGN.md (black background, two fonts, no glow, MTA colors only) and RULES.md (reduced motion, no glow/bloom, plain HTML fallback, draw-call budget).
```

**Stop here. Do not write any code yet. Wait for Dhruv to say go.**

Exception: if Dhruv said "just build it" before running this command, continue to Step 5 immediately.

## Step 5 — Build
Implement the UI following the chosen direction. Respect the design system: tokens from `@dhruv/ui`, MTA colors only for accents, grayscale for everything else, no glow, no bloom.

If Vault code exists for a reference, use it as a starting point and rewrite it into our system. Never paste third-party code or assets as-is.

## Step 6 — Verify with screenshots
Once the dev server is running at localhost:3000:
1. Take a screenshot via claude-in-chrome.
2. Compare it against the main reference from the report.
3. List any gaps between the screenshot and the reference.
4. Fix all gaps, then take a final screenshot to confirm.

## Step 7 — Log to docs/INSPIRATION.md
Add a row (or rows) under the matching section in `docs/INSPIRATION.md`:

| Site | Category | Use it for |
|------|----------|------------|

If the section doesn't exist yet, add it under a new `##` heading that matches the UI piece built.
