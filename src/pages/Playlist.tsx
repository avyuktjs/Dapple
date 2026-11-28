import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Play, Shuffle, ArrowLeft, Trash2, X, Share2, Copy, Check, MoreHorizontal, Pencil } from "lucide-react";
import type { Playlist, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Artwork, Empty, TrackOptionsMenuButton, TrackRow } from "../components/ui";
import { fmtTime, fmtLong } from "../lib/format";

export default function PlaylistPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const playlists = usePlayer((s) => s.playlists);
  const loadLibrary = usePlayer((s) => s.loadLibrary);
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);
  const deletePlaylist = usePlayer((s) => s.deletePlaylist);
  const renamePlaylist = usePlayer((s) => s.renamePlaylist);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const shuffle = usePlayer((s) => s.shuffle);
  const currentId = usePlayer((s) => s.current?.id);

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [newName, setNewName] = useState("");
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [dontAsk, setDontAsk] = useState(false);

  const storePlaylist = playlists.find((p) => p.id === id);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    api
      .playlist(id)
      .then((pl) => {
        if (!cancelled) {
          setPlaylist(pl);
          setNewName(pl.name);
        }
      })
      .catch(() => {
        if (!cancelled) {
          // fall back to cached store copy (offline / owned)
          if (storePlaylist) setPlaylist(storePlaylist);
          else setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, storePlaylist]);

  // keep in sync with store when it changes (e.g. after add/remove)
  useEffect(() => {
    if (storePlaylist) {
      setPlaylist(storePlaylist);
      setNewName(storePlaylist.name);
    }
  }, [storePlaylist]);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-3xl flex-col items-center justify-center gap-4 text-center">
        <div className="relative grid h-14 w-14 place-items-center">
          <span className="absolute inset-0 rounded-full border border-white/10" />
          <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-white/70 border-r-white/20" style={{ animationDuration: "900ms" }} />
          <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
        </div>
        <div>
          <p className="text-[14px] font-medium text-white/85">Loading</p>
          <p className="mt-1 text-[12px] text-mute">Getting this playlist ready</p>
        </div>
      </div>
    );
  }

  if (error || !playlist) {
    return <Empty title="Playlist not found" hint="It may have been deleted, or the link is invalid." />;
  }

  const total = playlist.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const isOwner = playlist.editable === true;

  const shareUrl = `${window.location.origin}/playlist/${playlist.id}`;

  const copyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = shareUrl;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); setCopied(true); setTimeout(() => setCopied(false), 1800); } finally { ta.remove(); }
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: playlist.name, text: `Listen to ${playlist.name} on Dapple Music`, url: shareUrl });
        return;
      } catch {
        /* fall through to copy */
      }
    }
    void copyShare();
  };

  const doRemove = async (trackId: string) => {
    setBusy(true);
    try {
      await api.removeFromPlaylist(playlist.id, trackId);
      await loadLibrary();
      const fresh = await api.playlist(playlist.id).catch(() => null);
      if (fresh) setPlaylist(fresh);
    } finally {
      setBusy(false);
    }
  };

  const askRemove = (trackId: string) => {
    if (localStorage.getItem("dapple.skipRemoveConfirm") === "1") {
      void doRemove(trackId);
      return;
    }
    setPendingRemove(trackId);
    setDontAsk(false);
  };

  const confirmRemove = () => {
    if (!pendingRemove) return;
    if (dontAsk) localStorage.setItem("dapple.skipRemoveConfirm", "1");
    const trackId = pendingRemove;
    setPendingRemove(null);
    void doRemove(trackId);
  };

  const saveRename = async () => {
    const name = newName.trim();
    if (!name) return;
    const updated = await renamePlaylist(playlist.id, name);
    if (updated) setPlaylist(updated);
    setEditing(false);
  };

  return (
    <div className="space-y-8">
      {/* hero */}
      <header className="relative rounded-2xl border border-white/10 bg-[#0f1013]">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          {playlist.tracks[0]?.artwork && (
            <img
              src={playlist.tracks[0].artwork}
              alt=""
              className="absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-2xl saturate-[1.1]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-[#0f1013]/70 to-[#0f1013]" />
        </div>

        <button
          onClick={() => navigate(-1)}
          className="absolute left-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-black/25 text-white/80 transition hover:bg-black/40 hover:text-white sm:left-5 sm:top-5"
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="relative flex flex-col gap-5 px-5 pb-6 pt-14 sm:flex-row sm:items-end sm:gap-7 sm:px-7 sm:pb-7 sm:pt-16">
          <div className="grid h-32 w-32 shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-xl ring-1 ring-white/10 shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)] sm:h-44 sm:w-44">
            {playlist.artwork ? (
              <img src={playlist.artwork} alt={playlist.name} className="col-span-2 row-span-2 h-full w-full object-cover" />
            ) : (
              [0, 1, 2, 3].map((k) => (
                <Artwork key={k} src={playlist.tracks[k]?.artwork} alt="" rounded="rounded-sm" className="h-full w-full" />
              ))
            )}
          </div>
          <div className="min-w-0 flex-1 pb-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/55">Playlist</p>
            {editing && isOwner ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveRename();
                    if (e.key === "Escape") setEditing(false);
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/40 px-3 py-1.5 text-[24px] font-bold text-white outline-none focus:border-accent/60 sm:text-[34px]"
                />
                <button onClick={() => void saveRename()} className="rounded-full bg-white px-4 py-2 text-[12px] font-semibold text-ink">Save</button>
                <button onClick={() => setEditing(false)} className="rounded-full border border-white/15 px-4 py-2 text-[12px] text-white/70">Cancel</button>
              </div>
            ) : (
              <h1 className="mt-2 text-[28px] font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-[40px]">
                <span className="truncate">{playlist.name}</span>
              </h1>
            )}
            <p className="mt-2.5 text-[12.5px] text-white/55">
              {playlist.tracks.length} songs{total ? ` · ${fmtLong(total)}` : ""}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => playCollection(playlist.tracks, 0)}
                disabled={!playlist.tracks.length}
                className="flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-ink transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-40"
              >
                <Play size={15} fill="currentColor" /> Play
              </button>
              <button
                onClick={() => {
                  if (!shuffle) toggleShuffle();
                  const start = playlist.tracks.length ? Math.floor(Math.random() * playlist.tracks.length) : 0;
                  playCollection(playlist.tracks, start);
                }}
                disabled={!playlist.tracks.length}
                aria-label="Shuffle play"
                className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/75 transition hover:border-white/30 hover:text-white active:scale-[0.98] disabled:opacity-40"
              >
                <Shuffle size={16} />
              </button>
              <button
                onClick={handleShare}
                className="flex h-10 items-center gap-2 rounded-full border border-white/15 px-4 text-[13px] font-medium text-white/75 transition hover:border-white/30 hover:text-white active:scale-[0.98]"
              >
                <Share2 size={15} /> Share
              </button>
              <button
                onClick={copyShare}
                className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/75 transition hover:border-white/30 hover:text-white active:scale-[0.98]"
                aria-label="Copy link"
                title="Copy link"
              >
                {copied ? <Check size={15} className="text-accent" /> : <Copy size={15} />}
              </button>
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="More options"
                  aria-expanded={menuOpen}
                  className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/75 transition hover:border-white/30 hover:text-white active:scale-[0.98]"
                >
                  <MoreHorizontal size={17} />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 top-11 z-20 w-48 rounded-xl border border-white/10 bg-[#18191d] p-1.5 shadow-2xl">
                    <button
                      onClick={() => { setMenuOpen(false); void handleShare(); }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 transition hover:bg-white/10"
                    >
                      <Share2 size={14} /> Share playlist
                    </button>
                    <button
                      onClick={() => { setMenuOpen(false); void copyShare(); }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 transition hover:bg-white/10"
                    >
                      <Copy size={14} /> Copy link
                    </button>
                    {isOwner && (
                      <>
                        <div className="my-1 border-t border-white/10" />
                        <button
                          onClick={() => { setMenuOpen(false); setNewName(playlist.name); setEditing(true); }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 transition hover:bg-white/10"
                        >
                          <Pencil size={14} /> Rename
                        </button>
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            if (window.confirm(`Delete “${playlist.name}”?`)) {
                              void deletePlaylist(playlist.id).then(() => navigate("/library"));
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-rose-400 transition hover:bg-rose-500/10"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
              {isOwner && (
                <button
                  onClick={() => {
                    if (window.confirm(`Delete “${playlist.name}”?`)) {
                      void deletePlaylist(playlist.id).then(() => navigate("/library"));
                    }
                  }}
                  className="flex h-10 items-center gap-2 rounded-full border border-white/15 px-4 text-[13px] font-medium text-white/75 transition hover:border-rose-500/40 hover:text-rose-400 active:scale-[0.98]"
                >
                  <Trash2 size={15} /> Delete
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* tracks */}
      {playlist.tracks.length === 0 ? (
        <Empty title="Empty playlist" hint="Add tracks from any album, search result or the player menu." />
      ) : (
        <section>
          <div className="mb-2.5 flex items-baseline justify-between px-1">
            <h2 className="text-[15px] font-semibold tracking-tight">Tracks</h2>
            <p className="text-[10.5px] uppercase tracking-wider text-mute">{playlist.tracks.length}</p>
          </div>
          <div className="space-y-1">
            {playlist.tracks.map((t: Track, i: number) => (
              <div
                key={`${t.id}-${i}`}
                className={`group flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-white/5 ${
                  currentId === t.id ? "bg-white/[0.06]" : ""
                }`}
              >
                <button onClick={() => play(t, playlist.tracks, i)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="w-4 text-center text-[11px] tabular-nums text-mute">{i + 1}</span>
                  <Artwork src={t.artwork} alt={t.title} className="h-10 w-10 shrink-0" rounded="rounded-lg" size={150} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">{t.title}</span>
                    <span className="block truncate text-[11px] text-mute">{t.artist}</span>
                  </span>
                </button>
                <span className="text-[11px] tabular-nums text-mute">{fmtTime(t.duration)}</span>
                <TrackOptionsMenuButton track={t} queue={playlist.tracks} index={i} compact className="shrink-0" />
                {isOwner && (
                  <button
                    disabled={busy}
                    onClick={() => askRemove(t.id)}
                    className="grid h-8 w-8 place-items-center rounded-full text-mute opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                    aria-label="Remove from playlist"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {pendingRemove && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 backdrop-blur-sm"
          onClick={() => setPendingRemove(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#15161a] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[15px] font-semibold text-white">Remove from playlist?</h3>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/60">
              Remove “{playlist.tracks.find((t) => t.id === pendingRemove)?.title ?? "this track"}” from {playlist.name}?
            </p>
            <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[12px] text-white/65">
              <input
                type="checkbox"
                checked={dontAsk}
                onChange={(e) => setDontAsk(e.target.checked)}
                className="h-3.5 w-3.5 accent-white"
              />
              Don't ask me next time
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setPendingRemove(null)}
                className="rounded-full border border-white/15 px-4 py-2 text-[12.5px] text-white/70 transition hover:border-white/30"
              >
                Cancel
              </button>
              <button
                onClick={confirmRemove}
                className="rounded-full bg-rose-500 px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-rose-400"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
