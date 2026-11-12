import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Play, Trash2, X, ArrowLeft, ListMusic } from "lucide-react";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Artwork, Empty } from "../components/ui";
import { fmtTime } from "../lib/format";

export default function PlaylistPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const playlists = usePlayer((s) => s.playlists);
  const loadLibrary = usePlayer((s) => s.loadLibrary);
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);
  const deletePlaylist = usePlayer((s) => s.deletePlaylist);
  const currentId = usePlayer((s) => s.current?.id);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const playlist = playlists.find((p) => p.id === id);

  useEffect(() => {
    let cancelled = false;
    void loadLibrary().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id, loadLibrary]);

  if (!playlist) {
    if (loading) return <Empty title="Loading playlist…" />;
    return (
      <Empty
        title="Playlist not found"
        hint="It may have been deleted. Open your library to see the current list."
      />
    );
  }

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate("/library")}
        className="flex items-center gap-1.5 text-[12px] text-mute transition hover:text-white"
      >
        <ArrowLeft size={14} /> Library
      </button>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <Artwork
          src={playlist.tracks[0]?.artwork}
          alt={playlist.name}
          className="h-36 w-36 shrink-0 shadow-2xl shadow-black/60 sm:h-44 sm:w-44"
          rounded="rounded-2xl"
        />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent">
            <ListMusic size={12} /> Playlist
          </p>
          <h1 className="mt-1 text-[25px] font-semibold leading-tight tracking-tight sm:text-[32px]">
            {playlist.name}
          </h1>
          <p className="mt-1 text-[11.5px] text-mute">{playlist.tracks.length} tracks</p>
          <div className="mt-4 flex items-center gap-2">
            <button
              onClick={() => playCollection(playlist.tracks, 0)}
              disabled={!playlist.tracks.length}
              className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[12.5px] font-semibold text-ink transition hover:scale-105 disabled:opacity-40"
            >
              <Play size={14} fill="currentColor" /> Play
            </button>
            <button
              onClick={() => {
                if (window.confirm(`Delete “${playlist.name}”?`)) {
                  void deletePlaylist(playlist.id).then(() => navigate("/library"));
                }
              }}
              className="flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-[12.5px] text-mute transition hover:border-rose-500/40 hover:text-rose-400"
            >
              <Trash2 size={14} /> Delete
            </button>
          </div>
        </div>
      </header>

      {playlist.tracks.length === 0 ? (
        <Empty title="Empty playlist" hint="Add tracks from any album, search result or the player menu." />
      ) : (
        <div className="space-y-1">
          {playlist.tracks.map((t, i) => (
            <div
              key={t.id}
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
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await api.removeFromPlaylist(playlist.id, t.id).catch(() => {});
                  await usePlayer.getState().loadLibrary();
                  setBusy(false);
                }}
                className="grid h-8 w-8 place-items-center rounded-full text-mute opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
                aria-label="Remove from playlist"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
