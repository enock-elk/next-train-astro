/**
 * Hourly abuse buckets in KV. A raw IP is never stored.
 * The same salt must be set on the telemetry, edge, and cache workers.
 */

export const ABUSE_TTL_SECONDS = 48 * 60 * 60;
export const ABUSE_WINDOW_HOURS = 24;
export const DEV_POSTS_PER_HOUR = 10;
export const DEV_UNLOCKS_WATCH = 8;
export const REFUSED_CAP = 20;
export const SHEET_DISTINCT_10M = 25;
export const SHEET_HOUR_WATCH = 100;
export const SCHEDULE_HOUR_WATCH = 12;
export const BLOCKED_HOUR_WATCH = 30;
export const NET_CAP = 40;
export const OPERATOR_EMAILS = ['enockelk@gmail.com', 'thandeka05nxumalo@gmail.com'];

export const UNSEEN_NOTE = 'jsDelivr and GitHub copies of the dump, and a full-site copy that never touches these paths, are not in this list. Community spam stays on the moderation queue.';

export function hourStamp(now = Date.now()) {
    const d = new Date(now);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}`;
}

export function bucketKey(now = Date.now()) {
    return `abuse:hour:${hourStamp(now)}`;
}

export function hourStamps(now = Date.now(), hours = ABUSE_WINDOW_HOURS) {
    const stamps = [];
    for (let i = 0; i < hours; i += 1) stamps.push(hourStamp(now - i * 3600000));
    return stamps;
}

export function emptyBucket() {
    return {
        devAttempts: 0,
        devByNet: {},
        devPosts: {},
        refused: [],
        sheets: { total: 0, byNet: {} },
        schedules: { total: 0, byNet: {} },
        blocked: { total: 0, byNet: {} },
    };
}

export function clientIp(request) {
    return String(request?.headers?.get?.('CF-Connecting-IP') || '').trim() || 'unknown';
}

export function clientCountry(request) {
    const country = String(request?.cf?.country || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(country) ? country : '';
}

export async function hashNet(ip, salt) {
    const data = new TextEncoder().encode(`${salt || 'nexttrain-abuse-v1'}\n${ip || 'unknown'}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8);
}

function touchNet(map, net, country) {
    if (!map[net]) {
        if (Object.keys(map).length >= NET_CAP) return null;
        map[net] = { count: 0, country: country || '' };
    }
    if (country && !map[net].country) map[net].country = country;
    map[net].count += 1;
    return map[net];
}

export function isOperatorEmail(email) {
    return OPERATOR_EMAILS.includes(String(email || '').trim().toLowerCase());
}

export function acceptDevReport(bucket, { kind, email, net, country, now }) {
    const posts = Number(bucket.devPosts[net] || 0);
    if (posts >= DEV_POSTS_PER_HOUR) return { accepted: false };
    bucket.devPosts[net] = posts + 1;
    if (kind === 'refused') {
        const clean = String(email || '').trim().toLowerCase().slice(0, 80);
        if (!clean.includes('@') || isOperatorEmail(clean)) return { accepted: true, stored: false };
        const row = (bucket.refused || []).find((item) => item.email === clean);
        if (row) {
            row.count += 1;
            row.at = now;
            if (country) row.country = country;
        } else {
            if (!Array.isArray(bucket.refused)) bucket.refused = [];
            if (bucket.refused.length >= REFUSED_CAP) {
                bucket.refused.sort((a, b) => a.at - b.at);
                bucket.refused.shift();
            }
            bucket.refused.push({ email: clean, at: now, count: 1, country: country || '', net });
        }
        return { accepted: true, stored: true };
    }
    bucket.devAttempts += 1;
    touchNet(bucket.devByNet, net, country);
    return { accepted: true };
}

export function isSheetImage(pathname) {
    const path = String(pathname || '');
    if (!path.startsWith('/images/schedules/') || path.includes('..')) return false;
    return /\.(jpe?g|png|webp)$/i.test(path);
}

export function acceptSheet(bucket, { net, country, path, now }) {
    bucket.sheets.total += 1;
    if (!bucket.sheets.byNet[net] && Object.keys(bucket.sheets.byNet).length >= NET_CAP) return;
    if (!bucket.sheets.byNet[net]) bucket.sheets.byNet[net] = { count: 0, country: country || '', hits: [] };
    const slot = bucket.sheets.byNet[net];
    slot.count += 1;
    if (country) slot.country = country;
    const hits = Array.isArray(slot.hits) ? slot.hits : [];
    hits.push({ t: now, p: String(path || '').slice(0, 160) });
    if (hits.length > 120) hits.splice(0, hits.length - 120);
    slot.hits = hits;
}

export function isRegionSchedule(pathname) {
    return /^\/schedules\/[a-z]+\.json$/i.test(String(pathname || ''));
}

export function acceptSchedule(bucket, { net, country }) {
    bucket.schedules.total += 1;
    touchNet(bucket.schedules.byNet, net, country);
}

export function acceptBlocked(bucket, { net, country }) {
    bucket.blocked.total += 1;
    touchNet(bucket.blocked.byNet, net, country);
}

export function distinctSheetsIn10Minutes(hits) {
    const sorted = (Array.isArray(hits) ? hits : []).filter((hit) => hit && hit.p).sort((a, b) => a.t - b.t);
    let worst = 0;
    for (let i = 0; i < sorted.length; i += 1) {
        const paths = new Set();
        for (let j = i; j < sorted.length && sorted[j].t - sorted[i].t <= 600000; j += 1) {
            paths.add(sorted[j].p);
        }
        if (paths.size > worst) worst = paths.size;
    }
    return worst;
}

export function sheetBurst(slot) {
    if (!slot) return null;
    const files = distinctSheetsIn10Minutes(slot.hits);
    const requests = Number(slot.count || 0);
    if (files >= SHEET_DISTINCT_10M || requests >= SHEET_HOUR_WATCH) {
        return { files, requests, country: slot.country || '' };
    }
    return null;
}

function netsOver(byNet, limit, above) {
    const rows = [];
    for (const [net, slot] of Object.entries(byNet || {})) {
        const count = Number(slot?.count || 0);
        if (above ? count > limit : count >= limit) {
            rows.push({ net, count, country: slot.country || '' });
        }
    }
    return rows;
}

export function summarizeAbuse(buckets) {
    const list = Array.isArray(buckets) ? buckets : [];
    let attempts = 0;
    let sheetTotal = 0;
    let scheduleTotal = 0;
    let blockedTotal = 0;
    const refusedByEmail = new Map();
    const sheetWatch = new Map();
    const scheduleWatch = new Map();
    const blockedWatch = new Map();
    let devWatch = false;

    for (const bucket of list) {
        attempts += Number(bucket?.devAttempts || 0);
        sheetTotal += Number(bucket?.sheets?.total || 0);
        scheduleTotal += Number(bucket?.schedules?.total || 0);
        blockedTotal += Number(bucket?.blocked?.total || 0);
        for (const row of bucket?.refused || []) {
            if (!row?.email || isOperatorEmail(row.email)) continue;
            const prev = refusedByEmail.get(row.email) || { email: row.email, count: 0, at: 0, country: '' };
            prev.count += Number(row.count || 1);
            if (Number(row.at || 0) >= prev.at) {
                prev.at = Number(row.at || 0);
                prev.country = row.country || prev.country;
            }
            refusedByEmail.set(row.email, prev);
        }
        for (const slot of Object.values(bucket?.devByNet || {})) {
            if (Number(slot?.count || 0) >= DEV_UNLOCKS_WATCH) devWatch = true;
        }
        for (const [net, slot] of Object.entries(bucket?.sheets?.byNet || {})) {
            const burst = sheetBurst(slot);
            if (!burst) continue;
            const prev = sheetWatch.get(net);
            if (!prev || burst.requests > prev.requests) sheetWatch.set(net, { net, ...burst });
        }
        for (const hit of netsOver(bucket?.schedules?.byNet, SCHEDULE_HOUR_WATCH, true)) {
            const prev = scheduleWatch.get(hit.net);
            if (!prev || hit.count > prev.count) scheduleWatch.set(hit.net, hit);
        }
        for (const hit of netsOver(bucket?.blocked?.byNet, BLOCKED_HOUR_WATCH, false)) {
            const prev = blockedWatch.get(hit.net);
            if (!prev || hit.count > prev.count) blockedWatch.set(hit.net, hit);
        }
    }

    const refused = [...refusedByEmail.values()].sort((a, b) => b.at - a.at);
    if (refused.length) devWatch = true;
    const sheets = [...sheetWatch.values()].sort((a, b) => b.requests - a.requests);
    const schedules = [...scheduleWatch.values()].sort((a, b) => b.count - a.count);
    const blocked = [...blockedWatch.values()].sort((a, b) => b.count - a.count);

    return {
        windowHours: ABUSE_WINDOW_HOURS,
        ready: true,
        dev: { status: devWatch ? 'watch' : 'quiet', attempts, refused },
        sheets: { status: sheets.length ? 'watch' : 'quiet', total: sheetTotal, watch: sheets },
        schedules: {
            status: schedules.length || blocked.length ? 'watch' : 'quiet',
            total: scheduleTotal,
            watch: schedules,
            blocked: blockedTotal,
            blockedWatch: blocked,
        },
        unseen: UNSEEN_NOTE,
    };
}

export function emptySummary() {
    return summarizeAbuse([]);
}

async function readBucket(kv, now) {
    const key = bucketKey(now);
    let bucket = emptyBucket();
    try {
        const raw = await kv.get(key, 'json');
        if (raw && typeof raw === 'object') {
            bucket = {
                ...emptyBucket(),
                ...raw,
                devByNet: raw.devByNet || {},
                devPosts: raw.devPosts || {},
                refused: Array.isArray(raw.refused) ? raw.refused : [],
                sheets: { total: Number(raw.sheets?.total || 0), byNet: raw.sheets?.byNet || {} },
                schedules: { total: Number(raw.schedules?.total || 0), byNet: raw.schedules?.byNet || {} },
                blocked: { total: Number(raw.blocked?.total || 0), byNet: raw.blocked?.byNet || {} },
            };
        }
    } catch { /* a missing hour is a quiet hour */ }
    return { key, bucket };
}

async function writeBucket(kv, key, bucket) {
    await kv.put(key, JSON.stringify(bucket), { expirationTtl: ABUSE_TTL_SECONDS });
}

async function withBucket(env, now, change) {
    const kv = env?.ABUSE_LOG;
    if (!kv) return null;
    const { key, bucket } = await readBucket(kv, now);
    const result = await change(bucket);
    await writeBucket(kv, key, bucket);
    return result;
}

export async function recordDevReport(env, request, body) {
    const now = Date.now();
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    const country = clientCountry(request);
    const kind = body?.kind === 'refused' ? 'refused' : 'unlock';
    const saved = await withBucket(env, now, (bucket) => acceptDevReport(bucket, {
        kind,
        email: body?.email,
        net,
        country,
        now,
    }));
    return saved || { accepted: false, ready: false };
}

export async function recordSheetView(env, request, pathname) {
    if (!isSheetImage(pathname)) return;
    const now = Date.now();
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, now, (bucket) => {
        acceptSheet(bucket, { net, country: clientCountry(request), path: pathname, now });
    });
}

export async function recordScheduleRead(env, request) {
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, Date.now(), (bucket) => {
        acceptSchedule(bucket, { net, country: clientCountry(request) });
    });
}

export async function recordBlocked(env, request) {
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, Date.now(), (bucket) => {
        acceptBlocked(bucket, { net, country: clientCountry(request) });
    });
}

export async function readAbuseSummary(env, now = Date.now()) {
    const kv = env?.ABUSE_LOG;
    if (!kv) return { ...emptySummary(), ready: false };
    const stamps = hourStamps(now);
    const buckets = await Promise.all(stamps.map(async (stamp) => {
        try {
            return await kv.get(`abuse:hour:${stamp}`, 'json');
        } catch {
            return null;
        }
    }));
    return summarizeAbuse(buckets.filter(Boolean));
}
