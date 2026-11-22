import type { Metadata } from "next"
import { LifeBody } from "@/components/pages/life/LifeBody"
import { lifePage } from "@/components/pages/shared/content"
import { profile } from "@/content/site"

// /life (77 St). Lane PA. Shell, sign (h1) and footer come from the (sections) layout (Lane S3).
export const metadata: Metadata = { title: `${lifePage.head.title} · ${profile.name}` }

export default function LifeRoute() {
  return <LifeBody page={lifePage} />
}
