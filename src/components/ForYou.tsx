import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Compass,
  Disc3,
  Heart,
  Play,
  Radio,
  Sparkles,
} from "lucide-react";
import type { Collection, CollectionDetail, Track } from "../../shared/types";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import { Artwork, HScroller } from "./ui";

type RadioStation = { name: string; artwork?: string; id?: string; tracks: Track[] };

interface Taste {
  yourMix: Track[];
  immersing: Track[];
  stations: RadioStation[];
  albums: CollectionDetail[];
  moreArtists: Collection[];
  inspired: Track[];
  recommended: Track[];
}

const empty: Taste = {
  yourMix: [], immersing: [], stations: [], albums: [],
  moreArtists: [], inspired: [], recommended: [],
};

function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    if (!t || !t.title) return false;
    const key = t.id || `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function collectionUrl(id: string) {
  const parts = id.split(":");
  return parts.length === 3 ? `/collection/${parts[1]}/${parts[2]}` : `/collection/${id}`;
}

const tasteKey = (language?: string | null) => `dapple:taste:${(language || "default").toLowerCase()}`;

/** Keep a few songs per artist/album so one movie or artist can't flood a mix. */
function diverse(tracks: Track[], limit: number, maxArtist = 2, maxAlbum = 1): Track[] {
  const artists = new Map<string, number>();
  const albums = new Map<string, number>();
  const out: Track[] = [];
  for (const t of tracks) {
    const artist = (t.artist || "").split(",")[0].trim().toLowerCase();
    const album = t.collectionId || t.album || "";
    if (artist && (artists.get(artist) ?? 0) >= maxArtist) continue;
    if (album && (albums.get(album) ?? 0) >= maxAlbum) continue;
    if (artist) artists.set(artist, (artists.get(artist) ?? 0) + 1);
    if (album) albums.set(album, (albums.get(album) ?? 0) + 1);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

type Scored = { track: Track; score: number; user: boolean };

/**
 * Study the listener: a play is worth most when it just happened, repeats add
 * up, favourites are a strong signal, and charts only fill the gaps. This is
 * recalculated after every play, so the shelves move with the user instantly.
 */
function scoreListening(
  history: { track: Track; playedAt: number }[],
  favorites: Track[],
  chartPool: Track[],
): Scored[] {
  const scores = new Map<string, Scored>();
  const now = Date.now();
  const add = (track: Track, weight: number, user: boolean) => {
    if (!track?.id) return;
    const entry = scores.get(track.id) ?? { track, score: 0, user };
    entry.score += weight;
    entry.user = entry.user || user;
    if (!entry.track.artwork && track.artwork) entry.track = track;
    scores.set(track.id, entry);
  };
  for (const h of history) {
    const ageHours = Math.max(0, (now - h.playedAt) / 3_600_000);
    // ~33h half-life: last week still counts, but today leads.
    add(h.track, 6 * Math.exp(-ageHours / 48) + 0.5, true);
  }
  for (const t of favorites) add(t, 4, true);
  for (const t of chartPool) add(t, 0.5, false);
  return [...scores.values()].sort((a, b) => b.score - a.score);
}

function loadStoredTaste(language?: string | null): Taste | null {
  try {
    const raw = localStorage.getItem(tasteKey(language));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.taste?.yourMix?.length ? parsed.taste : null;
  } catch {
    return null;
  }
}

/* Cached lookups: after the first build, a new play rebuilds the shelves from
   memory instead of re-fetching every artist/related track. */
const chartCache = new Map<string, { at: number; tracks: Track[] }>();
const artistCache = new Map<string, CollectionDetail | null>();
const relatedCache = new Map<string, Track[]>();
const albumCache = new Map<string, CollectionDetail | null>();

async function getCharts(language: string): Promise<Track[]> {
  const hit = chartCache.get(language);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.tracks;
  const tracks = (await api.charts(language, 30).catch(() => ({ tracks: [] as Track[] }))).tracks ?? [];
  chartCache.set(language, { at: Date.now(), tracks });
  return tracks;
}

async function getArtist(id: string): Promise<CollectionDetail | null> {
  if (artistCache.has(id)) return artistCache.get(id) ?? null;
  const detail = await api.collection(`jiosaavn:artist:${id}`).catch(() => null);
  artistCache.set(id, detail);
  return detail;
}

async function getRelated(track: Track): Promise<Track[]> {
  const key = track.id || `${track.title}|${track.artist}`;
  if (relatedCache.has(key)) return relatedCache.get(key) ?? [];
  const tracks = (await api.related(track).catch(() => ({ tracks: [] as Track[] }))).tracks ?? [];
  relatedCache.set(key, tracks);
  return tracks;
}

async function getAlbum(id: string): Promise<CollectionDetail | null> {
  if (albumCache.has(id)) return albumCache.get(id) ?? null;
  const detail = await api.collection(id).catch(() => null);
  albumCache.set(id, detail);
  return detail;
}

export function ForYou({ language }: { language?: string | null }) {
  const navigate = useNavigate();
  const history = usePlayer((s) => s.history);
  const favorites = usePlayer((s) => s.favorites);
  const libraryVersion = usePlayer((s) => s.libraryVersion);
  const playCollection = usePlayer((s) => s.playCollection);
  // Show the last computed shelves immediately; a refresh follows shortly.
  const [taste, setTaste] = useState<Taste>(() => loadStoredTaste(language) ?? empty);

  const recent = useMemo(() => dedupe(history.map((h) => h.track)), [history]);

  useEffect(() => {
    let cancelled = false;
    // Debounce so rapid plays/track changes produce one rebuild, not a storm.
    const timer = window.setTimeout(() => {
      const run = async () => {
        const india = navigator.language.toLowerCase().startsWith("hi") ||
          /asia\/(kolkata|calcutta)/i.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
        const activeLanguage = (language || recent.find((t) => t.language)?.language || (india ? "hindi" : "english")).toLowerCase();
        const chartTracks = dedupe(await getCharts(activeLanguage));
        const languageTracks = chartTracks.filter((t) => (t.language || activeLanguage).toLowerCase() === activeLanguage);
        const chartPool = languageTracks.length >= 6 ? languageTracks : chartTracks;

        const scored = scoreListening(history, favorites, chartPool);
        // The listener's own plays/favourites always lead, in any language;
        // language charts only fill the gaps.
        const own = scored.filter((s) => s.user);
        const rankedSource = own.length ? own : scored;
        const ranked = rankedSource.map((s) => s.track);
        const baseFavorites = favorites.length ? favorites : chartPool.slice(4, 10);

        // Artists are ranked by the same score, so "popular stations" and
        // "more like your artists" follow the last thing the listener played.
        const counts = new Map<string, { name: string; id?: string; score: number }>();
        const addArtist = (t: Track, weight: number) => {
          const name = (t.artist || "").split(",")[0].trim();
          if (!name) return;
          const key = name.toLowerCase();
          const entry = counts.get(key) ?? { name, id: t.artistId || t.artists?.[0]?.id, score: 0 };
          entry.score += weight;
          counts.set(key, entry);
        };
        for (const s of rankedSource) addArtist(s.track, s.score);
        const topArtists = [...counts.values()].sort((a, b) => b.score - a.score).slice(0, 8);

        const seeds = dedupe([...ranked.slice(0, 3), ...baseFavorites.slice(0, 1)]).slice(0, 3);
        const albumIds = [...new Set(
          [...ranked, ...baseFavorites]
            .map((t) => t.collectionId ?? "")
            .filter((id) => id.startsWith("jiosaavn:album:")),
        )].slice(0, 4);

        const [artistRes, relatedRes, albumRes] = await Promise.allSettled([
          Promise.all(topArtists.filter((a) => a.id).slice(0, 6).map((a) => getArtist(a.id!))),
          Promise.all(seeds.map((t) => getRelated(t))),
          Promise.all(albumIds.map((id) => getAlbum(id))),
        ]);
        if (cancelled) return;

        const artistDetails = artistRes.status === "fulfilled"
          ? artistRes.value.filter((d): d is CollectionDetail => !!d?.tracks?.length)
          : [];
        const related = relatedRes.status === "fulfilled" ? relatedRes.value.flat() : [];
        const albums = albumRes.status === "fulfilled"
          ? albumRes.value.filter((d): d is CollectionDetail => !!d?.tracks?.length)
          : [];

        const artistTracks = dedupe(artistDetails.flatMap((d) => d.tracks));
        const yourMix = diverse(
          [...ranked, ...related, ...baseFavorites, ...artistTracks, ...chartPool],
          30,
          6,
          2,
        );
        const mixIds = new Set(yourMix.map((t) => t.id));
        const moreArtists = dedupeCollections(artistDetails.flatMap((d) => d.relatedArtists ?? []));
        const stations: RadioStation[] = artistDetails.map((d) => ({
          name: d.title,
          artwork: d.artwork,
          id: d.id,
          tracks: diverse([...ranked.filter((t) => (t.artist || "").includes(d.title.split(",")[0])), ...d.tracks, ...related], 18, 3, 2),
        }));
        for (const t of chartPool) {
          if (stations.length >= 8) break;
          const name = (t.artist || "").split(",")[0].trim();
          if (!name || stations.some((s) => s.name.toLowerCase() === name.toLowerCase())) continue;
          stations.push({
            name,
            artwork: t.artwork,
            id: t.artistId,
            tracks: diverse([...chartPool.filter((x) => (x.artist || "").includes(name)), ...related], 18, 3, 2),
          });
        }

        const next: Taste = {
          yourMix,
          immersing: diverse([...baseFavorites, ...ranked, ...related, ...yourMix], 20, 2, 1),
          stations,
          albums,
          moreArtists,
          inspired: diverse(related, 16, 2, 1),
          recommended: diverse(chartPool.filter((t) => !mixIds.has(t.id)), 14, 2, 1),
        };
        try {
          localStorage.setItem(tasteKey(language), JSON.stringify({ at: Date.now(), taste: next }));
        } catch { /* storage full or unavailable — in-memory state still works */ }
        if (!cancelled) setTaste(next);
      };

      void run().catch(() => { /* keep the previous shelves on failure */ });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [history, favorites, language, libraryVersion, recent]);

  if (!taste.yourMix.length && !taste.albums.length) return null;

  return (
    <div className="space-y-10">
      {taste.yourMix.length > 0 && (
        <Section title="Your Mix" icon={<Sparkles size={15} />} subtitle={recent.length >= 2 || favorites.length >= 3 ? "Built from the artists and songs you play most" : "A starting mix from today's popular songs"} onPlay={() => playCollection(taste.yourMix, 0)}>
          <button
            onClick={() => playCollection(taste.yourMix, 0)}
            className="mt-4 flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:bg-white/[0.06]"
          >
            <span className="grid h-20 w-20 shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-lg">
              {taste.yourMix.slice(0, 4).map((t) => (
                <Artwork key={t.id} src={t.artwork} alt="" rounded="rounded-none" className="h-full w-full" size={150} />
              ))}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10px] font-semibold uppercase tracking-widest text-accent">Playlist</span>
              <span className="mt-1 block truncate text-[18px] font-bold text-white">Your Mix</span>
              <span className="mt-0.5 block truncate text-[12px] text-white/45">
                {taste.yourMix.length} songs · {taste.yourMix[0]?.artist?.split(",")[0].trim() || "made for you"}
              </span>
            </span>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-black">
              <Play size={17} fill="currentColor" />
            </span>
          </button>
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {taste.yourMix.slice(0, 12).map((t) => (
              <button key={t.id} onClick={() => playCollection(taste.yourMix, taste.yourMix.indexOf(t))} className="w-[140px] shrink-0 text-left sm:w-[156px]">
                <Artwork src={t.artwork} alt={t.title} rounded="rounded-xl" className="aspect-square w-full" />
                <p className="mt-2 truncate text-[11px] text-white/50">{t.artist}</p>
                <p className="truncate text-[13px] font-semibold text-white">{t.title}</p>
              </button>
            ))}
          </HScroller>
        </Section>
      )}

      {taste.immersing.length > 0 && (
        <Section title="Immerse yourself" icon={<Heart size={15} />} onPlay={() => playCollection(taste.immersing, 0)}>
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.immersing.slice(0, 8).map((t) => (
              <Row key={t.id} track={t} onPlay={() => playCollection(taste.immersing, taste.immersing.indexOf(t))} />
            ))}
          </div>
        </Section>
      )}

      {taste.stations.length > 0 && (
        <Section title="Popular stations" icon={<Radio size={15} />} subtitle="Artist radio — everything from the artists you love">
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {taste.stations.map((s) => (
              <button key={s.name} onClick={() => s.tracks.length && playCollection(s.tracks, 0)} className="w-[156px] shrink-0 text-left">
                <div className="relative aspect-square w-full overflow-hidden rounded-xl">
                  <Artwork src={s.artwork || s.tracks[0]?.artwork} alt={s.name} className="h-full w-full" />
                  <span className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-white text-black shadow-lg">
                    <Play size={14} fill="currentColor" />
                  </span>
                </div>
                <p className="mt-2 truncate text-[13px] font-semibold text-white">{s.name} Radio</p>
                <p className="truncate text-[11px] text-white/45">{s.tracks.length} songs</p>
              </button>
            ))}
          </HScroller>
        </Section>
      )}

      {taste.albums.length > 0 && (
        <Section title="Albums with songs you like" icon={<Disc3 size={15} />}>
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {taste.albums.map((a) => (
              <button key={a.id} onClick={() => navigate(collectionUrl(a.id))} className="w-[150px] shrink-0 text-left sm:w-[164px]">
                <Artwork src={a.artwork} alt={a.title} rounded="rounded-xl" className="aspect-square w-full" />
                <p className="mt-2 truncate text-[11px] uppercase tracking-widest text-white/60">{a.subtitle}</p>
                <p className="mt-0.5 truncate text-[13px] font-semibold text-white">{a.title}</p>
              </button>
            ))}
          </HScroller>
        </Section>
      )}

      {taste.moreArtists.length > 0 && (
        <Section title="More like your artists" icon={<Sparkles size={15} />}>
          <HScroller className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
            {taste.moreArtists.slice(0, 12).map((a) => (
              <button key={a.id} onClick={() => navigate(collectionUrl(a.id))} className="w-[120px] shrink-0 text-center">
                <Artwork src={a.artwork} alt={a.title} rounded="rounded-full" className="mx-auto aspect-square w-[110px]" />
                <p className="mt-2 truncate text-[12.5px] font-semibold text-white">{a.title}</p>
                <p className="truncate text-[11px] text-white/45">Artist</p>
              </button>
            ))}
          </HScroller>
        </Section>
      )}

      {taste.inspired.length > 0 && (
        <Section title="Inspired by your recent activity" icon={<Compass size={15} />} onPlay={() => playCollection(taste.inspired, 0)}>
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.inspired.slice(0, 8).map((t) => (
              <Row key={t.id} track={t} onPlay={() => playCollection(taste.inspired, taste.inspired.indexOf(t))} />
            ))}
          </div>
        </Section>
      )}

      {taste.recommended.length > 0 && (
        <Section title="Recommended for today" icon={<CalendarDays size={15} />} onPlay={() => playCollection(taste.recommended, 0)}>
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.recommended.slice(0, 8).map((t) => (
              <Row key={t.id} track={t} onPlay={() => playCollection(taste.recommended, taste.recommended.indexOf(t))} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function dedupeCollections(list: Collection[]): Collection[] {
  const seen = new Set<string>();
  return list.filter((c) => {
    if (!c?.id || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

function Section({ title, icon, subtitle, onPlay, children }: {
  title: string;
  icon: React.ReactNode;
  subtitle?: string;
  onPlay?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-white">
          <span className="text-white/40">{icon}</span>{title}
        </h2>
        {onPlay && (
          <button onClick={onPlay} className="flex items-center gap-1 text-[12px] text-white/45 transition hover:text-white">
            Play all <Play size={12} fill="currentColor" />
          </button>
        )}
      </div>
      {subtitle && <p className="mt-0.5 text-[11px] text-white/35">{subtitle}</p>}
      {children}
    </section>
  );
}

function Row({ track, onPlay }: { track: Track; onPlay: () => void }) {
  return (
    <button onClick={onPlay} className="flex items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/5">
      <Artwork src={track.artwork} alt={track.title} className="h-10 w-10 shrink-0" rounded="rounded-lg" size={150} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-white">{track.title}</span>
        <span className="block truncate text-[11px] text-white/45">{track.artist}</span>
      </span>
    </button>
  );
}
