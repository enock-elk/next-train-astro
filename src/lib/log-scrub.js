/**
 * Diagnostic text only. Names the job and the path.
 * A host, a full address, and a sign-in token stay out of DevTools and the black box.
 */

export function roleForHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (!host) return 'network';
    if (host.includes('firebaseio.com')) return 'database';
    if (host.includes('jsdelivr.net')) return 'timetable copy';
    if (host === 'cache.nexttrain.co.za' || host.endsWith('.cache.nexttrain.co.za')) return 'cache';
    if (host.includes('workers.dev')) {
        if (host.includes('telemetry')) return 'telemetry';
        if (host.includes('cache')) return 'cache backup';
        if (host.includes('community')) return 'community';
        if (host.includes('reply')) return 'replies';
        if (host.includes('-og') || host.startsWith('og.')) return 'preview';
        return 'worker';
    }
    if (host.includes('googleapis.com') || host.includes('securetoken')) return 'sign-in';
    if (host.includes('googleusercontent.com')) return 'photo';
    if (host === 'nexttrain.co.za' || host.endsWith('.nexttrain.co.za')) return 'site';
    return 'network';
}

function labelAddress(raw) {
    let body = String(raw || '');
    let suffix = '';
    const loc = body.match(/^(.*):(\d+:\d+)([),.;\]]*)$/);
    if (loc && /:\/\//.test(loc[1])) {
        body = loc[1];
        suffix = `:${loc[2]}${loc[3]}`;
    }
    const trimmed = body.replace(/[),.;\]]+$/, '');
    const tail = body.slice(trimmed.length);
    try {
        const url = new URL(trimmed);
        const path = url.pathname.replace(/\.json$/i, '').replace(/\/+$/, '');
        const role = roleForHost(url.hostname);
        if (path && path !== '/') return `${role}${path}${tail}${suffix}`;
        return `${role}${tail}${suffix}`;
    } catch {
        return `network${tail}${suffix}`;
    }
}

/** Idempotent. Safe to run again on a line that is already cleaned. */
export function scrubInfraLog(value) {
    let text = String(value == null ? '' : value);
    if (!text) return text;
    text = text.replace(/https?:\/\/[^\s"'<>\\]+/gi, (raw) => labelAddress(raw));
    text = text.replace(/eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+){1,2}/g, '[token]');
    text = text.replace(/\b(auth|token|access_token|id_token|refresh_token|api_key)=([^&\s"'\\]+)/gi, '$1=[token]');
    text = text.replace(/[a-z0-9.-]*firebaseio\.com/gi, 'database');
    text = text.replace(/[a-z0-9.-]*workers\.dev/gi, 'worker');
    text = text.replace(/cdn\.jsdelivr\.net/gi, 'timetable copy');
    text = text.replace(/cache\.nexttrain\.co\.za/gi, 'cache');
    text = text.replace(/securetoken\.googleapis\.com/gi, 'sign-in');
    text = text.replace(/[a-z0-9.-]*googleusercontent\.com/gi, 'photo');
    text = text.replace(/[?&](?:auth|token|access_token|id_token|refresh_token|api_key)=[^&\s"'\\]*/gi, '');
    text = text.replace(/\.json\b/gi, '');
    return text;
}
