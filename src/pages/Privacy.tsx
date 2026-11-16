import { ChevronLeft, ShieldCheck, FileText, ScrollText } from "lucide-react";
import { Link } from "react-router-dom";
import { APP_VERSION } from "../lib/changelog";

const EFFECTIVE_DATE = "2026-11-15";

function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="space-y-3">
      <h2 className="text-[17px] font-semibold leading-snug text-white">{title}</h2>
      <div className="space-y-3 text-[13px] leading-relaxed text-white/72">{children}</div>
    </section>
  );
}

export default function PrivacyAndLegalPage() {
  return (
    <div className="mx-auto max-w-2xl pb-8 pt-4 md:pt-14">
      <header className="mb-6 flex items-center gap-3 px-1">
        <Link
          to="/settings"
          aria-label="Back to settings"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-ink-2/60 text-white/75 transition hover:border-white/20 hover:text-white"
        >
          <ChevronLeft size={17} />
        </Link>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/35">Legal</p>
          <h1 className="mt-1 text-[26px] font-extrabold tracking-tight text-white">Privacy &amp; Terms</h1>
          <p className="mt-1 text-[12.5px] text-mute">Effective {EFFECTIVE_DATE} · Dapple Music v{APP_VERSION}</p>
        </div>
      </header>

      {/* Contents */}
      <nav
        aria-label="Contents"
        className="mb-4 flex gap-2 overflow-x-auto pb-1"
      >
        <a
          href="#privacy"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-ink-2/60 px-3 py-1.5 text-[11.5px] font-medium text-white/75 transition hover:border-white/20 hover:text-white"
        >
          <ShieldCheck size={13} /> Privacy
        </a>
        <a
          href="#terms"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-ink-2/60 px-3 py-1.5 text-[11.5px] font-medium text-white/75 transition hover:border-white/20 hover:text-white"
        >
          <FileText size={13} /> Terms
        </a>
        <a
          href="#acceptable-use"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-ink-2/60 px-3 py-1.5 text-[11.5px] font-medium text-white/75 transition hover:border-white/20 hover:text-white"
        >
          Acceptable use
        </a>
        <a
          href="#third-party"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-ink-2/60 px-3 py-1.5 text-[11.5px] font-medium text-white/75 transition hover:border-white/20 hover:text-white"
        >
          Third-party sources
        </a>
      </nav>

      <div className="setting-card space-y-10 p-6">
        {/* ──────────────  PRIVACY POLICY  ────────────── */}
        <Section id="privacy" title="Privacy policy">
          <p>
            Dapple Music plays back audio from the sources you have enabled and stores your settings locally in your
            browser (playlists, favourites, history, downloads, volume, sleep timer, crossfade preference). No
            personal listening profile is uploaded to a central service unless a Last.fm scrobble is explicitly
            triggered through your Last.fm configuration.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">What we store and where</h3>
          <ul className="list-disc space-y-1.5 pl-5">
            <li><span className="text-white/85">Playback state</span> (queue, current track, position, volume, autoplay, shuffle, repeat, crossfade). Stored in local storage keyed under <code className="rounded bg-black/40 px-1 py-0.5 text-[11px]">sonora:…</code>.</li>
            <li><span className="text-white/85">Library data</span> (playlists, favourites, history, marked downloads). Stored on your backend under the current library (your configured database path) and cached locally offline.</li>
            <li><span className="text-white/85">Cache</span> of CDN artwork and recently played tracks. Purge any time from your browser storage settings or by clearing site data.</li>
            <li><span className="text-white/85">Account data</span> are held by Clerk (if enabled) — authentication, identifiers, session tokens. We never receive your password.</li>
          </ul>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Data we don't collect</h3>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>No advertising identifier</li>
            <li>No advertising network (no Google Ads, Meta, or equivalent trackers)</li>
            <li>No sales of personal data to third parties</li>
            <li>No recording of your voice or microphone</li>
          </ul>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Your rights (GDPR / CCPA)</h3>
          <p>
            Where applicable, you may access, correct, or delete your library data and preferences at any time by
            signing in to your account and using the relevant controls, or by clearing site storage on your device.
            Data relating to your Clerk account (if enabled) is controlled by Clerk and its sub-processors.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Service workers &amp; caches</h3>
          <p>
            Dapple Music registers a service worker to enable offline replay and fast artwork. The service worker caches
            responses that would otherwise repeat — CDN artwork, playlists, track lists — per the configured cache
            policy. You can clear it any time by clearing your browser's site data, or by unregistering the service
            worker.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Security</h3>
          <p>
            Requests between your device and our edge go over TLS. Artwork is proxied through our origin to respect
            CORS and prevent mixed-content issues. Audio for account-protected streams (Last.fm etc.) is proxied
            server-side; we do not host copies of content you are not entitled to host.
          </p>
        </Section>

        <hr className="border-white/[0.07]" />

        {/* ──────────────  TERMS OF SERVICE  ────────────── */}
        <Section id="terms" title="Terms of service">
          <p>
            By using Dapple Music you agree to these terms. Dapple Music is provided "as is" and "as available". We may change
            these terms at any time; material changes will be noted on this page with the new effective date.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Sources &amp; content</h3>
          <p>
            Dapple Music streams audio from upstream catalogues (JioSaavn, and optionally Deezer / SoundCloud / YouTube /
            local directories) subject to each upstream's terms of use and your plan's regional and content rules.
            We make no guarantee that any particular track, album or artist is available at any time or in any
            region. If a source is disabled for any reason, playback stops — we do not guarantee replacements.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85" id="acceptable-use">Acceptable use</h3>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Do not distribute, re-host or re-upload Dapple Music's upstream catalogue audio to third parties.</li>
            <li>Do not attempt to bypass rate limits, geo-restrictions, or per-stream API quotas of the upstream catalogue.</li>
            <li>Do not use Dapple Music in ways that violate the law in your jurisdiction, including violations of copyright, public-performance or broadcasting rights.</li>
            <li>Do not abuse shared server resources — the provided playback is intended for personal listening by you and people in your household.</li>
            <li>You are responsible for ensuring your listening time complies with any contractual obligations of your upstream catalogue account.</li>
          </ul>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85" id="third-party">Third-party sources &amp; plugins</h3>
          <p>
            Optional plugins (SoundCloud, YouTube, Deezer) are provided under their own terms of service. Dapple Music is
            not your contracting party for those services; your use is directly with the third-party provider. If
            those providers remove or gate content, Dapple Music's gratitude is not expected.
          </p>
          <p>
            YouTube playback is proxied for technical reasons (same-origin streaming, seek, CORS). You are
            responsible for your YouTube login credentials. Do not share tokens or cookies between accounts.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Disclaimers</h3>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Dapple Music is not affiliated with JioSaavn, Deezer, SoundCloud, YouTube, Last.fm or Clerk. All trademarks belong to their respective owners.</li>
            <li>We do not warrant uninterrupted availability, accuracy of metadata, or that any particular track will be absent from a “similar songs” radio that carries content from the upstream catalogue.</li>
            <li>No warranty of fitness for a particular purpose. If something breaks, your first resort should be a browser refresh; we try to keep the app usable during minor incidents but do not guarantee uptime.</li>
          </ul>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Limitation of liability</h3>
          <p>
            To the maximum extent permitted by law, Dapple Music and its contributors shall not be liable for any
            indirect, incidental, special, consequential or punitive damages, or any loss of profits, lost
            royalties, lost data, or lost goodwill arising out of or relating to this service, even if a party
            advises of the possibility of such damage.
          </p>

          <h3 className="mt-5 text-[13.5px] font-semibold text-white/85">Contact &amp; changes</h3>
          <p>
            For privacy/terms concerns, data requests, or to report a misuse, open an issue at{" "}
            <a
              href="https://github.com/avyuktjs/Dapple"
              className="font-medium text-white underline underline-offset-2 hover:text-accent"
            >
              github.com/avyuktjs/Dapple
            </a>
            . The most recent version of these terms always lives at <span className="font-mono text-white/70">/privacy</span> in the app.
          </p>
        </Section>

        <p className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-[11.5px] leading-relaxed text-white/50">
          This is the legal text for Dapple Music as deployed at this instance. If you fork, self-host or modify this
          code, the contributor who runs that instance is the responsible party and may add or remove relevant
          sections.
        </p>
      </div>

      <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[10.5px] text-mute/65">
        <ScrollText size={12} /> Last updated {EFFECTIVE_DATE} · Dapple Music v{APP_VERSION}
      </p>
    </div>
  );
}
