/**
 * Diagnostic text only. Plain words for the job.
 * A host, a full address, a database path, and a sign-in token stay out of
 * DevTools and the black box.
 */

const JOB_RULES = [
    [/killswitch/i, 'killswitch'],
    [/grid_order/i, 'grid order'],
    [/special_event/i, 'special event'],
    [/maintenance/i, 'maintenance'],
    [/\/features\b/i, 'features'],
    [/exclusions/i, 'exclusions'],
    [/disruptions/i, 'disruptions'],
    [/schedules/i, 'schedule stamp'],
    [/route_community/i, 'community room'],
    [/community_activity/i, 'community activity'],
    [/community_index/i, 'community index'],
    [/station_reviews/i, 'station reviews'],
    [/delay_reports/i, 'delay reports'],
    [/moderation_queue/i, 'moderation'],
    [/account_deletions/i, 'account deletions'],
    [/account_directory/i, 'account directory'],
    [/ride_share_log/i, 'share log'],
    [/ride_pings/i, 'live shares'],
    [/ride_votes/i, 'live votes'],
    [/admin_state/i, 'admin state'],
    [/sys_logs/i, 'system log'],
    [/notices_meta/i, 'notices'],
    [/\/notices\b/i, 'notices'],
    [/public_profile/i, 'public profile'],
    [/push_subscriptions/i, 'push'],
    [/\/polls\b/i, 'poll'],
    [/\/users\b/i, 'account'],
    [/full-database|full_database|\/data\//i, 'timetable file'],
    [/app-version/i, 'version'],
    [/\/region\b/i, 'region guess'],
    [/\/feedback\b/i, 'feedback'],
    [/\/inbox\b/i, 'inbox'],
];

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
    if (host.includes('google-analytics') || host.includes('googletagmanager') || host === 'analytics.google.com' || host.endsWith('.analytics.google.com')) return 'analytics';
    if (host.includes('googleapis.com') || host.includes('securetoken')) return 'sign-in';
    if (host.includes('googleusercontent.com')) return 'photo';
    if (host === 'nexttrain.co.za' || host.endsWith('.nexttrain.co.za')) return 'site';
    return 'network';
}

export function plainJob(pathname, role = 'network') {
    const path = String(pathname || '');
    for (const [rule, label] of JOB_RULES) {
        if (rule.test(path)) return label;
    }
    return role || 'network';
}

export function plainJobForUrl(url) {
    try {
        const parsed = new URL(url, 'https://nexttrain.local');
        const role = roleForHost(parsed.hostname);
        if (role === 'network') return 'network';
        return plainJob(parsed.pathname, role);
    } catch {
        return 'network';
    }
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
        if (role === 'network') {
            if (path && path !== '/') return `${role}${path}${tail}${suffix}`;
            return `${role}${tail}${suffix}`;
        }
        return plainJob(path, role);
    } catch {
        return `network${tail}${suffix}`;
    }
}

function hideJobPaths(text) {
    return text.replace(
        /\b(?:database|cache backup|timetable copy|cache|telemetry|community|replies|preview|worker|sign-in|photo|site)\/[^\s"'<>]*/gi,
        (match) => {
            const slash = match.indexOf('/');
            return plainJob(match.slice(slash), match.slice(0, slash));
        },
    );
}

/** Idempotent. Safe to run again on a line that is already cleaned. */
export function scrubInfraLog(value) {
    let text = String(value == null ? '' : value);
    if (!text) return text;
    text = text.replace(/https?:\/\/[^\s"'<>\\]+/gi, (raw) => labelAddress(raw));
    text = text.replace(/eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+){1,2}/g, '[token]');
    text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}/g, '[token]');
    text = text.replace(/\b(auth|token|access_token|id_token|refresh_token|api_key)=([^&\s"'\\]+)/gi, '$1=[token]');
    text = text.replace(/[a-z0-9.-]*firebaseio\.com/gi, 'database');
    text = text.replace(/[a-z0-9.-]*workers\.dev/gi, 'worker');
    text = text.replace(/cdn\.jsdelivr\.net/gi, 'timetable copy');
    text = text.replace(/cache\.nexttrain\.co\.za/gi, 'cache');
    text = text.replace(/securetoken\.googleapis\.com/gi, 'sign-in');
    text = text.replace(/[a-z0-9.-]*googleusercontent\.com/gi, 'photo');
    text = text.replace(/[?&](?:auth|token|access_token|id_token|refresh_token|api_key)=[^&\s"'\\]*/gi, '');
    text = hideJobPaths(text);
    text = text.replace(
        /\b(?:route_community|community_activity|community_index|sys_logs|admin_state|ride_share_log|ride_pings|ride_votes|moderation_queue|account_deletions|account_directory|station_reviews|delay_reports|grid_order|notices_meta|push_subscriptions|public_profile|full-database|full_database)(?:\/[^\s"'<>]*)?/gi,
        (match) => plainJob(match, 'database'),
    );
    text = text.replace(/\bconfig\/[^\s"'<>]*/gi, (match) => plainJob(match, 'database'));
    text = text.replace(/\b(?:schedules|exclusions|disruptions|feedback|inbox)\/[^\s"'<>]*/gi, (match) => plainJob(match, 'database'));
    text = text.replace(/\bposts\/cp_[A-Za-z0-9_]+/g, 'community room');
    text = text.replace(/\.json\b/gi, '');
    text = text.replace(/\n?\s*at\s+\S+[^\n]*/g, '');
    text = text.replace(/\b[\w./-]+\.(?:js|mjs|ts|astro):\d+(?::\d+)?/g, '');
    return text.replace(/[ \t]+\n/g, '\n').trim();
}
