/**
 * Last.fm artist similarity — optional, env-gated by LASTFM_API_KEY.
 *
 * Only artist.getsimilar is used: track.getsimilar returns empty for most
 * Indian tracks (too little per-track scrobble data), while artist-level
 * similarity is excellent (Seedhe Maut → Kr$na, Ikka, Rawal…).
 *
 * Errors and absence of the key degrade silently to [].
 */
interface LastfmSimilarArtist { name: string; match: number }

const TTL = 30 * 60_000;
const cache = new Map<string, { at: number; artists: LastfmSimilarArtist[] }>();

const key = () => (process.env.LASTFM_API_KEY ?? "").trim();

export async function lastfmSimilarArtists(name: string, limit = 7): Promise<LastfmSimilarArtist[]> {
  const apiKey = key();
  const seed = name.trim();
  if (!apiKey || !seed) return [];
  const cacheKey = seed.toLowerCase();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) return hit.artists.slice(0, limit);
  try {
    const url = `https://ws.audioscrobbler.com/2.0/?method=artist.getsimilar&artist=${encodeURIComponent(
      seed,
    )}&api_key=${apiKey}&format=json&limit=${limit}&autocorrect=1`;
    const res = await fetch(url, {
      headers: { "user-agent": "Dapple/0.1 (personal use)" },
      // Optional similarity source: never let it stall autoplay. If it hasn't
      // answered in 2.5s we proceed with the JioSaavn catalog alone.
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      similarartists?: { artist?: { name?: string; match?: string | number }[] };
    };
    const artists = (data?.similarartists?.artist ?? [])
      .map((a) => ({ name: String(a?.name ?? "").trim(), match: Number(a?.match ?? 0) || 0 }))
      .filter((a) => a.name.length > 0 && a.match >= 0.45); // below ~0.45 is noise
    cache.set(cacheKey, { at: Date.now(), artists });
    return artists.slice(0, limit);
  } catch {
    return [];
  }
}
