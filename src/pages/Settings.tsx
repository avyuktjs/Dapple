import { useEffect, useState } from "react";
import { useClerk, useUser } from "@clerk/react";
import { HardDrive, Info, Keyboard, Database, Waves, LogOut, User, Settings2, Shield, Music2 } from "lucide-react";
import { api } from "../lib/api";
import { usePlayer } from "../lib/store";
import PluginsPanel from "../components/Plugins";
import LastfmConnect from "../components/LastfmConnect";

const CLERK_ENABLED = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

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
  const { crossfade, crossfadeSeconds, setCrossfade, setCrossfadeSeconds, autoplay, setAutoplay, downloaded, setRate, setSleep } = usePlayer();
  const [health, setHealth] = useState<{ ok: boolean; app?: string; musicDir: string; sources: string[] } | null>(null);
  const [usage, setUsage] = useState<string>("—");

  useEffect(() => {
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

      {CLERK_ENABLED ? <ClerkAccount /> : null}

      <section className="setting-card space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <Waves size={14} className="text-accent" /> Playback
        </h2>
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
        <LastfmConnect />
      </section>

      <div className="relative">
        <div className="pointer-events-none select-none blur-sm opacity-50">
          <PluginsPanel />
        </div>
        <div className="absolute inset-0 flex items-center justify-center rounded-3xl bg-black/40 backdrop-blur-[2px]">
          <div className="rounded-2xl border border-white/10 bg-[#0d0d10]/90 px-6 py-4 text-center shadow-xl">
            <p className="text-[14px] font-semibold text-white">Plugins &amp; Sources</p>
            <p className="mt-1 text-[11.5px] text-mute">Coming soon — not available yet.</p>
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

      <section className="setting-card space-y-2 p-4">
        <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
          <HardDrive size={14} className="text-accent" /> Sources
        </h2>
        <p className="text-[11.5px] leading-relaxed text-mute">
          Sources are managed in <span className="text-white/80">Plugins &amp; sources</span> above.
          JioSaavn remains the built-in catalogue; SoundCloud and YouTube are available as
          opt-in streaming providers.
        </p>
        {health && (
          <p className="flex items-center gap-1.5 text-[11px] text-accent-2">
            <Info size={12} /> API healthy · {health.app ?? "Dapple"}
          </p>
        )}
      </section>

      <p className="px-1 pb-4 text-[10.5px] leading-relaxed text-mute">
        Dapple plays from your configured sources. Third-party plugins are optional and subject to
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
