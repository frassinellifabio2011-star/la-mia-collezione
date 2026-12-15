import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // percorsi relativi: l'app funziona sia in locale sia su GitHub Pages
  base: './',
  build: {
    rolldownOptions: {
      output: {
        // le librerie cambiano di rado: in un file a parte, così un aggiornamento dell'app non le riscarica
        codeSplitting: { groups: [{ name: 'librerie', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|dexie|dexie-react-hooks)[\\/]/ }] },
      },
    },
  },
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
        background_color: '#efefec',
        theme_color: '#efefec',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // tieni premuta l'icona dell'app: si apre direttamente la funzione
        shortcuts: [
          { name: 'Inserimento rapido', short_name: 'Rapido', url: './#/rapido', icons: [{ src: 'shortcuts/rapido.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Riconosci una carta', short_name: 'Foto carta', url: './#/riconosci', icons: [{ src: 'shortcuts/riconosci.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Scansiona un Blu-ray', short_name: 'Blu-ray', url: './#/bluray?scan=1', icons: [{ src: 'shortcuts/bluray.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Modalità fiera', short_name: 'Fiera', url: './#/fiera', icons: [{ src: 'shortcuts/fiera.png', sizes: '96x96', type: 'image/png' }] },
        ],
      },
      workbox: {
        // notifiche ad app chiusa
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,webmanifest,woff2}'],
        // dei font teniamo offline solo l'alfabeto latino (le altre lingue non servono)
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2'],
        runtimeCaching: [
          {
            // lettore del testo delle carte (tesseract): resta disponibile anche senza rete, es. in fiera
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'tessdata.projectnaptha.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'lettore-testo',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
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
