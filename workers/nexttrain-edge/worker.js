/**
 * nexttrain-edge — Cache-Control for hashed Astro assets + icons, and
 * no-store for the update probes.
 *
 * GitHub Pages sends max-age=600 (the PSI "efficient cache lifetimes" hit).
 * Routes are /app-version.json, /sw.js, /images/schedules/*,
 * /tracks/rail-tracks-*.geojson (the baked rail lines), and /js/admin.js.
 * The same rail and admin rules also run on lab.nexttrain.co.za.
 * /_astro/* and /icons/* are not routed here. HTML is not routed here.
 *
 * A rail file is served only to a same-origin fetch from the map. Opening
 * the address, or downloading it with curl, gets nothing. The lines still
 * have to reach the phone that paints the map. admin.js uses the same rule.
 */
import { isSheetImage, recordProbe, recordSheetView } from '../abuse-log.js';

const RAIL_TRACK = /^\/tracks\/rail-tracks-(?:GP|WC|KZN|EC)\.geojson$/;
const ADMIN_SCRIPT = /^\/js\/admin\.js$/;

/** True only for the map's own fetch. A tab open and a bare download are refused. */
export function railTrackFetchAllowed(request) {
  const site = String(request.headers.get('sec-fetch-site') || '').toLowerCase();
  const mode = String(request.headers.get('sec-fetch-mode') || '').toLowerCase();
  const dest = String(request.headers.get('sec-fetch-dest') || '').toLowerCase();
  if (mode === 'navigate' || dest === 'document' || dest === 'iframe') return false;
  return site === 'same-origin';
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (RAIL_TRACK.test(url.pathname) || ADMIN_SCRIPT.test(url.pathname)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      }
      if (!railTrackFetchAllowed(request)) {
        try { ctx?.waitUntil?.(recordProbe(env, request, ADMIN_SCRIPT.test(url.pathname) ? 'admin' : 'tracks').catch(() => {})); } catch { /* still refuse */ }
        return new Response('', {
          status: 404,
          headers: {
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex',
          },
        });
      }
      const res = await fetch(request, {
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'private, max-age=86400');
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      headers.delete('Content-Disposition');
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return fetch(request);
    }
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
