import type { Metadata, Viewport } from "next";
import type { ProjectStation } from "@dhruv/city";
// Constants-only subpath (no three.js in the eager JS; docs/handoffs/f-to-i.md §1).
import { LAYERS, VERTICAL } from "@dhruv/city/constants";
import { SiteNav } from "@/components/Nav";
import { CityStage } from "@/components/hero/CityStage";
import { UI_COPY } from "@/components/hero/uiCopy";
import { PhoneNav } from "@/components/phone";
import { projects } from "@/content/projects";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dhruv Sharma",
  description: "Dhruv Sharma builds AI agents and researches how LLMs remember. CS @ UT Dallas.",
  metadataBase: new URL("https://example.com"), // TODO: real domain (TASKS.md)
  openGraph: { title: "Dhruv Sharma", description: "AI agents, evals, LLM memory. And New York.", type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#050607",
  colorScheme: "dark",
};

// Two typefaces only (RULES 10): Inter Tight (fallback for Helvetica Neue) and JetBrains Mono.
// Loaded by the browser at runtime, not at build time (builds never hit the network, RULES).
// Self-hosting both is a Lane I handoff (docs/handoffs/f-to-i.md).
const FONTS =
  "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;700&family=JetBrains+Mono:wght@400;500;700&display=swap";

// Project-line stations (Lane C) from content/projects.ts. Only real "YYYY-MM" dates are passed;
// "[PLACEHOLDER]" dates stay undefined (never invented).
const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PROJECT_STATIONS: ProjectStation[] = projects.map((p) => ({
  slug: p.slug,
  name: p.name,
  tagline: p.tagline,
  date: p.date && YEAR_MONTH.test(p.date) ? p.date : undefined,
  featured: p.featured !== undefined,
}));

// Dark is the identity (DESIGN.md §2): no day/night theme switch in v1.
// The nav, the map and the phone nav live here, outside {children}, so they persist across
// client navigations (the station dive needs one live canvas). Pages render above the map
// inside `.sg-page` (globals.css).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body className="ds-night min-h-screen">
        <a href="#content" className="sg-skip">{UI_COPY.skipToContent}</a>
        <SiteNav />
        <CityStage layerGap={LAYERS.gapDefault} verticalScale={VERTICAL.scaleDefault} projects={PROJECT_STATIONS} />
        <div id="content" tabIndex={-1} className="sg-page">
          {children}
        </div>
        <PhoneNav />
      </body>
    </html>
  );
}
