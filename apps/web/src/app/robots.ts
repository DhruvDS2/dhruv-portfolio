import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/seo"

// /robots.txt: everything public is crawlable; the dev-only routes (404 in production anyway)
// and the API are not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/dev/", "/dev-shell"] },
    sitemap: new URL("/sitemap.xml", SITE_URL).toString(),
  }
}
