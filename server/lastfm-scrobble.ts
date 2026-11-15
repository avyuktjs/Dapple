/**
 * Last.fm scrobbling — token auth + session key + scrobble + now-playing.
 *
 * Auth flow:
 *   1. GET /api/lastfm/auth/token → returns { token, authUrl }
 *   2. User opens authUrl, approves
 *   3. GET /api/lastfm/auth/session?token=... → exchanges for session key, stores it
 *   4. POST /api/lastfm/scrobble { track } → scrobbles using stored session key
 *   5. POST /api/lastfm/nowplaying { track } → updates now-playing
 *
 * The API key and shared secret can come from env (LASTFM_API_KEY, LASTFM_SHARED_SECRET)
 * or be hardcoded for this deployment.
 */
import crypto from "node:crypto";
import { settings } from "./db.ts";

const API_KEY = process.env.LASTFM_API_KEY ?? "4ef59f4cef99669131ccf2515ba07451";
const SHARED_SECRET = process.env.LASTFM_SHARED_SECRET ?? "56d6cb3c6b678075fd25771c8b6962b7";
const BASE = "https://ws.audioscrobbler.com/2.0/";

const SESSION_KEY_SETTING = (u: string) => `lastfm.sessionKey.${u}`;
const SESSION_USER_SETTING = (u: string) => `lastfm.username.${u}`;

/** MD5 signature for Last.fm API calls. */
function sign(params: Record<string, string>): string {
  const keys = Object.keys(params).sort();
  let str = "";
  for (const k of keys) str += k + params[k];
  str += SHARED_SECRET;
  return crypto.createHash("md5").update(str).digest("hex");
}

async function apiCall(method: string, params: Record<string, string>, signed = false): Promise<any> {
  const allParams: Record<string, string> = { ...params, method, api_key: API_KEY, format: "json" };
  if (signed) {
    // Signature is computed from ALL params except api_sig, sorted by key, + shared secret
    const sigParams = { ...params, method, api_key: API_KEY };
    allParams.api_sig = sign(sigParams);
  }
  const body = new URLSearchParams(allParams);
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Dapple/0.1" },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`lastfm ${method}: ${res.status}`);
  return res.json();
}

/** Step 1: Get an auth token. */
export async function getToken(): Promise<{ token: string; authUrl: string }> {
  const data = await apiCall("auth.getToken", {});
  const token = data?.token;
  if (!token) throw new Error("no_token");
  const authUrl = `https://www.last.fm/api/auth/?api_key=${API_KEY}&token=${encodeURIComponent(token)}`;
  return { token, authUrl };
}

/** Step 2: Exchange token for session key. The session is stored per Clerk user. */
export async function getSession(userId: string, token: string): Promise<{ sessionKey: string; username: string }> {
  const data = await apiCall("auth.getSession", { token }, true);
  const session = data?.session;
  if (!session?.key) throw new Error("no_session");
  const sessionKey = session.key;
  const username = session.name ?? "";
  settings.set(SESSION_KEY_SETTING(userId), sessionKey);
  settings.set(SESSION_USER_SETTING(userId), username);
  return { sessionKey, username };
}

/** Get stored session key and username for a Clerk user. */
export function getStoredSession(userId: string | null | undefined): {
  sessionKey: string | null;
  username: string | null;
} {
  if (!userId) return { sessionKey: null, username: null };
  return {
    sessionKey: settings.get(SESSION_KEY_SETTING(userId)),
    username: settings.get(SESSION_USER_SETTING(userId)),
  };
}

/** Clear stored session for a Clerk user (logout). */
export function clearSession(userId: string | null | undefined): void {
  if (!userId) return;
  settings.del(SESSION_KEY_SETTING(userId));
  settings.del(SESSION_USER_SETTING(userId));
}

/** Update now-playing. */
export async function updateNowPlaying(
  userId: string | null | undefined,
  track: { artist: string; title: string; album?: string; duration?: number },
): Promise<boolean> {
  const { sessionKey } = getStoredSession(userId);
  if (!sessionKey) return false;
  try {
    await apiCall("track.updateNowPlaying", {
      artist: track.artist,
      track: track.title,
      album: track.album ?? "",
      duration: String(track.duration ?? 0),
      sk: sessionKey,
    }, true);
    return true;
  } catch {
    return false;
  }
}

/** Scrobble a track. */
export async function scrobble(
  userId: string | null | undefined,
  track: { artist: string; title: string; album?: string; duration?: number; timestamp?: number },
): Promise<boolean> {
  const { sessionKey } = getStoredSession(userId);
  if (!sessionKey) return false;
  try {
    const ts = track.timestamp ?? Math.floor(Date.now() / 1000);
    await apiCall("track.scrobble", {
      artist: track.artist,
      track: track.title,
      album: track.album ?? "",
      timestamp: String(ts),
      duration: String(track.duration ?? 0),
      sk: sessionKey,
    }, true);
    return true;
  } catch {
    return false;
  }
}

/** Check if scrobbling is configured. */
export function isConfigured(userId: string | null | undefined): boolean {
  return !!getStoredSession(userId).sessionKey;
}