import React, { useEffect, useRef, useState, useCallback } from "react";
import { useShallow } from "zustand/react/shallow";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ChevronDown,
  SkipForward,
  Heart,
  Info,
  List,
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
  Rewind,
  FastForward,
} from "lucide-react";
import { usePlayer } from "../lib/store";
import { fmtTime } from "../lib/format";
import { artworkVariant, ArtistName, Artwork, TrackOptionsMenuButton, ExplicitBadge } from "./ui";
import { SeekBar } from "./SeekBar";
import type { LyricLine } from "../../shared/types";

const PLAYER_ICONS = {
  lyrics: "/icons/player/lyrics.png",
  back: "/icons/player/back.png",
  pause: "/icons/player/pause.png",
  play: "/icons/player/play.png",
  next: "/icons/player/next.png",
  queue: "/icons/player/queue.png",
  shuffle: "/icons/player/shuffle.png",
  repeat: "/icons/player/repeat.png",
  autoplay: "/icons/player/autoplay.png",
};

/* ─────────────────────────────────────────────────────────
   Marquee — drifts only when the text is wider than its box
───────────────────────────────────────────────────────── */
function Marquee({ text, className = "" }: { text: string; className?: string }) {
  const outerRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const measure = () => {
      const outer = outerRef.current;
      const inner = measureRef.current;
      if (!outer || !inner) return;
      setShift(Math.max(0, Math.ceil(inner.scrollWidth - outer.clientWidth)));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    void document.fonts?.ready.then(measure).catch(() => {});
    const ro = new ResizeObserver(measure);
    if (outerRef.current) ro.observe(outerRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [text]);

  const scrolling = shift > 0;

  return (
    <span ref={outerRef} className={`relative block overflow-hidden ${className}`}>
      <span
        ref={measureRef}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 w-max whitespace-nowrap"
      >
        {text}
      </span>
      <span
        className={`block whitespace-nowrap ${scrolling ? "np-marquee" : "truncate"}`}
        style={
          scrolling
            ? ({ "--np-shift": `-${shift}px`, animationDuration: `${Math.max(7, shift / 18)}s` } as React.CSSProperties)
            : undefined
        }
      >
        {text}
      </span>
    </span>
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
      "linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)",
    WebkitMaskImage:
      "linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)",
  };

  const followChip = follow ? null : (
    <div className="pointer-events-none absolute inset-x-0 bottom-24 z-10 flex justify-center">
      <button
        onClick={() => {
          setFollow(true);
          scrollToActive();
        }}
        className="np-chip-in pointer-events-auto flex h-9 items-center gap-1.5 rounded-full bg-white/10 pl-3 pr-4 text-[12px] font-medium text-white/85 backdrop-blur-md transition-colors duration-150 hover:bg-white/15 hover:text-white"
        aria-label="Follow lyrics"
      >
        <MessageSquareQuote size={14} className="text-white/70" />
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
          style={{ touchAction: "pan-y" }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="px-5 pt-20 pb-96 np-lyrics-in lg:pl-6 lg:pr-14 lg:ml-[20px]">
            {lines.map((line, idx) => {
              const isActive = idx === activeIdx;
              const dist = Math.abs(idx - activeIdx);
              const opacity = isActive ? 1 : Math.max(0.38, 0.66 - dist * 0.11);
              const blur = isActive ? 0 : Math.min(1.2, 0.2 + dist * 0.25);
              return (
                <button
                  key={idx}
                  ref={isActive ? activeRef : undefined}
                  onClick={() => line.time > 0 && onSeek(line.time)}
                  className="block w-full cursor-pointer text-left text-[29px] leading-snug md:text-[34px] lg:text-[41px] lg:leading-[1.18]"
                  style={{
                    marginBottom: "1.2rem",
                    padding: "0 8px",
                    fontWeight: 700,
                    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                    lineHeight: 1.18,
                    letterSpacing: "-0.02em",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    whiteSpace: "normal",
                    color: isActive ? "#ffffff" : "rgba(255,255,255,0.52)",
                    opacity,
                    filter: `blur(${blur}px)`,
                    transform: "translateZ(0)",
                    transformOrigin: "left center",
                    textShadow: "none",
                    willChange: "opacity, filter, color",
                    transition: "none",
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
          style={{ touchAction: "pan-y" }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="px-4 pt-16 pb-40 np-lyrics-in lg:pl-2">
            {plain.split("\n").map((line, i) => (
              <p
                key={i}
                className="block w-full text-[17px] md:text-[19px] lg:text-[21px]"
                style={{
                  marginBottom: "1.5rem",
                  fontWeight: 750,
                  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                  lineHeight: 1.25,
                  letterSpacing: "-0.02em",
                  color: "#ffffff",
                  opacity: 0.62,
                  textShadow: "none",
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
            touchAction: "pan-y",
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 5%, black 93%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 5%, black 93%, transparent 100%)",
          }}
          onPointerDown={(e) => e.stopPropagation()}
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
  const raf = useRef(0);
  const pending = useRef(0);

  const apply = (dy: number) => {
    const el = ref.current;
    if (!el) return;
    el.style.transform = `translate3d(0, ${Math.max(0, dy)}px, 0)`;
    // Stay fully opaque — the player reads as a solid sheet while it moves.
    el.style.opacity = "1";
  };

  const setTransform = (dy: number, animated: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = animated
      ? "transform 0.42s cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    apply(dy);
  };

  const dismiss = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = "transform 0.3s cubic-bezier(0.4, 0, 0.9, 1)";
    el.style.transform = "translateY(100%)";
    setTimeout(onDismiss, 290);
  }, [onDismiss]);

  const snapBack = useCallback(() => {
    setTransform(0, true);
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // Never hijack taps/drags that belong to controls (buttons, sliders, links).
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select, [role='button'], [role='menuitem'], [data-no-drag]")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    active.current = true;
    startY.current = e.clientY;
    prevY.current = e.clientY;
    prevT.current = Date.now();
    const el = ref.current;
    if (el) {
      // The enter animation fills `transform`; drop it so dragging can take over.
      el.classList.remove("np-enter");
      el.style.transition = "none";
      el.style.willChange = "transform";
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!active.current) return;
    prevY.current = e.clientY;
    prevT.current = Date.now();
    pending.current = e.clientY - startY.current;
    // Batch style writes to the animation frame so the sheet follows the finger 1:1.
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        apply(pending.current);
      });
    }
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!active.current) return;
      active.current = false;
      if (raf.current) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
      }
      const dy = e.clientY - startY.current;
      apply(dy);
      const dt = Math.max(1, Date.now() - prevT.current);
      const vel = (e.clientY - prevY.current) / dt;
      if (dy > 110 || vel > 0.5) {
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
   MoreDrawer — bottom sheet for the ⋯ button.
   Items: Loop · Shuffle · Add to playlist · Download
───────────────────────────────────────────────────────── */
function MoreDrawer({ onClose }: { onClose: () => void }) {
  const current = usePlayer((s) => s.current);
  const shuffle = usePlayer((s) => s.shuffle);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const repeat = usePlayer((s) => s.repeat);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const download = usePlayer((s) => s.download);
  const downloaded = usePlayer((s) => s.downloaded);
  const playlists = usePlayer((s) => s.playlists);
  const addToPlaylist = usePlayer((s) => s.addToPlaylist);
  const createPlaylist = usePlayer((s) => s.createPlaylist);

  const [view, setView] = useState<"root" | "playlist">("root");
  const [newName, setNewName] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!current) return null;
  const isDownloaded = downloaded.includes(current.id);
  const loopLabel = repeat === "one" ? "One" : repeat === "all" ? "All" : "Off";

  const item =
    "flex w-full items-center gap-4 rounded-2xl px-3 py-3 text-left text-[14.5px] font-medium text-white/90 transition active:bg-white/8";
  const iconBox =
    "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/8";

  const sheetBg = { background: "#000000", boxShadow: "0 -18px 50px rgba(0,0,0,0.7)" };

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <button aria-label="Close" className="absolute inset-0 h-full w-full bg-black/60" onClick={onClose} />

      {/* Sheet */}
      <div
        className="np-enter absolute inset-x-0 bottom-0 mx-auto max-w-md rounded-t-[28px] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3"
        style={sheetBg}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15" />

        {view === "root" ? (
          <>
            {/* Loop */}
            <button className={item} onClick={() => cycleRepeat()}>
              <span className={iconBox}>
                <img src={PLAYER_ICONS.repeat} alt="" className="h-[18px] w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
              </span>
              <span className="flex-1">Loop</span>
              <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${repeat !== "off" ? "bg-white/14 text-white" : "bg-white/6 text-white/50"}`}>{loopLabel}</span>
            </button>

            {/* Shuffle */}
            <button className={item} onClick={() => toggleShuffle()}>
              <span className={iconBox}>
                <img src={PLAYER_ICONS.shuffle} alt="" className="h-[18px] w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
              </span>
              <span className="flex-1">Shuffle</span>
              <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${shuffle ? "bg-white/14 text-white" : "bg-white/6 text-white/50"}`}>{shuffle ? "On" : "Off"}</span>
            </button>

            {/* Add to playlist */}
            <button className={item} onClick={() => setView("playlist")}>
              <span className={iconBox}>
                <ListMusic size={19} className="text-white/85" />
              </span>
              <span className="flex-1">Add to playlist</span>
              <ChevronDown size={18} className="rotate-90 text-white/45" />
            </button>

            {/* Download */}
            <button className={item} onClick={() => { void download(current); }}>
              <span className={iconBox}>
                {isDownloaded ? <Check size={19} className="text-accent" /> : <Download size={19} className="text-white/85" />}
              </span>
              <span className="flex-1">{isDownloaded ? "Downloaded" : "Download"}</span>
            </button>
          </>
        ) : (
          <>
            {/* Add to playlist view */}
            <div className="mb-2 flex items-center gap-2 px-1">
              <button
                onClick={() => setView("root")}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/6 text-white/80 transition active:scale-90"
                aria-label="Back"
              >
                <ChevronDown size={18} className="rotate-90" />
              </button>
              <p className="text-[15px] font-semibold text-white/90">Add to playlist</p>
            </div>

            <div className="max-h-64 overflow-y-auto">
              {playlists.length === 0 && (
                <p className="px-3 py-4 text-[12.5px] text-white/40">No playlists yet — create one below.</p>
              )}
              {playlists.map((pl) => {
                const has = pl.tracks.some((t) => t.id === current.id);
                return (
                  <button
                    key={pl.id}
                    className={item}
                    disabled={has}
                    onClick={() => { void addToPlaylist(pl.id, current); onClose(); }}
                  >
                    <span className={iconBox}>
                      {has ? <Check size={19} className="text-accent" /> : <ListMusic size={19} className="text-white/85" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{pl.name}</span>
                    {has && <span className="text-[11px] text-white/40">Added</span>}
                  </button>
                );
              })}
            </div>

            {/* Create new playlist */}
            <form
              className="mt-2 flex items-center gap-2 border-t border-white/8 pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                const name = newName.trim();
                if (!name) return;
                void createPlaylist(name).then(() => setNewName(""));
              }}
            >
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New playlist name…"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/6 px-3 py-2.5 text-[13.5px] text-white placeholder-white/35 outline-none focus:border-white/25"
              />
              <button
                type="submit"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white/85 transition active:scale-95"
                aria-label="Create playlist"
              >
                <ListPlus size={19} />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function MoreButton({ className, size = 18 }: { className?: string; size?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={className}
        aria-label="More options"
        aria-expanded={open}
      >
        <MoreHorizontal size={size} />
      </button>
      {open && createPortal(<MoreDrawer onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/* ─────────────────────────────────────────────────────────
   Ambient background — ListenFree-style blurred artwork with a
   "blur cascade" toward the bottom (see .np-ambient in index.css).
   `immersive` shows the sharp cover on top; otherwise just the glow.
   ───────────────────────────────────────────────────────── */
const AmbientBackground = React.memo(function AmbientBackground({
  artwork,
  immersive = false,
}: {
  artwork?: string | null;
  immersive?: boolean;
}) {
  if (!artwork) return null;
  const url = artworkVariant(artwork, 500);
  const layer = (cls: string) => (
    <div className={cls} style={{ backgroundImage: `url(${url})` }} aria-hidden />
  );
  return (
    <div className="np-ambient" aria-hidden>
      {immersive ? (
        <div
          className="np-ambient__art"
          style={{ backgroundImage: `url(${artwork})` }}
        />
      ) : (
        <>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `url(${url})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              filter: "blur(120px) saturate(2.35) brightness(0.88)",
              transform: "scale(1.22)",
            }}
          />
          <div className="np-ambient__wash" />
        </>
      )}
      <div className="np-ambient__vignette" />
      <div className="np-blur-cascade">
        {layer("np-blur-cascade__layer np-blur-cascade__layer--soft")}
        {layer("np-blur-cascade__layer np-blur-cascade__layer--deep")}
        <div className="np-blur-cascade__bottom">
          <div
            className="np-blur-cascade__bottom-image"
            style={{ backgroundImage: `url(${url})` }}
          />
        </div>
      </div>
    </div>
  );
});

/* ─────────────────────────────────────────────────────────
   MOBILE player
───────────────────────────────────────────────────────── */
type MobileTab = "player" | "lyrics" | "queue" | "info";

function MobilePlayer() {
  const {
    current, playing, position, duration,
    setShowNowPlaying, seek, toggle, next, prev,
    lyrics, lyricsLoading, loadLyrics,
    favorites, toggleFavorite,
    queue, index,
    shuffle, repeat, toggleShuffle, cycleRepeat,
    volume, muted, setVolume, toggleMute, batterySaver,
  } = usePlayer(useShallow((s) => ({
    current: s.current, playing: s.playing, position: s.position, duration: s.duration,
    setShowNowPlaying: s.setShowNowPlaying, seek: s.seek, toggle: s.toggle, next: s.next, prev: s.prev,
    lyrics: s.lyrics, lyricsLoading: s.lyricsLoading, loadLyrics: s.loadLyrics,
    favorites: s.favorites, toggleFavorite: s.toggleFavorite,
    queue: s.queue, index: s.index,
    shuffle: s.shuffle, repeat: s.repeat, toggleShuffle: s.toggleShuffle, cycleRepeat: s.cycleRepeat,
    volume: s.volume, muted: s.muted, setVolume: s.setVolume, toggleMute: s.toggleMute,
    batterySaver: s.batterySaver,
  })));

  const [tab, setTab] = useState<MobileTab>("player");
  const dismiss = useCallback(() => setShowNowPlaying(false), [setShowNowPlaying]);
  const drag = useDragDismiss(dismiss);

  // Retry the lyrics request whenever the lyrics tab is opened without lyrics.
  useEffect(() => {
    if (tab === "lyrics") loadLyrics();
  }, [tab, current?.id, loadLyrics]);

  if (!current) return null;

  const liked = favorites.some((f) => f.id === current.id);
  const lyricsLines = lyrics?.synced ?? null;
  const lyricsPlain = lyrics?.plain ?? null;

  const toggleTab = (t: MobileTab) => setTab((cur) => (cur === t ? "player" : t));

  /* ── Bottom nav: Queue · Lyrics · Info — no background, blends with player ── */
  const bottomBar = (active?: MobileTab) => (
    <div className="flex shrink-0 items-center justify-center gap-16 px-4 pt-3">
      {([
        { t: "queue" as MobileTab, label: "Queue", icon: <img src={PLAYER_ICONS.queue} alt="" className="h-[16px] w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} /> },
        { t: "lyrics" as MobileTab, label: "Lyrics", icon: <img src={PLAYER_ICONS.lyrics} alt="" className="h-[18px] w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} /> },
        { t: "info" as MobileTab, label: "Info", icon: <Info size={18} /> },
      ]).map(({ t, label, icon }) => {
        const isActive = active === t;
        return (
          <button
            key={t}
            onClick={() => toggleTab(t)}
            aria-label={label}
            aria-pressed={isActive}
            className={`grid h-9 w-9 place-items-center transition active:scale-90 ${
              isActive ? "text-white opacity-100" : "text-white/70 opacity-70 hover:opacity-100"
            }`}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );

  /* ── Seek + transport + volume ── */
  const controlBlock = (
    <div className="relative z-10 shrink-0 px-5 pt-1">
      <SeekBar position={position} duration={duration} onSeek={seek} />
      <div className="mt-4 flex items-center justify-center gap-10">
        <button onClick={prev} className="np-transport-btn grid h-12 w-12 place-items-center rounded-full transition active:scale-90 hover:bg-white/10" aria-label="Previous">
          <img src={PLAYER_ICONS.back} alt="" className="h-5 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
        </button>
        <button onClick={toggle} className="grid h-16 w-16 place-items-center rounded-full transition active:scale-95 hover:bg-white/10" aria-label={playing ? "Pause" : "Play"}>
          <img src={playing ? PLAYER_ICONS.pause : PLAYER_ICONS.play} alt="" className="h-12 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
        </button>
        <button onClick={() => next()} className="np-transport-btn grid h-12 w-12 place-items-center rounded-full transition active:scale-90 hover:bg-white/10" aria-label="Next">
          <img src={PLAYER_ICONS.next} alt="" className="h-5 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
        </button>
      </div>

    </div>
  );

  /* ── Bottom tab strip — transparent, blends with player background ── */
  const bottomBand = (active?: MobileTab) => (
    <div
      className="relative z-20 shrink-0"
      style={{
        background: "transparent",
        paddingBottom: "max(44px, calc(env(safe-area-inset-bottom) + 30px))",
      }}
    >
      {bottomBar(active)}
    </div>
  );

  const dragProps = {
    onPointerDown: drag.onPointerDown,
    onPointerMove: drag.onPointerMove,
    onPointerUp: drag.onPointerUp,
    onPointerCancel: drag.onPointerUp,
  };

  /* ── Secondary views (Lyrics / Queue / Info) ── */
  if (tab !== "player") {
    return (
      <div
        ref={drag.ref}
        className="fixed inset-0 z-50 flex flex-col overflow-hidden np-enter np-player"
        style={{ background: "#0e0e11" }}
        {...dragProps}
      >
        {/* Blurred, darkened artwork behind lyrics/queue/info so text stays readable */}
        <AmbientBackground artwork={current.artwork} immersive={false} />
        <div className="pointer-events-none absolute inset-0 bg-black/45" aria-hidden />

        {/* Draggable mini header */}
        <div
          className="relative z-10 flex shrink-0 cursor-grab touch-none select-none items-center gap-3 px-4 pb-3 active:cursor-grabbing"
          style={{ paddingTop: "max(44px, calc(env(safe-area-inset-top) + 14px))" }}
        >
          <Artwork src={current.artwork} alt={current.title} className="h-10 w-10 shrink-0" rounded="rounded-md" size={150} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-white">{current.title}</p>
            <p className="truncate text-[11px] text-white/50">
              <ArtistName track={current} onNavigate={() => setTab("player")} className="hover:text-white hover:underline underline-offset-2" />
            </p>
          </div>
          <button
            onClick={() => setTab("player")}
            className="grid h-8 w-8 place-items-center rounded-full bg-black/25 text-white/75 backdrop-blur-md"
            aria-label="Back to player"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <ChevronDown size={17} />
          </button>
        </div>

        {/* Content */}
        <div className="relative z-10 min-h-0 flex-1 overflow-hidden">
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

        {controlBlock}
        <div className="min-h-2" />
        {bottomBand(tab)}
      </div>
    );
  }

  /* ── Main player view — ListenFree-style: sharp cover on top,
        blurred "blur-cascade" glow rising from the bottom ── */
  return (
    <div
      ref={drag.ref}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden np-enter np-player"
      style={{ background: "#0d0d10", touchAction: "none" }}
      {...dragProps}
    >
      <AmbientBackground artwork={current.artwork} immersive />

      {/* Top bar — back arrow only, floating on the artwork */}
      <div
        className="relative z-10 flex shrink-0 items-center px-4"
        style={{ paddingTop: "max(12px, calc(env(safe-area-inset-top) + 8px))" }}
      >
        <button
          onClick={drag.dismiss}
          className="grid h-10 w-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition active:scale-90"
          aria-label="Close"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <ChevronDown size={22} />
        </button>
      </div>

      {/* Spacer — artwork occupies the upper ~57% of the screen.
          Battery saver swaps the full-bleed art for a calm centered square cover. */}
      {batterySaver ? (
        <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-6 py-3">
          <Artwork
            src={current.artwork}
            alt={current.title}
            eager
            size={500}
            rounded="rounded-2xl"
            className="aspect-square w-full max-w-[min(78vw,340px)] shadow-[0_20px_60px_rgba(0,0,0,0.6)] ring-1 ring-white/10"
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1" />
      )}

      {/* Title row — copy left, heart + more right (ListenFree layout) */}
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-3 px-5 pb-1">
        <div className="min-w-0 pb-0.5 select-none">
          <h1 className="flex items-center gap-1.5 text-[25px] leading-[1.14] text-white" style={{ fontFamily: "var(--font-player)", fontWeight: 750, letterSpacing: "-0.03em" }}>
            {current.explicit && <ExplicitBadge className="shrink-0" />}
            <Marquee text={current.title} />
          </h1>
          <p className="mt-1.5 truncate text-[14px] text-white/70">
            <ArtistName track={current} onNavigate={drag.dismiss} className="hover:text-white hover:underline underline-offset-2" />
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => void toggleFavorite(current)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/15 active:scale-90"
            aria-label={liked ? "Unfavorite" : "Favorite"}
          >
            <Heart
              size={19}
              strokeWidth={liked ? 0 : 1.8}
              fill={liked ? "currentColor" : "none"}
              className="text-white"
            />
          </button>
          <MoreButton
            size={18}
            className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/15 active:scale-90"
          />
        </div>
      </div>

      {controlBlock}
      <div className="h-2 shrink-0" />

      {bottomBand(tab)}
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
    lyrics, lyricsLoading,
    favorites, toggleFavorite, toggleShuffle, cycleRepeat, shuffle, repeat,
    volume, setVolume, muted, toggleMute,
    queue, index,
  } = usePlayer(useShallow((s) => ({
    current: s.current, playing: s.playing, position: s.position, duration: s.duration,
    setShowNowPlaying: s.setShowNowPlaying, seek: s.seek, toggle: s.toggle, next: s.next, prev: s.prev,
    lyrics: s.lyrics, lyricsLoading: s.lyricsLoading,
    favorites: s.favorites, toggleFavorite: s.toggleFavorite,
    toggleShuffle: s.toggleShuffle, cycleRepeat: s.cycleRepeat, shuffle: s.shuffle, repeat: s.repeat,
    volume: s.volume, setVolume: s.setVolume, muted: s.muted, toggleMute: s.toggleMute,
    queue: s.queue, index: s.index,
  })));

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
      style={{ background: "#0d0d10" }}
    >
      {/* Ambient artwork glow — the song's own cover, blurred behind everything */}
      {current.artwork && (
        <>
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${artworkVariant(current.artwork, 500)})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              opacity: 1,
              filter: "blur(110px) saturate(1.9) brightness(0.58)",
              transform: "scale(1.18)",
            }}
          />
          {/* Vignette — keeps text readable while letting the art colours show through */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.05) 32%, rgba(0,0,0,0.28) 54%, rgba(0,0,0,0.78) 100%)",
            }}
          />
        </>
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

      {/* Main body — cover on the left, lyrics on the right */}
      <div className="relative z-30 flex min-h-0 flex-1 items-stretch justify-center gap-4 px-6 pb-8 md:px-10 lg:gap-10 pointer-events-none">
        {/* Player column — cover stays on the LEFT like the reference */}
        <div
          className={`pointer-events-auto flex h-full min-h-0 w-full max-w-[440px] flex-none flex-col items-start justify-center gap-3 transition-all duration-500 md:gap-4 lg:pl-[20px]`}
        >
          <div className="flex w-full flex-col items-start">
            <div
              className="overflow-hidden rounded-2xl"
              style={{
                height: "min(52vh, 460px)",
                maxWidth: "100%",
                aspectRatio: "1",
                transition: "width 0.45s cubic-bezier(0.32,0.72,0,1)",
                boxShadow: "none",
                borderRadius: "16px",
              }}
            >
              <Artwork
                src={current.artwork}
                alt={current.title}
                className="h-full w-full"
                rounded="rounded-2xl"
                eager
                size={500}
              />
            </div>

            {/* Title row — title/artist left, actions right-aligned to the same edge */}
            <div className="mt-6 flex w-full items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="truncate text-[31px] leading-[1.08] text-white select-none" style={{ fontFamily: "var(--font-player)", fontWeight: 750, letterSpacing: "-0.04em" }}>
                  {current.explicit && <span className="inline-flex align-middle mr-2"><ExplicitBadge /></span>}
                  {current.title}
                </h1>
                <p className="mt-1 truncate text-[14px]">
                  <ArtistName
                    track={current}
                    onNavigate={dismiss}
                    className="text-white/80 transition hover:text-white hover:underline underline-offset-2"
                  />
                  {current.album ? <span className="text-white/40">{` — ${current.album}`}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={() => void toggleFavorite(current)}
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/6 transition-colors duration-150 hover:bg-white/12 active:bg-white/15"
                  aria-label={liked ? "Unfavorite" : "Favorite"}
                >
                  <Heart
                    size={18}
                    strokeWidth={liked ? 0 : 1.8}
                    fill={liked ? "currentColor" : "none"}
                    className={liked ? "text-white" : "text-white/70"}
                  />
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

            {/* Transport — shuffle · previous · play/pause · next · repeat */}
            <div className="mt-6 flex w-full items-center justify-center gap-6">
              <button
                onClick={toggleShuffle}
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors duration-150 hover:bg-white/10 ${shuffle ? "text-white" : "text-white/55 hover:text-white/85"}`}
                aria-label="Shuffle"
              >
                <Shuffle size={24} strokeWidth={2.2} />
              </button>
              <button onClick={prev} className="np-transport-btn inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/10 active:bg-white/15" aria-label="Previous">
                <img src={PLAYER_ICONS.back} alt="" className="h-5 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
              </button>
              <button
                onClick={toggle}
                className="grid h-16 w-16 shrink-0 aspect-square place-items-center rounded-full transition-colors duration-150 hover:bg-white/10 active:bg-white/15"
                aria-label={playing ? "Pause" : "Play"}
              >
                <img src={playing ? PLAYER_ICONS.pause : PLAYER_ICONS.play} alt="" className="h-11 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
              </button>
              <button onClick={() => next()} className="np-transport-btn inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/10 active:bg-white/15" aria-label="Next">
                <img src={PLAYER_ICONS.next} alt="" className="h-5 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
              </button>
              <button
                onClick={cycleRepeat}
                className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors duration-150 hover:bg-white/10 ${repeat !== "off" ? "text-white" : "text-white/55 hover:text-white/85"}`}
                aria-label="Repeat"
              >
                {repeat === "one" ? (
                  <Repeat1 size={24} strokeWidth={2.2} />
                ) : (
                  <Repeat size={24} strokeWidth={2.2} />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right panel — docks only when toggled; transparent (floats on the art glow) */}
        {view && (
          <div
            key={view}
            className="np-panel-in pointer-events-auto flex min-h-0 shrink-0 flex-col flex-1 min-w-0"
          >
            <div className="min-h-0 flex-1 pt-0">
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
            className={`grid h-10 w-10 place-items-center rounded-full transition-colors duration-150 ${
              view === "lyrics"
                ? "bg-white text-black"
                : "text-white/65 hover:bg-white/10 hover:text-white"
            } ${!hasLyrics ? "pointer-events-none opacity-25" : ""}`}
          >
            <img src={PLAYER_ICONS.lyrics} alt="" className="h-5 w-auto object-contain" style={{ filter: view === "lyrics" ? "brightness(0)" : "brightness(0) invert(1)" }} draggable={false} />
          </button>
          <button
            onClick={() => toggleView("queue")}
            aria-pressed={view === "queue"}
            className={`flex items-center gap-2 rounded-full px-3 py-2 text-[12px] font-semibold transition-colors duration-150 ${
              view === "queue" ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white"
            }`}
          >
            <img src={PLAYER_ICONS.queue} alt="" className="h-4 w-auto object-contain" style={{ filter: "brightness(0) invert(1)" }} draggable={false} />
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
  const { showNowPlaying, current } = usePlayer(useShallow((s) => ({ showNowPlaying: s.showNowPlaying, current: s.current })));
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
