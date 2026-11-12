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

const dzFetch = async <T,>(url: string): Promise<T | null> => {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Dapple/0.1" },
      signal: AbortSignal.timeout(10_000),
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
