import type { Metadata } from "next";
import { ExperienceBody } from "@/components/pages/experience/ExperienceBody";
// TEMP (Lane H): switch to `import { experiencePage } from "@/content/pages"` when content/pages.ts lands.
import { experiencePage } from "@/components/pages/experience/model";

export const metadata: Metadata = {
  title: `${experiencePage.head.title} — Dhruv Sharma`,
};

// Wall St. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function ExperiencePage() {
  return <ExperienceBody page={experiencePage} />;
}
