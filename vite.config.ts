import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.png", "apple-touch-icon.png", "icons/**/*"],
      manifest: {
        name: "Dapple Music",
        short_name: "Dapple",
        theme_color: "#080808",
        background_color: "#080808",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon.png", sizes: "192x192", type: "image/png" },
          { src: "icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,webmanifest}"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: "/index.html",
        runtimeCaching: [
          {
            // Downloaded audio is fetched with dl=1 and kept for offline playback.
            urlPattern: ({ url, request }) =>
              request.method === "GET" && url.pathname.startsWith("/api/stream/") && url.searchParams.get("dl") === "1",
            handler: "CacheFirst",
            options: {
              cacheName: "dapple-offline-audio",
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, request }) => request.method === "GET" && url.pathname === "/api/art",
            handler: "CacheFirst",
            options: {
              cacheName: "dapple-artwork",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, request }) =>
              request.method === "GET" &&
              /^\/api\/(playlists|favorites|history|tracks\/|charts|home|collections\/|genres|genre\/)/.test(url.pathname),
            handler: "NetworkFirst",
            options: {
              cacheName: "dapple-api-cache",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    watch: { ignored: ["**/data/**", "**/*.db", "**/*.db-*", "**/tests/*.png"] },
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
      "/ws": { target: "ws://127.0.0.1:8787", ws: true },
    },
  },
  build: { outDir: "dist" },
});
