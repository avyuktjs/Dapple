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
      includeAssets: ["favicon.png", "icon.png", "icon-maskable.png", "apple-touch-icon.png"],
      manifest: {
        name: "Dapple Music",
        short_name: "Dapple Music",
        description: "Ad-free, legal, self-hosted music streaming.",
        theme_color: "#0d0069",
        background_color: "#0d0069",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Artwork is immutable (unique filenames per upload). Cache it on disk so
            // repeat visits paint instantly without touching the network.
            urlPattern: /^https:\/\/(c\.saavncdn\.com|cdn-images\.dzcdn\.net)\/.*/,
            handler: "CacheFirst",
            options: {
              cacheName: "dapple-art",
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/api\/art/,
            handler: "CacheFirst",
            options: {
              cacheName: "dapple-art-proxy",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Explicit downloads only. Playback is deliberately left unmatched so
            // the browser streams natively (a service worker in the middle of
            // ranged media is a common source of stuck or endless buffering).
            urlPattern: /\/api\/stream\/[^?]+\?(?:[^&]+&)*dl=1/,
            handler: "CacheFirst",
            options: {
              cacheName: "dapple-audio-v2",
              rangeRequests: true,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/api\/(home|search|tracks|collections|related|lyrics)/,
            handler: "StaleWhileRevalidate",
            options: {
              // v2: payloads now embed direct stream URLs for instant playback.
              cacheName: "dapple-api-v2",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 12 },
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
