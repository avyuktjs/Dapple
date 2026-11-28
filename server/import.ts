/**
 * Public playlist import — metadata only, no API keys and no user login.
 *
 * Spotify: reads the server-rendered JSON in the public embed page
 *          (open.spotify.com/embed/playlist|album|track/<id>).
 * YouTube: reads a public playlist through an Invidious instance's REST API.
 *
 * Both return plain metadata ({ title, artist }); the client matches those
 * entries against its own providers before creating a playable playlist.
 */

export interface ImportedTrack {
  title: string;
  artist: string;
  duration?: number;
  artwork?: string;
  sourceId?: string;
}

export interface ImportedPlaylist {
  name: string;
  source: "spotify" | "youtube";
  tracks: ImportedTrack[];
}

/** Public Invidious instances with a working /api/v1/playlists endpoint. */
const INVIDIOUS = [
  "https://yt.chocolatemoo53.com",
  "https://invidious.tiekoetter.com",
  "https://inv.nadeko.net",
  "https://invidious.private.coffee",
];

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

async function getText(url: string, timeout = 9000): Promise<string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { "user-agent": UA, accept: "text/html,application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Detect the source and return a list of metadata-only tracks. */
export async function importPlaylist(rawUrl: string): Promise<ImportedPlaylist> {
  const input = rawUrl.trim();
  if (!input || input.length > 2048) throw new Error("Enter a valid playlist link.");

  let url: URL;
  try {
    url = new URL(input.startsWith("http") ? input : `https://${input}`);
  } catch {
    throw new Error("That doesn't look like a valid link.");
  }

  const host = url.hostname.replace(/^www\./, "");
  const listId = url.searchParams.get("list");

  /* ── YouTube / YouTube Music ─────────────────────────────────────── */
  if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "music.youtube.com" || host === "youtu.be") {
    if (!listId || !/^[\w-]{8,}$/.test(listId)) {
      throw new Error("This needs to be a playlist link — it should contain list=… in the URL.");
    }
    return youtubePlaylist(listId);
  }

  /* ── Spotify ─────────────────────────────────────────────────────── */
  if (host === "open.spotify.com" || host === "spotify.link") {
    let target = url;
    if (host === "spotify.link") {
      // Short links redirect to open.spotify.com.
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 9000);
      try {
        const res = await fetch(url.toString(), { signal: ctl.signal, redirect: "follow", headers: { "user-agent": UA } });
        target = new URL(res.url);
      } finally {
        clearTimeout(timer);
      }
    }
    const parts = target.pathname.split("/").filter(Boolean);
    const kindIndex = parts.findIndex((p) => ["playlist", "album", "track"].includes(p));
    const kind = parts[kindIndex];
    const id = parts[kindIndex + 1];
    if (!kind || !id || !/^[\w-]{10,}$/.test(id)) {
      throw new Error("Use a Spotify playlist, album or track link (open.spotify.com/…).");
    }
    return spotifyEntity(kind, id);
  }

  throw new Error("Only Spotify and YouTube / YouTube Music links are supported right now.");
}

async function youtubePlaylist(listId: string): Promise<ImportedPlaylist> {
  let lastError = "";
  for (const base of INVIDIOUS) {
    try {
      const text = await getText(`${base}/api/v1/playlists/${encodeURIComponent(listId)}`);
      const data = JSON.parse(text) as {
        title?: string;
        videos?: Array<{
          title?: string;
          author?: string;
          lengthSeconds?: number;
          videoId?: string;
          videoThumbnails?: Array<{ url?: string }>;
        }>;
      };
      const tracks: ImportedTrack[] = (data.videos ?? [])
        .filter((v) => !!v.title)
        .map((v) => ({
          title: cleanTitle(v.title!),
          artist: v.author || "Unknown artist",
          duration: v.lengthSeconds,
          artwork: v.videoThumbnails?.[0]?.url?.replace(/^https?:/, "https:"),
          sourceId: v.videoId,
        }));
      if (!tracks.length) {
        lastError = "This playlist has no readable tracks — check that it is public.";
        continue;
      }
      return { name: data.title || "Imported playlist", source: "youtube", tracks };
    } catch (e) {
      lastError = e instanceof Error ? e.message : "Request failed";
    }
  }
  throw new Error(`Could not read this YouTube playlist (${lastError}). Make sure it is public.`);
}

async function spotifyEntity(kind: string, id: string): Promise<ImportedPlaylist> {
  const html = await getText(`https://open.spotify.com/embed/${kind}/${encodeURIComponent(id)}`);
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) throw new Error("Spotify's public page layout changed — import is temporarily unavailable.");

  let next: {
    props?: { pageProps?: { state?: { data?: { entity?: SpotifyEntity } } } };
  };
  try {
    next = JSON.parse(match[1]);
  } catch {
    throw new Error("Could not read Spotify's playlist data.");
  }
  const entity = next.props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error("No playlist data was returned for that Spotify link.");

  const single = kind === "track";
  const list = single ? [{ title: entity.title ?? entity.name ?? "", subtitle: entity.artists?.map((a) => a.name).join(", ") || entity.subtitle, duration: entity.duration }] : entity.trackList ?? [];
  const tracks: ImportedTrack[] = list
    .filter((t) => !!t.title)
    .map((t) => ({
      title: cleanTitle(t.title!),
      artist: t.subtitle || entity.subtitle || "Unknown artist",
      duration: t.duration ? Math.round(t.duration / 1000) : undefined,
      artwork: entity.coverArt?.[0]?.url,
      sourceId: t.uri?.split(":").pop(),
    }));
  if (!tracks.length) throw new Error("No tracks were found in that Spotify link.");
  return { name: entity.name || entity.title || "Imported playlist", source: "spotify", tracks };
}

interface SpotifyEntity {
  name?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  coverArt?: Array<{ url?: string }>;
  artists?: Array<{ name?: string }>;
  trackList?: Array<{ title?: string; subtitle?: string; duration?: number; uri?: string }>;
}

/** Strip common video suffixes so "Artist - Song (Official Video)" matches better. */
function cleanTitle(title: string): string {
  return title
    .replace(/\s*[\[(][^\])]*(?:official\s*(?:video|audio|lyrics?)|lyrics?|audio|hd|hq|4k|music video|visualizer|vevo)[^\])]*[\])]/gi, "")
    .replace(/\s*[\[(][^\])]*(?:from|soundtrack|original)[^\])]*[\])]\s*$/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
