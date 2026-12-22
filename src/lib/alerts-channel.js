/**
 * Alerts channel UI — bell gateway, WhatsApp-style column, reactions.
 */
import { DYNAMIC_BASE_URL, REPLY_WORKER_URL, REGIONS, ROUTES, withBase } from './config.js';
import { noticeQuotePlain } from './feedback-quote.js';
import { fetchLinkPreview, hydrateLinkPreviews, linkPreviewMarkup, stripInlineLinkPreviews } from './link-preview.js';
import { safeStorage, escapeHTML, repairMojibake, formatAppTime, formatThreadDateLabel } from './utils.js';
import { prepareRichHtml, injectRichTextStyles, linkedPlainHtml } from './rich-text.js';
import { isPublicPreviewUrl } from './link-preview.js';
import { showCopyToast, showToast, triggerHaptic, openSmoothModal, closeSmoothModal } from './ui.js';
import { alertSharePath } from './share-links.js';
import { embedCommunityShareCards, stripCommunityShareUrls } from './share-chips.js';
import { isAdminAuthed } from './admin-chrome.js';
import { speakOperatorCopy } from './operator-speech.js';
import { awardMark } from './rider-marks.js';
import { $account } from './account.js';
import { $currentRouteId, $userRegion } from '../store.js';
import { loadAlertImageBlob, pruneExpiredAlertImages, resolveCachedAlertImage } from './alert-image-cache.js';
import { pictureWasShown, picturesWaitForTap, posterLoadPlan, rememberPicture, heldPictureAskInnerHtml, settleHeldPicture, loadPicturePreview } from './data-saver.js';
import { armGifPlayers, isGifUrl } from './gif-play.js';
import { imageMetaForUrl, sanitizePicturePreview, tinyJpegFromBlob, imageMetaKey, imageMetaRow } from './picture-preview.js';
import { groupScheduleSheets, scheduleRouteTitle, scheduleSheetRowLabel } from './schedule-sheet-list.js';
import {
    ALERTS_PAGE_SIZE,
    ALERT_PIN_SVG,
    ALERT_REACTION_KEYS,
    ALERT_REACTION_EMOJI,
    buildAlertReactionBreakdown,
    noticeTimestamp,
    isNoticeLive,
    noticeScopeKeys as scopeKeysFor,
    parseNoticeBucket,
    mergeUnionNotices,
    highestSeverity,
    criticalNotices,
    pageAlertsFeed,
    seenStorageKey,
    reactionStorageKey,
    shouldForceOpen,
    pickAutoOpenNotice as pickAutoOpenFromFeed,
    sanitizeAlertImageUrl,
    sanitizeInlineAlertImageUrl,
    sanitizeAlertVideoUrl,
    sanitizeAlertPdfUrl,
    alertVideoEmbedUrl,
    alertVideoKind,
    renderAlertVideoMarkup,
    videoPosterMap,
    renderAlertPdfMarkup,
    renderOfficeFileMarkup,
    collectNoticeImageUrls,
    hoistAlertImagesFromHtml,
    layoutAlertPost,
    alertPosterGridPlan,
    alertPosterGridClass,
    layoutMessageMedia,
    messageWithLegacyAlertImages,
    noticeForInstalledPhones,
    alertCopyNeedsSeeMore,
    buildAlertSeeMoreMarkup,
    expandAlertSeeMore,
    stripAlertSignoffHtml,
    noticeScopeLabel,
    shouldIgnoreAlertLongPress,
    buildNoticesMeta,
    isNoticePinned,
    listNoticesInTarget,
} from './alerts-feed.js';
import { buildPollShellHtml, hydratePollResults } from './alert-poll.js';

export {
    ALERTS_PAGE_SIZE,
    parseNoticeBucket,
    mergeUnionNotices,
    highestSeverity,
    pageAlertsFeed,
    sanitizeAlertImageUrl,
    collectNoticeImageUrls,
    hoistAlertImagesFromHtml,
    layoutAlertPost,
    buildNoticesMeta,
    shouldForceOpen,
};

/** @type {object[]} */
let cachedLiveNotices = [];
let visibleCount = ALERTS_PAGE_SIZE;
let highlightNoticeId = null;
let channelBound = false;
/** When set, SEO pages keep every route bucket for this page (corridor or region). */
let scopeKeyOverride = null;

/**
 * Pin the union for this document. One route, or every route on a corridor or region page.
 * Does not write the commuter's saved region.
 */
export function useNoticeScope(region, routeIds = []) {
    const ids = (Array.isArray(routeIds) ? routeIds : [])
        .map((id) => String(id || '').trim())
        .filter((id) => id && ROUTES[id]);
    const keys = scopeKeysFor(region, '');
    ids.forEach((id) => {
        if (!keys.includes(id)) keys.push(id);
    });
    scopeKeyOverride = new Set(keys);
    try {
        $userRegion.set(String(region || '').trim() || 'GP');
        $currentRouteId.set(ids.length === 1 ? ids[0] : null);
    } catch { /* atoms are optional during a bare import */ }
    return keys;
}

export function clearNoticeScopeOverride() {
    scopeKeyOverride = null;
}

/** Region a shared alert belongs to. `all` is already in every board, so it stays put. */
export function sharedAlertRegion(source) {
    const key = String(source || '').trim();
    const regional = /^all_(GP|WC|KZN|EC)$/i.exec(key);
    if (regional) return { region: regional[1].toUpperCase(), routeId: '' };
    const route = ROUTES[key];
    const region = String(route?.region || '').toUpperCase();
    if (region && REGIONS[region]) return { region, routeId: key };
    return null;
}

let sharedSheet = false;
let sharedSheetTicket = 0;
let sharedSheetHomeRegion = '';
let boardNoticeSnapshot = null;

export function sharedAlertSheetOpen() {
    return sharedSheet;
}

function beginSharedAlertSheet(region, routeId) {
    sharedSheetTicket += 1;
    const ticket = sharedSheetTicket;
    if (!sharedSheet) boardNoticeSnapshot = cachedLiveNotices.slice();
    sharedSheet = true;
    sharedSheetHomeRegion = String($userRegion.get() || 'GP').toUpperCase();
    scopeKeyOverride = new Set(noticeScopeKeys(region, routeId));
    const sub = document.getElementById('alerts-channel-sub');
    const name = REGIONS[region]?.name || region;
    if (sub) sub.textContent = `${name} service updates`;
    return ticket;
}

function endSharedAlertSheet() {
    if (!sharedSheet) return;
    sharedSheet = false;
    sharedSheetTicket += 1;
    scopeKeyOverride = null;
    sharedSheetHomeRegion = '';
    const sub = document.getElementById('alerts-channel-sub');
    if (sub) sub.textContent = 'Service updates for your line';
    if (boardNoticeSnapshot) {
        cachedLiveNotices = boardNoticeSnapshot;
        const restored = boardNoticeSnapshot;
        boardNoticeSnapshot = null;
        applyBellFromNotices(restored);
    }
}

/** A board refresh that finishes while another region's sheet is open. Keep that home list for Close. */
export function noteSharedBoardNotices(list) {
    if (!sharedSheet || !Array.isArray(list) || !list.length) return;
    const homeKeys = new Set(noticeScopeKeys(sharedSheetHomeRegion, $currentRouteId.get()));
    const foreign = list.some((notice) => {
        const key = String(notice?._sourceKey || '');
        return key && !homeKeys.has(key);
    });
    if (foreign) return;
    boardNoticeSnapshot = list.slice();
}

export function noticeScopeKeys(region, routeId) {
    return scopeKeysFor(region, routeId && ROUTES[routeId] ? routeId : '');
}

export function hasSeenNotice(notice) {
    try {
        return safeStorage.getItem(seenStorageKey(notice)) === 'true';
    } catch {
        return false;
    }
}

export function markNoticeSeen(notice) {
    try { safeStorage.setItem(seenStorageKey(notice), 'true'); } catch { /* ignore */ }
}

export function markNoticesSeen(notices) {
    (notices || []).forEach(markNoticeSeen);
}

export function unseenNotices(notices) {
    return (notices || []).filter((n) => !hasSeenNotice(n));
}

export function pickAutoOpenNotice(notices) {
    return pickAutoOpenFromFeed(notices, hasSeenNotice);
}

export function resolveAlertImageSrc(path) {
    const clean = sanitizeAlertImageUrl(path);
    if (clean) {
        if (/^https:\/\//i.test(clean)) return clean;
        return withBase(clean.replace(/^\//, ''));
    }
    return sanitizeInlineAlertImageUrl(path) || '';
}

export function getCachedLiveNotices() {
    return cachedLiveNotices.slice();
}

export function setCachedLiveNotices(list) {
    cachedLiveNotices = Array.isArray(list) ? list.slice() : [];
    return cachedLiveNotices;
}

/** Keep only notices in the current union (global + region + this route). */
export function scopedLiveNotices(list = cachedLiveNotices, region = $userRegion.get() || 'GP', routeId = $currentRouteId.get()) {
    const keys = scopeKeyOverride || new Set(noticeScopeKeys(region, routeId));
    return (Array.isArray(list) ? list : []).filter((n) => keys.has(n._sourceKey));
}

/** Last notices_meta stamp we already hydrated per scope key. */
const noticesMetaStamp = Object.create(null);
/** Last parsed bucket kept when meta says nothing changed. */
const noticesBucketCache = Object.create(null);
let unionNoticesInFlight = null;
let unionNoticesInFlightKey = '';

async function fetchBucket(key, { force = false } = {}) {
    try {
        if (!force) {
            try {
                const metaRes = await fetch(
                    `${DYNAMIC_BASE_URL}notices_meta/${encodeURIComponent(key)}.json?t=${Date.now()}`,
                    { cache: 'no-store' }
                );
                if (metaRes.ok) {
                    const meta = await metaRes.json();
                    const stamp = meta && typeof meta === 'object'
                        ? `${meta.latestId || ''}|${meta.latestAt || 0}|${meta.liveCount || 0}|${meta.latestCriticalAt || 0}`
                        : '';
                    if (stamp && stamp === noticesMetaStamp[key] && Array.isArray(noticesBucketCache[key])) {
                        return noticesBucketCache[key];
                    }
                    if (stamp) noticesMetaStamp[key] = stamp;
                }
            } catch { /* meta is optional; fall through to full bucket */ }
        }
        const res = await fetch(`${DYNAMIC_BASE_URL}notices/${encodeURIComponent(key)}.json?t=${Date.now()}`);
        if (!res.ok) return noticesBucketCache[key] || [];
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) throw new Error('Captive Portal Detected');
        const parsed = parseNoticeBucket(await res.json(), key);
        noticesBucketCache[key] = parsed;
        return parsed;
    } catch (e) {
        if (e?.message === 'Captive Portal Detected') throw e;
        return noticesBucketCache[key] || [];
    }
}

export async function fetchUnionNotices(region, routeId, { force = false } = {}) {
    const keys = scopeKeyOverride ? [...scopeKeyOverride] : noticeScopeKeys(region, routeId);
    const flightKey = `${keys.join(',')}|${force ? 1 : 0}`;
    if (unionNoticesInFlight && unionNoticesInFlightKey === flightKey) {
        return unionNoticesInFlight;
    }
    unionNoticesInFlightKey = flightKey;
    unionNoticesInFlight = Promise.all(keys.map((key) => fetchBucket(key, { force })))
        .then((buckets) => mergeUnionNotices(buckets))
        .finally(() => {
            if (unionNoticesInFlightKey === flightKey) {
                unionNoticesInFlight = null;
                unionNoticesInFlightKey = '';
            }
        });
    return unionNoticesInFlight;
}

function formatPosted(notice) {
    const ts = noticeTimestamp(notice);
    if (!ts) return '';
    return formatAppTime(ts);
}

function renderDateChip(ts) {
    const label = formatThreadDateLabel(ts);
    if (!label) return '';
    return `<div class="flex justify-center w-full my-3" data-alert-date-chip>
        <span class="nt-chip community-day-chip">${escapeHTML(label)}</span>
    </div>`;
}

function severityChrome(severity) {
    if (severity === 'critical') {
        return {
            bar: 'border-red-500',
            strip: 'nt-alert-strip-critical bg-red-600 text-white',
            chip: 'text-white',
            emoji: '🔴',
            label: 'Critical',
        };
    }
    if (severity === 'warning') {
        return {
            bar: 'border-amber-500',
            strip: 'nt-alert-strip-warning bg-amber-500 text-gray-900',
            chip: 'text-gray-900',
            emoji: '🟡',
            label: 'Warning',
        };
    }
    return {
        bar: 'border-blue-500',
        strip: 'nt-alert-strip-info bg-blue-50 text-blue-800',
        chip: 'text-blue-700',
        emoji: '',
        label: 'Info',
    };
}

function renderPosterHtml(urls, notice = null) {
    return renderLazyPosterHtml(urls, notice);
}

function previewDataAttrs(notice, path) {
    const row = imageMetaForUrl(notice?.imageMeta, path);
    let attrs = '';
    if (row.preview) attrs += ` data-nt-preview="${escapeHTML(row.preview)}"`;
    if (row.bytes > 0) attrs += ` data-nt-bytes="${row.bytes}"`;
    return attrs;
}

export function renderLazyPosterHtml(urls, notice = null) {
    if (!urls.length) return '';
    const spinner = `<svg class="animate-spin h-6 w-6 text-blue-600 dark:text-blue-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>`;
    const noticeId = escapeHTML(String(notice?.id || ''));
    const expiresAt = escapeHTML(String(notice?.expiresAt || ''));
    const plan = alertPosterGridPlan(urls.length);
    const extra = plan.extra;
    let photo = 0;
    const cells = urls.map((path, index) => {
        const href = resolveAlertImageSrc(path);
        if (!href) return '';
        photo += 1;
        const src = escapeHTML(href);
        const parked = index >= plan.shown;
        const more = index === plan.moreOn;
        const badge = more
            ? `<span class="nt-alert-more" aria-hidden="true">+${extra}</span>`
            : `<span class="nt-zoom-plus absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/40 text-white text-xs font-bold leading-none flex items-center justify-center border border-white/20 pointer-events-none select-none shadow-sm" aria-hidden="true">+</span>`;
        const label = more ? `Show ${extra} more pictures` : 'View picture';
        const span = plan.layout === 'triple' && index === 2 && !parked;
        const frame = span
            ? 'col-span-2 aspect-[2/1] min-h-[8rem] max-h-72'
            : 'aspect-square min-h-[10rem] max-h-72';
        return `<button type="button" data-alert-lightbox="${src}" data-alert-photo="${photo}" data-alert-notice-id="${noticeId}" data-alert-expires="${expiresAt}"${previewDataAttrs(notice, path)} aria-label="${label}" class="relative block w-full ${frame} focus:outline-none cursor-zoom-in rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 shadow-sm active:scale-[0.99] transition-transform${parked ? ' hidden' : ''}">
            <span class="nt-alert-poster-loading absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-900 pointer-events-none" aria-hidden="true">${spinner}</span>
            <img alt="" referrerpolicy="no-referrer" draggable="false" decoding="async" class="nt-alert-poster-img absolute inset-0 w-full h-full object-cover opacity-0">
            ${badge}
        </button>`;
    }).join('');
    return `<div class="${alertPosterGridClass(urls.length)} mt-2 mb-1" data-alert-media>${cells}</div>`;
}

function bindAlertVideoPlayers(root) {
    root.querySelectorAll('[data-alert-video-poster-pending]').forEach((img) => {
        if (img.dataset.ntVideoPosterBound === '1') return;
        img.dataset.ntVideoPosterBound = '1';
        const page = img.getAttribute('data-alert-video-page') || '';
        if (picturesWaitForTap() && !pictureWasShown(page)) return;
        const kind = alertVideoKind(page);
        const paint = (thumb) => {
            if (thumb && isPublicPreviewUrl(thumb) && img.isConnected) {
                rememberPicture(page);
                img.src = thumb;
            }
        };
        if (kind === 'vimeo') {
            const endpoint = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(page)}`;
            fetch(endpoint).then((res) => (res.ok ? res.json() : null)).then((data) => {
                const thumb = data && typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '';
                if (thumb) paint(thumb);
                else fetchLinkPreview(page, REPLY_WORKER_URL).then((preview) => paint(preview?.image));
            }).catch(() => {
                fetchLinkPreview(page, REPLY_WORKER_URL).then((preview) => paint(preview?.image));
            });
            return;
        }
        fetchLinkPreview(page, REPLY_WORKER_URL).then((preview) => paint(preview?.image)).catch(() => {});
    });
    root.querySelectorAll('[data-alert-video-play]').forEach((btn) => {
        if (btn.dataset.ntVideoBound === '1') return;
        btn.dataset.ntVideoBound = '1';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const src = btn.getAttribute('data-alert-video-src') || '';
            const host = btn.parentElement;
            if (!host || !src) return;
            if (!e.target.closest?.('[data-alert-video-play-chip]')) {
                if (typeof window.openLightbox === 'function') window.openLightbox('', host);
                return;
            }
            const kind = host.getAttribute('data-alert-video-kind') || alertVideoKind(src);
            if (kind === 'page') {
                window.open(src, '_blank', 'noopener');
                return;
            }
            if (kind === 'youtube' || kind === 'vimeo') {
                const embed = alertVideoEmbedUrl(src);
                if (!embed || host.querySelector('iframe')) return;
                const frame = document.createElement('iframe');
                frame.src = embed;
                frame.title = 'Video';
                frame.allowFullscreen = true;
                frame.setAttribute('allow', 'encrypted-media; picture-in-picture; fullscreen');
                frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                frame.className = 'aspect-video w-full max-h-72 bg-black';
                host.textContent = '';
                host.appendChild(frame);
                return;
            }
            const video = host.querySelector('video');
            if (!video) return;
            video.autoplay = false;
            video.preload = 'none';
            if (!video.getAttribute('src')) video.src = src;
            video.classList.remove('hidden');
            btn.classList.add('hidden');
            const started = video.play();
            if (started && typeof started.catch === 'function') started.catch(() => {});
        });
    });
}

function holdPosterForTap(host, startLoad) {
    if (!host || host.dataset.ntPosterHeld === '1') return;
    host.dataset.ntPosterHeld = '1';
    host.querySelector('.nt-alert-poster-loading')?.classList.add('hidden');
    let ask = host.querySelector('[data-nt-poster-ask]');
    if (!ask) {
        ask = document.createElement('span');
        ask.setAttribute('data-nt-poster-ask', '1');
        ask.className = 'nt-picture-hold-ask absolute inset-0 overflow-hidden bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300';
        ask.innerHTML = heldPictureAskInnerHtml();
        host.appendChild(ask);
    }
    const previewUrl = host.getAttribute('data-alert-lightbox') || '';
    settleHeldPicture(host, previewUrl);
    const onTap = (event) => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        host.removeEventListener('click', onTap, true);
        delete host.__ntPosterHoldTap;
        ask.remove();
        delete host.dataset.ntPosterHeld;
        host.querySelector('.nt-alert-poster-loading')?.classList.remove('hidden');
        startLoad();
    };
    host.__ntPosterHoldTap = onTap;
    host.addEventListener('click', onTap, true);
}

function releaseHeldPosters(root) {
    root?.querySelectorAll?.('[data-nt-poster-held]').forEach((host) => {
        if (host.__ntPosterHoldTap) {
            host.removeEventListener('click', host.__ntPosterHoldTap, true);
            delete host.__ntPosterHoldTap;
        }
        host.querySelector('[data-nt-poster-ask]')?.remove();
        delete host.dataset.ntPosterHeld;
        const img = host.querySelector('img.nt-alert-poster-img');
        if (img) {
            delete img.dataset.ntPosterBound;
            delete img.dataset.ntPosterStarted;
        }
        host.querySelector('.nt-alert-poster-loading')?.classList.remove('hidden');
    });
}

export function renderSharedMediaHtml(text, extraUrls = [], linkPreview = null) {
    const laid = layoutMessageMedia(text, extraUrls);
    const posters = laid.imageUrls.length ? renderLazyPosterHtml(laid.imageUrls) : '';
    return {
        ...laid,
        media: `${posters}${renderAlertVideoMarkup(laid.videoUrls, videoPosterMap(linkPreview, laid.videoUrls))}${renderAlertPdfMarkup(laid.pdfUrls, laid.pdfNames)}${renderOfficeFileMarkup(laid.officeItems)}`,
    };
}

export function hydrateAlertPosterImages(root = typeof document !== 'undefined' ? document : null) {
    if (!root?.querySelectorAll) return;
    watchAlertPosterHydration(root);
    bindAlertVideoPlayers(root);
    root.querySelectorAll('[data-alert-pdf]').forEach((btn) => {
        if (btn.dataset.ntPdfBound === '1') return;
        btn.dataset.ntPdfBound = '1';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openAlertPdf(btn.getAttribute('data-alert-pdf'));
        });
    });
    root.querySelectorAll('[data-alert-lightbox] img.nt-alert-poster-img').forEach((img) => {
        if (img.dataset.ntPosterBound === '1') return;
        img.dataset.ntPosterBound = '1';
        img.setAttribute('fetchpriority', 'high');
        img.decoding = 'async';
        const host = img.closest('[data-alert-lightbox]');
        const originalSrc = host?.getAttribute('data-alert-lightbox') || img.getAttribute('src') || '';
        if (!originalSrc) return;
        if (isGifUrl(originalSrc)) img.dataset.ntGifSrc = originalSrc;
        const startLoad = () => {
            if (img.dataset.ntPosterStarted === '1') return;
            img.dataset.ntPosterStarted = '1';
            rememberPicture(originalSrc);
            const rememberObjectUrl = (blob) => {
                if (!blob || !host) return '';
                try {
                    const prev = host.getAttribute('data-alert-object-url') || '';
                    const obj = URL.createObjectURL(blob);
                    host.setAttribute('data-alert-object-url', obj);
                    if (prev && prev.startsWith('blob:') && prev !== obj) {
                        try { URL.revokeObjectURL(prev); } catch { /* ignore */ }
                    }
                    return obj;
                } catch {
                    return '';
                }
            };
            loadAlertImageBlob(originalSrc, {
                expiresAt: Number(host?.getAttribute('data-alert-expires') || 0),
                noticeId: host?.getAttribute('data-alert-notice-id') || '',
            }).then((blob) => {
                const obj = rememberObjectUrl(blob);
                img.setAttribute('fetchpriority', 'high');
                if (obj) {
                    img.src = obj;
                    // Only this poster may replace the open picture. Any other
                    // download that finishes first was painting the wrong notice.
                    if (window._isLightboxMode && typeof window.ntPaintAlertLightbox === 'function') {
                        const full = document.getElementById('alert-image-lightbox-img');
                        const showing = String(full?.getAttribute('src') || '');
                        if (full && (showing === originalSrc || showing === obj)) {
                            window.ntPaintAlertLightbox(obj);
                        }
                    }
                    return;
                }
                if (!img.getAttribute('src')) img.src = originalSrc;
            }).catch(() => {
                if (!img.getAttribute('src')) img.src = originalSrc;
            });
        };
        if (posterLoadPlan(originalSrc) === 'show') {
            startLoad();
        } else if (host) {
            host.dataset.ntPosterChecking = '1';
            resolveCachedAlertImage(originalSrc).then((cached) => {
                if (!img.isConnected) return;
                delete host.dataset.ntPosterChecking;
                if (posterLoadPlan(originalSrc, { cached: !!cached }) === 'show') startLoad();
                else holdPosterForTap(host, startLoad);
            }).catch(() => {
                if (!img.isConnected) return;
                delete host.dataset.ntPosterChecking;
                holdPosterForTap(host, startLoad);
            });
        }
        const reveal = () => {
            if (img.dataset.ntPosterRevealed === '1') return;
            if (!(img.naturalWidth > 0)) return;
            img.dataset.ntPosterRevealed = '1';
            img.classList.remove('opacity-0');
            img.classList.add('opacity-100');
            host?.querySelector('.nt-alert-poster-loading')?.classList.add('hidden');
            armGifPlayers(host || img);
            host?.setAttribute('data-alert-ready', '1');
            const live = img.currentSrc || img.src || '';
            if (live.startsWith('blob:')) host?.setAttribute('data-alert-object-url', live);
        };
        const fail = () => {
            if (img.dataset.ntPosterRevealed === '1') return;
            img.dataset.ntPosterRevealed = '1';
            host?.querySelector('.nt-alert-poster-loading')?.classList.add('hidden');
            host?.removeAttribute('data-alert-ready');
        };
        const onLoad = () => {
            if (img.naturalWidth > 0) reveal();
        };
        let errors = 0;
        img.addEventListener('load', onLoad);
        img.addEventListener('error', () => {
            if (img.dataset.ntPosterRevealed === '1') return;
            const src = img.getAttribute('src') || '';
            if (src.startsWith('blob:') && originalSrc && img.dataset.ntBlobFailed !== '1') {
                img.dataset.ntBlobFailed = '1';
                img.src = originalSrc;
                return;
            }
            if (errors++ < 2 && src) {
                setTimeout(() => { img.src = src; }, 400 * errors);
                return;
            }
            fail();
        });
        if (img.complete && img.naturalWidth > 0) onLoad();
        else if (!img.complete) {
            const kick = () => {
                if (img.dataset.ntPosterRevealed === '1') return;
                if (img.naturalWidth > 0) {
                    reveal();
                    return;
                }
                if (!img.complete) setTimeout(kick, 4000);
            };
            setTimeout(kick, 4000);
        }
    });
    armGifPlayers(root);
}

function watchAlertPosterHydration(root) {
    const feed = root.id === 'alerts-feed' ? root : root.querySelector?.('#alerts-feed') || root;
    if (!feed || feed.__ntPosterWatch) return;
    feed.__ntPosterWatch = true;
    const mo = new MutationObserver(() => hydrateAlertPosterImages(feed));
    mo.observe(feed, { childList: true, subtree: true });
}

function renderPollHtml(notice) {
    return buildPollShellHtml(notice, { mode: 'live' });
}

function mineReactionKey(notice) {
    try { return safeStorage.getItem(reactionStorageKey(notice)) || ''; } catch { return ''; }
}

function renderReactionsHtml(notice, opts = {}) {
    const mine = mineReactionKey(notice);
    const { total, rows } = buildAlertReactionBreakdown(notice, mine);
    const wrapClass = opts.compact ? 'nt-alert-react-summary' : 'nt-alert-react-summary mt-2';
    const id = escapeHTML(String(notice.id || ''));
    const src = escapeHTML(String(notice._sourceKey || ''));
    if (!total) {
        return `<button type="button" class="${wrapClass} nt-alert-react-add inline-flex items-center justify-center w-[22px] h-[22px] rounded-full border border-gray-300 dark:border-gray-500 text-gray-500 dark:text-gray-300 bg-white dark:bg-gray-900 focus:outline-none" data-alert-summary="${id}" data-alert-react-add="1" data-alert-id="${id}" data-alert-src="${src}" aria-label="Add a reaction"><span class="text-sm font-bold leading-none" aria-hidden="true">+</span></button>`;
    }
    const faces = rows.map((row) => (
        `<span class="text-sm leading-none" aria-hidden="true">${row.emoji}</span>`
    )).join('');
    return `<button type="button" class="${wrapClass} nt-alert-react-hang inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-gray-100 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-100 focus:outline-none" data-alert-summary="${id}" data-alert-id="${id}" data-alert-src="${src}" aria-label="${total} reactions">
        <span class="inline-flex items-center gap-0.5">${faces}</span>
        <span class="text-[11px] font-bold tabular-nums">${total}</span>
    </button>`;
}

function hideAlertReactionPicker() {
    document.getElementById('alerts-reaction-picker')?.classList.add('hidden');
}

function openAlertReactionPicker(notice, anchorEl) {
    if (!notice || !anchorEl) return;
    hideAlertReactionBreakdown();
    let sheet = document.getElementById('alerts-reaction-picker');
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = 'alerts-reaction-picker';
        sheet.className = 'hidden fixed z-[130]';
        sheet.innerHTML = `<div class="nt-alert-react-pill flex items-center gap-0.5 px-2 py-1.5 rounded-full bg-gray-950/95 text-white shadow-2xl border border-white/10" data-alert-picker-row></div>`;
        document.body.appendChild(sheet);
        sheet.addEventListener('click', (e) => {
            const votes = e.target.closest?.('[data-alert-poll-count-toggle]');
            if (votes) {
                e.preventDefault();
                e.stopPropagation();
                const id = votes.getAttribute('data-alert-id');
                const src = votes.getAttribute('data-alert-src');
                const target = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
                hideAlertReactionPicker();
                if (target) toggleAlertPollRawCounts(target);
                return;
            }
            const btn = e.target.closest?.('[data-alert-react]');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const id = btn.getAttribute('data-alert-id');
            const src = btn.getAttribute('data-alert-src');
            const emoji = btn.getAttribute('data-alert-react');
            const target = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            hideAlertReactionPicker();
            if (target) submitAlertReaction(target, emoji);
        });
    }
    const mine = mineReactionKey(notice);
    const admin = isAdminAuthed();
    const reactBtns = ALERT_REACTION_KEYS.map((key) => (
        `<button type="button" data-alert-react="${escapeHTML(key)}" data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}" class="w-10 h-10 text-xl rounded-full ${
            mine === key ? 'bg-white/15 ring-1 ring-white/40' : 'hover:bg-white/10'
        }" aria-label="${mine === key ? 'Remove reaction' : `React ${ALERT_REACTION_EMOJI[key]}`}">${ALERT_REACTION_EMOJI[key]}</button>`
    )).join('');
    const removeMine = mine
        ? `<button type="button" data-alert-react="${escapeHTML(mine)}" data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}" class="text-[11px] font-bold text-white/90 px-3 py-1 rounded-full bg-white/10">Remove</button>`
        : '';
    const menuBtn = (attrs, label, danger = false) => (
        `<button type="button" ${attrs} class="nt-alert-admin-item${danger ? ' is-danger' : ''}">${label}</button>`
    );
    const pollCountBtn = admin && notice?.poll?.active
        ? menuBtn(`data-alert-poll-count-toggle data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}"`, notice.poll.showRawCounts || notice.poll.showParticipantCount ? 'Hide raw counts' : 'Show raw counts')
        : '';
    const adminMenu = pollCountBtn
        ? `<div class="nt-alert-admin-menu" role="menu">${pollCountBtn}</div>`
        : '';
    sheet.innerHTML = `<div class="flex flex-col items-center gap-2">
        <div class="nt-alert-react-pill flex items-center gap-0.5 px-2 py-1.5 rounded-full bg-gray-950/95 text-white shadow-2xl border border-white/10" data-alert-picker-row>${reactBtns}</div>
        ${removeMine}
        ${adminMenu}
    </div>`;
    const rect = anchorEl.getBoundingClientRect();
    sheet.classList.remove('hidden');
    const pillW = Math.min(320, window.innerWidth - 16);
    const pressX = Number(anchorEl._ntPx);
    const pressY = Number(anchorEl._ntPy);
    const midX = Number.isFinite(pressX) ? pressX : (rect.left + rect.width / 2);
    const anchorY = Number.isFinite(pressY) ? pressY : rect.top;
    const left = Math.max(8, Math.min(window.innerWidth - pillW - 8, midX - (pillW / 2)));
    const pickerH = sheet.offsetHeight || (admin ? 148 : 58);
    // Keep the pill and Delete off the finger. A menu under the press
    // gets selected with the alert text and the phone shows Copy / Share.
    const gap = 36;
    let top = anchorY - pickerH - gap;
    if (top < 8) top = Math.min(window.innerHeight - pickerH - 8, anchorY + gap);
    sheet.style.left = `${left}px`;
    sheet.style.top = `${top}px`;
    clearAlertTextSelection();
    triggerHaptic();
}

function clearAlertTextSelection() {
    try {
        const sel = window.getSelection?.();
        if (!sel || sel.isCollapsed || sel.rangeCount < 1) return;
        const node = sel.anchorNode;
        const el = node && node.nodeType === 1 ? node : node?.parentElement;
        if (!el?.closest?.('.nt-alert-card, #alerts-reaction-picker, #alerts-channel')) return;
        sel.removeAllRanges();
    } catch { /* ignore */ }
}

let alertDeleteAsk = null;

function askDeleteAlert() {
    const modal = document.getElementById('alert-delete-modal');
    if (!modal) {
        showToast('Could not open the delete check.', 'error');
        return Promise.resolve(false);
    }
    if (alertDeleteAsk) return alertDeleteAsk;
    const pending = new Promise((resolve) => {
        const cancelBtn = document.getElementById('alert-delete-cancel');
        const okBtn = document.getElementById('alert-delete-confirm');
        let settled = false;
        const finish = (choice) => {
            if (settled) return;
            settled = true;
            alertDeleteAsk = null;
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
            finish(true);
        };
        document.addEventListener('keydown', onKey);
        modal.classList.remove('hidden');
        (cancelBtn || okBtn)?.focus();
    });
    alertDeleteAsk = pending;
    return pending;
}

async function deleteAlertForEveryone(notice) {
    if (!notice || !isAdminAuthed()) return;
    const ok = await askDeleteAlert();
    if (!ok) return;
    try {
        const { ensureAdminLoaded } = await import('./admin-bridge.js');
        const Admin = await ensureAdminLoaded();
        if (!Admin?.archiveActiveNotice || !Admin.getAuthKey) {
            showToast('Admin tools unavailable.', 'error');
            return;
        }
        const secret = await Admin.getAuthKey();
        if (!secret) {
            showToast('Sign in as admin to delete alerts.', 'error');
            return;
        }
        const sourceKey = notice._sourceKey || '';
        const archived = await Admin.archiveActiveNotice(sourceKey, secret, notice, notice.id);
        if (!archived) {
            showToast('Could not delete this alert.', 'error');
            return;
        }
        cachedLiveNotices = cachedLiveNotices.filter((n) => !(
            String(n.id) === String(notice.id) && String(n._sourceKey) === String(sourceKey)
        ));
        renderAlertsChannel(cachedLiveNotices);
        applyBellFromNotices(cachedLiveNotices);
        showToast('Alert deleted for everyone.', 'success');
        triggerHaptic();
    } catch (e) {
        console.warn('Alert delete failed', e);
        showToast('Could not delete this alert.', 'error');
    }
}

async function patchLiveAlert(notice, fields, { successToast, failToast } = {}) {
    if (!notice || !isAdminAuthed()) return false;
    try {
        const { ensureAdminLoaded } = await import('./admin-bridge.js');
        const Admin = await ensureAdminLoaded();
        if (!Admin?.patchLiveNoticeFields || !Admin.getAuthKey) {
            showToast('Admin tools unavailable.', 'error');
            return false;
        }
        const secret = await Admin.getAuthKey();
        if (!secret) {
            showToast('Sign in as admin to update alerts.', 'error');
            return false;
        }
        const sourceKey = notice._sourceKey || '';
        const next = await Admin.patchLiveNoticeFields(sourceKey, notice.id, fields, secret);
        if (!next) {
            showToast(failToast || 'Could not update this alert.', 'error');
            return false;
        }
        cachedLiveNotices = cachedLiveNotices.map((n) => (
            String(n.id) === String(notice.id) && String(n._sourceKey) === String(sourceKey)
                ? { ...n, ...next, _sourceKey: sourceKey, _reactPath: n._reactPath }
                : n
        ));
        renderAlertsChannel(cachedLiveNotices);
        applyBellFromNotices(cachedLiveNotices);
        if (successToast) showToast(successToast, 'success');
        triggerHaptic();
        return true;
    } catch (e) {
        console.warn('Alert patch failed', e);
        showToast(failToast || 'Could not update this alert.', 'error');
        return false;
    }
}

export async function toggleAlertPinned(notice) {
    const pinned = !isNoticePinned(notice);
    return patchLiveAlert(notice, {
        pinned,
        pinnedAt: pinned ? Date.now() : null,
    }, {
        successToast: pinned ? 'Alert pinned to the bottom of the feed.' : 'Alert unpinned.',
        failToast: 'Could not update pin.',
    });
}

export async function toggleAlertPollRawCounts(notice) {
    if (!notice?.poll?.active) return false;
    const showRawCounts = !(notice.poll.showRawCounts || notice.poll.showParticipantCount);
    return patchLiveAlert(notice, {
        poll: { ...notice.poll, showRawCounts },
    }, {
        successToast: showRawCounts ? 'Poll also shows vote counts.' : 'Poll hides vote counts.',
        failToast: 'Could not update poll counts.',
    });
}

let reactionBreakdownPushed = false;

function hideAlertReactionBreakdown(fromPop = false) {
    const sheet = document.getElementById('alerts-reaction-breakdown');
    const open = !!(sheet && !sheet.classList.contains('hidden'));
    if (!fromPop && open && reactionBreakdownPushed) {
        try { history.back(); } catch { /* ignore */ }
        return;
    }
    sheet?.classList.add('hidden');
    reactionBreakdownPushed = false;
}

function openAlertReactionBreakdown(notice) {
    if (!notice) return;
    hideAlertReactionPicker();
    let sheet = document.getElementById('alerts-reaction-breakdown');
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = 'alerts-reaction-breakdown';
        sheet.className = 'hidden fixed inset-0 z-[132]';
        sheet.innerHTML = `
            <div class="absolute inset-0 bg-black/50" data-breakdown-scrim></div>
            <div data-sheet-card class="absolute left-0 right-0 bottom-0 bg-white dark:bg-gray-800 rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-gray-700 px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div class="flex justify-center mb-3"><span class="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" aria-hidden="true"></span></div>
                <p class="text-base font-black text-gray-900 dark:text-white mb-3" data-breakdown-title>Reactions</p>
                <div class="flex flex-wrap gap-2" data-breakdown-chips></div>
                <div class="mt-1 hidden max-h-64 overflow-y-auto" data-alert-react-people></div>
            </div>`;
        document.body.appendChild(sheet);
        sheet.querySelector('[data-breakdown-scrim]')?.addEventListener('click', hideAlertReactionBreakdown);
        sheet.addEventListener('click', (e) => {
            const lookup = e.target.closest?.('[data-alert-react-lookup]');
            if (lookup) {
                e.preventDefault();
                e.stopPropagation();
                const uid = lookup.getAttribute('data-alert-react-lookup') || '';
                hideAlertReactionBreakdown();
                if (uid && typeof window.Admin?.openUserTrustLookup === 'function') {
                    window.Admin.openUserTrustLookup({ uid });
                }
                return;
            }
            const who = e.target.closest?.('[data-alert-react-who]');
            if (who) {
                e.preventDefault();
                e.stopPropagation();
                const host = sheet.querySelector('[data-alert-react-people]');
                const emoji = who.getAttribute('data-alert-react-who') || '';
                sheet.querySelectorAll('[data-alert-react-who]').forEach((el) => {
                    el.classList.toggle('ring-1', el === who);
                    el.classList.toggle('ring-blue-400', el === who);
                });
                if (host && sheet._alertNotice) void paintAlertReactionPeople(host, sheet._alertNotice, emoji);
                return;
            }
            const btn = e.target.closest?.('[data-alert-react]');
            if (!btn) return;
            e.preventDefault();
            const id = btn.getAttribute('data-alert-id');
            const src = btn.getAttribute('data-alert-src');
            const emoji = btn.getAttribute('data-alert-react');
            const target = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            hideAlertReactionBreakdown();
            if (target && emoji) submitAlertReaction(target, emoji);
        });
    }
    const mine = mineReactionKey(notice);
    const { total, rows } = buildAlertReactionBreakdown(notice, mine);
    const title = sheet.querySelector('[data-breakdown-title]');
    if (title) title.textContent = total === 1 ? '1 reaction' : `${total} reactions`;
    const chips = sheet.querySelector('[data-breakdown-chips]');
    if (chips) {
        const admin = isAdminAuthed();
        chips.innerHTML = rows.map((row) => {
            const face = `${row.emoji} <span class="tabular-nums">${row.count}</span>`;
            if (admin) {
                return `<button type="button" data-alert-react-who="${escapeHTML(row.key)}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-600 text-sm font-bold text-gray-900 dark:text-white${row.mine ? ' ring-1 ring-blue-400' : ''}" aria-label="Who reacted ${escapeHTML(row.emoji)}">${face}</button>`;
            }
            return row.mine
                ? `<button type="button" data-alert-react="${escapeHTML(row.key)}" data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-600 text-sm font-bold text-gray-900 dark:text-white ring-1 ring-blue-400" aria-label="Remove reaction">${face}</button>`
                : `<span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-900/80 border border-gray-200 dark:border-gray-600 text-sm font-bold text-gray-900 dark:text-white">${face}</span>`;
        }).join('');
    }
    const people = sheet.querySelector('[data-alert-react-people]');
    sheet._alertNotice = notice;
    if (people) {
        people.classList.add('hidden');
        people.innerHTML = '';
        if (isAdminAuthed()) {
            people.classList.remove('hidden');
            people.innerHTML = '<p class="px-1 py-2 text-sm text-gray-500">Loading who reacted...</p>';
            void paintAlertReactionPeople(people, notice, '');
        }
    }
    sheet.classList.remove('hidden');
    if (!reactionBreakdownPushed) {
        reactionBreakdownPushed = true;
        try { history.pushState({ sheet: 'alert-reactions' }, '', location.hash || '#alerts'); } catch { /* ignore */ }
    }
    triggerHaptic();
}

function renderPostCard(notice, opts = {}) {
    const severity = notice.severity || 'info';
    const chrome = severityChrome(severity);
    const layout = layoutAlertPost(notice);
    const highlight = opts.highlight && String(notice.id) === String(opts.highlight);
    const communityPreview = linkPreviewMarkup(notice).includes('nt-community-share-card');
    const body = stripInlineLinkPreviews(communityPreview
        ? stripCommunityShareUrls(prepareRichHtml(stripAlertSignoffHtml(layout.body)))
        : embedCommunityShareCards(prepareRichHtml(stripAlertSignoffHtml(layout.body))));
    const titleHtml = layout.title
        ? `<h3 class="text-base font-black text-gray-900 dark:text-white leading-snug mb-2" data-alert-title>${linkedPlainHtml(layout.title)}</h3>`
        : '';
    const mediaHtml = `${renderPosterHtml(layout.imageUrls, notice)}${renderAlertVideoMarkup(layout.videoUrls, videoPosterMap(notice?.linkPreview, layout.videoUrls))}${renderAlertPdfMarkup(layout.pdfUrls, layout.pdfNames)}${renderOfficeFileMarkup(layout.officeItems)}`;
    const bodyHtml = body
        ? (alertCopyNeedsSeeMore(body)
            ? buildAlertSeeMoreMarkup(body, { className: mediaHtml ? 'mt-3' : '' })
            : `<div class="nt-rich-body text-sm text-gray-800 dark:text-gray-200 leading-relaxed ${mediaHtml ? 'mt-3' : ''}" data-alert-body>${body}</div>`)
        : '';
    let extra = '';
    if (notice.ctaUrl && notice.ctaText && !sanitizeAlertVideoUrl(notice.ctaUrl) && !sanitizeAlertPdfUrl(notice.ctaUrl)) {
        extra += `<a href="${escapeHTML(notice.ctaUrl)}" target="_blank" rel="noopener" class="mt-3 nt-btn-tonal w-full">${escapeHTML(notice.ctaText)}</a>`;
    }
    const rawHtml = repairMojibake(notice.message || notice.text || '');
    const snippet = htmlToPlainSnippet(rawHtml, 6).replace(/[—–].*/, '').trim();
    const signoff = String(notice.authorName || notice.signoff || 'Next Train Ops').replace(/^[-—–]\s*/, '').trim() || 'Next Train Ops';
    const when = formatPosted(notice);
    const ts = noticeTimestamp(notice);
    const scope = isAdminAuthed() ? noticeScopeLabel(notice._sourceKey) : '';
    const sourceName = notice.sourceName ? escapeHTML(notice.sourceName) : '';
    const sourceUrl = notice.sourceUrl ? escapeHTML(notice.sourceUrl) : '';
    const sourceHtml = sourceName
        ? (sourceUrl
            ? `<a href="${sourceUrl}" target="_blank" rel="noopener" class="nt-alert-source"><span aria-hidden="true">📰</span>Source: ${sourceName}</a>`
            : `<span class="nt-alert-source"><span aria-hidden="true">📰</span>Source: ${sourceName}</span>`)
        : '';
    const timeHtml = when
        ? `<time class="nt-alert-time" datetime="${escapeHTML(ts ? new Date(ts).toISOString() : '')}">${escapeHTML(when)}</time>`
        : '';
    const adminMetaHtml = scope
        ? `<span class="nt-alert-scope">${escapeHTML(scope)}</span>`
        : '';
    const replyBtn = `<button type="button" class="nt-alert-reply text-xs font-bold inline-flex items-center gap-1 px-3 py-1.5 rounded-full shrink-0 focus:outline-none" data-alert-reply="${escapeHTML(String(notice.id || ''))}" data-alert-snippet="${escapeHTML(snippet)}"><svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>Reply</button>`;
    const footerHtml = `<div class="nt-alert-card-footer">
            <div class="nt-alert-meta-row">
                <div class="nt-alert-meta-source">${sourceHtml}</div>
                <div class="nt-alert-meta-when">${timeHtml}</div>
            </div>
            <div class="nt-alert-action-row">
                ${renderReactionsHtml(notice, { compact: true })}
                <div class="nt-alert-action-meta">${adminMetaHtml}${replyBtn}</div>
            </div>
        </div>`;
    const cardRing = opts.flash
        ? 'nt-alert-force-flash'
        : highlight
            ? 'ring-2 ring-red-400 ring-offset-2 dark:ring-offset-gray-950'
            : 'ring-1 ring-black/5 dark:ring-white/10';
    return `<article id="alert-post-${escapeHTML(String(notice.id || ''))}" data-alert-post="${escapeHTML(String(notice.id || ''))}" data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}" class="nt-alert-card bg-white dark:bg-gray-800 rounded-2xl shadow-md ${cardRing} border-l-4 ${chrome.bar} border border-gray-200/80 dark:border-gray-700 p-0 overflow-hidden select-none">
        <div class="nt-alert-strip flex items-center justify-between gap-2 px-3 py-1 ${chrome.strip}">
            <span class="nt-alert-signoff text-xs font-semibold leading-none tracking-wide">${escapeHTML(signoff)}</span>
            <span class="nt-alert-chip-wrap inline-flex items-center gap-1.5 shrink-0">
                ${isNoticePinned(notice) ? `<span class="nt-alert-pin" title="Pinned" aria-label="Pinned">${ALERT_PIN_SVG}<span class="nt-alert-pin-label">Pinned</span></span>` : ''}
                <span class="nt-alert-chip inline-flex items-center shrink-0 px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none ${chrome.chip}">${chrome.emoji ? `${chrome.emoji} ` : ''}${chrome.label}</span>
            </span>
        </div>
        <div class="px-4 pt-3 pb-4">
        ${titleHtml}
        ${mediaHtml}
        ${linkPreviewMarkup(notice)}
        ${bodyHtml}
        ${extra}
        ${renderPollHtml(notice)}
        ${footerHtml}
        </div>
    </article>`;
}

function htmlToPlainSnippet(html, maxWords = 8) {
    if (!html) return '';
    // Cap first. An image-only notice can carry a multi-megabyte data URL, and
    // parsing that freezes the phone. Copy is the words, not the picture.
    let spaced = String(html);
    if (spaced.length > 12000) spaced = spaced.slice(0, 12000);
    spaced = spaced
        .replace(/<img\b[^>]*>/gi, ' ')
        .replace(/<video\b[^>]*>[\s\S]*?<\/video>/gi, ' ')
        .replace(/\bdata:[^,\s]{0,80},[a-z0-9+/=\s]{40,}/gi, ' ')
        .replace(/<\s*br\s*\/?>/gi, ' ')
        .replace(/<\/\s*(h[1-6]|p|div|li|tr|section|article)\s*>/gi, ' ')
        .replace(/<\s*(h[1-6]|p|div|li|tr|section|article)(\s[^>]*)?>/gi, ' ');
    let text = '';
    try {
        const doc = new DOMParser().parseFromString(spaced, 'text/html');
        text = doc.body?.textContent || '';
    } catch {
        text = spaced.replace(/<[^>]+>/g, ' ');
    }
    text = text.replace(/\s+/g, ' ').trim();
    const words = text.split(/\s+/).filter(Boolean);
    return words.slice(0, maxWords).join(' ') + (words.length > maxWords ? '...' : '');
}

function renderPinStrip(notices) {
    const crit = criticalNotices(notices);
    const host = document.getElementById('alerts-pin-strip');
    if (!host) return;
    if (!crit.length) {
        host.innerHTML = '';
        host.classList.add('hidden');
        return;
    }
    host.classList.remove('hidden');
    host.innerHTML = crit.map((n) => {
        const snippet = escapeHTML(htmlToPlainSnippet(n.message || n.text || '', 10) || 'Critical advisory');
        return `<button type="button" data-alert-jump="${escapeHTML(String(n.id || ''))}" class="w-full text-left px-3 py-2.5 rounded-xl bg-red-600 text-white shadow-sm mb-2 last:mb-0 focus:outline-none">
            <p class="text-xs font-bold opacity-80">Pinned · Critical</p>
            <p class="text-sm font-bold leading-snug mt-0.5 line-clamp-2">${snippet}</p>
        </button>`;
    }).join('');
}

export function renderAlertsChannel(notices = cachedLiveNotices, opts = {}) {
    injectRichTextStyles();
    const feed = document.getElementById('alerts-feed');
    const empty = document.getElementById('alerts-empty');
    const earlierBtn = document.getElementById('alerts-load-earlier');
    if (!feed) return false;

    const incoming = Array.isArray(notices) ? notices : [];
    cachedLiveNotices = incoming;
    const list = scopedLiveNotices(incoming);
    if (opts.resetVisible) visibleCount = ALERTS_PAGE_SIZE;
    if (opts.highlightId) highlightNoticeId = opts.highlightId;

    renderPinStrip(list);

    if (!list.length) {
        feed.innerHTML = '';
        empty?.classList.remove('hidden');
        earlierBtn?.classList.add('hidden');
        pruneExpiredAlertImages(list);
        return true;
    }
    empty?.classList.add('hidden');

    const page = pageAlertsFeed(list, visibleCount);
    if (earlierBtn) {
        earlierBtn.classList.toggle('hidden', page.hiddenCount <= 0);
        earlierBtn.textContent = page.hiddenCount > 0
            ? `Show earlier (${page.hiddenCount})`
            : 'Show earlier';
    }
    let lastDay = '';
    const parts = [];
    page.visible.forEach((n) => {
        const ts = noticeTimestamp(n);
        const day = ts ? new Date(ts).toDateString() : '';
        if (day && day !== lastDay) {
            parts.push(renderDateChip(ts));
            lastDay = day;
        }
        parts.push(renderPostCard(n, {
            highlight: opts.flash ? null : highlightNoticeId,
            flash: !!opts.flash && String(n.id) === String(highlightNoticeId),
        }));
    });
    const html = parts.join('');
    if (feed.dataset.ntAlertsSig === html) {
        hydrateAlertPosterImages(feed);
        hydratePollResults(feed);
        hydrateLinkPreviews(feed, REPLY_WORKER_URL);
        return true;
    }
    feed.dataset.ntAlertsSig = html;
    feed.innerHTML = html;
    pruneExpiredAlertImages(list);
    hydrateAlertPosterImages(feed);
    hydratePollResults(feed);
    hydrateLinkPreviews(feed, REPLY_WORKER_URL);
    return true;
}

function scrollFeedTo(noticeId, toBottom = false) {
    const scroller = document.getElementById('alerts-channel-scroll');
    if (!scroller) return;
    if (noticeId) {
        const el = document.getElementById(`alert-post-${noticeId}`);
        if (el) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
    }
    if (toBottom) {
        requestAnimationFrame(() => {
            scroller.scrollTop = scroller.scrollHeight;
        });
    }
}

/** Put the top of a force-opened card at the top of the feed scroller. */
function alignAlertCardTop(noticeId) {
    const scroller = document.getElementById('alerts-channel-scroll');
    const el = document.getElementById(`alert-post-${noticeId}`);
    if (!scroller || !el) return false;
    const delta = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (Math.abs(delta) < 2) return true;
    scroller.scrollTop += delta;
    return true;
}

function revealForceOpenNotice(list, noticeId) {
    if (!noticeId) return;
    const idx = (list || []).findIndex((n) => String(n.id) === String(noticeId));
    if (idx < 0) return;
    visibleCount = Math.max(visibleCount, list.length - idx);
}

export function closeAlertsChannel() {
    const el = document.getElementById('alerts-channel');
    el?.style.removeProperty('z-index');
    hideAlertReactionPicker();
    hideAlertReactionBreakdown();
    if (!el || el.classList.contains('hidden')) {
        if (typeof window !== 'undefined') window.__ntAlertsOpen = false;
        return;
    }
    // Fade out, then pop #alerts so Close is not an instant hide.
    if (typeof window !== 'undefined') window.__ntAlertsParkHome = true;
    closeSmoothModal('alerts-channel');
    if (typeof window !== 'undefined') window.__ntAlertsOpen = false;
    clearAlertSelection();
    let linkSurface = '';
    try { linkSurface = sessionStorage.getItem('nt_deeplink_surface') || ''; } catch { /* ignore */ }
    if (linkSurface === 'alerts') {
        import('./deeplink.js').then((m) => m.finishDeeplinkVisit?.()).catch(() => {});
    }
    endSharedAlertSheet();
}

export function openAlertsChannel(opts = {}) {
    let notices = scopedLiveNotices(opts.notices || cachedLiveNotices);
    const pinned = opts.pinNotice;
    if (pinned?.id && !notices.some((n) => String(n.id) === String(pinned.id))) {
        notices = [pinned, ...notices];
    }
    if (opts.resetVisible !== false) visibleCount = ALERTS_PAGE_SIZE;
    highlightNoticeId = opts.highlightId || null;
    const focusTop = !!opts.focusTop && !!highlightNoticeId;
    if (focusTop) revealForceOpenNotice(notices, highlightNoticeId);
    renderAlertsChannel(notices, { highlightId: highlightNoticeId, flash: focusTop });
    markNoticesSeen(notices);
    applyBellFromNotices(notices);
    if (typeof window !== 'undefined') {
        window.__ntAlertsOpen = true;
        window.__ntAlertsParkHome = false;
    }
    const channelEl = document.getElementById('alerts-channel');
    if (channelEl) {
        if (opts.aboveModals) channelEl.style.zIndex = '260';
        else channelEl.style.removeProperty('z-index');
    }
    openSmoothModal('alerts-channel', 'top-right');
    const align = () => {
        if (focusTop) alignAlertCardTop(highlightNoticeId);
        else if (highlightNoticeId) scrollFeedTo(highlightNoticeId, false);
        else scrollFeedTo(null, true);
    };
    requestAnimationFrame(() => requestAnimationFrame(align));
    setTimeout(align, 280);
    bindAlertsChannelOnce();
    // Opening Alerts always revalidates notices (idle poll may be 2–3 min).
    if (!opts.skipReload && typeof window !== 'undefined' && typeof window.checkServiceAlerts === 'function') {
        try { window.checkServiceAlerts({ force: true }); } catch { /* ignore */ }
    }
}

export function applyBellFromNotices(notices) {
    const bellBtn = document.getElementById('notice-bell');
    const dot = document.getElementById('notice-dot');
    if (!bellBtn) return;
    notices = scopedLiveNotices(notices);

    if (!notices || notices.length === 0) {
        // Keep layout space (invisible, not display:none) so the bell does not CLS the brand.
        bellBtn.classList.add('invisible');
        bellBtn.classList.remove('hidden');
        bellBtn.setAttribute('aria-hidden', 'true');
        bellBtn.setAttribute('tabindex', '-1');
        if (dot) dot.classList.add('hidden');
        return;
    }

    const severity = highestSeverity(notices);
    const unseen = unseenNotices(notices);
    const unseenCritical = unseen.some((n) => (n.severity || '') === 'critical');

    // Lab header is brand-left with an inline bell — do not force SPA absolute chrome.
    let bellClass = 'relative shrink-0 p-2 rounded-full focus:outline-none ';
    let dotClass = 'absolute top-0 right-0 block h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-gray-800 transform translate-x-1/4 -translate-y-1/4 ';
    if (severity === 'critical') {
        bellClass += 'bg-red-100 dark:bg-red-900 text-red-600 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-800';
        dotClass += 'bg-red-600';
    } else if (severity === 'warning') {
        bellClass += 'bg-yellow-100 dark:bg-yellow-900 text-yellow-600 dark:text-yellow-300 hover:bg-yellow-200 dark:hover:bg-yellow-800';
        dotClass += 'bg-yellow-500';
    } else {
        bellClass += 'nt-bell-info bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800';
        dotClass += 'bg-blue-600';
    }
    bellBtn.className = bellClass;
    bellBtn.classList.remove('hidden', 'invisible');
    bellBtn.removeAttribute('aria-hidden');
    bellBtn.removeAttribute('tabindex');
    bellBtn.setAttribute('aria-label', 'Service alerts');
    const bellSvg = bellBtn.querySelector('svg');
    if (bellSvg) bellSvg.setAttribute('class', 'w-6 h-6');
    if (dot) {
        dot.className = dotClass;
        if (unseen.length) dot.classList.remove('hidden');
        else dot.classList.add('hidden');
    }
    if (unseenCritical) bellBtn.classList.add('animate-shake');
    else bellBtn.classList.remove('animate-shake');

    bellBtn.onclick = () => {
        triggerHaptic();
        if (typeof window.trackAnalyticsEvent === 'function') {
            window.trackAnalyticsEvent('view_service_alert', {
                severity,
                route_id: $currentRouteId.get() || 'all',
                live_count: notices.length,
            });
        }
        openAlertsChannel({ notices: scopedLiveNotices(cachedLiveNotices), resetVisible: true });
    };
}

async function ensureReactAuthToken() {
    try {
        if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
            await window.firebaseSignInAnonymously(window.firebaseAuth);
        }
        if (window.firebaseAuth?.currentUser && window.firebaseGetIdToken) {
            return await window.firebaseGetIdToken(window.firebaseAuth.currentUser, true) || '';
        }
    } catch { /* ignore */ }
    return '';
}

function alertPeopleKey(path) {
    return String(path || '').replace(/[.#$/[\]]/g, '_').slice(0, 180);
}

async function writeAlertReactionPerson(path, emoji, token, removing) {
    const user = window.firebaseAuth?.currentUser;
    const acct = $account.get();
    if (!user || user.isAnonymous || acct?.status !== 'signed-in' || !user.uid || !token) return;
    const url = `${DYNAMIC_BASE_URL}alert_reaction_people/${encodeURIComponent(alertPeopleKey(path))}/${encodeURIComponent(user.uid)}.json?auth=${encodeURIComponent(token)}`;
    try {
        if (removing) {
            await fetch(url, { method: 'DELETE' });
            return;
        }
        await fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                emoji,
                name: String(acct.displayName || 'Passenger').slice(0, 80),
                at: Date.now(),
            }),
        });
    } catch { /* the count is already saved; names appear after the rules deploy */ }
}

async function paintAlertReactionPeople(host, notice, emojiKey = '') {
    if (!host || !isAdminAuthed()) return;
    const token = await ensureReactAuthToken();
    if (!token) {
        host.innerHTML = '<p class="px-1 py-2 text-sm text-gray-500">Sign in again to see who reacted.</p>';
        host.classList.remove('hidden');
        return;
    }
    const path = notice._reactPath || `${notice._sourceKey}/${notice.id}`;
    let data = null;
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}alert_reaction_people/${encodeURIComponent(alertPeopleKey(path))}.json?auth=${encodeURIComponent(token)}`);
        if (!res.ok) {
            host.innerHTML = '<p class="px-1 py-2 text-sm text-gray-500">Could not load who reacted.</p>';
            host.classList.remove('hidden');
            return;
        }
        data = await res.json();
    } catch {
        host.innerHTML = '<p class="px-1 py-2 text-sm text-gray-500">Could not load who reacted.</p>';
        host.classList.remove('hidden');
        return;
    }
    const rows = Object.entries(data && typeof data === 'object' ? data : [])
        .filter(([, row]) => row && ALERT_REACTION_EMOJI[row.emoji] && (!emojiKey || row.emoji === emojiKey));
    host.classList.remove('hidden');
    if (!rows.length) {
        host.innerHTML = '<p class="px-1 py-2 text-sm text-gray-500">No names saved for this reaction yet.</p>';
        return;
    }
    host.innerHTML = rows.map(([uid, row]) => {
        const name = escapeHTML(String(row.name || 'Passenger').slice(0, 80));
        const letter = escapeHTML((String(row.name || 'P').trim().charAt(0) || 'P').toUpperCase());
        const emoji = ALERT_REACTION_EMOJI[row.emoji] || '';
        const safeUid = escapeHTML(String(uid || ''));
        return `<div class="flex items-center gap-3 px-1 py-2">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-sm font-bold text-gray-700 dark:bg-gray-900 dark:text-gray-200">${letter}</span>
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 dark:text-white">${name}</span>
            <span class="text-lg leading-none" aria-hidden="true">${emoji}</span>
            <button type="button" class="shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400" data-alert-react-lookup="${safeUid}">Look up</button>
        </div>`;
    }).join('');
}

async function writeAlertReactionCount(path, emoji, token, delta) {
    const url = `${DYNAMIC_BASE_URL}notices/${path}/reactions/${encodeURIComponent(emoji)}.json?auth=${encodeURIComponent(token)}`;
    const curRes = await fetch(url);
    const cur = curRes.ok ? await curRes.json() : 0;
    const next = Math.max(0, (Number(cur) || 0) + delta);
    const put = await fetch(url, {
        method: 'PUT',
        body: JSON.stringify(next > 0 ? next : null),
    });
    if (!put.ok) throw new Error(`react ${put.status}`);
    return next;
}

export async function submitAlertReaction(notice, emoji) {
    if (!notice || !ALERT_REACTION_KEYS.includes(emoji)) return false;
    const storeKey = reactionStorageKey(notice);
    const prev = safeStorage.getItem(storeKey) || '';
    const removing = prev === emoji;
    const token = await ensureReactAuthToken();
    if (!token) {
        showToast('Could not save reaction. Try again in a moment.', 'error');
        return false;
    }
    const path = notice._reactPath || `${notice._sourceKey}/${notice.id}`;
    try {
        if (!notice.reactions || typeof notice.reactions !== 'object') notice.reactions = {};
        if (prev && prev !== emoji) {
            const left = await writeAlertReactionCount(path, prev, token, -1);
            if (left > 0) notice.reactions[prev] = left;
            else delete notice.reactions[prev];
        }
        if (removing) {
            const left = await writeAlertReactionCount(path, emoji, token, -1);
            if (left > 0) notice.reactions[emoji] = left;
            else delete notice.reactions[emoji];
            safeStorage.removeItem(storeKey);
        } else if (prev !== emoji) {
            const next = await writeAlertReactionCount(path, emoji, token, 1);
            notice.reactions[emoji] = next;
            safeStorage.setItem(storeKey, emoji);
        }
        const card = document.querySelector(`[data-alert-post="${CSS.escape ? CSS.escape(String(notice.id)) : notice.id}"]`);
        if (card) {
            const wrap = card.querySelector('[data-alert-summary]');
            if (wrap) wrap.outerHTML = renderReactionsHtml(notice);
        }
        paintLightboxReactions({ id: String(notice.id || ''), src: String(notice._sourceKey || '') });
        await writeAlertReactionPerson(path, emoji, token, removing);
        if (!removing) awardMark('alert_reaction', { key: `react:alert:${path}` });
        triggerHaptic();
        hideAlertReactionPicker();
        clearAlertSelection();
        return true;
    } catch (e) {
        console.warn('Alert reaction failed', e);
        showToast('Could not save reaction.', 'error');
        return false;
    }
}

function noticeForLightbox(detail) {
    if (!detail?.id) return null;
    const id = String(detail.id);
    const src = String(detail.src || '');
    const byBoth = cachedLiveNotices.find((n) => String(n.id) === id && (!src || String(n._sourceKey) === src));
    return byBoth || cachedLiveNotices.find((n) => String(n.id) === id) || null;
}

const LIGHTBOX_BAR_REACTIONS = ['love', 'pray', 'laugh'];
let lightboxReplySending = false;

function setLightboxComposing(on) {
    document.getElementById('alert-image-lightbox-dock')?.classList.toggle('is-composing', !!on);
}

function lightboxNoticeFromField() {
    const reply = document.getElementById('alert-image-lightbox-reply');
    const id = reply?.dataset.alertId || '';
    const src = reply?.dataset.alertSrc || '';
    if (!id) return null;
    return cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src))
        || cachedLiveNotices.find((n) => String(n.id) === String(id))
        || null;
}

function fillLightboxQuote(notice) {
    const titleEl = document.getElementById('alert-image-lightbox-quote-title');
    const thumb = document.getElementById('alert-image-lightbox-quote-img');
    const img = document.getElementById('alert-image-lightbox-img');
    const reply = document.getElementById('alert-image-lightbox-reply');
    const title = String(notice?.title || notice?.buttonText || reply?.dataset.alertTitle || '').replace(/<[^>]+>/g, '').trim();
    if (titleEl) titleEl.textContent = title || 'Photo';
    const src = img?.currentSrc || img?.getAttribute('src') || '';
    if (thumb && src) thumb.src = src;
}

function revealThreadAfterLightbox() {
    let opened = false;
    const openThread = () => {
        if (opened) return;
        opened = true;
        try { window.openMessagesThread?.(); } catch { /* ignore */ }
    };
    if (location.hash === '#lightbox' && window._isLightboxMode) {
        window.addEventListener('popstate', () => setTimeout(openThread, 0), { once: true });
        window.closeLightbox?.();
        setTimeout(() => {
            if (window._isLightboxMode) window.closeLightbox?.(true);
            openThread();
        }, 700);
        return;
    }
    window.closeLightbox?.(true);
    openThread();
}

async function sendLightboxReply(notice) {
    const input = document.getElementById('alert-image-lightbox-reply');
    const text = String(input?.value || '').trim();
    if (text.length < 5) {
        showToast('Please provide more details (at least 5 characters).', 'error');
        input?.focus();
        return;
    }
    if (!notice || lightboxReplySending) return;
    lightboxReplySending = true;
    const rawHtml = repairMojibake(notice.message || notice.text || '');
    const snippet = htmlToPlainSnippet(rawHtml, 6).replace(/[—–].*/, '').trim();
    let ok = false;
    try {
        if (typeof window.submitAdvisoryReplyFromLightbox !== 'function') {
            const hub = await import('./hub.js');
            if (typeof hub.submitAdvisoryReplyFromLightbox === 'function') {
                window.submitAdvisoryReplyFromLightbox = hub.submitAdvisoryReplyFromLightbox;
            }
        }
        if (typeof window.submitAdvisoryReplyFromLightbox !== 'function') return;
        ok = await window.submitAdvisoryReplyFromLightbox({
            text,
            label: 'Replying to Advisory:',
            snippet,
            rawMsg: snippet,
            alertId: String(notice.id || ''),
            alertKind: 'notice',
            quotedText: noticeQuotePlain(notice),
        });
    } catch (e) {
        console.warn('Lightbox reply failed', e);
        showToast('Could not send feedback.', 'error');
    } finally {
        lightboxReplySending = false;
    }
    if (!ok) return;
    if (input) input.value = '';
    setLightboxComposing(false);
    revealThreadAfterLightbox();
}

function paintLightboxReactions(detail) {
    const dock = document.getElementById('alert-image-lightbox-dock');
    const row = document.getElementById('alert-image-lightbox-react');
    if (!dock || !row) return;
    const notice = noticeForLightbox(detail);
    const reply = document.getElementById('alert-image-lightbox-reply');
    if (!notice) {
        dock.classList.add('hidden');
        row.replaceChildren();
        setLightboxComposing(false);
        if (reply) {
            reply.value = '';
            delete reply.dataset.alertId;
            delete reply.dataset.alertSrc;
            delete reply.dataset.alertTitle;
        }
        return;
    }
    const mine = mineReactionKey(notice);
    row.innerHTML = LIGHTBOX_BAR_REACTIONS.map((key) => {
        const on = mine === key;
        const emoji = ALERT_REACTION_EMOJI[key];
        return `<button type="button" data-lightbox-react="${escapeHTML(key)}" data-alert-id="${escapeHTML(String(notice.id || ''))}" data-alert-src="${escapeHTML(String(notice._sourceKey || ''))}" class="w-10 h-10 text-[1.7rem] leading-none focus:outline-none ${on ? 'scale-110' : ''}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${on ? 'Remove reaction' : `React ${emoji}`}">${emoji}</button>`;
    }).join('');
    if (reply) {
        const nextId = String(notice.id || '');
        if (reply.dataset.alertId && reply.dataset.alertId !== nextId) reply.value = '';
        reply.dataset.alertId = nextId;
        reply.dataset.alertSrc = String(notice._sourceKey || '');
        reply.dataset.alertTitle = String(notice.title || notice.buttonText || '').replace(/<[^>]+>/g, '').trim();
    }
    if (!String(reply?.value || '').trim()) setLightboxComposing(false);
    dock.classList.remove('hidden');
}

function bindLightboxReactionClicks() {
    const overlay = document.getElementById('alert-image-lightbox');
    if (!overlay || overlay.dataset.ntReactBound === '1') return;
    overlay.dataset.ntReactBound = '1';
    overlay.addEventListener('focusin', (e) => {
        if (e.target?.id !== 'alert-image-lightbox-reply') return;
        fillLightboxQuote(lightboxNoticeFromField());
        setLightboxComposing(true);
    });
    overlay.addEventListener('focusout', () => {
        setTimeout(() => {
            if (lightboxReplySending) return;
            const input = document.getElementById('alert-image-lightbox-reply');
            const active = document.activeElement;
            if (active && overlay.contains(active)) return;
            if (String(input?.value || '').trim()) return;
            setLightboxComposing(false);
        }, 120);
    });
    document.getElementById('alert-image-lightbox-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const notice = lightboxNoticeFromField();
        if (notice) sendLightboxReply(notice);
    });
    overlay.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-lightbox-react]');
        if (!btn || !overlay.contains(btn)) return;
        e.preventDefault();
        e.stopPropagation();
        const id = btn.getAttribute('data-alert-id');
        const src = btn.getAttribute('data-alert-src');
        const emoji = btn.getAttribute('data-lightbox-react');
        const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src))
            || cachedLiveNotices.find((n) => String(n.id) === String(id));
        if (notice && emoji) submitAlertReaction(notice, emoji);
    });
}

let selectedAlert = null;

function shareOrigin() {
    if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) return location.origin;
    return 'https://nexttrain.co.za';
}

function alertShareUrl(notice, photo = 0) {
    return `${shareOrigin()}${alertSharePath(notice?._sourceKey || 'all', notice?.id || '', photo)}`;
}

function alertCaptionText(notice) {
    if (!notice) return '';
    try {
        const laid = layoutAlertPost(notice);
        const title = String(laid?.title || notice.title || '').trim();
        const body = htmlToPlainSnippet(laid?.body || '', 800);
        const text = [title, body].filter(Boolean).join('\n').trim();
        if (text) return text.slice(0, 4000);
    } catch { /* the raw message is still worth a copy */ }
    return htmlToPlainSnippet(notice.message || notice.text || '', 800).slice(0, 4000);
}

function syncAlertCopyButton() {
    const btn = document.getElementById('alerts-select-copy');
    if (!btn) return;
    const hasText = alertCaptionText(selectedAlert).length > 0;
    btn.classList.toggle('hidden', !hasText);
    btn.disabled = !hasText;
    btn.setAttribute('aria-disabled', hasText ? 'false' : 'true');
    btn.classList.remove('opacity-40', 'pointer-events-none');
}

function syncAlertAdminButtons() {
    const admin = isAdminAuthed() && !!selectedAlert;
    const hasText = alertCaptionText(selectedAlert).length > 0;
    const speak = document.getElementById('alerts-select-speak');
    const pin = document.getElementById('alerts-select-pin');
    const del = document.getElementById('alerts-select-delete');
    speak?.classList.toggle('hidden', !admin || !hasText);
    pin?.classList.toggle('hidden', !admin);
    del?.classList.toggle('hidden', !admin);
    if (pin && selectedAlert) {
        const pinned = isNoticePinned(selectedAlert);
        pin.setAttribute('aria-label', pinned ? 'Unpin' : 'Pin');
        pin.classList.toggle('text-blue-600', pinned);
        pin.classList.toggle('dark:text-blue-400', pinned);
    }
}

function clearAlertSelection() {
    selectedAlert = null;
    document.querySelectorAll('.nt-alert-card.is-selected').forEach((el) => el.classList.remove('is-selected'));
    document.getElementById('alerts-channel-home')?.classList.remove('hidden');
    const bar = document.getElementById('alerts-select-bar');
    bar?.classList.add('hidden');
    bar?.classList.remove('flex');
    document.getElementById('alerts-select-menu')?.classList.add('hidden');
    syncAlertCopyButton();
    syncAlertAdminButtons();
}

function selectAlertNotice(notice) {
    if (!notice?.id) return;
    selectedAlert = notice;
    document.querySelectorAll('.nt-alert-card.is-selected').forEach((el) => el.classList.remove('is-selected'));
    document.getElementById(`alert-post-${notice.id}`)?.classList.add('is-selected');
    document.getElementById('alerts-channel-home')?.classList.add('hidden');
    const bar = document.getElementById('alerts-select-bar');
    bar?.classList.remove('hidden');
    bar?.classList.add('flex');
    document.getElementById('alerts-select-menu')?.classList.add('hidden');
    syncAlertMenuButton();
    syncAlertCopyButton();
    syncAlertAdminButtons();
}

async function copyText(text) {
    const value = String(text || '').trim().slice(0, 4000);
    if (!value) return false;
    const write = async () => {
        if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
        await Promise.race([
            navigator.clipboard.writeText(value),
            new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 1500); }),
        ]);
    };
    try {
        await write();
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
        } catch { /* the selection bar stays up */ }
        showToast('Could not copy.', 'error');
        return false;
    }
}

async function shareLink(url) {
    const link = String(url || '').trim();
    if (!link) return;
    if (typeof navigator.share === 'function') {
        try {
            await navigator.share({ url: link });
            return;
        } catch (e) {
            if (e?.name === 'AbortError') return;
            try {
                await navigator.share({ text: link });
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }
    }
    await copyText(link);
}

function alertMenuActions(notice) {
    if (!isAdminAuthed() || !notice?.poll?.active) return [];
    const rawOn = !!(notice.poll.showRawCounts || notice.poll.showParticipantCount);
    return [{ action: 'poll-counts', label: rawOn ? 'Hide raw counts' : 'Show raw counts' }];
}

function syncAlertMenuButton() {
    const btn = document.getElementById('alerts-select-menu-btn');
    const menu = document.getElementById('alerts-select-menu');
    const actions = alertMenuActions(selectedAlert);
    if (!actions.length) {
        btn?.classList.add('hidden');
        menu?.classList.add('hidden');
        if (menu) menu.innerHTML = '';
        return;
    }
    btn?.classList.remove('hidden');
}

function paintAlertSelectMenu() {
    const menu = document.getElementById('alerts-select-menu');
    const notice = selectedAlert;
    const actions = alertMenuActions(notice);
    syncAlertMenuButton();
    if (!menu || !notice || !actions.length) return;
    const row = (action, label) => `<button type="button" class="w-full text-left px-3 py-2 text-sm font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none" data-alert-menu="${action}" role="menuitem">${label}</button>`;
    menu.innerHTML = actions.map((item) => row(item.action, item.label)).join('');
    menu.classList.remove('hidden');
}

const PDF_MAX_BYTES = 8 * 1024 * 1024;
let pdfOpening = false;

function ensurePdfSheet() {
    let sheet = document.getElementById('alert-pdf-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'alert-pdf-sheet';
    sheet.className = 'fixed inset-0 z-[170] hidden flex-col bg-gray-100 dark:bg-gray-950';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'PDF');
    sheet.innerHTML = `<div class="flex items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
        <p class="text-sm font-bold text-gray-900 dark:text-white">PDF</p>
        <button type="button" data-alert-pdf-close class="flex h-11 w-11 items-center justify-center rounded-full focus:outline-none" aria-label="Close">
            <svg class="h-6 w-6 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
    </div>
    <div id="alert-pdf-pages" class="min-h-0 flex-1 overflow-y-auto px-3 py-3"></div>`;
    document.body.appendChild(sheet);
    sheet.querySelector('[data-alert-pdf-close]')?.addEventListener('click', () => {
        sheet.classList.add('hidden');
        sheet.classList.remove('flex');
        const pages = sheet.querySelector('#alert-pdf-pages');
        if (pages) pages.innerHTML = '';
    });
    return sheet;
}

/** Fetch and paint a PDF only after a tap. Scripting stays off. No preview download. */
export async function openAlertPdf(raw) {
    const url = sanitizeAlertPdfUrl(raw);
    if (!url) {
        showToast('This PDF cannot be opened', 'error');
        return;
    }
    if (pdfOpening) return;
    pdfOpening = true;
    const sheet = ensurePdfSheet();
    const pages = sheet.querySelector('#alert-pdf-pages');
    if (pages) pages.textContent = 'Opening PDF';
    sheet.classList.remove('hidden');
    sheet.classList.add('flex');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
        const res = await fetch(url, { credentials: 'omit', redirect: 'follow', signal: ctrl.signal });
        const finalUrl = sanitizeAlertPdfUrl(res.url || url);
        if (!res.ok || !finalUrl) throw new Error('pdf');
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 5 || buf.byteLength > PDF_MAX_BYTES) throw new Error('pdf');
        const head = new TextDecoder('latin1').decode(buf.slice(0, 5));
        if (head !== '%PDF-') throw new Error('pdf');
        const pdfjs = await import('pdfjs-dist');
        if (!pdfjs.GlobalWorkerOptions.workerPort) {
            const PdfWorker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker')).default;
            pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
        }
        const doc = await pdfjs.getDocument({
            data: new Uint8Array(buf),
            isEvalSupported: false,
            enableScripting: false,
        }).promise;
        if (pages) pages.innerHTML = '';
        const count = Math.min(doc.numPages || 0, 12);
        for (let i = 1; i <= count; i += 1) {
            const page = await doc.getPage(i);
            const viewport = page.getViewport({ scale: 1.2 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            canvas.className = 'mx-auto mb-3 block h-auto max-w-full bg-white';
            pages?.appendChild(canvas);
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        }
        if (!count) throw new Error('pdf');
    } catch {
        if (pages) pages.innerHTML = '';
        sheet.classList.add('hidden');
        sheet.classList.remove('flex');
        showToast('This PDF cannot be opened', 'error');
    } finally {
        clearTimeout(timer);
        pdfOpening = false;
    }
}

const ALERT_SHARE_TOKEN = /^[A-Za-z0-9_-]{1,80}$/;

async function fetchNoticeRecord(source, id) {
    if (!ALERT_SHARE_TOKEN.test(source) || !ALERT_SHARE_TOKEN.test(id)) return null;
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}notices/${encodeURIComponent(source)}/${encodeURIComponent(id)}.json`);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
        return { ...data, id: data.id || id, _sourceKey: source };
    } catch {
        return null;
    }
}

function openSharedAlertPhoto(id, photo) {
    const index = Number(photo);
    if (!Number.isInteger(index) || index < 1) return;
    const tryOpen = (left) => {
        const card = document.getElementById(`alert-post-${id}`);
        const btn = card?.querySelector(`[data-alert-photo="${index}"]`);
        const src = btn?.getAttribute('data-alert-lightbox') || '';
        if (btn && src && typeof window.openLightbox === 'function') {
            btn.setAttribute('data-alert-ready', '1');
            window.openLightbox(src, btn);
            return;
        }
        if (left > 0) requestAnimationFrame(() => tryOpen(left - 1));
    };
    requestAnimationFrame(() => tryOpen(8));
}

/** Open one shared notice. Returns opened or gone. Does not prefetch a PDF. */
export async function focusSharedAlert(id, source = '', photo = 0) {
    const cleanId = String(id || '').trim();
    const cleanSource = String(source || '').trim();
    if (!ALERT_SHARE_TOKEN.test(cleanId)) return 'gone';
    try {
        const hub = await import('./hub.js');
        await hub.checkServiceAlerts?.({ force: true });
    } catch { /* the last list may still hold it */ }
    let notice = cachedLiveNotices.find((n) => String(n.id) === cleanId && (!cleanSource || String(n._sourceKey) === cleanSource))
        || cachedLiveNotices.find((n) => String(n.id) === cleanId)
        || null;
    if (!notice && ALERT_SHARE_TOKEN.test(cleanSource)) {
        notice = await fetchNoticeRecord(cleanSource, cleanId);
    }
    if (!notice || notice.deleted || notice.hidden || !isNoticeLive(notice)) return 'gone';
    const resolvedSource = String(notice._sourceKey || cleanSource || '').trim();
    const target = sharedAlertRegion(resolvedSource);
    const here = String($userRegion.get() || 'GP').toUpperCase();
    let notices = cachedLiveNotices;
    if (target && target.region !== here) {
        const ticket = beginSharedAlertSheet(target.region, target.routeId);
        try {
            notices = await fetchUnionNotices(target.region, target.routeId);
        } catch {
            notices = [];
        }
        if (!sharedSheet || ticket !== sharedSheetTicket) return 'gone';
    }
    openAlertsChannel({
        notices,
        pinNotice: notice,
        highlightId: cleanId,
        focusTop: true,
        skipReload: true,
    });
    openSharedAlertPhoto(cleanId, photo);
    return 'opened';
}

function bindAlertsChannelOnce() {
    if (channelBound) return;
    const root = document.getElementById('alerts-channel');
    if (!root) return;
    channelBound = true;

    const closeChannel = (e) => {
        e.preventDefault();
        closeAlertsChannel();
    };
    root.addEventListener('click', (e) => {
        const pdfBtn = e.target?.closest?.('[data-alert-pdf]');
        if (!pdfBtn) return;
        e.preventDefault();
        e.stopPropagation();
        openAlertPdf(pdfBtn.getAttribute('data-alert-pdf'));
    });
    document.getElementById('alerts-channel-back')?.addEventListener('click', closeChannel);
    document.getElementById('alerts-channel-footer-close')?.addEventListener('click', closeChannel);
    document.getElementById('alerts-select-back')?.addEventListener('click', (e) => {
        e.preventDefault();
        clearAlertSelection();
    });
    document.getElementById('alerts-select-speak')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed() || !selectedAlert) return;
        const state = typeof window.ntOperatorSpeechState === 'function' ? window.ntOperatorSpeechState() : 'idle';
        if (state === 'playing') {
            window.ntPauseOperatorSpeech?.();
            return;
        }
        if (state === 'paused') {
            window.ntResumeOperatorSpeech?.();
            return;
        }
        speakOperatorCopy(alertCaptionText(selectedAlert), { archive: true }).then((result) => {
            if (result?.hidden) return;
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        });
    });
    document.getElementById('alerts-select-pin')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed() || !selectedAlert) return;
        const notice = selectedAlert;
        await toggleAlertPinned(notice);
        clearAlertSelection();
    });
    document.getElementById('alerts-select-delete')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAdminAuthed() || !selectedAlert) return;
        const notice = selectedAlert;
        await deleteAlertForEveryone(notice);
        clearAlertSelection();
    });
    document.getElementById('alerts-select-copy')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selectedAlert) return;
        const text = alertCaptionText(selectedAlert);
        if (!text) return;
        const ok = await copyText(text);
        if (ok) clearAlertSelection();
    });
    document.getElementById('alerts-select-share')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (!selectedAlert) return;
        shareLink(alertShareUrl(selectedAlert));
    });
    document.getElementById('alerts-select-menu-btn')?.addEventListener('click', (e) => {
        e.preventDefault();
        const menu = document.getElementById('alerts-select-menu');
        if (menu && !menu.classList.contains('hidden')) {
            menu.classList.add('hidden');
            return;
        }
        paintAlertSelectMenu();
    });
    document.getElementById('alerts-select-menu')?.addEventListener('click', async (e) => {
        const btn = e.target.closest?.('[data-alert-menu]');
        if (!btn || !selectedAlert) return;
        e.preventDefault();
        const action = btn.getAttribute('data-alert-menu');
        const notice = selectedAlert;
        document.getElementById('alerts-select-menu')?.classList.add('hidden');
        if (action === 'poll-counts') {
            await toggleAlertPollRawCounts(notice);
            clearAlertSelection();
        }
    });

    document.getElementById('alerts-load-earlier')?.addEventListener('click', () => {
        triggerHaptic();
        const scroller = document.getElementById('alerts-channel-scroll');
        const prevHeight = scroller?.scrollHeight || 0;
        visibleCount += ALERTS_PAGE_SIZE;
        renderAlertsChannel(cachedLiveNotices);
        requestAnimationFrame(() => {
            if (scroller) scroller.scrollTop = Math.max(0, scroller.scrollHeight - prevHeight);
        });
    });

    let longTimer = null;
    let longFired = false;
    let pressCard = null;
    const clearLong = () => {
        if (longTimer) clearTimeout(longTimer);
        longTimer = null;
        pressCard?.classList.remove('is-pressing');
        pressCard = null;
    };
    const ignoreLongPressTarget = (target) => shouldIgnoreAlertLongPress(target);
    const startLongPress = (card) => {
        longFired = false;
        pressCard = card;
        card.classList.add('is-pressing');
        longTimer = setTimeout(() => {
            longFired = true;
            const id = card.getAttribute('data-alert-id');
            const src = card.getAttribute('data-alert-src');
            const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            clearAlertTextSelection();
            if (notice) {
                openAlertReactionPicker(notice, card);
                selectAlertNotice(notice);
            }
            card.classList.remove('is-pressing');
            [40, 120, 280, 500].forEach((ms) => setTimeout(clearAlertTextSelection, ms));
        }, 400);
    };

    root.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const card = e.target.closest?.('.nt-alert-card');
        if (!card) return;
        card._ntPx = e.clientX;
        card._ntPy = e.clientY;
        if (ignoreLongPressTarget(e.target)) return;
        startLongPress(card);
    });
    root.addEventListener('pointermove', (e) => {
        if (!pressCard) return;
        const dx = Math.abs((e.clientX || 0) - (pressCard._ntPx || e.clientX || 0));
        const dy = Math.abs((e.clientY || 0) - (pressCard._ntPy || e.clientY || 0));
        if (dx > 10 || dy > 10) clearLong();
    });
    root.addEventListener('pointerup', clearLong);
    root.addEventListener('pointercancel', clearLong);
    root.addEventListener('selectstart', (e) => {
        if (!e.target.closest?.('.nt-alert-card')) return;
        e.preventDefault();
    });
    document.addEventListener('selectstart', (e) => {
        if (!e.target.closest?.('#alerts-reaction-picker')) return;
        e.preventDefault();
    });
    root.addEventListener('contextmenu', (e) => {
        const card = e.target.closest?.('.nt-alert-card');
        if (!card || ignoreLongPressTarget(e.target)) return;
        e.preventDefault();
        clearAlertTextSelection();
        const id = card.getAttribute('data-alert-id');
        const src = card.getAttribute('data-alert-src');
        const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
        if (notice) {
            openAlertReactionPicker(notice, card);
            selectAlertNotice(notice);
        }
    });
    document.getElementById('alerts-channel-scroll')?.addEventListener('scroll', hideAlertReactionPicker, { passive: true });
    document.addEventListener('pointerdown', (e) => {
        const picker = document.getElementById('alerts-reaction-picker');
        if (!picker || picker.classList.contains('hidden')) return;
        if (picker.contains(e.target)) return;
        hideAlertReactionPicker();
    });

    root.addEventListener('click', (e) => {
        if (!longFired) return;
        longFired = false;
        if (e.target.closest?.('#alerts-select-bar, #alerts-select-menu, #alerts-channel-footer, #alerts-reaction-picker')) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
    }, true);

    root.addEventListener('click', (e) => {
        const selectedCard = e.target.closest?.('.nt-alert-card.is-selected');
        if (selectedCard && !e.target.closest('button, a, [data-alert-lightbox]')) {
            e.preventDefault();
            clearAlertSelection();
            return;
        }
        const seeMore = e.target.closest?.('[data-alert-see-more]');
        if (seeMore) {
            e.preventDefault();
            e.stopPropagation();
            expandAlertSeeMore(seeMore);
            return;
        }
        if (longFired) {
            e.preventDefault();
            e.stopPropagation();
            longFired = false;
            return;
        }
        const lightbox = e.target.closest?.('[data-alert-lightbox]');
        if (lightbox) {
            if (lightbox.dataset.ntPosterHeld === '1' || lightbox.dataset.ntPosterChecking === '1') return;
            e.preventDefault();
            const src = lightbox.getAttribute('data-alert-lightbox');
            if (src && typeof window.openLightbox === 'function') window.openLightbox(src, lightbox);
            return;
        }
        const jump = e.target.closest?.('[data-alert-jump]');
        if (jump) {
            const id = jump.getAttribute('data-alert-jump');
            highlightNoticeId = id;
            const page = pageAlertsFeed(cachedLiveNotices, visibleCount);
            if (id && !page.visible.some((n) => String(n.id) === String(id))) {
                visibleCount = cachedLiveNotices.length;
                renderAlertsChannel(cachedLiveNotices, { highlightId: id });
            }
            scrollFeedTo(id, false);
            return;
        }
        const addReact = e.target.closest?.('[data-alert-react-add]');
        if (addReact) {
            e.preventDefault();
            const id = addReact.getAttribute('data-alert-id');
            const src = addReact.getAttribute('data-alert-src');
            const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            if (notice) openAlertReactionPicker(notice, addReact);
            return;
        }
        const summary = e.target.closest?.('[data-alert-summary]');
        if (summary && summary.getAttribute('data-alert-id')) {
            e.preventDefault();
            const id = summary.getAttribute('data-alert-id');
            const src = summary.getAttribute('data-alert-src');
            const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            if (notice) openAlertReactionBreakdown(notice);
            return;
        }
        const reactBtn = e.target.closest?.('[data-alert-react]');
        if (reactBtn) {
            e.preventDefault();
            const id = reactBtn.getAttribute('data-alert-id');
            const src = reactBtn.getAttribute('data-alert-src');
            const emoji = reactBtn.getAttribute('data-alert-react');
            const notice = cachedLiveNotices.find((n) => String(n.id) === String(id) && String(n._sourceKey) === String(src));
            if (notice) submitAlertReaction(notice, emoji);
            return;
        }
        const replyBtn = e.target.closest?.('[data-alert-reply]');
        if (replyBtn) {
            e.preventDefault();
            triggerHaptic();
            const id = replyBtn.getAttribute('data-alert-reply');
            const snippet = replyBtn.getAttribute('data-alert-snippet') || '';
            const notice = cachedLiveNotices.find((n) => String(n.id) === String(id));
            if (typeof window.openFeedbackReplyFromOverlay === 'function') {
                window.openFeedbackReplyFromOverlay('alerts-channel', {
                    label: 'Replying to Advisory:',
                    snippet,
                    rawMsg: snippet,
                    alertId: id || '',
                    alertKind: 'notice',
                    quotedText: noticeQuotePlain(notice),
                });
            }
        }
    });
}

export function initAlertsChannel() {
    bindAlertsChannelOnce();
    bindLightboxReactionClicks();
    if (typeof window === 'undefined') return;
    window.openAlertsChannel = openAlertsChannel;
    window.focusSharedAlert = focusSharedAlert;
    window.__ntHideAlertReactionBreakdown = hideAlertReactionBreakdown;
    window.closeAlertsChannel = closeAlertsChannel;
    window.renderAlertsChannel = renderAlertsChannel;
    window.renderLazyPosterHtml = renderLazyPosterHtml;
    window.renderSharedMediaHtml = renderSharedMediaHtml;
    window.openAlertPdf = openAlertPdf;
    window.hydrateAlertPosterImages = hydrateAlertPosterImages;
    window.hoistAlertImagesFromHtml = hoistAlertImagesFromHtml;
    window.messageWithLegacyAlertImages = messageWithLegacyAlertImages;
    window.noticeForInstalledPhones = noticeForInstalledPhones;
    window.sanitizeAlertImageUrl = sanitizeAlertImageUrl;
    window.collectNoticeImageUrls = collectNoticeImageUrls;
    window.tinyJpegFromBlob = tinyJpegFromBlob;
    window.imageMetaKey = imageMetaKey;
    window.imageMetaRow = imageMetaRow;
    window.sanitizePicturePreview = sanitizePicturePreview;
    window.loadPicturePreview = loadPicturePreview;
    window.groupScheduleSheets = groupScheduleSheets;
    window.scheduleRouteTitle = scheduleRouteTitle;
    window.scheduleSheetRowLabel = scheduleSheetRowLabel;
    window.parseNoticeBucket = parseNoticeBucket;
    window.buildNoticesMeta = buildNoticesMeta;
    window.listNoticesInTarget = listNoticesInTarget;
}

if (typeof window !== 'undefined') {
    window.addEventListener('ntdatasaver', () => {
        const channel = document.getElementById('alerts-channel');
        const channelOpen = channel && !channel.classList.contains('hidden');
        if (!picturesWaitForTap()) {
            releaseHeldPosters(document);
            document.querySelectorAll('[data-alert-video-poster-pending]').forEach((img) => {
                if (!img.getAttribute('src')) delete img.dataset.ntVideoPosterBound;
            });
            if (!channelOpen) hydrateAlertPosterImages(document);
        }
        if (channelOpen) renderAlertsChannel();
    });
    window.addEventListener('nt-alert-lightbox', (event) => {
        bindLightboxReactionClicks();
        paintLightboxReactions(event?.detail || null);
    });
    window.withBase = window.withBase || withBase;
    window.sanitizeAlertImageUrl = sanitizeAlertImageUrl;
    window.collectNoticeImageUrls = collectNoticeImageUrls;
    window.tinyJpegFromBlob = tinyJpegFromBlob;
    window.imageMetaKey = imageMetaKey;
    window.imageMetaRow = imageMetaRow;
    window.sanitizePicturePreview = sanitizePicturePreview;
    window.loadPicturePreview = loadPicturePreview;
    window.groupScheduleSheets = groupScheduleSheets;
    window.scheduleRouteTitle = scheduleRouteTitle;
    window.scheduleSheetRowLabel = scheduleSheetRowLabel;
    window.hoistAlertImagesFromHtml = hoistAlertImagesFromHtml;
    window.messageWithLegacyAlertImages = messageWithLegacyAlertImages;
    window.noticeForInstalledPhones = noticeForInstalledPhones;
    window.renderLazyPosterHtml = renderLazyPosterHtml;
    window.renderSharedMediaHtml = renderSharedMediaHtml;
    window.openAlertPdf = openAlertPdf;
    window.hydrateAlertPosterImages = hydrateAlertPosterImages;
}
