/**
 * Dapple Music changelog. Latest release first, grouped by date.
 * Each entry reflects what shipped in that body of work — nothing generic.
 */
export interface ChangelogEntry {
  title: string;
  date: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    title: "6.8 — Taste model + For You + home cache fix",
    date: "2026-12-06",
    changes: [
      "Taste model: plays (with repeats) are the ranking signal, history keeps one row per track — For You shelves rebuild from real play behaviour",
      "For You shelf rewritten on top of the taste model (history + favourites + related + artist affinity)",
      "Home page: transient upstream miss no longer pins an empty cache for the full stale window",
      "History API: accepts a limit query param (taste model needs full play events, History tab shows unique recent)",
    ],
  },
  {
    title: "6.7 — Banner polish + reload fix + player spacing (final bump)",
    date: "2026-11-28",
    changes: [
      "Update prompt reload now bypasses the service worker cache so the new bundle actually loads",
      "NowPlaying mobile bottom tabs (Queue / Lyrics / Info): tightened spacing",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
      "NowPlaying prev/play/next controls: tightened spacing",
      "Update banner: mobile-only (hidden on desktop ≥md)",
    ],
  },
  {
    title: "2.1 — Banner polish + reload fix + player spacing",
    date: "2026-11-28",
    changes: [
      "Update prompt reload now bypasses the service worker cache so the new bundle actually loads",
      "NowPlaying mobile bottom tabs (Queue / Lyrics / Info): tightened spacing",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
      "NowPlaying prev/play/next controls: tightened spacing",
      "Update banner: mobile-only (hidden on desktop ≥md)",
    ],
  },
  {
    title: "2.0 — Reload bypass, tighter player tabs, perf + updates",
    date: "2026-11-27",
    changes: [
      "Update prompt reload now bypasses the service worker cache so the new bundle actually loads",
      "NowPlaying mobile bottom tabs (Queue / Lyrics / Info): tightened spacing",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
      "NowPlaying prev/play/next controls: tightened spacing",
    ],
  },
  {
    title: "1.6 — Reload bypass + tighter player tabs",
    date: "2026-11-27",
    changes: [
      "Update prompt reload now bypasses the service worker cache so the new bundle actually loads",
      "NowPlaying mobile bottom tabs (Queue / Lyrics / Info): tightened spacing",
      "Update prompt now shows as a banner on the home screen when a newer version is live",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
    ],
  },
  {
    title: "1.5 — Update prompt on home screen, tighter player tabs",
    date: "2026-11-27",
    changes: [
      "Update prompt now shows as a banner on the home screen when a newer version is live (Settings still has the full update section)",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
      "NowPlaying mobile bottom tabs (Queue / Lyrics / Info): tightened spacing",
    ],
  },
  {
    title: "1.4 — Update system, faster load, exit warning",
    date: "2026-11-27",
    changes: [
      "App updates: new /api/version endpoint + Settings → App updates section with auto-check and 'Reload to latest'",
      "Load time: Google Fonts stylesheet is now non-blocking; first contentful paint dropped from ~1.48s to ~1.04s",
      "Leaving the site mid-play now warns: 'Changes may not have been saved.' — only while music is playing",
      "Discord Rich Presence: now-playing pushed to local Discord desktop",
      "Artist pages: co-credits fallback + discography fixes",
      "Autoplay: popularity ranking, consensus waves, album caps",
    ],
  },
  {
    title: "1.0 — Desktop player rebuilt from scratch",
    date: "2026-11-15",
    changes: [
      "Desktop Now Playing is now a full-screen immersive player, mirroring the reference layout: blurred artwork drives the background; hero artwork left, lyrics docked right; title in big heavy bold type",
      "Seek bar is a 4 px flat white track with a clean 12 px white thumb; non‑active lyric lines are dimmed and blurred (no bouncy scale)",
      "Active lyric: plain white, always same weight; no grow/bite on activation",
      "Follow lyrics button repositioned as a clean minimal chip at bottom‑centre",
      "Favourite / more‑options buttons sit beside the title",
      "Player controls are click‑to‑work: shuffle · previous · play · next · repeat with grey hover behind icons on PC, all tapping anywhere inside the hit area — no cursor dead spots",
      "Transport buttons scaled 40 → 48 px and 12 px hover states for easier clicking",
      "Volume slider pinned top‑right with speaker toggle; icons bundled locally (no hotlinks)",
      "Close button on mobile player sits on the artwork itself; no floating controls covering the cover",
      "On PC the cover sits shifted left when lyrics opens; dead‑centred when lyrics is closed; shifts 30 px right when lyrics opens",
      "Body doesn't scroll behind Now Playing",
      "Clickable artist names in queue and track rows",
      "All player text is non‑selectable (now globally no selecting text in the app; inputs/textareas still work)",
      "App wall fully unselectable (details: touch‑friendly lyric dragging)",
      "Explicit songs carry a compact “E” badge ahead of the title (row, Now Playing, track menu)",
    ],
  },
  {
    title: "0.9 — Simpler, saner autoplay + 2026 charts",
    date: "2026-11-15",
    changes: [
      "/api/related rewritten: track candidate pool from seed album, similar artists (Last.fm/Deezer), collaborators (two‑hop co‑occurrence) and viral fallback; scored overlap; 4‑per‑artist cap so one name never dominates",
      "Seed‑artist weight 100 → 70 → radio‑style picks; A.R. Rahman / Pritam / Shankar–Ehsaan–Loy seed generically (same-era/label patterns)",
      "Language gating: Hindi≈Punjabi umbrella; Tamil/Telugu stay separate; regional language strict",
      "Bhakti/chanting tracks no longer slip into love/non‑devotional queues",
      "Picks now prefer the seed's label/companion artists (Pritam, A.R. Rahman, Shankar–Ehsaan–Loy, Shreya Ghoshal, Arijit Singh, etc.) instead of just the seed artist",
      "Hindi/English/Telugu/Tamil Home lanes now pull 2026‑year editorial lists instead of stale hits; cap: ≤ 2 tracks per primary artist",
      "Search endpoint falls back intelligently when multi‑word queries return nothing: drop one word at a time from anywhere in the query, merge across variants, clear the 0‑result page",
      "Artwork proxies; CDN artwork served stale‑while‑revalidate via service worker",
      "Small “E” Explicit badge on tracks flagged upstream",
    ],
  },
  {
    title: "0.8 — Changelog + legal in Settings",
    date: "2026-11-15",
    changes: [
      "Settings → Changelog page: all 1.0 / 0.9 / 0.8 changes available as clean versioned cards",
      "Settings → Privacy Policy page: what Dapple Music stores (library, playlists, history, cache), what it doesn't (no ads, no third‑party ads, no voice/mic), GDPR/CCPA‑relevant wording",
      "Settings → Footer links: Privacy policy / Terms & conditions / Changelog",
      "Settings → Sources: never shows JioSaavn name; stays “Dapple Music catalogue”",
      "Settings → API health status line: “API healthy · Dapple Music”",
    ],
  },
  {
    title: "0.7 — Right-click / interaction guarantees",
    date: "2026-11-15",
    changes: [
      "Added explicit `select-none` to every text‑ish piece of Now Playing / Mini Player so dragging never works on copies of a line",
      "Queue and lyrics panes are scrollable on PC and mobile; floating pill buttons restored to clickable state via layered-pointer-events fix",
      "PC column is shifted 30 px right of centre; lyrics open → cover nudged right a touch; large cover with bigger title/artist (31 px)",
      "Desktop seekbar is transparent to pointer-events on the empty side, so lower controls don't eat the click",
      "Hover background on PC transport buttons is grey instead of pure transparent black",
    ],
  },
  {
    title: "0.6 — Mobile Now Playing redesigned",
    date: "2026-11-14",
    changes: [
      "Mobile player redesigned: full-bleed artwork as background (top bar sits on artwork) — not fill‑this‑card",
      "Title stays left, favourite + more‑options right; previously oversized/misplaced buttons fixed",
      "Mobile seek thumb same 12 px as PC",
      "“Heart” icon replaces star for favourites; matches Apple minimal weight",
      "Lyrics panel scrolls naturally; lines are big, selectable-tap",
    ],
  },
  {
    title: "0.5 — Auto-detect similar songs",
    date: "2026-11-14",
    changes: [
      "Related songs endpoint rewritten: artist radio graph via official radio catalog; resolves JioSaavn ID from name; excludes exact duplicates",
      "Cap unchanged songs from one artist; similar artists promoted by Last.fm / Deezer similarity",
      "In‑memory 10 min cache, “No similar songs” notify when radio exhausts",
    ],
  },
  {
    title: "0.4 — Artist pages + fans",
    date: "2026-11-12",
    changes: [
      "Artist page: full discography + Fans also like + verified badge; layout simplified",
      "Same listener flow from Artist → Track; clickable artist name in every context",
    ],
  },
  {
    title: "0.3 — Search & playback spine",
    date: "2026-11-12",
    changes: [
      "Search page rebuilt with explore tiles; debounce 700 ms; Enter clears loading state",
      "Uncategorised placeholder art replaced by clean Dapple Music icon",
      "Play/Pause queue survives page refresh via localStorage (track, queue, position saved)",
    ],
  },
  {
    title: "0.2 — Liquid glass",
    date: "2026-11-12",
    changes: [
      "Consistent frosted‑glass theme; artwork fallback water glass; playlist covers with gradient",
      "Same 2026 catalogue proxied transparently; service worker caches artwork stale‑while‑revalidate",
    ],
  },
  {
    title: "0.1 — First light",
    date: "2026-11-12",
    changes: [
      "Initial working app: player, Up Next queue, search, lyrics, same‑origin JioSaavn proxy, Clerk auth pulled in",
    ],
  },
];

/** Current app version displayed in the UI footer. */
export const APP_VERSION = "6.8";
