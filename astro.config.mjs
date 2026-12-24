import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import AstroPWA from '@vite-pwa/astro';

// GitHub project Pages: /next-train-astro/
// Local + custom domain: /
const isGitHubPages = process.env.GITHUB_ACTIONS === 'true';
const rawBase = (process.env.PUBLIC_BASE_PATH || (isGitHubPages ? '/next-train-astro' : '/') || '/').trim();
/** Always trailing-slash except root stays `/` — prevents `next-train-astromanifest` joins */
const baseWithSlash = rawBase === '/' || rawBase === ''
  ? '/'
  : `/${rawBase.replace(/^\/+|\/+$/g, '')}/`;
const site = process.env.PUBLIC_SITE_URL
  || (isGitHubPages ? 'https://enock-elk.github.io' : 'https://nexttrain.co.za');

// https://astro.build/config
export default defineConfig({
  site,
  base: baseWithSlash,
  // Keep trailing slash on `base` itself; page URLs can still omit slash
  trailingSlash: 'ignore',
  build: {
    // 'file' emits dist/guide.html; the default 'directory' emits dist/guide/index.html.
    // metrorail-app serves /guide.html, /map.html and /status.html, and those exact
    // URLs are what Google has indexed (guide.html is priority 0.9 in the live
    // sitemap). Matching them means the cutover needs no redirects and risks no
    // ranking transfer. Switch to 'directory' only as a deliberate, separate change.
    format: 'file',
  },
  integrations: [
    tailwind(),
    AstroPWA({
      // prompt + skipWaiting:false: new SW stays waiting so the open session
      // keeps its hashed assets. Idle / next launch activates it (app-update.js).
      registerType: 'prompt',
      injectRegister: 'auto',
      // Align SW + manifest inject with Astro base (must include trailing slash)
      base: baseWithSlash,
      scope: baseWithSlash,
      // Dev server must not register a SW — it intercepts /@vite and /@fs module
      // URLs and leaves the app stuck on "Loading Route..." (ERR_NAME_NOT_RESOLVED).
      devOptions: {
        enabled: false,
      },
      workbox: {
        // FCM background handler (compat) — keeps push working with the PWA SW.
        importScripts: [`${baseWithSlash}firebase-messaging-sw-bridge.js`],
        // Drop prior Workbox precaches when the revision set changes (Astro SW).
        // Legacy SPA buckets (`metrorail-next-train-*`) are purged client-side in
        // cleanupLegacySpaShell() on first Astro boot.
        cleanupOutdatedCaches: true,
        skipWaiting: false,
        clientsClaim: true,
        // map.html?embed=1&v=… must still hit the precached /map.html shell.
        ignoreURLParametersMatching: [/^v$/, /^embed$/, /^r$/, /^t$/, /^region$/, /^utm_/, /^fbclid$/],
        // Shell only. Including png/svg pulled every network map and icon into the
        // precache — a 5.2 MB atomic install on first visit, which is punishing on
        // the 3G connections most of these commuters use, and one 404 fails the
        // whole install. metrorail-app's worker excludes heavy images for exactly
        // this reason; the runtime rule below caches them on first view instead.
        // No `json`: the plugin adds the manifest itself, and app-version.json is
        // the update probe — precaching it would pin the app to a stale version.
        globPatterns: ['**/*.{js,css,html,ico,webmanifest}'],
        // Private ops/marketing docs are noindex and never needed offline; keeping
        // them out shrinks the atomic install that every 3G user pays for up front.
        // admin.js: lazy unlock only. routes/**: SEO landings are crawlable but
        // must not inflate the atomic offline install for every commuter.
        globIgnores: [
          '**/node_modules/**',
          'marketing.html',
          'status.html',
          '**/admin.js',
          '**/html2canvas.min.js',
          'routes/**',
          'regions/**',
          'corridors/**',
          'stations/**',
        ],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
          // /_astro and /__/auth. The auth helper must stay a network page,
          // or an iPhone Google return paints the home board instead.
          /^\/_/,
          /\/og\//,
          /help\.html/,
          /privacy\.html/,
          /terms\.html/,
          /account-delete\.html/,
          /auth-action\.html/,
          /offline\.html/,
          /\/routes(\.html|\/)/,
          /\/corridors\//,
          /\/regions\//,
          /\/stations(\.html|\/)/,
          /guide\.html/,
          /\/map(?:\.html)?(?:$|[/?#])/,
          /map\.html/,
          /status\.html/,
          /marketing\.html/,
          /sitemap\.xml(?:$|[?#])/,
          /robots\.txt(?:$|[?#])/,
        ],
        // @vite-pwa/astro strips `.html` from page entries, but build.format is
        // 'file' so the emitted files — and every internal link and canonical URL —
        // keep the extension. Left alone, the precache caches `/guide` (never
        // requested) while `/guide.html` falls through to the offline page.
        manifestTransforms: [
          (entries) => {
            const seen = new Set();
            const manifest = [];
            for (const entry of entries) {
              const isRoot = entry.url === '' || entry.url === '/' || entry.url === baseWithSlash;
              const hasExt = /\.[a-z0-9]+$/i.test(entry.url);
              const url = isRoot || hasExt ? entry.url : `${entry.url}.html`;
              if (seen.has(url)) continue;
              seen.add(url);
              manifest.push({ ...entry, url });
            }
            return { manifest, warnings: [] };
          },
        ],
        // Precached shell is served by navigateFallback (index.html). Do not
        // intercept navigations with StaleWhileRevalidate — that waits on the
        // network when the empty `pages` runtime cache misses, which locks
        // iOS home-screen users on captive wifi. help.html stays the dedicated
        // stuck-boot page (linked from the overlay), not the app-shell fallback.
        runtimeCaching: [
          {
            // Worker owns /og/share and /og/l/* (OG HTML for crawlers, 302 for humans).
            // Never cache the stub in the PWA or Facebook IAB gets a dead hop.
            urlPattern: ({ url }) => url.pathname === '/og/share'
                || url.pathname.endsWith('/og/share')
                || /^\/og\/l(?:ive)?(?:\/|$)/i.test(url.pathname)
                || /^\/og\/[ac](?:\/|$)/i.test(url.pathname),
            handler: 'NetworkOnly',
          },
          {
            // Content-hashed Astro chunks — safe to keep for a year (NUKE drops them).
            urlPattern: ({ url }) => url.pathname.includes('/_astro/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'astro-hashed',
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
              plugins: [{
                cacheWillUpdate: async ({ response }) => {
                  if (!response || response.status !== 200) return null;
                  const ct = response.headers.get('content-type') || '';
                  if (ct.includes('text/html')) return null;
                  return response;
                },
              }],
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.endsWith('/app-version.json'),
            handler: 'NetworkOnly',
          },
          {
            // Timetable image library. Kept out of the first install, then reused.
            urlPattern: ({ url }) => url.pathname.endsWith('/js/html2canvas.min.js'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'timetable-image-lib',
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // The timetable dump must answer from Cache Storage even when the
            // radio hangs. Its own cache so other JSON cannot LRU-evict it.
            // Not precached (too large for the atomic install).
            urlPattern: ({ url }) => /\/data\/full-database\.json$/i.test(url.pathname)
              || /\/full-database\.json$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'schedule-dump',
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
              plugins: [{
                cacheWillUpdate: async ({ response }) => {
                  if (!response || response.status !== 200) return null;
                  const ct = response.headers.get('content-type') || '';
                  if (ct.includes('text/html')) return null;
                  return response;
                },
              }],
            },
          },
          {
            // Other same-origin JSON (not the timetable dump). Separate bucket
            // so a handful of small files cannot evict full-database.json.
            urlPattern: ({ url }) =>
              url.pathname.includes('/data/') && url.pathname.endsWith('.json'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'data-json',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] },
              plugins: [{
                cacheWillUpdate: async ({ response }) => {
                  if (!response || response.status !== 200) return null;
                  const ct = response.headers.get('content-type') || '';
                  if (ct.includes('text/html')) return null;
                  return response;
                },
              }],
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
              // Captive portals return HTTP 200 HTML for any URL — never cache that
              // over a real image/map asset (SPA service-worker.js PHASE 4A).
              plugins: [{
                cacheWillUpdate: async ({ response }) => {
                  if (!response || response.status !== 200) return null;
                  const ct = response.headers.get('content-type') || '';
                  if (ct.includes('text/html')) return null;
                  return response;
                },
              }],
            },
          },
          {
            // cleverwebserver must never be cached or ad impressions get swallowed
            // and stop being billable. This rule must stay ahead of the script
            // catch-all: Workbox uses the first match, and a cached ad script
            // would keep running after the vendor replaced it.
            urlPattern: /^https:\/\/(.*?firebaseio\.com|.*?workers\.dev|.*?clarity\.ms|.*?cleverwebserver\.com)\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ request }) =>
              request.destination === 'script' || request.destination === 'style',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'static-runtime',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
              plugins: [{
                cacheWillUpdate: async ({ response }) => {
                  if (!response || response.status !== 200) return null;
                  const ct = response.headers.get('content-type') || '';
                  if (ct.includes('text/html')) return null;
                  return response;
                },
              }],
            },
          }
        ]
      },
      // The live SPA ships /manifest.json. Keeping the filename means any cached
      // <link rel="manifest"> or bookmark keeps resolving after the cutover.
      manifestFilename: 'manifest.json',
      manifest: {
        // Identity fields below are byte-for-byte the live SPA's. An installed PWA
        // is keyed on `id`, so any drift here registers a *second* app on the home
        // screen instead of upgrading the one already installed.
        name: 'Metrorail Next Train',
        short_name: 'Next Train',
        description: 'Live Metrorail schedules, trip planning and route maps for South Africa.',
        // No theme_color. Installed Chrome paints the Android system
        // navigation bar from this one manifest colour and does not follow
        // later page updates, so #1d4ed8 left that bar blue under every pack.
        // Layout sets <meta name="theme-color"> to the current bottom bar on
        // an installed Android app, and to the header colour in a browser tab.
        // Splash-screen colour. Must stay '#1d4ed8' to match the live SPA —
        // a white splash is the most visible sign of the rewrite on cold launch.
        background_color: '#1d4ed8',
        display: 'standalone',
        scope: baseWithSlash,
        // SPA used "./" relative to a root manifest, which resolves to the origin
        // root — same value baseWithSlash produces here.
        id: baseWithSlash,
        start_url: baseWithSlash,
        // Mirrors metrorail-app/manifest.json exactly. The 512 slot points at
        // loading-logo.png (not icon-512.png) because that is the image already
        // installed on users' home screens, and no `maskable` entry is declared —
        // declaring one lets Android re-crop the icon with adaptive-icon treatment,
        // visibly changing it for every existing install.
        icons: [
          {
            src: `${baseWithSlash}icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: `${baseWithSlash}icons/loading-logo.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ],
        // Store listing / PWABuilder Recommended — narrow (phone) + wide (desktop).
        screenshots: [
          {
            src: `${baseWithSlash}screenshots/narrow-live-board.png`,
            sizes: '1080x1920',
            type: 'image/png',
            form_factor: 'narrow',
            label: 'Pick your route on the live board',
          },
          {
            src: `${baseWithSlash}screenshots/wide-trip-planner.png`,
            sizes: '1920x1080',
            type: 'image/png',
            form_factor: 'wide',
            label: 'Plan multi-transfer trips',
          },
        ],
        categories: ['travel', 'navigation', 'utilities'],
        dir: 'ltr',
        // Play TWA exists (za.co.nexttrain.app). Keep prefer false so Chrome
        // still offers Add to Home Screen; related_applications lets
        // getInstalledRelatedApps() count Play installs as TWA.
        prefer_related_applications: false,
        related_applications: [
          {
            platform: 'play',
            url: 'https://play.google.com/store/apps/details?id=za.co.nexttrain.app',
            id: 'za.co.nexttrain.app',
          },
        ],
        display_override: ['standalone', 'browser'],
        // Re-open shared trips / shortcuts in the existing installed window.
        launch_handler: {
          client_mode: 'focus-existing',
        },
        // OS share sheet → planner boot (GET params: title, text, url).
        share_target: {
          action: baseWithSlash,
          method: 'GET',
          enctype: 'application/x-www-form-urlencoded',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
        // Long-press shortcuts already present on installed SPA home screens.
        // handleShortcutActions() reads ?action= on boot.
        shortcuts: [
          {
            name: 'Next train',
            short_name: 'Home',
            description: 'Open the timetable',
            url: `${baseWithSlash}?action=home`,
            icons: [{ src: `${baseWithSlash}icons/shortcut-home.png`, sizes: '96x96', type: 'image/png' }]
          },
          {
            name: 'Trip Planner',
            short_name: 'Plan Trip',
            description: 'Plan a direct or transfer trip',
            url: `${baseWithSlash}?action=planner`,
            icons: [{ src: `${baseWithSlash}icons/shortcut-plan.png`, sizes: '96x96', type: 'image/png' }]
          },
          {
            name: 'Community',
            short_name: 'Community',
            description: 'Open route chat',
            url: `${baseWithSlash}?action=community`,
            icons: [{ src: `${baseWithSlash}icons/shortcut-community.png`, sizes: '96x96', type: 'image/png' }]
          }
        ]
      }
    })
  ],
  
  vite: {
    // Do NOT set `vite.base` — Astro already derives it from `base`. Setting it
    // double-prefixes dev module URLs into `//@vite/client`, which the browser
    // parses as a protocol-relative URL (host `vite`) => ERR_NAME_NOT_RESOLVED.
    build: {
      minify: 'terser',
      terserOptions: {
        compress: {
          // Strips console.* from bundled modules. About black box and the
          // schedule waterfall must use window.ntTrace (BlackBoxCapture.astro).
          drop_console: true,
          drop_debugger: true,
        },
        mangle: {
          toplevel: true, 
        },
        format: {
          comments: false,
        }
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) return 'firebase-vendor';
              if (id.includes('leaflet')) return 'leaflet-vendor';
              return 'vendor';
            }
          }
        }
      }
    }
  }
});
