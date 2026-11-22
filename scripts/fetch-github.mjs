// Run by hand: `npm run data:github` (no longer a prebuild step: builds never hit the network,
// Nov 22 decision 38; the committed content/generated/github.json is what builds use). Writes weekly contribution totals for the GitHub skyline.
// Needs GITHUB_TOKEN (classic or fine-grained, read:user). Without it, writes an empty file
// and the section shows a "connect GitHub" state. Never fails the build.
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../apps/web/src/content/generated/github.json");
const login = process.env.GITHUB_LOGIN || "DhruvDS2";
const token = process.env.GITHUB_TOKEN;

const write = (data) => { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify(data, null, 2) + "\n"); };

if (!token) {
  console.log("[github] no GITHUB_TOKEN, skipping (skyline shows empty state)");
  write({ login, weeks: [], total: 0, fetchedAt: null });
  process.exit(0);
}

const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
  totalContributions weeks { firstDay contributionDays { contributionCount } } } } } }`;

try {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "dhruv-portfolio" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map((w) => ({ start: w.firstDay, total: w.contributionDays.reduce((s, d) => s + d.contributionCount, 0) }));
  write({ login, weeks, total: cal.totalContributions, fetchedAt: new Date().toISOString() });
  console.log(`[github] ${cal.totalContributions} contributions over ${weeks.length} weeks`);
} catch (e) {
  console.log("[github] fetch failed, keeping empty state:", e.message);
  write({ login, weeks: [], total: 0, fetchedAt: null });
}
