import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search as SearchIcon, X, Loader2, Sparkles, Play, Music2, Headphones, Heart, Moon, Disc3, PartyPopper, Mic2 } from "lucide-react";
import type { Collection, Track } from "../../shared/types";
import { api } from "../lib/api";
import { dedupeSongVersions, usePlayer } from "../lib/store";
import { Empty, MediaCard, Shelf, TrackRow } from "../components/ui";

const WIDGETS: {
  title: string;
  sub: string;
  query: string;
  tag: string;
  icon: typeof Sparkles;
  accent: string;
  hover: string;
}[] = [
  { title: "New drops", sub: "Fresh this week", query: "new songs 2026", tag: "New", icon: Sparkles, accent: "text-[#e5e26b]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Pop", sub: "Hooks & highlights", query: "pop hits", tag: "Pop", icon: Music2, accent: "text-[#e78fa2]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Hip-Hop", sub: "Bars and bounce", query: "hip hop", tag: "Hip-Hop", icon: Mic2, accent: "text-[#d2d2d8]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Chill", sub: "Low lights, easy tempo", query: "chill vibes", tag: "Chill", icon: Moon, accent: "text-[#8ab4d8]", hover: "group-hover:bg-white/[0.04]" },
  { title: "R&B", sub: "Silk and slow burn", query: "r&b soul", tag: "R&B", icon: Heart, accent: "text-[#b8a6e0]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Indie", sub: "Off the main road", query: "indie pop", tag: "Indie", icon: Headphones, accent: "text-[#8bc7a8]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Lo-fi", sub: "Focus / drift", query: "lofi beats", tag: "Lo-fi", icon: Disc3, accent: "text-[#e0a46b]", hover: "group-hover:bg-white/[0.04]" },
  { title: "Party", sub: "Turn it up", query: "dance party hits", tag: "Party", icon: PartyPopper, accent: "text-[#8aa5e8]", hover: "group-hover:bg-white/[0.04]" },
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
      setLoading(false);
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
    }, 700);
    return () => window.clearTimeout(id);
  }, [q, setParams]);

  const artists = useMemo(() => results?.collections.filter((c) => c.kind === "artist") ?? [], [results]);
  const albums = useMemo(() => results?.collections.filter((c) => c.kind === "album") ?? [], [results]);
  const [filter, setFilter] = useState<"all" | "track" | "album" | "artist">("all");

  const show = (kind: "all" | "track" | "album" | "artist") =>
    filter === "all" || filter === kind;

  /* "Artist intent": if the query clearly refers to an artist in the results,
     surface the artist first (e.g. "seedhemaut", "ed shereen", "arijit singh"). */
  const artistIntent = useMemo(() => {
    const norm = (s: string) =>
      s.toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff\u0a00-\u0a7f ]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    const squash = (s: string) => norm(s).replace(/\s+/g, "");
    const lev = (a: string, b: string): number => {
      if (a === b) return 0;
      const m = a.length, n = b.length;
      if (Math.abs(m - n) > 2) return 3; // cheap early-out; 3 means "too far"
      const dp: number[] = [];
      for (let j = 0; j <= n; j++) dp[j] = j;
      for (let i = 1; i <= m; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= n; j++) {
          const tmp = dp[j];
          dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
          prev = tmp;
        }
      }
      return dp[n];
    };
    const close = (a: string, b: string) => {
      if (a === b) return true;
      const d = lev(a, b);
      return d <= (Math.max(a.length, b.length) >= 6 ? 2 : 1);
    };

    const nq = norm(q);
    const qs = squash(q);
    if (!nq) return false;
    const qWords = nq.split(" ").filter(Boolean);

    return artists.some((a) => {
      const na = norm(a.title);
      if (!na) return false;
      const ns = squash(a.title);
      // glued comparison: "seedhemaut" vs "Seedhe Maut"
      if (qs.length >= 4 && ns.startsWith(qs)) return true;
      if (na.startsWith(nq) && nq.length >= 3) return true;
      // word-level match, tolerating typos like "ed shereen" → "Ed Sheeran"
      const aWords = na.split(" ").filter((w) => w.length > 1);
      if (aWords.length === 0) return false;
      const matched = aWords.filter((aw) =>
        qWords.some((qw) => close(aw, qw) || aw.startsWith(qw) || qw.startsWith(aw))
      );
      return matched.length === aWords.length;
    });
  }, [artists, q]);



  // Extra results from enabled streaming plugins (SoundCloud, YouTube, Deezer…).
  // DISABLED for now — plugins section is "coming soon" in Settings.
  // Uncomment when individual providers are ready.
  // const [pluginTracks, setPluginTracks] = useState<Track[]>([]);
  // useEffect(() => {
  //   if (!results || !q.trim()) {
  //     setPluginTracks([]);
  //     return;
  //   }
  //   let cancelled = false;
  //   (async () => {
  //     try {
  //       const { plugins } = await api.plugins();
  //       const active = new Set(plugins.filter((p) => p.status === "active").map((p) => p.id));
  //       const jobs: Promise<Track[]>[] = [];
  //       if (active.has("soundcloud")) {
  //         jobs.push(api.soundcloudSearch(q).then((r) => r.tracks).catch(() => []));
  //       }
  //       if (active.has("youtube")) {
  //         jobs.push(api.youtubeSearch(q).then((r) => r.tracks).catch(() => []));
  //       }
  //       if (active.has("deezer")) {
  //         jobs.push(api.deezerSearch(q).then((r) => r.tracks).catch(() => []));
  //       }
  //       const lists = await Promise.all(jobs);
  //       if (!cancelled) setPluginTracks(lists.flat());
  //     } catch {
  //       if (!cancelled) setPluginTracks([]);
  //     }
  //   })();
  //   return () => {
  //     cancelled = true;
  //   };
  // }, [q, results]);
  // Merge plugin tracks into the main tracks list so they appear at the top
  // alongside Dapple Music catalogue results, not in a separate section.
  // DISABLED for now — plugins are "coming soon".
  const allTracks = useMemo(() => {
    if (!results) return [];
    return results.tracks;
  }, [results]);

  const visibleCount =
    (show("track") ? allTracks.length : 0) +
    (show("album") ? albums.length : 0) +
    (show("artist") ? artists.length : 0);

  const tracksSection = show("track") ? (
    <section key="tracks">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Tracks</h2>
        {allTracks.length > 1 && (
          <button
            onClick={() => playCollection(dedupeSongVersions(allTracks), 0)}
            className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-ink"
          >
            Play all
          </button>
        )}
      </div>
      {allTracks.length === 0 ? (
        <Empty title="No matches" hint={`Nothing found for “${q}”. Try a different spelling or mood.`} />
      ) : (
        <div className="grid grid-cols-1 gap-1 md:grid-cols-2 md:gap-x-6">
          {allTracks.map((t, i) => (
            <TrackRow
              key={t.id}
              track={t}
              index={i}
              onPlay={() => {
                const queue = dedupeSongVersions(allTracks, t.id);
                play(t, queue, queue.findIndex((x) => x.id === t.id));
              }}
            />
          ))}
        </div>
      )}
    </section>
  ) : null;

  const albumsSection =
    show("album") && albums.length > 0 ? (
      <section key="albums">
        <h2 className="mb-3 text-[15px] font-semibold">Albums</h2>
        <Shelf>
          {albums.map((a) => (
            <MediaCard
              key={a.id}
              item={a}
              onOpen={() => {
                const parts = a.id.split(":");
                navigate(parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${a.id}`);
              }}
            />
          ))}
        </Shelf>
      </section>
    ) : null;

  const artistsSection =
    show("artist") && artists.length > 0 ? (
      <section key="artists">
        <h2 className="mb-3 text-[15px] font-semibold">Artists</h2>
        <Shelf>
          {artists.map((a) => (
            <MediaCard
              key={a.id}
              item={a}
              onOpen={() => {
                const parts = a.id.split(":");
                navigate(parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${a.id}`);
              }}
            />
          ))}
        </Shelf>
      </section>
    ) : null;

  return (
    <div className="space-y-6">
      <div className="sticky top-[52px] z-10 -mx-4 bg-ink/85 px-4 py-2 backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none">
        <div className="flex items-center gap-2 rounded-xl border border-line bg-ink-2 px-3 py-2.5 focus-within:border-white/30">
          <SearchIcon size={16} className="text-mute" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              const v = e.target.value;
              setQ(v);
              // Show the spinner as soon as there's something to search for.
              setLoading(Boolean(v.trim()));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                const term = q.trim();
                if (term) {
                  setParams({ q: term }, { replace: true });
                  setLoading(true);
                  api
                    .search(term)
                    .then((r) => setResults(r))
                    .catch(() => setResults({ tracks: [], collections: [] }))
                    .finally(() => setLoading(false));
                }
              }
            }}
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
              <h2 className="mt-1 text-[22px] font-bold tracking-tight text-white">What are you in the mood for?</h2>
            </div>
            <p className="text-[11px] text-mute">Tap a lane</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WIDGETS.map((w) => {
              const Icon = w.icon;
              return (
                <button
                  key={w.title}
                  onClick={() => setQ(w.query)}
                  className={`group relative flex min-h-[128px] flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#111214] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#141518] active:scale-[0.99] ${w.hover}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/45">
                        {w.tag}
                      </span>
                      <p className="mt-2 text-[20px] font-bold leading-none tracking-tight text-white">{w.title}</p>
                      <p className="mt-1.5 text-[10.5px] leading-snug text-white/45">{w.sub}</p>
                    </div>
                    <Icon size={18} className={`shrink-0 ${w.accent}`} />
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-[10.5px] font-medium text-white/40 transition-colors group-hover:text-white/75">
                    <Play size={11} fill="currentColor" />
                    <span>Listen</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {results && (
        <>
          {/* Filter chips — tracks come first by default */}
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {([
              { id: "all", label: "All" },
              { id: "track", label: "Tracks" },
              { id: "album", label: "Albums" },
              { id: "artist", label: "Artists" },
            ] as const).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition ${
                    active
                      ? "border-white bg-white text-black"
                      : "border-white/10 bg-white/[0.04] text-white/65 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Section order: artist-intent searches put the artist first */}
          {filter === "all" && artistIntent ? (
            <>
              {artistsSection}
              {tracksSection}
              {albumsSection}
            </>
          ) : (
            <>
              {tracksSection}
              {albumsSection}
              {artistsSection}
            </>
          )}

          {visibleCount === 0 && (
            <Empty title="No matches" hint={`Nothing found for “${q}”. Try a different spelling or mood.`} />
          )}
        </>
      )}
    </div>
  );
}
