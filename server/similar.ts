/**
 * Deezer related-artists → JioSaavn catalog fan-out.
 *
 * Deezer's public catalog API needs no key and gives a real "radio" graph for
 * mainstream Indian artists (Arijit Singh → Pritam, Sachin-Jigar, Rahat…).
 * It is silently empty for niche artists (e.g. Seedhe Maut), in which case
 * callers simply get [] and keep their own pools.
 *
 * Names returned here are RESOLVED to JioSaavn artistIds by the caller via
 * one search per name — we never trust Deezer ids across catalogs.
 */
import type { Track } from "../shared/types.ts";

interface DeezerArtist { id: number; name: string; picture_medium?: string; picture?: string }
interface DeezerSearchResponse { data?: DeezerArtist[] }
interface DeezerRelatedResponse { data?: DeezerArtist[] }

export interface DeezerRelatedArtist { name: string; picture?: string }

const TTL = 30 * 60_000;
const cache = new Map<string, { at: number; artists: DeezerRelatedArtist[] }>();
const picCache = new Map<string, { at: number; picture?: string }>();

const dzFetch = async <T,>(url: string): Promise<T | null> => {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Dapple/0.1" },
      // Optional similarity source: never let it stall autoplay. If it hasn't
      // answered in 2.5s we proceed with the JioSaavn catalog alone.
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
};

/** Related-artist names (+ Deezer pictures) for a seed artist, or [] when unknown/niche. */
export async function deezerRelatedArtists(seedName: string, limit = 6): Promise<DeezerRelatedArtist[]> {
  const key = seedName.trim().toLowerCase();
  if (!key) return [];
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.artists.slice(0, limit);
  const search = await dzFetch<DeezerSearchResponse>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(seedName)}&limit=1`,
  );
  const id = search?.data?.[0]?.id;
  if (!id) {
    cache.set(key, { at: Date.now(), artists: [] });
    return [];
  }
  const related = await dzFetch<DeezerRelatedResponse>(
    `https://api.deezer.com/artist/${id}/related?limit=${limit + 4}`,
  );
  const artists = (related?.data ?? []).slice(0, limit + 4).map((a) => ({
    name: a.name,
    picture: a.picture_medium ?? a.picture,
  }));
  cache.set(key, { at: Date.now(), artists });
  return artists.slice(0, limit);
}

/** Deezer artist picture for a name (exact name match preferred), or undefined. */
export async function deezerArtistPicture(name: string): Promise<string | undefined> {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  const hit = picCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.picture;
  const norm = key.replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  const res = await dzFetch<DeezerSearchResponse>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=3`,
  );
  const artists = res?.data ?? [];
  const exact = artists.find((a) => a.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim() === norm);
  const chosen = exact ?? artists[0];
  const picture = chosen?.picture_medium ?? chosen?.picture;
  picCache.set(key, { at: Date.now(), picture });
  return picture;
}

/** Resolve a Deezer-supplied artist name to a JioSaavn track's primary artistId (their catalog). */
export async function resolveJioSaavnArtistId(
  name: string,
  search: (q: string) => Promise<{ tracks: Track[] }>,
): Promise<string | undefined> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const target = norm(name);
  if (!target) return undefined;
  try {
    const res = await search(name);
    for (const t of res.tracks ?? []) {
      const primaries = (t.artists?.length ? t.artists : []).filter((a) => a.id);
      const hit = primaries.find((a) => {
        const n = norm(a.name);
        return n === target || n.includes(target) || target.includes(n);
      });
      if (hit?.id) return hit.id;
      if (primaries[0]?.id) return primaries[0].id; // first result's primary — close enough for same-name artists
    }
  } catch {
    return undefined;
  }
  return undefined;
}
