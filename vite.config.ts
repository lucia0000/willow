import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/** Only its own files may load. Outside it may only reach Open-Meteo, for the weather, and Firebase, when sync is on. */
const contentPolicy = (): Plugin => ({
  name: 'willow-content-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
})

export default defineConfig({
  base: '/willow/',
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  // Fonts stay separate files: the content policy blocks fonts embedded as data.
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    contentPolicy(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'icon.svg'],
      manifest: {
        name: 'Willow',
        short_name: 'Willow',
        description: 'A private life organizer.',
        lang: 'en',
        display: 'standalone',

        start_url: '/willow/',
        scope: '/willow/',
        id: '/willow/',
        background_color: '#DCE5D8',
        theme_color: '#DCE5D8',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg}'], navigateFallbackDenylist: [/\/garden\//], cleanupOutdatedCaches: true },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
