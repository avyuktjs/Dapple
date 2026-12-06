import { authHeaders } from "./auth";
import type {
  Collection,
  CollectionDetail,
  GenreCover,
  GenreDetail,
  ImportedPlaylist,
  Lyrics,
  Playlist,
  PluginInfo,
  PopularAlbum,
  SearchResult,
  Track,
} from "../../shared/types";

const configuredBase = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";

/**
 * Local pages always talk to their own origin. A production API base baked
 * into a local build causes CORS failures and points reads/writes at the
 * wrong database, so ignore it on localhost/127.0.0.1.
 */
const isLocalHost =
  typeof window !== "undefined" &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

const API_BASE = isLocalHost ? "" : configuredBase;

/** Old long ids still resolve to their new short share ids. */
const LEGACY_PLAYLIST_IDS: Record<string, string> = {
  "aa25684e-e05b-42cb-a427-bd1137490937": "QLfFg8PWTZCME9n5Cs5sft",
};

type HomeData = {
  sections: { id: string; title: string; tracks: Track[] }[];
  playlists: Collection[];
  languagePlaylists?: Record<string, Collection[]>;
  localCount: number;
};

declare global {
  interface Window {
    /** Home payload started from index.html so it overlaps the JS download. */
    __dappleHome?: Promise<HomeData | null>;
  }
}

function u(path: string) {
  return `${API_BASE}${path}`;
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  // Fastify rejects empty bodies sent with content-type: application/json
  // (FST_ERR_CTP_EMPTY_JSON_BODY), so only set the header when there's a body.
  // Every request also carries the Clerk session token (if any) for the API
  // to attribute actions to a signed-in user.
  const auth = await authHeaders();
  const headers = init?.body != null
    ? { "content-type": "application/json", ...(init?.headers ?? {}), ...auth }
    : { ...(init?.headers ?? {}), ...auth };
  const res = await fetch(u(url), {
    ...init,
    headers,
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  home: () => {
    const pre = typeof window !== "undefined" && !API_BASE ? window.__dappleHome : undefined;
    if (pre) {
      window.__dappleHome = undefined;
      return pre.then((data) => data ?? json<HomeData>("/api/home"));
    }
    return json<HomeData>("/api/home");
  },
  charts: (language = "hindi", limit = 24) =>
    json<{ tracks: Track[]; language: string }>(`/api/charts?language=${encodeURIComponent(language)}&limit=${limit}`),
  genreCovers: () => json<{ genres: GenreCover[] }>("/api/genres"),
  genre: (id: string) => json<GenreDetail>(`/api/genre/${encodeURIComponent(id)}`),
  popularAlbums: (country = "us") => json<PopularAlbum[]>(`/api/popular-albums?country=${country}`),
  search: (q: string) => json<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`),
  related: (t: Track) =>
    json<{ tracks: Track[] }>(
      `/api/related?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(t.artist)}&artistIds=${encodeURIComponent(
        (t.artists?.length ? t.artists.map((a) => a.id) : [t.artistId ?? ""]).filter(Boolean).join(","),
      )}&language=${encodeURIComponent(t.language ?? "")}&album=${encodeURIComponent(t.collectionId?.startsWith("jiosaavn:album:") ? t.collectionId.split(":")[2] : "")}`,
    ),
  track: (id: string) => json<Track>(`/api/tracks/${encodeURIComponent(id)}`),
  collection: (id: string) => json<CollectionDetail>(`/api/collections/${encodeURIComponent(id)}`),
  lyrics: (t: Track) =>
    json<Lyrics>(
      `/api/lyrics?artist=${encodeURIComponent(t.artist)}&title=${encodeURIComponent(
        t.title,
      )}&album=${encodeURIComponent(t.album ?? "")}&duration=${t.duration}&id=${encodeURIComponent(t.id)}`,
    ),

  favorites: () => json<Track[]>("/api/favorites"),
  addFavorite: (t: Track) => json<{ ok: true }>("/api/favorites", { method: "POST", body: JSON.stringify({ track: t }) }),
  removeFavorite: (id: string) =>
    json<{ ok: true }>(`/api/favorites/${encodeURIComponent(id)}`, { method: "DELETE" }),

  history: (limit = 60) => json<{ track: Track; playedAt: number }[]>(`/api/history?limit=${limit}`),
  addHistory: (t: Track) =>
    json<{ ok: true }>("/api/history", { method: "POST", body: JSON.stringify({ track: t }) }),
  addHistoryBulk: (items: { track: Track; playedAt: number }[]) =>
    json<{ ok: true; added: number }>("/api/history/bulk", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),

  playlists: () => json<Playlist[]>("/api/playlists"),
  playlist: (id: string) =>
    json<Playlist>(`/api/playlists/${encodeURIComponent(LEGACY_PLAYLIST_IDS[id] ?? id)}`),
  createPlaylist: (name: string, artwork?: string) =>
    json<Playlist>("/api/playlists", { method: "POST", body: JSON.stringify({ name, artwork }) }),
  renamePlaylist: (id: string, name: string) =>
    json<Playlist>(`/api/playlists/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  deletePlaylist: (id: string) =>
    json<{ ok: true }>(`/api/playlists/${encodeURIComponent(id)}`, { method: "DELETE" }),
  addToPlaylist: (id: string, t: Track) =>
    json<Playlist>(`/api/playlists/${encodeURIComponent(id)}/tracks`, {
      method: "POST",
      body: JSON.stringify({ track: t }),
    }),
  removeFromPlaylist: (id: string, trackId: string) =>
    json<Playlist>(
      `/api/playlists/${encodeURIComponent(id)}/tracks/${encodeURIComponent(trackId)}`,
      { method: "DELETE" },
    ),

  rescanLocal: () => json<{ count: number }>("/api/local/rescan", { method: "POST" }),
  importPlaylist: (url: string) =>
    json<ImportedPlaylist>("/api/import", { method: "POST", body: JSON.stringify({ url }) }),
  health: () => json<{ ok: boolean; app?: string; version?: string; musicDir: string; sources: string[]; upstream?: string }>("/api/health"),
  version: () => json<{ version: string }>("/api/version"),
  soundcloudSearch: (q: string) =>
    json<{ tracks: Track[] }>(`/api/soundcloud/search?q=${encodeURIComponent(q)}`),
  youtubeSearch: (q: string) =>
    json<{ tracks: Track[] }>(`/api/youtube/search?q=${encodeURIComponent(q)}`),
  deezerSearch: (q: string) =>
    json<{ tracks: Track[] }>(`/api/deezer/search?q=${encodeURIComponent(q)}`),
  plugins: () => json<{ plugins: PluginInfo[] }>("/api/plugins"),
  updatePlugin: (id: string, patch: { enabled?: boolean; config?: Record<string, string> }) =>
    json<{ plugin: PluginInfo }>(`/api/plugins/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  lastfmAuthToken: () => json<{ token: string; authUrl: string }>("/api/lastfm/auth/token"),
  lastfmAuthSession: (token: string) =>
    json<{ sessionKey: string; username: string }>(`/api/lastfm/auth/session?token=${encodeURIComponent(token)}`),
  lastfmSession: () => json<{ configured: boolean; username: string | null }>("/api/lastfm/session"),
  lastfmScrobble: (track: { artist: string; title: string; album?: string; duration?: number; timestamp?: number }) =>
    json<{ ok: boolean }>("/api/lastfm/scrobble", { method: "POST", body: JSON.stringify({ track }) }),
  lastfmNowPlaying: (track: { artist: string; title: string; album?: string; duration?: number }) =>
    json<{ ok: boolean }>("/api/lastfm/nowplaying", { method: "POST", body: JSON.stringify({ track }) }),
  lastfmLogout: () => json<{ ok: boolean }>("/api/lastfm/logout", { method: "POST" }),
};

export const streamUrl = (id: string, download = false) =>
  u(`/api/stream/${encodeURIComponent(id)}${download ? "?dl=1" : ""}`);

/** Absolute artwork-proxy URL, so images also work when the UI is packaged separately. */
export const artUrl = (url: string) => u(`/api/art?url=${encodeURIComponent(url)}`);

/** API host websocket URL, so rooms also work when the UI is packaged separately. */
export const wsUrl = (path: string) => {
  if (API_BASE) return `${API_BASE.replace(/^http/, "ws")}${path}`;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${path}`;
};
