/**
 * Next Train — community write bouncer, scheduled alerts, and room-depth trim
 *
 * POST /community/post
 *   Authorization: Bearer <Firebase ID token>
 *   Body: { routeId, body, displayName?, photoURL?, deviceId?, category?, replyTo?, postId? }
 *
 * Cron (every 5 minutes): publish due scheduled alerts.
 * Cron (hourly): delete ride rows receivers have already dropped. A live share is not read.
 * The phone opens the newest 20 messages. Community Monitor pages the full log. The badge reads community_index timestamps.
 * POST /community/message  { op:'delete', routeId, postId, replyId?, mode:'tombstone'|'purge', as?:'author'|'admin' }
 *
 * Secrets: FIREBASE_PRIVATE_KEY (PEM; \n escaped OK)
 * Vars: FIREBASE_WEB_API_KEY, FIREBASE_DATABASE_URL, FIREBASE_CLIENT_EMAIL, …
 */
import {
    classifyScamContent,
    classifyUnsafeLanguage,
    findDisallowedUrls,
} from '../../src/lib/content-safety-core.js';
import { sanitizeCommunityPhotoUrl } from '../../src/lib/community-photo.js';
import { sanitizeAlertImageUrl } from '../../src/lib/alerts-feed.js';
import {
    COMMUNITY_ADMIN_BODY_MAX,
    COMMUNITY_BODY_MAX,
    COMMUNITY_BUCKET_DEPTH,
    COMMUNITY_INDEX_LIMIT,
    communityDeletedArchive,
    communityIndexRow,
    communityTombstonePatch,
    sanitizeCommunityAttachments,
    sanitizeCommunityBucketImageUrl,
    sanitizeCommunityImageUrl,
    sanitizeCommunityLinkUrl,
} from '../../src/lib/community-policy.js';
import { jpegThumbnail } from './jpeg-thumb.js';
import { planAbandonedRideDeletes } from '../../src/lib/ride-sweep.js';
import {
    hashRecoveryCode,
    makeRecoveryCodes,
    operatorSecondFactorOk,
    otpauthUrl,
    randomBase32,
    secondFactorUntil,
    totpOk,
} from '../operator-2fa.js';

const BODY_MAX = COMMUNITY_BODY_MAX;
const ADMIN_EMAILS = new Set(['enockelk@gmail.com', 'thandeka05nxumalo@gmail.com']);
const JOHANNESBURG_OFFSET_MS = 2 * 60 * 60 * 1000;
const ALERT_CRON = '*/5 * * * *';
const DEFAULT_CLAIM_LEASE_MS = 2 * 60 * 1000;

/** @type {Map<string, number[]>} */
const rateBuckets = new Map();

function isSafeRtdbKey(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 80 && !/[.#$[\]/]/.test(value);
}

export function corsOriginAllowed(origin, env) {
    if (!origin) return true;
    const allowed = String(env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    if (allowed.includes('*') || allowed.includes(origin)) return true;
    try {
        const host = new URL(origin).hostname.toLowerCase();
        if (host === 'lab.nexttrain.co.za') return true;
        if (host.endsWith('.next-train-lab.pages.dev')) return true;
    } catch { /* ignore */ }
    return false;
}

function corsHeaders(env, request) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const ok = corsOriginAllowed(origin, env);
    return {
        'Access-Control-Allow-Origin': ok ? (origin || '*') : (allowed[0] || '*'),
        'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Cron-Secret',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
    };
}

function json(env, request, status, body) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders(env, request),
        },
    });
}

function stripHtml(text) {
    return String(text || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Operator posts keep paragraph breaks. A run of blank lines stops at two. */
function stripAdminHtml(text) {
    return String(text || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{4,}/g, '\n\n\n')
        .trim();
}

/** Keep nexttrain.co.za links; refuse other URLs, scam packs, and profanity at the edge. */
export function sanitizeBody(raw) {
    const text = stripHtml(raw);
    if (findDisallowedUrls(text).length) {
        return { ok: false, verdict: 'block', error: "Couldn't post that." };
    }
    const scam = classifyScamContent(text);
    if (scam.block.length) {
        return { ok: false, verdict: 'block', error: "Couldn't post that." };
    }
    const safety = classifyUnsafeLanguage(text);
    if (safety.block.length) {
        return { ok: false, verdict: 'block', error: 'That language isn’t allowed. Please rewrite without swearing or slurs.' };
    }
    if (text.length > BODY_MAX) {
        return { ok: false, verdict: 'block', error: `Max ${BODY_MAX} characters.` };
    }
    if (safety.review.length || scam.review.length) {
        return {
            ok: false,
            verdict: 'review',
            text: text.trim(),
            error: 'We’re checking this message. It won’t appear until an admin approves it.',
        };
    }
    return { ok: true, verdict: 'allow', text: text.trim() };
}

/** Operators may post links. Severe language and scam packs still block. */
export function sanitizeAdminBody(raw) {
    const text = stripAdminHtml(raw);
    const scam = classifyScamContent(text);
    if (scam.block.length) {
        return { ok: false, verdict: 'block', error: "Couldn't post that." };
    }
    const safety = classifyUnsafeLanguage(text);
    if (safety.block.length) {
        return { ok: false, verdict: 'block', error: 'That language isn’t allowed. Please rewrite without swearing or slurs.' };
    }
    if (text.length > COMMUNITY_ADMIN_BODY_MAX) {
        return { ok: false, verdict: 'block', error: `Max ${COMMUNITY_ADMIN_BODY_MAX} characters.` };
    }
    return { ok: true, verdict: 'allow', text: text.trim() };
}

/** A quote is a snapshot. Keep a link that was already on the message. Drop a forged slur. */
function quoteSnapshot(raw) {
    const text = stripHtml(String(raw || '')).slice(0, 120);
    if (classifyUnsafeLanguage(text).block.length) return '';
    return text.trim();
}

function checkRate(key, windowMs, max) {
    const now = Date.now();
    const arr = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
        rateBuckets.set(key, arr);
        return false;
    }
    arr.push(now);
    rateBuckets.set(key, arr);
    return true;
}

function toBase64Url(obj) {
    const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
    return btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** Documented admin bypass. Messaging on this token makes RTDB score the caller as a user. */
const RTDB_ADMIN_SCOPE = 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

function rtdbAuthNote(email, status) {
    if (Number(status) !== 401 || !email) return '';
    return ` as ${email}`;
}

async function getGoogleAccessToken(clientEmail, privateKey, scope) {
    const header = { alg: 'RS256', typ: 'JWT' };
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        iss: clientEmail,
        scope: scope || RTDB_ADMIN_SCOPE,
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now,
    };
    const dataToSign = `${toBase64Url(header)}.${toBase64Url(payload)}`;
    const cleanKey = privateKey
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '')
        .replace(/"/g, '')
        .replace(/-----BEGIN PRIVATE KEY-----/gi, '')
        .replace(/-----END PRIVATE KEY-----/gi, '')
        .replace(/\s+/g, '');
    const binaryDer = Uint8Array.from(atob(cleanKey), (c) => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey(
        'pkcs8',
        binaryDer.buffer,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(dataToSign));
    const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
    const jwt = `${dataToSign}.${encodedSignature}`;
    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error_description || data.error || 'Google auth failed');
    return data.access_token;
}

/**
 * Session claims of an ID token that accounts:lookup has already accepted.
 * accounts:lookup returns the account, not how this session signed in, and a
 * leaked password on an operator email must not count as an operator.
 */
function idTokenSession(idToken) {
    try {
        const part = String(idToken || '').split('.')[1] || '';
        const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
        return {
            provider: String(payload?.firebase?.sign_in_provider || ''),
            emailVerified: payload?.email_verified === true,
        };
    } catch {
        return { provider: '', emailVerified: false };
    }
}

/** OPERATOR_SIGN_IN "google" (the default) requires a Google session; "any" is the rollout escape hatch. */
function operatorSessionOk(env, idToken) {
    if (!operatorSecondFactorOk(idToken)) return false;
    if (String(env?.OPERATOR_SIGN_IN || 'google').trim().toLowerCase() === 'any') return true;
    const session = idTokenSession(idToken);
    return session.provider === 'google.com' && session.emailVerified;
}

async function verifyIdToken(env, idToken) {
    const key = env.FIREBASE_WEB_API_KEY;
    if (!key) throw new Error('FIREBASE_WEB_API_KEY missing');
    const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
        }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Invalid token');
    const user = data.users?.[0];
    if (!user?.localId) throw new Error('Invalid token');
    const hasRealProvider = (user.providerUserInfo || []).some((p) =>
        ['password', 'google.com', 'apple.com', 'facebook.com', 'phone'].includes(p.providerId)
    );
    if (!hasRealProvider && !user.email) throw new Error('Sign in required');
    const email = user.email || null;
    return {
        uid: user.localId,
        email,
        displayName: user.displayName || null,
        photoURL: user.photoUrl || null,
        operator: ADMIN_EMAILS.has(String(email || '').trim().toLowerCase()) && operatorSessionOk(env, idToken),
    };
}

function isOperator(user) {
    return user?.operator === true;
}

export function hasFirebaseAdminEnv(env) {
    return !!(
        env?.FIREBASE_CLIENT_EMAIL
        && env?.FIREBASE_PRIVATE_KEY
        && String(env?.FIREBASE_DATABASE_URL || '').trim()
    );
}

function communityDiagnostics(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const phone = String(raw.phone || '').trim().slice(0, 60);
    const network = String(raw.network || '').trim().slice(0, 24);
    const signal = String(raw.signal || '').trim().slice(0, 24);
    const viewport = String(raw.viewport || '').trim().slice(0, 24);
    const out = {};
    if (phone) out.phone = phone;
    if (network) out.network = network;
    if (signal) out.signal = signal;
    if (/^\d{2,5}x\d{2,5}$/i.test(viewport)) out.viewport = viewport.toLowerCase();
    if (raw.captive === true) out.captive = true;
    return Object.keys(out).length ? out : null;
}

async function rtdbUserRequest(env, path, idToken, init) {
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!base) throw new Error('FIREBASE_DATABASE_URL missing');
    if (!idToken) throw new Error('Missing auth token');
    const clean = String(path || '').replace(/^\//, '');
    const url = `${base}/${clean}.json?auth=${encodeURIComponent(idToken)}`;
    return fetch(url, init);
}

async function rtdbWriteWithUserToken(env, path, value, idToken) {
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!base) throw new Error('FIREBASE_DATABASE_URL missing');
    if (!idToken) throw new Error('Missing auth token');
    const url = `${base}/${String(path || '').replace(/^\//, '')}.json?auth=${encodeURIComponent(idToken)}`;
    const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
    });
    if (!res.ok) {
        const t = await res.text();
        throw new Error(`RTDB write failed (${res.status}): ${t.slice(0, 200)}`);
    }
    return true;
}

async function rtdbWritePreferred(env, path, value, idToken) {
    if (hasFirebaseAdminEnv(env)) return rtdbWrite(env, path, value);
    return rtdbWriteWithUserToken(env, path, value, idToken);
}

/** Google OAuth `access_token` is the RTDB REST admin bypass. Bearer can be scored as a user. */
function rtdbJsonUrl(base, path, accessToken) {
    const cleanBase = String(base || '').replace(/\/$/, '');
    const cleanPath = String(path || '').replace(/^\//, '');
    const url = new URL(`${cleanBase}/${cleanPath}.json`);
    url.searchParams.set('access_token', accessToken);
    return url.toString();
}

async function rtdbWrite(env, path, value) {
    const email = env.FIREBASE_CLIENT_EMAIL;
    const key = env.FIREBASE_PRIVATE_KEY;
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!email || !key || !base) throw new Error('Firebase Admin env incomplete');
    const token = await getGoogleAccessToken(email, key);
    const res = await fetch(rtdbJsonUrl(base, path, token), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
    });
    if (!res.ok) {
        const t = await res.text();
        throw new Error(`RTDB write failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}: ${t.slice(0, 200)}`);
    }
    return true;
}

async function rtdbUpdate(env, updates) {
    const email = env.FIREBASE_CLIENT_EMAIL;
    const key = env.FIREBASE_PRIVATE_KEY;
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!email || !key || !base) throw new Error('Firebase Admin env incomplete');
    const token = await getGoogleAccessToken(email, key);
    const res = await fetch(rtdbJsonUrl(base, '', token), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
    });
    if (!res.ok) {
        const t = await res.text();
        throw new Error(`RTDB update failed (${res.status})${rtdbAuthNote(email, res.status)}: ${t.slice(0, 200)}`);
    }
    return true;
}

async function rtdbGet(env, path) {
    return rtdbQuery(env, path);
}

/** Stamp the account build onto a post only when the phone omitted it. One leaf read, and only on that write. */
async function postedAppVersion(env, uid, sent) {
    const given = String(sent || '').slice(0, 40);
    if (/^V\d+_/i.test(given)) return given;
    if (!uid || !isSafeRtdbKey(uid)) return given || null;
    try {
        const saved = await rtdbGet(env, `users/${uid}/appVersion`);
        const fromAccount = typeof saved === 'string' ? saved.trim().slice(0, 40) : '';
        if (/^V\d+_/i.test(fromAccount)) return fromAccount;
    } catch { /* a missing leaf stays blank */ }
    return given || null;
}

async function rtdbQuery(env, path, params = {}) {
    const email = env.FIREBASE_CLIENT_EMAIL;
    const key = env.FIREBASE_PRIVATE_KEY;
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!email || !key || !base) throw new Error('Firebase Admin env incomplete');
    const token = await getGoogleAccessToken(email, key);
    const url = new URL(rtdbJsonUrl(base, path, token));
    Object.entries(params || {}).forEach(([name, value]) => {
        if (value != null && value !== '') url.searchParams.set(name, String(value));
    });
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`RTDB read failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}`);
    return res.json();
}

async function rtdbDelete(env, path) {
    const email = env.FIREBASE_CLIENT_EMAIL;
    const key = env.FIREBASE_PRIVATE_KEY;
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    const token = await getGoogleAccessToken(email, key);
    const res = await fetch(rtdbJsonUrl(base, path, token), { method: 'DELETE' });
    if (!res.ok) throw new Error(`RTDB delete failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}`);
}

function createRtdbClient(env) {
    const email = env.FIREBASE_CLIENT_EMAIL;
    const key = env.FIREBASE_PRIVATE_KEY;
    const base = String(env.FIREBASE_DATABASE_URL || '').replace(/\/$/, '');
    if (!email || !key || !base) throw new Error('Firebase Admin env incomplete');
    let tokenPromise;
    const token = () => {
        if (!tokenPromise) tokenPromise = getGoogleAccessToken(email, key);
        return tokenPromise;
    };
    const request = async (path, init = {}) => {
        const authToken = await token();
        return fetch(rtdbJsonUrl(base, path, authToken), init);
    };
    return {
        async get(path, withEtag = false) {
            const res = await request(path, {
                headers: withEtag ? { 'X-Firebase-ETag': 'true' } : {},
            });
            if (!res.ok) throw new Error(`RTDB read failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}`);
            return {
                value: await res.json(),
                etag: res.headers.get('ETag'),
            };
        },
        async put(path, value, ifMatch = null) {
            const headers = { 'Content-Type': 'application/json' };
            if (ifMatch) headers['If-Match'] = ifMatch;
            const res = await request(path, {
                method: 'PUT',
                headers,
                body: JSON.stringify(value),
            });
            if (res.status === 412) return { matched: false };
            if (!res.ok) {
                const text = await res.text();
                throw new Error(`RTDB conditional write failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}: ${text.slice(0, 160)}`);
            }
            return { matched: true };
        },
        async del(path) {
            const res = await request(path, { method: 'DELETE' });
            if (!res.ok) {
                const text = await res.text();
                throw new Error(`RTDB delete failed (${res.status}) at ${path}${rtdbAuthNote(email, res.status)}: ${text.slice(0, 200)}`);
            }
            return { matched: true };
        },
    };
}

async function pruneInvalidPushSubscriptions(rtdb, invalid) {
    const deviceIds = [...new Set(invalid.flatMap((result) => result.entry?.deviceIds || []))]
        .filter((deviceId) => isSafeRtdbKey(deviceId));
    let pruned = 0;
    await Promise.all(deviceIds.map(async (deviceId) => {
        const path = `push_subscriptions/${deviceId}`;
        try {
            if (typeof rtdb.del === 'function') await rtdb.del(path);
            else await rtdb.put(path, null);
            pruned += 1;
        } catch (error) {
            console.log(JSON.stringify({
                event: 'push_subscription_prune_failed',
                deviceId,
                error: String(error?.message || error).slice(0, 200),
            }));
        }
    }));
    return pruned;
}

function johannesburgParts(ts) {
    const d = new Date(Number(ts) + JOHANNESBURG_OFFSET_MS);
    return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
        day: d.getUTCDate(),
        weekday: d.getUTCDay(),
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
    };
}

function johannesburgTimestamp(year, month, day, hour = 0, minute = 0, second = 0, ms = 0) {
    return Date.UTC(year, month, day, hour, minute, second, ms) - JOHANNESBURG_OFFSET_MS;
}

function parseTimeOfDay(value, fallback = '06:00') {
    const [rawHour, rawMinute] = String(value || fallback).split(':');
    return {
        hour: Math.max(0, Math.min(23, parseInt(rawHour, 10) || 0)),
        minute: Math.max(0, Math.min(59, parseInt(rawMinute, 10) || 0)),
    };
}

function normalizeWeekdays(value) {
    return Array.from(new Set((Array.isArray(value) ? value : [])
        .map(Number)
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))).sort((a, b) => a - b);
}

function endOfJohannesburgDay(ts) {
    const p = johannesburgParts(ts);
    return johannesburgTimestamp(p.year, p.month, p.day, 23, 59, 59, 999);
}

function endOfJohannesburgMonth(ts) {
    const p = johannesburgParts(ts);
    return johannesburgTimestamp(p.year, p.month + 1, 0, 23, 59, 59, 999);
}

function untilTimestamp(value) {
    if (value == null || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
    const raw = String(value).trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
        return johannesburgTimestamp(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
    }
    const parsed = new Date(raw).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
}

function capRun(ts, untilAt) {
    const next = Number(ts) || 0;
    const cap = untilTimestamp(untilAt);
    return next && (!cap || next <= cap) ? next : 0;
}

function nextWeeklyRun(job, fromTs) {
    const weekdays = normalizeWeekdays(job.weekdays);
    if (!weekdays.length) return 0;
    const { hour, minute } = parseTimeOfDay(job.timeOfDay, '06:00');
    const start = johannesburgParts(fromTs);
    for (let offset = 0; offset < 8; offset += 1) {
        const midnight = johannesburgTimestamp(start.year, start.month, start.day + offset);
        const candidateParts = johannesburgParts(midnight);
        const candidate = johannesburgTimestamp(
            candidateParts.year,
            candidateParts.month,
            candidateParts.day,
            hour,
            minute
        );
        if (weekdays.includes(candidateParts.weekday) && candidate > fromTs) return candidate;
    }
    return 0;
}

function nextMonthlyRun(job, fromTs) {
    const monthDay = Math.max(1, Math.min(31, parseInt(job.monthDay, 10) || 1));
    const { hour, minute } = parseTimeOfDay(job.timeOfDay, '08:00');
    const start = johannesburgParts(fromTs);
    for (let offset = 0; offset < 14; offset += 1) {
        const monthStart = new Date(Date.UTC(start.year, start.month + offset, 1));
        const year = monthStart.getUTCFullYear();
        const month = monthStart.getUTCMonth();
        const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const candidate = johannesburgTimestamp(year, month, Math.min(monthDay, daysInMonth), hour, minute);
        if (candidate > fromTs) return candidate;
    }
    return 0;
}

export function computeScheduledAlertNextRun(job, fromTs) {
    const frequency = job?.frequency || 'once';
    const from = Number(fromTs) || 0;
    if (!from || frequency === 'once') return 0;
    if (frequency === 'weekly' && normalizeWeekdays(job.weekdays).length) {
        return capRun(nextWeeklyRun(job, from), job.untilAt);
    }
    if (frequency === 'monthly') return capRun(nextMonthlyRun(job, from), job.untilAt);
    if (frequency === 'hourly') return capRun(from + 60 * 60 * 1000, job.untilAt);
    if (frequency === 'daily') {
        const p = johannesburgParts(from);
        return capRun(
            johannesburgTimestamp(p.year, p.month, p.day + 1, p.hour, p.minute),
            job.untilAt
        );
    }
    if (frequency === 'weekdays') {
        let cursor = from;
        for (let i = 0; i < 10; i += 1) {
            const p = johannesburgParts(cursor);
            cursor = johannesburgTimestamp(p.year, p.month, p.day + 1, p.hour, p.minute);
            const nextParts = johannesburgParts(cursor);
            if (nextParts.weekday !== 0 && nextParts.weekday !== 6) return capRun(cursor, job.untilAt);
        }
    }
    if (frequency === 'weekly') return capRun(from + 7 * 24 * 60 * 60 * 1000, job.untilAt);
    return 0;
}

export function scheduledAlertExpiresAt(runAt, job) {
    const notice = job?.notice && typeof job.notice === 'object' ? job.notice : {};
    if (job?.expireMode === 'month_end') return endOfJohannesburgMonth(runAt);
    if (job?.expireMode === 'end_of_day') return endOfJohannesburgDay(runAt);
    if (job?.expireMode === 'absolute') {
        const absolute = Number(notice.expiresAt || job.expiresAt || 0);
        if (absolute) return absolute;
    }
    const duration = Number(notice.expiresInMs != null ? notice.expiresInMs : job?.expiresInMs) || 0;
    return duration > 0 ? runAt + duration : endOfJohannesburgDay(runAt);
}

export function planScheduledAlertRun(job, now) {
    let cursor = Number(job?.nextRunAt || 0);
    if (!cursor || cursor > now) return { due: false, nextRunAt: cursor, staleSkipped: 0 };
    let occurrenceAt = 0;
    let staleSkipped = 0;
    for (let guard = 0; cursor && cursor <= now && guard < 10000; guard += 1) {
        if (scheduledAlertExpiresAt(cursor, job) > now) {
            if (occurrenceAt) staleSkipped += 1;
            occurrenceAt = cursor;
        } else {
            staleSkipped += 1;
        }
        cursor = computeScheduledAlertNextRun(job, cursor);
    }
    return {
        due: true,
        occurrenceAt,
        nextRunAt: cursor,
        staleSkipped,
        finished: !cursor,
    };
}

function stableHash(value) {
    let hash = 2166136261;
    for (const char of String(value)) {
        hash ^= char.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

export function scheduledNoticeId(scheduleId, occurrenceAt) {
    return `sched_${Number(occurrenceAt).toString(36)}_${stableHash(scheduleId)}`;
}

function scheduledTargets(job) {
    const values = Array.isArray(job?.targets) && job.targets.length ? job.targets : [job?.target];
    return Array.from(new Set(values.map((target) => String(target || '').trim()).filter(isSafeRtdbKey)));
}

function noticeLooksLikeRecord(value) {
    const poll = value?.poll;
    return !!(value && typeof value === 'object' && (
        value.message || value.text || value.severity || value.imageUrls || value.imageUrl
        || (poll && typeof poll === 'object' && (poll.active || poll.question || poll.optionA || poll.optionB))
    ));
}

function listNotices(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.filter((item) => item && typeof item === 'object');
    const children = Object.entries(node)
        .filter(([key, value]) => key !== 'reactions' && noticeLooksLikeRecord(value))
        .map(([key, value]) => ({ ...value, id: value.id || key }));
    if (children.length) return children;
    return (node.message || node.text || node.id || node.imageUrls || node.imageUrl || noticeLooksLikeRecord(node)) ? [node] : [];
}

function scheduledPollClosesAt(runAt, job, expiresAt) {
    const poll = job?.notice?.poll;
    if (!poll || poll.active === false) return 0;
    const exp = Number(expiresAt) || 0;
    const closesInMs = Number(poll.closesInMs);
    if (Number.isFinite(closesInMs) && closesInMs > 0) {
        const until = Number(runAt) + closesInMs;
        return exp > 0 && until > exp ? exp : until;
    }
    const explicit = Number(poll.closesAt);
    if (Number.isFinite(explicit) && explicit > 0) {
        return exp > 0 && explicit > exp ? exp : explicit;
    }
    return exp;
}

async function writePollVoteMeta(rtdb, payload) {
    if (!payload?.id || !payload.poll || payload.poll.active === false) return;
    const closesAt = Number(payload.poll.closesAt) || Number(payload.expiresAt) || 0;
    const allowMultiple = !!payload.poll.allowMultiple;
    if (!closesAt && !allowMultiple) return;
    const meta = {};
    if (closesAt) meta.closesAt = closesAt;
    if (allowMultiple) meta.allowMultiple = true;
    await rtdb.put(`polls/${payload.id}/_meta`, meta);
}

function noticesMeta(notices, now) {
    const live = notices.filter((notice) => !Number(notice.expiresAt) || Number(notice.expiresAt) > now);
    const timestamp = (notice) => Number(notice.postedAt || notice.timestamp || 0);
    const latest = live.slice().sort((a, b) => timestamp(b) - timestamp(a))[0] || null;
    const critical = live.filter((notice) => notice.severity === 'critical')
        .sort((a, b) => timestamp(b) - timestamp(a))[0] || null;
    const rank = { critical: 3, warning: 2, info: 1 };
    const latestSeverity = live.reduce(
        (best, notice) => (rank[notice.severity] || 0) > (rank[best] || 0) ? notice.severity : best,
        'info'
    );
    return {
        latestId: latest?.id || null,
        latestAt: latest ? timestamp(latest) : 0,
        latestCriticalAt: critical ? timestamp(critical) : 0,
        latestSeverity,
        liveCount: live.length,
    };
}

async function publishScheduledNotice(rtdb, target, payload, now) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const current = await rtdb.get(`notices/${target}`, true);
        const listed = listNotices(current.value);
        const legacy = current.value && (current.value.message || current.value.text) && listed.length === 1;
        const nextNode = legacy
            ? { [String(listed[0].id || 'legacy')]: listed[0], [payload.id]: payload }
            : { ...(current.value && typeof current.value === 'object' ? current.value : {}), [payload.id]: payload };
        const written = await rtdb.put(`notices/${target}`, nextNode, current.etag);
        if (!written.matched) continue;
        const nextList = listNotices(nextNode);
        await rtdb.put(`notices_meta/${target}`, noticesMeta(nextList, now));
        return;
    }
    throw new Error(`Could not publish ${target} after concurrent updates`);
}

function claimId() {
    return crypto.randomUUID();
}

async function processScheduledJob(env, rtdb, scheduleId, now, leaseMs) {
    const current = await rtdb.get(`notices_scheduled/${scheduleId}`, true);
    const job = current.value;
    if (!job || job.enabled === false || !job.notice) return { state: 'ignored' };
    const plan = planScheduledAlertRun(job, now);
    if (!plan.due) return { state: 'pending' };
    if (!plan.occurrenceAt) {
        const nextJob = plan.finished ? null : {
            ...job,
            nextRunAt: plan.nextRunAt,
            lastSkippedAt: now,
            staleSkipped: Number(job.staleSkipped || 0) + plan.staleSkipped,
        };
        const advanced = await rtdb.put(`notices_scheduled/${scheduleId}`, nextJob, current.etag);
        return { state: advanced.matched ? 'stale' : 'contended', staleSkipped: plan.staleSkipped };
    }
    if (job.processing?.leaseUntil > now) return { state: 'contended' };
    const targets = scheduledTargets(job);
    if (!targets.length) return { state: 'invalid' };
    const token = claimId();
    const noticeId = scheduledNoticeId(scheduleId, plan.occurrenceAt);
    const claimedJob = {
        ...job,
        processing: {
            token,
            occurrenceAt: plan.occurrenceAt,
            noticeId,
            claimedAt: now,
            leaseUntil: now + leaseMs,
        },
    };
    const claimed = await rtdb.put(`notices_scheduled/${scheduleId}`, claimedJob, current.etag);
    if (!claimed.matched) return { state: 'contended' };

    const notice = { ...job.notice };
    delete notice.expiresInMs;
    if (notice.poll && typeof notice.poll === 'object') {
        notice.poll = { ...notice.poll };
        delete notice.poll.closesInMs;
    }
    const expiresAt = scheduledAlertExpiresAt(plan.occurrenceAt, job);
    const payload = {
        ...notice,
        id: noticeId,
        postedAt: plan.occurrenceAt,
        expiresAt,
    };
    if (payload.poll && payload.poll.active) {
        const closesAt = scheduledPollClosesAt(plan.occurrenceAt, job, expiresAt);
        if (closesAt) payload.poll.closesAt = closesAt;
    }
    const failures = [];
    for (const target of targets) {
        try {
            await publishScheduledNotice(rtdb, target, payload, now);
            try { await storeNoticeCard(env, target, payload, false); } catch { /* the archive can still keep the card */ }
        } catch (error) {
            failures.push({ target, error: error?.message || 'Publish failed' });
        }
    }
    if (!failures.length && payload.poll && payload.poll.active) {
        try {
            await writePollVoteMeta(rtdb, payload);
        } catch (error) {
            failures.push({ target: 'polls', error: error?.message || 'Poll meta failed' });
        }
    }
    if (failures.length) return { state: 'failed', noticeId, failures };

    const latest = await rtdb.get(`notices_scheduled/${scheduleId}`, true);
    if (latest.value?.processing?.token !== token) return { state: 'contended', noticeId };
    const completedJob = plan.finished ? null : {
        ...latest.value,
        nextRunAt: plan.nextRunAt,
        lastRunAt: now,
        lastOccurrenceAt: plan.occurrenceAt,
        lastNoticeId: noticeId,
        staleSkipped: Number(job.staleSkipped || 0) + plan.staleSkipped,
    };
    if (completedJob) delete completedJob.processing;
    const completed = await rtdb.put(`notices_scheduled/${scheduleId}`, completedJob, latest.etag);
    return { state: completed.matched ? 'published' : 'contended', noticeId, targets: targets.length };
}

export async function runScheduledAlerts(env, options = {}) {
    const now = Number(options.now ?? Date.now());
    const rtdb = options.rtdb || createRtdbClient(env);
    const leaseMs = Number(env.ALERT_CLAIM_LEASE_MS || DEFAULT_CLAIM_LEASE_MS);
    const tree = (await rtdb.get('notices_scheduled')).value;
    const results = [];
    for (const scheduleId of Object.keys(tree || {}).sort()) {
        try {
            results.push({ scheduleId, ...(await processScheduledJob(env, rtdb, scheduleId, now, leaseMs)) });
        } catch (error) {
            results.push({ scheduleId, state: 'failed', error: error?.message || 'Unknown failure' });
        }
    }
    const summary = {
        at: now,
        checked: results.length,
        published: results.filter((item) => item.state === 'published').length,
        staleSkipped: results.reduce((sum, item) => sum + Number(item.staleSkipped || 0), 0),
        failed: results.filter((item) => item.state === 'failed').length,
        contended: results.filter((item) => item.state === 'contended').length,
        results,
    };
    try {
        await rtdb.put('notices_scheduler_status', summary);
    } catch (error) {
        console.error('Scheduled alert status write failed', error);
    }
    return summary;
}

function qaStatusText(value, max) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** GitHub runs the scanner. This only stores the small summary operators read. */
export async function acceptScheduleQaStatus(env, body, options = {}) {
    const errors = Number(body?.errors);
    const warnings = Number(body?.warnings);
    const sheets = Number(body?.sheets);
    const at = Number(body?.at) || Date.now();
    if (!Number.isFinite(errors) || errors < 0 || errors > 100000) throw new Error('Bad error count');
    if (!Number.isFinite(warnings) || warnings < 0 || warnings > 100000) throw new Error('Bad warning count');
    const summary = {
        errors: Math.floor(errors),
        warnings: Math.floor(warnings),
        sheets: Number.isFinite(sheets) && sheets >= 0 ? Math.floor(sheets) : 0,
        at,
        lines: qaStatusText(body?.lines, 900),
    };
    const rtdb = options.rtdb || createRtdbClient(env);
    await rtdb.put('schedule_qa_status', summary);
    return summary;
}

function cronSecret(env) {
    return String(env?.ALERT_CRON_SECRET || env?.TTL_WIPE_SECRET || env?.CRON_SECRET || '').trim();
}

function cronSecretOk(request, env) {
    const expected = cronSecret(env);
    if (!expected) return false;
    const header = String(request.headers.get('X-Cron-Secret') || '').trim();
    return header.length > 0 && header === expected;
}

const GITHUB_ACTIONS_OIDC_ISS = 'https://token.actions.githubusercontent.com';
const GITHUB_ACTIONS_OIDC_AUD = 'nexttrain-community';
const GITHUB_ACTIONS_OIDC_REPO = 'enock-elk/next-train-astro';
const GITHUB_ACTIONS_OIDC_WORKFLOW = 'enock-elk/next-train-astro/.github/workflows/scheduled-alerts.yml';
const GITHUB_ACTIONS_OIDC_QA_WORKFLOW = 'enock-elk/next-train-astro/.github/workflows/scheduled-schedule-qa.yml';

function decodeJwtPart(part) {
    const pad = '='.repeat((4 - (part.length % 4)) % 4);
    const b64 = `${part}${pad}`.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64));
}

function jwtSignatureBytes(part) {
    const pad = '='.repeat((4 - (part.length % 4)) % 4);
    const b64 = `${part}${pad}`.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

export async function verifyGithubActionsOidc(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) throw new Error('Invalid OIDC token');
    const header = decodeJwtPart(parts[0]);
    const payload = decodeJwtPart(parts[1]);
    if (header.alg !== 'RS256') throw new Error('OIDC alg must be RS256');
    const now = Math.floor(Date.now() / 1000);
    if (Number(payload.exp || 0) <= now) throw new Error('OIDC token expired');
    if (Number(payload.nbf || 0) > now + 30) throw new Error('OIDC token not yet valid');
    if (payload.iss !== GITHUB_ACTIONS_OIDC_ISS) throw new Error('OIDC issuer mismatch');
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.includes(GITHUB_ACTIONS_OIDC_AUD)) throw new Error('OIDC audience mismatch');
    if (payload.repository !== GITHUB_ACTIONS_OIDC_REPO) throw new Error('OIDC repository mismatch');
    const workflow = String(payload.job_workflow_ref || payload.workflow_ref || '');
    const allowedWorkflows = [GITHUB_ACTIONS_OIDC_WORKFLOW, GITHUB_ACTIONS_OIDC_QA_WORKFLOW];
    if (!allowedWorkflows.some((ref) => workflow.startsWith(`${ref}@`))) throw new Error('OIDC workflow mismatch');
    const jwksRes = await fetch(`${GITHUB_ACTIONS_OIDC_ISS}/.well-known/jwks`);
    if (!jwksRes.ok) throw new Error('OIDC JWKS unavailable');
    const jwks = await jwksRes.json();
    const jwk = (jwks.keys || []).find((key) => key.kid === header.kid);
    if (!jwk) throw new Error('OIDC key not found');
    const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
    );
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, jwtSignatureBytes(parts[2]), data);
    if (!ok) throw new Error('OIDC signature mismatch');
    return payload;
}

async function githubActionsOidcOk(request) {
    const auth = request.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return false;
    try {
        await verifyGithubActionsOidc(auth.slice(7).trim());
        return true;
    } catch (error) {
        console.warn('GitHub Actions OIDC rejected', error?.message || error);
        return false;
    }
}

async function cronAuthorized(request, env) {
    if (cronSecretOk(request, env)) return true;
    return githubActionsOidcOk(request);
}

async function requireAdmin(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return { error: 'Missing Authorization', status: 401 };
    try {
        const user = await verifyIdToken(env, authHeader.slice(7).trim());
        if (!isOperator(user)) {
            return { error: 'Forbidden', status: 403 };
        }
        return { user };
    } catch (error) {
        return { error: error?.message || 'Unauthorized', status: 401 };
    }
}

const PUSH_REGIONS = new Set(['GP', 'WC', 'KZN', 'EC']);
const PUSH_CATEGORIES = new Set(['incidents', 'delays', 'community', 'nearby', 'feedback']);
const PUSH_ICON_URL = 'https://nexttrain.co.za/icons/notification-icon.png';
const PUSH_BADGE_URL = 'https://nexttrain.co.za/icons/notification-badge.png';
const MAX_PUSH_RECIPIENTS = 500;

function pushText(value, max) {
    return stripHtml(value).slice(0, max).trim();
}

function normalizePushLink(raw) {
    const fallback = 'https://nexttrain.co.za/';
    const value = String(raw || fallback).trim();
    let url;
    try {
        url = new URL(value, fallback);
    } catch {
        throw new Error('Invalid notification link');
    }
    const host = url.hostname.toLowerCase();
    const allowed = host === 'nexttrain.co.za'
        || host === 'www.nexttrain.co.za'
        || host === 'lab.nexttrain.co.za'
        || host === 'enock-elk.github.io'
        || host.endsWith('.next-train-lab.pages.dev');
    if (url.protocol !== 'https:' || !allowed) throw new Error('Notification link must open Next Train');
    return url.href;
}

function subscriptionIdList(subscription, field) {
    const raw = subscription?.[field];
    if (Array.isArray(raw)) return raw.map(String);
    return Object.values(raw || {}).map(String);
}

export function subscriptionAllowsCategory(subscription, category) {
    const key = PUSH_CATEGORIES.has(category) ? category : 'incidents';
    const cats = subscription?.categories;
    if (!cats || typeof cats !== 'object') return key === 'incidents' || key === 'delays';
    return cats[key] === true;
}

export function normalizePushRequest(raw = {}) {
    const title = pushText(raw.title, 80);
    const body = pushText(raw.body, 180);
    if (!title) throw new Error('Notification title is required');
    if (!body) throw new Error('Notification message is required');
    const audience = ['all', 'region', 'route', 'pinned', 'user'].includes(raw.audience) ? raw.audience : 'all';
    const target = String(raw.target || '').trim();
    if (audience === 'region' && !PUSH_REGIONS.has(target)) throw new Error('Choose a valid region');
    if ((audience === 'route' || audience === 'pinned') && !isSafeRtdbKey(target)) throw new Error('Choose a valid route');
    if (audience === 'user' && !isSafeRtdbKey(target)) throw new Error('Choose a valid user');
    const category = PUSH_CATEGORIES.has(raw.category) ? raw.category : 'incidents';
    const environment = raw.environment === 'lab' ? 'lab' : 'production';
    const ttlSec = Math.min(86_400, Math.max(60, Math.round(Number(raw.ttlSec) || 3600)));
    return {
        title,
        body,
        audience,
        target: audience === 'all' ? 'all' : target,
        category,
        environment,
        lab: environment === 'lab',
        urgency: raw.urgency === 'high' ? 'high' : 'normal',
        ttlSec,
        link: normalizePushLink(raw.link),
        dryRun: raw.dryRun === true,
    };
}

export function pushSubscriptionMatches(subscription, request) {
    if (!subscription || subscription.enabled === false) return false;
    if (typeof subscription.token !== 'string' || subscription.token.length < 11) return false;
    if ((subscription.lab === true) !== request.lab) return false;
    if (!subscriptionAllowsCategory(subscription, request.category || 'incidents')) return false;
    if (request.audience === 'all') return true;
    if (request.audience === 'region') return subscription.region === request.target;
    if (request.audience === 'user') {
        const target = String(request.target || '');
        return String(subscription.accountUid || '') === target || String(subscription.uid || '') === target;
    }
    if (request.audience === 'pinned') {
        return subscriptionIdList(subscription, 'pinnedRouteIds').includes(String(request.target || ''));
    }
    return subscriptionIdList(subscription, 'routeIds').includes(String(request.target || ''));
}

export function pushNotificationTag(request) {
    const category = PUSH_CATEGORIES.has(request?.category) ? request.category : 'incidents';
    return `nt-push-${category}`;
}

export function buildFcmMessage(registrationId, request, tag = pushNotificationTag(request), registrationType = 'token') {
    return {
        [registrationType === 'fid' ? 'fid' : 'token']: registrationId,
        notification: {
            title: request.title,
            body: request.body,
        },
        data: {
            audience: request.audience,
            target: request.target,
            category: request.category || 'incidents',
            environment: request.environment,
            link: request.link,
        },
        webpush: {
            headers: {
                TTL: String(request.ttlSec),
                Urgency: request.urgency,
            },
            notification: {
                icon: PUSH_ICON_URL,
                badge: PUSH_BADGE_URL,
                tag,
            },
            fcm_options: {
                link: request.link,
            },
        },
    };
}

function invalidFcmToken(data) {
    const status = String(data?.error?.status || '');
    const details = Array.isArray(data?.error?.details) ? data.error.details : [];
    return status === 'NOT_FOUND'
        || details.some((detail) => ['UNREGISTERED', 'INVALID_ARGUMENT'].includes(detail?.errorCode));
}

async function sendOneFcm(env, accessToken, registrationId, request, registrationType = 'token') {
    const projectId = String(env.FIREBASE_PROJECT_ID || '').trim();
    if (!projectId) throw new Error('FIREBASE_PROJECT_ID missing');
    const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                message: buildFcmMessage(
                    registrationId,
                    request,
                    pushNotificationTag(request),
                    registrationType
                ),
            }),
        }
    );
    let data = null;
    try { data = await response.json(); } catch { /* bounded FCM response may be empty */ }
    return { ok: response.ok, status: response.status, data, invalid: !response.ok && invalidFcmToken(data) };
}

export async function deliverPushNotifications(env, raw, options = {}) {
    const request = normalizePushRequest(raw);
    const rtdb = options.rtdb || createRtdbClient(env);
    const tree = (await rtdb.get('push_subscriptions')).value || {};
    const matched = Object.entries(tree)
        .filter(([, subscription]) => pushSubscriptionMatches(subscription, request));
    const byToken = new Map();
    for (const [deviceId, subscription] of matched) {
        if (!byToken.has(subscription.token)) {
            byToken.set(subscription.token, { deviceIds: [deviceId], subscription });
        } else {
            byToken.get(subscription.token).deviceIds.push(deviceId);
        }
    }
    const recipients = [...byToken.values()];
    const limited = recipients.slice(0, MAX_PUSH_RECIPIENTS);
    if (request.dryRun) {
        return {
            dryRun: true,
            subscribers: Object.keys(tree).length,
            matched: recipients.length,
            attempted: 0,
            sent: 0,
            failed: 0,
            invalid: 0,
            pruned: 0,
            truncated: Math.max(0, recipients.length - limited.length),
        };
    }

    const accessToken = options.sendOne
        ? null
        : await getGoogleAccessToken(env.FIREBASE_CLIENT_EMAIL, env.FIREBASE_PRIVATE_KEY, FCM_SCOPE);
    const sendOne = options.sendOne
        || ((registrationId, subscription) => (
            sendOneFcm(env, accessToken, registrationId, request, subscription.registrationType)
        ));
    const results = [];
    for (let i = 0; i < limited.length; i += 40) {
        const batch = limited.slice(i, i + 40);
        const settled = await Promise.all(batch.map(async (entry) => {
            try {
                return {
                    entry,
                    ...(await sendOne(entry.subscription.token, entry.subscription, request)),
                };
            } catch (error) {
                return { entry, ok: false, status: 0, error: error?.message || 'FCM send failed' };
            }
        }));
        results.push(...settled);
    }
    const invalid = results.filter((result) => result.invalid);
    const pruned = await pruneInvalidPushSubscriptions(rtdb, invalid);
    const sent = results.filter((result) => result.ok).length;
    const firstFail = results.find((result) => !result.ok);
    const sampleError = firstFail
        ? String(
            firstFail.data?.error?.message
            || firstFail.data?.error?.status
            || firstFail.error
            || (firstFail.status ? `HTTP ${firstFail.status}` : 'FCM send failed')
        ).slice(0, 180)
        : '';
    return {
        dryRun: false,
        subscribers: Object.keys(tree).length,
        matched: recipients.length,
        attempted: results.length,
        sent,
        failed: results.length - sent,
        invalid: invalid.length,
        pruned,
        truncated: Math.max(0, recipients.length - limited.length),
        sampleError,
    };
}

async function handlePushNotificationsAdmin(request, env) {
    const auth = await requireAdmin(request, env);
    if (auth.error) return json(env, request, auth.status, { ok: false, error: auth.error });
    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    try {
        const result = await deliverPushNotifications(env, body);
        console.log(JSON.stringify({
            event: 'admin_push_notification',
            admin: auth.user.email,
            audience: body.audience || 'all',
            target: body.target || 'all',
            ...result,
        }));
        return json(env, request, 200, { ok: true, ...result });
    } catch (error) {
        return json(env, request, 400, { ok: false, error: error?.message || 'Notification send failed' });
    }
}

async function handleScheduledAlertsAdmin(request, env) {
    const auth = await requireAdmin(request, env);
    if (auth.error) return json(env, request, auth.status, { ok: false, error: auth.error });
    const rtdb = createRtdbClient(env);
    if (request.method === 'POST') {
        const result = await runScheduledAlerts(env, { rtdb });
        return json(env, request, 200, { ok: true, ...result });
    }
    const [status, schedules] = await Promise.all([
        rtdb.get('notices_scheduler_status'),
        rtdb.get('notices_scheduled'),
    ]);
    const jobs = Object.values(schedules.value || {});
    const now = Date.now();
    return json(env, request, 200, {
        ok: true,
        status: status.value || null,
        queue: {
            total: jobs.length,
            enabled: jobs.filter((job) => job?.enabled !== false).length,
            due: jobs.filter((job) => job?.enabled !== false && Number(job?.nextRunAt || 0) <= now).length,
            processing: jobs.filter((job) => Number(job?.processing?.leaseUntil || 0) > now).length,
        },
    });
}

function newId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const ALERT_IMAGE_MAX = 4 * 1024 * 1024;
const MEDIA_FILE_MAX = 5 * 1024 * 1024;

function sniffAlertImage(bytes) {
    if (!bytes || bytes.length < 12) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { ext: 'png', type: 'image/png' };
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { ext: 'gif', type: 'image/gif' };
    if (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
        return { ext: 'webp', type: 'image/webp' };
    }
    return null;
}

async function handleAlertImageUpload(request, env) {
    if (!env.ALERT_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Alert image storage is not ready yet.' });
    }
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    let user;
    try {
        user = await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    if (!isOperator(user)) {
        return json(env, request, 403, { ok: false, error: 'Operators only.' });
    }
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > ALERT_IMAGE_MAX) {
        return json(env, request, 413, { ok: false, error: 'Photo is too large. Max 4MB.' });
    }
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > ALERT_IMAGE_MAX) {
        return json(env, request, 413, { ok: false, error: 'Photo is too large. Max 4MB.' });
    }
    const sniff = sniffAlertImage(buf);
    if (!sniff) {
        return json(env, request, 400, { ok: false, error: 'Use a JPEG, PNG, GIF, or WebP photo.' });
    }
    const file = `${newId('img')}.${sniff.ext}`;
    await env.ALERT_IMAGES.put(`alerts/${file}`, buf, {
        httpMetadata: { contentType: sniff.type },
    });
    const origin = new URL(request.url).origin;
    return json(env, request, 200, { ok: true, url: `${origin}/alerts/${file}` });
}

const MASS_FILE_MAX = 5 * 1024 * 1024;
const OFFICE_TYPE = {
    doc: 'application/msword',
    xls: 'application/vnd.ms-excel',
    ppt: 'application/vnd.ms-powerpoint',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function sniffMassDocument(bytes, extHint) {
    if (!bytes || bytes.length < 4) return null;
    const hint = String(extHint || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
        if (hint && hint !== 'pdf') return null;
        return { ext: 'pdf', type: 'application/pdf' };
    }
    const ole = bytes.length >= 8
        && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0
        && bytes[4] === 0xA1 && bytes[5] === 0xB1 && bytes[6] === 0x1A && bytes[7] === 0xE1;
    if (ole) {
        if (hint !== 'doc' && hint !== 'xls' && hint !== 'ppt') return null;
        return { ext: hint, type: OFFICE_TYPE[hint] };
    }
    const zip = bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04;
    if (!zip) return null;
    const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 8192)));
    let ext = '';
    if (text.includes('word/')) ext = 'docx';
    else if (text.includes('xl/')) ext = 'xlsx';
    else if (text.includes('ppt/')) ext = 'pptx';
    if (!ext || (hint && hint !== ext)) return null;
    return { ext, type: OFFICE_TYPE[ext] };
}

function safeDownloadName(raw, ext) {
    let name = String(raw || '').replace(/[\r\n"]/g, ' ').replace(/[^\w.\- ()]/g, '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > 80) name = `document.${ext}`;
    if (!name.toLowerCase().endsWith(`.${ext}`)) name = `${name}.${ext}`;
    return name;
}

function applyStoredFileHeaders(headers, obj) {
    headers.set('X-Content-Type-Options', 'nosniff');
    const value = String(obj?.httpMetadata?.contentDisposition || '');
    if (/^inline; filename="[A-Za-z0-9._ ()-]{1,90}"$/.test(value)) {
        headers.set('Content-Disposition', value);
    }
}

async function handlePublicDocumentUpload(request, env, spec) {
    const bucket = env[spec.binding];
    if (!bucket) {
        return json(env, request, 503, { ok: false, error: 'File storage is not ready yet.' });
    }
    const gate = await requireOperator(request, env);
    if (gate.response) return gate.response;
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > MASS_FILE_MAX) {
        return json(env, request, 413, { ok: false, error: 'File is too large. Max 5MB.' });
    }
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > MASS_FILE_MAX) {
        return json(env, request, 413, { ok: false, error: 'File is too large. Max 5MB.' });
    }
    const sniff = sniffMassDocument(buf, request.headers.get('X-Document-Ext'));
    if (!sniff) {
        return json(env, request, 400, { ok: false, error: 'Use a PDF, Word, Excel, or PowerPoint file.' });
    }
    const file = `doc_${crypto.randomUUID().replace(/-/g, '')}.${sniff.ext}`;
    const downloadName = safeDownloadName(request.headers.get('X-File-Name'), sniff.ext);
    await bucket.put(spec.key(file), buf, {
        httpMetadata: {
            contentType: sniff.type,
            contentDisposition: `inline; filename="${downloadName}"`,
        },
    });
    const origin = new URL(request.url).origin;
    return json(env, request, 200, { ok: true, url: spec.url(origin, file) });
}

async function requireOperator(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return { response: json(env, request, 401, { ok: false, error: 'Missing Authorization' }) };
    }
    let user;
    try {
        user = await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        return { response: json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' }) };
    }
    if (!isOperator(user)) {
        return { response: json(env, request, 403, { ok: false, error: 'Operators only.' }) };
    }
    return { user };
}

async function readImageBytes(response) {
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > ALERT_IMAGE_MAX) return { error: 'too-large', size: declared };
    const buf = new Uint8Array(await response.arrayBuffer());
    if (!buf.length || buf.length > ALERT_IMAGE_MAX) return { error: 'too-large', size: declared || buf.length };
    return { buf, type: response.headers.get('content-type') || '' };
}

async function readOwnStoredImage(env, target) {
    let url;
    try { url = new URL(String(target || '')); } catch { return null; }
    if (previewHostKind(url.hostname) !== 'r2') return null;
    const communityFile = url.pathname.match(/^\/community-images\/([A-Za-z0-9][A-Za-z0-9._-]{0,80})$/);
    if (communityFile) {
        if (!env.COMMUNITY_IMAGES) return { missing: true };
        const obj = await env.COMMUNITY_IMAGES.get(communityFile[1]);
        if (!obj) return { missing: true };
        const buf = new Uint8Array(await obj.arrayBuffer());
        return { buf, type: obj.httpMetadata?.contentType || '', size: obj.size || buf.length };
    }
    const alertFile = url.pathname.match(/^\/alerts\/([A-Za-z0-9][A-Za-z0-9._-]{0,80})$/);
    if (alertFile) {
        if (!env.ALERT_IMAGES) return { missing: true };
        const obj = await env.ALERT_IMAGES.get(`alerts/${alertFile[1]}`);
        if (!obj) return { missing: true };
        const buf = new Uint8Array(await obj.arrayBuffer());
        return { buf, type: obj.httpMetadata?.contentType || '', size: obj.size || buf.length };
    }
    return null;
}

async function storeCommunityImageBytes(env, request, buf) {
    if (!env.COMMUNITY_IMAGES) return '';
    const sniff = sniffAlertImage(buf);
    if (!sniff || !buf.length || buf.length > ALERT_IMAGE_MAX) return '';
    const file = `${newId('img')}.${sniff.ext}`;
    await env.COMMUNITY_IMAGES.put(file, buf, {
        httpMetadata: { contentType: sniff.type },
    });
    const origin = new URL(request.url).origin;
    return `${origin}/community-images/${file}`;
}

/**
 * Community photos live in nexttrain-community-images.
 * Catalog posters and alert-bucket photos stay where they already are.
 * Any other public image is copied into the community bucket.
 */
async function placeCommunityImage(env, request, raw) {
    const clean = sanitizeCommunityImageUrl(raw);
    if (!clean) return '';
    const stored = sanitizeCommunityBucketImageUrl(clean);
    if (stored) return stored;
    const owned = sanitizeAlertImageUrl(clean);
    if (owned && (owned.startsWith('/images/') || owned.includes('/alerts/'))) return owned;
    if (!env.COMMUNITY_IMAGES) return '';
    let remote;
    try { remote = new URL(clean); } catch { return ''; }
    if (remote.protocol !== 'https:' || previewHostIsPrivate(remote.hostname)) return '';
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRate(`community-image:${ip}`, 60_000, 20)) return '';
    let res;
    try { res = await fetch(clean, { redirect: 'follow' }); } catch { return ''; }
    if (!res.ok) return '';
    try {
        if (previewHostIsPrivate(new URL(res.url).hostname)) return '';
    } catch { return ''; }
    const got = await readImageBytes(res);
    if (!got.buf) return '';
    return storeCommunityImageBytes(env, request, got.buf);
}

async function handleCommunityImageUpload(request, env) {
    const gate = await requireOperator(request, env);
    if (gate.response) return gate.response;
    if (!env.COMMUNITY_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Community photo storage is not ready yet.' });
    }
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > ALERT_IMAGE_MAX) {
        return json(env, request, 413, { ok: false, error: 'Photo is too large. Max 4MB.' });
    }
    const buf = new Uint8Array(await request.arrayBuffer());
    const url = await storeCommunityImageBytes(env, request, buf);
    if (!url) return json(env, request, 400, { ok: false, error: 'Use a JPEG, PNG, GIF, or WebP photo.' });
    return json(env, request, 200, { ok: true, url });
}

async function handleCommunityImageImport(request, env) {
    const gate = await requireOperator(request, env);
    if (gate.response) return gate.response;
    if (!env.COMMUNITY_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Community photo storage is not ready yet.' });
    }
    let body;
    try { body = await request.json(); } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    const url = await placeCommunityImage(env, request, body?.url || '');
    if (!url) return json(env, request, 400, { ok: false, error: 'Could not store that photo on Next Train.' });
    return json(env, request, 200, { ok: true, url });
}

const PREVIEW_SITE_HOSTS = new Set([
    'nexttrain.co.za',
    'www.nexttrain.co.za',
    'lab.nexttrain.co.za',
    'enock-elk.github.io',
    'enockelk.github.io',
]);
const PREVIEW_IMAGE_EXT = /\.(jpe?g|png|gif|webp)$/i;
const PREVIEW_SITE_PATH = /^\/images\/(?:alerts\/[A-Za-z0-9._-]+|schedules\/[a-z0-9]+\/[A-Za-z0-9._-]+\.jpe?g)$/i;

function previewHostIsPrivate(host) {
    const name = String(host || '').toLowerCase().replace(/\.$/, '');
    if (!name || name === 'localhost' || name.endsWith('.local') || name.endsWith('.internal')) return true;
    if (name === 'metadata.google.internal' || name === 'metadata.google.com') return true;
    const ip = name.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!ip) return false;
    const parts = ip.slice(1).map(Number);
    if (parts.some((n) => n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
}

function previewHostKind(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (PREVIEW_SITE_HOSTS.has(host) || host.endsWith('.next-train-lab.pages.dev')) return 'site';
    if (host === 'nexttrain-community.enock.workers.dev' || /^nexttrain-community\.[a-z0-9-]+\.workers\.dev$/.test(host)) return 'r2';
    return 'public';
}

function canonicalPreviewTarget(raw) {
    let url;
    try { url = new URL(String(raw || '')); } catch { return ''; }
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (url.href.length > 2000) return '';
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (previewHostIsPrivate(host)) return '';
    const path = url.pathname || '';
    if (path.includes('..') || path.includes('//')) return '';
    const kind = previewHostKind(host);
    if (kind === 'site') {
        if (!PREVIEW_SITE_PATH.test(path)) return '';
        return `${url.origin}${path}`;
    }
    if (kind === 'r2') {
        if (!/^\/(?:alerts|community-images)\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(path)) return '';
        return `${url.origin}${path}`;
    }
    if (!PREVIEW_IMAGE_EXT.test(path)) return '';
    return url.href.split('#')[0];
}

function previewResponseHeaders(env, request, bytes, contentType) {
    const headers = new Headers(corsHeaders(env, request));
    headers.set('Access-Control-Expose-Headers', 'X-Nt-Bytes');
    headers.set('Cache-Control', 'public, max-age=604800');
    headers.set('X-Nt-Bytes', String(bytes > 0 ? Math.round(bytes) : 0));
    if (contentType) headers.set('Content-Type', contentType);
    return headers;
}

async function bytesForPreview(env, target) {
    const own = await readOwnStoredImage(env, target);
    if (own?.buf) {
        if (!own.buf.length || own.buf.length > ALERT_IMAGE_MAX) return { error: 'too-large', size: own.size || own.buf.length };
        return { bytes: own.buf, size: own.size || own.buf.length, type: own.type || '' };
    }
    if (own?.missing) return null;
    let fullSize = 0;
    try {
        const head = await fetch(target, { method: 'HEAD', redirect: 'follow' });
        const declared = Number(head.headers.get('content-length') || 0);
        if (head.ok && declared > ALERT_IMAGE_MAX) return { error: 'too-large', size: declared };
        if (head.ok) fullSize = declared;
    } catch { /* the GET still has the picture */ }
    let buf = null;
    let type = '';
    try {
        const resized = await fetch(target, {
            redirect: 'follow',
            cf: { image: { width: 24, quality: 45, format: 'jpeg', fit: 'scale-down' } },
        });
        if (resized.ok) {
            const declared = Number(resized.headers.get('content-length') || 0);
            if (declared > ALERT_IMAGE_MAX) return { error: 'too-large', size: fullSize || declared };
            const got = new Uint8Array(await resized.arrayBuffer());
            type = resized.headers.get('content-type') || '';
            if (got.length && got.length <= 8000 && got[0] === 0xff && got[1] === 0xd8) {
                return { thumb: got, size: fullSize };
            }
            if (got.length && got.length <= ALERT_IMAGE_MAX && sniffAlertImage(got)) {
                buf = got;
                if (!fullSize) fullSize = got.length;
            }
        }
    } catch { /* image resizing is off; read the file itself */ }
    if (!buf) {
        const res = await fetch(target, { redirect: 'follow' });
        if (!res.ok) return null;
        const declared = Number(res.headers.get('content-length') || 0);
        if (declared > ALERT_IMAGE_MAX) return { error: 'too-large', size: declared };
        buf = new Uint8Array(await res.arrayBuffer());
        type = res.headers.get('content-type') || type;
        if (!fullSize) fullSize = declared || buf.length;
    }
    if (!buf.length || buf.length > ALERT_IMAGE_MAX) return { error: 'too-large', size: fullSize || buf.length };
    return { bytes: buf, size: fullSize || buf.length, type };
}

async function rememberPreview(cacheKey, response) {
    try { await caches.default.put(cacheKey, response.clone()); } catch { /* the phone still has this answer */ }
    return response;
}

async function handleMediaPreview(request, env) {
    const target = canonicalPreviewTarget(new URL(request.url).searchParams.get('u') || '');
    if (!target) return json(env, request, 400, { ok: false, error: 'That picture cannot be previewed.' });
    const cacheKey = new Request(`https://nexttrain-community.enock.workers.dev/media/preview?u=${encodeURIComponent(target)}`, { method: 'GET' });
    try {
        const hit = await caches.default.match(cacheKey);
        if (hit) return hit;
    } catch { /* a cache miss still builds the preview */ }
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRate(`preview:${ip}`, 60_000, 80)) {
        return json(env, request, 429, { ok: false, error: 'Slow down a moment.' });
    }
    let source;
    try {
        source = await bytesForPreview(env, target);
    } catch {
        return json(env, request, 502, { ok: false, error: 'Preview unavailable.' });
    }
    if (!source) return json(env, request, 404, { ok: false, error: 'Preview unavailable.' });
    const size = Number(source.size) || 0;
    if (source.error) {
        return rememberPreview(cacheKey, new Response(JSON.stringify({ ok: false, bytes: size }), {
            status: 200,
            headers: previewResponseHeaders(env, request, size, 'application/json; charset=utf-8'),
        }));
    }
    const thumb = source.thumb || jpegThumbnail(source.bytes);
    if (!thumb) {
        return rememberPreview(cacheKey, new Response(JSON.stringify({ ok: true, bytes: size }), {
            status: 200,
            headers: previewResponseHeaders(env, request, size, 'application/json; charset=utf-8'),
        }));
    }
    return rememberPreview(cacheKey, new Response(thumb, {
        status: 200,
        headers: previewResponseHeaders(env, request, size, 'image/jpeg'),
    }));
}

/** The full picture, for the in-app save button. Same address rules as the preview. */
async function handleMediaFile(request, env) {
    const target = canonicalPreviewTarget(new URL(request.url).searchParams.get('u') || '');
    if (!target) return json(env, request, 400, { ok: false, error: 'That picture cannot be saved.' });
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRate(`mediafile:${ip}`, 60_000, 40)) {
        return json(env, request, 429, { ok: false, error: 'Slow down a moment.' });
    }
    const own = await readOwnStoredImage(env, target);
    if (own?.buf && own.buf.length && own.buf.length <= MEDIA_FILE_MAX) {
        const sniffed = sniffAlertImage(own.buf);
        if (!sniffed) return json(env, request, 415, { ok: false, error: 'That file is not a picture.' });
        const headers = new Headers(corsHeaders(env, request));
        headers.set('Content-Type', sniffed.type);
        headers.set('Cache-Control', 'private, max-age=300');
        headers.set('X-Content-Type-Options', 'nosniff');
        return new Response(own.buf, { status: 200, headers });
    }
    if (own?.missing) return json(env, request, 404, { ok: false, error: 'That picture cannot be saved.' });
    let upstream;
    try {
        upstream = await fetch(target, { redirect: 'follow' });
    } catch {
        return json(env, request, 502, { ok: false, error: 'That picture cannot be saved.' });
    }
    if (!upstream.ok) return json(env, request, 404, { ok: false, error: 'That picture cannot be saved.' });
    const declared = Number(upstream.headers.get('content-length') || 0);
    if (declared > MEDIA_FILE_MAX) return json(env, request, 413, { ok: false, error: 'That picture is too large to save.' });
    const buf = new Uint8Array(await upstream.arrayBuffer());
    if (!buf.length || buf.length > MEDIA_FILE_MAX) {
        return json(env, request, 413, { ok: false, error: 'That picture is too large to save.' });
    }
    const sniffed = sniffAlertImage(buf);
    if (!sniffed) return json(env, request, 415, { ok: false, error: 'That file is not a picture.' });
    const headers = new Headers(corsHeaders(env, request));
    headers.set('Content-Type', sniffed.type);
    headers.set('Cache-Control', 'private, max-age=300');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(buf, { status: 200, headers });
}

async function handleAlertImageGet(request, env, file) {
    if (!env.ALERT_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Alert image storage is not ready yet.' });
    }
    const obj = await env.ALERT_IMAGES.get(`alerts/${file}`);
    if (!obj) return json(env, request, 404, { ok: false, error: 'Not found' });
    const headers = new Headers(corsHeaders(env, request));
    headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg');
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    applyStoredFileHeaders(headers, obj);
    return new Response(obj.body, { status: 200, headers });
}

async function handleCommunityImageGet(request, env, file) {
    if (!env.COMMUNITY_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Community photo storage is not ready yet.' });
    }
    const obj = await env.COMMUNITY_IMAGES.get(file);
    if (!obj) return json(env, request, 404, { ok: false, error: 'Not found' });
    const headers = new Headers(corsHeaders(env, request));
    headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/jpeg');
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    applyStoredFileHeaders(headers, obj);
    return new Response(obj.body, { status: 200, headers });
}

function saCommunityDayKey(now = Date.now()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date(now));
    const pick = (type) => parts.find((part) => part.type === type)?.value || '';
    const key = `${pick('year')}-${pick('month')}-${pick('day')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : '1970-01-01';
}

function tierForCommunityPoints(points) {
    const n = Number(points) || 0;
    if (n >= 600) return 'platinum';
    if (n >= 250) return 'gold';
    if (n >= 80) return 'silver';
    return 'bronze';
}

/**
 * One public total. First accepted message is 5 + 2. A later message on a new
 * South African day is 2. The same event id does not add twice. A phone that
 * already published a higher total is left alone.
 */
export function communityPublicPointsNext(profile, input = {}) {
    const current = profile && typeof profile === 'object' ? profile : {};
    const eventId = String(input.eventId || '').slice(0, 80);
    const have = Number(current.points);
    const base = Number.isFinite(have) ? have : 0;
    if (eventId && current.lastCommunityPostId === eventId) {
        return { points: base, changed: false, tier: current.tier || tierForCommunityPoints(base) };
    }
    const requested = String(input.dayKey || '');
    const day = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : saCommunityDayKey(input.now);
    let delta = 0;
    if (current.communityFirst !== true) delta += 5;
    if (current.communityDay !== day) delta += 2;
    const snap = Number(input.snapshotPoints);
    const fromSnap = Number.isFinite(snap) ? snap + delta : base + delta;
    const points = Math.max(0, Math.min(100000, Math.max(base, fromSnap)));
    return {
        points,
        changed: true,
        tier: tierForCommunityPoints(points),
        communityFirst: true,
        communityDay: day,
        lastCommunityPostId: eventId,
    };
}

async function applyCommunityPublicPoints(env, { uid, eventId, snapshotPoints, dayKey }) {
    if (!uid || !isSafeRtdbKey(uid) || !hasFirebaseAdminEnv(env)) return null;
    const profile = await rtdbGet(env, `public_profile/${uid}`);
    const next = communityPublicPointsNext(profile, { eventId, snapshotPoints, dayKey });
    if (!next.changed) return next.points;
    const updates = {
        [`public_profile/${uid}/points`]: next.points,
        [`public_profile/${uid}/tier`]: next.tier,
        [`public_profile/${uid}/updatedAt`]: Date.now(),
        [`public_profile/${uid}/communityFirst`]: true,
        [`public_profile/${uid}/communityDay`]: next.communityDay,
    };
    if (next.lastCommunityPostId) {
        updates[`public_profile/${uid}/lastCommunityPostId`] = next.lastCommunityPostId;
    }
    await rtdbUpdate(env, updates);
    return next.points;
}

/** Lift a public total up to a number already stored on a message. Does not add a new award. */
async function raiseSeenPublicPoints(env, uid, points) {
    if (!hasFirebaseAdminEnv(env)) return null;
    const nextPoints = Math.max(0, Math.min(100000, Math.floor(Number(points) || 0)));
    if (!nextPoints) return null;
    const profile = await rtdbGet(env, `public_profile/${uid}`);
    const have = Number(profile?.points);
    const base = Number.isFinite(have) ? have : 0;
    if (base >= nextPoints && profile?.communityFirst === true) return base;
    const stored = Math.max(base, nextPoints);
    await rtdbUpdate(env, {
        [`public_profile/${uid}/points`]: stored,
        [`public_profile/${uid}/tier`]: tierForCommunityPoints(stored),
        [`public_profile/${uid}/updatedAt`]: Date.now(),
        [`public_profile/${uid}/communityFirst`]: true,
    });
    return stored;
}

/** Google or Facebook name from Auth. A custom display name does not replace providerUserInfo. */
async function lookupAuthAccountName(env, uid) {
    if (!hasFirebaseAdminEnv(env)) return null;
    const token = await getGoogleAccessToken(
        env.FIREBASE_CLIENT_EMAIL,
        env.FIREBASE_PRIVATE_KEY,
        'https://www.googleapis.com/auth/identitytoolkit'
    );
    const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ localId: [uid] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return null;
    const user = data.users?.[0];
    if (!user) return null;
    const providers = Array.isArray(user.providerUserInfo) ? user.providerUserInfo : [];
    const google = providers.find((row) => row?.providerId === 'google.com' && row.displayName);
    const facebook = providers.find((row) => row?.providerId === 'facebook.com' && row.displayName);
    const picked = google || facebook || null;
    return {
        providerName: String(picked?.displayName || '').trim().slice(0, 80),
        providerId: String(picked?.providerId || providers[0]?.providerId || '').slice(0, 40),
        email: String(user.email || '').trim().slice(0, 160),
        createdAt: Number(user.createdAt) || 0,
    };
}

/** The day on the public card. The earliest stamp we still have for that account. */
export function publicJoinedMs({ profile, user, directory, auth } = {}) {
    return earliestAccountMs(
        profile?.createdAt,
        user?.accountCreatedAt,
        user?.createdAt,
        directory?.accountCreatedAt,
        directory?.createdAt,
        auth?.createdAt,
    );
}

function earliestAccountMs(...values) {
    const nums = values.map((value) => Number(value)).filter((n) => Number.isFinite(n) && n > 1e11);
    return nums.length ? Math.min(...nums) : 0;
}

/** The Firebase uid stays the id. createdAt is the earliest stamp we still have. */
export function buildDeletedAccountRecord({ uid, profile, directory, pub, prior, auth, now = Date.now() } = {}) {
    const id = String(uid || '').slice(0, 128);
    const created = earliestAccountMs(
        profile?.accountCreatedAt,
        profile?.createdAt,
        directory?.accountCreatedAt,
        directory?.createdAt,
        prior?.accountCreatedAt,
        prior?.createdAt,
        auth?.createdAt,
    ) || now;
    const joined = earliestAccountMs(profile?.joinedAt, directory?.joinedAt, prior?.joinedAt, created) || created;
    const deviceIds = {
        ...(profile?.deviceIds && typeof profile.deviceIds === 'object' ? profile.deviceIds : {}),
        ...(prior?.deviceIds && typeof prior.deviceIds === 'object' ? prior.deviceIds : {}),
    };
    const names = {};
    const keepName = (raw, at) => {
        const name = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!name || /^(passenger|you|admin|anonymous)$/i.test(name)) return;
        const when = Number(at) || now;
        if (!names[name] || when < names[name]) names[name] = when;
    };
    keepName(profile?.displayName, profile?.updatedAt || profile?.createdAt);
    keepName(profile?.providerName, profile?.createdAt);
    keepName(directory?.displayName, directory?.createdAt);
    keepName(prior?.displayName, prior?.requestedAt);
    keepName(auth?.providerName, created);
    if (profile?.nameHistory && typeof profile.nameHistory === 'object') {
        Object.values(profile.nameHistory).forEach((row) => keepName(row?.name, row?.at));
    }
    if (prior?.retainedNames && typeof prior.retainedNames === 'object') {
        Object.entries(prior.retainedNames).forEach(([name, at]) => keepName(name, at));
    }
    const points = Math.max(
        0,
        Math.min(100000, Math.floor(Number(pub?.points) || Number(profile?.marks?.points) || Number(prior?.points) || 0)),
    );
    const record = {
        uid: id,
        email: String(profile?.email || directory?.email || prior?.email || auth?.email || '').trim().slice(0, 160) || null,
        displayName: String(profile?.displayName || directory?.displayName || prior?.displayName || '').trim().slice(0, 80) || null,
        provider: String(profile?.provider || directory?.provider || prior?.provider || auth?.providerId || '').slice(0, 40) || null,
        providerName: String(profile?.providerName || directory?.providerName || auth?.providerName || '').trim().slice(0, 80) || null,
        region: String(profile?.region || directory?.region || prior?.region || '').trim().slice(0, 8) || null,
        lastRouteId: String(profile?.lastRouteId || directory?.lastRouteId || prior?.lastRouteId || '').trim().slice(0, 40) || null,
        appVersion: String(profile?.appVersion || directory?.appVersion || prior?.appVersion || '').trim().slice(0, 24) || null,
        deviceIds,
        retainedNames: names,
        points,
        createdAt: created,
        accountCreatedAt: created,
        joinedAt: joined,
        requestedAt: Number(prior?.requestedAt) || now,
        deletedAt: now,
        status: 'done',
        reason: String(prior?.reason || profile?.deletionRequestedReason || 'user_request').slice(0, 40),
        returnedAt: Number(prior?.returnedAt) || 0,
        returnCount: Math.max(0, Math.floor(Number(prior?.returnCount) || 0), Number(prior?.returnedAt) ? 1 : 0),
        deleteCount: Math.max(1, Math.floor(Number(prior?.deleteCount) || 0) + (prior?.status === 'done' ? 1 : 0)),
    };
    const deviceId = String(profile?.chatDeviceId || prior?.deviceId || Object.keys(deviceIds)[0] || '').slice(0, 80);
    if (deviceId) record.deviceId = deviceId;
    Object.keys(record).forEach((key) => {
        if (record[key] == null || record[key] === '') delete record[key];
    });
    record.uid = id;
    record.status = 'done';
    record.createdAt = created;
    record.accountCreatedAt = created;
    record.joinedAt = joined;
    record.requestedAt = Number(prior?.requestedAt) || now;
    record.deletedAt = now;
    record.retainUntil = now + AUDIT_KEEP_MS;
    if (!record.returnedAt) delete record.returnedAt;
    if (!record.returnCount) delete record.returnCount;
    record.deleteCount = Math.max(1, Math.floor(Number(record.deleteCount) || 1));
    return record;
}

const AUDIT_KEEP_MS = 6 * 30 * 24 * 60 * 60 * 1000;

async function clearDeletedAccountLiveBits(env, uid, deviceIds) {
    const updates = {};
    const ids = Object.keys(deviceIds || {}).filter((id) => isSafeRtdbKey(id)).slice(0, 12);
    for (const id of ids) {
        const sub = await rtdbGet(env, `push_subscriptions/${id}`).catch(() => null);
        if (!sub || !sub.uid || sub.uid === uid) updates[`push_subscriptions/${id}`] = null;
        updates[`devices/${id}/presence`] = null;
    }
    if (Object.keys(updates).length) await rtdbUpdate(env, updates);
}

async function deidentifyExpiredDeletions(env) {
    const rows = await rtdbGet(env, 'account_deletions').catch(() => null);
    if (!rows || typeof rows !== 'object') return { checked: 0, cleared: 0 };
    const now = Date.now();
    const updates = {};
    let checked = 0;
    Object.entries(rows).forEach(([uid, row]) => {
        if (!row || typeof row !== 'object' || !isSafeRtdbKey(uid)) return;
        checked += 1;
        if (row.legalHold === true || row.deidentifiedAt) return;
        const deletedAt = Number(row.deletedAt) || 0;
        const policyUntil = deletedAt ? deletedAt + AUDIT_KEEP_MS : 0;
        const storedUntil = Number(row.retainUntil) || 0;
        const retainUntil = storedUntil && policyUntil ? Math.min(storedUntil, policyUntil) : (storedUntil || policyUntil);
        if (!retainUntil || retainUntil > now) return;
        ['email', 'displayName', 'providerName', 'deviceId', 'deviceIds', 'retainedNames', 'aliases'].forEach((key) => {
            updates[`account_deletions/${uid}/${key}`] = null;
        });
        updates[`account_deletions/${uid}/deidentifiedAt`] = now;
    });
    if (Object.keys(updates).length) await rtdbUpdate(env, updates);
    return { checked, cleared: Object.keys(updates).length ? Object.keys(rows).length : 0 };
}

async function readAccountPieces(env, uid) {
    const [profile, directory, pub, prior] = await Promise.all([
        rtdbGet(env, `users/${uid}`).catch(() => null),
        rtdbGet(env, `account_directory/${uid}`).catch(() => null),
        rtdbGet(env, `public_profile/${uid}`).catch(() => null),
        rtdbGet(env, `account_deletions/${uid}`).catch(() => null),
    ]);
    let auth = null;
    try { auth = await lookupAuthAccountName(env, uid); } catch { auth = null; }
    return { profile, directory, pub, prior, auth };
}

async function bearerUser(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        const error = new Error('Missing Authorization');
        error.status = 401;
        throw error;
    }
    try {
        return await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        const error = new Error(e.message || 'Unauthorized');
        error.status = 401;
        throw error;
    }
}

function accountMailHtml(title, bodyHtml) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></head><body style="margin:0;padding:0;background-color:#f6f4ef;"><table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" bgcolor="#f6f4ef"><tr><td align="center" style="padding-top:36px;padding-right:16px;padding-bottom:36px;padding-left:16px;"><table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" bgcolor="#ffffff" style="max-width:560px;border:1px solid #e7e1d6;"><tr><td align="left" bgcolor="#ffffff" style="padding-top:32px;padding-right:36px;padding-bottom:18px;padding-left:36px;"><table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr><td valign="middle" style="padding-right:12px;"><img src="https://nexttrain.co.za/icons/icon-192.png" width="36" height="36" border="0" alt="Next Train" style="display:block;width:36px;height:36px;"></td><td valign="middle" style="font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:22px;color:#1c1917;font-weight:normal;">Next Train</td></tr></table></td></tr><tr><td align="left" bgcolor="#ffffff" style="padding-top:8px;padding-right:36px;padding-bottom:0;padding-left:36px;"><table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"><tr><td bgcolor="#e7e1d6" style="height:1px;line-height:1px;font-size:0;">&nbsp;</td></tr></table></td></tr><tr><td align="left" bgcolor="#ffffff" style="padding-top:28px;padding-right:36px;padding-bottom:8px;padding-left:36px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:32px;color:#1c1917;font-weight:normal;text-align:left;">${title}</td></tr><tr><td align="left" bgcolor="#ffffff" style="padding-top:12px;padding-right:36px;padding-bottom:12px;padding-left:36px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">${bodyHtml}</td></tr><tr><td align="left" bgcolor="#ffffff" style="padding-top:8px;padding-right:36px;padding-bottom:28px;padding-left:36px;"><table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"><tr><td bgcolor="#e7e1d6" style="height:1px;line-height:1px;font-size:0;">&nbsp;</td></tr></table></td></tr><tr><td align="left" bgcolor="#ffffff" style="padding-top:0;padding-right:36px;padding-bottom:28px;padding-left:36px;"><p style="margin:0 0 4px 0;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:20px;color:#1c1917;font-weight:normal;text-align:left;">Next Train</p><p style="margin:0 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78716c;text-align:left;"><a href="https://nexttrain.co.za" style="color:#1c1917;text-decoration:none;">nexttrain.co.za</a></p><p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#78716c;text-align:left;">Sent from accounts@nexttrain.co.za. Replies go to <a href="mailto:admin@nexttrain.co.za" style="color:#1c1917;text-decoration:underline;">admin@nexttrain.co.za</a>.</p></td></tr></table></td></tr></table></body></html>`;
}

function accountDeletedLetter(name, email) {
    const hello = String(name || '').trim() ? `Hello ${String(name).trim()},` : 'Hello,';
    const address = String(email || '').trim();
    const text = [
        hello,
        '',
        'Your account was deleted',
        '',
        'We closed your Next Train account and removed the live profile.',
        '',
        'The request was for:',
        address,
        '',
        'What was removed',
        'The live account row, the public profile, the push registration, and presence.',
        '',
        'What is kept',
        'A restricted operator record is kept for safety, abuse, and dispute review. That record is not used to run the app. The personal fields on it are later removed, unless a documented hold still applies.',
        '',
        'The sign-in itself stays. If you sign in again with the same Google, Facebook, or email account, Next Train asks whether to reactivate the same account.',
        '',
        'If you did not ask for this, or you want to ask about the retained record, write to admin@nexttrain.co.za.',
        '',
        'Thank you for trying out Next Train.',
        '',
        'Next Train',
        'nexttrain.co.za',
        'Sent from accounts@nexttrain.co.za. Replies go to admin@nexttrain.co.za.',
    ].join('\n');
    const esc = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const html = accountMailHtml('Your account was deleted', `<p style="margin:0 0 16px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">${esc(hello)}</p>
<p style="margin:0 0 20px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">We closed your Next Train account and removed the live profile.</p>
<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" bgcolor="#faf8f4" style="border:1px solid #e7e1d6;"><tr><td align="left" bgcolor="#faf8f4" style="padding-top:14px;padding-right:16px;padding-bottom:14px;padding-left:16px;"><p style="margin:0 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#78716c;text-align:left;">The request was for</p><p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#1c1917;text-align:left;">${esc(address)}</p></td></tr></table>
<p style="margin:24px 0 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;color:#1c1917;font-weight:bold;text-align:left;">What was removed</p>
<p style="margin:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">The live account row, the public profile, the push registration, and presence.</p>
<p style="margin:0 0 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;color:#1c1917;font-weight:bold;text-align:left;">What is kept</p>
<p style="margin:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">A restricted operator record is kept for safety, abuse, and dispute review. That record is not used to run the app. The personal fields on it are later removed, unless a documented hold still applies.</p>
<p style="margin:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">The sign-in itself stays. If you sign in again with the same Google, Facebook, or email account, Next Train asks whether to reactivate the same account.</p>
<p style="margin:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">If you did not ask for this, or you want to ask about the retained record, write to <a href="mailto:admin@nexttrain.co.za" style="color:#1c1917;text-decoration:underline;">admin@nexttrain.co.za</a>.</p>
<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">Thank you for trying out Next Train.</p>`);
    return { text, html };
}

function accountRestoredLetter(name, email) {
    const hello = String(name || '').trim() ? `Hello ${String(name).trim()},` : 'Hello,';
    const address = String(email || '').trim();
    const text = [
        hello,
        '',
        'Your account was restored',
        '',
        'You signed in again, and Next Train restored the same account.',
        '',
        'The account is:',
        address,
        '',
        'Your original join date is kept. The live profile is back.',
        '',
        'If you did not sign in, write to admin@nexttrain.co.za.',
        '',
        'Thank you for trying out Next Train.',
        '',
        'Next Train',
        'nexttrain.co.za',
        'Sent from accounts@nexttrain.co.za. Replies go to admin@nexttrain.co.za.',
    ].join('\n');
    const esc = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const html = accountMailHtml('Your account was restored', `<p style="margin:0 0 16px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">${esc(hello)}</p>
<p style="margin:0 0 20px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">You signed in again, and Next Train restored the same account.</p>
<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" bgcolor="#faf8f4" style="border:1px solid #e7e1d6;"><tr><td align="left" bgcolor="#faf8f4" style="padding-top:14px;padding-right:16px;padding-bottom:14px;padding-left:16px;"><p style="margin:0 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#78716c;text-align:left;">The account is</p><p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#1c1917;text-align:left;">${esc(address)}</p></td></tr></table>
<p style="margin:24px 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">Your original join date is kept. The live profile is back.</p>
<p style="margin:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">If you did not sign in, write to <a href="mailto:admin@nexttrain.co.za" style="color:#1c1917;text-decoration:underline;">admin@nexttrain.co.za</a>.</p>
<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#292524;text-align:left;">Thank you for trying out Next Train.</p>`);
    return { text, html };
}

async function postAccountMail(env, payload) {
    const key = String(env?.RESEND_API_KEY || '').trim();
    if (!key) return false;
    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${key}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        });
        return res.ok;
    } catch {
        return false;
    }
}

async function sendAccountMail(env, to, subject, letter, templateId, name) {
    const address = String(to || '').trim();
    const key = String(env?.RESEND_API_KEY || '').trim();
    if (!address || !address.includes('@') || !key || !letter) return false;
    const from = String(env.ACCOUNT_MAIL_FROM || 'Next Train <accounts@nexttrain.co.za>');
    const greeting = String(name || '').trim() ? `Hello ${String(name).trim()},` : 'Hello,';
    const copyTo = 'admin@nexttrain.co.za';
    if (templateId) {
        const sent = await postAccountMail(env, {
            from,
            reply_to: copyTo,
            to: [address],
            subject,
            template: {
                id: templateId,
                variables: {
                    GREETING: greeting,
                    ACCOUNT_EMAIL: address,
                },
            },
        });
        if (sent) return true;
    }
    return postAccountMail(env, {
        from,
        reply_to: copyTo,
        to: [address],
        subject,
        text: letter.text,
        html: letter.html,
    });
}

async function sendAccountDeletedEmail(env, to, name) {
    const address = String(to || '').trim();
    return sendAccountMail(env, address, 'Your Next Train account was deleted', accountDeletedLetter(name, address), 'account-deleted', name);
}

async function sendAccountRestoredEmail(env, to, name) {
    const address = String(to || '').trim();
    return sendAccountMail(env, address, 'Your Next Train account was restored', accountRestoredLetter(name, address), 'account-restored', name);
}

async function googleOperatorUser(request, env) {
    const user = await bearerUser(request, env);
    const email = String(user.email || '').trim().toLowerCase();
    if (!ADMIN_EMAILS.has(email)) {
        const error = new Error('Operators only');
        error.status = 403;
        throw error;
    }
    const header = request.headers.get('Authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const session = idTokenSession(token);
    const googleOk = String(env?.OPERATOR_SIGN_IN || 'google').trim().toLowerCase() === 'any'
        || (session.provider === 'google.com' && session.emailVerified);
    if (!googleOk) {
        const error = new Error('Operators sign in with Google');
        error.status = 403;
        throw error;
    }
    return { ...user, email };
}

async function identityAccess(env) {
    return getGoogleAccessToken(
        env.FIREBASE_CLIENT_EMAIL,
        env.FIREBASE_PRIVATE_KEY,
        'https://www.googleapis.com/auth/identitytoolkit',
    );
}

/** Keep any other Auth claims. A replace would drop them. */
async function setOperatorClaim(env, uid, until) {
    const access = await identityAccess(env);
    const headers = { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' };
    const lookup = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup', {
        method: 'POST',
        headers,
        body: JSON.stringify({ localId: [uid] }),
    });
    const found = await lookup.json().catch(() => ({}));
    if (!lookup.ok) return false;
    let claims = {};
    try { claims = JSON.parse(found.users?.[0]?.customAttributes || '{}') || {}; } catch { claims = {}; }
    if (!claims || typeof claims !== 'object' || Array.isArray(claims)) claims = {};
    claims.nt2faUntil = until;
    const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:update', {
        method: 'POST',
        headers,
        body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(claims) }),
    });
    if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error('operator claim', res.status, detail.slice(0, 160));
        return false;
    }
    return true;
}

async function hashOperatorDevice(device) {
    const clean = String(device || '').trim();
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(clean)) return '';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function operatorDeviceUntil(env, uid, device) {
    const hash = await hashOperatorDevice(device);
    if (!hash) return 0;
    const row = await rtdbGet(env, `operator_2fa_ok/${uid}`).catch(() => null);
    const until = Number(row?.devices?.[hash]);
    return Number.isFinite(until) && until > Date.now() ? until : 0;
}

async function rememberOperatorDevice(env, uid, device, until) {
    const hash = await hashOperatorDevice(device);
    const prior = await rtdbGet(env, `operator_2fa_ok/${uid}`).catch(() => null);
    const devices = {};
    const now = Date.now();
    Object.entries(prior?.devices && typeof prior.devices === 'object' ? prior.devices : {}).forEach(([key, value]) => {
        if (Number(value) > now) devices[key] = Number(value);
    });
    if (hash) devices[hash] = until;
    await rtdbWrite(env, `operator_2fa_ok/${uid}`, { until, devices });
}

async function handleOperator2faStatus(request, env) {
    try {
        const user = await googleOperatorUser(request, env);
        const row = await rtdbGet(env, `operator_2fa/${user.uid}`).catch(() => null);
        const device = new URL(request.url).searchParams.get('device') || '';
        const until = await operatorDeviceUntil(env, user.uid, device);
        return json(env, request, 200, {
            ok: true,
            enrolled: !!(row && row.secret && row.confirmedAt),
            until,
        });
    } catch (e) {
        return json(env, request, e.status || 401, { ok: false, error: e.message || 'Unauthorized' });
    }
}

async function handleOperator2faEnroll(request, env) {
    try {
        const user = await googleOperatorUser(request, env);
        const body = await request.json().catch(() => ({}));
        const prior = await rtdbGet(env, `operator_2fa/${user.uid}`).catch(() => null);
        if (prior?.secret && prior?.confirmedAt) {
            return json(env, request, 409, { ok: false, error: 'Authenticator already set. Enter the current code.' });
        }
        const reuse = !!(prior?.secret && !prior?.confirmedAt && body?.fresh !== true);
        const secret = reuse ? prior.secret : randomBase32();
        const recovery = makeRecoveryCodes();
        const recoveryHashes = await Promise.all(recovery.map((code) => hashRecoveryCode(code)));
        await rtdbWrite(env, `operator_2fa/${user.uid}`, {
            secret,
            recoveryHashes,
            createdAt: reuse ? (prior.createdAt || Date.now()) : Date.now(),
            confirmedAt: null,
        });
        return json(env, request, 200, {
            ok: true,
            secret,
            otpauth: otpauthUrl(user.email, secret),
            recovery,
        });
    } catch (e) {
        return json(env, request, e.status || 500, { ok: false, error: e.message || 'Could not start authenticator setup' });
    }
}

async function handleOperator2faVerify(request, env) {
    try {
        const user = await googleOperatorUser(request, env);
        const body = await request.json().catch(() => ({}));
        const row = await rtdbGet(env, `operator_2fa/${user.uid}`).catch(() => null);
        if (!row?.secret) return json(env, request, 400, { ok: false, error: 'Set up the authenticator first.' });
        const code = String(body.code || '').trim();
        let ok = await totpOk(row.secret, code);
        if (!ok && code) {
            const hash = await hashRecoveryCode(code);
            const hashes = Array.isArray(row.recoveryHashes) ? row.recoveryHashes : [];
            if (hashes.includes(hash)) {
                ok = true;
                await rtdbWrite(env, `operator_2fa/${user.uid}/recoveryHashes`, hashes.filter((item) => item !== hash));
            }
        }
        if (!ok) return json(env, request, 401, { ok: false, error: 'That code did not match.' });
        if (!row.confirmedAt) await rtdbWrite(env, `operator_2fa/${user.uid}/confirmedAt`, Date.now());
        const until = secondFactorUntil();
        await rememberOperatorDevice(env, user.uid, body.device, until);
        const claimed = await setOperatorClaim(env, user.uid, until);
        return json(env, request, 200, { ok: true, until, claimed });
    } catch (e) {
        return json(env, request, e.status || 500, { ok: false, error: e.message || 'Could not check that code' });
    }
}

/** Move one account off the live list. The Firebase Auth user, and its uid, stay. */
async function handleAccountDelete(request, env) {
    let user;
    try { user = await bearerUser(request, env); } catch (e) {
        return json(env, request, e.status || 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    const uid = String(user.uid || '');
    const email = String(user.email || '').trim().toLowerCase();
    if (!isSafeRtdbKey(uid)) return json(env, request, 400, { ok: false, error: 'Invalid account' });
    if (ADMIN_EMAILS.has(email)) return json(env, request, 403, { ok: false, error: 'This account cannot be deleted in the app.' });
    if (!hasFirebaseAdminEnv(env)) return json(env, request, 500, { ok: false, error: 'Firebase Admin env incomplete' });
    try {
        const pieces = await readAccountPieces(env, uid);
        const record = buildDeletedAccountRecord({ uid, ...pieces, now: Date.now() });
        await rtdbUpdate(env, {
            [`account_deletions/${uid}`]: record,
            [`users/${uid}`]: null,
            [`account_directory/${uid}`]: null,
            [`public_profile/${uid}`]: null,
        });
        await clearDeletedAccountLiveBits(env, uid, record.deviceIds || {}).catch(() => {});
        const emailed = await sendAccountDeletedEmail(env, record.email || email, record.displayName || '');
        return json(env, request, 200, { ok: true, uid, email: record.email || '', createdAt: record.createdAt, emailed });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Could not delete that account.' });
    }
}

/** Same uid comes back. The deletion row stays, with the original created time. */
async function handleAccountRestore(request, env) {
    let user;
    try { user = await bearerUser(request, env); } catch (e) {
        return json(env, request, e.status || 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    const uid = String(user.uid || '');
    if (!isSafeRtdbKey(uid)) return json(env, request, 400, { ok: false, error: 'Invalid account' });
    if (!hasFirebaseAdminEnv(env)) return json(env, request, 500, { ok: false, error: 'Firebase Admin env incomplete' });
    try {
        const rtdb = createRtdbClient(env);
        const current = await rtdb.get(`account_deletions/${uid}`, true);
        const prior = current.value;
        if (!prior || prior.status !== 'done') return json(env, request, 200, { ok: true, restored: false });
        const created = earliestAccountMs(prior.accountCreatedAt, prior.createdAt) || Date.now();
        const now = Date.now();
        const profile = await rtdbGet(env, `users/${uid}`).catch(() => null);
        const priorReturns = Math.max(0, Math.floor(Number(prior.returnCount) || 0));
        // Sign-in can call restore twice before either write lands. Only the
        // request that claims returnedAt sends the restore letter.
        let firstReturn = !prior.returnedAt;
        if (firstReturn) {
            if (!current.etag) throw new Error('Could not restore that account.');
            const claimed = await rtdb.put(`account_deletions/${uid}`, {
                ...prior,
                returnedAt: now,
                returnCount: priorReturns + 1,
            }, current.etag);
            if (!claimed.matched) firstReturn = false;
        }
        const updates = {
            [`account_deletions/${uid}/returnedAt`]: now,
            [`account_deletions/${uid}/returnCount`]: firstReturn ? priorReturns + 1 : Math.max(1, priorReturns),
            [`account_directory/${uid}/createdAt`]: created,
            [`account_directory/${uid}/accountCreatedAt`]: created,
            [`account_directory/${uid}/joinedAt`]: earliestAccountMs(prior.joinedAt, created) || created,
            [`account_directory/${uid}/updatedAt`]: now,
        };
        if (prior.email) updates[`account_directory/${uid}/email`] = prior.email;
        if (prior.displayName) updates[`account_directory/${uid}/displayName`] = prior.displayName;
        if (prior.provider) updates[`account_directory/${uid}/provider`] = prior.provider;
        if (prior.region) updates[`account_directory/${uid}/region`] = prior.region;
        if (prior.lastRouteId) updates[`account_directory/${uid}/lastRouteId`] = prior.lastRouteId;
        if (prior.appVersion) updates[`account_directory/${uid}/appVersion`] = prior.appVersion;
        if (!profile) {
            updates[`users/${uid}`] = {
                displayName: prior.displayName || '',
                email: prior.email || null,
                createdAt: created,
                accountCreatedAt: created,
                joinedAt: earliestAccountMs(prior.joinedAt, created) || created,
                deviceIds: prior.deviceIds && typeof prior.deviceIds === 'object' ? prior.deviceIds : {},
                provider: prior.provider || null,
                providerName: prior.providerName || null,
                flags: { shadowBanned: false, shadowBannedUntil: 0, role: 'user' },
                trustScore: 0,
                updatedAt: now,
            };
        } else {
            const liveCreated = earliestAccountMs(profile.accountCreatedAt, profile.createdAt);
            if (!liveCreated || liveCreated > created) {
                updates[`users/${uid}/createdAt`] = created;
                updates[`users/${uid}/accountCreatedAt`] = created;
            }
        }
        await rtdbUpdate(env, updates);
        const emailed = firstReturn
            ? await sendAccountRestoredEmail(env, prior.email || user.email || '', prior.displayName || '')
            : false;
        return json(env, request, 200, { ok: true, restored: true, uid, createdAt: created, emailed });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Could not restore that account.' });
    }
}

async function handleAdminAccountName(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    let user;
    try {
        user = await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    if (!isOperator(user)) {
        return json(env, request, 403, { ok: false, error: 'Not allowed' });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    const uid = String(body.uid || '').slice(0, 128);
    if (!uid || /[.#$[\]/\s]/.test(uid)) {
        return json(env, request, 400, { ok: false, error: 'Invalid rider' });
    }
    try {
        const account = await lookupAuthAccountName(env, uid);
        return json(env, request, 200, account || { providerName: '', providerId: '', email: '' });
    } catch {
        return json(env, request, 200, { providerName: '', providerId: '', email: '' });
    }
}

async function handleCommunityPointsSeen(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    let user;
    try {
        user = await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    const uid = String(body.uid || '').slice(0, 80);
    if (!isSafeRtdbKey(uid)) {
        return json(env, request, 400, { ok: false, error: 'Invalid rider' });
    }
    const email = String(user.email || '').trim().toLowerCase();
    if (user.uid !== uid && !isOperator(user)) {
        return json(env, request, 403, { ok: false, error: 'Not allowed' });
    }
    try {
        const points = await raiseSeenPublicPoints(env, uid, body.points);
        return json(env, request, 200, { ok: true, points });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Points update failed' });
    }
}

async function handleCommunityPoints(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    let user;
    try {
        user = await verifyIdToken(env, authHeader.slice(7).trim());
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    const eventId = String(body.eventId || '').slice(0, 80);
    if (!isSafeRtdbKey(eventId)) {
        return json(env, request, 400, { ok: false, error: 'Invalid event' });
    }
    try {
        const points = await applyCommunityPublicPoints(env, {
            uid: user.uid,
            eventId,
            snapshotPoints: body.snapshotPoints,
            dayKey: body.dayKey,
        });
        return json(env, request, 200, { ok: true, points });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Points update failed' });
    }
}

function isOwnTrainHost(value) {
    const href = sanitizeCommunityLinkUrl(value);
    if (!href) return false;
    try {
        const host = new URL(href).hostname.toLowerCase().replace(/\.$/, '');
        return /^(?:www\.|lab\.)?nexttrain\.co\.za$/.test(host)
            || host === 'enock-elk.github.io'
            || host.endsWith('.next-train-lab.pages.dev');
    } catch {
        return false;
    }
}

function communityLinkPreview(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const url = sanitizeCommunityLinkUrl(raw.url);
    if (!url || isOwnTrainHost(url)) return null;
    const title = String(raw.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const description = String(raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    const image = sanitizeCommunityLinkUrl(raw.image) || '';
    const site = String(raw.site || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!title && !description && !image) return null;
    return { url, title, description, image, site };
}

async function handlePost(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    const idToken = authHeader.slice(7).trim();
    let user;
    try {
        user = await verifyIdToken(env, idToken);
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }

    let windowMs = Number(env.RATE_WINDOW_MS || 60_000);
    let max = Number(env.RATE_MAX || 4);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const isAdminPoster = isOperator(user);
    if (!isAdminPoster) {
        try {
            const allowance = await rtdbGet(env, `users/${user.uid}/communityAllowance`);
            const raised = Number(allowance?.max);
            if (Number.isFinite(raised) && raised > 8 && raised <= 200) {
                windowMs = 30 * 60 * 1000;
                max = Math.floor(raised);
            }
        } catch {
            /* a missing allowance keeps the short cooldown */
        }
    }
    if (!isAdminPoster && (!checkRate(`uid:${user.uid}`, windowMs, max) || !checkRate(`ip:${ip}`, windowMs, Math.max(max * 2, max)))) {
        const raisedWindow = windowMs > 120000;
        return json(env, request, 429, {
            ok: false,
            error: raisedWindow
                ? 'You have used your messages for now. Try again later.'
                : `Please wait ${Math.ceil(windowMs / 1000)} seconds before you can send another message.`,
            retryAfterMs: windowMs,
            reason: raisedWindow ? 'quota' : 'cooldown',
        });
    }

    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }

    const routeId = String(body.routeId || '').trim();
    if (!isSafeRtdbKey(routeId)) {
        return json(env, request, 400, { ok: false, error: 'Invalid routeId' });
    }

    const requestedAttachments = sanitizeCommunityAttachments(body.attachments, { admin: isAdminPoster });
    const storedAttachments = [];
    for (const url of requestedAttachments) {
        const placed = await placeCommunityImage(env, request, url);
        if (!placed) {
            return json(env, request, 400, { ok: false, error: 'Could not store that photo on Next Train.' });
        }
        if (!storedAttachments.includes(placed)) storedAttachments.push(placed);
    }
    const attachments = storedAttachments;
    const linkUrl = isAdminPoster ? sanitizeCommunityLinkUrl(body.linkUrl) : '';
    const cleaned = isAdminPoster ? sanitizeAdminBody(body.body || '') : sanitizeBody(body.body || '');
    if (!cleaned.ok && cleaned.verdict === 'block') {
        return json(env, request, 400, {
            ok: false,
            error: cleaned.error,
            blocked: true,
        });
    }
    const heldForReview = !isAdminPoster && cleaned.verdict === 'review';
    const text = cleaned.text;
    if (text.length < 2 && !attachments.length && !linkUrl) {
        return json(env, request, 400, { ok: false, error: 'Write a short message.' });
    }

    // Shadow-ban check
    try {
        const flags = await rtdbGet(env, `users/${user.uid}/flags`);
        if (flags?.shadowBanned === true) {
            const until = Number(flags.shadowBannedUntil || 0);
            if (!until || until === 0 || until > Date.now()) {
                // Silent success — author thinks it posted; do not write
                return json(env, request, 200, {
                    ok: true,
                    shadowSilenced: true,
                    post: { postId: newId('cp'), routeId, body: text, uid: user.uid, timestamp: Date.now() },
                });
            }
        }
    } catch {
        // Fail open on flags read errors (rules/SA) — still sanitize + rate limit
    }

    const postId = String(body.postId || newId('cp')).slice(0, 80);
    if (!isSafeRtdbKey(postId)) {
        return json(env, request, 400, { ok: false, error: 'Invalid postId' });
    }
    const category = ['general', 'delay', 'safety', 'other', 'system'].includes(body.category)
        ? body.category
        : 'general';
    const payload = {
        postId,
        routeId,
        region: String(body.region || '').slice(0, 8) || null,
        body: text,
        category,
        uid: user.uid,
        displayName: String(body.displayName || user.displayName || 'Passenger').slice(0, 80),
        photoURL: sanitizeCommunityPhotoUrl(body.photoURL || user.photoURL || '') || null,
        timestamp: Date.now(),
        ...(String(body.station || '').replace(/\s+STATION\s*$/i, '').trim()
            ? {
                station: String(body.station || '').replace(/\s+STATION\s*$/i, '').trim().slice(0, 80),
                stationAutoLocated: body.stationAutoLocated === true || body.stationAutoLocated === '1' || body.stationAutoLocated === 1,
            }
            : {}),
        hidden: false,
        replyCount: 0,
        appVersion: await postedAppVersion(env, user.uid, body.appVersion),
        via: 'community_worker',
    };
    const defaultRouteId = String(body.defaultRouteId || '').trim().slice(0, 40);
    if (defaultRouteId && isSafeRtdbKey(defaultRouteId)) payload.defaultRouteId = defaultRouteId;
    const diagnostics = communityDiagnostics(body.diagnostics);
    if (attachments.length) {
        payload.attachments = attachments.map((url) => ({ kind: 'image', url }));
    }
    if (linkUrl) payload.linkUrl = linkUrl;
    if (isAdminPoster) {
        const card = communityLinkPreview(body.linkPreview);
        if (card) payload.linkPreview = card;
    }
    if (body.replyTo && typeof body.replyTo === 'object') {
        const quoteUid = String(body.replyTo.uid || '').slice(0, 80);
        payload.replyTo = {
            postId: String(body.replyTo.postId || '').slice(0, 80),
            displayName: String(body.replyTo.displayName || '').slice(0, 80),
            body: quoteSnapshot(body.replyTo.body),
        };
        if (quoteUid && isSafeRtdbKey(quoteUid)) payload.replyTo.uid = quoteUid;
    }
    const contactEmail = String(body.email || user.email || '').slice(0, 120) || null;
    const contactDevice = String(body.deviceId || '').slice(0, 120);

    try {
        if (heldForReview) {
            const reportId = newId('mr');
            await rtdbWritePreferred(env, `moderation_queue/${reportId}`, {
                reportId,
                type: 'auto_hold',
                source: 'community_post',
                reason: 'mild_or_ambiguous',
                routeId,
                targetUid: user.uid,
                targetPostId: postId,
                deviceId: contactDevice || null,
                contact: contactEmail,
                snippet: text,
                body: text,
                publish: { kind: 'community_post', routeId, payload },
                reportedByUid: user.uid,
                reportedByDeviceId: contactDevice || null,
                timestamp: Date.now(),
                status: 'open',
                appVersion: payload.appVersion,
            }, idToken);
            return json(env, request, 200, {
                ok: true,
                held: true,
                message: cleaned.error,
                reportId,
            });
        }
        const activity = {
            kind: 'post',
            postId,
            uid: payload.uid,
            timestamp: payload.timestamp,
            ...(contactEmail ? { email: contactEmail } : {}),
            ...(contactDevice ? { deviceId: contactDevice } : {}),
            ...(diagnostics ? { diagnostics } : {}),
        };
        if (hasFirebaseAdminEnv(env)) {
            const indexRow = communityIndexRow(payload);
            await rtdbUpdate(env, {
                [`route_community/${routeId}/posts/${postId}`]: payload,
                [`community_activity/${routeId}/${postId}`]: activity,
                ...(indexRow ? { [`community_index/${routeId}/${postId}`]: indexRow } : {}),
            });
        } else {
            await rtdbWriteWithUserToken(env, `route_community/${routeId}/posts/${postId}`, payload, idToken);
            try {
                await rtdbWriteWithUserToken(env, `community_activity/${routeId}/${postId}`, activity, idToken);
            } catch { /* index is optional when Admin is unset */ }
            const indexRow = communityIndexRow(payload);
            if (indexRow) {
                try {
                    await rtdbWriteWithUserToken(env, `community_index/${routeId}/${postId}`, indexRow, idToken);
                } catch { /* the phone writes the same row if this misses */ }
            }
        }
        let publicPoints = null;
        try {
            publicPoints = await applyCommunityPublicPoints(env, {
                uid: user.uid,
                eventId: postId,
                snapshotPoints: body.snapshotPoints,
                dayKey: body.dayKey,
            });
        } catch (pointsError) {
            console.error('Community public points update failed', pointsError);
        }
        return json(env, request, 200, { ok: true, post: payload, publicPoints });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Write failed' });
    }
}

/**
 * Drop messages past the fixed room depth.
 * Shallow keys, then limitToLast for the kept window, then a short page of
 * older rows. This does not download every room in one response.
 * Quotes already stored on newer messages are separate fields and stay.
 */
async function trimRouteBuckets(env) {
    const shallow = await rtdbQuery(env, 'route_community', { shallow: 'true' });
    if (!shallow || typeof shallow !== 'object') return { deleted: 0 };
    let deleted = 0;
    const depth = COMMUNITY_BUCKET_DEPTH;
    for (const routeId of Object.keys(shallow)) {
        if (!isSafeRtdbKey(routeId)) continue;
        let windowPosts;
        try {
            windowPosts = await rtdbQuery(env, `route_community/${routeId}/posts`, {
                orderBy: '"timestamp"',
                limitToLast: String(depth),
            });
        } catch {
            continue;
        }
        const keptEntries = windowPosts && typeof windowPosts === 'object' ? Object.entries(windowPosts) : [];
        if (keptEntries.length < depth) continue;
        let cutoff = Infinity;
        keptEntries.forEach(([, post]) => {
            const ts = Number(post?.timestamp) || 0;
            if (ts && ts < cutoff) cutoff = ts;
        });
        if (!Number.isFinite(cutoff)) continue;
        const keptIds = new Set(keptEntries.map(([id]) => id));
        for (let page = 0; page < 4; page += 1) {
            let stale;
            try {
                stale = await rtdbQuery(env, `route_community/${routeId}/posts`, {
                    orderBy: '"timestamp"',
                    endAt: String(cutoff),
                    limitToFirst: '20',
                });
            } catch {
                break;
            }
            const rows = stale && typeof stale === 'object'
                ? Object.entries(stale).filter(([id]) => !keptIds.has(id) && isSafeRtdbKey(id))
                : [];
            if (!rows.length) break;
            const updates = {};
            rows.forEach(([postId, post]) => {
                updates[`route_community/${routeId}/posts/${postId}`] = null;
                updates[`route_community/${routeId}/post_reactions/${postId}`] = null;
                updates[`community_activity/${routeId}/${postId}`] = null;
                updates[`community_index/${routeId}/${postId}`] = null;
                Object.keys(post?.replies || {}).forEach((replyId) => {
                    if (!isSafeRtdbKey(replyId)) return;
                    updates[`community_activity/${routeId}/${replyId}`] = null;
                    updates[`community_index/${routeId}/${replyId}`] = null;
                });
            });
            await rtdbUpdate(env, updates);
            deleted += rows.length;
            if (rows.length < 20) break;
        }
    }
    return { deleted };
}

/** Rewrite an operator's own post. Body only. No edited flag. */
async function handleCommunityEdit(env, request, user, idToken, body) {
    if (!isOperator(user)) {
        return json(env, request, 403, { ok: false, error: 'Operators only.' });
    }
    if (!checkRate(`edit:${user.uid}`, 60_000, 20)) {
        return json(env, request, 429, { ok: false, error: 'Please wait a moment.' });
    }
    const routeId = String(body.routeId || '').trim();
    const postId = String(body.postId || '').trim();
    if (!isSafeRtdbKey(routeId) || !isSafeRtdbKey(postId)) {
        return json(env, request, 400, { ok: false, error: 'Invalid message.' });
    }
    const clean = sanitizeAdminBody(body.body);
    if (!clean.ok) return json(env, request, 400, { ok: false, error: clean.error || 'Could not save that message.' });
    if (clean.text.length < 2) return json(env, request, 400, { ok: false, error: 'Write a short message.' });
    const path = `route_community/${routeId}/posts/${postId}`;
    let current;
    try {
        current = await rtdbGet(env, path);
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Could not read that message.' });
    }
    if (!current || typeof current !== 'object') {
        return json(env, request, 404, { ok: false, error: 'That message is gone.' });
    }
    if (String(current.uid || '') !== user.uid) {
        return json(env, request, 403, { ok: false, error: 'You can only edit your own message.' });
    }
    const patched = await rtdbUserRequest(env, path, idToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: clean.text }),
    });
    if (!patched.ok) {
        const t = await patched.text();
        return json(env, request, 500, { ok: false, error: `Could not save that message (${patched.status}): ${t.slice(0, 160)}` });
    }
    return json(env, request, 200, { ok: true, body: clean.text });
}

async function handleCommunityDelete(request, env) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
        return json(env, request, 401, { ok: false, error: 'Missing Authorization' });
    }
    const idToken = authHeader.slice(7).trim();
    let user;
    try {
        user = await verifyIdToken(env, idToken);
    } catch (e) {
        return json(env, request, 401, { ok: false, error: e.message || 'Unauthorized' });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    if (body.op === 'edit') return handleCommunityEdit(env, request, user, idToken, body);
    const routeId = String(body.routeId || '').trim();
    const postId = String(body.postId || '').trim();
    const replyId = String(body.replyId || '').trim();
    const mode = body.mode === 'purge' ? 'purge' : 'tombstone';
    if (!isSafeRtdbKey(routeId) || !isSafeRtdbKey(postId) || (replyId && !isSafeRtdbKey(replyId))) {
        return json(env, request, 400, { ok: false, error: 'Invalid message.' });
    }
    const isAdmin = isOperator(user);
    if (!isAdmin && mode === 'purge') {
        return json(env, request, 403, { ok: false, error: 'You can only delete your own message.' });
    }
    if (!isAdmin && !checkRate(`del:${user.uid}`, 60_000, 12)) {
        return json(env, request, 429, { ok: false, error: 'Please wait a moment before deleting another message.' });
    }
    const path = replyId
        ? `route_community/${routeId}/posts/${postId}/replies/${replyId}`
        : `route_community/${routeId}/posts/${postId}`;
    let current;
    try {
        current = await rtdbGet(env, path);
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Could not read that message.' });
    }
    if (!current || typeof current !== 'object') {
        return json(env, request, 200, { ok: true, missing: true });
    }
    if (!isAdmin && String(current.uid || '') !== user.uid) {
        return json(env, request, 403, { ok: false, error: 'You can only delete your own message.' });
    }
    const actor = !isAdmin || body.as === 'author' ? 'author' : 'admin';
    const archiveKey = replyId || postId;
    const archivePath = `community_deleted/${routeId}/${archiveKey}`;
    const archive = mode === 'tombstone'
        ? communityDeletedArchive(current, { actor, routeId, postId, replyId, now: Date.now() })
        : null;
    try {
        if (isAdmin) {
            if (mode === 'purge') {
                const removed = await rtdbUserRequest(env, path, idToken, { method: 'DELETE' });
                if (!removed.ok && removed.status !== 404) {
                    const t = await removed.text();
                    throw new Error(`RTDB delete failed (${removed.status}): ${t.slice(0, 200)}`);
                }
                const extras = replyId
                    ? [`community_activity/${routeId}/${replyId}`, `community_index/${routeId}/${replyId}`, archivePath]
                    : [
                        `route_community/${routeId}/post_reactions/${postId}`,
                        `community_activity/${routeId}/${postId}`,
                        `community_index/${routeId}/${postId}`,
                        archivePath,
                        ...Object.keys(current.replies || {}).filter((id) => isSafeRtdbKey(id)).flatMap((id) => [
                            `community_activity/${routeId}/${id}`,
                            `community_index/${routeId}/${id}`,
                            `community_deleted/${routeId}/${id}`,
                        ]),
                    ];
                await Promise.all(extras.map((extra) => rtdbUserRequest(env, extra, idToken, { method: 'DELETE' }).catch(() => {})));
                return json(env, request, 200, { ok: true, mode: 'purge' });
            }
            const patch = communityTombstonePatch(actor);
            if (archive && hasFirebaseAdminEnv(env)) {
                await rtdbUpdate(env, { [archivePath]: archive });
            }
            const patched = await rtdbUserRequest(env, path, idToken, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(patch),
            });
            if (!patched.ok) {
                const t = await patched.text();
                throw new Error(`RTDB update failed (${patched.status}): ${t.slice(0, 200)}`);
            }
            if (hasFirebaseAdminEnv(env)) {
                await rtdbUpdate(env, { [`community_index/${routeId}/${archiveKey}`]: null }).catch(() => {});
            }
            return json(env, request, 200, { ok: true, mode: 'tombstone', deletedBy: actor, body: patch.body });
        }
        if (mode === 'purge') {
            return json(env, request, 403, { ok: false, error: 'You can only delete your own message.' });
        }
        const patch = communityTombstonePatch(actor);
        const updates = {};
        if (archive) updates[archivePath] = archive;
        updates[`community_index/${routeId}/${archiveKey}`] = null;
        Object.entries(patch).forEach(([key, value]) => {
            updates[`${path}/${key}`] = value;
        });
        await rtdbUpdate(env, updates);
        return json(env, request, 200, { ok: true, mode: 'tombstone', deletedBy: actor, body: patch.body });
    } catch (e) {
        return json(env, request, 500, { ok: false, error: e.message || 'Could not delete that message.' });
    }
}

async function handlePublicJoined(request, env) {
    const uid = String(new URL(request.url).searchParams.get('uid') || '').trim();
    if (!isSafeRtdbKey(uid) || uid.length > 128) return json(env, request, 400, { createdAt: 0 });
    if (!hasFirebaseAdminEnv(env)) return json(env, request, 200, { createdAt: 0 });
    const profile = await rtdbGet(env, `public_profile/${uid}`).catch(() => null);
    const have = Number(profile?.createdAt) || 0;
    if (have > 1e11) return json(env, request, 200, { createdAt: have });
    const [user, directory] = await Promise.all([
        rtdbGet(env, `users/${uid}`).catch(() => null),
        rtdbGet(env, `account_directory/${uid}`).catch(() => null),
    ]);
    let ms = publicJoinedMs({ profile, user, directory });
    if (!ms) {
        const auth = await lookupAuthAccountName(env, uid).catch(() => null);
        ms = publicJoinedMs({ profile, user, directory, auth });
    }
    if (ms && profile && typeof profile === 'object') {
        await rtdbUpdate(env, { [`public_profile/${uid}/createdAt`]: ms }).catch(() => {});
    }
    return json(env, request, 200, { createdAt: ms || 0 });
}

async function seedCommunityIndex(env) {
    if (!hasFirebaseAdminEnv(env)) return;
    const rooms = await rtdbQuery(env, 'route_community', { shallow: 'true' });
    if (!rooms || typeof rooms !== 'object') return;
    for (const routeId of Object.keys(rooms)) {
        if (!isSafeRtdbKey(routeId)) continue;
        let existing = null;
        try {
            existing = await rtdbQuery(env, `community_index/${routeId}`, { shallow: 'true' });
        } catch {
            continue;
        }
        if (existing && typeof existing === 'object' && Object.keys(existing).length) continue;
        let posts = null;
        try {
            posts = await rtdbQuery(env, `route_community/${routeId}/posts`, {
                orderBy: '"timestamp"',
                limitToLast: String(COMMUNITY_INDEX_LIMIT),
            });
        } catch {
            continue;
        }
        const stamps = [];
        Object.entries(posts || {}).forEach(([postId, post]) => {
            if (!isSafeRtdbKey(postId) || !post || typeof post !== 'object') return;
            const postRow = communityIndexRow(post);
            if (postRow) stamps.push([postId, postRow]);
            Object.entries(post.replies || {}).forEach(([replyId, reply]) => {
                if (!isSafeRtdbKey(replyId)) return;
                const replyRow = communityIndexRow(reply, { replyToPostId: postId });
                if (replyRow) stamps.push([replyId, replyRow]);
            });
        });
        stamps.sort((a, b) => b[1].t - a[1].t);
        const updates = {};
        stamps.slice(0, COMMUNITY_INDEX_LIMIT).forEach(([id, row]) => {
            updates[`community_index/${routeId}/${id}`] = row;
        });
        if (Object.keys(updates).length) await rtdbUpdate(env, updates);
    }
}

const MESSAGE_PERSONAL_FIELDS = ['email', 'deviceId', 'diagnostics', 'contact', 'phone', 'accountUid', 'reportedByEmail'];
const CONTACT_PERSONAL_FIELDS = ['email', 'contact', 'phone', 'reportedByEmail', 'diagnostics'];

function personalKey(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[.#$[\]/]/.test(value);
}

/** Paths whose current value is personal and should be deleted. Does not record the value. */
function personalNulls(prefix, value, fields, out) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [key, child] of Object.entries(value)) {
        if (!personalKey(key) || key === 'replies') continue;
        const path = `${prefix}/${key}`;
        if (fields.includes(key) && child != null) out[path] = null;
        else personalNulls(path, child, fields, out);
    }
}

async function flushPersonalNulls(env, updates) {
    const keys = Object.keys(updates);
    for (let i = 0; i < keys.length; i += 80) {
        const slice = {};
        for (const key of keys.slice(i, i + 80)) slice[key] = null;
        await rtdbUpdate(env, slice);
    }
}

/**
 * One pass over public rooms. Deletes email, phone id, and phone-model
 * diagnostics. The account id on a message stays, because replies and
 * reactions address that person by it. A clean pass records a marker so
 * this does not download the rooms again.
 */
async function collectPublicPersonalUpdates(env) {
    const updates = {};
    const failed = [];
    let posts = 0;
    let replies = 0;
    let reports = 0;
    let pings = 0;
    let votes = 0;
    let profiles = 0;
    let presence = 0;

    const rooms = await rtdbGet(env, 'route_community').catch(() => { failed.push('route_community'); return null; });
    if (rooms && typeof rooms === 'object') {
        for (const [routeId, room] of Object.entries(rooms)) {
            if (!personalKey(routeId) || !room || typeof room !== 'object') continue;
            for (const bucket of ['presence', 'typing']) {
                const rows = room[bucket];
                if (!rows || typeof rows !== 'object' || !Object.keys(rows).length) continue;
                updates[`route_community/${routeId}/${bucket}`] = null;
                presence += Object.keys(rows).length;
            }
            if (!room.posts || typeof room.posts !== 'object') continue;
            for (const [postId, post] of Object.entries(room.posts)) {
                if (!personalKey(postId) || !post || typeof post !== 'object') continue;
                const before = Object.keys(updates).length;
                personalNulls(`route_community/${routeId}/posts/${postId}`, post, MESSAGE_PERSONAL_FIELDS, updates);
                if (Object.keys(updates).length > before) posts += 1;
                const replyMap = post.replies;
                if (replyMap && typeof replyMap === 'object') {
                    for (const replyId of Object.keys(replyMap)) {
                        if (!personalKey(replyId)) continue;
                        const replyBefore = Object.keys(updates).length;
                        personalNulls(
                            `route_community/${routeId}/posts/${postId}/replies/${replyId}`,
                            replyMap[replyId],
                            MESSAGE_PERSONAL_FIELDS,
                            updates,
                        );
                        if (Object.keys(updates).length > replyBefore) replies += 1;
                    }
                }
            }
        }
    }

    const delays = await rtdbGet(env, 'delay_reports').catch(() => { failed.push('delay_reports'); return null; });
    if (delays && typeof delays === 'object') {
        for (const [reportId, report] of Object.entries(delays)) {
            if (!personalKey(reportId)) continue;
            const before = Object.keys(updates).length;
            personalNulls(`delay_reports/${reportId}`, report, MESSAGE_PERSONAL_FIELDS, updates);
            if (Object.keys(updates).length > before) reports += 1;
        }
    }

    const rides = await rtdbGet(env, 'ride_pings').catch(() => { failed.push('ride_pings'); return null; });
    if (rides && typeof rides === 'object') {
        for (const [routeId, routePings] of Object.entries(rides)) {
            if (!personalKey(routeId) || !routePings || typeof routePings !== 'object') continue;
            for (const [pingId, ping] of Object.entries(routePings)) {
                if (!personalKey(pingId)) continue;
                const before = Object.keys(updates).length;
                personalNulls(`ride_pings/${routeId}/${pingId}`, ping, CONTACT_PERSONAL_FIELDS, updates);
                if (Object.keys(updates).length > before) pings += 1;
            }
        }
    }

    const rideVotes = await rtdbGet(env, 'ride_votes').catch(() => { failed.push('ride_votes'); return null; });
    if (rideVotes && typeof rideVotes === 'object') {
        for (const [routeId, sharers] of Object.entries(rideVotes)) {
            if (!personalKey(routeId) || !sharers || typeof sharers !== 'object') continue;
            for (const [sharerId, voters] of Object.entries(sharers)) {
                if (!personalKey(sharerId) || !voters || typeof voters !== 'object') continue;
                for (const [voterId, vote] of Object.entries(voters)) {
                    if (!personalKey(voterId)) continue;
                    personalNulls(`ride_votes/${routeId}/${sharerId}/${voterId}`, vote, CONTACT_PERSONAL_FIELDS, updates);
                }
            }
        }
    }

    const polls = await rtdbGet(env, 'polls').catch(() => { failed.push('polls'); return null; });
    if (polls && typeof polls === 'object') {
        for (const [pollId, poll] of Object.entries(polls)) {
            if (!personalKey(pollId) || !poll || typeof poll !== 'object') continue;
            for (const [voteId, vote] of Object.entries(poll)) {
                if (voteId === '_meta' || !personalKey(voteId)) continue;
                const before = Object.keys(updates).length;
                personalNulls(`polls/${pollId}/${voteId}`, vote, MESSAGE_PERSONAL_FIELDS, updates);
                if (Object.keys(updates).length > before) votes += 1;
            }
        }
    }

    const profileMap = await rtdbGet(env, 'public_profile').catch(() => { failed.push('public_profile'); return null; });
    if (profileMap && typeof profileMap === 'object') {
        for (const [uid, profile] of Object.entries(profileMap)) {
            if (!personalKey(uid)) continue;
            const before = Object.keys(updates).length;
            personalNulls(`public_profile/${uid}`, profile, MESSAGE_PERSONAL_FIELDS, updates);
            if (Object.keys(updates).length > before) profiles += 1;
        }
    }

    const index = await rtdbGet(env, 'community_index').catch(() => { failed.push('community_index'); return null; });
    if (index && typeof index === 'object') {
        for (const [routeId, rows] of Object.entries(index)) {
            if (!personalKey(routeId) || !rows || typeof rows !== 'object') continue;
            for (const [messageId, row] of Object.entries(rows)) {
                if (!personalKey(messageId)) continue;
                personalNulls(`community_index/${routeId}/${messageId}`, row, MESSAGE_PERSONAL_FIELDS, updates);
            }
        }
    }

    return {
        updates,
        posts,
        replies,
        reports,
        pings,
        votes,
        profiles,
        presence,
        fields: Object.keys(updates).length,
        failed,
    };
}

/**
 * Hourly. One shallow key list, then only rows whose expiresAt is already past
 * the receiver window plus grace. A live share is not in that query.
 */
export async function sweepAbandonedRidePings(env, now = Date.now()) {
    const plan = await planAbandonedRideDeletes({
        now,
        listRoutes: async () => {
            const shallow = await rtdbQuery(env, 'ride_pings', { shallow: 'true' });
            if (!shallow || typeof shallow !== 'object') return [];
            return Object.keys(shallow);
        },
        listExpired: async (routeId, endAtMs) => rtdbQuery(env, `ride_pings/${routeId}`, {
            orderBy: '"expiresAt"',
            endAt: String(endAtMs),
        }),
    });
    const paths = plan.paths || [];
    for (let i = 0; i < paths.length; i += 80) {
        const slice = {};
        for (const path of paths.slice(i, i + 80)) slice[path] = null;
        await rtdbUpdate(env, slice);
    }
    return {
        ok: true,
        routes: plan.routes,
        scanned: plan.scanned,
        kept: plan.kept,
        deleted: paths.length,
    };
}

async function stripPublicPersonalData(env) {
    const marker = await rtdbGet(env, 'config/public_identity_stripped_v2').catch(() => null);
    if (Number(marker) > 0) return { skipped: true };
    let last = null;
    for (let pass = 0; pass < 2; pass += 1) {
        const found = await collectPublicPersonalUpdates(env);
        last = found;
        if (found.failed.length) {
            if (found.fields) await flushPersonalNulls(env, found.updates);
            console.log(JSON.stringify({ event: 'public_identity_strip_read_failed', pass, failed: found.failed, fields: found.fields }));
            return { clean: false, pass, failed: found.failed };
        }
        if (!found.fields) {
            await rtdbWrite(env, 'config/public_identity_stripped_v2', Date.now());
            return { clean: true, pass };
        }
        await flushPersonalNulls(env, found.updates);
        console.log(JSON.stringify({
            event: 'public_identity_stripped',
            pass,
            posts: found.posts,
            replies: found.replies,
            reports: found.reports,
            pings: found.pings,
            votes: found.votes,
            profiles: found.profiles,
            presence: found.presence,
            fields: found.fields,
        }));
    }
    return last;
}

const NOTICE_CARD_MISS_MS = 6 * 60 * 60 * 1000;
const archiveTargetCache = new Map();

async function readArchiveTarget(env, source) {
    const hit = archiveTargetCache.get(source);
    if (hit && Date.now() - hit.at < 60_000) return { ok: true, node: hit.node };
    if (!checkRate('alert-card-archive', 60_000, 20)) return { ok: false, limited: true };
    let archive = null;
    try { archive = await rtdbGet(env, `notices_archive/${source}`); } catch { archive = null; }
    archiveTargetCache.set(source, { at: Date.now(), node: archive });
    return { ok: true, node: archive };
}

function noticeCardKey(source, id) {
    return `notice-cards/${source}/${id}.json`;
}

function clipNoticeText(value, max) {
    const text = typeof value === 'string' ? value.trim() : '';
    return text ? text.slice(0, max) : '';
}

function clipNoticeUrl(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text || text.length > 500) return '';
    if (text.startsWith('/') && !text.startsWith('//')) return text;
    if (/^https:\/\//i.test(text)) return text;
    return '';
}

/** Public fields only. No account, email, phone, or vote list. */
export function slimPublicNotice(node, id) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return null;
    const imageUrls = [];
    (Array.isArray(node.imageUrls) ? node.imageUrls : []).forEach((item) => {
        const url = clipNoticeUrl(item);
        if (url && !imageUrls.includes(url)) imageUrls.push(url);
    });
    const notice = {
        id: clipNoticeText(node.id, 80) || String(id || ''),
        title: clipNoticeText(node.title, 200),
        message: clipNoticeText(node.message, 12000),
        text: clipNoticeText(node.text, 12000),
        imageUrls: imageUrls.slice(0, 8),
        imageUrl: clipNoticeUrl(node.imageUrl) || null,
        ctaUrl: clipNoticeUrl(node.ctaUrl) || null,
        ctaText: clipNoticeText(node.ctaText, 80) || null,
        expiresAt: Number(node.expiresAt) || 0,
        postedAt: Number(node.postedAt || node.timestamp) || 0,
        severity: clipNoticeText(node.severity, 20) || null,
        deleted: !!node.deleted,
        hidden: !!node.hidden,
    };
    if (!notice.id) return null;
    const hasBody = notice.message || notice.text || notice.title || notice.imageUrls.length || notice.imageUrl || notice.ctaUrl;
    return hasBody ? notice : null;
}

export function noticeCardEnded(notice, fromArchive = false) {
    const expiresAt = Number(notice?.expiresAt || 0);
    return !!(fromArchive || notice?.deleted || notice?.hidden || (expiresAt && expiresAt <= Date.now()));
}

function pickArchivedNotice(node, id) {
    if (!node || typeof node !== 'object') return null;
    let best = null;
    let bestAt = -1;
    const consider = (row, key) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return;
        const rowId = String(row.id || '');
        const keyId = String(key || '').replace(/_\d+$/, '');
        if (rowId !== id && keyId !== id) return;
        if (!row.message && !row.text && !row.title && !row.imageUrls && !row.imageUrl && !row.ctaUrl) return;
        const at = Number(row.archivedAt || row.postedAt || row.timestamp || 0);
        if (!best || at >= bestAt) {
            best = row;
            bestAt = at;
        }
    };
    if (node.message || node.text || node.id) consider(node, '');
    Object.entries(node).forEach(([key, value]) => {
        if (!value || typeof value !== 'object') return;
        if (value.message || value.text || value.title || value.imageUrls || value.id || value.ctaUrl) consider(value, key);
        else Object.entries(value).forEach(([innerKey, inner]) => consider(inner, innerKey));
    });
    return best;
}

async function readNoticeCardObject(env, source, id) {
    if (!env.ALERT_IMAGES) return null;
    const obj = await env.ALERT_IMAGES.get(noticeCardKey(source, id));
    if (!obj) return null;
    try { return await obj.json(); } catch { return null; }
}

async function writeNoticeCardObject(env, source, id, payload) {
    if (!env.ALERT_IMAGES) return false;
    await env.ALERT_IMAGES.put(noticeCardKey(source, id), JSON.stringify(payload), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });
    return true;
}

async function storeNoticeCard(env, source, notice, sealed = false) {
    const src = String(source || '').trim();
    const id = String(notice?.id || '').trim();
    if (!isSafeRtdbKey(src) || !isSafeRtdbKey(id)) return false;
    const slim = slimPublicNotice(notice, id);
    if (!slim) return false;
    const ended = noticeCardEnded(slim, false);
    return writeNoticeCardObject(env, src, slim.id, {
        notice: slim,
        storedAt: Date.now(),
        sealed: !!(sealed || ended),
    });
}

/**
 * A shared notice stays readable after it leaves the live list.
 * A sealed card is the archive copy in R2. An open card is refreshed from
 * the live row. The archive for that one route is read once, then kept.
 */
async function loadNoticeCard(env, source, id) {
    const cached = await readNoticeCardObject(env, source, id);
    if (cached?.notice && cached.sealed) {
        return { notice: cached.notice, ended: true, sealed: true };
    }
    if (cached?.missing && Date.now() - Number(cached.storedAt || 0) < NOTICE_CARD_MISS_MS) return null;

    let live = null;
    try { live = await rtdbGet(env, `notices/${source}/${id}`); } catch { live = null; }
    const liveSlim = slimPublicNotice(live, id);
    if (liveSlim) {
        const ended = noticeCardEnded(liveSlim, false);
        await writeNoticeCardObject(env, source, id, { notice: liveSlim, storedAt: Date.now(), sealed: ended });
        return { notice: liveSlim, ended, sealed: ended };
    }

    const archive = await readArchiveTarget(env, source);
    if (archive.limited) {
        if (cached?.notice) {
            return { notice: cached.notice, ended: noticeCardEnded(cached.notice, true), sealed: false };
        }
        return { limited: true };
    }
    const archived = slimPublicNotice(pickArchivedNotice(archive.node, id), id);
    if (archived) {
        await writeNoticeCardObject(env, source, id, { notice: archived, storedAt: Date.now(), sealed: true });
        return { notice: archived, ended: true, sealed: true };
    }
    if (cached?.notice) {
        await writeNoticeCardObject(env, source, id, { notice: cached.notice, storedAt: Date.now(), sealed: true });
        return { notice: cached.notice, ended: noticeCardEnded(cached.notice, true), sealed: true };
    }
    await writeNoticeCardObject(env, source, id, { missing: true, storedAt: Date.now() });
    return null;
}

async function handleNoticeCardPost(request, env) {
    const gate = await requireOperator(request, env);
    if (gate.response) return gate.response;
    if (!env.ALERT_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Notice storage is not ready yet.' });
    }
    let body;
    try { body = await request.json(); } catch {
        return json(env, request, 400, { ok: false, error: 'Invalid JSON' });
    }
    const source = String(body?.source || '').trim();
    const id = String(body?.id || body?.notice?.id || '').trim();
    const slim = slimPublicNotice({ ...(body?.notice || {}), id }, id);
    if (!slim || !isSafeRtdbKey(source) || !isSafeRtdbKey(slim.id)) {
        return json(env, request, 400, { ok: false, error: 'That notice cannot be stored.' });
    }
    const ok = await storeNoticeCard(env, source, { ...slim, id: slim.id }, body?.sealed === true);
    if (!ok) return json(env, request, 503, { ok: false, error: 'Notice storage is not ready yet.' });
    return json(env, request, 200, { ok: true });
}

async function handleNoticeCardGet(request, env, source, id) {
    if (!isSafeRtdbKey(source) || !isSafeRtdbKey(id)) {
        return json(env, request, 400, { ok: false, error: 'That notice cannot be opened.' });
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRate(`alert-card:${ip}`, 60_000, 30)) {
        return json(env, request, 429, { ok: false, error: 'Slow down a moment.' });
    }
    if (!env.ALERT_IMAGES) {
        return json(env, request, 503, { ok: false, error: 'Notice storage is not ready yet.' });
    }
    const loaded = await loadNoticeCard(env, source, id);
    if (loaded?.limited) return json(env, request, 429, { ok: false, error: 'Slow down a moment.' });
    if (!loaded?.notice) return json(env, request, 404, { ok: false, error: 'Not found' });
    const res = json(env, request, 200, { ok: true, ended: !!loaded.ended, notice: loaded.notice });
    res.headers.set('Cache-Control', loaded.sealed ? 'public, max-age=86400' : 'public, max-age=120');
    return res;
}

export default {
    async fetch(request, env) {
        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(env, request) });
        }
        const url = new URL(request.url);
        if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
            return json(env, request, 200, { ok: true, service: 'nexttrain-community' });
        }
        if (request.method === 'GET' && url.pathname === '/community/joined') {
            return handlePublicJoined(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/alerts/image') {
            return handleAlertImageUpload(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/alerts/card') {
            return handleNoticeCardPost(request, env);
        }
        if (request.method === 'GET') {
            const noticeCard = url.pathname.match(/^\/alerts\/card\/([A-Za-z0-9_-]{1,80})\/([A-Za-z0-9_-]{1,80})$/);
            if (noticeCard) return handleNoticeCardGet(request, env, noticeCard[1], noticeCard[2]);
        }
        if (request.method === 'POST' && url.pathname === '/alerts/file') {
            return handlePublicDocumentUpload(request, env, {
                binding: 'ALERT_IMAGES',
                key: (file) => `alerts/${file}`,
                url: (origin, file) => `${origin}/alerts/${file}`,
            });
        }
        if (request.method === 'POST' && url.pathname === '/community/image') {
            return handleCommunityImageUpload(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/community/file') {
            return handlePublicDocumentUpload(request, env, {
                binding: 'COMMUNITY_IMAGES',
                key: (file) => file,
                url: (origin, file) => `${origin}/community-images/${file}`,
            });
        }
        if (request.method === 'POST' && url.pathname === '/community/image-from-url') {
            return handleCommunityImageImport(request, env);
        }
        if (request.method === 'GET' && url.pathname === '/media/preview') {
            return handleMediaPreview(request, env);
        }
        if (request.method === 'GET' && url.pathname === '/media/file') {
            return handleMediaFile(request, env);
        }
        if (request.method === 'GET') {
            const alertFile = url.pathname.match(/^\/alerts\/([A-Za-z0-9][A-Za-z0-9._-]{0,80})$/);
            if (alertFile) return handleAlertImageGet(request, env, alertFile[1]);
            const communityFile = url.pathname.match(/^\/community-images\/([A-Za-z0-9][A-Za-z0-9._-]{0,80})$/);
            if (communityFile) return handleCommunityImageGet(request, env, communityFile[1]);
        }
        if (request.method === 'POST' && (url.pathname === '/community/post' || url.pathname === '/post')) {
            return handlePost(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/community/points') {
            return handleCommunityPoints(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/community/points-seen') {
            return handleCommunityPointsSeen(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/admin/account-name') {
            return handleAdminAccountName(request, env);
        }
        if (request.method === 'GET' && url.pathname === '/operator/2fa') {
            return handleOperator2faStatus(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/operator/2fa/enroll') {
            return handleOperator2faEnroll(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/operator/2fa/verify') {
            return handleOperator2faVerify(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/account/delete') {
            return handleAccountDelete(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/account/restore') {
            return handleAccountRestore(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/community/message') {
            return handleCommunityDelete(request, env);
        }
        if (request.method === 'POST' && url.pathname === '/admin/notifications/send') {
            return handlePushNotificationsAdmin(request, env);
        }
        if (
            (request.method === 'GET' || request.method === 'POST')
            && url.pathname === '/cron/scheduled-alerts'
        ) {
            if (!await cronAuthorized(request, env)) {
                return json(env, request, 401, { ok: false, error: 'Unauthorized' });
            }
            try {
                if (!hasFirebaseAdminEnv(env)) {
                    return json(env, request, 500, { ok: false, error: 'Firebase Admin env incomplete' });
                }
                const result = await runScheduledAlerts(env);
                return json(env, request, 200, { ok: true, via: 'http-cron', ...result });
            } catch (e) {
                return json(env, request, 500, { ok: false, error: e.message || 'Scheduled alert run failed' });
            }
        }
        if (
            (request.method === 'GET' || request.method === 'POST')
            && url.pathname === '/admin/scheduled-alerts'
        ) {
            try {
                return await handleScheduledAlertsAdmin(request, env);
            } catch (e) {
                return json(env, request, 500, { ok: false, error: e.message || 'Scheduled alert run failed' });
            }
        }
        if (request.method === 'POST' && url.pathname === '/cron/schedule-qa') {
            if (!await cronAuthorized(request, env)) {
                return json(env, request, 401, { ok: false, error: 'Unauthorized' });
            }
            try {
                if (!hasFirebaseAdminEnv(env)) {
                    return json(env, request, 500, { ok: false, error: 'Firebase Admin env incomplete' });
                }
                const body = await request.json().catch(() => ({}));
                const result = await acceptScheduleQaStatus(env, body);
                return json(env, request, 200, { ok: true, ...result });
            } catch (e) {
                return json(env, request, 400, { ok: false, error: e.message || 'Schedule QA status failed' });
            }
        }
        if (request.method === 'POST' && url.pathname === '/community/ttl-wipe') {
            return json(env, request, 200, {
                ok: true,
                deleted: 0,
                kept: 'Community Monitor keeps the full log',
            });
        }
        return json(env, request, 404, { ok: false, error: 'Not found' });
    },

    async scheduled(event, env) {
        // Always publish due alerts on every cron tick. Do not require an exact
        // `event.cron === '*/5 * * * *'` match — Cloudflare can normalize the
        // expression, and a no-op here leaves Monday 00:00 jobs sitting in the queue.
        if (!hasFirebaseAdminEnv(env)) {
            console.error('Scheduled alerts skipped: FIREBASE_PRIVATE_KEY / Admin env incomplete');
            return;
        }
        await stripPublicPersonalData(env).catch((e) => console.error('Public identity strip failed', String(e?.message || e).slice(0, 180)));
        if (String(event?.cron || '') === '0 * * * *') {
            await sweepAbandonedRidePings(env).then((result) => {
                console.log(JSON.stringify({ event: 'abandoned_ride_sweep', ...result }));
            }).catch((e) => console.error('Abandoned ride sweep failed', String(e?.message || e).slice(0, 180)));
            await deidentifyExpiredDeletions(env).then((result) => {
                console.log(JSON.stringify({ event: 'deletion_audit_sweep', ...result }));
            }).catch((e) => console.error('Deletion audit sweep failed', String(e?.message || e).slice(0, 180)));
        }
        await runScheduledAlerts(env).catch((e) => console.error('Scheduled alert run failed', e));
        await seedCommunityIndex(env).catch((e) => console.error('Community index seed failed', e));
    },
};
