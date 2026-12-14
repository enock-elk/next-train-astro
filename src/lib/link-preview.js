/**
 * WhatsApp-style link cards for alerts.
 * The phone never fetches the other site. A worker reads the page once,
 * and a stored card on the notice is what every commuter paints.
 */

import { linkCardsOn, pictureMarkup, rememberPicture, settleDeferredPictures, shouldHoldPicture } from './data-saver.js';
import { communityShareCardHtml } from './share-chips.js';
import { sanitizeDocumentLabel } from './attachments.js';

const memory = new Map();
const failedUrls = new Set();
const STORAGE_PREFIX = 'nt_link_preview:';
const PREVIEW_FALLBACK = 'https://api.microlink.io';

function decodeEntities(value) {
    return String(value || '')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&#x([0-9a-f]+);/gi, (all, hex) => {
            const code = Number.parseInt(hex, 16);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
        })
        .replace(/&#(\d+);/g, (all, n) => {
            const code = Number(n);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
        })
        .replace(/\s+/g, ' ')
        .trim();
}

export function isOwnSiteUrl(value) {
    const href = cleanHttpUrl(value);
    if (!href) return false;
    let host = '';
    try { host = new URL(href).hostname.toLowerCase().replace(/\.$/, ''); } catch { return false; }
    if (/^(?:www\.|lab\.)?nexttrain\.co\.za$/i.test(host)) return true;
    if (host === 'enock-elk.github.io') return true;
    if (host.endsWith('.next-train-lab.pages.dev')) return true;
    return false;
}

export function cleanHttpUrl(value) {
    let raw = String(value || '').trim();
    if (!raw) return '';
    raw = raw.replace(/&amp;/gi, '&');
    while (raw.length > 8 && /[),.;!?]$/.test(raw)) raw = raw.slice(0, -1);
    let url;
    try { url = new URL(raw); } catch { return ''; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (url.username || url.password) return '';
    if (url.href.length > 2000) return '';
    return url.href;
}

/** Host without www/m, plus path and query. Scheme and a trailing slash do not make a second card. */
export function previewUrlKey(value) {
    const href = cleanHttpUrl(value);
    if (!href) return '';
    try {
        const url = new URL(href);
        const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^(?:www|m)\./, '');
        let path = url.pathname || '/';
        if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
        // A WhatsApp channel and one of its status links are the same card.
        const channel = path.match(/^\/channel(?:_status)?\/([A-Za-z0-9]+)/);
        if ((host === 'whatsapp.com' || host === 'wa.me') && channel) {
            return `whatsapp.com/channel/${channel[1].toLowerCase()}`;
        }
        return `${host}${path}${url.search}`.toLowerCase();
    } catch {
        return '';
    }
}

export function samePreviewUrl(a, b) {
    const left = previewUrlKey(a);
    const right = previewUrlKey(b);
    return !!(left && right && left === right);
}

function pinPreviewUrl(preview, requested) {
    if (!preview || typeof preview !== 'object') return preview;
    const req = cleanHttpUrl(requested);
    if (!req) return preview;
    // Keep the address the operator pasted. A redirect must not become a second card.
    return { ...preview, url: req };
}

/** https pages a preview worker may open. Blocks local and private hosts. */
export function isPublicPreviewUrl(value) {
    const href = cleanHttpUrl(value);
    if (!href) return false;
    let url;
    try { url = new URL(href); } catch { return false; }
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (host === 'metadata.google.internal' || host === 'metadata.google.com') return false;
    if (host.includes(':')) return false;
    const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ip) {
        const parts = ip.slice(1).map(Number);
        if (parts.some((n) => n > 255)) return false;
        const [a, b] = parts;
        if (a === 0 || a === 10 || a === 127) return false;
        if (a === 169 && b === 254) return false;
        if (a === 172 && b >= 16 && b <= 31) return false;
        if (a === 192 && b === 168) return false;
        if (a === 100 && b >= 64 && b <= 127) return false;
    }
    return true;
}

function siteLabel(href) {
    try {
        return new URL(href).hostname.replace(/^www\./i, '');
    } catch {
        return '';
    }
}

/** Every public https address in the notice, in the order they appear. */
export function listHttpUrls(notice) {
    const html = `${notice?.title || ''} ${notice?.message || notice?.text || notice?.longExplanation || ''}`;
    const hrefs = [];
    const re = /href\s*=\s*["']([^"']+)["']/gi;
    let match = re.exec(html);
    while (match) {
        hrefs.push(match[1]);
        match = re.exec(html);
    }
    const plain = html.replace(/<[^>]+>/g, ' ');
    const bare = plain.match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) || [];
    const list = [...hrefs, ...bare, notice?.ctaUrl, notice?.sourceUrl];
    const out = [];
    for (const item of list) {
        const raw = String(item || '').trim();
        const url = cleanHttpUrl(/^www\./i.test(raw) ? `https://${raw}` : raw);
        if (!url || !isPublicPreviewUrl(url) || out.some((have) => samePreviewUrl(have, url))) continue;
        out.push(url);
        if (out.length >= 8) break;
    }
    return out;
}

export function firstHttpUrl(notice) {
    return listHttpUrls(notice)[0] || '';
}

/**
 * A watch page the alert paints as a video card. Those stay off the link cards
 * so one address is not crawled twice.
 */
export function externalVideoPageUrl(value) {
    const href = cleanHttpUrl(value);
    if (!href || !isPublicPreviewUrl(href)) return '';
    let url;
    try { url = new URL(href); } catch { return ''; }
    const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^(www|m)\./, '');
    const path = url.pathname || '';
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return href;
    if (host === 'fb.watch') return href;
    if (host === 'facebook.com' || host === 'fb.com' || host.endsWith('.facebook.com')) {
        if (/\/(videos|watch|reel|reels)(\/|$)/i.test(path) || /\/share\/(?:v|r)\//i.test(path) || url.searchParams.has('v')) return href;
    }
    if (host === 'instagram.com' && /\/(reel|reels|tv|share\/reel|share\/reels)\//i.test(path)) return href;
    if (host === 'dailymotion.com' || host === 'dai.ly') return href;
    if (host === 'streamable.com') return href;
    return '';
}

function isLiftedVideoUrl(value) {
    const href = cleanHttpUrl(value);
    if (!href) return false;
    if (externalVideoPageUrl(href)) return true;
    let url;
    try { url = new URL(href); } catch { return false; }
    const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^(www|m)\./, '');
    let path = url.pathname || '';
    try { path = decodeURIComponent(path); } catch { /* keep */ }
    if (/\.(mp4|webm|ogg|mov)$/i.test(path)) return true;
    if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
        return /[A-Za-z0-9_-]{11}/.test(`${path}${url.search}`);
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') return /\/\d{6,12}(?:\/|$)/.test(path);
    return false;
}

function clip(value, max) {
    const text = decodeEntities(value);
    if (text.length <= max) return text;
    return `${text.slice(0, max - 1).trim()}…`;
}

function metaContent(html, key) {
    const name = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
        new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["']`, 'i'),
        new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${name}["']`, 'i'),
    ];
    for (const pattern of patterns) {
        const found = html.match(pattern);
        if (found && found[1]) return decodeEntities(found[1]);
    }
    return '';
}

export function parseLinkPreviewHtml(html, pageUrl) {
    const page = cleanHttpUrl(pageUrl);
    if (!page) return null;
    const source = String(html || '').slice(0, 200000);
    const title = clip(
        metaContent(source, 'og:title')
        || metaContent(source, 'twitter:title')
        || (source.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1]
        || '',
        140
    );
    const description = clip(
        metaContent(source, 'og:description') || metaContent(source, 'description') || metaContent(source, 'twitter:description'),
        220
    );
    const imageRaw = metaContent(source, 'og:image') || metaContent(source, 'twitter:image');
    let image = '';
    if (imageRaw) {
        try {
            const abs = new URL(imageRaw, page).href;
            if (isPublicPreviewUrl(abs)) image = abs;
        } catch { /* ignore */ }
    }
    if (!title && !description && !image) return null;
    return {
        url: page,
        title: title || siteLabel(page),
        description,
        image,
        site: siteLabel(page),
    };
}

export function normalizeLinkPreview(value) {
    if (!value || typeof value !== 'object') return null;
    const url = cleanHttpUrl(value.url);
    if (!url || !isPublicPreviewUrl(url)) return null;
    const title = clip(value.title || '', 140);
    const description = clip(value.description || '', 220);
    const image = isPublicPreviewUrl(value.image) ? cleanHttpUrl(value.image) : '';
    if (!title && !description && !image) return null;
    return {
        url,
        title: title || siteLabel(url),
        description,
        image,
        site: clip(value.site || siteLabel(url), 80),
    };
}

function escapeAttr(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;');
}

function escapeText(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export function peekLinkPreview(url) {
    const clean = cleanHttpUrl(url);
    if (!clean) return null;
    if (memory.has(clean)) return memory.get(clean);
    if (typeof sessionStorage === 'undefined') return null;
    try {
        const raw = sessionStorage.getItem(STORAGE_PREFIX + clean);
        const parsed = normalizeLinkPreview(raw ? JSON.parse(raw) : null);
        if (parsed) memory.set(clean, parsed);
        return parsed;
    } catch {
        return null;
    }
}

function rememberLinkPreview(preview) {
    const clean = normalizeLinkPreview(preview);
    if (!clean) return null;
    memory.set(clean.url, clean);
    if (typeof sessionStorage !== 'undefined') {
        try { sessionStorage.setItem(STORAGE_PREFIX + clean.url, JSON.stringify(clean)); } catch { /* ignore */ }
    }
    return clean;
}

function isPdfPreviewUrl(value) {
    const href = cleanHttpUrl(value);
    if (!href) return false;
    let decoded = href;
    try { decoded = decodeURIComponent(href); } catch { /* keep the raw address */ }
    return /\.pdf(?:$|[?#])/i.test(decoded);
}

function pdfFileLabel(href) {
    try {
        const url = new URL(href);
        let path = url.pathname || '';
        try { path = decodeURIComponent(path); } catch { /* keep the raw path */ }
        const name = path.split('/').filter(Boolean).pop() || '';
        const file = name.replace(/\.pdf$/i, '').replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();
        return sanitizeDocumentLabel(file);
    } catch {
        return '';
    }
}

const PDF_TILE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M14 3v6h6"></path><path stroke-linecap="round" stroke-linejoin="round" d="M8 13h8M8 17h5"></path></svg>`;

export function officeCloudKind(value) {
    const href = cleanHttpUrl(value);
    if (!href) return null;
    let url;
    try { url = new URL(href); } catch { return null; }
    const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    const path = url.pathname || '';
    if (host === 'docs.google.com') {
        if (path.includes('/document')) return { label: 'Google Doc', site: 'Google Docs' };
        if (path.includes('/spreadsheets')) return { label: 'Google Sheet', site: 'Google Sheets' };
        if (path.includes('/presentation')) return { label: 'Google Slides', site: 'Google Slides' };
        if (path.includes('/forms')) return { label: 'Google Form', site: 'Google Forms' };
        return { label: 'Google file', site: 'Google' };
    }
    if (host === 'drive.google.com') return { label: 'Google Drive file', site: 'Google Drive' };
    if (host === 'sheets.google.com') return { label: 'Google Sheet', site: 'Google Sheets' };
    if (host === 'slides.google.com') return { label: 'Google Slides', site: 'Google Slides' };
    if (host.endsWith('.sharepoint.com') || host === 'sharepoint.com') return { label: 'Microsoft file', site: 'SharePoint' };
    if (host.endsWith('.office.com') || host === 'office.com' || host === 'officeapps.live.com') return { label: 'Microsoft file', site: 'Microsoft 365' };
    if (host === 'onedrive.live.com' || host === '1drv.ms' || host.endsWith('.onedrive.com')) return { label: 'Microsoft file', site: 'OneDrive' };
    return null;
}

function officeCloudMarkup(url, preview) {
    const href = cleanHttpUrl(url);
    const kind = officeCloudKind(href);
    if (!href || !kind) return '';
    const title = sanitizeDocumentLabel(preview?.title) || preview?.title || kind.label;
    const site = preview?.site || kind.site;
    return `<a class="nt-doc-tile nt-pdf-tile" data-link-preview-state="ready" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">
        <span class="nt-pdf-badge"><span>${escapeText(kind.site.split(' ')[0])}</span></span>
        <span class="nt-pdf-copy">
            <span class="nt-pdf-title">${escapeText(String(title).slice(0, 80))}</span>
            <span class="nt-pdf-kind">${escapeText(site)}</span>
        </span>
    </a>`;
}

function pdfTileMarkup(url, preferred) {
    const href = cleanHttpUrl(url);
    if (!href) return '';
    const name = sanitizeDocumentLabel(preferred) || pdfFileLabel(href);
    const title = name && !/^doc(?:ument)?$/i.test(name) ? name : 'PDF document';
    return `<a class="nt-pdf-tile" data-link-preview-state="ready" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">
        <span class="nt-pdf-badge">${PDF_TILE_ICON}<span>PDF</span></span>
        <span class="nt-pdf-copy">
            <span class="nt-pdf-title">${escapeText(title)}</span>
            <span class="nt-pdf-kind">Document</span>
        </span>
    </a>`;
}

function readyMarkup(preview) {
    const card = normalizeLinkPreview(preview);
    if (!card) return '';
    if (isPdfPreviewUrl(card.url)) return pdfTileMarkup(card.url, card.title);
    const holdImage = !!(card.image && shouldHoldPicture(card.image));
    if (card.image && !holdImage) rememberPicture(card.image);
    const media = !card.image
        ? ''
        : holdImage
            ? `<div class="nt-link-preview-media">${pictureMarkup(card.image)}</div>`
            : `<img class="nt-link-preview-media" alt="" src="${escapeAttr(card.image)}" referrerpolicy="no-referrer">`;
    const desc = card.description
        ? `<div class="nt-link-preview-desc">${escapeText(card.description)}</div>`
        : '';
    return `<a class="nt-link-preview" data-link-preview-state="ready" href="${escapeAttr(card.url)}" target="_blank" rel="noopener noreferrer">
        ${media}
        <div class="nt-link-preview-copy">
            <div class="nt-link-preview-title">${escapeText(card.title)}</div>
            ${desc}
            <div class="nt-link-preview-site">${escapeText(card.site)}</div>
        </div>
    </a>`;
}

function loadingMarkup(url) {
    const site = siteLabel(url);
    return `<a class="nt-link-preview is-loading" data-link-preview-url="${escapeAttr(url)}" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" aria-busy="true">
        <div class="nt-link-preview-media nt-link-preview-shimmer"></div>
        <div class="nt-link-preview-copy">
            <div class="nt-link-preview-line nt-link-preview-shimmer"></div>
            <div class="nt-link-preview-line nt-link-preview-line-short nt-link-preview-shimmer"></div>
            <div class="nt-link-preview-site">${escapeText(site)}</div>
        </div>
    </a>`;
}

/** A card the author kept. Next Train addresses stay links, not cards. */
export function storedLinkPreviewMarkup(preview) {
    if (!linkCardsOn()) return '';
    const card = normalizeLinkPreview(preview);
    if (!card || isOwnSiteUrl(card.url) || isLiftedVideoUrl(card.url)) return '';
    return readyMarkup(card);
}

function suppressedPreview(notice, url) {
    const list = Array.isArray(notice?.suppressedPreviewUrls) ? notice.suppressedPreviewUrls : [];
    return list.some((item) => samePreviewUrl(item, url));
}

/** A card already painted inside the message. The notice slot is the one card. */
export function stripInlineLinkPreviews(html) {
    const raw = String(html || '');
    if (!raw || !/nt-link-preview|nt-composer-preview/.test(raw)) return raw;
    if (typeof document === 'undefined') return raw;
    const holder = document.createElement('div');
    holder.innerHTML = raw;
    holder.querySelectorAll('.nt-composer-preview, a.nt-link-preview').forEach((el) => el.remove());
    return holder.innerHTML;
}

export function linkPreviewMarkup(notice) {
    if (!linkCardsOn()) return '';
    if (notice?.suppressLinkPreview) return '';
    const stored = normalizeLinkPreview(notice?.linkPreview);
    const urls = [];
    const push = (url) => {
        if (!url || isLiftedVideoUrl(url) || suppressedPreview(notice, url)) return;
        if (urls.some((have) => samePreviewUrl(have, url))) return;
        urls.push(url);
    };
    listHttpUrls(notice).forEach(push);
    if (stored?.url) push(stored.url);
    if (!urls.length) return '';
    return urls.map((url) => {
        const communityCard = communityShareCardHtml(url);
        if (communityCard) return communityCard;
        if (isPdfPreviewUrl(url)) return pdfTileMarkup(url, stored && samePreviewUrl(stored.url, url) ? stored.title : '');
        if (officeCloudKind(url)) {
            if (stored && samePreviewUrl(stored.url, url)) return officeCloudMarkup(url, stored);
            const peeked = peekLinkPreview(url);
            if (peeked) return officeCloudMarkup(url, peeked);
            return officeCloudMarkup(url, null);
        }
        if (stored && samePreviewUrl(stored.url, url)) return readyMarkup({ ...stored, url });
        const peeked = peekLinkPreview(url);
        if (peeked) return readyMarkup(peeked);
        return loadingMarkup(url);
    }).join('');
}

/** Microlink's card, kept on the link the operator pasted. */
export function previewFromMicrolink(payload, requestedUrl) {
    const body = payload && typeof payload === 'object' ? payload : null;
    const data = body?.data && typeof body.data === 'object' ? body.data : body;
    if (!data || body?.status === 'fail' || body?.status === 'error') return null;
    const image = typeof data.image === 'string' ? data.image : data.image?.url;
    return normalizeLinkPreview({
        url: requestedUrl,
        title: data.title,
        description: data.description,
        image,
        site: data.publisher || '',
    });
}

async function readPreviewJson(url, ms) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
        const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
        const data = await res.json().catch(() => null);
        return { ok: res.ok, data };
    } catch {
        return { ok: false, data: null };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function fetchLinkPreview(url, workerBase) {
    const clean = cleanHttpUrl(url);
    if (!clean || !isPublicPreviewUrl(clean)) return null;
    const peeked = peekLinkPreview(clean);
    if (peeked) return peeked;
    if (failedUrls.has(clean)) return null;

    const base = String(workerBase || '').replace(/\/$/, '');
    if (base) {
        const worker = await readPreviewJson(`${base}/unfurl?url=${encodeURIComponent(clean)}`, 8000);
        const stored = worker.ok ? rememberLinkPreview(pinPreviewUrl(worker.data, clean)) : null;
        if (stored) return stored;
    }
    const micro = await readPreviewJson(`${PREVIEW_FALLBACK}/?url=${encodeURIComponent(clean)}`, 8000);
    const card = micro.ok ? rememberLinkPreview(previewFromMicrolink(micro.data, clean)) : null;
    if (card) return card;
    failedUrls.add(clean);
    return null;
}

export function hydrateLinkPreviews(root, workerBase) {
    import('./share-chips.js').then((m) => {
        m.hydrateAlertShareCards?.(root);
        m.hydrateCommunityShareCards?.(root);
    }).catch(() => {});
    if (!linkCardsOn()) {
        root?.querySelectorAll?.('.nt-link-preview, [data-link-preview-url]').forEach((el) => el.remove());
        return;
    }
    if (!root || typeof root.querySelectorAll !== 'function') return;
    settleDeferredPictures(root);
    root.querySelectorAll('[data-link-preview-url]').forEach((el) => {
        if (el.getAttribute('data-link-preview-state') === 'ready') return;
        const url = el.getAttribute('data-link-preview-url') || '';
        fetchLinkPreview(url, workerBase).then((preview) => {
            if (!linkCardsOn()) {
                if (el.isConnected) el.remove();
                return;
            }
            if (!el.isConnected) return;
            if (!preview) {
                if (officeCloudKind(url) && el.isConnected) {
                    el.outerHTML = officeCloudMarkup(url, null);
                    return;
                }
                el.remove();
                return;
            }
            const host = el.closest?.('[data-alert-id]') || null;
            const id = host?.getAttribute?.('data-alert-id') || '';
            const src = host?.getAttribute?.('data-alert-src') || '';
            el.outerHTML = readyMarkup(preview);
            const admin = typeof window !== 'undefined' ? window.Admin : null;
            if (!id || !src || !admin?.patchLiveNoticeFields || !admin.isAllowlistedAdmin?.(admin.currentUser)) return;
            admin.getAuthKey?.().then((secret) => {
                if (!secret) return;
                admin.patchLiveNoticeFields(src, id, { linkPreview: preview }, secret).catch(() => {});
            }).catch(() => {});
        }).catch(() => {
            if (el.isConnected) el.remove();
        });
    });
}

if (typeof window !== 'undefined') {
    window.rememberPicture = rememberPicture;
    window.linkPreviewMarkup = linkPreviewMarkup;
    window.storedLinkPreviewMarkup = storedLinkPreviewMarkup;
    window.isOwnSiteUrl = isOwnSiteUrl;
    window.hydrateLinkPreviews = hydrateLinkPreviews;
    window.addEventListener('ntdatasaver', () => {
        if (linkCardsOn()) return;
        document.querySelectorAll('.nt-link-preview, [data-link-preview-url]').forEach((el) => el.remove());
    });
}
