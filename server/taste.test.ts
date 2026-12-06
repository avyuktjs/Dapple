import test from "node:test";
import assert from "node:assert/strict";
import type { Track } from "../shared/types.ts";
import {
  diversify,
  interleave,
  mergePlays,
  playWeight,
  rankCandidates,
  rankRelatedArtists,
  scoreTracks,
  shouldRebuild,
  uniqueRecent,
  MIX_TTL_MS,
  SYNC_COOLDOWN_MS,
} from "../src/lib/taste.ts";

const DAY = 86_400_000;
const t = (id: string): Track => ({
  id,
  source: "jiosaavn",
  sourceId: id,
  title: id,
  artist: `artist-${id}`,
  duration: 200,
} as Track);
const by = (id: string, artist: string): Track => ({ ...t(id), artist });

test("a play decays by half a week-long half-life", () => {
  const now = 1_000 * DAY;
  assert.equal(playWeight(now, now), 1);
  assert.ok(Math.abs(playWeight(now - 7 * DAY, now) - 0.5) < 1e-9);
});

test("one play just now does not outrank a favourite that is played steadily", () => {
  const now = 1_000 * DAY;
  const fav = t("fav");
  const fresh = t("fresh");
  const history = [
    ...[1, 2, 3, 4, 5].map((d) => ({ track: fav, playedAt: now - d * DAY })),
    { track: fresh, playedAt: now },
  ];
  const scored = scoreTracks(history, [fav], now);
  assert.ok(scored.get("fav")!.score > scored.get("fresh")!.score);
});

test("repeats saturate instead of letting one song drown the rest", () => {
  const now = 1_000 * DAY;
  const one = scoreTracks([{ track: t("loop"), playedAt: now }], [], now).get("loop")!.score;
  const many = Array.from({ length: 50 }, () => ({ track: t("loop"), playedAt: now }));
  const fifty = scoreTracks(many, [], now).get("loop")!.score;
  assert.ok(fifty > one, "more plays still score higher");
  assert.ok(fifty < one * 6, "50 plays stay within ~6x of a single play, not 50x");
});

test("shouldRebuild keeps a fresh mix even after many plays", () => {
  const now = 1_000 * DAY;
  assert.equal(
    shouldRebuild({ builtAt: now - 60_000, now, librarySynced: false, language: "hindi", builtLanguage: "hindi" }),
    false,
  );
});

test("shouldRebuild rebuilds on language change, expiry, or a sync after cooldown", () => {
  const now = 1_000 * DAY;
  assert.equal(shouldRebuild({ builtAt: now, now, librarySynced: false, language: "tamil", builtLanguage: "hindi" }), true);
  assert.equal(shouldRebuild({ builtAt: now - MIX_TTL_MS, now, librarySynced: false, language: "hindi", builtLanguage: "hindi" }), true);
  assert.equal(shouldRebuild({ builtAt: now - SYNC_COOLDOWN_MS, now, librarySynced: true, language: "hindi", builtLanguage: "hindi" }), true);
  assert.equal(shouldRebuild({ builtAt: now - 1000, now, librarySynced: true, language: "hindi", builtLanguage: "hindi" }), false);
  assert.equal(
    shouldRebuild({ builtAt: now - 1000, now, librarySynced: false, language: "hindi", builtLanguage: "hindi", force: true }),
    true,
  );
});

test("mergePlays keeps repeats but collapses the same play synced from two places", () => {
  const a = t("a");
  const local = [
    { track: a, playedAt: 0 },
    { track: a, playedAt: 120_000 },
  ];
  const remote = [
    { track: a, playedAt: 25_000 }, // same minute as local play #1
    { track: a, playedAt: 120_000 }, // exact duplicate
  ];
  const merged = mergePlays(local, remote);
  assert.equal(merged.length, 2, "two distinct plays survive");
  assert.equal(uniqueRecent(merged).length, 1, "history still shows one row per track");
});

test("diversify drops duplicates and respects artist and album caps", () => {
  const sameArtist = Array.from({ length: 5 }, (_, i) => by(`a${i}`, "One Artist"));
  const picked = diversify(sameArtist, { limit: 10, maxPerArtist: 2, maxPerAlbum: 10 });
  assert.equal(picked.length, 2);

  const sameAlbum = Array.from({ length: 4 }, (_, i) => ({
    ...by(`b${i}`, `Artist ${i}`),
    collectionId: `jiosaavn:album:${i % 2}`,
  }));
  const albums = diversify(sameAlbum, { limit: 10, maxPerArtist: 10, maxPerAlbum: 1 });
  assert.equal(albums.length, 2);
  assert.equal(new Set(albums.map((x) => x.collectionId)).size, 2);
});

test("diversify treats re-uploads and (From …) versions as one song", () => {
  const original = { ...by("one", "Artist"), title: "Fitratein" };
  const soundtrack = { ...by("two", "Artist"), title: 'Fitratein (From "Dhurandhar")' };
  const remaster = { ...by("three", "Artist"), title: "Fitratein - Remastered" };
  const picked = diversify([original, soundtrack, remaster], { limit: 10 });
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, "one");
});

test("title dedupe keeps working for non-Latin titles", () => {
  const original = { ...by("native-one", "Artist"), title: "కన్నా" };
  const version = { ...by("native-two", "Artist"), title: 'కన్నా (From "Movie")' };
  const picked = diversify([original, version], { limit: 10 });
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, "native-one");
});

test("interleave alternates seeds so one artist cannot own the front of a shelf", () => {
  const a = [t("a1"), t("a2"), t("a3")];
  const b = [t("b1"), t("b2")];
  assert.deepEqual(interleave([a, b]).map((x) => x.id), ["a1", "b1", "a2", "b2", "a3"]);
});

test("rankRelatedArtists favours names shared by several seeds and drops known artists", () => {
  const artist = (id: string, title: string) => ({
    id,
    source: "jiosaavn" as const,
    kind: "artist" as const,
    title,
  });
  const ranked = rankRelatedArtists(
    [
      [artist("a", "Known Artist"), artist("b", "Shared Name"), artist("c", "Only First")],
      [artist("d", "Shared Name"), artist("e", "Only Second")],
    ],
    { limit: 10, exclude: ["known artist"] },
  );
  assert.equal(ranked[0].title, "Shared Name");
  assert.equal(ranked.some((a) => a.title === "Known Artist"), false);
  assert.equal(ranked.length, 3);
});

test("rankCandidates puts the listener first and boosts trusted-artist discoveries", () => {
  const now = 1_000 * DAY;
  const favourite = by("favourite", "Loved Artist");
  const history = Array.from({ length: 8 }, (_, i) => ({
    track: favourite,
    playedAt: now - i * 3_600_000,
  }));
  const chartUnknown = by("chart-unknown", "Chart Stranger");
  const relatedLoved = by("related-loved", "Loved Artist");
  const chartLoved = by("chart-loved", "Loved Artist");

  const ranked = rankCandidates({
    history,
    favorites: [favourite],
    pools: [
      { source: "related", tracks: [relatedLoved] },
      { source: "chart", tracks: [chartUnknown, chartLoved] },
    ],
    now,
  });

  const order = ranked.map((r) => r.track.id);
  assert.equal(order[0], "favourite", "the track the listener actually plays leads");
  assert.ok(
    order.indexOf("related-loved") < order.indexOf("chart-unknown"),
    "a trusted artist's track beats an unrelated chart track",
  );
  assert.ok(
    order.indexOf("chart-loved") < order.indexOf("chart-unknown"),
    "artist affinity lifts chart tracks too",
  );
});

test("rankCandidates dedupes the same track from several pools and honours exclusions", () => {
  const now = 1_000 * DAY;
  const shared = by("shared", "Some Artist");
  const excluded = by("excluded", "Some Artist");
  const ranked = rankCandidates({
    history: [],
    favorites: [],
    pools: [
      { source: "artist", tracks: [shared, excluded] },
      { source: "related", tracks: [shared] },
      { source: "chart", tracks: [shared] },
    ],
    now,
    exclude: ["excluded"],
  });
  assert.equal(ranked.filter((r) => r.track.id === "shared").length, 1);
  assert.equal(ranked.some((r) => r.track.id === "excluded"), false);
});
