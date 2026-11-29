import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Play, Shuffle } from "lucide-react";
import type { GenreDetail } from "../../shared/types";
import { genreById } from "../../shared/genres";
import { api } from "../lib/api";
import { GENRE_ICONS } from "../lib/genre-icons";
import { collectionPath } from "../lib/paths";
import { usePlayer } from "../lib/store";
import { Empty, MediaCard, Shelf, Skeleton, TrackRow } from "../components/ui";

/** Revisiting a category inside this window is instant. */
const DETAIL_TTL = 5 * 60_000;
const detailCache = new Map<string, { at: number; data: GenreDetail }>();

/** Blend a hex colour into the dark page background. */
function tint(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return `rgba(255,255,255,${alpha})`;
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function SectionHead({
  title,
  sub,
  count,
}: {
  title: string;
  sub?: string;
  count?: number;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 px-0.5">
      <div>
        <h2 className="text-[18px] font-bold tracking-tight text-white">{title}</h2>
        {sub && <p className="mt-0.5 text-[11.5px] text-mute">{sub}</p>}
      </div>
      {count != null && (
        <span className="text-[10.5px] uppercase tracking-wider text-mute">{count}</span>
      )}
    </div>
  );
}

export default function GenrePage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const play = usePlayer((s) => s.play);
  const playCollection = usePlayer((s) => s.playCollection);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const shuffle = usePlayer((s) => s.shuffle);
  const meta = genreById(id);
  const passedCover = (location.state as { cover?: string } | null)?.cover;
  const [data, setData] = useState<GenreDetail | null>(() => {
    const hit = detailCache.get(id);
    return hit && Date.now() - hit.at < DETAIL_TTL ? hit.data : null;
  });
  const [cover, setCover] = useState<string | undefined>(passedCover);
  const [coverFailed, setCoverFailed] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const hit = detailCache.get(id);
    if (hit && Date.now() - hit.at < DETAIL_TTL) {
      setData(hit.data);
      const nextCover = hit.data.cover ?? passedCover;
      setCover(nextCover);
      setCoverFailed(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setData(null);
    setError(false);
    setCover(passedCover);
    setCoverFailed(false);

    api
      .genre(id)
      .then((genre) => {
        if (cancelled) return;
        detailCache.set(id, { at: Date.now(), data: genre });
        setData(genre);
        const nextCover = genre.cover ?? passedCover;
        setCover(nextCover);
        setCoverFailed(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [id, passedCover]);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/search");
  };

  if (!meta) {
    return (
      <div>
        <Empty title="Category not found" hint="That browse card doesn't exist." />
        <div className="flex justify-center">
          <button
            onClick={() => navigate("/search")}
            className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.08] hover:text-white"
          >
            Back to Browse
          </button>
        </div>
      </div>
    );
  }

  const shown = data ?? meta;
  const Icon = GENRE_ICONS[shown.id] ?? GENRE_ICONS.music;
  const [c0, c1] = shown.colors;
  const tracks = data?.tracks ?? [];
  const editorialCover = /c\.saavncdn\.com\/editorial\//.test(cover ?? "");
  const shufflePlay = () => {
    if (!tracks.length) return;
    if (!shuffle) toggleShuffle();
    playCollection(tracks, Math.floor(Math.random() * tracks.length));
  };

  return (
    <div className="space-y-8">
      {/* Hero */}
      <header className="relative overflow-hidden rounded-2xl border border-white/10">
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(135deg, ${c0} 0%, ${c1} 100%)` }}
        />
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />

        {/* A real cover, not a giant blurred backdrop. */}
        {cover && !coverFailed && (
          <div className="pointer-events-none absolute right-4 top-14 w-24 rotate-[8deg] overflow-hidden rounded-lg shadow-[0_18px_36px_-12px_rgba(0,0,0,0.75)] ring-1 ring-white/20 sm:hidden">
            <div className="aspect-square">
              <img
                src={cover}
                alt={shown.title}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setCoverFailed(true)}
                className={`h-full w-full object-cover ${editorialCover ? "origin-[center_68%] scale-[1.18]" : ""}`}
              />
            </div>
          </div>
        )}

        <button
          onClick={goBack}
          aria-label="Back"
          className="absolute left-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/25 text-white/80 backdrop-blur transition hover:bg-black/40 hover:text-white sm:left-5 sm:top-5"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="relative flex min-h-[310px] flex-col justify-end gap-6 px-5 pb-7 pt-16 sm:min-h-[370px] sm:flex-row sm:items-end sm:justify-between sm:px-9 sm:pb-9">
          <div className="min-w-0 max-w-2xl">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/80 backdrop-blur">
              <Icon size={12} />
              {shown.language ? `${shown.language} · Genre` : "Genre"}
            </span>
            <h1 className="mt-3 text-[46px] font-black leading-[0.92] tracking-[-0.04em] text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.35)] sm:text-[72px]">
              {shown.title}
            </h1>
            <p className="mt-3 max-w-xl text-[12.5px] leading-relaxed text-white/70 sm:text-[13.5px]">
              {shown.description}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={() => playCollection(tracks, 0)}
                disabled={!tracks.length}
                className="flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-ink transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-40"
              >
                <Play size={15} fill="currentColor" /> Play
              </button>
              <button
                onClick={shufflePlay}
                disabled={!tracks.length}
                className="flex h-10 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 text-[12.5px] font-semibold text-white/85 backdrop-blur transition hover:border-white/40 hover:bg-white/15 hover:text-white active:scale-[0.98] disabled:opacity-40"
              >
                <Shuffle size={15} /> Shuffle
              </button>
              {tracks.length > 0 && (
                <span className="text-[11px] text-white/60">{tracks.length} songs</span>
              )}
            </div>
          </div>

          {cover && !coverFailed ? (
            <div className="hidden shrink-0 sm:block">
              <div className="aspect-square w-[170px] rotate-[8deg] overflow-hidden rounded-xl shadow-[0_30px_60px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/20 transition-transform duration-500 hover:rotate-[4deg] lg:w-[210px]">
                <img
                  src={cover}
                  alt={shown.title}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setCoverFailed(true)}
                  className={`h-full w-full object-cover ${editorialCover ? "origin-[center_68%] scale-[1.18]" : ""}`}
                />
              </div>
            </div>
          ) : (
            <div className="hidden shrink-0 sm:block">
              <div
                className="grid aspect-square w-[170px] rotate-[8deg] place-items-center overflow-hidden rounded-xl shadow-[0_30px_60px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/20 lg:w-[210px]"
                style={{ background: `linear-gradient(160deg, ${c0} 0%, ${c1} 100%)` }}
              >
                <Icon size={56} strokeWidth={1.3} className="text-white/70" />
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Content with a soft colour wash that ties back to the hero */}
      <div className="relative space-y-9 pb-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-64"
          style={{ background: `linear-gradient(180deg, ${tint(c0, 0.16)} 0%, transparent 100%)` }}
        />

        {!data ? (
          error ? (
            <div className="relative">
              <Empty
                title="Couldn't load this category"
                hint="The catalog may be offline. Try another browse card."
              />
              <div className="flex justify-center">
                <button
                  onClick={() => navigate("/search")}
                  className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Back to Browse
                </button>
              </div>
            </div>
          ) : (
            <GenreBodySkeleton />
          )
        ) : (
          <>
            {data.tracks.length > 0 && (
              <section className="relative">
                <div className="mb-3 flex items-end justify-between gap-3 px-0.5">
                  <div>
                    <h2 className="text-[18px] font-bold tracking-tight text-white">
                      Popular in {data.title}
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-mute">
                      The tracks everyone has on repeat.
                    </p>
                  </div>
                  <button
                    onClick={() => playCollection(data.tracks, 0)}
                    className="shrink-0 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-[11.5px] font-semibold text-white/80 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    Play all
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1 md:grid-cols-2 md:gap-x-6">
                  {data.tracks.slice(0, 12).map((track, i) => (
                    <TrackRow
                      key={`${track.id}-${i}`}
                      track={track}
                      index={i}
                      onPlay={() => play(track, data.tracks, i)}
                    />
                  ))}
                </div>
              </section>
            )}

            {data.playlists.length > 0 && (
              <section className="relative min-w-0">
                <SectionHead
                  title={`${data.title} playlists`}
                  sub="Handpicked for this vibe"
                  count={data.playlists.length}
                />
                <Shelf>
                  {data.playlists.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      onOpen={() => navigate(collectionPath(item))}
                    />
                  ))}
                </Shelf>
              </section>
            )}

            {data.albums.length > 0 && (
              <section className="relative min-w-0">
                <SectionHead title="Albums & EPs" sub="Full records worth your time" count={data.albums.length} />
                <Shelf>
                  {data.albums.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      onOpen={() => navigate(collectionPath(item))}
                    />
                  ))}
                </Shelf>
              </section>
            )}

            {data.artists.length > 0 && (
              <section className="relative min-w-0">
                <SectionHead title="Artists" sub="The voices behind the sound" count={data.artists.length} />
                <Shelf>
                  {data.artists.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      onOpen={() => navigate(collectionPath(item))}
                    />
                  ))}
                </Shelf>
              </section>
            )}

            {data.tracks.length === 0 &&
              data.playlists.length === 0 &&
              data.albums.length === 0 &&
              data.artists.length === 0 && (
                <Empty
                  title="Nothing here yet"
                  hint="This category has no tracks right now. Try another one."
                />
              )}
          </>
        )}
      </div>
    </div>
  );
}

function GenreBodySkeleton() {
  return (
    <div className="relative space-y-8">
      <div>
        <Skeleton className="mb-3 h-5 w-48" />
        <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      </div>
      <div>
        <Skeleton className="mb-3 h-5 w-36" />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-36 shrink-0 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
