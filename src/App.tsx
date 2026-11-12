import { Routes, Route } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ScrollToTop } from "./components/ScrollToTop";
import { usePlayer } from "./lib/store";
import HomePage from "./pages/Home";
import SearchPage from "./pages/Search";
import LibraryPage from "./pages/Library";
import PlayerPage from "./pages/Player";
import CollectionPage from "./pages/Collection";
import PlaylistPage from "./pages/Playlist";
import RoomPage from "./pages/Room";
import SettingsPage from "./pages/Settings";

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

export default function App() {
  return (
    <Layout>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/collection/:id" element={<CollectionPage />} />
        <Route path="/collection/:type/:id" element={<CollectionPage />} />
        <Route path="/playlist/:id" element={<PlaylistPage />} />
        <Route path="/player/:id" element={<PlayerPage />} />
        <Route path="/room" element={<RoomPage />} />
        <Route path="/room/:code" element={<RoomPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
      <Toast />
    </Layout>
  );
}
