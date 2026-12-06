import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Compass,
  Disc3,
  Heart,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type { Collection, CollectionDetail, Track } from "../../shared/types";
import { api } from "../lib/api";
import { fmtLong, fmtTime } from "../lib/format";
import { usePlayer } from "../lib/store";
import {
  TASTE_VERSION,
  diversify,
  interleave,
  primaryArtist,
  rankCandidates,
  rankRelatedArtists,
  scoreArtists,
  scoreTracks,
  shouldRebuild,
  titleKey,
  trackKey,
  type ArtistAffinity,
  type Play as PlayEvent,
} from "../lib/taste";
import { Artwork, Shelf, Skeleton, TrackOptionsMenuButton, artworkVariant } from "./ui";

type RadioStation = { name: string; artwork?: string; id?: string; tracks: Track[] };

interface Taste {
  yourMix: Track[];
  immersing: Track[];
  stations: RadioStation[];
  albums: CollectionDetail[];
  moreArtists: Collection[];
  inspired: Track[];
  recommended: Track[];
  seed?: { title: string; artist: string };
}

const empty: Taste = {
  yourMix: [], immersing: [], stations: [], albums: [],
  moreArtists: [], inspired: [], recommended: [],
};

/** Is `artist` one of the credited names on this track (not just the first)? */
function creditedWith(track: Track, artist: string): boolean {
  const key = artist.trim().toLowerCase();
  if (!key) return false;
  return (track.artist || "")
    .split(",")
    .some((name) => name.trim().toLowerCase() === key);
}

function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    if (!t || !t.title) return false;
    const key = trackKey(t);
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

type Stored = {
  version: number;
  at: number;
  language: string;
  libraryVersion: number;
  taste: Taste;
};

function readStored(language?: string | null): Stored | null {
  try {
    const raw = localStorage.getItem(tasteKey(language));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Stored>;
    // Old mixes were ranked by a different model — rebuild them.
    if (parsed?.version !== TASTE_VERSION) return null;
    if (!parsed?.taste?.yourMix?.length || typeof parsed.at !== "number") return null;
    return {
      at: parsed.at,
      version: parsed.version,
      language: parsed.language ?? (language || "").toLowerCase(),
      libraryVersion: parsed.libraryVersion ?? -1,
      taste: parsed.taste,
    };
  } catch {
    return null;
  }
}

function loadStoredTaste(language?: string | null): Taste | null {
  return readStored(language)?.taste ?? null;
}

/* Cached lookups: after the first build, a refresh reuses the same artists,
   related tracks and albums instead of re-fetching all of them. */
const chartCache = new Map<string, { at: number; tracks: Track[] }>();
const artistCache = new Map<string, CollectionDetail>();
const relatedCache = new Map<string, Track[]>();
const albumCache = new Map<string, CollectionDetail>();

async function getCharts(language: string): Promise<Track[]> {
  const hit = chartCache.get(language);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.tracks;
  const tracks = (await api.charts(language, 30).catch(() => ({ tracks: [] as Track[] }))).tracks ?? [];
  // Don't cache an empty response: the next visit or refresh should retry
  // upstream instead of showing an empty For You for ten minutes.
  if (tracks.length) chartCache.set(language, { at: Date.now(), tracks });
  return tracks;
}

/* Only successful, non-empty lookups are cached: a transient upstream failure
   must not leave a section empty for the rest of the session. */
async function getArtist(id: string): Promise<CollectionDetail | null> {
  const hit = artistCache.get(id);
  if (hit) return hit;
  const detail = await api.collection(`jiosaavn:artist:${id}`).catch(() => null);
  if (detail?.tracks?.length) artistCache.set(id, detail);
  return detail;
}

async function getRelated(track: Track): Promise<Track[]> {
  const key = track.id || `${track.title}|${track.artist}`;
  const hit = relatedCache.get(key);
  if (hit) return hit;
  const tracks = (await api.related(track).catch(() => ({ tracks: [] as Track[] }))).tracks ?? [];
  if (tracks.length) relatedCache.set(key, tracks);
  return tracks;
}

async function getAlbum(id: string): Promise<CollectionDetail | null> {
  const hit = albumCache.get(id);
  if (hit) return hit;
  const detail = await api.collection(id).catch(() => null);
  if (detail?.tracks?.length) albumCache.set(id, detail);
  return detail;
}

export function ForYou({ language }: { language?: string | null }) {
  const navigate = useNavigate();
  const libraryVersion = usePlayer((s) => s.libraryVersion);
  const playCollection = usePlayer((s) => s.playCollection);
  const notify = usePlayer((s) => s.notify);

  // Show the last computed shelves immediately; a refresh follows only when due.
  const [taste, setTaste] = useState<Taste>(() => loadStoredTaste(language) ?? empty);
  const [building, setBuilding] = useState(() => taste.yourMix.length === 0);
  const [failed, setFailed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // A stored seed means the current mix was built from real listening — use
  // that, not global play count, so language-filtered mixes describe themselves
  // honestly.
  const personalized = !!taste.seed;

  useEffect(() => {
    let cancelled = false;
    const stored = readStored(language);
    const lang = (language || "").toLowerCase();
    const librarySynced = libraryVersion > 0 && libraryVersion !== (stored?.libraryVersion ?? -1);
    // The first library load arrives just after the first build; let it refresh
    // immediately instead of showing chart-only shelves for the 5-minute cooldown.
    const firstSync = librarySynced && (stored?.libraryVersion ?? 0) === 0;
    const due = shouldRebuild({
      builtAt: stored?.at ?? null,
      now: Date.now(),
      librarySynced,
      language: lang,
      builtLanguage: stored?.language ?? null,
      force: refreshKey > 0 || firstSync,
    });
    if (!due) {
      if (stored) setTaste(stored.taste);
      setBuilding(false);
      return;
    }

    // Never show another language's shelves while the new mix is being built.
    if (stored) setTaste(stored.taste);
    else setTaste(empty);
    setBuilding(true);

    // Debounce so a burst of sync updates produces one rebuild.
    const timer = window.setTimeout(() => {
      const run = async () => {
        const state = usePlayer.getState();
        const allPlays: PlayEvent[] = state.plays?.length ? state.plays : state.history;
        const allFavorites = state.favorites;
        const recentPlays = allPlays.slice(0, 40);
        const india = navigator.language.toLowerCase().startsWith("hi") ||
          /asia\/(kolkata|calcutta)/i.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
        const activeLanguage = (language || recentPlays.find((p) => p.track.language)?.track.language || (india ? "hindi" : "english")).toLowerCase();
        const explicit = !!language;
        const inLanguage = (t: Track) => !explicit || !t.language || t.language.toLowerCase() === activeLanguage;
        // Picking a language chip means "this language only" — don't smuggle
        // other languages in through history. With no signal, charts fill in.
        const historyForTaste = explicit ? allPlays.filter((p) => inLanguage(p.track)) : allPlays;
        const favoritesForTaste = explicit ? allFavorites.filter(inLanguage) : allFavorites;

        const chartTracks = dedupe(await getCharts(activeLanguage));
        const languageTracks = chartTracks.filter((t) => (t.language || activeLanguage).toLowerCase() === activeLanguage);
        const chartPool = languageTracks.length >= 6 ? languageTracks : chartTracks;
        const now = Date.now();

        const scored = scoreTracks(historyForTaste, favoritesForTaste, now);
        const artistAffinity = scoreArtists(scored);
        const topArtists = [...artistAffinity.values()].sort((a, b) => b.score - a.score).slice(0, 8);

        // Fill the radio row with chart artists when the listener is new, so
        // stations never depend on having historical artist ids.
        const chartArtists: ArtistAffinity[] = [];
        for (const t of chartPool) {
          const name = primaryArtist(t);
          if (!name) continue;
          const key = name.toLowerCase();
          if (
            topArtists.some((a) => a.name.toLowerCase() === key) ||
            chartArtists.some((a) => a.name.toLowerCase() === key)
          ) continue;
          chartArtists.push({
            name,
            id: t.artistId || t.artists?.[0]?.id,
            score: 0,
            tracks: 1,
          });
          if (topArtists.length + chartArtists.length >= 8) break;
        }
        const stationArtists = [...topArtists, ...chartArtists];
        const artistLookups = stationArtists.filter((a) => a.id).slice(0, 8);

        // Seeds: the strongest own tracks, or the charts on a cold start.
        const rankedOwn = rankCandidates({
          history: historyForTaste,
          favorites: favoritesForTaste,
          pools: [],
          now,
        });
        const seedSource = rankedOwn.length ? rankedOwn.map((r) => r.track) : chartPool;
        const seeds = diversify(seedSource, { limit: 3, maxPerArtist: 1, maxPerAlbum: 1 });

        // Albums behind the songs the listener actually likes.
        const albumSource = rankedOwn.length
          ? [...rankedOwn.map((r) => r.track), ...favoritesForTaste]
          : chartPool;
        const albumIds = [...new Set(
          albumSource
            .map((t) => t.collectionId ?? "")
            .filter((id) => id.startsWith("jiosaavn:album:")),
        )].slice(0, 4);

        const [artistRes, relatedRes, albumRes] = await Promise.allSettled([
          // Keep the affinity name with the detail: some artist pages come back
          // without a name (title "Artist"), and the station must still be
          // labelled with the artist the listener actually knows.
          Promise.all(artistLookups.map(async (a) => {
            const detail = await getArtist(a.id!);
            return detail?.tracks?.length ? { name: a.name, detail } : null;
          })),
          Promise.all(seeds.map((t) => getRelated(t))),
          Promise.all(albumIds.map((id) => getAlbum(id))),
        ]);
        if (cancelled) return;

        const artistEntries = artistRes.status === "fulfilled"
          ? artistRes.value.filter((e): e is { name: string; detail: CollectionDetail } => !!e)
          : [];
        const artistDetails = artistEntries.map((e) => e.detail);
        const related = dedupe(
          relatedRes.status === "fulfilled"
            ? interleave(relatedRes.value.filter((list) => list?.length))
            : [],
        );
        const albums = albumRes.status === "fulfilled"
          ? dedupeCollections(albumRes.value.filter((d): d is CollectionDetail => !!d?.tracks?.length))
          : [];

        // Interleave artist discographies so one soundtrack can't fill the row.
        const artistTracks = dedupe(interleave(artistDetails.map((d) => d.tracks))).filter(inLanguage);
        const relatedTracks = related.filter(inLanguage);

        // One ranked pool: own tracks + neighbourhood + charts. A strong
        // discovery can slot between familiar songs instead of trailing them.
        const ranked = rankCandidates({
          history: historyForTaste,
          favorites: favoritesForTaste,
          pools: [
            { source: "related", tracks: relatedTracks },
            { source: "artist", tracks: artistTracks },
            { source: "chart", tracks: chartPool },
          ],
          now,
        });

        // Claim tracks as sections are built, so the page never repeats a song
        // in two shelves. Claim the normalised title too: re-uploads have
        // different ids but are the same song to the listener.
        const used = new Set<string>();
        const isUsed = (t: Track) => {
          const title = titleKey(t);
          return used.has(trackKey(t)) || (!!title && used.has(`title:${title}`));
        };
        const claim = (t: Track) => {
          used.add(trackKey(t));
          const title = titleKey(t);
          if (title) used.add(`title:${title}`);
        };
        const take = (list: Track[], limit: number, maxPerArtist = 2, maxPerAlbum = 1): Track[] => {
          const picked = diversify(list.filter((t) => !isUsed(t)), { limit, maxPerArtist, maxPerAlbum });
          for (const t of picked) claim(t);
          return picked;
        };

        const yourMix = take(ranked.map((r) => r.track), 30, 4, 2);
        if (!yourMix.length) throw new Error("empty_mix");
        const immersing = take(artistTracks, 12, 2, 1);
        const inspired = take(relatedTracks, 12, 2, 1);
        const recommended = take(chartPool, 12, 2, 1);

        // Artist radio: the station artist should carry most of the station.
        // Previously a 3-tracks-per-artist cap applied to the station artist
        // too, so the rest was padded with unrelated songs.
        const stationFrom = (
          name: string,
          ownSource: Track[],
          adjacentSource: Track[],
          artwork?: string,
          id?: string,
        ): RadioStation | null => {
          const key = name.toLowerCase();
          const own = diversify(
            ownSource.filter((t) => creditedWith(t, key)),
            { limit: 12, maxPerArtist: 12, maxPerAlbum: 2 },
          );
          if (own.length < 4) return null;
          const ownKeys = new Set(own.map(trackKey));
          const adjacent = diversify(
            adjacentSource.filter((t) => !ownKeys.has(trackKey(t)) && !creditedWith(t, key)),
            { limit: 6, maxPerArtist: 1, maxPerAlbum: 1 },
          );
          return {
            name,
            artwork: artwork || own[0]?.artwork,
            id,
            tracks: [...own, ...adjacent],
          };
        };

        const stations: RadioStation[] = [];
        for (const { name: affinityName, detail: d } of artistEntries) {
          const name = affinityName || primaryArtist({ artist: d.title });
          if (!name) continue;
          const station = stationFrom(
            name,
            [...ranked.map((r) => r.track), ...d.tracks, ...relatedTracks],
            relatedTracks,
            d.artwork,
            d.id,
          );
          if (station) stations.push(station);
        }
        for (const a of chartArtists) {
          if (stations.length >= 8) break;
          if (stations.some((s) => s.name.toLowerCase() === a.name.toLowerCase())) continue;
          const station = stationFrom(
            a.name,
            [...ranked.map((r) => r.track), ...chartPool, ...relatedTracks],
            relatedTracks,
            undefined,
            a.id,
          );
          if (station) stations.push(station);
        }

        // Related artists who show up for several of the listener's artists are
        // stronger than a one-off suggestion, and never repeat an artist who
        // already has a station on this page.
        const moreArtists = rankRelatedArtists(
          artistEntries.map((e) =>
            e.detail.relatedArtists?.length ? e.detail.relatedArtists : e.detail.fansAlsoLike ?? [],
          ),
          { limit: 12, exclude: [...artistAffinity.keys(), ...stationArtists.map((a) => a.name)] },
        );

        const seed = rankedOwn.length ? seeds[0] : undefined;
        const next: Taste = {
          yourMix,
          immersing,
          stations,
          albums,
          moreArtists,
          inspired,
          recommended,
          seed: seed ? { title: seed.title, artist: primaryArtist(seed) } : undefined,
        };
        const builtAt = Date.now();
        try {
          localStorage.setItem(tasteKey(language), JSON.stringify({
            version: TASTE_VERSION,
            at: builtAt,
            language: lang,
            libraryVersion,
            taste: next,
          } satisfies Stored));
        } catch { /* storage full or unavailable — in-memory state still works */ }
        if (!cancelled) {
          setTaste(next);
          setBuilding(false);
          setFailed(false);
        }
      };

      void run().catch(() => {
        if (cancelled) return;
        setBuilding(false);
        setFailed(true);
        if (refreshKey > 0) notify("Couldn't refresh your mix");
        /* keep the previous shelves on failure */
      });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [language, libraryVersion, refreshKey, notify]);

  const refresh = () => {
    // A manual refresh should actually reach upstream, not replay the 10-minute
    // chart cache or the session's related-track cache.
    chartCache.clear();
    artistCache.clear();
    relatedCache.clear();
    albumCache.clear();
    setRefreshKey((k) => k + 1);
  };

  const hasShelves =
    taste.yourMix.length > 0 ||
    taste.immersing.length > 0 ||
    taste.stations.length > 0 ||
    taste.albums.length > 0;

  if (!hasShelves && building) return <ForYouSkeleton />;
  if (!hasShelves) return <ForYouEmpty failed={failed} onRetry={refresh} />;

  return (
    <div className="space-y-11">
      {taste.yourMix.length > 0 && (
        <Section
          title="Made for you"
          icon={<Sparkles size={15} />}
          subtitle={
            personalized
              ? "Built from your plays and favourites, with room for something new"
              : "A fresh mix from today's charts to get you started"
          }
          action={
            <button
              onClick={refresh}
              disabled={building}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11.5px] font-semibold text-white/55 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white disabled:cursor-default disabled:opacity-50"
              title="Refresh your mix"
              aria-label="Refresh your mix"
            >
              <RefreshCw size={12} className={building ? "animate-spin" : ""} />
              <span className="hidden sm:inline">{building ? "Refreshing" : "Refresh"}</span>
            </button>
          }
        >
          <MixCard mix={taste.yourMix} onPlay={() => playCollection(taste.yourMix, 0)} />
          <Shelf className="mt-4">
            {taste.yourMix.slice(0, 12).map((t, i) => (
              <TrackCard
                key={trackKey(t)}
                track={t}
                queue={taste.yourMix}
                index={i}
                onPlay={() => playCollection(taste.yourMix, i)}
              />
            ))}
          </Shelf>
        </Section>
      )}

      {taste.immersing.length > 0 && (
        <Section
          title="More from your artists"
          icon={<Heart size={15} />}
          subtitle={personalized ? "Deeper cuts from the artists you keep coming back to" : "More from the artists in today's charts"}
          action={<PlayAll onClick={() => playCollection(taste.immersing, 0)} />}
        >
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.immersing.slice(0, 8).map((t, i) => (
              <Row
                key={trackKey(t)}
                track={t}
                queue={taste.immersing}
                index={i}
                onPlay={() => playCollection(taste.immersing, i)}
              />
            ))}
          </div>
        </Section>
      )}

      {taste.stations.length > 0 && (
        <Section
          title="Popular stations"
          icon={<Radio size={15} />}
          subtitle={personalized ? "Endless radio built around the artists you play" : "Endless radio from the artists in today's charts"}
        >
          <Shelf className="mt-4">
            {taste.stations.map((s) => (
              <StationCard
                key={s.name}
                station={s}
                onPlay={() => s.tracks.length && playCollection(s.tracks, 0)}
              />
            ))}
          </Shelf>
        </Section>
      )}

      {taste.albums.length > 0 && (
        <Section
          title="Albums for you"
          icon={<Disc3 size={15} />}
          subtitle="Full albums behind the songs in your mix"
        >
          <Shelf className="mt-4">
            {taste.albums.map((a) => (
              <AlbumCard key={a.id} album={a} onOpen={() => navigate(collectionUrl(a.id))} />
            ))}
          </Shelf>
        </Section>
      )}

      {taste.moreArtists.length > 0 && (
        <Section
          title="More like your artists"
          icon={<Sparkles size={15} />}
          subtitle={personalized ? "Similar voices, chosen from the artists you play" : "Similar to the artists in today's charts"}
        >
          <Shelf className="mt-4">
            {taste.moreArtists.slice(0, 12).map((a) => (
              <ArtistCard key={a.id} artist={a} onOpen={() => navigate(collectionUrl(a.id))} />
            ))}
          </Shelf>
        </Section>
      )}

      {taste.inspired.length > 0 && taste.seed && (
        <Section
          title="Inspired by your listening"
          icon={<Compass size={15} />}
          subtitle={
            taste.seed
              ? `Because you listened to ${taste.seed.title} · ${taste.seed.artist}`
              : "Similar songs from the artists you play"
          }
          action={<PlayAll onClick={() => playCollection(taste.inspired, 0)} />}
        >
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.inspired.slice(0, 8).map((t, i) => (
              <Row
                key={trackKey(t)}
                track={t}
                queue={taste.inspired}
                index={i}
                onPlay={() => playCollection(taste.inspired, i)}
              />
            ))}
          </div>
        </Section>
      )}

      {taste.recommended.length > 0 && (
        <Section
          title="Recommended for today"
          icon={<CalendarDays size={15} />}
          subtitle={language ? `Fresh tracks from the ${language} charts` : "Fresh from today's charts"}
          action={<PlayAll onClick={() => playCollection(taste.recommended, 0)} />}
        >
          <div className="mt-4 grid grid-cols-1 gap-1 md:grid-cols-2">
            {taste.recommended.slice(0, 8).map((t, i) => (
              <Row
                key={trackKey(t)}
                track={t}
                queue={taste.recommended}
                index={i}
                onPlay={() => playCollection(taste.recommended, i)}
              />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function dedupeCollections<T extends Collection>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((c) => {
    if (!c?.id || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

function Section({
  title,
  icon,
  subtitle,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-white">
            <span className="text-white/40">{icon}</span>
            <span className="truncate">{title}</span>
          </h2>
          {subtitle && <p className="mt-1 text-[11.5px] leading-relaxed text-white/40">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function PlayAll({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11.5px] font-semibold text-white/60 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
    >
      <Play size={11} fill="currentColor" /> Play all
    </button>
  );
}

function MixCard({ mix, onPlay }: { mix: Track[]; onPlay: () => void }) {
  const covers = mix.slice(0, 4);
  const total = mix.reduce((n, t) => n + (t.duration || 0), 0);
  const artists = [...new Set(mix.map(primaryArtist).filter(Boolean))].slice(0, 3);
  const first = covers[0]?.artwork;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onPlay}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPlay();
        }
      }}
      className="group relative mt-4 cursor-pointer overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] text-left transition hover:border-white/20"
    >
      {first && (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage: `url(${artworkVariant(first, 150)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(28px) saturate(1.2)",
            transform: "scale(1.25)",
          }}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-[#0b0b10]/95 via-[#0b0b10]/80 to-[#0b0b10]/25" />
      <div className="relative flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
        <div className="grid h-[86px] w-[86px] shrink-0 grid-cols-2 gap-[2px] overflow-hidden rounded-xl border border-white/10 shadow-2xl shadow-black/50 sm:h-24 sm:w-24">
          {Array.from({ length: 4 }).map((_, i) =>
            covers[i] ? (
              <Artwork
                key={covers[i].id}
                src={covers[i].artwork}
                alt=""
                rounded="rounded-none"
                className="h-full w-full"
                size={150}
              />
            ) : (
              <span key={i} className="block bg-white/[0.04]" />
            ),
          )}
        </div>
        <div className="min-w-0 flex-1">
          <span className="block text-[9.5px] font-bold uppercase tracking-[0.24em] text-accent/80">Personal mix</span>
          <p className="mt-1 truncate text-[21px] font-bold tracking-tight text-white sm:text-[24px]">Your Mix</p>
          <p className="mt-1 text-[11.5px] text-white/45">
            {mix.length} songs · {fmtLong(total)}
          </p>
          <p className="mt-1 truncate text-[11px] text-white/30">
            {artists.join(" · ") || "A fresh mix"}
          </p>
        </div>
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-black shadow-xl shadow-black/40 transition group-hover:scale-105 group-active:scale-95">
          <Play size={17} fill="currentColor" className="ml-0.5" />
        </span>
      </div>
    </div>
  );
}

function TrackCard({
  track,
  queue,
  index,
  onPlay,
}: {
  track: Track;
  queue: Track[];
  index: number;
  onPlay: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onPlay}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPlay();
        }
      }}
      className="group w-[136px] shrink-0 cursor-pointer text-left sm:w-[152px]"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-xl">
        <Artwork
          src={track.artwork}
          alt={track.title}
          rounded="rounded-none"
          className="h-full w-full transition duration-500 ease-out group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition duration-300 group-hover:bg-black/30 group-hover:opacity-100">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white text-black shadow-lg">
            <Play size={15} fill="currentColor" className="ml-0.5" />
          </span>
        </div>
        <div className="absolute right-1 top-1 z-10" onClick={(e) => e.stopPropagation()}>
          <TrackOptionsMenuButton
            track={track}
            queue={queue}
            index={index}
            compact
            className="rounded-full bg-black/45 backdrop-blur-md hover:bg-black/60"
          />
        </div>
      </div>
      <p className="mt-2 truncate text-[13px] font-semibold text-white">{track.title}</p>
      <p className="truncate text-[11px] text-white/45">{track.artist}</p>
    </div>
  );
}

function Row({
  track,
  queue,
  index,
  onPlay,
}: {
  track: Track;
  queue: Track[];
  index: number;
  onPlay: () => void;
}) {
  return (
    <div className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-white/[0.05]">
      <button onClick={onPlay} className="relative h-11 w-11 shrink-0" aria-label={`Play ${track.title}`}>
        <Artwork
          src={track.artwork}
          alt=""
          rounded="rounded-lg"
          className="h-11 w-11"
          size={150}
        />
        <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-lg bg-black/0 opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100">
          <Play size={13} fill="currentColor" className="ml-px text-white" />
        </span>
      </button>
      <button onClick={onPlay} className="min-w-0 flex-1 text-left">
        <p className="truncate text-[13px] font-semibold leading-tight text-white">{track.title}</p>
        <p className="mt-0.5 truncate text-[11px] text-white/45">
          {track.artist}
          {track.album ? ` · ${track.album}` : ""}
        </p>
      </button>
      <span className="hidden shrink-0 text-[10.5px] tabular-nums text-white/30 sm:block">
        {fmtTime(track.duration)}
      </span>
      <span className="shrink-0 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
        <TrackOptionsMenuButton track={track} queue={queue} index={index} compact />
      </span>
    </div>
  );
}

function StationCard({
  station,
  onPlay,
}: {
  station: RadioStation;
  onPlay: () => void;
}) {
  return (
    <div className="group w-[148px] shrink-0 sm:w-[160px]">
      <button
        onClick={onPlay}
        className="relative block aspect-square w-full overflow-hidden rounded-xl"
        aria-label={`Play ${station.name} radio`}
      >
        <Artwork
          src={station.artwork || station.tracks[0]?.artwork}
          alt={station.name}
          rounded="rounded-none"
          className="h-full w-full transition duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute left-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white/70 backdrop-blur-md">
          Radio
        </span>
        <span className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition duration-300 group-hover:bg-black/30 group-hover:opacity-100">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white text-black shadow-lg">
            <Play size={15} fill="currentColor" className="ml-0.5" />
          </span>
        </span>
      </button>
      <p className="mt-2 truncate text-[13px] font-semibold text-white">{station.name}</p>
      <p className="truncate text-[11px] text-white/40">{station.tracks.length} songs</p>
    </div>
  );
}

function AlbumCard({ album, onOpen }: { album: CollectionDetail; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="group w-[148px] shrink-0 text-left sm:w-[160px]">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl">
        <Artwork
          src={album.artwork}
          alt={album.title}
          rounded="rounded-none"
          className="h-full w-full transition duration-500 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-black/0 transition group-hover:bg-black/10" />
      </div>
      <p className="mt-2 truncate text-[10px] font-semibold uppercase tracking-widest text-white/55">
        {album.subtitle || "Album"}
      </p>
      <p className="mt-0.5 truncate text-[13px] font-semibold text-white">{album.title}</p>
    </button>
  );
}

function ArtistCard({ artist, onOpen }: { artist: Collection; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="group w-[118px] shrink-0 text-center sm:w-[128px]">
      <Artwork
        src={artist.artwork}
        alt={artist.title}
        rounded="rounded-full"
        className="mx-auto aspect-square w-full transition duration-500 group-hover:scale-[1.03]"
      />
      <p className="mt-2 truncate text-[12.5px] font-semibold text-white">{artist.title}</p>
      <p className="truncate text-[11px] text-white/40">Artist</p>
    </button>
  );
}

function ForYouEmpty({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h2 className="flex items-center gap-2 text-[17px] font-bold tracking-tight text-white">
        <span className="text-white/40"><Sparkles size={15} /></span>
        Made for you
      </h2>
      <p className="mt-2 max-w-md text-[12px] leading-relaxed text-white/45">
        {failed
          ? "We couldn't build your mix just now. Check your connection and try again."
          : "Your mix is empty right now. Refresh to pick a fresh set of songs."}
      </p>
      <button
        onClick={onRetry}
        className="mt-4 flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[12px] font-bold text-black transition hover:bg-white/90"
      >
        <RefreshCw size={12} />
        Try again
      </button>
    </section>
  );
}

function ForYouSkeleton() {
  return (
    <div className="space-y-10" aria-busy="true" aria-label="Building your mix">
      <div>
        <Skeleton className="h-5 w-28" />
        <div className="mt-4 flex items-center gap-4 rounded-2xl border border-white/[0.06] p-4">
          <Skeleton className="h-[86px] w-[86px] rounded-xl sm:h-24 sm:w-24" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-3 w-32" />
          </div>
          <Skeleton className="h-12 w-12 rounded-full" />
        </div>
        <div className="mt-4 flex gap-3 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[136px] w-[136px] shrink-0 rounded-xl sm:h-[152px] sm:w-[152px]" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-14 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
