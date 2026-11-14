/**
 * YouTube streaming plugin.
 *
 * Search and URL resolution run through yt-dlp, which is the only reliable way
 * to turn a YouTube video id into a playable audio URL. The binary stays on the
 * server; the browser only ever sees Dapple's `/api/stream/youtube:<id>` path.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Track } from "../shared/types.ts";
import { pluginConfig } from "./plugins.ts";

const run = promisify(execFile);

interface YtEntry {
  id?: string;
  title?: string;
  duration?: number | null;
  uploader?: string;
  channel?: string;
  webpage_url?: string;
  thumbnails?: { url?: string }[];
}

const args = (): string[] => {
  const cfg = pluginConfig("youtube");
  const out = [
    "--ignore-config",
    "--no-warnings",
    "--js-runtimes",
    "node",
    "--extractor-args",
    "youtube:player_client=default,-tv_samsung",
  ];
  if (cfg.cookies) out.push("--cookies", cfg.cookies);
  return out;
};

const binary = (): string => (pluginConfig("youtube").binary || "yt-dlp").trim() || "yt-dlp";

async function ytdlp(extra: string[], timeout: number): Promise<string> {
  const env = { ...process.env };
  // Ensure node is on PATH for yt-dlp's JS runtime
  if (!env.PATH?.includes("/root/.nvm/versions/node")) {
    env.PATH = `/root/.nvm/versions/node/v24.19.0/bin:${env.PATH ?? ""}`;
  }
  const { stdout } = await run(binary(), [...args(), ...extra], {
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    env,
  });
  return stdout;
}

/** Only quote-safe YouTube ids ever reach the child process or a URL. */
const isVideoId = (id: string): boolean => /^[A-Za-z0-9_-]{6,20}$/.test(id);

export const youtube = {
  search: async (query: string): Promise<Track[]> => {
    const q = query.trim().slice(0, 200);
    if (!q) return [];
    const raw = await ytdlp(
      ["--dump-single-json", "--flat-playlist", `ytsearch10:${q}`],
      15_000,
    );
    const body = JSON.parse(raw) as { entries?: YtEntry[] };
    return (body.entries ?? [])
      .filter((e): e is YtEntry & { id: string } => !!e.id && isVideoId(e.id))
      .map((e) => ({
        id: `youtube:${e.id}`,
        source: "youtube" as const,
        sourceId: e.id,
        title: (e.title ?? "YouTube video").trim(),
        artist: (e.uploader ?? e.channel ?? "YouTube").trim(),
        artwork: e.thumbnails?.at(-1)?.url ?? `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
        duration: Math.max(0, Math.round(e.duration ?? 0)),
        playable: true,
      }));
  },

  streamUrl: async (id: string): Promise<string> => {
    if (!isVideoId(id)) throw new Error("bad_video_id");
    const raw = await ytdlp(
      ["-f", "bestaudio/best", "-g", "--no-playlist", `https://www.youtube.com/watch?v=${id}`],
      25_000,
    );
    const url = raw
      .split("\n")
      .map((line) => line.trim())
      .find((line) => /^https?:\/\//.test(line));
    if (!url) throw new Error("no_stream");
    return url;
  },
};
