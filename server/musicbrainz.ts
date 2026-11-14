/**
 * MusicBrainz metadata plugin — public API, no credentials needed.
 * Provides artist search, artist details, and release/album details.
 */
import type { Collection, CollectionDetail, Track } from "../shared/types.ts";

const BASE = "https://musicbrainz.org/ws/2";
const USER_AGENT = "Dapple/0.1 (https://music.vishaljadhav.me)";

async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "user-agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`musicbrainz ${path}: ${res.status}`);
  return (await res.json()) as T;
}

export const musicbrainz = {
  configured: (): boolean => true,

  searchArtist: async (query: string): Promise<any[]> => {
    const body = await api<{ artists: any[] }>(`/artist?query=${encodeURIComponent(query)}&fmt=json&limit=10`);
    return body.artists ?? [];
  },

  searchRelease: async (query: string): Promise<any[]> => {
    const body = await api<{ releases: any[] }>(`/release?query=${encodeURIComponent(query)}&fmt=json&limit=10`);
    return body.releases ?? [];
  },

  artist: async (id: string): Promise<any> => {
    return api(`/artist/${encodeURIComponent(id)}?fmt=json&inc=release-groups+url-rels`);
  },

  release: async (id: string): Promise<any> => {
    return api(`/release/${encodeURIComponent(id)}?fmt=json&inc=recordings+artist-credits+release-groups`);
  },
};