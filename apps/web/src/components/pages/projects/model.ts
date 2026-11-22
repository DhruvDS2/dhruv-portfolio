/**
 * TEMPORARY page model for /projects and /projects/[slug] (Lane PB).
 *
 * Lane H is adding the typed page-content model in `content/pages.ts` (+ types in
 * `content/types.ts`). Until it lands on `next`, this file mirrors its shapes (same type
 * names, same fields) and builds them from the content that exists today. On rebase:
 * delete this file, `../experience/model.ts` and `../interests/model.ts`, and import the
 * same names from `@/content/pages` / `@/content/types`. No component changes needed.
 *
 * Rules (RULES.md): every value comes from content/*; anything unknown is "[PLACEHOLDER]".
 */
import { projects } from "@/content/projects"
import type { Link, Project, ProjectCategory } from "@/content/types"

/* ── primitives (Lane H: content/types.ts) ─────────────────────────────── */

export type PageId = "about" | "projects" | "experience" | "interests" | "life" | "say-hi"
export interface PageHead { id: PageId; title: string; station: string; note?: string }
export interface Photo { src: string | null; alt: string; caption?: string; kind?: "image" | "video" }
export interface Stat { value: string; label: string }
export interface Fact { label: string; value: string }
export interface ListItem { title: string; by?: string; note?: string }

export interface CategoryMeta {
  id: ProjectCategory
  label: string
  /** MTA route bullet letter/number for the filter chip (DESIGN.md route colors). */
  bullet: string
  color: string
  ink: "#FFFFFF" | "#000000"
}
export interface FeaturedProject { project: Project; demo: Photo; metric: Stat; category: CategoryMeta }
export interface RestProject { project: Project; tags: string[]; category: CategoryMeta }
export interface ProjectsPage {
  head: PageHead
  headings: { featured: string; rest: string; filterAll: string }
  featured: FeaturedProject[]
  rest: RestProject[]
  categories: CategoryMeta[]
}
export interface StopRef { slug: string; name: string }
export interface CaseStudy {
  project: Project
  category: CategoryMeta
  hero: Photo
  headings: { context: string; problem: string; approach: string; results: string; stack: string; links: string; next: string; prev: string }
  context: string[]
  problem: string[]
  approach: string[]
  results: string[]
  metrics: Stat[]
  stack: string[]
  links: Link[]
  prev: StopRef | null
  next: StopRef | null
}

/* ── placeholder helpers (Lane H: content/pages.ts) ─────────────────────── */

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

export const ph = (s: string | undefined): string => (s == null || isPlaceholder(s) ? PLACEHOLDER : s)
export const phList = (xs: string[]): string[] => {
  const real = xs.filter((x) => !isPlaceholder(x))
  return real.length ? real : [PLACEHOLDER]
}
export const PH_PHOTO: Photo = { src: null, alt: PLACEHOLDER, caption: PLACEHOLDER }
export const PLACEHOLDER_LINK: Link = { label: PLACEHOLDER, href: PLACEHOLDER }
const PH_STAT: Stat = { value: PLACEHOLDER, label: PLACEHOLDER }

/* ── /projects ──────────────────────────────────────────────────────────── */

/** Category → MTA route bullet (HERO-NYC "Projects" table; colors from DESIGN.md §2). */
export const CATEGORIES: readonly CategoryMeta[] = [
  { id: "agents", label: "Agents", bullet: "4", color: "#00933C", ink: "#FFFFFF" },
  { id: "ml-research", label: "ML research", bullet: "B", color: "#FF6319", ink: "#FFFFFF" },
  { id: "infra", label: "Infra", bullet: "A", color: "#0039A6", ink: "#FFFFFF" },
  { id: "product", label: "Product", bullet: "N", color: "#FCCC0A", ink: "#000000" },
  { id: "graphics", label: "Graphics", bullet: "G", color: "#6CBE45", ink: "#FFFFFF" },
  { id: "hackathon", label: "Hackathons", bullet: "7", color: "#B933AD", ink: "#FFFFFF" },
]

export function categoryMeta(id: ProjectCategory | undefined): CategoryMeta {
  const c = CATEGORIES.find((x) => x.id === id)
  if (!c) throw new Error(`project category missing or unknown: ${String(id)} (set it in content/projects.ts)`)
  return c
}

const MAX_FEATURED = 4
const featuredProjects = projects.filter((p) => p.featured).slice(0, MAX_FEATURED)
const demoOf = (p: Project): Photo =>
  p.media ? { src: p.media.src, alt: p.media.alt, kind: "video" } : { ...PH_PHOTO, kind: "video" }

export const projectsPage: ProjectsPage = {
  head: { id: "projects", title: "Projects", station: "Union Sq" },
  headings: { featured: "Featured", rest: "And the rest", filterAll: "All lines" },
  featured: featuredProjects.map((p) => ({
    project: p,
    demo: demoOf(p),
    metric: p.stats[0] ? { value: ph(p.stats[0].value), label: ph(p.stats[0].label) } : { ...PH_STAT },
    category: categoryMeta(p.category),
  })),
  rest: projects
    .filter((p) => !featuredProjects.includes(p))
    .map((p) => ({ project: p, tags: phList(p.stack).slice(0, 4), category: categoryMeta(p.category) })),
  categories: CATEGORIES.filter((c) => projects.some((p) => p.category === c.id)),
}

/* ── /projects/[slug] ───────────────────────────────────────────────────── */

type Part = "context" | "problem" | "approach" | "results"
// Lane H tags each section with `part`; today's projects.ts has headings only, so map by heading.
const partOf = (heading: string): Part =>
  /context/i.test(heading) ? "context"
  : /problem|idea/i.test(heading) ? "problem"
  : /result|shipped so far|status/i.test(heading) ? "results"
  : "approach"
const partBody = (p: Project, part: Part): string[] =>
  p.sections.filter((s) => partOf(s.heading) === part).flatMap((s) => s.body).map(ph)
const orPh = (xs: string[]): string[] =>
  xs.some((x) => !isPlaceholder(x)) ? xs.filter((x) => !isPlaceholder(x)) : [PLACEHOLDER]

export function caseStudy(slug: string): CaseStudy | undefined {
  const i = projects.findIndex((p) => p.slug === slug)
  if (i < 0) return undefined
  const p = projects[i]
  const ref = (q: Project | undefined): StopRef | null => (q ? { slug: q.slug, name: q.name } : null)
  return {
    project: p,
    category: categoryMeta(p.category),
    hero: demoOf(p),
    headings: {
      context: "Context", problem: "Problem", approach: "Approach", results: "Results",
      stack: "Stack", links: "Links", next: "Next stop", prev: "Previous stop",
    },
    context: partBody(p, "context").filter((x) => !isPlaceholder(x)),
    problem: orPh(partBody(p, "problem")),
    approach: orPh(partBody(p, "approach")),
    results: orPh(partBody(p, "results")),
    metrics: p.stats.length ? p.stats.map((s) => ({ value: ph(s.value), label: ph(s.label) })) : [{ ...PH_STAT }],
    stack: phList(p.stack),
    links: p.links.length ? p.links : [PLACEHOLDER_LINK],
    prev: ref(projects[i - 1]),
    next: ref(projects[i + 1]),
  }
}
