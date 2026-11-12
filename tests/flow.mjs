import { chromium } from "playwright-core";

const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1247/chrome-linux64/chrome`;
const BASE = "http://localhost:5173";

const browser = await chromium.launch({
  executablePath: EXEC,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});

/* ---------- 1. Now Playing sheet ---------- */
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));

await p.goto(BASE, { waitUntil: "networkidle" });
const track = await p.evaluate(async () => {
  const d = await fetch("/api/home").then((r) => r.json());
  return d.sections.find((s) => s.id === "local")?.tracks?.[0] ?? d.sections[0].tracks[0];
});
await p.evaluate((t) => window.__sonora.getState().play(t), track);
await p.evaluate(() => window.__sonora.getState().setShowNowPlaying(true));
await p.waitForTimeout(2500);
await p.screenshot({ path: "tests/shot-nowplaying.png" });

// lyrics tab
await p.getByRole("button", { name: "Lyrics" }).first().click();
await p.waitForTimeout(2500);
await p.screenshot({ path: "tests/shot-lyrics.png" });

/* ---------- 2. Party room sync ---------- */
const code = "sync" + Math.floor(Math.random() * 900 + 100);
const host = await (await browser.newContext({ viewport: { width: 900, height: 800 } })).newPage();
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();

await host.goto(`${BASE}/room/${code}`, { waitUntil: "networkidle" });
await guest.goto(`${BASE}/room/${code}`, { waitUntil: "networkidle" });
await host.waitForTimeout(1500);

const hostRole = await host.evaluate(() => window.__sonora.getState().room?.role ?? "n/a");
await host.evaluate((t) => window.__sonora.getState().play(t), track);
await host.waitForTimeout(6000);

const guestState = await guest.evaluate(() => {
  const s = window.__sonora.getState();
  return { title: s.current?.title ?? null, playing: s.playing, pos: Math.round(s.position) };
});
const guestText = await guest.locator("text=Following the host").count();
await guest.screenshot({ path: "tests/shot-room.png" });

/* ---------- 3. library CRUD ---------- */
const created = await p.evaluate(async () => {
  const pl = await fetch("/api/playlists", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Smoke test" }),
  }).then((r) => r.json());
  const fav = await fetch("/api/favorites", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ track: { id: "x:1", source: "local", sourceId: "1", title: "T", artist: "A", duration: 1, playable: true } }),
  }).then((r) => r.json());
  return { playlist: pl.name, fav };
});

console.log(
  JSON.stringify(
    {
      trackTitle: track.title,
      hostRole,
      guestState,
      guestFollowsHost: guestState.title === track.title,
      guestShowsFollowingBadge: guestText > 0,
      libraryCreate: created,
      pageErrors: errors.slice(0, 5),
    },
    null,
    2,
  ),
);

await browser.close();
