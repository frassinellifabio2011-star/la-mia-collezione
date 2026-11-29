import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // percorsi relativi: l'app funziona sia in locale sia su GitHub Pages
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'La Mia Collezione',
        short_name: 'La Mia Collezione',
        description: 'La mia collezione di carte e Blu-ray',
        lang: 'it',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0b111c',
        theme_color: '#0b111c',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // dei font teniamo offline solo l'alfabeto latino (le altre lingue non servono)
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2'],
        runtimeCaching: [
          {
            // immagini delle carte: una volta scaricate restano disponibili offline
            urlPattern: ({ url }) =>
              url.hostname === 'assets.tcgdex.net' || url.hostname.endsWith('scryfall.io') || url.hostname === 'svgs.scryfall.io',
            handler: 'CacheFirst',
            options: {
              cacheName: 'immagini-carte',
              // purgeOnQuotaError: se la memoria finisce, svuota questa cache invece di bloccare l'app
              expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true },
              // solo risposte CORS "vere": quelle opache occupano ~7 MB l'una nel conteggio di Chrome
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
})
