import type { Metadata } from "next";
import { sectionMetadata } from "@/lib/seo";
import { InterestsBody } from "@/components/pages/interests/InterestsBody";
import { interestsPage } from "@/content/pages";

export const metadata: Metadata = sectionMetadata("interests");

// 79 St. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function InterestsPage() {
  return <InterestsBody page={interestsPage} />;
}
