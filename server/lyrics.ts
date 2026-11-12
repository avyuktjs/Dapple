import type { LyricLine, Lyrics } from "../shared/types.ts";
import { jiosaavn } from "./jiosaavn.ts";

const NONE: Lyrics = { synced: null, plain: null, source: "none" };

/** Parse LRC into timed lines. Handles multiple timestamps per line and `[hh:]mm:ss.xx`. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const s of stamps) {
      const min = Number(s[1]);
      const sec = Number(s[2]);
      const frac = s[3] ? Number(s[3].padEnd(3, "0")) / 1000 : 0;
      out.push({ time: min * 60 + sec + frac, text });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

interface LrclibHit {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
}

/** Tokens ≥3 chars, lowercased — for artist-name overlap checks. */
const tokens = (s?: string): Set<string> =>
  new Set(
    (s ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !/^(the|feat|with)$/.test(t)),
  );

/** True when any artist token of the candidate matches any token of the seed artist. */
const artistKnows = (seed: string, candidate?: string): boolean => {
  const want = tokens(seed);
  if (!want.size || !candidate) return true; // can't judge — don't reject
  const got = tokens(candidate);
  for (const t of got) if (want.has(t)) return true;
  return false;
};

/** Duration guard: ±15s of the seed's known length. */
const nearDuration = (want: number | undefined, got?: number): boolean =>
  !want || !got || Math.abs(want - got) <= 15;

/** An LRCLIB result is only used when its own artist/duration corroborate the seed. */
const isPlausible = (hit: LrclibHit | null, artist: string, duration?: number): hit is LrclibHit => {
  if (!hit) return false;
  if (!artistKnows(artist, hit.artistName)) return false;
  if (!nearDuration(duration, hit.duration)) return false;
  return true;
};

/** From a fuzzy search response, keep the best same-artist (then nearest-duration) candidates. */
const pickPlausible = (
  hits: LrclibHit[],
  artist: string,
  duration?: number,
): LrclibHit | null => {
  const ok = hits.filter((h) => isPlausible(h, artist, duration));
  if (!ok.length) return null;
  const bySynced = ok.find((h) => !!h.syncedLyrics?.trim());
  if (bySynced) return bySynced;
  return ok[0] ?? null;
};

async function get(params: Record<string, string | number>): Promise<LrclibHit | null> {
  const url = new URL("https://lrclib.net/api/get");
  for (const [k, v] of Object.entries(params)) if (v !== "" && v !== 0) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { "user-agent": "Dapple/0.1 (self-hosted music player)" },
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lrclib ${res.status}`);
  return (await res.json()) as LrclibHit;
}

async function search(
  params: Record<string, string | number>,
  artist = "",
  duration?: number,
): Promise<LrclibHit | null> {
  const url = new URL("https://lrclib.net/api/search");
  for (const [k, v] of Object.entries(params)) if (v !== "" && v !== 0) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { "user-agent": "Dapple/0.1 (self-hosted music player)" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const hits = (await res.json()) as LrclibHit[];
  return pickPlausible(hits, artist, duration);
}

/* Community lyrics worker keyed by JioSaavn song id (same source listenfree.in uses). */
const lfCache = new Map<string, string | null>();
async function lfWorkerLyrics(saavnId: string): Promise<string | null> {
  if (!saavnId) return null;
  if (lfCache.has(saavnId)) return lfCache.get(saavnId) ?? null;
  let out: string | null = null;
  try {
    const res = await fetch(`https://listenfreelyrics.abdulazeezmd060.workers.dev/api/songs/${encodeURIComponent(saavnId)}/lyrics`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const body = (await res.json()) as any;
      const raw = body?.success ? body?.data?.lyrics : null;
      if (raw) {
        out = String(raw).replace(/\[.*?\]/g, "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim() || null;
      }
    }
  } catch {
    out = null;
  }
  lfCache.set(saavnId, out);
  return out;
}

const MXM_KEY = process.env.MUSIXMATCH_API_KEY ?? "";
const cache = new Map<string, Lyrics>();

async function musixmatchLyrics(artist: string, title: string): Promise<string | null> {
  if (!MXM_KEY) return null;
  const url = new URL("https://api.musixmatch.com/ws/1.1/matcher.lyrics.get");
  url.searchParams.set("format", "json");
  url.searchParams.set("q_track", title);
  url.searchParams.set("q_artist", artist);
  url.searchParams.set("apikey", MXM_KEY);
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return null;
  const body = (await res.json()) as any;
  const text = body?.message?.body?.lyrics?.lyrics_body;
  if (!text) return null;
  return String(text).replace(/\*{3}.*$/s, "").trim() || null;
}

export async function lyricsFor(
  artist: string,
  title: string,
  album: string,
  duration: number,
  songId?: string,
): Promise<Lyrics> {
  const key = `${artist}|${title}|${album}|${duration}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const cleanTitle = title.replace(/\s*[([].*?(official|lyric|audio|video|remaster).*?[)\]]/gi, "").trim();
  let result = NONE;
  try {
    const dur = duration > 0 ? duration : undefined;
    const getFor = (params: Record<string, string | number>) =>
      get(params).then((hit) => (isPlausible(hit, artist, dur) ? hit : null));

    // Same-artist candidates come first; cross-artist results are never used.
    const exact =
      (await getFor({ artist_name: artist, track_name: cleanTitle, album_name: album, duration: dur ?? 0 })) ??
      (await getFor({ artist_name: artist, track_name: cleanTitle })) ??
      (await search({ artist_name: artist, track_name: cleanTitle }, artist, dur)) ??
      (await search({ track_name: cleanTitle }, artist, dur)) ??
      (await search({ q: cleanTitle }, artist, dur));

    if (exact) {
      const synced = exact.syncedLyrics ? parseLrc(exact.syncedLyrics) : null;
      const plain = exact.plainLyrics ?? null;
      if (synced?.length || plain) {
        result = { synced: synced?.length ? synced : null, plain, source: "lrclib" };
      }
    }
  } catch {
    result = NONE;
  }

  if (result === NONE && songId) {
    try {
      const lf = await lfWorkerLyrics(songId);
      if (lf) {
        result = { synced: null, plain: lf, source: "listenfree" };
      }
    } catch {
      // keep NONE
    }
  }

  if (result === NONE) {
    try {
      const jLyrics = await jiosaavn.lyrics(artist, cleanTitle, songId);
      if (jLyrics) {
        result = { synced: null, plain: jLyrics, source: "jiosaavn" };
      }
    } catch {
      // keep NONE
    }
  }

  if (result === NONE) {
    try {
      const mLyrics = await musixmatchLyrics(artist, cleanTitle);
      if (mLyrics) {
        result = { synced: null, plain: mLyrics, source: "musixmatch" };
      }
    } catch {
      // keep NONE
    }
  }

  cache.set(key, result);
  return result;
}
