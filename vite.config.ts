import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import {execFileSync} from 'node:child_process';
import path from 'path';
import {defineConfig} from 'vite';
import {build as bundle} from 'esbuild';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  const rawBase =
    process.env.VITE_BASE_PATH || (command === 'build' ? '/' : '/');
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  const release = (() => { try { return execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); } catch { return 'dev'; } })();
  const buildId = `${release.slice(0, 8)}-${Date.now().toString(36)}`;
  return {
    base,
    define: {
      __CHESTCO_BUILD__: JSON.stringify(release),
      __CHESTCO_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      {
        name: 'chestco-case-catalog',
        enforce: 'pre',
        apply: 'build',
        async load(id) {
          if (!id.endsWith('/src/data/caseCatalog.ts')) return;
          // Use the same source and asset base as the full dossier module.
          // During development the TS module runs normally, including HMR.
          const result = await bundle({
            entryPoints: [id], bundle: true, write: false, platform: 'node', format: 'esm',
            define: {
              'import.meta.env.BASE_URL': JSON.stringify(base),
              'import.meta.env.VITE_API_BASE_URL': '""',
              'import.meta.env.VITE_AUDIO_BASE_URL': '""',
            },
          });
          const {catalog}: typeof import('./src/data/caseCatalog') = await import('data:text/javascript;base64,' +
            Buffer.from(result.outputFiles[0].contents).toString('base64'));
          if (!catalog.cases.length || new Set(catalog.cases.map(c => c.id)).size !== catalog.cases.length)
            throw Error('Invalid archive index');
          return 'export const catalog = ' + JSON.stringify(catalog) + ';';
        },
        generateBundle(_options, files) {
          for (const chunk of Object.values(files)) {
            if (chunk.type !== 'chunk' || !chunk.isEntry) continue;
            if (Object.keys(chunk.modules).some(id => /\/data\/(additionalCaseFiles|caseFiles)\.ts$/.test(id)))
              throw Error('Full case records must stay out of the startup bundle');
          }
        },
      },
      { name: 'chestco-release', apply: 'build', generateBundle() {
        this.emitFile({type:'asset',fileName:'app-release.json',source:JSON.stringify({version:release,buildId,iconRevision:'5',label:'ChestCo. After Dark application update'})});
      } },
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'apple-touch-icon-v4.png',
          'pwa-192x192-v4.png',
          'pwa-512x512-v4.png',
          'pwa-maskable-512x512-v4.png',
          'sw-push-click.js',
          'assets/aistudio/927085F8-C40B-473C-93A2-3A8828E09501_b20f1b65.png',
        ],
        manifest: {
          id: base,
          name: 'ChestCo. After Dark',
          short_name: 'ChestCo. Dark',
          description:
            'Where History Meets the Unknown. Chester County, PA paranormal and historical research archive.',
          theme_color: '#08090B',
          background_color: '#08090B',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}pwa-192x192-v4.png?rev=5`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-512x512-v4.png?rev=5`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-maskable-512x512-v4.png?rev=5`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['sw-push-click.js'],
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,svg,woff,woff2,webmanifest}'],
          globIgnores: ['audio/**','**/manifest.webmanifest','**/feed-lab.html','**/app-release.json'],
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/\/(?:cases|municipalities|timeline|podcast|statistics|sources|discoveries|discover|support|roadmap|status|privacy|editorial|achievements|trust)(?:\/|\?|$)/, /\/(?:feed-lab|paranormal-watch-lab|spirit-box-evp)\.html(?:\?|$)/, /^\/api\//, /\/(?:manifest\.webmanifest|app-release\.json)(?:\?|$)/, /\/audio\//, /\/thumbs\//, /\/src\/assets\/images\//],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          runtimeCaching: [
            // Fresh release metadata and manifest: never return an earlier precache entry.
            { urlPattern: /\/(?:manifest\.webmanifest|app-release\.json)(?:\?|$)/, handler: 'NetworkOnly' },
            // Emergency control pages prioritize fresh HTML; cached offline HTML
            // still starts with a covered player until shared status is confirmed.
            { urlPattern: /\/feed-lab\.html(?:\?|$)/, handler: 'NetworkFirst',
              options: { cacheName:'live-camera-page-v2', expiration:{maxEntries:4,maxAgeSeconds:86400}, cacheableResponse:{statuses:[200]} } },
            {
              urlPattern: /\/thumbs\/.*\.(?:jpg|jpeg|png|webp)$/i,
              // Display cached thumbnails immediately, then refresh changed art in the background.
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'case-thumbs-cache-v2',
                expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/src\/assets\/images\/.*\.(?:jpg|jpeg|png|webp)$/i,
              // Keep offline dossier images while revalidating them on subsequent visits.
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'case-artwork-cache-v2',
                expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/assets\/aistudio\/.*\.(?:png|jpg|jpeg|webp)$/i,
              // Serve offline branding immediately while revalidating updated artwork.
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'brand-assets-cache-v2',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/audio\/manifest\.json(?:\?|$)/i,
              // Keep audio manifest available offline while refreshing when online.
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'audio-manifest-cache-v1',
                expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 14 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: /\/audio\/.*\.mp3(?:\?|$)/i,
              // Serve explicitly downloaded case narration MP3s directly offline.
              handler: 'CacheFirst',
              options: {
                cacheName: 'chestco-offline-cases-v1',
                rangeRequests: true,
                expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so base-resolved URLs like
      // "/Chestco-After-Dark/src/assets/images/..." resolve in production builds.
      // Also emits 404.html and .nojekyll for GitHub Pages SPA hosting.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const indexFile = path.resolve(distDir, 'index.html');
          const notFoundFile = path.resolve(distDir, '404.html');
          if (fs.existsSync(indexFile)) {
            fs.copyFileSync(indexFile, notFoundFile);
          }
          const noJekyllFile = path.resolve(distDir, '.nojekyll');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(noJekyllFile, '');
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/node_modules/leaflet/')) {
              return 'vendor-map';
            }
            if (id.includes('/node_modules/@firebase/firestore/')) {
              return 'vendor-firestore';
            }
            if (id.includes('/node_modules/firebase/') || id.includes('/node_modules/@firebase/')) {
              return 'vendor-firebase';
            }
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'leaflet'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
