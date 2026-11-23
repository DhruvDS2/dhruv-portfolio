// /dev/platform?id=<section>&view=content|along|detail|ceiling|stair-foot|stair-mid|stair-top&theme=dark|light&bloom=0 : a section's station platform with a STATIC
// camera (lane R3), for captures until R4's real camera (dive → stairs → platform) lands. The page's real content
// becomes the posters on the far wall, with the LED board and the Exit link, through the same PlatformOverlay
// the (sections) layout mounts. Dev only: production builds 404 here.
import type { Metadata } from "next"
import type { ReactNode } from "react"
import { notFound } from "next/navigation"
import { AboutBody } from "@/components/pages/about/AboutBody"
import { ProjectsBody } from "@/components/pages/projects/ProjectsBody"
import { ExperienceBody } from "@/components/pages/experience/ExperienceBody"
import { InterestsBody } from "@/components/pages/interests/InterestsBody"
import { LifeBody } from "@/components/pages/life/LifeBody"
import { SayHiBody } from "@/components/pages/say-hi/SayHiBody"
import { aboutPage, experiencePage, interestsPage, lifePage, projectsPage, sayHiPage } from "@/content/pages"
import { PLATFORM_INFO } from "@/components/platform"
import { SECTIONS, type SectionId } from "@/lib/sections"
import { isSectionId } from "@/lib/stations"
import { PlatformDev } from "./PlatformDev"

export const metadata: Metadata = { title: "Platform (dev)", robots: { index: false, follow: false } }

const BODIES: Record<SectionId, () => ReactNode> = {
  about: () => <AboutBody page={aboutPage} />,
  projects: () => <ProjectsBody page={projectsPage} />,
  experience: () => <ExperienceBody page={experiencePage} />,
  interests: () => <InterestsBody page={interestsPage} />,
  life: () => <LifeBody page={lifePage} />,
  "say-hi": () => <SayHiBody page={sayHiPage} />,
}

export default async function DevPlatformPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound()
  const sp = await searchParams
  const raw = typeof sp.id === "string" ? sp.id : "about"
  const id: SectionId = isSectionId(raw) ? raw : "about"
  const VIEWS = ["content", "along", "detail", "ceiling", "stair-foot", "stair-mid", "stair-top"] as const
  const view = VIEWS.find(v => v === sp.view) ?? "content"
  const label = SECTIONS.find(s => s.id === id)?.label ?? id
  return (
    <>
      <PlatformDev section={id} view={view} info={PLATFORM_INFO} />
      {/* The (sections) shell's structure (data-shell hooks), so the overlay's poster CSS applies as on a real page.
          The "along" view is the bare platform (no page). */}
      {view === "content" && <div data-shell="root" className="relative z-[1]">
        <div data-shell="panel" className="flex flex-col bg-[var(--sg-bg)] text-[var(--sg-ink)]">
          <main id="main" className="flex-1 px-4 pb-20 pt-7 md:px-8">
            <div className="mx-auto max-w-[1100px]">
              <div data-shell="sign"><h1 id="station-h1">{label}</h1></div>
              <div data-shell="content" className="ps-grid grid grid-cols-12 gap-x-4 gap-y-12 md:gap-x-6 md:gap-y-16">
                {BODIES[id]()}
              </div>
            </div>
          </main>
        </div>
      </div>}
    </>
  )
}
