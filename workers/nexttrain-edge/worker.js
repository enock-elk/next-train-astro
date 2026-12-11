/**
 * nexttrain-edge — Cache-Control for hashed Astro assets + icons, and
 * no-store for the update probes.
 *
 * GitHub Pages sends max-age=600 (the PSI "efficient cache lifetimes" hit).
 * Routes are /app-version.json, /sw.js, and /images/schedules/* (printed
 * timetable pictures, counted after the same file is returned).
 * /_astro/* and /icons/* are not routed here. HTML is not routed here.
 */
import { isSheetImage, recordSheetView } from '../abuse-log.js';

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return fetch(request);
    }

    const url = new URL(request.url);
    if (url.pathname.startsWith('/images/schedules/')) {
      const res = await fetch(request);
      if (request.method === 'GET' && isSheetImage(url.pathname) && ctx?.waitUntil) {
        ctx.waitUntil(recordSheetView(env, request, url.pathname).catch(() => {}));
      }
      return res;
    }
    const hashed = url.pathname.startsWith('/_astro/');
    const icon = url.pathname.startsWith('/icons/');
    const versionProbe = url.pathname === '/app-version.json' || url.pathname === '/sw.js';
    if (!hashed && !icon && !versionProbe) return fetch(request);

    if (versionProbe) {
      const res = await fetch(request, {
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      headers.set('Pragma', 'no-cache');
      headers.delete('Expires');
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }

    const res = await fetch(request, {
      cf: {
        cacheEverything: true,
        cacheTtl: hashed ? 31536000 : 2592000,
      },
    });

    const headers = new Headers(res.headers);
    headers.set(
      'Cache-Control',
      hashed
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=2592000'
    );
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  },
};
