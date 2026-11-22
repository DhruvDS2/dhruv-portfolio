import type { Metadata } from "next"
import { sectionMetadata } from "@/lib/seo"
import { AboutBody } from "@/components/pages/about/AboutBody"
import { aboutPage } from "@/content/pages"

// /about (Times Sq). Lane PA. The (sections) layout (Lane S3) adds the band, the station sign
// (the only h1) and the footer; this route renders the page body only.
export const metadata: Metadata = sectionMetadata("about")

export default function AboutRoute() {
  return <AboutBody page={aboutPage} />
}
