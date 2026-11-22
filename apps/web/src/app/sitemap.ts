import type { MetadataRoute } from "next"
import { SITE_URL, sitePaths } from "@/lib/seo"

// /sitemap.xml: "/", every section page and every project page (lib/seo.ts sitePaths).
// No lastModified: there is no real per-page date to give, and none is invented.
export default function sitemap(): MetadataRoute.Sitemap {
  return sitePaths().map((path) => ({ url: new URL(path, SITE_URL).toString() }))
}
