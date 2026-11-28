import { useEffect, useMemo, useRef, useState } from "react";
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
const TASTE_MAX_AGE = 6 * 60 * 60 * 1000;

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

function loadStoredTaste(language?: string | null): { at: number; historyCount: number; taste: Taste } | null {
  try {
    const raw = localStorage.getItem(tasteKey(language));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function ForYou({ language }: { language?: string | null }) {
  const navigate = useNavigate();
  const history = usePlayer((s) => s.history);
  const favorites = usePlayer((s) => s.favorites);
  const libraryVersion = usePlayer((s) => s.libraryVersion);
  const playCollection = usePlayer((s) => s.playCollection);
  const [taste, setTaste] = useState<Taste>(empty);
  const [loading, setLoading] = useState(true);

  const recent = useMemo(() => dedupe(history.map((h) => h.track)), [history]);
  const dataRef = useRef({ recent, favorites, historyCount: history.length });
  dataRef.current = { recent, favorites, historyCount: history.length };

  useEffect(() => {
    let cancelled = false;
    // Daily-mix behaviour: keep the shelves for up to 6 hours, or until the
    // listener has played 5 more songs — not on every single play.
    const stored = loadStoredTaste(language);
    if (stored?.taste?.yourMix?.length &&
        Date.now() - stored.at < TASTE_MAX_AGE &&
        history.length - stored.historyCount < 5) {
      setTaste(stored.taste);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { recent, favorites, historyCount } = dataRef.current;

    const run = async () => {
      const india = navigator.language.toLowerCase().startsWith("hi") ||
        /asia\/(kolkata|calcutta)/i.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
      const activeLanguage = (language || recent.find((t) => t.language)?.language || (india ? "hindi" : "english")).toLowerCase();
      const chartResult = await api.charts(activeLanguage, 30).catch(() => ({ tracks: [] as Track[] }));
      const chartTracks = dedupe(chartResult.tracks ?? []);
      const languageTracks = chartTracks.filter((t) => (t.language || activeLanguage).toLowerCase() === activeLanguage);
      const chartPool = languageTracks.length >= 6 ? languageTracks : chartTracks;
      // If a language chip is selected, the mix follows that language; the
      // listener's own plays in that language still lead it.
      const ownTracks = recent.filter((t) => (t.language || activeLanguage).toLowerCase() === activeLanguage);
      const baseRecent = ownTracks.length ? ownTracks : (recent.length ? recent : chartPool.slice(0, 4));
      const baseFavorites = favorites.length ? favorites : chartPool.slice(4, 10);

      // Taste profile: recent plays count most, then favorites, then charts.
      const counts = new Map<string, { name: string; id?: string; count: number }>();
      const addArtist = (t: Track, weight: number) => {
        const name = (t.artist || "").split(",")[0].trim();
        if (!name) return;
        const key = name.toLowerCase();
        const entry = counts.get(key) ?? { name, id: t.artistId || t.artists?.[0]?.id, count: 0 };
        entry.count += weight;
        counts.set(key, entry);
      };
      for (const t of baseRecent) addArtist(t, 3);
      for (const t of baseFavorites) addArtist(t, 2);
      for (const t of chartPool) addArtist(t, 1);
      const topArtists = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8);
      const seeds = dedupe([...baseRecent.slice(0, 3), ...baseFavorites.slice(0, 1)]).slice(0, 3);
      const albumIds = [...new Set(
        [...baseRecent, ...baseFavorites]
          .map((t) => t.collectionId ?? "")
          .filter((id) => id.startsWith("jiosaavn:album:")),
      )].slice(0, 4);

      const [artistRes, relatedRes, albumRes] = await Promise.allSettled([
        Promise.all(topArtists.filter((a) => a.id).slice(0, 6).map((a) => api.collection(`jiosaavn:artist:${a.id}`))),
        Promise.all(seeds.map((t) => api.related(t))),
        Promise.all(albumIds.map((id) => api.collection(id))),
      ]);
      if (cancelled) return;

      const artistDetails = artistRes.status === "fulfilled"
        ? artistRes.value.filter((d): d is CollectionDetail => !!d?.tracks?.length)
        : [];
      const related = relatedRes.status === "fulfilled" ? relatedRes.value.flatMap((r) => r.tracks ?? []) : [];
      const albums = albumRes.status === "fulfilled"
        ? albumRes.value.filter((d): d is CollectionDetail => !!d?.tracks?.length)
        : [];

      const artistTracks = dedupe(artistDetails.flatMap((d) => d.tracks));
      // What you listened to and songs like it come first; artist catalogue and
      // charts only fill the rest, with caps so one film/artist can't take over.
      // Lots of songs from the artist you listen to, but spread across albums
      // so a single film can't take over the mix.
      const yourMix = diverse(
        [...baseRecent, ...related, ...baseFavorites, ...artistTracks, ...chartPool],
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
        tracks: diverse([...baseRecent.filter((t) => (t.artist || "").includes(d.title.split(",")[0])), ...d.tracks, ...related], 18, 3, 2),
      }));
      // Top up stations from chart artists when few artist pages were available.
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
        immersing: diverse([...baseFavorites, ...baseRecent, ...related, ...yourMix], 20, 2, 1),
        stations,
        albums,
        moreArtists,
        inspired: diverse(related, 16, 2, 1),
        recommended: diverse(chartPool.filter((t) => !mixIds.has(t.id)), 14, 2, 1),
      };
      try {
        localStorage.setItem(tasteKey(language), JSON.stringify({ at: Date.now(), historyCount, taste: next }));
      } catch { /* storage full or unavailable — in-memory state still works */ }
      if (!cancelled) {
        setTaste(next);
        setLoading(false);
      }
    };

    void run().catch(() => { if (!cancelled) { setTaste(empty); setLoading(false); } });
    return () => { cancelled = true; };
  }, [history.length, favorites.length, language, libraryVersion]);

  // Keep the current shelves visible while a refresh is in flight — never blank the page.
  if (loading && !taste.yourMix.length && !taste.albums.length) return null;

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
                <p className="truncate text-[13px] font-semibold text-white">{a.title}</p>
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
