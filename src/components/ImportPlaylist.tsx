import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Download, ExternalLink, Link2, Loader2, Music2, X } from "lucide-react";
import type { ImportedPlaylist, ImportedTrack, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";

const MAX_TRACKS = 100;

const normalize = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();

const tokens = (s: string) => normalize(s).split(" ").filter((w) => w.length > 1);

/** Best-effort match: title overlap plus artist overlap. */
function scoreMatch(want: ImportedTrack, got: Track): number {
  const wt = tokens(want.title);
  const gt = tokens(got.title);
  if (!wt.length || !gt.length) return 0;
  const overlap = wt.filter((w) => gt.includes(w)).length / Math.max(wt.length, gt.length);
  let score = overlap;

  const wa = tokens(want.artist === "Unknown artist" ? "" : want.artist);
  const ga = tokens(`${got.artist} ${got.artists?.map((a) => a.name).join(" ") ?? ""}`);
  if (wa.length) {
    const artistOverlap = ga.length ? wa.filter((w) => ga.includes(w)).length / Math.max(wa.length, ga.length) : 0;
    // A known artist that doesn't match at all is a strong signal this is a different song.
    if (artistOverlap === 0) score -= 0.5;
    else score += artistOverlap * 0.6;
  }
  if (normalize(got.title).includes(normalize(want.title))) score += 0.35;
  return score;
}

export function ImportPlaylist({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const createPlaylist = usePlayer((s) => s.createPlaylist);
  const loadLibrary = usePlayer((s) => s.loadLibrary);
  const notify = usePlayer((s) => s.notify);

  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportedPlaylist | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; matched: number } | null>(null);

  const load = async () => {
    setError(null);
    setPreview(null);
    setLoading(true);
    try {
      const data = await api.importPlaylist(url);
      setPreview({ ...data, tracks: data.tracks.slice(0, MAX_TRACKS) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that link.");
    } finally {
      setLoading(false);
    }
  };

  const doImport = async () => {
    if (!preview) return;
    setError(null);
    setProgress({ done: 0, total: preview.tracks.length, matched: 0 });
    try {
      const pl = await createPlaylist(preview.name || "Imported playlist");
      if (!pl) throw new Error("Could not create the playlist. Sign in and try again.");

      let matched = 0;
      // Search in small parallel batches so long lists stay reasonably quick.
      const BATCH = 6;
      for (let i = 0; i < preview.tracks.length; i += BATCH) {
        const batch = preview.tracks.slice(i, i + BATCH);
        const results = await Promise.all(
          batch.map(async (want) => {
            try {
              const query = want.artist && want.artist !== "Unknown artist"
                ? `${want.title} ${want.artist}`
                : want.title;
              const res = await api.search(query);
              const best = res.tracks
                .map((t) => ({ t, score: scoreMatch(want, t) }))
                .sort((a, b) => b.score - a.score)[0];
              return best && best.score >= 0.55 ? best.t : null;
            } catch {
              return null;
            }
          }),
        );
        for (let j = 0; j < results.length; j++) {
          const track = results[j];
          if (!track) continue;
          // Use the source artist only when the matched catalogue track has none.
          const want = batch[j];
          const safe: Track =
            track.artist && track.artist !== "Unknown artist"
              ? track
              : { ...track, artist: want.artist !== "Unknown artist" ? want.artist : track.artist };
          await api.addToPlaylist(pl.id, safe);
          matched += 1;
        }
        setProgress({ done: Math.min(i + BATCH, preview.tracks.length), total: preview.tracks.length, matched });
      }

      await loadLibrary();
      notify(`Imported ${matched} of ${preview.tracks.length} tracks`);
      onClose();
      navigate(`/playlist/${pl.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
      setProgress(null);
    }
  };

  const busy = loading || !!progress;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#101013] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-white">
              <Download size={18} className="text-accent" /> Import playlist
            </h2>
            <p className="mt-1 text-[12px] text-mute">Paste a public Spotify or YouTube Music playlist link.</p>
          </div>
          <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white" aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-ink-2/70 px-3">
            <Link2 size={15} className="shrink-0 text-mute" />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !busy) void load(); }}
              placeholder="https://open.spotify.com/playlist/…"
              className="min-w-0 flex-1 bg-transparent py-2.5 text-[13px] text-white outline-none placeholder:text-mute-2"
            />
          </div>
          <button
            onClick={() => void load()}
            disabled={!url.trim() || busy}
            className="shrink-0 rounded-xl bg-accent px-4 text-[13px] font-semibold text-ink transition hover:bg-accent-2 disabled:opacity-40"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : "Load"}
          </button>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-mute-2">
          <ExternalLink size={11} /> Only public Spotify and YouTube Music links work.
        </p>

        {error && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">{error}</p>}

        {progress && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-[12px] text-white/70">
              <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin text-accent" /> Matching tracks…</span>
              <span>{progress.done}/{progress.total}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] text-mute">{progress.matched} matched so far</p>
          </div>
        )}

        {preview && !progress && (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] p-3">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-white">{preview.name}</p>
                <p className="mt-0.5 text-[11px] text-mute">
                  {preview.source === "spotify" ? "Spotify" : "YouTube Music"} · {preview.tracks.length} tracks
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-white/8 px-2.5 py-1 text-[10px] uppercase tracking-wider text-white/60">{preview.source}</span>
            </div>

            <div className="mt-2 max-h-52 overflow-y-auto no-scrollbar">
              {preview.tracks.slice(0, 12).map((t, i) => (
                <div key={`${t.sourceId}-${i}`} className="flex items-center gap-2.5 px-1 py-1.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-white/5 text-mute"><Music2 size={13} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] text-white/85">{t.title}</span>
                    <span className="block truncate text-[11px] text-mute">{t.artist}</span>
                  </span>
                  <Check size={13} className="shrink-0 text-accent/70" />
                </div>
              ))}
              {preview.tracks.length > 12 && (
                <p className="px-1 py-2 text-[11px] text-mute">…and {preview.tracks.length - 12} more</p>
              )}
            </div>

            <button
              onClick={() => void doImport()}
              className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-semibold text-ink transition hover:bg-white/90 active:scale-[0.99]"
            >
              <Download size={15} /> Import {preview.tracks.length} tracks
            </button>
            <p className="mt-2 text-center text-[11px] text-mute-2">Unavailable tracks are skipped automatically.</p>
          </div>
        )}
      </div>
    </div>
  );
}
