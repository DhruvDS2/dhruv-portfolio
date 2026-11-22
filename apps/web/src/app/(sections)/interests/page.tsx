import type { Metadata } from "next";
import { InterestsBody } from "@/components/pages/interests/InterestsBody";
import { interestsPage } from "@/content/pages";

export const metadata: Metadata = {
  title: `${interestsPage.head.title} — Dhruv Sharma`,
};

// 79 St. The (sections) shell (Lane S3) renders the band, the station sign (h1) and the footer.
export default function InterestsPage() {
  return <InterestsBody page={interestsPage} />;
}
