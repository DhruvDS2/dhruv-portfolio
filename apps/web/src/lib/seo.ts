// SEO metadata for every public page (lane FB). Every string comes from content/*.ts
// (RULES 1, 13): titles are the page heads, descriptions are joined from facts already on the
// page, placeholders are dropped, and nothing here is invented. Pages call sectionMetadata(),
// projectMetadata() or HOME_METADATA; the root layout uses SITE_METADATA.
import type { Metadata } from "next"
import { profile } from "@/content/site"
import { getProject, projects } from "@/content/projects"
import {
  aboutPage, experiencePage, interestsPage, isPlaceholder, lifePage, pageLabels, projectsPage, sayHiPage,
} from "@/content/pages"
import { SECTIONS, type SectionId } from "@/lib/sections"

/**
 * THE site URL: metadataBase, canonicals, the sitemap, robots.txt and the JSON-LD all read it.
 * The real domain is still a question for Dhruv (docs/CONTENT.md ❓ #4). Never guess one: until
 * he answers, this stays the example.com TODO.
 */
export const SITE_URL = "https://example.com" // TODO(Dhruv): the real domain

/** public/og.png: a still of the city with the name (scripts/og.mjs). */
export const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, type: "image/png", alt: profile.name }

const real = (xs: readonly string[]) => xs.filter((x) => !isPlaceholder(x))
/** "<lead>: a · b · c." from the real items only; undefined when nothing real is left. */
function joined(items: readonly string[], sep: string, lead?: string): string | undefined {
  const r = real(items)
  if (r.length === 0) return undefined
  return `${lead ? `${lead}: ` : ""}${r.join(sep)}.`
}

/** "/" and the fallback for any page without its own: the hero lines. */
export const SITE_DESCRIPTION = `${profile.tagline} ${profile.smallLine}.`

const subtitle = (id: SectionId) => SECTIONS.find((s) => s.id === id)?.sub ?? ""

const SECTION_SEO: Record<SectionId, { title: string; description?: string }> = {
  about: {
    title: aboutPage.head.title,
    description: joined(aboutPage.shortVersion.workingOn, " · ", pageLabels.about.workingOn)?.concat(` ${profile.smallLine}.`),
  },
  projects: { title: projectsPage.head.title, description: joined(projects.map((p) => p.name), " · ") },
  experience: {
    title: experiencePage.head.title,
    description: joined(experiencePage.stops.map((s) => `${s.role}, ${s.org}`), "; "),
  },
  interests: {
    title: interestsPage.head.title,
    description: joined(interestsPage.tiles.map((t) => t.title), ", ", interestsPage.headings.tiles),
  },
  // The zone subtitle is the page's own one-liner ("Cooking, and everything else").
  life: { title: lifePage.head.title, description: joined([subtitle("life")], "") },
  "say-hi": {
    title: sayHiPage.head.title,
    description: joined(sayHiPage.links.filter((l) => !isPlaceholder(l)).map((l) => l.label), " · ", sayHiPage.head.note),
  },
}

// The X handle from the X link in content/site.ts ("https://x.com/<handle>").
const xHref = profile.socials.find((s) => s.label === "X")?.href
const X_HANDLE = xHref && !isPlaceholder(xHref) ? `@${new URL(xHref).pathname.replace(/^\/+|\/+$/g, "")}` : undefined

function social(title: string, description: string, path?: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      type: "website", siteName: profile.name, title, description, images: [OG_IMAGE],
      ...(path ? { url: path } : {}),
    },
    twitter: {
      card: "summary_large_image", title, description, images: [OG_IMAGE],
      ...(X_HANDLE ? { creator: X_HANDLE } : {}),
    },
  }
}

/** Title "<page> · Dhruv Sharma" (or just the name), description, canonical, Open Graph, X card. */
export function pageMetadata({ title, description, path }: { title?: string; description?: string; path: string }): Metadata {
  const full = title ? `${title} · ${profile.name}` : profile.name
  const desc = description ?? SITE_DESCRIPTION
  return {
    title: { absolute: full },
    description: desc,
    alternates: { canonical: path },
    ...social(full, desc, path),
  }
}

/** Root layout: metadataBase and the site-wide defaults. No canonical here (pages set their own). */
export const SITE_METADATA: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: profile.name,
  description: SITE_DESCRIPTION,
  applicationName: profile.name,
  ...social(profile.name, SITE_DESCRIPTION),
}

export const HOME_METADATA: Metadata = pageMetadata({ description: SITE_DESCRIPTION, path: "/" })

export function sectionMetadata(id: SectionId): Metadata {
  const s = SECTION_SEO[id]
  return pageMetadata({ title: s.title, description: s.description, path: `/${id}` })
}

export function projectMetadata(slug: string): Metadata {
  const p = getProject(slug)
  if (!p) return {}
  return pageMetadata({ title: p.name, description: isPlaceholder(p.tagline) ? undefined : p.tagline, path: `/projects/${p.slug}` })
}

/** Every public, indexable path: "/", the section pages, every project page. */
export function sitePaths(): string[] {
  return ["/", ...SECTIONS.map((s) => s.href), ...projects.map((p) => `/projects/${p.slug}`)]
}

/** schema.org Person for "/": only the name, the site URL and the profile links in content/site.ts. */
export const PERSON_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: profile.name,
  url: SITE_URL,
  sameAs: profile.socials.map((s) => s.href).filter((h) => !isPlaceholder(h)),
} as const
