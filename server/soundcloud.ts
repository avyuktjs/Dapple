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

// A well-known public SoundCloud client_id, used as fallback when extraction fails.
const FALLBACK_CLIENT_ID = "QhVEWrrJKvW4uSU5u5EoI0FTXYUGzy5k";

let cachedClientId: { value: string; at: number } | null = null;
const CLIENT_ID_TTL = 60 * 60_000; // 1 hour

/** Extract a client_id from SoundCloud's web app (they rotate periodically). */
async function extractClientId(): Promise<string> {
  const now = Date.now();
  if (cachedClientId && now - cachedClientId.at < CLIENT_ID_TTL) return cachedClientId.value;

  try {
    const res = await fetch("https://soundcloud.com/search?q=test", {
      headers: { "user-agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`sc page ${res.status}`);
    const html = await res.text();
    const bundleUrls = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map((m) => m[0]);
    for (const url of bundleUrls.slice(0, 5)) {
      try {
        const bundle = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (!bundle.ok) continue;
        const text = await bundle.text();
        const match = text.match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
        if (match) {
          cachedClientId = { value: match[1], at: now };
          return match[1];
        }
      } catch {
        /* try next bundle */
      }
    }
  } catch {
    /* fall through to fallback */
  }

  // If extraction fails, use the known fallback
  cachedClientId = { value: FALLBACK_CLIENT_ID, at: now };
  return FALLBACK_CLIENT_ID;
}

const clientId = (): string => {
  const cfg = (pluginConfig("soundcloud").clientId ?? "").trim();
  if (cfg) return cfg;
  const env = (process.env.SOUNDCLOUD_CLIENT_ID ?? "").trim();
  if (env) return env;
  // Return cached or fallback (synchronously — async extraction happens on first API call)
  if (cachedClientId) return cachedClientId.value;
  return FALLBACK_CLIENT_ID;
};

// Kick off async extraction on module load so the cache is warm
void extractClientId().catch(() => {});

async function api<T>(path: string): Promise<T> {
  const id = clientId();
  // If we only have the fallback, try to refresh it asynchronously
  if (id === FALLBACK_CLIENT_ID) {
    void extractClientId().catch(() => {});
  }
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}client_id=${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    headers: { "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(12_000),
  });
  // If the client_id is stale, try to refresh and retry once
  if (res.status === 401 || res.status === 403) {
    cachedClientId = null;
    const fresh = await extractClientId();
    const retryUrl = `${BASE}${path}${path.includes("?") ? "&" : "?"}client_id=${encodeURIComponent(fresh)}`;
    const retry = await fetch(retryUrl, {
      headers: { "user-agent": "Dapple/0.1" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!retry.ok) throw new Error(`soundcloud ${path}: ${retry.status}`);
    return (await retry.json()) as T;
  }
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
      tracks: (body.collection ?? []).filter((t) => t.streamable).map(toTrack),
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
