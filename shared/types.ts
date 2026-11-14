/** Shared contract between the API server and the web client. */

export type SourceId = "jiosaavn" | "audius" | "itunes" | "soundcloud" | "local";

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

export interface CollectionDetail extends Collection {
  tracks: Track[];
  albums?: Collection[];
  eps?: Collection[];
  singles?: Collection[];
  appearsOn?: Collection[];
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
