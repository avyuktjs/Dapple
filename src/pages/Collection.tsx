import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Play, Shuffle, ArrowLeft } from "lucide-react";
import type { Collection, CollectionDetail } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Artwork, Empty, HScroller, Skeleton, TrackRow } from "../components/ui";
import { fmtLong } from "../lib/format";

const compact = new Intl.NumberFormat("en", { notation: "compact" });

export default function CollectionPage() {
  const { id = "", type } = useParams();
  const resolvedId = type ? `jiosaavn:${type}:${id}` : id;
  const [data, setData] = useState<CollectionDetail | null>(null);
  const [error, setError] = useState(false);
  const { play, playCollection, toggleShuffle, shuffle } = usePlayer();
  const navigate = useNavigate();

  useEffect(() => {
    setData(null);
    setError(false);
    api
      .collection(resolvedId)
      .then(setData)
      .catch(() => setError(true));
  }, [resolvedId]);

  if (error) return <Empty title="Could not load this collection" hint="It may have been removed upstream." />;

  if (!data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-56 w-full rounded-3xl" />
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      </div>
    );
  }

  const isArtist = data.kind === "artist";
  const total = data.tracks.reduce((sum, t) => sum + t.duration, 0);
  const followers = data.meta?.followers;

  const badges: string[] = [];
  if (followers) badges.push(`${compact.format(followers)} followers`);
  if (data.meta?.language) badges.push(data.meta.language);
  if (data.trackCount) badges.push(`${data.trackCount} songs`);
  if (!isArtist && total) badges.push(fmtLong(total));

  return (
    <div className="space-y-7">
      {/* hero */}
      <header className="relative overflow-hidden rounded-3xl border border-white/10 [contain:paint]">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {data.artwork && (
            <img
              src={data.artwork}
              alt=""
              className="absolute inset-0 h-full w-full object-cover blur-[120px] saturate-[1.6] brightness-[0.42] scale-110"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a0a0c]/95 via-[#0a0a0c]/60 to-[#0a0a0c]/15" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0c]/95 via-transparent to-transparent" />
        </div>

        <button
          onClick={() => navigate(-1)}
          className="absolute left-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/30 text-white/80 backdrop-blur transition hover:bg-black/50 hover:text-white"
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="relative flex flex-col items-center gap-5 px-6 pb-7 pt-12 text-center sm:flex-row sm:items-end sm:gap-8 sm:px-8 sm:pb-8 sm:pt-16 sm:text-left">
          <Artwork
            src={data.artwork}
            alt={data.title}
            rounded={isArtist ? "rounded-full" : "rounded-2xl"}
            className="h-36 w-36 shrink-0 object-cover shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/15 sm:h-48 sm:w-48"
          />
          <div className="min-w-0 pb-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/60">
              {isArtist ? "Artist" : data.kind}
            </p>
            <h1 className="mt-2 inline-flex max-w-3xl items-center justify-center gap-2 text-[30px] font-black leading-[1.02] tracking-[-0.04em] text-white sm:justify-start sm:text-[42px] lg:text-[54px]">
              <span className="truncate">{data.title}</span>
              {data.meta?.verified && (
                <span title="Verified artist" aria-label="Verified artist" className="inline-flex shrink-0 self-center">
                  <svg viewBox="0 0 24 24" className="h-[0.72em] w-[0.72em] min-h-[20px] min-w-[20px] max-h-[34px] max-w-[34px]" aria-hidden="true">
                    <path
                      fill="#1d9bf0"
                      d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.34 2.19c-1.39-.46-2.9-.2-3.91.81s-1.27 2.52-.81 3.91c-1.31.67-2.19 1.91-2.19 3.34s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.67-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
                    />
                    <path
                      fill="#fff"
                      d="M10.5 16.2l-3.3-3.3 1.4-1.4 1.9 1.9 5-5 1.4 1.4z"
                    />
                  </svg>
                </span>
              )}
            </h1>
            {badges.length > 0 && (
              <p className="mt-3 text-[12px] font-medium text-white/55">
                {badges.join(" · ")}
              </p>
            )}
            {data.description && (
              <p className="mt-2.5 line-clamp-2 max-w-2xl text-[12.5px] leading-relaxed text-white/50">
                {data.description}
              </p>
            )}

            <div className="mt-5 flex items-center justify-center gap-3 sm:justify-start">
              <button
                onClick={() => playCollection(data.tracks, 0)}
                disabled={!data.tracks.length}
                className="flex h-11 items-center gap-2 rounded-full bg-white pl-4 pr-6 text-[13px] font-bold text-ink transition hover:scale-[1.03] active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
              >
                <Play size={16} fill="currentColor" /> Play
              </button>
              <button
                onClick={() => {
                  if (!shuffle) toggleShuffle();
                  const start = Math.floor(Math.random() * data.tracks.length);
                  playCollection(data.tracks, start);
                }}
                disabled={!data.tracks.length}
                aria-label="Shuffle play"
                className="grid h-11 w-11 place-items-center rounded-full border border-white/20 text-white/80 transition hover:border-white/40 hover:text-white active:scale-95 disabled:opacity-40"
              >
                <Shuffle size={17} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* shelves */}
      {(
        [
          { title: "Albums", items: data.albums ?? [] },
          { title: "EPs", items: data.eps ?? [] },
          { title: "Singles", items: data.singles ?? [] },
        ] as { title: string; items: Collection[] }[]
      )
        .filter((s) => s.items.length > 0)
        .map((shelf) => (
          <section key={shelf.title} className="min-w-0">
            <div className="mb-2.5 flex items-baseline justify-between px-1">
              <h2 className="text-[15px] font-semibold tracking-tight">{shelf.title}</h2>
              <p className="text-[10.5px] uppercase tracking-wider text-mute">{shelf.items.length}</p>
            </div>
            <HScroller className="no-scrollbar -mx-2 flex gap-3 overflow-x-auto px-2 pb-2">
              {shelf.items.map((c) => (
                <button
                  key={c.id}
                  onClick={() => navigate(`/collection/album/${c.id.split(":").pop()}`)}
                  className="group w-[150px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-1 md:w-[164px]"
                >
                  <div className="relative overflow-hidden rounded-xl">
                    <Artwork
                      src={c.artwork}
                      alt={c.title}
                      className="aspect-square w-full ring-1 ring-white/10 transition duration-500 ease-out group-hover:scale-[1.03]"
                      rounded="rounded-xl"
                    />
                    <span className="pointer-events-none absolute inset-0 bg-black/0 transition duration-300 group-hover:bg-black/25" />
                    <span className="pointer-events-none absolute inset-0 grid place-items-center">
                      <span className="grid h-11 w-11 scale-90 place-items-center rounded-full border border-white/25 bg-black/35 text-white opacity-0 shadow-xl backdrop-blur-md transition-all duration-300 group-hover:scale-100 group-hover:opacity-100">
                        <Play size={18} fill="currentColor" className="ml-0.5" />
                      </span>
                    </span>
                  </div>
                  <p className="mt-2 truncate text-[12.5px] font-medium">{c.title}</p>
                  <p className="truncate text-[10.5px] text-mute">
                    {[c.subtitle, c.trackCount ? `${c.trackCount} songs` : null].filter(Boolean).join(" • ")}
                  </p>
                </button>
              ))}
            </HScroller>
          </section>
        ))}

      {/* songs */}
      {data.tracks.length > 0 && (
        <section>
          <div className="mb-2.5 flex items-baseline justify-between px-1">
            <h2 className="text-[15px] font-semibold tracking-tight">Top songs</h2>
            <p className="text-[10.5px] uppercase tracking-wider text-mute">{data.tracks.length}</p>
          </div>
          <div className="grid grid-cols-1 gap-1 md:grid-cols-2 md:gap-x-6">
            {data.tracks.map((t, i) => (
              <TrackRow key={`${t.id}-${i}`} track={t} index={i} onPlay={() => play(t, data.tracks, i)} />
            ))}
          </div>
        </section>
      )}

      {data.tracks.length === 0 && !(data.albums ?? []).length && !(data.eps ?? []).length && !(data.singles ?? []).length && (
        <Empty title="This collection is empty" />
      )}
    </div>
  );
}
