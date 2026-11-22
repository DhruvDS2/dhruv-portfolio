import type { Metadata } from "next"
import { sectionMetadata } from "@/lib/seo"
import { SayHiBody } from "@/components/pages/say-hi/SayHiBody"
import { sayHiPage } from "@/content/pages"

// /say-hi (South Ferry, "End of the line"). Lane PA. Shell, sign (h1) and footer come from the
// (sections) layout (Lane S3).
export const metadata: Metadata = sectionMetadata("say-hi")

export default function SayHiRoute() {
  return <SayHiBody page={sayHiPage} />
}
