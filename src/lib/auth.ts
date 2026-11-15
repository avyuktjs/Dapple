/**
 * Clerk session-token getter for API calls.
 *
 * Layout installs a getter (backed by useAuth) once the app boots. Every API
 * request then carries `Authorization: Bearer <session-jwt>`, and the server
 * verifies it against Clerk's public JWKS — the site never stores or
 * transmits Last.fm session keys from anonymous visitors.
 */
let getTokenFn: (() => Promise<string | null>) | null = null;

export function setTokenGetter(fn: (() => Promise<string | null>) | null) {
  getTokenFn = fn;
}

export async function authHeaders(): Promise<Record<string, string>> {
  if (!getTokenFn) return {};
  try {
    const token = await getTokenFn();
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
