import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt' per CLAUDE.md: show an update-available prompt rather than
      // silently swapping the app out from under the user mid-session.
      registerType: 'prompt',
      // We register manually via useRegisterSW (src/pwa/PwaUpdatePrompt.tsx)
      // so we can drive our own update-prompt UI instead of the plugin's.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        // Workbox's default is js/css/html only, which would leave the sample
        // Click-Kits' WAVs (src/audio/samples/, imported via Vite so they get
        // content-hashed filenames) out of the precache -- fine online, but
        // silently falling back to the synth offline, which is exactly the
        // kind of failure that's hard to notice. Listing wav here keeps the
        // app fully offline-capable, and a re-exported sample ships through
        // the normal update prompt.
        globPatterns: ['**/*.{js,css,html,wav,woff2}'],
        // The app name's font (index.css) is only ever used beside the desktop
        // card, so phones shouldn't download it with the precache. It's cached
        // the first time a desktop page uses it instead; the hashed filename
        // makes cache-first safe.
        globIgnores: ['**/bree-serif-wordmark-*.woff2'],
        runtimeCaching: [
          {
            urlPattern: /\/bree-serif-wordmark-[^/]*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'wordmark-font', expiration: { maxEntries: 2 } },
          },
        ],
      },
      // Deliberately NOT setting workbox.clientsClaim here. It seemed like
      // the fix for getting the "controlling" handoff to fire (see
      // PwaUpdatePrompt.tsx), but testing showed it let a new build claim
      // and reload the page with zero user action -- silently swapping the
      // app out from under whoever has it open, which is exactly what
      // registerType: 'prompt' exists to prevent per CLAUDE.md. The Reload
      // button drives the update explicitly instead; see that component.
      manifest: {
        name: 'EasyTiger Metronome',
        short_name: 'EasyTiger',
        description: 'A metronome for music teachers and their students.',
        theme_color: '#a29dfe',
        background_color: '#f2f2fe',
        display: 'standalone',
        // A stable identity: changing start_url later won't make browsers
        // treat it as a different app from the one already installed.
        id: '/',
        scope: '/',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
  ],
  build: {
    // The app's browser floor is iOS/Safari 16.4 (see CLAUDE.md "Browser
    // floor"). This is exactly Vite's current `baseline-widely-available`
    // default, pinned so a Vite upgrade can't silently raise it: that named
    // default moves forward with each Vite release. It also sets the CSS
    // target -- Lightningcss rewrites CSS newer than this, and anything older
    // than it is left as written.
    target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
  },
  define: {
    // A cached service-worker build can quietly persist an old version --
    // this lets a bug report be tied to the exact deployed commit rather
    // than assuming everyone's on the latest. VERCEL_GIT_COMMIT_SHA is only
    // set during Vercel's build step; local dev/builds fall back to 'local'.
    __BUILD_SHA__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7)),
    // When it was built, for Settings > Check for Update's "Version" line: a
    // date means something to a teacher, a commit hash doesn't.
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
})
