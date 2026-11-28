import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ClerkProvider } from "capacitor-clerk";
import App from "./App";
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
