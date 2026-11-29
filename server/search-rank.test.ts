import test from "node:test";
import assert from "node:assert/strict";
import type { Collection, Track } from "../shared/types.ts";
import { rankSearchResults } from "./search-rank.ts";

const track = (id: string, title: string, artist: string, playCount = 0): Track => ({
  id: `jiosaavn:${id}`,
  source: "jiosaavn",
  sourceId: id,
  title,
  artist,
  duration: 200,
  playable: true,
  playCount,
});

const artist = (id: string, title: string): Collection => ({
  id: `jiosaavn:artist:${id}`,
  source: "jiosaavn",
  kind: "artist",
  title,
});

const album = (id: string, title: string, subtitle = ""): Collection => ({
  id: `jiosaavn:album:${id}`,
  source: "jiosaavn",
  kind: "album",
  title,
  subtitle,
});

test("song + artist query puts the exact song above the artist's top tracks", () => {
  const knock = track("knock", "Knock Knock", "KR$NA, Phenom");
  const result = rankSearchResults(
    "knock knock kr$na",
    {
      tracks: [knock, track("cover", "Knock Knock", "Someone Else")],
      collections: [album("album", "Yours Truly", "KR$NA"), artist("krna", "KR$NA")],
    },
    [
      track("boom", "Boom Shaka", "Dhanda Nyoliwala, KR$NA", 10_000_000),
      track("guess", "I Guess", "KR$NA"),
    ],
  );

  assert.equal(result.tracks[0].id, knock.id);
  assert.match(result.tracks[0].artist, /KR\$NA/);
  assert.equal(result.collections[0].kind, "artist");
  assert.equal(result.collections[0].title, "KR$NA");
});

test("artist + song order does not change the winner", () => {
  const knock = track("knock", "Knock Knock", "KR$NA, Phenom");
  const result = rankSearchResults(
    "kr$na knock knock",
    {
      tracks: [knock],
      collections: [artist("krna", "KR$NA")],
    },
    [track("boom", "Boom Shaka", "KR$NA", 99_999_999)],
  );

  assert.equal(result.tracks[0].id, knock.id);
});

test("artist-only query still fills with that artist's songs and drops name-only junk", () => {
  const result = rankSearchResults(
    "seedhemaut",
    {
      tracks: [
        track("junk", "Seedhe Maut", "Yung Vmj, IN$ANE"),
        track("junk2", "seedhe maut", "Stable Mind"),
      ],
      collections: [artist("sm", "Seedhe Maut")],
    },
    [
      track("hola", "Hola Amigo", "Umair, KR$NA, Seedhe Maut"),
      track("raat", "Raat Ki Rani", "Seedhe Maut"),
    ],
  );

  assert.ok(["jiosaavn:hola", "jiosaavn:raat"].includes(result.tracks[0].id));
  assert.match(result.tracks[0].artist, /Seedhe Maut/);
  assert.ok(!result.tracks.some((t) => t.id === "jiosaavn:junk"));
  assert.ok(!result.tracks.some((t) => t.id === "jiosaavn:junk2"));
});

test("title-only query ranks the exact song before a more popular unrelated track", () => {
  const result = rankSearchResults(
    "knock knock",
    {
      tracks: [
        track("boom", "Boom Shaka", "KR$NA", 50_000_000),
        track("knock", "Knock Knock", "KR$NA", 1_000),
      ],
      collections: [],
    },
  );

  assert.equal(result.tracks[0].id, "jiosaavn:knock");
});

test("artist query with generic extras stays artist-first", () => {
  const arijit = track("soch", "Soch Na Sake", "Arijit Singh");
  const result = rankSearchResults(
    "arijit singh top hits",
    {
      tracks: [track("generic", "Top Hits", "Random DJ"), arijit],
      collections: [artist("arijit", "Arijit Singh")],
    },
    [track("other", "Tum Hi Ho", "Arijit Singh")],
  );

  assert.equal(result.tracks[0].id, arijit.id);
  assert.match(result.tracks[0].artist, /Arijit Singh/);
});

test("glued song + artist query still finds the title", () => {
  const knock = track("knock", "Knock Knock", "KR$NA, Phenom");
  const result = rankSearchResults(
    "knockknockkrna",
    {
      tracks: [knock],
      collections: [artist("krna", "KR$NA")],
    },
    [track("boom", "Boom Shaka", "KR$NA")],
  );

  assert.equal(result.tracks[0].id, knock.id);
});

test("exact album title is ranked ahead of unrelated collections", () => {
  const result = rankSearchResults(
    "knock knock kr$na",
    {
      tracks: [],
      collections: [
        album("other", "Yours Truly", "KR$NA"),
        album("knock", "Knock Knock", "KR$NA"),
        artist("krna", "KR$NA"),
      ],
    },
  );

  assert.equal(result.collections[0].title, "KR$NA");
  assert.equal(result.collections[1].title, "Knock Knock");
});
