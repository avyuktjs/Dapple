import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, resolve } from "node:path";
import { parseFile } from "music-metadata";
import type { Track } from "../shared/types.ts";

const AUDIO_EXT = new Set([".mp3", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".aiff", ".wma"]);

export const MUSIC_DIR = resolve(process.env.DAPPLE_MUSIC_DIR ?? process.env.SONORA_MUSIC_DIR ?? join(homedir(), "Music"));

interface LocalEntry {
  id: string;
  path: string;
  track: Track;
  cover?: { data: Uint8Array; mime: string };
}

const cache = new Map<string, LocalEntry>();
let scannedAt = 0;
const TTL = 5 * 60_000;

function walk(dir: string, out: string[], depth = 0): void {
  if (depth > 6) return;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name.startsWith(".")) continue;
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(full, out, depth + 1);
    else if (st.isFile() && AUDIO_EXT.has(extname(name).toLowerCase())) out.push(full);
  }
}

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

/** Normalise a language tag from file metadata into the app's language ids. */
const localTagLanguage = (common: {
  language?: string | string[];
  genre?: string | string[];
}): string | undefined => {
  const raw = [
    ...(Array.isArray(common.language) ? common.language : common.language ? [common.language] : []),
    ...(Array.isArray(common.genre) ? common.genre : common.genre ? [common.genre] : []),
  ]
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ");
  const map: Record<string, string> = {
    hindi: "hindi", filmi: "hindi", bollywood: "hindi",
    punjabi: "punjabi", bhangra: "punjabi", pa: "punjabi",
    english: "english", en: "english", "hip hop": "english", rap: "english",
    rnb: "english", electronica: "english", dance: "english", house: "english",
    pop: "english", rock: "english", indie: "english", folk: "english",
    telugu: "telugu", te: "telugu",
    tamil: "tamil", ta: "tamil",
    kannada: "kannada", ka: "kannada",
    malayalam: "malayalam", ml: "malayalam",
    bengali: "bengali", bn: "bengali",
    marathi: "marathi", mr: "marathi",
    gujarati: "gujarati", gu: "gujarati",
    urdu: "urdu",
  };
  for (const token of raw.split(/\s+/)) {
    if (map[token]) return map[token];
  }
  if (raw.includes("hindi") || raw.includes("bollywood")) return "hindi";
  return undefined;
};

export async function scan(force = false): Promise<LocalEntry[]> {
  if (!force && cache.size > 0 && Date.now() - scannedAt < TTL) return [...cache.values()];
  const files: string[] = [];
  walk(MUSIC_DIR, files);
  const next = new Map<string, LocalEntry>();
  for (const file of files) {
    try {
      const meta = await parseFile(file, { duration: true, skipCovers: false });
      const id = hash(file);
      const folderName = file.slice(MUSIC_DIR.length + 1).split("/")[0];
      const pic = meta.common.picture?.[0];
      const track: Track = {
        id: `local:${id}`,
        source: "local",
        sourceId: id,
        title: meta.common.title ?? file.split("/").pop() ?? "Untitled",
        artist: meta.common.artist ?? meta.common.albumartist ?? "Unknown artist",
        album: meta.common.album ?? (folderName !== file ? folderName : undefined),
        artwork: pic ? `/api/local/cover/${id}` : undefined,
        duration: Math.round(meta.format.duration ?? 0),
        playable: true,
        language: localTagLanguage(meta.common),
      };
      next.set(id, {
        id,
        path: file,
        track,
        cover: pic ? { data: pic.data, mime: pic.format.split(";")[0] ?? "image/jpeg" } : undefined,
      });
    } catch {
      // unreadable file: skip rather than fail the whole scan
    }
  }
  cache.clear();
  for (const [k, v] of next) cache.set(k, v);
  scannedAt = Date.now();
  return [...cache.values()];
}

export const localLibrary = {
  dir: MUSIC_DIR,
  tracks: async (): Promise<Track[]> =>
    (await scan())
      .map((e) => e.track)
      .sort((a, b) => (a.artist + a.title).localeCompare(b.artist + b.title)),
  get: async (id: string): Promise<LocalEntry | undefined> => {
    await scan();
    return cache.get(id);
  },
  rescan: async () => {
    const entries = await scan(true);
    return entries.length;
  },
};
