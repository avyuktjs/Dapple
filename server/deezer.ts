/**
 * Deezer dashboard plugin — public API, no credentials needed.
 * Provides charts, trending artists, editorial playlists and new releases.
 */
import type { Collection, CollectionDetail, Track } from "../shared/types.ts";

const BASE = "https://api.deezer.com";

async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`deezer ${path}: ${res.status}`);
  return (await res.json()) as T;
}

interface DeezerTrack {
  id: number;
  title: string;
  duration: number;
  preview?: string;
  artist: { id: number; name: string; picture_medium?: string };
  album: { id: number; title: string; cover_medium?: string };
}

interface DeezerSearch {
  data: DeezerTrack[];
  total: number;
}

interface DeezerChart {
  tracks: { data: DeezerTrack[] };
  albums: { data: { id: number; title: string; cover_medium?: string; artist: { name: string } }[] };
  artists: { data: { id: number; name: string; picture_medium?: string }[] };
}

function toTrack(t: DeezerTrack): Track {
  return {
    id: `deezer:${t.id}`,
    source: "deezer" as any,
    sourceId: String(t.id),
    title: t.title,
    artist: t.artist.name,
    artistId: `deezer:artist:${t.artist.id}`,
    album: t.album.title,
    collectionId: `deezer:album:${t.album.id}`,
    artwork: t.album.cover_medium ?? t.artist.picture_medium,
    duration: t.duration,
    playable: Boolean(t.preview),
    streamUrl: t.preview || undefined,
  };
}

export const deezer = {
  configured: (): boolean => true,

  search: async (query: string): Promise<{ tracks: Track[]; collections: any[] }> => {
    const body = await api<DeezerSearch>(`/search?q=${encodeURIComponent(query)}&limit=25`);
    return { tracks: (body.data ?? []).map(toTrack), collections: [] };
  },

  chart: async (): Promise<{ tracks: Track[]; albums: any[]; artists: any[] }> => {
    const body = await api<DeezerChart>("/chart");
    return {
      tracks: (body.tracks?.data ?? []).map(toTrack),
      albums: body.albums?.data ?? [],
      artists: body.artists?.data ?? [],
    };
  },

  track: async (id: string): Promise<Track> => {
    const t = await api<DeezerTrack>(`/track/${encodeURIComponent(id)}`);
    return toTrack(t);
  },
};
