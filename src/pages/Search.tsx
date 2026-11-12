import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, X, Loader2, ArrowUpRight } from "lucide-react";
import type { Collection, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Empty, MediaCard, Shelf, TrackRow } from "../components/ui";

const WIDGETS: {
  title: string;
  sub: string;
  query: string;
  className: string;
  wide?: boolean;
}[] = [
  { title: "New drops", sub: "Fresh this week", query: "new songs 2026", className: "bg-[#f2ff5a] text-[#101100]", wide: true },
  { title: "Pop", sub: "Hooks & highlights", query: "pop hits", className: "bg-[#ff5c8a] text-white" },
  { title: "Hip-Hop", sub: "Bars and bounce", query: "hip hop", className: "bg-[#1f1f22] text-white ring-1 ring-white/10" },
  { title: "Chill", sub: "Low lights, easy tempo", query: "chill vibes", className: "bg-[#7dd3fc] text-[#062231]", wide: true },
  { title: "R&B", sub: "Silk and slow burn", query: "r&b soul", className: "bg-[#c4b5fd] text-[#1b1038]" },
  { title: "Indie", sub: "Off the main road", query: "indie pop", className: "bg-[#34d399] text-[#042117]" },
  { title: "Lo-fi", sub: "Focus / drift", query: "lofi beats", className: "bg-[#f97316] text-white" },
  { title: "Party", sub: "Turn it up", query: "dance party hits", className: "bg-[#2563eb] text-white" },
];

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
        <div className="space-y-4">
          <div className="flex items-end justify-between px-0.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-mute">Explore</p>
              <h2 className="mt-1 text-[22px] font-bold tracking-tight text-white">Find a mood</h2>
            </div>
            <p className="text-[11px] text-mute">Tap a lane, get songs</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {WIDGETS.map((w) => (
              <button
                key={w.title}
                onClick={() => setQ(w.query)}
                className={`group relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:brightness-[1.03] active:scale-[0.99] ${w.className} ${w.wide ? "sm:col-span-2 sm:min-h-[132px]" : ""}`}
              >
                <span className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10 blur-2xl transition group-hover:bg-white/20" />
                <span className="pointer-events-none absolute bottom-0 right-0 h-20 w-28 rounded-tl-[40px] bg-black/10" />
                <div className="relative">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] opacity-70">{w.sub}</p>
                  <p className={`mt-1 font-extrabold leading-none tracking-tight ${w.wide ? "text-[30px] sm:text-[34px]" : "text-[24px]"}`}>{w.title}</p>
                </div>
                <span className="relative mt-3 inline-flex items-center gap-1 text-[11px] font-semibold opacity-80">
                  Play something <ArrowUpRight size={13} />
                </span>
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
