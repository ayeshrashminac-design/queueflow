import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'prompt',
    manifest: {
      name: 'QueueFlow', short_name: 'QueueFlow', description: 'Join and manage service queues.',
      theme_color: '#102346', background_color: '#f3f6fb', display: 'standalone', start_url: '/',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{html,js,css,woff2,svg,png}'],
      globIgnores: ['**/demo.worker-*', '**/demo-*'],
      navigateFallback: '/index.html',
      navigateFallbackDenylist: [/^\/offline\.html$/],
      cleanupOutdatedCaches: true,
    },
  })],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@electric-sql/pglite', '@electric-sql/pglite/worker'] },
})
