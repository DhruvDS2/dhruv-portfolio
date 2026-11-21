// Review pending guestbook pins from your terminal.
//   UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... node scripts/guestbook-approve.mjs
// For each pending entry: [a]pprove, [d]elete, [s]kip, [q]uit.
import readline from "node:readline/promises";

const { UPSTASH_REDIS_REST_URL: URL_, UPSTASH_REDIS_REST_TOKEN: TOKEN } = process.env;
if (!URL_ || !TOKEN) { console.error("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN"); process.exit(1); }

const redis = async (...cmd) => {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmd.map(String)) });
  return (await r.json()).result;
};

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pending = await redis("LRANGE", "guestbook:pending", 0, -1);
if (!pending.length) { console.log("Nothing pending."); process.exit(0); }

for (const raw of pending.reverse()) {
  const e = JSON.parse(raw);
  const ans = (await rl.question(`\n${e.name} — ${e.city}\n  “${e.note}”\n[a]pprove [d]elete [s]kip [q]uit: `)).trim().toLowerCase();
  if (ans === "q") break;
  if (ans === "a") { await redis("LPUSH", "guestbook:approved", raw); await redis("LREM", "guestbook:pending", 1, raw); console.log("  approved"); }
  if (ans === "d") { await redis("LREM", "guestbook:pending", 1, raw); console.log("  deleted"); }
}
rl.close();
