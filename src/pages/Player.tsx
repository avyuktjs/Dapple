import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { ArtistName, Artwork, Empty, Skeleton } from "../components/ui";
import { fmtTime } from "../lib/format";

/**
 * Deep link: /player/<trackId> opens a full-screen player for the track.
 * Works both for full ids (`jiosaavn:BhKP6P-H`) and bare ones (`BhKP6P-H`).
 */
export default function PlayerPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [track, setTrack] = useState<Track | null>(null);
  const [notFound, setNotFound] = useState(false);

  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const favorites = usePlayer((s) => s.favorites);
  const current = usePlayer((s) => s.current);

  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const seek = usePlayer((s) => s.seek);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const toggleFavorite = usePlayer((s) => s.toggleFavorite);
  const setShowNowPlaying = usePlayer((s) => s.setShowNowPlaying);

  useEffect(() => {
    const raw = decodeURIComponent(id);
    const full = raw.includes(":") ? raw : `jiosaavn:${raw}`;
    setTrack(null);
    setNotFound(false);
    api
      .track(full)
      .then((t) => {
        setTrack(t);
        // Put the track in the player without starting playback yet.
        usePlayer.setState({ current: t, queue: [t], index: 0, autoplayFrom: null });
      })
      .catch(() => setNotFound(true));
  }, [id]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (notFound) return <Empty title="Could not load this track" hint="It may have been removed upstream." />;
  if (!track) {
    return (
      <div className="grid min-h-[70vh] place-items-center">
        <div className="flex w-64 flex-col items-center gap-3">
          <Skeleton className="h-56 w-56 rounded-2xl" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
      </div>
    );
  }

  const liked = favorites.some((t) => t.id === track.id);
  const shown = current?.id === track.id ? current : track;
  const total = duration || shown.duration || 0;
  const pct = total > 0 ? Math.min(100, (position / total) * 100) : 0;
  const volPct = (muted ? 0 : volume) * 100;

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-[#080808] text-white">
      {/* Ambient background — blurred artwork with wash + vignette */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {shown.artwork && (
          <img
            src={shown.artwork}
            alt=""
            className="absolute -inset-[12%] h-[124%] w-[124%] scale-[1.2] object-cover blur-[100px] saturate-[2] brightness-[0.8]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/85" />
      </div>

      <div className="relative z-10 flex h-full flex-col px-6 pb-6 pt-5">
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="grid h-11 w-11 place-items-center rounded-full bg-black/30 text-white/85 backdrop-blur-md transition hover:bg-black/45 hover:text-white active:scale-95"
          >
            <ArrowLeft size={20} />
          </button>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">Now Playing</p>
          <button
            onClick={() => setShowNowPlaying(true)}
            aria-label="Open queue"
            className="grid h-11 w-11 place-items-center rounded-full bg-black/30 text-white/85 backdrop-blur-md transition hover:bg-black/45 hover:text-white active:scale-95"
          >
            <ListMusic size={19} />
          </button>
        </div>

        {/* Artwork + copy */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 py-6">
          <div className="w-full max-w-[320px]">
            <Artwork
              src={shown.artwork}
              alt={shown.title}
              eager
              size={500}
              rounded="rounded-3xl"
              className="aspect-square w-full shadow-[0_30px_80px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
            />
          </div>

          <div className="w-full max-w-[340px] text-center">
            <h1 className="truncate text-[26px] font-extrabold leading-tight tracking-tight text-white">
              {shown.title}
            </h1>
            <p className="mt-1.5 truncate text-[15px] text-white/70">
              <ArtistName
                track={shown}
                onNavigate={() => navigate(-1)}
                className="transition hover:text-white hover:underline underline-offset-2"
              />
              {shown.album ? <span className="text-white/45">{` — ${shown.album}`}</span> : null}
            </p>
          </div>
        </div>

        {/* Progress */}
        <div className="shrink-0">
          <input
            type="range"
            min={0}
            max={total || 0}
            step={0.5}
            value={Math.min(position, total || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Seek"
            className="np-seek w-full"
            style={{
              background: `linear-gradient(90deg, rgba(255,255,255,0.9) ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
            }}
          />
          <div className="mt-1 flex justify-between text-[11px] tabular-nums text-white/50">
            <span>{fmtTime(position)}</span>
            <span>-{fmtTime(Math.max(0, total - position))}</span>
          </div>
        </div>

        {/* Transport */}
        <div className="mt-5 flex shrink-0 items-center justify-center gap-9">
          <button
            onClick={toggleShuffle}
            aria-label="Shuffle"
            className={`grid h-10 w-10 place-items-center rounded-full transition active:scale-95 ${
              shuffle ? "text-white" : "text-white/35 hover:text-white/70"
            }`}
          >
            <Shuffle size={19} />
          </button>
          <button
            onClick={prev}
            aria-label="Previous"
            className="grid h-11 w-11 place-items-center text-white/90 transition hover:text-white active:scale-95"
          >
            <SkipBack size={26} fill="currentColor" />
          </button>
          <button
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
            className="grid h-16 w-16 place-items-center rounded-full bg-white text-black shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition hover:scale-105 active:scale-95"
          >
            {playing ? (
              <Pause size={30} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={30} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />
            )}
          </button>
          <button
            onClick={() => next()}
            aria-label="Next"
            className="grid h-11 w-11 place-items-center text-white/90 transition hover:text-white active:scale-95"
          >
            <SkipForward size={26} fill="currentColor" />
          </button>
          <button
            onClick={cycleRepeat}
            aria-label="Repeat"
            className={`grid h-10 w-10 place-items-center rounded-full transition active:scale-95 ${
              repeat !== "off" ? "text-white" : "text-white/35 hover:text-white/70"
            }`}
          >
            {repeat === "one" ? <Repeat1 size={19} /> : <Repeat size={19} />}
          </button>
        </div>

        {/* Volume + favorite */}
        <div className="mt-6 flex shrink-0 items-center gap-3">
          <button
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="grid h-9 w-9 shrink-0 place-items-center text-white/60 transition hover:text-white"
          >
            {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume"
            className="min-w-0 flex-1"
            style={{
              background: `linear-gradient(90deg, rgba(255,255,255,0.85) ${volPct}%, rgba(255,255,255,0.16) ${volPct}%)`,
            }}
          />
          <button
            onClick={() => void toggleFavorite(shown)}
            aria-label={liked ? "Unfavorite" : "Favorite"}
            className="grid h-9 w-9 shrink-0 place-items-center text-white/60 transition hover:text-white active:scale-95"
          >
            <Heart size={19} fill={liked ? "currentColor" : "none"} className={liked ? "text-white" : ""} />
          </button>
        </div>
      </div>
    </div>
  );
}
