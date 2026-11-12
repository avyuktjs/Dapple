import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, X, Loader2 } from "lucide-react";
import type { Collection, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Empty, MediaCard, Shelf, TrackRow } from "../components/ui";

const SUGGESTIONS = ["lofi", "house", "hip hop", "ambient", "jazz", "drum and bass", "afrobeat", "synthwave"];

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [results, setResults] = useState<{ tracks: Track[]; collections: Collection[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResults(null);
      return;
    }
    setLoading(true);
    const id = window.setTimeout(() => {
      api
        .search(term)
        .then((r) => {
          setResults(r);
          setParams({ q: term }, { replace: true });
        })
        .catch(() => setResults({ tracks: [], collections: [] }))
        .finally(() => setLoading(false));
    }, 320);
    return () => window.clearTimeout(id);
  }, [q, setParams]);

  const playlists = useMemo(
    () => results?.collections.filter((c) => c.kind !== "artist") ?? [],
    [results],
  );
  const artists = useMemo(() => results?.collections.filter((c) => c.kind === "artist") ?? [], [results]);

  return (
    <div className="space-y-6">
      <div className="sticky top-[52px] z-10 -mx-4 bg-ink/85 px-4 py-2 backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 px-3 py-2.5 focus-within:border-white/30">
          <SearchIcon size={16} className="text-mute" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Songs, artists, playlists…"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-mute/70"
          />
          {loading && <Loader2 size={15} className="animate-spin text-mute" />}
          {q && !loading && (
            <button onClick={() => setQ("")} aria-label="Clear" className="text-mute hover:text-white">
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {!q.trim() && (
        <div>
          <p className="mb-3 text-[11px] uppercase tracking-wider text-mute">Browse moods</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => setQ(s)}
                className="rounded-full border border-line bg-ink-2 px-3 py-1.5 text-[12px] text-white/80 transition hover:bg-white/10"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {results && (
        <>
          {artists.length > 0 && (
            <section>
              <h2 className="mb-3 text-[15px] font-semibold">Artists</h2>
              <Shelf>
                {artists.map((a) => (
                  <MediaCard key={a.id} item={a} onOpen={() => {
                    const parts = a.id.split(":");
                    navigate(parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${a.id}`);
                  }} />
                ))}
              </Shelf>
            </section>
          )}

          {playlists.length > 0 && (
            <section>
              <h2 className="mb-3 text-[15px] font-semibold">Playlists</h2>
              <Shelf>
                {playlists.map((p) => (
                  <MediaCard key={p.id} item={p} onOpen={() => {
                    const parts = p.id.split(":");
                    navigate(parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${p.id}`);
                  }} />
                ))}
              </Shelf>
            </section>
          )}

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Tracks</h2>
              {results.tracks.length > 1 && (
                <button
                  onClick={() => playCollection(results.tracks, 0)}
                  className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-ink"
                >
                  Play all
                </button>
              )}
            </div>
            {results.tracks.length === 0 ? (
              <Empty title="No matches" hint={`Nothing found for “${q}”. Try a different spelling or mood.`} />
            ) : (
              <div className="grid grid-cols-1 gap-1 md:grid-cols-2 md:gap-x-6">
                {results.tracks.map((t, i) => (
                  <TrackRow key={t.id} track={t} index={i} onPlay={() => play(t, results.tracks, i)} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
