/**
 * Next Train — operator suggest-a-reply.
 *
 * POST /suggest   Authorization: Bearer <Firebase ID token>
 *   Body: { deviceId, alias, region, routeId, thread, similar, note, images? }
 *   Returns: { action: "draft", reply } or { action: "halt", reason, questions }
 *
 * POST /edit      same operator token
 *   Body: { text, action }
 *   Returns: { text }  (grammar, summarise, tone, compose). Does not post.
 *
 * GET  /context   shared operator note
 * PUT  /context   { note }  (both allowlisted operators)
 *
 * POST /speak     same operator token
 *   Body: { text, archive?: true }
 *   A long paste is split into Chirp-sized pieces and returned as one audio/mpeg.
 *   archive keeps that audio in R2 and the text in KV. The Cloud key stays on the worker.
 *   GET  /speak/archive
 *   GET  /speak/archive/:id
 *   GET  /speak/archive/:id/audio
 *   DELETE /speak/archive/:id
 *   Secret: GOOGLE_TTS_API_KEY, or GEMINI_API_KEY if that key can call Text-to-Speech.
 *   R2: READALOUD (nexttrain-readaloud). Archive is skipped when that bucket is not bound.
 *
 * Secret: GEMINI_API_KEY
 * Var: FIREBASE_WEB_API_KEY
 * KV: REPLY_CONTEXT (optional until the namespace id is set)
 *
 * POST /brief     same operator token
 *   Body: { kind: "report", digest } or { kind: "crash", crash }
 *   Returns: { text }
 *
 * GET  /unfurl?url=  public. Reads a public https page and returns title,
 *   description, and image. No operator token. No Gemini.
 * GET  /draft?id=   operator. The last Suggest draft for one commuter message.
 * PUT  /draft       { id, html }  operator. Keeps that draft for the next open.
 *
 * The browser never sees the Gemini key. The worker does not download the feedback tree.
 * It may download photo and PDF URLs from this thread when they are on Firebase Storage.
 * The brief digest is posted by the operator. The worker does not read sys_logs.
 */
import { operatorSecondFactorOk } from '../operator-2fa.js';
import {
    applyDraftGuard,
    buildGeminiRequest,
    communityStyleRules,
    feedbackStyleRules,
    geminiText,
    loadSuggestFiles,
    normalizeVoicePrefs,
    parseSuggestResult,
    sanitizeSuggestPayload,
    SUGGEST_NOTE_MAX,
    unansweredCommuterMessages,
} from '../../src/lib/reply-suggest.js';
import {
    buildTextAssistRequest,
    parseTextAssistResult,
} from '../../src/lib/text-assist.js';
import {
    buildBriefRequest,
    buildCrashExplainRequest,
    buildSecurityExplainRequest,
    parseBriefText,
} from '../../src/lib/operator-brief.js';
import {
    isPublicPreviewUrl,
    parseLinkPreviewHtml,
} from '../../src/lib/link-preview.js';
import {
    asksScheduleDay,
    buildReplyScheduleFact,
} from '../../src/lib/reply-schedule-fact.js';
import { DYNAMIC_BASE_URL, REGIONS, ROUTES } from '../../src/lib/config.js';

const ADMIN_EMAILS = new Set(['enockelk@gmail.com', 'thandeka05nxumalo@gmail.com']);
/** New API keys cannot call 2.5 Flash-Lite. 3.5 Flash-Lite is the current low-cost fit. */
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const NOTE_KEY = 'shared-note';
const KNOWLEDGE_KEY = 'prompt-knowledge';
const FEEDBACK_KEY = 'prompt-feedback';
const COMMUNITY_KEY = 'prompt-community';
const PROMPT_MAX = 12000;
const DEFAULT_VOICE = 'en-US-Chirp3-HD-Achernar';

/** @type {Map<string, number[]>} */
const rateBuckets = new Map();

export function corsOriginAllowed(origin, env) {
    if (!origin) return true;
    const allowed = String(env?.ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    if (allowed.includes('*') || allowed.includes(origin)) return true;
    try {
        const host = new URL(origin).hostname.toLowerCase();
        if (host === 'localhost' || host === '127.0.0.1') return true;
        if (host === 'lab.nexttrain.co.za' || host === 'nexttrain.co.za' || host === 'www.nexttrain.co.za') return true;
        if (host.endsWith('.next-train-lab.pages.dev')) return true;
        if (host.endsWith('.github.io')) return true;
    } catch { /* ignore */ }
    return false;
}

function corsHeaders(env, request) {
    const origin = request.headers.get('Origin') || '';
    const headers = {
        'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
        'Access-Control-Expose-Headers': 'X-Readaloud-Id, X-Readaloud-Saved',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
    };
    if (origin && corsOriginAllowed(origin, env)) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
}

function json(env, request, status, body) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(env, request) },
    });
}

function checkRate(key, limit = 20) {
    const now = Date.now();
    const prev = (rateBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
    if (prev.length >= limit) return false;
    prev.push(now);
    rateBuckets.set(key, prev);
    return true;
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
    return {
        uid: user.localId,
        email: String(user.email || '').trim().toLowerCase(),
    };
}

async function requireOperator(env, request) {
    const header = request.headers.get('Authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return { error: 'Sign in required', status: 401 };
    let user;
    try {
        user = await verifyIdToken(env, token);
    } catch (err) {
        return { error: err.message || 'Invalid token', status: 401 };
    }
    if (!ADMIN_EMAILS.has(user.email) || !operatorSessionOk(env, token)) return { error: 'Operators only', status: 403 };
    const path = new URL(request.url).pathname;
    if (!checkRate(`${user.email}:${path}`, 30)) {
        return { error: 'Too many requests. Wait a minute.', status: 429 };
    }
    return { user };
}

async function readSharedNote(env) {
    if (!env?.REPLY_CONTEXT) return '';
    const value = await env.REPLY_CONTEXT.get(NOTE_KEY);
    return String(value || '').slice(0, SUGGEST_NOTE_MAX);
}

async function writeSharedNote(env, note, { clear = false } = {}) {
    if (!env?.REPLY_CONTEXT) return false;
    if (clear) {
        await env.REPLY_CONTEXT.delete(NOTE_KEY);
        return true;
    }
    const text = String(note || '').trim();
    if (!text) return false;
    await env.REPLY_CONTEXT.put(NOTE_KEY, text.slice(0, SUGGEST_NOTE_MAX));
    return true;
}

async function readPrompt(env, key) {
    if (!env?.REPLY_CONTEXT) return '';
    return String(await env.REPLY_CONTEXT.get(key) || '').slice(0, PROMPT_MAX);
}

async function writePrompt(env, key, value, clear) {
    if (!env?.REPLY_CONTEXT) return false;
    if (clear) {
        await env.REPLY_CONTEXT.delete(key);
        return true;
    }
    const text = String(value || '').trim().slice(0, PROMPT_MAX);
    if (!text) {
        await env.REPLY_CONTEXT.delete(key);
        return true;
    }
    await env.REPLY_CONTEXT.put(key, text);
    return true;
}

async function readOperatorContext(env) {
    return {
        note: await readSharedNote(env),
        knowledge: await readPrompt(env, KNOWLEDGE_KEY),
        feedbackPrompt: await readPrompt(env, FEEDBACK_KEY),
        communityPrompt: await readPrompt(env, COMMUNITY_KEY),
        defaults: {
            feedbackPrompt: feedbackStyleRules(),
            communityPrompt: communityStyleRules(),
        },
    };
}

function voiceKey(user) {
    const uid = String(user?.uid || 'operator').replace(/[^\w.-]/g, '').slice(0, 80);
    return `tts:prefs:${uid || 'operator'}`;
}

async function readVoicePrefs(env, user) {
    let raw = {};
    if (env?.REPLY_CONTEXT) {
        try { raw = JSON.parse(await env.REPLY_CONTEXT.get(voiceKey(user)) || '{}'); } catch { raw = {}; }
    }
    return normalizeVoicePrefs(raw);
}

async function writeVoicePrefs(env, request, user) {
    if (!env?.REPLY_CONTEXT) return json(env, request, 503, { error: 'Voice storage is not configured.' });
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    const prefs = normalizeVoicePrefs(body);
    await env.REPLY_CONTEXT.put(voiceKey(user), JSON.stringify(prefs));
    return json(env, request, 200, { ok: true, ...prefs, defaultVoice: DEFAULT_VOICE });
}

export async function handleRequest(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(env, request) });
    }
    if (url.pathname === '/health' && request.method === 'GET') {
        return json(env, request, 200, { ok: true });
    }
    if (url.pathname === '/unfurl' && request.method === 'GET') {
        return unfurlLink(request, env, url);
    }
    const archiveRoute = url.pathname === '/speak/archive' || /^\/speak\/archive\/[a-f0-9]{16}(\/audio)?$/.test(url.pathname);
    if (!archiveRoute && url.pathname !== '/suggest' && url.pathname !== '/context' && url.pathname !== '/edit' && url.pathname !== '/brief' && url.pathname !== '/draft' && url.pathname !== '/speak' && url.pathname !== '/voice') {
        return json(env, request, 404, { error: 'Not found' });
    }

    const auth = await requireOperator(env, request);
    if (auth.error) return json(env, request, auth.status, { error: auth.error });

    if (url.pathname === '/context' && request.method === 'GET') {
        return json(env, request, 200, await readOperatorContext(env));
    }
    if (url.pathname === '/voice' && request.method === 'GET') {
        return json(env, request, 200, await readVoicePrefs(env, auth.user));
    }
    if (url.pathname === '/voice' && request.method === 'PUT') {
        return writeVoicePrefs(env, request, auth.user);
    }
    if (url.pathname === '/context' && request.method === 'PUT') {
        let body = {};
        try { body = await request.json(); } catch { body = {}; }
        const clear = body?.clear === true;
        const text = String(body?.note || '').trim();
        const touchesNote = clear || Object.prototype.hasOwnProperty.call(body, 'note');
        const touchesPrompt = ['knowledge', 'feedbackPrompt', 'communityPrompt'].some((key) => Object.prototype.hasOwnProperty.call(body, key))
            || body?.clearKnowledge === true
            || body?.clearFeedback === true
            || body?.clearCommunity === true;
        if (touchesNote && !clear && !text && !touchesPrompt) {
            return json(env, request, 400, { error: 'Type a note before saving. A blank note is not saved.' });
        }
        if (!touchesNote && !touchesPrompt) {
            return json(env, request, 400, { error: 'Type a note before saving. A blank note is not saved.' });
        }
        if (!env?.REPLY_CONTEXT) {
            return json(env, request, 503, { error: 'Shared note storage is not configured.' });
        }
        if (touchesNote && (clear || text)) {
            const saved = await writeSharedNote(env, text, { clear });
            if (!saved) return json(env, request, 503, { error: 'Shared note storage is not configured.' });
        }
        if (touchesPrompt) {
            if (Object.prototype.hasOwnProperty.call(body, 'knowledge') || body?.clearKnowledge === true) {
                await writePrompt(env, KNOWLEDGE_KEY, body.knowledge, body?.clearKnowledge === true);
            }
            if (Object.prototype.hasOwnProperty.call(body, 'feedbackPrompt') || body?.clearFeedback === true) {
                await writePrompt(env, FEEDBACK_KEY, body.feedbackPrompt, body?.clearFeedback === true);
            }
            if (Object.prototype.hasOwnProperty.call(body, 'communityPrompt') || body?.clearCommunity === true) {
                await writePrompt(env, COMMUNITY_KEY, body.communityPrompt, body?.clearCommunity === true);
            }
        }
        return json(env, request, 200, { ok: true, cleared: clear });
    }
    if (url.pathname === '/suggest' && request.method === 'POST') {
        return suggestReply(request, env);
    }
    if (archiveRoute) return handleReadAloudArchive(request, env, url);
    if (url.pathname === '/speak' && request.method === 'POST') {
        return speakText(request, env, auth.user);
    }
    if (url.pathname === '/edit' && request.method === 'POST') {
        return editText(request, env);
    }
    if (url.pathname === '/brief' && request.method === 'POST') {
        return writeBrief(request, env);
    }
    if (url.pathname === '/draft' && request.method === 'GET') {
        return readDraft(env, request, url, auth.user);
    }
    if (url.pathname === '/draft' && request.method === 'PUT') {
        return writeDraft(env, request, auth.user);
    }
    return json(env, request, 405, { error: 'Method not allowed' });
}

const SPEAK_MAX = 24000;
/** Chirp 3 HD rejects an input past 4,000 bytes. Pause markup needs room under that. */
const SPEAK_PIECE = 3000;
const SPEAK_HOUR_CHARS = 50000;
const SPEAK_DAY_CHARS = 150000;
const READALOUD_INDEX = 'readaloud:index';
const READALOUD_KEEP = 60;

/** Split on a sentence, then a space, so a long paste is still read in full. */
export function speechPieces(text, max = SPEAK_PIECE) {
    const parts = [];
    let rest = String(text || '').trim();
    const limit = Math.max(80, Number(max) || SPEAK_PIECE);
    while (rest.length > limit) {
        let cut = rest.lastIndexOf('. ', limit);
        if (cut < Math.floor(limit * 0.4)) cut = rest.lastIndexOf(' ', limit);
        if (cut < 40) cut = limit;
        const piece = rest.slice(0, cut + 1).trim();
        if (piece) parts.push(piece);
        rest = rest.slice(cut + 1).trim();
    }
    if (rest) parts.push(rest);
    return parts;
}

function plainSpeech(value) {
    return String(value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&(?:#x[0-9a-f]+|#\d+|[a-z]+);/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, SPEAK_MAX);
}

function bytesFromB64(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
}

function concatBytes(parts) {
    const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.byteLength;
    }
    return out;
}

function audioBytesResponse(env, request, bytes, extra = {}) {
    return new Response(bytes, {
        status: 200,
        headers: {
            ...corsHeaders(env, request),
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'private, max-age=3600',
            ...extra,
        },
    });
}

function speechInput(text, pause) {
    if (pause === 'off') return { text };
    const tag = pause === 'short' ? '[pause short]' : pause === 'long' ? '[pause long]' : '[pause]';
    return { markup: text.replace(/([.!?])\s+/g, `$1 ${tag} `) };
}

async function shaHex(value) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function readChunkAudio(env, cacheKey) {
    if (!env.REPLY_CONTEXT) return null;
    const hit = await env.REPLY_CONTEXT.get(cacheKey);
    return hit ? bytesFromB64(hit) : null;
}

async function writeChunkAudio(env, cacheKey, b64) {
    if (!env.REPLY_CONTEXT || !b64) return;
    await env.REPLY_CONTEXT.put(cacheKey, b64, { expirationTtl: 60 * 60 * 24 * 14 });
}

async function synthPiece(env, key, piece, prefs) {
    const hex = await shaHex(`chirp3:${prefs.voice}:${prefs.speakingRate}:${prefs.volumeGainDb}:${prefs.pause}:${piece}`);
    const cacheKey = `tts:audio:${hex}`;
    const cached = await readChunkAudio(env, cacheKey);
    if (cached) return { bytes: cached, fresh: false };
    let res;
    try {
        res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': key,
            },
            body: JSON.stringify({
                input: speechInput(piece, prefs.pause),
                voice: { languageCode: prefs.languageCode, name: prefs.voice || DEFAULT_VOICE },
                audioConfig: {
                    audioEncoding: 'MP3',
                    speakingRate: prefs.speakingRate,
                    volumeGainDb: prefs.volumeGainDb,
                },
            }),
        });
    } catch {
        throw new Error('reach');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.audioContent) throw new Error('play');
    await writeChunkAudio(env, cacheKey, data.audioContent);
    return { bytes: bytesFromB64(data.audioContent), fresh: true };
}

async function readAloudIndex(env) {
    if (!env.REPLY_CONTEXT) return [];
    try {
        const rows = JSON.parse(await env.REPLY_CONTEXT.get(READALOUD_INDEX) || '[]');
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

async function writeAloudIndex(env, rows) {
    if (!env.REPLY_CONTEXT) return;
    await env.REPLY_CONTEXT.put(READALOUD_INDEX, JSON.stringify(rows));
}

async function dropAloudClip(env, id) {
    if (!id) return;
    if (env.READALOUD) {
        try { await env.READALOUD.delete(`clips/${id}.mp3`); } catch { /* already gone */ }
    }
    if (env.REPLY_CONTEXT) {
        try { await env.REPLY_CONTEXT.delete(`readaloud:text:${id}`); } catch { /* already gone */ }
    }
}

async function saveReadAloud(env, text, audio, prefs) {
    if (!env.READALOUD || !env.REPLY_CONTEXT) return '';
    const hash = await shaHex(`${prefs.voice}:${prefs.speakingRate}:${prefs.volumeGainDb}:${prefs.pause}:${text}`);
    const previous = await readAloudIndex(env);
    const same = previous.find((row) => row && row.hash === hash);
    if (same?.id) {
        const hit = await env.READALOUD.head(`clips/${same.id}.mp3`);
        if (hit) return same.id;
    }
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    await env.READALOUD.put(`clips/${id}.mp3`, audio, { httpMetadata: { contentType: 'audio/mpeg' } });
    await env.REPLY_CONTEXT.put(`readaloud:text:${id}`, text);
    const title = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    const next = [{ id, title, created: Date.now(), chars: text.length, hash }, ...previous.filter((row) => row?.id && row.id !== id && row.hash !== hash)];
    const kept = next.slice(0, READALOUD_KEEP);
    await writeAloudIndex(env, kept);
    const keepIds = new Set(kept.map((row) => row.id));
    await Promise.all(previous.filter((row) => row?.id && !keepIds.has(row.id)).map((row) => dropAloudClip(env, row.id)));
    return id;
}

async function handleReadAloudArchive(request, env, url) {
    if (!env.READALOUD || !env.REPLY_CONTEXT) {
        return json(env, request, 503, { error: 'Archive storage is not configured.' });
    }
    if (url.pathname === '/speak/archive' && request.method === 'GET') {
        const items = (await readAloudIndex(env)).map((row) => ({
            id: row.id,
            title: row.title || '',
            created: Number(row.created) || 0,
            chars: Number(row.chars) || 0,
        }));
        return json(env, request, 200, { items });
    }
    const match = url.pathname.match(/^\/speak\/archive\/([a-f0-9]{16})(\/audio)?$/);
    if (!match) return json(env, request, 404, { error: 'Not found' });
    const id = match[1];
    const index = await readAloudIndex(env);
    const row = index.find((item) => item?.id === id);
    if (!row) return json(env, request, 404, { error: 'That reading is gone.' });
    if (request.method === 'DELETE' && !match[2]) {
        await dropAloudClip(env, id);
        await writeAloudIndex(env, index.filter((item) => item?.id !== id));
        return json(env, request, 200, { ok: true });
    }
    if (request.method === 'GET' && match[2]) {
        const obj = await env.READALOUD.get(`clips/${id}.mp3`);
        if (!obj) return json(env, request, 404, { error: 'That audio is gone.' });
        return new Response(obj.body, {
            status: 200,
            headers: {
                ...corsHeaders(env, request),
                'Content-Type': 'audio/mpeg',
                'Cache-Control': 'private, max-age=3600',
            },
        });
    }
    if (request.method === 'GET') {
        const text = String(await env.REPLY_CONTEXT.get(`readaloud:text:${id}`) || '');
        return json(env, request, 200, {
            id,
            title: row.title || '',
            created: Number(row.created) || 0,
            text,
        });
    }
    return json(env, request, 405, { error: 'Method not allowed' });
}

/** Chirp 3 HD. Operator token already checked. The key stays on the worker. */
async function speakText(request, env, user) {
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    const text = plainSpeech(body.text);
    if (text.length < 2) return json(env, request, 400, { error: 'Nothing to read.' });
    const key = env.GOOGLE_TTS_API_KEY || env.GEMINI_API_KEY;
    if (!key) return json(env, request, 503, { error: 'Voice is not configured.' });
    const saved = await readVoicePrefs(env, user);
    const prefs = body.preview && typeof body.preview === 'object' ? normalizeVoicePrefs(body.preview) : saved;
    const pieces = speechPieces(text);
    const ready = [];
    for (const piece of pieces) {
        const hex = await shaHex(`chirp3:${prefs.voice}:${prefs.speakingRate}:${prefs.volumeGainDb}:${prefs.pause}:${piece}`);
        ready.push({ piece, cacheKey: `tts:audio:${hex}`, bytes: await readChunkAudio(env, `tts:audio:${hex}`) });
    }
    const freshChars = ready.reduce((sum, row) => sum + (row.bytes ? 0 : row.piece.length), 0);
    if (freshChars && env.REPLY_CONTEXT) {
        const hour = new Date().toISOString().slice(0, 13);
        const day = hour.slice(0, 10);
        const usedHour = Number(await env.REPLY_CONTEXT.get(`tts:hour:${hour}`)) || 0;
        const usedDay = Number(await env.REPLY_CONTEXT.get(`tts:day:${day}`)) || 0;
        if (usedHour + freshChars > SPEAK_HOUR_CHARS || usedDay + freshChars > SPEAK_DAY_CHARS) {
            return json(env, request, 429, { error: 'Voice is paused for this hour.' });
        }
    }
    const buffers = [];
    try {
        for (const row of ready) {
            if (row.bytes) {
                buffers.push(row.bytes);
                continue;
            }
            const made = await synthPiece(env, key, row.piece, prefs);
            buffers.push(made.bytes);
        }
    } catch (err) {
        return json(env, request, err?.message === 'reach' ? 502 : 502, { error: err?.message === 'reach' ? 'Could not reach voice.' : 'Could not play that.' });
    }
    if (freshChars && env.REPLY_CONTEXT) {
        const hour = new Date().toISOString().slice(0, 13);
        const day = hour.slice(0, 10);
        const usedHour = Number(await env.REPLY_CONTEXT.get(`tts:hour:${hour}`)) || 0;
        const usedDay = Number(await env.REPLY_CONTEXT.get(`tts:day:${day}`)) || 0;
        await env.REPLY_CONTEXT.put(`tts:hour:${hour}`, String(usedHour + freshChars), { expirationTtl: 60 * 60 * 3 });
        await env.REPLY_CONTEXT.put(`tts:day:${day}`, String(usedDay + freshChars), { expirationTtl: 60 * 60 * 48 });
    }
    const audio = concatBytes(buffers);
    let clipId = '';
    if (body.archive === true) {
        const stored = String(body.source || text).replace(/\u0000/g, '').slice(0, SPEAK_MAX);
        try { clipId = await saveReadAloud(env, stored || text, audio, prefs); } catch { clipId = ''; }
    }
    const extra = {};
    if (body.archive === true) {
        extra['X-Readaloud-Saved'] = clipId ? '1' : '0';
        if (clipId) extra['X-Readaloud-Id'] = clipId;
    }
    return audioBytesResponse(env, request, audio, extra);
}

function draftIdOk(value) {
    return /^[A-Za-z0-9_.:-]{1,160}$/.test(String(value || ''));
}

async function unfurlCacheKey(target) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(target));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `unfurl:${hex}`;
}

async function readPreviewHtml(start) {
    let current = start;
    for (let hop = 0; hop < 4; hop += 1) {
        if (!isPublicPreviewUrl(current)) return null;
        const res = await fetch(current, {
            redirect: 'manual',
            headers: {
                Accept: 'text/html,application/xhtml+xml',
                'User-Agent': 'Mozilla/5.0 (compatible; NextTrainPreview/1.0; +https://nexttrain.co.za)',
            },
        });
        if (res.status >= 300 && res.status < 400) {
            const loc = res.headers.get('Location');
            if (!loc) return null;
            current = new URL(loc, current).href;
            continue;
        }
        if (!res.ok) return null;
        const type = String(res.headers.get('content-type') || '');
        if (type && !/html|xml/i.test(type)) return null;
        const reader = res.body?.getReader?.();
        if (!reader) {
            const text = await res.text();
            return { html: text.slice(0, 180000), url: current };
        }
        const chunks = [];
        let size = 0;
        while (size < 180000) {
            const step = await reader.read();
            if (step.done) break;
            size += step.value?.byteLength || 0;
            chunks.push(step.value);
        }
        try { await reader.cancel(); } catch { /* ignore */ }
        const merged = new Uint8Array(Math.min(size, 180000));
        let offset = 0;
        for (const chunk of chunks) {
            if (!chunk || offset >= merged.length) break;
            const slice = chunk.subarray(0, merged.length - offset);
            merged.set(slice, offset);
            offset += slice.length;
        }
        const html = new TextDecoder().decode(merged).slice(0, 180000);
        return { html, url: current };
    }
    return null;
}

async function unfurlLink(request, env, url) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    if (!checkRate(`unfurl:${ip}`, 30)) {
        return json(env, request, 429, { error: 'Too many preview requests.' });
    }
    const target = String(url.searchParams.get('url') || '').trim();
    if (!isPublicPreviewUrl(target)) {
        return json(env, request, 400, { error: 'That link cannot be previewed.' });
    }
    const key = await unfurlCacheKey(target);
    if (env?.REPLY_CONTEXT) {
        try {
            const cached = await env.REPLY_CONTEXT.get(key);
            if (cached) {
                const parsed = JSON.parse(cached);
                if (parsed?.url) return json(env, request, 200, parsed);
            }
        } catch { /* fetch live */ }
    }
    let page;
    try {
        page = await readPreviewHtml(target);
    } catch {
        page = null;
    }
    const preview = page ? parseLinkPreviewHtml(page.html, page.url) : null;
    if (!preview) return json(env, request, 404, { error: 'This page has no preview.' });
    if (env?.REPLY_CONTEXT) {
        try {
            await env.REPLY_CONTEXT.put(key, JSON.stringify(preview), { expirationTtl: 60 * 60 * 24 * 7 });
        } catch { /* the caller still gets the card */ }
    }
    return json(env, request, 200, preview);
}

async function readDraft(env, request, url, user) {
    if (!checkRate(`${user.email}:draft`, 30)) {
        return json(env, request, 429, { error: 'Too many draft reads.' });
    }
    const id = String(url.searchParams.get('id') || '').trim();
    if (!draftIdOk(id)) return json(env, request, 400, { error: 'Missing message id.' });
    if (!env?.REPLY_CONTEXT) return json(env, request, 200, { html: '', at: 0 });
    try {
        const raw = await env.REPLY_CONTEXT.get(`draft:${id}`);
        const parsed = raw ? JSON.parse(raw) : null;
        return json(env, request, 200, {
            html: String(parsed?.html || '').slice(0, 20000),
            at: Number(parsed?.at) || 0,
        });
    } catch {
        return json(env, request, 200, { html: '', at: 0 });
    }
}

async function writeDraft(env, request, user) {
    if (!checkRate(`${user.email}:draft`, 20)) {
        return json(env, request, 429, { error: 'Too many draft saves.' });
    }
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    const id = String(body?.id || '').trim();
    const html = String(body?.html || '').slice(0, 20000);
    if (!draftIdOk(id)) return json(env, request, 400, { error: 'Missing message id.' });
    if (!html.trim() || html.trim() === '<br>') {
        return json(env, request, 400, { error: 'Empty draft is not saved.' });
    }
    if (!env?.REPLY_CONTEXT) return json(env, request, 200, { ok: true, stored: 'local' });
    const at = Date.now();
    await env.REPLY_CONTEXT.put(`draft:${id}`, JSON.stringify({ html, at }), { expirationTtl: 60 * 60 * 24 * 45 });
    return json(env, request, 200, { ok: true, at });
}

async function callGemini(env, geminiBody) {
    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': env.GEMINI_API_KEY,
            },
            body: JSON.stringify(geminiBody),
        }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const message = data?.error?.message || `Gemini returned ${res.status}`;
        return { error: String(message).slice(0, 500), status: 502 };
    }
    return { data };
}

async function readPublicJson(path) {
    const res = await fetch(`${DYNAMIC_BASE_URL}${path}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('read failed');
    return res.json();
}

async function loadReplyScheduleFact(payload) {
    const open = unansweredCommuterMessages(payload.thread);
    const latest = open[open.length - 1] || payload.thread[payload.thread.length - 1];
    const text = open.map((row) => row.text).join('\n') || String(latest?.text || '');
    if (!asksScheduleDay(text)) {
        return { asked: false, ok: true, text: '', noService: false, hours: [] };
    }
    const route = ROUTES[payload.routeId] || null;
    const region = payload.region || route?.region || '';
    const node = REGIONS[region]?.dbNode;
    let approvals = null;
    let festive = null;
    let routeSheets = null;
    let schedule = null;
    try {
        approvals = await readPublicJson('holiday_approvals.json');
        festive = await readPublicJson('config/festive.json');
        routeSheets = await readPublicJson('config/route_sheets.json');
        if (node) schedule = await readPublicJson(node);
    } catch {
        return {
            asked: true,
            ok: false,
            text: '',
            noService: false,
            hours: [],
            reason: 'The schedule for that day could not be read.',
        };
    }
    return buildReplyScheduleFact({
        text,
        routeId: payload.routeId,
        region,
        askedAt: latest?.at || Date.now(),
        configs: {
            approvals: approvals && typeof approvals === 'object' ? approvals : {},
            festive: festive && typeof festive === 'object' ? festive : null,
            routeSheets: routeSheets && typeof routeSheets === 'object' ? routeSheets : null,
            schedule: schedule && typeof schedule === 'object' ? schedule : null,
        },
    });
}

async function suggestReply(request, env) {
    if (!env?.GEMINI_API_KEY) {
        return json(env, request, 503, { error: 'GEMINI_API_KEY is not set on the reply worker.' });
    }
    let body = {};
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { error: 'Expected JSON.' });
    }
    const payload = sanitizeSuggestPayload(body);
    if (!payload.thread.length) {
        return json(env, request, 200, {
            action: 'halt',
            reply: '',
            reason: 'This thread has no message to answer.',
            questions: [],
        });
    }
    let loaded = { files: [], missed: 0 };
    try {
        loaded = await loadSuggestFiles(payload.files);
    } catch (err) {
        return json(env, request, 400, { error: err.message || 'Could not read a thread file.' });
    }
    const scheduleFact = await loadReplyScheduleFact(payload);
    if (scheduleFact.asked && !scheduleFact.ok) {
        return json(env, request, 200, {
            action: 'halt',
            reply: '',
            reason: scheduleFact.reason || 'The schedule for that day could not be read.',
            questions: ['Check the board for that day, then suggest again.'],
        });
    }
    if (scheduleFact.asked && scheduleFact.text) {
        payload.scheduleFact = scheduleFact.text;
    }
    let geminiBody;
    try {
        const operatorContext = await readOperatorContext(env);
        geminiBody = buildGeminiRequest({
            payload,
            sharedNote: operatorContext.note,
            images: body?.images,
            threadFiles: loaded.files,
            filesMissed: loaded.missed,
            stylePrompt: payload.surface === 'community' ? operatorContext.communityPrompt : operatorContext.feedbackPrompt,
            extraKnowledge: operatorContext.knowledge,
        });
    } catch (err) {
        return json(env, request, 400, { error: err.message || 'Could not read those images.' });
    }
    const gemini = await callGemini(env, geminiBody);
    if (gemini.error) return json(env, request, gemini.status, { error: gemini.error });
    const parsed = applyDraftGuard(parseSuggestResult(geminiText(gemini.data)), payload.region, payload.thread, {
        surface: payload.surface,
        alias: payload.alias,
        scheduleFact,
    });
    return json(env, request, 200, {
        action: parsed.action,
        reply: parsed.action === 'draft' ? parsed.reply : '',
        reason: parsed.reason || '',
        questions: parsed.questions || [],
    });
}

async function writeBrief(request, env) {
    if (!env?.GEMINI_API_KEY) {
        return json(env, request, 503, { error: 'GEMINI_API_KEY is not set on the reply worker.' });
    }
    let body = {};
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { error: 'Expected JSON.' });
    }
    let geminiBody;
    try {
        geminiBody = body?.kind === 'crash'
            ? buildCrashExplainRequest(body.crash)
            : body?.kind === 'security'
                ? buildSecurityExplainRequest(body.finding)
                : buildBriefRequest(body.digest);
    } catch (err) {
        return json(env, request, 400, { error: err.message || 'Could not read that brief.' });
    }
    const gemini = await callGemini(env, geminiBody);
    if (gemini.error) return json(env, request, gemini.status, { error: gemini.error });
    const text = parseBriefText(geminiText(gemini.data));
    if (!text) return json(env, request, 502, { error: 'The brief returned nothing.' });
    return json(env, request, 200, { text });
}

async function editText(request, env) {
    if (!env?.GEMINI_API_KEY) {
        return json(env, request, 503, { error: 'GEMINI_API_KEY is not set on the reply worker.' });
    }
    let body = {};
    try {
        body = await request.json();
    } catch {
        return json(env, request, 400, { error: 'Expected JSON.' });
    }
    let geminiBody;
    try {
        geminiBody = buildTextAssistRequest(body);
    } catch (err) {
        return json(env, request, 400, { error: err.message || 'Could not read that text.' });
    }
    const gemini = await callGemini(env, geminiBody);
    if (gemini.error) return json(env, request, gemini.status, { error: gemini.error });
    const text = parseTextAssistResult(geminiText(gemini.data));
    if (!text) return json(env, request, 502, { error: 'The writer returned nothing.' });
    return json(env, request, 200, { text });
}

export default {
    fetch(request, env) {
        return handleRequest(request, env);
    },
};
