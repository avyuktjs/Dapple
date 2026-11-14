/**
 * Discogs metadata plugin — OAuth 1.0a + personal access token.
 *
 * Discogs provides artist details, release/album metadata, track listings,
 * credits and cover art. Uses OAuth 1.0a for user-specific data, or a
 * personal access token for public metadata (simpler).
 *
 * Auth flow (OAuth 1.0a):
 *   1. GET /api/discogs/auth/request → returns { authUrl }
 *   2. User opens authUrl, approves
 *   3. GET /api/discogs/auth/callback?oauth_token=...&oauth_verifier=... → exchanges for access token
 *
 * Or use a personal access token (simpler):
 *   POST /api/discogs/token { token: "..." } → stores it
 */
import crypto from "node:crypto";
import { settings } from "./db.ts";

const CONSUMER_KEY = process.env.DISCOGS_CONSUMER_KEY ?? "IbgTfSMuzlzMRZXSfvnH";
const CONSUMER_SECRET = process.env.DISCOGS_CONSUMER_SECRET ?? "DHaqGxrOpQsiTaomEWAMINjmrJOvtZui";
const BASE = "https://api.discogs.com";

const TOKEN_SETTING = "discogs.accessToken";
const TOKEN_SECRET_SETTING = "discogs.accessTokenSecret";
const USERNAME_SETTING = "discogs.username";

/** OAuth 1.0a signature. */
function oauthSign(method: string, url: string, params: Record<string, string>, tokenSecret = ""): string {
  const sortedKeys = Object.keys(params).sort();
  const paramString = sortedKeys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`).join("&");
  const baseString = `${method.toUpperCase()}&${encodeURIComponent(url)}&${encodeURIComponent(paramString)}`;
  const signingKey = `${encodeURIComponent(CONSUMER_SECRET)}&${encodeURIComponent(tokenSecret)}`;
  return crypto.createHmac("sha1", signingKey).update(baseString).digest("base64");
}

/** Build OAuth header. */
function oauthHeader(method: string, url: string, params: Record<string, string>, tokenSecret = ""): string {
  const sig = oauthSign(method, url, params, tokenSecret);
  const allParams = { ...params, oauth_signature: sig };
  const header = Object.entries(allParams)
    .map(([k, v]) => `${encodeURIComponent(k)}="${encodeURIComponent(v)}"`)
    .join(", ");
  return `OAuth ${header}`;
}

/** Make an authenticated Discogs API request. */
async function apiRequest(path: string, method = "GET", token?: string, tokenSecret?: string, personalToken?: string): Promise<any> {
  const url = `${BASE}${path}`;
  const headers: Record<string, string> = {
    "user-agent": "Dapple/0.1",
    Accept: "application/json",
  };

  if (personalToken) {
    headers.Authorization = `Discogs token=${personalToken}`;
  } else if (token && tokenSecret) {
    const oauthParams: Record<string, string> = {
      oauth_consumer_key: CONSUMER_KEY,
      oauth_token: token,
      oauth_signature_method: "HMAC-SHA1",
      oauth_timestamp: String(Math.floor(Date.now() / 1000)),
      oauth_nonce: crypto.randomBytes(16).toString("hex"),
      oauth_version: "1.0",
    };
    headers.Authorization = oauthHeader(method, url, oauthParams, tokenSecret);
  } else {
    // Use consumer key only for public endpoints
    headers.Authorization = `Discogs key=${CONSUMER_KEY}, secret=${CONSUMER_SECRET}`;
  }

  const res = await fetch(url, { method, headers, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`discogs ${path}: ${res.status}`);
  return res.json();
}

/** Step 1: Get request token. */
export async function getRequestToken(callbackUrl: string): Promise<{ token: string; tokenSecret: string; authUrl: string }> {
  const url = `${BASE}/oauth/request_token`;
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: CONSUMER_KEY,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_version: "1.0",
    oauth_callback: callbackUrl,
  };
  const auth = oauthHeader("GET", url, oauthParams, "");
  const res = await fetch(`${url}?oauth_callback=${encodeURIComponent(callbackUrl)}`, {
    method: "GET",
    headers: { Authorization: auth, "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`discogs request_token: ${res.status}`);
  const text = await res.text();
  const params = new URLSearchParams(text);
  const token = params.get("oauth_token");
  const tokenSecret = params.get("oauth_token_secret");
  if (!token || !tokenSecret) throw new Error("no_request_token");
  const authUrl = `https://www.discogs.com/oauth/authorize?oauth_token=${encodeURIComponent(token)}`;
  return { token, tokenSecret, authUrl };
}

/** Step 2: Exchange request token for access token. */
export async function getAccessToken(requestToken: string, requestTokenSecret: string, verifier: string): Promise<{ accessToken: string; accessTokenSecret: string; username: string }> {
  const url = `${BASE}/oauth/access_token`;
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: CONSUMER_KEY,
    oauth_token: requestToken,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_version: "1.0",
    oauth_verifier: verifier,
  };
  const auth = oauthHeader("GET", url, oauthParams, requestTokenSecret);
  const res = await fetch(`${url}?oauth_token=${encodeURIComponent(requestToken)}&oauth_verifier=${encodeURIComponent(verifier)}`, {
    method: "GET",
    headers: { Authorization: auth, "user-agent": "Dapple/0.1" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`discogs access_token: ${res.status}`);
  const text = await res.text();
  const params = new URLSearchParams(text);
  const accessToken = params.get("oauth_token");
  const accessTokenSecret = params.get("oauth_token_secret");
  if (!accessToken || !accessTokenSecret) throw new Error("no_access_token");

  // Get username
  let username = "";
  try {
    const identity = await apiRequest("/oauth/identity", "GET", accessToken, accessTokenSecret);
    username = identity?.username ?? "";
  } catch {
    /* ignore */
  }

  settings.set(TOKEN_SETTING, accessToken);
  settings.set(TOKEN_SECRET_SETTING, accessTokenSecret);
  settings.set(USERNAME_SETTING, username);
  return { accessToken, accessTokenSecret, username };
}

/** Get stored access token. */
export function getStoredToken(): { token: string | null; secret: string | null; username: string | null } {
  return {
    token: settings.get(TOKEN_SETTING),
    secret: settings.get(TOKEN_SECRET_SETTING),
    username: settings.get(USERNAME_SETTING),
  };
}

/** Clear stored token. */
export function clearToken(): void {
  settings.del(TOKEN_SETTING);
  settings.del(TOKEN_SECRET_SETTING);
  settings.del(USERNAME_SETTING);
}

/** Check if authenticated. */
export function isAuthenticated(): boolean {
  const { token, secret } = getStoredToken();
  return !!(token && secret);
}

/** Helper to get auth params for API calls. */
async function getAuth(): Promise<{ token?: string; secret?: string; personalToken?: string }> {
  // Try plugin config first
  try {
    const { pluginConfig } = await import("./plugins.ts");
    const cfg = pluginConfig("discogs");
    if (cfg.personalToken) return { personalToken: cfg.personalToken };
  } catch {
    /* plugins module not available */
  }
  // Fall back to settings table
  const personalToken = settings.get("discogs.personalToken") ?? undefined;
  if (personalToken) return { personalToken };
  const { token, secret } = getStoredToken();
  return { token: token ?? undefined, secret: secret ?? undefined };
}

/** Search artists. */
export async function searchArtist(query: string): Promise<any[]> {
  const auth = await getAuth();
  const data = await apiRequest(`/database/search?q=${encodeURIComponent(query)}&type=artist&per_page=10`, "GET", auth.token, auth.secret, auth.personalToken);
  return data?.results ?? [];
}

/** Search releases/albums. */
export async function searchRelease(query: string): Promise<any[]> {
  const auth = await getAuth();
  const data = await apiRequest(`/database/search?q=${encodeURIComponent(query)}&type=release&per_page=10`, "GET", auth.token, auth.secret, auth.personalToken);
  return data?.results ?? [];
}

/** Get artist details. */
export async function getArtist(id: string): Promise<any> {
  const auth = await getAuth();
  return apiRequest(`/artists/${encodeURIComponent(id)}`, "GET", auth.token, auth.secret, auth.personalToken);
}

/** Get release details. */
export async function getRelease(id: string): Promise<any> {
  const auth = await getAuth();
  return apiRequest(`/releases/${encodeURIComponent(id)}`, "GET", auth.token, auth.secret, auth.personalToken);
}

/** Search masters (album versions). */
export async function searchMaster(query: string): Promise<any[]> {
  const auth = await getAuth();
  const data = await apiRequest(`/database/search?q=${encodeURIComponent(query)}&type=master&per_page=10`, "GET", auth.token, auth.secret, auth.personalToken);
  return data?.results ?? [];
}