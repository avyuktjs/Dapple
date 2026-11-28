import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  ListPlus,
  Play,
  Search,
  TrendingUp,
  Flame,
  Sparkles,
  Clock,
  Music2,
} from "lucide-react";
import type { Collection, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { artworkVariant, Artwork, DragScroller, HScroller, Skeleton, TrackOptionsMenuButton } from "../components/ui";
import { ForYou } from "../components/ForYou";

interface HomeData {
  sections: { id: string; title: string; tracks: Track[] }[];
  playlists: Collection[];
  languagePlaylists?: Record<string, Collection[]>;
}

function rotate<T>(items: T[], offset: number): T[] {
  if (!items.length) return items;
  const start = offset % items.length;
  return [...items.slice(start), ...items.slice(0, start)];
}

function uniqueArtists(tracks: Track[]) {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    const n = t.artist.trim().toLowerCase();
    if (!n || seen.has(n)) return false;
    seen.add(n);
    return true;
  });
}

function collectionUrl(id: string) {
  const parts = id.split(":");
  return parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${id}`;
}

export default function HomePage() {
  const [data, setData] = useState<HomeData | null>(null);

  const [error, setError] = useState(false);
  const [lang, setLang] = useState<string | null>(null);
  const [langTracks, setLangTracks] = useState<Track[] | null>(null);
  const [langLoading, setLangLoading] = useState(false);
  const history = usePlayer((s) => s.history);
  const navigate = useNavigate();
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);

  useEffect(() => { api.home().then(setData).catch((e) => { console.error("HOME FAIL", e); setError(true); }); }, []);

  /* Load the selected language's feed — chips switch the page, not the route */
  useEffect(() => {
    if (!lang) {
      setLangTracks(null);
      setLangLoading(false);
      return;
    }
    let cancelled = false;
    setLangLoading(true);
    api
      .charts(lang.toLowerCase(), 30)
      .then((r) => {
        if (!cancelled) setLangTracks(r.tracks ?? []);
      })
      .catch(() => {
        if (!cancelled) setLangTracks([]);
      })
      .finally(() => {
        if (!cancelled) setLangLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const isIndian =
    (navigator.language || "").toLowerCase().startsWith("hi") ||
    /asia\/(kolkata|calcutta)/i.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const defaultLanguage = isIndian ? "hindi" : "english";
  // JioSaavn's global "Trending" feed interleaves languages. Filter it to one
  // language so the main page stays consistent; chips switch languages below.
  const tracks = useMemo(
    () => (data?.sections[0]?.tracks ?? []).filter((t) => (t.language || defaultLanguage) === defaultLanguage),
    [data, defaultLanguage],
  );
  const dayIndex = Math.floor(Date.now() / 86_400_000);
  const activeTracks = useMemo(() => {
    const source = lang && langTracks ? langTracks : tracks;
    const seen = new Set<string>();
    return source.filter((t) => {
      const key = t.id || `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [lang, langTracks, tracks]);
  // Rotate the feed by the hour so the top of Trending isn't the same song on
  // every visit, while still drawing only from this language's popular tracks.
  const displayTracks = activeTracks.length
    ? rotate(activeTracks, Math.floor(Date.now() / 3_600_000) % activeTracks.length)
    : activeTracks;
  /* When a language chip is picked, the ENTIRE page switches to that language —
     hero, trending, suggested tracks and featured playlists included. */
  const langPlaylists = lang ? (data?.languagePlaylists?.[lang] ?? []) : undefined;
  const hero = lang
    ? langTracks && langTracks.length
      ? { id: `lang-${lang}`, title: `${lang} Charts`, tracks: displayTracks }
      : undefined
    : tracks.length
      ? { id: "trending", title: "Trending", tracks: displayTracks }
      : undefined;
  const heroTrack = hero?.tracks[0];
  /* Honest sub-line: actual top artists in the hero charts right now —
     not invented marketing prose. Built from the first 6 hero tracks. */
  const heroArtists = useMemo(() => {
    if (!hero?.tracks) return "";
    const seen = new Set<string>();
    const names: string[] = [];
    for (const t of hero.tracks.slice(0, 8)) {
      const first = (t.artist ?? "").split(",")[0].trim();
      const key = first.toLowerCase();
      if (first && !seen.has(key)) {
        seen.add(key);
        names.push(first);
      }
      if (names.length >= 4) break;
    }
    return names.join("  ·  ");
  }, [hero]);

  const recentTracks = useMemo(
    () => Array.from(new Map(history.map((h) => [h.track.id, h.track])).values()).slice(0, 12),
    [history],
  );
  const trendingTracks = displayTracks.slice(0, 10);
  const trendingIds = new Set(trendingTracks.map((t) => t.id));
  const recentIds = new Set(recentTracks.map((t) => t.id));
  // Suggestions continue after the trending block and skip anything already
  // played recently, so the same song never appears twice on the page.
  const suggested = displayTracks
    .filter((t) => !trendingIds.has(t.id) && !recentIds.has(t.id))
    .slice(0, 12);

  const weeklyPlaylists = rotate(langPlaylists ?? data?.playlists ?? [], Math.floor(dayIndex / 7));

  const orderedLangs = isIndian
    ? ["Hindi", "English", "Telugu", "Tamil"]
    : ["English", "Hindi", "Telugu", "Tamil"];

  if (error)
    return (
      <div className="mt-16 rounded-2xl border border-line p-6 text-sm text-white/50">
        Couldn't load music right now.
      </div>
    );
  if (!data) return <HomeSkeleton />;

  /* Language selected but its feed hasn't loaded yet */
  if (lang && langTracks === null)
    return (
      <div className="pb-10 space-y-12">
        <div className="grid place-items-center rounded-2xl border border-line py-28 text-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-white/80" />
            <p className="text-[13px] text-white/50">Loading {lang} charts…</p>
          </div>
        </div>
      </div>
    );

  return (
    <div className="pb-10 space-y-12">
      {/* ── Hero ── */}
      <section className="relative overflow-hidden rounded-2xl" style={{ minHeight: 380 }}>
        {/* Background: blurred artwork */}
        {heroTrack?.artwork && (
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `url(${artworkVariant(heroTrack.artwork, 150)})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(32px) brightness(0.35) saturate(1.2)",
              transform: "scale(1.1)",
            }}
          />
        )}
        {/* Dark gradient overlay */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(135deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.42) 50%, rgba(0,0,0,0.68) 100%)",
          }}
        />
        {/* Border */}
        <div className="absolute inset-0 rounded-2xl" style={{ border: "1px solid rgba(255,255,255,0.08)" }} />

        <div className="relative z-10 flex flex-col justify-between gap-8 p-7 md:flex-row md:items-end md:p-10">
          {/* Left: headline */}
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.28em] text-white/45 backdrop-blur-sm">
              <span aria-hidden className="h-1 w-1 rounded-full bg-accent shadow-[0_0_8px_rgba(127,150,238,0.9)]" />
              Top charts
            </span>
            <h1
              className="mt-3 font-bold leading-none tracking-tight text-white"
              style={{ fontSize: "clamp(32px, 5vw, 62px)", letterSpacing: "-0.04em" }}
            >
              {hero?.title ?? "Your daily mix"}
            </h1>
            {heroArtists && (
              <p className="mt-3 max-w-md text-[12.5px] leading-relaxed text-white/55">
                {heroArtists}
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={() => hero && playCollection(hero.tracks, 0)}
                className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-bold text-black transition hover:scale-105 hover:bg-white/90 active:scale-95"
              >
                <Play size={14} fill="currentColor" /> Play all
              </button>
              <button
                onClick={() => navigate("/search")}
                className="flex items-center gap-2 rounded-full border border-white/20 bg-white/6 px-5 py-2.5 text-[13px] font-semibold text-white/80 backdrop-blur-sm transition hover:bg-white/12"
              >
                <Search size={13} /> Discover more
              </button>
            </div>
          </div>

          {/* Right: stacked artwork cards */}
          <div className="relative hidden shrink-0 md:block" style={{ width: 200, height: 160 }}>
            {(hero?.tracks ?? []).slice(0, 4).map((t, i) => (
              <button
                key={t.id}
                onClick={() => hero && playCollection(hero.tracks, i)}
                className="absolute overflow-hidden rounded-xl shadow-2xl shadow-black/60 transition hover:scale-105"
                style={{
                  width: 90,
                  height: 90,
                  top: i < 2 ? 0 : 74,
                  left: i % 2 === 0 ? 0 : 104,
                  border: "1px solid rgba(255,255,255,0.1)",
                  zIndex: i,
                }}
              >
                <Artwork src={t.artwork} alt={t.title} className="h-full w-full" rounded="rounded-none" eager />
              </button>
            ))}
          </div>
        </div>

        {/* Language mood chips */}
        <DragScroller className="relative z-10 flex cursor-grab select-none gap-2 overflow-x-auto px-7 pb-7 no-scrollbar active:cursor-grabbing md:px-10 md:pb-10">
          {([null, ...orderedLangs] as (string | null)[]).map((l) => {
            const active = lang === l;
            return (
              <button
                key={l ?? "all"}
                onClick={() => setLang((cur) => (cur === l ? null : l))}
                aria-pressed={active}
                className={`shrink-0 rounded-full border px-4 py-1.5 text-[12px] font-semibold backdrop-blur-sm transition ${
                  active
                    ? "border-white bg-white text-black"
                    : "border-white/15 bg-white/6 text-white/70 hover:border-white/30 hover:bg-white/12 hover:text-white"
                }`}
              >
                {l ?? "All"}
              </button>
            );
          })}
        </DragScroller>
      </section>

      {/* ── Recently played ── */}
      {recentTracks.length > 0 && (
        <section>
          <SectionLabel
            icon={<Clock size={15} />}
            title="Recently played"
            action={() => navigate("/library?tab=history")}
          />
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {recentTracks.map((track, i) => (
              <TrackCard
                key={`${track.id}-${i}`}
                track={track}
                onPlay={(t) => play(t)}
              />
            ))}
          </HScroller>
        </section>
      )}

      <ForYou language={lang} />

      {/* ── Trending now ── */}
      {trendingTracks.length > 0 && (
        <section>
          <SectionLabel icon={<Flame size={15} />} title="Trending now" />
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {trendingTracks.map((track, i) => (
              <TrendRow
                key={`${track.id}-${i}`}
                track={track}
                rank={i + 1}
                onPlay={(t) => play(t)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ── Featured playlists this week ── */}
      {weeklyPlaylists.length > 0 && (
        <section>
          <SectionLabel
            icon={<TrendingUp size={15} />}
            title={lang ? `${lang} picks` : "Featured this week"}
            action={() => navigate("/search")}
          />
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {weeklyPlaylists.slice(0, 16).map((pl) => (
              <PlaylistCard
                key={pl.id}
                playlist={pl}
                onOpen={() => navigate(collectionUrl(pl.id))}
              />
            ))}
          </HScroller>
        </section>
      )}

      {/* ── Suggested for you ── */}
      {suggested.length > 0 && (
        <section>
          <SectionLabel icon={<Sparkles size={15} />} title="Suggested for you" />
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {suggested.map((track, i) => (
              <SuggestRow key={`${track.id}-${i}`} track={track} onPlay={(t) => play(t)} />
            ))}
          </div>
        </section>
      )}

      {/* ── Language playlist sections ── */}
      {(lang ? [lang] : orderedLangs).map((language) => {
        const playlists = data.languagePlaylists?.[language] ?? (lang ? [] : weeklyPlaylists);
        if (!playlists.length) return null;
        return (
          <section key={language}>
            <SectionLabel
              icon={<Music2 size={15} />}
              title={`${language} playlists`}
              action={() => navigate(`/search?q=${encodeURIComponent(language)}`)}
            />
            <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
              {rotate(playlists, dayIndex).slice(0, 14).map((pl) => (
                <PlaylistCard
                  key={pl.id}
                  playlist={pl}
                  onOpen={() => navigate(collectionUrl(pl.id))}
                />
              ))}
            </HScroller>
          </section>
        );
      })}
    </div>
  );
}

/* ── Section label ── */
function SectionLabel({
  title,
  action,
  icon,
}: {
  title: string;
  action?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-white">
        {icon && <span className="text-white/40">{icon}</span>}
        {title}
      </h2>
      {action && (
        <button
          onClick={action}
          className="flex items-center gap-0.5 text-[12px] text-white/45 transition hover:text-white"
        >
          See all <ChevronRight size={13} />
        </button>
      )}
    </div>
  );
}

/* ── Track card (horizontal scroll) ── */
function TrackCard({
  track,
  onPlay,
}: {
  track: Track;
  onPlay: (t: Track) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPlay(track)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPlay(track); } }}
      className="group w-[140px] shrink-0 cursor-pointer text-left sm:w-[156px]"
    >
      <div className="relative overflow-hidden rounded-xl" style={{ aspectRatio: "1" }}>
        <Artwork src={track.artwork} alt={track.title} className="h-full w-full transition duration-500 ease-out group-hover:scale-[1.03]" rounded="rounded-none" />
        <div className="pointer-events-none absolute inset-0 bg-black/0 transition duration-300 group-hover:bg-black/25" />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-11 w-11 scale-90 place-items-center rounded-full border border-white/25 bg-black/35 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100">
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </div>
        </div>
        {/* Three-dots menu — always visible */}
        <div
          className="absolute right-1.5 top-1.5 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <TrackOptionsMenuButton
            track={track}
            queue={[track]}
            index={0}
            compact
            className="rounded-full bg-black/45 backdrop-blur-md hover:bg-black/60"
          />
        </div>
      </div>
      <p className="mt-2 truncate text-[12px] font-medium text-white/50">{track.artist}</p>
      <p className="truncate text-[14px] font-semibold leading-tight text-white">{track.title}</p>
    </div>
  );
}

/* ── Trending row (numbered list) ── */
function TrendRow({
  track,
  rank,
  onPlay,
}: {
  track: Track;
  rank: number;
  onPlay: (t: Track) => void;
}) {
  const enqueue = usePlayer((s) => s.enqueue);
  return (
    <div className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/5">
      <span
        className="w-5 shrink-0 text-center text-[13px] font-bold tabular-nums"
        style={{ color: rank <= 3 ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.25)" }}
      >
        {rank}
      </span>
      <button onClick={() => onPlay(track)} className="shrink-0">
        <Artwork src={track.artwork} alt={track.title} className="h-10 w-10" rounded="rounded-lg" size={150} />
      </button>
      <button onClick={() => onPlay(track)} className="min-w-0 flex-1 text-left">
        <p className="truncate text-[13px] font-semibold leading-tight text-white">{track.title}</p>
        <p className="truncate text-[11px] text-white/40">{track.artist}</p>
      </button>
      <button
        onClick={() => enqueue(track)}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/30 opacity-70 transition hover:bg-white/8 hover:text-white hover:opacity-100"
        aria-label="Add to queue"
      >
        <ListPlus size={15} />
      </button>
      <TrackOptionsMenuButton track={track} queue={[track]} index={0} compact className="shrink-0" />
    </div>
  );
}

/* ── Suggest row ── */
function SuggestRow({
  track,
  onPlay,
}: {
  track: Track;
  onPlay: (t: Track) => void;
}) {
  const enqueue = usePlayer((s) => s.enqueue);
  return (
    <div className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/5">
      <button onClick={() => onPlay(track)} className="shrink-0">
        <Artwork src={track.artwork} alt={track.title} className="h-11 w-11" rounded="rounded-lg" size={150} />
      </button>
      <button onClick={() => onPlay(track)} className="min-w-0 flex-1 text-left">
        <p className="truncate text-[13.5px] font-semibold leading-tight text-white">{track.title}</p>
        <p className="truncate text-[11.5px] text-white/40">{track.artist}</p>
      </button>
      <button
        onClick={() => enqueue(track)}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/30 opacity-70 transition hover:bg-white/8 hover:text-white hover:opacity-100"
        aria-label="Add to queue"
      >
        <ListPlus size={15} />
      </button>
      <TrackOptionsMenuButton track={track} queue={[track]} index={0} compact className="shrink-0" />
    </div>
  );
}

/* ── Playlist card ── */
function PlaylistCard({
  playlist,
  onOpen,
}: {
  playlist: Collection;
  onOpen: () => void;
}) {
  return (
    <button
      onClick={onOpen}
      className="group w-[150px] shrink-0 text-left sm:w-[164px]"
    >
      <div className="relative overflow-hidden rounded-xl" style={{ aspectRatio: "1" }}>
        <Artwork
          src={playlist.artwork}
          alt={playlist.title}
          className="h-full w-full transition duration-500 ease-out group-hover:scale-[1.03]"
          rounded="rounded-none"
        />
        <div className="pointer-events-none absolute inset-0 bg-black/0 transition duration-300 group-hover:bg-black/25" />
      </div>
      <p className="mt-2 truncate text-[11px] font-semibold uppercase tracking-widest text-white/70">
        {playlist.subtitle ?? "Playlist"}
      </p>
      <p className="truncate text-[14px] font-semibold leading-tight text-white">{playlist.title}</p>
    </button>
  );
}

/* ── Skeleton ── */
function HomeSkeleton() {
  return (
    <div className="space-y-10 pb-8">
      <Skeleton className="h-[360px] w-full rounded-2xl" />
      <div>
        <Skeleton className="mb-4 h-5 w-40" />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-40 shrink-0 rounded-xl" />
          ))}
        </div>
      </div>
      <div>
        <Skeleton className="mb-4 h-5 w-32" />
        <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
