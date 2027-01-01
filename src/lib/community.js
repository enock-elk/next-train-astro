/**
 * Phase 6 — Route community (v1 chronological feed)
 *
 * RTDB:
 *   route_community/{routeId}/posts/{postId}
 *   route_community/{routeId}/posts/{postId}/replies/{replyId}
 *   route_community/{routeId}/post_reactions/{postId}/{uid} = { emoji, at }
 *   reaction_inbox/{authorUid}/{postId} = { emoji, at, from, routeId, name }
 *   reply_inbox/{authorUid}/{replyId} = { at, from, routeId, postId, name, snippet }
 *   community_deleted/{routeId}/{messageId}  admin-only copy of a removed message
 *   community_index/{routeId}/{messageId} = { t, u, p? }  public timestamps, no message text
 *   moderation_queue/{reportId}
 *
 * Shadow-ban policy: rules reject writes; client still shows the author's
 * own post in a session overlay so they appear silenced without schema rewrites.
 */
import { APP_VERSION, COMMUNITY_WORKER_FALLBACK_URL, COMMUNITY_WORKER_URL, DYNAMIC_BASE_URL, REPLY_WORKER_URL, ROUTES } from './config.js';
import { formatAccountDisplayName } from './display-name.js';
import { safeStorage, escapeHTML, expandJhbLabel, applyFittedLabel, applyFittedLabels, formatRouteLabelPlain, commuterStationName } from './utils.js';
import { highestCommunityPhotoUrl, sanitizeCommunityPhotoUrl } from './community-photo.js';
import { profilePhotosOn, settleDeferredPictures } from './data-saver.js';
import { renderTextWithShareChips } from './share-chips.js';
import { hydrateAlertPosterImages, renderSharedMediaHtml } from './alerts-channel.js';
import { sanitizeDocumentLabel, sniffAttachmentFile, uploadPublicDocument } from './attachments.js';
import { fetchLinkPreview, hydrateLinkPreviews, isOwnSiteUrl, storedLinkPreviewMarkup } from './link-preview.js';
import { $currentRouteId, $schedules, $userRegion, $deviceId } from '../store.js';
import { captureSenderStation } from './auto-locate.js';
import { formatFeedbackDiagLine } from './feedback-diag-line.js';
import { feedbackDiagnostics, focusFeedbackReaction } from './hub.js';
import { $account, offerNextTrainAccount } from './account.js';
import { isAdminAuthed } from './admin-chrome.js';
import { speakOperatorCopy } from './operator-speech.js';
import { haltPanelText } from './reply-suggest.js';
import { communityScheduleFact } from './reply-knowledge.js';
import { closeSmoothModal, openLightbox, openSmoothModal, showCopyToast, showToast, triggerHaptic } from './ui.js';
import { bindKeyboardThread } from './keyboard-thread.js';
import { bootFirebase } from './firebase-boot.js';
import {
    isShadowBanned,
    isBlockedLocally,
    checkRateLimit,
    recordRateHit as recordTrustRateHit,
    checkContentSafety,
    rememberBody,
    forgetBody,
    queueAutoModeration,
    startRateLimitCountdown,
} from './trust.js';
import { joinCommunityPresence, leaveCommunityPresence, signalCommunityTyping } from './community-presence.js';
import {
    bindCommunityNotices,
    collectCommunityNotices,
    paintCommunityNotices,
    watchVisibleNotices,
} from './community-notices.js';
import { FEATURE_KEYS, fetchFeatures, isFeatureEnabled, isCommunityOpenInRegion, isCommunityTabKilled, isListedCommunityRoute } from './features.js';
import {
    awardCommunityMarks,
    awardMark,
    contributionDayKey,
    marksPublicSnapshot,
    readMarks,
    renderBubbleMarksHtml,
    readAvatarEmoji,
    sanitizeAvatarEmoji,
    showMarksInCommunity,
    showPhotoInAlerts,
} from './rider-marks.js';
import {
    COMMUNITY_ADMIN_BODY_MAX,
    COMMUNITY_ADMIN_IMAGE_MAX,
    COMMUNITY_BODY_MAX,
    COMMUNITY_BUCKET_DEPTH,
    COMMUNITY_INDEX_LIMIT,
    COMMUNITY_OPEN_DEPTH,
    COMMUNITY_SEE_MORE_WINDOW,
    communityIndexRow,
    countCommunityIndexUnread,
    clipCommunityText,
    communityTextLength,
    DELETED_BY_ADMIN,
    DELETED_MESSAGE,
    isCommunityTombstone,
    sanitizeCommunityAttachments,
    sanitizeCommunityImageUrl,
    sanitizeCommunityLinkUrl,
} from './community-policy.js';

const BODY_MAX = COMMUNITY_BODY_MAX;
/** The box can hold a too-long draft. The send cap is what actually posts. */
const COMPOSER_HOLD_MAX = 8000;

function communityTooLongMessage() {
    return 'That message is too long for one post. Shorten it a little. Your text is still in the box.';
}
/** First window when a room opens. Older messages load on scroll up. Monitor still pages the full log. */
const FEED_LIMIT = COMMUNITY_OPEN_DEPTH;
const RATE_KEY = 'communityPostRateV1';
const AUTH_GLOBAL_MS = 30 * 60 * 1000;
const AUTH_GLOBAL_MAX = 8;
const AUTH_COOLDOWN_MS = 20 * 1000;
/** Operator-raised cap from users/{uid}/communityAllowance. Default stays 8. */
let communitySendMax = AUTH_GLOBAL_MAX;

/** @type {(() => void) | null} */
let postsUnsub = null;
/** @type {string | null} */
let postsListenRouteId = null;
/** True once the live post listener has delivered a snapshot for the open room. */
let postsSnapSeen = false;
/** Resolves when that snapshot arrives, or false after a short wait. */
let postsReady = Promise.resolve(false);
/** Child events for the open room. A change downloads that post, not the window. */
let postsListenMap = new Map();
let postsFlushTimer = 0;
let postsEmptyTimer = 0;
let postsSawLive = false;
let postsReadyFinish = null;
/** @type {(() => void) | null} */
let reactionsUnsub = null;
/** @type {string | null} */
let reactionsListenRouteId = null;
/** @type {(() => void)[]} */
let reactionPostUnsubs = [];
let reactionPostKey = '';
/** First snapshot per post is the room as it already is. Later changes can haptic. */
const reactionPrimed = new Set();
let reactionsPollTimer = null;
let reactionPaintTimer = null;
let reactionsFetchedAt = 0;
let reactionsFetchedKey = '';
/** Skip full "Loading…" flash on realtime patches */
let feedSilentRepaint = false;

/** WhatsApp / Channels reaction set */
export const WA_REACTIONS = [
    { id: 'thumb', emoji: '👍' },
    { id: 'heart', emoji: '❤️' },
    { id: 'laugh', emoji: '😂' },
    { id: 'wow', emoji: '😮' },
    { id: 'sad', emoji: '😢' },
    { id: 'pray', emoji: '🙏' },
];

export const COMMUNITY_CATEGORIES = {
    general: { label: 'General', class: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300' },
    delay: { label: 'Delay', class: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300' },
    safety: { label: 'Safety', class: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300' },
    other: { label: 'Other', class: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300' },
};

/** @type {string} */
let activeCategoryFilter = 'all';
/** @type {object[]} */
let cachedFeedPosts = [];
/** @type {Record<string, Record<string, { emoji: string, at: number }>>} postId → uid → reaction */
let cachedReactionsByPost = {};
/** Posts whose full reaction picker is open (legacy unused) */
const expandedReactionPosts = new Set();
/** Guest hint dismissed for current Community visit only */
let guestHintDismissedThisOpen = false;
let unreadPollTimer = null;
let quotaHintTimer = null;
const UNREAD_SEEN_PREFIX = 'communityLastSeen_';
const LAST_ROOM_PREFIX = 'communityLastRoom_';
/**
 * Timestamps only, for every room in the region. Five minutes is the cap.
 * A 20 second poll of message text was the November 2026 download bill.
 */
const UNREAD_POLL_MS = 5 * 60 * 1000;
const UNREAD_AWAY_MS = 5 * 60 * 1000;
const UNREAD_RETRY_MS = 2500;
const UNREAD_RESUME_MS = 5 * 60 * 1000;
let unreadPolledAt = 0;
let unreadCountedAt = 0;
let unreadRetryTimer = 0;
let unreadRetryDelay = UNREAD_RETRY_MS;
/** @type {Record<string, number>} */
let cachedUnreadByRoute = {};
/** Rooms whose unread read filled the timestamp window, so the badge is a floor. */
let cachedUnreadCappedByRoute = {};
/** Route whose feed is actually on screen. Opening the tab is not enough. */
let paintedCommunityRouteId = '';
/** True once auth has moved off the default guest placeholder. */
let communityAuthSettled = false;

/** @type {Record<string, object[]>} local-only posts for shadow-banned authors */
const localOverlayByRoute = {};
/** Operator-only composer extras. Image addresses, not file bytes. */
const adminImages = [];
let adminLinkUrl = '';
let adminComposerPreview = null;
let adminPreviewClearedUrl = '';
let adminPreviewTimer = null;
let adminPreviewEpoch = 0;
const releasedDuplicatePosts = new Set();

function communityWorkerBase() {
    return COMMUNITY_WORKER_URL || COMMUNITY_WORKER_FALLBACK_URL;
}

function getDeviceId() {
    return $deviceId.get() || safeStorage.getItem('next_train_device_id') || 'unknown';
}

function newId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Professional corridor label: "A <-> B" → "A – B" */
export function formatRouteDisplayName(name) {
    if (!name) return '';
    return String(name)
        .replace(/\s*<->\s*/g, ' – ')
        .replace(/\s*↔\s*/g, ' – ')
        .trim();
}

export function checkCommunityRateLimit() {
    return checkRateLimit(RATE_KEY, {
        windowMs: AUTH_GLOBAL_MS,
        max: communitySendMax,
        cooldownMs: AUTH_COOLDOWN_MS,
    });
}

/** Read a quiet per-account cap. Missing or unreadable stays at 8. */
export async function refreshCommunitySendMax() {
    const acct = $account.get();
    if (!acct?.uid || acct.status !== 'signed-in' || isAdminAuthed()) {
        communitySendMax = AUTH_GLOBAL_MAX;
        return communitySendMax;
    }
    try {
        const q = await authQuery();
        if (!q) return communitySendMax;
        const res = await fetch(
            `${DYNAMIC_BASE_URL}users/${encodeURIComponent(acct.uid)}/communityAllowance.json${q}`
        );
        if (!res.ok) return communitySendMax;
        const data = await res.json();
        const n = Number(data?.max);
        if (Number.isFinite(n) && n >= AUTH_GLOBAL_MAX && n <= 200) communitySendMax = Math.floor(n);
    } catch {
        /* keep the last cap */
    }
    return communitySendMax;
}

function recordRateHit() {
    recordTrustRateHit(RATE_KEY, { windowMs: AUTH_GLOBAL_MS });
}

function plainCommunityFault(value) {
    return String(value || '')
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+/g, '')
        .replace(/[^A-Za-z0-9 ._'-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
}

let lastCommunityFault = '';
let lastCommunityFaultAt = 0;

/** Survives production drop_console. No token, host, or database path. */
function traceCommunityFault(line) {
    const text = plainCommunityFault(line);
    if (!text) return;
    const now = Date.now();
    if (text === lastCommunityFault && now - lastCommunityFaultAt < 15000) return;
    lastCommunityFault = text;
    lastCommunityFaultAt = now;
    try {
        if (typeof window !== 'undefined' && typeof window.ntTrace === 'function') {
            window.ntTrace('warn', `NT Community: ${text}`);
        }
    } catch { /* the black box is optional */ }
}

function waitForSignedInUser(timeoutMs = 2000) {
    const current = window.firebaseAuth?.currentUser;
    if (current && !current.isAnonymous) return Promise.resolve(current);
    if (!window.firebaseAuth || typeof window.firebaseOnAuthStateChanged !== 'function') {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        let settled = false;
        const finish = (user) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { unsub?.(); } catch { /* listener already gone */ }
            resolve(user && !user.isAnonymous ? user : null);
        };
        const timer = setTimeout(() => finish(window.firebaseAuth?.currentUser || null), timeoutMs);
        let unsub = null;
        try {
            unsub = window.firebaseOnAuthStateChanged(window.firebaseAuth, (user) => {
                if (user && !user.isAnonymous) finish(user);
            });
        } catch {
            finish(null);
        }
    });
}

async function ensureAuthToken(forceRefresh = false) {
    if (!window.firebaseAuth) await bootFirebase();
    let user = window.firebaseAuth?.currentUser || null;
    const accountSignedIn = $account.get()?.status === 'signed-in';
    if ((!user || user.isAnonymous) && accountSignedIn) {
        user = await waitForSignedInUser();
    }
    if (!user || user.isAnonymous || typeof window.firebaseGetIdToken !== 'function') {
        if (accountSignedIn) {
            traceCommunityFault(user?.isAnonymous
                ? 'sign-in token missing. The phone session is a guest while the account still shows signed in'
                : 'sign-in token missing. The account still shows signed in');
        }
        return '';
    }
    try {
        const token = await window.firebaseGetIdToken(user, forceRefresh === true);
        if (token) return token;
    } catch (err) {
        traceCommunityFault(`sign-in token failed. ${err?.code || err?.message || 'token failed'}`);
    }
    if (forceRefresh === true) return '';
    try {
        const fresh = await window.firebaseGetIdToken(user, true);
        if (fresh) return fresh;
    } catch (err) {
        traceCommunityFault(`sign-in token refresh failed. ${err?.code || err?.message || 'token refresh failed'}`);
    }
    return '';
}

function communityPointsSnapshot() {
    return {
        snapshotPoints: Number(readMarks()?.points) || 0,
        dayKey: contributionDayKey(),
    };
}

/** One small public total after an accepted message. Skipped when the post worker already wrote it. */
async function publishAcceptedCommunityPoints(eventId) {
    if (!COMMUNITY_WORKER_URL || !eventId) return null;
    try {
        const token = await ensureAuthToken();
        if (!token) return null;
        const res = await fetch(`${COMMUNITY_WORKER_URL}/community/points`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ eventId, ...communityPointsSnapshot() }),
        });
        const data = await res.json().catch(() => ({}));
        return res.ok && Number.isFinite(Number(data.points)) ? Number(data.points) : null;
    } catch {
        return null;
    }
}

async function authQuery() {
    const token = await ensureAuthToken();
    return token ? `?auth=${encodeURIComponent(token)}` : '';
}

function communityActivityPayload(payload, kind, contact = null) {
    const email = String(contact?.email || '').trim().slice(0, 120);
    const deviceId = String(contact?.deviceId || '').trim().slice(0, 120);
    return {
        kind,
        postId: payload.postId,
        ...(kind === 'reply' ? { replyId: payload.replyId } : {}),
        uid: payload.uid,
        timestamp: payload.timestamp,
        ...(email ? { email } : {}),
        ...(deviceId ? { deviceId } : {}),
    };
}

async function writeCommunityActivity(routeId, messageId, payload, kind, q, contact = null) {
    const res = await fetch(
        `${DYNAMIC_BASE_URL}community_activity/${encodeURIComponent(routeId)}/${encodeURIComponent(messageId)}.json${q}`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(communityActivityPayload(payload, kind, contact)),
        }
    );
    if (!res.ok) throw new Error(`Activity index failed (${res.status})`);
    const row = communityIndexRow(payload, { replyToPostId: kind === 'reply' ? payload.postId : '' });
    if (!row) return;
    await fetch(
        `${DYNAMIC_BASE_URL}community_index/${encodeURIComponent(routeId)}/${encodeURIComponent(messageId)}.json${q}`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(row),
        }
    ).catch(() => {});
}

export { isShadowBanned };

function relativeTime(ts) {
    const mins = Math.max(0, Math.round((Date.now() - (ts || Date.now())) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
}

function formatClock24(ts) {
    const d = new Date(ts || Date.now());
    if (Number.isNaN(d.getTime())) return '--:--';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDayDivider(ts) {
    const date = new Date(ts || Date.now());
    if (Number.isNaN(date.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const msg = date.toDateString();
    if (msg === today.toDateString()) return 'Today';
    if (msg === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Dark inks for hue spacing. The painted colour is a theme token of the same slot. */
const NAME_COLORS = ['#9f1239', '#c2410c', '#a16207', '#15803d', '#0f766e', '#0e7490', '#1d4ed8', '#4338ca', '#7e22ce', '#be185d'];
const NAME_HUE_GAP = 32;
let feedNameColors = new Map();

function namePaint(index) {
    const n = NAME_COLORS.length;
    const idx = ((Number(index) || 0) % n + n) % n;
    return `var(--nt-name-${idx})`;
}

function hashColorIndex(seed) {
    const s = String(seed || 'x');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
    return Math.abs(h) % NAME_COLORS.length;
}

function colorHue(hex) {
    const n = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(n)) return 0;
    const r = parseInt(n.slice(0, 2), 16) / 255;
    const g = parseInt(n.slice(2, 4), 16) / 255;
    const b = parseInt(n.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d < 0.001) return 0;
    let h = 0;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
    return h;
}

function huesClose(a, b) {
    if (!a || !b || a === b) return a === b && !!a;
    const d = Math.abs(colorHue(a) - colorHue(b));
    return Math.min(d, 360 - d) < NAME_HUE_GAP;
}

function colorFarFrom(startIdx, neighbor) {
    const n = NAME_COLORS.length;
    const start = ((Number(startIdx) || 0) % n + n) % n;
    for (let step = 0; step < n; step++) {
        const idx = (start + step) % n;
        if (!huesClose(NAME_COLORS[idx], neighbor)) return idx;
    }
    return start;
}

function nameColorFor(seed) {
    const key = String(seed || 'x');
    const idx = feedNameColors.has(key) ? feedNameColors.get(key) : hashColorIndex(key);
    return namePaint(idx);
}

/**
 * One colour per person for this paint. A later author moves when their hue
 * sits too close to the other person just above them.
 */
function assignFeedNameColors(posts) {
    const myUid = myCommunityUid();
    const rows = (posts || []).map((post) => {
        const isOwn = !!(myUid && post?.uid && post.uid === myUid);
        const shown = authorPresentation(post, isOwn);
        const displayName = shown.displayName || (isOwn ? 'You' : 'Passenger');
        return { key: authorColorKey(post?.uid, displayName), isOwn };
    });
    const assigned = new Map();
    rows.forEach((row) => {
        if (row.isOwn || !row.key || assigned.has(row.key)) return;
        assigned.set(row.key, hashColorIndex(row.key));
    });
    for (let pass = 0; pass < NAME_COLORS.length; pass++) {
        let prevKey = '';
        let changed = false;
        rows.forEach((row) => {
            if (row.isOwn || !row.key) return;
            const neighborIdx = prevKey && prevKey !== row.key ? assigned.get(prevKey) : null;
            const neighbor = neighborIdx == null ? '' : NAME_COLORS[neighborIdx];
            const current = assigned.get(row.key);
            if (neighbor && huesClose(NAME_COLORS[current], neighbor)) {
                const next = colorFarFrom(current + 1, neighbor);
                if (next !== current) {
                    assigned.set(row.key, next);
                    changed = true;
                }
            }
            prevKey = row.key;
        });
        if (!changed) break;
    }
    feedNameColors = assigned;
}

/** One colour per person for this reading of the log, including quotes. */
function authorColorKey(uid, displayName, postId) {
    const direct = String(uid || '').trim();
    if (direct) return direct;
    const id = String(postId || '').trim();
    if (id) {
        const quoted = findCachedPost(id);
        if (quoted?.uid) return String(quoted.uid);
    }
    const name = String(displayName || '').trim();
    if (name) {
        const match = (cachedFeedPosts || []).find((post) => post?.uid && String(post.displayName || '') === name);
        if (match?.uid) return String(match.uid);
        return name;
    }
    return id || 'x';
}

function communityNameFor(acct) {
    return acct?.displayName || formatAccountDisplayName(acct?.email ? String(acct.email).split('@')[0] : 'Passenger');
}

/** Names written to a room stay within the same 80-character cap as Account. */
function communitySendName(acct) {
    const name = String(communityNameFor(acct) || 'Passenger').trim().slice(0, 80);
    return name || 'Passenger';
}

function avatarInitial(name) {
    const ch = Array.from(String(name || '').trim())[0] || '';
    if (!ch || !/^[\p{L}\p{N}]$/u.test(ch)) return '';
    return ch.toLocaleUpperCase();
}

function avatarInk(color) {
    const ink = String(color || '');
    if (ink.startsWith('var(--nt-name-')) return ink;
    return /^#[0-9a-fA-F]{6}$/.test(ink) ? ink : 'var(--nt-name-6)';
}

/** Letter in this person's colour. A small disc when the name has no letter. No person emoji. */
function avatarMarkHtml(name, color, large = false) {
    const ink = avatarInk(color);
    const letter = avatarInitial(name);
    if (!letter) {
        const dot = large ? '1.1rem' : '0.625rem';
        return `<span class="community-avatar-mark" style="background:${ink};width:${dot};height:${dot}" aria-hidden="true"></span>`;
    }
    return `<span class="community-avatar-letter" style="color:${ink};font-size:${large ? '1.25rem' : '0.75rem'}">${escapeHTML(letter)}</span>`;
}

function renderAvatarHtml(photoURL, name, color, emoji, large = false) {
    const ink = avatarInk(color);
    const face = sanitizeAvatarEmoji(emoji);
    const mark = face
        ? `<span class="community-avatar-emoji" style="font-size:${large ? '1.75rem' : '0.95rem'}" aria-hidden="true">${escapeHTML(face)}</span>`
        : avatarMarkHtml(name, color, large);
    const size = large ? '3.25rem' : '1.625rem';
    const safePhoto = (isAdminAuthed() || profilePhotosOn()) ? sanitizeCommunityPhotoUrl(photoURL) : '';
    if (safePhoto) {
        const fullPhoto = highestCommunityPhotoUrl(safePhoto) || safePhoto;
        return `<span class="relative inline-flex shrink-0" style="width:${size};height:${size}">
            <img src="${escapeHTML(safePhoto)}" data-full-photo="${escapeHTML(fullPhoto)}" alt="" class="rounded-full object-cover bg-gray-200 dark:bg-gray-700" style="width:${size};height:${size}" loading="lazy" onerror="this.classList.add('hidden');const f=this.parentElement.querySelector('.avatar-fallback');if(f)f.classList.remove('hidden');"/>
            <span class="avatar-fallback community-avatar-disc hidden absolute inset-0 rounded-full flex items-center justify-center" style="--nt-avatar:${ink};width:${size};height:${size}">${mark}</span>
        </span>`;
    }
    return `<span class="community-avatar-disc rounded-full flex items-center justify-center text-sm shrink-0" style="--nt-avatar:${ink};width:${size};height:${size}">${mark}</span>`;
}

async function publicCommuterPhoto(acct) {
    try {
        const { showPhotoInAlerts } = await import('./rider-marks.js');
        return showPhotoInAlerts() ? (acct?.photoURL || null) : null;
    } catch {
        return null;
    }
}

/** @type {{ postId: string, routeId: string, displayName: string, body: string } | null} */
let replyDraft = null;

function getLastCommunityRoom() {
    const region = $userRegion.get() || 'GP';
    const id = safeStorage.getItem(LAST_ROOM_PREFIX + region) || '';
    return id && ROUTES[id] ? id : '';
}

function setLastCommunityRoom(routeId) {
    const region = $userRegion.get() || 'GP';
    if (!routeId || !ROUTES[routeId]) return;
    safeStorage.setItem(LAST_ROOM_PREFIX + region, routeId);
}

function syncReplyDraftForRoute(routeId) {
    if (replyDraft && routeId && replyDraft.routeId && replyDraft.routeId !== routeId) {
        clearReplyDraft();
    }
}

function setReplyDraft(post, routeId) {
    if (!post?.postId || isCommunityTombstone(post)) {
        clearReplyDraft();
        return;
    }
    replyDraft = {
        postId: post.postId,
        routeId: routeId || $currentRouteId.get(),
        uid: post.uid || '',
        displayName: post.displayName || 'Passenger',
        body: String(post.body || (communityImageUrls(post).length ? 'Photo' : '')).slice(0, 120),
    };
    paintReplyBar();
    document.getElementById('community-composer')?.focus();
}

function paintReplyBar() {
    const bar = document.getElementById('community-reply-bar');
    const shell = document.getElementById('community-composer-shell');
    if (!replyDraft) {
        bar?.classList.add('hidden');
        if (bar) bar.style.borderLeftColor = '';
        shell?.classList.remove('is-quoting');
        return;
    }
    const nameEl = document.getElementById('community-reply-bar-name');
    const snipEl = document.getElementById('community-reply-bar-snippet');
    const color = nameColorFor(authorColorKey(replyDraft.uid, replyDraft.displayName, replyDraft.postId));
    if (nameEl) {
        nameEl.textContent = replyDraft.displayName;
        nameEl.style.color = color;
    }
    if (snipEl) snipEl.textContent = replyDraft.body;
    if (bar) bar.style.borderLeftColor = color;
    bar?.classList.remove('hidden');
    shell?.classList.add('is-quoting');
}

function clearReplyDraft() {
    replyDraft = null;
    paintReplyBar();
}

function restoreReplyDraft(saved) {
    replyDraft = saved || null;
    paintReplyBar();
}

function findCachedPost(postId) {
    return cachedFeedPosts.find((p) => p.postId === postId) || null;
}

const COMMUNITY_HIDE_KEY = 'ntCommunityHideForMeV1';
const COMMUNITY_HIDE_CAP = 400;

function communityHideBag() {
    const uid = myCommunityUid();
    if (!uid) return null;
    try {
        const all = JSON.parse(safeStorage.getItem(COMMUNITY_HIDE_KEY) || '{}');
        const bag = all && typeof all === 'object' ? all[uid] : null;
        return bag && typeof bag === 'object' ? bag : {};
    } catch {
        return {};
    }
}

function communityHiddenForMe(id) {
    const key = String(id || '');
    if (!key) return false;
    const bag = communityHideBag();
    return !!(bag && bag[key]);
}

function rememberCommunityHidden(id) {
    const uid = myCommunityUid();
    const key = String(id || '');
    if (!uid || !key) return false;
    let all = {};
    try { all = JSON.parse(safeStorage.getItem(COMMUNITY_HIDE_KEY) || '{}') || {}; } catch { all = {}; }
    if (!all[uid] || typeof all[uid] !== 'object') all[uid] = {};
    all[uid][key] = Date.now();
    const ids = Object.entries(all[uid]).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, COMMUNITY_HIDE_CAP);
    all[uid] = Object.fromEntries(ids);
    safeStorage.setItem(COMMUNITY_HIDE_KEY, JSON.stringify(all));
    cachedFeedPosts = cachedFeedPosts.filter((row) => String(row?.postId || '') !== key);
    return true;
}

function postsVisibleFilter(list, myUid) {
    return (list || [])
        .filter((p) => p && typeof p === 'object' && (p.body || p.linkUrl || (Array.isArray(p.attachments) && p.attachments.length)))
        .filter((p) => {
            if (p.pendingReview) return false;
            if (communityHiddenForMe(p.postId)) return false;
            if (p.hidden && p.uid !== myUid && !isCommunityTombstone(p)) return false;
            if (p.shadowOnly && p.uid !== myUid) return false;
            return true;
        })
        .sort(compareCommunityPosts);
}

function compareCommunityPosts(a, b) {
    const dt = (Number(a?.timestamp) || 0) - (Number(b?.timestamp) || 0);
    if (dt) return dt;
    return String(a?.postId || '').localeCompare(String(b?.postId || ''));
}

function sameVisiblePost(a, b) {
    if (!a || !b) return false;
    if (a.postId && b.postId && a.postId === b.postId) return true;
    if (!a.uid || a.uid !== b.uid) return false;
    const bodyA = String(a.body || '').trim();
    const bodyB = String(b.body || '').trim();
    if (!bodyA || bodyA !== bodyB) return false;
    if ((a.replyTo?.postId || '') !== (b.replyTo?.postId || '')) return false;
    return Math.abs((Number(a.timestamp) || 0) - (Number(b.timestamp) || 0)) < 20000;
}

/** One send can land twice (a second tap, or the local copy and the saved copy). Keep one. */
function dedupeFeedPosts(list) {
    const out = [];
    (list || []).forEach((p) => {
        if (!p) return;
        const hit = out.findIndex((q) => sameVisiblePost(q, p));
        if (hit < 0) {
            out.push(p);
            return;
        }
        const prev = out[hit];
        const preferNext = (prev.pendingSend && !p.pendingSend) || (!prev.postId && p.postId);
        const kept = preferNext ? p : prev;
        const other = preferNext ? prev : p;
        if (!cleanAppVersion(kept.appVersion) && cleanAppVersion(other.appVersion)) {
            kept.appVersion = cleanAppVersion(other.appVersion);
        }
        out[hit] = kept;
    });
    return out;
}

function mergeOverlayPosts(routeId, list) {
    const acct = $account.get();
    const myUid = acct.status === 'signed-in' ? acct.uid : null;
    const merged = [...list];
    const overlay = (localOverlayByRoute[routeId] || []).filter((p) => p.uid === myUid);
    overlay.forEach((p) => {
        if (!merged.some((q) => sameVisiblePost(q, p))) merged.push(p);
    });
    merged.sort(compareCommunityPosts);
    return dedupeFeedPosts(merged);
}

function upsertOutgoingPost(post) {
    if (!post?.postId || !post.routeId) return;
    const bucket = localOverlayByRoute[post.routeId] || (localOverlayByRoute[post.routeId] = []);
    const at = bucket.findIndex((p) => p.postId === post.postId);
    if (at >= 0) bucket[at] = post;
    else bucket.push(post);
    const idx = cachedFeedPosts.findIndex((p) => p.postId === post.postId);
    if (idx >= 0) cachedFeedPosts[idx] = { ...cachedFeedPosts[idx], ...post };
    else cachedFeedPosts = [...cachedFeedPosts, post].sort(compareCommunityPosts);
    communityFeedPinned = true;
    applyFeedFilter(post.routeId);
}

function dropOutgoingPost(routeId, postId) {
    if (!routeId || !postId) return;
    if (localOverlayByRoute[routeId]) {
        localOverlayByRoute[routeId] = localOverlayByRoute[routeId].filter((p) => p.postId !== postId);
    }
    cachedFeedPosts = cachedFeedPosts.filter((p) => p.postId !== postId);
    applyFeedFilter(routeId);
}

function receiptMarkHtml(pending) {
    if (pending) {
        return `<span class="community-msg-receipt is-pending" aria-label="Sending"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.6V8.2l2.3 1.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    }
    return `<span class="community-msg-receipt is-sent" aria-label="Sent"><svg viewBox="0 0 18 14" aria-hidden="true"><path d="M1 7.4 3.3 9.8 8.2 4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.4 7.4 7.7 9.8 13.6 3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}

function stopRealtimePosts() {
    if (postsFlushTimer) {
        clearTimeout(postsFlushTimer);
        postsFlushTimer = 0;
    }
    if (postsEmptyTimer) {
        clearTimeout(postsEmptyTimer);
        postsEmptyTimer = 0;
    }
    if (typeof postsUnsub === 'function') {
        try { postsUnsub(); } catch { /* ignore */ }
    }
    postsUnsub = null;
    postsListenRouteId = null;
    postsSnapSeen = false;
    postsSawLive = false;
    postsListenMap = new Map();
    postsReady = Promise.resolve(false);
    stopRealtimeReactions();
}

function stopReactionPostListeners() {
    reactionPostUnsubs.forEach((fn) => {
        try { fn(); } catch { /* already gone */ }
    });
    reactionPostUnsubs = [];
    reactionPostKey = '';
    reactionPrimed.clear();
    if (reactionPaintTimer) {
        clearTimeout(reactionPaintTimer);
        reactionPaintTimer = null;
    }
}

function stopRealtimeReactions() {
    if (typeof reactionsUnsub === 'function') {
        try { reactionsUnsub(); } catch { /* ignore */ }
    }
    reactionsUnsub = null;
    reactionsListenRouteId = null;
    cachedReactionsByPost = {};
    stopReactionPostListeners();
    reactionsFetchedAt = 0;
    reactionsFetchedKey = '';
    if (reactionsPollTimer) {
        clearInterval(reactionsPollTimer);
        reactionsPollTimer = null;
    }
}

async function applyReactionsMap(routeId, reactionsMap) {
    cachedReactionsByPost = reactionsMap && typeof reactionsMap === 'object' ? reactionsMap : {};
    feedSilentRepaint = true;
    applyFeedFilter(routeId);
    feedSilentRepaint = false;
}

function startReactionsPoll(routeId) {
    if (reactionsPollTimer) clearInterval(reactionsPollTimer);
    const tick = async () => {
        if (document.hidden) return;
        if (safeStorage.getItem('activeTab') !== 'community') return;
        const viewing = document.getElementById('community-route-select')?.value || postsListenRouteId;
        if (viewing !== routeId) return;
        const ids = cachedFeedPosts.map((p) => p.postId);
        const prev = { ...cachedReactionsByPost };
        const map = await fetchPostReactions(routeId, ids);
        ids.forEach((postId) => {
            const primedKey = `${routeId}:${postId}`;
            if (reactionPrimed.has(primedKey) && ownPostReactionAdded(routeId, postId, prev[postId], map?.[postId])) {
                triggerHaptic();
            }
            reactionPrimed.add(primedKey);
        });
        await applyReactionsMap(routeId, map);
    };
    tick();
    reactionsPollTimer = setInterval(tick, 45000);
}

function scheduleReactionPaint(routeId) {
    if (reactionPaintTimer) return;
    reactionPaintTimer = setTimeout(() => {
        reactionPaintTimer = null;
        if (reactionsListenRouteId !== routeId) return;
        feedSilentRepaint = true;
        applyFeedFilter(routeId);
        feedSilentRepaint = false;
    }, 50);
}

/** One listener per visible post. The parent reactions node grows with the kept log. */
function syncVisibleReactionListeners(routeId) {
    const ids = [...new Set(cachedFeedPosts.map((p) => p.postId).filter(Boolean))].sort();
    const key = `${routeId}|${ids.join(',')}`;
    if (key === reactionPostKey && reactionPostUnsubs.length === ids.length) return;
    stopReactionPostListeners();
    reactionPostKey = key;
    if (!ids.length || !window.firebaseDb || !window.firebaseDbRef || !window.firebaseDbOnValue) return;
    ids.forEach((postId) => {
        const ref = window.firebaseDbRef(
            window.firebaseDb,
            `route_community/${routeId}/post_reactions/${postId}`
        );
        const unsub = window.firebaseDbOnValue(ref, (snap) => {
            if (reactionsListenRouteId !== routeId) return;
            const primedKey = `${routeId}:${postId}`;
            const prev = cachedReactionsByPost[postId];
            const primed = reactionPrimed.has(primedKey);
            reactionPrimed.add(primedKey);
            const val = snap?.val?.() || null;
            if (val && typeof val === 'object') cachedReactionsByPost[postId] = val;
            else delete cachedReactionsByPost[postId];
            if (primed && ownPostReactionAdded(routeId, postId, prev, val)) triggerHaptic();
            scheduleReactionPaint(routeId);
        }, () => { /* a missing post stays quiet */ });
        reactionPostUnsubs.push(unsub);
    });
}

/**
 * Live reactions for the posts on screen. Falls back to per-post REST
 * when the SDK is missing.
 */
async function startRealtimeReactions(routeId) {
    stopRealtimeReactions();
    if (!routeId) return false;
    await bootFirebase();
    if (window.firebaseDb && window.firebaseDbRef && window.firebaseDbOnValue) {
        reactionsListenRouteId = routeId;
        syncVisibleReactionListeners(routeId);
        return true;
    }
    startReactionsPoll(routeId);
    return false;
}

/**
 * Live RTDB feed when communityRealtime is enabled for this route.
 * Falls back to REST (fetchRoutePosts) when flag off or SDK unavailable.
 */
function communityRoomAllowed(routeId) {
    if (!routeId || !ROUTES[routeId]) return false;
    if (isAdminAuthed()) return true;
    if (isCommunityTabKilled()) return false;
    return isListedCommunityRoute(routeId);
}

function livePostFromSnap(snap) {
    const val = snap?.val?.();
    if (!val || typeof val !== 'object') return null;
    const postId = String(val.postId || snap.key || '');
    if (!postId) return null;
    return { ...val, postId };
}

function flushLivePosts(routeId) {
    if (postsListenRouteId !== routeId) return;
    const acct = $account.get();
    const myUid = acct.status === 'signed-in' ? acct.uid : null;
    const list = postsVisibleFilter([...postsListenMap.values()], myUid);
    const merged = mergeOverlayPosts(routeId, list);
    if (!merged.length && communityIsOffline() && cachedFeedPosts.length) return;
    cachedFeedPosts.forEach((old) => {
        const now = merged.find((row) => String(row?.postId) === String(old?.postId));
        if (old && now && !isCommunityTombstone(old) && isCommunityTombstone(now)) noteDeletedOwnPost(old);
    });
    const previousById = new Map(cachedFeedPosts.map((row) => [String(row?.postId || ''), row]));
    merged.forEach((row) => {
        if (cleanAppVersion(row?.appVersion)) return;
        const kept = cleanAppVersion(previousById.get(String(row?.postId || ''))?.appVersion);
        if (kept) row.appVersion = kept;
    });
    const liveIds = new Set(merged.map((row) => String(row?.postId || '')));
    let oldestLive = Infinity;
    merged.forEach((row) => {
        const t = Number(row?.timestamp) || 0;
        if (t > 0 && t < oldestLive) oldestLive = t;
    });
    const olderKept = merged.length
        ? cachedFeedPosts.filter((row) => {
            const id = String(row?.postId || '');
            const t = Number(row?.timestamp) || 0;
            return id && !liveIds.has(id) && t > 0 && t < oldestLive;
        })
        : [];
    cachedFeedPosts = olderKept.length ? [...olderKept, ...merged].sort(compareCommunityPosts) : merged;
    writeRoomCache(routeId, cachedFeedPosts);
    communityRoomSynced = routeId;
    clearCommunityFetchToast();
    postsSnapSeen = true;
    postsSawLive = true;
    if (reactionsListenRouteId === routeId) syncVisibleReactionListeners(routeId);
    feedSilentRepaint = true;
    applyFeedFilter(routeId);
    feedSilentRepaint = false;
    if (postsReadyFinish) {
        const finish = postsReadyFinish;
        postsReadyFinish = null;
        finish(true);
    }
}

function scheduleLiveFlush(routeId) {
    if (postsFlushTimer) clearTimeout(postsFlushTimer);
    const wait = postsSawLive ? 40 : 120;
    postsFlushTimer = setTimeout(() => {
        postsFlushTimer = 0;
        flushLivePosts(routeId);
    }, wait);
}

async function startRealtimePosts(routeId) {
    if (!routeId) return false;
    if (postsListenRouteId === routeId && typeof postsUnsub === 'function') return true;
    stopRealtimePosts();
    await fetchFeatures();
    if (!communityRoomAllowed(routeId)) return false;
    if (!isFeatureEnabled(FEATURE_KEYS.COMMUNITY_REALTIME, routeId)) return false;

    await bootFirebase();
    const childEvents = window.firebaseDbOnChildAdded && window.firebaseDbOnChildChanged && window.firebaseDbOnChildRemoved;
    if (!window.firebaseDb || !window.firebaseDbRef || (!childEvents && !window.firebaseDbOnValue)) return false;

    // Guests need anonymous auth for some SDK paths; posts node is public-read.
    // Do not open a guest session while a signed-in account is still restoring.
    if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
        const acct = $account.get();
        if (acct?.status === 'signed-in' || acct?.status === 'loading') {
            await waitForSignedInUser();
        }
        if (!window.firebaseAuth.currentUser && $account.get()?.status !== 'signed-in') {
            try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
        }
    }

    try {
        const baseRef = window.firebaseDbRef(
            window.firebaseDb,
            `route_community/${routeId}/posts`
        );
        const q = (window.firebaseDbQuery && window.firebaseDbOrderByChild && window.firebaseDbLimitToLast)
            ? window.firebaseDbQuery(
                baseRef,
                window.firebaseDbOrderByChild('timestamp'),
                window.firebaseDbLimitToLast(FEED_LIMIT)
            )
            : baseRef;

        postsListenRouteId = routeId;
        postsSnapSeen = false;
        postsSawLive = false;
        postsListenMap = new Map();
        postsReady = new Promise((resolve) => {
            let settled = false;
            const finish = (ok) => {
                if (settled) return;
                settled = true;
                postsReadyFinish = null;
                clearTimeout(timer);
                resolve(ok);
            };
            postsReadyFinish = finish;
            const timer = setTimeout(() => finish(false), 4000);
            const fail = (err) => {
                console.warn('Community realtime listener failed; falling back to REST', err);
                const hadSnapshot = postsSnapSeen;
                stopRealtimePosts();
                finish(false);
                if (hadSnapshot) renderCommunityFeed(routeId, { forceRest: true });
            };
            const note = (snap, removed) => {
                clearTimeout(postsEmptyTimer);
                postsEmptyTimer = 0;
                if (postsListenRouteId !== routeId) {
                    finish(true);
                    return;
                }
                const post = livePostFromSnap(snap);
                const key = String(snap?.key || post?.postId || '');
                if (removed) postsListenMap.delete(key);
                else if (post) postsListenMap.set(post.postId, post);
                scheduleLiveFlush(routeId);
            };
            if (childEvents) {
                const unsubs = [
                    window.firebaseDbOnChildAdded(q, (snap) => note(snap, false), fail),
                    window.firebaseDbOnChildChanged(q, (snap) => note(snap, false), fail),
                    window.firebaseDbOnChildRemoved(q, (snap) => note(snap, true), fail),
                ];
                postsUnsub = () => {
                    unsubs.forEach((fn) => { try { fn(); } catch { /* already gone */ } });
                };
                postsEmptyTimer = setTimeout(() => {
                    postsEmptyTimer = 0;
                    if (postsListenRouteId !== routeId || postsSawLive) return;
                    flushLivePosts(routeId);
                }, 500);
            } else {
                postsUnsub = window.firebaseDbOnValue(q, (snap) => {
                    if (postsListenRouteId !== routeId) {
                        finish(true);
                        return;
                    }
                    postsListenMap = new Map();
                    const data = snap?.val?.() || null;
                    if (data && typeof data === 'object') {
                        Object.entries(data).forEach(([key, val]) => {
                            if (!val || typeof val !== 'object') return;
                            const postId = String(val.postId || key);
                            postsListenMap.set(postId, { ...val, postId });
                        });
                    }
                    flushLivePosts(routeId);
                }, fail);
            }
        });
        return true;
    } catch (e) {
        console.warn('Community realtime start failed', e);
        stopRealtimePosts();
        return false;
    }
}

function clearCommunityFetchToast() {
    if (!communityFetchToastTimer) return;
    clearTimeout(communityFetchToastTimer);
    communityFetchToastTimer = 0;
}

function armCommunityFetchToast(routeId) {
    clearCommunityFetchToast();
    if (!routeId) return;
    communityFetchToastTimer = setTimeout(() => {
        communityFetchToastTimer = 0;
        if (postsSnapSeen && postsListenRouteId === routeId) return;
        if (communityRoomSynced === routeId) return;
        if (safeStorage.getItem('activeTab') !== 'community') return;
        if (communityOpenAnchor?.routeId && communityOpenAnchor.routeId !== routeId) return;
        showToast('Still fetching new messages.', 'info', 3500, '', { dismissible: true });
    }, 1200);
}

async function loadOlderCommunityPosts(routeId) {
    if (!routeId || communityOlderDone.has(routeId) || communityOlderFlight || communityIsOffline()) return;
    const oldest = (cachedFeedPosts || []).reduce((min, row) => {
        const t = Number(row?.timestamp) || 0;
        return t > 0 && t < min ? t : min;
    }, Infinity);
    if (!Number.isFinite(oldest)) return;
    communityOlderFlight = routeId;
    setCommunityOlderLoading(true);
    try {
        const q = await authQuery();
        const endAt = oldest - 1;
        if (!(endAt > 0)) {
            communityOlderDone.add(routeId);
            return;
        }
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts.json${q ? `${q}&` : '?'}orderBy="timestamp"&endAt=${endAt}&limitToLast=${FEED_LIMIT}`
        );
        if (!res.ok || paintedCommunityRouteId !== routeId) return;
        const data = await res.json();
        const rows = data && typeof data === 'object' ? Object.values(data) : [];
        if (rows.length < FEED_LIMIT) communityOlderDone.add(routeId);
        if (!rows.length) {
            communityOlderDone.add(routeId);
            return;
        }
        const acct = $account.get();
        const myUid = acct.status === 'signed-in' ? acct.uid : null;
        const known = new Set((cachedFeedPosts || []).map((row) => String(row?.postId || '')));
        const older = mergeOverlayPosts(routeId, postsVisibleFilter(rows, myUid))
            .filter((row) => row?.postId && !known.has(String(row.postId)));
        if (!older.length) {
            communityOlderDone.add(routeId);
            return;
        }
        const scroller = communityFeedScroller();
        const hold = scroller ? captureFeedViewport(scroller) : communityHoldPost;
        communityScrollGuardUntil = Date.now() + 500;
        communityHoldPost = hold;
        communityFeedPinned = false;
        cachedFeedPosts = [...older, ...cachedFeedPosts].sort(compareCommunityPosts);
        writeRoomCache(routeId, cachedFeedPosts);
        feedSilentRepaint = true;
        applyFeedFilter(routeId);
        feedSilentRepaint = false;
        if (hold && scroller) restoreFeedViewport(scroller, hold);
    } catch {
        /* another scroll up can try again */
    } finally {
        if (communityOlderFlight === routeId) communityOlderFlight = '';
        setCommunityOlderLoading(false);
        syncCommunityJump();
    }
}

function setCommunityOlderLoading(on) {
    const el = document.getElementById('community-older-loading');
    if (el) el.hidden = !on;
}

function syncCommunityJump() {
    const btn = document.getElementById('community-jump-latest');
    const scroller = communityFeedScroller();
    if (!btn) return;
    if (!scroller) {
        btn.hidden = true;
        return;
    }
    const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    btn.hidden = !(gap >= 160 && !scroller.classList.contains('is-parking'));
}

function jumpCommunityToLatest() {
    const scroller = communityFeedScroller();
    if (!scroller) return;
    communityFeedPinned = true;
    communityHoldPost = null;
    communityScrollGuardUntil = Date.now() + 450;
    communityLastScrollTop = scroller.scrollHeight;
    scroller.scrollTop = scroller.scrollHeight;
    if (communityOpenAnchor) communityOpenAnchor.scrollTop = scroller.scrollTop;
    communityTailGap = 0;
    syncCommunityJump();
}

export async function fetchRoutePosts(routeId) {
    if (!routeId || !navigator.onLine) return null;
    try {
        const q = await authQuery();
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts.json${q ? `${q}&` : '?'}orderBy="timestamp"&limitToLast=${FEED_LIMIT}`
        );
        if (!res.ok) return null;
        const data = await res.json();
        if (!data) return [];
        const acct = $account.get();
        const myUid = acct.status === 'signed-in' ? acct.uid : null;
        const list = postsVisibleFilter(Object.values(data), myUid);
        return mergeOverlayPosts(routeId, list);
    } catch {
        return null;
    }
}

export async function fetchReplies(routeId, postId) {
    if (!routeId || !postId) return [];
    try {
        const q = await authQuery();
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}/replies.json${q}`
        );
        if (!res.ok) return [];
        const data = await res.json();
        if (!data) return [];
        const acct = $account.get();
        const myUid = acct.status === 'signed-in' ? acct.uid : null;
        return Object.values(data)
            .filter((r) => r && r.body && !r.pendingReview && (!r.hidden || r.uid === myUid))
            .sort(compareCommunityPosts);
    } catch {
        return [];
    }
}

function shouldFallbackCommunityWrite(res, data) {
    const err = String(data?.error || '');
    return (res && res.status >= 500)
        || /Admin env incomplete/i.test(err)
        || /FIREBASE_PRIVATE_KEY/i.test(err)
        || /Google auth failed/i.test(err);
}

function safeCommunityWriteError(message, status) {
    const text = String(message || '');
    if (/Admin env incomplete|FIREBASE_|Google auth|RTDB /i.test(text)) {
        return 'Could not post. Try again in a moment.';
    }
    return text || (status ? `Post failed (${status})` : 'Could not post.');
}

let communityDeleteAsk = null;

function askCommunityDelete({ title, body, confirmLabel, purgeLabel } = {}) {
    if (communityDeleteAsk) return Promise.resolve(false);
    const modal = document.getElementById('community-delete-modal');
    const prompt = [title, body, purgeLabel].filter(Boolean).join('\n\n');
    if (!modal) {
        return Promise.resolve(typeof window.confirm === 'function' && window.confirm(prompt) ? 'delete' : false);
    }
    const pending = new Promise((resolve) => {
        const titleEl = document.getElementById('community-delete-title');
        const bodyEl = document.getElementById('community-delete-body');
        const okBtn = document.getElementById('community-delete-confirm');
        const purgeBtn = document.getElementById('community-delete-purge');
        const cancelBtn = document.getElementById('community-delete-cancel');
        if (titleEl) titleEl.textContent = title || 'Delete this message?';
        if (bodyEl) bodyEl.textContent = body || '';
        if (okBtn) okBtn.textContent = confirmLabel || 'Delete';
        if (purgeBtn) {
            purgeBtn.textContent = purgeLabel || 'Remove completely';
            purgeBtn.classList.toggle('hidden', !purgeLabel);
        }
        let settled = false;
        const finish = (choice) => {
            if (settled) return;
            settled = true;
            communityDeleteAsk = null;
            modal.classList.add('hidden');
            document.removeEventListener('keydown', onKey);
            resolve(choice);
        };
        const onKey = (ev) => {
            if (ev.key !== 'Escape') return;
            ev.preventDefault();
            finish(false);
        };
        modal.onclick = (ev) => {
            if (ev.target === modal) finish(false);
        };
        if (cancelBtn) cancelBtn.onclick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            finish(false);
        };
        if (okBtn) okBtn.onclick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            finish('delete');
        };
        if (purgeBtn) purgeBtn.onclick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            finish('purge');
        };
        document.addEventListener('keydown', onKey);
        modal.classList.remove('hidden');
        (cancelBtn || okBtn)?.focus();
    });
    communityDeleteAsk = pending;
    return pending;
}

function noteDeletedOwnPost(post) {
    const id = String(post?.postId || '');
    if (!id || releasedDuplicatePosts.has(id)) return;
    const acct = $account.get();
    if (!acct?.uid || post?.uid !== acct.uid) return;
    releasedDuplicatePosts.add(id);
    if (!isCommunityTombstone(post)) forgetBody(post.body);
}

export async function deleteCommunityMessage({ routeId, postId, replyId = '', mode = 'tombstone', as = 'author' } = {}) {
    const existing = findCachedPost(postId);
    const token = await ensureAuthToken();
    if (!token) throw new Error('Sign in again to delete this message.');
    const res = await fetch(`${communityWorkerBase()}/community/message`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
            op: 'delete',
            routeId,
            postId,
            replyId: replyId || undefined,
            mode: mode === 'purge' ? 'purge' : 'tombstone',
            as: as === 'author' ? 'author' : 'admin',
        }),
    });
    const data = await res.json().catch(() => ({}));
    const workerError = String(data.error || '');
    const workerDenied = /permission denied|RTDB update failed/i.test(workerError);
    const workerFailed = !res.ok || data.ok === false;
    if (isAdminAuthed() && (res.status === 404 || (workerFailed && (res.status >= 500 || workerDenied)))) {
        const { ensureAdminLoaded } = await import('./admin-bridge.js');
        const Admin = await ensureAdminLoaded();
        if (mode === 'purge') {
            if (!Admin?.deletePublishedCommunityMessage) throw new Error('Admin tools unavailable.');
            await Admin.deletePublishedCommunityMessage(routeId, postId, replyId || undefined);
        } else {
            if (!Admin?.tombstoneCommunityMessage) throw new Error('Admin tools unavailable.');
            await Admin.tombstoneCommunityMessage(routeId, postId, replyId || undefined);
        }
    } else if (!res.ok || data.ok === false) {
        throw new Error(data.error || 'Could not delete this message.');
    }
    if (replyId) return data;
    noteDeletedOwnPost(existing);
    if (mode === 'purge') {
        cachedFeedPosts = cachedFeedPosts.filter((p) => String(p.postId) !== String(postId));
        if (localOverlayByRoute[routeId]) {
            localOverlayByRoute[routeId] = localOverlayByRoute[routeId].filter((p) => String(p.postId) !== String(postId));
        }
        delete cachedReactionsByPost[postId];
    } else {
        const label = as === 'admin' ? DELETED_BY_ADMIN : DELETED_MESSAGE;
        const actor = as === 'admin' ? 'admin' : 'author';
        cachedFeedPosts = cachedFeedPosts.map((p) => (
            String(p.postId) === String(postId)
                ? { ...p, body: label, deleted: true, deletedBy: actor, photoURL: null, attachments: null, linkUrl: null, replyTo: null }
                : p
        ));
    }
    applyFeedFilter(routeId);
    return data;
}

/** Operator rewrite of their own community message. The bubble stays as written, with no edited label. */
export async function editCommunityMessage({ routeId, postId, body } = {}) {
    if (!isAdminAuthed()) return { ok: false, message: 'Operators only.' };
    const text = String(body || '').trim();
    if (!routeId || !postId) return { ok: false, message: 'That message is gone.' };
    if (text.length < 2) return { ok: false, message: 'Write a short message.' };
    if (text.length > COMMUNITY_ADMIN_BODY_MAX) return { ok: false, message: communityTooLongMessage() };
    const token = await ensureAuthToken();
    if (!token) return { ok: false, needsAuth: true };
    const res = await fetch(`${communityWorkerBase()}/community/message`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ op: 'edit', routeId, postId, body: text }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) return { ok: false, message: data.error || 'Could not save that message.' };
    const next = String(data.body || text);
    cachedFeedPosts = cachedFeedPosts.map((p) => (
        String(p.postId) === String(postId) ? { ...p, body: next } : p
    ));
    if (localOverlayByRoute[routeId]) {
        localOverlayByRoute[routeId] = localOverlayByRoute[routeId].map((p) => (
            String(p.postId) === String(postId) ? { ...p, body: next } : p
        ));
    }
    applyFeedFilter(routeId);
    return { ok: true, body: next };
}

const blockedHoldKeys = new Set();
const HELD_BLOCK_REASONS = new Set(['url', 'scam', 'commerce', 'profanity']);

function heldQuote(raw) {
    const quote = raw?.replyTo;
    if (!quote || typeof quote !== 'object') return null;
    const quoteId = String(quote.postId || '').slice(0, 80);
    const displayName = String(quote.displayName || '').slice(0, 80);
    const snippet = String(quote.body || '').slice(0, 120);
    if (!quoteId && !displayName && !snippet) return null;
    return {
        ...(quoteId ? { postId: quoteId } : {}),
        ...(displayName ? { displayName } : {}),
        ...(snippet ? { body: snippet } : {}),
    };
}

/** One moderation write for a refused send. The room stays empty until an admin approves it. */
async function holdBlockedCommunityDraft({ kind, reason, body, routeId, postId, replyToPayload }) {
    const key = `${kind}|${routeId || ''}|${postId || ''}|${body}`;
    if (blockedHoldKeys.has(key)) return;
    blockedHoldKeys.add(key);
    try {
        const acct = $account.get();
        if (acct.status !== 'signed-in' || !acct.uid) {
            blockedHoldKeys.delete(key);
            return;
        }
        const isReply = kind === 'community_reply';
        const name = String(communityNameFor(acct) || 'Commuter').slice(0, 80);
        const photo = isReply ? '' : await publicCommuterPhoto(acct);
        const quote = heldQuote(replyToPayload);
        const payload = isReply
            ? {
                replyId: newId('cr'),
                postId,
                routeId,
                body,
                uid: acct.uid,
                displayName: name,
                deviceId: getDeviceId(),
                timestamp: Date.now(),
                hidden: false,
                appVersion: APP_VERSION,
            }
            : {
                postId: newId('cp'),
                routeId,
                region: String($userRegion.get() || 'GP').slice(0, 8),
                body,
                category: 'general',
                uid: acct.uid,
                displayName: name,
                photoURL: typeof photo === 'string' && photo.length <= 500 ? photo : null,
                email: acct.email ? String(acct.email).slice(0, 120) : null,
                deviceId: getDeviceId(),
                timestamp: Date.now(),
                hidden: false,
                replyCount: 0,
                appVersion: APP_VERSION,
                ...(quote ? { replyTo: quote } : {}),
            };
        const held = await queueAutoModeration({
            source: kind,
            reason: reason || 'block',
            body,
            routeId,
            targetUid: acct.uid,
            publish: {
                kind,
                routeId,
                ...(isReply ? { postId } : {}),
                payload,
            },
        });
        if (!held?.ok) blockedHoldKeys.delete(key);
    } catch {
        blockedHoldKeys.delete(key);
    }
}

export async function submitCommunityPost(body, routeId = $currentRouteId.get(), options = {}) {
    const text = (body || '').trim();
    const acct = $account.get();
    const operator = isAdminAuthed();
    const attachments = operator ? sanitizeCommunityAttachments(adminImages, { admin: true }) : [];
    const linkUrl = operator ? sanitizeCommunityLinkUrl(adminLinkUrl) : '';
    const textMax = operator ? COMMUNITY_ADMIN_BODY_MAX : BODY_MAX;
    if (acct.status !== 'signed-in' || !acct.uid) {
        return { ok: false, needsAuth: true };
    }
    if (acct.authProvider === 'password' && !acct.emailVerified) {
        return { ok: false, message: 'Verify your email before posting. Open Account and use the link we sent.' };
    }
    if (!routeId) return { ok: false, message: 'Select a route first.' };
    if ((!text || text.length < 2) && !attachments.length && !linkUrl) return { ok: false, message: 'Write a short message.' };
    if (text.length > textMax) {
        return { ok: false, message: communityTooLongMessage() };
    }
    if (!navigator.onLine) return { ok: false, message: 'You appear offline.' };

    if (isBlockedLocally(acct.uid)) {
        return { ok: false, message: 'Action not permitted.' };
    }

    if (!operator) {
        await refreshCommunitySendMax();
        const limit = checkCommunityRateLimit();
        if (!limit.ok) return limit;
    }
    showToast('Sending', 'info', 1800, '', { action: true });

    const replyToPayload = replyDraft?.postId && !isCommunityTombstone(findCachedPost(replyDraft.postId)) ? {
        replyTo: {
            postId: replyDraft.postId,
            ...(replyDraft.uid ? { uid: replyDraft.uid } : {}),
            displayName: String(replyDraft.displayName || 'Passenger').slice(0, 80),
            body: String(replyDraft.body || '').slice(0, 120),
        },
    } : {};
    const safety = text ? checkContentSafety(text) : { verdict: 'allow' };
    if (!operator && safety.verdict === 'block') {
        if (HELD_BLOCK_REASONS.has(safety.reason)) {
            await holdBlockedCommunityDraft({
                kind: 'community_post',
                reason: safety.reason,
                body: text,
                routeId,
                replyToPayload,
            });
        }
        return { ok: false, message: safety.message, reason: safety.reason };
    }
    if (operator && safety.verdict === 'block' && safety.reason !== 'url') {
        return { ok: false, message: safety.message, reason: safety.reason };
    }
    if (!operator && safety.verdict === 'review') {
        const place = await captureSenderStation();
        const placeFields = place?.station
            ? { station: place.station, stationAutoLocated: place.stationAutoLocated === true }
            : {};
        const held = await queueAutoModeration({
            source: 'community_post',
            reason: safety.reason,
            body: text,
            routeId,
            targetUid: acct.uid,
            publish: {
                kind: 'community_post',
                routeId,
                payload: {
                    postId: newId('cp'),
                    routeId,
                    region: $userRegion.get() || 'GP',
                    body: text,
                    category: 'general',
                    uid: acct.uid,
                    displayName: communitySendName(acct),
                    photoURL: await publicCommuterPhoto(acct),
                    email: acct.email || null,
                    deviceId: getDeviceId(),
                    timestamp: Date.now(),
                    hidden: false,
                    replyCount: 0,
                    appVersion: APP_VERSION,
                    ...placeFields,
                    ...communitySenderContext(routeId),
                    ...replyToPayload,
                },
            },
        });
        if (!held.ok) return { ok: false, message: held.message || 'Could not send for review.' };
        recordRateHit();
        rememberBody(text);
        return { ok: true, held: true, message: safety.message };
    }

    const postId = options.postId || newId('cp');
    const category = 'general';
    const payload = {
        postId,
        routeId,
        region: $userRegion.get() || 'GP',
        body: text,
        category: COMMUNITY_CATEGORIES[category] ? category : 'general',
        uid: acct.uid,
        displayName: communitySendName(acct),
        timestamp: Date.now(),
        hidden: false,
        replyCount: 0,
        appVersion: APP_VERSION,
        photoURL: null,
        ...communitySenderContext(routeId),
        ...(attachments.length ? { attachments: attachments.map((url) => ({ kind: 'image', url })) } : {}),
        ...(linkUrl ? { linkUrl } : {}),
        ...(operator && adminComposerPreview ? { linkPreview: adminComposerPreview } : {}),
        ...replyToPayload,
    };

    if (typeof options.onStage === 'function') {
        try { options.onStage({ ...payload, pendingSend: true }); } catch { /* the composer can stay if paint fails */ }
    }
    const [place, photoURL] = await Promise.all([
        captureSenderStation(),
        publicCommuterPhoto(acct),
    ]);
    if (place?.station) {
        payload.station = place.station;
        payload.stationAutoLocated = place.stationAutoLocated === true;
    }
    payload.photoURL = photoURL || null;

    const banned = await isShadowBanned(acct.uid);
    if (banned) {
        // Policy: author still sees their own; others never get the write
        if (!localOverlayByRoute[routeId]) localOverlayByRoute[routeId] = [];
        localOverlayByRoute[routeId].push({ ...payload, shadowOnly: true });
        recordRateHit();
        rememberBody(text);
        return { ok: true, post: payload, shadowSilenced: true };
    }

    try {
        // Prefer Cloudflare write bouncer when configured (rate + sanitize + Admin write).
        if (COMMUNITY_WORKER_URL) {
            const postBody = () => JSON.stringify({
                ...payload,
                email: acct.email ? String(acct.email).slice(0, 120) : null,
                deviceId: getDeviceId(),
                diagnostics: feedbackDiagnostics(),
                region: $userRegion.get() || 'GP',
                ...communityPointsSnapshot(),
            });
            const sendPost = (token) => fetch(`${COMMUNITY_WORKER_URL}/community/post`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: postBody(),
            });
            let token = await ensureAuthToken();
            if (!token) {
                const signed = $account.get()?.status === 'signed-in';
                traceCommunityFault(signed
                    ? 'post stopped. No sign-in token while the account still shows signed in'
                    : 'post stopped. Not signed in');
                return signed
                    ? { ok: false, postId, message: 'Could not post. Try again in a moment.' }
                    : { ok: false, needsAuth: true, postId };
            }
            let res = await sendPost(token);
            let data = await res.json().catch(() => ({}));
            if (res.status === 401) {
                const fresh = await ensureAuthToken(true);
                if (fresh) {
                    token = fresh;
                    res = await sendPost(token);
                    data = await res.json().catch(() => ({}));
                }
            }
            if (res.status === 429) {
                return {
                    ok: false,
                    postId,
                    message: data.error || 'Please wait before you can send another message.',
                    retryAfterMs: data.retryAfterMs || 20000,
                    reason: data.reason || 'cooldown',
                };
            }
            if (data.blocked) {
                return { ok: false, postId, message: data.error || 'That message isn’t allowed.' };
            }
            if (data.held) {
                recordRateHit();
                rememberBody(text);
                return { ok: true, held: true, message: data.message || 'We’re checking this message.' };
            }
            if (res.ok && data.ok) {
                if (data.shadowSilenced) {
                    const shown = { ...payload, ...(data.post || {}), postId: payload.postId, shadowOnly: true };
                    if (!localOverlayByRoute[routeId]) localOverlayByRoute[routeId] = [];
                    const at = localOverlayByRoute[routeId].findIndex((p) => p.postId === payload.postId);
                    if (at >= 0) localOverlayByRoute[routeId][at] = shown;
                    else localOverlayByRoute[routeId].push(shown);
                    recordRateHit();
                    rememberBody(text);
                    return { ok: true, post: shown, shadowSilenced: true };
                }
                recordRateHit();
                rememberBody(text);
                if (!Number.isFinite(Number(data.publicPoints))) {
                    await publishAcceptedCommunityPoints(postId);
                }
                if (isAdminAuthed()) markCommunityRouteSeen(routeId);
                void writeReplyInbox(routeId, payload);
                return { ok: true, post: data.post || payload };
            }
            if (data.shadowSilenced) {
                const shown = { ...payload, shadowOnly: true };
                if (!localOverlayByRoute[routeId]) localOverlayByRoute[routeId] = [];
                const at = localOverlayByRoute[routeId].findIndex((p) => p.postId === payload.postId);
                if (at >= 0) localOverlayByRoute[routeId][at] = shown;
                else localOverlayByRoute[routeId].push(shown);
                recordRateHit();
                return { ok: true, post: shown, shadowSilenced: true };
            }
            if (res.status === 401 || res.status === 403) {
                const reason = plainCommunityFault(data.error) || 'no reason given';
                traceCommunityFault(`post refused. HTTP ${res.status}. ${reason}`);
                if (res.status === 403) {
                    return { ok: false, postId, message: 'Could not post. Try again in a moment.' };
                }
                return { ok: false, needsAuth: true, postId, message: 'Sign in again to post.' };
            }
            if (!shouldFallbackCommunityWrite(res, data)) {
                throw new Error(safeCommunityWriteError(data.error, res.status));
            }
        }

        const q = await authQuery();
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${postId}.json${q}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            }
        );
        if (!res.ok) {
            // Rules rejected (e.g. shadow ban server-side) — still show to author
            if (res.status === 401 || res.status === 403) {
                if (!localOverlayByRoute[routeId]) localOverlayByRoute[routeId] = [];
                localOverlayByRoute[routeId].push({ ...payload, shadowOnly: true });
                recordRateHit();
                return { ok: true, post: payload, shadowSilenced: true };
            }
            throw new Error(`Post failed (${res.status})`);
        }
        // The message body remains authoritative. Indexing follows the accepted
        // write so rules can verify this user owns the published message.
        try {
            await writeCommunityActivity(routeId, postId, payload, 'post', q, {
                email: acct.email ? String(acct.email).slice(0, 120) : '',
                deviceId: getDeviceId(),
            });
        } catch (e) {
            console.warn('Community activity indexing failed', e);
        }
        recordRateHit();
        rememberBody(text);
        await publishAcceptedCommunityPoints(postId);
        import('./account.js').then((m) => m.recordAccountActivity?.('community_post', { routeId })).catch(() => {});
        if (isAdminAuthed()) markCommunityRouteSeen(routeId);
        void writeReplyInbox(routeId, payload);
        return { ok: true, post: payload };
    } catch (e) {
        const message = safeCommunityWriteError(e?.message);
        traceCommunityFault(`post failed. ${message}`);
        return { ok: false, postId, message };
    }
}

export async function submitCommunityReply(postId, body, routeId = $currentRouteId.get()) {
    const text = (body || '').trim();
    const acct = $account.get();
    if (acct.status !== 'signed-in' || !acct.uid) {
        return { ok: false, needsAuth: true };
    }
    if (acct.authProvider === 'password' && !acct.emailVerified) {
        return { ok: false, message: 'Verify your email before replying. Open Account and use the link we sent.' };
    }
    if (!routeId || !postId) return { ok: false, message: 'Missing post.' };
    if (!text || text.length < 1) return { ok: false, message: 'Write a reply.' };
    if (text.length > BODY_MAX) {
        return { ok: false, message: communityTooLongMessage() };
    }

    if (isBlockedLocally(acct.uid)) {
        return { ok: false, message: 'Action not permitted.' };
    }
    if (!isAdminAuthed()) {
        await refreshCommunitySendMax();
        const limit = checkCommunityRateLimit();
        if (!limit.ok) return limit;
    }

    const place = await captureSenderStation();
    const placeFields = place?.station
        ? { station: place.station, stationAutoLocated: place.stationAutoLocated === true }
        : {};
    const safety = checkContentSafety(text);
    if (safety.verdict === 'block') {
        if (!isAdminAuthed() && HELD_BLOCK_REASONS.has(safety.reason)) {
            await holdBlockedCommunityDraft({
                kind: 'community_reply',
                reason: safety.reason,
                body: text,
                routeId,
                postId,
                placeFields,
            });
        }
        return { ok: false, message: safety.message, reason: safety.reason };
    }
    if (safety.verdict === 'review') {
        const held = await queueAutoModeration({
            source: 'community_reply',
            reason: safety.reason,
            body: text,
            routeId,
            targetUid: acct.uid,
            publish: {
                kind: 'community_reply',
                routeId,
                postId,
                payload: {
                    replyId: newId('cr'),
                    postId,
                    routeId,
                    body: text,
                    uid: acct.uid,
                    displayName: communitySendName(acct),
                    deviceId: getDeviceId(),
                    timestamp: Date.now(),
                    hidden: false,
                    appVersion: APP_VERSION,
                    ...placeFields,
                    ...communitySenderContext(routeId),
                },
            },
        });
        if (!held.ok) return { ok: false, message: held.message || 'Could not send for review.' };
        recordRateHit();
        rememberBody(text);
        return { ok: true, held: true, message: safety.message };
    }

    const replyId = newId('cr');
    const payload = {
        replyId,
        postId,
        routeId,
        body: text,
        uid: acct.uid,
        displayName: communitySendName(acct),
        timestamp: Date.now(),
        hidden: false,
        appVersion: APP_VERSION,
        ...placeFields,
        ...communitySenderContext(routeId),
    };

    const banned = await isShadowBanned(acct.uid);
    if (banned) {
        recordRateHit();
        rememberBody(text);
        return { ok: true, reply: payload, shadowSilenced: true };
    }

    try {
        const q = await authQuery();
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}/replies/${replyId}.json${q}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            }
        );
        if (!res.ok) {
            if (res.status === 401 || res.status === 403) {
                recordRateHit();
                rememberBody(text);
                return { ok: true, reply: payload, shadowSilenced: true };
            }
            throw new Error(`Reply failed (${res.status})`);
        }
        try {
            await writeCommunityActivity(routeId, replyId, payload, 'reply', q, {
                email: acct.email ? String(acct.email).slice(0, 120) : '',
                deviceId: getDeviceId(),
            });
        } catch (e) {
            console.warn('Community reply activity indexing failed', e);
        }
        // Best-effort replyCount bump
        try {
            await fetch(
                `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}/replyCount.json${q}`,
                { method: 'PUT', body: JSON.stringify((await fetchReplyCount(routeId, postId)) + 1) }
            );
        } catch { /* optional */ }
        recordRateHit();
        rememberBody(text);
        await publishAcceptedCommunityPoints(replyId);
        import('./account.js').then((m) => m.recordAccountActivity?.('community_reply', { routeId, postId })).catch(() => {});
        if (isAdminAuthed()) markCommunityRouteSeen(routeId);
        return { ok: true, reply: payload };
    } catch (e) {
        const message = e?.message || 'Could not reply.';
        traceCommunityFault(`reply failed. ${message}`);
        return { ok: false, message };
    }
}

async function fetchReplyCount(routeId, postId) {
    try {
        const q = await authQuery();
        const res = await fetch(
            `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}/replyCount.json${q}`
        );
        if (!res.ok) return 0;
        const n = await res.json();
        return typeof n === 'number' ? n : 0;
    } catch {
        return 0;
    }
}

/**
 * Report message or user → moderation_queue
 * @param {{ type: 'message'|'user', routeId: string, targetPostId?: string, targetReplyId?: string, targetUid?: string, snippet?: string }} opts
 */
export async function submitModerationReport(opts) {
    const acct = $account.get();
    const reportId = newId('mq');
    const payload = {
        reportId,
        type: opts.type || 'message',
        routeId: opts.routeId || $currentRouteId.get() || null,
        targetPostId: opts.targetPostId || null,
        targetReplyId: opts.targetReplyId || null,
        targetUid: opts.targetUid || null,
        snippet: (opts.snippet || '').slice(0, 160) || null,
        reportedByUid: acct.status === 'signed-in' ? acct.uid : null,
        reportedByDeviceId: getDeviceId(),
        reportedByName: acct.status === 'signed-in' ? communityNameFor(acct) : null,
        reportedByEmail: acct.email || null,
        timestamp: Date.now(),
        status: 'open',
        appVersion: APP_VERSION,
    };

    try {
        // Guests may need anonymous auth for write rules
        if (!window.firebaseAuth) await bootFirebase();
        if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
            const acctNow = $account.get();
            if (acctNow?.status === 'signed-in' || acctNow?.status === 'loading') {
                await waitForSignedInUser();
            }
            if (!window.firebaseAuth.currentUser && $account.get()?.status !== 'signed-in') {
                try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
            }
        }
        const q = await authQuery();
        const res = await fetch(`${DYNAMIC_BASE_URL}moderation_queue/${reportId}.json${q}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Report failed (${res.status})`);
        return { ok: true, reportId };
    } catch (e) {
        return { ok: false, message: e?.message || 'Could not send report.' };
    }
}

function routeLabel(routeId) {
    return formatRouteDisplayName(expandJhbLabel(ROUTES[routeId]?.name || routeId || 'Route'));
}

/** Johannesburg when the pill or open list can hold it on one line. */
function fitCommunityRouteLabels() {
    const display = document.getElementById('community-route-display');
    const routeSel = document.getElementById('community-route-select');
    const raw = ROUTES[routeSel?.value]?.name || '';
    if (display && raw) {
        applyFittedLabel(
            display,
            formatRouteDisplayName(raw),
            formatRouteDisplayName(expandJhbLabel(raw)),
            false
        );
    }
    const items = [];
    document.querySelectorAll('#community-route-list [data-route-raw]').forEach((el) => {
        const name = el.getAttribute('data-route-raw') || '';
        if (!name) return;
        items.push({
            el,
            short: formatRouteDisplayName(name),
            long: formatRouteDisplayName(expandJhbLabel(name)),
            asHtml: false,
        });
    });
    applyFittedLabels(items);
}

export async function fetchPostReactions(routeId, postIds = null) {
    if (!routeId || !navigator.onLine) return {};
    const ids = (Array.isArray(postIds) && postIds.length
        ? postIds
        : cachedFeedPosts.map((p) => p.postId)
    ).filter(Boolean);
    if (!ids.length) return {};
    const cacheKey = `${routeId}|${ids.join(',')}`;
    if (reactionsFetchedKey === cacheKey && Date.now() - reactionsFetchedAt < 20000 && cachedReactionsByPost) {
        return cachedReactionsByPost;
    }
    try {
        const q = await authQuery();
        const pairs = await Promise.all(ids.map(async (postId) => {
            try {
                const r = await fetch(
                    `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/post_reactions/${encodeURIComponent(postId)}.json${q}`
                );
                if (!r.ok) return [postId, null];
                const data = await r.json();
                return [postId, data && typeof data === 'object' ? data : null];
            } catch {
                return [postId, null];
            }
        }));
        const out = {};
        pairs.forEach(([id, map]) => {
            if (map) out[id] = map;
        });
        reactionsFetchedKey = cacheKey;
        reactionsFetchedAt = Date.now();
        return out;
    } catch {
        return {};
    }
}

/**
 * Toggle a WhatsApp-style reaction (one per user). Same emoji again removes it.
 * @param {string} routeId
 * @param {string} postId
 * @param {string} emojiId
 */
export async function togglePostReaction(routeId, postId, emojiId) {
    const acct = $account.get();
    if (acct.status !== 'signed-in' || !acct.uid) {
        return { ok: false, needsAuth: true };
    }
    if (!WA_REACTIONS.some((r) => r.id === emojiId)) {
        return { ok: false, message: 'Unknown reaction.' };
    }
    if (!routeId || !postId) return { ok: false, message: 'Missing post.' };
    if (!navigator.onLine) return { ok: false, message: 'You appear offline.' };

    const mine = cachedReactionsByPost[postId]?.[acct.uid];
    const removing = mine && mine.emoji === emojiId;

    try {
        const q = await authQuery();
        const url = `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/post_reactions/${encodeURIComponent(postId)}/${encodeURIComponent(acct.uid)}.json${q}`;
        const res = await fetch(url, {
            method: removing ? 'DELETE' : 'PUT',
            headers: removing ? undefined : { 'Content-Type': 'application/json' },
            body: removing ? undefined : JSON.stringify({ emoji: emojiId, at: Date.now() }),
        });
        if (!res.ok) throw new Error(`Reaction failed (${res.status})`);

        if (!cachedReactionsByPost[postId]) cachedReactionsByPost[postId] = {};
        if (removing) delete cachedReactionsByPost[postId][acct.uid];
        else cachedReactionsByPost[postId][acct.uid] = { emoji: emojiId, at: Date.now() };

        void writeReactionInbox(routeId, postId, emojiId, removing);
        const authorId = findCachedPost(postId)?.uid || '';
        if (!removing && authorId && authorId !== acct.uid) {
            awardMark('community_reaction', { key: `react:community:${routeId}:${postId}` });
        }
        return { ok: true, removed: removing };
    } catch (e) {
        return { ok: false, message: e?.message || 'Could not react.' };
    }
}

/** A capitalised name, or two words. Handles and inboxes stay unnamed. */
export function reactionSpeakerName(raw) {
    const name = String(raw || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 40) return '';
    if (/@|\d{3,}|https?:/i.test(name)) return '';
    const first = name.split(' ')[0];
    if (!/^[A-Z]/.test(first)) return '';
    return name.split(' ').slice(0, 2).join(' ');
}

const REACTION_INBOX_ACK_PREFIX = 'ntReactionInboxAck:';
const REACTION_INBOX_ACK_CAP = 40;

export function reactionRowAt(row) {
    const at = Number(row?.at);
    return Number.isFinite(at) ? at : 0;
}

function reactionInboxAckKey(uid) {
    return `${REACTION_INBOX_ACK_PREFIX}${uid}`;
}

/** Reactions this phone has already toasted, or seen by opening that room. */
export function readReactionInboxAck(uid) {
    if (!uid) return {};
    try {
        const raw = safeStorage.getItem(reactionInboxAckKey(uid));
        const parsed = raw ? JSON.parse(raw) : null;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const out = {};
        Object.entries(parsed).forEach(([id, at]) => {
            const n = Number(at);
            if (id && Number.isFinite(n)) out[id] = n;
        });
        return out;
    } catch {
        return {};
    }
}

export function rememberReactionInboxAck(uid, updates) {
    if (!uid || !updates) return readReactionInboxAck(uid);
    const next = { ...readReactionInboxAck(uid) };
    Object.entries(updates).forEach(([id, at]) => {
        const n = Number(at);
        if (!id || !Number.isFinite(n)) return;
        next[id] = n;
    });
    const entries = Object.entries(next);
    const trimmed = entries.length > REACTION_INBOX_ACK_CAP
        ? entries.slice(entries.length - REACTION_INBOX_ACK_CAP)
        : entries;
    try {
        safeStorage.setItem(reactionInboxAckKey(uid), JSON.stringify(Object.fromEntries(trimmed)));
    } catch { /* the inbox delete is the other stop */ }
    return Object.fromEntries(trimmed);
}

/**
 * Rows on the open room are cleared quietly. An acknowledged `at` is stale.
 * Anything else still needs one toast.
 */
export function partitionReactionInbox(data, { uid = '', viewingRouteId = '', acked = {}, feedbackOpen = false } = {}) {
    const here = [];
    const fresh = [];
    const stale = [];
    Object.entries(data && typeof data === 'object' ? data : {}).forEach(([postId, row]) => {
        if (!postId || !row || typeof row !== 'object' || Array.isArray(row)) return;
        if (row.from && uid && row.from === uid) return;
        const at = reactionRowAt(row);
        const feedback = row.kind === 'feedback';
        if (feedback && feedbackOpen) {
            here.push(postId);
            return;
        }
        if (!feedback && viewingRouteId && row.routeId === viewingRouteId) {
            here.push(postId);
            return;
        }
        if (acked[postId] === at) {
            stale.push(postId);
            return;
        }
        fresh.push([postId, row]);
    });
    return { here, fresh, stale };
}

/** Toast copy for reactions on the signed-in person's own messages. */
export function reactionNoticeLine(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const names = [];
    list.forEach((row) => {
        const name = reactionSpeakerName(row?.name);
        if (name && !names.includes(name)) names.push(name);
    });
    const count = list.length;
    const target = count > 1 ? `${count} of your messages` : 'your message';
    if (!names.length) return count > 1 ? `Someone reacted to ${target}` : 'Someone reacted to your message';
    if (names.length === 1) return `${names[0]} reacted to ${target}`;
    if (names.length === 2) return `${names[0]} and ${names[1]} reacted to ${target}`;
    const extra = names.length - 1;
    return `${names[0]} and ${extra} others reacted to ${target}`;
}

function ownPostReactionAdded(routeId, postId, prev, next) {
    if (viewingCommunityRouteId() !== routeId) return false;
    const acct = $account.get();
    const uid = acct?.status === 'signed-in' ? acct.uid : '';
    if (!uid) return false;
    const post = findCachedPost(postId);
    if (!post || post.uid !== uid) return false;
    const before = prev && typeof prev === 'object' ? prev : {};
    const after = next && typeof next === 'object' ? next : {};
    return Object.entries(after).some(([who, entry]) => {
        if (!who || who === uid || !entry?.emoji) return false;
        const old = before[who];
        return !old || old.emoji !== entry.emoji;
    });
}

/** Tell the quoted author. The reply is already saved, so a refused notice stays quiet. */
async function writeReplyInbox(routeId, payload) {
    const quotedId = String(payload?.replyTo?.postId || '');
    const replyId = String(payload?.postId || '');
    if (!routeId || !quotedId || !replyId) return;
    const acct = $account.get();
    if (acct?.status !== 'signed-in' || !acct.uid) return;
    const author = String(payload?.replyTo?.uid || findCachedPost(quotedId)?.uid || '');
    if (!author || author === acct.uid) return;
    const q = await authQuery();
    if (!q) return;
    const name = communitySendName(acct).slice(0, 80);
    const snippet = String(payload?.body || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    try {
        await fetch(
            `${DYNAMIC_BASE_URL}reply_inbox/${encodeURIComponent(author)}/${encodeURIComponent(replyId)}.json${q}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    at: Date.now(),
                    from: acct.uid,
                    routeId,
                    postId: quotedId,
                    ...(name ? { name } : {}),
                    ...(snippet ? { snippet } : {}),
                }),
            },
        );
    } catch { /* the reply itself is already saved */ }
}

async function writeReactionInbox(routeId, postId, emojiId, removing) {
    const acct = $account.get();
    if (acct?.status !== 'signed-in' || !acct.uid) return;
    const post = findCachedPost(postId);
    const author = String(post?.uid || '');
    if (!author || author === acct.uid) return;
    const q = await authQuery();
    if (!q) return;
    const url = `${DYNAMIC_BASE_URL}reaction_inbox/${encodeURIComponent(author)}/${encodeURIComponent(postId)}.json${q}`;
    try {
        if (removing) {
            await fetch(url, { method: 'DELETE' });
            return;
        }
        const name = String(acct.displayName || '').trim().slice(0, 80);
        await fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                emoji: emojiId,
                at: Date.now(),
                from: acct.uid,
                routeId,
                ...(name ? { name } : {}),
            }),
        });
    } catch { /* the reaction on the message is already saved */ }
}

let reactionInboxFlight = null;
let reactionInboxStopped = false;

async function pullOwnReactionInbox() {
    if (reactionInboxFlight) return reactionInboxFlight;
    reactionInboxFlight = pullOwnReactionInboxNow().finally(() => {
        reactionInboxFlight = null;
    });
    return reactionInboxFlight;
}

async function readFeedbackReactionNotices(deviceId) {
    if (!deviceId || deviceId === 'unknown') return {};
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}inbox_react_notice/${encodeURIComponent(deviceId)}.json`);
        if (!res.ok) return {};
        const data = await res.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
        const out = {};
        Object.entries(data).forEach(([id, row]) => {
            if (!id || !row || typeof row !== 'object' || Array.isArray(row)) return;
            out[id] = { ...row, kind: 'feedback', messageId: row.messageId || id, deviceId };
        });
        return out;
    } catch {
        return {};
    }
}

async function clearFeedbackReactionRows(deviceId, ids) {
    if (!deviceId || deviceId === 'unknown' || !ids?.length) return;
    const q = await authQuery();
    await Promise.all(ids.map((id) => fetch(
        `${DYNAMIC_BASE_URL}inbox_react_notice/${encodeURIComponent(deviceId)}/${encodeURIComponent(id)}.json${q}`,
        { method: 'DELETE' }
    ).catch(() => {})));
}

async function pullOwnReactionInboxNow() {
    const acct = $account.get();
    const uid = acct?.status === 'signed-in' && acct.uid ? acct.uid : '';
    const deviceId = getDeviceId();
    if (!uid && (!deviceId || deviceId === 'unknown')) return;
    if (uid && reactionInboxStopped) {
        paintCommunityNotices();
        return;
    }
    await collectCommunityNotices({
        uid,
        deviceId,
        readFeedback: readFeedbackReactionNotices,
    });
}

function summarizeReactions(postId) {
    const byUid = cachedReactionsByPost[postId] || {};
    const counts = {};
    WA_REACTIONS.forEach((r) => { counts[r.id] = 0; });
    Object.values(byUid).forEach((entry) => {
        if (entry?.emoji && counts[entry.emoji] !== undefined) counts[entry.emoji] += 1;
    });
    const acct = $account.get();
    const myEmoji = acct.status === 'signed-in' ? byUid[acct.uid]?.emoji : null;
    return { counts, myEmoji };
}

function renderReactionSummary(postId, isOwn = false, routeId = '') {
    const { counts, myEmoji } = summarizeReactions(postId);
    const pills = WA_REACTIONS
        .filter((r) => (counts[r.id] || 0) > 0)
        .map((r) => {
            const label = `${r.emoji}${counts[r.id] > 1 ? ` ${counts[r.id]}` : ''}`;
            return `<button type="button" class="community-reaction-pill community-reaction-who" data-post-id="${escapeHTML(postId)}" data-route="${escapeHTML(routeId)}" data-emoji="${r.id}" aria-label="Who reacted">${label}</button>`;
        })
        .join('');
    if (!pills) return '';
    return `<div class="community-reaction-pills" data-reactions-for="${escapeHTML(postId)}">${pills}</div>`;
}

function ensureReactionTray() {
    let sheet = document.getElementById('community-reaction-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'community-reaction-sheet';
    sheet.className = 'fixed z-[12] hidden w-max max-w-[min(92vw,20rem)]';
    sheet.innerHTML = `
        <div id="community-reaction-tray" class="flex flex-col items-stretch gap-1">
            <div id="community-reaction-sheet-emojis" class="flex items-center gap-0.5 rounded-full border border-white/10 bg-gray-950/95 px-1.5 py-1 text-white shadow-2xl"></div>
        </div>`;
    document.body.appendChild(sheet);
    sheet.style.userSelect = 'none';
    sheet.style.webkitUserSelect = 'none';
    sheet.style.webkitTouchCallout = 'none';
    sheet.addEventListener('contextmenu', (e) => e.preventDefault());
    return sheet;
}

function liveCommunityRow(postId, fallback) {
    const live = [...document.querySelectorAll('.community-post-row')].find((el) => (
        el.isConnected && el.getAttribute('data-post-id') === String(postId)
    ));
    if (live) return live;
    return fallback?.isConnected ? fallback : null;
}

function placeReactionTray() {
    const sheet = document.getElementById('community-reaction-sheet');
    if (!sheet) return;
    if (sheet.parentElement !== document.body) document.body.appendChild(sheet);
    sheet.classList.remove('hidden');
    const width = sheet.offsetWidth || 280;
    const height = sheet.offsetHeight || 48;
    const point = reactionPress || { x: window.innerWidth / 2, y: 180 };
    let left = point.x - (width / 2);
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    const gap = 10;
    const chrome = document.querySelector('#view-community .community-chrome');
    const floor = (chrome?.getBoundingClientRect().bottom || 56) + 4;
    let top = point.y - height - gap;
    if (top < floor) top = point.y + gap;
    const bottomLimit = window.innerHeight - height - 64;
    if (top > bottomLimit) top = Math.max(floor, Math.min(bottomLimit, point.y - height - gap));
    sheet.style.left = `${left}px`;
    sheet.style.top = `${top}px`;
}

function communityMenuIcon(path) {
    return `<svg class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

function paintCommunityAdminMenu(post) {
    const menu = document.getElementById('community-select-menu');
    const btn = document.getElementById('community-select-menu-btn');
    if (!menu || !btn) return;
    if (!isAdminAuthed() || !post) {
        btn.classList.add('hidden');
        menu.classList.add('hidden');
        menu.innerHTML = '';
        return;
    }
    const tombstone = isCommunityTombstone(post);
    const acct = $account.get();
    const mine = !!(acct?.status === 'signed-in' && post?.uid && post.uid === acct.uid);
    const item = (cls, label, icon, extra = '') => `<button type="button" class="${cls} flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50 focus:outline-none dark:text-gray-100 dark:hover:bg-gray-700" ${extra} role="menuitem">${icon}<span>${label}</span></button>`;
    menu.innerHTML = [
        tombstone ? item('community-sheet-deleted-view', 'View deleted message', communityMenuIcon('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')) : '',
        mine && !tombstone ? item('community-sheet-edit', 'Edit', communityMenuIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L8 18l-4 1 1-4 11.5-11.5z"/>')) : '',
        tombstone ? '' : item('community-sheet-suggest', 'Suggest reply', communityMenuIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L8 18l-4 1 1-4 11.5-11.5z"/>')),
        item('community-sheet-lookup', 'Look up rider', communityMenuIcon('<circle cx="11" cy="8" r="3"/><path d="M5 19a6 6 0 0112 0"/><circle cx="18" cy="18" r="3"/><path d="M20.2 20.2L22 22"/>')),
        item('community-sheet-unread', 'Mark unread', communityMenuIcon('<path d="M4 6h16"/><path d="M4 12h10"/><circle cx="18" cy="16" r="3"/>')),
        item('community-sheet-delete', 'Remove completely', communityMenuIcon('<path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M7 7l1 13h8l1-13"/>'), 'data-delete-mode="purge" data-delete-as="admin"'),
        !(tombstone && (post?.deletedBy === 'admin' || post?.body === DELETED_BY_ADMIN))
            ? item('community-sheet-delete', 'Deleted by an Admin', communityMenuIcon('<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/>'), 'data-delete-mode="tombstone" data-delete-as="admin"')
            : '',
    ].filter(Boolean).join('');
    btn.classList.remove('hidden');
}

function closeDeletedCommunitySheet() {
    document.getElementById('community-deleted-sheet')?.classList.add('hidden');
}

async function showDeletedCommunityMessage(post, routeId) {
    const sheet = document.getElementById('community-deleted-sheet');
    const nameEl = document.getElementById('community-deleted-sheet-name');
    const bodyEl = document.getElementById('community-deleted-sheet-body');
    if (!sheet || !bodyEl || !isAdminAuthed() || !post) return;
    const id = String(post.postId || '');
    const route = String(routeId || post.routeId || '');
    if (nameEl) nameEl.textContent = String(post.displayName || '');
    bodyEl.textContent = 'Loading…';
    sheet.classList.remove('hidden');
    if (!id || !route) {
        bodyEl.textContent = 'No copy was saved for this message.';
        return;
    }
    const token = await ensureAuthToken();
    if (!token) {
        bodyEl.textContent = 'Sign in again to read this.';
        return;
    }
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}community_deleted/${encodeURIComponent(route)}/${encodeURIComponent(id)}.json?auth=${encodeURIComponent(token)}`);
        const data = res.ok ? await res.json() : null;
        if (!data || typeof data.body !== 'string' || !data.body.trim()) {
            bodyEl.textContent = 'No copy was saved for this message.';
            return;
        }
        if (nameEl && data.displayName) nameEl.textContent = String(data.displayName);
        bodyEl.textContent = data.body;
    } catch {
        bodyEl.textContent = 'Could not load that message.';
    }
}

function communityEditText(post) {
    return String(post?.body || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
        .replace(/<img\b[^>]*>/gi, ' ')
        .replace(/\bdata:[^,\s]{0,80},[a-z0-9+/=\s]{40,}/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{4,}/g, '\n\n\n')
        .trim();
}

function communityCaptionText(post) {
    return String(post?.body || '')
        .slice(0, 8000)
        .replace(/<img\b[^>]*>/gi, ' ')
        .replace(/\bdata:[^,\s]{0,80},[a-z0-9+/=\s]{40,}/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function syncCommunityCopyButton(post) {
    const btn = document.getElementById('community-select-copy');
    if (!btn) return;
    const hasText = communityCaptionText(post).length > 0;
    btn.classList.toggle('hidden', !hasText);
    btn.disabled = !hasText;
    btn.setAttribute('aria-disabled', hasText ? 'false' : 'true');
}

const AUTHOR_DELETE_MS = 10 * 60 * 60 * 1000;

function authorDeleteOpen(post) {
    const ts = Number(post?.timestamp) || 0;
    return ts > 0 && (Date.now() - ts) < AUTHOR_DELETE_MS;
}

function syncCommunitySelectActions(post) {
    const acct = $account.get();
    const mine = !!(acct?.status === 'signed-in' && post?.uid && post.uid === acct.uid);
    const tombstone = isCommunityTombstone(post);
    document.getElementById('community-select-speak')?.classList.toggle('hidden', !isAdminAuthed() || !post);
    document.getElementById('community-select-report')?.classList.toggle('hidden', !post || mine || tombstone);
    document.getElementById('community-select-hide-me')?.classList.toggle('hidden', !post || mine || tombstone || acct?.status !== 'signed-in');
    document.getElementById('community-select-delete')?.classList.toggle('hidden', !post || !mine || tombstone || !authorDeleteOpen(post));
    syncCommunityCopyButton(post);
    paintCommunityAdminMenu(post);
}

/**
 * Sit the sheet on the bottom bar. The nav's rect is visual-viewport relative.
 * innerHeight can be taller than that visible hole (browser chrome on github.io),
 * and reserving innerHeight minus the visual top lifts the sheet so the composer
 * shows between the card and the bar.
 *
 * Pinch zoom is the other case. getBoundingClientRect is visual-viewport
 * relative, and position:fixed is layout-viewport relative, so a left taken
 * straight from the rect lands the scrim beside the column. Add
 * visualViewport.offsetLeft / offsetTop only while scale is above 1.
 */
function sheetViewport() {
    const vv = window.visualViewport;
    return {
        left: vv?.offsetLeft || 0,
        top: vv?.offsetTop || 0,
        height: vv?.height || window.innerHeight,
        scale: vv?.scale || 1,
    };
}

function pinSheetToAppColumn(sheet) {
    const frame = document.getElementById('main-content');
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    if (box.width < 40) return;
    const vv = sheetViewport();
    const zoomed = vv.scale > 1.01;
    sheet.style.left = `${Math.round(box.left + (zoomed ? vv.left : 0))}px`;
    sheet.style.top = zoomed ? `${Math.round(vv.top)}px` : '0px';
    sheet.style.right = 'auto';
    sheet.style.width = `${Math.round(box.width)}px`;
}

function placeSheetAboveNav(sheet) {
    if (!sheet || sheet.classList.contains('hidden')) return;
    pinSheetToAppColumn(sheet);
    const root = document.documentElement;
    const vv = sheetViewport();
    const zoomed = vv.scale > 1.01;
    if (root.classList.contains('nt-keyboard')) {
        const kb = parseFloat(getComputedStyle(root).getPropertyValue('--nt-kb-h')) || 0;
        if (!zoomed) {
            sheet.style.bottom = `${Math.round(kb)}px`;
            return;
        }
        const layoutBottomGap = Math.max(0, window.innerHeight - (vv.top + vv.height));
        sheet.style.bottom = `${Math.round(Math.max(layoutBottomGap, kb))}px`;
        return;
    }
    const nav = document.getElementById('bottom-nav');
    const style = nav ? getComputedStyle(nav) : null;
    const shown = !!(nav && style && style.display !== 'none' && style.visibility !== 'hidden' && !nav.classList.contains('hidden'));
    if (!shown) {
        sheet.style.bottom = '0px';
        return;
    }
    const rect = nav.getBoundingClientRect();
    if (!zoomed) {
        sheet.style.bottom = `${Math.max(0, Math.round(vv.height - rect.top))}px`;
        return;
    }
    const navTopLayout = rect.top + vv.top;
    sheet.style.bottom = `${Math.max(0, Math.round(window.innerHeight - navTopLayout))}px`;
}

function openReactionChooser(postId, anchorEl) {
    const row = document.querySelector(`.community-post-row[data-post-id="${String(postId).replace(/"/g, '')}"]`);
    const routeId = row?.getAttribute('data-route')
        || document.getElementById('community-route-select')?.value
        || '';
    const rect = anchorEl?.getBoundingClientRect?.();
    if (rect && (rect.width || rect.height)) {
        reactionPress = { x: rect.left + rect.width / 2, y: rect.top + 4 };
    }
    openReactionSheet(postId, routeId, anchorEl);
    const tray = document.getElementById('community-reaction-sheet');
    if (tray) tray.style.zIndex = '160';
}

function openReactionSheet(postId, routeId, anchorEl) {
    const post = findCachedPost(postId);
    const tombstone = isCommunityTombstone(post);
    if (tombstone) {
        closeReactionSheet();
        return;
    }
    const liveRow = liveCommunityRow(postId, anchorEl);
    reactionAnchor = liveRow || anchorEl || null;
    if (!reactionPress && reactionAnchor?.getBoundingClientRect) {
        const rect = reactionAnchor.getBoundingClientRect();
        if (rect.width || rect.height) reactionPress = { x: rect.left + rect.width / 2, y: rect.top + 8 };
    }
    reactionGuardUntil = Date.now() + 700;
    try { window.getSelection()?.removeAllRanges(); } catch { /* the tray must not sit inside a text selection */ }
    const sheet = ensureReactionTray();
    sheet.dataset.postId = postId;
    sheet.dataset.routeId = routeId;
    sheet.dataset.replyId = '';
    sheet.dataset.uid = post?.uid || '';
    sheet.dataset.email = post?.email || '';
    const { myEmoji } = summarizeReactions(postId);
    const row = sheet.querySelector('#community-reaction-sheet-emojis');
    if (row) {
        row.innerHTML = WA_REACTIONS.map((r) => `
            <button type="button" class="community-react-btn h-10 w-10 text-xl rounded-full ${myEmoji === r.id ? 'bg-white/15 ring-1 ring-white/40' : 'hover:bg-white/10'}" data-post-id="${escapeHTML(postId)}" data-route="${escapeHTML(routeId)}" data-emoji="${r.id}" aria-label="${myEmoji === r.id ? 'Remove reaction' : 'React ' + r.emoji}">${r.emoji}</button>
        `).join('');
    }
    sheet.querySelector('[data-community-speak]')?.remove();
    sheet.classList.remove('hidden');
    placeReactionTray();
    triggerHaptic();
}

const COMMUNITY_REACT_ALL = `<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14.2c1.1 1.3 2.4 2 4 2s2.9-.7 4-2"/><circle cx="9" cy="10" r="0.8" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="0.8" fill="currentColor" stroke="none"/></svg>`;

let communityReactFilter = 'all';

function allowedPublicPhoto(uid) {
    const profile = publicProfiles.get(uid);
    if (!profile || profile.missing || profile.showPhoto !== true) return '';
    const direct = sanitizeCommunityPhotoUrl(profile.photoURL || '');
    if (direct) return direct;
    const rows = cachedFeedPosts || [];
    for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (rows[i]?.uid === uid && rows[i].photoURL) {
            return sanitizeCommunityPhotoUrl(rows[i].photoURL) || '';
        }
    }
    return '';
}

function reactorPhoto(uid) {
    const acct = $account.get();
    const own = acct?.status === 'signed-in' && acct.uid === uid;
    if (own) {
        if (!showPhotoInAlerts()) return '';
        return sanitizeCommunityPhotoUrl(acct.photoURL || '') || '';
    }
    const admin = isAdminAuthed();
    const profile = publicProfiles.get(uid);
    if (admin) {
        const stored = sanitizeCommunityPhotoUrl(profile?.adminPhotoURL || '');
        if (stored) return stored;
        if (profile && !profile.missing && profile.photoURL) return profile.photoURL;
        const rows = cachedFeedPosts || [];
        for (let i = rows.length - 1; i >= 0; i -= 1) {
            if (rows[i]?.uid === uid && rows[i].photoURL) return rows[i].photoURL;
        }
        return '';
    }
    return allowedPublicPhoto(uid);
}

function reactorEmoji(uid) {
    const acct = $account.get();
    if (acct?.status === 'signed-in' && acct.uid === uid) return readAvatarEmoji();
    return sanitizeAvatarEmoji(publicProfiles.get(uid)?.avatarEmoji || '');
}

function accountCreatedMs() {
    const raw = window.firebaseAuth?.currentUser?.metadata?.creationTime;
    const ms = raw ? Date.parse(raw) : 0;
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

async function ensurePublicJoined(uid) {
    const id = String(uid || '').trim();
    if (!id) return 0;
    const have = Number(publicProfiles.get(id)?.createdAt) || 0;
    if (have > 0) return have;
    const acct = $account.get();
    const own = acct?.status === 'signed-in' && acct.uid === id;
    let ms = own ? accountCreatedMs() : 0;
    if (!ms && isAdminAuthed()) {
        try {
            const q = await authQuery();
            if (q) {
                const res = await fetch(`${DYNAMIC_BASE_URL}users/${encodeURIComponent(id)}.json${q}`);
                if (res.ok) {
                    const row = await res.json();
                    const stamps = [row?.accountCreatedAt, row?.createdAt]
                        .map((value) => Number(value))
                        .filter((value) => Number.isFinite(value) && value > 0);
                    if (stamps.length) ms = Math.min(...stamps);
                }
            }
        } catch { /* the public card still asks the worker */ }
    }
    if (!ms) {
        try {
            const base = communityWorkerBase();
            if (base) {
                const res = await fetch(`${base}/community/joined?uid=${encodeURIComponent(id)}`);
                if (res.ok) {
                    const data = await res.json();
                    const created = Number(data?.createdAt) || 0;
                    if (created > 0) ms = created;
                }
            }
        } catch { /* the name still shows */ }
    }
    if (ms > 0) {
        const prev = publicProfiles.get(id) || {};
        publicProfiles.set(id, { ...prev, createdAt: ms, missing: false, fetchedAt: prev.fetchedAt || Date.now() });
    }
    return ms;
}

function formatJoinedDate(ms) {
    const n = Number(ms);
    if (!n) return '';
    const date = new Date(n);
    if (Number.isNaN(date.getTime())) return '';
    try {
        return new Intl.DateTimeFormat('en-ZA', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Africa/Johannesburg',
        }).format(date);
    } catch {
        return '';
    }
}

function closePublicProfileCard() {
    const sheet = document.getElementById('community-profile-card');
    if (!sheet || sheet.classList.contains('hidden')) return;
    closeSmoothModal('community-profile-card');
}

function ensurePublicProfileCard() {
    let sheet = document.getElementById('community-profile-card');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'community-profile-card';
    sheet.className = 'nt-sheet-above-nav fixed inset-x-0 top-0 z-[85] hidden flex flex-col justify-end bg-black/50';
    sheet.innerHTML = `
        <div data-sheet-card class="mx-auto w-full max-w-md rounded-t-2xl border-t border-gray-200 bg-white px-5 pb-6 pt-3 shadow-2xl dark:border-gray-700 dark:bg-gray-800">
            <div class="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600" aria-hidden="true"></div>
            <div class="flex items-center gap-4">
                <div data-profile-avatar class="community-avatar"></div>
                <div class="min-w-0">
                    <p data-profile-name class="truncate text-base font-bold text-gray-900 dark:text-white"></p>
                    <p data-profile-joined class="mt-0.5 text-sm text-gray-500 dark:text-gray-400"></p>
                    <p data-profile-photo-setting class="mt-0.5 hidden text-sm text-gray-500 dark:text-gray-400"></p>
                </div>
            </div>
        </div>`;
    document.body.appendChild(sheet);
    sheet.addEventListener('click', (event) => {
        if (event.target === sheet) closePublicProfileCard();
    });
    return sheet;
}

function paintPublicProfileCard(uid) {
    const sheet = ensurePublicProfileCard();
    const acct = $account.get();
    const own = !!(acct?.status === 'signed-in' && acct.uid && acct.uid === uid);
    const profile = publicProfiles.get(uid);
    const name = own
        ? (String(acct.displayName || '').trim() || 'You')
        : reactorName(uid);
    const photo = reactorPhoto(uid);
    const emoji = reactorEmoji(uid);
    const color = nameColorFor(authorColorKey(uid, name));
    const created = own
        ? (accountCreatedMs() || Number(profile?.createdAt) || 0)
        : Number(profile?.createdAt) || 0;
    const joined = formatJoinedDate(created);
    const avatar = sheet.querySelector('[data-profile-avatar]');
    const nameEl = sheet.querySelector('[data-profile-name]');
    const joinedEl = sheet.querySelector('[data-profile-joined]');
    if (avatar) avatar.innerHTML = renderAvatarHtml(photo, name, color, emoji, true);
    if (nameEl) nameEl.textContent = name;
    if (joinedEl) {
        joinedEl.textContent = joined ? `Joined ${joined}` : '';
        joinedEl.classList.toggle('hidden', !joined);
    }
    let settingEl = sheet.querySelector('[data-profile-photo-setting]');
    if (!settingEl && joinedEl?.parentElement) {
        settingEl = document.createElement('p');
        settingEl.setAttribute('data-profile-photo-setting', '');
        settingEl.className = 'mt-0.5 hidden text-sm text-gray-500 dark:text-gray-400';
        joinedEl.parentElement.appendChild(settingEl);
    }
    if (settingEl) {
        const choice = !own && isAdminAuthed()
            ? (profile?.showPhoto === true ? 'On' : (profile?.showPhoto === false ? 'Off' : ''))
            : '';
        settingEl.textContent = choice ? `Profile photo: ${choice}` : '';
        settingEl.classList.toggle('hidden', !choice);
    }
}

export function openCommunityProfileFromAdmin(uid) {
    openPublicProfileCard(uid);
    const sheet = document.getElementById('community-profile-card');
    if (!sheet) return;
    sheet.style.zIndex = '230';
    sheet.style.bottom = '0';
}

function openPublicProfileCard(uid) {
    const id = String(uid || '').trim();
    if (!id) return;
    closeReactionSheet();
    const who = document.getElementById('community-reactions-modal');
    if (who && !who.classList.contains('hidden')) closeSmoothModal('community-reactions-modal');
    const sheet = ensurePublicProfileCard();
    paintPublicProfileCard(id);
    if (sheet.classList.contains('hidden')) openSmoothModal('community-profile-card');
    placeSheetAboveNav(sheet);
    requestAnimationFrame(() => placeSheetAboveNav(sheet));
    loadPublicProfiles([id]).catch(() => false).then(() => ensurePublicJoined(id)).then(() => {
        if (!sheet.isConnected || sheet.classList.contains('hidden')) return;
        paintPublicProfileCard(id);
    }).catch(() => {});
}

/** Drop community sheets that would paint over the side menu. */
export function closeCommunityOverlaysForHub() {
    closeReactionSheet();
    closePublicProfileCard();
    const who = document.getElementById('community-reactions-modal');
    if (who && !who.classList.contains('hidden')) closeSmoothModal('community-reactions-modal');
}

/** The signed-in rider's photo and emoji, without another profile read. */
export function paintOwnCommunityIdentity() {
    const acct = $account.get();
    const uid = acct?.status === 'signed-in' ? acct.uid : '';
    if (!uid) return;
    const prev = publicProfiles.get(uid) || {};
    publicProfiles.set(uid, {
        ...prev,
        displayName: acct.displayName || prev.displayName || '',
        showPhoto: showPhotoInAlerts(),
        photoURL: showPhotoInAlerts() ? (acct.photoURL || prev.photoURL || '') : '',
        avatarEmoji: readAvatarEmoji(),
        createdAt: Number(prev.createdAt) || accountCreatedMs() || 0,
        missing: false,
        fetchedAt: Date.now(),
    });
    const routeId = document.getElementById('community-route-select')?.value || '';
    if (routeId && typeof applyFeedFilter === 'function') {
        try { applyFeedFilter(routeId); } catch { /* the next room paint still uses the cache */ }
    }
    const who = document.getElementById('community-reactions-modal');
    if (who && !who.classList.contains('hidden')) {
        void paintCommunityReactionsModal(who.dataset.postId || '');
    }
    const card = document.getElementById('community-profile-card');
    if (card && !card.classList.contains('hidden')) paintPublicProfileCard(uid);
}

function ensureCommunityReactionsModal() {
    let sheet = document.getElementById('community-reactions-modal');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'community-reactions-modal';
    sheet.className = 'nt-sheet-above-nav fixed inset-x-0 top-0 z-[85] hidden flex flex-col justify-end bg-black/50';
    sheet.innerHTML = `
        <div data-sheet-card class="mx-auto flex max-h-[78vh] w-full flex-col rounded-t-2xl border-t border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800">
            <div class="flex justify-center pt-2" aria-hidden="true"><span class="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span></div>
            <p class="px-4 pb-2 pt-3 text-base font-black text-gray-900 dark:text-white" data-community-react-title>Reactions</p>
            <div class="flex gap-2 overflow-x-auto px-4 pb-2" data-community-react-chips></div>
            <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-community-react-list></div>
        </div>`;
    document.body.appendChild(sheet);
    sheet.addEventListener('click', (e) => {
        if (e.target === sheet) {
            closeReactionSheet();
            closeSmoothModal('community-reactions-modal');
            return;
        }
        const choose = e.target.closest?.('[data-community-react-choose]');
        if (choose && sheet.contains(choose)) {
            e.preventDefault();
            e.stopPropagation();
            openReactionChooser(sheet.dataset.postId || '', choose);
            return;
        }
        const chip = e.target.closest?.('[data-community-react-filter]');
        if (!chip || !sheet.contains(chip)) return;
        e.preventDefault();
        const next = chip.getAttribute('data-community-react-filter') || 'all';
        communityReactFilter = communityReactFilter === next ? 'all' : next;
        void paintCommunityReactionsModal(sheet.dataset.postId || '');
    });
    return sheet;
}

function openCommunityReactionsModal(postId) {
    if (!postId) return;
    closeReactionSheet();
    communityReactFilter = 'all';
    const sheet = ensureCommunityReactionsModal();
    sheet.dataset.postId = String(postId);
    const wasHidden = sheet.classList.contains('hidden');
    void paintCommunityReactionsModal(postId);
    if (wasHidden) openSmoothModal('community-reactions-modal');
    placeSheetAboveNav(sheet);
    requestAnimationFrame(() => placeSheetAboveNav(sheet));
    triggerHaptic();
}

function reactorName(uid) {
    const acct = $account.get();
    const own = acct?.status === 'signed-in' && acct.uid && acct.uid === uid
        ? String(acct.displayName || '').trim()
        : '';
    if (own) return own;
    loadBestPublicNames();
    const profile = publicProfiles.get(uid);
    const fromProfile = String(profile?.displayName || '').trim();
    if (fromProfile) return fromProfile;
    const remembered = bestPublicNames.get(uid)?.name;
    if (remembered) return remembered;
    const post = (cachedFeedPosts || []).find((row) => row?.uid === uid && String(row.displayName || '').trim());
    return String(post?.displayName || '').trim() || 'Passenger';
}

function drawCommunityReactionsModal(sheet, people) {
    const counts = {};
    people.forEach((row) => { counts[row.emojiId] = (counts[row.emojiId] || 0) + 1; });
    const total = people.length;
    const title = sheet.querySelector('[data-community-react-title]');
    if (title) title.textContent = total === 1 ? '1 reaction' : `${total} reactions`;
    const chips = sheet.querySelector('[data-community-react-chips]');
    const chipClass = (on) => `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${
        on
            ? 'border-gray-300 bg-gray-200 text-gray-900 dark:border-gray-500 dark:bg-gray-600 dark:text-white'
            : 'border-gray-200 bg-gray-100 text-gray-900 dark:border-gray-600 dark:bg-gray-900/80 dark:text-white'
    }`;
    if (chips) {
        const faces = WA_REACTIONS
            .filter((r) => counts[r.id])
            .sort((a, b) => counts[b.id] - counts[a.id] || WA_REACTIONS.indexOf(a) - WA_REACTIONS.indexOf(b));
        chips.innerHTML = [
            `<button type="button" data-community-react-choose="1" class="${chipClass(false)}" aria-label="Choose a reaction">${COMMUNITY_REACT_ALL}</button>`,
            ...faces.map((r) => {
                const on = communityReactFilter === r.id;
                return `<button type="button" data-community-react-filter="${r.id}" class="${chipClass(on)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${escapeHTML(r.emoji)} ${counts[r.id]}"><span aria-hidden="true">${r.emoji}</span><span class="tabular-nums">${counts[r.id]}</span></button>`;
            }),
        ].join('');
    }
    const shown = communityReactFilter === 'all'
        ? people
        : people.filter((row) => row.emojiId === communityReactFilter);
    const list = sheet.querySelector('[data-community-react-list]');
    if (!list) return;
    list.innerHTML = shown.map((row) => {
        const name = reactorName(row.uid);
        const emoji = WA_REACTIONS.find((r) => r.id === row.emojiId)?.emoji || '';
        const color = nameColorFor(authorColorKey(row.uid, name));
        return `<div class="flex items-center gap-3 px-2 py-2" data-community-react-person="${escapeHTML(row.uid)}">
            ${renderAvatarHtml(reactorPhoto(row.uid), name, color, reactorEmoji(row.uid))}
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 dark:text-white">${escapeHTML(name)}</span>
            <span class="text-xl leading-none" aria-hidden="true">${emoji}</span>
        </div>`;
    }).join('');
}

async function paintCommunityReactionsModal(postId) {
    const sheet = document.getElementById('community-reactions-modal');
    if (!sheet || sheet.dataset.postId !== String(postId)) return;
    const byUid = cachedReactionsByPost[postId] || {};
    const people = Object.entries(byUid)
        .map(([uid, entry]) => ({
            uid,
            emojiId: entry?.emoji || '',
            at: Number(entry?.at) || 0,
        }))
        .filter((row) => WA_REACTIONS.some((r) => r.id === row.emojiId))
        .sort((a, b) => b.at - a.at);
    drawCommunityReactionsModal(sheet, people);
    try { await loadPublicProfiles(people.map((row) => row.uid)); } catch { /* a name on a message still shows */ }
    if (sheet.dataset.postId !== String(postId)) return;
    drawCommunityReactionsModal(sheet, people);
}

let selectedCommunity = null;
let reactionAnchor = null;
let reactionGuardUntil = 0;
let reactionPress = null;
let pendingCommunityFocus = null;
let communityFlashPostId = '';
let communityFocusHold = 0;

export function queueCommunityFocus(routeId, postId = '', opts = {}) {
    pendingCommunityFocus = {
        routeId: String(routeId || ''),
        postId: String(postId || ''),
        fetched: false,
        announce: opts.announce === true,
        announced: false,
    };
}

function announceCommunityFocus(focus, found) {
    if (!focus?.announce || focus.announced) return;
    focus.announced = true;
    showToast(
        found ? 'Opened a community message' : 'This message is no longer available',
        found ? 'success' : 'info',
        found ? 2500 : 4000
    );
}

async function fetchOneCommunityPost(routeId, postId) {
    try {
        const q = await authQuery();
        const res = await fetch(`${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}.json${q}`);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || typeof data !== 'object') return null;
        return { ...data, postId: data.postId || postId };
    } catch {
        return null;
    }
}

function communityPostGone(post) {
    return !post || post.deleted || post.hidden || post.removed;
}

async function revealCommunityFocus(routeId) {
    const focus = pendingCommunityFocus;
    if (!focus || focus.routeId !== routeId || !focus.postId) return;
    const cached = findCachedPost(focus.postId);
    if (communityPostGone(cached) && cached) {
        pendingCommunityFocus = null;
        announceCommunityFocus(focus, false);
        return;
    }
    if (!cached && !focus.fetched) {
        focus.fetched = true;
        const one = await fetchOneCommunityPost(routeId, focus.postId);
        if (!communityPostGone(one) && pendingCommunityFocus === focus) {
            cachedFeedPosts = [...cachedFeedPosts.filter((row) => row.postId !== one.postId), one]
                .sort(compareCommunityPosts);
            applyFeedFilter(routeId);
            return;
        }
        if (communityPostGone(one)) {
            pendingCommunityFocus = null;
            announceCommunityFocus(focus, false);
            return;
        }
    }
    pendingCommunityFocus = null;
    const row = [...document.querySelectorAll('.community-post-row')].find((el) => el.getAttribute('data-post-id') === focus.postId);
    if (!row) {
        announceCommunityFocus(focus, false);
        return;
    }
    revealCommunityRow(row);
    announceCommunityFocus(focus, true);
}

/** Scroll the room only. scrollIntoView also moves #app-scroll and leaves a blank under the tab. */
function revealCommunityRow(row, opts = {}) {
    const scroller = row.closest('.community-feed-scroll');
    if (scroller) {
        const box = scroller.getBoundingClientRect();
        const rowRect = row.getBoundingClientRect();
        const below = rowRect.bottom - (box.bottom - 16);
        const above = (box.top + 16) - rowRect.top;
        if (below > 0) scroller.scrollTop += below;
        else if (above > 0) scroller.scrollTop -= above;
    }
    const root = document.scrollingElement || document.documentElement;
    if (root) root.scrollTop = 0;
    const app = document.getElementById('app-scroll');
    if (app) app.scrollTop = 0;
    try { window.scrollTo(0, 0); } catch { /* ignore */ }
    const bubble = row.querySelector('.community-bubble');
    if (!opts.keepHold) {
        communityFlashPostId = row.getAttribute('data-post-id') || '';
        communityFocusHold = Date.now() + 2500;
    }
    bubble?.classList.remove('nt-community-force-flash');
    // Restart the ring if the same link is opened twice.
    if (bubble) void bubble.offsetWidth;
    bubble?.classList.add('nt-community-force-flash');
}

function communityRowScrollTarget(scroller, row, align) {
    const box = scroller.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (!box.height || !rowRect.height) return scroller.scrollTop;
    const delta = align === 'center'
        ? (rowRect.top + rowRect.height / 2) - (box.top + box.height / 2)
        : rowRect.bottom - (box.bottom - 16);
    return scroller.scrollTop + delta;
}

/** A fixed short ease, so a long jump still shows the travel without crawling. */
function easeCommunityScroll(scroller, targetTop, ms, onDone) {
    if (!scroller) return;
    const from = scroller.scrollTop;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const to = Math.max(0, Math.min(max, targetTop));
    const generation = ++communityScrollGeneration;
    communityScrollGuardUntil = Date.now() + ms + 120;
    if (Math.abs(to - from) < 2) {
        scroller.scrollTop = to;
        if (onDone) onDone();
        return;
    }
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const step = (now) => {
        if (generation !== communityScrollGeneration) return;
        const t = Math.min(1, (now - start) / ms);
        const eased = 1 - ((1 - t) ** 3);
        scroller.scrollTop = from + (to - from) * eased;
        if (t < 1) requestAnimationFrame(step);
        else if (onDone) onDone();
    };
    requestAnimationFrame(step);
}

function flashCommunityBubble(row) {
    const bubble = row?.querySelector('.community-bubble');
    bubble?.classList.remove('nt-quote-flash');
    if (bubble) void bubble.offsetWidth;
    bubble?.classList.add('nt-quote-flash');
}

function jumpCommunitySend(listEl) {
    const id = communitySendHoldId;
    if (!id || !listEl) return false;
    const row = listEl.querySelector(`[data-post-id="${String(id).replace(/"/g, '')}"]`);
    if (!row) return false;
    const scroller = row.closest('.community-feed-scroll');
    communityFeedPinned = true;
    communityScrollGeneration += 1;
    communityScrollGuardUntil = Date.now() + 8000;
    if (!scroller) return true;
    scroller.scrollTop = communityRowScrollTarget(scroller, row, 'end');
    if (id) communityFollowedTailId = String(id);
    if (communityOpenAnchor) {
        communityOpenAnchor.scrollTop = scroller.scrollTop;
        communityOpenAnchor.taken = true;
        communityOpenAnchor.placed = true;
    }
    return true;
}

function easePaintedOwnPost(listEl) {
    if (jumpCommunitySend(listEl)) return true;
    const id = communityEasePostId;
    if (!id || !listEl) return false;
    const row = listEl.querySelector(`[data-post-id="${String(id).replace(/"/g, '')}"]`);
    if (!row) return false;
    const scroller = row.closest('.community-feed-scroll');
    communityEasePostId = '';
    communityFeedPinned = true;
    if (!scroller) return true;
    easeCommunityScroll(scroller, communityRowScrollTarget(scroller, row, 'end'), 400);
    return true;
}

function jumpToQuotedCommunityPost(postId) {
    const id = String(postId || '').trim();
    const rows = [...document.querySelectorAll('#community-feed-list .community-post-row')];
    const row = id ? rows.find((el) => el.getAttribute('data-post-id') === id) : null;
    if (!row) {
        showToast('That message is not in this chat.', 'info');
        return;
    }
    const scroller = row.closest('.community-feed-scroll');
    communityFeedPinned = false;
    communityFlashPostId = id;
    communityFocusHold = Date.now() + 2200;
    const flash = () => flashCommunityBubble(row);
    if (scroller) easeCommunityScroll(scroller, communityRowScrollTarget(scroller, row, 'center'), 450, flash);
    else flash();
}

function shareOrigin() {
    if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) return location.origin;
    return 'https://nexttrain.co.za';
}

function communityShareUrl(routeId, postId) {
    return `${shareOrigin()}/og/c/${encodeURIComponent(routeId)}/${encodeURIComponent(postId)}`;
}

async function copyPlainText(text) {
    const value = String(text || '').trim().slice(0, 4000);
    if (!value) return false;
    try {
        if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
        await Promise.race([
            navigator.clipboard.writeText(value),
            new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 1500); }),
        ]);
        showCopyToast();
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = value;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.left = '-9999px';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            area.remove();
            if (ok) {
                showCopyToast();
                return true;
            }
        } catch { /* leave the selection bar up */ }
        showToast('Could not copy.', 'error');
        return false;
    }
}

function setCommunitySelecting(on) {
    document.querySelector('#view-community .community-chrome')?.classList.toggle('is-selecting', !!on);
    const home = document.getElementById('community-chrome-home');
    if (on) home?.setAttribute('aria-hidden', 'true');
    else home?.removeAttribute('aria-hidden');
}

function clearCommunitySelection() {
    selectedCommunity = null;
    document.querySelectorAll('.community-post-row.is-selected').forEach((el) => {
        if (el.closest('#mq-thread, #moderation-queue-panel')) return;
        el.classList.remove('is-selected');
    });
    document.getElementById('community-chrome-home')?.classList.remove('hidden');
    const bar = document.getElementById('community-select-bar');
    bar?.classList.add('hidden');
    bar?.classList.remove('flex');
    setCommunitySelecting(false);
    document.getElementById('community-select-menu')?.classList.add('hidden');
    document.getElementById('community-select-speak')?.classList.add('hidden');
    document.getElementById('community-select-report')?.classList.add('hidden');
    document.getElementById('community-select-hide-me')?.classList.add('hidden');
    document.getElementById('community-select-delete')?.classList.add('hidden');
    document.getElementById('community-select-menu-btn')?.classList.add('hidden');
    syncCommunityCopyButton(null);
    closeReactionSheet();
}

if (typeof window !== 'undefined') {
    window.__ntClearCommunitySelection = () => clearCommunitySelection();
    window.__ntCommunitySelectionOpen = () => {
        const bar = document.getElementById('community-select-bar');
        return !!(bar && !bar.classList.contains('hidden'));
    };
}

function communityDefaultRouteId(roomRouteId) {
    const region = $userRegion.get() || 'GP';
    const pinned = String(safeStorage.getItem(`defaultRoute_${region}`) || safeStorage.getItem('defaultRoute') || '').trim();
    const room = String(roomRouteId || $currentRouteId.get() || '').trim();
    if (pinned && ROUTES[pinned]) return pinned;
    if (room && ROUTES[room]) return room;
    return '';
}

function communitySenderContext(roomRouteId) {
    const defaultRouteId = communityDefaultRouteId(roomRouteId);
    return {
        ...(defaultRouteId ? { defaultRouteId } : {}),
    };
}

function cleanAppVersion(raw) {
    const version = String(raw || '').split(' - ')[0].split(' · ')[0].trim();
    return /^V\d+_/i.test(version) ? version : '';
}

const accountVersionByUid = new Map();
const accountVersionPending = new Set();
const roomVersionByUid = new Map();
let accountVersionRetries = 0;

function rememberVersionRow(row) {
    const uid = String(row?.uid || '').trim();
    const version = cleanAppVersion(row?.appVersion);
    if (!uid || !version) return;
    const at = Number(row?.timestamp) || 0;
    const prev = roomVersionByUid.get(uid);
    if (!prev || at >= prev.at) roomVersionByUid.set(uid, { version, at });
}

/** Newest build already on a loaded message or reply. No extra read. */
function rememberRoomVersions(posts) {
    roomVersionByUid.clear();
    (posts || []).forEach((post) => {
        rememberVersionRow(post);
        const replies = post?.replies && typeof post.replies === 'object' ? Object.values(post.replies) : [];
        replies.forEach(rememberVersionRow);
    });
}

function versionForPost(post) {
    const uid = String(post?.uid || '');
    return cleanAppVersion(post?.appVersion)
        || roomVersionByUid.get(uid)?.version
        || accountVersionByUid.get(uid)
        || '';
}

function versionFromJson(raw) {
    return cleanAppVersion(typeof raw === 'string' ? raw : '');
}

/** Leaf read. null means the sign-in was not ready, so try again. */
async function fetchAccountVersion(uid, q) {
    const userRes = await fetch(`${DYNAMIC_BASE_URL}users/${encodeURIComponent(uid)}/appVersion.json${q}`);
    if (userRes.status === 401 || userRes.status === 403) return null;
    let version = '';
    if (userRes.ok) version = versionFromJson(await userRes.json());
    if (version) return version;
    const dirRes = await fetch(`${DYNAMIC_BASE_URL}account_directory/${encodeURIComponent(uid)}/appVersion.json${q}`);
    if (dirRes.status === 401 || dirRes.status === 403) return null;
    if (!dirRes.ok) return '';
    return versionFromJson(await dirRes.json());
}

function retryAccountVersions(routeId) {
    if (accountVersionRetries >= 5) return;
    accountVersionRetries += 1;
    setTimeout(() => {
        const openId = document.getElementById('community-route-select')?.value || '';
        if (openId === routeId) queueAccountVersions(routeId, cachedFeedPosts);
    }, 800);
}

/** One lookup per person when the post itself has no build. Operators only. */
function queueAccountVersions(routeId, posts) {
    if (!isAdminAuthed() || !routeId) return;
    const need = [];
    const consider = (row) => {
        const uid = String(row?.uid || '');
        if (!uid || cleanAppVersion(row?.appVersion) || roomVersionByUid.get(uid)?.version) return;
        if (accountVersionByUid.has(uid) || accountVersionPending.has(uid)) return;
        need.push(uid);
    };
    (posts || []).forEach((post) => {
        consider(post);
        const replies = post?.replies && typeof post.replies === 'object' ? Object.values(post.replies) : [];
        replies.forEach(consider);
    });
    const unique = [...new Set(need)];
    if (!unique.length) return;
    unique.forEach((uid) => accountVersionPending.add(uid));
    void (async () => {
        const q = await authQuery();
        if (!q) {
            unique.forEach((uid) => accountVersionPending.delete(uid));
            retryAccountVersions(routeId);
            return;
        }
        let retry = false;
        let found = false;
        await Promise.all(unique.map(async (uid) => {
            try {
                const version = await fetchAccountVersion(uid, q);
                if (version == null) {
                    retry = true;
                    return;
                }
                accountVersionByUid.set(uid, version);
                if (version) found = true;
            } catch {
                accountVersionByUid.set(uid, '');
            } finally {
                accountVersionPending.delete(uid);
            }
        }));
        if (retry) retryAccountVersions(routeId);
        else accountVersionRetries = 0;
        const openId = document.getElementById('community-route-select')?.value || '';
        if (found && openId === routeId) applyFeedFilter(routeId);
    })();
}

const messageVersionPending = new Set();
const messageVersionDone = new Set();

/**
 * The copy on this phone can lack the build the message stored.
 * One public read of that field, once per message, operators only.
 * It does not download the message body.
 */
function queueMessageVersions(routeId, posts) {
    if (!isAdminAuthed() || !routeId) return;
    const need = [];
    (posts || []).forEach((post) => {
        const postId = String(post?.postId || '');
        if (!postId || cleanAppVersion(post?.appVersion)) return;
        if (messageVersionPending.has(postId) || messageVersionDone.has(postId)) return;
        need.push(postId);
    });
    if (!need.length) return;
    need.forEach((postId) => messageVersionPending.add(postId));
    void (async () => {
        let found = false;
        await Promise.all(need.map(async (postId) => {
            try {
                const res = await fetch(
                    `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}/appVersion.json`
                );
                if (!res.ok) {
                    messageVersionDone.add(postId);
                    return;
                }
                const version = versionFromJson(await res.json());
                messageVersionDone.add(postId);
                if (!version) return;
                cachedFeedPosts.forEach((post) => {
                    if (String(post?.postId) !== postId || cleanAppVersion(post?.appVersion)) return;
                    post.appVersion = version;
                    found = true;
                });
            } catch {
                messageVersionDone.add(postId);
            } finally {
                messageVersionPending.delete(postId);
            }
        }));
        const openId = document.getElementById('community-route-select')?.value || '';
        if (found && openId === routeId) applyFeedFilter(routeId);
    })();
}

/** Operators only. Commuters keep the name, with no route, station, or handset. */
function communityVersionChip(post, routeId) {
    if (!isAdminAuthed()) return '';
    const version = versionForPost(post);
    if (!version) return '';
    const routeKey = String(post?.defaultRouteId || routeId || '').trim();
    const routeName = ROUTES[routeKey]?.name || '';
    const routeLabel = routeName ? formatRouteLabelPlain(routeName) : '';
    const storedStation = String(post?.station || '').replace(/\s+STATION\s*$/i, '').trim();
    const station = storedStation ? commuterStationName(storedStation) : '';
    const auto = post?.stationAutoLocated === true || post?.stationAutoLocated === '1' || post?.stationAutoLocated === 1;
    const diag = formatFeedbackDiagLine(post?.diagnostics);
    return `<button type="button" class="fb-version-chip relative z-[2] cursor-pointer font-mono font-medium opacity-80 ml-2 shrink-0 underline decoration-dotted underline-offset-2 hover:opacity-100 focus:outline-none" data-admin-changelog="${escapeHTML(version)}" data-cl-route="${escapeHTML(routeLabel)}" data-cl-station="${escapeHTML(station)}" data-cl-auto="${auto ? '1' : '0'}" data-cl-diag="${escapeHTML(diag)}">${escapeHTML(version)}</button>`;
}

function selectCommunityPost(postId, routeId) {
    const post = findCachedPost(postId);
    if (!post) return;
    selectedCommunity = { post, routeId };
    document.querySelectorAll('.community-post-row').forEach((el) => {
        if (el.closest('#mq-thread, #moderation-queue-panel')) return;
        el.classList.toggle('is-selected', el.getAttribute('data-post-id') === String(postId));
    });
    document.getElementById('community-chrome-home')?.classList.remove('hidden');
    const bar = document.getElementById('community-select-bar');
    bar?.classList.remove('hidden');
    bar?.classList.add('flex');
    setCommunitySelecting(true);
    document.getElementById('community-select-menu')?.classList.add('hidden');
    syncCommunitySelectActions(post);
}

function closeReactionSheet() {
    const tray = document.getElementById('community-reaction-sheet');
    tray?.classList.add('hidden');
    if (tray) tray.style.zIndex = '';
}

function communityActionTarget() {
    const selected = selectedCommunity?.post?.postId ? selectedCommunity : null;
    if (selected) {
        return {
            postId: selected.post.postId,
            routeId: selected.routeId || '',
            post: selected.post,
            uid: selected.post.uid || '',
            email: selected.post.email || '',
        };
    }
    const sheet = document.getElementById('community-reaction-sheet');
    const postId = sheet?.dataset.postId || '';
    const post = findCachedPost(postId);
    return {
        postId,
        routeId: sheet?.dataset.routeId || '',
        post,
        uid: post?.uid || sheet?.dataset.uid || '',
        email: post?.email || sheet?.dataset.email || '',
    };
}

const publicProfiles = new Map();
let feedAuthorMeta = new Map();
let communityFeedPinned = true;
/** Last post id we already followed to the bottom. Image growth must not count. */
let communityFollowedTailId = '';
/** Gap above the bottom at the last scroll, before a later resize. */
let communityTailGap = 0;
let communityEasePostId = '';
let communitySendHoldId = '';
let communityScrollGuardUntil = 0;
let communityOlderFlight = '';
const communityOlderDone = new Set();
let communityFetchToastTimer = 0;
let communityScrollGeneration = 0;
let communityLastScrollTop = -1;
/** The message under the reader's eye after they leave the tail. */
let communityHoldPost = null;
let communityOpenAnchor = null;
let communityPreloadRoute = '';
let communityPreloadReady = '';
let communityPreloadFlight = null;
let communityRenderJob = null;
let communityUnreadBanner = null;
let unreadDividerTimer = 0;
let communityRoomSynced = '';
let communitySeenArmed = '';
const UNREAD_DIVIDER_MS = 45000;
const ROOM_CACHE_PREFIX = 'ntCommunityRoomV1:';

function beginCommunityOpenAnchor(routeId) {
    const remote = accountSeenCache.map ? accountSeenCache.map[routeId] : null;
    let cursor = communityUnreadCursor(safeStorage.getItem(unreadSeenKey(routeId)), remote);
    // First arrival on a room this account has never opened. The backlog is
    // not an unread inbox. Land on the latest messages and clear that badge.
    if (!cursor.established && communityFeedIsOpen()) {
        const seenAt = Date.now();
        void markCommunityRouteSeen(routeId, { seenAt, force: true });
        cursor = { lastSeen: seenAt, established: true };
    }
    communityOpenAnchor = {
        routeId,
        seen: cursor.established ? cursor.lastSeen : 0,
        placed: false,
        taken: false,
        mode: 'latest',
        scrollTop: 0,
    };
    communityFollowedTailId = '';
    communityTailGap = 0;
    communityUnreadBanner = null;
    communityRoomSynced = '';
    communitySeenArmed = '';
}

function slimCachedPost(post) {
    if (!post || post.shadowOnly || post.pendingSend || !post.postId) return null;
    return {
        postId: post.postId,
        routeId: post.routeId,
        body: post.body,
        timestamp: Number(post.timestamp) || 0,
        uid: post.uid,
        displayName: post.displayName,
        photoURL: post.photoURL || null,
        email: post.email || null,
        attachments: post.attachments || null,
        linkUrl: post.linkUrl || null,
        linkPreview: post.linkPreview || null,
        replyTo: post.replyTo || null,
        deleted: post.deleted || null,
        deletedBy: post.deletedBy || null,
        hidden: post.hidden || null,
        category: post.category || null,
        appVersion: post.appVersion || null,
        marks: post.marks || null,
    };
}

function readRoomCacheRecord(routeId) {
    if (!routeId) return null;
    try {
        const data = JSON.parse(safeStorage.getItem(ROOM_CACHE_PREFIX + routeId) || 'null');
        return data && typeof data === 'object' ? data : null;
    } catch {
        return null;
    }
}

function readRoomCache(routeId) {
    const posts = readRoomCacheRecord(routeId)?.posts;
    return Array.isArray(posts) ? posts.filter((post) => post && post.postId) : [];
}

function roomCacheConfirmedEmpty(routeId) {
    const data = readRoomCacheRecord(routeId);
    if (!data || readRoomCache(routeId).length) return false;
    if (data.confirmedEmpty === false) return false;
    return data.confirmedEmpty === true || Array.isArray(data.posts);
}

function communityIsOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function communityEmptyCopy({ offline, confirmedEmpty, loaded }) {
    if (offline) {
        if (confirmedEmpty) {
            return {
                title: "You're offline",
                body: "This line had no messages last time you were online. Check again when you're back online.",
            };
        }
        return {
            title: "You're offline",
            body: "This phone doesn't have this line's messages yet. They'll show when you're back online.",
        };
    }
    if (!loaded) {
        return {
            title: "Couldn't load this line",
            body: "The messages didn't come through. Try again in a moment.",
        };
    }
    return {
        title: 'No posts on this line yet',
        body: 'Be the first to share a heads-up, or ask a question.',
    };
}

function communityEmptyHtml(routeId) {
    const copy = communityEmptyCopy({
        offline: communityIsOffline(),
        confirmedEmpty: roomCacheConfirmedEmpty(routeId),
        loaded: communityRoomSynced === routeId,
    });
    return `<p class="text-sm font-bold text-gray-800 dark:text-gray-200 mb-1">${copy.title}</p>
                   <p class="text-[12px] text-gray-500 dark:text-gray-400 leading-relaxed">${copy.body}</p>`;
}

let lastRoomCacheSig = '';

function writeRoomCache(routeId, posts) {
    if (!routeId) return;
    const slim = (posts || []).map(slimCachedPost).filter(Boolean).slice(-COMMUNITY_BUCKET_DEPTH);
    if (!slim.length && communityIsOffline()) return;
    const confirmedEmpty = slim.length === 0 && !communityIsOffline() && communityRoomSynced === routeId;
    const sig = `${routeId}:${confirmedEmpty ? 'empty' : ''}:${slim.map((post) => `${post.postId}|${post.timestamp}|${post.deleted ? 1 : 0}|${String(post.body || '').length}`).join(';')}`;
    if (sig === lastRoomCacheSig) return;
    lastRoomCacheSig = sig;
    try {
        safeStorage.setItem(ROOM_CACHE_PREFIX + routeId, JSON.stringify({ posts: slim, confirmedEmpty }));
    } catch {
        /* this visit still has the messages in memory */
    }
}

function myCommunityUid() {
    const acct = $account.get() || {};
    if (acct.status === 'signed-in' && acct.uid) return acct.uid;
    // A restoring session is guest or loading before the account returns.
    // The saved id keeps this person's messages green instead of flashing grey.
    if (acct.status === 'guest' && communityAuthSettled && !safeStorage.getItem('authUid')) return '';
    return safeStorage.getItem('authUid') || '';
}

function postCarriesUnread(post, myUid, seen) {
    if (communityMessageCountsAsUnread(post, myUid, seen)) return true;
    const replies = post?.replies && typeof post.replies === 'object' ? Object.values(post.replies) : [];
    return replies.some((reply) => communityMessageCountsAsUnread(reply, myUid, seen));
}

function unreadBannerFor(routeId, posts) {
    if (communityUnreadBanner?.routeId === routeId && communityUnreadBanner.cleared) return null;
    const seen = communityOpenAnchor?.routeId === routeId ? communityOpenAnchor.seen : 0;
    if (!(seen > 0)) return null;
    if (!communityUnreadBanner || communityUnreadBanner.routeId !== routeId) {
        communityUnreadBanner = { routeId, seen, cleared: false };
    }
    const count = countCommunityUnreadPosts(posts, myCommunityUid(), seen);
    if (!count) {
        if (communityRoomSynced === routeId) communityUnreadBanner.cleared = true;
        return null;
    }
    return { seen, count };
}

function armUnreadDividerClear(routeId) {
    if (!routeId || unreadDividerTimer) return;
    unreadDividerTimer = setTimeout(() => {
        unreadDividerTimer = 0;
        if (paintedCommunityRouteId !== routeId) return;
        settleCommunityRoomSeen(routeId);
        applyFeedFilter(routeId);
    }, UNREAD_DIVIDER_MS);
}

function settleCommunityRoomSeen(routeId) {
    clearTimeout(unreadDividerTimer);
    unreadDividerTimer = 0;
    if (communityUnreadBanner?.routeId === routeId) communityUnreadBanner.cleared = true;
    if (communityOpenAnchor?.routeId === routeId && communityOpenAnchor.placed) {
        communityOpenAnchor.mode = 'latest';
        communityOpenAnchor.taken = true;
    }
    if (routeId) markCommunityRouteSeen(routeId);
}

function captureFeedViewport(scroller) {
    if (!scroller) return null;
    const top = scroller.getBoundingClientRect().top;
    const nodes = scroller.querySelectorAll('[data-community-unread-divider], .community-post-row');
    for (const node of nodes) {
        const box = node.getBoundingClientRect();
        if (box.bottom <= top + 4) continue;
        if (node.hasAttribute('data-community-unread-divider')) {
            let next = node.nextElementSibling;
            while (next && !next.classList.contains('community-post-row')) next = next.nextElementSibling;
            if (!next) continue;
            return {
                id: next.getAttribute('data-post-id') || '',
                divider: false,
                offset: next.getBoundingClientRect().top - top,
            };
        }
        const id = node.getAttribute('data-post-id') || '';
        return { id, divider: false, offset: box.top - top };
    }
    return null;
}

function restoreFeedViewport(scroller, viewport) {
    if (!scroller || !viewport) return;
    const node = viewport.divider
        ? scroller.querySelector('[data-community-unread-divider]')
        : (viewport.id ? scroller.querySelector(`[data-post-id="${String(viewport.id).replace(/"/g, '')}"]`) : null);
    if (!node) return;
    const top = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTop = Math.max(0, top - viewport.offset);
}
let profileRepaintRoute = '';
const BEST_POINTS_KEY = 'nt-public-points-v1';
const bestPublicPoints = new Map();
const hintedPointUids = new Set();

function loadBestPublicPoints() {
    if (bestPublicPoints.size) return;
    try {
        const data = JSON.parse(safeStorage.getItem(BEST_POINTS_KEY) || '{}');
        Object.entries(data || {}).forEach(([uid, value]) => {
            const points = Number(value);
            if (uid && Number.isFinite(points) && points > 0) bestPublicPoints.set(uid, points);
        });
    } catch {
        /* a missing memory just uses the message or the public total */
    }
}

function rememberPublicPoints(uid, points) {
    loadBestPublicPoints();
    const n = Number(points);
    if (!uid || !Number.isFinite(n) || n <= 0) return 0;
    const prev = bestPublicPoints.get(uid) || 0;
    if (n <= prev) return prev;
    bestPublicPoints.set(uid, n);
    try {
        const obj = {};
        bestPublicPoints.forEach((value, key) => { obj[key] = value; });
        safeStorage.setItem(BEST_POINTS_KEY, JSON.stringify(obj));
    } catch {
        /* the in-memory total still covers this visit */
    }
    return n;
}

const PUBLIC_NAMES_KEY = 'nt-public-names-v1';
const bestPublicNames = new Map();

function loadBestPublicNames() {
    if (bestPublicNames.size) return;
    try {
        const data = JSON.parse(safeStorage.getItem(PUBLIC_NAMES_KEY) || '{}');
        Object.entries(data || {}).forEach(([uid, row]) => {
            const name = String(row?.name || '').trim();
            const ts = Number(row?.ts) || 0;
            if (uid && name) bestPublicNames.set(uid, { name: name.slice(0, 80), ts });
        });
    } catch {
        /* a missing memory uses the name stored on the message */
    }
}

function persistPublicNames() {
    try {
        const rows = [...bestPublicNames.entries()]
            .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
            .slice(0, 200);
        const obj = {};
        rows.forEach(([uid, row]) => { obj[uid] = row; });
        safeStorage.setItem(PUBLIC_NAMES_KEY, JSON.stringify(obj));
    } catch {
        /* the in-memory name still covers this visit */
    }
}

function rememberPublicName(uid, name, ts) {
    const clean = String(name || '').trim().slice(0, 80);
    const when = Number(ts) || 0;
    if (!uid || !clean || clean === 'Passenger' || clean === 'You') return '';
    loadBestPublicNames();
    const prev = bestPublicNames.get(uid);
    if (prev && prev.ts > when) return prev.name;
    if (prev && prev.ts === when && prev.name === clean) return prev.name;
    bestPublicNames.set(uid, { name: clean, ts: when });
    persistPublicNames();
    return clean;
}

/** Current account name, then the newest name already seen for this person. */
function syncedDisplayName(uid, profile, post, latest) {
    const profileName = String(profile && !profile.missing ? profile.displayName || '' : '').trim();
    if (profileName) {
        rememberPublicName(uid, profileName, Math.max(Number(profile.updatedAt) || 0, Date.now()));
        return profileName.slice(0, 80);
    }
    const latestName = String(latest?.displayName || '').trim();
    const postName = String(post?.displayName || '').trim();
    if (latestName) rememberPublicName(uid, latestName, Number(latest?.ts) || 0);
    if (postName) rememberPublicName(uid, postName, Number(post?.timestamp) || 0);
    loadBestPublicNames();
    return bestPublicNames.get(uid)?.name || latestName || postName || 'Passenger';
}

function bestKnownPoints(uid, profile, post, latest) {
    loadBestPublicPoints();
    const candidates = [
        Number(profile && !profile.missing ? profile.points : NaN),
        Number(post?.marks?.points),
        Number(latest?.points),
        bestPublicPoints.get(uid) || 0,
    ].filter((n) => Number.isFinite(n) && n > 0);
    if (!candidates.length) return 0;
    return rememberPublicPoints(uid, Math.max(...candidates));
}

function latestAuthorMeta(posts) {
    const map = new Map();
    (posts || []).forEach((post) => {
        const uid = post?.uid;
        if (!uid) return;
        const ts = Number(post.timestamp) || 0;
        const prev = map.get(uid);
        const points = Number(post.marks?.points);
        const pointValue = Number.isFinite(points) && points > 0 ? points : 0;
        if (pointValue > 0) rememberPublicPoints(uid, pointValue);
        const newer = !prev || ts >= prev.ts;
        map.set(uid, {
            ts: newer ? ts : prev.ts,
            points: Math.max(prev?.points || 0, pointValue) || null,
            tier: (pointValue > 0 ? post.marks?.tier : '') || prev?.tier || '',
            hasMarks: pointValue > 0 || !!prev?.hasMarks,
            photoURL: newer ? (post.photoURL || prev?.photoURL || '') : (prev?.photoURL || post.photoURL || ''),
            displayName: newer ? (post.displayName || prev?.displayName || '') : (prev?.displayName || post.displayName || ''),
        });
        const chosen = map.get(uid);
        if (chosen?.displayName) rememberPublicName(uid, chosen.displayName, chosen.ts);
    });
    return map;
}

function publicMarksFromPost(post, latest) {
    const points = bestKnownPoints(post?.uid, null, post, latest);
    if (!points) return null;
    return { points, tier: latest?.tier || post?.marks?.tier || '' };
}

function authorPresentation(post, isOwn) {
    if (isOwn) {
        const acct = $account.get();
        return {
            displayName: 'You',
            photoURL: showPhotoInAlerts() ? (acct?.photoURL || '') : '',
            emoji: readAvatarEmoji(),
            marks: showMarksInCommunity() ? marksPublicSnapshot(readMarks()) : null,
        };
    }
    const profile = post?.uid ? publicProfiles.get(post.uid) : null;
    const latest = post?.uid ? feedAuthorMeta.get(post.uid) : null;
    if (profile && !profile.missing) {
        const admin = isAdminAuthed();
        const showPhoto = profile.showPhoto === true;
        const showMarks = profile.showMarks !== false;
        const points = showMarks ? bestKnownPoints(post.uid, profile, post, latest) : 0;
        if (showMarks && points > Number(profile.points || 0)) hintPublicPoints(post.uid, points);
        const publicPhoto = showPhoto ? (profile.photoURL || post.photoURL || latest?.photoURL || '') : '';
        return {
            displayName: syncedDisplayName(post.uid, profile, post, latest),
            photoURL: admin
                ? (profile.adminPhotoURL || profile.photoURL || post.photoURL || latest?.photoURL || '')
                : publicPhoto,
            emoji: sanitizeAvatarEmoji(profile.avatarEmoji || ''),
            marks: showMarks && points > 0
                ? { points, tier: profile.tier || latest?.tier || post?.marks?.tier || '' }
                : null,
        };
    }
    return {
        displayName: syncedDisplayName(post.uid, null, post, latest),
        photoURL: isAdminAuthed() ? (latest?.photoURL || post.photoURL || '') : '',
        emoji: '',
        marks: publicMarksFromPost(post, latest),
    };
}

async function loadPublicProfiles(uids) {
    const now = Date.now();
    const need = [...new Set((uids || []).filter(Boolean))].filter((uid) => {
        const hit = publicProfiles.get(uid);
        const waitingForPhoto = hit?.showPhoto === true && !hit?.photoURL;
        const freshFor = (Number(hit?.points) === 0 || waitingForPhoto) ? 60 * 1000 : 10 * 60 * 1000;
        return !hit || now - hit.fetchedAt > freshFor;
    });
    if (!need.length) {
        return attachAdminPhotos([...new Set((uids || []).filter(Boolean))]);
    }
    let changed = false;
    await Promise.all(need.slice(0, 40).map(async (uid) => {
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}public_profile/${encodeURIComponent(uid)}.json`);
            if (!res.ok) {
                if (!publicProfiles.get(uid)) {
                    publicProfiles.set(uid, { missing: true, fetchedAt: Date.now(), adminPhotoChecked: false });
                    changed = true;
                }
                return;
            }
            const data = await res.json();
            const row = data && typeof data === 'object' ? data : {};
            loadBestPublicPoints();
            if (row.displayName) rememberPublicName(uid, row.displayName, Number(row.updatedAt) || Date.now());
            if (Number(row.points) > 0) rememberPublicPoints(uid, row.points);
            else if ((bestPublicPoints.get(uid) || 0) > Number(row.points || 0)) hintPublicPoints(uid, bestPublicPoints.get(uid));
            const prev = publicProfiles.get(uid);
            publicProfiles.set(uid, {
                ...row,
                adminPhotoURL: prev?.adminPhotoURL || '',
                adminPhotoChecked: false,
                createdAt: Number(row.createdAt) || Number(prev?.createdAt) || 0,
                missing: !data,
                fetchedAt: Date.now(),
            });
            changed = true;
        } catch {
            /* keep the message snapshot */
        }
    }));
    const adminChanged = await attachAdminPhotos([...new Set((uids || []).filter(Boolean))]);
    return changed || adminChanged;
}

/** Admins read users/{uid}/photoURL even when the commuter hid it on the public profile. */
async function attachAdminPhotos(uids) {
    if (!isAdminAuthed() || !uids?.length) return false;
    const pending = uids.filter((uid) => {
        const hit = publicProfiles.get(uid);
        return hit && !hit.adminPhotoChecked;
    });
    if (!pending.length) return false;
    const q = await authQuery();
    if (!q) return false;
    let changed = false;
    await Promise.all(pending.slice(0, 40).map(async (uid) => {
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}users/${encodeURIComponent(uid)}.json${q}`);
            const user = res.ok ? await res.json() : null;
            const prev = publicProfiles.get(uid) || {};
            const photo = sanitizeCommunityPhotoUrl(user?.photoURL || '') || prev.photoURL || prev.adminPhotoURL || '';
            const pref = user?.prefs?.showPhotoInAlerts;
            publicProfiles.set(uid, {
                ...prev,
                adminPhotoURL: photo,
                adminPhotoChecked: true,
                showPhoto: pref === true || pref === false ? pref : prev.showPhoto,
            });
            if (photo && photo !== prev.adminPhotoURL) changed = true;
        } catch {
            const prev = publicProfiles.get(uid);
            if (prev) publicProfiles.set(uid, { ...prev, adminPhotoChecked: true });
        }
    }));
    return changed;
}

/** An admin, or the rider, can lift a missing public total up to a number already on a message. */
function hintPublicPoints(uid, points) {
    const n = Number(points);
    if (!uid || !Number.isFinite(n) || n <= 0 || hintedPointUids.has(uid)) return;
    const mine = $account.get()?.status === 'signed-in' && $account.get()?.uid === uid;
    if (!mine && !isAdminAuthed()) return;
    hintedPointUids.add(uid);
    const base = communityWorkerBase();
    if (!base) return;
    ensureAuthToken().then(async (token) => {
        if (!token) return;
        const res = await fetch(`${base}/community/points-seen`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ uid, points: n }),
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const stored = Number(data.points);
        if (!Number.isFinite(stored) || stored <= 0) return;
        rememberPublicPoints(uid, stored);
        const prev = publicProfiles.get(uid);
        publicProfiles.set(uid, {
            ...(prev && typeof prev === 'object' ? prev : {}),
            points: Math.max(stored, Number(prev?.points) || 0),
            missing: false,
            fetchedAt: Date.now(),
        });
    }).catch(() => {});
}

function communityFeedScroller() {
    return document.querySelector('#view-community .community-feed-scroll');
}

function communityFeedIsOpen() {
    return safeStorage.getItem('activeTab') === 'community'
        && !!document.getElementById('view-community')?.classList.contains('active');
}

function setCommunityRoomLoading(on) {
    const el = document.getElementById('community-feed-loading');
    if (!el) return;
    el.classList.toggle('hidden', !on);
}

function armCommunityParking() {
    communityFeedScroller()?.classList.add('is-parking');
    setCommunityRoomLoading(true);
}

/** Where WhatsApp would open this room. Null until the feed has a real height. */
export function communityOpenTarget({ scrollHeight, clientHeight, dividerTop, hasDivider, hasRows }) {
    const height = Number(clientHeight) || 0;
    const full = Number(scrollHeight) || 0;
    if (height < 40) return null;
    const maxTop = Math.max(0, full - height);
    if (!hasRows && !hasDivider) return { top: 0, mode: 'short', pinned: true };
    if (maxTop <= 1) return { top: 0, mode: 'short', pinned: true };
    if (hasDivider) {
        const top = Number(dividerTop) || 0;
        // Keep the unread line at the top of the room. Scrolling to the bottom
        // left that line under the composer, with the new messages below the view.
        return { top: Math.max(0, Math.min(maxTop, top - 12)), mode: 'unread', pinned: false };
    }
    return { top: maxTop, mode: 'latest', pinned: true };
}

function pinCommunityFeedToLatest() {
    const scroller = communityFeedScroller();
    if (!scroller || !communityFeedPinned || scroller.classList.contains('is-parking')) return;
    if (scroller.clientHeight < 40) return;
    if (Date.now() < communityScrollGuardUntil) return;
    communityScrollGeneration += 1;
    communityScrollGuardUntil = Date.now() + 450;
    scroller.scrollTop = scroller.scrollHeight;
}

/** Keep the latest message in view when the reader is already there. Pictures must not move them. */
function stickCommunityTail(scroller) {
    if (!scroller || !communityFeedPinned) return false;
    if (Date.now() < communityScrollGuardUntil) return false;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (Math.abs(scroller.scrollTop - max) < 2) {
        communityTailGap = 0;
        return false;
    }
    communityScrollGuardUntil = Date.now() + 120;
    communityLastScrollTop = max;
    scroller.scrollTop = max;
    if (communityOpenAnchor) communityOpenAnchor.scrollTop = max;
    communityTailGap = 0;
    communityHoldPost = null;
    return true;
}

/** Follow a new last message only when the reader was already near the bottom. */
function followCommunityTailIfNew(listEl, scroller) {
    if (!listEl || !scroller || !communityFeedPinned) return false;
    if (Date.now() < communityScrollGuardUntil) return false;
    const tail = listEl.querySelector('.community-post-row:last-of-type')?.getAttribute('data-post-id') || '';
    if (!tail || tail === communityFollowedTailId) return false;
    if (communityTailGap >= 160) {
        communityFeedPinned = false;
        return false;
    }
    communityFollowedTailId = tail;
    communityScrollGuardUntil = Date.now() + 400;
    scroller.scrollTop = scroller.scrollHeight;
    if (communityOpenAnchor) communityOpenAnchor.scrollTop = scroller.scrollTop;
    communityTailGap = 0;
    return true;
}

function placeCommunityOpen(routeId, listEl) {
    const scroller = listEl?.closest?.('.community-feed-scroll');
    const anchor = communityOpenAnchor;
    if (!scroller || !anchor || anchor.routeId !== routeId || anchor.taken) return false;
    if (anchor.placed) return true;
    const rows = listEl.querySelectorAll('.community-post-row');
    const divider = listEl.querySelector('[data-community-unread-divider]');
    const hasRows = rows.length > 0;
    const hasDivider = !!(divider && divider.isConnected);
    if (!hasRows && !hasDivider && listEl.querySelector('.animate-pulse')) return false;
    let dividerTop = 0;
    if (hasDivider) {
        dividerTop = divider.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    }
    const target = communityOpenTarget({
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        dividerTop,
        hasDivider,
        hasRows,
    });
    if (!target) return false;
    if (Math.abs(scroller.scrollTop - target.top) > 1) {
        communityScrollGeneration += 1;
        communityScrollGuardUntil = Date.now() + 500;
        scroller.scrollTop = target.top;
    }
    communityFeedPinned = target.pinned;
    anchor.mode = target.mode;
    anchor.scrollTop = scroller.scrollTop;
    anchor.placed = true;
    communityLastScrollTop = scroller.scrollTop;
    const tail = listEl.querySelector('.community-post-row:last-of-type')?.getAttribute('data-post-id') || '';
    if (tail) communityFollowedTailId = tail;
    communityTailGap = Math.max(0, scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight);
    communityHoldPost = target.pinned ? null : captureFeedViewport(scroller);
    return true;
}

/** A late layout can push the unread line under the composer. Put it back at the top. */
function nudgeUnreadDivider(routeId) {
    const scroller = communityFeedScroller();
    const listEl = document.getElementById('community-feed-list');
    const anchor = communityOpenAnchor;
    if (!scroller || !listEl || !anchor || anchor.routeId !== routeId || anchor.taken || anchor.mode !== 'unread') return;
    const divider = listEl.querySelector('[data-community-unread-divider]');
    if (!divider) return;
    const view = scroller.getBoundingClientRect();
    const box = divider.getBoundingClientRect();
    if (box.top <= view.top + 48 && box.bottom >= view.top + 8) return;
    anchor.placed = false;
    placeCommunityOpen(routeId, listEl);
}

let communityRevealTries = 0;

/** A first open with no unread line stays on the latest message while the room finishes laying out. */
function settleLatestCommunityOpen(routeId) {
    const anchor = communityOpenAnchor;
    const scroller = communityFeedScroller();
    if (!scroller || !anchor || anchor.routeId !== routeId || anchor.taken) return;
    if (anchor.mode !== 'latest' && anchor.mode !== 'short') return;
    if (scroller.classList.contains('is-parking') || scroller.clientHeight < 40) return;
    communityFeedPinned = true;
    communityHoldPost = null;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    communityScrollGuardUntil = Date.now() + 200;
    communityLastScrollTop = max;
    scroller.scrollTop = max;
    anchor.scrollTop = max;
    communityTailGap = 0;
    syncCommunityJump();
}

function revealCommunityOpen(routeId) {
    const listEl = document.getElementById('community-feed-list');
    const scroller = communityFeedScroller();
    if (!listEl || !scroller || !communityFeedIsOpen()) return;
    if (communityOpenAnchor?.routeId !== routeId) return;
    const parked = placeCommunityOpen(routeId, listEl);
    if (!parked && listEl.querySelector('.animate-pulse') && communityRevealTries < 8) {
        communityRevealTries += 1;
        requestAnimationFrame(() => revealCommunityOpen(routeId));
        return;
    }
    if (!parked && scroller.clientHeight < 40 && communityRevealTries < 4) {
        communityRevealTries += 1;
        requestAnimationFrame(() => revealCommunityOpen(routeId));
        return;
    }
    communityRevealTries = 0;
    scroller.classList.remove('is-parking');
    setCommunityRoomLoading(false);
    settleLatestCommunityOpen(routeId);
    syncCommunityJump();
    requestAnimationFrame(() => {
        nudgeUnreadDivider(routeId);
        settleLatestCommunityOpen(routeId);
    });
    setTimeout(() => settleLatestCommunityOpen(routeId), 600);
}

/** Paint the saved room and drop the cover. A live sync still follows. */
function paintCachedRoomNow(routeId) {
    if (!routeId || feedSilentRepaint) return false;
    if (
        communityOpenAnchor?.routeId === routeId
        && communityOpenAnchor.placed
        && cachedFeedPosts.length
    ) {
        if (communityFeedIsOpen()) revealCommunityOpen(routeId);
        return true;
    }
    const stored = readRoomCache(routeId);
    if (!stored.length) return false;
    if (!communityOpenAnchor || communityOpenAnchor.routeId !== routeId) beginCommunityOpenAnchor(routeId);
    cachedFeedPosts = mergeOverlayPosts(routeId, stored);
    communityFeedPinned = !unreadBannerFor(routeId, cachedFeedPosts);
    applyFeedFilter(routeId);
    if (communityFeedIsOpen()) revealCommunityOpen(routeId);
    return true;
}

/** Set the open position in this turn, before the tab paints. */
export function parkCommunityOpen() {
    const scroller = communityFeedScroller();
    if (!scroller) return false;
    const routeId = communityOpenAnchor?.routeId
        || communityPreloadRoute
        || document.getElementById('community-route-select')?.value
        || getLastCommunityRoom()
        || '';
    try {
        if (routeId && (isCommunityWarm(routeId) || paintCachedRoomNow(routeId))) {
            if (isCommunityWarm(routeId)) revealCommunityOpen(routeId);
            return true;
        }
    } catch { /* a bad saved room still opens from the live sync */ }
    scroller.classList.add('is-parking');
    setCommunityRoomLoading(true);
    return false;
}

function bindCommunityFeedPin() {
    const scroller = document.querySelector('#view-community .community-feed-scroll');
    if (!scroller || scroller.dataset.pinBound === '1') return;
    scroller.dataset.pinBound = '1';
    scroller.addEventListener('scroll', () => {
        const top = scroller.scrollTop;
        const moved = communityLastScrollTop >= 0 && Math.abs(top - communityLastScrollTop) > 1;
        communityLastScrollTop = top;
        if (communitySendHoldId) {
            communityFeedPinned = true;
            communityHoldPost = null;
            return;
        }
        if (Date.now() < communityScrollGuardUntil) return;
        if (!moved) return;
        const anchor = communityOpenAnchor;
        if (anchor && anchor.routeId === paintedCommunityRouteId && !anchor.taken) {
            const parked = Number(anchor.scrollTop) || 0;
            if (Math.abs(top - parked) > 80) anchor.taken = true;
        }
        const gap = scroller.scrollHeight - top - scroller.clientHeight;
        communityTailGap = gap;
        communityFeedPinned = gap < 160;
        syncCommunityJump();
        communityHoldPost = communityFeedPinned ? null : captureFeedViewport(scroller);
        if (!communityFeedPinned && top < 48 && paintedCommunityRouteId && !scroller.classList.contains('is-parking')) {
            loadOlderCommunityPosts(paintedCommunityRouteId);
        }
    }, { passive: true });
    if (scroller.dataset.sizeBound === '1' || typeof ResizeObserver === 'undefined') return;
    scroller.dataset.sizeBound = '1';
    const list = scroller.querySelector('#community-feed-list');
    if (!list) return;
    const watcher = new ResizeObserver(() => {
        if (communitySendHoldId) {
            jumpCommunitySend(list);
            return;
        }
        const anchor = communityOpenAnchor;
        if (scroller.classList.contains('is-parking')) return;
        // One open position. A picture, a font, or a reaction must not scroll a room
        // the reader is already looking at.
        if (anchor && !anchor.placed) {
            placeCommunityOpen(paintedCommunityRouteId, list);
            return;
        }
        if (anchor?.mode === 'unread' && !anchor.taken) {
            nudgeUnreadDivider(paintedCommunityRouteId);
            return;
        }
        if (anchor && !anchor.taken && (anchor.mode === 'latest' || anchor.mode === 'short')) {
            settleLatestCommunityOpen(paintedCommunityRouteId);
            return;
        }
        if (!anchor?.placed) return;
        if (communityFeedPinned) {
            stickCommunityTail(scroller);
            return;
        }
        if (communityHoldPost) restoreFeedViewport(scroller, communityHoldPost);
    });
    watcher.observe(list);
}

function communityImageUrls(post) {
    if (isCommunityTombstone(post)) return [];
    return sanitizeCommunityAttachments(post?.attachments, { admin: true });
}

function communityMediaParts(post) {
    if (isCommunityTombstone(post)) {
        const gone = post.deletedBy === 'admin' || post.body === DELETED_BY_ADMIN ? DELETED_BY_ADMIN : DELETED_MESSAGE;
        return { media: '', body: gone };
    }
    const extras = communityImageUrls(post);
    const link = sanitizeCommunityLinkUrl(post?.linkUrl);
    if (link) extras.push(link);
    const laid = renderSharedMediaHtml(String(post?.body || ''), extras, post?.linkPreview);
    let media = laid.media || '';
    if (laid.imageUrls.length && media) {
        const layout = laid.imageUrls.length === 1 ? ' is-single' : laid.imageUrls.length === 2 ? ' is-pair' : laid.imageUrls.length > 2 ? ' is-many' : '';
        media = media.replace(
            /class="[^"]*"(\s+data-alert-media)/,
            `class="community-msg-images${layout}"$1`,
        );
    }
    const kept = storedLinkPreviewMarkup(post?.linkPreview);
    if (kept) media += kept;
    return { media, body: laid.body || '' };
}

function communityBubbleTextHtml(body, clock, receipt, tombstone) {
    const time = `<span class="community-msg-time-gap" aria-hidden="true"></span><span class="community-msg-time">${clock}${receipt}</span>`;
    const line = (inner) => `<div class="community-msg-line">${inner}${time}</div>`;
    if (!body) return `<div class="community-msg-text">${line('')}</div>`;
    if (tombstone || communityTextLength(body) <= COMMUNITY_SEE_MORE_WINDOW) {
        const shown = tombstone ? body : renderTextWithShareChips(body);
        return `<div class="community-msg-text${tombstone ? ' community-msg-deleted' : ''}">${line(shown)}</div>`;
    }
    const clipped = renderTextWithShareChips(clipCommunityText(body, COMMUNITY_SEE_MORE_WINDOW));
    return `<div class="community-msg-text" data-community-see-step="1">${line(`<span class="community-msg-copy">${clipped}</span>`)}<button type="button" class="nt-alert-see-more community-see-more" data-community-see-more>See more...</button><template data-community-full>${escapeHTML(body)}</template></div>`;
}

function expandCommunitySeeMore(button) {
    const box = button.closest('.community-msg-text');
    const copy = box?.querySelector('.community-msg-copy');
    const template = box?.querySelector('template[data-community-full]');
    if (!box || !copy || !template) {
        button.remove();
        return;
    }
    const full = template.content?.textContent || '';
    const step = Math.max(1, Number(box.getAttribute('data-community-see-step')) || 1);
    const next = step + 1;
    const limit = COMMUNITY_SEE_MORE_WINDOW * next;
    if (communityTextLength(full) > limit) {
        copy.innerHTML = renderTextWithShareChips(clipCommunityText(full, limit));
        box.setAttribute('data-community-see-step', String(next));
        return;
    }
    copy.innerHTML = renderTextWithShareChips(full);
    button.remove();
    template.remove();
    box.removeAttribute('data-community-see-step');
}

function renderPostCard(post, routeId, { grouped = false } = {}) {
    const tombstone = isCommunityTombstone(post);
    const parts = communityMediaParts(post);
    const body = parts.body;
    const clock = formatClock24(post.timestamp);
    const postId = escapeHTML(post.postId || '');
    const uid = escapeHTML(post.uid || '');
    const myUid = myCommunityUid();
    const isOwn = !!(myUid && post.uid && post.uid === myUid);
    const shown = authorPresentation(post, isOwn);
    const photoURL = shown.photoURL || '';
    const emoji = shown.emoji || '';
    const displayName = shown.displayName || (isOwn ? 'You' : 'Passenger');
    const versionChip = communityVersionChip(post, routeId);
    const versionShown = versionForPost(post);
    const nameColor = nameColorFor(authorColorKey(post.uid, displayName));
    const replyTo = !tombstone && post.replyTo && typeof post.replyTo === 'object' ? post.replyTo : null;
    const quoteShown = replyTo
        ? syncedDisplayName(
            replyTo.uid,
            replyTo.uid ? publicProfiles.get(replyTo.uid) : null,
            { displayName: replyTo.displayName, timestamp: 0, uid: replyTo.uid },
            replyTo.uid ? feedAuthorMeta.get(replyTo.uid) : null,
        )
        : '';
    const quoteColor = replyTo
        ? nameColorFor(authorColorKey(replyTo.uid, quoteShown, replyTo.postId))
        : nameColor;
    const quoteHtml = replyTo
        ? `<button type="button" class="community-quote-jump ${isOwn ? 'bg-black/10 dark:bg-black/20' : 'bg-gray-100 dark:bg-gray-900/60'}" style="border-left-color:${quoteColor}" data-quote-post="${escapeHTML(String(replyTo.postId || ''))}">
             <p class="text-[11px] font-bold truncate" style="color:${quoteColor}">${escapeHTML(quoteShown || 'Passenger')}</p>
             <p class="text-[11px] opacity-80 truncate">${escapeHTML(String(replyTo.body || '').slice(0, 100))}</p>
           </button>`
        : '';

    const avatar = isOwn
        ? ''
        : grouped
            ? `<div class="community-avatar community-avatar-spacer" aria-hidden="true"></div>`
            : `<div class="community-avatar">${renderAvatarHtml(photoURL, displayName, nameColor, emoji)}</div>`;
    const bubbleCls = isOwn ? 'community-bubble community-bubble-own' : 'community-bubble community-bubble-other';
    const marksSnap = shown.marks;
    const marksHtml = !grouped && marksSnap ? renderBubbleMarksHtml(marksSnap) : '';
    const nameHtml = grouped
        ? (versionChip
            ? `<div class="community-bubble-name-row" style="color:${isOwn ? 'var(--nt-name-own)' : nameColor}">${versionChip}</div>`
            : '')
        : `<div class="community-bubble-name-row" style="color:${isOwn ? 'var(--nt-name-own)' : nameColor}"><span class="community-bubble-name truncate">${escapeHTML(displayName)}</span>${versionChip}${marksHtml}</div>`;

    const stamp = escapeHTML([
        isOwn ? '1' : '0',
        grouped ? '1' : '0',
        tombstone ? '1' : '0',
        displayName,
        body,
        replyTo?.postId || '',
        replyTo?.body || '',
        quoteShown,
        marksSnap?.points || '',
        nameColor,
        photoURL,
        emoji,
        versionShown,
        communityReactionStamp(post.postId),
        post.pendingSend ? '1' : '0',
    ].join('\u001f'));
    const structure = escapeHTML([
        isOwn ? '1' : '0',
        grouped ? '1' : '0',
        tombstone ? '1' : '0',
        body,
        replyTo?.postId || '',
        String(replyTo?.body || '').slice(0, 120),
        post.pendingSend ? '1' : '0',
        parts.media ? 'm' : '',
    ].join('\u001f'));
    return `
      <div class="community-post-row ${isOwn ? 'justify-end' : 'justify-start gap-1'}${grouped ? ' is-grouped' : ''}${tombstone ? ' is-deleted' : ''}" data-post-id="${postId}" data-route="${escapeHTML(routeId)}" data-uid="${uid}" data-ts="${Number(post.timestamp) || 0}" data-feed-stamp="${stamp}" data-feed-struct="${structure}"${tombstone ? ' data-deleted="1"' : ''}>
        <div class="community-swipe-hint" aria-hidden="true">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6M3 10l6-6"/></svg>
        </div>
        ${avatar}
        <div class="community-bubble-wrap">
          <article class="community-post min-w-0" data-post-id="${postId}" data-uid="${uid}" data-email="${escapeHTML(post.email || '')}" data-category="${escapeHTML(post.category || 'general')}">
            <div class="${bubbleCls} shadow-sm">
              ${nameHtml}
              <div class="community-bubble-body">
                ${quoteHtml}
                ${parts.media}
                ${communityBubbleTextHtml(body, clock, isOwn && !tombstone ? receiptMarkHtml(!!post.pendingSend) : '', tombstone)}
              </div>
            </div>
            ${tombstone ? '' : renderReactionSummary(post.postId || '', isOwn, routeId)}
          </article>
        </div>
      </div>`;
}

function communityReactionStamp(postId) {
    const byUid = cachedReactionsByPost[postId] || {};
    return Object.keys(byUid).sort().map((uid) => `${uid}:${byUid[uid]?.emoji || ''}`).join(',');
}

let lastCommunityFeedHtml = '';
let lastCommunityFeedRoute = '';

/** Leave grey bubbles alone when a reaction or a profile paint does not change them. */
function commitCommunityFeedHtml(listEl, routeId, html) {
    if (lastCommunityFeedRoute === routeId && lastCommunityFeedHtml === html && listEl.childElementCount) {
        return { changed: false, rebuilt: false };
    }
    const sameRoom = lastCommunityFeedRoute === routeId;
    lastCommunityFeedHtml = html;
    lastCommunityFeedRoute = routeId;
    const patched = sameRoom ? patchCommunityFeedRows(listEl, html) : 'rebuild';
    if (patched === 'same') return { changed: false, rebuilt: false };
    if (patched === 'patched') return { changed: true, rebuilt: false };
    listEl.innerHTML = html;
    return { changed: true, rebuilt: true };
}

function copyFeedChrome(live, next) {
    const liveName = live.querySelector('.community-bubble-name-row');
    const nextName = next.querySelector('.community-bubble-name-row');
    if (liveName && nextName) {
        if (liveName.getAttribute('style') !== nextName.getAttribute('style')) {
            liveName.setAttribute('style', nextName.getAttribute('style') || '');
        }
        if (liveName.innerHTML !== nextName.innerHTML) liveName.innerHTML = nextName.innerHTML;
    }
    const liveQuote = live.querySelector('.community-quote-jump');
    const nextQuote = next.querySelector('.community-quote-jump');
    if (liveQuote && nextQuote) {
        if (liveQuote.getAttribute('style') !== nextQuote.getAttribute('style')) {
            liveQuote.setAttribute('style', nextQuote.getAttribute('style') || '');
        }
        if (liveQuote.innerHTML !== nextQuote.innerHTML) liveQuote.innerHTML = nextQuote.innerHTML;
    }
    const livePills = live.querySelector('.community-reaction-pills');
    const nextPills = next.querySelector('.community-reaction-pills');
    const article = live.querySelector('article');
    if (livePills && nextPills) livePills.replaceWith(nextPills);
    else if (!livePills && nextPills && article) article.appendChild(nextPills);
    else if (livePills && !nextPills) livePills.remove();
    const liveAvatar = live.querySelector('.community-avatar');
    const nextAvatar = next.querySelector('.community-avatar');
    if (liveAvatar && nextAvatar && liveAvatar.innerHTML !== nextAvatar.innerHTML) {
        liveAvatar.innerHTML = nextAvatar.innerHTML;
    }
}

function patchCommunityFeedRows(listEl, html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const nextRows = [...tpl.content.querySelectorAll('.community-post-row')];
    const liveRows = [...listEl.querySelectorAll('.community-post-row')];
    if (!liveRows.length || liveRows.length !== nextRows.length) return 'rebuild';
    for (let i = 0; i < liveRows.length; i += 1) {
        if (liveRows[i].getAttribute('data-post-id') !== nextRows[i].getAttribute('data-post-id')) return 'rebuild';
    }
    const dividerText = (root) => root.querySelector('[data-community-unread-divider]')?.textContent || '';
    if (dividerText(listEl) !== dividerText(tpl.content)) return 'rebuild';
    const dayText = (root) => [...root.querySelectorAll('.flex.justify-center')].map((el) => el.textContent || '').join('|');
    if (dayText(listEl) !== dayText(tpl.content)) return 'rebuild';
    let touched = false;
    nextRows.forEach((next, i) => {
        const live = liveRows[i];
        const liveName = live.querySelector('.community-bubble-name-row');
        const nextName = next.querySelector('.community-bubble-name-row');
        if (liveName && nextName && liveName.getAttribute('style') !== nextName.getAttribute('style')) {
            liveName.setAttribute('style', nextName.getAttribute('style') || '');
        }
        if (live.getAttribute('data-feed-stamp') === next.getAttribute('data-feed-stamp')) return;
        if (live.getAttribute('data-feed-struct') && live.getAttribute('data-feed-struct') === next.getAttribute('data-feed-struct')) {
            copyFeedChrome(live, next);
            live.setAttribute('data-feed-stamp', next.getAttribute('data-feed-stamp') || '');
            touched = true;
            return;
        }
        const selected = live.classList.contains('is-selected');
        live.replaceWith(next);
        if (selected) next.classList.add('is-selected');
        touched = true;
    });
    return touched ? 'patched' : 'same';
}

function paintCategoryFilters() {
    // Category chips removed from UI for now; keep no-op for later revive.
}

function applyFeedFilter(routeId) {
    const listEl = document.getElementById('community-feed-list');
    const emptyEl = document.getElementById('community-feed-empty');
    if (!listEl) return;
    const posts = dedupeFeedPosts(cachedFeedPosts);
    feedAuthorMeta = latestAuthorMeta(posts);
    assignFeedNameColors(posts);
    bindCommunityFeedPin();

    if (!posts.length) {
        if (communityRoomSynced === routeId && !communityIsOffline()) writeRoomCache(routeId, []);
        lastCommunityFeedHtml = '';
        lastCommunityFeedRoute = routeId;
        listEl.innerHTML = '';
        wireCommunityChatGestures(listEl);
        if (emptyEl) {
            emptyEl.classList.remove('hidden');
            emptyEl.innerHTML = communityEmptyHtml(routeId);
        }
        const focusingEmpty = pendingCommunityFocus && pendingCommunityFocus.routeId === routeId && pendingCommunityFocus.postId;
        if (focusingEmpty) void revealCommunityFocus(routeId);
        rememberPaintedCommunityRoute(routeId);
        watchVisibleNotices();
        return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');

    rememberRoomVersions(posts);
    queueAccountVersions(routeId, posts);
    queueMessageVersions(routeId, posts);
    let html = '';
    let lastDate = '';
    let prevUid = '';
    let dividerDrawn = false;
    const scroller = listEl.closest('.community-feed-scroll');
    const viewport = captureFeedViewport(scroller);
    const banner = unreadBannerFor(routeId, posts);
    const mine = myCommunityUid();
    writeRoomCache(routeId, posts);
    posts.forEach((p) => {
        const dayKey = new Date(p.timestamp || 0).toDateString();
        if (dayKey && dayKey !== lastDate) {
            html += `<div class="flex justify-center w-full my-3">
                <span class="nt-chip community-day-chip">${escapeHTML(formatDayDivider(p.timestamp))}</span>
            </div>`;
            lastDate = dayKey;
            prevUid = '';
        }
        if (!dividerDrawn && banner && postCarriesUnread(p, mine, banner.seen)) {
            const label = banner.count === 1 ? '1 unread message' : `${banner.count} unread messages`;
            html += `<div class="community-unread-divider" data-community-unread-divider="1"><span>${escapeHTML(label)}</span></div>`;
            dividerDrawn = true;
            prevUid = '';
        }
        const uid = String(p.uid || '');
        const grouped = !!(uid && prevUid && uid === prevUid);
        html += renderPostCard(p, routeId, { grouped });
        prevUid = uid;
    });
    const feedPaint = commitCommunityFeedHtml(listEl, routeId, html);
    if (!feedPaint.changed) {
        easePaintedOwnPost(listEl);
        rememberPaintedCommunityRoute(routeId);
        watchVisibleNotices();
        return;
    }
    settleDeferredPictures(listEl);
    hydrateAlertPosterImages(listEl);
    hydrateLinkPreviews(listEl, REPLY_WORKER_URL);
    wireCommunityChatGestures(listEl);
    if (selectedCommunity && selectedCommunity.routeId === routeId) {
        const id = String(selectedCommunity.post?.postId || '').replace(/"/g, '');
        const still = id ? listEl.querySelector(`[data-post-id="${id}"]`) : null;
        if (still) {
            still.classList.add('is-selected');
            const fresh = findCachedPost(id) || selectedCommunity.post;
            selectedCommunity.post = fresh;
            syncCommunitySelectActions(fresh);
        } else clearCommunitySelection();
    }
    const focusing = pendingCommunityFocus && pendingCommunityFocus.routeId === routeId && pendingCommunityFocus.postId;
    const heldId = communityFlashPostId;
    const heldRow = heldId ? listEl.querySelector(`[data-post-id="${String(heldId).replace(/"/g, '')}"]`) : null;
    const anchor = communityOpenAnchor?.routeId === routeId ? communityOpenAnchor : null;
    if (jumpCommunitySend(listEl)) {
        /* the outgoing row stays on screen while the send is still going */
    } else if (focusing) void revealCommunityFocus(routeId);
    else if (heldRow && Date.now() < communityFocusHold) revealCommunityRow(heldRow, { keepHold: true });
    else if (!communityFeedIsOpen() || scroller?.classList.contains('is-parking')) {
        /* Preload, or the first open, paints here and parks once when the tab is shown. */
    } else if (anchor && anchor.placed) {
        if (communityFeedPinned) followCommunityTailIfNew(listEl, scroller);
        else if (anchor.taken && scroller) {
            communityScrollGuardUntil = Date.now() + 200;
            restoreFeedViewport(scroller, viewport);
            communityHoldPost = captureFeedViewport(scroller);
            communityLastScrollTop = scroller.scrollTop;
        }
    }
    rememberPaintedCommunityRoute(routeId);
    watchVisibleNotices();
    if (profileRepaintRoute === routeId) return;
    const uids = posts.map((p) => p.uid);
    loadPublicProfiles(uids).then((changed) => {
        if (!changed) return;
        const openId = document.getElementById('community-route-select')?.value || '';
        if (openId !== routeId) return;
        profileRepaintRoute = routeId;
        try { applyFeedFilter(routeId); } finally { profileRepaintRoute = ''; }
    }).catch(() => {});
}

function wireCommunityChatGestures(listEl) {
    if (!listEl || listEl.dataset.gesturesBound === '1') {
        // Rebind after re-render: always attach to current rows via delegation once
    }
    if (listEl.dataset.gesturesBound === '1') return;
    listEl.dataset.gesturesBound = '1';
    listEl.addEventListener('selectstart', (e) => e.preventDefault());

    let startX = 0;
    let startY = 0;
    let activeRow = null;
    let longTimer = null;
    let longFired = false;
    let moved = false;

    const clearLong = () => {
        if (longTimer) clearTimeout(longTimer);
        longTimer = null;
    };

    const communityInlineControl = (target) => target?.closest?.('.community-share-chip, .nt-alert-share-card, .community-msg-link, .community-quote-jump, [data-community-see-more], .fb-version-chip, [data-admin-changelog], [data-alert-lightbox], [data-alert-video], [data-alert-pdf], [data-nt-gif-replay], .nt-link-preview');

    listEl.addEventListener('touchstart', (e) => {
        if (communityInlineControl(e.target)) return;
        const row = e.target.closest?.('.community-post-row');
        if (!row || e.touches.length !== 1) return;
        activeRow = row;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        moved = false;
        longFired = false;
        clearLong();
        row.classList.add('is-pressing');
        longTimer = setTimeout(() => {
            longFired = true;
            const postId = row.getAttribute('data-post-id');
            const routeId = row.getAttribute('data-route');
            if (postId && routeId) {
                reactionPress = { x: startX, y: startY };
                try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
                const live = liveCommunityRow(postId, row);
                openReactionSheet(postId, routeId, live);
                selectCommunityPost(postId, routeId);
            }
        }, 480);
    }, { passive: true });

    listEl.addEventListener('touchmove', (e) => {
        if (!activeRow || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
            moved = true;
            clearLong();
            activeRow.classList.remove('is-pressing');
        }
        // Swipe right to reply
        if (dx > 12 && Math.abs(dx) > Math.abs(dy)) {
            activeRow.classList.add('is-swiping');
            activeRow.classList.remove('is-pressing');
            const shift = Math.min(72, dx * 0.55);
            activeRow.dataset.swipeDx = String(shift);
            activeRow.style.transform = `translateX(${shift}px)`;
        }
    }, { passive: true });

    listEl.addEventListener('touchend', (e) => {
        clearLong();
        if (!activeRow) return;
        const row = activeRow;
        const dx = parseFloat(row.dataset.swipeDx || '0') || 0;
        row.classList.remove('is-swiping', 'is-pressing');
        row.style.transform = '';
        delete row.dataset.swipeDx;
        if (dx >= 12) {
            e.stopPropagation();
        }
        if (!longFired && dx >= 48 && row.getAttribute('data-deleted') !== '1') {
            const postId = row.getAttribute('data-post-id');
            const routeId = row.getAttribute('data-route');
            const post = findCachedPost(postId);
            if (post && !isCommunityTombstone(post)) {
                triggerHaptic();
                setReplyDraft(post, routeId);
            }
        }
        activeRow = null;
    });

    listEl.addEventListener('touchcancel', () => {
        clearLong();
        if (activeRow) {
            activeRow.classList.remove('is-swiping', 'is-pressing');
            activeRow.style.transform = '';
        }
        activeRow = null;
    });

    // Desktop: context menu / long-click alternate
    listEl.addEventListener('contextmenu', (e) => {
        if (communityInlineControl(e.target)) return;
        const row = e.target.closest?.('.community-post-row');
        if (!row) return;
        e.preventDefault();
        row.classList.add('is-pressing');
        const postId = row.getAttribute('data-post-id');
        const routeId = row.getAttribute('data-route');
        reactionPress = { x: e.clientX, y: e.clientY };
        try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
        const live = liveCommunityRow(postId, row);
        openReactionSheet(postId, routeId, live);
        selectCommunityPost(postId, routeId);
        setTimeout(() => row.classList.remove('is-pressing'), 400);
    });
}

function getPinnedRouteId() {
    const region = $userRegion.get() || 'GP';
    return safeStorage.getItem('defaultRoute_' + region) || '';
}

function regionCommunityRoutes() {
    const region = $userRegion.get() || 'GP';
    return Object.values(ROUTES).filter((r) => (
        r.isActive && r.region === region && r.id !== 'special_event' && communityRoomAllowed(r.id)
    ));
}

function resolveCommunityRoute(routeId) {
    const routes = regionCommunityRoutes();
    const id = String(routeId || '');
    if (id && routes.some((r) => r.id === id)) return id;
    return routes[0]?.id || '';
}

function viewingCommunityRouteId() {
    if (safeStorage.getItem('activeTab') !== 'community') return '';
    const selected = document.getElementById('community-route-select')?.value || '';
    if (!selected || selected !== paintedCommunityRouteId) return '';
    return selected;
}

/** Mark only the room whose messages are on screen. Other rooms keep their counts. */
function rememberPaintedCommunityRoute(routeId) {
    if (!routeId || safeStorage.getItem('activeTab') !== 'community') return;
    const selected = document.getElementById('community-route-select')?.value || '';
    if (selected !== routeId) return;
    paintedCommunityRouteId = routeId;
    if (profileRepaintRoute === routeId) return;
    if (communityRoomSynced !== routeId) return;
    if (feedSilentRepaint && communitySeenArmed === routeId) return;
    if (communityUnreadBanner?.routeId === routeId && !communityUnreadBanner.cleared) {
        armUnreadDividerClear(routeId);
    } else {
        markCommunityRouteSeen(routeId);
    }
    communitySeenArmed = routeId;
    refreshCommunityUnreadBadge();
}

function unreadSeenKey(routeId) {
    return UNREAD_SEEN_PREFIX + routeId;
}

/**
 * A missing cursor means this account has not started this room yet.
 * The first unread pass stamps that room as seen now, so the old backlog
 * does not raise a badge. A signed-in account cursor counts as already
 * seen on another session.
 */
export function communityUnreadCursor(localRaw, remoteSeen) {
    const local = localRaw == null || localRaw === '' ? NaN : parseInt(localRaw, 10);
    const remote = Number(remoteSeen);
    const hasLocal = Number.isFinite(local) && local > 0;
    const hasRemote = Number.isFinite(remote) && remote > 0;
    if (!hasLocal && !hasRemote) return { lastSeen: 0, established: false };
    return {
        lastSeen: Math.max(hasLocal ? local : 0, hasRemote ? remote : 0),
        established: true,
    };
}

/**
 * A signed-in count waits until this account's seen cursors have loaded.
 * A guest count waits until auth has settled, so a restoring session
 * does not paint every recent message as unread and then clear it.
 */
export function communityUnreadMayCount(status, opts = {}) {
    if (status === 'signed-in') return opts.seenLoaded === true;
    if (status === 'guest') return opts.authSettled === true;
    return false;
}

function communityMessageCountsAsUnread(message, myUid, lastSeen) {
    const ts = Number(message?.timestamp) || 0;
    if (ts <= lastSeen) return false;
    if (message?.deleted === true) return false;
    const body = String(message?.body || '');
    if (body === 'Deleted message' || body === 'Deleted by an Admin') return false;
    if (message?.pendingReview || message?.shadowOnly) return false;
    if (message?.hidden && message.uid !== myUid) return false;
    if (myUid && message.uid === myUid) return false;
    return !!(message?.body || message?.linkUrl || (Array.isArray(message?.attachments) && message.attachments.length));
}

/** Posts in this page, plus replies already nested on those posts. */
export function countCommunityUnreadPosts(posts, myUid, lastSeen) {
    let total = 0;
    (posts || []).forEach((post) => {
        if (communityMessageCountsAsUnread(post, myUid, lastSeen)) total += 1;
        const replies = post?.replies && typeof post.replies === 'object' ? Object.values(post.replies) : [];
        replies.forEach((reply) => {
            if (communityMessageCountsAsUnread(reply, myUid, lastSeen)) total += 1;
        });
    });
    return total;
}

let accountSeenCache = { uid: '', at: 0, map: null };
let unreadHoldRoute = '';

async function readAccountCommunitySeen() {
    const acct = $account.get();
    if (acct?.status !== 'signed-in' || !acct.uid) return undefined;
    const now = Date.now();
    if (accountSeenCache.uid === acct.uid && accountSeenCache.map && now - accountSeenCache.at < 60 * 1000) {
        return accountSeenCache.map;
    }
    try {
        const q = await authQuery();
        if (!q) return null;
        const res = await fetch(
            `${DYNAMIC_BASE_URL}users/${encodeURIComponent(acct.uid)}/community_seen.json${q}`
        );
        if (!res.ok) return null;
        const data = await res.json();
        const map = data && typeof data === 'object' ? data : {};
        accountSeenCache = { uid: acct.uid, at: now, map };
        return map;
    } catch {
        return null;
    }
}

export async function markCommunityRouteSeen(routeId = getPinnedRouteId(), opts = {}) {
    if (!routeId) return;
    if (!opts.force && unreadHoldRoute === routeId) return;
    const requested = Number(opts.seenAt);
    const seenAt = Number.isFinite(requested) && requested > 0 ? requested : Date.now();
    safeStorage.setItem(unreadSeenKey(routeId), String(seenAt));
    cachedUnreadByRoute[routeId] = 0;
    delete cachedUnreadCappedByRoute[routeId];
    paintUnreadFromCache();
    const acct = $account.get();
    if (acct?.status === 'signed-in' && acct.uid) {
        if (accountSeenCache.uid === acct.uid && accountSeenCache.map) {
            accountSeenCache.map[routeId] = seenAt;
            accountSeenCache.at = Date.now();
        }
        try {
            const q = await authQuery();
            if (q) {
                await fetch(
                    `${DYNAMIC_BASE_URL}users/${encodeURIComponent(acct.uid)}/community_seen/${encodeURIComponent(routeId)}.json${q}`,
                    {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(seenAt),
                    }
                );
            }
        } catch {
            /* this device still has the local cursor */
        }
    }
    if (!isAdminAuthed()) return;
    try {
        if (!acct?.uid) return;
        const q = await authQuery();
        if (!q) return;
        await fetch(
            `${DYNAMIC_BASE_URL}admin_state/${encodeURIComponent(acct.uid)}/community_seen/${encodeURIComponent(routeId)}.json${q}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(seenAt),
            }
        );
    } catch {
        /* local seen cursor still keeps the commuter surface responsive */
    }
}

/** Put this message back on the operator unread cursor. The open room does not stamp it read again. */
export async function markCommunityMessageUnread(post, routeId = '') {
    if (!isAdminAuthed()) return { ok: false, message: 'Operators only.' };
    const room = String(routeId || post?.routeId || document.getElementById('community-route-select')?.value || '').trim();
    if (!room) return { ok: false, message: 'Select a route first.' };
    const ts = Number(post?.timestamp) || 0;
    const seenAt = ts > 1 ? ts - 1 : 1;
    unreadHoldRoute = room;
    await markCommunityRouteSeen(room, { seenAt, force: true });
    return { ok: true };
}

function paintUnreadFromCache() {
    const viewing = viewingCommunityRouteId();
    if (viewing) {
        cachedUnreadByRoute[viewing] = 0;
        delete cachedUnreadCappedByRoute[viewing];
    }
    const rooms = Object.entries(cachedUnreadByRoute)
        .filter(([, n]) => n > 0)
        .map(([id, n]) => ({ id, n, label: routeLabel(id) }));
    paintCommunityUnreadBadge(rooms.length, rooms);
    // The room list is display:none on other tabs. Rewriting it runs label fitting.
    if (safeStorage.getItem('activeTab') !== 'community') return;
    const rid = document.getElementById('community-route-select')?.value;
    if (rid || document.getElementById('community-route-list')) {
        syncCommunityRoutePicker(rid);
    }
}

function paintCommunityUnreadBadge(count, rooms = []) {
    const labels = [document.getElementById('community-unread-badge'), document.getElementById('community-unread-badge-top')];
    const n = Math.max(0, Number(count) || 0);
    const text = n > 99 ? '99+' : String(n);
    const roomNames = rooms.map((r) => r.label).filter(Boolean);
    const hintBase = n === 1 ? '1 chat with new messages' : `${n} chats with new messages`;
    const hint = n > 0
        ? (roomNames.length ? `${hintBase}: ${roomNames.join(', ')}` : hintBase)
        : '';
    labels.forEach((el) => {
        if (!el) return;
        if (n <= 0) {
            el.classList.add('hidden');
            el.textContent = '0';
            el.removeAttribute('title');
        } else {
            el.classList.remove('hidden');
            el.textContent = text;
            if (hint) el.setAttribute('title', hint);
        }
    });
    const bottom = document.getElementById('bottom-nav-community');
    if (bottom) {
        bottom.setAttribute('aria-label', n > 0
            ? `Community - ${hint || `${n} unread`}`
            : 'Community - route feed');
        if (hint) bottom.setAttribute('title', hint);
        else bottom.removeAttribute('title');
    }
}

let indexUnreadTraceStatus = 0;
let indexReadStopped = false;

async function fetchIndexNewerThan(routeId, lastSeen) {
    if (indexReadStopped) return null;
    const token = await ensureAuthToken();
    const params = new URLSearchParams();
    if (token) params.set('auth', token);
    params.set('orderBy', '"t"');
    const seen = Number(lastSeen) || 0;
    if (seen > 0) params.set('startAt', String(seen + 1));
    params.set('limitToLast', String(COMMUNITY_INDEX_LIMIT));
    const url = `${DYNAMIC_BASE_URL}community_index/${encodeURIComponent(routeId)}.json?${params.toString()}`;
    const res = await fetch(url);
    if (!res.ok) {
        const code = Number(res.status) || 0;
        if (code === 401 || code === 403) indexReadStopped = true;
        if (code && code !== indexUnreadTraceStatus && typeof window !== 'undefined' && typeof window.ntTrace === 'function') {
            indexUnreadTraceStatus = code;
            window.ntTrace('warn', code === 401 || code === 403
                ? 'NT Waterfall: community index unread was refused. Later checks on this open wait.'
                : `NT Waterfall: community index unread HTTP ${code}`);
        }
        return null;
    }
    if (indexUnreadTraceStatus) indexUnreadTraceStatus = 0;
    const data = await res.json();
    if (!data || typeof data !== 'object') return [];
    return Object.values(data);
}

/**
 * Keep a room's last count when that read fails. The room on screen counts as read.
 * `counted` uses null for a failed read and a number, or { n, capped }, for a finished one.
 */
export function mergeUnreadCounts(prev, routeIds, counted, viewingId = '') {
    const next = {};
    (routeIds || []).forEach((id, i) => {
        const raw = counted ? counted[i] : null;
        if (raw == null) {
            const kept = Number(prev?.[id]) || 0;
            if (kept > 0) next[id] = kept;
            return;
        }
        const n = typeof raw === 'object' ? (Number(raw.n) || 0) : (Number(raw) || 0);
        next[id] = id && id === viewingId ? 0 : n;
    });
    if (viewingId) next[viewingId] = 0;
    return next;
}

function unreadCountValue(raw) {
    if (raw && typeof raw === 'object') return Number(raw.n) || 0;
    return Number(raw) || 0;
}

function unreadCountCapped(raw) {
    return !!(raw && typeof raw === 'object' && raw.capped);
}

/** How long to wait before the next badge read. Other tabs wait longer. */
export function communityUnreadPollWait(onCommunity) {
    return onCommunity ? UNREAD_POLL_MS : UNREAD_AWAY_MS;
}

async function countUnreadOnRoute(routeId, viewingId, accountSeen) {
    if (!routeId || routeId === viewingId) return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    try {
        const cursor = communityUnreadCursor(
            safeStorage.getItem(unreadSeenKey(routeId)),
            accountSeen ? accountSeen[routeId] : null
        );
        if (!cursor.established) return 0;
        const lastSeen = cursor.lastSeen;
        const rows = await fetchIndexNewerThan(routeId, lastSeen);
        if (rows == null) return null;
        const acct = $account.get();
        const myUid = acct?.status === 'signed-in' ? (acct.uid || '') : '';
        const n = countCommunityIndexUnread(rows, myUid, lastSeen);
        if (rows.length >= COMMUNITY_INDEX_LIMIT && n > 0) return { n, capped: true };
        return n;
    } catch {
        return null;
    }
}

let unreadRefreshToken = 0;

function cachedUnreadTotal() {
    return Object.values(cachedUnreadByRoute).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

function noteUnreadCounted() {
    unreadCountedAt = Date.now();
    unreadRetryDelay = UNREAD_RETRY_MS;
}

/** Auth or the account seen cursor was not ready. Try again soon, then back off to the normal wait. */
function scheduleUnreadRetry() {
    if (unreadRetryTimer || typeof window === 'undefined') return;
    const wait = unreadRetryDelay;
    unreadRetryTimer = setTimeout(() => {
        unreadRetryTimer = 0;
        if (document.hidden) return;
        refreshCommunityUnreadBadge();
    }, wait);
    unreadRetryDelay = Math.min(UNREAD_AWAY_MS, unreadRetryDelay * 2);
}

/**
 * Count unread posts per region room (newer than last visit) and name them on the badge.
 * Opening a room clears that room immediately. A slower poll cannot paint it back.
 */
export async function refreshCommunityUnreadBadge() {
    const token = ++unreadRefreshToken;
    try { await fetchFeatures(); } catch { /* defaults */ }
    if (token !== unreadRefreshToken) return 0;
    const acct = $account.get();
    const signedIn = acct?.status === 'signed-in' && !!acct.uid;
    let accountSeen = null;
    if (signedIn) {
        accountSeen = await readAccountCommunitySeen();
        if (token !== unreadRefreshToken) return 0;
    }
    const mayCount = communityUnreadMayCount(acct?.status, {
        seenLoaded: signedIn && accountSeen != null,
        authSettled: communityAuthSettled,
    });
    if (!mayCount) {
        scheduleUnreadRetry();
        return cachedUnreadTotal();
    }
    if (indexReadStopped) {
        void pullOwnReactionInbox();
        return cachedUnreadTotal();
    }
    const routes = regionCommunityRoutes();
    if (!routes.length) {
        cachedUnreadByRoute = {};
        noteUnreadCounted();
        paintCommunityUnreadBadge(0);
        void pullOwnReactionInbox();
        return 0;
    }
    const viewing = viewingCommunityRouteId();
    if (viewing) {
        cachedUnreadByRoute[viewing] = 0;
        paintUnreadFromCache();
    }

    stampUnseenCommunityRooms(routes, signedIn ? accountSeen : null);

    unreadPolledAt = Date.now();
    const counted = await Promise.all(routes.map((r) => (
        countUnreadOnRoute(r.id, viewing, signedIn ? accountSeen : null)
    )));
    if (token !== unreadRefreshToken) return 0;
    const stillViewing = viewingCommunityRouteId();
    const next = mergeUnreadCounts(
        cachedUnreadByRoute,
        routes.map((r) => r.id),
        counted,
        stillViewing
    );
    cachedUnreadCappedByRoute = {};
    routes.forEach((route, i) => {
        if (route.id === stillViewing) return;
        if (unreadCountCapped(counted[i]) && unreadCountValue(counted[i]) > 0) {
            cachedUnreadCappedByRoute[route.id] = true;
        }
    });
    cachedUnreadByRoute = next;
    noteUnreadCounted();
    paintUnreadFromCache();
    void pullOwnReactionInbox();
    return Object.values(next).reduce((sum, n) => sum + n, 0);
}

function unreadPollDue() {
    const onCommunity = safeStorage.getItem('activeTab') === 'community';
    return Date.now() - unreadPolledAt >= communityUnreadPollWait(onCommunity);
}

function communityUnreadResumeDue() {
    if (!unreadCountedAt) return true;
    return Date.now() - unreadCountedAt >= UNREAD_RESUME_MS;
}

export function startCommunityUnreadWatch() {
    if (typeof window === 'undefined' || window.__ntCommunityUnreadWatch) return;
    window.__ntCommunityUnreadWatch = true;
    const noteAccount = (acct) => {
        if (acct?.status === 'loading' || acct?.status === 'pending' || acct?.status === 'signed-in') {
            communityAuthSettled = true;
        }
        if (acct?.status === 'guest' && window.firebaseAuth && (!window.firebaseAuth.currentUser || window.firebaseAuth.currentUser.isAnonymous)) {
            communityAuthSettled = true;
        }
        if ((acct?.uid || '') !== (accountSeenCache.uid || '')) {
            accountSeenCache = { uid: acct?.uid || '', at: 0, map: null };
        }
    };
    const resumeUnread = () => {
        if (document.hidden || !communityUnreadResumeDue()) return;
        refreshCommunityUnreadBadge();
    };
    noteAccount($account.get());
    $account.subscribe((acct) => {
        noteAccount(acct);
        refreshCommunityUnreadBadge();
    });
    refreshCommunityUnreadBadge();
    unreadPollTimer = setInterval(() => {
        if (document.hidden || !unreadPollDue()) return;
        refreshCommunityUnreadBadge();
    }, 60 * 1000);
    window.addEventListener('focus', resumeUnread);
    document.addEventListener('visibilitychange', resumeUnread);
    window.addEventListener('nt-tab-changed', () => {
        paintUnreadFromCache();
        if (safeStorage.getItem('activeTab') === 'community') return;
        resumeUnread();
    });
}

function isCommunityWarm(routeId) {
    const list = document.getElementById('community-feed-list');
    return !!(
        routeId
        && communityPreloadReady === routeId
        && communityOpenAnchor?.routeId === routeId
        && list
        && !list.querySelector('.animate-pulse')
    );
}

function finishCommunityRender(routeId) {
    if (routeId && communityRoomSynced === routeId) communityPreloadReady = routeId;
    const selected = document.getElementById('community-route-select')?.value || '';
    if (selected && selected !== routeId) return;
    if (!communityFeedIsOpen()) return;
    revealCommunityOpen(routeId);
}

/** First unread pass: a room with no cursor starts now, so the old backlog is not a badge. */
function stampUnseenCommunityRooms(routes, accountSeen) {
    const seenAt = Date.now();
    (routes || []).forEach((route) => {
        const id = route?.id;
        if (!id) return;
        const remote = accountSeen ? accountSeen[id] : null;
        const cursor = communityUnreadCursor(safeStorage.getItem(unreadSeenKey(id)), remote);
        if (cursor.established) return;
        void markCommunityRouteSeen(id, { seenAt, force: true });
    });
}

function seenCursorForRoute(routeId) {
    const remote = accountSeenCache.map ? accountSeenCache.map[routeId] : null;
    const cursor = communityUnreadCursor(safeStorage.getItem(unreadSeenKey(routeId)), remote);
    return cursor.established ? cursor.lastSeen : 0;
}

function detectedCommunityUnread(routeId, seen) {
    if ((Number(cachedUnreadByRoute[routeId]) || 0) > 0) return true;
    if (!(seen > 0)) return false;
    return readRoomCache(routeId).some((post) => postCarriesUnread(post, myCommunityUid(), seen));
}

function prepareCommunityOpen(routeId) {
    if (communityFeedIsOpen() && routeId) {
        const remote = accountSeenCache.map ? accountSeenCache.map[routeId] : null;
        const cursor = communityUnreadCursor(safeStorage.getItem(unreadSeenKey(routeId)), remote);
        if (!cursor.established) {
            void markCommunityRouteSeen(routeId, { seenAt: Date.now(), force: true });
        }
    }
    const seen = seenCursorForRoute(routeId);
    const anchor = communityOpenAnchor;
    if (!anchor || anchor.routeId !== routeId) {
        beginCommunityOpenAnchor(routeId);
        if (communityOpenAnchor) communityOpenAnchor.seen = seen;
        return;
    }
    anchor.seen = seen;
    if (!detectedCommunityUnread(routeId, seen)) return;
    anchor.placed = false;
    anchor.taken = false;
    anchor.mode = 'latest';
    anchor.scrollTop = 0;
    communityUnreadBanner = null;
    communityHoldPost = null;
    communityFeedPinned = false;
}

let lastCommunityWarmAt = 0;

/**
 * Kept so startup does not download a room. The badge reads community_index.
 * Message text waits until that room is opened.
 */
function warmLastCommunityRoom() {
    if (lastCommunityWarmAt) return;
    lastCommunityWarmAt = 0;
}

export function preloadCommunityRoom(routeId) {
    if (typeof document === 'undefined') return Promise.resolve();
    if (safeStorage.getItem('activeTab') === 'community') return Promise.resolve();
    const id = resolveCommunityRoute(routeId || getLastCommunityRoom() || $currentRouteId.get() || '');
    if (!id || !communityRoomAllowed(id)) return Promise.resolve();
    if (communityPreloadReady === id && postsListenRouteId === id && postsSnapSeen) return Promise.resolve();
    if (communityPreloadFlight?.routeId === id) return communityPreloadFlight.promise;
    communityPreloadRoute = id;
    const promise = renderCommunityFeed(id)
        .then(() => refreshCommunityUnreadBadge())
        .catch(() => {})
        .finally(() => {
            if (communityPreloadFlight?.routeId === id) communityPreloadFlight = null;
        });
    communityPreloadFlight = { routeId: id, promise };
    return promise;
}

export async function renderCommunityFeed(routeId = $currentRouteId.get(), opts = {}) {
    const listEl = document.getElementById('community-feed-list');
    const emptyEl = document.getElementById('community-feed-empty');
    const titleEl = document.getElementById('community-route-title');
    if (!listEl) return;
    if (communityFeedIsOpen() && routeId && communityOpenAnchor?.routeId && communityOpenAnchor.routeId !== routeId) {
        stopRealtimePosts();
        if (!paintCachedRoomNow(routeId)) armCommunityParking();
    } else if (communityFeedIsOpen() && routeId) {
        paintCachedRoomNow(routeId);
    }
    try { await fetchFeatures(); } catch { /* defaults */ }
    if (!communityRoomAllowed(routeId)) routeId = resolveCommunityRoute('');
    else routeId = resolveCommunityRoute(routeId);
    if (!routeId) {
        if (titleEl) titleEl.textContent = 'Community';
        listEl.innerHTML = `<p class="text-xs text-gray-400 text-center py-8">No community is open for this region.</p>`;
        if (emptyEl) emptyEl.classList.add('hidden');
        if (communityFeedIsOpen()) communityFeedScroller()?.classList.remove('is-parking');
        setCommunityRoomLoading(false);
        return;
    }
    if (!opts.owner && communityRenderJob?.routeId === routeId && !opts.forceRest) {
        await communityRenderJob.promise;
        finishCommunityRender(routeId);
        return;
    }

    let releaseRender = () => {};
    const renderGate = new Promise((resolve) => { releaseRender = resolve; });
    communityRenderJob = { routeId, promise: renderGate };
    try {
        await renderCommunityFeedNow(routeId, opts, { listEl, emptyEl, titleEl });
    } finally {
        finishCommunityRender(routeId);
        releaseRender();
        if (communityRenderJob?.promise === renderGate) communityRenderJob = null;
    }
}

async function renderCommunityFeedNow(routeId, opts, els) {
    const { listEl, emptyEl, titleEl } = els;
    if (titleEl) titleEl.textContent = routeLabel(routeId);
    paintCategoryFilters();
    if (communityFeedIsOpen() && communityOpenAnchor?.routeId !== routeId) armCommunityParking();
    const sameRoom = communityOpenAnchor?.routeId === routeId && !opts.forceRest;
    if (!feedSilentRepaint && !sameRoom) beginCommunityOpenAnchor(routeId);

    const forceRest = !!opts.forceRest;
    const stored = !feedSilentRepaint && !sameRoom ? readRoomCache(routeId) : [];
    if (stored.length) {
        cachedFeedPosts = mergeOverlayPosts(routeId, stored);
        communityFeedPinned = !unreadBannerFor(routeId, cachedFeedPosts);
        applyFeedFilter(routeId);
        if (communityFeedIsOpen()) revealCommunityOpen(routeId);
    } else if (!feedSilentRepaint && !sameRoom) {
        cachedFeedPosts = [];
        communityFeedPinned = true;
        listEl.innerHTML = `<p class="text-xs text-gray-400 text-center py-8 animate-pulse">Loading feed…</p>`;
        if (emptyEl) emptyEl.classList.add('hidden');
    }

    const acct = $account.get();
    const seenReady = accountSeenCache.uid === (acct?.uid || '') && accountSeenCache.map;
    if (!feedSilentRepaint && !sameRoom && acct?.status === 'signed-in' && acct.uid && !seenReady) {
        try { await readAccountCommunitySeen(); } catch { /* the phone cursor still opens the room */ }
        if (communityOpenAnchor?.routeId === routeId && !communityOpenAnchor.placed) {
            const remote = accountSeenCache.map ? accountSeenCache.map[routeId] : null;
            const cursor = communityUnreadCursor(safeStorage.getItem(unreadSeenKey(routeId)), remote);
            const seen = cursor.established ? cursor.lastSeen : 0;
            if (seen !== communityOpenAnchor.seen) {
                communityOpenAnchor.seen = seen;
                communityUnreadBanner = null;
                communityOpenAnchor.placed = false;
                communityOpenAnchor.taken = false;
                applyFeedFilter(routeId);
            }
        }
    }

    // An offline phone must not wait on the live window, and an empty result is
    // not proof the room has no messages.
    if (communityIsOffline()) {
        if (!cachedFeedPosts.length) applyFeedFilter(routeId);
        return;
    }
    if (stored.length) armCommunityFetchToast(routeId);

    // Prefer the live window. A second REST download of the same posts is skipped
    // once that snapshot has arrived.
    if (!forceRest) {
        const live = await startRealtimePosts(routeId);
        if (live) {
            const saw = await postsReady;
            if (saw && postsSnapSeen && postsListenRouteId === routeId) {
                clearCommunityFetchToast();
                startRealtimeReactions(routeId);
                return;
            }
        }
    }

    stopRealtimePosts();
    const posts = await fetchRoutePosts(routeId);
    if (!Array.isArray(posts)) {
        if (!cachedFeedPosts.length) applyFeedFilter(routeId);
        return;
    }
    cachedFeedPosts = posts;
    startRealtimeReactions(routeId);
    const reactionsMap = await fetchPostReactions(routeId, posts.map((p) => p.postId));
    cachedReactionsByPost = reactionsMap && typeof reactionsMap === 'object' ? reactionsMap : {};
    communityRoomSynced = routeId;
    clearCommunityFetchToast();
    applyFeedFilter(routeId);
}

function syncCommunityRoutePicker(routeId) {
    const routeSel = document.getElementById('community-route-select');
    const display = document.getElementById('community-route-display');
    const list = document.getElementById('community-route-list');
    if (!routeSel) return;

    const routes = regionCommunityRoutes();
    let activeId = resolveCommunityRoute(routeId || routeSel.value || $currentRouteId.get() || '');

    routeSel.innerHTML = routes.map((r) =>
        `<option value="${r.id}" ${r.id === activeId ? 'selected' : ''}>${escapeHTML(formatRouteDisplayName(r.name || r.id))}</option>`
    ).join('') || '<option value="">No routes</option>';

    if (activeId) routeSel.value = activeId;

    const label = formatRouteDisplayName(ROUTES[routeSel.value]?.name || routeSel.value || 'Select route');
    if (display) display.textContent = label;
    const openId = paintedCommunityRouteId && routeSel.value === paintedCommunityRouteId ? routeSel.value : '';
    const triggerUnread = document.getElementById('community-route-unread');
    if (triggerUnread) {
        const otherRooms = Object.entries(cachedUnreadByRoute)
            .filter(([id, n]) => n > 0 && id !== openId);
        const other = otherRooms.reduce((sum, [, n]) => sum + n, 0);
        const otherCapped = otherRooms.some(([id]) => cachedUnreadCappedByRoute[id]);
        if (other > 0) {
            triggerUnread.classList.remove('hidden');
            triggerUnread.textContent = other > 99 ? '99+' : (otherCapped ? `${other}+` : String(other));
        } else {
            triggerUnread.classList.add('hidden');
            triggerUnread.textContent = '0';
        }
    }

    if (list) {
        const allRoutes = [...routes];
        list.innerHTML = allRoutes.map((r) => {
            const selected = r.id === routeSel.value;
            const unread = r.id === openId ? 0 : (cachedUnreadByRoute[r.id] || 0);
            const unreadLabel = unread > 99 ? '99+' : (cachedUnreadCappedByRoute[r.id] ? `${unread}+` : String(unread));
            const unreadHtml = unread > 0
                ? `<span class="community-room-unread">${unreadLabel}</span>`
                : '';
            return `<li role="option" data-route-id="${escapeHTML(r.id)}" aria-selected="${selected ? 'true' : 'false'}" class="px-3.5 py-3 text-sm font-bold cursor-pointer transition-colors border-b border-gray-100 dark:border-gray-700 last:border-0 flex items-center gap-2 ${
                selected
                    ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700'
            }"><span class="min-w-0 flex-1 truncate" data-route-raw="${escapeHTML(r.name || r.id)}">${escapeHTML(formatRouteDisplayName(r.name || r.id))}</span>${unreadHtml}</li>`;
        }).join('') || `<li class="px-3.5 py-3 text-sm text-gray-400">No routes</li>`;
    }
    requestAnimationFrame(() => fitCommunityRouteLabels());
}

function setCommunityRouteListOpen(open) {
    const list = document.getElementById('community-route-list');
    const chevron = document.getElementById('community-route-chevron');
    const trigger = document.getElementById('community-route-trigger');
    const wrap = document.getElementById('community-route-dropdown');
    if (!list) return;
    list.classList.toggle('hidden', !open);
    wrap?.classList.toggle('is-open', open);
    document.querySelector('.community-route-row')?.classList.toggle('is-open', open);
    const hint = document.getElementById('community-guest-hint');
    if (hint && !hint.classList.contains('hidden')) {
        hint.style.visibility = open ? 'hidden' : '';
    }
    if (chevron) chevron.classList.toggle('rotate-180', open);
    if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
        requestAnimationFrame(() => {
            fitCommunityRouteLabels();
            paintCommunityRouteMore();
        });
    } else {
        list.classList.remove('has-more-below');
    }
}

function paintCommunityRouteMore() {
    const list = document.getElementById('community-route-list');
    if (!list || list.classList.contains('hidden')) return;
    const more = list.scrollHeight - list.clientHeight - list.scrollTop > 6;
    list.classList.toggle('has-more-below', more);
}

const KIND_PLACEHOLDER = 'Please be kind and respectful.';
const COMPOSER_DRAFT_KEY = 'ntCommunityComposerDraft';

function rememberComposerDraft(value) {
    const text = String(value ?? '');
    if (text) safeStorage.setItem(COMPOSER_DRAFT_KEY, text);
    else safeStorage.removeItem(COMPOSER_DRAFT_KEY);
}

function fitCommunityComposer(el) {
    if (!el) return;
    const cap = 160;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, 60), cap);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > cap + 2 ? 'auto' : 'hidden';
    const end = el.selectionEnd ?? el.value.length;
    if (el.style.overflowY === 'auto' && end >= el.value.length - 1) el.scrollTop = el.scrollHeight;
}

function restoreComposerDraft(composer) {
    const el = composer || document.getElementById('community-composer');
    if (!el || el.value) return;
    const saved = safeStorage.getItem(COMPOSER_DRAFT_KEY) || '';
    if (!saved) return;
    el.value = saved;
    fitCommunityComposer(el);
}

function keepComposerText(composer) {
    const el = composer || document.getElementById('community-composer');
    const typed = el?.value || '';
    if (typed) rememberComposerDraft(typed);
    return () => {
        if (!el) {
            restoreComposerDraft();
            return;
        }
        if (typed && el.value !== typed) el.value = typed;
        if (el.value) rememberComposerDraft(el.value);
    };
}

const ACCOUNT_POST_PROMPT = {
    title: 'Only signed-in users can post',
    body: 'Would you like to quickly create a Next Train account so you can post and open more features?',
};

function posterDisplaySrc(url) {
    const path = String(url || '');
    if (path.startsWith('/') && typeof window.withBase === 'function') return window.withBase(path);
    return path;
}

function paintAdminAttachPreview() {
    const box = document.getElementById('community-attach-preview');
    if (!box) return;
    const images = adminImages.map((url) => {
        const raw = escapeHTML(url);
        const src = escapeHTML(posterDisplaySrc(url));
        return `<div class="community-attach-thumb"><button type="button" class="community-attach-thumb-open" data-attach-open="${raw}" data-alert-ready="1" aria-label="View attachment"><img src="${src}" alt="" draggable="false"></button><button type="button" class="community-attach-thumb-x" data-remove-image="${raw}" aria-label="Remove attachment"><span aria-hidden="true">×</span></button></div>`;
    }).join('');
    const link = adminLinkUrl
        ? `<button type="button" class="community-attach-chip" data-remove-link="1">${escapeHTML(adminLinkUrl.replace(/^https:\/\//, '').slice(0, 42))} <span aria-hidden="true">×</span></button>`
        : '';
    box.innerHTML = `${images}${link}`;
}

let suggestToken = 0;
let suggestBoundRoute = '';

function dismissCommunitySuggest() {
    suggestToken += 1;
    suggestBoundRoute = '';
    document.getElementById('community-suggest-halt')?.classList.add('hidden');
    document.getElementById('community-suggest-status')?.classList.add('hidden');
    const context = document.getElementById('community-suggest-context');
    if (context) context.value = '';
    syncCommunityCopilot();
}

/** Drop the suggestion card and an edit aimed at the room being left. */
function releaseCommunityRoomChrome(nextRouteId) {
    const next = String(nextRouteId || '');
    if (!suggestBoundRoute || suggestBoundRoute !== next) dismissCommunitySuggest();
    if (communityEditTarget?.routeId && communityEditTarget.routeId !== next) clearCommunityEdit();
    if (unreadHoldRoute && unreadHoldRoute !== next) unreadHoldRoute = '';
}

function syncCommunityCopilot() {
    const box = document.getElementById('community-copilot');
    if (!box) return;
    const visible = (id) => {
        const el = document.getElementById(id);
        return !!(el && !el.classList.contains('hidden'));
    };
    const show = isAdminAuthed() && (visible('community-suggest-halt') || visible('community-suggest-status'));
    box.classList.toggle('hidden', !show);
}

function setCommunityGuideReady(on) {
    document.getElementById('community-guide-open')?.classList.toggle('hidden', !on);
    syncCommunityCopilot();
}

const CHAR_HINT_REMAINING = 400;

function paintCommunityCharHint() {
    const el = document.getElementById('community-char-hint');
    const composer = document.getElementById('community-composer');
    if (!el || !composer) return;
    const max = isAdminAuthed() ? COMMUNITY_ADMIN_BODY_MAX : BODY_MAX;
    const left = max - String(composer.value || '').length;
    const postBtn = document.getElementById('community-post-btn');
    if (postBtn && !communityPostBusy) postBtn.disabled = left < 0;
    if (left > CHAR_HINT_REMAINING) {
        el.hidden = true;
        el.textContent = '';
        el.classList.remove('is-over');
        return;
    }
    el.hidden = false;
    el.classList.toggle('is-over', left < 0);
    el.textContent = left < 0
        ? 'Over the limit. Shorten it or it will not send.'
        : `${left} characters left`;
}

function syncComposerSpeak() {
    const composer = document.getElementById('community-composer');
    const words = String(composer?.value || '').trim();
    const show = isAdminAuthed() && words.length > 0;
    document.getElementById('community-composer-speak')?.classList.toggle('hidden', !show);
    document.getElementById('community-composer-write')?.classList.toggle('hidden', !show);
}

function syncComposerChrome() {
    const composer = document.getElementById('community-composer');
    if (!composer) return;
    composer.disabled = false;
    const operator = isAdminAuthed();
    composer.maxLength = COMPOSER_HOLD_MAX;
    document.getElementById('community-attach-btn')?.classList.toggle('hidden', !operator);
    syncCommunityCopilot();
    restoreComposerDraft(composer);
    syncComposerSpeak();
    paintCommunityCharHint();
    if (document.activeElement === composer) composer.placeholder = '';
    else composer.placeholder = KIND_PLACEHOLDER;
    paintAdminAttachPreview();
}

async function fillCommunityPosterGrid() {
    const grid = document.getElementById('community-poster-grid');
    if (!grid || grid.dataset.loaded === '1') return;
    try {
        const base = typeof window.withBase === 'function' ? window.withBase('/images/alerts/manifest.json') : '/images/alerts/manifest.json';
        const res = await fetch(base);
        if (!res.ok) return;
        const data = await res.json();
        const posters = Array.isArray(data?.posters) ? data.posters : [];
        grid.innerHTML = posters.map((p) => {
            const file = String(p?.file || '').trim();
            if (!file || !/^[A-Za-z0-9._-]+$/.test(file)) return '';
            const path = `/images/alerts/${file}`;
            const label = String(p.label || file);
            return `<button type="button" class="community-poster-tile" data-poster-url="${escapeHTML(path)}" aria-label="${escapeHTML(label)}"><img src="${escapeHTML(posterDisplaySrc(path))}" alt="" draggable="false"><span>${escapeHTML(label)}</span></button>`;
        }).join('');
        grid.dataset.loaded = '1';
    } catch {
        /* the image address field still works */
    }
}

function communityImageAlreadyStored(url) {
    const clean = sanitizeCommunityImageUrl(url);
    if (!clean) return false;
    if (clean.startsWith('/images/')) return true;
    try {
        const parsed = new URL(clean);
        const host = parsed.hostname.toLowerCase();
        const ours = host === 'nexttrain-community.enock.workers.dev'
            || /^nexttrain-community\.[a-z0-9-]+\.workers\.dev$/.test(host);
        return ours && (parsed.pathname.startsWith('/community-images/') || parsed.pathname.startsWith('/alerts/'));
    } catch {
        return false;
    }
}

async function attachCommunityDocument(file) {
    const label = sanitizeDocumentLabel(file?.name) || 'Document';
    const token = await ensureAuthToken();
    if (!token) {
        showToast('Sign in again to attach that file.', 'error');
        return;
    }
    try {
        const named = await uploadPublicDocument(file, {
            token,
            workerBase: communityWorkerBase(),
            target: 'community',
            label,
        });
        const composer = document.getElementById('community-composer');
        if (composer) {
            const next = composer.value ? `${composer.value.replace(/\s+$/, '')}\n${named}` : named;
            composer.value = next;
            composer.dispatchEvent(new Event('input', { bubbles: true }));
        }
        showToast(`${label} attached.`, 'success');
    } catch (err) {
        showToast(err?.message || 'Could not attach that file.', 'error');
    }
}

async function uploadCommunityPhoto(file) {
    if (!file) return '';
    if (file.size > 4 * 1024 * 1024) {
        showToast('Photo is too large. Max 4MB.', 'error');
        return '';
    }
    const token = await ensureAuthToken();
    if (!token) {
        showToast('Sign in again to add a photo.', 'error');
        return '';
    }
    const res = await fetch(`${communityWorkerBase().replace(/\/$/, '')}/community/image`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
        showToast(data.error || 'Could not store that photo.', 'error');
        return '';
    }
    return data.url;
}

async function importCommunityPhoto(raw) {
    const token = await ensureAuthToken();
    if (!token) {
        showToast('Sign in again to add a photo.', 'error');
        return '';
    }
    const res = await fetch(`${communityWorkerBase().replace(/\/$/, '')}/community/image-from-url`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: raw }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
        showToast(data.error || 'Could not store that photo.', 'error');
        return '';
    }
    return data.url;
}

function addAdminImage(raw) {
    const url = sanitizeCommunityImageUrl(raw);
    if (!url) {
        showToast('Use a public image address, or a service alert poster.', 'error');
        return false;
    }
    if (adminImages.includes(url)) return true;
    if (adminImages.length >= COMMUNITY_ADMIN_IMAGE_MAX) {
        showToast(`Maximum ${COMMUNITY_ADMIN_IMAGE_MAX} images on one message.`, 'warning');
        return false;
    }
    adminImages.push(url);
    paintAdminAttachPreview();
    return true;
}

async function addAdminAddress(raw) {
    const value = String(raw || '').trim();
    if (!value) return;
    if (sanitizeCommunityImageUrl(value)) {
        const stored = communityImageAlreadyStored(value) ? value : await importCommunityPhoto(value);
        if (stored) addAdminImage(stored);
        return;
    }
    const link = sanitizeCommunityLinkUrl(value);
    if (!link) {
        showToast('Use a full https link.', 'error');
        return;
    }
    adminLinkUrl = link;
    paintAdminAttachPreview();
    scheduleCommunityLinkPreview();
}

function clearCommunityComposerPreview() {
    adminPreviewEpoch += 1;
    clearTimeout(adminPreviewTimer);
    adminComposerPreview = null;
    adminPreviewClearedUrl = '';
    const slot = document.getElementById('community-link-preview');
    if (slot) slot.innerHTML = '';
}

function closeCommunityAttach() {
    const modal = document.getElementById('community-attach-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    const url = document.getElementById('community-attach-url');
    if (url && document.activeElement === url) url.blur();
}
if (typeof window !== 'undefined') window.__ntCloseCommunityAttach = closeCommunityAttach;

function communityPreviewUrl() {
    const composer = document.getElementById('community-composer');
    const blob = `${composer?.value || ''}\n${adminLinkUrl || ''}`;
    const found = blob.match(/https?:\/\/[^\s<>"']+/gi) || [];
    for (const raw of found) {
        const url = raw.replace(/[),.;]+$/, '');
        if (!/^https:\/\//i.test(url) || isOwnSiteUrl(url)) continue;
        return url;
    }
    return '';
}

function paintCommunityComposerPreview(preview) {
    const slot = document.getElementById('community-link-preview');
    if (!slot) return;
    const card = preview ? storedLinkPreviewMarkup(preview) : '';
    slot.innerHTML = card
        ? `<div class="nt-composer-preview">${card}<button type="button" class="nt-composer-x" data-community-preview-clear aria-label="Remove link preview">×</button></div>`
        : '';
}

function scheduleCommunityLinkPreview() {
    if (!isAdminAuthed()) return;
    clearTimeout(adminPreviewTimer);
    adminPreviewTimer = setTimeout(() => { void refreshCommunityLinkPreview(); }, 280);
}

async function refreshCommunityLinkPreview() {
    if (!isAdminAuthed()) return;
    const epoch = adminPreviewEpoch;
    const url = communityPreviewUrl();
    const slot = document.getElementById('community-link-preview');
    if (!slot) return;
    if (!url || url === adminPreviewClearedUrl) {
        adminComposerPreview = null;
        slot.innerHTML = '';
        return;
    }
    if (adminComposerPreview?.url === url && slot.querySelector('.nt-link-preview')) return;
    try {
        const preview = await fetchLinkPreview(url, REPLY_WORKER_URL);
        if (epoch !== adminPreviewEpoch) return;
        if (!preview?.url || preview.url !== communityPreviewUrl() || preview.url === adminPreviewClearedUrl) return;
        if (isOwnSiteUrl(preview.url)) return;
        adminComposerPreview = preview;
        paintCommunityComposerPreview(preview);
    } catch { /* the address stays in the message */ }
}

async function communityPostsSince(routeId, since) {
    const cached = (cachedFeedPosts || []).filter((p) => p && (Number(p.timestamp) || 0) >= since);
    try {
        const url = `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts.json?orderBy=%22timestamp%22&startAt=${since}&limitToLast=80`;
        const res = await fetch(url);
        if (!res.ok) return cached;
        const data = await res.json();
        const rows = data && typeof data === 'object' ? Object.values(data) : [];
        return rows.sort(compareCommunityPosts);
    } catch {
        return cached;
    }
}

async function suggestCommunityReply(focusPostId = '') {
    if (!isAdminAuthed()) return;
    const suggestRun = ++suggestToken;
    const composer = document.getElementById('community-composer');
    const errEl = document.getElementById('community-error');
    const routeId = document.getElementById('community-route-select')?.value || $currentRouteId.get();
    suggestBoundRoute = routeId || '';
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const loaded = routeId ? await communityPostsSince(routeId, since) : [];
    const focus = findCachedPost(focusPostId) || loaded.find((p) => p?.postId === focusPostId) || null;
    const adminAuthor = (p) => {
        const mine = $account.get()?.uid && p.uid === $account.get().uid;
        return !!(mine || ['enockelk@gmail.com', 'thandeka05nxumalo@gmail.com'].includes(String(p?.email || '').toLowerCase()));
    };
    // The held message is the only thing to answer. The rest of the room
    // was making Co-Pilot reply to older posts. One message, priority 10.
    let target = focus && !isCommunityTombstone(focus) ? focus : null;
    if (!target) {
        target = [...loaded].reverse().find((p) => p && !isCommunityTombstone(p) && (p.body || p.linkUrl) && !adminAuthor(p)) || null;
    }
    const spoken = `${target?.displayName || 'Passenger'}: ${target?.body || target?.linkUrl || ''}`;
    const thread = target
        ? [{
            from: adminAuthor(target) ? 'admin' : 'commuter',
            text: spoken,
            at: Number(target.timestamp) || 0,
        }]
        : [];
    const alertFiles = [];
    if (target) {
        const { alertShareRefsInText, loadSharedNotice } = await import('./share-chips.js');
        const { noticeQuotePlain } = await import('./feedback-quote.js');
        const { noticeMediaFiles } = await import('./reply-suggest.js');
        const refs = alertShareRefsInText(`${target.body || ''}\n${target.linkUrl || ''}`);
        for (const ref of refs) {
            const loaded = await loadSharedNotice(ref.source, ref.id);
            const plain = noticeQuotePlain(loaded?.notice);
            if (!plain) continue;
            const ended = loaded.ended ? '\nThis alert has expired.' : '';
            thread.unshift({
                from: 'admin',
                role: 'alert',
                text: `${plain}${ended}`,
                at: Number(loaded.notice?.postedAt || loaded.notice?.timestamp || 0) || 0,
            });
            noticeMediaFiles(loaded.notice).forEach((file) => {
                if (file?.url && !alertFiles.some((kept) => kept.url === file.url)) alertFiles.push(file);
            });
        }
    }
    if (!thread.length) {
        if (errEl) errEl.textContent = 'Nothing in this room to answer yet.';
        return;
    }
    const token = await ensureAuthToken();
    if (!token) {
        showToast('Sign in again to use Co-Pilot.', 'error');
        return;
    }
    const status = document.getElementById('community-suggest-status');
    const statusText = document.getElementById('community-suggest-status-text');
    const halt = document.getElementById('community-suggest-halt');
    const guideBtn = document.getElementById('community-guide-open');
    guideBtn?.classList.add('hidden');
    if (errEl) errEl.textContent = '';
    if (status && statusText) {
        status.classList.remove('hidden');
        statusText.textContent = 'Reading this message and writing a reply.';
        syncCommunityCopilot();
    }
    const guidance = [
        document.getElementById('community-guide-text')?.value || '',
        document.getElementById('community-suggest-context')?.value || '',
    ].map((part) => String(part || '').trim()).filter(Boolean).join('\n');
    const scheduleFact = communityScheduleFact(routeId, target?.body || target?.linkUrl || '', $schedules.get());
    const roomNote = [
        'PRIORITY: the held message. Answer only the single message in this thread. Do not answer any other message. One short reply an operator can post. No email sign-off.',
        scheduleFact ? `Schedule fact: ${scheduleFact}` : '',
    ].filter(Boolean).join('\n');
    try {
        const res = await fetch(`${REPLY_WORKER_URL}/suggest`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
                region: $userRegion.get() || 'GP',
                routeId,
                surface: 'community',
                note: guidance ? `${roomNote}\n\nOperator guidance for this draft:\n${guidance}` : roomNote,
                thread,
                files: alertFiles,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Co-Pilot could not draft a reply.');
        if (suggestRun !== suggestToken) return;
        if (data.action === 'halt') {
            const text = haltPanelText(data) || data.reason || 'Co-Pilot needs a fact before it can draft this.';
            const haltText = document.getElementById('community-suggest-halt-text');
            if (haltText) haltText.textContent = text;
            halt?.classList.remove('hidden');
            guideBtn?.classList.add('hidden');
            syncCommunityCopilot();
            return;
        }
        const draft = String(data.reply || '').trim();
        if (suggestRun !== suggestToken) return;
        if (!draft) {
            if (errEl) errEl.textContent = 'Co-Pilot returned an empty draft.';
            return;
        }
        halt?.classList.add('hidden');
        guideBtn?.classList.remove('hidden');
        syncCommunityCopilot();
        if (composer) {
            composer.value = draft.slice(0, COMPOSER_HOLD_MAX);
            fitCommunityComposer(composer);
            rememberComposerDraft(composer.value);
            composer.focus();
            if (draft.length > COMMUNITY_ADMIN_BODY_MAX && errEl) {
                errEl.textContent = communityTooLongMessage();
            }
            paintCommunityCharHint();
        }
    } catch (err) {
        showToast(err?.message || 'Co-Pilot could not draft a reply.', 'error');
    } finally {
        if (suggestRun === suggestToken) {
            status?.classList.add('hidden');
            syncCommunityCopilot();
        }
    }
}

export function openRouteCommunity(opts = {}) {
    void openRouteCommunityNow(opts);
}

/** SEO room handoff: guests can read, and the existing hint points them at sign-in. */
let seoCommunityGuestVisit = false;

function revealSeoCommunityGuestHint(guestHint) {
    if (!guestHint || typeof sessionStorage === 'undefined') return;
    try {
        if (sessionStorage.getItem('nt_community_from_seo') === '1') {
            seoCommunityGuestVisit = true;
            sessionStorage.removeItem('nt_community_from_seo');
        }
    } catch { return; }
    if (!seoCommunityGuestVisit || guestHintDismissedThisOpen || $account.get()?.status === 'signed-in') return;
    guestHint.classList.remove('hidden');
    if (guestHint.dataset.seoHintBound === '1') return;
    guestHint.dataset.seoHintBound = '1';
    const unsub = $account.subscribe((state) => {
        if (state?.status !== 'signed-in') return;
        guestHint.classList.add('hidden');
        try { unsub(); } catch { /* ignore */ }
    });
}

let publishedCommunityName = '';

/** Write this account's current name so older messages in every room pick it up. */
function publishOwnCommunityName() {
    const acct = $account.get();
    const name = String(acct?.displayName || '').trim();
    if (acct?.status !== 'signed-in' || !acct.uid || !name || name === publishedCommunityName) return;
    publishedCommunityName = name;
    import('./rider-marks.js')
        .then((m) => m.publishPublicProfile({ displayName: name }))
        .catch(() => { publishedCommunityName = ''; });
}

async function openRouteCommunityNow(opts = {}) {
    const requested = pendingCommunityFocus?.routeId || opts.routeId || getLastCommunityRoom() || $currentRouteId.get() || getPinnedRouteId() || '';
    const routeId = resolveCommunityRoute(requested);
    const routeSel = document.getElementById('community-route-select');
    const guestHint = document.getElementById('community-guest-hint');
    const errEl = document.getElementById('community-error');
    const titleEl = document.getElementById('community-route-title');

    if (routeId) setLastCommunityRoom(routeId);
    releaseCommunityRoomChrome(routeId);
    syncReplyDraftForRoute(routeId);
    syncCommunityRoutePicker(routeId);

    guestHintDismissedThisOpen = false;
    if (guestHint) guestHint.classList.add('hidden');
    syncComposerChrome();
    if (errEl) errEl.textContent = '';

    const activeRoute = routeSel?.value || routeId;
    if (titleEl) titleEl.textContent = routeLabel(activeRoute);
    if (activeRoute) {
        setLastCommunityRoom(activeRoute);
        syncReplyDraftForRoute(activeRoute);
    }

    // Ensure the Community view is showing (avoid re-entrancy loops)
    if (safeStorage.getItem('activeTab') !== 'community' && typeof window.switchTab === 'function') {
        window.switchTab('community');
        return;
    }

    revealSeoCommunityGuestHint(guestHint);
    prepareCommunityOpen(activeRoute);
    const warm = isCommunityWarm(activeRoute);
    const settled = communityOpenAnchor?.routeId === activeRoute && communityOpenAnchor.placed;
    if (settled) {
        revealCommunityOpen(activeRoute);
    } else if (warm) {
        applyFeedFilter(activeRoute);
        revealCommunityOpen(activeRoute);
    } else if (!paintCachedRoomNow(activeRoute)) {
        armCommunityParking();
    }

    publishOwnCommunityName();

    // The bottom bar already ticked. A second, longer buzz here made Community feel stronger than the other tabs.
    renderCommunityFeed(activeRoute);
    joinCommunityPresence(activeRoute);
    refreshCommunitySendMax().finally(() => paintCommunityQuotaHint());
    startQuotaHintWatch();
    try { await fetchFeatures(); } catch { /* defaults */ }
    if (activeRoute && !communityRoomAllowed(activeRoute) && safeStorage.getItem('activeTab') === 'community') {
        renderCommunityFeed(activeRoute);
    }
}

export function leaveCommunityRoom() {
    if (paintedCommunityRouteId) settleCommunityRoomSeen(paintedCommunityRouteId);
    dismissCommunitySuggest();
    leaveCommunityPresence();
    stopRealtimePosts();
    stopRealtimeReactions();
}

/** Stop the room listener when the app is backgrounded. Coming back does not preload the room. */
function bindCommunityVisibilityTeardown() {
    if (typeof document === 'undefined' || window.__ntCommunityVisBound) return;
    window.__ntCommunityVisBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            if (paintedCommunityRouteId) settleCommunityRoomSeen(paintedCommunityRouteId);
            stopRealtimePosts();
            leaveCommunityPresence();
            return;
        }
        if (safeStorage.getItem('activeTab') === 'community') {
            const routeSel = document.getElementById('community-route-select');
            const rid = resolveCommunityRoute(routeSel?.value || getLastCommunityRoom() || $currentRouteId.get());
            if (rid && communityRoomAllowed(rid)) {
                startRealtimePosts(rid);
                startRealtimeReactions(rid);
                joinCommunityPresence(rid);
            }
        }
    });
    if (!window.__ntCommunityNetBound) {
        window.__ntCommunityNetBound = true;
        window.addEventListener('offline', () => {
            if (safeStorage.getItem('activeTab') !== 'community' || cachedFeedPosts.length) return;
            const rid = document.getElementById('community-route-select')?.value || '';
            if (rid) applyFeedFilter(rid);
        });
        window.addEventListener('online', () => {
            if (safeStorage.getItem('activeTab') !== 'community') return;
            const rid = resolveCommunityRoute(document.getElementById('community-route-select')?.value || '');
            if (rid && communityRoomAllowed(rid)) renderCommunityFeed(rid);
        });
    }
}

let communityWaitCancel = null;

function paintCommunityQuotaHint() {
    const el = document.getElementById('community-quota-hint');
    if (!el) return;
    bindCommunityQuotaNote();
    const signed = $account.get().status === 'signed-in';
    if (!signed || isAdminAuthed()) {
        el.textContent = '';
        el.hidden = true;
        const note = document.getElementById('community-quota-note');
        if (note) note.hidden = true;
        return;
    }
    const limit = checkCommunityRateLimit();
    const left = Math.max(0, Number(limit.remaining) || 0);
    const note = document.getElementById('community-quota-note');
    if (left > 3) {
        el.textContent = '';
        el.hidden = true;
        if (note) note.hidden = true;
        return;
    }
    el.hidden = false;
    el.textContent = `${left} left`;
    if (!limit.ok && limit.reason === 'quota' && !communityWaitCancel) {
        paintCommunityWait(limit);
    }
}

function bindCommunityQuotaNote() {
    const btn = document.getElementById('community-quota-hint');
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
        const note = document.getElementById('community-quota-note');
        if (!note) return;
        const open = note.hidden;
        note.hidden = !open;
        if (!open) return;
        note.textContent = `Community is still being tried out. Each account can send ${communitySendMax} messages in 30 minutes. This is how many you have left.`;
    });
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindCommunityQuotaNote, { once: true });
    else bindCommunityQuotaNote();
}

function startQuotaHintWatch() {
    paintCommunityQuotaHint();
    if (quotaHintTimer) return;
    quotaHintTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (safeStorage.getItem('activeTab') !== 'community') return;
        paintCommunityQuotaHint();
    }, 10000);
}

function paintCommunityWait(limit) {
    const errEl = document.getElementById('community-error');
    const btn = document.getElementById('community-post-btn');
    if (communityWaitCancel) communityWaitCancel();
    communityWaitCancel = startRateLimitCountdown(errEl, limit.retryAfterMs || 20000, {
        reason: limit.reason || 'cooldown',
        onDone: () => {
            communityWaitCancel = null;
            if (btn) btn.disabled = false;
            if (errEl && /wait/i.test(errEl.textContent || '')) errEl.textContent = '';
            paintCommunityQuotaHint();
        },
    });
    if (btn) btn.disabled = true;
}

function liveModerateComposer() {
    const composer = document.getElementById('community-composer');
    const errEl = document.getElementById('community-error');
    const btn = document.getElementById('community-post-btn');
    if (!composer || !errEl) return;
    const safety = checkContentSafety(composer.value, { live: true });
    if (safety.verdict === 'block' && safety.reason !== 'url') {
        delete errEl.dataset.tone;
        errEl.textContent = safety.message;
        if (btn) btn.disabled = true;
        return;
    }
    if (btn && !communityWaitCancel) btn.disabled = false;
    if (errEl && (safety.reason === 'url' || safety.reason === 'profanity' || /allowed|swearing|links|Couldn't post/i.test(errEl.textContent || ''))) {
        errEl.textContent = '';
    }
}

let communityPostBusy = false;
let communityEditTarget = null;

const COMMUNITY_SEND_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>';

function setCommunitySendMode(mode) {
    const btn = document.getElementById('community-post-btn');
    if (!btn) return;
    const save = mode === 'save';
    btn.classList.toggle('is-save', save);
    btn.setAttribute('aria-label', save ? 'Save' : 'Send');
    if (save) {
        btn.textContent = 'Save';
        return;
    }
    if (btn.querySelector('svg')) return;
    btn.innerHTML = COMMUNITY_SEND_SVG;
}

function clearCommunityEdit() {
    communityEditTarget = null;
    setCommunitySendMode('post');
    const errEl = document.getElementById('community-error');
    if (errEl && errEl.textContent === 'Editing your message') {
        errEl.textContent = '';
        delete errEl.dataset.tone;
    }
}

function armCommunityEdit(post) {
    const composer = document.getElementById('community-composer');
    const errEl = document.getElementById('community-error');
    if (!composer || !post?.postId || !isAdminAuthed()) return;
    const acct = $account.get();
    if (acct?.uid !== post.uid) return;
    communityEditTarget = { routeId: post.routeId || document.getElementById('community-route-select')?.value || $currentRouteId.get(), postId: post.postId };
    composer.value = communityEditText(post);
    fitCommunityComposer(composer);
    rememberComposerDraft(composer.value);
    setCommunitySendMode('save');
    if (errEl) {
        errEl.dataset.tone = 'edit';
        errEl.textContent = 'Editing your message';
    }
    composer.focus();
}

async function handlePostSubmit() {
    if (communityPostBusy) return;
    communityPostBusy = true;
    try {
    const routeSel = document.getElementById('community-route-select');
    const composer = document.getElementById('community-composer');
    const errEl = document.getElementById('community-error');
    const btn = document.getElementById('community-post-btn');
    const routeId = routeSel?.value || $currentRouteId.get();
    const body = composer?.value || '';

    if (errEl) {
        errEl.textContent = '';
        delete errEl.dataset.tone;
    }
    if ($account.get().status !== 'signed-in') {
        if (btn) btn.disabled = false;
        const restore = keepComposerText(composer);
        await offerNextTrainAccount(ACCOUNT_POST_PROMPT);
        restore();
        return;
    }
    if (btn) btn.disabled = true;

    if (communityEditTarget && !isAdminAuthed()) clearCommunityEdit();
    if (communityEditTarget && isAdminAuthed()) {
        const editing = communityEditTarget;
        const text = String(body || '').trim();
        if (text.length < 2) {
            clearCommunityEdit();
            if (composer) {
                composer.value = '';
                composer.style.height = '';
            }
            rememberComposerDraft('');
            if (btn) {
                setCommunitySendMode('post');
                btn.disabled = false;
            }
            return;
        }
        const saved = await editCommunityMessage({ ...editing, body: text });
        if (!saved.ok) {
            const gone = /gone/i.test(saved.message || '');
            if (gone) {
                clearCommunityEdit();
                if (errEl) errEl.textContent = '';
                if (btn) {
                    setCommunitySendMode('post');
                    btn.disabled = false;
                }
                showToast('That message was removed. Post sends a new one.', 'info');
                return;
            }
            if (errEl) errEl.textContent = saved.message || 'Could not save that message.';
            if (btn) btn.disabled = false;
            return;
        }
        clearCommunityEdit();
        if (composer) {
            composer.value = '';
            composer.style.height = '';
        }
        rememberComposerDraft('');
        if (btn) {
            setCommunitySendMode('post');
            btn.disabled = false;
        }
        showToast('Message saved.', 'success');
        triggerHaptic();
        return;
    }

    const draft = body;
    const savedQuote = replyDraft;
    const savedImages = adminImages.slice();
    const savedLink = adminLinkUrl;
    const savedPreview = adminComposerPreview;
    let quoteCleared = false;
    let stagedId = '';
    let composerExtrasCleared = false;
    const restoreComposerExtras = () => {
        if (!composerExtrasCleared) return;
        adminImages.splice(0, adminImages.length, ...savedImages);
        adminLinkUrl = savedLink;
        adminComposerPreview = savedPreview;
        paintAdminAttachPreview();
        if (savedPreview) paintCommunityComposerPreview(savedPreview);
        composerExtrasCleared = false;
    };
    const result = await submitCommunityPost(body, routeId, {
        onStage(post) {
            stagedId = post.postId;
            if (composer) {
                composer.value = '';
                composer.style.height = '';
            }
            rememberComposerDraft('');
            clearReplyDraft();
            quoteCleared = true;
            adminImages.splice(0, adminImages.length);
            adminLinkUrl = '';
            clearCommunityComposerPreview();
            paintAdminAttachPreview();
            closeCommunityAttach();
            composerExtrasCleared = true;
            communityEasePostId = post.postId;
            communitySendHoldId = post.postId;
            communityFeedPinned = true;
            upsertOutgoingPost(post);
        },
    });
    paintCommunityQuotaHint();
    if (!result.ok) {
        traceCommunityFault(result.message || (result.needsAuth ? 'post failed. Sign in required' : 'post failed'));
        const failedId = result.postId || stagedId;
        if (failedId) dropOutgoingPost(routeId, failedId);
        restoreComposerExtras();
        if (composer && draft && !composer.value) {
            composer.value = draft;
            fitCommunityComposer(composer);
            rememberComposerDraft(draft);
        }
        if (quoteCleared && savedQuote && !replyDraft) restoreReplyDraft(savedQuote);
        if (errEl) errEl.textContent = result.needsAuth ? '' : (result.message || '');
        if (result.retryAfterMs) {
            paintCommunityWait(result);
        }
        if (btn) btn.disabled = false;
        if (result.needsAuth) {
            if ($account.get().status !== 'signed-in') {
                const restore = keepComposerText(composer);
                await offerNextTrainAccount(ACCOUNT_POST_PROMPT);
                restore();
            } else if (errEl) {
                errEl.textContent = result.message || 'Sign in again to post.';
            }
            if (btn) btn.disabled = false;
        }
        return;
    }

    const typedFlat = String(draft || '').replace(/\s+/g, ' ').trim();
    const sentFlat = String(result.post?.body || '').replace(/\s+/g, ' ').trim();
    const cutShort = !result.held && typedFlat.length > sentFlat.length && sentFlat.length > 0 && typedFlat.startsWith(sentFlat);
    if (cutShort) {
        const failedId = result.post?.postId || result.postId || stagedId;
        if (failedId) dropOutgoingPost(routeId, failedId);
        restoreComposerExtras();
        if (composer && draft) {
            composer.value = draft;
            fitCommunityComposer(composer);
            rememberComposerDraft(draft);
        }
        if (quoteCleared && savedQuote && !replyDraft) restoreReplyDraft(savedQuote);
        if (errEl) errEl.textContent = communityTooLongMessage();
        paintCommunityCharHint();
        if (btn) btn.disabled = false;
        return;
    }
    if (result.held) {
        const heldId = result.post?.postId || result.postId || stagedId;
        if (heldId) dropOutgoingPost(routeId, heldId);
    } else if (result.post) {
        upsertOutgoingPost({ ...result.post, pendingSend: false });
    }
    if (composer && composer.value) {
        composer.value = '';
        composer.style.height = '';
    }
    rememberComposerDraft('');
    setCommunityGuideReady(false);
    paintCommunityCharHint();
    clearReplyDraft();
    adminImages.splice(0, adminImages.length);
    adminLinkUrl = '';
    clearCommunityComposerPreview();
    paintAdminAttachPreview();
    signalCommunityTyping(routeId, false);
    if (result.held) {
        showToast(result.message || 'Held for review - it won’t show until an admin approves it.', 'info');
        if (errEl) errEl.textContent = result.message || 'Held for review. It won’t appear until approved.';
    } else {
        showToast('Posted to the route feed', 'success');
    }
    if (!result.held && !result.shadowSilenced) awardCommunityMarks({ detail: { routeId } });
    // Realtime listener will refresh; REST fallback still re-renders.
    // Own bubbles read live points, so repaint after the award either way.
    if (!postsListenRouteId || postsListenRouteId !== routeId) {
        await renderCommunityFeed(routeId);
    } else {
        applyFeedFilter(routeId);
    }
    if (btn) btn.disabled = false;
    paintCommunityQuotaHint();
    } finally {
        communitySendHoldId = '';
        communityPostBusy = false;
    }
}

async function expandReplies(postId, routeId, container) {
    container.classList.remove('hidden');
    container.innerHTML = `<p class="text-[10px] text-gray-400 py-1">Loading…</p>`;
    const replies = await fetchReplies(routeId, postId);

    const visibleReplies = replies.filter((r) => !communityHiddenForMe(r.replyId || r.postId));
    let html = visibleReplies.length
        ? visibleReplies.map((r) => {
            const parts = communityMediaParts(r);
            return `
            <div class="text-left">
              <p class="text-[10px] font-bold text-gray-600 dark:text-gray-300">${escapeHTML(r.displayName || 'Passenger')} · <span class="font-medium text-gray-400">${relativeTime(r.timestamp)}</span></p>
              ${parts.media}
              <p class="text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">${renderTextWithShareChips(parts.body)}</p>
            </div>`;
        }).join('')
        : `<p class="text-[11px] text-gray-400">No replies yet.</p>`;

    html += `
      <div class="pt-2 flex gap-2 items-start">
        <input type="text" maxlength="${COMPOSER_HOLD_MAX}" class="community-reply-input flex-1 p-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500" placeholder="Write a reply…" data-post-id="${escapeHTML(postId)}" />
        <button type="button" class="community-reply-send shrink-0 px-2.5 py-2 rounded-lg bg-blue-600 text-white text-[10px] font-bold disabled:opacity-50" data-post-id="${escapeHTML(postId)}" data-route="${escapeHTML(routeId)}">Reply</button>
      </div>`;
    container.innerHTML = html;
    hydrateAlertPosterImages(container);
    hydrateLinkPreviews(container, REPLY_WORKER_URL);
}

export function bindCommunityUi() {
    if (typeof document === 'undefined') return;
    bindCommunityNotices({
        authQuery,
        routeLabel,
        postSnippet: (postId) => String(findCachedPost(postId)?.body || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        clearFeedback: clearFeedbackReactionRows,
        openFeedback: (messageId) => { focusFeedbackReaction(messageId).catch(() => {}); },
        switchToCommunity: () => {
            if (typeof window.switchTab === 'function') window.switchTab('community');
        },
        openCommunity: (routeId, postId) => {
            queueCommunityFocus(routeId, postId);
            if (typeof window.switchTab === 'function') window.switchTab('community');
        },
        placeSheet: (sheet) => {
            placeSheetAboveNav(sheet);
            if (!sheet) return;
            sheet.style.height = 'auto';
            sheet.style.maxHeight = 'none';
        },
    });
    startCommunityUnreadWatch();
    if (window.__ntCommunityBound) return;
    window.__ntCommunityBound = true;
    warmLastCommunityRoom();
    bindCommunityVisibilityTeardown();
    import('./rider-marks.js').then((m) => m.paintCommunityMarksChip?.()).catch(() => {});
    $account.subscribe(() => {
        import('./rider-marks.js').then((m) => m.paintCommunityMarksChip?.()).catch(() => {});
    });

    const open = (e) => {
        e?.preventDefault?.();
        if (typeof window.switchTab === 'function') window.switchTab('community');
        else openRouteCommunity();
    };

    document.getElementById('route-community-open-btn')?.addEventListener('click', open);
    document.getElementById('sidenav-community-btn')?.addEventListener('click', () => {
        triggerHaptic();
        if (typeof window.closeAppHub === 'function') window.closeAppHub(true);
        setTimeout(() => {
            if (typeof window.switchTab === 'function') window.switchTab('community');
            else openRouteCommunity();
        }, 50);
    });

    document.getElementById('community-select-back')?.addEventListener('click', (e) => {
        e.preventDefault();
        clearCommunitySelection();
    });
    document.getElementById('community-deleted-sheet-close')?.addEventListener('click', (e) => {
        e.preventDefault();
        closeDeletedCommunitySheet();
    });
    document.getElementById('community-deleted-sheet')?.addEventListener('click', (e) => {
        if (e.target?.id === 'community-deleted-sheet') closeDeletedCommunitySheet();
    });
    document.getElementById('community-composer-write')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed()) return;
        try {
            if (typeof window.Admin?.openWriteAssist !== 'function') {
                const { ensureAdminLoaded } = await import('./admin-bridge.js');
                await ensureAdminLoaded();
            }
            window.Admin?.openWriteAssist?.('community-composer');
        } catch {
            showToast('Write could not open.', 'error');
        }
    });
    document.getElementById('community-composer-speak')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed()) return;
        const words = document.getElementById('community-composer')?.value || '';
        const state = typeof window.ntOperatorSpeechState === 'function' ? window.ntOperatorSpeechState() : 'idle';
        if (state === 'playing') {
            window.ntPauseOperatorSpeech?.();
            return;
        }
        if (state === 'paused') {
            window.ntResumeOperatorSpeech?.();
            return;
        }
        speakOperatorCopy(words, { archive: true }).then((result) => {
            if (result?.hidden) return;
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        });
    });
    document.getElementById('community-select-speak')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed()) return;
        const post = selectedCommunity?.post;
        if (!post) return;
        const state = typeof window.ntOperatorSpeechState === 'function' ? window.ntOperatorSpeechState() : 'idle';
        if (state === 'playing') {
            window.ntPauseOperatorSpeech?.();
            return;
        }
        if (state === 'paused') {
            window.ntResumeOperatorSpeech?.();
            return;
        }
        speakOperatorCopy(communityCaptionText(post), { archive: true }).then((result) => {
            if (result?.hidden) return;
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        });
    });
    document.getElementById('community-select-copy')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const post = selectedCommunity?.post;
        if (!post) return;
        const text = communityCaptionText(post);
        if (!text) return;
        const ok = await copyPlainText(text);
        if (ok) clearCommunitySelection();
    });
    document.getElementById('community-select-share')?.addEventListener('click', async (e) => {
        e.preventDefault();
        const post = selectedCommunity?.post;
        if (!post) return;
        const url = communityShareUrl(selectedCommunity.routeId, post.postId);
        if (typeof navigator.share === 'function') {
            try {
                await navigator.share({ url });
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
                try {
                    await navigator.share({ text: url });
                    return;
                } catch (err2) {
                    if (err2?.name === 'AbortError') return;
                }
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            showToast('Link copied', 'success');
        } catch {
            showToast('Could not share.', 'error');
        }
    });
    document.getElementById('community-select-menu-btn')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const menu = document.getElementById('community-select-menu');
        const opening = menu?.classList.contains('hidden');
        if (opening) closeReactionSheet();
        menu?.classList.toggle('hidden');
    });

    document.getElementById('community-post-btn')?.addEventListener('click', () => handlePostSubmit());
    document.getElementById('community-jump-latest')?.addEventListener('click', () => jumpCommunityToLatest());
    document.getElementById('community-suggest-again')?.addEventListener('click', () => { suggestCommunityReply(); });
    document.getElementById('community-composer')?.addEventListener('input', () => {
        paintCommunityCharHint();
        syncComposerSpeak();
        if (!document.getElementById('community-composer')?.value) setCommunityGuideReady(false);
    });
    const closeCommunityGuide = () => document.getElementById('community-guide-modal')?.classList.add('hidden');
    document.getElementById('community-guide-open')?.addEventListener('click', () => {
        document.getElementById('community-guide-modal')?.classList.remove('hidden');
    });
    document.getElementById('community-guide-close')?.addEventListener('click', closeCommunityGuide);
    document.getElementById('community-guide-cancel')?.addEventListener('click', closeCommunityGuide);
    document.getElementById('community-guide-modal')?.addEventListener('click', (event) => {
        if (event.target === event.currentTarget) closeCommunityGuide();
    });
    document.getElementById('community-guide-go')?.addEventListener('click', () => {
        const guide = document.getElementById('community-guide-text')?.value || '';
        const context = document.getElementById('community-suggest-context');
        if (context) context.value = guide;
        closeCommunityGuide();
        suggestCommunityReply();
    });
    document.getElementById('community-attach-btn')?.addEventListener('click', () => {
        const modal = document.getElementById('community-attach-modal');
        if (!modal || !isAdminAuthed()) return;
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        modal.classList.remove('hidden');
        placeSheetAboveNav(modal);
        requestAnimationFrame(() => placeSheetAboveNav(modal));
        fillCommunityPosterGrid();
    });
    document.getElementById('community-attach-modal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeCommunityAttach();
    });
    document.addEventListener('pointerdown', (e) => {
        const modal = document.getElementById('community-attach-modal');
        if (!modal || modal.classList.contains('hidden')) return;
        if (e.target.closest?.('#community-attach-tray, #community-attach-btn, #community-attach-file')) return;
        closeCommunityAttach();
    }, true);
    document.getElementById('community-attach-add')?.addEventListener('click', () => {
        const input = document.getElementById('community-attach-url');
        const value = input?.value || '';
        if (input) input.value = '';
        void addAdminAddress(value).then(() => {
            if (adminLinkUrl || adminImages.length) closeCommunityAttach();
        });
    });
    document.getElementById('community-attach-file')?.addEventListener('change', async (e) => {
        const input = e.target;
        const file = input.files?.[0];
        input.value = '';
        if (!file || !isAdminAuthed()) return;
        const sniffed = await sniffAttachmentFile(file);
        if (sniffed?.kind === 'pdf' || sniffed?.kind === 'word' || sniffed?.kind === 'excel' || sniffed?.kind === 'powerpoint') {
            await attachCommunityDocument(file);
            closeCommunityAttach();
            return;
        }
        const url = await uploadCommunityPhoto(file);
        if (url && addAdminImage(url)) closeCommunityAttach();
    });
    document.getElementById('community-attach-tray')?.addEventListener('click', (e) => {
        const tile = e.target.closest?.('[data-poster-url]');
        if (!tile) return;
        const value = tile.getAttribute('data-poster-url');
        if (value && addAdminImage(value)) closeCommunityAttach();
    });
    document.getElementById('community-attach-preview')?.addEventListener('click', (e) => {
        const image = e.target.closest?.('[data-remove-image]');
        if (image) {
            const url = image.getAttribute('data-remove-image');
            const idx = adminImages.indexOf(url);
            if (idx >= 0) adminImages.splice(idx, 1);
            paintAdminAttachPreview();
            return;
        }
        const open = e.target.closest?.('[data-attach-open]');
        if (open) {
            e.preventDefault();
            const src = open.getAttribute('data-attach-open') || '';
            if (src) openLightbox(src, open);
            return;
        }
        if (e.target.closest?.('[data-remove-link]')) {
            adminLinkUrl = '';
            paintAdminAttachPreview();
            scheduleCommunityLinkPreview();
        }
    });
    document.getElementById('community-link-preview')?.addEventListener('click', (e) => {
        if (!e.target.closest?.('[data-community-preview-clear]')) return;
        e.preventDefault();
        adminPreviewClearedUrl = adminComposerPreview?.url || communityPreviewUrl();
        adminComposerPreview = null;
        paintCommunityComposerPreview(null);
    });
    document.getElementById('community-suggest-dismiss')?.addEventListener('click', () => {
        dismissCommunitySuggest();
    });
    document.getElementById('community-route-select')?.addEventListener('change', (e) => {
        const rid = resolveCommunityRoute(e.target.value);
        if (!rid || !communityRoomAllowed(rid)) return;
        if (paintedCommunityRouteId && paintedCommunityRouteId !== rid) settleCommunityRoomSeen(paintedCommunityRouteId);
        releaseCommunityRoomChrome(rid);
        const titleEl = document.getElementById('community-route-title');
        if (titleEl) titleEl.textContent = routeLabel(rid);
        const display = document.getElementById('community-route-display');
        if (display) display.textContent = routeLabel(rid);
        setLastCommunityRoom(rid);
        syncReplyDraftForRoute(rid);
        renderCommunityFeed(rid);
        joinCommunityPresence(rid);
        paintCommunityQuotaHint();
    });
    document.getElementById('community-route-trigger')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const list = document.getElementById('community-route-list');
        const open = list?.classList.contains('hidden');
        setCommunityRouteListOpen(!!open);
    });
    document.getElementById('community-route-list')?.addEventListener('scroll', () => paintCommunityRouteMore(), { passive: true });
    document.getElementById('community-route-list')?.addEventListener('click', (e) => {
        const item = e.target.closest?.('[data-route-id]');
        if (!item) return;
        const rid = item.getAttribute('data-route-id');
        const routeSel = document.getElementById('community-route-select');
        if (routeSel && rid) {
            routeSel.value = rid;
            routeSel.dispatchEvent(new Event('change'));
        }
        setCommunityRouteListOpen(false);
        syncCommunityRoutePicker(rid);
    });
    document.addEventListener('pointerdown', (e) => {
        if (!e.target.closest?.('#community-route-dropdown')) {
            setCommunityRouteListOpen(false);
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            setCommunityRouteListOpen(false);
            closeCommunityAttach();
        }
    });
    window.addEventListener('resize', () => fitCommunityRouteLabels());
    document.getElementById('community-refresh-btn')?.addEventListener('click', async () => {
        const btn = document.getElementById('community-refresh-btn');
        const icon = btn?.querySelector('svg');
        icon?.classList.add('animate-spin');
        const rid = document.getElementById('community-route-select')?.value || $currentRouteId.get();
        try {
            await renderCommunityFeed(rid, { forceRest: true });
        } finally {
            icon?.classList.remove('animate-spin');
        }
    });
    document.getElementById('community-signin-cta')?.addEventListener('click', async () => {
        const composer = document.getElementById('community-composer');
        const restore = keepComposerText(composer);
        await offerNextTrainAccount(ACCOUNT_POST_PROMPT);
        restore();
    });
    document.getElementById('community-guest-hint-dismiss')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        guestHintDismissedThisOpen = true;
        document.getElementById('community-guest-hint')?.classList.add('hidden');
    });
    document.getElementById('community-reply-bar-clear')?.addEventListener('click', () => clearReplyDraft());

    import('./community-presence.js').then((m) => m.bindCommunityPresenceInfo?.()).catch(() => {});

    // Category filter chips removed from UI for now.

    let typingTimer = null;
    const composerEl = document.getElementById('community-composer');
    composerEl?.addEventListener('focus', () => {
        if ($account.get().status === 'signed-in') composerEl.placeholder = '';
    });
    composerEl?.addEventListener('blur', () => {
        syncComposerChrome($account.get().status === 'signed-in');
    });
    restoreComposerDraft(composerEl);
    bindKeyboardThread();
    const placeOpenSheets = () => {
        placeSheetAboveNav(document.getElementById('community-reactions-modal'));
        placeSheetAboveNav(document.getElementById('community-attach-modal'));
        const noticeSheet = document.getElementById('community-notice-sheet');
        placeSheetAboveNav(noticeSheet);
        if (noticeSheet && !noticeSheet.classList.contains('hidden')) {
            noticeSheet.style.height = 'auto';
            noticeSheet.style.maxHeight = 'none';
        }
    };
    window.visualViewport?.addEventListener('resize', placeOpenSheets, { passive: true });
    window.visualViewport?.addEventListener('scroll', placeOpenSheets, { passive: true });
    composerEl?.addEventListener('input', () => {
        rememberComposerDraft(composerEl.value);
        // Auto-grow with new lines (WhatsApp-style), capped
        fitCommunityComposer(composerEl);
        liveModerateComposer();
        paintCommunityQuotaHint();
        scheduleCommunityLinkPreview();

        const rid = document.getElementById('community-route-select')?.value || $currentRouteId.get();
        signalCommunityTyping(rid, true);
        if (typingTimer) clearTimeout(typingTimer);
        typingTimer = setTimeout(() => signalCommunityTyping(rid, false), 2500);
    });

    // Refresh guest/composer chrome when account changes
    window.__ntRefreshOperatorCommunity = () => {
        const routeId = document.getElementById('community-route-select')?.value
            || paintedCommunityRouteId
            || '';
        if (!routeId || !isAdminAuthed() || !cachedFeedPosts.length) return;
        accountVersionRetries = 0;
        cachedFeedPosts.forEach((post) => {
            const id = String(post?.postId || '');
            if (id && !cleanAppVersion(post?.appVersion)) messageVersionDone.delete(id);
        });
        queueAccountVersions(routeId, cachedFeedPosts);
        queueMessageVersions(routeId, cachedFeedPosts);
        applyFeedFilter(routeId);
    };
    window.addEventListener('accountchange', () => {
        if (safeStorage.getItem('activeTab') !== 'community') return;
        window.__ntRefreshOperatorCommunity?.();
        openRouteCommunity({ routeId: document.getElementById('community-route-select')?.value || $currentRouteId.get() });
    });

    document.addEventListener('pointerdown', (e) => {
        if (Date.now() < reactionGuardUntil) return;
        const sheet = document.getElementById('community-reaction-sheet');
        const menu = document.getElementById('community-select-menu');
        const bar = document.getElementById('community-select-bar');
        const trayOpen = !!(sheet && !sheet.classList.contains('hidden'));
        const menuOpen = !!(menu && !menu.classList.contains('hidden'));
        const selecting = !!(bar && !bar.classList.contains('hidden'));
        if (!trayOpen && !menuOpen && !selecting) return;
        if (e.target.closest?.('#community-reaction-sheet')) return;
        const reactionsModal = document.getElementById('community-reactions-modal');
        const inReactionsModal = !!(reactionsModal && !reactionsModal.classList.contains('hidden') && e.target.closest?.('#community-reactions-modal'));
        if (inReactionsModal) {
            if (trayOpen) closeReactionSheet();
            return;
        }
        if (e.target.closest?.('#community-select-bar, #community-select-menu, #community-delete-modal')) return;
        closeReactionSheet();
        menu?.classList.add('hidden');
        clearCommunitySelection();
    }, true);

    document.addEventListener('click', async (e) => {
        const t = e.target;
        if (t.closest?.('#community-delete-modal')) return;
        const versionChip = t.closest?.('.fb-version-chip, [data-admin-changelog]');
        if (versionChip) {
            e.preventDefault();
            e.stopPropagation();
            const { ensureAdminLoaded } = await import('./admin-bridge.js');
            const Admin = await ensureAdminLoaded();
            const version = versionChip.getAttribute('data-admin-changelog') || versionChip.textContent || '';
            Admin?.openAdminChangelogLookup?.(version, Admin.changelogContextFromEl?.(versionChip));
            return;
        }

        const avatarImg = t.closest?.('img');
        const inAvatar = avatarImg && avatarImg.closest?.('.community-avatar, .ut-avatar-photo');
        if (inAvatar && isAdminAuthed() && !t.closest?.('.cm-options-toggle, .cm-message-tools, .fb-version-chip, [data-admin-changelog]') && Date.now() >= reactionGuardUntil) {
            const src = avatarImg.getAttribute('data-full-photo') || highestCommunityPhotoUrl(avatarImg.getAttribute('src') || '');
            if (src) {
                e.preventDefault();
                e.stopPropagation();
                openLightbox(src);
                return;
            }
        }

        const profileHit = t.closest?.('#community-profile-card')
            ? null
            : t.closest?.('.community-avatar:not(.community-avatar-spacer), .community-bubble-name, [data-community-react-person]');
        if (profileHit && !t.closest?.('.cm-options-toggle, .cm-message-tools, .fb-version-chip, [data-admin-changelog]') && Date.now() >= reactionGuardUntil) {
            const person = t.closest?.('[data-community-react-person]');
            const row = t.closest?.('.community-post-row');
            const uid = person?.getAttribute('data-community-react-person') || row?.getAttribute('data-uid') || '';
            if (uid) {
                e.preventDefault();
                e.stopPropagation();
                openPublicProfileCard(uid);
                return;
            }
        }

        const seeMore = t.closest?.('[data-community-see-more]');
        if (seeMore) {
            e.preventDefault();
            e.stopPropagation();
            expandCommunitySeeMore(seeMore);
            return;
        }

        const quoteJump = t.closest?.('[data-quote-post]');
        if (quoteJump) {
            e.preventDefault();
            e.stopPropagation();
            jumpToQuotedCommunityPost(quoteJump.getAttribute('data-quote-post'));
            return;
        }

        const lightbox = t.closest?.('[data-alert-lightbox]');
        if (lightbox) {
            if (lightbox.dataset.ntPosterHeld === '1' || t.closest?.('[data-nt-gif-replay]')) return;
            if (Date.now() < reactionGuardUntil) return;
            e.preventDefault();
            const src = lightbox.getAttribute('data-alert-lightbox') || '';
            if (src) openLightbox(src, lightbox);
            return;
        }

        const photo = t.closest?.('.community-msg-photo, .community-msg-images img, .community-msg-images .nt-gif, .community-msg-images a');
        if (photo?.closest?.('.community-msg-images')) {
            if (t.closest?.('[data-nt-defer-src], [data-nt-gif-replay]')) return;
            if (Date.now() < reactionGuardUntil) return;
            e.preventDefault();
            const img = photo.tagName === 'IMG' ? photo : photo.querySelector('img');
            const src = img?.dataset?.ntGifSrc || img?.dataset?.ntGifPlay || img?.currentSrc || img?.getAttribute?.('src') || photo.getAttribute?.('href') || '';
            // The viewer treats a bare image as an unloaded poster and refuses
            // to open it. The button around the photo is the poster host.
            const host = img?.closest?.('.community-msg-photo') || img || photo;
            if (host?.setAttribute) host.setAttribute('data-alert-ready', '1');
            if (src) openLightbox(src, host);
            return;
        }

        const whoPill = t.closest?.('.community-reaction-who');
        if (whoPill) {
            e.preventDefault();
            openCommunityReactionsModal(whoPill.getAttribute('data-post-id'));
            return;
        }

        const selectedRow = t.closest?.('.community-post-row.is-selected');
        if (selectedRow?.closest('#mq-thread, #moderation-queue-panel')) return;
        if (selectedRow && !t.closest('button, a') && Date.now() >= reactionGuardUntil) {
            clearCommunitySelection();
            return;
        }

        const sheetReply = t.closest?.('.community-sheet-reply');
        if (sheetReply) {
            e.preventDefault();
            const target = communityActionTarget();
            closeReactionSheet();
            if (target.post) setReplyDraft(target.post, target.routeId);
            return;
        }

        const hideForMe = t.closest?.('#community-select-hide-me');
        if (hideForMe) {
            e.preventDefault();
            const target = communityActionTarget();
            const acct = $account.get();
            const ownMessage = !!(acct?.status === 'signed-in' && target.post?.uid && target.post.uid === acct.uid);
            const routeId = target.routeId || document.getElementById('community-route-select')?.value || '';
            if (!target.postId || ownMessage || acct?.status !== 'signed-in') return;
            rememberCommunityHidden(target.postId);
            clearCommunitySelection();
            if (routeId) applyFeedFilter(routeId);
            return;
        }

        const sheetReport = t.closest?.('.community-sheet-report');
        if (sheetReport) {
            e.preventDefault();
            const target = communityActionTarget();
            const acct = $account.get();
            const ownMessage = !!(acct?.status === 'signed-in' && target.post?.uid && target.post.uid === acct.uid);
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            if (!target.postId || ownMessage) return;
            const result = await submitModerationReport({
                type: 'message',
                routeId: target.routeId || document.getElementById('community-route-select')?.value || $currentRouteId.get(),
                targetPostId: target.postId,
                targetUid: target.uid,
                snippet: String(target.post?.body || '').slice(0, 80),
            });
            showToast(result.ok ? 'Thanks - report sent to moderation.' : (result.message || 'Report failed'), result.ok ? 'success' : 'error');
            if (result.ok) clearCommunitySelection();
            return;
        }

        const sheetDelete = t.closest?.('.community-sheet-delete');
        if (sheetDelete) {
            e.preventDefault();
            const target = communityActionTarget();
            const postId = target.postId || '';
            const routeId = target.routeId || '';
            const replyId = document.getElementById('community-reaction-sheet')?.dataset.replyId || '';
            const mode = sheetDelete.getAttribute('data-delete-mode') === 'purge' ? 'purge' : 'tombstone';
            const as = sheetDelete.getAttribute('data-delete-as') === 'author' ? 'author' : 'admin';
            if (as === 'admin' && !isAdminAuthed()) return;
            if (as === 'author') {
                const acct = $account.get();
                const ownMessage = !!(acct?.status === 'signed-in' && target.post?.uid && target.post.uid === acct.uid);
                if (!ownMessage || !authorDeleteOpen(target.post)) return;
            }
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            if (!routeId || !postId) return;
            const operator = isAdminAuthed();
            const ask = operator
                ? {
                    title: 'Delete this message?',
                    body: 'Delete leaves Deleted by an Admin. Remove completely takes the bubble away. Quotes people already made keep their text.',
                    confirmLabel: 'Delete',
                    purgeLabel: 'Remove completely',
                }
                : (mode === 'purge'
                    ? {
                        title: 'Remove this message?',
                        body: 'This takes the bubble away. Quotes people already made keep their text.',
                        confirmLabel: 'Remove',
                    }
                    : {
                        title: 'Delete this message?',
                        body: 'It will say Deleted message. Quotes people already made keep their text.',
                        confirmLabel: 'Delete',
                    });
            const choice = await askCommunityDelete(ask);
            if (!choice) return;
            const chosenMode = choice === 'purge' ? 'purge' : (mode === 'purge' && !operator ? 'purge' : 'tombstone');
            const chosenAs = operator ? 'admin' : as;
            clearCommunitySelection();
            try {
                await deleteCommunityMessage({ routeId, postId, replyId, mode: chosenMode, as: chosenAs });
            if (communityEditTarget?.postId === postId && !replyId) clearCommunityEdit();
                showToast(chosenMode === 'purge' ? 'Message removed.' : 'Message deleted.', 'success');
                triggerHaptic();
            } catch (err) {
                showToast(err?.message || 'Could not delete this message.', 'error');
            }
            return;
        }

        const sheetDeleted = t.closest?.('.community-sheet-deleted-view');
        if (sheetDeleted) {
            e.preventDefault();
            if (!isAdminAuthed()) return;
            const target = communityActionTarget();
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            void showDeletedCommunityMessage(target.post, target.routeId);
            return;
        }

        const sheetEdit = t.closest?.('.community-sheet-edit');
        if (sheetEdit) {
            e.preventDefault();
            if (!isAdminAuthed()) return;
            const focusId = communityActionTarget().postId || '';
            const post = findCachedPost(focusId);
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            if (post) armCommunityEdit(post);
            return;
        }

        const sheetUnread = t.closest?.('.community-sheet-unread');
        if (sheetUnread) {
            e.preventDefault();
            if (!isAdminAuthed()) return;
            const target = communityActionTarget();
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            const marked = await markCommunityMessageUnread(target.post, target.routeId);
            showToast(marked.ok ? 'Marked unread' : (marked.message || 'Could not mark unread'), marked.ok ? 'success' : 'error');
            return;
        }

        const sheetSuggest = t.closest?.('.community-sheet-suggest');
        if (sheetSuggest) {
            e.preventDefault();
            if (!isAdminAuthed()) return;
            const focusId = communityActionTarget().postId || '';
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            suggestCommunityReply(focusId);
            return;
        }

        const sheetLookup = t.closest?.('.community-sheet-lookup');
        if (sheetLookup) {
            e.preventDefault();
            if (!isAdminAuthed()) return;
            const target = communityActionTarget();
            const uid = target.uid || '';
            let email = target.email || '';
            let replyDeviceId = '';
            try {
                const q = await authQuery();
                if (!email && uid) {
                    const res = await fetch(`${DYNAMIC_BASE_URL}users/${encodeURIComponent(uid)}/email.json${q}`);
                    if (res.ok) {
                        const value = await res.json();
                        if (typeof value === 'string') email = value;
                    }
                }
                const messageId = target.post?.replyId || target.postId;
                if (target.routeId && messageId) {
                    const actRes = await fetch(`${DYNAMIC_BASE_URL}community_activity/${encodeURIComponent(target.routeId)}/${encodeURIComponent(messageId)}.json${q}`);
                    if (actRes.ok) {
                        const activity = await actRes.json();
                        if (activity && typeof activity === 'object') {
                            if (!email && typeof activity.email === 'string') email = activity.email;
                            if (typeof activity.deviceId === 'string') replyDeviceId = activity.deviceId;
                        }
                    }
                }
            } catch { /* the lookup still has the account id */ }
            closeReactionSheet();
            document.getElementById('community-select-menu')?.classList.add('hidden');
            const { ensureAdminLoaded, openDevHubUi } = await import('./admin-bridge.js');
            const Admin = await ensureAdminLoaded();
            if (!Admin) {
                showToast('Admin tools unavailable', 'error');
                return;
            }
            openDevHubUi();
            try { Admin.setupUserTrustManager?.(); } catch { /* ignore */ }
            setTimeout(() => {
                Admin.openUserTrustLookup?.({ uid: uid || replyDeviceId, email, deviceId: replyDeviceId });
            }, 80);
            return;
        }

        const reactBtn = t.closest?.('.community-react-btn');
        if (reactBtn) {
            e.preventDefault();
            triggerHaptic();
            const postId = reactBtn.getAttribute('data-post-id');
            const routeId = reactBtn.getAttribute('data-route');
            const emojiId = reactBtn.getAttribute('data-emoji');
            let result = await togglePostReaction(routeId, postId, emojiId);
            if (!result.ok && result.needsAuth) {
                await offerNextTrainAccount(ACCOUNT_POST_PROMPT);
                return;
            }
            if (!result.ok) {
                if (!result.needsAuth) showToast(result.message || 'Could not react', 'error');
                return;
            }
            clearCommunitySelection();
            const rid = document.getElementById('community-route-select')?.value || routeId;
            applyFeedFilter(rid);
            closeReactionSheet();
            const who = document.getElementById('community-reactions-modal');
            if (who && !who.classList.contains('hidden') && who.dataset.postId === String(postId)) {
                void paintCommunityReactionsModal(postId);
            }
            return;
        }

        const send = t.closest?.('.community-reply-send');
        if (send) {
            e.preventDefault();
            const postId = send.getAttribute('data-post-id');
            const routeId = send.getAttribute('data-route');
            const input = document.querySelector(`.community-reply-input[data-post-id="${postId}"]`);
            if ($account.get().status !== 'signed-in') {
                const typedReply = input?.value || '';
                const composer = document.getElementById('community-composer');
                if (typedReply && composer && !composer.value) {
                    composer.value = typedReply;
                    rememberComposerDraft(typedReply);
                }
                const restore = keepComposerText(composer);
                await offerNextTrainAccount(ACCOUNT_POST_PROMPT);
                restore();
                if (input && typedReply && input.isConnected && input.value !== typedReply) input.value = typedReply;
                return;
            }
            const result = await submitCommunityReply(postId, input?.value || '', routeId);
            paintCommunityQuotaHint();
            if (!result.ok) {
                if (result.needsAuth) {
                    traceCommunityFault('reply stopped. Sign in required');
                    return;
                }
                showToast(result.message || 'Reply failed', 'error');
                if (result.retryAfterMs) paintCommunityWait(result);
                return;
            }
            if (input) input.value = '';
            if (result.held) {
                showToast(result.message || 'Held for review - it won’t show until approved.', 'info');
                return;
            }
            if (!result.shadowSilenced) awardCommunityMarks({ detail: { routeId } });
            showToast('Reply posted', 'success');
            const box = document.querySelector(`.community-replies[data-replies-for="${postId}"]`);
            if (box) {
                box.dataset.loaded = '0';
                await expandReplies(postId, routeId, box);
                box.dataset.loaded = '1';
            }
        }
    });
}

if (typeof window !== 'undefined') {
    window.addEventListener('nt-features-updated', () => {
        if (safeStorage.getItem('activeTab') !== 'community') return;
        const routeId = document.getElementById('community-route-select')?.value || '';
        if (!routeId || isListedCommunityRoute(routeId)) return;
        if (!isCommunityOpenInRegion($userRegion.get())) return;
        openRouteCommunity();
    });
    window.addEventListener('ntdatasaver', () => {
        const view = document.getElementById('view-community');
        if (!view || view.classList.contains('hidden')) return;
        const routeId = document.getElementById('community-route-select')?.value || '';
        if (routeId) applyFeedFilter(routeId);
    });
    window.openRouteCommunity = openRouteCommunity;
    window.parkCommunityOpen = parkCommunityOpen;
    window.preloadCommunityRoom = preloadCommunityRoom;
    window.queueCommunityFocus = queueCommunityFocus;
    window.renderCommunityFeed = renderCommunityFeed;
    window.leaveCommunityRoom = leaveCommunityRoom;
}
