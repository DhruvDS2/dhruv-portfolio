# p2 → i: finish the section pages (WIP, paused)

Status: PAUSED for S1/T4 (orchestrator, Nov 22). Audit done, no code changed yet. Branch `lane/p2-pages-finish` from `next` @3722fb3.

## Audit (PAGES-RUN §C vs content/* vs components/pages/**)

### /projects
- Featured: 2 cards (faxtract, bugfix-harness are the only `featured` flags; max 4). Card has demo frame, huge metric, one-liner, route, stack, links. OK.
- GAP: the "And the rest" filter (`CategoryFilter.tsx`) only works with JS: its buttons stay `disabled` until hydration. Plan: a server-only radio group (`<fieldset>` + visually hidden radios + labels styled as line bullets), with cards hidden by `group-has-[#line-x:checked]/f:hidden`. CSS only, no JS, keyboard-native; drop the client island.

### /projects/[slug] (8 slugs)
- Order: sign → header (tagline, route, context) → hero video → problem → approach → results (metric cards) → stack → links → prev/next. Prev/next follow projects.ts order. OK.
- GAP: the header repeats the project name as an `<h2>` (old TODO(S3)). The sign's h1 already shows it, so drop the h2.
- GAP: `status`/`year` are shown, but `date` is not shown anywhere (it's [PLACEHOLDER] for 7 of 8 projects).
- Placeholders OK: phonegym (stack, metric, status), arguslabs/treatment-studio/software-rasterizer (write-up "[Short write-up.]" under approach; problem/results [PLACEHOLDER]; metrics [PLACEHOLDER]).

### /experience
- Vertical line, newest on top (sort by start). Each stop: role, org, dates, big metric, line, link ([PLACEHOLDER] for all 4). Also: clubs (ACM), hackathons (HackUTD 2026 + a [PLACEHOLDER] row), teaching [PLACEHOLDER]. Education: UT Dallas, B.S. CS, May 2027, GPA 3.83. Mostly OK.
- Check: the Iyer metric "[—]" renders as [PLACEHOLDER] (isPlaceholder matches the brackets).

### /interests
- 4 tiles + "My NYC line", 8 spots, all coords null → rendered without links. The `/?cam=lon,lat,zoom` link is wired (zoom 3). OK.
- Unrendered content: `basketball.favoritePlayer.{team,number,position,scoutingReport}`, `basketball.me.{goToMove,playsLike}`, `shelf` books/films, `nycGuide` (legacy, superseded by interests.nycLine).

### /life
- 6 dashed photo placeholders + 3 notes, all [PLACEHOLDER]. OK.

### /say-hi
- Looking for [PLACEHOLDER]; big link rows; Ask-AI links are plain `<a>` and work without JS (origin is swapped in after hydration). OK.
- GAP: the copy-email button has no no-JS fallback (it's dead without JS). Plan: hide the button until hydration and add a `<noscript>` with the address as `select-all` text, plus a label in `pageLabels.sayHi`.
- Unused label: `pageLabels.sayHi.opensChat`.

### Footer
- ShellFooter (S3, not P2's to edit) renders name + "Back to the map". OK. Note: the label is hardcoded, not taken from `footer.backToMap.label` in content (RULES 13). For S3/I.

### Structure (all pages)
- The page bodies wrap themselves in `PageGrid`/`PageBody` (their own max-w-1100 + px-4), inside the shell's content grid, which already has px-4 + max-w. That doubles the gutters (32px on phones), and the FOLD stagger (`[data-shell="content"] > *`) sees one child instead of rows. Plan: return the rows as direct children (a fragment) and drop the inner padding.

### /about (non-globe; AboutBody is lane G34's, so these are requests, not edits)
- Not rendered: `visited.others` (other places visited) and `visited.next` (next destination). Both are CONTENT.md ❓ items, so add them as [PLACEHOLDER] rows under "Transfer stations".
- AboutBody also wraps in `PageBody` (same double-gutter / one-row-stagger issue).
- Resume link correctly left out (no public/resume.pdf).

## Left to do
1. Projects filter: no-JS radios.
2. Case study: drop the duplicate h2; show the date (or [PLACEHOLDER]).
3. Say-hi: no-JS copy fallback.
4. Rows as direct children of the shell grid (projects, case study, experience, interests, life, say-hi).
5. Copy labels into content/pages.ts; CONTENT.md ❓ list update.
6. `npm run check`; curl every route from `next start` (no "undefined"/"null"/empty sections); shots at 1440×900 + 390×844 under the lock → docs/screens/p2-*/.

PROGRESS line (draft): `p2: section pages finished per PAGES-RUN §C (no-JS projects filter, copy-email fallback, case-study cleanup), [PLACEHOLDER] where content is missing.`
