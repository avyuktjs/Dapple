import { Link } from "react-router-dom";
import { ChevronRight, ScrollText } from "lucide-react";
import { CHANGELOG, APP_VERSION } from "../lib/changelog";

/**
 * /changelog — full release history.
 * Flat, product-style timeline: version/date then bullet highlights.
 */
export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-6 pt-4 md:pt-14">
      <header className="flex items-center justify-between gap-4 px-1">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/35">Changelog</p>
          <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-white">What's new</h1>
          <p className="mt-1 text-[12.5px] text-mute">
            Every notable release since day one. Current version{" "}
            <span className="font-mono text-white/70">v{APP_VERSION}</span>.
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-ink-2/60 px-3 py-1.5 text-[11px] font-medium text-white/70 transition hover:border-white/20 hover:text-white"
        >
          <ChevronRight size={13} className="rotate-180" /> Settings
        </Link>
      </header>

      <section className="setting-card divide-y divide-white/[0.05] overflow-hidden rounded-3xl p-0">
        {CHANGELOG.map((entry, idx) => (
          <article key={entry.title} className="px-5 py-4 first:pt-5 last:pb-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-[15px] font-semibold text-white">{entry.title}</h2>
              <span
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${
                  idx === 0
                    ? "border-accent/30 bg-accent/10 text-accent"
                    : "border-white/8 bg-white/[0.03] text-white/45"
                }`}
              >
                {entry.date}
              </span>
            </div>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-snug text-white/60">
              {entry.changes.filter(Boolean).map((c) => (
                <li key={c} className="flex items-start gap-1.5">
                  <span aria-hidden className="mt-[5px] block h-1 w-1 shrink-0 rounded-full bg-white/30" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <p className="px-1 text-center text-[10.5px] text-mute/70">
        <ScrollText size={12} className="mr-1 inline align-[-1px]" />
        Tracking releases since 2026-11-11 · <Link to="/settings" className="text-white/55 underline underline-offset-2 hover:text-white">Back to settings</Link>
      </p>
    </div>
  );
}
