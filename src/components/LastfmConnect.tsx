import { useEffect, useRef, useState } from "react";
import { Show, useAuth, useClerk } from "capacitor-clerk";
import { ExternalLink, Loader2, Music2, Unlink, X } from "lucide-react";
import { api } from "../lib/api";

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 5 * 60_000;

export default function LastfmConnect() {
  const { isSignedIn } = useAuth();
  const { openSignIn } = useClerk();
  const [session, setSession] = useState<{ configured: boolean; username: string | null } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = async () => {
    try {
      const s = await api.lastfmSession();
      setSession(s);
    } catch {
      setSession({ configured: false, username: null });
    }
  };
  // Re-check session whenever the user signs in/out.
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn]);

  useEffect(() => {
    refresh();
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopPolling = () => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
    setWaiting(false);
  };

  const startPolling = (t: string) => {
    if (pollTimer.current) clearInterval(pollTimer.current);
    setWaiting(true);
    setError(null);
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    pollTimer.current = setInterval(async () => {
      if (Date.now() > deadline) {
        stopPolling();
        setError("Timed out waiting for approval. Click Connect Last.fm again to retry.");
        return;
      }
      try {
        const res = await api.lastfmAuthSession(t);
        stopPolling();
        setToken(null);
        setAuthUrl(null);
        setSession({ configured: true, username: res.username });
      } catch {
        // 400 until the user approves on Last.fm — keep waiting.
      }
    }, POLL_INTERVAL_MS);
  };

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.lastfmAuthToken();
      setToken(res.token);
      setAuthUrl(res.authUrl);
      window.open(res.authUrl, "_blank", "noopener,noreferrer");
      startPolling(res.token);
    } catch {
      setError("Could not get auth token. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const cancelWaiting = () => {
    stopPolling();
    setToken(null);
    setAuthUrl(null);
  };

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.lastfmLogout();
      setSession({ configured: false, username: null });
    } catch {
      setError("Could not disconnect. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <div className="flex items-center gap-2 text-[11.5px] text-mute">
        <Loader2 size={12} className="animate-spin" /> Loading…
      </div>
    );
  }

  if (session.configured) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[#d51007]/15 text-[#d51007]">
              <Music2 size={13} />
            </span>
            <div>
              <p className="text-[12px] font-medium text-white">Connected to Last.fm</p>
              <p className="text-[10.5px] text-mute">{session.username}</p>
            </div>
          </div>
          <button
            onClick={disconnect}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-white/60 hover:text-white disabled:opacity-50"
          >
            {busy ? <Loader2 size={11} className="animate-spin" /> : <Unlink size={11} />}
            Disconnect
          </button>
        </div>
        {error && <p className="text-[11px] text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!isSignedIn && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
          <div>
            <p className="text-[12px] font-medium">Sign in to connect Last.fm</p>
            <p className="text-[10.5px] text-mute">Keep your scrobbling personal to your account.</p>
          </div>
          <button
            onClick={() => void openSignIn()}
            className="rounded-full bg-white px-4 py-1.5 text-[12px] font-semibold text-ink transition hover:bg-white/90 active:scale-95"
          >
            Log in
          </button>
        </div>
      )}

      {isSignedIn && waiting ? (
        <>
          <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <Loader2 size={16} className="animate-spin text-accent" />
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-white">Waiting for Last.fm…</p>
              <p className="text-[10.5px] leading-relaxed text-mute">
                Approve Dapple Music on the Last.fm tab — this page connects automatically.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={authUrl ?? "#"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-white/70 hover:text-white"
            >
              <ExternalLink size={11} /> Re-open auth page
            </a>
            <button
              onClick={cancelWaiting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-white/60 hover:text-white"
            >
              <X size={11} /> Cancel
            </button>
          </div>
        </>
      ) : (
        isSignedIn && (
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium">Last.fm scrobbling</p>
              <p className="text-[10.5px] text-mute">Scrobble your plays to your Last.fm profile.</p>
            </div>
            <button
              onClick={connect}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[11.5px] font-semibold text-ink transition hover:bg-white/90 disabled:opacity-50"
            >
              {busy ? <Loader2 size={11} className="animate-spin" /> : <Music2 size={11} />}
              Connect Last.fm
            </button>
          </div>
        )
      )}
      {error && <p className="text-[11px] text-red-300">{error}</p>}
    </div>
  );
}
