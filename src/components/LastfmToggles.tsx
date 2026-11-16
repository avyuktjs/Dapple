import { useState } from "react";

/** Toggles for what Dapple Music sends to Last.fm (per-device, stored in localStorage). */
export default function LastfmToggles() {
  // Now-playing is OFF by default: Last.fm has no "clear now-playing" API,
  // so the status sticks on the profile until something replaces it.
  // Default ON: Last.fm announces the current track like Spotify; cleared when the next track plays.
  const [nowPlaying, setNowPlaying] = useState(() => {
    try {
      return localStorage.getItem("dapple.lastfm.nowplaying") !== "0";
    } catch {
      return true;
    }
  });
  const [scrobble, setScrobble] = useState(() => {
    try {
      return localStorage.getItem("dapple.lastfm.scrobble") !== "0";
    } catch {
      return true;
    }
  });
  const save = (key: string, value: boolean) => {
    try {
      localStorage.setItem(key, value ? "1" : "0");
    } catch {
      // ignore storage failures
    }
  };

  return (
    <div className="space-y-2 border-t border-white/8 pt-3">
      <ToggleRow
        label="Show as now playing"
        hint="Shows the current track banner on your Last.fm profile, like Spotify. Sticks until the next track starts or it ages out."
        on={nowPlaying}
        onChange={(v) => {
          setNowPlaying(v);
          save("dapple.lastfm.nowplaying", v);
        }}
      />
      <ToggleRow
        label="Scrobble plays"
        hint="Sends a scrobble once you're 50% through a track."
        on={scrobble}
        onChange={(v) => {
          setScrobble(v);
          save("dapple.lastfm.scrobble", v);
        }}
      />
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[12px] font-medium">{label}</p>
        {hint && <p className="text-[10.5px] leading-snug text-mute">{hint}</p>}
      </div>
      <button
        onClick={() => onChange(!on)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "toggle-lime" : "bg-white/15"}`}
        aria-pressed={on}
        aria-label={label}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`}
        />
      </button>
    </div>
  );
}
