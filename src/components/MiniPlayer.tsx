import {
  Pause,
  Play,
  SkipForward,
} from "lucide-react";
import { usePlayer } from "../lib/store";
import { artworkVariant, Artwork } from "./ui";

export function MiniPlayer() {
  const {
    current,
    playing,
    position,
    duration,
    toggle,
    next,
    seek,
    setShowNowPlaying,
  } = usePlayer();

  if (!current) return null;
  const progress = duration ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <div className="fixed bottom-[var(--nav-h)] left-0 z-30 w-full md:bottom-0">
      <div className="nowbar overflow-hidden">
        {/* Blurred cover art behind the bar, like the player's backdrop */}
        {current.artwork && (
          <>
            <img
              src={artworkVariant(current.artwork, 150)}
              alt=""
              aria-hidden
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              style={{ filter: "blur(26px) saturate(1.3)", opacity: 0.6, transform: "scale(1.3)" }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: "linear-gradient(to bottom, rgba(13,13,16,0.3), rgba(13,13,16,0.62))" }}
            />
          </>
        )}

        <button aria-label={`Open ${current.title}`} className="nowbar-track relative z-10" onClick={() => setShowNowPlaying(true)}>
          <Artwork src={current.artwork} alt="" className="h-11 w-11 shrink-0" rounded="rounded-md" eager size={150} />
          <span className="min-w-0 text-left">
            <span className="block truncate text-[10px] font-medium uppercase tracking-[0.22em] text-white/70">{current.artist}</span>
            <span className="block truncate text-lg font-bold leading-tight text-white tracking-tight">{current.title}</span>
          </span>
        </button>

        <div className="nowbar-transport relative z-10" aria-label="Playback controls">
          <button type="button" className="nowbar-primary" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="translate-x-px" />}
          </button>
          <button type="button" className="nowbar-control grid h-8 w-8 place-items-center" aria-label="Next track" onClick={() => next()}>
            <SkipForward size={20} fill="currentColor" />
          </button>
        </div>

        <input aria-label="Track progress" className="nowbar-progress z-10" type="range" min="0" max={duration || 0} value={position} onChange={(event) => seek(Number(event.target.value))} style={{ "--progress": `${progress}%` } as React.CSSProperties} />
      </div>
    </div>
  );
}
