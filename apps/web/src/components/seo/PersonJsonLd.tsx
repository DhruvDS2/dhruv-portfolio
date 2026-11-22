import { PERSON_JSON_LD } from "@/lib/seo"

// schema.org Person for "/" (lane FB). Server-rendered, no JS. `<` is escaped so the JSON can
// never close the script tag.
export function PersonJsonLd() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(PERSON_JSON_LD).replace(/</g, "\\u003c") }}
    />
  )
}
