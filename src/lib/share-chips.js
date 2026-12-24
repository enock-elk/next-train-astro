/**
 * A pasted Next Train share becomes a short chip.
 * Planner: "Kempton Park → Germiston • 15:26"
 * Grid: the route name. Live: "Train 9115 → Pienaarspoort".
 * The click stays in the app. A live train opens Map even when that tab is off.
 */
import { COMMUNITY_WORKER_FALLBACK_URL, COMMUNITY_WORKER_URL, DYNAMIC_BASE_URL, ROUTES } from './config.js';
import { formatTimeDisplay } from './utils.js';
import { noticeQuotePlain } from './feedback-quote.js';
import {
    alertPhotoIndex,
    parseAlertSharePath,
    parseCommunitySharePath,
    parsePlannerDeepLink,
    parseRouteDeepLinkParams,
    parseLiveTrainDeepLink,
    parseLiveSharePath,
    liveShareSearchFromUrl,
    compactTime,
} from './share-links.js';

const HOSTS = /^(?:www\.|lab\.)?nexttrain\.co\.za$/i;

function titleStation(raw) {
    return String(raw || '')
        .replace(/\s+STATION$/i, '')
        .toLowerCase()
        .replace(/(^|[\s-])([a-z])/g, (m, lead, ch) => `${lead}${ch.toUpperCase()}`)
        .replace(/\bJhb\b/g, 'JHB');
}

function dayWord(day) {
    if (day === 'saturday') return 'Saturday';
    if (day === 'sunday') return 'Sunday';
    if (day === 'public_holiday') return 'Public holiday';
    return '';
}

function routeTitle(routeId) {
    const name = ROUTES[routeId]?.name || '';
    if (!name) return '';
    const parts = name.split(/\s*<->\s*|\s*↔\s*/);
    if (parts.length < 2) return titleStation(name);
    return parts.map((part) => titleStation(part)).filter(Boolean).join(' ↔ ');
}

function searchFromHref(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    const host = url.hostname.toLowerCase();
    const ours = HOSTS.test(host)
        || (host === 'enock-elk.github.io' && /\/og\//i.test(url.pathname))
        || host.endsWith('.next-train-lab.pages.dev');
    if (!ours) return null;
    const pathLive = parseLiveSharePath(url.pathname);
    if (pathLive) return liveShareSearchFromUrl(url);
    return url.search || '';
}

export function describeShareUrl(href) {
    const search = searchFromHref(href);
    if (search == null) return null;
    const live = parseLiveTrainDeepLink(search);
    if (live?.trainId) {
        const dest = titleStation(live.dest);
        const label = dest ? `Train ${live.trainId} → ${dest}` : `Train ${live.trainId}`;
        return { kind: 'live', label, search, href };
    }
    const planner = parsePlannerDeepLink(search);
    if (planner?.from && planner?.to) {
        const stored = compactTime(planner.time);
        const shown = stored ? formatTimeDisplay(stored) : '';
        const time = shown && shown !== '--:--' ? shown : stored;
        let label = `${titleStation(planner.from)} → ${titleStation(planner.to)}`;
        if (time) label += ` • ${time}`;
        const day = dayWord(planner.day);
        if (day && planner.day !== 'weekday') label += ` • ${day}`;
        return { kind: 'planner', label, search, href };
    }
    const route = parseRouteDeepLinkParams(search);
    if (route?.routeId) {
        const title = routeTitle(route.routeId) || titleStation(route.routeId);
        const bits = [title];
        if (route.view === 'fares') bits.push('fares');
        const day = dayWord(route.day);
        if (day) bits.push(day);
        return { kind: 'route', label: bits.join(' • '), search, href };
    }
    return null;
}

function escapeAttr(value) {
    return String(value || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

const ALERT_URL_RE = /https?:\/\/[^\s<>"']+/gi;

/** `/og/a/{source}/{id}` links pasted into a chat. */
export function alertShareRefsInText(text) {
    const refs = [];
    for (const match of String(text || '').matchAll(ALERT_URL_RE)) {
        const href = match[0].replace(/[),.;]+$/, '');
        const parsed = alertShareFromHref(href);
        if (!parsed) continue;
        if (refs.some((row) => row.id === parsed.id && row.source === parsed.source)) continue;
        refs.push(parsed);
    }
    return refs;
}

function alertShareFromHref(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    const host = url.hostname.toLowerCase();
    const ours = HOSTS.test(host)
        || (host === 'enock-elk.github.io' && /\/og\//i.test(url.pathname))
        || host.endsWith('.next-train-lab.pages.dev');
    if (!ours) return null;
    const parsed = parseAlertSharePath(url.pathname);
    if (!parsed) return null;
    return { ...parsed, href: url.href };
}

function alertShareCardHtml(href, parsed) {
    return `<button type="button" class="nt-alert-share-card" data-alert-share-href="${escapeAttr(href)}" data-alert-share-source="${escapeAttr(parsed.source)}" data-alert-share-id="${escapeAttr(parsed.id)}" data-alert-share-photo="${parsed.photo || 0}"><span class="nt-alert-share-copy"><span class="nt-alert-share-title">Loading this notice</span></span></button>`;
}

function ourShareHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return HOSTS.test(host)
        || (host === 'enock-elk.github.io' && true)
        || host.endsWith('.next-train-lab.pages.dev');
}

/** `/og/c/{route}/{post}` pasted into a chat or an alert. */
export function communityShareFromHref(href) {
    let url;
    try { url = new URL(String(href || '').trim()); } catch { return null; }
    if (!ourShareHost(url.hostname)) return null;
    const parsed = parseCommunitySharePath(url.pathname);
    if (!parsed) return null;
    return { ...parsed, href: url.href };
}

function communityShareText(value) {
    return String(value || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/https?:\/\/\S+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
}

export function communityShareCardHtml(href) {
    const parsed = communityShareFromHref(href);
    if (!parsed) return '';
    const kicker = routeTitle(parsed.routeId) || 'Community';
    return `<button type="button" class="nt-alert-share-card nt-community-share-card" data-community-share-href="${escapeAttr(parsed.href)}" data-community-share-route="${escapeAttr(parsed.routeId)}" data-community-share-post="${escapeAttr(parsed.postId)}"><span class="nt-alert-share-copy"><span class="nt-alert-share-kicker">${escapeAttr(kicker)}</span><span class="nt-alert-share-title">Loading this message</span></span></button>`;
}

async function loadSharedCommunityPost(routeId, postId) {
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}route_community/${encodeURIComponent(routeId)}/posts/${encodeURIComponent(postId)}.json`);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
        return data;
    } catch {
        return null;
    }
}

function paintCommunityShareCard(el, post) {
    const gone = !post || post.deleted || post.hidden || post.removed || post.pendingReview || post.shadowOnly;
    const kicker = el.querySelector('.nt-alert-share-kicker');
    const title = el.querySelector('.nt-alert-share-title');
    if (gone) {
        el.classList.add('is-ended');
        if (title) title.textContent = 'This message is no longer available';
        el.querySelector('.nt-alert-share-body')?.remove();
        return;
    }
    el.classList.add('is-live');
    const name = String(post.displayName || 'Passenger').trim() || 'Passenger';
    const body = communityShareText(post.body);
    if (title) title.textContent = name;
    let copy = el.querySelector('.nt-alert-share-body');
    if (body) {
        if (!copy) {
            copy = document.createElement('span');
            copy.className = 'nt-alert-share-body';
            el.querySelector('.nt-alert-share-copy')?.appendChild(copy);
        }
        copy.textContent = body;
    } else if (copy) copy.remove();
    if (kicker && !kicker.textContent) kicker.textContent = 'Community';
}

export function hydrateCommunityShareCards(root) {
    root?.querySelectorAll?.('.nt-community-share-card[data-community-share-post]').forEach((el) => {
        if (el.dataset.communityShareBound === '1') return;
        el.dataset.communityShareBound = '1';
        loadSharedCommunityPost(el.getAttribute('data-community-share-route') || '', el.getAttribute('data-community-share-post') || '')
            .then((post) => { if (el.isConnected) paintCommunityShareCard(el, post); })
            .catch(() => { if (el.isConnected) paintCommunityShareCard(el, null); });
    });
}

/** A community message address becomes the text card when the preview slot is off. */
export function embedCommunityShareCards(html) {
    let out = String(html || '');
    out = out.replace(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi, (tag, href) => {
        const card = communityShareCardHtml(href);
        return card || tag;
    });
    out = out.replace(/(^|[\s>(])(https?:\/\/[^\s<>"']+)/gi, (raw, lead, urlPart) => {
        const url = urlPart.replace(/[),.;]+$/, '');
        const card = communityShareCardHtml(url);
        if (!card) return raw;
        return `${lead}${card}${urlPart.slice(url.length)}`;
    });
    return out;
}

/** A notice address becomes the same card, including one that has already ended. */
export function embedAlertShareCards(html) {
    let out = String(html || '');
    out = out.replace(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi, (tag, href) => {
        const parsed = alertShareFromHref(href);
        return parsed ? alertShareCardHtml(href, parsed) : tag;
    });
    out = out.replace(/(^|[\s>(])(https?:\/\/[^\s<>"']+)/gi, (raw, lead, urlPart) => {
        const url = urlPart.replace(/[),.;]+$/, '');
        const parsed = alertShareFromHref(url);
        if (!parsed) return raw;
        return `${lead}${alertShareCardHtml(url, parsed)}${urlPart.slice(url.length)}`;
    });
    return out;
}

/** Community and alert addresses, whether the message is plain text or HTML. */
export function embedOwnShareCards(html) {
    return embedAlertShareCards(embedCommunityShareCards(html));
}

/** Drop community message addresses from alert text once the card is showing. */
export function stripCommunityShareUrls(html) {
    let out = String(html || '');
    out = out.replace(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi, (tag, href) => (
        communityShareFromHref(href) ? '' : tag
    ));
    out = out.replace(/https?:\/\/[^\s<>"']+/gi, (raw) => {
        const url = raw.replace(/[),.;]+$/, '');
        if (!communityShareFromHref(url)) return raw;
        return raw.slice(url.length);
    });
    return out;
}

async function readNoticeJson(path) {
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}${path}.json`);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
        return data;
    } catch {
        return null;
    }
}

function communityWorkerBase() {
    return String(COMMUNITY_WORKER_URL || COMMUNITY_WORKER_FALLBACK_URL || '').replace(/\/$/, '');
}

/** The copy kept in storage after the live row is gone. One read, not a timer. */
async function readStoredNoticeCard(source, id) {
    const base = communityWorkerBase();
    if (!base || !source || !id) return null;
    try {
        const res = await fetch(`${base}/alerts/card/${encodeURIComponent(source)}/${encodeURIComponent(id)}`);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data?.notice || typeof data.notice !== 'object' || Array.isArray(data.notice)) return null;
        return { notice: data.notice, ended: data.ended !== false };
    } catch {
        return null;
    }
}

function storedNoticeFile(notice) {
    const candidates = [];
    const push = (raw) => {
        const text = String(raw || '').trim().replace(/&amp;/gi, '&');
        if (text && !candidates.includes(text)) candidates.push(text);
    };
    (Array.isArray(notice?.imageUrls) ? notice.imageUrls : []).forEach(push);
    push(notice?.ctaUrl);
    const html = `${notice?.message || ''}\n${notice?.text || ''}`;
    for (const match of html.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
        push(match[0].replace(/[),.;]+$/, ''));
    }
    return candidates.find((url) => {
        if (!/^https:\/\//i.test(url) || !/\.pdf(?:$|\?)/i.test(url)) return false;
        try {
            const host = new URL(url).hostname.toLowerCase();
            return host === 'nexttrain.co.za'
                || host.endsWith('.nexttrain.co.za')
                || host === 'nexttrain-community.enock.workers.dev'
                || host === 'firebasestorage.googleapis.com'
                || host === 'storage.googleapis.com'
                || host.endsWith('.firebasestorage.app')
                || host.endsWith('.googleusercontent.com');
        } catch {
            return false;
        }
    }) || '';
}

/** Live notice, then the stored card. A notice that already has a file stays readable. */
export async function loadSharedNotice(source, id) {
    const noticeId = String(id || '').trim();
    const noticeSource = String(source || '').trim();
    if (!noticeId) return null;
    let notice = noticeSource ? await readNoticeJson(`notices/${encodeURIComponent(noticeSource)}/${encodeURIComponent(noticeId)}`) : null;
    if (!notice && noticeSource) {
        const stored = await readStoredNoticeCard(noticeSource, noticeId);
        if (stored?.notice) {
            return {
                notice: { ...stored.notice, id: stored.notice.id || noticeId, _sourceKey: noticeSource },
                ended: !!stored.ended,
            };
        }
    }
    if (!notice) return null;
    const expiresAt = Number(notice.expiresAt || 0);
    const ended = notice.deleted || notice.hidden || (!!expiresAt && expiresAt <= Date.now());
    return {
        notice: { ...notice, id: notice.id || noticeId, _sourceKey: notice._sourceKey || noticeSource },
        ended,
    };
}

/** The photo in the link, or the first poster when the link is the whole notice. */
export function alertShareImageUrl(images, photo) {
    const list = Array.isArray(images) ? images : [];
    const index = alertPhotoIndex(photo);
    const raw = String((index && list[index - 1]) || list[0] || '');
    return (/^https:\/\//i.test(raw) || raw.startsWith('/')) ? raw : '';
}

function shareNoticeHeading(notice) {
    const rawTitle = String(notice?.title || '').trim();
    const plain = noticeQuotePlain(notice);
    const lines = plain.split('\n').map((row) => row.trim()).filter(Boolean);
    const generic = !rawTitle || /^notice$/i.test(rawTitle);
    if (!generic) {
        const body = lines.filter((line) => line !== rawTitle).slice(0, 3).join('\n');
        return { kicker: 'Notice', title: rawTitle, body };
    }
    const useful = lines.find((line) => !/^notice$/i.test(line)) || '';
    if (useful) {
        const body = lines.filter((line) => line !== useful && !/^notice$/i.test(line)).slice(0, 3).join('\n');
        return { kicker: 'Notice', title: useful, body };
    }
    return { kicker: '', title: 'Notice', body: '' };
}

function alertSharePictureUrls(images, photo) {
    const list = (Array.isArray(images) ? images : [])
        .map((url) => String(url || '').trim())
        .filter((url) => url && !/\.pdf(?:$|\?)/i.test(url) && (/^https:\/\//i.test(url) || url.startsWith('/')));
    const index = alertPhotoIndex(photo);
    if (index && list[index - 1]) return [list[index - 1]];
    return list.slice(0, 4);
}

function alertSharePictureHtml(urls) {
    if (!urls.length) return '';
    const layout = urls.length === 1 ? ' is-single' : urls.length === 2 ? ' is-pair' : ' is-many';
    return `<span class="nt-alert-share-images${layout}">${urls.map((url) => `<img alt="" src="${escapeAttr(url)}" referrerpolicy="no-referrer">`).join('')}</span>`;
}

function paintAlertShareCard(el, loaded) {
    if (!loaded?.notice) {
        el.classList.add('is-ended');
        el.innerHTML = `<span class="nt-alert-share-copy"><span class="nt-alert-share-title">This notice is no longer available</span></span>`;
        return;
    }
    const { kicker, title, body } = shareNoticeHeading(loaded.notice);
    const images = Array.isArray(loaded.notice.imageUrls) && loaded.notice.imageUrls.length
        ? loaded.notice.imageUrls
        : (loaded.notice.imageUrl ? [loaded.notice.imageUrl] : []);
    const pictures = alertSharePictureUrls(images, el.getAttribute('data-alert-share-photo'));
    const ended = !!loaded.ended;
    const file = pictures.length || !ended ? '' : storedNoticeFile(loaded.notice);
    el.classList.toggle('is-ended', ended);
    el.classList.toggle('is-live', !ended);
    el.dataset.alertShareLive = ended ? '0' : '1';
    if (file) el.setAttribute('data-alert-share-file', file);
    else el.removeAttribute('data-alert-share-file');
    const picture = alertSharePictureHtml(pictures);
    const fileLine = file ? `<span class="nt-alert-share-body">Open the attached file</span>` : '';
    const genericPicture = !ended && pictures.length > 0 && /^notice$/i.test(title) && !body;
    const kickerHtml = ended
        ? `<span class="nt-alert-share-kicker is-expired">This alert has expired</span>`
        : ((kicker || genericPicture) ? `<span class="nt-alert-share-kicker">${escapeAttr(kicker || 'Notice')}</span>` : '');
    const titleHtml = genericPicture ? '' : `<span class="nt-alert-share-title">${escapeAttr(title)}</span>`;
    const copyHtml = `${kickerHtml}${titleHtml}${body ? `<span class="nt-alert-share-body">${escapeAttr(body)}</span>` : ''}${fileLine}`;
    el.innerHTML = `${picture}${copyHtml ? `<span class="nt-alert-share-copy">${copyHtml}</span>` : ''}`;
}

export function hydrateAlertShareCards(root) {
    root?.querySelectorAll?.('.nt-alert-share-card[data-alert-share-id]').forEach((el) => {
        if (el.dataset.alertShareBound === '1') return;
        el.dataset.alertShareBound = '1';
        loadSharedNotice(el.getAttribute('data-alert-share-source') || '', el.getAttribute('data-alert-share-id') || '')
            .then((loaded) => { if (el.isConnected) paintAlertShareCard(el, loaded); })
            .catch(() => { if (el.isConnected) paintAlertShareCard(el, null); });
    });
}

export function shareChipHtml(href, opts = null) {
    const described = describeShareUrl(href);
    if (!described) return '';
    const label = escapeAttr(described.label);
    const url = escapeAttr(described.href);
    const kind = escapeAttr(described.kind);
    if (opts?.asLink) {
        return `<a class="community-share-chip" href="${url}" data-share-url="${url}" data-share-kind="${kind}">${label}</a>`;
    }
    return `<button type="button" class="community-share-chip" data-share-url="${url}" data-share-kind="${kind}">${label}</button>`;
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

/** Escape plain text and turn Next Train shares into chips. Other https links stay links. */
export function renderTextWithShareChips(text, opts = null) {
    const raw = String(text || '');
    const asLink = !!opts?.asLink;
    let html = '';
    let last = 0;
    for (const match of raw.matchAll(URL_RE)) {
        const full = match[0];
        const url = full.replace(/[),.;]+$/, '');
        const trail = full.slice(url.length);
        html += escapeAttr(raw.slice(last, match.index));
        const alert = asLink ? null : alertShareFromHref(url);
        const communityCard = asLink ? '' : communityShareCardHtml(url);
        const chip = alert ? alertShareCardHtml(url, alert) : (communityCard || shareChipHtml(url, opts));
        if (chip) html += chip;
        else if (/^https:\/\//i.test(url)) {
            html += `<a class="community-msg-link" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeAttr(url.replace(/^https:\/\//, ''))}</a>`;
        } else {
            html += escapeAttr(url);
        }
        html += escapeAttr(trail);
        last = match.index + full.length;
    }
    html += escapeAttr(raw.slice(last));
    return html;
}

export async function openShareUrl(href) {
    const described = describeShareUrl(href);
    if (!described) return false;
    const { snapshotShareDeeplink } = await import('./deeplink.js');
    snapshotShareDeeplink(described.search, { prefer: true });
    if (described.kind === 'live') {
        const { applyLiveTrainDeepLink } = await import('./deeplink.js');
        return applyLiveTrainDeepLink();
    }
    if (described.kind === 'planner') {
        const { applyPlannerDeepLink } = await import('./planner-ui.js');
        return applyPlannerDeepLink();
    }
    if (described.kind === 'route') {
        const { applyRouteDeepLink } = await import('./timetable-grid.js');
        return applyRouteDeepLink();
    }
    return false;
}

if (typeof window !== 'undefined' && !window.__ntShareChipBound) {
    window.ntShareTextHtml = renderTextWithShareChips;
    window.ntEmbedShareCards = embedOwnShareCards;
    window.ntShareChipHtml = shareChipHtml;
    window.ntOpenShareUrl = openShareUrl;
    window.__ntShareChipBound = true;
    window.ntAlertShareRefs = alertShareRefsInText;
    window.ntLoadSharedNotice = loadSharedNotice;
    document.addEventListener('click', async (event) => {
        const communityCard = event.target?.closest?.('.nt-community-share-card');
        if (communityCard) {
            event.preventDefault();
            event.stopPropagation();
            if (communityCard.classList.contains('is-ended')) return;
            if (communityCard.closest('#messages-thread-modal, #feedback-modal')) {
                const { closeSmoothModal } = await import('./ui.js');
                closeSmoothModal('messages-thread-modal');
                closeSmoothModal('feedback-modal');
            }
            const routeId = communityCard.getAttribute('data-community-share-route') || '';
            const postId = communityCard.getAttribute('data-community-share-post') || '';
            if (!routeId || !postId) return;
            const { closeAlertsChannel } = await import('./alerts-channel.js');
            closeAlertsChannel?.();
            const community = await import('./community.js');
            community.queueCommunityFocus?.(routeId, postId, { announce: true });
            if (typeof window.switchTab === 'function') window.switchTab('community');
            else community.openRouteCommunity?.({ routeId });
            return;
        }
        const alertCard = event.target?.closest?.('.nt-alert-share-card');
        if (alertCard) {
            event.preventDefault();
            event.stopPropagation();
            if (alertCard.dataset.alertShareLive !== '1' || alertCard.classList.contains('is-ended')) {
                const img = alertCard.querySelector('img');
                const src = img?.currentSrc || img?.getAttribute('src') || '';
                if (src && typeof window.openLightbox === 'function') {
                    window.openLightbox(src, img || alertCard);
                    return;
                }
                const file = alertCard.getAttribute('data-alert-share-file') || '';
                if (file) {
                    const { openAlertPdf } = await import('./alerts-channel.js');
                    await openAlertPdf?.(file);
                }
                return;
            }
            if (alertCard.closest('#messages-thread-modal, #feedback-modal')) {
                const { closeSmoothModal } = await import('./ui.js');
                closeSmoothModal('messages-thread-modal');
                closeSmoothModal('feedback-modal');
            }
            const { focusSharedAlert } = await import('./alerts-channel.js');
            const state = await focusSharedAlert?.(
                alertCard.getAttribute('data-alert-share-id') || '',
                alertCard.getAttribute('data-alert-share-source') || '',
                Number(alertCard.getAttribute('data-alert-share-photo') || 0),
            );
            if (state !== 'opened') {
                alertCard.dataset.alertShareLive = '0';
                alertCard.classList.add('is-ended');
                alertCard.classList.remove('is-live');
                const kicker = alertCard.querySelector('.nt-alert-share-kicker');
                if (kicker) {
                    kicker.textContent = 'This alert has expired';
                    kicker.classList.add('is-expired');
                }
            }
            return;
        }
        const chip = event.target?.closest?.('.community-share-chip');
        if (!chip || chip.tagName === 'A') return;
        event.preventDefault();
        event.stopPropagation();
        chip.closest('.community-post-row')?.classList.remove('is-pressing');
        const opened = await openShareUrl(chip.getAttribute('data-share-url') || '');
        if (!opened && chip.getAttribute('data-share-kind') !== 'live' && typeof window.showToast === 'function') {
            window.showToast('Could not open that link.', 'error');
        }
    }, true);
}
