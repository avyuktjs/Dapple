/**
 * Clerk session-token verification for the API.
 *
 * The frontend attaches `Authorization: Bearer <session-jwt>` to API calls.
 * Tokens are verified against Clerk's public JWKS for this instance — no
 * secret key needed on the VPS. Anonymous requests resolve to `null`.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";

const FRONTEND_API = process.env.CLERK_FRONTEND_API ?? "eminent-egret-2219.clerk.accounts.dev";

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
