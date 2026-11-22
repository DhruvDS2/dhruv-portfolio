# CONTENT

Every piece of content on the site, by page (zones v2 + section pages, Nov 21, 2026; docs/PAGES-RUN.md §C). The information model follows kushagrabharti.com's types of information, a friend's site, but none of his wording or design is copied.

✅ = have it (it's in `apps/web/src/content/`), ❓ = needed from Dhruv. **Never fill a ❓ with invented text.** It renders as `[PLACEHOLDER]` until Dhruv gives it.

**Where it lives:** raw data in `site.ts`, `projects.ts` and `personal.ts`; each page's model in `pages.ts` (`aboutPage`, `projectsPage`, `caseStudy(slug)`, `experiencePage`, `interestsPage`, `lifePage`, `sayHiPage`, `footer`), which references the raw data and never copies it. To fill a ❓, edit the raw file named next to it.

Travel is no longer its own section: the globe of the 10 cities, plus New York and San Francisco as "transfer stations", lives inside About (HERO-NYC zones v2, decisions.md).

## The ❓ list, ranked by how much each unblocks

| # | ❓ | Unblocks | Fill in |
|---|---|---|---|
| 1 | Project dates (`YYYY-MM`) for 7 of 8 projects (ArgusLabs = 2026-11 is known) | project line order on the map, /projects, the "Date" line on every /projects/[slug] (shows [PLACEHOLDER] until set) | `projects.ts` `date` |
| 2 | Links: GitHub for 7 projects (Faxtract has one), a link for each of the 4 roles | /projects, /projects/[slug], /experience | `projects.ts` `links`, `site.ts` experience `link` |
| 3 | Photos: a photo of me, city chapter photos, interests tiles, cooking grid | /about, /interests, /life | `personal.ts` (`aboutExtras.photo`, `hiking.photo`, `life.cooking.photos`), `site.ts` places `photo` |
| 4 | Site domain | /say-hi "Ask your AI" prompt, SEO metadata | `pages.ts` `sayHiPage.askAi.siteUrl` (pages pass `window.location.origin` until then) |
| 5 | Resume PDF | /about and /say-hi link rows (left out until the file exists) | `apps/web/public/resume.pdf` |
| 6 | Featured picks: which 3–4 projects (2 are flagged now: Faxtract, Bug-fix harness), plus a muted looping demo for each (< 4 MB) | /projects, /projects/[slug] hero | `projects.ts` `featured`, `media` |
| 7 | The short version: 3–4 first-person sentences + one-line motto | /about (top of the page) | `personal.ts` `aboutExtras.sentences`, `.motto` |
| 8 | Years and one line per city (9 of 10; Dallas is done) | /about chapters, globe cards | `site.ts` `places[].years`, `.blurb` |
| 9 | What I'm looking for right now | /say-hi | `personal.ts` `sayHi.lookingFor` |

## Every page, with its ❓ items

### Footer (every page): 0 ❓
- ✅ Name · "Back to the map"

### /about (Times Sq): 13 ❓
- ✅ Name, roles (Engineer → Researcher → Curious, casually), intro line, small line (CS at UT Dallas, May 2027)
- ✅ Working on (from PAGES-RUN): ML research on LLM in-context memory with Prof. Rishabh Iyer · RL environments · applied AI projects
- ❓ The short version: 3–4 casual first-person sentences. An agent may draft them, marked `[DRAFT]`; Dhruv fixes the voice.
- ❓ Photo of me (optional)
- ❓ One-line motto
- **Now** (updated November 2026)
  - ✅ Building: this site · Kindling (the churn health score is next) · PhoneGym
  - ✅ Studying: CS at UT Dallas, May 2027
  - ❓ Listening
  - ❓ Watching
  - ✅/❓ Doing: cooking, basketball (named in PAGES-RUN); details or more ❓
- **The line**: one chapter per city, in order. Ids are city slugs; anchors are `chapter-<slug>`.
  1. Ahmedabad · 2. Toronto · 3. Mumbai · 4. Bangalore · 5. San Jose · 6. Charlotte · 7. Orlando · 8. St. Louis · 9. Austin · 10. Dallas (now)
  - ✅ Order, coordinates, Dallas (2025 — now; "UT Dallas, research with Prof. Rishabh Iyer, mentoring ACM teams, and HackUTD.")
  - ❓ Years for the other 9 cities
  - ❓ What I was into there, one line each, for the other 9
  - ❓ Optional photo + caption per city (10)
- **Transfer stations** (visited, not lived)
  - ✅ New York City · ✅ San Francisco: summer 2026, Koyal AI (YC F25)
  - ❓ New York: when, and why it matters (PAGES-RUN calls it "the passion"; the wording is Dhruv's to write)
  - ❓ Why SF mattered, 1–2 sentences. Dhruv's seed: "I wouldn't be the person I am without it."
  - ❓ Other places visited, with a favorite spot or photo each
  - ❓ Next destination, and why
- **What I believe** (4 cards)
  - ✅ "No fix without a repro." · ✅ "Check the checker."
  - ❓ Two more: views on AI and work, what I value
- **What's next**
  - ❓ Near-term goal (e.g. a summer 2027 internship: Dhruv's example, not a stated fact)
  - ❓ Long-term
- ✅ Links: email · GitHub · LinkedIn · X · Devpost (❓ resume PDF)

### /projects (Union Sq): 6 ❓
✅ In `projects.ts` with real metrics, each with a `category` (subway-line filter):
- Faxtract · agents (95.7% field accuracy, 20 min → 20 s, $0.015 per referral) · featured
- Bug-fix agent harness · agents (80% of bugs reproduced) · featured
- Kindling · product (73% vs 37% PQL precision, 22/28 converters caught)
- PhoneGym · product
- PulseForge · infra (0.16 ms overhead)
- ArgusLabs · hackathon (HackUTD 2026, Nov 2026; I built the UI)
- Treatment Studio · product
- Software rasterizer · graphics

Still needed:
- ❓ Dates (`YYYY-MM`) for all but ArgusLabs
- ❓ Which 3–4 are featured (2 flagged now)
- ❓ Demo video or GIF per featured project (muted, looping, < 4 MB)
- ❓ GitHub links (all but Faxtract)
- ❓ Smaller projects for the "and the rest" grid (its subway-line filter works without JS)
- ❓ Optional `ml-research` projects (the filter chip shows only categories that have projects)

### /projects/[slug]: 5 ❓
Sign (the project's name) → line tag, one-liner, date, status → demo video → problem → approach → results (metric cards) → stack → links → previous / next stop (projects.ts order; past either end: "End of the line" → /projects). Each case-study section in `projects.ts` carries a `part` tag.
- ❓ Date (`YYYY-MM`) per project, see #1 (renders "Nov 2026" once set)
- ❓ Demo video per project (renders a "Demo video [PLACEHOLDER]" frame until `media` is set)
- ❓ PhoneGym: first real metric, stack, status write-up, approach
- ❓ PulseForge: problem paragraph (tagline only today)
- ❓ ArgusLabs: stack and write-up (problem, my UI work, results)
- ❓ Treatment Studio: write-up and any metric
- ❓ Software rasterizer: write-up and any metric

### /experience (Wall St): 5 ❓
✅ Newest first, each with role, org, dates, headline metric and one line:
| Role | Dates | Headline metric |
|---|---|---|
| UT Dallas · Prof. Rishabh Iyer · ML Researcher | Oct 2026–now | ❓ |
| Koyal AI · YC F25 · SWE Intern | May–Aug 2026 | 80% |
| Resolution Industry Trust · Product & API Docs Intern | May–Aug 2026 | 15 endpoints documented |
| UT Dallas · CUR decomposition · Undergraduate Researcher | Sep 2025–May 2026 | ~25% |

- ✅ Each stop is tagged Industry or Research (`kind`), and the current role "Now"
- ❓ A headline metric for the Iyer Lab research
- ❓ A link for each role
- **Also**
  - ✅ Clubs and leadership: ACM Mentor Program, team mentor, 2026–now. ❓ Any others
  - ✅ Hackathons: HackUTD 2026 (Nov 2026), ArgusLabs, UI with a teammate. ❓ Other hackathons
  - ❓ Teaching / TA roles (if any)
- ✅ Education: UT Dallas, B.S. Computer Science, May 2027, GPA 3.83

### /interests (79 St): 6 ❓
- **Tiles** (each: one-line summary ❓ + optional photo ❓)
  - ❓ Basketball: favorite player, favorite team, whether I play and where (position, home court), 3 favorite games or plays
  - ❓ Hiking: favorite trail, best hike
  - ❓ Music: top 5 songs
  - ❓ Shows: 2 favorites, one-line takeaway each
- **My NYC line**: favorite spots as one line of stops; each deep-links to the 3D map
  - ❓ One-line intro
  - ❓ The spots (8 slots: best slice ×2, best view ×2, neighborhoods ×2, 2am ×2; change the kinds freely), each with a note and a map position (lat/lon). A stop with a name and `coords` links to `/?cam=<lon>,<lat>,3` (the 3D map, centred there); without coords it renders unlinked.

### /life (77 St, "Cooking, and everything else"): 3 ❓
- ❓ Cooking: one-line intro
- ❓ Cooking photo grid (6 slots; drop files in `apps/web/public/photos/cooking/`)
- ❓ "Everything else": 3 short notes (title + a line or two)

### /say-hi (South Ferry, "End of the line"): 2 ❓
- ❓ One line on what I'm looking for right now
- ✅ Link rows with a copy-email button (no JS: the button stays hidden and the address shows as select-to-copy text): tosharmadhruv@gmail.com · github.com/DhruvDS2 · linkedin.com/in/dhruv-sharma182 · x.com/DhruvSharma182 · devpost.com/dhruvds
- ✅ "Ask your AI about me": ChatGPT, Claude and Grok, each opened with a neutral summarize-this-site prompt (`askAiHref()` in `pages.ts`)
- ❓ The site's domain (until then the page passes its own origin)

## Hero (the map)
- ✅ Badge: ⚠ UNDER CONSTRUCTION
- ✅ Name: Dhruv Sharma
- ✅ Roles: Engineer → Researcher → Curious, casually
- ✅ Intro: "Hey, I'm Dhruv. I work at the intersection of ML research, RL environments and applied AI."
- ✅ Small line: CS at UT Dallas, May 2027

## Never
- No Texas A&M.
- No invented metrics or personal details.
- No puns.
- No copied signature lines from other people's sites.
