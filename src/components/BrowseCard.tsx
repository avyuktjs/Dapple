import { useEffect, useState } from "react";
import type { GenreMeta } from "../../shared/types";
import { GENRE_ICONS } from "../lib/genre-icons";
import { artworkVariant } from "./ui";

/**
 * Spotify-style browse tile: a saturated gradient, bold title top-left, and a
 * tilted square cover tucked into the bottom-right corner.
 */
export function BrowseCard({
  genre,
  cover,
  onOpen,
}: {
  genre: GenreMeta;
  cover?: string;
  onOpen: () => void;
}) {
  const Icon = GENRE_ICONS[genre.id] ?? GENRE_ICONS.music;
  const [failed, setFailed] = useState(false);
  const src = cover ? artworkVariant(cover, 250) ?? cover : undefined;
  const editorial = /c\.saavncdn\.com\/editorial\//.test(cover ?? "");

  useEffect(() => {
    setFailed(false);
  }, [cover]);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Browse ${genre.title}`}
      className="group relative aspect-[16/9] overflow-hidden rounded-xl text-left shadow-lg shadow-black/25 transition duration-200 hover:brightness-[1.06] active:scale-[0.99] sm:rounded-2xl"
      style={{
        background: `linear-gradient(135deg, ${genre.colors[0]} 0%, ${genre.colors[1]} 100%)`,
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_0%,rgba(255,255,255,0.2),transparent_55%)]"
      />
      <span className="relative z-10 block max-w-[78%] px-3 pt-3 text-[15px] font-extrabold leading-[1.08] tracking-[-0.02em] text-white drop-shadow-sm sm:px-4 sm:pt-4 sm:text-[18px] lg:text-[20px]">
        {genre.title}
      </span>

      <span className="absolute -bottom-[22%] -right-[7%] aspect-square w-[55%] rotate-[25deg] overflow-hidden rounded-md shadow-[0_18px_36px_-14px_rgba(0,0,0,0.7)] ring-1 ring-white/20 transition-transform duration-500 ease-out group-hover:rotate-[18deg] group-hover:scale-[1.04] sm:rounded-lg">
        {src && !failed ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover ${editorial ? "origin-[center_68%] scale-[1.18]" : ""}`}
          />
        ) : (
          <span
            className="grid h-full w-full place-items-center"
            style={{
              background: `linear-gradient(160deg, ${genre.colors[0]} 0%, ${genre.colors[1]} 100%)`,
            }}
          >
            <Icon size={30} strokeWidth={1.4} className="text-white/70" />
          </span>
        )}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-white/10"
        />
      </span>
    </button>
  );
}
