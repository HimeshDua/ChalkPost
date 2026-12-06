import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { offlinePrecache } from './pwa-precache.mjs'

export default defineConfig({
  resolve: { tsconfigPaths: true }, plugins: [tailwind(), offlinePrecache()],
  build: { manifest: true },
})
