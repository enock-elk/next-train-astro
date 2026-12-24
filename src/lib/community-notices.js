/**
 * Replies and reactions on the signed-in person's own community messages.
 * The phone keeps up to 20 unread items. Nothing here expires on a timer.
 */
import { DYNAMIC_BASE_URL, ROUTES } from './config.js';
import { $account } from './account.js';
import { safeStorage, escapeHTML, expandJhbLabel } from './utils.js';
import { showToast } from './ui.js';

const STORE_PREFIX = 'ntCommunityNotices:';
const NOTICE_CAP = 20;
const REACTION_EMOJI = {
    thumb: '👍',
    heart: '❤️',
    like: '👍',
    love: '❤️',
    laugh: '😂',
    wow: '😮',
    sad: '😢',
    pray: '🙏',
};

let handlers = null;
let sheetEnriching = false;
let openedSome = false;
let lastToastKey = '';
let visibleObserver = null;
let noticeUserScrolled = false;
let noticeScrollRoute = '';
let noticeSheetMotion = 0;
let noticeSheetCloseTimer = 0;

function storeKey(uid) {
    return `${STORE_PREFIX}${uid}`;
}

function noticeUid() {
    const acct = $account.get();
    if (acct?.status === 'signed-in' && acct.uid) return acct.uid;
    return '';
}

function noticeStoreId() {
    const uid = noticeUid();
    if (uid) return uid;
    try {
        const deviceId = String(safeStorage.getItem('next_train_device_id') || '');
        if (deviceId && deviceId !== 'unknown') return deviceId;
    } catch { /* a guest with no device id has no notices */ }
    return '';
}

export function reactionSpeakerName(raw) {
    const name = String(raw || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 40) return '';
    if (/@|\d{3,}|https?:/i.test(name)) return '';
    const first = name.split(' ')[0];
    if (!/^[A-Z]/.test(first)) return '';
    return name.split(' ').slice(0, 2).join(' ');
}

function routeLabel(routeId) {
    if (handlers?.routeLabel) return handlers.routeLabel(routeId);
    const raw = ROUTES[routeId]?.name || routeId || 'Route';
    return expandJhbLabel(raw);
}

function shortAge(at) {
    const mins = Math.max(0, Math.round((Date.now() - (Number(at) || Date.now())) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs} hr`;
    return `${Math.round(hrs / 24)} d`;
}

export function readCommunityNotices(uid = noticeUid()) {
    if (!uid) return [];
    try {
        const raw = safeStorage.getItem(storeKey(uid));
        const parsed = raw ? JSON.parse(raw) : null;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((row) => row && row.id && row.kind && row.postId);
    } catch {
        return [];
    }
}

function writeCommunityNotices(uid, rows) {
    if (!uid) return [];
    const next = (Array.isArray(rows) ? rows : [])
        .slice()
        .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
        .slice(0, NOTICE_CAP);
    try {
        safeStorage.setItem(storeKey(uid), JSON.stringify(next));
    } catch { /* the next collect can try again */ }
    return next;
}

function noticeId(kind, id) {
    return `${kind}:${id}`;
}

export function mergeCommunityNotices(existing, incoming) {
    const byId = new Map();
    (Array.isArray(existing) ? existing : []).forEach((row) => {
        if (row?.id) byId.set(row.id, row);
    });
    (Array.isArray(incoming) ? incoming : []).forEach((row) => {
        if (!row?.id) return;
        const prev = byId.get(row.id);
        if (!prev || (Number(row.at) || 0) >= (Number(prev.at) || 0)) byId.set(row.id, { ...prev, ...row });
    });
    return [...byId.values()]
        .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
        .slice(0, NOTICE_CAP);
}

export function noticeCounts(rows) {
    const list = Array.isArray(rows) ? rows : [];
    let replies = 0;
    let reactions = 0;
    list.forEach((row) => {
        if (row?.kind === 'reply') replies += 1;
        else if (row?.kind === 'reaction' || row?.kind === 'feedback') reactions += 1;
    });
    return { replies, reactions, total: replies + reactions };
}

function countPhrase(n, one, many) {
    return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** Pill and toast copy. A single item names the person. Mixed items stay countable. */
export function noticeSummary(rows, { remaining = false } = {}) {
    const list = Array.isArray(rows) ? rows : [];
    const { replies, reactions, total } = noticeCounts(list);
    if (!total) return { title: '', preview: '', single: null };
    if (remaining && total > 1) {
        return { title: `${total} more for you`, preview: '', single: null };
    }
    if (total === 1) {
        const row = list[0];
        const name = reactionSpeakerName(row.name) || 'Someone';
        if (row.kind === 'reply') {
            return {
                title: `${name} replied to you`,
                preview: String(row.snippet || '').trim(),
                single: row,
            };
        }
        return {
            title: `${name} reacted to your message`,
            preview: '',
            single: row,
        };
    }
    if (replies && !reactions) {
        return { title: `${replies} new replies`, preview: '', single: null };
    }
    if (reactions && !replies) {
        return { title: `${reactions} new reactions`, preview: '', single: null };
    }
    return {
        title: `${countPhrase(replies, 'reply', 'replies')} and ${countPhrase(reactions, 'reaction', 'reactions')}`,
        preview: '',
        single: null,
    };
}

export function groupNoticeRows(rows) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    const replies = [];
    const reactions = new Map();
    list.forEach((row) => {
        if (!row) return;
        if (row.kind === 'reply') {
            replies.push({ ...row, group: 'reply' });
            return;
        }
        const key = row.kind === 'feedback' ? `feedback:${row.postId}` : `reaction:${row.routeId}:${row.postId}`;
        const prev = reactions.get(key);
        if (!prev || (Number(row.at) || 0) > (Number(prev.at) || 0)) {
            reactions.set(key, {
                ...row,
                group: 'reaction',
                ids: [...new Set([...(prev?.ids || []), row.id])],
            });
        } else {
            prev.ids = [...new Set([...(prev.ids || []), row.id])];
        }
    });
    return [...replies, ...reactions.values()].sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
}

function reactionLine(row) {
    const names = Array.isArray(row.names) && row.names.length
        ? row.names
        : [reactionSpeakerName(row.name)].filter(Boolean);
    const others = Math.max(0, (Number(row.reactorCount) || names.length || 1) - 1);
    const lead = names[0] || 'Someone';
    if (others <= 0) return `${lead} reacted`;
    if (others === 1 && names[1]) return `${lead} and ${names[1]} reacted`;
    return `${lead} and ${others} ${others === 1 ? 'other' : 'others'} reacted`;
}

function emojiMarks(row) {
    const ids = Array.isArray(row.emojis) && row.emojis.length ? row.emojis : [row.emoji].filter(Boolean);
    return ids.map((id) => REACTION_EMOJI[id] || '').filter(Boolean).slice(0, 3).join(' ');
}

async function authQuery() {
    if (handlers?.authQuery) return handlers.authQuery();
    return '';
}

async function deleteRows(path, ids, q) {
    if (!ids.length) return;
    await Promise.all(ids.map((id) => fetch(
        `${DYNAMIC_BASE_URL}${path}/${encodeURIComponent(id)}.json${q}`,
        { method: 'DELETE' },
    ).catch(() => {})));
}

function incomingFromReaction(id, row, uid) {
    if (!id || !row || typeof row !== 'object') return null;
    if (row.from && uid && row.from === uid) return null;
    const feedback = row.kind === 'feedback';
    return {
        id: noticeId(feedback ? 'feedback' : 'reaction', id),
        kind: feedback ? 'feedback' : 'reaction',
        at: Number(row.at) || Date.now(),
        from: String(row.from || ''),
        routeId: String(row.routeId || ''),
        postId: String(feedback ? (row.messageId || id) : id),
        name: String(row.name || '').slice(0, 80),
        emoji: String(row.emoji || ''),
        snippet: '',
    };
}

function incomingFromReply(id, row, uid) {
    if (!id || !row || typeof row !== 'object') return null;
    if (row.from && uid && row.from === uid) return null;
    if (!row.routeId || !row.postId) return null;
    return {
        id: noticeId('reply', id),
        kind: 'reply',
        at: Number(row.at) || Date.now(),
        from: String(row.from || ''),
        routeId: String(row.routeId || ''),
        postId: String(id),
        quotedPostId: String(row.postId || ''),
        name: String(row.name || '').slice(0, 80),
        snippet: String(row.snippet || '').slice(0, 80),
        emoji: '',
    };
}

/**
 * Pull both inboxes on the same pass as the unread badge.
 * Server rows are deleted only after this phone has saved them.
 */
export async function collectCommunityNotices({ uid = '', deviceId = '', readFeedback } = {}) {
    const data = { reactions: {}, replies: {} };
    const q = uid ? await authQuery() : '';
    if (uid && q) {
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}reaction_inbox/${encodeURIComponent(uid)}.json${q}`);
            if (res.ok) {
                const body = await res.json();
                if (body && typeof body === 'object' && !Array.isArray(body)) data.reactions = body;
            }
        } catch { /* a reply notice can still arrive */ }
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}reply_inbox/${encodeURIComponent(uid)}.json${q}`);
            if (res.ok) {
                const body = await res.json();
                if (body && typeof body === 'object' && !Array.isArray(body)) data.replies = body;
            }
        } catch { /* reactions can still arrive */ }
    }
    const feedback = typeof readFeedback === 'function' ? await readFeedback(deviceId) : {};
    const incoming = [];
    Object.entries(data.reactions).forEach(([id, row]) => {
        const item = incomingFromReaction(id, row, uid);
        if (item) incoming.push(item);
    });
    Object.entries(feedback && typeof feedback === 'object' ? feedback : {}).forEach(([id, row]) => {
        const item = incomingFromReaction(id, { ...row, kind: 'feedback' }, uid);
        if (item) incoming.push(item);
    });
    Object.entries(data.replies).forEach(([id, row]) => {
        const item = incomingFromReply(id, row, uid);
        if (item) incoming.push(item);
    });
    const storeUid = uid || (deviceId && deviceId !== 'unknown' ? deviceId : '');
    if (!storeUid) return { added: 0, rows: [] };
    const before = readCommunityNotices(storeUid);
    const beforeIds = new Set(before.map((row) => row.id));
    const saved = writeCommunityNotices(storeUid, mergeCommunityNotices(before, incoming));
    const savedIds = new Set(saved.map((row) => row.id));
    const reactionClear = Object.keys(data.reactions).filter((id) => savedIds.has(noticeId('reaction', id)));
    const replyClear = Object.keys(data.replies).filter((id) => savedIds.has(noticeId('reply', id)));
    const feedbackClear = Object.keys(feedback || {}).filter((id) => savedIds.has(noticeId('feedback', id)));
    if (uid && q && reactionClear.length) {
        await deleteRows(`reaction_inbox/${encodeURIComponent(uid)}`, reactionClear, q);
    }
    if (uid && q && replyClear.length) {
        await deleteRows(`reply_inbox/${encodeURIComponent(uid)}`, replyClear, q);
    }
    if (feedbackClear.length && handlers?.clearFeedback) {
        await handlers.clearFeedback(deviceId, feedbackClear);
    }
    const added = saved.filter((row) => !beforeIds.has(row.id)).length;
    paintCommunityNotices();
    announceCommunityNotices(saved, added);
    markVisibleCommunityNotices();
    return { added, rows: saved };
}

function announceCommunityNotices(rows, added) {
    if (!added || !rows.length) return;
    if (typeof document === 'undefined') return;
    if (safeStorage.getItem('activeTab') === 'community') return;
    const summary = noticeSummary(rows);
    const key = rows.map((row) => row.id).sort().join('|');
    if (!summary.title || key === lastToastKey) return;
    lastToastKey = key;
    showToast(summary.title, 'info', 4000, '', {
        action: true,
        onClick: () => {
            handlers?.switchToCommunity?.();
            if (!summary.single) openCommunityNoticeSheet();
            else openNoticeTarget(summary.single);
        },
    });
}

function paintNoticeMark(count) {
    const mark = document.getElementById('community-notice-mark');
    if (mark) mark.classList.toggle('hidden', count <= 0);
    const bottom = document.getElementById('bottom-nav-community');
    if (!bottom) return;
    const base = bottom.getAttribute('aria-label') || 'Community';
    if (count > 0 && !/for you/i.test(base)) {
        bottom.setAttribute('aria-label', `${base}. Something for you`);
    } else if (count <= 0) {
        bottom.setAttribute('aria-label', base.replace(/\. Something for you$/, ''));
    }
}

export function paintCommunityNotices() {
    if (typeof document === 'undefined') return;
    const uid = noticeStoreId();
    const rows = readCommunityNotices(uid || undefined);
    const summary = noticeSummary(rows, { remaining: openedSome });
    const pill = document.getElementById('community-notice-pill');
    const title = document.getElementById('community-notice-pill-title');
    const preview = document.getElementById('community-notice-pill-preview');
    if (pill && title) {
        const onCommunity = safeStorage.getItem('activeTab') === 'community';
        const show = onCommunity && rows.length > 0 && !!summary.title;
        pill.classList.toggle('hidden', !show);
        title.textContent = summary.title;
        if (preview) {
            preview.textContent = summary.preview;
            preview.classList.toggle('hidden', !summary.preview);
        }
        pill.setAttribute('aria-label', summary.preview ? `${summary.title}. ${summary.preview}` : summary.title);
    }
    paintNoticeMark(rows.length);
    const sheet = document.getElementById('community-notice-sheet');
    if (sheet && !sheet.classList.contains('hidden')) paintNoticeSheet(rows);
}

function paintNoticeSheet(rows) {
    const list = document.getElementById('community-notice-list');
    if (!list) return;
    const grouped = groupNoticeRows(rows);
    if (!grouped.length) {
        list.innerHTML = '<p class="px-4 py-6 text-center text-sm text-[color:var(--nt-text-muted)]">Nothing new for you.</p>';
        return;
    }
    list.innerHTML = grouped.map((row) => {
        const name = reactionSpeakerName(row.name) || 'Someone';
        const initial = escapeHTML(name.slice(0, 1));
        const title = row.kind === 'reply'
            ? `${escapeHTML(name)} replied`
            : escapeHTML(reactionLine(row));
        const snippet = String(
            row.snippet || (row.kind === 'reply' ? '' : handlers?.postSnippet?.(row.postId) || ''),
        ).trim();
        const marks = row.kind === 'reply' ? '' : emojiMarks(row);
        const room = row.kind === 'feedback' ? 'Feedback' : routeLabel(row.routeId);
        return `<button type="button" class="community-notice-row" data-notice-id="${escapeHTML(row.id)}" data-notice-ids="${escapeHTML((row.ids || [row.id]).join(','))}">
            <span class="community-notice-avatar" aria-hidden="true">${initial}</span>
            <span class="community-notice-copy">
                <span class="community-notice-top">
                    <span class="community-notice-title">${title}</span>
                    <span class="community-notice-age">${escapeHTML(shortAge(row.at))}</span>
                </span>
                ${snippet ? `<span class="community-notice-snippet">${escapeHTML(snippet)}</span>` : ''}
                <span class="community-notice-meta">
                    <span>${escapeHTML(room)}</span>
                    ${marks ? `<span class="community-notice-emojis" aria-hidden="true">${marks}</span>` : ''}
                </span>
            </span>
        </button>`;
    }).join('');
}

function currentRows() {
    const uid = noticeStoreId();
    if (uid) return readCommunityNotices(uid);
    return [];
}

function dropNoticeIds(ids) {
    const uid = noticeStoreId();
    if (!uid || !ids?.length) return;
    const drop = new Set(ids);
    const next = readCommunityNotices(uid).filter((row) => !drop.has(row.id));
    writeCommunityNotices(uid, next);
    if (next.length) openedSome = true;
    else openedSome = false;
    paintCommunityNotices();
}

export function markCommunityNoticesRead(ids) {
    dropNoticeIds(ids);
}

export function markVisibleCommunityNotices() {
    if (typeof document === 'undefined') return;
    if (safeStorage.getItem('activeTab') !== 'community') return;
    if (!noticeUserScrolled) return;
    const view = document.getElementById('view-community');
    if (!view || view.classList.contains('hidden')) return;
    const scrollerEl = document.querySelector('#view-community .community-feed-scroll');
    if (!scrollerEl || scrollerEl.classList.contains('is-parking')) return;
    const rows = currentRows();
    if (!rows.length) return;
    const visible = new Set(
        [...document.querySelectorAll('#community-feed-list .community-post-row')]
            .filter((el) => {
                const rect = el.getBoundingClientRect();
                const scroller = el.closest('.community-feed-scroll')?.getBoundingClientRect();
                if (!scroller || !rect.height) return false;
                const shown = Math.min(rect.bottom, scroller.bottom) - Math.max(rect.top, scroller.top);
                return shown >= Math.min(48, rect.height * 0.45);
            })
            .map((el) => el.getAttribute('data-post-id'))
            .filter(Boolean),
    );
    if (!visible.size) return;
    const ids = rows.filter((row) => row.kind !== 'feedback' && visible.has(row.postId)).map((row) => row.id);
    if (ids.length) dropNoticeIds(ids);
}

function openNoticeTarget(row) {
    if (!row) return;
    const ids = row.ids || [row.id];
    markCommunityNoticesRead(ids);
    closeCommunityNoticeSheet();
    if (row.kind === 'feedback') {
        handlers?.openFeedback?.(row.postId);
        return;
    }
    handlers?.openCommunity?.(row.routeId, row.postId);
}

function noticeMotionOff() {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function aimNoticeCardAtPill(sheet) {
    const card = sheet?.querySelector('.community-notice-card');
    if (!card) return;
    const fromPill = sheet.classList.contains('nt-notice-from-pill');
    const previousTransition = card.style.transition;
    card.style.transition = 'none';
    if (fromPill) sheet.classList.remove('nt-notice-from-pill');
    const pill = document.getElementById('community-notice-pill');
    if (!pill || pill.classList.contains('hidden')) {
        card.style.transformOrigin = '50% 100%';
        sheet.style.setProperty('--nt-notice-from', '0.22');
    } else {
        const pillRect = pill.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        if (!cardRect.width || !cardRect.height) {
            card.style.transformOrigin = '50% 0%';
            sheet.style.setProperty('--nt-notice-from', '0.18');
        } else {
            const x = pillRect.left + pillRect.width / 2 - cardRect.left;
            const y = pillRect.top + pillRect.height / 2 - cardRect.top;
            const scale = Math.max(0.12, Math.min(0.34, pillRect.width / cardRect.width));
            card.style.transformOrigin = `${Math.round(x)}px ${Math.round(y)}px`;
            sheet.style.setProperty('--nt-notice-from', scale.toFixed(3));
        }
    }
    if (fromPill) sheet.classList.add('nt-notice-from-pill');
    card.style.transition = previousTransition;
}

function hideCommunityNoticeSheet(sheet) {
    if (!sheet) return;
    sheet.classList.add('hidden');
    sheet.classList.remove('nt-notice-from-pill');
    sheet.style.removeProperty('--nt-notice-from');
    const card = sheet.querySelector('.community-notice-card');
    if (card) card.style.transformOrigin = '';
}

export function closeCommunityNoticeSheet() {
    const sheet = document.getElementById('community-notice-sheet');
    if (!sheet || sheet.classList.contains('hidden')) return;
    const motion = ++noticeSheetMotion;
    if (noticeSheetCloseTimer) {
        clearTimeout(noticeSheetCloseTimer);
        noticeSheetCloseTimer = 0;
    }
    if (noticeMotionOff()) {
        hideCommunityNoticeSheet(sheet);
        return;
    }
    aimNoticeCardAtPill(sheet);
    sheet.classList.add('nt-notice-from-pill');
    noticeSheetCloseTimer = window.setTimeout(() => {
        noticeSheetCloseTimer = 0;
        if (motion !== noticeSheetMotion) return;
        hideCommunityNoticeSheet(sheet);
    }, 320);
}

export async function openCommunityNoticeSheet() {
    const sheet = document.getElementById('community-notice-sheet');
    if (!sheet) return;
    const motion = ++noticeSheetMotion;
    if (noticeSheetCloseTimer) {
        clearTimeout(noticeSheetCloseTimer);
        noticeSheetCloseTimer = 0;
    }
    const reduce = noticeMotionOff();
    if (!reduce) sheet.classList.add('nt-notice-from-pill');
    sheet.classList.remove('hidden');
    handlers?.placeSheet?.(sheet);
    paintNoticeSheet(currentRows());
    if (!reduce) {
        const card = sheet.querySelector('.community-notice-card');
        if (card) card.style.transition = 'none';
        aimNoticeCardAtPill(sheet);
        sheet.classList.add('nt-notice-from-pill');
        void sheet.offsetWidth;
        if (card) card.style.transition = '';
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (motion !== noticeSheetMotion) return;
                handlers?.placeSheet?.(sheet);
                sheet.classList.remove('nt-notice-from-pill');
            });
        });
    } else {
        requestAnimationFrame(() => handlers?.placeSheet?.(sheet));
    }
    if (sheetEnriching) return;
    sheetEnriching = true;
    try {
        await enrichReactionCounts();
        paintNoticeSheet(currentRows());
    } finally {
        sheetEnriching = false;
    }
}

async function enrichReactionCounts() {
    const uid = noticeUid();
    if (!uid) return;
    const rows = readCommunityNotices(uid);
    const targets = rows.filter((row) => row.kind === 'reaction' && row.routeId && row.postId);
    if (!targets.length) return;
    const q = await authQuery();
    if (!q) return;
    const next = rows.slice();
    await Promise.all(targets.map(async (row) => {
        try {
            const res = await fetch(
                `${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(row.routeId)}/post_reactions/${encodeURIComponent(row.postId)}.json${q}`,
            );
            if (!res.ok) return;
            const data = await res.json();
            if (!data || typeof data !== 'object') return;
            const reactors = Object.entries(data).filter(([who, entry]) => who && who !== uid && entry?.emoji);
            const emojis = [...new Set(reactors.map(([, entry]) => entry.emoji))];
            const at = next.findIndex((item) => item.id === row.id);
            if (at < 0) return;
            next[at] = {
                ...next[at],
                reactorCount: reactors.length,
                emojis,
                snippet: next[at].snippet || handlers?.postSnippet?.(row.postId) || '',
            };
        } catch { /* the saved name is enough */ }
    }));
    writeCommunityNotices(uid, next);
}

function onPillClick() {
    const rows = currentRows();
    const summary = noticeSummary(rows, { remaining: openedSome });
    if (summary.single && rows.length === 1) {
        openNoticeTarget(summary.single);
        return;
    }
    void openCommunityNoticeSheet();
}

export function bindCommunityNotices(nextHandlers) {
    handlers = nextHandlers || handlers;
    if (typeof document === 'undefined' || window.__ntCommunityNoticesBound) return;
    window.__ntCommunityNoticesBound = true;
    document.getElementById('community-notice-pill')?.addEventListener('click', onPillClick);
    document.getElementById('community-notice-close')?.addEventListener('click', closeCommunityNoticeSheet);
    document.getElementById('community-notice-close-foot')?.addEventListener('click', closeCommunityNoticeSheet);
    document.getElementById('community-notice-sheet')?.addEventListener('click', (event) => {
        if (event.target === event.currentTarget) closeCommunityNoticeSheet();
    });
    document.getElementById('community-notice-read-all')?.addEventListener('click', () => {
        const uid = noticeStoreId();
        if (uid) writeCommunityNotices(uid, []);
        openedSome = false;
        closeCommunityNoticeSheet();
        paintCommunityNotices();
    });
    document.getElementById('community-notice-list')?.addEventListener('click', (event) => {
        const btn = event.target.closest?.('[data-notice-id]');
        if (!btn) return;
        const ids = String(btn.getAttribute('data-notice-ids') || btn.getAttribute('data-notice-id') || '')
            .split(',')
            .filter(Boolean);
        const row = currentRows().find((item) => ids.includes(item.id));
        if (row) openNoticeTarget({ ...row, ids });
    });
    window.addEventListener('nt-tab-changed', () => {
        paintCommunityNotices();
        if (safeStorage.getItem('activeTab') === 'community') watchVisibleNotices();
        else noticeUserScrolled = false;
    });
    $account.subscribe(() => {
        openedSome = false;
        paintCommunityNotices();
    });
    paintCommunityNotices();
}

function armNoticeScroll(scroller) {
    if (!scroller || scroller.dataset.ntNoticeScroll === '1') return;
    scroller.dataset.ntNoticeScroll = '1';
    const arm = () => {
        noticeUserScrolled = true;
        markVisibleCommunityNotices();
    };
    scroller.addEventListener('wheel', arm, { passive: true });
    scroller.addEventListener('touchmove', arm, { passive: true });
}

export function watchVisibleNotices() {
    if (typeof document === 'undefined') return;
    const scroller = document.querySelector('#view-community .community-feed-scroll');
    const list = document.getElementById('community-feed-list');
    if (!scroller || !list) return;
    const routeId = document.getElementById('community-route-select')?.value || '';
    if (routeId !== noticeScrollRoute) {
        noticeScrollRoute = routeId;
        noticeUserScrolled = false;
    }
    armNoticeScroll(scroller);
    if (visibleObserver) visibleObserver.disconnect();
    visibleObserver = new IntersectionObserver(() => {
        markVisibleCommunityNotices();
    }, { root: scroller, threshold: 0.45 });
    list.querySelectorAll('.community-post-row').forEach((row) => visibleObserver.observe(row));
    markVisibleCommunityNotices();
}
