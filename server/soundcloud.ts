import type { Collection, CollectionDetail, Track } from "../shared/types.ts";
import { pluginConfig } from "./plugins.ts";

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

interface ScStreams {
  http_mp3_128_url?: string;
  hls_mp3_128_url?: string;
  preview_mp3_128_url?: string;
  transcodings?: {
    url: string;
    preset?: string;
    format?: { protocol?: string; mime_type?: string };
  }[];
}

const BASE = "https://api-v2.soundcloud.com";

const clientId = (): string =>
  (pluginConfig("soundcloud").clientId ?? process.env.SOUNDCLOUD_CLIENT_ID ?? "").trim();

async function api<T>(path: string): Promise<T> {
  const id = clientId();
  if (!id) throw new Error("no_client_id");
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}client_id=${encodeURIComponent(id)}`;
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
  configured: (): boolean => Boolean(clientId()),

  search: async (query: string): Promise<{ tracks: Track[]; collections: Collection[] }> => {
    if (!clientId()) return { tracks: [], collections: [] };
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
    const body = await api<ScStreams>(`/tracks/${encodeURIComponent(id)}/streams`);

    // Progressive MP3 is the only format every browser plays directly. Some
    // entries are direct CDN files, others are API endpoints returning `{url}`.
    const resolve = async (url?: string): Promise<string | null> => {
      if (!url) return null;
      if (!url.includes("api-v2.soundcloud.com")) return url;
      try {
        const out = await api<{ url?: string }>(url.replace(BASE, ""));
        return out.url ?? null;
      } catch {
        return null;
      }
    };

    const progressive =
      body.transcodings?.find(
        (t) => t.format?.protocol === "progressive" && /mpeg/i.test(t.format?.mime_type ?? ""),
      )?.url;
    for (const candidate of [body.http_mp3_128_url, body.preview_mp3_128_url, progressive]) {
      const url = await resolve(candidate);
      if (url) return url;
    }

    // HLS fallback — Safari can play it; other browsers may not.
    if (body.hls_mp3_128_url) return body.hls_mp3_128_url;
    throw new Error("no_stream");
  },

  collection: async (_id: string): Promise<CollectionDetail> => {
    throw new Error("not_implemented");
  },
};
