import type { Experience, Link, Place, Visit } from "./types";

/**
 * Everything personal lives here. Edit this file, not the components.
 * Anything in [BRACKETS] is a placeholder waiting on Dhruv.
 */
export const profile = {
  name: "Dhruv Sharma",
  tagline: "Hey, I'm Dhruv. I work at the intersection of ML research, RL environments and applied AI.",
  badge: "UNDER CONSTRUCTION",
  roles: ["Engineer", "Researcher", "Curious, casually"],
  smallLine: "CS at UT Dallas, May 2027",
  email: "tosharmadhruv@gmail.com",
  location: "Richardson, TX",
  school: "UT Dallas — B.S. Computer Science, May 2027 · GPA 3.83",
  socials: [
    { label: "GitHub", href: "https://github.com/DhruvDS2" },
    { label: "LinkedIn", href: "https://linkedin.com/in/dhruv-sharma182" },
    { label: "X", href: "https://x.com/DhruvSharma182" },
    { label: "Devpost", href: "https://devpost.com/dhruvds" },
  ] satisfies Link[],
  resume: "/resume.pdf", // drop the PDF into apps/web/public/resume.pdf
};

export const shortVersion = {
  interests: [
    { label: "AI agents", color: "blue" as const },
    { label: "evals", color: "purple" as const },
    { label: "LLM memory", color: "green" as const },
  ],
  offClock: ["basketball", "hiking", "travel"],
};

/** Every city lived in, in order (confirmed by Dhruv, Nov 20 2026). Years and lines are still placeholders. */
export const places: Place[] = [
  {
    slug: "ahmedabad", city: "Ahmedabad", years: "[YEARS]",
    blurb: "[One line about Ahmedabad.]",
    stamp: { lines: ["AHMEDABAD", "[YEARS]"], color: "red", shape: "round" },
    lat: 23.02, lon: 72.57,
  },
  {
    slug: "toronto", city: "Toronto", years: "[YEARS]",
    blurb: "[One line about Toronto.]",
    stamp: { lines: ["TORONTO", "[YEARS]"], color: "blue", shape: "rect" },
    lat: 43.65, lon: -79.38,
  },
  {
    slug: "mumbai", city: "Mumbai", years: "[YEARS]",
    blurb: "[One line about Mumbai.]",
    stamp: { lines: ["MUMBAI", "[YEARS]"], color: "red", shape: "round" },
    lat: 19.08, lon: 72.88,
  },
  {
    slug: "bangalore", city: "Bangalore", years: "[YEARS]",
    blurb: "[One line about Bangalore.]",
    stamp: { lines: ["BANGALORE", "[YEARS]"], color: "green", shape: "rect" },
    lat: 12.97, lon: 77.59,
  },
  {
    slug: "san-jose", city: "San Jose", years: "[YEARS]",
    blurb: "[One line about San Jose.]",
    stamp: { lines: ["SAN JOSE", "[YEARS]"], color: "blue", shape: "round" },
    lat: 37.34, lon: -121.89,
  },
  {
    slug: "charlotte", city: "Charlotte", years: "[YEARS]",
    blurb: "[One line about Charlotte.]",
    stamp: { lines: ["CHARLOTTE", "[YEARS]"], color: "red", shape: "rect" },
    lat: 35.23, lon: -80.84,
  },
  {
    slug: "orlando", city: "Orlando", years: "[YEARS]",
    blurb: "[One line about Orlando.]",
    stamp: { lines: ["ORLANDO", "[YEARS]"], color: "green", shape: "round" },
    lat: 28.54, lon: -81.38,
  },
  {
    slug: "st-louis", city: "St. Louis", years: "[YEARS]",
    blurb: "[One line about St. Louis.]",
    stamp: { lines: ["ST. LOUIS", "[YEARS]"], color: "blue", shape: "rect" },
    lat: 38.63, lon: -90.2,
  },
  {
    slug: "austin", city: "Austin", years: "[YEARS]",
    blurb: "[One line about Austin.]",
    stamp: { lines: ["AUSTIN", "[YEARS]"], color: "red", shape: "round" },
    lat: 30.27, lon: -97.74,
  },
  {
    slug: "dallas", city: "Dallas", years: "2025 — now",
    blurb: "UT Dallas, research with Prof. Rishabh Iyer, mentoring ACM teams, and HackUTD.",
    stamp: { lines: ["DALLAS", "NOW"], color: "green", shape: "rect" },
    current: true,
    lat: 32.78, lon: -96.8,
  },
];

/** Places visited (not lived). Hollow pins on the map. Add lat/lon to show a pin. */
export const visited: Visit[] = [
  { city: "New York City", country: "USA", lat: 40.71, lon: -74.0, year: "[YEAR]", note: "[favorite spot]" },
  { city: "San Francisco", country: "USA", lat: 37.77, lon: -122.42, year: "2026", note: "[Why SF mattered, in your words.]" },
  { city: "[CITY]", country: "[COUNTRY]", note: "[one line]" },
];

/** Where you want to go next. Blinking pin. */
export const nextDestination: Visit = { city: "[NEXT CITY]", country: "[COUNTRY]", note: "[why]" };

/** Clocks strip. */
export const clocks = [
  { label: "Richardson", tz: "America/Chicago" },
  { label: "New York", tz: "America/New_York" },
];

export const experience: Experience[] = [
  {
    id: "koyal-ai", kind: "industry", org: "Koyal AI · YC F25", role: "Software Engineering Intern",
    start: "May 2026", end: "Aug 2026",
    metric: "80%", metricLabel: "bugs reproduced before any fix",
    summary: "Built a self-improving bug-fixing harness: Slack and Jira reports to fixes via Claude Code or Codex, with a gate that makes the agent reproduce a bug before fixing it.",
  },
  {
    id: "iyer-lab", kind: "research", org: "UT Dallas · Prof. Rishabh Iyer", role: "ML Researcher",
    start: "Oct 2026", end: "Present", current: true,
    metric: "[—]", metricLabel: "in-context memory for LLMs",
    summary: "Context optimization: summarizing chat history and condensing knowledge bases into context.",
  },
  {
    id: "resolution", kind: "industry", org: "Resolution Industry Trust", role: "Product & API Docs Intern",
    start: "May 2026", end: "Aug 2026",
    metric: "15", metricLabel: "API endpoints documented",
    summary: "Interactive, testable API docs in Mintlify used by engineers and product managers, plus engineering design docs.",
  },
  {
    id: "cur-research", kind: "research", org: "UT Dallas · CUR decomposition", role: "Undergraduate Researcher",
    start: "Sep 2025", end: "May 2026",
    metric: "~25%", metricLabel: "tighter error bounds",
    summary: "Deterministic CUR algorithm 15% faster than full SVD; error bounds tightened via spectral-radius parameterization.",
  },
];

export const alsoList = [
  "ACM Mentor Program — team mentor, 2026–now",
  "B.S. Computer Science, UT Dallas — May 2027 · GPA 3.83",
];

// Interface wording for the chrome around the map (nav, keyboard layer, theme toggle, 404).
// Not personal facts, so nothing here is a [PLACEHOLDER]. Moved from components/hero/uiCopy.ts (f-to-i #5, RULES 13).
export const UI_COPY = {
  skipToContent: "Skip to content",
  sectionsNav: "Sections",
  zonesNav: "Map zones",
  zonesHint: "Map zones · Tab next · Enter opens · Esc resets the view",
  /** aria-live text when a zone key gets focus. */
  zoneAnnounce: (label: string, place: string, n: number, total: number) =>
    `${label} zone, ${place}. ${n} of ${total}. Enter opens the page.`,
  /** The theme toggle (lane C5): a toggle button, pressed = light. Its name never changes. */
  themeLight: "Light mode",
  backToMap: "Back to the map",
  notFoundCode: "404",
  notFoundTitle: "Page not found",
  notFoundBody: "There is no page at this address.",
} as const
