/**
 * Share / cold-start URL helpers.
 * Short modern query params + full legacy `action=` compatibility.
 *
 * Modern planner:  ?plan=FROM~TO&t=6:10&d=sa&r=GP
 * Legacy planner:  ?action=planner&from=…&to=…&time=…&day=…&region=…
 *
 * Modern route:    ?rt=pta-pien&v=g&dir=A&d=sa
 * Legacy route:    ?action=route&route=pta-pien&view=grid&dir=A&day=saturday
 */

function encodeDay(day) {
    const d = String(day || '').toLowerCase();
    if (d === 'saturday' || d === 'weekend' || d === 'sa') return 'sa';
    if (d === 'sunday' || d === 'su') return 'su';
    if (d === 'public_holiday' || d === 'ph' || d === 'holiday') return 'ph';
    if (d === 'scaled' || d === 'sc') return 'sc';
    if (d === 'temporary' || d === 'tm') return 'tm';
    return 'wd';
}

function decodeDay(raw) {
    const d = String(raw || '').toLowerCase();
    if (d === 'sa' || d === 'saturday' || d === 'weekend') return 'saturday';
    if (d === 'su' || d === 'sunday') return 'sunday';
    if (d === 'sc' || d === 'scaled') return 'scaled';
    if (d === 'tm' || d === 'temporary') return 'temporary';
    if (d === 'ph' || d === 'public_holiday' || d === 'holiday') return 'public_holiday';
    if (d === 'wd' || d === 'weekday' || d === 'weekdays') return 'weekday';
    return 'weekday';
}

function encodeView(view) {
    const v = String(view || '').toLowerCase();
    if (v === 'g' || v === 'grid') return 'g';
    if (v === 'f' || v === 'fare' || v === 'fares') return 'f';
    return '';
}

function decodeView(raw) {
    const v = String(raw || '').toLowerCase();
    if (v === 'g' || v === 'grid') return 'grid';
    if (v === 'f' || v === 'fare' || v === 'fares') return 'fares';
    return v;
}

/** Compact time for shares (drop trailing :00 seconds). */
export function compactTime(time) {
    const t = String(time || '').trim();
    if (!t) return '';
    const m = t.match(/^(\d{1,2}:\d{2})(?::\d{2})?$/);
    return m ? m[1] : t;
}

/**
 * Public share links use /og/share so WhatsApp/Facebook scrape Worker OG HTML
 * (not the SPA homepage). Humans hitting /og/share are meta-refreshed into /?…
 * `pathname` is accepted for call-site compatibility but ignored.
 */
export function buildPlannerShareUrl({ from, to, time, day, region, origin, pathname: _pathname } = {}) {
    const baseOrigin = origin || (typeof location !== 'undefined' ? location.origin : 'https://nexttrain.co.za');
    const params = new URLSearchParams();
    params.set('plan', `${from || ''}~${to || ''}`);
    const t = compactTime(time);
    if (t) params.set('t', t);
    if (day) params.set('d', encodeDay(day));
    if (region) params.set('r', region);
    return `${baseOrigin}/og/share?${params.toString()}`;
}

export function parseLiveSharePath(pathname) {
    // Optional app base (`/next-train-astro/og/l/...` on the GitHub preview).
    const m = String(pathname || '').match(/\/og\/(?:l|live)\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/i);
    if (!m) return null;
    let trainId = '';
    let routeId = '';
    let dest = '';
    try { trainId = decodeURIComponent(m[1] || '').trim(); } catch { trainId = String(m[1] || '').trim(); }
    if (!trainId || /\./.test(trainId)) return null;
    try { routeId = m[2] ? decodeURIComponent(m[2]).trim() : ''; } catch { routeId = String(m[2] || '').trim(); }
    try { dest = m[3] ? decodeURIComponent(m[3]).trim() : ''; } catch { dest = String(m[3] || '').trim(); }
    dest = dest.replace(/\s+STATION$/i, '').trim();
    return { kind: 'live', trainId, routeId, dest, region: null };
}

export function liveShareSearchFromUrl(url) {
    const pathLive = parseLiveSharePath(url?.pathname);
    if (!pathLive) return url?.search || '';
    const params = new URLSearchParams();
    params.set('live', pathLive.trainId);
    if (pathLive.routeId) params.set('rt', pathLive.routeId);
    if (pathLive.dest) params.set('to', pathLive.dest);
    return `?${params.toString()}`;
}

export function buildLiveTrainShareUrl({ trainId, routeId, destination, origin } = {}) {
    const baseOrigin = origin || (typeof location !== 'undefined' ? location.origin : 'https://nexttrain.co.za');
    const id = encodeURIComponent(String(trainId || '').trim());
    const prefix = liveShareBasePrefix();
    if (!id) return `${baseOrigin}${prefix}/og/share`;
    const rt = encodeURIComponent(String(routeId || '').trim());
    const dest = encodeURIComponent(String(destination || '').replace(/\s+STATION$/i, '').trim());
    let path = `/og/l/${id}`;
    if (rt) path += `/${rt}`;
    if (dest) path += `/${dest}`;
    return `${baseOrigin}${prefix}${path}`;
}

/** GitHub Pages preview lives under `/next-train-astro`. Production base is `/`. */
function liveShareBasePrefix() {
    try {
        const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
        const raw = String(base || '/').trim();
        if (!raw || raw === '/') return '';
        return `/${raw.replace(/^\/+|\/+$/g, '')}`;
    } catch {
        return '';
    }
}

export function parseLiveTrainDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'live' && search.trainId) return search;
    }
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    const trainId = String(params.get('live') || '').trim();
    if (!trainId) return null;
    const regionRaw = (params.get('r') || params.get('region') || '').toUpperCase();
    return {
        kind: 'live',
        trainId,
        routeId: params.get('rt') || params.get('route') || '',
        dest: normalizeStationQuery(params.get('to') || ''),
        region: ['GP', 'WC', 'KZN', 'EC'].includes(regionRaw) ? regionRaw : null,
    };
}

export function buildRouteShareUrl({ routeId, view = 'grid', dir = 'A', day = 'weekday', origin, pathname: _pathname } = {}) {
    const baseOrigin = origin || (typeof location !== 'undefined' ? location.origin : 'https://nexttrain.co.za');
    const params = new URLSearchParams();
    params.set('rt', routeId);
    const v = encodeView(view);
    if (v) params.set('v', v);
    if (dir === 'B') params.set('dir', 'B');
    if (day) params.set('d', encodeDay(day));
    return `${baseOrigin}/og/share?${params.toString()}`;
}

function normalizeStationQuery(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    try { s = decodeURIComponent(s); } catch { /* already decoded */ }
    // Legacy shares used + as spaces; URLSearchParams usually decodes these already
    return s.replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Parse short (`plan=`) or legacy SPA (`action=planner&from=&to=&time=&day=&region=`) links.
 * Accepts a search string, URLSearchParams, or a pre-captured plain object.
 */
export function parsePlannerDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'planner' && search.from && search.to) return search;
    }

    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    const plan = params.get('plan');
    const action = String(params.get('action') || '').toLowerCase();
    const legacy = action === 'planner';

    let from = normalizeStationQuery(params.get('from') || '');
    let to = normalizeStationQuery(params.get('to') || '');

    if (plan) {
        const sep = plan.includes('~') ? '~' : (plan.includes('/') ? '/' : null);
        if (sep) {
            const [a, b] = plan.split(sep);
            from = normalizeStationQuery(a);
            to = normalizeStationQuery(b);
        }
    } else if (!legacy) {
        return null;
    }

    if (!from || !to) return null;

    const regionRaw = (params.get('r') || params.get('region') || '').toUpperCase();
    const src = String(params.get('src') || params.get('source') || '').toLowerCase();
    return {
        kind: 'planner',
        from,
        to,
        time: params.get('t') || params.get('time') || '',
        day: decodeDay(params.get('d') || params.get('day') || ''),
        region: ['GP', 'WC', 'KZN', 'EC'].includes(regionRaw) ? regionRaw : null,
        legacy,
        src: src === 'seo' ? 'seo' : '',
    };
}

export function parseRouteDeepLinkParams(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'route' && search.routeId) return search;
    }

    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    const rt = params.get('rt');
    const action = String(params.get('action') || '').toLowerCase();
    const legacy = action === 'route';
    if (params.get('live')) return null;
    const routeId = rt || params.get('route');
    if (!routeId) return null;
    // SPA parity: bare `?route=pta-pien&view=grid` (no action=) must still open the timetable
    if (!rt && !legacy && !params.get('route')) return null;

    const regionRaw = (params.get('r') || params.get('region') || '').toUpperCase();
    const src = String(params.get('src') || params.get('source') || '').toLowerCase();
    return {
        kind: 'route',
        routeId,
        view: decodeView(params.get('v') || params.get('view') || ''),
        dir: params.get('dir') === 'B' ? 'B' : 'A',
        day: decodeDay(params.get('d') || params.get('day') || 'weekday'),
        region: ['GP', 'WC', 'KZN', 'EC'].includes(regionRaw) ? regionRaw : null,
        legacy: legacy || (!rt && !!params.get('route')),
        src: src === 'seo' ? 'seo' : '',
    };
}

/**
 * SEO landings open the app with ?rt= / ?plan=. That must not count as deep_link_open
 * (reserved for shared WhatsApp/OG/share links). Detect src=seo and same-origin SEO referrers.
 */
export function isSeoAppHandoff(linkOrSearch = null) {
    try {
        if (linkOrSearch && typeof linkOrSearch === 'object' && !Array.isArray(linkOrSearch)
            && !(linkOrSearch instanceof URLSearchParams)) {
            if (String(linkOrSearch.src || '').toLowerCase() === 'seo') return true;
        }
        const params = linkOrSearch instanceof URLSearchParams
            ? linkOrSearch
            : (typeof linkOrSearch === 'string'
                ? new URLSearchParams(linkOrSearch)
                : (typeof location !== 'undefined' ? new URLSearchParams(location.search || '') : null));
        if (params) {
            const src = String(params.get('src') || params.get('source') || '').toLowerCase();
            if (src === 'seo') return true;
        }
        if (typeof document === 'undefined' || typeof location === 'undefined') return false;
        const ref = String(document.referrer || '');
        if (!ref) return false;
        const u = new URL(ref);
        if (u.origin !== location.origin) return false;
        return /^\/(?:routes|regions|corridors|stations)(?:\.html|\/|$)/i.test(u.pathname || '');
    } catch {
        return false;
    }
}

/** Legacy SPA `?action=map` — opens the static network map modal. */
export function parseMapDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'map') return search;
    }
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    if (String(params.get('action') || '').toLowerCase() !== 'map') return null;
    return { kind: 'map' };
}

/** Home-screen shortcut `?action=home` — open the timetable. */
export function parseHomeShortcutDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'home-shortcut') return search;
    }
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    if (String(params.get('action') || '').toLowerCase() !== 'home') return null;
    return { kind: 'home-shortcut' };
}

/** Home-screen shortcut `?action=community` with no room — open Community when it is on. */
export function parseCommunityShortcutDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'community-shortcut') return search;
    }
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    if (String(params.get('action') || '').toLowerCase() !== 'community') return null;
    if (params.get('room') || params.get('post')) return null;
    return { kind: 'community-shortcut' };
}

/** Home-screen shortcut `?action=planner` with no from/to — just open the planner tab. */
export function parsePlannerShortcutDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'planner-shortcut') return search;
    }
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    if (String(params.get('action') || '').toLowerCase() !== 'planner') return null;
    // Full planner shares are handled by parsePlannerDeepLink (needs from+to / plan=).
    if (params.get('plan') || params.get('from') || params.get('to')) return null;
    return { kind: 'planner-shortcut' };
}

function extractHttpUrl(raw) {
    const s = String(raw || '');
    const m = s.match(/https?:\/\/[^\s<>"']+/i);
    return m ? m[0].replace(/[).,;]+$/, '') : '';
}

function parseLooseTripText(raw) {
    const text = normalizeStationQuery(raw);
    if (!text) return null;
    const m = text.match(/^(.+?)\s+(?:to|→|->|–|—)\s+(.+)$/i)
        || text.match(/^(.+?)\s+-\s+(.+)$/);
    if (!m) return null;
    const from = normalizeStationQuery(m[1]);
    const to = normalizeStationQuery(m[2]);
    if (!from || !to || from.length > 48 || to.length > 48) return null;
    return { from, to };
}

/**
 * Web Share Target API (manifest share_target) — OS share sheet lands on
 * `/?title=&text=&url=`. Prefer resolving into a planner/route deep link when
 * the shared payload contains our URLs or "Station A to Station B" text.
 */
export function parseShareTargetDeepLink(search = typeof location !== 'undefined' ? location.search : '') {
    if (search && typeof search === 'object' && !Array.isArray(search) && !(search instanceof URLSearchParams)) {
        if (search.kind === 'share-target' || search.kind === 'planner' || search.kind === 'route') {
            return search.kind === 'share-target' || search.from || search.routeId ? search : null;
        }
    }

    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');

    // Prefer explicit Next Train deep links over share-target fields.
    if (params.get('live')) return parseLiveTrainDeepLink(params);
    if (params.get('plan') || params.get('rt') || params.get('route') || params.get('action')) {
        return null;
    }

    const title = normalizeStationQuery(params.get('title') || '');
    const text = normalizeStationQuery(params.get('text') || '');
    const url = String(params.get('url') || '').trim();
    if (!title && !text && !url) return null;

    const candidates = [url, extractHttpUrl(text), extractHttpUrl(title)].filter(Boolean);
    for (const candidate of candidates) {
        try {
            const u = new URL(candidate, typeof location !== 'undefined' ? location.origin : 'https://nexttrain.co.za');
            const planner = parsePlannerDeepLink(u.search);
            if (planner) return { ...planner, fromShareTarget: true };
            const live = parseLiveTrainDeepLink(u.search);
            if (live) return { ...live, fromShareTarget: true };
            const route = parseRouteDeepLinkParams(u.search);
            if (route) return { ...route, fromShareTarget: true };
        } catch { /* ignore bad URLs */ }
    }

    const loose = parseLooseTripText(text) || parseLooseTripText(title);
    if (loose) {
        return {
            kind: 'planner',
            from: loose.from,
            to: loose.to,
            time: '',
            day: 'weekday',
            region: null,
            legacy: false,
            fromShareTarget: true,
        };
    }

    return {
        kind: 'share-target',
        title,
        text,
        url,
    };
}

const SHARE_TOKEN = /^[A-Za-z0-9_-]{1,80}$/;

function shareToken(raw) {
    let value = String(raw || '').trim();
    if (!value) return '';
    try { value = decodeURIComponent(value).trim(); } catch { /* already decoded */ }
    return SHARE_TOKEN.test(value) ? value : '';
}

/** 1-based photo inside one notice. 0 means the notice itself. */
export function alertPhotoIndex(raw) {
    const n = Number(String(raw || '').trim());
    if (!Number.isInteger(n) || n < 1 || n > 10) return 0;
    return n;
}

/** `/og/a/{source}/{id}` and `/og/a/{source}/{id}/{photo}` so a crawler can read the notice without the hash. */
export function parseAlertSharePath(pathname) {
    const m = String(pathname || '').match(/\/og\/a\/([^/]+)\/([^/]+)(?:\/([1-9]|10))?\/?$/i);
    if (!m) return null;
    const source = shareToken(m[1]);
    const id = shareToken(m[2]);
    if (!source || !id) return null;
    return { kind: 'alert', id, source, photo: alertPhotoIndex(m[3]) };
}

/** Share path for one notice, or one photo in that notice (`/1`, `/2`, …). */
export function alertSharePath(source, id, photo = 0) {
    const src = encodeURIComponent(String(source || 'all'));
    const noticeId = encodeURIComponent(String(id || ''));
    const index = alertPhotoIndex(photo);
    const base = `/og/a/${src}/${noticeId}`;
    return index ? `${base}/${index}` : base;
}

/** `/og/c/{route}/{post}` */
export function parseCommunitySharePath(pathname) {
    const m = String(pathname || '').match(/\/og\/c\/([^/]+)\/([^/]+)\/?$/i);
    if (!m) return null;
    const routeId = shareToken(m[1]);
    const postId = shareToken(m[2]);
    if (!routeId || !postId) return null;
    return { kind: 'community', routeId, postId };
}

export function parseContentQuery(search) {
    const params = search instanceof URLSearchParams
        ? search
        : new URLSearchParams(typeof search === 'string' ? search : '');
    const alert = shareToken(params.get('alert') || '');
    if (alert) {
        return {
            kind: 'alert',
            id: alert,
            source: shareToken(params.get('src') || ''),
            photo: alertPhotoIndex(params.get('photo')),
        };
    }
    const routeId = shareToken(params.get('room') || '');
    const postId = shareToken(params.get('post') || '');
    if (routeId && postId) return { kind: 'community', routeId, postId };
    return null;
}

/** Path, hash, or query. Hash links stay for older shares. */
export function parseContentDeepLink({ search = '', hash = '', pathname = '' } = {}) {
    const fromPath = parseAlertSharePath(pathname) || parseCommunitySharePath(pathname);
    if (fromPath) return fromPath;
    const hashText = String(hash || '');
    const alertHash = hashText.match(/^#alerts\/([^/?#]+)(?:\/([1-9]|10))?(?:[/?#]|$)/i);
    if (alertHash) {
        const id = shareToken(alertHash[1]);
        if (id) return { kind: 'alert', id, source: '', photo: alertPhotoIndex(alertHash[2]) };
    }
    const roomHash = hashText.match(/^#community\/([^/]+)\/([^/?#]+)/i);
    if (roomHash) {
        const routeId = shareToken(roomHash[1]);
        const postId = shareToken(roomHash[2]);
        if (routeId && postId) return { kind: 'community', routeId, postId };
    }
    return parseContentQuery(search);
}

export function contentDeepLinkSearch(content) {
    const params = new URLSearchParams();
    if (!content) return '';
    if (content.kind === 'alert') {
        params.set('alert', content.id);
        if (content.source) params.set('src', content.source);
        if (alertPhotoIndex(content.photo)) params.set('photo', String(alertPhotoIndex(content.photo)));
    } else if (content.kind === 'community') {
        params.set('room', content.routeId);
        params.set('post', content.postId);
    } else {
        return '';
    }
    return `?${params.toString()}`;
}

export function stripShareParamsFromUrl() {
    try {
        const urlObj = new URL(location.href);
        [
            'action', 'route', 'view', 'dir', 'day',
            'from', 'to', 'time', 'region',
            'plan', 'rt', 'v', 't', 'd', 'r',
            'live', 'onboard',
            'src', 'source',
            'alert', 'room', 'post', 'photo',
            // Web Share Target GET params
            'title', 'text', 'url',
        ].forEach((k) => urlObj.searchParams.delete(k));
        const next = urlObj.pathname + (urlObj.search ? urlObj.search : '');
        history.replaceState({}, '', next);
    } catch { /* ignore */ }
}
