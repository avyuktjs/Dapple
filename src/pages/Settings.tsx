import { useCallback, useEffect, useState } from "react";
import { useClerk, useUser } from "capacitor-clerk";
import { HardDrive, Info, Keyboard, Database, Waves, LogOut, User, Settings2, Shield, Music2, ScrollText, ChevronRight, RefreshCw, Loader2, BatteryMedium } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import PluginsPanel from "../components/Plugins";
import LastfmConnect from "../components/LastfmConnect";
import LastfmToggles from "../components/LastfmToggles";
import { CHANGELOG, APP_VERSION } from "../lib/changelog";

import { CLERK_ENABLED, clerkFailed } from "../lib/clerk";

function ClerkAccount() {
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  if (!user) return null;

  const name = user.fullName || user.username || "Your account";
  const handle = user.username ? `@${user.username}` : null;
  const email = user.primaryEmailAddress?.emailAddress;
  const image = user.imageUrl;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-transparent p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 bottom-0 h-40 w-40 rounded-full bg-white/[0.04] blur-2xl" />

      <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div className="relative shrink-0">
            {image ? (
              <img
                src={image}
                alt={name}
                className="h-20 w-20 rounded-2xl object-cover ring-1 ring-white/15 shadow-lg shadow-black/40 sm:h-24 sm:w-24"
              />
            ) : (
              <div className="grid h-20 w-20 place-items-center rounded-2xl bg-white/10 text-white/70 ring-1 ring-white/10 sm:h-24 sm:w-24">
                <User size={34} />
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-[#0d0d10] ring-2 ring-[#0d0d10]">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">Profile</p>
            <h2 className="mt-1 truncate text-[22px] font-extrabold leading-tight tracking-tight text-white sm:text-[26px]">
              {name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-white/55">
              {handle && <span>{handle}</span>}
              {handle && email && <span className="text-white/25">·</span>}
              {email && <span className="truncate">{email}</span>}
            </div>
          </div>
        </div>

        <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto sm:flex-col">
          <button
            onClick={() => void openUserProfile()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[12.5px] font-semibold text-ink transition hover:bg-white/90 active:scale-[0.98] sm:flex-none"
          >
            <Settings2 size={15} /> Manage account
          </button>
          <button
            onClick={() => void signOut({ redirectUrl: "/" })}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.03] px-4 py-2.5 text-[12.5px] font-medium text-white/75 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white sm:flex-none"
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      </div>

      <div className="relative mt-5 flex flex-wrap gap-2 border-t border-white/8 pt-4 text-[11px] text-white/45">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1">
          <Shield size={12} className="text-accent" /> Security & sessions
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1">
          <User size={12} className="text-accent" /> Profile & preferences
        </span>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const { crossfade, crossfadeSeconds, setCrossfade, setCrossfadeSeconds, autoplay, setAutoplay, downloaded, setRate, setSleep, batterySaver, setBatterySaver } = usePlayer(useShallow((s) => ({
    crossfade: s.crossfade,
    crossfadeSeconds: s.crossfadeSeconds,
    setCrossfade: s.setCrossfade,
    setCrossfadeSeconds: s.setCrossfadeSeconds,
    autoplay: s.autoplay,
    setAutoplay: s.setAutoplay,
    downloaded: s.downloaded,
    setRate: s.setRate,
    setSleep: s.setSleep,
    batterySaver: s.batterySaver,
    setBatterySaver: s.setBatterySaver,
  })));
  const [health, setHealth] = useState<{ ok: boolean; app?: string; musicDir: string; sources: string[] } | null>(null);
  const [usage, setUsage] = useState<string>("—");
  const [update, setUpdate] = useState<{ checking: boolean; available: boolean; version?: string }>({ checking: false, available: false });

  const checkForUpdate = useCallback(async () => {
    setUpdate((s) => ({ ...s, checking: true }));
    try {
      const res = await api.version();
      const latest = (res.version ?? "").trim();
      if (!latest) throw new Error("version missing");
      const isLatest = latest === APP_VERSION;
      setUpdate({ checking: false, available: !isLatest, version: latest });
    } catch {
      // Offline / API hiccup — don't nag the user.
      setUpdate({ checking: false, available: false });
    }
  }, []);

  useEffect(() => {
    void checkForUpdate();
    api.health().then(setHealth).catch(() => setHealth(null));
    if (navigator.storage?.estimate) {
      void navigator.storage.estimate().then((e) => {
        const mb = ((e.usage ?? 0) / 1024 / 1024).toFixed(1);
        setUsage(`${mb} MB`);
      });
    }
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-6 pt-4 md:pt-14">
      <header className="px-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/35">Settings</p>
        <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-white">Profile & preferences</h1>
        <p className="mt-1 text-[12.5px] text-mute">Your account, playback, and device settings.</p>
      </header>

      {CLERK_ENABLED && !clerkFailed() ? <ClerkAccount /> : null}

      <section className="setting-card space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Waves size={14} className="text-accent" /> Playback
        </h2>
        <Row label="Battery saver" hint="Turns off the heavy background blur and animations. Turns on automatically below 20% battery.">
          <Toggle on={batterySaver} onChange={setBatterySaver} />
        </Row>
        <Row label="Autoplay" hint="When your queue runs out, similar songs keep playing.">
          <Toggle on={autoplay} onChange={setAutoplay} />
        </Row>
        <Row label="Crossfade" hint="Blend track changes automatically.">
          <Toggle on={crossfade} onChange={setCrossfade} />
        </Row>
        <div className={`border-t border-white/[0.08] pt-4 transition ${crossfade ? "" : "opacity-40"}`}>
          <div className="flex items-center justify-between">
            <div><p className="text-[14px] font-semibold">Crossfade Time</p><p className="mt-1 text-[11px] text-mute">Set how long transitions fade between songs</p></div>
            <span className="text-[14px] font-semibold text-accent">{crossfadeSeconds}s</span>
          </div>
          <div className="mt-4 flex items-center gap-3"><span className="text-[11px] text-mute">Duration</span><input aria-label="Crossfade duration" disabled={!crossfade} type="range" min={1} max={12} step={1} value={crossfadeSeconds} onChange={(e) => setCrossfadeSeconds(Number(e.target.value))} className="flex-1 accent-lime-300" /></div>
        </div>
        <Row label="Reset speed" hint="Speed changes are per session, not saved to the track.">
          <button
            onClick={() => setRate(1)}
            className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-mute hover:text-white"
          >
            1×
          </button>
        </Row>
        <Row label="Clear sleep timer" hint="Stops playback when the timer ends.">
          <button
            onClick={() => setSleep(null)}
            className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-mute hover:text-white"
          >
            Off
          </button>
        </Row>
      </section>

      <section className="setting-card space-y-3 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Music2 size={14} className="text-accent" /> Last.fm scrobbling
        </h2>
        {CLERK_ENABLED && !clerkFailed() ? <LastfmConnect /> : null}
        <LastfmToggles />
      </section>

      <div className="relative">
        <div className="pointer-events-none select-none max-h-44 overflow-hidden rounded-2xl blur-sm opacity-50">
          <PluginsPanel />
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-white/10 bg-[#0d0d10]/80 px-4 py-2 text-center">
            <p className="text-[11.5px] font-medium text-white/70">Coming soon</p>
          </div>
        </div>
      </div>

      <section className="setting-card space-y-2 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Database size={14} className="text-accent" /> Storage
        </h2>
        <Row label="Offline audio cache" hint="Managed by the service worker.">
          <span className="text-[11.5px] tabular-nums text-mute">{usage}</span>
        </Row>
        <Row label="Marked downloads" hint="Markers only; the SW cache holds the audio.">
          <span className="text-[11.5px] tabular-nums text-mute">{downloaded.length}</span>
        </Row>
      </section>

      <section className="setting-card space-y-2 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Keyboard size={14} className="text-accent" /> Shortcuts
        </h2>
        {[
          ["Space", "Play / pause"],
          ["Shift + →", "Next track"],
          ["Shift + ←", "Previous track"],
          ["M", "Mute"],
          ["Esc", "Close the player"],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between text-[11.5px]">
            <kbd className="rounded border border-line bg-black/40 px-1.5 py-0.5 font-mono text-[10.5px]">{k}</kbd>
            <span className="text-mute">{v}</span>
          </div>
        ))}
      </section>

      {/* ── App updates (the APK is a WebView shell over the live site) ── */}
      <section className="setting-card space-y-3 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <RefreshCw size={14} className="text-accent" /> App updates
        </h2>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-mute">Current version</span>
          <span className="font-mono text-[12px] text-white/80">v{APP_VERSION}</span>
        </div>
        {update.checking ? (
          <p className="flex items-center gap-1.5 text-[11px] text-mute">
            <Loader2 size={12} className="animate-spin" /> Checking for updates…
          </p>
        ) : update.available ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2.5">
            <p className="text-[11.5px] text-white/80">
              Dapple Music <span className="font-mono text-white">v{update.version}</span> is available. Reload to get the latest.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-semibold text-ink transition hover:bg-accent-2"
            >
              <RefreshCw size={12} /> Reload to latest
            </button>
          </div>
        ) : (
          <p className="text-[11.5px] text-mute">You’re on the latest version.</p>
        )}
      </section>

      {/* ── Changelog ── */}
      <Link
        to="/changelog"
        className="setting-card group flex items-center justify-between gap-4 p-4 transition-colors hover:border-white/15 hover:bg-white/[0.02]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.05] text-white/70 transition-colors group-hover:bg-white/[0.08] group-hover:text-white">
            <ScrollText size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold">Changelog</p>
            <p className="mt-0.5 truncate text-[11px] text-mute">
              <span className="font-mono text-white/60">v{APP_VERSION}</span>
              {CHANGELOG[0] ? <span className="mx-1.5 text-white/25">·</span> : null}
              {CHANGELOG[0]?.title ?? ""}
            </p>
          </div>
        </div>
        <ChevronRight size={16} className="shrink-0 text-white/35 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-white/65" />
      </Link>

      <section className="setting-card space-y-2 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <HardDrive size={14} className="text-accent" /> Sources
        </h2>
        <p className="text-[11.5px] leading-relaxed text-mute">
          Sources are managed in <span className="text-white/80">Plugins &amp; sources</span> above.
          Dapple Music ships with its built-in music catalogue; SoundCloud and YouTube are available as
          opt-in streaming providers.
        </p>
        {health && (
          <p className="flex items-center gap-1.5 text-[11px] text-accent-2">
            <Info size={12} /> API healthy · {health.app ?? "Dapple Music"}
          </p>
        )}
      </section>

      <section className="setting-card flex flex-wrap items-center justify-center gap-y-2 gap-x-4 p-4 text-[11px] text-mute">
        <Link to="/privacy" className="underline underline-offset-2 hover:text-white">Privacy policy</Link>
        <span aria-hidden className="text-white/20">·</span>
        <Link to="/privacy#terms" className="underline underline-offset-2 hover:text-white">Terms &amp; conditions</Link>
        <span aria-hidden className="text-white/20">·</span>
        <Link to="/changelog" className="underline underline-offset-2 hover:text-white">Changelog</Link>
      </section>

      <p className="px-1 pb-4 text-[10.5px] leading-relaxed text-mute">
        Dapple Music v{APP_VERSION} · plays from your configured sources. Third-party plugins are optional and subject to
        their own terms; enable only providers you’re allowed to use.
      </p>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[12px] font-medium">{label}</p>
        {hint && <p className="text-[10.5px] text-mute">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "toggle-lime" : "bg-white/15"}`}
      aria-pressed={on}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
          on ? "left-[18px]" : "left-0.5"
        }`}
      />
    </button>
  );
}
