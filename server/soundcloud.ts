import type { Collection, CollectionDetail, Track } from "../shared/types.ts";

interface ScTrack {
  id: number;
  title: string;
  duration: number;
  permalink_url?: string;
  artwork_url?: string | null;
  streamable?: boolean;
  downloadable?: boolean;
  user: { id: number; username: string; avatar_url?: string | null };
  genre?: string;
}

interface ScSearch {
  collection: ScTrack[];
  next_href?: string | null;
}

const CLIENT_ID = process.env.SOUNDCLOUD_CLIENT_ID ?? "";

const BASE = "https://api-v2.soundcloud.com";

async function api<T>(path: string): Promise<T> {
  if (!CLIENT_ID) throw new Error("no_client_id");
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}client_id=${encodeURIComponent(CLIENT_ID)}`;
  const res = await fetch(url, {
    headers: { "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`soundcloud ${path}: ${res.status}`);
  return (await res.json()) as T;
}

const art = (url?: string | null): string | undefined =>
  url ? url.replace("-large", "-t500x500") : undefined;

export function toTrack(t: ScTrack): Track {
  return {
    id: `soundcloud:${t.id}`,
    source: "soundcloud",
    sourceId: String(t.id),
    title: t.title,
    artist: t.user?.username ?? "Unknown artist",
    artistId: t.user?.id ? `soundcloud:artist:${t.user.id}` : undefined,
    artwork: art(t.artwork_url) ?? art(t.user?.avatar_url),
    duration: Math.round((t.duration ?? 0) / 1000),
    playable: Boolean(t.streamable),
  };
}

export const soundcloud = {
  configured: (): boolean => Boolean(CLIENT_ID),

  search: async (query: string): Promise<{ tracks: Track[]; collections: Collection[] }> => {
    if (!CLIENT_ID) return { tracks: [], collections: [] };
    const body = await api<ScSearch>(
      `/search/tracks?q=${encodeURIComponent(query)}&limit=25`,
    );
    return {
      tracks: (body.collection ?? []).map(toTrack),
      collections: [],
    };
  },

  track: async (id: string): Promise<Track> => {
    const t = await api<ScTrack>(`/tracks/${encodeURIComponent(id)}`);
    return toTrack(t);
  },

  previewUrl: async (id: string): Promise<string> => {
    const body = await api<{ http_mp3_128_url?: string; hls_mp3_128_url?: string }>(
      `/tracks/${encodeURIComponent(id)}/streams`,
    );
    const url = body.http_mp3_128_url ?? body.hls_mp3_128_url;
    if (!url) throw new Error("no_stream");
    return url;
  },

  collection: async (_id: string): Promise<CollectionDetail> => {
    throw new Error("not_implemented");
  },
};
