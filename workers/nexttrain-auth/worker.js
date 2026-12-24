/**
 * Same-origin Firebase Auth helper for nexttrain.co.za.
 *
 * iPhone Google sign-in uses a full-page redirect. Safari will not let
 * nexttrain.co.za read the sign-in result from auth.nexttrain.co.za, so
 * getRedirectResult comes back empty and the operator sheet says the
 * sign-in did not finish. This worker serves /__/auth/* and
 * /__/firebase/init.json on the app host and forwards them to Firebase
 * Hosting. The browser stays on nexttrain.co.za.
 */

const UPSTREAM = 'https://metrorail-next-train.firebaseapp.com';
const UPSTREAM_HOSTS = [
    'metrorail-next-train.firebaseapp.com',
    'metrorail-next-train.web.app',
    'auth.nexttrain.co.za',
];

export function isAuthHelperPath(pathname) {
    return pathname === '/__/firebase/init.json' || pathname.startsWith('/__/auth/');
}

export function rewriteAuthLocation(location, origin) {
    if (!location) return location;
    let next = String(location);
    for (const host of UPSTREAM_HOSTS) {
        next = next.replaceAll(`https://${host}`, origin);
        next = next.replaceAll(`http://${host}`, origin);
    }
    return next;
}

export function rewriteAuthCookie(cookie) {
    return String(cookie || '').replace(/;\s*Domain=[^;]*/ig, '');
}

export function rewriteInitConfig(config, hostname) {
    const next = { ...(config || {}) };
    if (hostname) next.authDomain = hostname;
    return next;
}

function helperHeaders(source) {
    const headers = new Headers(source);
    headers.set('Cache-Control', 'private, no-store');
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
    return headers;
}

export async function proxyAuthHelper(request, fetchImpl = fetch) {
    const url = new URL(request.url);
    if (!isAuthHelperPath(url.pathname)) {
        return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405, headers: { 'Cache-Control': 'no-store' } });
    }

    const upstream = new URL(url.pathname + url.search, UPSTREAM);
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ray');
    headers.delete('x-forwarded-for');
    headers.delete('x-real-ip');

    const upstreamResponse = await fetchImpl(upstream, {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer(),
        redirect: 'manual',
    });

    const out = helperHeaders(upstreamResponse.headers);
    const location = out.get('Location');
    if (location) out.set('Location', rewriteAuthLocation(location, url.origin));

    const cookies = typeof out.getSetCookie === 'function' ? out.getSetCookie() : [];
    if (cookies.length) {
        out.delete('Set-Cookie');
        for (const cookie of cookies) out.append('Set-Cookie', rewriteAuthCookie(cookie));
    }

    if (url.pathname === '/__/firebase/init.json' && request.method !== 'HEAD' && upstreamResponse.ok) {
        const config = rewriteInitConfig(await upstreamResponse.json(), url.hostname);
        out.set('Content-Type', 'application/json; charset=utf-8');
        return new Response(JSON.stringify(config), { status: 200, headers: out });
    }

    return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: out,
    });
}

export default {
    fetch(request) {
        return proxyAuthHelper(request);
    },
};
