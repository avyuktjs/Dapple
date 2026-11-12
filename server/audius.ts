import type { Collection, CollectionDetail, Track } from "../shared/types.ts";

const APP_NAME = process.env.DAPPLE_APP_NAME ?? process.env.SONORA_APP_NAME ?? "Dapple";

let baseCache: { url: string; at: number } | null = null;

async function base(): Promise<string> {
  if (baseCache && Date.now() - baseCache.at < 10 * 60_000) return baseCache.url;
  const res = await fetch("https://api.audius.co", { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`audius discovery failed: ${res.status}`);
  const body = (await res.json()) as { data?: string[] };
  const url = body.data?.[0] ?? "https://api.audius.co";
  baseCache = { url, at: Date.now() };
  return url;
}

async function api<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(`${await base()}${path}`);
  url.searchParams.set("app_name", APP_NAME);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`audius ${path}: ${res.status}`);
  const body = (await res.json()) as { data: T };
  return body.data;
}

interface AudiusUser {
  id: string;
  name: string;
  handle?: string;
  profile_picture?: Record<string, string> | null;
}

interface AudiusTrack {
  id: string;
  title: string;
  duration: number;
  is_streamable?: boolean;
  artwork?: Record<string, string> | null;
  user: AudiusUser;
  playlist_name?: string | null;
  playlist_id?: string | null;
}

interface AudiusPlaylist {
  id: string;
  playlist_name: string;
  description?: string | null;
  total_play_count?: number;
  track_count?: number;
  artwork?: Record<string, string> | null;
  user: AudiusUser;
}

const art = (a?: Record<string, string> | null): string | undefined =>
  a?.["480x480"] ?? a?.["150x150"] ?? a?.["1000x1000"] ?? undefined;

export function toTrack(t: AudiusTrack): Track {
  return {
    id: `audius:${t.id}`,
    source: "audius",
    sourceId: t.id,
    title: t.title,
    artist: t.user?.name ?? "Unknown artist",
    artistId: `audius:user:${t.user?.id}`,
    album: t.playlist_name ?? undefined,
    collectionId: t.playlist_id ? `audius:playlist:${t.playlist_id}` : undefined,
    artwork: art(t.artwork),
    duration: t.duration ?? 0,
    playable: t.is_streamable !== false,
  };
}

export function toCollection(p: AudiusPlaylist): Collection {
  return {
    id: `audius:playlist:${p.id}`,
    source: "audius",
    kind: "playlist",
    title: p.playlist_name,
    subtitle: p.user?.name,
    artwork: art(p.artwork) ?? art(p.user?.profile_picture),
    trackCount: p.track_count,
  };
}

export const audius = {
  trending: async (limit = 24): Promise<Track[]> => {
    const data = await api<AudiusTrack[]>("/v1/tracks/trending", { limit, time: "week" });
    return data.map(toTrack);
  },

  underground: async (limit = 24): Promise<Track[]> => {
    const data = await api<AudiusTrack[]>("/v1/tracks/trending/underground", { limit });
    return data.map(toTrack);
  },

  trendingPlaylists: async (limit = 12): Promise<Collection[]> => {
    const data = await api<AudiusPlaylist[]>("/v1/playlists/trending", { limit, time: "week" });
    return data.map(toCollection);
  },

  track: async (id: string): Promise<Track> => {
    const data = await api<AudiusTrack>(`/v1/tracks/${encodeURIComponent(id)}`);
    return toTrack(data);
  },

  search: async (query: string): Promise<{ tracks: Track[]; collections: Collection[] }> => {
    const [tracks, playlists, users] = await Promise.allSettled([
      api<AudiusTrack[]>("/v1/tracks/search", { query, limit: 24 }),
      api<AudiusPlaylist[]>("/v1/playlists/search", { query, limit: 8 }),
      api<AudiusUser[]>("/v1/users/search", { query, limit: 6 }),
    ]);
    return {
      tracks: tracks.status === "fulfilled" ? tracks.value.map(toTrack) : [],
      collections: [
        ...(playlists.status === "fulfilled" ? playlists.value.map(toCollection) : []),
        ...(users.status === "fulfilled"
          ? users.value.map<Collection>((u) => ({
              id: `audius:user:${u.id}`,
              source: "audius",
              kind: "artist",
              title: u.name,
              subtitle: u.handle ? `@${u.handle}` : undefined,
              artwork: art(u.profile_picture),
            }))
          : []),
      ],
    };
  },

  collection: async (id: string): Promise<CollectionDetail> => {
    if (id.startsWith("user:")) {
      const uid = id.slice(5);
      const [user, tracks] = await Promise.all([
        api<AudiusUser>(`/v1/users/${encodeURIComponent(uid)}`),
        api<AudiusTrack[]>(`/v1/users/${encodeURIComponent(uid)}/tracks`, { limit: 50 }),
      ]);
      return {
        id: `audius:user:${user.id}`,
        source: "audius",
        kind: "artist",
        title: user.name,
        subtitle: user.handle ? `@${user.handle}` : undefined,
        artwork: art(user.profile_picture),
        tracks: tracks.map(toTrack),
        trackCount: tracks.length,
      };
    }
    const playlist = await api<AudiusPlaylist & { tracks?: AudiusTrack[] }>(
      `/v1/playlists/${encodeURIComponent(id)}`,
    );
    const tracks = playlist.tracks ?? [];
    return {
      ...toCollection(playlist),
      description: playlist.description ?? undefined,
      tracks: tracks.filter((t) => t && t.id).map(toTrack),
      trackCount: tracks.length,
    };
  },

  streamUrl: async (id: string): Promise<string> =>
    `${await base()}/v1/tracks/${encodeURIComponent(id)}/stream?app_name=${encodeURIComponent(APP_NAME)}`,
};
