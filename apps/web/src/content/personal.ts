/**
 * The personal side of the site. Every [BRACKET] is waiting on Dhruv.
 * Only true things go here (see RULES.md).
 */

export const basketball = {
  favoritePlayer: {
    name: "[PLAYER]",
    team: "[TEAM]",
    number: "[#]",
    position: "[POS]",
    scoutingReport: ["[What you love about his game]", "[The moment you became a fan]", "[Why he's your guy]"],
  },
  me: {
    position: "[POSITION]",
    homeCourt: "[HOME COURT]",
    goToMove: "[GO-TO MOVE]",
    playsLike: "[PLAYER YOU PLAY LIKE]",
  },
  favoriteTeam: "[TEAM]",
  mixtape: [
    { title: "[Game or play #1]", year: "[YEAR]", why: "[Why it hooked you]" },
    { title: "[Game or play #2]", year: "[YEAR]", why: "[Why it hooked you]" },
    { title: "[Game or play #3]", year: "[YEAR]", why: "[Why it hooked you]" },
  ],
};

/** All-time top 5, shown under the boombox when nothing is playing live. */
export const topFive = [
  { title: "[SONG]", artist: "[ARTIST]" },
  { title: "[SONG]", artist: "[ARTIST]" },
  { title: "[SONG]", artist: "[ARTIST]" },
  { title: "[SONG]", artist: "[ARTIST]" },
  { title: "[SONG]", artist: "[ARTIST]" },
];

export type ShelfKind = "book" | "show" | "film";
export const shelf: { kind: ShelfKind; title: string; by?: string; takeaway: string; color: string }[] = [
  { kind: "book", title: "[BOOK]", by: "[AUTHOR]", takeaway: "[One-line takeaway]", color: "#A4442C" },
  { kind: "book", title: "[BOOK]", by: "[AUTHOR]", takeaway: "[One-line takeaway]", color: "#1F4FA3" },
  { kind: "book", title: "[BOOK]", by: "[AUTHOR]", takeaway: "[One-line takeaway]", color: "#2F6B4F" },
  { kind: "show", title: "[SHOW]", takeaway: "[One-line takeaway]", color: "#3A3833" },
  { kind: "show", title: "[SHOW]", takeaway: "[One-line takeaway]", color: "#C2541B" },
  { kind: "film", title: "[FILM]", takeaway: "[One-line takeaway]", color: "#6B4FA3" },
];

/** NYC guide drawn as subway lines. Each line = a category, each stop = a spot. */
export const nycGuide = [
  { line: "S", color: "#EE352E", name: "Best slice", stops: ["[SPOT]", "[SPOT]"] },
  { line: "V", color: "#0039A6", name: "Best view", stops: ["[SPOT]", "[SPOT]"] },
  { line: "N", color: "#FCCC0A", name: "Neighborhoods", stops: ["[NEIGHBORHOOD]", "[NEIGHBORHOOD]"] },
  { line: "2", color: "#00933C", name: "2am", stops: ["[SPOT]", "[SPOT]"] },
];

/** Draft principles. The first two come from real work; replace or keep. */
export const beliefs = [
  { title: "No fix without a repro.", body: "My bug-fix harness wasn't allowed to write a fix until it had reproduced the bug." },
  { title: "Check the checker.", body: "When Kindling's first backtest scored 100% precision, I treated it as a bug in the simulator, not a win." },
  { title: "[Principle 3]", body: "[One or two lines]" },
  { title: "[Principle 4]", body: "[One or two lines]" },
  { title: "[Principle 5]", body: "[One or two lines]" },
];

export const lessons = [
  {
    title: "A perfect score is a broken test.",
    story: "Kindling's first PQL run hit 100% precision. Instead of celebrating, I added harder cases to the simulator (stalled schools, quiet converters) and kept the scorer unchanged. Precision landed at 73%, a number I can actually defend.",
  },
  { title: "[What broke]", story: "[What happened and what you'd do differently]" },
  { title: "[What broke]", story: "[What happened and what you'd do differently]" },
];

export const hackathons = [
  { name: "HackUTD 2026", date: "Nov 2026", project: "ArgusLabs", role: "UI with a teammate, and the person explaining it to everyone", link: "https://devpost.com/dhruvds", color: "#D6467E" },
  { name: "[HACKATHON]", date: "[DATE]", project: "[PROJECT]", role: "[ROLE]", color: "#1F4FA3" },
];

export const thanks = [
  { name: "Prof. Rishabh Iyer", note: "[What you want to thank him for]", color: "#F7D55C" },
  { name: "[NAME]", note: "[Why]", color: "#C9D3F5" },
  { name: "[NAME]", note: "[Why]", color: "#F3B8CF" },
  { name: "[NAME]", note: "[Why]", color: "#D5EBC9" },
];

export const now = {
  updated: "November 2026",
  building: ["This site", "Kindling: the churn health score is next", "PhoneGym"],
  learning: ["LLM in-context memory (research with Prof. Iyer)", "[SOMETHING ELSE]"],
  reading: ["[BOOK]"],
  listening: ["[ARTIST/ALBUM]"],
};

export const uses = [
  { group: "Hardware", items: [{ name: "Mac laptop", note: "[model]" }, { name: "iPhone", note: "" }, { name: "Apple Watch", note: "" }] },
  { group: "Coding", items: [{ name: "[EDITOR]", note: "[theme / font]" }, { name: "Claude Code", note: "agentic coding" }, { name: "Codex", note: "agentic coding" }] },
  { group: "Design", items: [{ name: "details.so", note: "UI inspiration" }, { name: "Cosmos", note: "moodboards" }] },
  { group: "Everything else", items: [{ name: "[APP]", note: "[why]" }] },
];

export const sf = {
  when: "Summer 2026",
  where: "Koyal AI (YC F25)",
  note: "[Your thank-you to San Francisco, in your words. A few sentences on what it changed.]",
  signoff: "— Dhruv",
};
