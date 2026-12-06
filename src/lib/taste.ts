import type { Collection, Track } from "../../shared/types";

export type Play = { track: Track; playedAt: number };

export type ScoredTrack = {
  track: Track;
  score: number;
  lastPlayed: number;
  /** True when the score comes from the listener (plays/favourites). */
  user: boolean;
};

export type ArtistAffinity = {
  name: string;
  id?: string;
  score: number;
  /** How many distinct tracks contributed to the affinity. */
  tracks: number;
};

export type RankedTrack = {
  track: Track;
  score: number;
  source: "history" | "favorite" | "related" | "artist" | "chart";
};

export type CandidatePool = {
  source: "related" | "artist" | "chart";
  tracks: Track[];
};

const DAY = 86_400_000;

/** A play loses half its weight every week, so a month-old habit still counts a little. */
const HALF_LIFE_DAYS = 7;
/** How long a computed mix is trusted before the next visit may rebuild it. */
export const MIX_TTL_MS = 60 * 60_000;
/** Plays alone never force a rebuild; a library sync may, after a short cooldown. */
export const SYNC_COOLDOWN_MS = 5 * 60_000;
/** Bumping this invalidates stored mixes after a ranking change. */
export const TASTE_VERSION = 2;
/** How many play events the taste model keeps. History stays unique for display. */
export const MAX_PLAYS = 300;

/** Stable identity for a track, falling back to title + artist when an id is missing. */
export function trackKey(track: Pick<Track, "id" | "title" | "artist">): string {
  return track.id || `${(track.title || "").toLowerCase()}|${(track.artist || "").toLowerCase()}`;
}

/** Primary artist of a track, lowercased — the key used for affinity. */
export function artistKey(track: Pick<Track, "artist">): string {
  return (track.artist || "").split(",")[0].trim().toLowerCase();
}

/** Display name of the first credited artist. */
export function primaryArtist(track: Pick<Track, "artist">): string {
  return (track.artist || "").split(",")[0].trim();
}

const TITLE_NOISE =
  /\b(from|feat|ft|official|music|video|audio|lyric|lyrics|remaster|remastered|version|edit|mix|remix|lofi|slowed|reverb|unplugged|cover|karaoke)\b/g;

/**
 * Normalised title, used to keep re-uploads and "(From …)" versions from
 * showing up as different songs inside the same shelf.
 */
export function titleKey(track: Pick<Track, "title">): string {
  return (track.title || "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(TITLE_NOISE, " ")
    // Keep every script: Tamil/Telugu/etc. titles should dedupe too.
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Decay of one play: 1 when it just happened, 0.5 after a week, 0.25 after two. */
export function playWeight(playedAt: number, now: number): number {
  const ageDays = Math.max(0, (now - playedAt) / DAY);
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

/**
 * Score each track from the listener's history and favourites.
 *  - Repeats count, but through log1p so one song on repeat can't drown everything else.
 *  - Favourites add a fixed lift: they are a deliberate choice, not a passing play.
 *  - Scores are stable for a given input: no sorting by "who played last".
 */
export function scoreTracks(
  history: Play[],
  favorites: Track[],
  now: number,
): Map<string, ScoredTrack> {
  const out = new Map<string, ScoredTrack>();
  const raw = new Map<string, { track: Track; decay: number; lastPlayed: number }>();
  for (const h of history) {
    if (!h.track?.id) continue;
    const entry = raw.get(h.track.id) ?? { track: h.track, decay: 0, lastPlayed: 0 };
    entry.decay += playWeight(h.playedAt, now);
    entry.lastPlayed = Math.max(entry.lastPlayed, h.playedAt);
    if (!entry.track.artwork && h.track.artwork) entry.track = h.track;
    raw.set(h.track.id, entry);
  }
  const favIds = new Set<string>();
  for (const f of favorites) {
    if (!f?.id) continue;
    favIds.add(f.id);
    if (!raw.has(f.id)) raw.set(f.id, { track: f, decay: 0, lastPlayed: 0 });
  }
  for (const [id, e] of raw) {
    const score = Math.log1p(e.decay) * 4 + (favIds.has(id) ? 3 : 0);
    out.set(id, { track: e.track, score, lastPlayed: e.lastPlayed, user: true });
  }
  return out;
}

/** Artist affinity, built from the same track scores so artists and songs agree. */
export function scoreArtists(
  scored: Map<string, { track: Track; score: number }>,
): Map<string, ArtistAffinity> {
  const out = new Map<string, ArtistAffinity>();
  for (const { track, score } of scored.values()) {
    const name = primaryArtist(track);
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = out.get(key) ?? {
      name,
      id: track.artistId || track.artists?.[0]?.id,
      score: 0,
      tracks: 0,
    };
    entry.score += score;
    entry.tracks += 1;
    if (!entry.id) entry.id = track.artistId || track.artists?.[0]?.id;
    out.set(key, entry);
  }
  return out;
}

/**
 * Merge local and server play events. The server timestamps a play when the
 * request arrives, so the same play can land a few milliseconds apart on each
 * side; dedupe by track + minute instead of by exact millisecond.
 */
export function mergePlays(local: Play[], remote: Play[], limit = MAX_PLAYS): Play[] {
  const merged = new Map<string, Play>();
  const add = (p: Play) => {
    if (!p?.track?.id || !Number.isFinite(p.playedAt)) return;
    const key = `${p.track.id}|${Math.round(p.playedAt / 60_000)}`;
    const prev = merged.get(key);
    if (!prev || p.playedAt > prev.playedAt) merged.set(key, p);
  };
  for (const p of local) add(p);
  for (const p of remote) add(p);
  return [...merged.values()].sort((a, b) => b.playedAt - a.playedAt).slice(0, limit);
}

/** One entry per track, newest play first — what the History tab should show. */
export function uniqueRecent(plays: Play[], limit = 60): Play[] {
  const seen = new Set<string>();
  const out: Play[] = [];
  for (const p of plays) {
    if (!p?.track?.id || seen.has(p.track.id)) continue;
    seen.add(p.track.id);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Pick a varied list: no duplicates, with caps per artist and per album.
 * Callers pass tracks already ordered by preference.
 */
export function diversify(
  tracks: Track[],
  { limit, maxPerArtist = 2, maxPerAlbum = 1 }: {
    limit: number;
    maxPerArtist?: number;
    maxPerAlbum?: number;
  },
): Track[] {
  const artists = new Map<string, number>();
  const albums = new Map<string, number>();
  const seen = new Set<string>();
  const titles = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (!t?.title) continue;
    const key = trackKey(t);
    if (seen.has(key)) continue;
    const title = titleKey(t);
    if (title && titles.has(title)) continue;
    const artist = artistKey(t);
    const album = t.collectionId || t.album || "";
    if (artist && (artists.get(artist) ?? 0) >= maxPerArtist) continue;
    if (album && (albums.get(album) ?? 0) >= maxPerAlbum) continue;
    seen.add(key);
    if (title) titles.add(title);
    if (artist) artists.set(artist, (artists.get(artist) ?? 0) + 1);
    if (album) albums.set(album, (albums.get(album) ?? 0) + 1);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/** Round-robin lists so one artist or seed can't own the front of a shelf. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < max; i++) {
    for (const list of lists) {
      const item = list[i];
      if (item != null) out.push(item);
    }
  }
  return out;
}

/**
 * Rank related-artist suggestions across several seed artists. An artist who
 * shows up for more than one of the listener's favourites is a stronger match
 * than a one-off; ties fall back to the affinity order of the seed lists.
 */
export function rankRelatedArtists<T extends Collection>(
  lists: T[][],
  { limit = 12, exclude }: { limit?: number; exclude?: Iterable<string> } = {},
): T[] {
  const skipped = new Set([...(exclude ?? [])].map((name) => name.trim().toLowerCase()));
  const found = new Map<string, { artist: T; score: number; hits: number }>();
  lists.forEach((list, index) => {
    const weight = 1 / (1 + index * 0.75);
    for (const artist of list) {
      const name = (artist?.title || "").trim().toLowerCase();
      if (!name || skipped.has(name)) continue;
      const entry = found.get(name) ?? { artist, score: 0, hits: 0 };
      entry.score += weight;
      entry.hits += 1;
      if (!entry.artist.artwork && artist.artwork) entry.artist = artist;
      found.set(name, entry);
    }
  });
  return [...found.values()]
    .sort((a, b) => b.hits - a.hits || b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.artist);
}

const SOURCE_WEIGHT: Record<CandidatePool["source"], number> = {
  related: 3,
  artist: 3.5,
  chart: 1,
};

/**
 * Rank the listener's own tracks and fresh candidates on one scale.
 *
 * Own tracks keep their history/favourite score; discovery candidates earn
 * points for coming from a trusted source, for sitting near the top of that
 * source, and for belonging to an artist the listener already loves. This lets
 * a strong discovery slot between familiar songs instead of being dumped at
 * the bottom of the mix.
 */
export function rankCandidates({
  history,
  favorites,
  pools,
  now = Date.now(),
  exclude,
}: {
  history: Play[];
  favorites: Track[];
  pools: CandidatePool[];
  now?: number;
  exclude?: Iterable<string>;
}): RankedTrack[] {
  const skipped = new Set(exclude ?? []);
  const scored = scoreTracks(history, favorites, now);
  const favIds = new Set(favorites.map((f) => f?.id).filter(Boolean) as string[]);
  const artists = scoreArtists(scored);
  const topArtistScore = Math.max(1, ...[...artists.values()].map((a) => a.score));
  const topTrackScore = Math.max(1, ...[...scored.values()].map((s) => s.score));

  const out = new Map<string, RankedTrack>();
  const consider = (track: Track, score: number, source: RankedTrack["source"]) => {
    if (!track?.id || skipped.has(track.id)) return;
    const key = trackKey(track);
    const prev = out.get(key);
    if (!prev || score > prev.score) out.set(key, { track, score, source });
  };

  for (const { track, score } of scored.values()) {
    // 12..32: the best-loved own tracks lead, quieter habits can be interleaved.
    consider(track, 12 + 20 * (score / topTrackScore), favIds.has(track.id) ? "favorite" : "history");
  }

  for (const pool of pools) {
    const total = Math.max(1, pool.tracks.length);
    pool.tracks.forEach((track, index) => {
      if (!track?.id) return;
      const affinity = (artists.get(artistKey(track))?.score ?? 0) / topArtistScore;
      // 6..24.5: a top artist's album track can beat a barely-played own track,
      // but familiar songs still keep the opening of the mix.
      const position = 1 - index / total;
      const score = 6 + affinity * 12 + SOURCE_WEIGHT[pool.source] + position * 3;
      consider(track, score, pool.source);
    });
  }

  return [...out.values()].sort((a, b) => b.score - a.score);
}

/**
 * Whether a stored mix should be recomputed on this visit.
 * Plays never trigger a rebuild on their own: the shelves stay put for an hour.
 */
export function shouldRebuild(opts: {
  builtAt: number | null;
  now: number;
  librarySynced: boolean;
  language: string;
  builtLanguage: string | null;
  /** Manual refresh or the first sync after an empty-library build. */
  force?: boolean;
}): boolean {
  if (opts.force) return true;
  if (opts.builtAt === null) return true;
  if (opts.builtLanguage !== opts.language) return true;
  const age = opts.now - opts.builtAt;
  if (age >= MIX_TTL_MS) return true;
  if (opts.librarySynced && age >= SYNC_COOLDOWN_MS) return true;
  return false;
}
