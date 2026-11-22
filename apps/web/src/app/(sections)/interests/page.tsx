import type { Metadata } from "next";
import { InterestsBody } from "@/components/pages/interests/InterestsBody";
// TEMP (Lane H): switch to `import { interestsPage } from "@/content/pages"` when content/pages.ts lands.
import { interestsPage } from "@/components/pages/interests/model";

export const metadata: Metadata = {
  title: `${interestsPage.head.title} — Dhruv Sharma`,
};

// 79 St. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function InterestsPage() {
  return <InterestsBody page={interestsPage} />;
}
