import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Link, useSearchParams } from "react-router-dom";
import { Heart, History, ListMusic, Plus, Trash2, Download, Play, MoreHorizontal, Pencil, Copy, Check, Link2, X, Image } from "lucide-react";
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
  } = usePlayer(useShallow((s) => ({
    playlists: s.playlists,
    favorites: s.favorites,
    history: s.history,
    downloaded: s.downloaded,
    play: s.play,
    playCollection: s.playCollection,
    createPlaylist: s.createPlaylist,
    renamePlaylist: s.renamePlaylist,
    deletePlaylist: s.deletePlaylist,
  })));
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createArtwork, setCreateArtwork] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<import("../../shared/types").Playlist | null>(null);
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

  const create = async () => {
    const name = createName.trim();
    if (!name || !requireAuth()) return;
    await createPlaylist(name, createArtwork.trim() || undefined);
    setCreateName("");
    setCreateArtwork("");
    setShowCreate(false);
  };

  const coverChoices = useMemo(() => {
    const seen = new Set<string>();
    return [...favorites, ...history.map((h) => h.track)]
      .map((t) => t.artwork)
      .filter((a): a is string => !!a && !seen.has(a) && !!seen.add(a))
      .slice(0, 12);
  }, [favorites, history]);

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
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12.5px] font-medium text-white/80 transition hover:border-accent/50 hover:text-white"
            >
              <Link2 size={14} /> Import
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[12.5px] font-semibold text-ink transition hover:bg-accent-2"
            >
              <Plus size={15} /> New playlist
            </button>
          </div>

          {playlists.length === 0 ? (
            <Empty title="No playlists yet" hint="Group your tracks for a mood, a drive, or a workout." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {playlists.map((pl) => (
                <div key={pl.id} className="group relative rounded-xl border border-white/5 bg-white/[0.02] p-2 transition hover:border-white/15 hover:bg-white/[0.05]">
                  <Link to={`/playlist/${pl.id}`} className="relative block aspect-square overflow-hidden rounded-lg">
                    {pl.artwork ? (
                      <Artwork src={pl.artwork} alt={pl.name} className="h-full w-full" rounded="rounded-none" />
                    ) : (
                      <div className="grid h-full w-full grid-cols-2 gap-0.5">
                        {[0, 1, 2, 3].map((k) => (
                          <Artwork key={k} src={pl.tracks[k]?.artwork} alt="" rounded="rounded-sm" className="h-full w-full" />
                        ))}
                      </div>
                    )}
                    <button
                      onClick={(e) => { e.preventDefault(); void playCollection(pl.tracks, 0); }}
                      aria-label={`Play ${pl.name}`}
                      className="absolute bottom-2 right-2 grid h-10 w-10 place-items-center rounded-full bg-white text-black opacity-0 shadow-xl transition group-hover:opacity-100 disabled:opacity-30"
                      disabled={!pl.tracks.length}
                    >
                      <Play size={16} fill="currentColor" />
                    </button>
                  </Link>

                  <div className="mt-2 flex items-start gap-1">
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
                          <Link to={`/playlist/${pl.id}`} className="block truncate text-[13px] font-medium transition hover:text-accent">{pl.name}</Link>
                          <p className="text-[11px] text-mute">Playlist · {pl.tracks.length} songs</p>
                        </>
                      )}
                    </div>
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
                            onClick={() => { setMenuFor(null); setDeleteTarget(pl); }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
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

      {showCreate && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101013] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-white">New playlist</h2>
                <p className="mt-1 text-[12px] text-mute">Give it a name and, if you like, a cover.</p>
              </div>
              <button onClick={() => setShowCreate(false)} className="grid h-8 w-8 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white" aria-label="Close">
                <X size={17} />
              </button>
            </div>

            <label className="mt-4 block text-[11px] font-semibold uppercase tracking-wider text-white/45">Name</label>
            <input
              autoFocus
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
              placeholder="My playlist"
              className="mt-1.5 w-full rounded-xl border border-line bg-ink-2/70 px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-mute-2 focus:border-accent/50"
            />

            <label className="mt-4 block text-[11px] font-semibold uppercase tracking-wider text-white/45">Cover image (optional)</label>
            <div className="mt-1.5 flex items-center gap-3">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-white/5">
                {createArtwork ? <img src={createArtwork} alt="Cover preview" className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center text-mute-2"><Image size={22} /></div>}
              </div>
              <input
                value={createArtwork}
                onChange={(e) => setCreateArtwork(e.target.value)}
                placeholder="Paste an image URL…"
                className="min-w-0 flex-1 rounded-xl border border-line bg-ink-2/70 px-3 py-2.5 text-[13px] text-white outline-none placeholder:text-mute-2 focus:border-accent/50"
              />
            </div>

            {coverChoices.length > 0 && (
              <>
                <p className="mt-4 text-[11px] text-mute">Or pick a song cover</p>
                <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {coverChoices.map((art) => (
                    <button
                      key={art}
                      onClick={() => setCreateArtwork(art)}
                      className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg ring-2 transition ${createArtwork === art ? "ring-accent" : "ring-transparent hover:ring-white/30"}`}
                      aria-label="Use this cover"
                    >
                      <img src={art} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border border-line px-4 py-2 text-[12.5px] text-white/70 transition hover:text-white">Cancel</button>
              <button onClick={() => void create()} disabled={!createName.trim()} className="rounded-lg bg-accent px-5 py-2 text-[12.5px] font-semibold text-ink transition hover:bg-accent-2 disabled:opacity-40">Create</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#101013] p-5 shadow-2xl">
            <h2 className="text-[17px] font-semibold text-white">Delete playlist?</h2>
            <p className="mt-2 text-[12.5px] leading-relaxed text-mute">
              “{deleteTarget.name}” and its {deleteTarget.tracks.length} songs will be removed from your library. This can’t be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="rounded-lg border border-line px-4 py-2 text-[12.5px] text-white/70 transition hover:text-white">No, keep it</button>
              <button
                onClick={() => { const id = deleteTarget.id; setDeleteTarget(null); void deletePlaylist(id); }}
                className="rounded-lg bg-rose-500 px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-rose-400"
              >
                Yes, delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
