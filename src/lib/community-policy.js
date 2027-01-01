/**
 * Community cost and delete rules shared by the phone and the Worker.
 *
 * The phone listens to a fixed number of messages. Firebase bills Realtime
 * Database for bytes downloaded. limitToLast(N) is a count, so N messages is
 * the cap a phone can actually enforce. The database keeps the older messages
 * so Community Monitor can page through the full log. A badge, a preload, or
 * a public page must not poll that window. The badge reads community_index
 * timestamps only. Message text is fetched when that room is opened. Each
 * message is already capped at 4000 characters. The bubble folds at the same
 * length as an alert (See more...), so a real note is stored whole and a
 * pasted essay is not.
 */
import { ALERT_SEE_MORE_WINDOW, isNextTrainAlertImageHost, sanitizeInlineAlertImageUrl } from './alerts-feed.js';

/** Newest messages the worker keeps in one trim window. The database keeps the rest. */
export const COMMUNITY_BUCKET_DEPTH = 80;
/** Newest messages a phone fetches when a room opens. Older ones load on scroll up. */
export const COMMUNITY_OPEN_DEPTH = 20;
/** Timestamp rows the badge reads per room. Not the message text. A full window means the count may be higher. */
export const COMMUNITY_INDEX_LIMIT = 20;
/** Hard send cap. A normal message fits. A pasted essay does not. */
export const COMMUNITY_BODY_MAX = 4000;
export const COMMUNITY_ADMIN_BODY_MAX = 4000;
/** Same first window as an alert. Later taps reveal the same amount again. */
export const COMMUNITY_SEE_MORE_WINDOW = ALERT_SEE_MORE_WINDOW;

/** Collapsed length, matching how an alert counts its text. */
export function communityTextLength(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().length;
}

/**
 * Cut plain text for the bubble. Line breaks stay. The cut uses the same
 * collapsed-character count as an alert, then an ellipsis.
 */
export function clipCommunityText(text, limit) {
    const raw = String(text || '');
    const max = Math.max(0, Number(limit) || 0);
    if (communityTextLength(raw) <= max) return raw;
    let count = 0;
    let i = 0;
    let started = false;
    while (i < raw.length && count < max) {
        if (/\s/.test(raw[i])) {
            let j = i;
            while (j < raw.length && /\s/.test(raw[j])) j += 1;
            if (!started) {
                i = j;
                continue;
            }
            if (count + 1 > max) break;
            count += 1;
            i = j;
            continue;
        }
        count += 1;
        started = true;
        i += 1;
    }
    return `${raw.slice(0, i).replace(/\s+$/u, '')}…`;
}
/** Image addresses only. Bytes stay on the image host, not in the database. */
export const COMMUNITY_ADMIN_IMAGE_MAX = 4;

export const DELETED_MESSAGE = 'Deleted message';
export const DELETED_BY_ADMIN = 'Deleted by an Admin';

export function communityTombstoneLabel(by) {
    return by === 'admin' ? DELETED_BY_ADMIN : DELETED_MESSAGE;
}

export function isCommunityTombstone(post) {
    if (!post || typeof post !== 'object') return false;
    if (post.deleted === true) return true;
    const body = String(post.body || '');
    return body === DELETED_MESSAGE || body === DELETED_BY_ADMIN;
}

/**
 * One public timestamp row. No message text. A deleted, hidden, or held
 * message is left out so it cannot raise the badge.
 * replyToPostId is the parent post when this row is a reply.
 */
export function communityIndexRow(message, { replyToPostId = '' } = {}) {
    if (!message || typeof message !== 'object') return null;
    if (message.hidden === true || message.pendingReview === true || message.shadowOnly === true) return null;
    if (isCommunityTombstone(message)) return null;
    const t = Number(message.timestamp) || 0;
    const u = String(message.uid || '');
    if (!(t > 0) || !u) return null;
    const row = { t, u };
    const parent = String(replyToPostId || '').trim();
    if (parent) row.p = parent;
    return row;
}

/** How many indexed timestamps are newer than this phone's cursor, excluding its own. */
export function countCommunityIndexUnread(rows, myUid, lastSeen) {
    const seen = Number(lastSeen) || 0;
    let total = 0;
    Object.values(rows || {}).forEach((row) => {
        const t = Number(row?.t) || 0;
        if (!(t > seen)) return;
        if (myUid && row.u === myUid) return;
        total += 1;
    });
    return total;
}

/**
 * Fields to merge onto the one message being removed.
 * replyTo on every other message is a copy made when that person quoted,
 * and this patch does not mention those messages, so their quotes stay.
 */
export function communityTombstonePatch(by, now = Date.now()) {
    const actor = by === 'admin' ? 'admin' : 'author';
    return {
        body: communityTombstoneLabel(actor),
        deleted: true,
        deletedBy: actor,
        deletedAt: now,
        photoURL: null,
        attachments: null,
        linkUrl: null,
        replyTo: null,
    };
}

/**
 * Private copy of a message that is about to become a tombstone.
 * The public post is readable by everyone, so this record lives under
 * community_deleted and is not part of the tombstone patch.
 */
export function communityDeletedArchive(current, { actor, routeId, postId, replyId, now = Date.now() } = {}) {
    if (!current || typeof current !== 'object') return null;
    const body = String(current.body || '').slice(0, COMMUNITY_BODY_MAX);
    if (!body || body === DELETED_MESSAGE || body === DELETED_BY_ADMIN) return null;
    const uid = String(current.uid || '').slice(0, 128);
    const route = String(routeId || '').slice(0, 80);
    const post = String(postId || '').slice(0, 80);
    if (!uid || !route || !post) return null;
    const record = {
        body,
        uid,
        timestamp: Number(current.timestamp) || now,
        deletedAt: now,
        deletedBy: actor === 'admin' ? 'admin' : 'author',
        routeId: route,
        postId: post,
    };
    const name = String(current.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (name) record.displayName = name;
    const link = sanitizeCommunityLinkUrl(current.linkUrl);
    if (link) record.linkUrl = link.slice(0, 400);
    const reply = String(replyId || '').slice(0, 80);
    if (reply) record.replyId = reply;
    return record;
}

const COMMUNITY_BUCKET_IMAGE = /^\/community-images\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

/** A photo already stored in the community R2 bucket. Alert photos stay on /alerts/. */
export function sanitizeCommunityBucketImageUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    try {
        const parsed = new URL(raw);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
        if (!isNextTrainAlertImageHost(parsed.hostname)) return '';
        if (!COMMUNITY_BUCKET_IMAGE.test(parsed.pathname) || parsed.pathname.includes('..')) return '';
        return `${parsed.origin}${parsed.pathname}`;
    } catch {
        return '';
    }
}

export function sanitizeCommunityImageUrl(url) {
    const stored = sanitizeCommunityBucketImageUrl(url);
    if (stored) return stored;
    return sanitizeInlineAlertImageUrl(url);
}

export function sanitizeCommunityLinkUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return '';
    let parsed;
    try { parsed = new URL(clean); } catch { return ''; }
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    if (parsed.href.length > 400) return '';
    return parsed.href;
}

/** Operators only. Passengers get an empty list even if they send some. */
export function sanitizeCommunityAttachments(raw, { admin = false } = {}) {
    if (!admin) return [];
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    list.forEach((item) => {
        if (out.length >= COMMUNITY_ADMIN_IMAGE_MAX) return;
        const url = sanitizeCommunityImageUrl(typeof item === 'string' ? item : item?.url);
        if (!url || out.includes(url)) return;
        out.push(url);
    });
    return out;
}

/**
 * Ids that fall off the end once the room is past `depth`.
 * Oldest first. Equal timestamps break ties by id so two callers agree.
 */
export function communityIdsPastBucket(entries, depth = COMMUNITY_BUCKET_DEPTH) {
    const rows = (Array.isArray(entries) ? entries : [])
        .map((row) => ({
            id: String(row?.id || ''),
            timestamp: Number(row?.timestamp) || 0,
        }))
        .filter((row) => row.id);
    rows.sort((a, b) => a.timestamp - b.timestamp || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const keep = Math.max(1, Number(depth) || COMMUNITY_BUCKET_DEPTH);
    if (rows.length <= keep) return [];
    return rows.slice(0, rows.length - keep).map((row) => row.id);
}
