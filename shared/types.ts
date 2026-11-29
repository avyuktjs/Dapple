/** Shared contract between the API server and the web client. */

export type SourceId =
  | "jiosaavn"
  | "audius"
  | "itunes"
  | "soundcloud"
  | "youtube"
  | "bandcamp"
  | "subsonic"
  | "khinsider"
  | "deezer"
  | "local";

export type PluginKind =
  | "streaming"
  | "metadata"
  | "dashboard"
  | "playlists"
  | "lyrics"
  | "discovery"
  | "scrobbling"
  | "everything";

export interface PluginConfigField {
  key: string;
  label: string;
  type: "text" | "password" | "url" | "number";
  placeholder?: string;
  hint?: string;
  required?: boolean;
}

export type PluginStatus = "active" | "off" | "needs-setup" | "coming-soon" | "unavailable";

export interface PluginInfo {
  id: string;
  name: string;
  kinds: PluginKind[];
  description: string;
  homepage?: string;
  configFields: PluginConfigField[];
  /** Provider code is wired into Dapple and can be enabled. */
  implemented: boolean;
  /** Built-in plugin — always on and cannot be disabled. */
  locked: boolean;
  enabled: boolean;
  configured: boolean;
  status: PluginStatus;
  /** Non-secret configuration values. */
  config: Record<string, string>;
  /** Password fields that already have a stored value. */
  hasSecret: Record<string, boolean>;
  /** Why the plugin is not active, when it isn't. */
  note?: string;
}


export interface Track {
  /** Globally unique: `<source>:<sourceId>` */
  id: string;
  source: SourceId;
  sourceId: string;
  title: string;
  artist: string;
  artistId?: string;
  artists?: { id: string; name: string }[];
  album?: string;
  collectionId?: string;
  artwork?: string;
  /** seconds */
  duration: number;
  playable: boolean;
  /** Normalised lowercase language, when known (e.g. "hindi", "english"). */
  language?: string;
  /** Track carries an explicit/mature flag upstream. */
  explicit?: boolean;
  /** Upstream play count, when known — a popularity signal for autoplay ranking. */
  playCount?: number;
  /**
   * Direct upstream media URL, when the catalog response already carried it.
   * Playing this skips our `/api/stream` redirect hop entirely.
   */
  streamUrl?: string;
}

export interface Collection {
  id: string;
  source: SourceId;
  kind: "album" | "playlist" | "artist";
  title: string;
  subtitle?: string;
  artwork?: string;
  trackCount?: number;
}

export interface HomeSection {
  id: string;
  title: string;
  tracks: Track[];
}

export interface SearchResult {
  tracks: Track[];
  collections: Collection[];
}

/** A browse category shown on Search and rendered as its own page. */
export interface GenreMeta {
  id: string;
  title: string;
  description: string;
  /** Catalog query used to build the category page. */
  query: string;
  /** Optional query used only for the browse-card artwork. */
  coverQuery?: string;
  /** When set, the category also pulls its top tracks from language charts. */
  language?: string;
  /** Two-stop gradient used by the browse card and the page hero. */
  colors: [string, string];
}

export interface GenreCover {
  id: string;
  cover?: string;
}

export interface GenreDetail extends GenreMeta {
  cover?: string;
  tracks: Track[];
  playlists: Collection[];
  albums: Collection[];
  artists: Collection[];
}

export interface CollectionDetail extends Collection {
  tracks: Track[];
  albums?: Collection[];
  eps?: Collection[];
  singles?: Collection[];
  appearsOn?: Collection[];
  playlists?: Collection[];
  thisIs?: Track[];
  relatedArtists?: Collection[];
  fansAlsoLike?: Collection[];
  meta?: {
    followers?: number;
    language?: string;
    verified?: boolean;
  };
  description?: string;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface Lyrics {
  synced: LyricLine[] | null;
  plain: string | null;
  source: "lrclib" | "jiosaavn" | "musixmatch" | "listenfree" | "none";
}

export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
  tracks: Track[];
  artwork?: string;
  /** True only for the signed-in/anonymous owner of this playlist. */
  editable?: boolean;
}

/** Metadata-only track from an imported playlist link (matched client-side). */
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

export interface ChartSection {
  id: string;
  title: string;
  subtitle: string;
  source: "spotify";
  tracks: Track[];
}

export interface FeaturedArtist {
  name: string;
  artwork?: string;
  tracks: Track[];
}

export interface PopularAlbum {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  url: string;
}

export interface Spotlight {
  charts: ChartSection[];
  trending: Track[];
  forYou: Track[];
  artists: FeaturedArtist[];
  languages: ChartSection[];
}

export interface HistoryEntry {
  track: Track;
  playedAt: number;
}

export type RoomAction =
  | { type: "hello"; role: "host" | "guest" }
  | { type: "state"; track: Track | null; position: number; playing: boolean; at: number }
  | { type: "queue"; tracks: Track[] }
  | { type: "seek"; position: number }
  | { type: "react"; emoji: string };

export interface RoomState {
  track: Track | null;
  position: number;
  playing: boolean;
  at: number;
  queue: Track[];
}
