/**
 * Auth headers for API calls.
 *
 * Layout installs a Clerk token getter once the app boots; every request then
 * carries `Authorization: Bearer <session-jwt>`, which the server verifies
 * against Clerk's public JWKS.
 *
 * Signed-out browsers also send a stable per-browser id. Playlists created
 * while signed out stay owned by that browser, so a random visitor cannot
 * modify them.
 */
let getTokenFn: (() => Promise<string | null>) | null = null;

const ANON_ID_KEY = "dapple.anonId";
const ANON_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function anonymousId(): string | null {
  try {
    const saved = localStorage.getItem(ANON_ID_KEY);
    if (saved && ANON_ID_RE.test(saved)) return saved;
    if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") return null;
    const id = crypto.randomUUID();
    localStorage.setItem(ANON_ID_KEY, id);
    return id;
  } catch {
    return null;
  }
}

export function setTokenGetter(fn: (() => Promise<string | null>) | null) {
  getTokenFn = fn;
}

export async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const anon = anonymousId();
  if (anon) headers["x-dapple-anon"] = anon;

  if (!getTokenFn) return headers;
  try {
    const token = await getTokenFn();
    if (token) headers.authorization = `Bearer ${token}`;
  } catch {
    /* fall through with the anonymous id */
  }
  return headers;
}
