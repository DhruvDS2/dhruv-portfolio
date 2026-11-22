// INTERIM content shim for Lane PA (/about, /life, /say-hi and SectionBody).
//
// Every page component in components/pages/* and components/section-body imports its data from
// THIS file only. It mirrors Lane H's page content model (content/types.ts + content/pages.ts,
// not merged yet) with the same export names and shapes, so the swap is one file:
//
//   export * from "@/content/pages"
//   export type { AboutPage, LifePage, SayHiPage, … } from "@/content/types"
//   (+ keep `pageLabels` below until the model carries its own labels)
//
// Until then it only re-arranges what already exists in content/*. Anything Dhruv hasn't given
// is "[PLACEHOLDER]" (RULES 1, 4). The only strings written here are section headings and small
// labels taken from docs/PAGES-RUN.md §C, Dhruv's own wording.
import type { Link, Place, Visit } from "@/content/types"
import { beliefs, now, sf } from "@/content/personal"
import { places, profile, visited, nextDestination } from "@/content/site"

/* ── types (identical to Lane H's content/types.ts) ─────────────────────────────────────── */

export type { Link, Place, Visit }
export type PageId = "about" | "projects" | "experience" | "interests" | "life" | "say-hi"
export interface PageHead { id: PageId; title: string; station: string; note?: string }
export interface Photo { src: string | null; alt: string; caption?: string; kind?: "image" | "video" }
export interface NowRow { id: "building" | "studying" | "listening" | "watching" | "doing"; label: string; items: string[] }
export interface Chapter { id: string; index: number; place: Place; city: string; years: string; line: string; photo: Photo; current: boolean }
export interface LineStop { id: string; name: string; lat: number; lon: number; now?: boolean }
export interface TransferStation {
  id: string; city: string; country: string; lat?: number; lon?: number
  when: string; where: string; why: string; photo: Photo
}
export interface Belief { title: string; body: string }
export interface AboutPage {
  head: PageHead
  headings: { shortVersion: string; now: string; line: string; visited: string; beliefs: string; next: string; links: string }
  shortVersion: { name: string; photo: Photo; roles: string[]; intro: string; sentences: string[]; workingOn: string[]; motto: string }
  now: { updated: string; rows: NowRow[] }
  line: { chapters: Chapter[]; stops: LineStop[] }
  visited: { transfers: TransferStation[]; others: Visit[]; next: Visit }
  beliefs: Belief[]
  next: { nearTerm: string; longTerm: string }
  links: Link[]
}
export interface LifeNote { id: string; title: string; body: string }
export interface LifePage {
  head: PageHead
  headings: { cooking: string; notes: string }
  cooking: { intro: string; photos: Photo[] }
  notes: LifeNote[]
}
export type AskAiId = "chatgpt" | "claude" | "grok"
export interface AskAiTarget { id: AskAiId; label: string }
export interface SayHiPage {
  head: PageHead
  headings: { lookingFor: string; links: string; askAi: string }
  lookingFor: string
  email: { address: string; href: string; copyLabel: string; copiedLabel: string }
  links: Link[]
  askAi: { intro: string; promptTemplate: string; siteUrl: string; targets: AskAiTarget[] }
}

/* ── helpers (same names and behaviour as content/pages.ts) ─────────────────────────────── */

export const PLACEHOLDER = "[PLACEHOLDER]"

/** True for "[PLACEHOLDER]", legacy "[YEARS]"-style hints, a src-less Photo, or a Link with a placeholder href. */
export function isPlaceholder(v: string | Photo | Link | null | undefined): boolean {
  if (v == null) return true
  if (typeof v === "string") {
    const t = v.trim()
    return t === "" || (t.startsWith("[") && t.endsWith("]"))
  }
  if ("href" in v) return isPlaceholder(v.href)
  return v.src == null
}

const ph = (s: string | undefined): string => (s == null || isPlaceholder(s) ? PLACEHOLDER : s)
const phList = (xs: string[]): string[] => {
  const real = xs.filter((x) => !isPlaceholder(x))
  return real.length ? real : [PLACEHOLDER]
}
const phPhoto = (): Photo => ({ src: null, alt: PLACEHOLDER, caption: PLACEHOLDER })
const photo = (src: string | undefined, caption?: string): Photo =>
  src ? { src, alt: ph(caption), caption: caption === undefined ? undefined : ph(caption) } : phPhoto()

const emailLink: Link = { label: "Email", href: `mailto:${profile.email}` }
/** Email + every social. No resume link: apps/web/public/resume.pdf doesn't exist yet. */
const allLinks: Link[] = [emailLink, ...profile.socials]

/* ── /about (Times Sq) ──────────────────────────────────────────────────────────────────── */

const nyc = visited.find((v) => v.city === "New York City")
const sfo = visited.find((v) => v.city === "San Francisco")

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
    photo: phPhoto(),
    roles: profile.roles,
    intro: profile.tagline,
    sentences: [PLACEHOLDER],
    // Stated by Dhruv in docs/PAGES-RUN.md §C (About → the short version).
    workingOn: ["ML research on LLM in-context memory with Prof. Rishabh Iyer", "RL environments", "Applied AI projects"],
    motto: PLACEHOLDER,
  },
  now: {
    updated: now.updated,
    rows: [
      { id: "building", label: "Building", items: phList(now.building) },
      { id: "studying", label: "Studying", items: [profile.smallLine] },
      { id: "listening", label: "Listening", items: phList(now.listening) },
      { id: "watching", label: "Watching", items: [PLACEHOLDER] },
      // The two activities Dhruv named in PAGES-RUN §C; details still ❓.
      { id: "doing", label: "Doing", items: ["Cooking", "Basketball"] },
    ],
  },
  line: {
    chapters: places.map((p, i) => ({
      id: p.slug, index: i + 1, place: p, city: p.city,
      years: ph(p.years), line: ph(p.blurb), photo: photo(p.photo, p.caption), current: Boolean(p.current),
    })),
    stops: places.flatMap((p) =>
      p.lat != null && p.lon != null ? [{ id: p.slug, name: p.city, lat: p.lat, lon: p.lon, now: p.current || undefined }] : [],
    ),
  },
  visited: {
    transfers: [
      {
        id: "new-york", city: nyc?.city ?? "New York City", country: nyc?.country ?? "USA", lat: nyc?.lat, lon: nyc?.lon,
        when: ph(nyc?.year), where: PLACEHOLDER, why: PLACEHOLDER, photo: photo(nyc?.photo),
      },
      {
        id: "san-francisco", city: sfo?.city ?? "San Francisco", country: sfo?.country ?? "USA", lat: sfo?.lat, lon: sfo?.lon,
        when: sf.when, where: sf.where, why: ph(sf.note), photo: photo(sfo?.photo),
      },
    ],
    others: visited.filter((v) => v !== nyc && v !== sfo),
    next: nextDestination,
  },
  beliefs: beliefs.slice(0, 4).map((b) => ({ title: ph(b.title), body: ph(b.body) })),
  next: { nearTerm: PLACEHOLDER, longTerm: PLACEHOLDER },
  links: allLinks,
}

/* ── /life (77 St) ──────────────────────────────────────────────────────────────────────── */

export const lifePage: LifePage = {
  head: { id: "life", title: "Life", station: "77 St" },
  headings: { cooking: "Cooking", notes: "Everything else" },
  cooking: { intro: PLACEHOLDER, photos: Array.from({ length: 6 }, phPhoto) },
  notes: [1, 2, 3].map((n) => ({ id: `note-${n}`, title: PLACEHOLDER, body: PLACEHOLDER })),
}

/* ── /say-hi (South Ferry) ──────────────────────────────────────────────────────────────── */

const ASK_AI_BASE: Record<AskAiId, string> = {
  chatgpt: "https://chatgpt.com/?q=",
  claude: "https://claude.ai/new?q=",
  grok: "https://grok.com/?q=",
}

export const sayHiPage: SayHiPage = {
  head: { id: "say-hi", title: "Say hi", station: "South Ferry", note: "End of the line" },
  headings: { lookingFor: "What I'm looking for", links: "Links", askAi: "Ask your AI about me" },
  lookingFor: PLACEHOLDER,
  email: { address: profile.email, href: `mailto:${profile.email}`, copyLabel: "Copy email", copiedLabel: "Copied" },
  links: allLinks,
  // Neutral placeholders until Lane H's prompt text lands (brief: never invent it here).
  askAi: {
    intro: PLACEHOLDER,
    promptTemplate: PLACEHOLDER,
    siteUrl: PLACEHOLDER,
    targets: [{ id: "chatgpt", label: "ChatGPT" }, { id: "claude", label: "Claude" }, { id: "grok", label: "Grok" }],
  },
}

/** Prefilled chat URL. Pass the real origin (e.g. window.location.origin) while siteUrl is a placeholder. */
export function askAiHref(id: AskAiId, siteUrl: string = sayHiPage.askAi.siteUrl): string {
  const prompt = sayHiPage.askAi.promptTemplate.replace("{url}", siteUrl)
  return ASK_AI_BASE[id] + encodeURIComponent(prompt)
}

/* ── small labels the page model doesn't carry yet (handoff to Lane H) ──────────────────── */

/** Field and row labels used by the PA pages. Words from PAGES-RUN §C. Move into content/pages.ts. */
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
  },
  life: { photo: "Photo" },
  sayHi: { opensChat: "opens a new chat" },
} as const
