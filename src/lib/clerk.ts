/**
 * Clerk availability for the current origin.
 *
 * Production publishable keys are locked to their configured domain, so they
 * can never initialize on localhost/127.0.0.1. Treat those builds as anonymous
 * instead of rendering a sign-in gate that cannot work.
 */
const KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

const isLocalHost =
  typeof window !== "undefined" &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

export const CLERK_ENABLED = !!KEY && !(isLocalHost && KEY.startsWith("pk_live_"));

export const clerkFailed = () =>
  typeof window !== "undefined" && !!(window as any).__CLERK_FAILED__;

export const clerkActive = () => CLERK_ENABLED && !clerkFailed();
