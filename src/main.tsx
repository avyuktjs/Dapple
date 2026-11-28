import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ClerkProvider } from "capacitor-clerk";
import App from "./App";
import { usePlayer } from "./lib/store";
import { CLERK_ENABLED } from "./lib/clerk";
import "./index.css";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

class ClerkErrorBoundary extends React.Component<{ children: React.ReactNode; fallback: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    if (typeof window !== "undefined") (window as any).__CLERK_FAILED__ = true;
    return { hasError: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("Clerk failed to initialize; falling back to anonymous mode.", err);
    if (typeof window !== "undefined") (window as any).__CLERK_FAILED__ = true;
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function Root() {
  if (!CLERK_ENABLED || !PUBLISHABLE_KEY) return <App />;
  return (
    <ClerkErrorBoundary fallback={<App />}>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <App />
      </ClerkProvider>
    </ClerkErrorBoundary>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Root />
    </BrowserRouter>
  </StrictMode>,
);

// Audio caching moved to explicit downloads only. Drop the old playback cache,
// which is keyed by URLs that no longer match and can hold hundreds of MB.
try {
  if (typeof caches !== "undefined" && !localStorage.getItem("dappleAudioCacheMigrated")) {
    void caches.delete("sonora-audio").finally(() => localStorage.setItem("dappleAudioCacheMigrated", "1"));
  }
} catch {
  // storage/cache unavailable — nothing to clean up
}

// Pause decorative animations while the tab is hidden (saves battery).
document.addEventListener("visibilitychange", () => {
  document.body.classList.toggle("app-hidden", document.hidden);
});

// Apply the saved value before the first paint.
if (usePlayer.getState().batterySaver) document.body.classList.add("battery-saver");

// Battery saver: auto-enable below 20% when unplugged.
try {
  const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener: (e: string, fn: () => void) => void }> };
  if (nav.getBattery) {
    void nav.getBattery().then((battery) => {
      const check = () => {
        if (battery.level < 0.2 && !battery.charging && !usePlayer.getState().batterySaver) {
          usePlayer.getState().setBatterySaver(true);
        }
      };
      check();
      battery.addEventListener("levelchange", check);
      battery.addEventListener("chargingchange", check);
    }).catch(() => {});
  }
} catch { /* battery API unavailable */ }

// Warm the offline caches once the service worker controls the page, so the
// first offline reload has library data and artwork available.
if ("serviceWorker" in navigator && "caches" in window) {
  void navigator.serviceWorker.ready.then(async () => {
    const { api } = await import("./lib/api");
    await Promise.allSettled([
      api.home(),
      api.playlists(),
      api.favorites(),
      api.charts("hindi", 24),
      api.charts("english", 24),
    ]);
  }).catch(() => {});
}
