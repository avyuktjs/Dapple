import { create } from "zustand";
import type { Lyrics, Playlist, Track } from "../../shared/types";
import { api, streamUrl } from "./api";
import { MAX_PLAYS, mergePlays, uniqueRecent, type Play } from "./taste";

let lastHistoryTrack = "";
let lastHistoryAt = 0;

/** Normalise a title for duplicate detection (same song, re-uploads, feat. chaos). */
const normTitle = (value?: string): string =>
  (value ?? "")
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(official|music|video|audio|lyric(al)?s?|remaster(ed)?|slowed|reverb|hd|4k)\b/g, " ")
    // same recording in different dress — these never make it a "different" song
    .replace(/\b(lofi|flip|remix|mix|version|edit|cover|unplugged|karaoke|teaser|trailer|mashup|instrumental)\b/g, " ")
    .replace(/\bfeat(\.|uring)?\s.*$/i, " ")
    .replace(/\bft\.?\s.*$/i, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Same-song match across re-uploads: exact, one is a whole-word prefix of the
 * other ("naam lofi flip" → "naam"), or the shorter normalized title is a
 * prefix of the longer (≥5 chars, e.g. "espresso" ⊂ "espresso from house…").
 * Word-prefix matching lets short 4-letter seeds like "Naam" still dedupe
 * their re-uploads — the old "≥5 chars only" rule leaked all of them.
 */
const sameSong = (a: string, b: string): boolean => {
  if (!a || !b) return false;
  if (a === b) return true;
  const aw = a.split(" ").filter(Boolean);
  const bw = b.split(" ").filter(Boolean);
  if (!aw.length || !bw.length) return false;
  const [short, long] = aw.length <= bw.length ? [aw, bw] : [bw, aw];
  if (short.every((w, i) => long[i] === w)) return true; // word-boundary prefix
  const sa = short.join(" ");
  const la = long.join(" ");
  return sa.length >= 5 && la.startsWith(sa);
};

const excludedByTitle = (titles: string[], n: string) => titles.some((t) => sameSong(t, n));

/**
 * Playback ordering for catalog lists that can hold many uploads of the same
 * recording — searching a song title returns the original plus every cover,
 * lofi flip, and re-upload. Keep the selected upload, then one entry per
 * distinct song, so tapping a result doesn't play the same song five times in
 * a row. The visible results list stays untouched; "Play all" uses this too.
 */
export function dedupeSongVersions(list: Track[], seedId?: string): Track[] {
  const seed = seedId ? list.find((t) => t.id === seedId) : undefined;
  const seedTitle = seed ? normTitle(seed.title) : "";
  const out: Track[] = [];
  const seen: string[] = [];
  for (const track of list) {
    const n = normTitle(track.title);
    const isSeed = !!seed && track.id === seed.id;
    // Drop every other version/re-upload of the song the user picked.
    if (!isSeed && n && seedTitle && sameSong(n, seedTitle)) continue;
    // Then keep only the first upload of each remaining distinct song.
    if (!isSeed && n && excludedByTitle(seen, n)) continue;
    out.push(track);
    if (n) seen.push(n);
  }
  return out.length ? out : list.slice(0, 1);
}

/** Full exclusion: current + queue + recent listening history (preferred — avoids staleness). */
const collectExclusions = (s: {
  current: Track | null;
  queue: Track[];
  history: { track: Track }[];
}) => {
  const ids = new Set(s.queue.map((t) => t.id));
  const titles: string[] = [];
  const addT = (t: Track | null | undefined) => {
    if (!t) return;
    ids.add(t.id);
    const n = normTitle(t.title);
    if (n) titles.push(n);
  };
  addT(s.current);
  for (const h of s.history.slice(0, 80)) addT(h.track);
  return { ids, titles };
};

/** Minimal exclusion: current + queue only. Used when the full pool would empty. */
const collectMinimalExclusions = (s: { current: Track | null; queue: Track[] }) => {
  const ids = new Set(s.queue.map((t) => t.id));
  const titles: string[] = [];
  const addT = (t: Track | null | undefined) => {
    if (!t) return;
    ids.add(t.id);
    const n = normTitle(t.title);
    if (n) titles.push(n);
  };
  addT(s.current);
  return { ids, titles };
};

const dedupePool = (
  tracks: Track[],
  exclude: { ids: Set<string>; titles: string[] }
): Track[] => {
  const out: Track[] = [];
  const seen = new Set<string>();
  for (const t of tracks) {
    if (exclude.ids.has(t.id)) continue;
    const n = normTitle(t.title);
    if (!n || seen.has(n) || excludedByTitle(exclude.titles, n)) continue;
    seen.add(n);
    out.push(t);
    if (out.length >= 24) break;
  }
  return out;
};

/** How many autoplay picks get appended to the queue (and shown in Up Next) in one go. */
const AUTOPLAY_BATCH = 12;
/** At most this many picks per primary artist in a batch — the rest must be other voices. */
const AUTOPLAY_MAX_PER_ARTIST = 2;

/** First artist (lowercased) — the unit the per-artist cap is applied to. */
const primaryArtistKey = (t: Track) => (t.artist ?? "").split(",")[0].trim().toLowerCase();

export type Repeat = "off" | "all" | "one";

const LS = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(`sonora:${key}`);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(`sonora:${key}`, JSON.stringify(value));
    } catch {
      /* quota */
    }
  },
};

interface State {
  current: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  loading: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  rate: number;
  shuffle: boolean;
  repeat: Repeat;
  crossfade: boolean;
  crossfadeSeconds: number;
  autoplay: boolean;
  sleepAt: number | null;
  error: string | null;
  lyrics: Lyrics | null;
  lyricsLoading: boolean;
  showNowPlaying: boolean;
  showQueue: boolean;
  toast: string | null;

  favorites: Track[];
  playlists: Playlist[];
  /** One row per track, newest first — what the History tab shows. */
  history: Play[];
  /** Every play event, repeats included — the signal the taste model scores. */
  plays: Play[];
  /** Bumped when favourites or synced history change so taste shelves can rebuild. */
  libraryVersion: number;
  downloaded: string[];
  batterySaver: boolean;
  setBatterySaver: (v: boolean) => void;

  room: { code: string; role: "host" | "guest"; peers: number } | null;
  /** Index in `queue` where the autoplay-appended section starts; null when the queue is all explicit. */
  autoplayFrom: number | null;

  play: (track: Track, queue?: Track[], index?: number) => void;
  playCollection: (tracks: Track[], start?: number) => void;
  toggle: () => void;
  next: (auto?: boolean) => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  setRate: (r: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setCrossfade: (v: boolean) => void;
  setCrossfadeSeconds: (seconds: number) => void;
  setAutoplay: (v: boolean) => void;
  advanceAutoplay: () => Promise<void>;
  setSleep: (minutes: number | null) => void;
  enqueue: (track: Track, next?: boolean) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  /** Move a queue item from one position to another, keeping the current index and autoplay boundary correct. */
  moveInQueue: (from: number, to: number) => void;

  setShowNowPlaying: (v: boolean) => void;
  /** Fetch lyrics for the current track if they aren't loaded yet (e.g. after a failed first attempt). */
  loadLyrics: () => void;
  setShowQueue: (v: boolean) => void;
  notify: (msg: string) => void;

  loadLibrary: () => Promise<void>;
  toggleFavorite: (t: Track) => Promise<void>;
  isFavorite: (id: string) => boolean;
  createPlaylist: (name: string, artwork?: string) => Promise<Playlist | undefined>;
  renamePlaylist: (id: string, name: string) => Promise<Playlist | undefined>;
  deletePlaylist: (id: string) => Promise<void>;
  addToPlaylist: (playlistId: string, t: Track) => Promise<void>;
  download: (t: Track) => Promise<void>;
  setRoom: (room: State["room"]) => void;
}

/* ---------------- audio engine ---------------- */

let el: HTMLAudioElement | null = null;
let tick: number | null = null;
let sleepTimer: ReturnType<typeof setInterval> | null = null;
let loadingNewSrc = false;
/** True while an autoplay refill is in flight — the ticker must not re-enter. */
let advancingAutoplay = false;
/** Monotonic token so a superseded load can never overwrite newer state. */
let loadSeq = 0;
/** Same for lyrics — two fetches (load + tab open) can race on track change. */
let lyricsSeq = 0;
/** Set once the store's ticker callback exists (the audio element is created earlier). */
let onPlayTick: (() => void) | null = null;

function audio(): HTMLAudioElement {
  if (!el) {
    el = new Audio();
    el.setAttribute("data-sonora-audio", "");
    el.style.display = "none";
    if (typeof document !== "undefined") document.body.appendChild(el);
    el.preload = "auto";
    // Keep the ticker aligned with actual playback, including pauses triggered
    // outside our toggle (media keys, system audio focus, sleep timer).
    el.addEventListener("pause", () => { if (!loadingNewSrc) stopTicker(); });
    el.addEventListener("play", () => { if (!document.hidden) onPlayTick?.(); });
  }
  return el;
}

function cancelCrossfade() {
  // no-op — crossfade removed
}

function fadeTo(target: number): void {
  audio().volume = Math.min(1, Math.max(0, target));
}

function startTicker(set: () => void): void {
  if (tick) window.clearInterval(tick);
  // 2 Hz is enough for a progress bar and halves React re-renders vs 250ms.
  tick = window.setInterval(() => {
    if (el && !document.hidden) set();
  }, 500);
}

function stopTicker(): void {
  if (tick) window.clearInterval(tick);
  tick = null;
}

const relatedCache = new Map<string, { tracks: Track[]; at: number }>();
const relatedInflight = new Map<string, Promise<Track[]>>();
const RELATED_TTL = 10 * 60_000;
/** Track id whose queue-end autoplay refill we already warmed. */
let prefetchedFor: string | null = null;

/**
 * Related-songs lookup with an in-memory cache. Autoplay calls this at the end
 * of the queue; warming it while the last track is still playing means the
 * next song starts in milliseconds instead of waiting on a cold server lookup.
 */
function relatedTracks(track: Track): Promise<Track[]> {
  const hit = relatedCache.get(track.id);
  if (hit && Date.now() - hit.at < RELATED_TTL) return Promise.resolve(hit.tracks);
  const inflight = relatedInflight.get(track.id);
  if (inflight) return inflight;
  const p = api
    .related(track)
    .then((res) => {
      const tracks = res.tracks ?? [];
      // Don't cache an empty result: a transient upstream miss shouldn't kill
      // autoplay for the next ten minutes.
      if (tracks.length) {
        if (relatedCache.size >= 24) {
          let oldestKey: string | null = null;
          let oldestAt = Infinity;
          for (const [k, v] of relatedCache) {
            if (v.at < oldestAt) {
              oldestAt = v.at;
              oldestKey = k;
            }
          }
          if (oldestKey) relatedCache.delete(oldestKey);
        }
        relatedCache.set(track.id, { tracks, at: Date.now() });
      }
      return tracks;
    })
    .finally(() => relatedInflight.delete(track.id));
  relatedInflight.set(track.id, p);
  return p;
}

// Module-level scrobble state for the currently playing track.
let scrobbleSentFor: string | null = null;
let songStartTs = 0; // epoch seconds when the current song started

let discordPresenceTimer: ReturnType<typeof setTimeout> | null = null;
let lastDiscordPresence = "";
function pushDiscordPresence(state: {
  track: Track | null;
  position: number;
  duration: number;
  playing: boolean;
}) {
  if (typeof window === "undefined") return;
  if (discordPresenceTimer) clearTimeout(discordPresenceTimer);
  discordPresenceTimer = setTimeout(() => {
    discordPresenceTimer = null;
    const payload = state.track
      ? {
          track: {
            title: state.track.title,
            artist: state.track.artist,
            album: state.track.album ?? null,
            artwork: state.track.artwork ?? null,
            duration: state.track.duration ?? 0,
          },
          position: Math.floor(state.position || 0),
          duration: Math.floor(state.duration || state.track.duration || 0),
          playing: state.playing,
        }
      : { playing: false };
    const json = JSON.stringify(payload);
    if (json === lastDiscordPresence) return;
    lastDiscordPresence = json;
    void fetch("/api/discord/presence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: json,
      keepalive: true,
    }).catch(() => {});
  }, 1200);
}

/** Whether the user wants the now-playing banner sent to Last.fm (like Spotify). Default ON. */
const lfNowPlayingPref = () => {
  try {
    return localStorage.getItem("dapple.lastfm.nowplaying") !== "0";
  } catch {
    return true;
  }
};
const lfScrobblePref = () => {
  try {
    return localStorage.getItem("dapple.lastfm.scrobble") !== "0";
  } catch {
    return true;
  }
};

export const usePlayer = create<State>((set, get) => {
  const effectiveVolume = () => {
    const { volume, muted } = get();
    const v = muted ? 0 : volume;
    return Math.min(1, Math.max(0, v));
  };

  function tickerCb() {
    const a = audio();
    if (!a) return;
    const previous = usePlayer.getState().position;
    // Skip redundant store writes (every write re-renders all player subscribers),
    // but still run the end-of-track checks below.
    if (Math.abs(a.currentTime - previous) >= 0.4) {
      const patch: Partial<State> = { position: a.currentTime };
      if (Number.isFinite(a.duration) && a.duration > 0) patch.duration = a.duration;
      set(patch as State);
    }

    // Advance when track naturally ends
    if (a.ended && !loadingNewSrc && !advancingAutoplay) {
      usePlayer.getState().next(true);
    }

    // Extra safety: trigger autoplay when the final track in the queue reaches its end.
    // Some deployed environments don't reliably dispatch `ended`, so we replicate it here
    // at the ticker level — same guard, same path.
    const st2 = usePlayer.getState();
    const dur = a.duration && isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    const remaining = dur - a.currentTime;
    if (
      dur > 0 &&
      remaining <= 0.75 &&
      st2.index >= st2.queue.length - 1 &&
      st2.queue.length > 0 &&
      st2.autoplay &&
      !st2.loading &&
      !advancingAutoplay &&
      !loadingNewSrc
    ) {
      usePlayer.getState().next(true);
    }

    // Warm the queue-end refill shortly before the last track finishes so the
    // next song starts without dead air. Runs once per track.
    const st = usePlayer.getState();

    // Scrobble once the track is at least 50% played (or 4 min in), using the
    // track's start time as the timestamp — the standard Last.fm rule.
    // Streams may report NaN/Infinity for a.duration, so fall back to the
    // catalog duration from metadata.
    const effDur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : (st.current?.duration ?? 0);
    if (
      st.current &&
      scrobbleSentFor !== st.current.id &&
      effDur >= 30 &&
      a.currentTime >= Math.min(effDur * 0.5, 240)
    ) {
      scrobbleSentFor = st.current.id;
      void (lfScrobblePref()
        ? api.lastfmScrobble({
            artist: st.current.artist,
            title: st.current.title,
            album: st.current.album ?? undefined,
            duration: Math.round(effDur),
            timestamp: songStartTs,
          })
        : Promise.resolve()).catch(() => {});
    }

    if (
      st.current &&
      st.index >= st.queue.length - 1 &&
      Number.isFinite(a.duration) &&
      a.duration > 0 &&
      a.duration - a.currentTime <= 25 &&
      prefetchedFor !== st.current.id
    ) {
      prefetchedFor = st.current.id;
      void relatedTracks(st.current).catch(() => {});
    }
  };

  const load = async (track: Track, autoplay: boolean, retry = false) => {
    const a = audio();
    const seq = ++loadSeq;
    prefetchedFor = null;
    scrobbleSentFor = null;
    songStartTs = Math.floor(Date.now() / 1000);
    set({ loading: true, error: null, position: 0, duration: track.duration || 0, lyrics: null, lyricsLoading: true });
    // Guard against 'ended' firing on the old src as we swap it out
    loadingNewSrc = true;
    const downloaded = get().downloaded.includes(track.id);
    // Prefer the direct CDN URL embedded in the track — no API round trip and
    // no service-worker hop before the audio starts. On retry, fall back to
    // the proxy with `fresh=1`, which re-resolves a valid URL server-side.
    const direct = !downloaded && !retry ? track.streamUrl : undefined;
    const base = direct ?? streamUrl(track.id, downloaded);
    a.src = retry && !downloaded ? `${base}${base.includes("?") ? "&" : "?"}fresh=1` : base;
    a.load();
    a.playbackRate = get().rate;
    try {
      await a.play();
      if (seq !== loadSeq) return;
      loadingNewSrc = false;
      a.volume = effectiveVolume();
      set({ playing: true, loading: false });
      startTicker(tickerCb);
      document.title = `${track.title} — ${track.artist} • Dapple Music`;
      pushDiscordPresence({ track, position: a.currentTime, duration: a.duration || track.duration || 0, playing: true });
      // Last.fm: announce the current track (spotify-style banner). It stays
      // until the next track starts or it ages out — Last.fm has no clear API.
      if (lfNowPlayingPref()) {
        void api.lastfmNowPlaying({ artist: track.artist, title: track.title, album: track.album ?? undefined, duration: track.duration }).catch(() => {});
      }
      // Recent plays stay on this device and also sync to the signed-in account.
      // `plays` keeps repeats (taste signal); `history` keeps one row per track.
      set((s) => {
        const playedAt = Date.now();
        const plays = [{ track, playedAt }, ...(s.plays ?? [])].slice(0, MAX_PLAYS);
        const history = uniqueRecent(plays, 60);
        LS.set("plays", plays);
        LS.set("history", history);
        return { plays, history };
      });
      // One request per new track, not per play/pause or resume.
      if (track.id !== lastHistoryTrack || Date.now() - lastHistoryAt > 30_000) {
        lastHistoryTrack = track.id;
        lastHistoryAt = Date.now();
        void api.addHistory(track).catch(() => {});
      }
      const lseq = ++lyricsSeq;
      void api
        .lyrics(track)
        .then((lyrics) => {
          if (lseq !== lyricsSeq || get().current?.id !== track.id) return;
          set({ lyrics, lyricsLoading: false });
        })
        .catch(() => {
          if (lseq !== lyricsSeq || get().current?.id !== track.id) return;
          set({ lyrics: null, lyricsLoading: false });
        });
      if ("mediaSession" in navigator) setMediaSession(track);
      if (!autoplay) {
        a.pause();
        set({ playing: false });
        pushDiscordPresence({ track, position: a.currentTime, duration: a.duration || track.duration || 0, playing: false });
      }
    } catch (err) {
      // A newer load owns the player now; this rejection is just the old src
      // being swapped out.
      if (seq !== loadSeq) return;
      loadingNewSrc = false;
      if (!retry) {
        // Transient CDN/upstream failures are the usual cause of "won't play".
        // One automatic retry recovers them without a manual tap.
        window.setTimeout(() => {
          if (seq === loadSeq && usePlayer.getState().current?.id === track.id) {
            void load(track, autoplay, true);
          }
        }, 400);
        return;
      }
      set({ playing: false, loading: false, lyricsLoading: false, error: "Could not play this track." });
      console.warn(err);
    }
  };

  onPlayTick = () => startTicker(tickerCb);

  return {
    current: null,
    queue: [],
    index: -1,
    playing: false,
    loading: false,
    position: 0,
    duration: 0,
    volume: Math.min(1, Math.max(0, LS.get("volume", 0.9))),
    muted: false,
    rate: LS.get("rate", 1),
    shuffle: LS.get("shuffle", false),
    repeat: LS.get<Repeat>("repeat", "off"),
    crossfade: (() => {
      const migrated = LS.get("crossfadeMigrated", false);
      let v = LS.get<boolean>("crossfade", false);
      if (!migrated && v === true) {
        v = false;
        LS.set("crossfade", false);
      }
      LS.set("crossfadeMigrated", true);
      return v;
    })(),
    crossfadeSeconds: LS.get("crossfadeSeconds", 12),
    autoplay: LS.get("autoplay", true),
    sleepAt: null,
    error: null,
    lyrics: null,
    lyricsLoading: false,

    showNowPlaying: false,
    showQueue: false,
    toast: null,

    favorites: [],
    playlists: [],
    history: LS.get<Play[]>("history", []),
    // Older installs only kept unique history; seed plays from it once.
    plays: (() => {
      const plays = LS.get<Play[]>("plays", []);
      return plays.length ? plays : LS.get<Play[]>("history", []);
    })(),
    libraryVersion: 0,
    downloaded: LS.get<string[]>("downloaded", []),
    batterySaver: LS.get<boolean>("batterySaver", false),
    setBatterySaver: (v) => {
      LS.set("batterySaver", v);
      if (typeof document !== "undefined") document.body.classList.toggle("battery-saver", v);
      set({ batterySaver: v });
      get().notify(v ? "Battery saver on" : "Battery saver off");
    },
    room: null,
    autoplayFrom: null,

    play: (track, queue, index) => {
      cancelCrossfade();
      const sameQueue = !!queue && queue === get().queue;
      const q = queue?.length ? queue : [track];
      const i = typeof index === "number" ? index : q.findIndex((t) => t.id === track.id);
      set({ queue: q, index: i < 0 ? 0 : i, current: track, ...(sameQueue ? {} : { autoplayFrom: null }) });
      void load(track, true);
    },

    playCollection: (tracks, start = 0) => {
      if (!tracks.length) return;
      cancelCrossfade();
      const track = tracks[start];
      set({ queue: tracks, index: start, current: track, autoplayFrom: null });
      void load(track, true);
    },

    toggle: () => {
      const a = audio();
      const current = get().current;
      if (!current) return;
      if (a.paused) {
        set({ loading: true, error: null });
        a.play()
          .then(() => {
            fadeTo(effectiveVolume());
            set({ playing: true, loading: false });
            startTicker(tickerCb);
            document.title = `${current.title} — ${current.artist} • Dapple Music`;
            pushDiscordPresence({ track: current, position: a.currentTime, duration: a.duration || current.duration || 0, playing: true });
          })
          .catch(() => {
            // The element may be sitting in a failed state (expired CDN URL,
            // aborted range). Reload it from scratch once.
            void load(current, true, true);
          });
      } else {
        a.pause();
        stopTicker();
        set({ playing: false });
        document.title = "Dapple Music";
        pushDiscordPresence({ track: current, position: a.currentTime, duration: a.duration || current.duration || 0, playing: false });
      }
    },

    next: (auto = true) => {
      cancelCrossfade();
      const { queue, index, shuffle, repeat } = get();
      if (!queue.length) return;
      if (repeat === "one") {
        const a = audio();
        a.currentTime = 0;
        void a.play();
        return;
      }
      const cur = get().current;
      const curNorm = normTitle(cur?.title);
      const isSameAsCurrent = (t: Track) => {
        if (!t) return false;
        if (cur && t.id === cur.id) return true;
        const n = normTitle(t.title);
        return !!(curNorm && n && sameSong(curNorm, n));
      };

      let nextIndex = -1;
      if (shuffle && queue.length > 1) {
        // Try to avoid repeating the same song/version in shuffle mode.
        for (let tries = 0; tries < queue.length; tries++) {
          nextIndex = Math.floor(Math.random() * queue.length);
          if (nextIndex === index) continue;
          if (!isSameAsCurrent(queue[nextIndex])) break;
        }
        if (nextIndex === index || nextIndex < 0 || isSameAsCurrent(queue[nextIndex])) {
          do nextIndex = Math.floor(Math.random() * queue.length);
          while (nextIndex === index);
        }
      } else {
        nextIndex = index + 1;
        // Skip duplicate versions of the same song adjacent in queue.
        while (nextIndex < queue.length && isSameAsCurrent(queue[nextIndex])) nextIndex++;
      }
      if (nextIndex >= queue.length) {
        if (repeat === "all") {
          nextIndex = 0;
          while (nextIndex < queue.length && nextIndex !== index && isSameAsCurrent(queue[nextIndex])) nextIndex++;
          if (nextIndex >= queue.length || isSameAsCurrent(queue[nextIndex])) nextIndex = 0;
        }
        else if (auto && get().autoplay) {
          void get().advanceAutoplay();
          return;
        }
        else {
          const a = audio();
          a.pause();
          // Nothing left to play: stop the ticker, otherwise `ended` stays true
          // and it keeps calling next() forever.
          stopTicker();
          set({ playing: false });
          document.title = "Dapple Music";
          const current = get().current;
          pushDiscordPresence({ track: current, position: a.currentTime, duration: a.duration || current?.duration || 0, playing: false });
          return;
        }
      }
      const track = queue[nextIndex];
      if (!track) return;
      set({ index: nextIndex, current: track });
      void load(track, true);
    },

    prev: () => {
      cancelCrossfade();
      const { queue, index } = get();
      const a = audio();
      if (a.currentTime > 4 || index <= 0) {
        a.currentTime = 0;
        return;
      }
      const track = queue[index - 1];
      if (!track) return;
      set({ index: index - 1, current: track });
      void load(track, true);
    },

    seek: (seconds) => {
      const a = audio();
      a.currentTime = Math.max(0, Math.min(seconds, a.duration || 0));
      set({ position: a.currentTime });
      const current = get().current;
      if (current) pushDiscordPresence({ track: current, position: a.currentTime, duration: a.duration || current.duration || 0, playing: !a.paused });
    },

    setVolume: (v) => {
      const clamped = Math.min(1, Math.max(0, v));
      LS.set("volume", clamped);
      set({ volume: clamped, muted: false });
      audio().volume = clamped;
    },

    toggleMute: () => {
      const muted = !get().muted;
      set({ muted });
      audio().volume = muted ? 0 : Math.min(1, Math.max(0, get().volume));
    },

    setRate: (r) => {
      LS.set("rate", r);
      set({ rate: r });
      audio().playbackRate = r;
    },

    toggleShuffle: () => {
      const shuffle = !get().shuffle;
      LS.set("shuffle", shuffle);
      set({ shuffle });
    },

    cycleRepeat: () => {
      const order: Repeat[] = ["off", "all", "one"];
      const repeat = order[(order.indexOf(get().repeat) + 1) % order.length];
      LS.set("repeat", repeat);
      set({ repeat });
    },

    setCrossfade: (v) => {
      LS.set("crossfade", v);
      set({ crossfade: v });
    },

    setCrossfadeSeconds: (seconds) => {
      const crossfadeSeconds = Math.max(1, Math.min(12, Math.round(seconds)));
      LS.set("crossfadeSeconds", crossfadeSeconds);
      set({ crossfadeSeconds });
    },

    setAutoplay: (v) => {
      LS.set("autoplay", v);
      set({ autoplay: v });
    },

    advanceAutoplay: async () => {
      // The end-of-track ticker fires every 250ms and `ended` stays true until
      // the next source starts. Without this guard a slow related-songs fetch
      // triggers a dozen concurrent refills, which append several tracks and
      // race each other — the last one can pause playback. Never re-enter.
      if (advancingAutoplay) return;
      advancingAutoplay = true;
      try {
        const s = get();
        const current = s.current;
        if (!current) return;
        // The explicit queue is exhausted — refill it with ranked, same-vibe
        // tracks (server scores: artist > album > language > mood) and APPEND
        // them so the playlist/album you started plays fully first, the picks
        // show up in Up Next, and prev/skip still work across the boundary.
        set({ loading: true });
        /* Wave-stability: seed each refill with BOTH (a) the last EXPLICIT
           track the user queued (a stable taste anchor, unaffected by the
           widening session) and (b) the currently playing track. Tracks in
           BOTH pools are consensus candidates — play those first. This stops
           waves 2+ from drifting into random moods. */
        let tracks: Track[] = [];
        try {
          const anchorTrack =
            s.autoplayFrom && s.autoplayFrom > 0 && s.queue.length > s.autoplayFrom - 1
              ? s.queue[s.autoplayFrom - 1]
              : null;
          const [listAnchor, listCurrent] = await Promise.all([
            anchorTrack && anchorTrack.id !== current.id
              ? relatedTracks(anchorTrack).catch(() => [] as Track[])
              : Promise.resolve([] as Track[]),
            relatedTracks(current).catch(() => [] as Track[]),
          ]);
          const idsAnchor = new Set(listAnchor.map((t) => t.id));
          const idsCurrent = new Set(listCurrent.map((t) => t.id));
          tracks = [
            ...listAnchor.filter((t) => idsCurrent.has(t.id)),   // consensus
            ...listAnchor.filter((t) => !idsCurrent.has(t.id)),  // anchor-only
            ...listCurrent.filter((t) => !idsAnchor.has(t.id)),  // current-only
          ];
        } catch {
          tracks = [];
        }
        // The user picked something else while we were fetching — that load
        // owns the player now.
        if (get().current?.id !== current.id) return;
        // Prefer excluding everything heard; fall back to minimal if that empties the pool.
        const minimal = collectMinimalExclusions(get());
        const idOnly = { ids: minimal.ids, titles: [] as string[] };
        const pickFrom = (ex: { ids: Set<string>; titles: string[] }): Track[] => {
          const out: Track[] = [];
          const outIds = new Set<string>();
          const outTitles: string[] = [];
          const artistCount = new Map<string, number>();
          const albumCount = new Map<string, number>();
          const eligible = dedupePool(tracks, ex);
          // Seed the anti-repetition clock with the track that is CURRENTLY playing
          // (the last explicit queue track) — otherwise an artist-heavy seed opens
          // with four of its own.
          let lastKey = primaryArtistKey(current);
          const tryFill = (pass: 1 | 2 | 3) => {
            for (const candidate of eligible) {
              if (out.length >= AUTOPLAY_BATCH) break;
              if (outIds.has(candidate.id)) continue;
              const key = primaryArtistKey(candidate);
              const count = artistCount.get(key) ?? 0;
              if (count >= AUTOPLAY_MAX_PER_ARTIST) continue;
              const albKey = candidate.collectionId ?? "";
              if (albKey && (albumCount.get(albKey) ?? 0) >= 1) continue;
              const n = normTitle(candidate.title);
              if (n && excludedByTitle(outTitles, n)) continue;
              // Pass 1+2: never the same primary artist as the previous pick when
              // any different-artist candidate exists (radio-anti-clustering).
              if (pass < 3 && key === lastKey) continue;
              out.push(candidate);
              outIds.add(candidate.id);
              artistCount.set(key, count + 1);
              if (albKey) albumCount.set(albKey, (albumCount.get(albKey) ?? 0) + 1);
              if (n) outTitles.push(n);
              lastKey = key;
            }
          };
          tryFill(1); // strict: different artist than the previous pick
          tryFill(2); // relaxed: same artist allowed, still capped per artist
          tryFill(3); // last resort: ignore the consecutive-artist rule entirely
          return out;
        };
        // Progressively relax exclusions — heard-history → current queue only → ids only
        // (never re-adds a track that is already queued) — so playback never dead-ends.
        let picks = pickFrom(collectExclusions(s));
        if (!picks.length) picks = pickFrom(minimal);
        if (!picks.length) picks = pickFrom(idOnly);
        if (!picks.length) {
          const a = audio();
          a.pause();
          // `ended` remains true after pause, so stop the ticker or it will keep
          // retrying this dead end forever.
          stopTicker();
          set({ playing: false, loading: false });
          document.title = "Dapple Music";
          const currentNow = get().current;
          pushDiscordPresence({ track: currentNow, position: a.currentTime, duration: a.duration || currentNow?.duration || 0, playing: false });
          get().notify("No similar songs found");
          return;
        }
        const { queue, index } = get();
        // Drop anything stale after the current position, then append the batch.
        const base = queue.slice(0, Math.max(0, index) + 1);
        set({ queue: [...base, ...picks], index: base.length, current: picks[0], autoplayFrom: base.length });
        void load(picks[0], true);
        get().notify("Autoplay · similar songs queued");
      } finally {
        advancingAutoplay = false;
      }
    },

    setSleep: (minutes) => {
      if (sleepTimer) {
        clearInterval(sleepTimer);
        sleepTimer = null;
      }
      if (!minutes) {
        set({ sleepAt: null });
        return;
      }
      const at = Date.now() + minutes * 60_000;
      set({ sleepAt: at });
      sleepTimer = setInterval(() => {
        if (Date.now() >= at) {
          const a = audio();
          a.pause();
          set({ playing: false, sleepAt: null });
          if (sleepTimer) clearInterval(sleepTimer);
          sleepTimer = null;
          document.title = "Dapple Music";
          const current = get().current;
          pushDiscordPresence({ track: current, position: a.currentTime, duration: a.duration || current?.duration || 0, playing: false });
          get().notify("Sleep timer finished");
        }
      }, 1000);
    },

    enqueue: (track, next = false) => {
      const { queue, index, autoplayFrom } = get();
      const insertAt = next ? index + 1 : queue.length;
      const copy = [...queue];
      copy.splice(insertAt, 0, track);
      // Keep the autoplay boundary correct when inserting before it.
      const autoplayFromNext =
        autoplayFrom != null && insertAt <= autoplayFrom ? autoplayFrom + 1 : autoplayFrom;
      set({ queue: copy, autoplayFrom: autoplayFromNext });
      get().notify(next ? "Playing next" : "Added to queue");
    },

    removeFromQueue: (i) =>
      set((s) => {
        const queue = s.queue.filter((_, idx) => idx !== i);
        let autoplayFrom = s.autoplayFrom;
        if (autoplayFrom != null) {
          if (i < autoplayFrom) autoplayFrom -= 1;
          if (autoplayFrom >= queue.length) autoplayFrom = null; // autoplay section fully removed
        }
        return { queue, index: i < s.index ? s.index - 1 : s.index, autoplayFrom };
      }),

    moveInQueue: (from, to) =>
      set((s) => {
        const queue = [...s.queue];
        if (from < 0 || from >= queue.length) return {};
        const [item] = queue.splice(from, 1);
        const insertAt = Math.max(0, Math.min(to, queue.length));
        queue.splice(insertAt, 0, item);
        let index = s.index;
        if (from === index) index = insertAt;
        else if (from < index && insertAt >= index) index -= 1;
        else if (from > index && insertAt <= index) index += 1;
        let autoplayFrom = s.autoplayFrom;
        if (autoplayFrom != null) {
          if (from < autoplayFrom && insertAt >= autoplayFrom) autoplayFrom -= 1;
          else if (from >= autoplayFrom && insertAt < autoplayFrom) autoplayFrom += 1;
        }
        return { queue, index, autoplayFrom };
      }),

    clearQueue: () => set((s) => ({ queue: s.current ? [s.current] : [], index: 0, autoplayFrom: null })),

    setShowNowPlaying: (v) => set({ showNowPlaying: v }),
    setShowQueue: (v) => set({ showQueue: v }),

    loadLyrics: () => {
      const track = get().current;
      if (!track || get().lyricsLoading) return;
      // An empty/stale object must not block a real retry.
      const have = get().lyrics;
      if (have && ((have.synced?.length ?? 0) > 0 || !!have.plain)) return;
      const lseq = ++lyricsSeq;
      set({ lyricsLoading: true });
      api
        .lyrics(track)
        .then((lyrics) => {
          if (lseq !== lyricsSeq || get().current?.id !== track.id) return;
          set({ lyrics, lyricsLoading: false });
        })
        .catch(() => {
          if (lseq !== lyricsSeq || get().current?.id !== track.id) return;
          set({ lyrics: null, lyricsLoading: false });
        });
    },

    notify: (msg) => {
      set({ toast: msg });
      window.setTimeout(() => {
        if (get().toast === msg) set({ toast: null });
      }, 2200);
    },

    loadLibrary: async () => {
      const [favorites, playlists, serverHistory] = await Promise.all([
        api.favorites().catch(() => []),
        api.playlists().catch(() => []),
        api.history(MAX_PLAYS).catch(() => []),
      ]);
      const localPlays = LS.get<Play[]>("plays", LS.get<Play[]>("history", []));
      // Play events (not unique tracks) are the taste signal: a song played six
      // times should outrank one played once.
      const plays = mergePlays(localPlays, serverHistory, MAX_PLAYS);
      const history = uniqueRecent(plays, 60);
      LS.set("plays", plays);
      LS.set("history", history);
      // Move plays already on this device into the account in batches. The
      // server dedupes by track + timestamp, so this is safe on every load
      // (and a no-op while signed out).
      if (localPlays.length) {
        void (async () => {
          for (let i = 0; i < localPlays.length; i += 100) {
            await api.addHistoryBulk(localPlays.slice(i, i + 100)).catch(() => {});
          }
        })();
      }
      // `libraryVersion` is the rebuild signal. The stored mix is deliberately
      // kept here: clearing it would bypass the 5-minute sync cooldown and
      // rebuild For You on every launch.
      set((s) => ({
        favorites,
        playlists,
        history,
        plays,
        libraryVersion: s.libraryVersion + 1,
      }));
    },

    toggleFavorite: async (t) => {
      const has = get().favorites.some((f) => f.id === t.id);
      if (has) {
        set((s) => ({
          favorites: s.favorites.filter((f) => f.id !== t.id),
          libraryVersion: s.libraryVersion + 1,
        }));
        await api.removeFavorite(t.id).catch(() => {});
        get().notify("Removed from favorites");
      } else {
        set((s) => ({
          favorites: [t, ...s.favorites],
          libraryVersion: s.libraryVersion + 1,
        }));
        await api.addFavorite(t).catch(() => {});
        get().notify("Added to favorites");
      }
    },

    isFavorite: (id) => get().favorites.some((f) => f.id === id),

    createPlaylist: async (name, artwork) => {
      try {
        const pl = await api.createPlaylist(name, artwork);
        if (!pl?.id) throw new Error("invalid_playlist");
        set((s) => ({ playlists: [pl, ...s.playlists.filter((p) => p.id !== pl.id)] }));
        get().notify("Playlist created");
        return pl;
      } catch (err) {
        console.warn(err);
        get().notify("Couldn't create playlist");
        return undefined;
      }
    },

    renamePlaylist: async (id, name) => {
      try {
        const updated = await api.renamePlaylist(id, name);
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? updated : p)) }));
        get().notify("Playlist renamed");
        return updated;
      } catch (err) {
        console.warn(err);
        get().notify("Couldn't rename playlist");
        return undefined;
      }
    },

    deletePlaylist: async (id) => {
      const prev = get().playlists;
      set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) }));
      try {
        await api.deletePlaylist(id);
        get().notify("Playlist deleted");
      } catch (err) {
        console.warn(err);
        set({ playlists: prev });
        get().notify("Couldn't delete playlist");
      }
    },

    addToPlaylist: async (playlistId, t) => {
      try {
        const updated = await api.addToPlaylist(playlistId, t);
        if (!updated?.id) throw new Error("invalid_playlist");
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? updated : p)) }));
        get().notify("Added to playlist");
      } catch (err) {
        console.warn(err);
        await get().loadLibrary().catch(() => {});
        get().notify("Couldn't add to playlist");
      }
    },

    download: async (t) => {
      if (get().downloaded.includes(t.id)) {
        set((s) => ({ downloaded: s.downloaded.filter((id) => id !== t.id) }));
        LS.set("downloaded", get().downloaded);
        get().notify("Removed download marker");
        return;
      }
      get().notify("Downloading…");
      try {
        const res = await fetch(streamUrl(t.id, true));
        if (!res.ok) throw new Error(String(res.status));
        // Consume the body so the service worker stores it in the audio cache.
        await res.blob();
        const downloaded = [...get().downloaded, t.id];
        set({ downloaded });
        LS.set("downloaded", downloaded);
        get().notify("Saved for offline");
      } catch {
        get().notify("Download failed");
      }
    },

    setRoom: (room) => set({ room }),
  };
});

interface PersistedPlayerState {
  current: Track;
  queue: Track[];
  index: number;
  autoplayFrom: number | null;
  position?: number;
}

function setMediaSession(track: Track) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album ?? "Unknown album",
    artwork: track.artwork
      ? [
          { src: track.artwork, sizes: "480x480", type: "image/jpeg" },
          { src: track.artwork, sizes: "96x96", type: "image/jpeg" },
        ]
      : [],
  });
}

/* ---------------- wiring ---------------- */

if (typeof window !== "undefined") {
  const a = audio();
  a.addEventListener("ended", () => {
    if (loadingNewSrc) return;
    usePlayer.getState().next(true);
  });
  a.addEventListener("error", () => usePlayer.setState({ loading: false }));
  a.volume = usePlayer.getState().muted ? 0 : Math.min(1, Math.max(0, usePlayer.getState().volume));
  a.playbackRate = usePlayer.getState().rate;

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sonora = usePlayer;

  // Restore the player from the last snapshot so a refresh keeps the song loaded
  // (paused — autoplay needs a user gesture anyway) and MediaSession shows it.
  const saved = LS.get<PersistedPlayerState | null>("playerState", null);
  if (saved && saved.current) {
    const a = audio();
    const persistedQueue = Array.isArray(saved.queue) && saved.queue.length ? saved.queue : [];
    // Never show a track the user didn't pause on: only reuse the queue when
    // it actually contains the exact track being restored. Otherwise fall back
    // to the saved track alone rather than a neighbouring index in the queue.
    const byId = persistedQueue.findIndex((t) => t && t.id === saved.current.id);
    const queue = byId >= 0 ? persistedQueue : [saved.current];
    const index = byId >= 0 ? byId : 0;
    const current = queue[index] ?? saved.current;
    const position = typeof saved.position === "number" && saved.position > 0 ? saved.position : 0;

    a.preload = "metadata";
    const downloaded = usePlayer.getState().downloaded.includes(current.id);
    a.src = !downloaded && current.streamUrl ? current.streamUrl : streamUrl(current.id, downloaded);
    a.load();
    a.volume = usePlayer.getState().muted ? 0 : Math.min(1, Math.max(0, usePlayer.getState().volume));
    a.playbackRate = usePlayer.getState().rate;

    const applyPosition = () => {
      if (position > 0) {
        try { a.currentTime = Math.min(position, Number.isFinite(a.duration) && a.duration > 0 ? a.duration : position); } catch {}
      }
    };
    if (a.readyState >= 1) applyPosition();
    else a.addEventListener("loadedmetadata", applyPosition, { once: true });

    usePlayer.setState({
      current,
      queue,
      index,
      autoplayFrom: saved.autoplayFrom ?? null,
      position,
      duration: current.duration || 0,
      playing: false,
      loading: false,
    });
    setMediaSession(current);
  }

  // Persist the player state on change (debounced) so a refresh or a cold boot
  // picks up exactly where this device left off.
  // Persist player state on a 2s throttle (the ticker writes every 250ms, so
  // a trailing-edge debounce starves forever and a hard refresh loses the
  // session). Pausing also flushes via the store's `playing: false` set.
  let lastPersistAt = 0;
  usePlayer.subscribe((s) => {
    const now = Date.now();
    if (now - lastPersistAt < 2_000) return;
    lastPersistAt = now;
    const position = audio()?.currentTime || s.position || 0;
    LS.set("playerState", s.current ? { current: s.current, queue: s.queue, index: s.index, autoplayFrom: s.autoplayFrom, position } : null);
  });

  if ("mediaSession" in navigator) {
    const s = usePlayer.getState();
    navigator.mediaSession.setActionHandler("play", () => s.toggle());
    navigator.mediaSession.setActionHandler("pause", () => s.toggle());
    navigator.mediaSession.setActionHandler("nexttrack", () => s.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => s.prev());
    navigator.mediaSession.setActionHandler("seekto", (d) => {
      if (typeof d.seekTime === "number") s.seek(d.seekTime);
    });
  }

  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    if (target && /input|textarea|select/i.test(target.tagName)) return;
    const s = usePlayer.getState();
    if (e.code === "Space") {
      e.preventDefault();
      s.toggle();
    } else if (e.code === "ArrowRight" && e.shiftKey) s.next();
    else if (e.code === "ArrowLeft" && e.shiftKey) s.prev();
    else if (e.code === "KeyM") s.toggleMute();
  });
}
