import type { Project } from "./types";

/**
 * Add a project = add one object here. It automatically gets a card on the
 * home page and a case-study page at /projects/<slug>.
 * Set `category` and `date` ("YYYY-MM"; "[PLACEHOLDER]" until known, never guessed), and tag
 * each case-study section with `part` (context / problem / approach / results).
 * RULE: every number must be real. Unknown numbers stay as [PLACEHOLDER].
 */
export const projects: Project[] = [
  {
    slug: "faxtract",
    name: "Faxtract",
    tagline: "An agentic pipeline that turns degraded faxed referrals into validated, insurance-verified imaging orders.",
    year: "2026",
    date: "[PLACEHOLDER]",
    category: "agents",
    status: "shipped",
    featured: "light",
    route: ["FAX", "ORDER"],
    stats: [
      { value: "95.7%", label: "field accuracy" },
      { value: "20 min → 20 s", label: "per referral" },
      { value: "$0.015", label: "cost per referral" },
      { value: "60", label: "ground-truth documents" },
    ],
    stack: ["Python", "FastAPI", "Claude (vision)", "MCP", "Postgres/pgvector", "HL7 v2.5.1", "X12 270/271", "MLLP", "React", "TypeScript"],
    links: [{ label: "GitHub", href: "https://github.com/DhruvDS2/faxtract" }],
    sections: [
      { heading: "The problem", part: "problem", body: ["Imaging referrals still arrive by fax: skewed, noisy, half-handwritten. Someone has to read each one, check insurance, and re-key it into the hospital system. That takes about 20 minutes a referral."] },
      { heading: "What I built", part: "approach", body: [
        "An agentic pipeline that reads the fax, extracts every field, verifies eligibility, and emits a real HL7 order.",
        "A three-pass retriever over a pgvector store reads the insurer's coverage vocabulary from a first search and re-queries with it, fusing semantic and exact-code matching behind a hard payor filter.",
        "Hand-implemented X12 270/271 eligibility with balanced envelopes, HL7 v2.5.1 order messages, and MLLP framing over raw sockets against a threaded mock hospital that returns spec-correct ACKs.",
      ] },
      { heading: "Results", part: "results", body: ["95.7% field accuracy on a 60-document ground-truth corpus, at $0.015 per referral, cutting handling from 20 minutes to 20 seconds. All synthetic data, no PHI."] },
    ],
  },
  {
    slug: "bugfix-harness",
    name: "Bug-fix agent harness",
    tagline: "A self-improving harness that takes bugs from Slack and Jira to fixes via Claude Code or Codex. No fix without a reproduction.",
    year: "2026",
    date: "[PLACEHOLDER]",
    category: "agents",
    status: "shipped",
    featured: "dark",
    route: ["BUG", "FIX"],
    stats: [
      { value: "80%", label: "bugs faithfully reproduced" },
      { value: "2", label: "intake channels (Slack, Jira)" },
    ],
    stack: ["Claude Code", "Codex", "Multi-agent", "Git-resident memory", "Slack API", "Jira"],
    links: [],
    sections: [
      { heading: "Context", part: "context", body: ["Built at Koyal AI (YC F25) during my summer 2026 internship. It was my own harness, end to end."] },
      { heading: "How it works", part: "approach", body: [
        "Bug reports come in from Slack and Jira. A coordinator agent dispatches sub-agents that work against the codebase, with memory that lives in git.",
        "The key design choice: a gate that forces the agent to reproduce the bug before it's allowed to write a fix. Fixes without a repro are how agents ship confident nonsense.",
      ] },
      { heading: "Results", part: "results", body: ["Sub-agents faithfully reproduced 80% of reported bugs."] },
    ],
  },
  {
    slug: "kindling",
    name: "Kindling",
    tagline: "Tells sales which free schools are ready to buy and customer success which paid schools are slipping, counting school days, not calendar days.",
    year: "2026",
    date: "[PLACEHOLDER]",
    category: "product",
    status: "building",
    route: ["USAGE", "PIPELINE"],
    stats: [
      { value: "73% vs 37%", label: "PQL precision vs naive baseline" },
      { value: "22 / 28", label: "real converters caught" },
      { value: "200", label: "simulated schools, hidden outcomes" },
    ],
    stack: ["Python", "DuckDB", "SQL", "FastAPI", "n8n", "Slack", "Streamlit", "pytest"],
    links: [],
    sections: [
      { heading: "The idea", part: "problem", body: ["For a product-led K-12 company: score free schools on how ready they are to buy (PQL) and paid schools on churn risk, each with its top three reasons. Usage windows count school days, so winter break doesn't look like churn."] },
      { heading: "How it's tested", part: "approach", body: [
        "A simulated 2025–26 school year with 200 schools and hidden outcomes the scorer never reads (a test scans for it). No future data leaks: a test deletes later events and checks features don't change.",
        "The first run scored 100% precision, which I treated as a simulator bug. I added stalled schools and quiet converters, and left the scorer unchanged.",
      ] },
      { heading: "Results so far", part: "results", body: ["Against a naive '5+ tutors built' baseline, the PQL score flags 30 schools instead of 93, at 73% precision vs 37%, and catches 22 of the 28 real converters. Health score and churn backtest are next."] },
    ],
  },
  {
    slug: "phonegym",
    name: "PhoneGym",
    tagline: "A simulated phone environment where companies can measure how well their agents actually perform.",
    year: "2026",
    date: "[PLACEHOLDER]",
    category: "product",
    status: "building",
    route: ["AGENT", "SCORE"],
    stats: [{ value: "[ADD]", label: "[first real metric]" }],
    stack: ["[STACK]"],
    links: [],
    sections: [
      { heading: "The idea", part: "problem", body: ["The product is the environment, not the agents: a phone sandbox with graph-structured tasks and an eval system, open to any agent, not just one vendor's."] },
      { heading: "Status", part: "results", body: ["[What's built, what's next.]"] },
    ],
  },
  {
    slug: "pulseforge",
    name: "PulseForge",
    tagline: "A CI gate that catches changes that stay correct but get slower.",
    year: "2026",
    date: "[PLACEHOLDER]",
    category: "infra",
    status: "building",
    route: ["PR", "PASS/BLOCK"],
    stats: [{ value: "0.16 ms", label: "capture middleware overhead" }],
    stack: ["Python", "FastAPI", "ASGI", "Hypothesis", "S3-compatible store"],
    links: [],
    sections: [
      { heading: "How it works", part: "approach", body: ["Record real API traffic, sanitize secrets before anything hits disk, replay the same corpus against baseline and candidate builds, compare latency and error rates, and emit PASS or BLOCK in CI. No ML anywhere."] },
      { heading: "Shipped so far", part: "results", body: ["A deny-by-default sanitizer hardened with property-based tests, a SHA-256 content-addressed artifact store whose layout maps 1:1 onto S3 keys, and raw ASGI capture middleware at about 0.16 ms measured overhead. Replay, comparison and verdict are next."] },
    ],
  },
  {
    slug: "arguslabs",
    name: "ArgusLabs",
    tagline: "HackUTD 2026: safe legacy COBOL rewrites, verified with shadow diffs. I built the UI.",
    // date: HackUTD 2026 was Nov 2026 (personal.ts `hackathons`, Dhruv-provided).
    year: "2026", date: "2026-11", category: "hackathon", status: "shipped", stats: [], stack: ["[STACK]"], links: [],
    sections: [{ heading: "Overview", body: ["[Short write-up.]"] }],
  },
  {
    slug: "treatment-studio",
    name: "Treatment Studio",
    tagline: "AI film-treatment platform built at Koyal AI on the TMDB and Brave APIs.",
    year: "2026", date: "[PLACEHOLDER]", category: "product", status: "shipped", stats: [], stack: ["TMDB API", "Brave Search API", "LLMs"], links: [],
    sections: [{ heading: "Overview", body: ["[Short write-up.]"] }],
  },
  {
    slug: "software-rasterizer",
    name: "Software rasterizer",
    tagline: "A C++ renderer from scratch, heading toward Gaussian Splatting.",
    year: "2026", date: "[PLACEHOLDER]", category: "graphics", status: "building", stats: [], stack: ["C++"], links: [],
    sections: [{ heading: "Overview", body: ["[Short write-up.]"] }],
  },
];

export const getProject = (slug: string) => projects.find((p) => p.slug === slug);
