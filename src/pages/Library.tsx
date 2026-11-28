import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Heart, History, ListMusic, Plus, Trash2, Download, Play, MoreHorizontal, Pencil, Copy, Check, Link2 } from "lucide-react";
import { useAuth, useClerk } from "capacitor-clerk";
import { usePlayer } from "../lib/store";
import { Artwork, Empty, TrackRow } from "../components/ui";
import { ImportPlaylist } from "../components/ImportPlaylist";

import { CLERK_ENABLED, clerkFailed } from "../lib/clerk";

type Tab = "playlists" | "favorites" | "history" | "downloads";

export default function LibraryPage() {
  const [params] = useSearchParams();
  const initialTab = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(
    initialTab && ["playlists", "favorites", "history", "downloads"].includes(initialTab) ? initialTab : "playlists",
  );

  useEffect(() => {
    const t = params.get("tab") as Tab | null;
    if (t && ["playlists", "favorites", "history", "downloads"].includes(t)) setTab(t);
  }, [params]);

  const {
    playlists,
    favorites,
    history,
    downloaded,
    play,
    playCollection,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
  } = usePlayer();
  const [newName, setNewName] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const auth = CLERK_ENABLED && !clerkFailed()
    // eslint-disable-next-line react-hooks/rules-of-hooks
    ? (() => { const a = useAuth(); const c = useClerk(); return { signedIn: a.isSignedIn, open: () => c.openSignIn() }; })()
    : { signedIn: true, open: () => {} };

  const requireAuth = () => {
    if (auth.signedIn) return true;
    auth.open();
    return false;
  };

  const historyTracks = useMemo(() => history.map((h) => h.track), [history]);
  const downloadedTracks = useMemo(() => {
    const known = new Map<string, import("../../shared/types").Track>();
    for (const t of [...favorites, ...history.map((h) => h.track)]) known.set(t.id, t);
    return downloaded.map((id) => known.get(id)).filter(Boolean) as import("../../shared/types").Track[];
  }, [downloaded, favorites, history]);

  const counts: Record<Tab, number> = {
    playlists: playlists.length,
    favorites: favorites.length,
    history: history.length,
    downloads: downloadedTracks.length,
  };
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "playlists", label: "Playlists", icon: <ListMusic size={14} /> },
    { id: "favorites", label: "Favorites", icon: <Heart size={14} /> },
    { id: "history", label: "History", icon: <History size={14} /> },
    { id: "downloads", label: "Downloads", icon: <Download size={14} /> },
  ];

  const create = () => {
    const name = newName.trim();
    if (!name || !requireAuth()) return;
    void createPlaylist(name);
    setNewName("");
  };

  const saveRename = async (id: string) => {
    const name = editName.trim();
    setEditingId(null);
    if (name) await renamePlaylist(id, name);
  };

  const copyLink = async (id: string) => {
    setMenuFor(null);
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/playlist/${id}`);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      /* clipboard unavailable — no toast */
    }
  };

  const renderTracks = (tracks: import("../../shared/types").Track[], emptyTitle: string, emptyHint: string) =>
    tracks.length === 0 ? (
      <Empty title={emptyTitle} hint={emptyHint} />
    ) : (
      <div className="space-y-0.5">
        {tracks.map((t, i) => (
          <TrackRow key={`${t.id}-${i}`} track={t} index={i} queue={tracks} onPlay={() => void play(t, tracks, i)} />
        ))}
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* banner */}
      <header className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-accent/20 via-white/[0.05] to-transparent p-5 sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">Your collection</p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight sm:text-[34px]">Library</h1>
          <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-white/55">
            Everything you&apos;ve saved, in one place. Playlists follow you wherever you sign in.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {tabs.map((t) => (
              <span key={t.id} className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-[11px] text-white/60">
                {counts[t.id]} {t.label.toLowerCase()}
              </span>
            ))}
          </div>
        </div>
      </header>

      {/* tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-line/60 bg-white/[0.02] p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[12px] font-medium transition ${
              tab === t.id ? "bg-accent/15 text-accent" : "text-mute hover:bg-white/5 hover:text-white"
            }`}
          >
            {t.icon} <span>{t.label}</span>
            <span className={`text-[10px] ${tab === t.id ? "text-accent/70" : "text-mute-2"}`}>{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {tab === "playlists" && (
        <div className="space-y-3">
          <div className="flex gap-2 rounded-xl border border-line/60 bg-white/[0.02] p-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") create(); }}
              placeholder="Give your new playlist a name…"
              className="min-w-0 flex-1 bg-transparent px-2 text-[13px] outline-none placeholder:text-mute-2"
            />
            <button
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12.5px] font-medium text-white/80 transition hover:border-accent/50 hover:text-white"
              title="Import a Spotify or YouTube Music playlist"
            >
              <Link2 size={14} /> Import
            </button>
            <button
              onClick={create}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[12.5px] font-semibold text-ink transition hover:bg-accent-2"
            >
              <Plus size={15} /> Create
            </button>
          </div>

          {playlists.length === 0 ? (
            <Empty title="No playlists yet" hint="Group your tracks for a mood, a drive, or a workout." />
          ) : (
            <div className="space-y-1.5">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="group flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-2.5 transition hover:border-white/15 hover:bg-white/[0.05]"
                >
                  <Link to={`/playlist/${pl.id}`} className="relative h-12 w-12 shrink-0">
                    <div className="grid h-full w-full grid-cols-2 gap-0.5 overflow-hidden rounded-lg">
                      {[0, 1, 2, 3].map((k) => (
                        <Artwork key={k} src={pl.tracks[k]?.artwork} alt="" rounded="rounded-sm" className="h-full w-full" />
                      ))}
                    </div>
                    <button
                      onClick={(e) => { e.preventDefault(); void playCollection(pl.tracks, 0); }}
                      aria-label={`Play ${pl.name}`}
                      className="absolute inset-0 grid place-items-center rounded-lg bg-black/65 opacity-0 transition group-hover:opacity-100"
                    >
                      <Play size={16} fill="currentColor" />
                    </button>
                  </Link>

                  <div className="min-w-0 flex-1">
                    {editingId === pl.id ? (
                      <input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void saveRename(pl.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        onBlur={() => void saveRename(pl.id)}
                        className="w-full rounded-md border border-accent/50 bg-black/30 px-2 py-1 text-[13px] outline-none"
                      />
                    ) : (
                      <>
                        <Link to={`/playlist/${pl.id}`} className="block truncate text-[13px] font-medium transition hover:text-accent">
                          {pl.name}
                        </Link>
                        <p className="text-[11px] text-mute">Playlist · {pl.tracks.length} songs</p>
                      </>
                    )}
                  </div>

                  <button
                    onClick={() => void playCollection(pl.tracks, 0)}
                    disabled={!pl.tracks.length}
                    aria-label={`Play ${pl.name}`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/15 text-white/70 opacity-0 transition hover:border-white/40 hover:text-white group-hover:opacity-100 disabled:opacity-30"
                  >
                    <Play size={13} fill="currentColor" />
                  </button>

                  <div className="relative shrink-0">
                    <button
                      onClick={() => setMenuFor(menuFor === pl.id ? null : pl.id)}
                      aria-label="More options"
                      className="grid h-8 w-8 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
                    >
                      {copiedId === pl.id ? <Check size={16} className="text-accent" /> : <MoreHorizontal size={16} />}
                    </button>
                    {menuFor === pl.id && (
                      <div className="absolute right-0 top-9 z-20 w-44 rounded-xl border border-white/10 bg-[#18191d] p-1.5 shadow-2xl">
                        <button
                          onClick={() => { setMenuFor(null); setEditingId(pl.id); setEditName(pl.name); }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 hover:bg-white/10"
                        >
                          <Pencil size={14} /> Rename
                        </button>
                        <button
                          onClick={() => void copyLink(pl.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-white/80 hover:bg-white/10"
                        >
                          <Copy size={14} /> Copy link
                        </button>
                        <div className="my-1 border-t border-white/10" />
                        <button
                          onClick={() => {
                            setMenuFor(null);
                            if (window.confirm(`Delete “${pl.name}”?`)) void deletePlaylist(pl.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "favorites" && renderTracks(favorites, "No favorites yet", "Tap the heart on any track to save it here.")}
      {tab === "history" && renderTracks(historyTracks, "Nothing played yet", "Your listening history appears here automatically.")}
      {tab === "downloads" && renderTracks(downloadedTracks, "No downloaded tracks yet", "Tap ⋯ on a track and choose Download to keep a copy.")}

      {showImport && <ImportPlaylist onClose={() => setShowImport(false)} />}
    </div>
  );
}
