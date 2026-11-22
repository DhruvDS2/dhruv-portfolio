# p2 → i: finish the section pages

Branch `lane/p2-pages-finish` (from `next` @3722fb3, `next` @bc53632 merged in after the pause). Small commits, never merged. `npm run check` passes.

**PROGRESS line:** `p2 (Nov 22): section pages finished per PAGES-RUN §C: /projects line filter works without JS (radios + CSS :has, no client island), case studies drop the duplicate name heading and show date/status with end-of-line links, /experience Industry/Research + Now tags, /say-hi no-JS copy fallback, page rows sit directly in the shell grid; [PLACEHOLDER] wherever content/ has nothing (docs/screens/p2-*/).`

## What changed, per page

| Page | Added / fixed | Still [PLACEHOLDER] |
|---|---|---|
| all section pages | `PageGrid` / `PageBody` are now fragments, so each row is a direct child of `[data-shell="content"]`. This fixes the doubled phone gutter (16 → 32px) and lets the FOLD stagger see each row (it saw one block before). `Row` lost its bottom padding; the shell's row gap spaces the rows now. | n/a |
| /projects | The "And the rest" filter is a server-only radio group (`<fieldset>`, visually hidden radios, labels styled as line bullets with the route-colour underline), filtered by `group-has-[#line-x:checked]/f:hidden`. It works with JS off, before hydration and after; arrow keys move between lines; the focus ring is on the label. The client island is gone. Status shows as Shipped / Building. Placeholder demo frames say "Demo video". | demos (2 featured), links on cards without a GitHub link; only 2 projects are flagged `featured` |
| /projects/[slug] ×8 | The duplicate `<h2>` project name is removed (the sign's h1 already has it). The header shows Date (`monthYear(p.date)`: "Nov 2026" for ArgusLabs) and Status. The prev/next slot past either end reads "End of the line → All projects" (/projects). Prev/next follow projects.ts order. The demo `<video>` ships native `controls`, so it can be played with no JS. | date (7 of 8), hero video (8), PhoneGym/ArgusLabs/Treatment Studio/rasterizer write-ups + metrics, GitHub links (7) |
| /experience | Each stop has an Industry / Research tag (`kind`) and "Now" on the current role. "GPA" moved to the labels. | Iyer metric, a link per role (4), a second hackathon, teaching |
| /interests | Placeholder tile frames say "Photo". A NYC-line stop with a name and `coords` links to `/?cam=<lon>,<lat>,3` with a visible "On the map →" and a full page load (the map reads ?cam once, on mount). | all tiles, NYC line intro + 8 spots (no coords yet, so no links) |
| /life | unchanged content (6 photo slots + 3 notes) | everything |
| /say-hi | The copy-email button ships `hidden` and shows on hydration; `<noscript>` shows the address as one-click `select-all` text ("Select to copy"). Ask-AI links get a screen-reader note ("opens a new chat"). | what I'm looking for, site domain |
| footer | Present on every page (name + "Back to the map"). | n/a |

New labels only, no personal facts: `pageLabels.projects` {filter, units, demo, endOfLine, allProjects, status}, `.experience` {kind, now, gpa}, `.interests` {photo, onMap}, `.sayHi.copyFallback`; `CaseStudy.date` and `headings.date/status`; `monthYear()`. docs/CONTENT.md's ❓ list is updated.

## Verified
- `npm run check` passes.
- No-JS audit of the production HTML (`.next/server/app/*.html`, scripts stripped, noscript parsed) for /about, /projects, the 8 case studies, /experience, /interests, /life and /say-hi: exactly one h1, no skipped heading levels, no visible "undefined"/"null"/"NaN", no empty section, footer on every page.
- The generated CSS has the `:has(#line-…:checked)` rules.

## Defaults chosen (GO WIDE)
1. Filter = radios + CSS rather than `?line=` links: links would make /projects dynamic (searchParams) or need JS; `:target` links jump the scroll. The filter is not shareable by URL.
2. Featured stays at the 2 flagged projects (no empty "featured" placeholder cards). The filter only lists lines that have projects in "the rest", so there is no Agents chip while both agents projects are featured.
3. With no JS and no domain, the Ask-AI prompt says "at [PLACEHOLDER]". With JS the island swaps in the origin. No domain is invented.
4. The project date renders "[PLACEHOLDER]" rather than falling back to the year, so the gap stays visible.

## For other lanes
- **S3 / T4 (page-shell, not mine):** `ShellFooter` hardcodes "Back to the map" and the "/" href; `footer.backToMap` in content/pages.ts has both (RULES 13).
- **G34 (/about, AboutBody is theirs):** (a) `visited.others` (other places visited) and `visited.next` (next destination) are in the model but not rendered; both are CONTENT.md ❓ items, so add them as [PLACEHOLDER] rows under "Transfer stations". (b) `PageBody` is now a fragment, so /about's rows sit directly in the shell grid like the other pages: one gutter on phones, per-row stagger. Nothing for G34 to change unless the globe row wants its own spacing.
- **Not rendered, all placeholder-only (no real fact lost):** `basketball.favoritePlayer.{team,number,position,scoutingReport}`, `basketball.me.{goToMove,playsLike}`, `shelf` books/films, legacy `nycGuide`, `lessons`, `thanks`, `uses`.
- **Design research:** no new UI pattern was added (the filter keeps PB's look; only the mechanism changed), so no new details.so references; INSPIRATION.md is untouched.

## Screenshots
See docs/screens/p2-*/ (1440×900 and 390×844, t = 2 s, `next start` build).
