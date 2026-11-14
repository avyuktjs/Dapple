import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { HistoryEntry, Playlist, Track } from "../shared/types.ts";

const DATA_DIR = process.env.DAPPLE_DATA ?? process.env.SONORA_DATA ?? join(process.cwd(), "data");
mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(join(DATA_DIR, "sonora.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS favorites (
    track_id   TEXT PRIMARY KEY,
    payload    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS playlists (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS playlist_items (
    playlist_id TEXT NOT NULL,
    track_id    TEXT NOT NULL,
    payload     TEXT NOT NULL,
    position    INTEGER NOT NULL,
    PRIMARY KEY (playlist_id, track_id)
  );
  CREATE TABLE IF NOT EXISTS history (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id  TEXT NOT NULL,
    payload   TEXT NOT NULL,
    played_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const q = {
  favList: db.prepare("SELECT payload FROM favorites ORDER BY created_at DESC"),
  favAdd: db.prepare(
    "INSERT INTO favorites (track_id, payload, created_at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO NOTHING",
  ),
  favDel: db.prepare("DELETE FROM favorites WHERE track_id = ?"),

  plList: db.prepare("SELECT id, name, created_at FROM playlists ORDER BY created_at DESC"),
  plGet: db.prepare("SELECT id, name, created_at FROM playlists WHERE id = ?"),
  plAdd: db.prepare("INSERT INTO playlists (id, name, created_at) VALUES (?, ?, ?)"),
  plDel: db.prepare("DELETE FROM playlists WHERE id = ?"),
  plItems: db.prepare(
    "SELECT payload FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC",
  ),
  plItemAdd: db.prepare(
    `INSERT INTO playlist_items (playlist_id, track_id, payload, position)
     VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_items WHERE playlist_id = ?))
     ON CONFLICT(playlist_id, track_id) DO NOTHING`,
  ),
  plItemDel: db.prepare("DELETE FROM playlist_items WHERE playlist_id = ? AND track_id = ?"),
  plItemsClear: db.prepare("DELETE FROM playlist_items WHERE playlist_id = ?"),

  histAdd: db.prepare("INSERT INTO history (track_id, payload, played_at) VALUES (?, ?, ?)"),
  histList: db.prepare("SELECT payload, played_at FROM history ORDER BY played_at DESC LIMIT ?"),
  histTrim: db.prepare(
    "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY played_at DESC LIMIT 500)",
  ),

  setGet: db.prepare("SELECT value FROM settings WHERE key = ?"),
  setPut: db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ),
  setDel: db.prepare("DELETE FROM settings WHERE key = ?"),
};

const parse = (payload: string): Track => JSON.parse(payload) as Track;

export const favorites = {
  list: (): Track[] => q.favList.all().map((r) => parse(r.payload as string)),
  add: (track: Track) => void q.favAdd.run(track.id, JSON.stringify(track), Date.now()),
  remove: (id: string) => void q.favDel.run(id),
  has: (id: string) => q.favList.all().some((r) => (r.payload as string).includes(`"${id}"`)),
};

export const playlists = {
  list: (): Playlist[] =>
    q.plList.all().map((r) => ({
      id: r.id as string,
      name: r.name as string,
      createdAt: r.created_at as number,
      tracks: q.plItems.all(r.id as string).map((i) => parse(i.payload as string)),
    })),
  get: (id: string): Playlist | null => {
    const row = q.plGet.get(id);
    if (!row) return null;
    return {
      id: row.id as string,
      name: row.name as string,
      createdAt: row.created_at as number,
      tracks: q.plItems.all(id).map((i) => parse(i.payload as string)),
    };
  },
  create: (id: string, name: string) => void q.plAdd.run(id, name, Date.now()),
  rename: (id: string, name: string) =>
    void db.prepare("UPDATE playlists SET name = ? WHERE id = ?").run(name, id),
  remove: (id: string) => {
    q.plItemsClear.run(id);
    q.plDel.run(id);
  },
  addTrack: (id: string, track: Track) =>
    void q.plItemAdd.run(id, track.id, JSON.stringify(track), id),
  removeTrack: (id: string, trackId: string) => void q.plItemDel.run(id, trackId),
};

export const history = {
  add: (track: Track) => {
    q.histAdd.run(track.id, JSON.stringify(track), Date.now());
    q.histTrim.run();
  },
  list: (limit = 50): HistoryEntry[] =>
    q.histList.all(limit).map((r) => ({
      track: parse(r.payload as string),
      playedAt: r.played_at as number,
    })),
};

/** Small key/value store for app settings (plugin state, credentials, flags). */
export const settings = {
  get: (key: string): string | null => {
    const row = q.setGet.get(key);
    return row ? (row.value as string) : null;
  },
  set: (key: string, value: string) => void q.setPut.run(key, value),
  del: (key: string) => void q.setDel.run(key),
};
