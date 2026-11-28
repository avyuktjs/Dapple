/**
 * Clerk session-token verification for the API.
 *
 * The frontend attaches `Authorization: Bearer <session-jwt>` to API calls.
 * Tokens are verified against Clerk's public JWKS for this instance — no
 * secret key needed on the VPS. Anonymous requests resolve to `null`.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";

/** The publishable key encodes `<frontend-api>$`, so the API can follow the
    same Clerk instance as the client without extra deployment config. */
function frontendApiFromPublishableKey(key: string | undefined): string | null {
  const match = key?.match(/^pk_(?:live|test)_(.+)$/);
  if (!match) return null;
  try {
    const host = Buffer.from(match[1], "base64").toString("utf8").replace(/\$$/, "").trim();
    return host || null;
  } catch {
    return null;
  }
}

const FRONTEND_API =
  process.env.CLERK_FRONTEND_API ??
  frontendApiFromPublishableKey(process.env.VITE_CLERK_PUBLISHABLE_KEY) ??
  "eminent-egret-2219.clerk.accounts.dev";

const jwks = createRemoteJWKSet(new URL(`https://${FRONTEND_API}/.well-known/jwks.json`), {
  timeoutDuration: 5_000,
});

/** Returns the Clerk user id for this request, or null when anonymous/invalid. */
export async function getClerkUserId(req: { headers: { authorization?: unknown } }): Promise<string | null> {
  const h = req.headers["authorization"];
  const token = typeof h === "string" && h.startsWith("Bearer ") ? h.slice("Bearer ".length).trim() : null;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: `https://${FRONTEND_API}` });
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

const ANON_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface Actor {
  /** Clerk user id when signed in. */
  userId: string | null;
  /** Storage key: Clerk id, `anon:<uuid>`, or legacy `anon`. */
  uid: string;
  /** False when the request carries neither a session nor a browser id. */
  canMutate: boolean;
}

/**
 * Resolve who is making this request. Signed-in users use their Clerk id;
 * signed-out browsers use a stable per-browser id so their playlists stay
 * theirs. The legacy shared `anon` bucket is read-only.
 */
export async function getActor(
  req: { headers: { authorization?: unknown; "x-dapple-anon"?: unknown } },
): Promise<Actor> {
  const userId = await getClerkUserId(req);
  if (userId) return { userId, uid: userId, canMutate: true };
  const header = req.headers["x-dapple-anon"];
  const anonId = typeof header === "string" && ANON_ID.test(header) ? header : null;
  if (anonId) return { userId: null, uid: `anon:${anonId}`, canMutate: true };
  return { userId: null, uid: "anon", canMutate: false };
}
