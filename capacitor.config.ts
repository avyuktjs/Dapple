import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dapple.music',
  appName: 'Dapple Music',
  webDir: 'www',
  // The APK loads the live site, so every screen runs in the same first-party
  // context Clerk and the streaming APIs expect. It also means fixes ship
  // instantly — no stale bundles, no per-release rebuilds needed.
  server: {
    url: 'https://music.vishaljadhav.me/',
    cleartext: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
