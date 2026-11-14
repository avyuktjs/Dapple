import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Music2, Unlink } from "lucide-react";
import { api } from "../lib/api";

export default function LastfmConnect() {
  const [session, setSession] = useState<{ configured: boolean; username: string | null } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const s = await api.lastfmSession();
      setSession(s);
    } catch {
      setSession({ configured: false, username: null });
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.lastfmAuthToken();
      setToken(res.token);
      setAuthUrl(res.authUrl);
      window.open(res.authUrl, "_blank", "noopener,noreferrer");
    } catch {
      setError("Could not get auth token. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.lastfmAuthSession(token);
      setSession({ configured: true, username: res.username });
      setToken(null);
      setAuthUrl(null);
    } catch {
      setError("Authorization failed. Make sure you approved on Last.fm, then try again.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await api.lastfmLogout();
      setSession({ configured: false, username: null });
    } catch {
      setError("Could not disconnect.");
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
    );
  }

  return (
    <div className="space-y-3">
      {token ? (
        <>
          <p className="text-[11.5px] leading-relaxed text-mute">
            A new tab opened for Last.fm authorization. After you approve, click{" "}
            <span className="font-medium text-white">"I approved"</span> below.
          </p>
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
              onClick={verify}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-[11.5px] font-semibold text-ink transition hover:bg-white/90 disabled:opacity-50"
            >
              {busy ? <Loader2 size={11} className="animate-spin" /> : <Music2 size={11} />}
              I approved — connect
            </button>
          </div>
        </>
      ) : (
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
      )}
      {error && <p className="text-[11px] text-red-300">{error}</p>}
    </div>
  );
}