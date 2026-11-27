import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { fmtTime } from "../lib/format";

/**
 * Seek bar used by both full-screen players.
 *
 * The native range input stays on top for real interaction (drag, click,
 * keyboard, touch), while the rail/fill/thumb are custom so the control
 * stays crisp and consistent instead of using the browser default.
 */
export function SeekBar({
  position,
  duration,
  onSeek,
  className = "",
}: {
  position: number;
  duration: number;
  onSeek: (v: number) => void;
  className?: string;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSeekAt = useRef(0);

  const total = Math.max(0, duration || 0);
  const shown = Math.min(Math.max(0, preview ?? position), total);
  const pct = total > 0 ? Math.min(1, shown / total) : 0;

  const hoverPct =
    total > 0 && hover !== null ? Math.min(1, Math.max(0, hover / total)) : pct;
  const bubbleValue = dragging ? shown : hover ?? shown;
  const bubblePct = dragging ? pct : hover !== null ? hoverPct : pct;
  const showBubble = total > 0 && (dragging || hover !== null);

  /* Value under the pointer, based on the input's full-width hit area. */
  const valueAt = (e: ReactPointerEvent<HTMLInputElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
    return Math.min(total, Math.max(0, ratio) * total);
  };

  /* Finish a drag even when the pointer is released outside the bar. */
  useEffect(() => {
    if (!dragging) return;
    const finish = () => {
      const el = inputRef.current;
      if (el) onSeek(Number(el.value));
      setPreview(null);
      setDragging(false);
      setHover(null);
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [dragging, onSeek]);

  return (
    <div
      className={`seek ${dragging ? "is-dragging" : ""} ${className}`}
      style={{ "--seek-pct": pct } as CSSProperties}
    >
      <div className="seek-bar">
        <div className="seek-rail" aria-hidden />
        <div className="seek-fill" aria-hidden />
        <div className="seek-thumb" aria-hidden />
        <div
          className="seek-bubble"
          data-show={showBubble ? "true" : "false"}
          style={{ left: `clamp(26px, calc(6px + (100% - 12px) * ${bubblePct}), calc(100% - 26px))` }}
          aria-hidden
        >
          {fmtTime(bubbleValue)}
        </div>
        <input
          ref={inputRef}
          type="range"
          min={0}
          max={total}
          step={0.5}
          value={shown}
          onChange={(e) => {
            const v = Number(e.target.value);
            setPreview(v);
            const now = Date.now();
            if (now - lastSeekAt.current >= 80) {
              lastSeekAt.current = now;
              onSeek(v);
            }
          }}
          onPointerMove={(e) => {
            if (!dragging && e.pointerType !== "touch") setHover(valueAt(e));
          }}
          onPointerDown={() => {
            lastSeekAt.current = 0;
            setDragging(true);
          }}
          onPointerLeave={() => {
            if (!dragging) setHover(null);
          }}
          onKeyUp={() => {
            if (preview === null) return;
            const el = inputRef.current;
            if (el) onSeek(Number(el.value));
            setPreview(null);
          }}
          onBlur={() => {
            if (preview !== null) {
              onSeek(preview);
              setPreview(null);
            }
            setHover(null);
          }}
          aria-label="Seek"
          aria-valuetext={`${fmtTime(shown)} of ${fmtTime(total)}`}
          className="seek-input"
        />
      </div>
      <div className="seek-times" aria-hidden>
        <span className={dragging ? "is-live" : undefined}>{fmtTime(shown)}</span>
        <span>-{fmtTime(Math.max(0, total - shown))}</span>
      </div>
    </div>
  );
}
