import type { Metadata } from "next"
import { sectionMetadata } from "@/lib/seo"
import { LifeBody } from "@/components/pages/life/LifeBody"
import { lifePage } from "@/content/pages"

// /life (77 St). Lane PA. Shell, sign (h1) and footer come from the (sections) layout (Lane S3).
export const metadata: Metadata = sectionMetadata("life")

export default function LifeRoute() {
  return <LifeBody page={lifePage} />
}
