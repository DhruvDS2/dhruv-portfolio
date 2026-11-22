import type { Metadata } from "next"
import { SayHiBody } from "@/components/pages/say-hi/SayHiBody"
import { sayHiPage } from "@/components/pages/shared/content"
import { profile } from "@/content/site"

// /say-hi (South Ferry, "End of the line"). Lane PA. Shell, sign (h1) and footer come from the
// (sections) layout (Lane S3).
export const metadata: Metadata = { title: `${sayHiPage.head.title} · ${profile.name}` }

export default function SayHiRoute() {
  return <SayHiBody page={sayHiPage} />
}
