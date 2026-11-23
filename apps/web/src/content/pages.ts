/**
 * Page content model for the section pages (docs/PAGES-RUN.md §C). Page lanes import from here;
 * the raw data stays in site.ts / projects.ts / personal.ts and is referenced, never copied.
 *
 * Placeholders: anything Dhruv hasn't given yet is "[PLACEHOLDER]" (or a legacy "[BRACKET]"
 * hint, normalized here), a Photo with src: null, a Link whose href is "[PLACEHOLDER]", or
 * coords: null. Use isPlaceholder() to style them; never replace them with invented text.
 */
import type {
  AboutPage, AlsoGroup, AskAiId, Belief, CaseStudy, CaseStudyPart, CategoryMeta, Chapter,
  ExperiencePage, ExperienceStop, FeaturedProject, Footer, InterestsPage, LifePage, Link, LineStop, ListItem,
  Photo, Project, ProjectCategory, ProjectsPage, RestProject, SayHiPage, Stat, TransferStation,
} from "./types";
import { places, profile, visited, nextDestination, experience } from "./site";
import { projects } from "./projects";
import {
  aboutExtras, basketball, beliefs, hackathons, hiking, interests, life, now, sayHi, sf, shelf, topFive,
} from "./personal";

/* ───────────────────────── helpers ───────────────────────── */

export const PLACEHOLDER = "[PLACEHOLDER]";

/** True for "[PLACEHOLDER]", legacy "[YEARS]"-style hints, a src-less Photo, or a Link with a placeholder href. */
export function isPlaceholder(v: string | Photo | Link | null | undefined): boolean {
  if (v == null) return true;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" || (t.startsWith("[") && t.endsWith("]"));
  }
  if ("href" in v) return isPlaceholder(v.href);
  return v.src == null;
}

/** Normalize a value that may be a legacy bracket hint to "[PLACEHOLDER]". */
const ph = (s: string | undefined): string => (s == null || isPlaceholder(s) ? PLACEHOLDER : s);
const phList = (xs: string[]): string[] => {
  const real = xs.filter((x) => !isPlaceholder(x));
  return real.length ? real : [PLACEHOLDER];
};
const PH_PHOTO: Photo = { src: null, alt: PLACEHOLDER, caption: PLACEHOLDER };
const photo = (src: string | null | undefined, alt?: string, caption?: string): Photo =>
  src ? { src, alt: ph(alt), caption: caption === undefined ? undefined : ph(caption) } : { ...PH_PHOTO };
export const PLACEHOLDER_LINK: Link = { label: PLACEHOLDER, href: PLACEHOLDER };
const PH_STAT: Stat = { value: PLACEHOLDER, label: PLACEHOLDER };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11" → "Nov 2026"; anything else (e.g. "[PLACEHOLDER]") → "[PLACEHOLDER]". Formats, never guesses. */
export function monthYear(date: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(date.trim());
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${month} ${m[1]}` : PLACEHOLDER;
}

const emailLink: Link = { label: "Email", href: `mailto:${profile.email}` };
/** Email + every social. The resume link is left out until apps/web/public/resume.pdf exists. */
const allLinks: Link[] = [emailLink, ...profile.socials];

/* ───────────────────────── /about (Times Sq) ───────────────────────── */

export const chapters: Chapter[] = places.map((p, i) => ({
  id: p.slug,
  index: i + 1,
  place: p,
  city: p.city,
  years: ph(p.years),
  line: ph(p.blurb),
  photo: photo(p.photo, p.caption, p.caption),
  current: Boolean(p.current),
}));

/** The 10 lived-in cities for <AboutGlobe stops={…}>; stop id = chapter id = city slug. */
export const lineStops: LineStop[] = places.flatMap((p) =>
  p.lat != null && p.lon != null ? [{ id: p.slug, name: p.city, lat: p.lat, lon: p.lon, now: p.current || undefined }] : [],
);

const nyc = visited.find((v) => v.city === "New York City");
const sfo = visited.find((v) => v.city === "San Francisco");
const transfers: TransferStation[] = [
  {
    id: "new-york",
    city: nyc?.city ?? "New York City",
    country: nyc?.country ?? "USA",
    lat: nyc?.lat,
    lon: nyc?.lon,
    when: ph(nyc?.year),
    where: PLACEHOLDER,
    why: PLACEHOLDER,
    photo: photo(nyc?.photo),
  },
  {
    id: "san-francisco",
    city: sfo?.city ?? "San Francisco",
    country: sfo?.country ?? "USA",
    lat: sfo?.lat,
    lon: sfo?.lon,
    when: sf.when,
    where: sf.where,
    why: ph(sf.note),
    photo: photo(sfo?.photo),
  },
];

export const aboutPage: AboutPage = {
  head: { id: "about", title: "About", station: "Times Sq" },
  headings: {
    shortVersion: "The short version",
    now: "Now",
    line: "The line",
    visited: "Transfer stations",
    beliefs: "What I believe",
    next: "What's next",
    links: "Links",
  },
  shortVersion: {
    name: profile.name,
    photo: photo(aboutExtras.photo),
    roles: profile.roles,
    intro: profile.tagline,
    sentences: aboutExtras.sentences.map(ph),
    // Stated by Dhruv in docs/PAGES-RUN.md §C (About → the short version).
    workingOn: [
      "ML research on LLM in-context memory with Prof. Rishabh Iyer",
      "RL environments",
      "Applied AI projects",
    ],
    motto: ph(aboutExtras.motto),
  },
  now: {
    updated: now.updated,
    rows: [
      { id: "building", label: "Building", items: phList(now.building) },
      { id: "studying", label: "Studying", items: [profile.smallLine] },
      { id: "listening", label: "Listening", items: phList(now.listening) },
      { id: "watching", label: "Watching", items: phList(aboutExtras.watching) },
      // The two activities Dhruv named in PAGES-RUN §C; details still ❓.
      { id: "doing", label: "Doing", items: ["Cooking", "Basketball"] },
    ],
  },
  line: { chapters, stops: lineStops },
  visited: {
    transfers,
    others: visited.filter((v) => v !== nyc && v !== sfo),
    next: nextDestination,
  },
  beliefs: beliefs.slice(0, 4).map((b): Belief => ({ title: ph(b.title), body: ph(b.body) })),
  next: { nearTerm: ph(aboutExtras.nearTerm), longTerm: ph(aboutExtras.longTerm) },
  links: allLinks,
};

/* ───────────────────────── /projects (Union Sq) ───────────────────────── */

/** Category → MTA route bullet (HERO-NYC "Projects" table; colors from DESIGN.md). */
export const CATEGORIES: readonly CategoryMeta[] = [
  { id: "agents", label: "Agents", bullet: "4", color: "#009952", ink: "#FFFFFF" },
  { id: "ml-research", label: "ML research", bullet: "B", color: "#EB6800", ink: "#FFFFFF" },
  { id: "infra", label: "Infra", bullet: "A", color: "#0062CF", ink: "#FFFFFF" },
  { id: "product", label: "Product", bullet: "N", color: "#F6BC26", ink: "#000000" },
  { id: "graphics", label: "Graphics", bullet: "G", color: "#799534", ink: "#FFFFFF" },
  { id: "hackathon", label: "Hackathons", bullet: "7", color: "#9A38A1", ink: "#FFFFFF" },
];

export function categoryMeta(id: ProjectCategory): CategoryMeta {
  const c = CATEGORIES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown project category: ${id}`);
  return c;
}

const MAX_FEATURED = 4;
/** Featured = projects flagged `featured` in projects.ts, in file order, max 4. */
const featuredProjects = projects.filter((p) => p.featured).slice(0, MAX_FEATURED);

export const projectsPage: ProjectsPage = {
  head: { id: "projects", title: "Projects", station: "Union Sq" },
  headings: { featured: "Featured", rest: "And the rest", filterAll: "All lines" },
  featured: featuredProjects.map((p): FeaturedProject => ({
    project: p,
    demo: p.media ? { src: p.media.src, alt: p.media.alt, kind: "video" } : { ...PH_PHOTO, kind: "video" },
    metric: p.stats[0] ? { value: ph(p.stats[0].value), label: ph(p.stats[0].label) } : { ...PH_STAT },
    category: categoryMeta(p.category),
  })),
  rest: projects
    .filter((p) => !featuredProjects.includes(p))
    .map((p): RestProject => ({ project: p, tags: phList(p.stack).slice(0, 4), category: categoryMeta(p.category) })),
  categories: CATEGORIES.filter((c) => projects.some((p) => p.category === c.id)),
};

/* ───────────────────────── /projects/[slug] ───────────────────────── */

const partBody = (p: Project, part: CaseStudyPart): string[] =>
  p.sections.filter((s) => (s.part ?? "approach") === part).flatMap((s) => s.body).map(ph);
const orPh = (xs: string[]): string[] => (xs.some((x) => !isPlaceholder(x)) ? xs.filter((x) => !isPlaceholder(x)) : [PLACEHOLDER]);

/** Case study for /projects/[slug]: problem → approach → results → stack → links → next stop. */
export function caseStudy(slug: string): CaseStudy | undefined {
  const i = projects.findIndex((p) => p.slug === slug);
  if (i < 0) return undefined;
  const p = projects[i];
  const ref = (q: Project | undefined) => (q ? { slug: q.slug, name: q.name } : null);
  return {
    project: p,
    category: categoryMeta(p.category),
    hero: p.media ? { src: p.media.src, alt: p.media.alt, kind: "video" } : { ...PH_PHOTO, kind: "video" },
    headings: {
      context: "Context",
      problem: "Problem",
      approach: "Approach",
      results: "Results",
      stack: "Stack",
      links: "Links",
      next: "Next stop",
      prev: "Previous stop",
      date: "Date",
      status: "Status",
    },
    date: monthYear(p.date),
    context: partBody(p, "context").filter((x) => !isPlaceholder(x)),
    problem: orPh(partBody(p, "problem")),
    approach: orPh(partBody(p, "approach")),
    results: orPh(partBody(p, "results")),
    metrics: p.stats.length ? p.stats.map((s) => ({ value: ph(s.value), label: ph(s.label) })) : [{ ...PH_STAT }],
    stack: phList(p.stack),
    links: p.links.length ? p.links : [PLACEHOLDER_LINK],
    prev: ref(projects[i - 1]),
    next: ref(projects[i + 1]),
  };
}

/* ───────────────────────── /experience (Wall St) ───────────────────────── */

/** "Oct 2026" → sortable number; unknown → -1 (sinks to the bottom). */
const monthKey = (s: string): number => {
  const [m, y] = s.split(" ");
  const mi = MONTHS.indexOf(m ?? "");
  const yi = Number(y);
  return mi < 0 || !Number.isFinite(yi) ? -1 : yi * 12 + mi;
};

const stops: ExperienceStop[] = [...experience]
  .sort((a, b) => monthKey(b.start) - monthKey(a.start)) // stable: ties keep site.ts order
  .map((e): ExperienceStop => ({
    id: e.id,
    kind: e.kind,
    role: e.role,
    org: e.org,
    dates: `${e.start} – ${e.end}`,
    current: Boolean(e.current),
    metric: { value: ph(e.metric), label: ph(e.metricLabel) },
    line: e.summary,
    link: e.link ?? PLACEHOLDER_LINK,
  }));

const also: AlsoGroup[] = [
  {
    id: "clubs",
    label: "Clubs and leadership",
    // From site.ts alsoList: "ACM Mentor Program — team mentor, 2026–now".
    items: [{ title: "ACM Mentor Program", detail: "Team mentor", dates: "2026–now" }],
  },
  {
    id: "hackathons",
    label: "Hackathons",
    items: hackathons.map((h) => ({
      title: ph(h.name),
      detail: isPlaceholder(h.project) ? PLACEHOLDER : `${h.project}: ${ph(h.role)}`,
      dates: ph(h.date),
      link: h.link ? { label: "Devpost", href: h.link } : undefined,
    })),
  },
  {
    id: "teaching",
    label: "Teaching",
    items: [{ title: PLACEHOLDER, detail: PLACEHOLDER, dates: PLACEHOLDER }],
  },
];

export const experiencePage: ExperiencePage = {
  head: { id: "experience", title: "Experience", station: "Wall St" },
  headings: { line: "Work and research", also: "Also", education: "Education" },
  stops,
  also,
  // From profile.school: "UT Dallas — B.S. Computer Science, May 2027 · GPA 3.83".
  education: { school: "UT Dallas", degree: "B.S. Computer Science", graduation: "May 2027", gpa: "3.83" },
};

/* ───────────────────────── /interests (79 St) ───────────────────────── */

const showItems: ListItem[] = shelf
  .filter((s) => s.kind === "show")
  .map((s) => ({ title: ph(s.title), note: ph(s.takeaway) }));

export const interestsPage: InterestsPage = {
  head: { id: "interests", title: "Interests", station: "79 St" },
  headings: { tiles: "Off the clock", nycLine: "My NYC line" },
  tiles: [
    {
      id: "basketball",
      title: "Basketball",
      summary: ph(interests.summaries.basketball),
      photo: { ...PH_PHOTO },
      facts: [
        { label: "Favorite player", value: ph(basketball.favoritePlayer.name) },
        { label: "Favorite team", value: ph(basketball.favoriteTeam) },
        { label: "I play", value: ph(basketball.me.position) },
        { label: "Home court", value: ph(basketball.me.homeCourt) },
      ],
      list: basketball.mixtape.map((m) => ({ title: ph(m.title), by: ph(m.year), note: ph(m.why) })),
    },
    {
      id: "hiking",
      title: "Hiking",
      summary: ph(interests.summaries.hiking),
      photo: photo(hiking.photo),
      facts: [
        { label: "Favorite trail", value: ph(hiking.favoriteTrail) },
        { label: "Best hike", value: ph(hiking.bestHike) },
      ],
      list: [],
    },
    {
      id: "music",
      title: "Music",
      summary: ph(interests.summaries.music),
      photo: { ...PH_PHOTO },
      facts: [{ label: "Listening now", value: phList(now.listening).join(", ") }],
      list: topFive.map((t) => ({ title: ph(t.title), by: ph(t.artist) })),
    },
    {
      id: "shows",
      title: "Shows",
      summary: ph(interests.summaries.shows),
      photo: { ...PH_PHOTO },
      facts: [],
      list: showItems.length ? showItems : [{ title: PLACEHOLDER }],
    },
  ],
  nycLine: {
    name: "My NYC line",
    intro: ph(interests.nycLine.intro),
    stops: interests.nycLine.stops.map((s) => ({ ...s, name: ph(s.name), note: ph(s.note) })),
  },
};

/* ───────────────────────── /life (77 St) ───────────────────────── */

export const lifePage: LifePage = {
  head: { id: "life", title: "Life", station: "77 St" },
  headings: { cooking: "Cooking", notes: "Everything else" },
  cooking: {
    intro: ph(life.cooking.intro),
    photos: life.cooking.photos.map((p) => photo(p.src, p.alt, p.caption)),
  },
  notes: life.notes.map((n) => ({ id: n.id, title: ph(n.title), body: ph(n.body) })),
};

/* ───────────────────────── /say-hi (South Ferry) ───────────────────────── */

const ASK_AI_BASE: Record<AskAiId, string> = {
  chatgpt: "https://chatgpt.com/?q=",
  claude: "https://claude.ai/new?q=",
  grok: "https://grok.com/?q=",
};

export const sayHiPage: SayHiPage = {
  head: { id: "say-hi", title: "Say hi", station: "South Ferry", note: "End of the line" },
  headings: { lookingFor: "What I'm looking for", links: "Links", askAi: "Ask your AI about me" },
  lookingFor: ph(sayHi.lookingFor),
  email: { address: profile.email, href: `mailto:${profile.email}`, copyLabel: "Copy email", copiedLabel: "Copied" },
  links: allLinks,
  askAi: {
    intro: "Open a chat that reads this site and summarizes it for you.",
    promptTemplate:
      "Read Dhruv Sharma's personal website at {url} and summarize it for me: who he is, what he's working on, his main projects and experience, and how to reach him. Only use what the site says.",
    siteUrl: PLACEHOLDER,
    targets: [
      { id: "chatgpt", label: "ChatGPT" },
      { id: "claude", label: "Claude" },
      { id: "grok", label: "Grok" },
    ],
  },
};

/** Prefilled chat URL. Pass the real origin (e.g. window.location.origin) while siteUrl is a placeholder. */
export function askAiHref(id: AskAiId, siteUrl: string = sayHiPage.askAi.siteUrl): string {
  const prompt = sayHiPage.askAi.promptTemplate.replace("{url}", siteUrl);
  return ASK_AI_BASE[id] + encodeURIComponent(prompt);
}

/* ───────────────────────── footer (every page) ───────────────────────── */

export const footer: Footer = {
  name: profile.name,
  backToMap: { label: "Back to the map", href: "/" },
};

/** Field and row labels used by the PA pages. Words from PAGES-RUN §C (moved from the PA shim, Nov 22). */
export const pageLabels = {
  about: {
    workingOn: "Working on",
    motto: "Motto",
    updated: "Updated",
    photo: "Photo",
    when: "When",
    where: "Where",
    why: "Why it mattered",
    nearTerm: "Near term",
    longTerm: "Long term",
    now: "now",
    transfer: "Transfer",
    // About globe UI wording (lane G34, moved into content per RULES 13).
    globe: {
      list: "Cities I've lived in, in order",
      views: "Globe view",
      world: "World",
      usa: "USA",
      stop: "Stop",
      of: "of",
      hintPointer: "Drag to turn · pinch or ⌘/Ctrl + scroll to zoom",
      hintTouch: "Swipe sideways to turn · pinch to zoom",
    },
  },
  // Interface wording for the PB/P2 pages (labels only, no personal facts).
  projects: {
    /** Legend of the "And the rest" line filter (works without JS: radio inputs + CSS). */
    filter: "Filter by line",
    /** Screen-reader noun after each line's project count. */
    units: { one: "project", other: "projects" },
    demo: "Demo video",
    /** Shown past either end of the project line on /projects/[slug], linking back to /projects. */
    endOfLine: "End of the line",
    allProjects: "All projects",
    /** Status values from projects.ts, as shown on cards and case studies. */
    status: { shipped: "Shipped", building: "Building", planned: "Planned" },
  },
  experience: {
    kind: { industry: "Industry", research: "Research" },
    now: "Now",
    gpa: "GPA",
  },
  interests: {
    photo: "Photo",
    /** Shown next to a NYC-line stop that has coordinates: the link opens the 3D map there. */
    onMap: "On the map",
  },
  life: { photo: "Photo" },
  sayHi: {
    opensChat: "opens a new chat",
    /** No-JS fallback for the copy button: the address as one-click-select text. */
    copyFallback: "Select to copy",
  },
} as const
