export interface Link { label: string; href: string }

export interface Place {
  slug: string;
  city: string;          // display name, lowercase reads nicely in the serif italic
  years: string;
  blurb: string;
  photo?: string;        // /public path, e.g. "/photos/austin.jpg"
  caption?: string;
  stamp: { lines: string[]; color: "red" | "blue" | "green"; shape: "rect" | "round" };
  hobbies?: string[];
  current?: boolean;
  /** Map position. Leave undefined until known; the pin is hidden without it. */
  lat?: number;
  lon?: number;
  /** Best thing eaten / favorite spot there: shown on the map card and the food passport. */
  food?: string;
  spot?: string;
}

export interface Visit {
  city: string;
  country: string;
  lat?: number;
  lon?: number;
  year?: string;
  note?: string;
  food?: string;
  photo?: string;
}

export interface Experience {
  /** Stable id (kebab-case). Used for anchors on /experience: `#exp-<id>`. */
  id: string;
  kind: "industry" | "research";
  org: string;
  role: string;
  start: string;
  end: string;           // "Present" for current roles
  metric: string;
  metricLabel: string;
  summary: string;
  current?: boolean;
  /** Link for the role (company site, lab page, paper). Unknown → leave undefined (renders [PLACEHOLDER]). */
  link?: Link;
}

export type ProjectStatus = "shipped" | "building" | "planned";

export type ProjectCategory =
  | "agents"
  | "ml-research"
  | "infra"
  | "product"
  | "graphics"
  | "hackathon";

export interface Project {
  slug: string;
  name: string;
  tagline: string;       // one line, shown on cards
  year: string;
  /** "YYYY-MM", or "[PLACEHOLDER]" until Dhruv gives the month. Orders stations on the project line. */
  date: string;
  category: ProjectCategory;
  status: ProjectStatus;
  featured?: "light" | "dark";  // featured style on the home page
  route?: [string, string];     // "FAX" → "ORDER" — the one-line transformation
  stats: { value: string; label: string }[];
  stack: string[];
  links: Link[];
  media?: { src: string; alt: string };
  /** Case-study body, rendered on /projects/[slug]. Keep every number true. */
  sections: ProjectSection[];
}

/** Where a case-study section goes on /projects/[slug] (problem → approach → results). */
export type CaseStudyPart = "context" | "problem" | "approach" | "results";

export interface ProjectSection {
  heading: string;
  body: string[];
  /** Untagged sections render under "approach". */
  part?: CaseStudyPart;
}

/* ───────────────────────── Page content model (docs/PAGES-RUN.md §C) ─────────────────────────
 * One object per page, exported from content/pages.ts. Any value Dhruv hasn't given yet is the
 * string "[PLACEHOLDER]" (test with isPlaceholder() from content/pages.ts), a Photo with
 * src: null, or coords: null. Pages render those as visible placeholders; never fill them.
 */

export type PageId = "about" | "projects" | "experience" | "interests" | "life" | "say-hi";

/** The sign at the top of every section page. `station` is the subway stop the page is named for. */
export interface PageHead {
  id: PageId;
  title: string;
  station: string;
  /** Optional second line on the sign, e.g. "End of the line". */
  note?: string;
}

/** A real photo has a /public path in `src`; src: null renders a placeholder frame. */
export interface Photo {
  src: string | null;
  alt: string;
  caption?: string;
  /** Demos are muted looping videos; everything else is an image. Default "image". */
  kind?: "image" | "video";
}

export interface Stat { value: string; label: string }
export interface Fact { label: string; value: string }
export interface ListItem { title: string; by?: string; note?: string }

/* /about */

export interface NowRow { id: "building" | "studying" | "listening" | "watching" | "doing"; label: string; items: string[] }

/** One chapter per lived-in city. `id` = the city slug from `places`; anchor is `chapter-<id>`. */
export interface Chapter {
  id: string;
  /** Position on the line, 1-based (Ahmedabad = 1, Dallas = 10). */
  index: number;
  place: Place;
  city: string;
  years: string;
  /** What I was into there (one line). */
  line: string;
  photo: Photo;
  current: boolean;
}

/** Same shape as components/globe GlobeStop, so `aboutPage.line.stops` passes straight in. */
export interface LineStop { id: string; name: string; lat: number; lon: number; now?: boolean }

/** Visited (not lived) cities shown as transfer stations on the line. */
export interface TransferStation {
  id: string;
  city: string;
  country: string;
  lat?: number;
  lon?: number;
  when: string;
  /** Context for the visit, e.g. where I worked. */
  where: string;
  why: string;
  photo: Photo;
}

export interface Belief { title: string; body: string }

export interface AboutPage {
  head: PageHead;
  headings: { shortVersion: string; now: string; line: string; visited: string; beliefs: string; next: string; links: string };
  shortVersion: {
    name: string;
    photo: Photo;
    roles: string[];
    /** profile.tagline: the hero intro line. */
    intro: string;
    /** 3–4 first-person sentences on what I'm working on now. */
    sentences: string[];
    /** The facts those sentences must cover (stated by Dhruv in PAGES-RUN). Safe to show as chips. */
    workingOn: string[];
    motto: string;
  };
  now: { updated: string; rows: NowRow[] };
  line: { chapters: Chapter[]; stops: LineStop[] };
  visited: { transfers: TransferStation[]; others: Visit[]; next: Visit };
  beliefs: Belief[];
  next: { nearTerm: string; longTerm: string };
  links: Link[];
}

/* /projects and /projects/[slug] */

export interface CategoryMeta {
  id: ProjectCategory;
  label: string;
  /** MTA route bullet letter/number for the filter chip (DESIGN.md route colors). */
  bullet: string;
  color: string;
  /** Text color on the bullet (black on yellow). */
  ink: "#FFFFFF" | "#000000";
}

export interface FeaturedProject {
  project: Project;
  /** Looping muted demo. src: null until Dhruv adds one. */
  demo: Photo;
  /** The one huge number on the card. */
  metric: Stat;
  category: CategoryMeta;
}

export interface RestProject {
  project: Project;
  tags: string[];
  category: CategoryMeta;
}

export interface ProjectsPage {
  head: PageHead;
  headings: { featured: string; rest: string; filterAll: string };
  featured: FeaturedProject[];
  rest: RestProject[];
  /** Only categories that have at least one project, in CATEGORIES order. */
  categories: CategoryMeta[];
}

export interface StopRef { slug: string; name: string }

export interface CaseStudy {
  project: Project;
  category: CategoryMeta;
  hero: Photo;
  headings: { context: string; problem: string; approach: string; results: string; stack: string; links: string; next: string; prev: string; date: string; status: string };
  /** "Nov 2026" from projects.ts `date` ("YYYY-MM"), or "[PLACEHOLDER]" until Dhruv gives it. */
  date: string;
  context: string[];
  problem: string[];
  approach: string[];
  results: string[];
  metrics: Stat[];
  stack: string[];
  links: Link[];
  prev: StopRef | null;
  next: StopRef | null;
}

/* /experience */

export interface ExperienceStop {
  id: string;
  kind: Experience["kind"];
  role: string;
  org: string;
  dates: string;
  current: boolean;
  metric: Stat;
  line: string;
  link: Link;
}

export interface AlsoItem { title: string; detail: string; dates: string; link?: Link }
export interface AlsoGroup { id: "clubs" | "hackathons" | "teaching"; label: string; items: AlsoItem[] }

export interface ExperiencePage {
  head: PageHead;
  headings: { line: string; also: string; education: string };
  /** Newest first. */
  stops: ExperienceStop[];
  also: AlsoGroup[];
  education: { school: string; degree: string; graduation: string; gpa: string };
}

/* /interests */

export interface InterestTile {
  id: "basketball" | "hiking" | "music" | "shows";
  title: string;
  summary: string;
  photo: Photo;
  facts: Fact[];
  list: ListItem[];
}

export interface NycSpot {
  id: string;
  name: string;
  /** Which kind of spot (best slice, best view…). */
  kind: string;
  note: string;
  /** Map position for the deep link into the 3D map. null until known. */
  coords: { lat: number; lon: number } | null;
}

export interface InterestsPage {
  head: PageHead;
  headings: { tiles: string; nycLine: string };
  tiles: InterestTile[];
  nycLine: { name: string; intro: string; stops: NycSpot[] };
}

/* /life */

export interface LifeNote { id: string; title: string; body: string }

export interface LifePage {
  head: PageHead;
  headings: { cooking: string; notes: string };
  cooking: { intro: string; photos: Photo[] };
  notes: LifeNote[];
}

/* /say-hi */

export type AskAiId = "chatgpt" | "claude" | "grok";
export interface AskAiTarget { id: AskAiId; label: string }

export interface SayHiPage {
  head: PageHead;
  headings: { lookingFor: string; links: string; askAi: string };
  lookingFor: string;
  email: { address: string; href: string; copyLabel: string; copiedLabel: string };
  links: Link[];
  askAi: {
    intro: string;
    /** Prompt text; `{url}` is replaced with the site URL by askAiHref(). */
    promptTemplate: string;
    /** The public site URL. "[PLACEHOLDER]" until the domain exists: pass window.location.origin instead. */
    siteUrl: string;
    targets: AskAiTarget[];
  };
}

export interface Footer { name: string; backToMap: Link }
