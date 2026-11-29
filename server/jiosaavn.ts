import type { Collection, CollectionDetail, Track } from "../shared/types.ts";
import * as crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

const BASE = process.env.JIOSAAVN_BASE || "https://www.jiosaavn.com/api.php";
export { BASE };

/** JioSaavn serves a reduced catalogue to datacenter / non-India egress.
 *  It trusts the `x-forwarded-for` header when deciding the region, so sending an
 *  Indian address keeps the full catalogue available from any host. This is
 *  overrideable for self-hosting in a different region. */
export const GEO_IP = process.env.JIOSAAVN_GEO_IP || "49.36.1.1";
const KEY = "38346591";

interface JioArtist { id: string; name: string; role?: string; image?: string; perma_url?: string; type?: string }
interface JioSong {
  id: string;
  title?: string;
  song?: string;
  album?: string;
  year?: string;
  image?: string;
  duration?: string;
  language?: string;
  play_count?: string | number;
  "320kbps"?: string | boolean;
  encrypted_media_url?: string;
  encrypted_drm_media_url?: string;
  albumid?: string;
  album_id?: string;
  perma_url?: string;
  primary_artists?: string;
  primary_artists_id?: string;
  music?: string;
  singers?: string;
  more_info?: {
    album?: string;
    album_id?: string;
    duration?: string;
    "320kbps"?: string | boolean;
    encrypted_media_url?: string;
    artistMap?: {
      primary_artists?: JioArtist[];
      artists?: JioArtist[];
    };
  };
  artistMap?: {
    primary_artists?: JioArtist[];
    artists?: JioArtist[];
  };
}

function decode(s: unknown): string {
  return String(s ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function art(url?: string): string | undefined {
  if (!url) return undefined;
  // JioSaavn serves a generic share-image placeholder for entities with no real artwork.
  // Treat it as "no image" so the UI shows the Dapple icon fallback instead.
  if (/static\.saavncdn\.com\/_i\/share-image/.test(url)) return undefined;
  return url.replace(/50x50|150x150/g, "500x500");
}

function rawAlbum(s: JioSong): string {
  return decode(s.album ?? s.more_info?.album ?? "");
}

function rawDuration(s: JioSong): number {
  const d = s.duration ?? s.more_info?.duration;
  return Math.round(Number(d) || 0);
}

function rawArtists(s: JioSong): string {
  const pa = s.more_info?.artistMap?.primary_artists ?? s.artistMap?.primary_artists;
  if (pa && pa.length) return pa.map((a) => a.name).join(", ");
  if (s.primary_artists) return decode(s.primary_artists);
  if (s.singers) return decode(s.singers);
  if (s.music) return decode(s.music);
  return "Unknown artist";
}

function rawEncrypted(s: JioSong): string | undefined {
  return s.encrypted_media_url ?? s.more_info?.encrypted_media_url;
}

function raw320(s: JioSong): boolean {
  const v = s["320kbps"] ?? s.more_info?.["320kbps"];
  return v === true || v === "true";
}

/**
 * Direct CDN URL for a song, when the payload already carries the encrypted
 * media URL (list/search/artist/album responses all do). Embedding this in the
 * Track lets the browser start audio without a round trip to our API — the
 * single biggest playback-startup win.
 */
function directMediaUrl(s: JioSong): string | undefined {
  const enc = rawEncrypted(s);
  if (!enc) return undefined;
  try {
    let url = decryptMediaUrl(enc);
    if (raw320(s)) url = url.replace(/_\d+\.mp4/, "_320.mp4");
    // Never hand the browser a mixed-content URL.
    url = url.replace(/^http:/i, "https:");
    return /^https?:\/\//i.test(url) ? url : undefined;
  } catch {
    return undefined;
  }
}

function rawAlbumId(s: JioSong): string | undefined {
  return s.albumid ?? s.album_id ?? s.more_info?.album_id;
}

/** Primary-artist ids for a song, across the payload shapes the API returns. */
function primaryArtistIds(s: JioSong): string[] {
  const pa = s.more_info?.artistMap?.primary_artists ?? s.artistMap?.primary_artists;
  if (pa && pa.length) return pa.map((a) => String(a.id).trim()).filter(Boolean);
  if (s.primary_artists_id) return String(s.primary_artists_id).split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

function rawArtistId(s: JioSong): string | undefined {
  const pa = s.more_info?.artistMap?.primary_artists ?? s.artistMap?.primary_artists;
  if (pa && pa.length) return pa[0].id;
  if (s.primary_artists_id) return String(s.primary_artists_id).split(",")[0]?.trim();
  return undefined;
}

function rawArtistsList(s: JioSong): { id: string; name: string }[] {
  const pa = s.more_info?.artistMap?.primary_artists ?? s.artistMap?.primary_artists;
  if (pa && pa.length) return pa.map((a) => ({ id: a.id, name: a.name }));
  if (s.primary_artists && s.primary_artists_id) {
    const names = decode(s.primary_artists).split(",").map((x) => x.trim()).filter(Boolean);
    const ids = String(s.primary_artists_id).split(",").map((x) => x.trim()).filter(Boolean);
    return names.map((name, i) => ({ id: ids[i] ?? "", name })).filter((a) => a.id);
  }
  return [];
}

export function toTrack(s: JioSong): Track {
  const title = decode(s.title ?? s.song ?? "Unknown");
  const artist = rawArtists(s);
  const album = rawAlbum(s) || undefined;
  const id = String(s.id);
  return {
    id: `jiosaavn:${id}`,
    source: "jiosaavn",
    sourceId: id,
    title,
    artist,
    artistId: rawArtistId(s),
    artists: rawArtistsList(s),
    album,
    collectionId: rawAlbumId(s) ? `jiosaavn:album:${rawAlbumId(s)}` : undefined,
    artwork: art(s.image),
    duration: rawDuration(s),
    playable: Boolean(rawEncrypted(s)),
    playCount: (() => { const n = Number(s.play_count ?? s["play_count"]); return Number.isFinite(n) && n > 0 ? n : undefined; })(),
    language: typeof s.language === "string" && s.language ? s.language.toLowerCase() : undefined,
    explicit: String((s as any).explicit_content ?? "") === "1",
    streamUrl: directMediaUrl(s),
  };
}

const normKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/feat(\.|uring)?.*$/i, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const fetchCache = new Map<string, { data: any; at: number }>();
const FETCH_TTL = 5 * 60_000;

async function fetchJson(url: string): Promise<any> {
  const cached = fetchCache.get(url);
  if (cached && Date.now() - cached.at < FETCH_TTL) return cached.data;
  const res = await fetch(url, {
    headers: {
      "user-agent": "Dapple/0.1",
      accept: "application/json",
      "x-forwarded-for": GEO_IP,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`jiosaavn ${url}: ${res.status}`);
  const data = await res.json();
  fetchCache.set(url, { data, at: Date.now() });
  return data;
}

function apiUrl(call: string, params: Record<string, string | number> = {}): string {
  const url = new URL(BASE);
  url.searchParams.set("__call", call);
  url.searchParams.set("_format", "json");
  url.searchParams.set("_marker", "0");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return url.toString();
}

function decryptMediaUrl(enc: string): string {
  try {
    const decipher = crypto.createDecipheriv("des-ecb", KEY, null);
    decipher.setAutoPadding(false);
    const buf = Buffer.from(enc, "base64");
    const out = Buffer.concat([decipher.update(buf), decipher.final()]);
    const text = out.toString("utf8").replace(/[\x00-\x1f]+$/g, "");
    const m = text.match(/https?:\/\/[^\s]+/);
    return m ? m[0] : text.trim();
  } catch {
    const tmpIn = `/tmp/opencode/jiosaavn_${Date.now()}.b64`;
    const tmpOut = `/tmp/opencode/jiosaavn_${Date.now()}.bin`;
    mkdirSync("/tmp/opencode", { recursive: true });
    // OpenSSL 3 needs the legacy provider for DES, and base64 input must be newline-terminated.
    writeFileSync(tmpIn, enc + "\n");
    execFileSync("openssl", ["enc", "-d", "-des-ecb", "-provider", "legacy", "-provider", "default", "-K", Buffer.from(KEY).toString("hex"), "-nopad", "-a", "-in", tmpIn, "-out", tmpOut], { stdio: "ignore" });
    const buf = readFileSync(tmpOut);
    const text = buf.toString("utf8").replace(/[\x00-\x1f]+$/g, "");
    const m = text.match(/https?:\/\/[^\s]+/);
    try { unlinkSync(tmpIn); unlinkSync(tmpOut); } catch {}
    return m ? m[0] : text.trim();
  }
}

async function songDetails(id: string): Promise<JioSong> {
  const url = apiUrl("song.getDetails", { pids: id });
  const body = await fetchJson(url);
  if (body && body[id]) return body[id] as JioSong;
  if (Array.isArray(body)) return body[0] as JioSong;
  return body as JioSong;
}

function searchResultToSong(r: any): JioSong {
  return {
    id: r.id,
    title: r.title,
    song: r.title,
    album: r.more_info?.album,
    image: r.image,
    year: r.year,
    language: r.language,
    duration: r.more_info?.duration,
    "320kbps": r.more_info?.["320kbps"],
    encrypted_media_url: r.more_info?.encrypted_media_url,
    albumid: r.more_info?.album_id,
    artistMap: r.more_info?.artistMap,
    primary_artists: r.more_info?.artistMap?.primary_artists?.map((a: JioArtist) => a.name).join(", "),
  };
}

function mapPlaylistCollection(p: any): Collection {
  return {
    id: `jiosaavn:playlist:${p.listid ?? p.id}`,
    source: "jiosaavn",
    kind: "playlist",
    title: decode(p.listname ?? p.title),
    subtitle: p.count ? `${p.count} songs` : (p.subtitle && !/jiosaavn/i.test(p.subtitle) ? p.subtitle : undefined),
    artwork: art(p.image),
    trackCount: Number(p.count ?? p.song_count) || undefined,
  };
}

function mapAlbumCollection(a: any): Collection {
  const artists = a.Artist?.music?.map((m: any) => m.name).join(", ") ?? a.subtitle;
  return {
    id: `jiosaavn:album:${a.albumid ?? a.id}`,
    source: "jiosaavn",
    kind: "album",
    title: decode(a.title ?? a.text ?? a.name),
    subtitle: artists ? decode(artists) : undefined,
    artwork: art(a.image),
    trackCount: undefined,
  };
}

function mapArtistCollection(a: any): Collection {
  return {
    id: `jiosaavn:artist:${a.id}`,
    source: "jiosaavn",
    kind: "artist",
    title: decode(a.name ?? a.title),
    subtitle: a.subtitle ?? undefined,
    artwork: art(a.image),
    trackCount: undefined,
  };
}

export const jiosaavn = {
  toTrack,

  track: async (id: string): Promise<Track> => {
    const d = await songDetails(id);
    return toTrack(d);
  },

  streamUrl: async (id: string): Promise<string> => {
    const d = await songDetails(id);
    const url = directMediaUrl(d);
    if (!url) throw new Error("no_encrypted_url");
    return url;
  },

  lyrics: async (artist: string, title: string, songId?: string): Promise<string | null> => {
    try {
      let id = songId ?? "";
      if (!id || /^[a-zA-Z0-9_-]{1,15}$/.test(id) === false) {
        const res = await fetchJson(apiUrl("search.getResults", { q: `${title} ${artist}`, p: 1, n: 5, ctx: "web6dot0", api_version: 4 }));
        id = res?.results?.[0]?.id ?? "";
      }
      if (!id) return null;
      const url = `${BASE}?__call=lyrics.getLyrics&cc=in&_marker=0&_format=json&lyrics_id=${encodeURIComponent(id)}&ctx=web6dot0`;
      const body = await fetchJson(url);
      if (body?.lyrics) return String(body.lyrics).replace(/<br\s*\/?>/gi, "\n").trim();
      return null;
    } catch {
      return null;
    }
  },

  search: async (query: string): Promise<{ tracks: Track[]; collections: Collection[] }> => {
    const [songsRes, songsRes2, albumsRes, albumsRes2, playlistsRes, artistsRes] = await Promise.allSettled([
      fetchJson(apiUrl("search.getResults", { q: query, p: 1, n: 30, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getResults", { q: query, p: 2, n: 30, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getAlbumResults", { q: query, p: 1, n: 20, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getAlbumResults", { q: query, p: 2, n: 20, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getPlaylistResults", { q: query, p: 1, n: 15, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getArtistResults", { q: query, p: 1, n: 10, ctx: "web6dot0", api_version: 4 })),
    ]);

    const tracks: Track[] = [];
    const byKey = new Map<string, { index: number; albumLen: number }>();
    for (const sr of [songsRes, songsRes2]) {
      if (sr.status !== "fulfilled") continue;
      const results = sr.value?.results ?? [];
      for (const r of results) {
        const song = searchResultToSong(r);
        const track = toTrack(song);
        const key = `${String(song.title ?? "").toLowerCase().trim()}|${String(song.duration ?? "").trim()}`;
        if (key === "|") {
          tracks.push(track);
          continue;
        }
        const albumLen = String(song.album ?? "").length;
        const prev = byKey.get(key);
        if (prev) {
          // Same recording already present; prefer the most "original" album (shortest album name).
          if (albumLen < prev.albumLen) {
            tracks[prev.index] = track;
            byKey.set(key, { index: prev.index, albumLen });
          }
          continue;
        }
        byKey.set(key, { index: tracks.length, albumLen });
        tracks.push(track);
      }
    }

    const collections: Collection[] = [];
    const seenCollectionIds = new Set<string>();
    const addCollection = (c: Collection) => {
      if (seenCollectionIds.has(c.id)) return;
      seenCollectionIds.add(c.id);
      collections.push(c);
    };
    for (const ar of [albumsRes, albumsRes2]) {
      if (ar.status !== "fulfilled") continue;
      for (const r of ar.value?.results ?? []) addCollection(mapAlbumCollection(r));
    }
    if (playlistsRes.status === "fulfilled") {
      for (const r of playlistsRes.value?.results ?? []) addCollection(mapPlaylistCollection(r));
    }
    if (artistsRes.status === "fulfilled") {
      for (const r of artistsRes.value?.results ?? []) addCollection(mapArtistCollection(r));
    }
    return { tracks, collections };
  },

  /**
   * Lean category search: four calls in parallel instead of the six-way
   * catalog search. Used by genre pages, where extra result pages only add
   * latency without improving the shelves.
   */
  genreData: async (
    query: string,
  ): Promise<{
    tracks: Track[];
    playlists: Collection[];
    albums: Collection[];
    artists: Collection[];
  }> => {
    const [songsRes, playlistsRes, albumsRes, artistsRes] = await Promise.allSettled([
      fetchJson(apiUrl("search.getResults", { q: query, p: 1, n: 30, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getPlaylistResults", { q: query, p: 1, n: 12, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getAlbumResults", { q: query, p: 1, n: 12, ctx: "web6dot0", api_version: 4 })),
      fetchJson(apiUrl("search.getArtistResults", { q: query, p: 1, n: 10, ctx: "web6dot0", api_version: 4 })),
    ]);

    const tracks: Track[] = [];
    const seenTracks = new Set<string>();
    if (songsRes.status === "fulfilled") {
      for (const result of songsRes.value?.results ?? []) {
        const track = toTrack(searchResultToSong(result));
        const key = `${track.title.toLowerCase().trim()}|${track.duration}`;
        if (seenTracks.has(key)) continue;
        seenTracks.add(key);
        tracks.push(track);
      }
    }

    const unique = (items: Collection[]) => {
      const seen = new Set<string>();
      return items.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    };

    return {
      tracks,
      playlists: unique(
        playlistsRes.status === "fulfilled"
          ? (playlistsRes.value?.results ?? []).map(mapPlaylistCollection)
          : [],
      ),
      albums: unique(
        albumsRes.status === "fulfilled"
          ? (albumsRes.value?.results ?? []).map(mapAlbumCollection)
          : [],
      ),
      artists: unique(
        artistsRes.status === "fulfilled"
          ? (artistsRes.value?.results ?? []).map(mapArtistCollection)
          : [],
      ),
    };
  },

  /**
   * Pull curated tracks from the top playlists for a genre query. Playlist
   * tracks are editorially selected, so they are much higher quality than raw
   * song-search matches for broad genre/category pages.
   */
  genrePlaylistTracks: async (
    playlists: Collection[],
    limit = 30,
    opts?: { language?: string; query?: string },
  ): Promise<Track[]> => {
    const ids = playlists
      .map((p) => (p.id.startsWith("jiosaavn:playlist:") ? p.id.slice("jiosaavn:playlist:".length) : ""))
      .filter(Boolean)
      .slice(0, 4);
    if (!ids.length) return [];

    const lang = opts?.language?.toLowerCase().trim();
    const query = String(opts?.query ?? "").toLowerCase();
    const queryWords = new Set(
      query
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !["hits", "music", "songs", "best", "top", "the", "and"].includes(w)),
    );
    const globalCategory = !lang;
    const preferredGlobalLangs = new Set(["english", "instrumental", ""]);
    const isJunk = (t: Track) => {
      const title = normKey(t.title);
      if (!title) return true;
      const text = `${t.title} ${t.artist}`;
      if (queryWords.size > 0) {
        const words = title.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
        const overlap = words.filter((w) => queryWords.has(w)).length;
        if (words.length <= 4 && overlap >= Math.max(1, words.length - 1) && overlap >= queryWords.size) return true;
      }
      if (/\b(bass boosted|8d audio|slowed\s*\+\s*reverb|ringtone|type beat|remix by dj|lofi mix|lofi flip|viral global|global viral|trending sounds|m trending|greatest dance hits)\b/i.test(text)) return true;
      if (/\b(jackpot|north|tranzform|lizard|see it in your eyes)\b/i.test(t.title) && /edm|dance hits|electronic dance/i.test(`${query} ${t.artist} ${t.album ?? ""}`)) return true;
      return false;
    };

    const out: Track[] = [];
    const seen = new Set<string>();
    const artistCount = new Map<string, number>();
    const details = await Promise.allSettled(ids.map((id) => jiosaavn.collection(`playlist:${id}`)));

    for (const res of details) {
      if (res.status !== "fulfilled") continue;
      for (const t of res.value.tracks ?? []) {
        const key = `${normKey(t.title)}|${t.duration}`;
        if (seen.has(key)) continue;
        if (isJunk(t)) continue;
        const trackLang = (t.language ?? "").toLowerCase();
        if (lang && trackLang && trackLang !== lang) continue;
        if (globalCategory && trackLang && !preferredGlobalLangs.has(trackLang)) {
          // For global genre cards, avoid regional drift unless it's a clearly matching global genre.
          const globalOk = /pop|hip hop|r&b|indie|rock|electronic|edm|lofi|chill|party|dance|jazz|metal|classical/.test(query);
          if (globalOk) continue;
        }
        const artistKey = String(t.artistId ?? t.artist?.split(",")[0] ?? "").toLowerCase().trim();
        const count = artistCount.get(artistKey) ?? 0;
        if (count >= 3) continue;
        seen.add(key);
        artistCount.set(artistKey, count + 1);
        out.push(t);
        if (out.length >= limit) return out;
      }
    }
    return out;
  },

  /** Lean artist-only search: one upstream call instead of the six-way catalog search. */
  searchArtists: async (query: string): Promise<Collection[]> => {
    const res = await fetchJson(
      apiUrl("search.getArtistResults", { q: query, p: 1, n: 10, ctx: "web6dot0", api_version: 4 }),
    ).catch(() => null);
    return (res?.results ?? []).map(mapArtistCollection);
  },

  /** Lean same-artist pool for autoplay: top songs pages only (no album shelves). */
  artistTracks: async (id: string, pages = 7): Promise<Track[]> => {
    const aid = String(id).trim();
    if (!aid) return [];
    const settled = await Promise.allSettled(
      Array.from({ length: pages }, (_, p) =>
        fetchJson(apiUrl("artist.getArtistMoreSong", { artistId: aid, page: p })),
      ),
    );
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const res of settled) {
      if (res.status !== "fulfilled") continue;
      for (const s of res.value?.topSongs?.songs ?? []) {
        if (seen.has(s.id)) continue;
        const ids = primaryArtistIds(s);
        // Primary-artist match only — the "same artist" signal should not be
        // diluted by featured appearances. Accept when the payload carries no
        // primary-artist ids only if the artist appears in the full artistMap.
        if (ids.length && !ids.includes(aid)) continue;
        if (!ids.length && !(s.more_info?.artistMap?.artists ?? []).includes(aid)) continue;
        seen.add(s.id);
        out.push(toTrack(s));
      }
    }
    return out;
  },

  /**
   * Catalog-internal "fans also like" pool: rank artists by how often they are
   * credited on the same songs (primary / featured roles) across the seed's
   * top songs. JioSaavn has no public "fans also like" for niche acts and the
   * external similarity feeds (Deezer radio / Last.fm) run dry there — this
   * keeps the shelf populated straight from the catalog we already stream.
   */
  coArtists: async (id: string, limit = 10): Promise<Collection[]> => {
    const aid = String(id).trim();
    if (!aid) return [];
    const settled = await Promise.allSettled(
      Array.from({ length: 4 }, (_, p) =>
        fetchJson(
          // The degraded no-param payload ships no artistMap; request the
          // structured response so we get ids and images.
          apiUrl("artist.getArtistMoreSong", { artistId: aid, page: p, ctx: "web6dot0", api_version: 4 }),
        ),
      ),
    );
    const seenSongs = new Set<string>();
    const hits = new Map<string, { name: string; image: string; count: number }>();
    for (const res of settled) {
      if (res.status !== "fulfilled") continue;
      for (const s of res.value?.topSongs?.songs ?? []) {
        const songId = String(s?.id ?? "");
        if (!songId || seenSongs.has(songId)) continue;
        seenSongs.add(songId);
        const named = new Map<string, { name: string; image: string }>();
        // Raw payloads put artistMap on more_info; mapped shapes may carry it
        // at top level. Inspect both.
        for (const map of [
          s?.more_info?.artistMap,
          s?.artistMap,
        ]) {
          for (const role of ["primary_artists", "featured_artists"] as const) {
            for (const a of map?.[role] ?? []) {
              const key = a?.id != null ? String(a.id) : "";
              if (!key || key === aid) continue;
              named.set(key, {
                name: String(a?.name ?? "").trim(),
                image: a?.image != null ? String(a.image) : "",
              });
            }
          }
        }
        for (const [key, info] of named) {
          if (!info.name) continue;
          const cur = hits.get(key) ?? { ...info, count: 0 };
          cur.count += 1;
          if (!cur.image && info.image) cur.image = info.image;
          hits.set(key, cur);
        }
      }
    }
    // Ten unique co-credited artists is plenty for the shelf; we sort by
    // co-credit volume first. A single shared song carries weak signal
    // (e.g. ambient one-offs), so prefer repeat co-credits when enough
    // candidates have them — but never leave the shelf short.
    const ranked = [...hits.entries()].sort((a, b) => b[1].count - a[1].count);
    const proven = ranked.filter(([, info]) => info.count >= 2);
    const chosen = proven.length >= 6 ? proven : ranked;
    const top = chosen.slice(0, Math.max(1, limit));
    await Promise.allSettled(
      top
        .filter(([, info]) => !info.image)
        .map(async ([key, info]) => {
          try {
            const d = await fetchJson(
              apiUrl("artist.getArtistPageDetails", { artistId: key, ctx: "web6dot0", api_version: 4 }),
            );
            if (d?.image) info.image = String(d.image);
          } catch {
            // Artwork is optional; the UI has a fallback.
          }
        }),
    );
    return top.map(([key, info]) => ({
        id: `jiosaavn:artist:${key}`,
        source: "jiosaavn",
        kind: "artist",
        title: decode(info.name),
        artwork: art(info.image),
      }));
  },

  chartTracks: async (language: string, limit = 18): Promise<Track[]> => {
    const lang = language.toLowerCase().trim();
    // `content.getBrowseModules` ignores the language param and returns the same
    // Hindi payload for every language, so charts are built from language-specific
    // playlist searches instead (filtered to the requested language).
    const queries = [`${lang} 2026`, `${lang} trending`, `${lang} hits`];
    const results = await Promise.allSettled(
      queries.map((q) =>
        fetchJson(
          apiUrl("search.getPlaylistResults", { q, p: 1, n: 5, ctx: "web6dot0", api_version: 4 })
        )
      )
    );
    const ids: string[] = [];
    const seenIds = new Set<string>();
    for (const res of results) {
      if (res.status !== "fulfilled") continue;
      for (const p of res.value?.results ?? []) {
        const id = p?.id != null ? String(p.id) : "";
        if (!id || seenIds.has(id)) continue;
        const plang = String(p?.more_info?.language ?? "").toLowerCase();
        if (plang && plang !== lang) continue;
        seenIds.add(id);
        ids.push(id);
        if (ids.length >= 4) break;
      }
      if (ids.length >= 4) break;
    }
    const out: Track[] = [];
    const seen = new Set<string>();
    const artistCount = new Map<string, number>();
    for (const id of ids) {
      try {
        const pl = await jiosaavn.collection(`playlist:${id}`);
        for (const t of pl.tracks ?? []) {
          const k = `${normKey(t.title)}|${t.duration}`;
          if (seen.has(k)) continue;
          const artistKey = String(t.artistId ?? t.artist?.split(",")[0] ?? "").toLowerCase().trim();
          const count = artistCount.get(artistKey) ?? 0;
          if (count >= 2) continue; // keep charts diverse — at most 2 tracks per primary artist
          seen.add(k);
          artistCount.set(artistKey, count + 1);
          out.push(t);
          if (out.length >= limit) return out;
        }
      } catch {
        /* skip broken playlist */
      }
    }
    return out;
  },

  /**
   * One lightweight lookup for a browse card's artwork. Playlist covers are
   * editorial and consistently square, so prefer those; albums are the
   * fallback when a query only has releases.
   */
  coverFor: async (query: string): Promise<string | undefined> => {
    try {
      const res = await fetchJson(
        apiUrl("search.getPlaylistResults", { q: query, p: 1, n: 3, ctx: "web6dot0", api_version: 4 }),
      );
      for (const playlist of res?.results ?? []) {
        const cover = art(playlist?.image);
        if (cover) return cover;
      }
    } catch {
      /* fall through to albums */
    }
    try {
      const res = await fetchJson(
        apiUrl("search.getAlbumResults", { q: query, p: 1, n: 3, ctx: "web6dot0", api_version: 4 }),
      );
      for (const album of res?.results ?? []) {
        const cover = art(album?.image);
        if (cover) return cover;
      }
    } catch {
      /* no artwork is a valid outcome */
    }
    return undefined;
  },

  collection: async (id: string): Promise<CollectionDetail> => {
    if (id.startsWith("album:")) {
      const aid = id.slice("album:".length);
      const data = await fetchJson(apiUrl("content.getAlbumDetails", { albumid: aid }));
      const songs: JioSong[] = data?.songs ?? [];
      return {
        id: `jiosaavn:album:${data?.albumid ?? aid}`,
        source: "jiosaavn",
        kind: "album",
        title: decode(data?.title ?? data?.name ?? "Album"),
        subtitle: data?.primary_artists ? decode(data.primary_artists) : undefined,
        artwork: art(data?.image),
        tracks: songs.map(toTrack),
        trackCount: songs.length,
        description: undefined,
      };
    }
    if (id.startsWith("playlist:")) {
      const lid = id.slice("playlist:".length);
      const data = await fetchJson(apiUrl("playlist.getDetails", { listid: lid }));
      const songs: JioSong[] = data?.songs ?? data?.list ?? [];
      return {
        id: `jiosaavn:playlist:${data?.listid ?? lid}`,
        source: "jiosaavn",
        kind: "playlist",
        title: decode(data?.listname ?? "Playlist"),
        subtitle: data?.firstname ? `${data.firstname}` : undefined,
        artwork: art(data?.image),
        tracks: songs.map(toTrack),
        trackCount: songs.length,
      };
    }
    if (id.startsWith("artist:")) {
      const aid = id.slice("artist:".length);
      const [detail, pages] = await Promise.allSettled([
        fetchJson(apiUrl("artist.getArtistPageDetails", { artistId: aid })),
        Promise.allSettled([0, 1, 2, 3].map((p) => fetchJson(apiUrl("artist.getArtistMoreSong", { artistId: aid, page: p })))),
      ]);
      // `artist.getArtistPageDetails` already returns the releases JioSaavn treats
      // as the artist's catalogue (albums he/she is featured on). Trust it. The
      // `getArtistMoreAlbum` cascade and the name-search fallback used to be here and
      // flooded the list with ambient / unrelated compilations — gone.
      const data = detail.status === "fulfilled" ? detail.value : {};
      const pageRes = pages.status === "fulfilled" ? pages.value : [];
      const seenSongs = new Set<string>();
      const songs: JioSong[] = [];
      for (const res of pageRes) {
        if (res.status !== "fulfilled") continue;
        for (const s of res.value?.topSongs?.songs ?? []) {
          if (seenSongs.has(s.id)) continue;
          const ids = primaryArtistIds(s);
          if (ids.length && !ids.includes(aid)) continue;
          seenSongs.add(s.id);
          songs.push(s);
        }
      }
      if (!songs.length) for (const s of data?.topSongs?.songs ?? []) songs.push(s);

      const toAlbumCollection = (a: any): Collection | null => {
        const key = a?.albumid ?? a?.id;
        if (!key) return null;
        return {
          id: `jiosaavn:album:${key}`,
          source: "jiosaavn",
          kind: "album",
          title: decode(a.title ?? a.album),
          subtitle: a.year ? `${a.year}` : undefined,
          artwork: art(a.image ?? a.imageUrl),
          trackCount: Number(a.more_info?.song_count ?? a.song_count ?? a.numSongs) || undefined,
        };
      };
      // Trust the official artist page — its topAlbums list is the discography the
      // artist signed / led, not every album in which they were credited.
      const albums: Collection[] = [];
      const seen = new Set<string>();
      for (const a of data?.topAlbums?.albums ?? []) {
        const col = toAlbumCollection(a);
        if (col && !seen.has(col.id)) {
          seen.add(col.id);
          albums.push(col);
        }
      }

      // Fallback: some datacenter edges serve empty album/list details for the
      // artist. Only then do we query the album search endpoint — and we require
      // an exact-name primary artist (normalized), never a substring match, so long
      // titles like "Calm Rain" / "Calm Savanna" / "Con Calma" with unrelated artists
      // don't bleed in.
      if ((data?.topAlbums?.albums?.length ?? 0) === 0 && decode(data?.name ?? "").trim()) {
        const seedName = decode(data?.name).trim();
        const normName = (s: string) =>
          String(s ?? "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        const seedNorm = normName(seedName);
        const seenFallback = new Set<string>();
        const searchPages = await Promise.allSettled(
          [1, 2, 3].map((page) =>
            fetchJson(apiUrl("search.getAlbumResults", { q: seedName, page, cc: "in", _d: 1 })),
          ),
        );
        for (const page of searchPages) {
          if (page.status !== "fulfilled") continue;
          const res = page.value;
          for (const a of res?.results ?? []) {
            const primaries = decode(a?.primary_artists ?? "")
              .split(",")
              .map((x: string) => normName(x))
              .filter(Boolean);
            // Exact-match only — generic names like "Calm" match everything otherwise.
            const lead = primaries.includes(seedNorm);
            if (!lead) continue;
            const key = String(a?.albumid ?? a?.id ?? "");
            if (!key || seenFallback.has(key)) continue;
            seenFallback.add(key);
            const col = toAlbumCollection({ ...a, albumid: key });
            if (col) albums.push(col);
          }
        }
      }

      const splitBy = 7;
      const eps: Collection[] = [];
      const singles: Collection[] = [];
      const full: Collection[] = [];
      for (const c of albums) {
        const n = c.trackCount ?? 99;
        if (n <= 2) singles.push(c);
        else if (n < splitBy) eps.push(c);
        else full.push(c);
      }
      const byYearDesc = (x: Collection, y: Collection) => (parseInt(y.subtitle ?? "0") || 0) - (parseInt(x.subtitle ?? "0") || 0);
      full.sort(byYearDesc);
      eps.sort(byYearDesc);
      singles.sort(byYearDesc);

      const topTracks = songs.map(toTrack);
      const thisIs = topTracks.slice(0, 12);

      // Artist playlists like "Let's Play - <Artist>" are useful and currently missing.
      const artistName = decode(data?.name ?? "").trim();
      let artistPlaylists: Collection[] = [];
      if (artistName) {
        try {
          const plRes = await fetchJson(
            apiUrl("search.getPlaylistResults", { q: artistName, p: 1, n: 20, ctx: "web6dot0", api_version: 4 }),
          );
          const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          const needle = norm(artistName);
          const seenPl = new Set<string>();
          artistPlaylists = (plRes?.results ?? [])
            .map(mapPlaylistCollection)
            .filter((pl: Collection) => {
              if (!pl?.id || seenPl.has(pl.id)) return false;
              const title = norm(pl.title);
              const sub = norm(pl.subtitle ?? "");
              const hay = `${title} ${sub}`;
              if (!hay.includes(needle)) return false;
              // Avoid random user playlists; keep editorial/artist-centric ones.
              if (!/(let'?s\s*play|best of|hits|essentials|mix|collection|top songs|songs|radio)/i.test(pl.title)) return false;
              seenPl.add(pl.id);
              return true;
            })
            .slice(0, 12);
        } catch {
          artistPlaylists = [];
        }
      }

      return {
        id: `jiosaavn:artist:${aid}`,
        source: "jiosaavn",
        kind: "artist",
        title: decode(data?.name ?? "Artist"),
        subtitle: data?.subtitle ? decode(data.subtitle) : undefined,
        artwork: art(data?.image),
        tracks: topTracks,
        albums: full,
        eps,
        singles,
        appearsOn: [] as Collection[],
        playlists: artistPlaylists,
        thisIs,
        meta: {
          followers: Number(data?.follower_count) || undefined,
          language: data?.dominantLanguage ? decode(data.dominantLanguage) : undefined,
          verified: !!data?.isVerified,
        },
        trackCount: topTracks.length,
      };
    }
    throw new Error("unknown_collection");
  },

  home: async (): Promise<{ sections: { id: string; title: string; tracks: Track[] }[]; playlists: Collection[]; languagePlaylists: Record<string, Collection[]>; localCount: number }> => {
    // `content.getBrowseModules` returns the identical (Hindi) payload for every
    // language, so the mixed feed is built from language-specific charts instead.
    const langs = ["English", "Hindi", "Telugu", "Tamil"] as const;

    const languagePlaylists: Record<string, Collection[]> = {};
    await Promise.allSettled(
      langs.map(async (lang) => {
        try {
          const res = await fetchJson(apiUrl("search.getPlaylistResults", { q: `${lang} hits`, p: 1, n: 12, ctx: "web6dot0", api_version: 4 }));
          const lower = lang.toLowerCase();
          const results = (res?.results ?? []).filter((p: any) => {
            const plang = String(p?.more_info?.language ?? "").toLowerCase();
            return !plang || plang === lower;
          });
          languagePlaylists[lang] = results.map(mapPlaylistCollection).slice(0, 12);
        } catch {
          languagePlaylists[lang] = [];
        }
      })
    );

    // Interleave helper: merge per-language lists round-robin so the default
    // feed and shelves are mixed across languages instead of Hindi-only.
    const interleave = <T,>(arrays: T[][]): T[] => {
      const out: T[] = [];
      const max = Math.max(0, ...arrays.map((a) => a.length));
      for (let i = 0; i < max; i++) for (const a of arrays) if (i < a.length) out.push(a[i]);
      return out;
    };
    const interleaveCollections = (lists: Collection[][]) => interleave(lists);

    // Charts per language (full tracks)
    const chartResults = await Promise.allSettled(
      langs.map((l) => jiosaavn.chartTracks(l.toLowerCase(), 24))
    );
    const byLang: Record<string, Track[]> = {};
    langs.forEach((l, i) => {
      byLang[l] = chartResults[i].status === "fulfilled" ? chartResults[i].value : [];
    });

    const mixedTracks = interleave([byLang.Hindi, byLang.English, byLang.Telugu, byLang.Tamil]);
    const mixedPlaylists = interleaveCollections(langs.map((l) => languagePlaylists[l] ?? []));

    const sections: { id: string; title: string; tracks: Track[] }[] = [];
    if (mixedTracks.length) sections.push({ id: "trending-mixed", title: "Trending", tracks: mixedTracks });
    if (byLang.Hindi.length) sections.push({ id: "trending-hi", title: "Trending in Hindi", tracks: byLang.Hindi });
    if (byLang.English.length) sections.push({ id: "trending-en", title: "Trending in English", tracks: byLang.English });
    if (byLang.Telugu.length) sections.push({ id: "trending-te", title: "Trending in Telugu", tracks: byLang.Telugu });
    if (byLang.Tamil.length) sections.push({ id: "trending-ta", title: "Trending in Tamil", tracks: byLang.Tamil });

    return { sections, playlists: mixedPlaylists.slice(0, 48), languagePlaylists, localCount: 0 };
  },
};
