import { useEffect, useState } from "react";
import {
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Database,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  ListMusic,
  Loader2,
  Mic2,
  Radio,
  RefreshCw,
  ShieldAlert,
  Waves,
} from "lucide-react";
import type { PluginInfo, PluginKind } from "../../shared/types";
import { api } from "../lib/api";

const KIND_ICON: Record<PluginKind, typeof Radio> = {
  streaming: Radio,
  metadata: Database,
  dashboard: LayoutDashboard,
  playlists: ListMusic,
  lyrics: Mic2,
  discovery: Compass,
  scrobbling: Waves,
  everything: Boxes,
};

const STATUS_STYLE: Record<string, string> = {
  active: "border-emerald-300/25 bg-emerald-300/10 text-emerald-200",
  off: "border-white/10 bg-white/[0.04] text-white/45",
  "needs-setup": "border-amber-300/25 bg-amber-300/10 text-amber-200",
  unavailable: "border-red-300/25 bg-red-300/10 text-red-200",
  "coming-soon": "border-sky-300/25 bg-sky-300/10 text-sky-200",
};

const KIND_ORDER: PluginKind[] = [
  "streaming",
  "metadata",
  "dashboard",
  "playlists",
  "lyrics",
  "discovery",
  "scrobbling",
  "everything",
];

function kindLabel(k: PluginKind): string {
  return k === "everything" ? "All-in-one" : k.charAt(0).toUpperCase() + k.slice(1);
}

function PluginCard({ plugin, onSaved }: { plugin: PluginInfo; onSaved: (p: PluginInfo) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const Icon = KIND_ICON[plugin.kinds[0]] ?? Boxes;
  const canToggle = !plugin.locked && plugin.implemented;
  const needsConfig = plugin.configFields.length > 0;

  const toggle = async () => {
    if (!canToggle || busy) return;
    setBusy(true);
    try {
      const res = await api.updatePlugin(plugin.id, { enabled: !plugin.enabled });
      onSaved(res.plugin);
      setSaved(false);
    } catch {
      /* keep previous state on failure */
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.updatePlugin(plugin.id, { config: draft });
      onSaved(res.plugin);
      setDraft({});
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch {
      /* keep draft on failure */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-white/80">
          <Icon size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-semibold text-white">{plugin.name}</p>
            {plugin.kinds.map((k) => (
              <span
                key={k}
                className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-px text-[9.5px] font-medium uppercase tracking-wide text-white/50"
              >
                {kindLabel(k)}
              </span>
            ))}
            <span className={`rounded-full border px-1.5 py-px text-[9.5px] font-medium ${STATUS_STYLE[plugin.status] ?? STATUS_STYLE.off}`}>
              {plugin.status === "coming-soon" ? "coming soon" : plugin.status}
            </span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-mute">{plugin.description}</p>
          {plugin.note && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-200/90">
              <ShieldAlert size={12} className="mt-px shrink-0" />
              <span>{plugin.note}</span>
            </p>
          )}
          {plugin.homepage && (
            <a
              href={plugin.homepage}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
            >
              <ExternalLink size={11} /> Provider site
            </a>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {plugin.locked ? (
            <span className="text-[10px] font-medium uppercase tracking-wide text-white/35">Built-in</span>
          ) : (
            <button
              onClick={toggle}
              disabled={!canToggle || busy}
              aria-pressed={plugin.enabled}
              className={`relative h-5 w-9 rounded-full transition ${plugin.enabled ? "toggle-lime" : "bg-white/15"} ${
                !canToggle || busy ? "cursor-not-allowed opacity-40" : ""
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                  plugin.enabled ? "left-[18px]" : "left-0.5"
                }`}
              />
            </button>
          )}
          {needsConfig && (
            <button
              onClick={() => setOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10.5px] text-white/60 hover:text-white"
            >
              {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              Configure
            </button>
          )}
        </div>
      </div>

      {open && needsConfig && (
        <div className="mt-3 space-y-3 border-t border-white/[0.08] pt-3">
          {plugin.configFields.map((field) => {
            const secret = field.type === "password";
            const stored = plugin.config[field.key] ?? "";
            const hasSavedSecret = !!plugin.hasSecret[field.key];
            return (
              <label key={field.key} className="block">
                <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-white/70">
                  {secret && <KeyRound size={11} className="text-white/40" />}
                  {field.label}
                  {field.required && <span className="text-accent">*</span>}
                </span>
                <input
                  type={secret ? "password" : field.type === "url" ? "url" : "text"}
                  value={draft[field.key] ?? stored}
                  placeholder={
                    secret && hasSavedSecret
                      ? "Saved — leave blank to keep"
                      : field.placeholder ?? ""
                  }
                  onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
                  className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[12px] text-white outline-none placeholder:text-white/25 focus:border-accent/50"
                />
                {field.hint && <span className="mt-1 block text-[10.5px] text-mute">{field.hint}</span>}
              </label>
            );
          })}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={save}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11.5px] font-semibold text-ink transition hover:bg-white/90 disabled:opacity-50"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
              Save
            </button>
            {saved && <span className="text-[11px] text-emerald-300">Saved</span>}
          </div>
          <p className="text-[10px] leading-relaxed text-white/30">
            Credentials are stored on your server, not in the browser.
          </p>
        </div>
      )}
    </div>
  );
}

export default function PluginsPanel() {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api
      .plugins()
      .then((res) => setPlugins(res.plugins))
      .catch(() => setError(true));
  }, []);

  const update = (next: PluginInfo) =>
    setPlugins((cur) => (cur ? cur.map((p) => (p.id === next.id ? next : p)) : cur));

  const grouped = new Map<PluginKind, PluginInfo[]>();
  for (const p of plugins ?? []) {
    const kind = p.kinds[0] ?? "metadata";
    grouped.set(kind, [...(grouped.get(kind) ?? []), p]);
  }

  return (
    <section className="setting-card space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[12.5px] font-semibold">
            <Boxes size={14} className="text-accent" /> Plugins & sources
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-mute">
            Enable providers for streaming, metadata, dashboards, lyrics and discovery.
            Built-in providers stay on; the rest are opt-in.
          </p>
        </div>
        <button
          onClick={() => {
            setPlugins(null);
            setError(false);
            api.plugins().then((r) => setPlugins(r.plugins)).catch(() => setError(true));
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10.5px] text-white/60 hover:text-white"
        >
          <RefreshCw size={11} /> Refresh
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-300/20 bg-red-300/10 px-3 py-2 text-[11.5px] text-red-200">
          Could not load plugins. The API may be restarting — try again in a moment.
        </p>
      )}

      {!plugins && !error && (
        <div className="flex items-center gap-2 py-6 text-[12px] text-mute">
          <Loader2 size={14} className="animate-spin" /> Loading providers…
        </div>
      )}

      {plugins && (
        <div className="space-y-4">
          {KIND_ORDER.filter((k) => grouped.has(k)).map((kind) => {
            const Icon = KIND_ICON[kind];
            return (
              <div key={kind}>
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">
                  <Icon size={11} /> {kindLabel(kind)}
                </p>
                <div className="space-y-2">
                  {(grouped.get(kind) ?? []).map((p) => (
                    <PluginCard key={p.id} plugin={p} onSaved={update} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
