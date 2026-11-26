/**
 * Minimal Discord Rich Presence over local IPC (no external dependency).
 *
 * Enabled when DISCORD_RPC_CLIENT_ID is set. The server connects to the local
 * Discord desktop client's IPC socket and updates activity when the web client
 * posts playback state to /api/discord/presence.
 *
 * This is best-effort: if Discord isn't running or IPC is unavailable, updates
 * are silently dropped and reconnect is attempted periodically.
 */

import net from "node:net";
import { existsSync } from "node:fs";
import { join } from "node:path";

type PresenceTrack = {
  title: string;
  artist: string;
  album?: string | null;
  artwork?: string | null;
  duration?: number;
};

type PresenceState = {
  track: PresenceTrack | null;
  position: number;
  duration: number;
  playing: boolean;
};

const CLIENT_ID = (process.env.DISCORD_RPC_CLIENT_ID ?? "").trim();
const ENABLED = CLIENT_ID.length > 0;
const APP_NAME = process.env.DISCORD_RPC_APP_NAME?.trim() || "Dapple Music";

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;
const OP_PING = 3;
const OP_PONG = 4;

let socket: net.Socket | null = null;
let buffer = Buffer.alloc(0);
let ready = false;
let connecting = false;
let lastConnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let queued: PresenceState | null = null;
let lastSentJson = "";
let cleared = true;

function ipcPaths(): string[] {
  const bases: string[] = [];
  if (process.platform === "win32") {
    for (let i = 0; i < 10; i++) bases.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    return bases;
  }
  const dirs = [
    process.env.XDG_RUNTIME_DIR,
    process.env.TMPDIR,
    process.env.TMP,
    process.env.TEMP,
    "/tmp",
  ].filter((v): v is string => !!v && v.length > 0);
  for (const dir of dirs) for (let i = 0; i < 10; i++) bases.push(join(dir, `discord-ipc-${i}`));
  return [...new Set(bases)];
}

function encode(op: number, payload: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(8);
  header.writeUInt32LE(op, 0);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function send(op: number, payload: unknown): void {
  if (!socket || socket.destroyed) return;
  try {
    socket.write(encode(op, payload));
  } catch {
    /* ignore */
  }
}

function scheduleReconnect(delay = 15_000): void {
  if (reconnectTimer || !ENABLED) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connect();
  }, delay);
  reconnectTimer.unref?.();
}

function closeSocket(): void {
  ready = false;
  connecting = false;
  if (socket) {
    try { socket.removeAllListeners(); socket.destroy(); } catch {}
  }
  socket = null;
  buffer = Buffer.alloc(0);
}

function handlePacket(op: number, data: Buffer): void {
  const text = data.toString("utf8");
  let msg: any;
  try { msg = JSON.parse(text); } catch { return; }
  if (op === OP_PING) {
    send(OP_PONG, msg);
    return;
  }
  if (op === OP_CLOSE) {
    closeSocket();
    scheduleReconnect();
    return;
  }
  if (op === OP_FRAME) {
    if (msg?.evt === "READY") {
      ready = true;
      if (queued) {
        const q = queued;
        queued = null;
        applyPresence(q);
      }
    } else if (msg?.evt === "ERROR") {
      // Common when activity payload is invalid; don't spam reconnects.
      console.warn("[discord-rpc]", msg?.data?.message ?? "activity error");
    }
  }
}

function onData(chunk: Buffer): void {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 8) {
    const op = buffer.readUInt32LE(0);
    const len = buffer.readUInt32LE(4);
    if (buffer.length < 8 + len) break;
    const payload = buffer.subarray(8, 8 + len);
    buffer = buffer.subarray(8 + len);
    handlePacket(op, payload);
  }
}

async function tryPath(path: string): Promise<boolean> {
  if (process.platform !== "win32" && !existsSync(path)) return false;
  return await new Promise<boolean>((resolve) => {
    const s = net.createConnection(path);
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      try { s.removeAllListeners(); s.destroy(); } catch {}
      resolve(false);
    };
    s.once("error", fail);
    s.once("close", () => { if (!settled) fail(); });
    s.once("connect", () => {
      if (settled) return;
      settled = true;
      socket = s;
      buffer = Buffer.alloc(0);
      ready = false;
      s.on("data", onData);
      s.on("error", () => { closeSocket(); scheduleReconnect(); });
      s.on("close", () => { closeSocket(); scheduleReconnect(); });
      send(OP_HANDSHAKE, { v: 1, client_id: CLIENT_ID });
      resolve(true);
    });
  });
}

async function connect(): Promise<void> {
  if (!ENABLED || ready || connecting || socket) return;
  const now = Date.now();
  if (now - lastConnectAttempt < 5_000) return;
  lastConnectAttempt = now;
  connecting = true;
  try {
    for (const path of ipcPaths()) {
      if (await tryPath(path)) {
        connecting = false;
        return;
      }
    }
  } finally {
    connecting = false;
  }
  scheduleReconnect();
}

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function activityFor(state: PresenceState): any | null {
  const { track, playing } = state;
  if (!track || !track.title) return null;
  const duration = clampInt(state.duration || track.duration || 0, 0, 24 * 60 * 60);
  const position = clampInt(state.position, 0, duration || 24 * 60 * 60);
  const now = Math.floor(Date.now() / 1000);
  const start = now - position;
  const end = duration > 0 ? start + duration : undefined;

  const largeImageKey = (process.env.DISCORD_RPC_LARGE_IMAGE ?? "").trim() || undefined;
  const smallImageKey = (process.env.DISCORD_RPC_SMALL_IMAGE ?? "").trim() || undefined;
  const buttonUrl = (process.env.DISCORD_RPC_BUTTON_URL ?? "https://music.vishaljadhav.me/").trim();

  const assets: any = {};
  const artwork = typeof track.artwork === "string" ? track.artwork.trim() : "";
  // Prefer configured Discord asset key. If none is set, try the track artwork URL.
  // External URLs work on many modern Discord clients; if your client ignores it,
  // set DISCORD_RPC_LARGE_IMAGE to an uploaded Rich Presence asset key.
  if (largeImageKey) {
    assets.large_image = largeImageKey;
  } else if (/^https?:\/\//i.test(artwork)) {
    assets.large_image = artwork;
  }
  if (assets.large_image) assets.large_text = (track.album || track.title || APP_NAME).slice(0, 128);
  if (smallImageKey) {
    assets.small_image = smallImageKey;
    assets.small_text = playing ? "Playing" : "Paused";
  }

  const activity: any = {
    type: 2, // Listening
    details: track.title.slice(0, 128),
    state: (track.artist || "Unknown artist").slice(0, 128),
    assets: Object.keys(assets).length ? assets : undefined,
    instance: false,
  };

  if (/^https?:\/\//i.test(buttonUrl)) {
    activity.buttons = [{ label: "Listen along", url: buttonUrl.slice(0, 512) }];
  }
  if (playing) {
    activity.timestamps = { start, ...(end ? { end } : {}) };
  }
  return activity;
}

function applyPresence(state: PresenceState): void {
  if (!ENABLED) return;
  if (!ready || !socket) {
    queued = state;
    void connect();
    return;
  }

  if (!state.track || !state.playing && !state.track) {
    clearPresence();
    return;
  }

  // If paused, show paused state without timestamps (Discord has no "paused" type).
  const activity = activityFor(state);
  if (!activity) {
    clearPresence();
    return;
  }
  if (!state.playing) {
    delete activity.timestamps;
    activity.assets = {
      ...(activity.assets ?? {}),
      small_text: "Paused",
    };
    // Keep details/state, but remove time progress.
  }

  const payload = {
    cmd: "SET_ACTIVITY",
    args: { pid: process.pid, activity },
    nonce: cryptoRandom(),
  };
  const json = JSON.stringify(payload.args.activity);
  if (json === lastSentJson) return;
  lastSentJson = json;
  cleared = false;
  send(OP_FRAME, payload);
}

function cryptoRandom(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function discordRpcEnabled(): boolean {
  return ENABLED;
}

export function discordRpcStatus() {
  return {
    enabled: ENABLED,
    connected: ready,
    clientIdConfigured: !!CLIENT_ID,
  };
}

export function updateDiscordPresence(state: PresenceState): void {
  if (!ENABLED) return;
  queued = state;
  if (!ready) {
    void connect();
    return;
  }
  applyPresence(state);
}

export function clearPresence(): void {
  if (!ENABLED) return;
  queued = null;
  if (!ready || !socket) return;
  if (cleared) return;
  cleared = true;
  lastSentJson = "";
  send(OP_FRAME, {
    cmd: "SET_ACTIVITY",
    args: { pid: process.pid },
    nonce: cryptoRandom(),
  });
}

export async function initDiscordRpc(): Promise<void> {
  if (!ENABLED) return;
  await connect();
}
