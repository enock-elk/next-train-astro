/**
 * Hourly abuse buckets in KV. The operator summary keeps the address and the
 * other facts Cloudflare already put on the request. Public responses never echo them.
 * The same salt must be set on the telemetry, edge, and cache workers.
 */

import { STATION_PINS } from '../src/lib/station-pins.js';

export const ABUSE_TTL_SECONDS = 96 * 60 * 60;
export const ABUSE_WINDOW_HOURS = 72;
export const DEV_POSTS_PER_HOUR = 10;
export const DEV_UNLOCKS_WATCH = 8;
export const REFUSED_CAP = 20;
export const SHEET_DISTINCT_10M = 25;
export const SHEET_HOUR_WATCH = 100;
export const SHEET_REPEAT_WATCH = 6;
export const SHEET_CORRIDOR_WATCH = 4;
export const PROBE_WATCH = { purge: 1, operator: 5, tracks: 3 };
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
        probes: {},
    };
}

export function clientIp(request) {
    return String(request?.headers?.get?.('CF-Connecting-IP') || '').trim() || 'unknown';
}

export function clientCountry(request) {
    const country = String(request?.cf?.country || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(country) ? country : '';
}

function clip(value, max) {
    return String(value || '').trim().slice(0, max);
}

/** Facts Cloudflare already attached to this request. Wi-Fi versus mobile is not among them. */
function kmBetween(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Nearest timed station to the network location, only when that point is near the railway. */
export function nearestStation(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    let best = null;
    for (const [name, pair] of Object.entries(STATION_PINS)) {
        const km = kmBetween(lat, lon, pair[0], pair[1]);
        if (!best || km < best.km) best = { name, km };
    }
    if (!best || best.km > 80) return null;
    return { name: best.name, km: Math.round(best.km * 10) / 10 };
}

const MOBILE_PROVIDER = /\b(vodacom|mtn|cell\s*c|telkom mobile|rain|liquid telecom)\b/i;

export function clientFacts(request, path = '') {
    const cf = request?.cf && typeof request.cf === 'object' ? request.cf : {};
    const headers = request?.headers;
    const referer = clip(headers?.get?.('Referer') || headers?.get?.('Referrer') || '', 180);
    let refererPath = '';
    try {
        if (referer) refererPath = new URL(referer).pathname.slice(0, 120);
    } catch { refererPath = ''; }
    const org = clip(cf.asOrganization, 80);
    const near = nearestStation(Number(cf.latitude), Number(cf.longitude));
    return {
        ip: clip(clientIp(request), 64),
        country: clientCountry(request),
        city: clip(cf.city, 60),
        region: clip(cf.region || cf.regionCode, 60),
        postal: clip(cf.postalCode, 16),
        colo: clip(cf.colo, 8).toUpperCase(),
        asn: cf.asn ? String(cf.asn).slice(0, 12) : '',
        org,
        link: org && MOBILE_PROVIDER.test(org) ? 'mobile provider' : '',
        station: near ? near.name : '',
        stationKm: near ? near.km : '',
        timezone: clip(cf.timezone, 40),
        ua: clip(headers?.get?.('User-Agent') || '', 180),
        lang: clip(headers?.get?.('Accept-Language') || '', 40),
        referer: refererPath || clip(referer, 120),
        path: clip(path, 160),
    };
}

function mergeFacts(slot, facts) {
    if (!slot || !facts) return;
    for (const key of ['ip', 'country', 'city', 'region', 'postal', 'colo', 'asn', 'org', 'link', 'station', 'stationKm', 'timezone', 'ua', 'lang', 'referer', 'path']) {
        if (facts[key] !== undefined && facts[key] !== '') slot[key] = facts[key];
    }
}

function stampSlot(slot, now) {
    const at = Number(now || 0);
    if (!slot || !at) return;
    if (!slot.first || at < slot.first) slot.first = at;
    if (!slot.last || at > slot.last) slot.last = at;
}

export function factsOf(slot) {
    if (!slot) return {};
    const out = {};
    for (const key of ['ip', 'country', 'city', 'region', 'postal', 'colo', 'asn', 'org', 'link', 'station', 'stationKm', 'timezone', 'ua', 'lang', 'referer', 'path', 'first', 'last']) {
        if (slot[key]) out[key] = slot[key];
    }
    return out;
}

export async function hashNet(ip, salt) {
    const data = new TextEncoder().encode(`${salt || 'nexttrain-abuse-v1'}\n${ip || 'unknown'}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8);
}

function touchNet(map, net, country, facts, now) {
    if (!map[net]) {
        if (Object.keys(map).length >= NET_CAP) return null;
        map[net] = { count: 0, country: country || '' };
    }
    if (country && !map[net].country) map[net].country = country;
    map[net].count += 1;
    mergeFacts(map[net], facts);
    stampSlot(map[net], now);
    return map[net];
}

export function isOperatorEmail(email) {
    return OPERATOR_EMAILS.includes(String(email || '').trim().toLowerCase());
}

export function acceptDevReport(bucket, { kind, email, net, country, now, facts }) {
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
            mergeFacts(row, facts);
            stampSlot(row, now);
        } else {
            if (!Array.isArray(bucket.refused)) bucket.refused = [];
            if (bucket.refused.length >= REFUSED_CAP) {
                bucket.refused.sort((a, b) => a.at - b.at);
                bucket.refused.shift();
            }
            const created = { email: clean, at: now, count: 1, country: country || '', net };
            mergeFacts(created, facts);
            stampSlot(created, now);
            bucket.refused.push(created);
        }
        return { accepted: true, stored: true };
    }
    bucket.devAttempts += 1;
    touchNet(bucket.devByNet, net, country, facts, now);
    return { accepted: true };
}

export function isSheetImage(pathname) {
    const path = String(pathname || '');
    if (!path.startsWith('/images/schedules/') || path.includes('..')) return false;
    return /\.(jpe?g|png|webp)$/i.test(path);
}

export function acceptSheet(bucket, { net, country, path, now, facts }) {
    bucket.sheets.total += 1;
    if (!bucket.sheets.byNet[net] && Object.keys(bucket.sheets.byNet).length >= NET_CAP) return;
    if (!bucket.sheets.byNet[net]) bucket.sheets.byNet[net] = { count: 0, country: country || '', hits: [] };
    const slot = bucket.sheets.byNet[net];
    slot.count += 1;
    if (country) slot.country = country;
    mergeFacts(slot, facts);
    stampSlot(slot, now);
    const hits = Array.isArray(slot.hits) ? slot.hits : [];
    hits.push({ t: now, p: String(path || '').slice(0, 160) });
    if (hits.length > 120) hits.splice(0, hits.length - 120);
    slot.hits = hits;
}

export function isRegionSchedule(pathname) {
    return /^\/schedules\/[a-z]+\.json$/i.test(String(pathname || ''));
}

export function acceptSchedule(bucket, { net, country, path, now, facts }) {
    bucket.schedules.total += 1;
    const slot = touchNet(bucket.schedules.byNet, net, country, facts, now);
    if (!slot || !path) return;
    const files = Array.isArray(slot.files) ? slot.files : [];
    const clean = String(path).slice(0, 80);
    const row = files.find((item) => item.path === clean);
    if (row) {
        row.count += 1;
        row.last = now || row.last;
    } else if (files.length < 12) {
        files.push({ path: clean, count: 1, first: now || 0, last: now || 0 });
    }
    slot.files = files;
}

/** Store a heavy reader once. Ordinary timetable reads stay off KV. */
export function acceptScheduleWatch(bucket, { net, country, path, now, facts, count }) {
    const seen = Number(count || 0);
    if (!bucket?.schedules || seen <= SCHEDULE_HOUR_WATCH) return;
    const slot = touchNet(bucket.schedules.byNet, net, country, facts, now);
    if (!slot) return;
    slot.count = Math.max(Number(slot.count || 0), seen);
    bucket.schedules.total = Math.max(Number(bucket.schedules.total || 0), seen);
    if (!path) return;
    const files = Array.isArray(slot.files) ? slot.files : [];
    const clean = String(path).slice(0, 80);
    const row = files.find((item) => item.path === clean);
    if (row) {
        row.count = Math.max(Number(row.count || 0), seen);
        row.last = now || row.last;
    } else if (files.length < 12) {
        files.push({ path: clean, count: seen, first: now || 0, last: now || 0 });
    }
    slot.files = files;
}

export function acceptBlocked(bucket, { net, country, now, facts }) {
    bucket.blocked.total += 1;
    touchNet(bucket.blocked.byNet, net, country, facts, now);
}

const SHEET_STOP = /^(weekday|saturday|sunday|weekend|holiday|public|inbound|outbound|combined|grid|departures|early|later|amended)$/i;

/** Route stem of a printed sheet. Day and direction stay off the key. */
export function sheetCorridorKey(path) {
    const file = String(path || '').split('/').pop() || '';
    const stem = file.replace(/\.(jpe?g|png|webp)$/i, '');
    const keep = [];
    for (const part of stem.split('-').filter(Boolean)) {
        if (SHEET_STOP.test(part) || /^p\d+$/i.test(part)) break;
        keep.push(part.toLowerCase());
    }
    return keep.join('-');
}

export function sheetRepeatCount(hits) {
    const counts = {};
    let best = 0;
    for (const hit of Array.isArray(hits) ? hits : []) {
        const path = String(hit?.p || '');
        if (!path) continue;
        counts[path] = (counts[path] || 0) + 1;
        if (counts[path] > best) best = counts[path];
    }
    return best;
}

export function sheetCorridorCount(hits) {
    const groups = {};
    let best = 0;
    for (const hit of Array.isArray(hits) ? hits : []) {
        const key = sheetCorridorKey(hit?.p);
        const path = String(hit?.p || '');
        if (!key || !path) continue;
        if (!groups[key]) groups[key] = new Set();
        groups[key].add(path);
        if (groups[key].size > best) best = groups[key].size;
    }
    return best;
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

export function sheetFileList(hits) {
    const map = new Map();
    for (const hit of Array.isArray(hits) ? hits : []) {
        const path = String(hit?.p || '');
        if (!path.startsWith('/images/schedules/') || path.includes('..')) continue;
        const at = Number(hit?.t || 0);
        const prev = map.get(path) || { path, count: 0, first: at, last: at };
        prev.count += 1;
        if (at && (!prev.first || at < prev.first)) prev.first = at;
        if (at > prev.last) prev.last = at;
        map.set(path, prev);
    }
    return [...map.values()]
        .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path))
        .slice(0, 40);
}

export function sheetBurst(slot) {
    if (!slot) return null;
    const files = distinctSheetsIn10Minutes(slot.hits);
    const requests = Number(slot.count || 0);
    const repeats = sheetRepeatCount(slot.hits);
    const corridorFiles = sheetCorridorCount(slot.hits);
    if (files >= SHEET_DISTINCT_10M || requests >= SHEET_HOUR_WATCH
        || repeats >= SHEET_REPEAT_WATCH || corridorFiles >= SHEET_CORRIDOR_WATCH) {
        const times = (Array.isArray(slot.hits) ? slot.hits : []).map((hit) => Number(hit?.t || 0)).filter(Boolean);
        return {
            files,
            requests,
            repeats,
            corridorFiles,
            country: slot.country || '',
            saved: sheetFileList(slot.hits),
            ...factsOf(slot),
            first: times.length ? Math.min(...times) : Number(slot.first || 0),
            last: times.length ? Math.max(...times) : Number(slot.last || 0),
        };
    }
    return null;
}

export function acceptProbe(bucket, { kind, net, country, now, facts }) {
    const name = kind === 'purge' || kind === 'operator' || kind === 'tracks' ? kind : '';
    if (!name) return;
    if (!bucket.probes || typeof bucket.probes !== 'object') bucket.probes = {};
    if (!bucket.probes[name]) bucket.probes[name] = { total: 0, byNet: {} };
    const slot = bucket.probes[name];
    slot.total += 1;
    touchNet(slot.byNet, net, country, facts, now);
}

function netsOver(byNet, limit, above) {
    const rows = [];
    for (const [net, slot] of Object.entries(byNet || {})) {
        const count = Number(slot?.count || 0);
        if (above ? count > limit : count >= limit) {
            rows.push({
                net,
                count,
                country: slot.country || '',
                first: Number(slot.first || 0),
                last: Number(slot.last || 0),
                files: Array.isArray(slot.files) ? slot.files : [],
                ...factsOf(slot),
            });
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
    const devWatchNets = new Map();
    let devWatch = false;

    for (const bucket of list) {
        attempts += Number(bucket?.devAttempts || 0);
        sheetTotal += Number(bucket?.sheets?.total || 0);
        scheduleTotal += Number(bucket?.schedules?.total || 0);
        blockedTotal += Number(bucket?.blocked?.total || 0);
        for (const row of bucket?.refused || []) {
            if (!row?.email || isOperatorEmail(row.email)) continue;
            const prev = refusedByEmail.get(row.email) || { email: row.email, count: 0, at: 0, country: '', net: '' };
            prev.count += Number(row.count || 1);
            if (Number(row.at || 0) >= prev.at) {
                prev.at = Number(row.at || 0);
                prev.country = row.country || prev.country;
                prev.net = row.net || prev.net;
                Object.assign(prev, factsOf(row));
            }
            refusedByEmail.set(row.email, prev);
        }
        for (const [net, slot] of Object.entries(bucket?.devByNet || {})) {
            const count = Number(slot?.count || 0);
            if (count < DEV_UNLOCKS_WATCH) continue;
            devWatch = true;
            const prev = devWatchNets.get(net);
            if (!prev || count > prev.count) {
                devWatchNets.set(net, { net, count, country: slot.country || '', first: slot.first || 0, last: slot.last || 0, ...factsOf(slot) });
            }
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
    const probeRows = (kind) => {
        const rows = new Map();
        let total = 0;
        const limit = PROBE_WATCH[kind];
        for (const bucket of list) {
            const slot = bucket?.probes?.[kind];
            total += Number(slot?.total || 0);
            for (const hit of netsOver(slot?.byNet, limit, false)) {
                const prev = rows.get(hit.net);
                if (!prev || hit.count > prev.count) rows.set(hit.net, hit);
            }
        }
        return { total, watch: [...rows.values()].sort((a, b) => b.count - a.count) };
    };
    const purge = probeRows('purge');
    const operator = probeRows('operator');
    const tracks = probeRows('tracks');

    return {
        windowHours: ABUSE_WINDOW_HOURS,
        ready: true,
        dev: {
            status: devWatch ? 'watch' : 'quiet',
            attempts,
            refused,
            watch: [...devWatchNets.values()].sort((a, b) => b.count - a.count),
        },
        sheets: { status: sheets.length ? 'watch' : 'quiet', total: sheetTotal, watch: sheets },
        probes: {
            status: purge.watch.length || operator.watch.length || tracks.watch.length ? 'watch' : 'quiet',
            purge,
            operator,
            tracks,
        },
        schedules: {
            status: schedules.length || blocked.length ? 'watch' : 'quiet',
            total: scheduleTotal,
            watch: schedules,
            blocked: blockedTotal,
            blockedWatch: blocked,
        },
        unseen: UNSEEN_NOTE,
        actors: groupActors({ refused, devWatch: [...devWatchNets.values()], sheets, schedules, blocked, purge, operator, tracks }),
    };
}

function groupActors({ refused, devWatch, sheets, schedules, blocked, purge, operator, tracks }) {
    const actors = new Map();
    const touch = (row, watch) => {
        const net = String(row?.net || '');
        if (!net) return;
        const prev = actors.get(net) || { net, watches: [], emails: [], first: 0, last: 0 };
        const keptFirst = prev.first;
        const keptLast = prev.last;
        Object.assign(prev, factsOf(row), { country: row.country || prev.country || '' });
        prev.first = keptFirst;
        prev.last = keptLast;
        const first = Number(row.first || row.at || 0);
        const last = Number(row.last || row.at || 0);
        if (first && (!prev.first || first < prev.first)) prev.first = first;
        if (last && last > prev.last) prev.last = last;
        if (watch) prev.watches.push(watch);
        actors.set(net, prev);
    };
    for (const row of refused || []) {
        touch(row, { kind: 'refused', title: 'Refused sign-in', detail: row.email, count: row.count, at: row.at });
        const actor = actors.get(row.net);
        if (actor && row.email && !actor.emails.includes(row.email)) actor.emails.push(row.email);
    }
    for (const row of devWatch || []) touch(row, { kind: 'dev', title: 'Dev panel checks', count: row.count, first: row.first, last: row.last });
    for (const row of sheets || []) touch(row, { kind: 'sheets', title: 'Printed sheets', count: row.requests, files: row.files, repeats: row.repeats, corridorFiles: row.corridorFiles, saved: row.saved, first: row.first, last: row.last });
    for (const row of schedules || []) touch(row, { kind: 'schedules', title: 'Live timetable reads', count: row.count, files: row.files, first: row.first, last: row.last });
    for (const row of blocked || []) touch(row, { kind: 'blocked', title: 'Firewall refusals', count: row.count, first: row.first, last: row.last });
    for (const row of purge?.watch || []) touch(row, { kind: 'purge', title: 'Purge guesses', count: row.count, first: row.first, last: row.last });
    for (const row of operator?.watch || []) touch(row, { kind: 'operator', title: 'Operator checks refused', count: row.count, first: row.first, last: row.last });
    for (const row of tracks?.watch || []) touch(row, { kind: 'tracks', title: 'Map files refused', count: row.count, first: row.first, last: row.last });
    return [...actors.values()].sort((a, b) => b.watches.length - a.watches.length || b.last - a.last);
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
                probes: raw.probes && typeof raw.probes === 'object' ? raw.probes : {},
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
        facts: clientFacts(request),
    }));
    return saved || { accepted: false, ready: false };
}

export async function recordSheetView(env, request, pathname) {
    if (!isSheetImage(pathname)) return;
    const now = Date.now();
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, now, (bucket) => {
        acceptSheet(bucket, { net, country: clientCountry(request), path: pathname, now, facts: clientFacts(request, pathname) });
    });
}

export async function recordScheduleRead(env, request, pathname) {
    const now = Date.now();
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    const path = pathname || (() => { try { return new URL(request.url).pathname; } catch { return ''; } })();
    await withBucket(env, now, (bucket) => {
        acceptSchedule(bucket, { net, country: clientCountry(request), path, now, facts: clientFacts(request, path) });
    });
}

export async function recordScheduleWatch(env, request, pathname, count) {
    const now = Date.now();
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    const path = pathname || (() => { try { return new URL(request.url).pathname; } catch { return ''; } })();
    await withBucket(env, now, (bucket) => {
        acceptScheduleWatch(bucket, {
            net,
            country: clientCountry(request),
            path,
            now,
            facts: clientFacts(request, path),
            count,
        });
    });
}

export async function recordProbe(env, request, kind) {
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, Date.now(), (bucket) => {
        acceptProbe(bucket, { kind, net, country: clientCountry(request), now: Date.now(), facts: clientFacts(request) });
    });
}

export async function recordBlocked(env, request) {
    const net = await hashNet(clientIp(request), env?.ABUSE_IP_SALT);
    await withBucket(env, Date.now(), (bucket) => {
        acceptBlocked(bucket, { net, country: clientCountry(request), now: Date.now(), facts: clientFacts(request) });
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
