import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  ArrowLeft,
  ChevronDown,
  SkipForward,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  GripVertical,
  Trash2,
  Moon,
  Download,
  Check,
  MessageSquareQuote,
  MoreHorizontal,
  Infinity,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  Shuffle,
  Volume2,
  VolumeX,
} from "lucide-react";
import { usePlayer } from "../lib/store";
import { fmtTime } from "../lib/format";
import { artworkVariant, ArtistName, Artwork, TrackOptionsMenuButton } from "./ui";
import type { LyricLine } from "../../shared/types";

/* ─────────────────────────────────────────────────────────
   Seek bar
───────────────────────────────────────────────────────── */
function SeekBar({
  position,
  duration,
  onSeek,
}: {
  position: number;
  duration: number;
  onSeek: (v: number) => void;
}) {
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;
  return (
    <div>
      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.5}
        value={Math.min(position, duration || 0)}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Seek"
        className="np-seek w-full"
        style={{
          background: `linear-gradient(90deg, rgba(255,255,255,0.88) ${pct}%, rgba(255,255,255,0.18) ${pct}%)`,
        }}
      />
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-white/40">
        <span>{fmtTime(position)}</span>
        <span>-{fmtTime(Math.max(0, duration - position))}</span>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Active lyric index
───────────────────────────────────────────────────────── */
function useActiveLyricIndex(lines: LyricLine[] | null, position: number): number {
  if (!lines || !lines.length) return -1;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= position + 0.3) idx = i;
    else break;
  }
  return idx;
}

/* ─────────────────────────────────────────────────────────
   Lyrics panel
   - edge-fade mask on container (top+bottom)
   - inactive lines: blur + reduced opacity
   - active line: no blur, full white, slight scale
───────────────────────────────────────────────────────── */
function LyricsPanel({
  lines,
  plain,
  position,
  onSeek,
  className = "",
}: {
  lines: LyricLine[] | null;
  plain: string | null;
  position: number;
  onSeek: (t: number) => void;
  className?: string;
}) {
  const activeIdx = useActiveLyricIndex(lines, position);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const [follow, setFollow] = useState(true);

  const scrollToActive = useCallback(() => {
    const c = containerRef.current;
    const a = activeRef.current;
    if (!c || !a) return;
    const target =
      c.scrollTop +
      (a.getBoundingClientRect().top - c.getBoundingClientRect().top) -
      c.clientHeight * 0.36 +
      a.clientHeight / 2;
    c.scrollTo({ top: target, behavior: "smooth" });
  }, []);

  // New track → re-arm follow mode and reset scroll.
  useEffect(() => {
    setFollow(true);
    containerRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [lines, plain]);

  // Manual scrolling disarms follow (like Apple Music / Spotify).
  useEffect(() => {
    const c = containerRef.current;
    if (!c) return;
    const disarm = () => setFollow(false);
    c.addEventListener("wheel", disarm, { passive: true });
    c.addEventListener("touchmove", disarm, { passive: true });
    return () => {
      c.removeEventListener("wheel", disarm);
      c.removeEventListener("touchmove", disarm);
    };
  }, [lines, plain]);

  useEffect(() => {
    if (follow && activeIdx >= 0) scrollToActive();
  }, [activeIdx, follow, scrollToActive]);

  const edgeMask: React.CSSProperties = {
    maskImage:
      "linear-gradient(to bottom, transparent 0%, black 10%, black 84%, transparent 100%)",
    WebkitMaskImage:
      "linear-gradient(to bottom, transparent 0%, black 10%, black 84%, transparent 100%)",
  };

  const followChip = follow ? null : (
    <div className="pointer-events-none absolute bottom-24 inset-x-0 z-10 flex justify-center">
      <button
        onClick={() => {
          setFollow(true);
          scrollToActive();
        }}
        className="np-chip-in pointer-events-auto flex items-center gap-2 rounded-full border border-accent/40 bg-[#16161acc] px-5 py-2.5 text-[12.5px] font-semibold text-white shadow-lg shadow-black/50 backdrop-blur-md transition hover:border-accent/70 hover:text-accent"
        aria-label="Follow lyrics"
      >
        <MessageSquareQuote size={15} />
        Follow lyrics
      </button>
    </div>
  );

  if (lines && lines.length > 0) {
    return (
      <div className={`relative ${className}`}>
        <div
          ref={containerRef}
          className="h-full overflow-y-auto overscroll-contain no-scrollbar"
          style={edgeMask}
        >
          <div className="px-4 pt-12 pb-40 np-lyrics-in lg:pl-16 lg:pr-10">
            {lines.map((line, i) => {
              const isActive = i === activeIdx;
              const dist = Math.abs(i - activeIdx);
              const opacity = isActive ? 1 : Math.max(0.34, 0.68 - dist * 0.085);
              return (
                <button
                  key={i}
                  ref={isActive ? activeRef : undefined}
                  onClick={() => line.time > 0 && onSeek(line.time)}
                  className="block w-full text-left"
                  style={{
                    marginBottom: "1.05rem",
                    fontSize: "clamp(23px, 5.8vw, 33px)",
                    fontWeight: isActive ? 800 : 570,
                    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, "Helvetica Neue", Arial, sans-serif',
                    lineHeight: 1.22,
                    letterSpacing: "-0.013em",
                    color: isActive ? "#ffffff" : "rgba(255,255,255,0.66)",
                    opacity,
                    transition: "opacity 0.55s cubic-bezier(0.22, 1, 0.36, 1), color 0.55s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                >
                  {line.text || "\u00A0"}
                </button>
              );
            })}
          </div>
        </div>
        {followChip}
      </div>
    );
  }

  if (plain) {
    return (
      <div className={`relative ${className}`}>
        <div
          ref={containerRef}
          className="h-full overflow-y-auto overscroll-contain no-scrollbar"
          style={edgeMask}
        >
          <div className="px-4 pt-16 pb-40 np-lyrics-in lg:pl-16">
            {plain.split("\n").map((line, i) => (
              <p
                key={i}
                style={{
                  marginBottom: "1.5rem",
                  fontSize: "clamp(23px, 6vw, 33px)",
                  fontWeight: 750,
                  lineHeight: 1.25,
                  letterSpacing: "-0.013em",
                  color: "#ffffff",
                  opacity: 0.55,
                }}
              >
                {line || "\u00A0"}
              </p>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center ${className}`}>
      <p className="text-sm text-white/25">No lyrics available</p>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Queue panel
───────────────────────────────────────────────────────── */
function MiniToggle({
  on,
  onChange,
  ariaLabel,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      onClick={() => onChange(!on)}
      className="relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-200"
      style={{ background: on ? "#aabaff" : "rgba(255,255,255,0.18)" }}
    >
      <span
        className="absolute left-[3px] top-[3px] h-5 w-5 rounded-full bg-white shadow transition-transform duration-200"
        style={{ transform: on ? "translateX(18px)" : "none" }}
      />
    </button>
  );
}

/** Per-queue-item overflow menu: Play next / Remove from queue. */
function QueueItemMenu({ index, isCurrent }: { index: number; isCurrent: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const currentIndex = usePlayer((s) => s.index);
  const moveInQueue = usePlayer((s) => s.moveInQueue);
  const removeFromQueue = usePlayer((s) => s.removeFromQueue);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12px] font-medium text-white/85 transition hover:bg-white/8 disabled:cursor-default disabled:opacity-35";

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid h-9 w-9 place-items-center rounded-lg text-white/40 transition hover:bg-white/8 hover:text-white"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1.5 w-44 rounded-xl p-1.5"
          style={{ background: "#1e1e21", boxShadow: "0 14px 40px rgba(0,0,0,0.6)" }}
        >
          <button
            role="menuitem"
            disabled={isCurrent}
            onClick={() => {
              moveInQueue(index, currentIndex + 1);
              setOpen(false);
            }}
            className={item}
          >
            <ListPlus size={15} className="shrink-0 text-white/55" />
            Play next
          </button>
          <button
            role="menuitem"
            onClick={() => {
              removeFromQueue(index);
              setOpen(false);
            }}
            className={item}
          >
            <Trash2 size={15} className="shrink-0 text-white/55" />
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

function QueuePanel({
  queue,
  currentIndex,
}: {
  queue: import("../../shared/types").Track[];
  currentIndex: number;
}) {
  const play = usePlayer((s) => s.play);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const autoplayFrom = usePlayer((s) => s.autoplayFrom);
  const moveInQueue = usePlayer((s) => s.moveInQueue);
  const setShowNowPlaying = usePlayer((s) => s.setShowNowPlaying);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const dragFromRef = useRef<number | null>(null);
  const overRef = useRef<number | null>(null);

  useEffect(() => {
    if (dragIndex === null) return;
    const onMove = (e: PointerEvent) => {
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      let next: number | null = null;
      for (const el of els) {
        const row = (el as HTMLElement).closest?.("[data-qi]") as HTMLElement | null;
        if (row?.dataset.qi !== undefined) {
          next = Number(row.dataset.qi);
          break;
        }
      }
      overRef.current = next;
      setOverIndex(next);
    };
    const finish = () => {
      const from = dragFromRef.current;
      const to = overRef.current;
      if (from != null && to != null && from !== to) {
        moveInQueue(from, to);
      }
      dragFromRef.current = null;
      overRef.current = null;
      setDragIndex(null);
      setOverIndex(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [dragIndex, moveInQueue]);

  return (
    <div className="flex h-full flex-col">
      {/* Autoplay — plays similar songs when the manual queue runs out */}
      <div className="flex shrink-0 items-center gap-3 px-4 py-3">
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-300 ${autoplay ? "bg-accent text-ink" : "bg-white/6 text-white/75"}`}>
          <Infinity size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-white/90">Autoplay</p>
          <p className="text-[10.5px] leading-tight text-white/40">
            {autoplay ? "Similar songs keep playing" : "Playback stops when the queue ends"}
          </p>
        </div>
        <MiniToggle on={autoplay} onChange={setAutoplay} ariaLabel="Autoplay similar songs" />
      </div>

      {/* Manual queue */}
      {!queue.length ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <p className="text-sm text-white/25">Queue is empty</p>
        </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto no-scrollbar"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 5%, black 93%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 5%, black 93%, transparent 100%)",
          }}
        >
          <div className="px-3 pb-6 pt-3">
            {queue.map((track, i) => (
              <React.Fragment key={`${track.id}-${i}`}>
                {autoplayFrom === i && (
                  <div className="flex items-center gap-2 px-3 pb-1.5 pt-3" aria-hidden>
                    <Infinity size={12} className="text-accent" />
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-accent/90">
                      Autoplay · similar songs
                    </p>
                    <div className="h-px flex-1 bg-gradient-to-r from-accent/40 to-transparent" />
                  </div>
                )}
                <div
                  data-qi={i}
                  className={`relative flex w-full select-none items-center gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                    i === dragIndex
                      ? "z-10 bg-white/10 shadow-lg shadow-black/40"
                      : i === overIndex && dragIndex !== null
                        ? "ring-2 ring-accent/60 bg-white/5"
                        : i === currentIndex
                          ? "bg-white/10"
                          : dragIndex !== null
                            ? "opacity-60"
                            : ""
                  }`}
                >
                  <button
                    onClick={() => play(track, queue, i)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <Artwork
                      src={track.artwork}
                      alt={track.title}
                      className={`h-11 w-11 shrink-0 ${i === currentIndex ? "ring-2 ring-white/40" : ""}`}
                      rounded="rounded-lg"
                      size={150}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[13px] font-semibold leading-tight ${
                          i === currentIndex ? "text-white" : "text-white/70"
                        }`}
                      >
                        {track.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-white/38">
                        <ArtistName
                          track={track}
                          stopPropagation
                          onNavigate={() => setShowNowPlaying(false)}
                          className="hover:text-white/70 hover:underline underline-offset-2"
                        />
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-white/28">
                      {fmtTime(track.duration)}
                    </span>
                  </button>
                  <div
                    className="flex shrink-0 cursor-grab touch-none items-center text-white/30 transition hover:text-white active:cursor-grabbing"
                    role="button"
                    tabIndex={0}
                    aria-label="Drag to reorder"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      dragFromRef.current = i;
                      overRef.current = i;
                      setDragIndex(i);
                      setOverIndex(i);
                    }}
                  >
                    <GripVertical size={17} />
                  </div>
                  <QueueItemMenu index={i} isCurrent={i === currentIndex} />
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Info panel
───────────────────────────────────────────────────────── */
function InfoPanel({ current }: { current: import("../../shared/types").Track }) {
  const dismiss = usePlayer((s) => s.setShowNowPlaying);
  const rows: [string, string | React.ReactNode | undefined][] = [
    ["Title", current.title],
    ["Artist", <ArtistName key="artist" track={current} onNavigate={() => dismiss(false)} className="hover:text-white hover:underline underline-offset-2" />],
    ["Album", current.album],
    ["Duration", fmtTime(current.duration)],
  ];
  return (
    <div className="h-full overflow-y-auto no-scrollbar px-6 py-6">
      <Artwork
        src={current.artwork}
        alt={current.title}
        rounded="rounded-2xl"
        className="aspect-square w-full shadow-[0_18px_50px_rgba(0,0,0,0.55)] ring-1 ring-white/10"
        eager
        size={500}
      />
      <dl className="mt-6 space-y-4">
        {rows.map(([label, value]) =>
          value ? (
            <div key={label} className="border-b border-white/5 pb-4 last:border-0 last:pb-0">
              <dt className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/30">
                {label}
              </dt>
              <dd className="mt-1 text-[14px] font-medium text-white/85">{value}</dd>
            </div>
          ) : null
        )}
      </dl>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   useDragDismiss
   Applies to the root container ref.
   - pointer move directly translates the whole panel
   - release: if dy > 120px OR velocity > 0.45px/ms → dismiss with slide-out
   - else snap back with spring
───────────────────────────────────────────────────────── */
function useDragDismiss(onDismiss: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const startY = useRef(0);
  const prevY = useRef(0);
  const prevT = useRef(0);
  const active = useRef(false);

  const setTransform = (dy: number, animated: boolean) => {
    const el = ref.current;
    if (!el) return;
    const clamped = Math.max(0, dy);
    el.style.transition = animated
      ? "transform 0.36s cubic-bezier(0.32,0.72,0,1), opacity 0.32s ease"
      : "none";
    el.style.transform = `translateY(${clamped}px)`;
    // Fade out as it drags: 0px → full, 300px → 0.4
    el.style.opacity = String(Math.max(0.35, 1 - clamped / 380));
  };

  const dismiss = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = "transform 0.28s cubic-bezier(0.4,0,1,1), opacity 0.24s ease";
    el.style.transform = "translateY(110%)";
    el.style.opacity = "0";
    setTimeout(onDismiss, 280);
  }, [onDismiss]);

  const snapBack = useCallback(() => {
    setTransform(0, true);
    // Restore opacity
    const el = ref.current;
    if (el) el.style.opacity = "1";
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    active.current = true;
    startY.current = e.clientY;
    prevY.current = e.clientY;
    prevT.current = Date.now();
    const el = ref.current;
    if (el) el.style.transition = "none";
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!active.current) return;
    prevY.current = e.clientY;
    prevT.current = Date.now();
    setTransform(e.clientY - startY.current, false);
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!active.current) return;
      active.current = false;
      const dy = e.clientY - startY.current;
      const dt = Math.max(1, Date.now() - prevT.current);
      const vel = (e.clientY - prevY.current) / dt;
      if (dy > 120 || vel > 0.45) {
        dismiss();
      } else {
        snapBack();
      }
    },
    [dismiss, snapBack]
  );

  return { ref, onPointerDown, onPointerMove, onPointerUp, dismiss };
}

/* ─────────────────────────────────────────────────────────
   MoreMenu — popover for the ⋯ button.
   Actions: play next / add to queue / download / sleep timer
───────────────────────────────────────────────────────── */
function MoreMenu({ onClose }: { onClose: () => void }) {
  const current = usePlayer((s) => s.current);
  const enqueue = usePlayer((s) => s.enqueue);
  const download = usePlayer((s) => s.download);
  const downloaded = usePlayer((s) => s.downloaded);
  const sleepAt = usePlayer((s) => s.sleepAt);
  const setSleep = usePlayer((s) => s.setSleep);
  const notify = usePlayer((s) => s.notify);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  if (!current) return null;
  const isDownloaded = downloaded.includes(current.id);
  const minsLeft = sleepAt ? Math.max(0, Math.ceil((sleepAt - Date.now()) / 60000)) : 0;

  const cycleSleep = () => {
    const steps = [15, 30, 45, 60];
    if (!sleepAt) {
      setSleep(15);
      notify("Sleep timer: 15 min");
      return;
    }
    const remaining = Math.ceil((sleepAt - Date.now()) / 60000);
    const idx = steps.findIndex((m) => remaining <= m);
    const next = idx === -1 || idx === steps.length - 1 ? null : steps[idx + 1];
    setSleep(next);
    notify(next ? `Sleep timer: ${next} min` : "Sleep timer off");
  };

  const item =
    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-white/85 transition hover:bg-white/6 active:bg-white/10";

  return (
    <div
      ref={rootRef}
      role="menu"
      className="absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl p-1.5"
      style={{ background: "#1e1e21", boxShadow: "0 18px 50px rgba(0,0,0,0.65)" }}
    >
      <button className={item} role="menuitem" onClick={() => { enqueue(current, true); onClose(); }}>
        <Play size={16} fill="currentColor" className="shrink-0 text-white/55" />
        Play next
      </button>
      <button className={item} role="menuitem" onClick={() => { enqueue(current, false); onClose(); }}>
        <ListPlus size={17} className="shrink-0 text-white/55" />
        Add to queue
      </button>
      <button className={item} role="menuitem" onClick={() => { void download(current); onClose(); }}>
        {isDownloaded
          ? <Check size={17} className="shrink-0 text-accent" />
          : <Download size={17} className="shrink-0 text-white/55" />}
        {isDownloaded ? "Downloaded" : "Download"}
      </button>
      <button className={item} role="menuitem" onClick={cycleSleep}>
        <Moon size={17} className="shrink-0 text-white/55" />
        Sleep timer
        <span className="ml-auto text-[11px] tabular-nums text-white/35">
          {sleepAt ? `${minsLeft}m` : "Off"}
        </span>
      </button>
    </div>
  );
}

function MoreButton({ className, size = 18 }: { className?: string; size?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={className}
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal size={size} />
      </button>
      {open && <MoreMenu onClose={() => setOpen(false)} />}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   MOBILE player
───────────────────────────────────────────────────────── */
type MobileTab = "player" | "lyrics" | "queue" | "info";

function MobilePlayer() {
  const {
    current, playing, position, duration,
    setShowNowPlaying, seek, toggle, next, prev,
    lyrics, lyricsLoading,
    favorites, toggleFavorite,
    queue, index,
  } = usePlayer();

  const [tab, setTab] = useState<MobileTab>("player");
  const dismiss = useCallback(() => setShowNowPlaying(false), [setShowNowPlaying]);
  const drag = useDragDismiss(dismiss);

  if (!current) return null;

  const liked = favorites.some((f) => f.id === current.id);
  const lyricsLines = lyrics?.synced ?? null;
  const lyricsPlain = lyrics?.plain ?? null;
  const hasLyrics = (lyricsLines && lyricsLines.length > 0) || !!lyricsPlain;

  /* ── Bottom bar — bare icons; tap to open, tap again to go back ── */
  const toggleTab = (t: MobileTab) => setTab((cur) => (cur === t ? "player" : t));
  const bottomBar = (active?: MobileTab) => (
    <div
      className="relative z-10 flex shrink-0 items-center justify-around px-10 pt-1"
      style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
    >
      {([
        { t: "queue" as MobileTab, Icon: ListMusic, label: "Queue" },
        { t: "lyrics" as MobileTab, Icon: MessageSquareQuote, label: "Lyrics" },
        { t: "info" as MobileTab, Icon: Info, label: "Info" },
      ]).map(({ t, Icon, label }) => {
        const disabled = t === "lyrics" && !hasLyrics;
        const isActive = active === t;
        return (
          <button
            key={t}
            onClick={() => !disabled && toggleTab(t)}
            aria-label={label}
            aria-pressed={isActive}
            className={`grid h-11 w-11 place-items-center rounded-full transition active:scale-90 ${
              isActive ? "bg-white/15 text-white" : "text-white/70 hover:text-white"
            } ${disabled ? "pointer-events-none opacity-25" : ""}`}
          >
            <Icon size={22} />
          </button>
        );
      })}
    </div>
  );

  /* ── Secondary views (Lyrics / Queue / Info) ── */
  if (tab !== "player") {
    return (
      <div
        ref={drag.ref}
        className="fixed inset-0 z-50 flex flex-col overflow-hidden np-enter np-player"
        style={{ background: "#0e0e11" }}
      >
        {current.artwork && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${artworkVariant(current.artwork, 150)})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(70px) brightness(0.15) saturate(0.6)",
              transform: "scale(1.3)",
            }}
          />
        )}

        {/* Draggable mini header */}
        <div
          className="relative z-10 flex shrink-0 cursor-grab touch-none select-none items-center gap-3 px-4 pb-3 active:cursor-grabbing"
          style={{ paddingTop: "max(44px, calc(env(safe-area-inset-top) + 14px))" }}
          onPointerDown={drag.onPointerDown}
          onPointerMove={drag.onPointerMove}
          onPointerUp={drag.onPointerUp}
        >
          <Artwork src={current.artwork} alt={current.title} className="h-10 w-10 shrink-0" rounded="rounded-md" size={150} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-white">{current.title}</p>
            <p className="truncate text-[11px] text-white/45">
              <ArtistName track={current} onNavigate={() => setTab("player")} className="hover:text-white hover:underline underline-offset-2" />
            </p>
          </div>
          <button
            onClick={() => setTab("player")}
            className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white/65"
            aria-label="Back to player"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <ChevronDown size={17} />
          </button>
        </div>

        {/* Content */}
        <div className="relative z-10 min-h-0 flex-1">
          {tab === "lyrics" &&
            (lyricsLoading ? (
              <div className="flex h-full items-center justify-center">
                <p className="animate-pulse text-sm text-white/30">Loading lyrics…</p>
              </div>
            ) : (
              <LyricsPanel key={current?.id ?? "lyric"} lines={lyricsLines} plain={lyricsPlain} position={position} onSeek={seek} className="h-full" />
            ))}
          {tab === "queue" && <QueuePanel queue={queue} currentIndex={index} />}
          {tab === "info" && <InfoPanel current={current} />}
        </div>

        {/* Bare transport — pinned low, above the bottom bar */}
        <div className="relative z-10 shrink-0 px-5 pb-1 pt-2">
          <SeekBar position={position} duration={duration} onSeek={seek} />
          <div className="mt-1 flex items-center justify-center gap-12">
            <button onClick={prev} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.02] backdrop-blur-md border border-white/5 text-white/80 hover:bg-white/[0.05] transition active:scale-90" aria-label="Previous">
              <SkipBack size={28} fill="currentColor" />
            </button>
            <button onClick={toggle} className="rounded-full bg-white/[0.02] backdrop-blur-md border border-white/5 text-white/80 hover:bg-white/[0.05] transition active:scale-90" aria-label={playing ? "Pause" : "Play"}>
              {playing
                ? <Pause size={44} fill="currentColor" />
                : <Play size={44} fill="currentColor" />}
            </button>
            <button onClick={() => next()} className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.02] backdrop-blur-md border border-white/5 text-white/80 hover:bg-white/[0.05] transition active:scale-90" aria-label="Next">
              <SkipForward size={28} fill="currentColor" />
            </button>
          </div>
        </div>

        {bottomBar(tab)}
      </div>
    );
  }

  /* ── Main player view ──
     Apple-Music-style: full-bleed artwork fading into the
     background, bare transport icons, and a row of bare action
     icons (queue / lyrics / info) at the bottom.
     Drag zone = the artwork area. Buttons stop drag propagation.
  ── */
  return (
    <div
      ref={drag.ref}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden np-enter np-player"
      style={{ background: "#0d0d10" }}
    >
      {/* Artwork — full bleed, dominant top half */}
      <div
        className="relative shrink-0 touch-none select-none"
        style={{ height: "clamp(240px, 62dvh, 640px)" }}
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
      >
        {current.artwork && (
          <img
            src={current.artwork}
            alt=""
            aria-hidden
            loading="eager"
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: "brightness(0.85)" }}
          />
        )}
        {/* fade art into background */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, rgba(13,13,16,0.18) 0%, rgba(13,13,16,0) 20%, rgba(13,13,16,0) 42%, rgba(13,13,16,0.55) 72%, rgba(13,13,16,1) 100%)",
          }}
        />
        {/* drag handle pill */}
        <div
          className="pointer-events-none absolute left-1/2 -translate-x-1/2"
          style={{ top: "max(10px, calc(env(safe-area-inset-top) + 4px))" }}
        >
          <div className="h-[5px] w-12 rounded-full bg-white/35" />
        </div>
        {/* back button */}
        <div
          className="absolute left-4"
          style={{ top: "max(38px, calc(env(safe-area-inset-top) + 6px))" }}
        >
          <button
            onClick={drag.dismiss}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white/90 backdrop-blur-md transition active:scale-90"
            aria-label="Close"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <ArrowLeft size={21} />
          </button>
        </div>
      </div>

      {/* Controls — below art, scrolls if the screen is very short */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-evenly overflow-y-auto no-scrollbar px-5 pt-1">
        {/* Title + actions */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-[24px] font-bold leading-tight text-white">{current.title}</h1>
            <p className="mt-0.5 truncate text-[13px] text-white/50">
              <ArtistName track={current} onNavigate={drag.dismiss} className="hover:text-white hover:underline underline-offset-2" />
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => void toggleFavorite(current)}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/8 transition hover:bg-white/12 active:scale-90"
              aria-label={liked ? "Unfavorite" : "Favorite"}
            >
              <Heart size={19} fill={liked ? "currentColor" : "none"} className={liked ? "text-white" : "text-white/60"} />
            </button>
            <MoreButton
              size={19}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/8 text-white/60 transition hover:bg-white/12 active:scale-90"
            />
          </div>
        </div>

        {/* Seek */}
        <div className="mt-3">
          <SeekBar position={position} duration={duration} onSeek={seek} />
        </div>

        {/* Transport — bare icons, optically sized */}
        <div className="mt-4 flex items-center justify-center gap-12">
          <button onClick={prev} className="grid h-12 w-12 place-items-center text-white transition active:scale-90" aria-label="Previous">
            <SkipBack size={34} fill="currentColor" />
          </button>
          <button
            onClick={toggle}
            className="text-white transition active:scale-90"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing
              ? <Pause size={56} fill="currentColor" strokeWidth={0} />
              : <Play size={56} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />}
          </button>
          <button onClick={() => next()} className="grid h-12 w-12 place-items-center text-white transition active:scale-90" aria-label="Next">
            <SkipForward size={34} fill="currentColor" />
          </button>
        </div>
      </div>

      {/* Bottom actions — bare icons, spread (no labels) */}
      {bottomBar(tab)}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   DESKTOP player
   Default: player centered in the full stage, no side panel.
   Clicking Queue / More Info / Lyrics docks a panel on the
   right; clicking the same pill again closes it.
───────────────────────────────────────────────────────── */
type DesktopView = "lyrics" | "queue" | "info";

function DesktopPlayer() {
  const {
    current, playing, position, duration,
    setShowNowPlaying, seek, toggle, next, prev,
    shuffle, repeat, lyrics, lyricsLoading,
    favorites, toggleFavorite, toggleShuffle, cycleRepeat,
    volume, setVolume, muted, toggleMute,
    queue, index,
  } = usePlayer();

  const [view, setView] = useState<DesktopView | null>(null);
  const dismiss = useCallback(() => setShowNowPlaying(false), [setShowNowPlaying]);
  const toggleView = useCallback(
    (v: DesktopView) => setView((cur) => (cur === v ? null : v)),
    []
  );

  if (!current) return null;

  const liked = favorites.some((f) => f.id === current.id);
  const lyricsLines = lyrics?.synced ?? null;
  const lyricsPlain = lyrics?.plain ?? null;
  const hasLyrics = (lyricsLines && lyricsLines.length > 0) || !!lyricsPlain;
  const volPct = (muted ? 0 : volume) * 100;

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden np-enter-fade np-player"
      style={{ background: "#0a0a0c" }}
    >
      {/* Subtle art glow */}
      {current.artwork && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `url(${artworkVariant(current.artwork, 150)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(80px) brightness(0.1) saturate(0.5)",
            transform: "scale(1.3)",
          }}
        />
      )}

      {/* Top bar — back arrow left, volume pill right */}
      <div className="relative z-10 flex shrink-0 items-center justify-between px-7 py-5">
        <button
          onClick={dismiss}
          className="grid h-10 w-10 place-items-center rounded-full text-white/85 transition hover:bg-white/8 hover:text-white"
          style={{ border: "1px solid rgba(255,255,255,0.22)" }}
          aria-label="Back"
        >
          <ArrowLeft size={19} />
        </button>
        {/* Volume — single rounded pill (slider + speaker) */}
        <div
          className="flex items-center gap-2.5 rounded-full py-2 pl-4 pr-3"
          style={{ background: "rgba(28,28,30,0.92)", border: "1px solid rgba(255,255,255,0.07)", backdropFilter: "blur(14px)" }}
        >
          <input
            type="range" min={0} max={1} step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume"
            className="w-28"
            style={{
              background: `linear-gradient(90deg, rgba(255,255,255,0.85) ${volPct}%, rgba(255,255,255,0.16) ${volPct}%)`,
            }}
          />
          <button
            onClick={toggleMute}
            className="text-white/70 transition hover:text-white"
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </div>

      {/* Main body — player column centered in the space before the lyrics pane */}
      <div className="relative z-10 flex min-h-0 flex-1">
        {/* Player column — centered in its zone, dead space split evenly on both sides */}
        <div className="flex min-h-0 flex-1 items-center justify-center px-8 pb-6">
          <div className="flex w-full max-w-[340px] flex-col items-start">
            <div
              className="overflow-hidden rounded-2xl"
              style={{
                width: "100%",
                transition: "width 0.45s cubic-bezier(0.32,0.72,0,1)",
                boxShadow: "0 30px 90px rgba(0,0,0,0.8), 0 4px 18px rgba(0,0,0,0.5)",
              }}
            >
              <Artwork
                src={current.artwork}
                alt={current.title}
                className="aspect-square w-full"
                rounded="rounded-2xl"
                eager
                size={500}
              />
            </div>

            {/* Title row — title/artist left, actions right-aligned to the same edge */}
            <div className="mt-6 flex w-full items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="truncate text-[22px] font-extrabold leading-tight tracking-tight text-white">
                  {current.title}
                </h1>
                <p className="mt-1 truncate text-[13px]">
                  <ArtistName
                    track={current}
                    onNavigate={dismiss}
                    className="text-white/65 transition hover:text-white hover:underline underline-offset-2"
                  />
                  {current.album ? <span className="text-white/35">{` — ${current.album}`}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={() => void toggleFavorite(current)}
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/6 transition hover:bg-white/10"
                  aria-label={liked ? "Unfavorite" : "Favorite"}
                >
                  <Heart size={17} fill={liked ? "currentColor" : "none"} className={liked ? "text-white" : "text-white/50"} />
                </button>
                <MoreButton
                  size={17}
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/6 transition hover:bg-white/10 text-white/50"
                />
              </div>
            </div>

            {/* Seek — capped width so it doesn't sprawl across the whole artwork column */}
            <div className="mt-5 w-full">
              <SeekBar position={position} duration={duration} onSeek={seek} />
            </div>

            {/* Transport — bare icons, centered under the seek bar/artwork */}
            <div className="mt-6 flex w-full items-center justify-center gap-12">
              <button
                onClick={toggleShuffle}
                className={`grid h-9 w-9 place-items-center rounded-full transition ${
                  shuffle ? "text-white" : "text-white/35 hover:text-white/65"
                }`}
                aria-label="Shuffle"
              >
                <Shuffle size={19} />
              </button>
              <button onClick={prev} className="grid h-9 w-9 place-items-center text-white/85 transition hover:text-white active:scale-95" aria-label="Previous">
                <SkipBack size={24} fill="currentColor" />
              </button>
              <button
                onClick={toggle}
                className="text-white transition active:scale-95"
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing
                  ? <Pause size={46} fill="currentColor" strokeWidth={0} />
                  : <Play size={46} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />}
              </button>
              <button onClick={() => next()} className="grid h-9 w-9 place-items-center text-white/85 transition hover:text-white active:scale-95" aria-label="Next">
                <SkipForward size={24} fill="currentColor" />
              </button>
              <button
                onClick={cycleRepeat}
                className={`grid h-9 w-9 place-items-center rounded-full transition ${
                  repeat !== "off" ? "text-white" : "text-white/35 hover:text-white/65"
                }`}
                aria-label="Repeat"
              >
                {repeat === "one" ? <Repeat1 size={19} /> : <Repeat size={19} />}
              </button>
            </div>
          </div>
        </div>

        {/* Right panel — docks only when toggled; transparent (floats on the art glow) */}
        {view && (
          <div
            key={view}
            className="np-panel-in flex min-h-0 shrink-0 flex-col flex-1 min-w-0"
          >
            <div className="min-h-0 flex-1 pt-2">
              {view === "lyrics" &&
                (lyricsLoading ? (
                  <div className="flex h-full items-center justify-center">
                    <p className="animate-pulse text-sm text-white/25">Loading lyrics…</p>
                  </div>
                ) : (
                  <LyricsPanel key={current?.id ?? "lyric"} lines={lyricsLines} plain={lyricsPlain} position={position} onSeek={seek} className="h-full" />
                ))}
              {view === "queue" && <QueuePanel queue={queue} currentIndex={index} />}
              {view === "info" && <InfoPanel current={current} />}
            </div>
          </div>
        )}
      </div>

      {/* Floating control pill — bottom right: lyrics bubble | Queue | More Info */}
      <div className="relative z-10 flex shrink-0 items-center justify-end px-7 pb-6 pt-2">
        <div
          className="flex items-center gap-1 rounded-full p-1.5"
          style={{ background: "rgba(26,26,29,0.92)", border: "1px solid rgba(255,255,255,0.06)", backdropFilter: "blur(18px)" }}
        >
          <button
            onClick={() => hasLyrics && toggleView("lyrics")}
            disabled={!hasLyrics}
            aria-pressed={view === "lyrics"}
            aria-label="Toggle lyrics"
            title={hasLyrics ? "Toggle lyrics" : "No lyrics available"}
            className={`grid h-10 w-10 place-items-center rounded-full transition ${
              view === "lyrics"
                ? "bg-white text-black"
                : "text-white/65 hover:bg-white/8 hover:text-white"
            } ${!hasLyrics ? "pointer-events-none opacity-25" : ""}`}
          >
            <MessageSquareQuote size={18} strokeWidth={2.1} />
          </button>
          <button
            onClick={() => toggleView("queue")}
            aria-pressed={view === "queue"}
            className={`flex items-center gap-2 rounded-full px-3 py-2 text-[12px] font-semibold transition ${
              view === "queue" ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/8 hover:text-white"
            }`}
          >
            <ListMusic size={13} />
            Queue
          </button>
          <button
            onClick={() => toggleView("info")}
            aria-pressed={view === "info"}
            className={`rounded-full px-3 py-2 text-[12px] font-semibold transition ${
              view === "info" ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/8 hover:text-white"
            }`}
          >
            More Info
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Root
───────────────────────────────────────────────────────── */
export function NowPlaying() {
  const { showNowPlaying, current } = usePlayer();
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 768
  );

  useEffect(() => {
    const fn = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);

  useEffect(() => {
    if (!showNowPlaying || !current) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [showNowPlaying, current]);

  if (!showNowPlaying || !current) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {isMobile ? <MobilePlayer /> : <DesktopPlayer />}
    </div>
  );
}
