import { chromium } from "playwright-core";

const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1247/chrome-linux64/chrome`;
const BASE = process.env.BASE ?? "http://localhost:5173";

const browser = await chromium.launch({
  executablePath: EXEC,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});

const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
const failed = [];
page.on("requestfailed", (r) => failed.push(`${r.url()} :: ${r.failure()?.errorText}`));

await page.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForSelector("text=What do you want to hear?", { timeout: 20000 });
const title = await page.title();
const rows = await page.locator('[aria-label="Play"]').count();
await page.screenshot({ path: "tests/shot-home.png", fullPage: false });

// play the first track
await page.locator('[aria-label="Play"]').first().click();
await page.waitForTimeout(3500);

const audio = await page.evaluate(() => {
  const el = document.querySelector("[data-sonora-audio]");
  return el ? { src: el.currentSrc, t: el.currentTime, ready: el.readyState, paused: el.paused } : null;
});

await page.locator(".glass").first().click().catch(() => {});
await page.waitForTimeout(1200);
await page.screenshot({ path: "tests/shot-player.png" });

// search
await page.goto(`${BASE}/search`, { waitUntil: "networkidle" });
await page.fill('input[placeholder="Songs, artists, playlists…"]', "lofi");
await page.waitForTimeout(3000);
const results = await page.locator("text=Tracks").count();
await page.screenshot({ path: "tests/shot-search.png" });

// mobile
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mp = await m.newPage();
await mp.goto(`${BASE}/library`, { waitUntil: "networkidle" });
await mp.screenshot({ path: "tests/shot-mobile.png" });

console.log(
  JSON.stringify(
    { title, homePlayButtons: rows, audio, searchSections: results, consoleErrors: errors.slice(0, 8), failedRequests: failed.slice(0, 8) },
    null,
    2,
  ),
);

await browser.close();
