import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const { SPOTIFY_CLIENT_ID: ID, SPOTIFY_CLIENT_SECRET: SECRET, SPOTIFY_REFRESH_TOKEN: REFRESH } = process.env;

interface Track { name: string; artists: { name: string }[]; album: { name: string; images: { url: string }[] }; external_urls: { spotify: string } }

const shape = (t: Track, isPlaying: boolean) => ({
  isPlaying,
  title: t.name,
  artist: t.artists.map((a) => a.name).join(", "),
  album: t.album.name,
  art: t.album.images.at(-1)?.url ?? null,
  url: t.external_urls.spotify,
});

export async function GET() {
  if (!ID || !SECRET || !REFRESH) return NextResponse.json({ configured: false }, { status: 503 });

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${ID}:${SECRET}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: REFRESH }),
    cache: "no-store",
  });
  if (!tokenRes.ok) return NextResponse.json({ error: "token" }, { status: 502 });
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const auth = { Authorization: `Bearer ${access_token}` };

  const now = await fetch("https://api.spotify.com/v1/me/player/currently-playing", { headers: auth, cache: "no-store" });
  if (now.status === 200) {
    const d = (await now.json()) as { is_playing: boolean; item: Track | null };
    if (d.item) return NextResponse.json(shape(d.item, d.is_playing), { headers: { "Cache-Control": "s-maxage=30" } });
  }
  const recent = await fetch("https://api.spotify.com/v1/me/player/recently-played?limit=1", { headers: auth, cache: "no-store" });
  if (recent.ok) {
    const d = (await recent.json()) as { items: { track: Track }[] };
    if (d.items[0]) return NextResponse.json(shape(d.items[0].track, false), { headers: { "Cache-Control": "s-maxage=60" } });
  }
  return NextResponse.json({ isPlaying: false, title: null });
}
