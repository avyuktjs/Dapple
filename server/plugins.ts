/**
 * Plugin registry.
 *
 * NOTE: Plugin system is currently DISABLED for end users. The UI in Settings
 * is blurred with a "Coming soon" overlay. The code below is functional but
 * not exposed. Do not enable until individual providers are tested and ready.
 *
 * A plugin is a provider Dapple can call for one or more capabilities:
 * streaming, metadata, dashboards, playlists, lyrics, discovery or scrobbling.
 * Providers are implemented in this repo (not loaded from third-party code) —
 * the Settings UI toggles and configures them, and the API keeps credentials
 * server-side in SQLite. That keeps enabling a source to one click without
 * turning the server into a code-execution surface.
 */
import { execFileSync } from "node:child_process";
import type {
  PluginConfigField,
  PluginInfo,
  PluginKind,
  PluginStatus,
} from "../shared/types.ts";
import { settings } from "./db.ts";

interface PluginDef {
  id: string;
  name: string;
  kinds: PluginKind[];
  description: string;
  homepage?: string;
  fields: PluginConfigField[];
  implemented: boolean;
  /** Built-in provider: always enabled, no toggle. */
  locked?: boolean;
  defaultEnabled?: boolean;
  /** Credentials may also come from the environment (kept server-side). */
  envKeys?: Record<string, string>;
}

interface PluginState {
  enabled: boolean;
  config: Record<string, string>;
  configured?: boolean;
}

const DEFS: PluginDef[] = [
  {
    id: "jiosaavn",
    name: "Dapple catalogue",
    kinds: ["streaming", "metadata"],
    description: "Full JioSaavn catalogue — the default source for search, albums and playback.",
    implemented: true,
    locked: true,
    fields: [],
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    kinds: ["streaming", "metadata"],
    description: "Search and stream public SoundCloud tracks, including indie uploads and remixes.",
    homepage: "https://soundcloud.com",
    implemented: true,
    defaultEnabled: true,
    fields: [
      {
        key: "clientId",
        label: "client_id (optional)",
        type: "password",
        required: false,
        placeholder: "SoundCloud API client_id",
        hint: "Leave blank to auto-extract from SoundCloud. Override only if extraction fails.",
      },
    ],
  },
  {
    id: "youtube",
    name: "YouTube audio",
    kinds: ["streaming"],
    description: "Search YouTube and play the audio track through yt-dlp on the server.",
    homepage: "https://github.com/yt-dlp/yt-dlp",
    implemented: true,
    defaultEnabled: true,
    fields: [
      {
        key: "binary",
        label: "yt-dlp path",
        type: "text",
        placeholder: "yt-dlp",
        hint: "Binary name or absolute path. Installed automatically on most servers.",
      },
      {
        key: "cookies",
        label: "Cookies file (needed on servers)",
        type: "text",
        placeholder: "/root/cookies.txt",
        hint: "YouTube blocks datacenter IPs. Export cookies from your browser to enable streaming on a VPS.",
      },
    ],
  },
  {
    id: "bandcamp",
    name: "Bandcamp",
    kinds: ["streaming", "metadata"],
    description: "Browse and play independent releases from Bandcamp.",
    homepage: "https://bandcamp.com",
    implemented: false,
    fields: [],
  },
  {
    id: "khinsider",
    name: "KHInsider",
    kinds: ["streaming", "metadata"],
    description: "Browse and play video-game soundtracks from KHInsider.",
    homepage: "https://downloads.khinsider.com",
    implemented: false,
    fields: [],
  },
  {
    id: "netease",
    name: "NetEase Cloud Music",
    kinds: ["streaming", "metadata"],
    description: "Chinese catalogue with albums, playlists and streaming.",
    homepage: "https://music.163.com",
    implemented: false,
    fields: [],
  },
  {
    id: "subsonic",
    name: "Subsonic",
    kinds: ["everything"],
    description: "Your own Subsonic/Navidrome library — search, albums, playlists and streaming.",
    homepage: "https://www.subsonic.org",
    implemented: false,
    fields: [
      { key: "url", label: "Server URL", type: "url", required: true, placeholder: "https://music.example.com" },
      { key: "username", label: "Username", type: "text", required: true },
      { key: "password", label: "Password", type: "password", required: true },
    ],
  },
  {
    id: "musicbrainz",
    name: "MusicBrainz",
    kinds: ["metadata"],
    description: "Open music encyclopedia for artist, release and recording metadata.",
    homepage: "https://musicbrainz.org",
    implemented: true,
    defaultEnabled: true,
    fields: [
      {
        key: "contact",
        label: "Contact URL/email",
        type: "text",
        placeholder: "https://music.vishaljadhav.me",
        hint: "MusicBrainz asks API clients to identify themselves.",
      },
    ],
  },
  {
    id: "discogs",
    name: "Discogs",
    kinds: ["metadata"],
    description: "Artist and release metadata, credits and cover art. Works without credentials (public data).",
    homepage: "https://www.discogs.com",
    implemented: true,
    defaultEnabled: true,
    fields: [
      { key: "personalToken", label: "Personal access token (optional)", type: "password", required: false, placeholder: "Discogs personal access token", hint: "From discogs.com/settings/developers. Improves rate limits." },
    ],
  },
  {
    id: "spotify",
    name: "Spotify metadata",
    kinds: ["metadata"],
    description: "Fetch artist, album and track metadata from Spotify. No playback.",
    homepage: "https://developer.spotify.com",
    implemented: false,
    fields: [
      { key: "clientId", label: "Client ID", type: "password", required: true },
      { key: "clientSecret", label: "Client secret", type: "password", required: true },
    ],
  },
  {
    id: "deezer",
    name: "Deezer",
    kinds: ["dashboard", "metadata", "streaming"],
    description: "Charts, trending artists, editorial playlists and new releases. 30-second previews only.",
    homepage: "https://www.deezer.com",
    implemented: true,
    defaultEnabled: false,
    fields: [],
  },
  {
    id: "listenbrainz",
    name: "ListenBrainz dashboard",
    kinds: ["dashboard"],
    description: "Charts, trending artists, top albums and new releases from ListenBrainz.",
    homepage: "https://listenbrainz.org",
    implemented: false,
    fields: [
      { key: "username", label: "Username", type: "text", required: true },
    ],
  },
  {
    id: "lastfm",
    name: "Last.fm",
    kinds: ["discovery", "scrobbling"],
    description: "Similar-artist discovery plus now-playing updates and scrobbling.",
    homepage: "https://www.last.fm",
    implemented: true,
    defaultEnabled: true,
    envKeys: { apiKey: "LASTFM_API_KEY" },
    fields: [
      { key: "apiKey", label: "API key (optional)", type: "password", required: false, placeholder: "Last.fm API key", hint: "Leave blank to use the server's default key." },
      { key: "username", label: "Username (for scrobbling)", type: "text", required: false, placeholder: "Last.fm username" },
    ],
  },
  {
    id: "youtube-playlists",
    name: "YouTube playlists",
    kinds: ["playlists"],
    description: "Import and play YouTube playlists as Dapple queues.",
    homepage: "https://www.youtube.com",
    implemented: false,
    fields: [],
  },
  {
    id: "lrclib",
    name: "LRCLIB lyrics",
    kinds: ["lyrics"],
    description: "Free, open, synced lyrics — already used by Dapple's lyrics panel.",
    homepage: "https://lrclib.net",
    implemented: true,
    locked: true,
    defaultEnabled: true,
    fields: [],
  },
  {
    id: "kugou",
    name: "Kugou lyrics",
    kinds: ["lyrics"],
    description: "Additional synced-lyrics source for Chinese and international tracks.",
    homepage: "https://www.kugou.com",
    implemented: false,
    fields: [],
  },
];

const DEF_BY_ID = new Map(DEFS.map((d) => [d.id, d]));
const STATE_PREFIX = "plugin.";

const loadState = (def: PluginDef): PluginState => {
  const raw = settings.get(`${STATE_PREFIX}${def.id}`);
  if (!raw) return { enabled: !!def.defaultEnabled, config: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<PluginState>;
    // If the user never explicitly configured this plugin, use the current default
    const explicitlyConfigured = parsed.configured === true;
    return {
      enabled: explicitlyConfigured ? (typeof parsed.enabled === "boolean" ? parsed.enabled : !!def.defaultEnabled) : !!def.defaultEnabled,
      config: parsed.config && typeof parsed.config === "object" ? parsed.config : {},
      configured: explicitlyConfigured,
    };
  } catch {
    return { enabled: !!def.defaultEnabled, config: {} };
  }
};

const saveState = (def: PluginDef, state: PluginState): void => {
  settings.set(`${STATE_PREFIX}${def.id}`, JSON.stringify(state));
};

/** Stored value, falling back to a server-side environment variable. */
const valueFor = (def: PluginDef, state: PluginState, key: string): string => {
  const stored = state.config[key];
  if (stored) return stored;
  const env = def.envKeys?.[key];
  return env ? (process.env[env] ?? "").trim() : "";
};

const isConfigured = (def: PluginDef, state: PluginState): boolean =>
  def.fields.every((f) => !f.required || !!valueFor(def, state, f.key));

let ytdlpCache: { at: number; bin: string; ok: boolean } | null = null;

/** Check the configured yt-dlp binary at most once every 30s. */
const ytdlpReady = (bin: string): boolean => {
  const name = bin.trim() || "yt-dlp";
  if (ytdlpCache && ytdlpCache.bin === name && Date.now() - ytdlpCache.at < 30_000) {
    return ytdlpCache.ok;
  }
  let ok = false;
  try {
    execFileSync(name, ["--version"], { timeout: 2_000, stdio: "ignore" });
    ok = true;
  } catch {
    ok = false;
  }
  ytdlpCache = { at: Date.now(), bin: name, ok };
  return ok;
};

const publicView = (def: PluginDef, state: PluginState): PluginInfo => {
  const configured = isConfigured(def, state);
  const enabled = def.locked ? true : state.enabled;
  let status: PluginStatus;
  let note: string | undefined;

  if (!def.implemented) {
    status = "coming-soon";
    note = "Provider is registered but not wired into search/playback yet.";
  } else if (!enabled) {
    status = "off";
  } else if (!configured) {
    status = "needs-setup";
    const missing = def.fields.filter((f) => f.required && !valueFor(def, state, f.key)).map((f) => f.label);
    note = `Add ${missing.join(", ")} to activate.`;
  } else if (def.id === "youtube") {
    const bin = state.config.binary || "yt-dlp";
    if (!ytdlpReady(bin)) {
      status = "unavailable";
      note = `yt-dlp was not found at “${bin}” on the server.`;
    } else {
      status = "active";
    }
  } else {
    status = "active";
  }

  const config: Record<string, string> = {};
  const hasSecret: Record<string, boolean> = {};
  for (const field of def.fields) {
    if (field.type === "password") {
      hasSecret[field.key] = !!valueFor(def, state, field.key);
    } else if (state.config[field.key] !== undefined) {
      config[field.key] = state.config[field.key];
    }
  }

  return {
    id: def.id,
    name: def.name,
    kinds: def.kinds,
    description: def.description,
    homepage: def.homepage,
    configFields: def.fields,
    implemented: def.implemented,
    locked: !!def.locked,
    enabled,
    configured,
    status,
    config,
    hasSecret,
    note,
  };
};

export function listPlugins(): PluginInfo[] {
  return DEFS.map((def) => publicView(def, loadState(def)));
}

export function pluginEnabled(id: string): boolean {
  const def = DEF_BY_ID.get(id);
  if (!def || !def.implemented) return false;
  if (def.locked) return true;
  const state = loadState(def);
  return state.enabled && isConfigured(def, state);
}

/** Internal config, including values sourced from environment variables. */
export function pluginConfig(id: string): Record<string, string> {
  const def = DEF_BY_ID.get(id);
  if (!def) return {};
  const state = loadState(def);
  const out = { ...state.config };
  for (const [key, env] of Object.entries(def.envKeys ?? {})) {
    if (!out[key] && (process.env[env] ?? "").trim()) out[key] = (process.env[env] ?? "").trim();
  }
  return out;
}

export function updatePlugin(
  id: string,
  patch: { enabled?: boolean; config?: Record<string, string> },
): PluginInfo | null {
  const def = DEF_BY_ID.get(id);
  if (!def) return null;
  const state = loadState(def);

  if (typeof patch.enabled === "boolean" && !def.locked) {
    state.enabled = patch.enabled;
    state.configured = true;
  }

  if (patch.config && typeof patch.config === "object") {
    for (const field of def.fields) {
      const raw = patch.config[field.key];
      if (raw === undefined) continue;
      const value = String(raw).trim();
      if (!value) delete state.config[field.key];
      else state.config[field.key] = value;
    }
    state.configured = true;
  }

  saveState(def, state);
  return publicView(def, state);
}

/** Signature used to invalidate search results when sources change. */
export function pluginSearchSignature(): string {
  return ["soundcloud", "youtube"].filter((id) => pluginEnabled(id)).join(",");
}
