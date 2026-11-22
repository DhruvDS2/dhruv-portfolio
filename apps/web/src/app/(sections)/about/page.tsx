import type { Metadata } from "next"
import { AboutBody } from "@/components/pages/about/AboutBody"
import { aboutPage } from "@/components/pages/shared/content"
import { profile } from "@/content/site"

// /about (Times Sq). Lane PA. The (sections) layout (Lane S3) adds the band, the station sign
// (the only h1) and the footer; this route renders the page body only.
export const metadata: Metadata = { title: `${aboutPage.head.title} · ${profile.name}` }

export default function AboutRoute() {
  return <AboutBody page={aboutPage} />
}
