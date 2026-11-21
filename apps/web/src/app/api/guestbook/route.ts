import { NextResponse } from "next/server";
import { redis, redisEnabled } from "@/lib/redis";

export const dynamic = "force-dynamic";

const clean = (v: unknown, max: number) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, max);

export async function GET() {
  if (!redisEnabled) return NextResponse.json({ entries: [] }, { status: 503 });
  const raw = await redis<string[]>("LRANGE", "guestbook:approved", 0, 299);
  const entries = raw.map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
  return NextResponse.json({ entries }, { headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate=300" } });
}

export async function POST(req: Request) {
  if (!redisEnabled) return NextResponse.json({ error: "guestbook closed" }, { status: 503 });
  const body = await req.json().catch(() => null);
  if (!body || body.website) return NextResponse.json({ ok: true }); // honeypot: pretend success

  const entry = {
    name: clean(body.name, 40),
    city: clean(body.city, 60),
    note: clean(body.note, 120),
    lat: Number(body.lat),
    lon: Number(body.lon),
    at: new Date().toISOString(),
  };
  if (!entry.name || !entry.city || !entry.note || !Number.isFinite(entry.lat) || !Number.isFinite(entry.lon)) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const fresh = await redis<string | null>("SET", `guestbook:rl:${ip}`, "1", "EX", 120, "NX");
  if (fresh === null) return NextResponse.json({ error: "slow down" }, { status: 429 });

  await redis("LPUSH", "guestbook:pending", JSON.stringify(entry));
  await redis("LTRIM", "guestbook:pending", 0, 999);
  return NextResponse.json({ ok: true, pending: true });
}
