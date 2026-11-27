import { useEffect, useState } from "react";
import { RefreshCw, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { APP_VERSION } from "../lib/changelog";

/**
 * Update prompt shown on the home screen when a newer Dapple Music version
 * is live. The APK loads the live site, so an "update" here means: the server
 * is running a newer version than the bundle you have — reload to pick it up.
 */
export function UpdatePrompt() {
  const [checking, setChecking] = useState(true);
  const [available, setAvailable] = useState(false);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.version();
        const latest = (res.version ?? "").trim();
        if (cancelled) return;
        if (!latest) return;
        setVersion(latest);
        setAvailable(latest !== APP_VERSION);
      } catch {
        if (!cancelled) setAvailable(false);
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (checking) return null;
  if (!available || !version) return null;

  return (
    <div className="update-prompt mb-4 rounded-2xl border border-accent/30 bg-accent/10 p-3.5 md:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-white">Dapple Music v{version} is available</p>
          <p className="mt-0.5 text-[11px] text-white/70">You're on v{APP_VERSION}. Reload for the latest.</p>
        </div>
        <button
          onClick={() => {
            // Bypass the service worker cache so the reload fetches the fresh
            // bundle (the SW can serve stale app-shell assets after an update).
            if ("serviceWorker" in navigator) {
              void navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))).catch(() => {});
            }
            window.location.reload();
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-ink transition hover:bg-accent-2"
        >
          <RefreshCw size={12} /> Reload to latest
        </button>
      </div>
    </div>
  );
}

export default UpdatePrompt;
