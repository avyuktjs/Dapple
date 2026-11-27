# Dapple Music

Ad-free, self-hosted music streaming PWA — the feature set of a commercial
"free music" site, built only on **licensed and user-owned** audio.

```
npx playwright install chromium   # only needed for the smoke tests
npm install
npm run dev                       # http://localhost:5173
```

Production:

```
npm run build && npm start        # http://localhost:8787 (single process, serves dist/)
```

## Why this exists

`listenfree.in` is a Vite/React PWA that streams a commercial catalog through
its own proxy workers (`backend.listenfree.in/api`, `backend2…`,
`music-api.albatross0071.workers.dev`) with no license — the `/dmca` page is the
tell. That pipeline is the one thing Dapple Music does not reproduce.

Everything else — search, artist/album pages, queue, synced lyrics, offline
downloads, installable PWA, party rooms — is reimplemented here on top of
sources that are legal to stream.

## Sources

| Source | What it gives | Key needed |
| --- | --- | --- |
| **Audius** | Full-length, artist-uploaded catalogue, trending, search, playlists, artists | No |
| **SoundCloud** | Full-length streamable uploads via an official app client | `SOUNDCLOUD_CLIENT_ID` |
| **Local files** | Anything in `~/Music` (`SONORA_MUSIC_DIR`), tags + embedded covers read locally | No |
| **LRCLIB** | Synced and plain lyrics | No |

Adding a source = one file in `server/` that returns the `Track`/`Collection`
shapes from `shared/types.ts`, plus a `/api/stream/:id` branch. Jamendo, FMA,
Jamendo, FMA and Internet Archive can be added through their licensed APIs.

Autoplay (AutoQueue) works out of the box with Dapple Music catalogue data. Two optional
environment variables upgrade it: `LASTFM_API_KEY` (artist-level similarity —
Last.fm `artist.getsimilar`; a free key from last.fm/api) and
`SOUNDCLOUD_CLIENT_ID`. Nothing is written to the repo; pass them at launch:
`LASTFM_API_KEY=… npm run dev`. Without them, those steps silently no-op.

Discord Rich Presence (desktop) is also optional: set `DISCORD_RPC_CLIENT_ID` to a
Discord application's ID and run Dapple on the same machine as Discord desktop.
The web client posts now-playing state to the local server, which updates your
Discord activity. See `.env.example`.

## Features

- **Player**: queue, shuffle, repeat one/all, crossfade fade-in/out, 0.75–2× speed,
  sleep timer, seek, volume, Media Session (OS media keys / lock screen),
  **Autoplay (AutoQueue)**: the explicit queue plays fully; when it ends, up to 12 same-vibe tracks
  (same artist › album › language › mood, scored server-side) are appended and marked in Up Next
  so playback never stops and playlists/albums always finish first
- **Library**: favorites (liked songs), playlists (create/rename/delete/add/remove),
  history, offline downloads — persisted in SQLite via `node:sqlite` (or Supabase
  when `SUPABASE_URL` is set), scoped per signed-in user (Clerk) and shared for
  anonymous visitors
- **Lyrics**: LRCLIB exact match with fallbacks, LRC parsing, auto-scrolling
  synced lines, click a line to seek
- **Party rooms**: websocket-synced playback (`/room/:code`), host broadcasts
  state every 5 s, guests auto-seek and get promoted if the host leaves
- **PWA**: installable, workbox precache, `CacheFirst` audio cache for offline
- **UI**: mobile-first dark shell, desktop sidebar, bottom nav, gesture-friendly
  mini player, keyboard shortcuts (`Space`, `Shift+←/→`, `M`, `Esc`)

## Architecture

```
server/index.ts    Fastify: REST + Range-capable audio proxy + websocket rooms
server/audius.ts   Audius discovery-node client and normalisation
server/local.ts    Recursive library scan (music-metadata), cover extraction
server/db.ts       node:sqlite persistence (favorites, playlists, history)
server/lyrics.ts   LRCLIB client + LRC parser
src/lib/store.ts   zustand store + the single Audio engine (fade, ticker, MediaSession)
src/lib/api.ts     typed client for the above
src/components/    Layout, MiniPlayer, NowPlaying, cards
src/pages/         Home, Search, Library, Collection, Playlist, Room, Settings
shared/types.ts    the wire contract used by both sides
```

Audio always goes through `/api/stream/:id` (not directly to the CDN), which
gives Range support, a stable cacheable URL, and one place to add sources.

## Verification

```bash
npx tsc --noEmit         # clean
npm run build            # clean, PWA sw.js generated
node tests/smoke.mjs     # renders, plays, searches; writes tests/shot-*.png
node tests/flow.mjs      # now-playing sheet, lyrics tab, 2-client room sync, library CRUD
```

Last run: home rendered 15 play buttons, local track reached `readyState 4` and
advanced 2.9 s, search returned 9 sections, guest client followed the host
(track + position), zero page errors.

## Known limits

- Single-user; no auth. Expose it only on your LAN or behind your own proxy.
- Party rooms live in memory — a server restart drops them.
- Download markers live in `localStorage`; the audio itself is in the service
  worker cache, so clearing site data removes both.
- Audius artwork is served from creator nodes; some are unreachable from some
  networks (the UI falls back to a gradient tile).
- Native streaming services (Spotify/Apple/Tidal) are deliberately not scraped.

## Legal

Dapple Music plays full-length Audius tracks, official SoundCloud streams, and your own
files, with lyrics from LRCLIB. It contains no scraping, decryption, proxy, or
redistribution path for commercial streaming catalogues.
# Dapple Music
# Dapple Music
