import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ClerkProvider } from "capacitor-clerk";
import App from "./App";
import "./index.css";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

function Root() {
  if (!PUBLISHABLE_KEY) return <App />;
  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
      <App />
    </ClerkProvider>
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
