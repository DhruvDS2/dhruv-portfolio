/**
 * TEMPORARY page model for /experience (Lane PB). Mirrors Lane H's ExperiencePage in
 * content/pages.ts (not on `next` yet); see ../projects/model.ts for the rebase note.
 * Delete on rebase and import { experiencePage } from "@/content/pages".
 */
import { hackathons } from "@/content/personal"
import { alsoList, experience, profile } from "@/content/site"
import type { Experience, Link } from "@/content/types"
import { isPlaceholder, ph, PLACEHOLDER, PLACEHOLDER_LINK, type PageHead, type Stat } from "../projects/model"

export interface ExperienceStop {
  id: string
  kind: Experience["kind"]
  role: string
  org: string
  dates: string
  current: boolean
  metric: Stat
  line: string
  link: Link
}
export interface AlsoItem { title: string; detail: string; dates: string; link?: Link }
export interface AlsoGroup { id: "clubs" | "hackathons" | "teaching"; label: string; items: AlsoItem[] }
export interface ExperiencePage {
  head: PageHead
  headings: { line: string; also: string; education: string }
  /** Newest first. */
  stops: ExperienceStop[]
  also: AlsoGroup[]
  education: { school: string; degree: string; graduation: string; gpa: string }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "Oct 2026" → sortable number; unknown → -1 (sinks to the bottom). */
const monthKey = (s: string): number => {
  const [m, y] = s.split(" ")
  const mi = MONTHS.indexOf(m ?? "")
  const yi = Number(y)
  return mi < 0 || !Number.isFinite(yi) ? -1 : yi * 12 + mi
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

const stops: ExperienceStop[] = [...experience]
  .sort((a, b) => monthKey(b.start) - monthKey(a.start)) // stable: ties keep site.ts order
  .map((e) => ({
    id: slug(`${e.org}-${e.role}`),
    kind: e.kind,
    role: e.role,
    org: e.org,
    dates: `${e.start} – ${e.end}`,
    current: Boolean(e.current),
    metric: { value: ph(e.metric), label: ph(e.metricLabel) },
    line: e.summary,
    link: PLACEHOLDER_LINK, // no role links in content yet (docs/CONTENT.md ❓)
  }))

// site.ts alsoList: "ACM Mentor Program — team mentor, 2026–now" (the degree line goes to Education).
const clubs: AlsoItem[] = alsoList
  .filter((s) => !s.startsWith("B.S."))
  .map((s) => {
    const [title, rest = ""] = s.split(" — ")
    const [detail, dates] = rest.split(", ")
    return { title: ph(title), detail: ph(detail), dates: ph(dates) }
  })

// profile.school: "UT Dallas — B.S. Computer Science, May 2027 · GPA 3.83"
const school = /^(.*?) — (.*?), (.*?) · GPA (.*)$/.exec(profile.school)

export const experiencePage: ExperiencePage = {
  head: { id: "experience", title: "Experience", station: "Wall St" },
  headings: { line: "Work and research", also: "Also", education: "Education" },
  stops,
  also: [
    { id: "clubs", label: "Clubs and leadership", items: clubs.length ? clubs : [{ title: PLACEHOLDER, detail: PLACEHOLDER, dates: PLACEHOLDER }] },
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
    { id: "teaching", label: "Teaching", items: [{ title: PLACEHOLDER, detail: PLACEHOLDER, dates: PLACEHOLDER }] },
  ],
  education: {
    school: ph(school?.[1]),
    degree: ph(school?.[2]),
    graduation: ph(school?.[3]),
    gpa: ph(school?.[4]),
  },
}
