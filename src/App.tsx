import { Suspense, lazy, useEffect } from "react";
import { Routes, Route } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ScrollToTop } from "./components/ScrollToTop";
import { usePlayer } from "./lib/store";

const HomePage = lazy(() => import("./pages/Home"));
const SearchPage = lazy(() => import("./pages/Search"));
const GenrePage = lazy(() => import("./pages/Genre"));
const LibraryPage = lazy(() => import("./pages/Library"));
const PlayerPage = lazy(() => import("./pages/Player"));
const CollectionPage = lazy(() => import("./pages/Collection"));
const PlaylistPage = lazy(() => import("./pages/Playlist"));
const RoomPage = lazy(() => import("./pages/Room"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const ChangelogPage = lazy(() => import("./pages/Changelog"));
const PrivacyPage = lazy(() => import("./pages/Privacy"));

function Toast() {
  const toast = usePlayer((s) => s.toast);
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed bottom-[calc(var(--nav-h)+96px)] left-1/2 z-[60] -translate-x-1/2 md:bottom-28">
      <div className="glass rounded-full px-4 py-2 text-[12px] font-medium shadow-xl shadow-black/50">
        {toast}
      </div>
    </div>
  );
}

function PageFallback() {
  return <div className="mx-auto max-w-3xl px-1 py-8 text-[13px] text-white/40">Loading…</div>;
}

export default function App() {
  // Leaving the site mid-session? Warn that playback progress / changes may
  // not be saved before the tab unloads.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const { current, playing } = usePlayer.getState();
      if (!current || !playing) return;
      e.preventDefault();
      e.returnValue = "Changes may not have been saved.";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return (
    <Layout>
      <ScrollToTop />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/genre/:id" element={<GenrePage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/collection/:id" element={<CollectionPage />} />
          <Route path="/collection/:type/:id" element={<CollectionPage />} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="/player/:id" element={<PlayerPage />} />
          <Route path="/room" element={<RoomPage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/changelog" element={<ChangelogPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Suspense>
      <Toast />
    </Layout>
  );
}
