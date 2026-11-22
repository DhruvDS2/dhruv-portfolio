import type { Metadata, Viewport } from "next";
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

// Dark is the identity (DESIGN.md §2): no day/night theme switch in v1.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body className="ds-night min-h-screen">{children}</body>
    </html>
  );
}
