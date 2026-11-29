import Fastify from "fastify";
import fastifyCompress from "@fastify/compress";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import type { Collection, GenreDetail, Track } from "../shared/types.ts";
import { GENRES, genreById } from "../shared/genres.ts";
import { BASE, GEO_IP, jiosaavn } from "./jiosaavn.ts";
import { deezerRelatedArtists, deezerArtistPicture, resolveJioSaavnArtistId } from "./similar.ts";
import { lastfmSimilarArtists } from "./lastfm.ts";
import { favorites, history, playlists } from "./db.ts";
import { lyricsFor } from "./lyrics.ts";
import { detectLanguage } from "./langdetect.ts";
import { getActor, getClerkUserId } from "./clerk.ts";
import { shortId } from "./ids.ts";
import { importPlaylist } from "./import.ts";

const PORT = Number(process.env.PORT ?? 8787);
const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "warn" } });

/** Shipped app version — bump alongside android/app/build.gradle versionName. */
const APP_VERSION = "6.7";

await app.register(fastifyWebsocket);
await app.register(fastifyCompress, {
  global: true,
  encodings: ["br", "gzip", "deflate"],
  threshold: 1024,
});

const TTL = <T>(ms: number) => {
  const map = new Map<string, { at: number; val: T }>();
  return {
    get(k: string): T | undefined {
      const hit = map.get(k);
      if (!hit) return undefined;
      if (Date.now() - hit.at > ms) { map.delete(k); return undefined; }
      return hit.val;
    },
    set(k: string, val: T) { map.set(k, { at: Date.now(), val }); },
    del(k: string) { map.delete(k); },
  };
};

type SwrEntry<T> = { at: number; val: T; loading?: boolean };

/** Serve stale data instantly and refresh in the background once it is older
 *  than `freshMs`. Keeps navigation responsive after the first view while still
 *  converging on fresh upstream data. */
async function swr<T>(
  map: Map<string, SwrEntry<T>>,
  key: string,
  freshMs: number,
  staleMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const hit = map.get(key);
  const now = Date.now();
  if (hit) {
    const age = now - hit.at;
    if (age <= freshMs) return hit.val;
    if (age <= staleMs) {
      if (!hit.loading) {
        hit.loading = true;
        load()
          .then((val) => map.set(key, { val, at: Date.now() }))
          .catch(() => { hit.loading = false; });
      }
      return hit.val;
    }
    map.delete(key);
  }
  const val = await load();
  map.set(key, { val, at: Date.now() });
  return val;
}

const searchCache = TTL<{ tracks: Track[]; collections: any[] }>(5 * 60_000);
const trackCache = TTL<Track>(10 * 60_000);
const collectionSwr = new Map<string, SwrEntry<any>>();
const homeSwr = new Map<string, SwrEntry<any>>();
const genreSwr = new Map<string, SwrEntry<GenreDetail>>();
const genreCoverCache = new Map<string, { at: number; cover?: string }>();
const relatedSwr = new Map<string, SwrEntry<{ tracks: Track[] }>>();
const streamUrlCache = TTL<string>(20 * 60_000);
const artCache = new Map<string, { at: number; ct: string; buf: Buffer }>();
const ART_TTL = 60 * 60_000;

const withTimeout = async <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<T>((resolve) => { t = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } finally {
    if (t) clearTimeout(t);
  }
};

/** Run async work with a small concurrency ceiling so browse pages never
 *  stampede the upstream catalog. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Same-song match across re-uploads: exact, one is a whole-word prefix of the
 * other ("naam lofi flip" → "naam"), or the shorter normalized title is a
 * prefix of the longer (≥5 chars). Word-prefix matching lets 4-letter seeds
 * like "Naam" dedupe their re-uploads. Keep in sync with src/lib/store.ts.
 */
const sameSong = (a: string, b: string): boolean => {
  if (!a || !b) return false;
  if (a === b) return true;
  const aw = a.split(" ").filter(Boolean);
  const bw = b.split(" ").filter(Boolean);
  if (!aw.length || !bw.length) return false;
  const [short, long] = aw.length <= bw.length ? [aw, bw] : [bw, aw];
  if (short.every((w, i) => long[i] === w)) return true; // word-boundary prefix
  const sa = short.join(" ");
  const la = long.join(" ");
  return sa.length >= 5 && la.startsWith(sa);
};

/** Deduplicate a track list by normalized title, keeping first occurrence. */
const dedupeTitles = (tracks: Track[]) => {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const k = normTitle(t.title);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
};

const normTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/feat(\.|uring)?.*$/i, " ")
    .replace(/ft\..*$/i, " ")
    .replace(/\b(official|music|video|audio|lyric(al)?s?|remaster(ed)?|slowed|reverb|hd|4k)\b/g, " ")
    .replace(/\b(lofi|flip|remix|mix|version|edit|cover|unplugged|karaoke|teaser|trailer|mashup|instrumental)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Same-language-family filter: hindi≈punjabi (Hindustani umbrella), everything else strict. */
const LANG_GROUP: Record<string, string[]> = {
  hindi: ["hindi", "punjabi"],
  punjabi: ["punjabi", "hindi"],
};
const strictLang = (lang: string | undefined) => (t: Track) =>
  !lang || !t.language ||
  t.language === lang ||
  (LANG_GROUP[t.language]?.includes(lang) ?? false) ||
  (LANG_GROUP[lang]?.includes(t.language) ?? false);

const parseList = (s: string | undefined) =>
  (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Resolve a name to a JioSaavn artist id using the one-call artist endpoint first;
 *  fall back to a full catalog search only when that misses. */
async function artistIdForName(name: string): Promise<string | undefined> {
  try {
    const arts = await jiosaavn.searchArtists(name);
    const norm = (s: string) =>
      s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
    const wanted = norm(name);
    const hit =
      arts.find((c) => norm(c.title) === wanted) ??
      arts.find((c) => {
        const t = norm(c.title);
        return t.length > 0 && (t.includes(wanted) || wanted.includes(t));
      });
    if (hit) return hit.id.replace(/^jiosaavn:artist:/, "");
  } catch {
    // fall through to track search
  }
  return resolveJioSaavnArtistId(name, (q) => jiosaavn.search(q));
}

app.get<{ Querystring: { title?: string; artist?: string; artistId?: string; artistIds?: string; language?: string; album?: string } }>("/api/related", async (req) => {
  const title = (req.query.title ?? "").trim();
  const artist = (req.query.artist ?? "").trim();
  const artistIds = parseList(req.query.artistIds ?? req.query.artistId).slice(0, 4);
  const langParam = (req.query.language ?? "").trim().toLowerCase();
  const album = (req.query.album ?? "").trim();
  const relatedKey = [title, artist, [...artistIds].sort().join(","), langParam, album]
    .join("|")
    .toLowerCase();
  const relatedHit = relatedSwr.get(relatedKey);
  if (relatedHit && Date.now() - relatedHit.at < 5 * 60_000) return relatedHit.val;
  const nt = title ? normTitle(title) : "";
  const lang = langParam || detectLanguage(title, artist);
  const isArtistKnown = artist.length > 0 && artist.toLowerCase() !== "unknown artist";
  const seedNames = artist.split(",").map((n) => n.trim()).filter(Boolean);
  const seedNameSet = new Set(seedNames.map((n) => n.toLowerCase()));
  const artistIdSet = new Set(artistIds);
  const sameLang = strictLang(lang);
  const notSeedSong = (t: Track) => {
    const k = normTitle(t.title);
    return !k || !nt || (k !== nt && !sameSong(k, nt));
  };
  const clean = (list: Track[]) => dedupeTitles(list.filter(sameLang).filter(notSeedSong));

  /* ---- Similar-artist union (Deezer "radio" graph + Last.fm artist.getsimilar),
          computed in round 1 — needs no round-1 data. Last.fm match scales 0.45→82 … 1.0→90;
          Deezer hits land flat at 80. Either degrades silently to []. ---- */
  const nameKey = (s: string) => s.trim().toLowerCase();
  const similarPromise: Promise<{ name: string; bonus: number }[]> = isArtistKnown
    ? Promise.all([
        Promise.all(seedNames.slice(0, 2).map((n) => deezerRelatedArtists(n, 6))),
        Promise.all(seedNames.slice(0, 2).map((n) => lastfmSimilarArtists(n, 7))),
      ]).then(([deezerLists, lastfmLists]) => {
        const out = new Map<string, { name: string; bonus: number }>();
        for (const a of deezerLists.flat()) {
          const name = typeof a === "string" ? a : a.name;
          const k = nameKey(name);
          if (seedNameSet.has(k) || out.has(k)) continue;
          out.set(k, { name, bonus: 80 });
        }
        for (const { name, match } of lastfmLists.flat()) {
          const k = nameKey(name);
          if (seedNameSet.has(k)) continue;
          const bonus = Math.round(75 + 15 * match);
          const prev = out.get(k);
          if (!prev || prev.bonus < bonus) out.set(k, { name, bonus });
        }
        return [...out.values()].slice(0, 8);
      })
    : Promise.resolve([]);

  /* ---- Round 1 (parallel): artist catalogs (multi-artist seeds fan out),
          artist-name search, seed album, similar-artist names ---- */
  const [catalogLists, artistRes, albumDetail, similarEntries] = await Promise.all([
    Promise.all(
      isArtistKnown && artistIds.length
        ? artistIds.map((id) => jiosaavn.artistTracks(id, 4).catch(() => [] as Track[]))
        : [Promise.resolve([] as Track[])],
    ),
    isArtistKnown
      ? jiosaavn.search(artist).catch(() => ({ tracks: [] as Track[], collections: [] }))
      : Promise.resolve({ tracks: [] as Track[], collections: [] }),
    album
      ? jiosaavn.collection(`album:${album}`).catch(() => null)
      : Promise.resolve(null),
    similarPromise,
  ]);
  const catalogTracks = clean(catalogLists.flat());
  const artistTracks = clean(artistRes.tracks ?? []);
  const albumTracks = clean(albumDetail?.tracks ?? []);

  /* ---- Collaborator discovery (two-hop, zero extra requests):
          count which OTHER names keep appearing alongside the seed's names
          across its own catalog/album/search hits. Frequent co-appearance
          beats 'viral' as a similarity signal. ---- */
  const collab = new Map<string, { name: string; id?: string; count: number }>();
  const bumpCollab = (t: Track) => {
    for (const a of t.artists ?? []) {
      if (!a?.id || !a?.name) continue;
      const key = a.name.trim().toLowerCase();
      if (!key || artistIdSet.has(a.id) || seedNameSet.has(key)) continue;
      if (key === "various artists" || key === "unknown artist") continue;
      const cur = collab.get(key) ?? { name: a.name, id: a.id, count: 0 };
      cur.count += 1;
      collab.set(key, cur);
    }
  };
  for (const t of [...catalogTracks, ...albumTracks, ...artistTracks]) bumpCollab(t);
  const collaborators = [...collab.values()]
    .filter((c) => c.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2);

  /* ---- Round 2 (parallel): collaborator catalogs, resolve similar-artist names → JioSaavn artistIds → their catalogs ---- */
  const [collabLists, rawFallback, similarResolved] = await Promise.all([
    Promise.all(collaborators.map((c) => jiosaavn.artistTracks(c.id!, 2).catch(() => [] as Track[]))),
    jiosaavn
      .search(
        lang === "hindi" || lang === "punjabi" ? "viral hindi songs"
        : lang === "telugu" ? "viral telugu songs"
        : lang === "tamil" ? "viral tamil songs"
        : lang === "english" ? "top english pop hits"
        : lang ? `viral ${lang} songs`
        : "top english pop hits",
      )
      .catch(() => ({ tracks: [] as Track[], collections: [] })),
    Promise.all(
      similarEntries.map(async ({ name, bonus }) => ({
        bonus,
        id: await artistIdForName(name),
      })),
    ),
  ]);
  const similarLists = await Promise.all(
    similarResolved.map(({ id }) =>
      id ? jiosaavn.artistTracks(id, 2).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
    ),
  );
  const similarBonus = new Map<string, number>();
  for (const { id, bonus } of similarResolved) if (id) similarBonus.set(id, bonus);
  const collabTracks = clean(collabLists.flat());
  const similarArtistTracks = clean(similarLists.flat());
  const fallbackTracks = clean(rawFallback.tracks ?? []);

  /**
   * AutoQueue scoring — every candidate from every pool is ranked against the
   * seed. Higher wins. Weights:
   *   same artist: exact credited-id on any seed member   100
   *   seed artist name as primary artist                    85
   *   similar artist (Last.fm match-scaled 82–90 > Deezer 80) via JioSaavn id
   *   frequent collaborator (co-appearance ≥2) primary      75
   *   seed artist featured / collaborator featured          60 / 55
   *   same album (exact album id)                           55
   *   same language (exact > Hindustani family)            40 / 25
   *      */
  const collabNameSet = new Set(collaborators.map((c) => c.name.trim().toLowerCase()));
  const primaryNames = (t: Track) =>
    (t.artists?.length ? t.artists.map((a) => a.name) : (t.artist ?? "").split(",").map((x) => x.trim()))
      .map((n) => n.toLowerCase().trim())
      .filter(Boolean);
  const allNames = (t: Track) =>
    [...new Set([...primaryNames(t), ...(t.artists?.map((a) => a.name.toLowerCase().trim()) ?? [])])];
  const scoreOf = (t: Track): number => {
    let score = 0;
    const prim = primaryNames(t);
    const all = allNames(t);
    if (t.artistId && artistIdSet.has(t.artistId)) score += 70;          // seed artist — first but not everything
    else if (prim.some((n) => seedNameSet.has(n))) score += 60;
    else if (t.artistId && similarBonus.has(t.artistId)) score += similarBonus.get(t.artistId)!;
    else if (prim.some((n) => collabNameSet.has(n))) score += 60;
    else if (all.some((n) => seedNameSet.has(n))) score += 35;
    else if (all.some((n) => collabNameSet.has(n))) score += 35;
    if (album && t.collectionId === `jiosaavn:album:${album}`) score += 10;   // same album shouldn't dominate
    if (t.language) {
      if (lang && t.language === lang) score += 40;
      else if (
        lang &&
        ((LANG_GROUP[lang]?.includes(t.language) ?? false) || (LANG_GROUP[t.language]?.includes(lang) ?? false))
      )
        score += 25;
    } else if (!lang) score += 10;
    if (t.playCount && t.playCount > 0) score += Math.min(15, Math.floor(Math.log10(t.playCount) * 2));
    return score;
  };

  const dedupeByKey = (list: Track[]): Track[] => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const t of list) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      const k = normTitle(t.title);
      if (k && seen.has(`t:${k}`)) continue;
      if (k) seen.add(`t:${k}`);
      out.push(t);
    }
    return out;
  };

  /* Prefer genuine similarity pool counts first; the generic 'viral' fallback
     is used only to round the queue out, never to dominate it. */
  const niche = dedupeByKey([...catalogTracks, ...artistTracks, ...similarArtistTracks, ...collabTracks, ...albumTracks]);
  const filler = dedupeByKey(fallbackTracks);
  const nicheRanked = niche.slice().sort((a, b) => scoreOf(b) - scoreOf(a));
  const fillerRanked = filler.slice().sort((a, b) => scoreOf(b) - scoreOf(a));
  const ranked = nicheRanked.length >= 24
    ? nicheRanked
    : [...nicheRanked, ...fillerRanked.slice(0, 24 - nicheRanked.length)];

  const ARTIST_CAP = 2;   // cap per primary artist in the final 24 — diversity beats popularity
  const ALBUM_CAP = 1;    // cap per album (any album), except the seed's own
  const SEED_ALBUM_CAP = 1; // never feed consecutive waves from the seed album
  const seedAlbumId = album ? `jiosaavn:album:${album}` : null;
  const counts = new Map<string, number>();
  const albumCounts = new Map<string, number>();
  const diversified: Track[] = [];
  for (const t of ranked) {
    if (diversified.length >= 24) break;
    const keyA = primaryNames(t)[0] ?? "";
    const keyB = t.collectionId ?? "";
    const capB = keyB && keyB === seedAlbumId ? SEED_ALBUM_CAP : ALBUM_CAP;
    if ((counts.get(keyA) ?? 0) >= ARTIST_CAP) continue;
    if (keyB && (albumCounts.get(keyB) ?? 0) >= capB) continue;
    diversified.push(t);
    counts.set(keyA, (counts.get(keyA) ?? 0) + 1);
    if (keyB) albumCounts.set(keyB, (albumCounts.get(keyB) ?? 0) + 1);
  }
  /* Relax pass: if we still need tracks, open artist cap to 3, then let more of the seed's own album in */
  if (diversified.length < 24) {
    const kept = new Set(diversified.map((t) => t.id));
    const counts2 = new Map(counts);
    const albumCounts2 = new Map(albumCounts);
    for (const t of ranked) {
      if (diversified.length >= 24) break;
      if (kept.has(t.id)) continue;
      const keyA = primaryNames(t)[0] ?? "";
      const keyB = t.collectionId ?? "";
      if ((counts2.get(keyA) ?? 0) >= 3) continue;
      if (keyB && (albumCounts2.get(keyB) ?? 0) >= (keyB === seedAlbumId ? SEED_ALBUM_CAP + 2 : ALBUM_CAP + 1)) continue;
      kept.add(t.id);
      diversified.push(t);
      counts2.set(keyA, (counts2.get(keyA) ?? 0) + 1);
      if (keyB) albumCounts2.set(keyB, (albumCounts2.get(keyB) ?? 0) + 1);
    }
  }
  const result = { tracks: diversified };
  relatedSwr.set(relatedKey, { val: result, at: Date.now() });
  return result;
});

type Id = { id: string };

/** Resolve any track id to full metadata. */
async function resolveTrack(id: string): Promise<Track> {
  if (id.startsWith("jiosaavn:")) return jiosaavn.track(id.slice("jiosaavn:".length));
  throw Object.assign(new Error("track not found"), { statusCode: 404 });
}

app.get("/api/health", async () => ({
  ok: true,
  app: "Dapple Music",
  version: APP_VERSION,
  musicDir: "",
  sources: ["dapple"],
  upstream: "dapple",
}));

app.get<{ Reply: { version: string } }>("/api/version", async () => ({
  version: APP_VERSION,
}));

/*** ---------- Last.fm scrobbling ---------- ***/

app.get("/api/lastfm/auth/token", async (req, reply) => {
  const userId = await getClerkUserId(req);
  if (!userId) return reply.code(401).send({ error: "sign_in_required" });
  try {
    const { getToken } = await import("./lastfm-scrobble.ts");
    const result = await getToken();
    return result;
  } catch (err) {
    return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
  }
});

app.get<{ Querystring: { token?: string } }>("/api/lastfm/auth/session", async (req, reply) => {
  const userId = await getClerkUserId(req);
  if (!userId) return reply.code(401).send({ error: "sign_in_required" });
  const token = (req.query.token ?? "").trim();
  if (!token) return reply.code(400).send({ error: "missing_token" });
  try {
    const { getSession } = await import("./lastfm-scrobble.ts");
    const result = await getSession(userId, token);
    return result;
  } catch (err) {
    return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
  }
});

app.get("/api/lastfm/session", async (req) => {
  const userId = await getClerkUserId(req);
  const { getStoredSession, isConfigured } = await import("./lastfm-scrobble.ts");
  const session = getStoredSession(userId);
  return { configured: isConfigured(userId), username: session.username };
});

app.post<{ Body: { track?: { artist: string; title: string; album?: string; duration?: number; timestamp?: number } } }>(
  "/api/lastfm/scrobble",
  async (req, reply) => {
    const track = req.body?.track;
    if (!track?.artist || !track?.title) return reply.code(400).send({ error: "missing_track" });
    const userId = await getClerkUserId(req);
    try {
      const { scrobble } = await import("./lastfm-scrobble.ts");
      const ok = await scrobble(userId, track);
      return { ok };
    } catch (err) {
      return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
    }
  },
);

app.post<{ Body: { track?: { artist: string; title: string; album?: string; duration?: number } } }>(
  "/api/lastfm/nowplaying",
  async (req, reply) => {
    const track = req.body?.track;
    if (!track?.artist || !track?.title) return reply.code(400).send({ error: "missing_track" });
    const userId = await getClerkUserId(req);
    try {
      const { updateNowPlaying } = await import("./lastfm-scrobble.ts");
      const ok = await updateNowPlaying(userId, track);
      return { ok };
    } catch (err) {
      return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
    }
  },
);

app.post("/api/lastfm/logout", async (req) => {
  const userId = await getClerkUserId(req);
  if (!userId) return { ok: true };
  const { clearSession } = await import("./lastfm-scrobble.ts");
  clearSession(userId);
  return { ok: true };
});

/*** ---------- Discord Rich Presence ---------- ***/

app.get("/api/discord/status", async () => {
  const { discordRpcStatus } = await import("./discord-rpc.ts");
  return discordRpcStatus();
});

app.post<{
  Body: {
    track?: { title?: string; artist?: string; album?: string | null; artwork?: string | null; duration?: number } | null;
    position?: number;
    duration?: number;
    playing?: boolean;
  };
}>("/api/discord/presence", async (req) => {
  const { discordRpcEnabled, updateDiscordPresence, clearPresence } = await import("./discord-rpc.ts");
  if (!discordRpcEnabled()) return { ok: false, enabled: false };

  const body = req.body ?? {};
  const track = body.track;
  if (!track || !body.playing) {
    if (track && !body.playing) {
      updateDiscordPresence({
        track: {
          title: String(track.title ?? ""),
          artist: String(track.artist ?? ""),
          album: track.album ?? null,
          artwork: track.artwork ?? null,
          duration: Number(track.duration ?? 0),
        },
        position: Number(body.position ?? 0),
        duration: Number(body.duration ?? track.duration ?? 0),
        playing: false,
      });
      return { ok: true, enabled: true };
    }
    clearPresence();
    return { ok: true, enabled: true };
  }

  updateDiscordPresence({
    track: {
      title: String(track.title ?? ""),
      artist: String(track.artist ?? ""),
      album: track.album ?? null,
      artwork: track.artwork ?? null,
      duration: Number(track.duration ?? 0),
    },
    position: Number(body.position ?? 0),
    duration: Number(body.duration ?? track.duration ?? 0),
    playing: true,
  });
  return { ok: true, enabled: true };
});

const popAlbums = new Map<string, { at: number; val: any[] }>();

app.get<{ Querystring: { country?: string } }>("/api/popular-albums", async (req) => {
  const country = ((req.query.country ?? "us").toLowerCase().replace(/[^a-z]/g, "").slice(0, 2) || "us");
  const hit = popAlbums.get(country);
  if (hit && Date.now() - hit.at < 60 * 60_000) return hit.val;
  try {
    const res = await fetch(`https://itunes.apple.com/${country}/rss/topalbums/limit=20/json`, {
      signal: AbortSignal.timeout(12000),
      headers: { "user-agent": "Dapple Music/2.0" },
    });
    if (!res.ok) throw new Error(String(res.status));
    const body = await res.json() as { feed?: { entry?: any[] } };
    const albums = (body.feed?.entry ?? []).map((e) => {
      const rawId = String(e.id?.label ?? "");
      const id = rawId.match(/\/(\d+)(?:\?|$)/)?.[1] ?? rawId;
      return {
        id,
        title: String(e["im:name"]?.label ?? ""),
        artist: String(e["im:artist"]?.label ?? ""),
        artwork: String(e["im:image"]?.[2]?.label ?? e["im:image"]?.[0]?.label ?? "").replace(/^http:/, "https:"),
        url: String(e.link?.attributes?.href ?? ""),
      };
    }).filter((a) => a.title && a.artwork);
    popAlbums.set(country, { at: Date.now(), val: albums });
    return albums;
  } catch {
    return hit?.val ?? [];
  }
});

app.get("/api/home", async () => {
  try {
    return await swr(homeSwr, "home", 2 * 60_000, 60 * 60_000, () => jiosaavn.home());
  } catch {
    return { sections: [], playlists: [], localCount: 0 };
  }
});

/** Artwork for the Search page's browse cards. Cached for hours; cards render
 *  immediately with a gradient/icon while this resolves. */
app.get("/api/genres", async () => {
  const now = Date.now();
  const genres = await mapLimit(GENRES, 6, async (genre) => {
    const hit = genreCoverCache.get(genre.id);
    if (hit && now - hit.at < 6 * 60 * 60_000) {
      return { id: genre.id, cover: hit.cover };
    }
    const cover = await withTimeout(
      jiosaavn.coverFor(genre.coverQuery ?? genre.query).catch(() => undefined),
      5_000,
      undefined,
    );
    genreCoverCache.set(genre.id, { at: Date.now(), cover });
    return { id: genre.id, cover };
  });
  return { genres };
});

app.get<{ Params: { id: string } }>("/api/genre/:id", async (req, reply) => {
  const meta = genreById(req.params.id);
  if (!meta) return reply.code(404).send({ error: "not_found" });
  try {
    return await swr(genreSwr, meta.id, 10 * 60_000, 6 * 60 * 60_000, async () => {
      const found = await jiosaavn
        .genreData(meta.query)
        .catch(() => ({ tracks: [] as Track[], playlists: [] as Collection[], albums: [] as Collection[], artists: [] as Collection[] }));

      const playlists = found.playlists.slice(0, 12);
      const albums = found.albums.slice(0, 12);
      const artists = found.artists.slice(0, 12);

      // Prefer editorial playlist tracks — much better quality for genre pages
      // than raw song-search matches (which often return off-topic instrumentals).
      let tracks = await jiosaavn
        .genrePlaylistTracks(playlists, 30, { language: meta.language, query: meta.query })
        .catch(() => [] as Track[]);

      if (tracks.length < 8) {
        if (meta.language) {
          const chart = await jiosaavn.chartTracks(meta.language, 30).catch(() => [] as Track[]);
          if (chart.length) tracks = chart;
        } else {
          // For global genre cards, don't fill with random search results when
          // playlist extraction was weak; try a safer curated query instead.
          const fallbackQuery =
            meta.id === "electronic" ? "edm dance hits" :
            meta.id === "pop" ? "top pop hits" :
            meta.id === "hip-hop" ? "rap hits" :
            meta.id === "r-and-b" ? "r&b hits" :
            meta.id === "indie" ? "indie pop hits" :
            meta.id === "rock" ? "rock hits" :
            meta.id === "lo-fi" ? "lofi beats" :
            meta.id === "chill" ? "chill pop" :
            meta.id === "party" ? "dance party hits" :
            meta.id === "discover" ? "viral hits" :
            meta.query;
          if (fallbackQuery !== meta.query) {
            const alt = await jiosaavn.genreData(fallbackQuery).catch(() => null);
            if (alt?.playlists?.length) {
              const altTracks = await jiosaavn
                .genrePlaylistTracks(alt.playlists, 30, { query: fallbackQuery })
                .catch(() => [] as Track[]);
              if (altTracks.length > tracks.length) tracks = altTracks;
            }
          }

          const seen = new Set(tracks.map((t) => `${t.title.toLowerCase().trim()}|${t.duration}`));
          const queryWords = new Set(
            meta.query
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((w) => w.length > 2 && !["hits", "music", "songs", "best", "top", "the", "and"].includes(w)),
          );
          for (const t of found.tracks) {
            const key = `${t.title.toLowerCase().trim()}|${t.duration}`;
            if (seen.has(key)) continue;
            const trackLang = (t.language ?? "").toLowerCase();
            const allowedFillLangs = new Set(["english", "instrumental"]);
            if (trackLang && !allowedFillLangs.has(trackLang)) continue;
            const title = t.title.toLowerCase();
            const words = title.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
            const overlap = words.filter((w) => queryWords.has(w)).length;
            if (words.length <= 4 && overlap >= Math.max(1, words.length - 1) && overlap >= queryWords.size) continue;
            if (/\b(bass boosted|8d audio|slowed\s*\+\s*reverb|ringtone|type beat|remix by dj|lofi mix|lofi flip)\b/i.test(t.title)) continue;
            seen.add(key);
            tracks.push(t);
            if (tracks.length >= 30) break;
          }
        }
      }

      if (tracks.length === 0) {
        tracks = meta.language
          ? await jiosaavn.chartTracks(meta.language, 30).catch(() => [] as Track[])
          : found.tracks.slice(0, 30);
      }

      if (!meta.language) {
        const blocked = new Set(["hindi", "punjabi", "tamil", "telugu", "malayalam", "kannada", "bhojpuri", "marathi", "gujarati", "bengali", "haryanvi"]);
        const preferred = new Set(["english", "instrumental", "korean", "spanish", ""]);
        const filtered = tracks.filter((t) => {
          const lang = (t.language ?? "").toLowerCase();
          if (!lang) return true;
          if (blocked.has(lang)) return false;
          if (preferred.has(lang)) return true;
          return ["pop", "hip-hop", "electronic", "r-and-b", "party"].includes(meta.id);
        });
        if (filtered.length >= 8) tracks = filtered;
      }

      // Lo-fi/Chill should be calm, mostly instrumental/english; DnB/remix/club are wrong.
      if (meta.id === "lo-fi" || meta.id === "chill") {
        const bad = /\b(drum\s*&\s*bass|dnb|dubstep|hardstyle|remix|techno|rave|club mix|edm|phonk|trap metal|workout|gym|party|neurofunk|liquid|jungle|breakbeat|dancefloor|dub)\b/i;
        const badArtist = /\b(chase\b|dimension|sub focus|wilkinson|bou|netsky|camelphat|skrillex|pendulum|reaper|delta heavy|hybrid minds|venbee|goddard|duke & jones|kanine|subsonic|caracal project|ruth royall|fred again|skepta|camo & krooked|mefjus|dj fresh|becky hill)\b/i;
        const keep = (t: Track) => {
          const text = `${t.title} ${t.artist} ${t.album ?? ""}`;
          if (bad.test(text) || badArtist.test(text)) return false;
          const lang = (t.language ?? "").toLowerCase();
          if (lang && !["english", "instrumental", ""].includes(lang)) return false;
          return true;
        };
        let good = tracks.filter(keep);
        if (good.length < 12) {
          const q = meta.id === "lo-fi" ? "lofi study" : "acoustic chill";
          const alt = await jiosaavn.genreData(q).catch(() => null);
          const altTracks = alt?.playlists?.length
            ? await jiosaavn.genrePlaylistTracks(alt.playlists, 30, { query: q }).catch(() => [] as Track[])
            : [];
          const seen = new Set(good.map((t) => `${t.title.toLowerCase().trim()}|${t.duration}`));
          for (const t of [...altTracks, ...(alt?.tracks ?? [])]) {
            const key = `${t.title.toLowerCase().trim()}|${t.duration}`;
            if (seen.has(key) || !keep(t)) continue;
            seen.add(key);
            good.push(t);
            if (good.length >= 30) break;
          }
        }
        if (good.length >= 6) tracks = good;
      }

      if (meta.id === "discover") {
        const blocked = new Set(["hindi", "punjabi", "tamil", "telugu", "malayalam", "kannada", "bhojpuri", "marathi", "gujarati", "bengali", "haryanvi"]);
        const junk = /\b(viral global|global viral|trending sounds|m trending|type beat)\b/i;
        let filtered = tracks.filter((t) => {
          const lang = (t.language ?? "").toLowerCase();
          if (lang && blocked.has(lang)) return false;
          return !junk.test(`${t.title} ${t.artist}`);
        });
        if (filtered.length < 12) {
          const alt = await jiosaavn.genreData("fresh hits").catch(() => null);
          const altTracks = alt?.playlists?.length
            ? await jiosaavn.genrePlaylistTracks(alt.playlists, 30, { query: "fresh hits" }).catch(() => [] as Track[])
            : [];
          const seen = new Set(filtered.map((t) => `${t.title.toLowerCase().trim()}|${t.duration}`));
          for (const t of [...altTracks, ...(alt?.tracks ?? [])]) {
            const lang = (t.language ?? "").toLowerCase();
            if (lang && blocked.has(lang)) continue;
            if (junk.test(`${t.title} ${t.artist}`)) continue;
            const key = `${t.title.toLowerCase().trim()}|${t.duration}`;
            if (seen.has(key)) continue;
            seen.add(key);
            filtered.push(t);
            if (filtered.length >= 30) break;
          }
        }
        if (filtered.length >= 8) tracks = filtered;
      }

      if (meta.id === "party") {
        const bad = /\b(nursery|kids|cocomelon|lullaby|rhymes|crazy frog|jingle bell dance|baby shark|greatest dance hits|dance dj)\b/i;
        let filtered = tracks.filter((t) => !bad.test(`${t.title} ${t.artist}`));
        if (filtered.length < 10) {
          const alt = await jiosaavn.genreData("bollywood party hits").catch(() => null);
          const altTracks = alt?.playlists?.length
            ? await jiosaavn.genrePlaylistTracks(alt.playlists, 30, { query: "bollywood party hits" }).catch(() => [] as Track[])
            : [];
          const seen = new Set(filtered.map((t) => `${t.title.toLowerCase().trim()}|${t.duration}`));
          for (const t of [...altTracks, ...(alt?.tracks ?? [])]) {
            const key = `${t.title.toLowerCase().trim()}|${t.duration}`;
            if (seen.has(key) || bad.test(`${t.title} ${t.artist}`)) continue;
            seen.add(key);
            filtered.push(t);
            if (filtered.length >= 30) break;
          }
        }
        if (filtered.length >= 6) tracks = filtered;
      }

      const cover = tracks[0]?.artwork ?? playlists[0]?.artwork ?? albums[0]?.artwork;
      const detail: GenreDetail = {
        ...meta,
        cover,
        tracks: tracks.slice(0, 30),
        playlists,
        albums,
        artists,
      };
      return detail;
    });
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Querystring: { language?: string; limit?: string } }>("/api/charts", async (req, reply) => {
  const lang = (req.query.language ?? "hindi").trim();
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
  try {
    const tracks = await jiosaavn.chartTracks(lang, limit);
    return { tracks, language: lang };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

const normMatch = (s: string) => normTitle(s);

async function lyricsSearchTracks(q: string): Promise<Track[]> {
  const query = q.trim();
  if (query.length < 4) return [];
  try {
    const url = new URL("https://lrclib.net/api/search");
    url.searchParams.set("q", query);
    const res = await fetch(url, {
      headers: { "user-agent": "Dapple Music/0.1 (self-hosted music player)" },
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return [];
    const hits = (await res.json()) as Array<{
      trackName?: string;
      artistName?: string;
      plainLyrics?: string | null;
      syncedLyrics?: string | null;
    }>;
    const qLower = query.toLowerCase();
    const candidates: { title: string; artist: string }[] = [];
    const seen = new Set<string>();
    for (const hit of hits.slice(0, 10)) {
      const title = (hit.trackName ?? "").trim();
      const artist = (hit.artistName ?? "").trim();
      if (!title || !artist) continue;
      const lyricsText = `${hit.plainLyrics ?? ""}\n${(hit.syncedLyrics ?? "").replace(/\[[^\]]*\]/g, " ")}`.toLowerCase();
      if (lyricsText.trim() && !lyricsText.includes(qLower)) continue;
      const key = `${normMatch(title)}|${normMatch(artist)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ title, artist });
      if (candidates.length >= 6) break;
    }
    if (!candidates.length) return [];
    const resolved = await Promise.all(
      candidates.map(async ({ title, artist }) => {
        try {
          const found = await jiosaavn.search(`${title} ${artist}`);
          const wantTitle = normMatch(title);
          const wantArtist = normMatch(artist).split(" ")[0] ?? "";
          return (found.tracks ?? []).find((t) => {
            const tt = normMatch(t.title);
            const ta = normMatch(t.artist);
            return tt && wantTitle && (tt === wantTitle || tt.includes(wantTitle) || wantTitle.includes(tt)) && (!wantArtist || ta.includes(wantArtist));
          }) ?? found.tracks?.[0] ?? null;
        } catch {
          return null;
        }
      }),
    );
    const out: Track[] = [];
    for (const match of resolved) {
      if (!match) continue;
      if (out.some((t) => t.id === match.id || sameSong(normMatch(t.title), normMatch(match.title)))) continue;
      out.push(match);
      if (out.length >= 8) break;
    }
    return out;
  } catch {
    return [];
  }
}

app.get<{ Querystring: { q?: string } }>("/api/search", async (req) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return { tracks: [], collections: [] };
  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;
  try {
    // Try the full query first; if zero tracks come back, drop one word at a
    // time from the end (Indian catalog rarely indexes multi-word queries exactly).
    const runSearch = async (candidate: string) => {
      const basePromise = jiosaavn.search(candidate).catch(() => ({ tracks: [] as Track[], collections: [] }));
      const lyricsPromise = withTimeout(lyricsSearchTracks(candidate), 900, [] as Track[]);
      const [base, lyricMatches] = await Promise.all([basePromise, lyricsPromise]);
      let result = base;
      if (lyricMatches.length) {
        const seenIds = new Set(base.tracks.map((t) => t.id));
        const seenTitles = base.tracks.map((t) => normTitle(t.title)).filter(Boolean);
        const merged = [...base.tracks];
        for (const t of lyricMatches) {
          const nt = normTitle(t.title);
          if (seenIds.has(t.id)) continue;
          if (nt && seenTitles.some((s) => sameSong(s, nt))) continue;
          seenIds.add(t.id);
          if (nt) seenTitles.push(nt);
          merged.push(t);
        }
        result = { ...base, tracks: merged };
      }
      return result;
    };

    const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const qCompact = compact(q);
    const qNorm = normTitle(q);

    let result = await runSearch(q);
    if (result.tracks.length === 0) {
      // Drop one word at a time from any position; Indian catalogs index loosely
      // (“redbull 64 bars vichaar” hits nothing, but “64 bars vichaar” does).
      const words = q.split(/\s+/).filter(Boolean);
      const seenIds = new Set<string>();
      const mergedTracks: Track[] = [];
      let collections: typeof result.collections = [];
      for (let drop = 0; drop < words.length; drop++) {
        const candidate = [...words.slice(0, drop), ...words.slice(drop + 1)].join(" ").trim();
        if (!candidate || candidate === q) continue;
        const fb = await jiosaavn.search(candidate).catch(() => ({ tracks: [] as Track[], collections: [] }));
        for (const t of fb.tracks) {
          if (seenIds.has(t.id)) continue;
          seenIds.add(t.id);
          mergedTracks.push(t);
        }
        // Prefer the result with the most tracks / real playlist data
        if (fb.collections?.length && fb.collections.length > collections.length) collections = fb.collections;
      }
      if (mergedTracks.length) {
        mergedTracks.sort((a, b) => {
          // Rank exact-substring matches; tracks whose title contains the FULL phrase win first
          const haystack = (t: Track) => `${t.title} ${t.artist}`.toLowerCase();
          const score = (t: Track) => (haystack(t).includes(q.toLowerCase()) ? 1 : 0);
          return score(b) - score(a);
        });
        result = { tracks: mergedTracks, collections };
      }
    }

    // Artist-intent boost: when query strongly matches an artist, surface their
    // songs first and demote unrelated tracks that only match by name/title.
    const artistMatch = (result.collections ?? []).find((c: any) => {
      if (c?.kind !== "artist") return false;
      const cCompact = compact(String(c.title ?? ""));
      return !!qCompact && (cCompact === qCompact || cCompact.includes(qCompact) || qCompact.includes(cCompact));
    }) as (Collection & { kind: "artist" }) | undefined;

    if (artistMatch?.id) {
      const aid = String(artistMatch.id).replace(/^jiosaavn:artist:/, "");
      const artistTracks = await jiosaavn.artistTracks(aid, 3).catch(() => [] as Track[]);
      const artistNorm = normTitle(String(artistMatch.title ?? ""));
      const artistCompact = compact(String(artistMatch.title ?? ""));
      const isJunkNameMatch = (t: Track) => {
        const tCompact = compact(t.title);
        const tNorm = normTitle(t.title);
        const nameLike = tCompact === qCompact || tCompact === artistCompact || tNorm === qNorm || tNorm === artistNorm;
        if (!nameLike) return false;
        const artistHay = compact(`${t.artist} ${t.artistId ?? ""}`);
        return !artistHay.includes(artistCompact);
      };

      const seenIds = new Set<string>();
      const seenTitles: string[] = [];
      const merged: Track[] = [];
      const push = (t: Track) => {
        if (!t?.id || seenIds.has(t.id)) return;
        const nt = normTitle(t.title);
        if (nt && seenTitles.some((s) => sameSong(s, nt))) return;
        seenIds.add(t.id);
        if (nt) seenTitles.push(nt);
        merged.push(t);
      };

      for (const t of artistTracks) push(t);
      for (const t of result.tracks) {
        if (isJunkNameMatch(t)) continue;
        push(t);
      }
      result = { ...result, tracks: merged };
    }

    searchCache.set(cacheKey, result);
    return result;
  } catch {
    return { tracks: [], collections: [] };
  }
});

app.get<{ Params: Id }>("/api/tracks/:id", async (req, reply) => {
  const id = req.params.id;
  const cached = trackCache.get(id);
  if (cached) return cached;
  try {
    const track = await resolveTrack(id);
    trackCache.set(id, track);
    return track;
  } catch {
    return reply.code(404).send({ error: "not_found" });
  }
});

async function artistRelatedCollections(name: string, seedId: string): Promise<Collection[]> {
  const seedName = name.trim();
  if (!seedName) return [];
  const nameKey = (s: string) => s.trim().toLowerCase();
  const seedKey = nameKey(seedName);

  const similarPromise = Promise.all([
    Promise.all([seedName].map((n) => deezerRelatedArtists(n, 10))),
    Promise.all([seedName].map((n) => lastfmSimilarArtists(n, 10))),
  ]).then(([deezerLists, lastfmLists]) => {
    const lastfm = new Map<string, { name: string; score: number }>();
    for (const { name: n, match } of lastfmLists.flat()) {
      const k = nameKey(n);
      if (!k || k === seedKey || lastfm.has(k)) continue;
      lastfm.set(k, { name: n, score: Math.round(75 + 15 * match) });
    }
    // Last.fm similarity is far better for niche artists; only let Deezer
    // pad the list when Last.fm runs dry.
    if (lastfm.size >= 6) return [...lastfm.values()].sort((a, b) => b.score - a.score).slice(0, 12);
    const out = new Map(lastfm);
    for (const { name: n } of deezerLists.flat()) {
      const k = nameKey(n);
      if (!k || k === seedKey || out.has(k)) continue;
      out.set(k, { name: n, score: 70 });
    }
    return [...out.values()].sort((a, b) => b.score - a.score).slice(0, 12);
  }).catch(() => [] as { name: string; score: number }[]);

  const similar = await withTimeout(similarPromise, 4000, [] as { name: string; score: number }[]);
  // Last.fm needs LASTFM_API_KEY and Deezer radio has nothing for niche acts —
  // go straight to the catalog's collab graph instead of bailing out empty.
  if (!similar.length) {
    const aid = seedId.replace(/^jiosaavn:artist:/, "");
    return jiosaavn.coArtists(aid, 10);
  }

  const resolved = await Promise.all(
    similar.map(async ({ name: n }) => {
      try {
        const [arts, pic] = await Promise.all([
          withTimeout(jiosaavn.searchArtists(n), 2500, [] as Collection[]),
          deezerArtistPicture(n),
        ]);
        const normA = (s: string) =>
          String(s ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        const wanted = normA(n);
        const hit =
          arts.find((c) => normA(c.title) === wanted) ??
          arts.find((c) => {
            const t = normA(c.title);
            return t.length > 0 && (t.includes(wanted) || wanted.includes(t));
          });
        if (hit && hit.id !== seedId) return { ...(hit as Collection), artwork: pic ?? (hit as Collection).artwork };
        // fallback: try resolve to id then minimal collection
        const id = await resolveJioSaavnArtistId(n, (q) => jiosaavn.search(q));
        if (!id || `jiosaavn:artist:${id}` === seedId) return null;
        return { id: `jiosaavn:artist:${id}`, source: "jiosaavn", kind: "artist", title: n, artwork: pic } as Collection;
      } catch {
        return null;
      }
    }),
  );

  const out: Collection[] = [];
  const seen = new Set<string>([seedId]);
  for (const c of resolved) {
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
    if (out.length >= 10) break;
  }
  if (out.length < 6) {
    // External similarity feeds (Last.fm / Deezer radio) run dry for niche acts
    // like Seedhe Maut, Calm or Encore ABJ — top the shelf up from the
    // catalog's own collab graph so artist profiles never render an empty
    // "Fans also like" section.
    const aid = seedId.replace(/^jiosaavn:artist:/, "");
    const co = await jiosaavn.coArtists(aid, 12);
    for (const c of co) {
      if (out.length >= 10) break;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
}

app.get<{ Params: { id: string } }>("/api/collections/:id", async (req, reply) => {
  const id = req.params.id;
  if (id.startsWith("itunes:album:")) {
    try {
      const albumId = id.slice("itunes:album:".length);
      const res = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(albumId)}&entity=song&limit=50`, {
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json() as { results?: any[] };
      const rows = body.results ?? [];
      const album = rows.find((r) => r.wrapperType === "collection") ?? rows[0];
      if (!album) return reply.code(404).send({ error: "not_found" });
      const art = String(album.artworkUrl100 ?? "").replace(/\/\d+x\d+bb/, "/600x600bb");
      const tracks: Track[] = rows
        .filter((r) => r.wrapperType === "track" && r.trackId)
        .map((r) => ({
          id: `itunes:${r.trackId}`,
          source: "itunes",
          sourceId: String(r.trackId),
          title: String(r.trackName ?? ""),
          artist: String(r.artistName ?? ""),
          artwork: String(r.artworkUrl100 ?? art).replace(/\/\d+x\d+bb/, "/300x300bb"),
          collectionId: id,
          duration: Math.round((r.trackTimeMillis ?? 0) / 1000),
          playable: Boolean(r.previewUrl),
          streamUrl: r.previewUrl || undefined,
        }));
      return {
        id,
        source: "itunes",
        kind: "album",
        title: String(album.collectionName ?? ""),
        subtitle: String(album.artistName ?? ""),
        artwork: art,
        trackCount: tracks.length,
        tracks,
      };
    } catch {
      return reply.code(502).send({ error: "upstream_failed" });
    }
  }
  if (!id.startsWith("jiosaavn:")) return reply.code(404).send({ error: "not_found" });
  try {
    return await swr(collectionSwr, id, 5 * 60_000, 24 * 60 * 60_000, async () => {
      let data = await jiosaavn.collection(id.slice("jiosaavn:".length));
      if (data.kind === "artist") {
        const related = await artistRelatedCollections(data.title, data.id);
        data = { ...data, relatedArtists: related, fansAlsoLike: related };
      }
      return data;
    });
  } catch (err) {
    return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
  }
});

/** Image proxy: routes upstream artwork (JioSaavn CDN etc.) through our own origin so
 *  user-facing URLs stay on the Dapple Music host instead of exposing third-party CDNs. */
app.get<{ Querystring: { url?: string } }>("/api/art", async (req, reply) => {
  const u = req.query?.url;
  if (typeof u !== "string" || !u) return reply.code(400).send({ error: "bad_request" });
  let target: URL;
  try {
    target = new URL(u);
  } catch {
    return reply.code(400).send({ error: "bad_request" });
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") return reply.code(400).send({ error: "bad_request" });
  const key = target.toString();
  const hit = artCache.get(key);
  if (hit && Date.now() - hit.at < ART_TTL) {
    reply.header("content-type", hit.ct);
    reply.header("content-length", hit.buf.length);
    reply.header("cache-control", "public, max-age=604800, immutable");
    return reply.send(hit.buf);
  }
  try {
    const upstream = await fetch(key, {
      headers: { "user-agent": "Dapple Music/0.1", accept: "image/avif,image/webp,image/*,*/*" },
      redirect: "follow",
    });
    if (!upstream.ok) return reply.code(upstream.status).send({ error: "upstream_failed" });
    const buf = Buffer.from(await upstream.arrayBuffer());
    const ct = upstream.headers.get("content-type") ?? "application/octet-stream";
    if (artCache.size > 300) artCache.clear();
    artCache.set(key, { at: Date.now(), ct, buf });
    reply.status(upstream.status);
    reply.header("content-type", ct);
    reply.header("content-length", buf.length);
    reply.header("cache-control", "public, max-age=604800, immutable");
    return reply.send(buf);
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/** JioSaavn upstream proxy: /api.php?__call=... is not covered by /api/<route> handlers,
 *  so forward it to the configured JioSaavn base (env-overridable, defaults to jiosaavn.com). */
app.get<{ Querystring: Record<string, string> }>("/api.php", async (req, reply) => {
  const origin = new URL(BASE).origin;
  const target = new URL(req.url, origin);
  try {
    const upstream = await fetch(target.toString(), {
      headers: {
        "user-agent": "Dapple Music/0.1",
        accept: "application/json",
        "x-forwarded-for": GEO_IP,
      },
      redirect: "follow",
    });
    if (!upstream.ok) return reply.code(upstream.status).send({ error: "upstream_failed" });
    const ct = upstream.headers.get("content-type");
    if (ct) reply.header("content-type", ct);
    return reply.send(await upstream.text());
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/** Audio delivery.
 *
 *  Normal playback redirects straight to the media CDN so the browser streams
 *  from an edge near the listener instead of pulling every byte through this
 *  server. `?dl=1` keeps the proxied path for explicit offline downloads, where
 *  a stable same-origin response is needed by the service worker cache. */
app.get<{ Params: Id; Querystring: { dl?: string; fresh?: string } }>("/api/stream/:id", async (req, reply) => {
  const id = req.params.id;
  const range = req.headers.range;
  const download = req.query.dl === "1";

  const sep = id.indexOf(":");
  if (sep < 0) return reply.code(400).send({ error: "unknown_source" });
  const source = id.slice(0, sep);
  const sourceId = id.slice(sep + 1);

  const resolve = async () => {
    const cached = source === "soundcloud" ? undefined : streamUrlCache.get(id);
    if (cached) return cached;
    let url: string;
    if (source === "jiosaavn") {
      url = await jiosaavn.streamUrl(sourceId);
    } else if (source === "soundcloud") {
      const { pluginEnabled } = await import("./plugins.ts");
      if (!pluginEnabled("soundcloud")) throw new Error("plugin_disabled");
      const sc = await import("./soundcloud.ts");
      url = await sc.soundcloud.previewUrl(sourceId);
    } else if (source === "youtube") {
      const { pluginEnabled } = await import("./plugins.ts");
      if (!pluginEnabled("youtube")) throw new Error("plugin_disabled");
      const yt = await import("./youtube.ts");
      url = await yt.youtube.streamUrl(sourceId);
    } else {
      throw new Error("unknown_source");
    }
    if (source !== "soundcloud") streamUrlCache.set(id, url);
    return url;
  };

  let upstreamUrl: string;
  try {
    // `fresh=1` is the client's recovery path when an embedded CDN URL died.
    if (req.query.fresh === "1") streamUrlCache.del(id);
    upstreamUrl = await resolve();
  } catch (err) {
    return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
  }

  if (!download && source !== "youtube" && source !== "soundcloud") {
    // SoundCloud and YouTube must be proxied (HLS transcode / IP-locked URL).
    // Cache the redirect so repeat plays (and the client's fallback path) skip
    // this hop entirely. Aligned with the server-side URL cache TTL.
    reply.header("cache-control", "public, max-age=1200");
    return reply.redirect(upstreamUrl, 302);
  }

  try {
    // SoundCloud HLS streams need ffmpeg transcoding to MP3 for browser playback
    if (source === "soundcloud") {
      const { spawn } = await import("node:child_process");
      reply.hijack();
      reply.raw.writeHead(200, {
        "content-type": "audio/mpeg",
        "cache-control": "public, max-age=86400",
        "transfer-encoding": "chunked",
      });
      const ffmpeg = spawn("ffmpeg", [
        "-i", upstreamUrl,
        "-f", "mp3",
        "-ab", "128k",
        "-vn",
        "pipe:1",
      ], { stdio: ["ignore", "pipe", "ignore"] });
      ffmpeg.stdout.pipe(reply.raw);
      ffmpeg.on("error", (err) => {
        if (!reply.raw.headersSent) reply.raw.writeHead(502);
        reply.raw.end();
      });
      ffmpeg.on("close", () => {
        reply.raw.end();
      });
      return;
    }

    const open = (url: string) =>
      fetch(url, { headers: range ? { range } : {}, redirect: "follow" });

    let upstream = await open(upstreamUrl);
    // A cached media URL can go stale (rotated CDN object). Re-resolve once.
    if (!upstream.ok && upstream.status !== 206) {
      streamUrlCache.del(id);
      upstreamUrl = await resolve();
      upstream = await open(upstreamUrl);
    }
    if (!upstream.ok && upstream.status !== 206) {
      return reply.code(upstream.status).send({ error: "upstream_failed" });
    }
    reply.code(upstream.status);
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const v = upstream.headers.get(h);
      if (v) reply.header(h, v);
    }
    reply.header("cache-control", "public, max-age=86400");
    return reply.send(Readable.fromWeb(upstream.body as never));
  } catch (err) {
    return reply.code(502).send({ error: "upstream_failed", detail: String(err) });
  }
});

app.get<{ Querystring: { artist?: string; title?: string; album?: string; duration?: string; id?: string } }>(
  "/api/lyrics",
  async (req) => {
    const { artist = "", title = "", album = "", duration = "", id = "" } = req.query;
    if (!title) return { synced: null, plain: null, source: "none" };
    const songId = id.startsWith("jiosaavn:") ? id.slice("jiosaavn:".length) : id;
    return lyricsFor(artist, title, album, Number(duration) || 0, songId || undefined);
  },
);

app.get("/api/favorites", async (req) => {
  const userId = await getClerkUserId(req);
  return favorites.list(userId);
});
app.post<{ Body: { track: Track } }>("/api/favorites", async (req) => {
  const userId = await getClerkUserId(req);
  await favorites.add(req.body.track, userId ?? undefined);
  return { ok: true };
});
app.delete<{ Params: Id }>("/api/favorites/:id", async (req) => {
  const userId = await getClerkUserId(req);
  await favorites.remove(req.params.id, userId ?? undefined);
  return { ok: true };
});

app.get("/api/playlists", async (req) => {
  const actor = await getActor(req);
  // No actor id means no personal library. The legacy shared `anon` bucket is
  // reachable through public share links, never through someone's library.
  if (!actor.canMutate) return [];
  const list = await playlists.list(actor.uid);
  // Everything in this list belongs to the actor, so it is editable.
  return list.map((p) => ({ ...p, editable: true }));
});
// Public read by id (used for shared playlist links). Mutations still require ownership.
app.get<{ Params: Id }>("/api/playlists/:id", async (req, reply) => {
  const pl = await playlists.get(req.params.id);
  if (!pl) return reply.code(404).send({ error: "not_found" });
  const actor = await getActor(req);
  const owner = await playlists.owner(req.params.id);
  return { ...pl, editable: actor.canMutate && owner === actor.uid };
});
app.post<{ Body: { name: string; artwork?: string } }>("/api/playlists", async (req, reply) => {
  const actor = await getActor(req);
  if (!actor.canMutate) return reply.code(401).send({ error: "sign_in_required" });
  const id = shortId();
  await playlists.create(id, req.body.name?.trim() || "New playlist", actor.uid, req.body.artwork);
  const pl = await playlists.get(id);
  return pl ? { ...pl, editable: true } : null;
});
app.patch<{ Params: Id; Body: { name: string; artwork?: string } }>("/api/playlists/:id", async (req, reply) => {
  const actor = await getActor(req);
  if (!actor.canMutate) return reply.code(401).send({ error: "sign_in_required" });
  if ((await playlists.owner(req.params.id)) !== actor.uid) return reply.code(403).send({ error: "forbidden" });
  await playlists.rename(req.params.id, req.body.name, actor.uid, req.body.artwork);
  const pl = await playlists.get(req.params.id);
  return pl ? { ...pl, editable: true } : null;
});
app.delete<{ Params: Id }>("/api/playlists/:id", async (req, reply) => {
  const actor = await getActor(req);
  if (!actor.canMutate) return reply.code(401).send({ error: "sign_in_required" });
  if ((await playlists.owner(req.params.id)) !== actor.uid) return reply.code(403).send({ error: "forbidden" });
  await playlists.remove(req.params.id, actor.uid);
  return { ok: true };
});
app.post<{ Params: Id; Body: { track: Track } }>("/api/playlists/:id/tracks", async (req, reply) => {
  const actor = await getActor(req);
  if (!actor.canMutate) return reply.code(401).send({ error: "sign_in_required" });
  if ((await playlists.owner(req.params.id)) !== actor.uid) return reply.code(403).send({ error: "forbidden" });
  await playlists.addTrack(req.params.id, req.body.track);
  const pl = await playlists.get(req.params.id);
  return pl ? { ...pl, editable: true } : null;
});
app.delete<{ Params: { id: string; trackId: string } }>(
  "/api/playlists/:id/tracks/:trackId",
  async (req, reply) => {
    const actor = await getActor(req);
    if (!actor.canMutate) return reply.code(401).send({ error: "sign_in_required" });
    if ((await playlists.owner(req.params.id)) !== actor.uid) return reply.code(403).send({ error: "forbidden" });
    await playlists.removeTrack(req.params.id, req.params.trackId);
    const pl = await playlists.get(req.params.id);
    return pl ? { ...pl, editable: true } : null;
  },
);

app.post<{ Body: { url: string } }>("/api/import", async (req, reply) => {
  try {
    return await importPlaylist(req.body?.url ?? "");
  } catch (e) {
    return reply.code(400).send({ error: e instanceof Error ? e.message : "Import failed." });
  }
});

app.get("/api/history", async (req, reply) => {
  const userId = await getClerkUserId(req);
  // Signed-out browsers own their history locally; never expose the shared bucket.
  if (!userId) return reply.code(401).send({ error: "sign_in_required" });
  return history.list(60, userId);
});
app.post<{ Body: { track: Track } }>("/api/history", async (req) => {
  const userId = await getClerkUserId(req);
  await history.add(req.body.track, userId ?? undefined);
  return { ok: true };
});
/** One-time upload of plays already recorded on this device. Idempotent. */
app.post<{ Body: { items: { track: Track; playedAt: number }[] } }>("/api/history/bulk", async (req, reply) => {
  const userId = await getClerkUserId(req);
  if (!userId) return reply.code(401).send({ error: "sign_in_required" });
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
  const existing = await history.keys(userId);
  let added = 0;
  for (const item of items) {
    if (!item?.track?.id) continue;
    const at = Number(item.playedAt) || Date.now();
    const key = `${item.track.id}|${at}`;
    if (existing.has(key)) continue;
    await history.addAt(item.track, userId, at);
    existing.add(key);
    added++;
  }
  return { ok: true, added };
});

/* ---------- Party rooms: shared playback over a websocket ---------- */

type WsLike = {
  readyState: number;
  send(data: string): void;
  on(event: string, cb: (data: any) => void): void;
  close(): void;
};

interface Room {
  host: WsLike | null;
  clients: Set<WsLike>;
  state: { track: Track | null; position: number; playing: boolean; at: number };
  queue: Track[];
}
const rooms = new Map<string, Room>();

app.get<{ Params: { code: string } }>(
  "/ws/room/:code",
  { websocket: true },
  (socket, req) => {
    const ws = ((socket as unknown as { socket?: WsLike }).socket ??
      socket) as unknown as WsLike;
    const code = req.params.code.toLowerCase();
    let room = rooms.get(code);
    if (!room) {
      room = { host: null, clients: new Set(), state: { track: null, position: 0, playing: false, at: Date.now() }, queue: [] };
      rooms.set(code, room);
    }
    const r = room;
    const isHost = r.host === null;
    if (isHost) r.host = ws;
    r.clients.add(ws);

    const send = (target: WsLike, msg: unknown) => {
      if (target.readyState === 1) target.send(JSON.stringify(msg));
    };

    send(ws, { type: "hello", role: isHost ? "host" : "guest" });
    send(ws, { type: "state", ...r.state });
    send(ws, { type: "queue", tracks: r.queue });
    for (const c of r.clients) send(c, { type: "presence", count: r.clients.size });

    ws.on("message", (raw: Buffer) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === "state") {
        if (!isHost) return;
        r.state = {
          track: (msg.track as Track) ?? null,
          position: Number(msg.position) || 0,
          playing: Boolean(msg.playing),
          at: Date.now(),
        };
        for (const c of r.clients) if (c !== ws) send(c, { type: "state", ...r.state });
      } else if (msg.type === "queue") {
        if (!isHost) return;
        r.queue = (msg.tracks as Track[]) ?? [];
        for (const c of r.clients) if (c !== ws) send(c, { type: "queue", tracks: r.queue });
      } else if (msg.type === "react") {
        for (const c of r.clients) send(c, { type: "react", emoji: msg.emoji, from: isHost ? "host" : "guest" });
      }
    });

    ws.on("close", () => {
      r.clients.delete(ws);
      if (r.host === ws) {
        r.host = null;
        const next = r.clients.values().next().value as WsLike | undefined;
        if (next) {
          r.host = next;
          send(next, { type: "hello", role: "host" });
        }
      }
      for (const c of r.clients) send(c, { type: "presence", count: r.clients.size });
      if (r.clients.size === 0) rooms.delete(code);
    });
  },
);

/** ---------- Plugins ---------- */

app.get("/api/plugins", async () => {
  const { listPlugins } = await import("./plugins.ts");
  return { plugins: listPlugins() };
});

app.patch<{ Params: { id: string }; Body: { enabled?: boolean; config?: Record<string, string> } }>(
  "/api/plugins/:id",
  async (req, reply) => {
    const { updatePlugin } = await import("./plugins.ts");
    const updated = updatePlugin(req.params.id, req.body ?? {});
    if (!updated) return reply.code(404).send({ error: "unknown_plugin" });
    return { plugin: updated };
  },
);

/*** ---------- SoundCloud ---------- ***/

app.get<{ Querystring: { q?: string } }>("/api/soundcloud/search", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const data = await import("./soundcloud.ts");
    const result = await data.soundcloud.search(q);
    return { tracks: result.tracks, source: "soundcloud" };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string }; Querystring: {} }>("/api/soundcloud/tracks/:id", async (req, reply) => {
  const { params: { id } } = req;
  try {
    const data = await import("./soundcloud.ts");
    const t = await data.soundcloud.track(id);
    return { track: t, source: "soundcloud" };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string }; Querystring: {} }>("/api/soundcloud/preview/:id", async (req, reply) => {
  const { params: { id } } = req;
  try {
    const data = await import("./soundcloud.ts");
    const url = await data.soundcloud.previewUrl(id);
    return { previewUrl: url };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/*** ---------- Deezer ---------- ***/

app.get<{ Querystring: { q?: string } }>("/api/deezer/search", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const data = await import("./deezer.ts");
    const result = await data.deezer.search(q);
    return { tracks: result.tracks, source: "deezer" };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get("/api/deezer/chart", async (req, reply) => {
  try {
    const data = await import("./deezer.ts");
    const chart = await data.deezer.chart();
    return { tracks: chart.tracks, albums: chart.albums, artists: chart.artists };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/*** ---------- MusicBrainz ---------- ***/

app.get<{ Querystring: { q?: string } }>("/api/musicbrainz/search/artist", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const data = await import("./musicbrainz.ts");
    const artists = await data.musicbrainz.searchArtist(q);
    return { artists };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Querystring: { q?: string } }>("/api/musicbrainz/search/release", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const data = await import("./musicbrainz.ts");
    const releases = await data.musicbrainz.searchRelease(q);
    return { releases };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string } }>("/api/musicbrainz/artist/:id", async (req, reply) => {
  try {
    const data = await import("./musicbrainz.ts");
    const artist = await data.musicbrainz.artist(req.params.id);
    return { artist };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/*** ---------- Discogs ---------- ***/

app.get<{ Querystring: { q?: string } }>("/api/discogs/search/artist", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const { searchArtist } = await import("./discogs.ts");
    const artists = await searchArtist(q);
    return { results: artists };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Querystring: { q?: string } }>("/api/discogs/search/release", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const { searchRelease } = await import("./discogs.ts");
    const releases = await searchRelease(q);
    return { results: releases };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string } }>("/api/discogs/artist/:id", async (req, reply) => {
  try {
    const { getArtist } = await import("./discogs.ts");
    const artist = await getArtist(req.params.id);
    return { artist };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string } }>("/api/discogs/release/:id", async (req, reply) => {
  try {
    const { getRelease } = await import("./discogs.ts");
    const release = await getRelease(req.params.id);
    return { release };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

/*** ---------- YouTube ---------- ***/

app.get<{ Querystring: { q?: string } }>("/api/youtube/search", async (req, reply) => {
  const q = (req.query.q ?? "").trim();
  if (!q) return reply.code(400).send({ error: "missing_query" });
  try {
    const data = await import("./youtube.ts");
    const tracks = await data.youtube.search(q);
    return { tracks, source: "youtube" };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});

app.get<{ Params: { id: string }; Querystring: {} }>("/api/youtube/stream/:id", async (req, reply) => {
  const { params: { id } } = req;
  try {
    const data = await import("./youtube.ts");
    const url = await data.youtube.streamUrl(id);
    return { streamUrl: url };
  } catch {
    return reply.code(502).send({ error: "upstream_failed" });
  }
});


/* ---------- Static build (production) ---------- */

const dist = join(process.cwd(), "dist");
if (existsSync(dist)) {
  await app.register(fastifyStatic, {
    root: dist,
    maxAge: "30d",
    immutable: true,
    setHeaders: (reply, filePath) => {
      if (/\.(html|webmanifest)$/.test(filePath) || /\/(sw|registerSW)\.js$/.test(filePath)) {
        reply.header("cache-control", "no-cache");
      }
    },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith("/api") || req.url.startsWith("/ws")) {
      return reply.code(404).send({ error: "not_found" });
    }
    return reply.sendFile("index.html");
  });
}

await import("./discord-rpc.ts")
  .then((m) => m.initDiscordRpc())
  .catch(() => {});

await app.listen({ port: PORT, host: "0.0.0.0" });
console.log(`Dapple Music API on http://127.0.0.1:${PORT}`);