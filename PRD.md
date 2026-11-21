# PRD: Dhruv Sharma Portfolio (v1, NYC 3D direction)

Last updated: Nov 20, 2026. This replaces the v0.2 pixel-skyline PRD.

## 1. Why this exists
I'm a CS student at UT Dallas, graduating May 2027. My work spans ML research, RL environments and applied AI. Resumes all look the same, so in under a minute the portfolio has to:

1. **Be remembered.** People should close the tab still picturing the 3D New York with the subway underneath it.
2. **Prove I build real things.** Every project shows real numbers, such as 95.7% field accuracy, 80% of bugs reproduced, and 73% vs 37% precision. Each one also links to a page with the details.
3. **Feel like a person.** I've lived in 10 cities across 3 countries, I love New York, and I play basketball, hike and travel. The site should carry all of that without being cheesy.

## 2. Audiences
| Who | What they want | Where they look |
| --- | --- | --- |
| Recruiter (30 s) | Name, school, grad date, best 2–3 things, contact | Hero copy, Experience, Projects |
| Hiring engineer (3 min) | How I think, what I actually built, the stack | Project pages, Experience |
| Founder / hackathon peer | Taste, energy, would I be fun to build with | The city itself, About, Interests |

## 3. The core idea
The hero is a layered 3D NYC, built to the spec in [docs/HERO-NYC.md](docs/HERO-NYC.md):

- **Layer 1 (underground):** the real subway.
- **Layer 2 (street level):** the five boroughs, with Manhattan and Downtown Brooklyn rising as 3D blocks.

**The map is the navigation.** Each borough is a section of the site, and clicking it flies the camera there and opens a panel:

| Borough | Section | Contents |
|---|---|---|
| Manhattan (Times Square) | About | Intro, an interactive 3D globe of the 10 cities I've lived in, and a short chapter per city |
| Brooklyn (Downtown) | Projects | Featured projects with demos and stats, plus "and the rest" |
| The Bronx | Experience | Work and research cards: headline metric, dates, one line each, plus an "also" list |
| Queens (JFK/LGA) | Travel | Places I've visited, including New York and San Francisco |
| Staten Island | Interests | Basketball, hiking, NYC, and more |
| The last stop | Say hi | Email, links, what I'm looking for, "ask your AI about me" |

## 4. Requirements

### Must have (v1)
- **The 3D city hero.** It has two layers, real subway routes, and real building footprints and heights for Manhattan and Downtown Brooklyn. It plays the intro animation and orbits slightly with the mouse.
- **Borough navigation:**
  - Hovering a borough lifts it.
  - Clicking flies the camera there and opens the section panel.
  - "Back to the map" returns to the full view.
  - The nav bullets (A P E T I S) do the same as clicking.
- **The About globe:** a 3D dotted globe that draws the 10 cities in order as flight arcs. It can be spun, zoomed and pinched, has World, USA and India shortcuts, and lets you click a city to fly to it.
- **The hero copy:** the UNDER CONSTRUCTION badge, the name, Engineer → Researcher → Curious, casually, the intro line, and "CS at UT Dallas, May 2027".
- **A page per project** at `/projects/<slug>`.
- **Works on phones.** On mobile the city becomes a simpler, touch-friendly view. Sections can still be reached by tapping a borough or using the nav.
- **Accessible:**
  - Every section is also reachable as plain HTML, with no WebGL needed. Search engines and screen readers get the full content.
  - Keyboard navigation works.
  - Reduced motion is respected.
- **Fast:**
  - Visitors get useful content in under 2.5 s on 4G (LCP).
  - The city data loads progressively after the page is usable.
  - Devices without WebGL get a static picture of the city instead.

### Should have (v1.1)
- A loading screen: a big segmented percentage counter, like a subway countdown clock, while the city data loads.
- A "Now" strip in the hero: what I'm building, researching, listening to and watching.
- A night/day toggle for the city.
- A generated OG image: a still of the city with my name.

### Could have (later)
- Live data: real subway arrivals at Times Square, or NYC weather affecting the lights.
- Easter eggs, like the ESB lights changing with the real schedule.

### Won't do
- Texas A&M anywhere on the site.
- Invented metrics, fake testimonials, or stock photos posing as mine.
- Puns in section names or copy.
- Copying another site's signature lines. "Unfinished, on purpose" belongs to Kushagra; my version is the UNDER CONSTRUCTION badge.

## 5. Success criteria
- A non-technical friend can say what I do after 10 seconds on the page.
- Every number on the site traces to something real (see RULES.md).
- The city holds 60 fps on a MacBook Air and doesn't stutter on a mid-range phone.
- Lighthouse on mobile: Performance ≥ 85 (WebGL costs a little), Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95.
- Adding a new project takes under 10 minutes and no component edits. That means one entry in `projects.ts`, and it appears as a stop in Brooklyn.

## 6. Content still needed from me
See [docs/CONTENT.md](docs/CONTENT.md). Every ❓ item there is something only I can provide.
