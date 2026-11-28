import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { HistoryEntry, Playlist, Track } from "../shared/types.ts";
import { getSupabase } from "./supabase.ts";

const DATA_DIR = process.env.DAPPLE_DATA ?? process.env.SONORA_DATA ?? join(process.cwd(), "data");
mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(join(DATA_DIR, "sonora.db"));
db.exec(`PRAGMA journal_mode = WAL;`);

const sb = getSupabase();
const useSb = !!sb;

function hasTable(name: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);
  return !!row;
}
function columnsOf(table: string): string[] {
  if (!hasTable(table)) return [];
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name);
}
function addColumn(table: string, col: string, ddl: string): void {
  if (!hasTable(table)) return;
  if (columnsOf(table).includes(col)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
}

// ---------- Migration: legacy single-user schema -> per-user schema ----------
if (hasTable("favorites") && !columnsOf("favorites").includes("user_id")) {
  db.exec(`
    ALTER TABLE favorites RENAME TO favorites_legacy;
    CREATE TABLE favorites (
      track_id   TEXT NOT NULL,
      user_id    TEXT NOT NULL DEFAULT 'anon',
      payload    TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, track_id)
    );
    INSERT INTO favorites (track_id, user_id, payload, created_at)
      SELECT track_id, 'anon', payload, created_at FROM favorites_legacy;
    DROP TABLE favorites_legacy;
  `);
} else if (!hasTable("favorites")) {
  db.exec(`
    CREATE TABLE favorites (
      track_id   TEXT NOT NULL,
      user_id    TEXT NOT NULL DEFAULT 'anon',
      payload    TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, track_id)
    );
  `);
}
if (!hasTable("playlists")) {
  db.exec(`
    CREATE TABLE playlists (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      user_id    TEXT NOT NULL DEFAULT 'anon',
      artwork    TEXT
    );
  `);
} else {
  addColumn("playlists", "user_id", "TEXT NOT NULL DEFAULT 'anon'");
  addColumn("playlists", "artwork", "TEXT");
}
if (!hasTable("playlist_items")) {
  db.exec(`
    CREATE TABLE playlist_items (
      playlist_id TEXT NOT NULL,
      track_id    TEXT NOT NULL,
      payload     TEXT NOT NULL,
      position    INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, track_id)
    );
  `);
}
if (!hasTable("history")) {
  db.exec(`
    CREATE TABLE history (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id   TEXT NOT NULL DEFAULT 'anon',
      track_id  TEXT NOT NULL,
      payload   TEXT NOT NULL,
      played_at INTEGER NOT NULL
    );
  `);
} else {
  addColumn("history", "user_id", "TEXT NOT NULL DEFAULT 'anon'");
}
if (!hasTable("settings")) {
  db.exec(`
    CREATE TABLE settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

// ---------- SQLite prepared statements ----------
const q = {
  favList: db.prepare("SELECT payload FROM favorites WHERE user_id = ? ORDER BY created_at DESC"),
  favAdd: db.prepare(
    "INSERT INTO favorites (track_id, user_id, payload, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, track_id) DO NOTHING",
  ),
  favDel: db.prepare("DELETE FROM favorites WHERE user_id = ? AND track_id = ?"),
  favHas: db.prepare("SELECT 1 FROM favorites WHERE user_id = ? AND track_id = ?"),

  plList: db.prepare("SELECT id, name, created_at, user_id, artwork FROM playlists WHERE user_id = ? ORDER BY created_at DESC"),
  plGet: db.prepare("SELECT id, name, created_at, user_id, artwork FROM playlists WHERE id = ?"),
  plAdd: db.prepare("INSERT INTO playlists (id, name, created_at, user_id, artwork) VALUES (?, ?, ?, ?, ?)"),
  plDel: db.prepare("DELETE FROM playlists WHERE id = ? AND user_id = ?"),
  plRename: db.prepare("UPDATE playlists SET name = ?, artwork = ? WHERE id = ? AND user_id = ?"),
  plItems: db.prepare("SELECT payload FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC"),
  plItemAdd: db.prepare(
    `INSERT INTO playlist_items (playlist_id, track_id, payload, position)
     VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_items WHERE playlist_id = ?))
     ON CONFLICT(playlist_id, track_id) DO NOTHING`,
  ),
  plItemDel: db.prepare("DELETE FROM playlist_items WHERE playlist_id = ? AND track_id = ?"),
  plItemsClear: db.prepare("DELETE FROM playlist_items WHERE playlist_id = ?"),

  histAdd: db.prepare("INSERT INTO history (user_id, track_id, payload, played_at) VALUES (?, ?, ?, ?)"),
  histKeys: db.prepare("SELECT track_id, played_at FROM history WHERE user_id = ?"),
  histList: db.prepare("SELECT payload, played_at FROM history WHERE user_id = ? ORDER BY played_at DESC LIMIT ?"),
  histTrim: db.prepare(
    "DELETE FROM history WHERE user_id = ? AND id NOT IN (SELECT id FROM history WHERE user_id = ? ORDER BY played_at DESC LIMIT 500)",
  ),

  setGet: db.prepare("SELECT value FROM settings WHERE key = ?"),
  setPut: db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ),
  setDel: db.prepare("DELETE FROM settings WHERE key = ?"),
};

const parse = (payload: string | unknown): Track =>
  typeof payload === "string" ? (JSON.parse(payload) as Track) : (payload as Track);

const ANON = "anon";
const uid = (userId?: string | null): string => (userId && userId.trim() ? userId.trim() : ANON);

// ---------- favorites ----------
export const favorites = {
  async list(userId?: string | null): Promise<Track[]> {
    const u = uid(userId);
    if (useSb && sb) {
      const { data, error } = await sb.from("favorites").select("payload").eq("user_id", u).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r) => parse(r.payload));
    }
    return q.favList.all(u).map((r) => parse(r.payload as string));
  },
  async add(track: Track, userId?: string | null): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      await sb.from("favorites").upsert({ user_id: u, track_id: track.id, payload: track, created_at: Date.now() });
      return;
    }
    q.favAdd.run(track.id, u, JSON.stringify(track), Date.now());
  },
  async remove(id: string, userId?: string | null): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      await sb.from("favorites").delete().eq("user_id", u).eq("track_id", id);
      return;
    }
    q.favDel.run(u, id);
  },
  async has(id: string, userId?: string | null): Promise<boolean> {
    const u = uid(userId);
    if (useSb && sb) {
      const { data } = await sb.from("favorites").select("track_id").eq("user_id", u).eq("track_id", id).limit(1);
      return !!(data && data.length);
    }
    return !!q.favHas.get(u, id);
  },
};

// ---------- playlists ----------
export const playlists = {
  async list(userId?: string | null): Promise<Playlist[]> {
    const u = uid(userId);
    if (useSb && sb) {
      const { data: pls } = await sb.from("playlists").select("*").eq("user_id", u).order("created_at", { ascending: false });
      const out: Playlist[] = [];
      for (const p of pls ?? []) {
        const { data: items } = await sb.from("playlist_items").select("payload, position").eq("playlist_id", p.id).order("position", { ascending: true });
        out.push({
          id: p.id,
          name: p.name,
          createdAt: p.created_at,
          artwork: p.artwork || undefined,
          tracks: (items ?? []).map((i) => parse(i.payload)),
        });
      }
      return out;
    }
    return q.plList.all(u).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      createdAt: r.created_at as number,
      artwork: (r.artwork as string) || undefined,
      tracks: q.plItems.all(r.id as string).map((i) => parse(i.payload as string)),
    }));
  },
  async get(id: string): Promise<Playlist | null> {
    if (useSb && sb) {
      const { data: p } = await sb.from("playlists").select("*").eq("id", id).maybeSingle();
      if (!p) return null;
      const { data: items } = await sb.from("playlist_items").select("payload, position").eq("playlist_id", id).order("position", { ascending: true });
      return {
        id: p.id,
        name: p.name,
        createdAt: p.created_at,
        artwork: p.artwork || undefined,
        tracks: (items ?? []).map((i) => parse(i.payload)),
      };
    }
    const row = q.plGet.get(id);
    if (!row) return null;
    return {
      id: row.id as string,
      name: row.name as string,
      createdAt: row.created_at as number,
      artwork: (row.artwork as string) || undefined,
      tracks: q.plItems.all(id).map((i) => parse(i.payload as string)),
    };
  },
  async owner(id: string): Promise<string | null> {
    if (useSb && sb) {
      const { data } = await sb.from("playlists").select("user_id").eq("id", id).maybeSingle();
      return data?.user_id ?? null;
    }
    const row = q.plGet.get(id);
    return row ? (row.user_id as string) : null;
  },
  async create(id: string, name: string, userId?: string | null, artwork?: string): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      const { error } = await sb.from("playlists").insert({ id, name, created_at: Date.now(), user_id: u, artwork: artwork || null });
      if (error && artwork) {
        // Older databases may not have the artwork column yet.
        await sb.from("playlists").insert({ id, name, created_at: Date.now(), user_id: u });
      }
      return;
    }
    q.plAdd.run(id, name, Date.now(), u, artwork || null);
  },
  async rename(id: string, name: string, userId?: string | null, artwork?: string): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      const patch: Record<string, unknown> = { name };
      if (artwork !== undefined) patch.artwork = artwork || null;
      const { error } = await sb.from("playlists").update(patch).eq("id", id).eq("user_id", u);
      if (error && artwork !== undefined) {
        await sb.from("playlists").update({ name }).eq("id", id).eq("user_id", u);
      }
      return;
    }
    q.plRename.run(name, artwork || null, id, u);
  },
  async remove(id: string, userId?: string | null): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      await sb.from("playlist_items").delete().eq("playlist_id", id);
      await sb.from("playlists").delete().eq("id", id).eq("user_id", u);
      return;
    }
    q.plItemsClear.run(id);
    q.plDel.run(id, u);
  },
  async addTrack(id: string, track: Track): Promise<void> {
    if (useSb && sb) {
      const { data } = await sb.from("playlist_items").select("position").eq("playlist_id", id).order("position", { ascending: false }).limit(1);
      const pos = (data && data.length ? (data[0].position as number) : 0) + 1;
      await sb.from("playlist_items").upsert({ playlist_id: id, track_id: track.id, payload: track, position: pos });
      return;
    }
    q.plItemAdd.run(id, track.id, JSON.stringify(track), id);
  },
  async removeTrack(id: string, trackId: string): Promise<void> {
    if (useSb && sb) {
      await sb.from("playlist_items").delete().eq("playlist_id", id).eq("track_id", trackId);
      return;
    }
    q.plItemDel.run(id, trackId);
  },
};

// ---------- history ----------
export const history = {
  /** Keys identify an existing play so a one-time upload stays idempotent. */
  async keys(userId: string): Promise<Set<string>> {
    const u = uid(userId);
    if (useSb && sb) {
      const { data } = await sb.from("history").select("track_id, played_at").eq("user_id", u).limit(1000);
      return new Set((data ?? []).map((r) => `${r.track_id}|${r.played_at}`));
    }
    return new Set((q.histKeys.all(u) as { track_id: string; played_at: number }[]).map((r) => `${r.track_id}|${r.played_at}`));
  },

  async addAt(track: Track, userId: string | null, playedAt: number): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      await sb.from("history").insert({ user_id: u, track_id: track.id, payload: track, played_at: playedAt });
      return;
    }
    q.histAdd.run(u, track.id, JSON.stringify(track), playedAt);
  },

  async add(track: Track, userId?: string | null): Promise<void> {
    const u = uid(userId);
    if (useSb && sb) {
      await sb.from("history").insert({ user_id: u, track_id: track.id, payload: track, played_at: Date.now() });
      // trim
      const { data } = await sb.from("history").select("id").eq("user_id", u).order("played_at", { ascending: false }).range(500, 100000);
      if (data && data.length) {
        const ids = data.map((r) => r.id);
        await sb.from("history").delete().in("id", ids);
      }
      return;
    }
    const u2 = u;
    q.histAdd.run(u2, track.id, JSON.stringify(track), Date.now());
    q.histTrim.run(u2, u2);
  },
  async list(limit = 50, userId?: string | null): Promise<HistoryEntry[]> {
    const u = uid(userId);
    if (useSb && sb) {
      const { data } = await sb.from("history").select("payload, played_at").eq("user_id", u).order("played_at", { ascending: false }).limit(limit);
      return (data ?? []).map((r) => ({ track: parse(r.payload), playedAt: r.played_at }));
    }
    return q.histList.all(u, limit).map((r) => ({
      track: parse(r.payload as string),
      playedAt: r.played_at as number,
    }));
  },
};

// ---------- settings (local sqlite only) ----------
export const settings = {
  get: (key: string): string | null => {
    const row = q.setGet.get(key);
    return row ? (row.value as string) : null;
  },
  set: (key: string, value: string) => void q.setPut.run(key, value),
  del: (key: string) => void q.setDel.run(key),
};
