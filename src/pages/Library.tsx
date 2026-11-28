import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Heart, History, ListMusic, Plus, Trash2, Download } from "lucide-react";
import { useAuth, useClerk } from "capacitor-clerk";
import { usePlayer } from "../lib/store";
import { Artwork, Empty, TrackRow } from "../components/ui";

import { CLERK_ENABLED, clerkFailed } from "../lib/clerk";

type Tab = "playlists" | "favorites" | "history" | "downloads";

const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "playlists", label: "Playlists", icon: <ListMusic size={14} /> },
  { id: "favorites", label: "Favorites", icon: <Heart size={14} /> },
  { id: "history", label: "History", icon: <History size={14} /> },
  { id: "downloads", label: "Downloads", icon: <Download size={14} /> },
];

export default function LibraryPage() {
  const [params] = useSearchParams();
  const initialTab = (params.get("tab") as Tab | null);
  const [tab, setTab] = useState<Tab>(
    initialTab && ["playlists", "favorites", "history", "downloads"].includes(initialTab) ? initialTab : "playlists",
  );

  useEffect(() => {
    const t = params.get("tab") as Tab | null;
    if (t && ["playlists", "favorites", "history", "downloads"].includes(t)) setTab(t);
  }, [params]);
  const { playlists, favorites, history, downloaded, play, createPlaylist, deletePlaylist } = usePlayer();
  const [newName, setNewName] = useState("");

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

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Your Library</h1>
        <p className="text-[12px] text-mute">
          {playlists.length} playlists · {favorites.length} favorites · {history.length} played
        </p>
      </div>

      <div className="flex gap-1 rounded-xl border border-line/60 bg-white/[0.02] p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition ${
              tab === t.id ? "bg-accent/15 text-accent" : "text-mute hover:text-white"
            }`}
          >
            {t.icon} <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {tab === "playlists" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  if (!requireAuth()) return;
                  void createPlaylist(newName.trim());
                  setNewName("");
                }
              }}
              placeholder="New playlist name"
              className="flex-1 rounded-xl border border-line bg-ink-2/60 px-3 py-2 text-[13px] outline-none placeholder:text-mute-2 focus:border-accent/40"
            />
            <button
              onClick={() => {
                if (!newName.trim()) return;
                if (!requireAuth()) return;
                void createPlaylist(newName.trim());
                setNewName("");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-[12.5px] font-semibold text-ink hover:bg-accent-2"
            >
              <Plus size={15} /> Create
            </button>
          </div>
          {playlists.length === 0 ? (
            <Empty title="No playlists yet" hint="Group your tracks for a mood, a drive, or a workout." />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {playlists.map((pl) => (
                <div key={pl.id} className="card-hover group relative rounded-xl bg-white/[0.02] p-2">
                  <Link to={`/playlist/${pl.id}`} className="block">
                    <div className="grid aspect-square grid-cols-2 gap-0.5 overflow-hidden rounded-lg">
                      {[0, 1, 2, 3].map((k) => (
                        <Artwork key={k} src={pl.tracks[k]?.artwork} alt="" rounded="rounded-sm" className="h-full w-full" />
                      ))}
                    </div>
                    <p className="mt-2 truncate text-[12.5px] font-medium">{pl.name}</p>
                    <p className="text-[11px] text-mute">{pl.tracks.length} tracks</p>
                  </Link>
                  <button
                    onClick={() => void deletePlaylist(pl.id)}
                    className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white/70 opacity-0 backdrop-blur transition hover:text-red-400 group-hover:opacity-100"
                    aria-label="Delete playlist"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "favorites" && (
        <div>
          {favorites.length === 0 ? (
            <Empty title="No favorites yet" hint="Tap the heart on any track to save it here." />
          ) : (
            <div className="space-y-0.5">
              {favorites.map((t, i) => (
                <TrackRow key={t.id} track={t} index={i} queue={favorites} onPlay={() => void play(t, favorites, i)} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "history" && (
        <div>
          {history.length === 0 ? (
            <Empty title="Nothing played yet" hint="Your listening history appears here automatically." />
          ) : (
            <div className="space-y-0.5">
              {historyTracks.map((t, i) => (
                <TrackRow key={`${t.id}-${i}`} track={t} index={i} queue={historyTracks} onPlay={() => void play(t, historyTracks, i)} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "downloads" && (
        <div>
          {downloadedTracks.length === 0 ? (
            <Empty title="No downloaded tracks yet" hint="Tap ⋯ on a track and choose Download to keep a copy." />
          ) : (
            <div className="space-y-0.5">
              {downloadedTracks.map((t, i) => (
                <TrackRow key={t.id} track={t} index={i} queue={downloadedTracks} onPlay={() => void play(t, downloadedTracks, i)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
