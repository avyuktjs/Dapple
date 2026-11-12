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
import { artworkVariant, Artwork, DragScroller, HScroller, Skeleton } from "../components/ui";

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
  const history = usePlayer((s) => s.history);
  const navigate = useNavigate();
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);

  useEffect(() => { api.home().then(setData).catch(() => setError(true)); }, []);

  const tracks = useMemo(() => data?.sections.flatMap((s) => s.tracks) ?? [], [data]);
  const dayIndex = Math.floor(Date.now() / 86_400_000);
  const hero = data?.sections.length ? data.sections[dayIndex % data.sections.length] : undefined;
  const heroTrack = hero?.tracks[0];

  const recentTracks = useMemo(
    () => Array.from(new Map(history.map((h) => [h.track.id, h.track])).values()).slice(0, 12),
    [history],
  );
  const suggested = tracks.slice(8, 20).length >= 4 ? tracks.slice(8, 20) : tracks.slice(0, 12);
  const weeklyPlaylists = rotate(data?.playlists ?? [], Math.floor(dayIndex / 7));
  const trendingTracks = tracks.slice(0, 10);

  const isIndian =
    (navigator.language || "").toLowerCase().startsWith("hi") ||
    Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Kolkata";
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/6 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-white/60 backdrop-blur-sm">
              <Sparkles size={10} />
              Featured today
            </span>
            <h1
              className="mt-3 font-bold leading-none tracking-tight text-white"
              style={{ fontSize: "clamp(32px, 5vw, 62px)", letterSpacing: "-0.04em" }}
            >
              {hero?.title ?? "Your daily mix"}
            </h1>
            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-white/50">
              Fresh picks, favourite voices, and music for every mood — curated just for you.
            </p>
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
          {orderedLangs.map((lang) => (
            <button
              key={lang}
              onClick={() => navigate(`/search?q=${encodeURIComponent(lang)}`)}
              className="shrink-0 rounded-full border border-white/15 bg-white/6 px-4 py-1.5 text-[12px] font-semibold text-white/70 backdrop-blur-sm transition hover:bg-white/14 hover:text-white"
            >
              {lang}
            </button>
          ))}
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
                onPlay={(t) => play(t, recentTracks, i)}
              />
            ))}
          </HScroller>
        </section>
      )}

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
                onPlay={(t) => play(t, trendingTracks, i)}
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
            title="Featured this week"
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
              <SuggestRow
                key={`${track.id}-${i}`}
                track={track}
                onPlay={(t) => play(t, suggested, i)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ── Language playlist sections ── */}
      {orderedLangs.map((lang) => {
        const playlists = data.languagePlaylists?.[lang] ?? weeklyPlaylists;
        if (!playlists.length) return null;
        return (
          <section key={lang}>
            <SectionLabel
              icon={<Music2 size={15} />}
              title={`${lang} playlists`}
              action={() => navigate(`/search?q=${encodeURIComponent(lang)}`)}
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
    <button
      onClick={() => onPlay(track)}
      className="group w-[140px] shrink-0 text-left sm:w-[156px]"
    >
      <div className="relative overflow-hidden rounded-xl" style={{ aspectRatio: "1" }}>
        <Artwork src={track.artwork} alt={track.title} className="h-full w-full transition duration-500 ease-out group-hover:scale-[1.03]" rounded="rounded-none" />
        <div className="pointer-events-none absolute inset-0 bg-black/0 transition duration-300 group-hover:bg-black/25" />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-11 w-11 scale-90 place-items-center rounded-full border border-white/25 bg-black/35 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100">
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </div>
        </div>
      </div>
      <p className="mt-2 truncate text-[12px] font-medium text-white/50">{track.artist}</p>
      <p className="truncate text-[14px] font-semibold leading-tight text-white">{track.title}</p>
    </button>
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
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/30 opacity-0 transition hover:bg-white/8 hover:text-white group-hover:opacity-100"
        aria-label="Add to queue"
      >
        <ListPlus size={15} />
      </button>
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
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/30 opacity-0 transition hover:bg-white/8 hover:text-white group-hover:opacity-100"
        aria-label="Add to queue"
      >
        <ListPlus size={15} />
      </button>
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
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="grid h-11 w-11 scale-90 place-items-center rounded-full border border-white/25 bg-black/35 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100">
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </div>
        </div>
      </div>
      <p className="mt-2 truncate text-[11px] font-semibold uppercase tracking-widest text-white/35">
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
