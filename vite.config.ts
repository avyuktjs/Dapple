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
        name: "Dapple",
        short_name: "Dapple",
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
        runtimeCaching: [
          {
            urlPattern: /\/api\/(stream|local\/stream)/,
            handler: "CacheFirst",
            options: {
              cacheName: "sonora-audio",
              rangeRequests: true,
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/api\/(home|search|tracks|collections|related|lyrics)/,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "sonora-api",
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
