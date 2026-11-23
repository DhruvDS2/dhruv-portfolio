# INTEGRATIONS

Every live feature works without keys. It just falls back gracefully. Add runtime keys in
Vercel → Project → Settings → Environment Variables (and `.env.local` for dev;
see `.env.example`). The build needs no keys at all: deploy settings, env scopes and the
checklist are in [DEPLOY.md](DEPLOY.md).

| Feature | Needs | Without it |
| --- | --- | --- |
| NYC time, sunset, weather in the hero | nothing (Open-Meteo, free, no key) | n/a |
| Guestbook geocoding | nothing (Open-Meteo geocoding) | n/a |
| GitHub skyline | `GITHUB_TOKEN` **locally**, for `npm run data:github` (never the build) | the committed github.json |
| Spotify now playing | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` | boombox shows your top 5 "on repeat" |
| Guestbook | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | "guestbook opens soon" |

## GitHub skyline
1. GitHub → Settings → Developer settings → Personal access tokens → fine-grained, read-only, no repo access needed (public contribution data).
2. Put `GITHUB_TOKEN` in your local `.env.local` or shell, **not** in Vercel. `npm run data:github` runs `scripts/fetch-github.mjs` and rewrites `apps/web/src/content/generated/github.json`. Commit that file. Builds never fetch it (RULES: builds never hit the network; decision 38), so `npm run build` and Vercel use the committed JSON.
3. To keep it fresh, run `npm run data:github` and commit the JSON. The next deploy picks it up. A redeploy alone changes nothing. A scheduled GitHub Action that runs the script and commits would also work (TASKS).

## Spotify now playing
1. developer.spotify.com → create an app, redirect URI `http://localhost:3000/callback`.
2. Open `https://accounts.spotify.com/authorize?client_id=ID&response_type=code&redirect_uri=http://localhost:3000/callback&scope=user-read-currently-playing%20user-read-recently-played`, approve, and copy the `code` from the redirected URL.
3. Exchange it once:
   ```bash
   curl -X POST https://accounts.spotify.com/api/token \
     -u "ID:SECRET" -d grant_type=authorization_code -d code=CODE \
     -d redirect_uri=http://localhost:3000/callback
   ```
4. Put the `refresh_token` from the response in `SPOTIFY_REFRESH_TOKEN`. The route `/api/now-playing` refreshes access tokens itself.

## Guestbook (moderated)
1. upstash.com → create a free Redis database → copy the REST URL and token.
2. Visitors' pins go to `guestbook:pending`. **Nothing shows publicly until you approve it.**
3. Review from your terminal:
   ```bash
   UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... node scripts/guestbook-approve.mjs
   ```
   For each pin: approve, delete, skip or quit.
4. Built-in protections: honeypot field, 1 post per IP per 2 minutes, length limits, HTML stripped.

## Easter eggs
- **Click the Empire State** in the hero: cycles the crown lights (holiday → white → orange → blue).
- **Konami code** (↑ ↑ ↓ ↓ ← → ← → b a): a pixel plane flies across the skyline.
- **Knicks-win ESB colors:** planned. Needs your team and a scores API (TASKS M2).
