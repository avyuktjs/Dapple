import type { Collection, Track } from "../shared/types.ts";

/** Search ranking helpers. Pure so they can be regression-tested without the API. */

export const normTitle = (s: string) =>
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

export const sameSong = (a: string, b: string): boolean => {
  if (!a || !b) return false;
  if (a === b) return true;
  const aw = a.split(" ").filter(Boolean);
  const bw = b.split(" ").filter(Boolean);
  if (!aw.length || !bw.length) return false;
  const [short, long] = aw.length <= bw.length ? [aw, bw] : [bw, aw];
  if (short.every((w, i) => long[i] === w)) return true;
  const sa = short.join(" ");
  const la = long.join(" ");
  return sa.length >= 5 && la.startsWith(sa);
};

/** Punctuation-insensitive key: KR$NA → krna, knock-knock → knockknock. */
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Word view for artist names (KR$NA → ["kr", "na"]). */
const plainWords = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

const titleWords = (s: string) => normTitle(s).split(" ").filter(Boolean);

function phraseAt(haystack: string[], needle: string[]): number {
  if (!needle.length) return -1;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    if (needle.every((w, j) => haystack[i + j] === w)) return i;
  }
  return -1;
}

type ArtistIntent = {
  id: string;
  name: string;
  compact: string;
  words: string[];
};

type Intent = {
  queryCompact: string;
  artist?: ArtistIntent;
  title: { compact: string; words: string[] };
};

const GENERIC_TITLE_WORDS = new Set([
  "song", "songs", "music", "audio", "video", "official", "live",
  "hit", "hits", "top", "best", "new", "latest", "playlist",
]);

export function detectArtistIntent(query: string, collections: readonly Collection[]): ArtistIntent | undefined {
  const qCompact = compact(query);
  const qWords = plainWords(query);
  if (!qCompact) return undefined;

  let best: { artist: ArtistIntent; strength: number } | undefined;
  for (const c of collections) {
    if (c?.kind !== "artist") continue;
    const name = String(c.title ?? "");
    const aCompact = compact(name);
    if (aCompact.length < 3) continue;
    const aWords = plainWords(name);
    if (!aWords.length) continue;

    let strength = 0;
    if (qCompact === aCompact) strength = 1000 + aCompact.length;
    else if (phraseAt(qWords, aWords) >= 0) strength = 800 + aCompact.length;
    else if (qCompact.includes(aCompact)) strength = 500 + aCompact.length;
    else continue;

    if (!best || strength > best.strength) {
      best = { artist: { id: c.id, name, compact: aCompact, words: aWords }, strength };
    }
  }
  return best?.artist;
}

function detectIntent(query: string, collections: readonly Collection[]): Intent {
  const queryCompact = compact(query);
  const qWords = plainWords(query);
  const artist = detectArtistIntent(query, collections);

  if (!artist) return { queryCompact, title: { compact: queryCompact, words: qWords } };

  // Artist-only query: no title intent. This is the "seedhemaut" case — all
  // candidate tracks are judged by whether they're by that artist.
  if (queryCompact === artist.compact) {
    return { queryCompact, artist, title: { compact: "", words: [] } };
  }

  // Mixed query: "knock knock kr$na" → title "knockknock", artist "krna".
  // Strip the matched artist phrase from the query in either order.
  const titleCompact = queryCompact.includes(artist.compact)
    ? queryCompact.replace(artist.compact, "")
    : queryCompact;
  const at = phraseAt(qWords, artist.words);
  const titlePart = at >= 0 ? qWords.filter((_, i) => i < at || i >= at + artist.words.length) : [];
  const genericOnly =
    (titlePart.length > 0 && titlePart.every((w) => GENERIC_TITLE_WORDS.has(w))) ||
    GENERIC_TITLE_WORDS.has(titleCompact);
  const finalCompact = genericOnly
    ? ""
    : titlePart.length
      ? compact(titlePart.join(""))
      : titleCompact;

  return {
    queryCompact,
    artist,
    title: { compact: finalCompact, words: genericOnly ? [] : titlePart },
  };
}

function titleScore(track: Track, intent: Intent): number {
  const want = intent.title.compact;
  if (!want) return 0;
  const have = compact(normTitle(track.title));
  if (have === want) return 1000;
  if (have.startsWith(want)) return 850;
  if (have.includes(want)) return 700;

  const wantWords = intent.title.words;
  if (wantWords.length) {
    const haveWords = titleWords(track.title);
    const overlap = wantWords.filter(
      (w) => haveWords.includes(w) || haveWords.some((h) => w.length >= 3 && h.startsWith(w)),
    ).length;
    if (overlap === wantWords.length) return 600;
    if (overlap > 0) return 200 * overlap;
  }
  return 0;
}

function artistScore(track: Track, artist?: ArtistIntent): number {
  if (!artist) return 0;
  const have = compact(track.artist);
  if (have === artist.compact) return 1000;
  if (have.startsWith(artist.compact)) return 900;
  if (phraseAt(plainWords(track.artist), artist.words) >= 0) return 850;
  if (have.includes(artist.compact)) return 700;
  return 0;
}

/** A track literally titled like the artist but performed by someone else is noise. */
function isNameOnlyJunk(track: Track, intent: Intent, aScore: number): boolean {
  if (!intent.artist || aScore > 0) return false;
  const have = compact(normTitle(track.title));
  return have === intent.artist.compact || have === intent.queryCompact;
}

function rankCollections(
  query: string,
  collections: readonly Collection[],
  intent: Intent,
): Collection[] {
  return collections
    .map((c, index) => {
      const cc = compact(c.title);
      const tc = compact(normTitle(c.title));
      let score = 0;
      if (c.kind === "artist" && intent.artist && c.id === intent.artist.id) score = 5000;
      else if (c.kind === "artist" && intent.queryCompact) {
        if (cc === intent.queryCompact) score = 2000;
        else if (cc.includes(intent.queryCompact) || intent.queryCompact.includes(cc)) score = 1000;
      } else if (c.kind === "album" && intent.title.compact) {
        if (tc === intent.title.compact) score = 2500;
        else if (tc.includes(intent.title.compact)) score = 1500;
      } else if (cc && cc === compact(query)) score = 800;
      return { c, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.c);
}

/**
 * Rank raw catalog results by intent, not by whichever list happened to arrive
 * first. Artist-only searches still borrow top tracks from the matched artist;
 * song+artist searches must not bury the exact song under those bonus tracks.
 */
export function rankSearchResults(
  query: string,
  base: { tracks: Track[]; collections: Collection[] },
  artistTracks: readonly Track[] = [],
): { tracks: Track[]; collections: Collection[] } {
  const intent = detectIntent(query, base.collections ?? []);
  const baseIndex = new Map(base.tracks.map((t, i) => [t.id, i]));

  const candidates = [
    ...base.tracks.map((track, index) => ({ track, index })),
    ...artistTracks
      .filter((t) => !baseIndex.has(t.id))
      .map((track, i) => ({ track, index: base.tracks.length + i })),
  ];

  const scored = candidates
    .map(({ track, index }) => {
      const tScore = titleScore(track, intent);
      const aScore = artistScore(track, intent.artist);
      if (isNameOnlyJunk(track, intent, aScore)) return null;

      let score: number;
      if (tScore && aScore) {
        score = tScore * 2 + aScore * 1.5 + (tScore >= 1000 && aScore >= 700 ? 5000 : 0);
      } else if (tScore) {
        score = tScore * 2;
      } else {
        score = aScore * 1.5;
      }
      return { track, index, score };
    })
    .filter((x): x is { track: Track; index: number; score: number } => !!x)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.index - b.index ||
        (b.track.playCount ?? 0) - (a.track.playCount ?? 0),
    );

  const tracks: Track[] = [];
  const seenIds = new Set<string>();
  const seenTitles: string[] = [];
  for (const { track } of scored) {
    if (seenIds.has(track.id)) continue;
    const nt = normTitle(track.title);
    if (nt && seenTitles.some((s) => sameSong(s, nt))) continue;
    seenIds.add(track.id);
    if (nt) seenTitles.push(nt);
    tracks.push(track);
  }

  return { tracks, collections: rankCollections(query, base.collections ?? [], intent) };
}
