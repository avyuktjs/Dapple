import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Play, Loader2 } from "lucide-react";
import type { Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { ArtistName, Artwork, Empty, Skeleton } from "../components/ui";

/**
 * Deep link: /player/<trackId> opens the track and one tap starts playback.
 * Works both for full ids (`jiosaavn:BhKP6P-H`) and bare ones (`BhKP6P-H`).
 */
export default function PlayerPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const play = usePlayer((s) => s.play);
  const [track, setTrack] = useState<Track | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const raw = decodeURIComponent(id);
    const full = raw.includes(":") ? raw : `jiosaavn:${raw}`;
    setTrack(null);
    setNotFound(false);
    api.track(full).then(setTrack).catch(() => setNotFound(true));
  }, [id]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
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

  return (
    <div className="grid min-h-[72vh] place-items-center px-6 py-8">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <Artwork
          src={track.artwork}
          alt={track.title}
          className="h-64 w-64 rounded-3xl shadow-[0_32px_80px_rgba(0,0,0,0.7)] ring-1 ring-white/10 sm:h-72 sm:w-72"
          eager
          size={500}
        />
        <p className="mt-6 text-[10.5px] font-bold uppercase tracking-[0.26em] text-accent/90">Ready to play</p>
        <h1 className="mt-2 text-[24px] font-extrabold leading-tight tracking-tight text-white">{track.title}</h1>
        <p className="mt-1.5 text-[13px] text-white/55">
          <ArtistName track={track} className="transition hover:text-white hover:underline underline-offset-2" />
        </p>

        <button
          onClick={() => {
            play(track);
            navigate("/", { replace: true });
          }}
          className="mt-7 flex h-14 items-center gap-3 rounded-full bg-white pl-5 pr-7 text-[14px] font-bold text-ink transition hover:scale-105 active:scale-95"
        >
          <Play size={20} fill="currentColor" /> Play now
        </button>
        <button onClick={() => navigate("/", { replace: true })} className="mt-4 text-[11.5px] text-white/40 underline-offset-2 transition hover:text-white/70 hover:underline">
          Go to home
        </button>
      </div>
    </div>
  );
}
