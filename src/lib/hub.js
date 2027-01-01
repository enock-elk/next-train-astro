/**
 * App Hub (sidenav) + feedback + notices + cache sync + changelog badge
 */
import {
    APP_VERSION,
    CHANGELOG_DATA,
    DYNAMIC_BASE_URL,
    REPLY_WORKER_URL,
    withBase,
    getLatestChangelog,
    getChangelogVersionId,
    normalizeChangelogId,
    changelogDotVisible,
} from './config.js';
import {
    safeStorage, escapeHTML, repairMojibake, restoreDeviceIdentity, formatAppDate,
    cacheClearPolicy, shouldDeleteCacheForPolicy, destructiveNetworkIsSafe,
} from './utils.js';
import { rememberPicture, profilePhotosOn, shouldHoldPicture } from './data-saver.js';
import { imageMetaForUrl } from './picture-preview.js';
import { encodeFeedbackAlertQuote, commuterFeedbackText, noticeQuotePlain } from './feedback-quote.js';
import { embedCommunityShareCards, embedOwnShareCards, renderTextWithShareChips, stripCommunityShareUrls } from './share-chips.js';
import {
    validateFeedbackContact,
    looksLikeContactOnlyMessage,
    contactHintMessage,
} from './feedback-contact.js';
import {
    INBOX_REPLY_ACKS_KEY,
    addInboxReplyAcks,
    inboxReplyAckToken,
    inboxReplyIsAcknowledged,
    inboxReplyStillVisible,
    parseInboxReplyAcks,
} from './inbox-replies.js';
import {
    inboxEntriesFromMap,
    isAdminInboxMessage,
    markInboxDelivered,
    markInboxRead,
    patchInboxMessageFields,
} from './inbox-receipts.js';
import {
    collapseViewerGuestReaction,
    INBOX_REACTION_EMOJI,
    inboxMessageMatchesAdmin,
    inboxReactionActorId,
    inboxReactionPeople,
    renderInboxReactionChips,
    renderInboxReactionPickerHtml,
    submitInboxReaction,
} from './inbox-reactions.js';
import { isAdminAuthed } from './admin-chrome.js';
import { bindKeyboardThread } from './keyboard-thread.js';
import { showPhotoInAlerts } from './rider-marks.js';
import { bindMapOverrideSaveListener } from './map-overrides.js';
import { trackAnalyticsEvent } from './analytics.js';
import { prepareRichHtml, injectRichTextStyles, isSafeHref, linkedPlainHtml } from './rich-text.js';
import { hydrateLinkPreviews, linkPreviewMarkup, storedLinkPreviewMarkup, stripInlineLinkPreviews } from './link-preview.js';
import {
    showCopyToast, showToast, hideToastIfMessage, triggerHaptic, openSmoothModal, closeSmoothModal, canAutoOpenHomeNotices,
    hapticsAreEnabled, bindPasswordReveal
} from './ui.js';
import { whenIdleForAutoNotices } from './session-stability.js';
import {
    fetchUnionNotices,
    setCachedLiveNotices,
    scopedLiveNotices,
    renderAlertsChannel,
    applyBellFromNotices,
    openAlertsChannel,
    initAlertsChannel,
    pickAutoOpenNotice,
    resolveAlertImageSrc,
    hydrateAlertPosterImages,
    renderLazyPosterHtml,
    getCachedLiveNotices,
    toggleAlertPinned,
    toggleAlertPollRawCounts,
    sharedAlertSheetOpen,
    noteSharedBoardNotices,
} from './alerts-channel.js';
import {
    layoutAlertPost,
    layoutMessageMedia,
    ALERT_PIN_SVG,
    isNoticePinned,
    alertCopyNeedsSeeMore,
    buildAlertSeeMoreMarkup,
    expandAlertSeeMore,
    renderAlertVideoMarkup,
    videoPosterMap,
    renderAlertPdfMarkup,
    renderOfficeFileMarkup,
    sanitizeAlertVideoUrl,
} from './alerts-feed.js';
import {
    buildPollShellHtml,
    hydratePollResults,
    paintPollShellsAfterVote,
    pollSeverity,
    pollAllowsMultiple,
    parseVotedPollKeys,
    formatVotedPollKeys,
    shakePollVoteButtons,
    syncPollMultiSubmitState,
    isPollOpen,
    readVotedPollOption,
    renderPollResultsInto,
} from './alert-poll.js';
import { $userProfile, $currentRouteId, $userRegion, $deviceId } from '../store.js';
import { $account, accountNeedsEmailVerify, openAccountModal, openAccountProfile, signOutAccount } from './account.js';
import { fetchCommunityChampions } from './community-champions.js';
import { isLieFi } from './logic.js';
import { bindColourPackControls, setColourPack, getColourPack, resetLookToClassicLight } from './prefs.js';
import { markPendingReload } from './session-stability.js';
import {
    isAppVersionNewer,
    markAppUpdatedToast,
    markLatestVersionToast,
    peekIncomingVersion,
    installIncomingServiceWorker,
    activateWaitingServiceWorker,
    reloadToApplyUpdate,
    unstickStaleServiceWorker,
} from './app-update.js';
import { setupMapLogic } from './map-viewer.js';
import { captureSenderStation, getBoardStationContext } from './auto-locate.js';
import { applyShadowBanCloak, checkContentSafety, queueAutoModeration, checkRateLimit, recordRateHit, startRateLimitCountdown } from './trust.js';
import {
    sniffAttachmentFile,
    randomAttachmentStem,
    ATTACHMENT_MAX_FILES,
    lightboxOnclickJs,
    attachmentRejectMessage,
} from './attachments.js';

const FEEDBACK_RATE_KEY = 'feedbackSendRateV1';
const FEEDBACK_WINDOW_MS = 30 * 60 * 1000;
const FEEDBACK_MAX = 6;
const FEEDBACK_COOLDOWN_MS = 20 * 1000;
const THREAD_CONTACT_KEY = 'nt_feedback_contact';
let feedbackWaitCancel = null;

async function uploadFeedbackAttachments(fileList) {
    if (!fileList?.length) return [];
    if (!window.firebaseStorage || !window.firebaseStorageRef || !window.firebaseUploadBytesResumable || !window.firebaseGetDownloadURL) {
        throw new Error('Could not attach files. Check your connection and try again.');
    }
    const files = Array.from(fileList).slice(0, ATTACHMENT_MAX_FILES);
    const sniffed = [];
    for (const file of files) {
        const kind = await sniffAttachmentFile(file);
        if (!kind) throw new Error(attachmentRejectMessage());
        sniffed.push({ file, kind });
    }
    const urls = [];
    for (const { file, kind } of sniffed) {
        const fileName = `${randomAttachmentStem('feedback')}.${kind.ext}`;
        const storageReference = window.firebaseStorageRef(window.firebaseStorage, `feedback_attachments/${fileName}`);
        const task = window.firebaseUploadBytesResumable(storageReference, file, { contentType: kind.mime });
        await new Promise((resolve, reject) => {
            task.on('state_changed', null, reject, resolve);
        });
        const stored = await window.firebaseGetDownloadURL(task.snapshot.ref);
        const label = (typeof window.sanitizeDocumentLabel === 'function'
            ? window.sanitizeDocumentLabel(file.name)
            : '') || '';
        urls.push(label ? `${stored}#name=${encodeURIComponent(label)}` : stored);
    }
    return urls;
}

function signedInContactEmail() {
    const email = window.firebaseAuth?.currentUser?.email;
    return (email && !window.firebaseAuth.currentUser.isAnonymous) ? String(email).trim() : '';
}

function contactHintId(input) {
    return input?.id === 'messages-thread-contact' ? 'messages-thread-contact-hint' : 'feedback-email-hint';
}

function persistValidContact(value) {
    try {
        if (value) safeStorage.setItem(THREAD_CONTACT_KEY, value);
        else safeStorage.removeItem(THREAD_CONTACT_KEY);
    } catch { /* ignore */ }
}

function readStoredContact() {
    try {
        const stored = validateFeedbackContact(safeStorage.getItem(THREAD_CONTACT_KEY) || '');
        return stored.ok ? stored.value : '';
    } catch {
        return '';
    }
}

function resolveThreadContact() {
    const signedIn = signedInContactEmail();
    if (signedIn) return signedIn;
    const field = validateFeedbackContact(document.getElementById('messages-thread-contact')?.value || '');
    if (!field.ok) return '';
    if (field.value) return field.value;
    return readStoredContact();
}

function paintContactField(input, { toast = false, persist = false, showError = true } = {}) {
    if (!input) return { ok: true, value: '' };
    const hint = document.getElementById(contactHintId(input));
    if (signedInContactEmail() && input.id === 'messages-thread-contact') {
        input.classList.remove('nt-contact-invalid');
        input.removeAttribute('aria-invalid');
        if (hint) hint.textContent = '';
        paintThreadContactSummary();
        return { ok: true, value: signedInContactEmail() };
    }
    const result = validateFeedbackContact(input.value);
    const show = showError && !result.ok;
    input.classList.toggle('nt-contact-invalid', show);
    if (show) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    if (hint) hint.textContent = show ? contactHintMessage(result.reason) : '';
    if (!result.ok) {
        if (input.id === 'messages-thread-contact') paintThreadContactSummary();
        if (toast) showToast(contactHintMessage(result.reason), 'error');
        return result;
    }
    if (persist && !signedInContactEmail()) persistValidContact(result.value);
    if (input.id === 'messages-thread-contact') paintThreadContactSummary();
    return result;
}

function paintThreadContactSummary() {
    const summary = document.getElementById('messages-thread-contact-summary');
    const input = document.getElementById('messages-thread-contact');
    if (!summary || !input) return;
    const value = String(input.value || '').trim();
    summary.textContent = value || 'Optional';
}

function setThreadContactOpen(open) {
    const panel = document.getElementById('messages-thread-contact-panel');
    const toggle = document.getElementById('messages-thread-contact-toggle');
    const chevron = document.getElementById('messages-thread-contact-chevron');
    if (panel) panel.classList.toggle('hidden', !open);
    if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    chevron?.classList.toggle('rotate-180', !!open);
    if (open) {
        const input = document.getElementById('messages-thread-contact');
        input?.focus({ preventScroll: true });
    }
}

function paintThreadContactRow() {
    const row = document.getElementById('messages-thread-contact-row');
    const input = document.getElementById('messages-thread-contact');
    if (!row || !input) return;
    // Always show contact + privacy lock — signed-in operators were hiding the
    // whole row, so it looked like the field had been removed.
    row.classList.remove('hidden');
    const signedIn = signedInContactEmail();
    if (signedIn) {
        input.value = signedIn;
        paintContactField(input, { showError: false });
        return;
    }
    if (!input.value) input.value = readStoredContact();
    paintContactField(input, { showError: false });
    paintThreadContactSummary();
}

function paintThreadFileChip(fileInput) {
    const preview = document.getElementById('messages-thread-file-chip');
    const nameEl = document.getElementById('messages-thread-file-name');
    if (fileInput?.files?.length) {
        if (nameEl) {
            nameEl.textContent = fileInput.files.length === 1
                ? fileInput.files[0].name
                : `${fileInput.files.length} files selected`;
        }
        preview?.classList.remove('hidden');
    } else {
        preview?.classList.add('hidden');
    }
}

function autosizeMessagesThreadInput() {
    const el = document.getElementById('messages-thread-input');
    if (!el) return;
    const cs = window.getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 20;
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const minH = Math.max(60, (2 * line) + pad);
    const maxByRows = (10 * line) + pad;
    const maxByVp = Math.round((window.visualViewport?.height || window.innerHeight) * 0.35);
    const maxH = Math.max(minH, Math.min(maxByRows, maxByVp));
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, minH), maxH);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxH + 1 ? 'auto' : 'hidden';
}

const COMMUTER_FEEDBACK_MODAL_IDS = ['feedback-modal', 'messages-thread-modal'];
let feedbackViewportBound = false;

function keepFeedbackFieldVisible(field) {
    if (!field?.closest?.('#feedback-modal, #messages-thread-modal, #account-modal')) return;
    // Hub composer docks above the IME like Community. Do not scroll the sheet.
    if (field.closest?.('#messages-thread-form')) return;
    const scroller = field.closest('[data-feedback-scroll]')
        || field.closest('#messages-thread-modal > div')
        || field.closest('#feedback-modal > div');
    if (!scroller) return;
    const fieldRect = field.getBoundingClientRect();
    const scrollRect = scroller.getBoundingClientRect();
    const pad = 12;
    const availableHeight = Math.max(0, scrollRect.height - (pad * 2));
    if (fieldRect.height > availableHeight) {
        scroller.scrollTop += fieldRect.top - scrollRect.top - pad;
        return;
    }
    if (fieldRect.bottom > scrollRect.bottom - pad) {
        scroller.scrollTop += fieldRect.bottom - scrollRect.bottom + pad;
    } else if (fieldRect.top < scrollRect.top + pad) {
        scroller.scrollTop -= scrollRect.top - fieldRect.top + pad;
    }
}

/**
 * Feedback Hub is sized by CSS alone: absolute inset:0 over #nt-shell, the
 * same box the Community tab fills, with the composer docking to --nt-kb-h.
 * Clear anything an older build left inline so those pixels cannot win.
 */
function clearHubInlineGeometry(modal, card) {
    [
        '--nt-feedback-vv-height', '--nt-feedback-vv-top', '--nt-hub-top', '--nt-hub-bottom',
        'top', 'bottom', 'left', 'right', 'width', 'height', 'max-height', 'padding-bottom',
    ].forEach((prop) => modal.style.removeProperty(prop));
    if (!card) return;
    ['height', 'max-height', 'transform'].forEach((prop) => card.style.removeProperty(prop));
}

/** Size commuter feedback overlays to the viewport left above the software keyboard. */
function hubSheetOpen() {
    const modal = document.getElementById('messages-thread-modal');
    return !!(modal && !modal.classList.contains('hidden'));
}

function hubFieldFocused() {
    return !!document.activeElement?.closest?.('#messages-thread-form');
}

/**
 * iOS pans the layout viewport when the message field focuses, then leaves
 * that pan in place after the keyboard closes. The sheet is not a document
 * the commuter can drag, so Back stays above the screen. Put the sheet back.
 */
function settleHubAfterKeyboard() {
    if (!hubSheetOpen() || hubFieldFocused()) return;
    const modal = document.getElementById('messages-thread-modal');
    const root = document.scrollingElement || document.documentElement;
    if (root) root.scrollTop = 0;
    document.body.scrollTop = 0;
    try { window.scrollTo(0, 0); } catch { /* ignore */ }
    const off = Math.max(0, Math.round(window.visualViewport?.offsetTop || 0));
    if (!modal) return;
    if (off > 0) modal.style.top = `${off}px`;
    else modal.style.removeProperty('top');
}

function syncFeedbackModalViewport() {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const cssVv = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nt-vv-h')) || 0;
    const editing = !!document.activeElement?.closest?.('#feedback-modal, #messages-thread-modal, #account-modal');
    // Prefer the live visual viewport while typing. --nt-vv-h can stay tall if
    // the IME overlays instead of resizing layout.
    const height = Math.max(240, Math.round(
        (editing && vv?.height) ? vv.height : (
            Math.min(
                cssVv || Infinity,
                vv?.height || Infinity,
                window.innerHeight || Infinity,
            ) || cssVv || vv?.height || window.innerHeight || 240
        )
    ));
    const top = Math.max(0, Math.round(vv?.offsetTop || 0));
    COMMUTER_FEEDBACK_MODAL_IDS.forEach((id) => {
        const modal = document.getElementById(id);
        if (!modal) return;
        const card = modal.querySelector(':scope > div');
        if (id === 'messages-thread-modal') {
            clearHubInlineGeometry(modal, card);
            settleHubAfterKeyboard();
            return;
        }
        modal.style.setProperty('--nt-feedback-vv-height', `${height}px`);
        modal.style.setProperty('--nt-feedback-vv-top', `${top}px`);
        modal.style.top = `${top}px`;
        modal.style.height = `${height}px`;
        modal.style.maxHeight = `${height}px`;
        modal.style.bottom = 'auto';
        if (card) {
            card.style.height = '';
            card.style.maxHeight = '';
        }
    });
}

function bindFeedbackViewportHandling() {
    if (feedbackViewportBound || typeof document === 'undefined') return;
    feedbackViewportBound = true;
    const update = () => {
        syncFeedbackModalViewport();
        const active = document.activeElement;
        if (active?.closest?.('#feedback-modal, #messages-thread-modal, #account-modal')) {
            requestAnimationFrame(() => keepFeedbackFieldVisible(active));
        }
    };
    window.addEventListener('resize', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update, { passive: true });
    window.visualViewport?.addEventListener('scroll', update, { passive: true });
    window.addEventListener('orientationchange', () => {
        [80, 260, 520].forEach((ms) => setTimeout(update, ms));
    }, { passive: true });
    document.addEventListener('focusin', (event) => {
        if (!event.target?.closest?.('#feedback-modal, #messages-thread-modal, #account-modal')) return;
        syncFeedbackModalViewport();
        [80, 220, 450].forEach((ms) => {
            setTimeout(() => {
                syncFeedbackModalViewport();
                keepFeedbackFieldVisible(event.target);
            }, ms);
        });
    });
    document.addEventListener('focusout', (event) => {
        setTimeout(() => syncFeedbackModalViewport(), 50);
        if (!event.target?.closest?.('#messages-thread-modal')) return;
        [0, 80, 200, 500, 1000].forEach((ms) => setTimeout(settleHubAfterKeyboard, ms));
    });
    syncFeedbackModalViewport();
    bindKeyboardThread();
}

function checkFeedbackRate() {
    return checkRateLimit(FEEDBACK_RATE_KEY, {
        windowMs: FEEDBACK_WINDOW_MS,
        max: FEEDBACK_MAX,
        cooldownMs: FEEDBACK_COOLDOWN_MS,
    });
}

function paintFeedbackWait(limit, hintId = 'feedback-mod-hint') {
    const el = document.getElementById(hintId);
    const submitBtn = document.getElementById('feedback-submit-btn');
    const sendBtn = document.getElementById('messages-thread-send');
    if (feedbackWaitCancel) feedbackWaitCancel();
    feedbackWaitCancel = startRateLimitCountdown(el, limit.retryAfterMs || FEEDBACK_COOLDOWN_MS, {
        reason: limit.reason || 'cooldown',
        onDone: () => {
            feedbackWaitCancel = null;
            if (submitBtn) submitBtn.disabled = false;
            if (sendBtn) sendBtn.disabled = false;
        },
    });
    if (submitBtn) submitBtn.disabled = true;
    if (sendBtn) sendBtn.disabled = true;
}

/** Plain text from HTML notices — insert spaces between block tags so title+body don't glue. */
function htmlToPlainSnippet(html, maxWords = 8) {
    if (!html) return '';
    const spaced = String(html)
        .replace(/<\s*br\s*\/?>/gi, ' ')
        .replace(/<\/\s*(h[1-6]|p|div|li|tr|section|article)\s*>/gi, ' ')
        .replace(/<\s*(h[1-6]|p|div|li|tr|section|article)(\s[^>]*)?>/gi, ' ');
    let text = '';
    try {
        const doc = new DOMParser().parseFromString(spaced, 'text/html');
        text = doc.body?.textContent || doc.body?.innerText || '';
    } catch {
        text = spaced.replace(/<[^>]+>/g, ' ');
    }
    text = text.replace(/\s+/g, ' ').trim();
    const words = text.split(/\s+/).filter(Boolean);
    return words.slice(0, maxWords).join(' ') + (words.length > maxWords ? '...' : '');
}

function feedbackReplySvg() {
    return '<svg class="w-4 h-4 mr-2 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>';
}

/** Overlay parked under feedback (e.g. developer-reply) so cancel/send restores it. */
let feedbackReturnModalId = null;

/** Unhide a higher-z overlay that was parked while feedback reply was open. */
export function restoreFeedbackReturnOverlay() {
    const id = feedbackReturnModalId;
    feedbackReturnModalId = null;
    if (!id) return;
    const el = document.getElementById(id);
    if (!el || el.getAttribute('data-feedback-parked') !== '1') return;
    el.removeAttribute('data-feedback-parked');
    el.classList.remove('hidden', 'opacity-0');
    const inner = el.firstElementChild;
    if (inner) {
        inner.classList.remove('scale-95');
        inner.classList.add('scale-100');
    }
}

/**
 * Open feedback in reply mode without flashing home.
 * notice-modal (lower z) stays open underneath; higher-z overlays are parked then restored.
 */
export function openFeedbackReplyFromOverlay(returnModalId, replyOpts = {}) {
    enterFeedbackReplyMode(replyOpts);
    feedbackReturnModalId = returnModalId || null;
    if (returnModalId && returnModalId !== 'notice-modal' && returnModalId !== 'alerts-channel') {
        const parked = document.getElementById(returnModalId);
        if (parked) {
            parked.setAttribute('data-feedback-parked', '1');
            parked.classList.add('hidden');
        }
    }
    trackAlertEvent('open_feedback_modal', {
        location: returnModalId === 'developer-reply-modal' ? 'admin_inbox_reply' : 'alert_reply',
    });
    syncFeedbackModalViewport();
    openSmoothModal('feedback-modal');
}

/** Open the feedback modal and always ping `open_feedback_modal` with a location. */
export function openFeedbackModal({ location = 'unknown', skipClear = false } = {}) {
    if (!skipClear) {
        clearFeedbackReplyMode();
        restoreFeedbackReturnOverlay();
    }
    const fType = document.getElementById('feedback-type');
    if (fType && location === 'about') fType.value = 'about';
    else if (fType && !skipClear && fType.value !== 'thread_reply') fType.value = 'general';
    trackAlertEvent('open_feedback_modal', { location });
    syncFeedbackModalViewport();
    openSmoothModal('feedback-modal');
}

/** Reset reply chrome so a fresh Feedback open is a normal form. */
export function clearFeedbackReplyMode() {
    const contextBox = document.getElementById('feedback-reply-context');
    if (contextBox) {
        contextBox.classList.add('hidden');
        contextBox.innerHTML = '';
        delete contextBox.dataset.rawMsg;
        delete contextBox.dataset.alertId;
        delete contextBox.dataset.alertKind;
        delete contextBox.dataset.quotedText;
    }
    const typeWrap = document.getElementById('feedback-type-wrap');
    if (typeWrap) typeWrap.classList.remove('hidden');
    const fType = document.getElementById('feedback-type');
    if (fType) {
        fType.querySelector('option[value="thread_reply"]')?.remove();
        if (fType.value === 'thread_reply') fType.value = 'general';
    }
}

/** Show reply context chip and lock type to Thread Reply. */
export function enterFeedbackReplyMode({ label = 'Replying to Advisory:', snippet = '', rawMsg = '', alertId = '', alertKind = 'notice', quotedText = '' } = {}) {
    const fText = document.getElementById('feedback-text');
    const fType = document.getElementById('feedback-type');
    const typeWrap = document.getElementById('feedback-type-wrap');
    if (typeWrap) typeWrap.classList.add('hidden');

    let contextBox = document.getElementById('feedback-reply-context');
    if (!contextBox && fText?.parentNode) {
        contextBox = document.createElement('div');
        contextBox.id = 'feedback-reply-context';
        fText.parentNode.insertBefore(contextBox, fText);
    }
    if (contextBox) {
        contextBox.className = 'mb-1 p-3 bg-gray-100 dark:bg-gray-700/50 rounded-lg border border-gray-200 dark:border-gray-600 text-xs text-gray-500 dark:text-gray-400 italic flex items-start gap-2 shadow-inner min-w-0';
        const quote = linkedPlainHtml(String(snippet || ''));
        contextBox.innerHTML = `${feedbackReplySvg()}<div class="nt-reply-quote min-w-0 flex-1"><span class="block font-bold text-[10px] uppercase tracking-wider mb-0.5 text-gray-400 not-italic">${escapeHTML(label)}</span><span class="nt-reply-quote-body">"${quote}"</span></div>`;
        contextBox.dataset.rawMsg = rawMsg || snippet;
        if (alertId) contextBox.dataset.alertId = alertId;
        else delete contextBox.dataset.alertId;
        contextBox.dataset.alertKind = alertKind === 'disruption'
            ? 'disruption'
            : (alertKind === 'planner' ? 'planner' : 'notice');
        const fullQuote = String(quotedText || '').trim();
        if (fullQuote) contextBox.dataset.quotedText = fullQuote.slice(0, 8000);
        else delete contextBox.dataset.quotedText;
        contextBox.classList.remove('hidden');
    }
    if (fText) fText.value = '';
    if (fType) {
        if (!fType.querySelector('option[value="thread_reply"]')) {
            const replyOpt = document.createElement('option');
            replyOpt.value = 'thread_reply';
            replyOpt.textContent = 'Thread Reply';
            fType.appendChild(replyOpt);
        }
        fType.value = 'thread_reply';
    }
}

export function closeAppHub(skipHistory = false) {
    const sidenav = document.getElementById('sidenav');
    const overlay = document.getElementById('sidenav-overlay');
    if (!skipHistory && location.hash === '#sidenav') {
        window._isSidenavClosing = true;
        try { history.back(); } catch { /* ignore */ }
        setTimeout(() => { window._isSidenavClosing = false; }, 150);
    }
    if (sidenav) {
        // Right drawer: closed = translate-x-full / no .open
        sidenav.classList.remove('translate-x-0', 'open', '-translate-x-full');
        sidenav.classList.add('translate-x-full');
    }
    if (overlay) {
        overlay.classList.add('opacity-0');
        overlay.classList.remove('open');
        setTimeout(() => overlay.classList.add('hidden'), 300);
    }
    document.body.classList.remove('sidenav-open', 'modal-active');
    import('./ui.js').then((m) => m.syncBottomNavActive?.()).catch(() => {});
}

export function openAppHub() {
    const account = document.getElementById('account-modal');
    if (account && !account.classList.contains('hidden')) return;
    if (document.documentElement.classList.contains('nt-full-overlay')) return;
    triggerHaptic();
    try { window.cancelPendingGridOpen?.(); } catch { /* ignore */ }
    // Sign-in / account chrome lives in a deferred chunk — kick it as soon as
    // the hub is actually opened so first tap is not a no-op.
    const sidenav = document.getElementById('sidenav');
    const overlay = document.getElementById('sidenav-overlay');
    sidenav?.classList.remove('-translate-x-full', 'translate-x-full');
    sidenav?.classList.add('translate-x-0', 'open');
    if (overlay) {
        overlay.classList.remove('hidden');
        overlay.classList.add('open');
        setTimeout(() => overlay.classList.remove('opacity-0'), 10);
    }
    document.body.classList.add('sidenav-open', 'modal-active');
    import('./community.js').then((m) => m.closeCommunityOverlaysForHub?.()).catch(() => {});
    collapsePrefsAccordion();
    if (location.hash !== '#sidenav') {
        try { history.pushState({ view: 'sidenav' }, '', '#sidenav'); } catch { /* ignore */ }
    }
    // Account sync moves Options rows. Do it after the drawer has painted,
    // so the open is not waiting on that layout.
    setTimeout(() => {
        import('./ui.js').then((m) => m.syncBottomNavActive?.()).catch(() => {});
        import('./account.js')
            .then(({ bindAccountUi, initAccount }) => {
                bindAccountUi();
                initAccount();
            })
            .catch(() => {});
    }, 160);
}

function collapsePrefsAccordion() {
    const prefs = document.getElementById('sidenav-prefs-block');
    if (prefs?.classList.contains('nt-prefs-flat')) return;
    const panel = document.getElementById('prefs-accordion-panel');
    const toggle = document.getElementById('prefs-accordion-toggle');
    const chevron = document.getElementById('prefs-accordion-chevron');
    panel?.classList.add('hidden');
    panel?.classList.remove('flex');
    toggle?.setAttribute('aria-expanded', 'false');
    chevron?.classList.remove('rotate-180');
    try { localStorage.setItem('ntPrefsAccordionOpen', '0'); } catch { /* ignore */ }
}

export function resetProfile() {
    triggerHaptic();
    closeAppHub(true);
    setTimeout(() => openSmoothModal('profile-modal'), 50);
}

const UPDATE_TOAST_MAX_MS = 4000;
const KEPT_APP_TOAST = 'Kept your saved app. Try again on a stronger connection.';

function showUpdateToast(message) {
    showToast(message, 'info', UPDATE_TOAST_MAX_MS, '', { persist: true, force: true });
}

function showKeptAppToast() {
    showToast(KEPT_APP_TOAST, 'error');
}

function waitOutUpdateToast(startedAt) {
    const left = UPDATE_TOAST_MAX_MS - (Date.now() - startedAt);
    if (left <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, left));
}

export async function performHardCacheClear(source = 'modal_confirm', { latestVersion = false } = {}) {
    const policy = cacheClearPolicy(source);
    const requiresNetworkPreflight = policy.systemKillswitch || source === 'check_updates';
    if (requiresNetworkPreflight) {
        const online = typeof navigator === 'undefined' || navigator.onLine === true;
        // A manual retry must actively probe again so a stale Lie-Fi flag cannot
        // keep blocking the reset after the connection has recovered.
        if (!online || (policy.systemKillswitch && isLieFi)) return false;
        let preflight = 'unavailable';
        try {
            preflight = typeof window.probeReachability === 'function'
                ? await window.probeReachability(3500)
                : 'unavailable';
        } catch {
            preflight = 'unavailable';
        }
        // A 3.5s miss is common on a phone that can still download. Check for
        // Updates retries once, then continues when the phone is online and
        // not a captive portal. Offline and Lie-Fi still stop. Killswitch
        // keeps the strict 3.5s result.
        if (source === 'check_updates' && preflight === 'timeout') {
            try {
                preflight = typeof window.probeReachability === 'function'
                    ? await window.probeReachability(9000)
                    : preflight;
            } catch {
                preflight = 'timeout';
            }
        }
        const onlineNow = typeof navigator === 'undefined' || navigator.onLine === true;
        const networkSafe = destructiveNetworkIsSafe({
            online: onlineNow,
            lieFi: isLieFi,
            preflight,
        }) || (source === 'check_updates' && preflight === 'timeout' && onlineNow && isLieFi !== true);
        if (!networkSafe) {
            if (source === 'check_updates') showKeptAppToast();
            return false;
        }
    }

    if (!policy.systemKillswitch) triggerHaptic();
    trackAnalyticsEvent('execute_hard_cache_clear', { source });

    if (policy.downloadThenSwap) {
        const incoming = await peekIncomingVersion();
        const updateToastStarted = Date.now();
        if (incoming && isAppVersionNewer(incoming, APP_VERSION)) {
            console.log(`🛡️ Guardian: NEW APP VERSION found: ${incoming} (running ${APP_VERSION}). Not downloaded yet. Check for Updates will download, then restart to implement it.`);
            showUpdateToast(`Downloading ${incoming}…`);
        } else {
            console.log(`🛡️ Guardian: Check for Updates — running ${APP_VERSION}, published ${incoming || 'unknown'}. Downloading the worker, then restart.`);
            showUpdateToast('Downloading the update…');
        }
        if (source === 'check_updates') window.__ntUserUpdateAsked = true;
        const installed = await installIncomingServiceWorker();
        if (!installed.ok) {
            console.warn(`🛡️ Guardian: Incoming version ${incoming || APP_VERSION} NOT downloaded (${installed.reason}). Keeping ${APP_VERSION}.`);
            showKeptAppToast();
            return false;
        }
        if (!(incoming && isAppVersionNewer(incoming, APP_VERSION))) {
            showUpdateToast(`You're on the latest version, ${APP_VERSION}.`);
            return true;
        }
        showUpdateToast('Update ready. Opening it now.');
        console.log(`🛡️ Guardian: Incoming version ${incoming || APP_VERSION} downloaded (${installed.reason}). Opening it now.`);
        window.__ntPendingUpdateToken = Date.now();
        if (installed.reason === 'already_current' && incoming && isAppVersionNewer(incoming, APP_VERSION)) {
            console.warn(`🛡️ Guardian: Service worker still ${APP_VERSION} while published ${incoming}. Unsticking so Check for Updates can land one shell.`);
            await unstickStaleServiceWorker();
        } else {
            try { await activateWaitingServiceWorker(); } catch { /* reload still applies the new shell */ }
        }
        await waitOutUpdateToast(updateToastStarted);
        closeAppHub(true);
        const updateModal = document.getElementById('cache-clear-modal');
        if (updateModal) closeSmoothModal('cache-clear-modal');
        markPendingReload('cache_sync', 500);
        if (policy.showUpdatedToast) {
            if (latestVersion) markLatestVersionToast();
            else markAppUpdatedToast();
        }
        console.log(`🛡️ Guardian: Restarting in 500ms to implement ${incoming || APP_VERSION} (Check for Updates).`);
        setTimeout(() => {
            reloadToApplyUpdate('check_updates');
        }, 500);
        return true;
    }

    if (source === 'modal_confirm') {
        showToast('Clearing offline data and syncing...', 'info', 5000);
        await new Promise((r) => setTimeout(r, 600));
    }
    closeAppHub(true);
    const modal = document.getElementById('cache-clear-modal');
    if (modal) closeSmoothModal('cache-clear-modal');

    if (policy.systemKillswitch) {
        console.log('☢️ GUARDIAN NUKE: installing incoming shell before restart so clients do not mix hashed bundles.');
        try {
            const installed = await installIncomingServiceWorker();
            console.log(`☢️ GUARDIAN NUKE: incoming shell downloaded: ${installed.ok ? 'yes' : 'no'} (${installed.reason}).`);
            if (installed.ok && installed.reason === 'already_current') {
                await unstickStaleServiceWorker();
                console.log('☢️ GUARDIAN NUKE: unstuck cached sw.js so the restart can fetch one codebase.');
            } else if (installed.ok) {
                try { await activateWaitingServiceWorker(); } catch { /* restart still hops */ }
            }
        } catch (e) {
            console.warn('☢️ GUARDIAN NUKE: incoming install failed; restart will still drop volatile caches.', e);
        }
    }

    try {
        if (policy.unregisterServiceWorkers && 'serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            for (const reg of regs) await reg.unregister();
        }
        if ('caches' in window) {
            const names = await caches.keys();
            for (const name of names) {
                if (shouldDeleteCacheForPolicy(name, policy)) await caches.delete(name);
            }
        }
        if (policy.flushLocalStorage && source !== 'system_killswitch' && typeof safeStorage.flushVolatile === 'function') {
            safeStorage.flushVolatile();
        } else if (policy.flushLocalStorage && source !== 'system_killswitch') {
            safeStorage.removeItem(`full_db_${$userRegion.get() || 'GP'}`);
            safeStorage.removeItem('app_installed_version');
        }
        if (policy.resetLook && source !== 'system_killswitch') resetLookToClassicLight();
        if (policy.deleteScheduleDatabase && window.indexedDB) {
            await new Promise((resolve) => {
                try {
                    const req = indexedDB.deleteDatabase('NextTrainDB');
                    req.onsuccess = resolve;
                    req.onerror = resolve;
                    req.onblocked = resolve;
                } catch (e) { resolve(); }
            });
        }
    } catch (e) {
        console.warn('🛡️ Guardian: Failed to fully clear caches', e);
        if (policy.systemKillswitch) return false;
    }
    markPendingReload(policy.systemKillswitch ? 'killswitch' : 'cache_sync', 500);
    if (policy.showUpdatedToast) {
        if (latestVersion) markLatestVersionToast();
        else markAppUpdatedToast();
    }
    const nukeWait = policy.systemKillswitch
        ? Math.min(3000, Math.max(0, 2200 - (Date.now() - (Number(window.__ntNukeToldAt) || Date.now()))))
        : 500;
    if (policy.systemKillswitch) {
        console.log(`☢️ GUARDIAN NUKE: cleanup finished. Restarting in ${nukeWait}ms to implement the clean shell.`);
    }
    setTimeout(() => {
        reloadToApplyUpdate(policy.systemKillswitch ? 'killswitch' : 'cache_sync');
    }, nukeWait);
    return true;
}

function openCacheClearConfirm(onProceed) {
    const modal = document.getElementById('cache-clear-modal');
    const cancelBtn = document.getElementById('cache-clear-cancel-btn');
    const proceedBtn = document.getElementById('cache-clear-confirm-btn');
    if (!modal || !cancelBtn || !proceedBtn) {
        onProceed?.();
        return;
    }
    const finish = (proceed) => {
        cancelBtn.onclick = null;
        proceedBtn.onclick = null;
        closeSmoothModal('cache-clear-modal');
        if (proceed) onProceed?.();
    };
    cancelBtn.onclick = () => finish(false);
    proceedBtn.onclick = () => finish(true);
    openSmoothModal('cache-clear-modal');
}

export function showCacheClearWarning() {
    triggerHaptic();
    // The confirm sheet opens first. "Checking…" only starts after Update.
    openCacheClearConfirm(async () => {
        showUpdateToast('Checking for updates…');
        const incomingVersion = (typeof navigator === 'undefined' || navigator.onLine)
            ? await peekIncomingVersion()
            : null;
        hideToastIfMessage('Checking for updates…');
        if (incomingVersion && isAppVersionNewer(incomingVersion, APP_VERSION)) {
            console.log(`🛡️ Guardian: Check for Updates — NEW APP VERSION found: ${incomingVersion} (running ${APP_VERSION}). Not downloaded yet.`);
        } else {
            console.log(`🛡️ Guardian: Check for Updates — running ${APP_VERSION}, published ${incomingVersion || 'unknown'}.`);
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            showKeptAppToast();
            return;
        }
        if (!(incomingVersion && isAppVersionNewer(incomingVersion, APP_VERSION))) {
            showUpdateToast(`You're on the latest version, ${APP_VERSION}.`);
            return;
        }
        window.__ntUserUpdateAsked = true;
        await performHardCacheClear('check_updates', { latestVersion: false });
    });
}

function deleteIndexedDatabase(name) {
    return new Promise((resolve) => {
        if (typeof indexedDB === 'undefined') {
            resolve();
            return;
        }
        try {
            const req = indexedDB.deleteDatabase(name);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
            req.onblocked = () => resolve();
        } catch {
            resolve();
        }
    });
}

function waitForResetStep(step, ms) {
    return new Promise((resolve) => {
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            resolve();
        };
        setTimeout(finish, ms);
        Promise.resolve().then(step).then(finish, finish);
    });
}

/** Reload after a phone reset. Dropping only the sidenav hash does not restart the app. */
function restartAfterPhoneReset() {
    const dest = withBase('/');
    const restart = () => {
        try { history.replaceState({ view: 'home' }, '', dest); } catch { /* reload still runs */ }
        try { window.location.reload(); } catch { /* the href fallback still runs */ }
    };
    restart();
    window.setTimeout(() => {
        try { window.location.href = dest; } catch { /* ignore */ }
    }, 2500);
    window.addEventListener('pageshow', restart);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') restart();
    });
}

/** Wipe this phone back to welcome. Keeps next_train_device_id and which admin replies were already viewed. Does not delete the account. */
export async function resetPhoneKeepDeviceId() {
    closeAppHub(true);
    try { showToast('Resetting this phone…', 'info', 8000); } catch { /* the reload still runs */ }
    const keep = safeStorage.getItem('next_train_device_id')
        || (typeof window !== 'undefined' ? window.NEXT_TRAIN_DEVICE_ID : '')
        || '';
    const keptInboxViewed = {};
    try {
        const rememberViewed = (key) => {
            if (!key || key !== INBOX_REPLY_ACKS_KEY) return;
            const value = safeStorage.getItem(key);
            if (value) keptInboxViewed[key] = value;
        };
        rememberViewed(INBOX_REPLY_ACKS_KEY);
        if (typeof localStorage !== 'undefined') {
            for (let i = 0; i < localStorage.length; i++) rememberViewed(localStorage.key(i));
        }
    } catch { /* the viewed set stays empty and the wipe still runs */ }
    await waitForResetStep(() => signOutAccount(), 2500);
    try { sessionStorage.clear(); } catch { /* ignore */ }
    try { localStorage.clear(); } catch { /* ignore */ }
    safeStorage.memoryFallback = {};
    if (keep) {
        try { localStorage.setItem('next_train_device_id', keep); } catch { /* ignore */ }
        try {
            document.cookie = `nt_did=${encodeURIComponent(keep)}; max-age=31536000; path=/; SameSite=Lax`;
        } catch { /* ignore */ }
        if (typeof window !== 'undefined') window.NEXT_TRAIN_DEVICE_ID = keep;
    }
    try { safeStorage._idbInstance?.close(); } catch { /* ignore */ }
    safeStorage._idbInstance = null;
    safeStorage._idbOpenPromise = null;
    await waitForResetStep(() => deleteIndexedDatabase('NextTrainDB'), 1500);
    await waitForResetStep(() => deleteIndexedDatabase('GuardianIdentityDB'), 1500);
    if (keep) {
        try { await safeStorage.setResilientItem('next_train_device_id', keep); } catch { /* local copy remains */ }
    }
    for (const [key, value] of Object.entries(keptInboxViewed)) {
        try { localStorage.setItem(key, value); } catch { /* ignore */ }
        try { await safeStorage.setResilientItem(key, value); } catch { /* local copy remains */ }
    }
    await waitForResetStep(async () => {
        if (typeof caches === 'undefined') return;
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
    }, 2000);
    await waitForResetStep(async () => {
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) await reg.unregister();
    }, 2000);
    restartAfterPhoneReset();
}

function openPhoneResetConfirm(onProceed) {
    const modal = document.getElementById('phone-reset-modal');
    const cancelBtn = document.getElementById('phone-reset-cancel-btn');
    const proceedBtn = document.getElementById('phone-reset-confirm-btn');
    if (!modal || !cancelBtn || !proceedBtn) {
        onProceed?.();
        return;
    }
    const finish = (proceed) => {
        cancelBtn.onclick = null;
        proceedBtn.onclick = null;
        closeSmoothModal('phone-reset-modal');
        if (proceed) onProceed?.();
    };
    cancelBtn.onclick = () => finish(false);
    proceedBtn.onclick = () => finish(true);
    openSmoothModal('phone-reset-modal');
}

function openPhoneResetNetworkConfirm(onProceed) {
    const modal = document.getElementById('phone-reset-network-modal');
    const cancelBtn = document.getElementById('phone-reset-network-cancel-btn');
    const proceedBtn = document.getElementById('phone-reset-network-confirm-btn');
    if (!modal || !cancelBtn || !proceedBtn) {
        onProceed?.();
        return;
    }
    const finish = (proceed) => {
        cancelBtn.onclick = null;
        proceedBtn.onclick = null;
        closeSmoothModal('phone-reset-network-modal');
        if (proceed) onProceed?.();
    };
    cancelBtn.onclick = () => finish(false);
    proceedBtn.onclick = () => finish(true);
    openSmoothModal('phone-reset-network-modal');
}

export function showPhoneResetWarning() {
    triggerHaptic();
    openPhoneResetConfirm(async () => {
        const online = typeof navigator === 'undefined' || navigator.onLine !== false;
        let preflight = 'ok';
        if (typeof window !== 'undefined' && typeof window.probeReachability === 'function') {
            showToast('Checking the connection…', 'info', 4000);
            try {
                preflight = await window.probeReachability(3500);
            } catch {
                preflight = 'timeout';
            }
            hideToastIfMessage('Checking the connection…');
        }
        if (!destructiveNetworkIsSafe({ online, lieFi: isLieFi, preflight })) {
            openPhoneResetNetworkConfirm(() => {
                resetPhoneKeepDeviceId();
            });
            return;
        }
        resetPhoneKeepDeviceId();
    });
}

function syncProfileDisplay() {
    const label = $userProfile.get() || 'Adult';
    const el = document.getElementById('settings-profile-display');
    if (el) el.textContent = label;
    const account = document.getElementById('account-passenger-type-display');
    if (account) account.textContent = label;
}

function syncHapticsToggle() {
    const cb = document.getElementById('settings-haptics-checkbox');
    if (cb) cb.checked = hapticsAreEnabled();
}

// What's New is a commuter surface. CHANGELOG_DATA copy must stay
// commuter-visible only: no admin, Alerts, Trains near me, or community chat.
// See the CHANGELOG_DATA comment in config.js.
function syncChangelogBadge() {
    const badge = document.getElementById('whats-new-badge');
    const verLabel = document.querySelector('#settings-app-version .font-mono');
    if (verLabel) verLabel.textContent = APP_VERSION;
    const latest = getLatestChangelog();
    const cardId = getChangelogVersionId(latest);
    const seen = safeStorage.getItem('seen_changelog_version');
    if (badge) badge.classList.toggle('hidden', !changelogDotVisible(seen, APP_VERSION) || !cardId);
}

/** Opens the public What's New modal. Copy comes from CHANGELOG_DATA (commuter-only). */
function openChangelog() {
    triggerHaptic();
    closeAppHub(true);
    const latest = getLatestChangelog();
    const ver = getChangelogVersionId(latest) || APP_VERSION;
    safeStorage.setItem('seen_changelog_version', ver);
    syncChangelogBadge();
    if (window.Renderer?.renderChangelogModal) {
        window.Renderer.renderChangelogModal(CHANGELOG_DATA);
    }
}

/** Auto-open What's New only when the latest entry opts in via forceShow.
 * Never during welcome / first-run. That screen is region+route pick only. */
function maybeForceShowChangelog() {
    const latest = getLatestChangelog();
    if (!latest?.forceShow) return;
    if (safeStorage.getItem('welcomeSeen') !== 'true') return;
    const welcome = document.getElementById('welcome-modal');
    if (welcome && !welcome.classList.contains('hidden')) return;
    const ver = getChangelogVersionId(latest) || APP_VERSION;
    const seenNorm = normalizeChangelogId(safeStorage.getItem('seen_changelog_version'));
    if (seenNorm === normalizeChangelogId(ver)) return;
    openChangelog();
}

function feedbackPhoneLabel() {
    const ua = typeof navigator === 'undefined' ? '' : String(navigator.userAgent || '');
    const model = ua.match(/Android[^;)]*;\s*([^;)]+)/i);
    if (model && model[1] && !/linux|android|build/i.test(model[1])) return model[1].trim().slice(0, 60);
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Samsung|SM-[A-Z0-9]/i.test(ua)) return 'Samsung';
    if (/Android/i.test(ua)) return 'Android';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Mac OS/i.test(ua)) return 'Mac';
    return 'Unknown phone';
}

function feedbackSignalBand(conn) {
    if (!conn) return 'unknown';
    const kind = String(conn.effectiveType || '');
    const rtt = Number(conn.rtt);
    const down = Number(conn.downlink);
    const slow = kind === 'slow-2g' || kind === '2g'
        || (Number.isFinite(rtt) && rtt >= 800)
        || (Number.isFinite(down) && down > 0 && down < 0.5);
    if (slow) return 'weak';
    const strong = kind === '4g'
        && (!Number.isFinite(rtt) || rtt < 200)
        && (!Number.isFinite(down) || down >= 2);
    if (strong) return 'excellent';
    return 'good';
}

function feedbackNetworkKind(conn) {
    const type = String(conn?.type || '');
    if (type === 'wifi') return 'wifi';
    if (type === 'cellular') return 'mobile';
    if (type === 'ethernet') return 'ethernet';
    if (type === 'none' || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'offline';
    return type || 'unknown';
}

/** Phone, radio, and signal for the feedback card. Kept small so the message still fits the rules. */
export function feedbackDiagnostics() {
    const conn = typeof navigator !== 'undefined' ? navigator.connection || navigator.mozConnection || navigator.webkitConnection : null;
    const standalone = typeof window !== 'undefined'
        && (window.matchMedia?.('(display-mode: standalone)')?.matches || !!navigator.standalone);
    return {
        phone: feedbackPhoneLabel(),
        network: feedbackNetworkKind(conn),
        captive: isLieFi === true,
        online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
        signal: feedbackSignalBand(conn),
        effectiveType: conn ? String(conn.effectiveType || '') : '',
        rtt: conn && Number.isFinite(Number(conn.rtt)) ? Number(conn.rtt) : null,
        downlink: conn && Number.isFinite(Number(conn.downlink)) ? Number(conn.downlink) : null,
        saveData: !!(conn && conn.saveData),
        standalone: !!standalone,
        viewport: typeof window === 'undefined' ? '' : `${window.innerWidth || 0}x${window.innerHeight || 0}`,
        language: typeof navigator === 'undefined' ? '' : String(navigator.language || ''),
    };
}

async function submitFeedback(opts = {}) {
    let sent = false;
    const type = document.getElementById('feedback-type')?.value;
    let text = document.getElementById('feedback-text')?.value.trim() || '';
    const fileInput = document.getElementById('feedback-file');
    const submitBtn = document.getElementById('feedback-submit-btn');
    const submitText = document.getElementById('feedback-submit-text');
    const spinner = document.getElementById('feedback-spinner');

    if (!text || text.length < 5) {
        showToast('Please provide more details (at least 5 characters).', 'error');
        return;
    }
    const emailInput = document.getElementById('feedback-email');
    const contactField = paintContactField(emailInput, { toast: true, persist: !!emailInput?.value?.trim() });
    if (!contactField.ok) return;
    const email = contactField.value;

    const limit = checkFeedbackRate();
    if (!limit.ok) {
        showToast(limit.message, 'error');
        paintFeedbackWait(limit);
        return;
    }

    const safety = checkContentSafety(text);
    if (safety.verdict === 'block') {
        showToast(safety.message, 'error');
        const hint = document.getElementById('feedback-mod-hint');
        if (hint) hint.textContent = safety.message;
        return;
    }
    if (safety.verdict === 'review') {
        const deviceId = $deviceId.get() || safeStorage.getItem('next_train_device_id') || 'unknown';
        const hasFile = !!(fileInput?.files?.length);
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone;
        await queueAutoModeration({
            source: 'feedback',
            reason: safety.reason,
            body: text,
            routeId: $currentRouteId.get() || null,
            deviceId,
            contact: email || null,
                publish: {
                    kind: 'feedback',
                    payload: {
                        type,
                        text,
                        email,
                        status: 'unread',
                        appVersion: APP_VERSION,
                        routeId: $currentRouteId.get() || 'none',
                        region: $userRegion.get() || 'GP',
                        timestamp: Date.now(),
                        userAgent: navigator.userAgent,
                        deviceId,
                        isPWA: isStandalone,
                        // Held messages are text-only for v1 (attachments not uploaded on hold).
                        attachmentsHeld: hasFile,
                        quotedText: String(document.getElementById('feedback-reply-context')?.dataset.quotedText || '').trim() || null,
                        diagnostics: feedbackDiagnostics(),
                        ...await messagePlaceFields(),
                        ...chatScopeFields(),
                    },
                },
        });
        recordRateHit(FEEDBACK_RATE_KEY, { windowMs: FEEDBACK_WINDOW_MS });
        showToast(safety.message, 'info');
        const hint = document.getElementById('feedback-mod-hint');
        if (hint) {
            hint.textContent = hasFile
                ? `${safety.message} (Attachments were not held — resend them after approval if needed.)`
                : safety.message;
        }
        return;
    }

    // Prefix thread-reply context so admin can render a single quote chip
    try {
        const contextBox = document.getElementById('feedback-reply-context');
        const prefix = contextBox && !contextBox.classList.contains('hidden')
            ? String(contextBox.dataset.rawMsg || '').trim()
            : '';
        if (prefix) {
            const alertId = String(contextBox.dataset.alertId || '').trim();
            const alertKind = String(contextBox.dataset.alertKind || 'notice');
            const header = encodeFeedbackAlertQuote({
                alertId,
                kind: alertKind,
                snippet: prefix,
            });
            text = prefix.startsWith('[ALERT:') ? `${prefix}\n${text}` : `${header}\n${text}`;
        }
    } catch { /* ignore */ }

    const hasFile = !!(fileInput?.files?.length);
    triggerHaptic();
    trackAnalyticsEvent('click_submit_feedback_btn', {
        type: type || 'general',
        has_file: hasFile,
    });
    if (submitBtn) submitBtn.disabled = true;
    if (submitText) submitText.textContent = 'Sending...';
    spinner?.classList.remove('hidden');

    try {
        if (!navigator.onLine || isLieFi) {
            throw new Error('Network disconnected. Cannot submit feedback while offline.');
        }

        let authToken = '';
        try {
            authToken = await ensureAnonymousAuthToken();
        } catch (authErr) {
            if (!isTransientAuthError(authErr)) throw authErr;
        }
        if (!authToken) {
            throw new Error('Could not send just now. Check your connection and try again.');
        }

        let attachmentUrls = [];
        if (hasFile) {
            if (submitText) submitText.textContent = 'Uploading Files...';
            attachmentUrls = await uploadFeedbackAttachments(fileInput.files);
        }

        if (submitText) submitText.textContent = 'Saving...';
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone;
        const payload = {
            type,
            text,
            email,
            attachmentUrl: attachmentUrls[0] || null,
            attachmentUrls: attachmentUrls.length ? attachmentUrls : null,
            status: 'unread',
            appVersion: APP_VERSION,
            routeId: $currentRouteId.get() || 'none',
            region: $userRegion.get() || 'GP',
            timestamp: Date.now(),
            userAgent: navigator.userAgent,
            deviceId: $deviceId.get() || safeStorage.getItem('next_train_device_id') || 'unknown',
            isPWA: isStandalone,
            quotedText: String(document.getElementById('feedback-reply-context')?.dataset.quotedText || '').trim() || null,
            diagnostics: feedbackDiagnostics(),
            ...await messagePlaceFields(),
            ...chatScopeFields(),
        };

        const authParam = authToken ? `?auth=${authToken}` : '';
        const res = await fetch(`${DYNAMIC_BASE_URL}feedback.json${authParam}`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error(`Failed to post feedback: ${res.status}`);
        recordRateHit(FEEDBACK_RATE_KEY, { windowMs: FEEDBACK_WINDOW_MS });
        trackAnalyticsEvent('submit_feedback_success', { type: type || 'general' });

        try {
            const created = await res.json().catch(() => ({}));
            await postCommuterInboxCopy({
                text,
                feedbackType: type,
                feedbackId: created?.name,
                attachmentUrl: attachmentUrls[0] || null,
                attachmentUrls,
            });
        } catch { /* thread copy is best-effort */ }

        sent = true;
        showToast('Feedback sent! Thank you.', 'success');
        import('./account.js').then((m) => m.recordAccountActivity?.('feedback', { type: type || 'general' })).catch(() => {});
        closeSmoothModal('feedback-modal');
        clearFeedbackReplyMode();
        feedbackReturnModalId = null;
        if (!opts.skipThread) setTimeout(() => openMessagesThread(), 420);
        const ta = document.getElementById('feedback-text');
        const em = document.getElementById('feedback-email');
        if (ta) ta.value = '';
        if (em) em.value = '';
        if (fileInput) fileInput.value = '';
        document.getElementById('feedback-file-preview')?.classList.add('hidden');
    } catch (e) {
        console.error(e);
        trackAnalyticsEvent('submit_feedback_error', { message: String(e?.message || e || 'error').slice(0, 80) });
        const raw = String(e?.message || '');
        showToast(
            (isTransientAuthError(e) || raw.startsWith('Firebase:'))
                ? 'Could not send feedback. Check your connection and try again.'
                : (raw || 'Could not send feedback.'),
            'error'
        );
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = 'Submit';
        spinner?.classList.add('hidden');
    }
    return sent;
}

/** Send an advisory reply from the photo field. The feedback sheet stays closed. */
export async function submitAdvisoryReplyFromLightbox({ text = '', label = 'Replying to Advisory:', snippet = '', rawMsg = '', alertId = '', alertKind = 'notice', quotedText = '' } = {}) {
    enterFeedbackReplyMode({ label, snippet, rawMsg: rawMsg || snippet, alertId, alertKind, quotedText });
    const fText = document.getElementById('feedback-text');
    if (fText) fText.value = String(text || '');
    const ok = await submitFeedback({ skipThread: true });
    if (!ok) {
        clearFeedbackReplyMode();
        if (fText) fText.value = '';
    }
    return !!ok;
}

/** Survives sanitizeHTML (no SVG) — clear circular “+” expand affordance on alert images. */
const LIGHTBOX_PLUS_BADGE_HTML =
    '<span class="nt-zoom-plus absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/40 text-white text-xs font-bold leading-none flex items-center justify-center border border-white/20 pointer-events-none select-none shadow-sm" aria-hidden="true">+</span>';

function ensureLightboxPlusBadges(root) {
    if (!root) return;
    root.querySelectorAll('button[onclick*="openLightbox"]').forEach((btn) => {
        // Drop empty husks left after SVG strip (and any prior + chip we will replace)
        btn.querySelectorAll('.absolute.bottom-2.right-2').forEach((el) => {
            if (el.classList.contains('nt-zoom-plus') || !(el.textContent || '').trim()) el.remove();
        });
        if (!/\brelative\b/.test(btn.className)) btn.className = `${btn.className} relative`.trim();
        btn.insertAdjacentHTML('beforeend', LIGHTBOX_PLUS_BADGE_HTML);
    });
}

function sanitizeHTML(dirtyHtml) {
    const doc = new DOMParser().parseFromString(prepareRichHtml(dirtyHtml || ''), 'text/html');
    // SVG badges are stripped above — restore a text “+” chip on lightbox buttons
    ensureLightboxPlusBadges(doc.body);
    return doc.body.innerHTML;
}

function trackAlertEvent(name, params) {
    trackAnalyticsEvent(name, params);
}

function isTransientAuthError(error) {
    const code = String(error?.code || '');
    const text = String(error?.message || error || '');
    return code === 'auth/network-request-failed'
        || code === 'auth/too-many-requests'
        || /network-request-failed|Failed to fetch|NetworkError|Load failed|network disconnected/i.test(text);
}

function waitForAuthUser(auth, ms = 1500) {
    if (!auth || auth.currentUser) return Promise.resolve(auth?.currentUser || null);
    if (typeof window.firebaseOnAuthStateChanged !== 'function') return Promise.resolve(null);
    return new Promise((resolve) => {
        let settled = false;
        const finish = (user) => {
            if (settled) return;
            settled = true;
            try { unsub(); } catch { /* ignore */ }
            resolve(user || auth.currentUser || null);
        };
        const unsub = window.firebaseOnAuthStateChanged(auth, (user) => {
            if (user) finish(user);
        });
        setTimeout(() => finish(auth.currentUser), ms);
    });
}

/** Boot Firebase, reuse a saved session, then sign in anonymously. Cached token, not a forced refresh. */
async function ensureAnonymousAuthToken() {
    const { bootFirebase } = await import('./firebase-boot.js');
    await bootFirebase();
    const auth = window.firebaseAuth;
    if (!auth || typeof window.firebaseGetIdToken !== 'function') {
        const err = new Error('Auth required to vote');
        err.code = 'auth/unavailable';
        throw err;
    }
    let user = auth.currentUser || await waitForAuthUser(auth);
    if (!user && typeof window.firebaseSignInAnonymously === 'function') {
        try {
            await window.firebaseSignInAnonymously(auth);
        } catch (e) {
            if (!isTransientAuthError(e)) throw e;
            await new Promise((resolve) => setTimeout(resolve, 600));
            await window.firebaseSignInAnonymously(auth);
        }
        user = auth.currentUser;
    }
    if (!user) {
        const err = new Error('Auth required to vote');
        err.code = 'auth/unavailable';
        throw err;
    }
    return await window.firebaseGetIdToken(user, false) || '';
}

/** One vote per Firebase uid (anonymous install). localStorage is only a UX lock. */
export async function submitPollVote(pollId, optionKey, optionText, pollMeta = null, optionKeys = null) {
    triggerHaptic();
    const keys = parseVotedPollKeys(optionKeys && optionKeys.length ? optionKeys : optionKey);
    if (!pollId || !keys.length) return;
    if (pollMeta && !isPollOpen(pollMeta)) {
        showToast('This poll is closed.', 'info');
        return;
    }
    if (safeStorage.getItem('poll_voted_' + pollId)) {
        showToast('You have already voted on this poll.', 'warning');
        return;
    }

    const primary = keys[0];
    const stored = formatVotedPollKeys(keys);
    const severity = pollSeverity(pollMeta?.severity || 'info');
    const labelFor = (key) => {
        if (key === 'A') return pollMeta?.optionA || 'A';
        if (key === 'B') return pollMeta?.optionB || 'B';
        if (key === 'C') return pollMeta?.optionC || 'C';
        return key;
    };
    const texts = keys.map(labelFor).filter(Boolean);

    try {
        const token = await ensureAnonymousAuthToken();
        const uid = window.firebaseAuth?.currentUser?.uid || '';
        if (!token || !uid) throw new Error('Auth required to vote');

        const payload = {
            optionKey: primary,
            optionKeys: stored,
            optionText: optionText || texts.join(', ') || primary,
            timestamp: Date.now(),
        };
        const res = await fetch(
            `${DYNAMIC_BASE_URL}polls/${encodeURIComponent(pollId)}/${encodeURIComponent(uid)}.json?auth=${encodeURIComponent(token)}`,
            { method: 'PUT', body: JSON.stringify(payload) }
        );
        if (!res.ok) {
            if (pollMeta && !isPollOpen(pollMeta)) {
                showToast('This poll is closed.', 'info');
                return;
            }
            if (res.status === 403) {
                showToast('You have already voted on this poll.', 'warning');
                return;
            }
            throw new Error(`Vote write failed (${res.status})`);
        }

        try { safeStorage.setItem('poll_voted_' + pollId, stored); } catch { /* ignore */ }
        trackAlertEvent('alert_poll_vote', {
            poll_id: pollId,
            vote_option: stored,
            vote_text: texts.join(', '),
            route_id: $currentRouteId.get() || 'global',
        });

        paintPollShellsAfterVote(pollId, pollMeta, stored, severity);
        showToast('Vote recorded successfully!', 'success');
    } catch (e) {
        console.warn('Poll vote failed', e);
        showToast(
            isTransientAuthError(e) || String(e?.message || '') === 'Auth required to vote'
                ? 'Could not record your vote. Check your connection and try again.'
                : 'Could not record your vote. Please try again.',
            'error'
        );
    }
}

/**
 * Red badges for unread admin replies: on the bottom-nav Options button
 * (visible with the drawer closed) and on the sidenav Messages row.
 */
export function syncInboxBadges(count = 0) {
    if (typeof document === 'undefined') return;
    const n = Math.max(0, Number(count) || 0);
    const label = n > 9 ? '9+' : String(n);

    const rowBadge = document.getElementById('sidenav-inbox-badge');
    if (rowBadge) {
        rowBadge.textContent = label;
        rowBadge.classList.toggle('hidden', n === 0);
    }
    const sub = document.getElementById('sidenav-inbox-sub');
    if (sub) {
        sub.textContent = n > 0
            ? `${n} new ${n === 1 ? 'reply' : 'replies'} from the team`
            : 'Contact the team';
    }
    const navDot = document.getElementById('open-nav-badge');
    if (navDot) navDot.classList.toggle('hidden', n === 0);
}

function getThreadDeviceId() {
    const canonical = $account.get()?.chatDeviceId;
    if (canonical) return canonical;
    return $deviceId.get() || safeStorage.getItem('next_train_device_id') || '';
}

const LOCAL_INBOX_KEY = 'ntInboxLocalV1';
const CHAT_GUEST_SINCE_KEY = 'ntChatGuestSince';
let latestPendingAdminReply = null;
let guestMergeFlight = null;

function rememberAcknowledgedInboxReplies(entries, deviceId = getThreadDeviceId()) {
    const tokens = (entries || [])
        .filter((entry) => entry && !isCommuterInboxMsg(entry))
        .map((entry) => inboxReplyAckToken(deviceId, entry, entry._key || entry.id));
    if (!tokens.some(Boolean)) return parseInboxReplyAcks(safeStorage.getItem(INBOX_REPLY_ACKS_KEY));
    const packed = addInboxReplyAcks(safeStorage.getItem(INBOX_REPLY_ACKS_KEY), tokens);
    safeStorage.setItem(INBOX_REPLY_ACKS_KEY, packed);
    safeStorage.setResilientItem?.(INBOX_REPLY_ACKS_KEY, packed)?.catch?.(() => {});
    return parseInboxReplyAcks(packed);
}

function readLocalInbox() {
    try {
        const raw = JSON.parse(safeStorage.getItem(LOCAL_INBOX_KEY) || '[]');
        return Array.isArray(raw) ? raw.filter((m) => m && (m.message || m.text)) : [];
    } catch {
        return [];
    }
}

function rememberLocalInbox(msg) {
    if (!msg || !(msg.message || msg.text)) return;
    const list = readLocalInbox();
    const key = msg.id || `${msg.timestamp}|${String(msg.message || msg.text).slice(0, 48)}`;
    if (list.some((m) => (m.id && m.id === msg.id) || (`${m.timestamp}|${String(m.message || m.text).slice(0, 48)}` === key))) {
        return;
    }
    list.push(msg);
    const packed = JSON.stringify(list.slice(-80));
    safeStorage.setItem(LOCAL_INBOX_KEY, packed);
    safeStorage.setResilientItem?.(LOCAL_INBOX_KEY, packed)?.catch?.(() => {});
}

function mergeInboxThread(remote, local) {
    const byKey = new Map();
    const add = (m) => {
        if (!m || !(m.message || m.text)) return;
        const text = String(m.message || m.text);
        const key = m.id || `${m.timestamp || 0}|${text.slice(0, 48)}`;
        if ([...byKey.values()].some((x) => x.timestamp === m.timestamp && String(x.message || x.text) === text)) return;
        byKey.set(key, m);
    };
    (remote || []).forEach(add);
    (local || []).forEach(add);
    return [...byKey.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

function isCommuterInboxMsg(m) {
    return m?.from === 'commuter' || String(m?.id || '').startsWith('cm_');
}

function signedInUid() {
    const acct = $account.get();
    return acct?.status === 'signed-in' && acct.uid ? String(acct.uid) : '';
}

function chatScopeFields() {
    if (accountNeedsEmailVerify()) return { chatScope: 'guest', sentSignedOut: true };
    const acct = $account.get();
    const uid = signedInUid();
    const name = String(acct?.displayName || '').trim().slice(0, 80);
    const named = name && !/^(passenger|you|admin)$/i.test(name) ? { displayName: name } : {};
    if (uid) return { accountUid: uid, chatScope: 'account', ...named };
    return { chatScope: 'guest', sentSignedOut: true };
}

async function messagePlaceFields() {
    try {
        const place = await captureSenderStation();
        if (place?.station) return place;
    } catch { /* the board station still rides along */ }
    return getBoardStationContext();
}

/** Signed-out view is a new chat on the same device id. Never-signed-in guests still see history. */
function inboxMessageInScope(m) {
    if (!m) return false;
    if (accountNeedsEmailVerify()) return false;
    const uid = signedInUid();
    const guestSince = Number(safeStorage.getItem(CHAT_GUEST_SINCE_KEY) || 0);
    const scope = m.chatScope || '';
    const msgUid = m.accountUid || '';
    if (uid) {
        if ((scope === 'guest' || m.sentSignedOut) && msgUid && msgUid !== uid) return false;
        return true;
    }
    if (!guestSince) return true;
    if ((m.timestamp || 0) < guestSince) return false;
    if (scope === 'account' && msgUid) return false;
    return true;
}

function beginGuestChat() {
    const now = String(Date.now());
    safeStorage.setItem(CHAT_GUEST_SINCE_KEY, now);
    safeStorage.setResilientItem?.(CHAT_GUEST_SINCE_KEY, now)?.catch?.(() => {});
    latestPendingAdminReply = null;
    document.getElementById('developer-reply-banner')?.classList.add('hidden');
    syncInboxBadges(0);
    const modal = document.getElementById('messages-thread-modal');
    const open = modal && !modal.classList.contains('hidden');
    if (open) renderMessagesThread([]);
    checkServiceAlerts().catch(() => {});
    if (open) fetchInboxThread().then((list) => renderMessagesThread(list)).catch(() => {});
}

async function fetchInboxMap(deviceId) {
    const id = String(deviceId || '').trim();
    if (!id) return [];
    const res = await fetch(`${DYNAMIC_BASE_URL}inbox/${encodeURIComponent(id)}.json?t=${Date.now()}`);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data || typeof data !== 'object') return [];
    return inboxEntriesFromMap(data).filter((m) => m && (m.message || m.text));
}

async function putCommuterInboxMessage(deviceId, msgId, payload) {
    if (!deviceId || !msgId || !payload?.message) return false;
    if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
        try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
    }
    let authToken = '';
    if (window.firebaseAuth?.currentUser && window.firebaseGetIdToken) {
        try { authToken = await window.firebaseGetIdToken(window.firebaseAuth.currentUser, true); } catch { /* ignore */ }
    }
    const authParam = authToken ? `?auth=${encodeURIComponent(authToken)}` : '';
    try {
        const res = await fetch(
            `${DYNAMIC_BASE_URL}inbox/${encodeURIComponent(deviceId)}/${encodeURIComponent(msgId)}.json${authParam}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            }
        );
        return res.ok;
    } catch {
        return false;
    }
}

async function mergeGuestChatIntoAccount() {
    if (guestMergeFlight) return guestMergeFlight;
    guestMergeFlight = (async () => {
        if (accountNeedsEmailVerify()) return;
        const since = Number(safeStorage.getItem(CHAT_GUEST_SINCE_KEY) || 0);
        const acct = $account.get();
        const uid = acct?.status === 'signed-in' ? String(acct.uid || '') : '';
        if (!since || !uid) return;
        const localId = $deviceId.get() || safeStorage.getItem('next_train_device_id') || '';
        const canonical = acct.chatDeviceId || localId;
        if (!localId) return;
        let remote = [];
        try { remote = await fetchInboxMap(localId); } catch { remote = []; }
        const slice = (remote || []).filter((m) => (m.timestamp || 0) >= since && m.id);
        let copyFailed = false;
        for (const m of slice) {
            const fields = {
                accountUid: uid,
                chatScope: 'account',
                mergedAt: Date.now(),
            };
            if (isCommuterInboxMsg(m)) fields.sentSignedOut = true;
            if (canonical && canonical !== localId && isCommuterInboxMsg(m) && (m.message || m.text)) {
                const copyId = `cm_m_${String(m.id)}`.replace(/[.#$[\]/]/g, '_').slice(0, 120);
                const payload = {
                    from: 'commuter',
                    deviceId: canonical,
                    message: String(m.message || m.text || '').slice(0, 2000),
                    timestamp: m.timestamp || Date.now(),
                    type: m.type || 'general',
                    read: true,
                    accountUid: uid,
                    chatScope: 'account',
                    sentSignedOut: true,
                    mergedFromDevice: localId,
                    mergedFromId: m.id,
                };
                if (m.feedbackId) payload.feedbackId = String(m.feedbackId);
                if (m.attachmentUrl) payload.attachmentUrl = m.attachmentUrl;
                if (m.attachmentUrls) payload.attachmentUrls = m.attachmentUrls;
                const copied = await putCommuterInboxMessage(canonical, copyId, payload);
                if (!copied) copyFailed = true;
                else {
                    fields.mergedIntoDevice = canonical;
                    fields.mergedIntoId = copyId;
                }
            }
            await patchInboxMessageFields(localId, m.id, fields);
        }
        if (copyFailed) return;
        if (Number(safeStorage.getItem(CHAT_GUEST_SINCE_KEY) || 0) !== since) return;
        safeStorage.removeItem(CHAT_GUEST_SINCE_KEY);
        safeStorage.setResilientItem?.(CHAT_GUEST_SINCE_KEY, '')?.catch?.(() => {});
        const modal = document.getElementById('messages-thread-modal');
        if (modal && !modal.classList.contains('hidden')) {
            try { renderMessagesThread(await fetchInboxThread()); } catch { /* keep current paint */ }
        }
        checkServiceAlerts().catch(() => {});
    })().finally(() => { guestMergeFlight = null; });
    return guestMergeFlight;
}

function bindChatAccountListener() {
    if (typeof window === 'undefined' || window.__ntChatAccountBound) return;
    window.__ntChatAccountBound = true;
    let lastStatus = $account.get()?.status || '';
    window.addEventListener('accountchange', (e) => {
        const next = e.detail?.status || $account.get()?.status || '';
        const prev = lastStatus;
        lastStatus = next;
        if (prev === 'signed-in' && next !== 'signed-in') {
            beginGuestChat();
            return;
        }
        if (next === 'signed-in' && !accountNeedsEmailVerify() && safeStorage.getItem(CHAT_GUEST_SINCE_KEY)) {
            mergeGuestChatIntoAccount().catch(() => {});
        }
    });
    if (lastStatus === 'signed-in' && !accountNeedsEmailVerify() && safeStorage.getItem(CHAT_GUEST_SINCE_KEY)) {
        mergeGuestChatIntoAccount().catch(() => {});
    }
}

function inboxMediaFromHtml(html, extraUrls = [], linkPreview = null) {
    const laid = layoutMessageMedia(html || '', extraUrls);
    let media = `${laid.imageUrls.length ? renderLazyPosterHtml(laid.imageUrls) : ''}${renderAlertVideoMarkup(laid.videoUrls, videoPosterMap(linkPreview, laid.videoUrls))}${renderAlertPdfMarkup(laid.pdfUrls, laid.pdfNames)}${renderOfficeFileMarkup(laid.officeItems)}`;
    if (media && laid.imageUrls.length) {
        media = media.replace(
            /class="[^"]*"(\s+data-alert-media)/,
            `class="community-msg-images${laid.imageUrls.length === 1 ? ' is-single' : laid.imageUrls.length === 2 ? ' is-pair' : laid.imageUrls.length > 2 ? ' is-many' : ''}"$1`,
        );
    }
    return { body: laid.body || '', media, imageCount: laid.imageUrls.length };
}

function stripAdminSignoff(html) {
    return String(html || '')
        .replace(/(?:<br\s*\/?>|\n)*\s*<span[^>]*>\s*[-–—]\s*[^<]*<\/span>\s*$/i, '')
        .replace(/(?:<br\s*\/?>|\n)*\s*[-–—]\s*[A-Za-z]{2,20}\s*$/i, '')
        .trim();
}

function adminBubbleName(m, rawHtml) {
    const named = String(m?.fromName || '').trim();
    if (named) return named;
    const text = String(rawHtml || m?.message || m?.text || '');
    const match = text.match(/[-–—]\s*([A-Za-z]{2,20})\s*(?:<\/span>)?\s*$/i);
    if (match) return match[1].trim();
    return 'Admin';
}

function inboxClock(ts) {
    const d = new Date(ts || Date.now());
    if (Number.isNaN(d.getTime())) return '--:--';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function inboxDayLabel(ts) {
    const date = new Date(ts || 0);
    if (Number.isNaN(date.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function inboxNameColor(seed) {
    const s = String(seed || 'x');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i);
    return `var(--nt-name-${Math.abs(h) % 10})`;
}

function viewerInboxIdentity() {
    if (!isAdminAuthed()) return null;
    const acct = $account.get();
    if (!acct || acct.status !== 'signed-in' || !acct.uid) return null;
    const email = String(acct.email || '').toLowerCase();
    const short = email.includes('enock') ? 'Enock' : (email.includes('thandeka') ? 'Thandeka' : '');
    const name = String(acct.displayName || '').trim() || short || 'Admin';
    let photo = '';
    if (showPhotoInAlerts()) {
        const url = String(acct.photoURL || '').trim();
        if (/^https:\/\//i.test(url)) photo = url.slice(0, 500);
    }
    return { uid: acct.uid, name: name.slice(0, 80), photo, short };
}

function rememberAdminIdentity(list, ident) {
    if (!ident) return;
    const deviceId = getThreadDeviceId();
    (list || []).forEach((m) => {
        if (!m?.id || !deviceId || !inboxMessageMatchesAdmin(m, ident)) return;
        const patch = {};
        if ((m.fromName || '') !== ident.name) patch.fromName = ident.name;
        if ((m.fromUid || '') !== ident.uid) patch.fromUid = ident.uid;
        if (ident.photo && (m.fromPhoto || '') !== ident.photo) patch.fromPhoto = ident.photo;
        if (!Object.keys(patch).length) return;
        m.fromName = ident.name;
        m.fromUid = ident.uid;
        if (patch.fromPhoto) m.fromPhoto = ident.photo;
        patchInboxMessageFields(deviceId, m.id, patch).catch(() => {});
    });
}

function inboxAvatarHtml(name, seed, photoUrl) {
    const ink = inboxNameColor(seed || name);
    const ch = Array.from(String(name || '').trim())[0] || '';
    const letter = /^[\p{L}\p{N}]$/u.test(ch) ? ch.toLocaleUpperCase() : '';
    const mark = letter
        ? `<span class="community-avatar-letter" style="color:${ink}">${escapeHTML(letter)}</span>`
        : `<span class="community-avatar-mark" style="background:${ink}" aria-hidden="true"></span>`;
    const disc = `<span class="community-avatar-disc w-8 h-8 rounded-full flex items-center justify-center text-base shrink-0" style="--nt-avatar:${ink}">${mark}</span>`;
    const photo = profilePhotosOn() && /^https:\/\//i.test(String(photoUrl || '')) ? String(photoUrl) : '';
    if (!photo) return disc;
    return `<span class="relative inline-flex w-8 h-8 shrink-0"><img src="${escapeHTML(photo)}" alt="" class="w-8 h-8 rounded-full object-cover bg-gray-200 dark:bg-gray-700" loading="lazy" onerror="this.classList.add('hidden');var f=this.parentElement&amp;&amp;this.parentElement.querySelector('.avatar-fallback');if(f)f.classList.remove('hidden');"/><span class="avatar-fallback hidden absolute inset-0">${disc}</span></span>`;
}

function inboxPlainText(entry) {
    return String(entry?.message || entry?.text || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 4000);
}

let inboxSelectedId = '';
let inboxReactionGuardUntil = 0;

function clearInboxSelection() {
    inboxSelectedId = '';
    document.querySelectorAll('#messages-thread-list .community-post-row.is-selected, #messages-thread-list .community-post-row.is-pressing')
        .forEach((el) => el.classList.remove('is-selected', 'is-pressing'));
    document.getElementById('messages-thread-home')?.classList.remove('hidden');
    const bar = document.getElementById('messages-select-bar');
    bar?.classList.add('hidden');
    bar?.classList.remove('flex');
    document.getElementById('inbox-reaction-tray')?.classList.add('hidden');
    syncInboxCopyButton(null);
}

if (typeof window !== 'undefined') {
    window.__ntClearInboxSelection = () => clearInboxSelection();
    window.__ntInboxSelectionOpen = () => {
        const modal = document.getElementById('messages-thread-modal');
        const bar = document.getElementById('messages-select-bar');
        return !!(modal && !modal.classList.contains('hidden') && bar && !bar.classList.contains('hidden'));
    };
}

function selectedInboxEntry(host) {
    const list = host?._ntInboxList || [];
    return list.find((m) => String(m.id) === String(inboxSelectedId)) || null;
}

function syncInboxCopyButton(entry) {
    const btn = document.getElementById('messages-select-copy');
    if (!btn) return;
    const hasText = inboxPlainText(entry).length > 0;
    btn.classList.toggle('hidden', !hasText);
    btn.disabled = !hasText;
    btn.setAttribute('aria-disabled', hasText ? 'false' : 'true');
}

async function copyInboxSelection(host) {
    const text = inboxPlainText(selectedInboxEntry(host));
    if (!text) return false;
    const write = async () => {
        if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
        await Promise.race([
            navigator.clipboard.writeText(text),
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
            area.value = text;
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
        } catch { /* the highlight stays so they can try again */ }
        if (typeof showToast === 'function') showToast('Could not copy.', 'error');
        return false;
    }
}

async function shareInboxSelection(host) {
    const text = inboxPlainText(selectedInboxEntry(host));
    if (!text) return;
    if (typeof navigator.share === 'function') {
        try {
            await navigator.share({ title: 'Next Train', text });
            return;
        } catch (err) {
            if (err?.name === 'AbortError') return;
        }
    }
    await copyInboxSelection(host);
}

async function fetchRemoteInbox() {
    const deviceId = getThreadDeviceId();
    if (!deviceId) return [];
    const res = await fetch(`${DYNAMIC_BASE_URL}inbox/${encodeURIComponent(deviceId)}.json?t=${Date.now()}`);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data || typeof data !== 'object') return [];
    const list = inboxEntriesFromMap(data).filter((m) => m && (m.message || m.text));
    markInboxDelivered(deviceId, list).catch(() => {});
    return list;
}

function withTimeout(promise, ms, fallback) {
    return new Promise((resolve) => {
        let settled = false;
        const t = setTimeout(() => {
            if (settled) return;
            settled = true;
            resolve(fallback);
        }, ms);
        Promise.resolve(promise).then(
            (v) => {
                if (settled) return;
                settled = true;
                clearTimeout(t);
                resolve(v);
            },
            () => {
                if (settled) return;
                settled = true;
                clearTimeout(t);
                resolve(fallback);
            }
        );
    });
}

async function fetchInboxThread() {
    const localFirst = readLocalInbox();
    try {
        const recovered = await withTimeout(restoreDeviceIdentity(), 2500, '');
        if (recovered && recovered !== $deviceId.get()) $deviceId.set(recovered);
    } catch { /* keep current id */ }
    let remote = [];
    try { remote = await withTimeout(fetchRemoteInbox(), 6000, []); } catch { remote = []; }
    if (!Array.isArray(remote)) remote = [];
    const localId = $deviceId.get() || safeStorage.getItem('next_train_device_id') || '';
    const threadId = getThreadDeviceId();
    if (signedInUid() && localId && threadId && localId !== threadId) {
        try {
            const extra = await withTimeout(fetchInboxMap(localId), 6000, []);
            remote = mergeInboxThread(remote, (extra || []).filter((m) => !m.mergedIntoDevice));
        } catch { /* canonical thread still shows */ }
    }
    const local = readLocalInbox().length ? readLocalInbox() : localFirst;
    return mergeInboxThread(remote, local).filter(inboxMessageInScope);
}

function renderMessagesThread(list) {
    const host = document.getElementById('messages-thread-list');
    if (!host) return;
    hideInboxReactionsModal();
    clearInboxSelection();
    const ident = viewerInboxIdentity();
    rememberAdminIdentity(list, ident);
    const actorForRepair = inboxReactionActorId(getThreadDeviceId());
    const deviceForRepair = getThreadDeviceId();
    (list || []).forEach((m) => {
        const collapsed = collapseViewerGuestReaction(m, actorForRepair, deviceForRepair);
        if (!collapsed || !m?.id || !deviceForRepair) return;
        m.reactions = collapsed.reactions;
        m.reactedBy = collapsed.reactedBy;
        patchInboxMessageFields(deviceForRepair, m.id, collapsed).catch(() => {});
    });
    if (!list.length) {
        host.innerHTML = '<p class="text-xs text-gray-500 dark:text-gray-400 text-center py-8 px-4">No messages yet. Send one below - you and the team will see the full chat here.</p>';
        host._ntInboxList = list;
        return;
    }
    const actor = inboxReactionActorId(getThreadDeviceId());
    let html = '';
    let lastDay = '';
    let prevKey = '';
    list.forEach((m) => {
        const mine = isCommuterInboxMsg(m);
        const dayKey = new Date(m.timestamp || 0).toDateString();
        if (dayKey && dayKey !== lastDay) {
            html += `<div class="flex justify-center w-full my-3"><span class="text-[9px] font-bold text-gray-500 dark:text-gray-400 bg-gray-200/70 dark:bg-gray-800/70 px-3 py-1 rounded-full uppercase tracking-widest shadow-sm border border-gray-200 dark:border-gray-700">${escapeHTML(inboxDayLabel(m.timestamp))}</span></div>`;
            lastDay = dayKey;
            prevKey = '';
        }
        const matched = !mine && ident && inboxMessageMatchesAdmin(m, ident);
        const name = mine ? 'You' : (matched ? ident.name : adminBubbleName(m, m.message || m.text || ''));
        const senderKey = mine ? 'me' : (matched ? ident.uid : (m.fromUid || name));
        const grouped = !!(senderKey && prevKey && senderKey === prevKey);
        prevKey = senderKey;
        const raw = m.message || m.text || '';
        const extraUrls = [];
        if (m.attachmentUrl) extraUrls.push(m.attachmentUrl);
        if (Array.isArray(m.attachmentUrls)) extraUrls.push(...m.attachmentUrls.filter(Boolean));
        const laid = mine
            ? inboxMediaFromHtml(sanitizeHTML(commuterFeedbackText(raw)), extraUrls, m.linkPreview)
            : inboxMediaFromHtml(sanitizeHTML(stripAdminSignoff(raw)), extraUrls, m.linkPreview);
        const bodySource = laid.body || '';
        const body = /<[a-z][\s\S]*>/i.test(bodySource)
            ? embedOwnShareCards(bodySource)
            : renderTextWithShareChips(bodySource);
        const imageCount = laid.imageCount || 0;
        const media = `${laid.media
            ? laid.media.replace(
                /class="[^"]*"(\s+data-alert-media)/,
                `class="community-msg-images${imageCount === 1 ? ' is-single' : imageCount === 2 ? ' is-pair' : imageCount > 2 ? ' is-many' : ''}"$1`,
            )
            : ''}${m.suppressLinkPreview ? '' : storedLinkPreviewMarkup(m.linkPreview)}`;
        const clock = inboxClock(m.timestamp);
        const photo = matched ? (ident.photo || '') : (m.fromPhoto || '');
        const seed = matched ? ident.uid : (m.fromUid || name);
        const avatar = mine
            ? ''
            : grouped
                ? `<div class="community-avatar community-avatar-spacer" aria-hidden="true"></div>`
                : `<div class="community-avatar">${inboxAvatarHtml(name, seed, photo)}</div>`;
        const nameHtml = grouped
            ? ''
            : `<div class="community-bubble-name-row" style="color:${mine ? 'var(--nt-name-own)' : inboxNameColor(seed)}"><span class="community-bubble-name truncate">${escapeHTML(name)}</span></div>`;
        const bubbleCls = mine ? 'community-bubble community-bubble-own' : 'community-bubble community-bubble-other';
        html += `<div class="community-post-row inbox-row ${mine ? 'justify-end' : 'justify-start gap-1'}${grouped ? ' is-grouped' : ''}" data-inbox-msg-id="${escapeHTML(String(m.id || ''))}" data-inbox-device-id="${escapeHTML(getThreadDeviceId())}">
      ${avatar}
      <div class="community-bubble-wrap">
        <div class="${bubbleCls}" data-inbox-react-host="1">
          ${nameHtml}
          <div class="community-bubble-body">
            ${media}
            <div class="community-msg-text">${body}<span class="community-msg-time">${clock}</span></div>
          </div>
        </div>
        ${renderInboxReactionChips(m, actor, mine)}
      </div>
    </div>`;
    });
    host.innerHTML = html;
    host._ntInboxList = list;
    bindInboxThreadReactions(host);
    hydrateAlertPosterImages(host);
    hydrateLinkPreviews(host, REPLY_WORKER_URL);
    host.scrollTop = host.scrollHeight;
}

function ensureInboxReactionTray() {
    let tray = document.getElementById('inbox-reaction-tray');
    if (tray) return tray;
    tray = document.createElement('div');
    tray.id = 'inbox-reaction-tray';
    tray.className = 'fixed z-[160] hidden w-max max-w-[min(92vw,20rem)]';
    tray.innerHTML = `<div class="flex items-center gap-0.5 rounded-full border border-white/10 bg-gray-950/95 px-1.5 py-1 text-white shadow-2xl">${renderInboxReactionPickerHtml().replaceAll('hover:bg-gray-100 dark:hover:bg-gray-700', 'hover:bg-white/10')}</div>`;
    tray.style.userSelect = 'none';
    tray.style.webkitUserSelect = 'none';
    document.body.appendChild(tray);
    tray.addEventListener('contextmenu', (e) => e.preventDefault());
    return tray;
}

let inboxReactFilter = 'all';
const inboxReactorProfiles = new Map();

function hideInboxReactionsModal() {
    const sheet = document.getElementById('inbox-reactions-modal');
    if (!sheet || sheet.classList.contains('hidden')) return;
    sheet.classList.add('hidden');
    if ((location.hash || '') === '#inbox-reactions') {
        try { history.replaceState({ modal: 'messages-thread-modal' }, '', '#messages'); } catch { /* Back already moved */ }
    }
}

function inboxReactorLabel(actor, profile) {
    const mine = inboxReactionActorId(getThreadDeviceId());
    if (actor && actor === mine) {
        const named = String($account.get()?.displayName || '').trim();
        if (named) return named;
        const ident = viewerInboxIdentity();
        if (ident?.name) return ident.name;
        return 'You';
    }
    const stored = String(profile?.name || '').trim();
    if (stored) return stored;
    return 'Passenger';
}

async function loadInboxReactorProfiles(actors) {
    const uids = [...new Set((actors || [])
        .filter((id) => String(id).startsWith('uid_'))
        .map((id) => String(id).slice(4))
        .filter(Boolean))];
    await Promise.all(uids.map(async (uid) => {
        const key = `uid_${uid}`;
        if (inboxReactorProfiles.has(key)) return;
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}public_profile/${encodeURIComponent(uid)}.json`);
            if (!res.ok) return;
            const data = await res.json();
            const name = String(data?.displayName || '').trim();
            const photo = /^https:\/\//i.test(String(data?.photoURL || '')) ? String(data.photoURL).slice(0, 500) : '';
            if (name || photo) inboxReactorProfiles.set(key, { name: name.slice(0, 80), photo });
        } catch { /* Passenger stays */ }
    }));
}

function ensureInboxReactionsModal() {
    let sheet = document.getElementById('inbox-reactions-modal');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'inbox-reactions-modal';
    sheet.className = 'fixed inset-0 z-[160] hidden flex flex-col justify-end bg-black/50 p-0';
    sheet.innerHTML = `
        <div data-sheet-card class="mx-auto mt-auto flex max-h-[78vh] w-full max-w-md flex-col rounded-t-2xl border-t border-gray-200 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-gray-700 dark:bg-gray-800">
            <div data-sheet-grab class="flex justify-center pt-2" aria-hidden="true"><span class="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span></div>
            <p class="px-4 pb-2 pt-3 text-base font-black text-gray-900 dark:text-white" data-inbox-react-title>Reactions</p>
            <div class="flex gap-2 overflow-x-auto px-4 pb-2" data-inbox-react-totals></div>
            <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-inbox-react-list></div>
        </div>`;
    document.body.appendChild(sheet);
    sheet.addEventListener('click', (e) => {
        if (e.target === sheet) {
            closeSmoothModal('inbox-reactions-modal');
            return;
        }
        const choose = e.target.closest?.('[data-inbox-react-choose]');
        if (choose && sheet.contains(choose)) {
            e.preventDefault();
            const messageId = sheet.dataset.messageId || '';
            closeSmoothModal('inbox-reactions-modal');
            const row = document.querySelector(`#messages-thread-list [data-inbox-msg-id="${CSS.escape(messageId)}"]`);
            if (row) selectInboxMessage(row, { x: choose.getBoundingClientRect().left, y: choose.getBoundingClientRect().top });
            return;
        }
        const chip = e.target.closest?.('[data-inbox-react-filter]');
        if (!chip || !sheet.contains(chip)) return;
        e.preventDefault();
        const next = chip.getAttribute('data-inbox-react-filter') || 'all';
        inboxReactFilter = inboxReactFilter === next ? 'all' : next;
        paintInboxReactionsModal(sheet.dataset.messageId || '');
    });
    return sheet;
}

function paintInboxReactionsModal(messageId) {
    const sheet = document.getElementById('inbox-reactions-modal');
    const host = document.getElementById('messages-thread-list');
    if (!sheet || sheet.dataset.messageId !== String(messageId)) return;
    const entry = (host?._ntInboxList || []).find((m) => String(m.id) === String(messageId));
    const people = inboxReactionPeople(entry).map((row) => ({
        ...row,
        profile: inboxReactorProfiles.get(row.actor) || null,
    }));
    const counts = {};
    people.forEach((row) => { counts[row.emoji] = (counts[row.emoji] || 0) + 1; });
    const total = people.length;
    const title = sheet.querySelector('[data-inbox-react-title]');
    if (title) title.textContent = total === 1 ? '1 reaction' : `${total} reactions`;
    const chipClass = (on) => `inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${
        on
            ? 'border-gray-300 bg-gray-200 text-gray-900 dark:border-gray-500 dark:bg-gray-600 dark:text-white'
            : 'border-gray-200 bg-gray-100 text-gray-900 dark:border-gray-600 dark:bg-gray-900/80 dark:text-white'
    }`;
    const totals = sheet.querySelector('[data-inbox-react-totals]');
    if (totals) {
        const faces = Object.keys(INBOX_REACTION_EMOJI)
            .filter((key) => counts[key])
            .sort((a, b) => counts[b] - counts[a]);
        totals.innerHTML = [
            `<button type="button" data-inbox-react-choose="1" class="${chipClass(false)}" aria-label="Choose a reaction"><svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14.2c1.1 1.3 2.4 2 4 2s2.9-.7 4-2"/><circle cx="9" cy="10" r="0.8" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="0.8" fill="currentColor" stroke="none"/></svg></button>`,
            ...faces.map((key) => {
                const on = inboxReactFilter === key;
                return `<button type="button" data-inbox-react-filter="${escapeHTML(key)}" class="${chipClass(on)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${INBOX_REACTION_EMOJI[key]} ${counts[key]}"><span aria-hidden="true">${INBOX_REACTION_EMOJI[key]}</span><span class="tabular-nums">${counts[key]}</span></button>`;
            }),
        ].join('');
    }
    const shown = inboxReactFilter === 'all' ? people : people.filter((row) => row.emoji === inboxReactFilter);
    const list = sheet.querySelector('[data-inbox-react-list]');
    if (!list) return;
    list.innerHTML = shown.map((row) => {
        const name = inboxReactorLabel(row.actor, row.profile);
        const photo = row.actor === inboxReactionActorId(getThreadDeviceId())
            ? (viewerInboxIdentity()?.photo || row.profile?.photo || '')
            : (row.profile?.photo || '');
        return `<div class="flex items-center gap-3 px-2 py-2">
            ${inboxAvatarHtml(name, row.actor, photo)}
            <span class="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 dark:text-white">${escapeHTML(name)}</span>
            <span class="text-xl leading-none" aria-hidden="true">${INBOX_REACTION_EMOJI[row.emoji] || ''}</span>
        </div>`;
    }).join('');
}

function openInboxReactionsModal(row, list) {
    const messageId = row?.getAttribute('data-inbox-msg-id') || '';
    if (!messageId) return;
    const entry = (list || []).find((m) => String(m.id) === String(messageId));
    if (!entry || !inboxReactionPeople(entry).length) return;
    inboxReactFilter = 'all';
    const sheet = ensureInboxReactionsModal();
    sheet.dataset.messageId = String(messageId);
    const wasHidden = sheet.classList.contains('hidden');
    paintInboxReactionsModal(messageId);
    if (wasHidden) openSmoothModal('inbox-reactions-modal');
    triggerHaptic();
    const actors = inboxReactionPeople(entry).map((person) => person.actor);
    loadInboxReactorProfiles(actors).then(() => {
        if (sheet.dataset.messageId === String(messageId) && !sheet.classList.contains('hidden')) {
            paintInboxReactionsModal(messageId);
        }
    }).catch(() => {});
}

function placeInboxReactionTray(point) {
    const tray = ensureInboxReactionTray();
    if (tray.parentElement !== document.body) document.body.appendChild(tray);
    tray.classList.remove('hidden');
    if (!point && tray.style.left) return;
    const width = tray.offsetWidth || 280;
    const height = tray.offsetHeight || 48;
    const at = point || { x: window.innerWidth / 2, y: 180 };
    let left = at.x - (width / 2);
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    const gap = 10;
    const chrome = document.getElementById('messages-thread-header');
    const floor = (chrome?.getBoundingClientRect().bottom || 56) + 4;
    let top = at.y - height - gap;
    if (top < floor) top = at.y + gap;
    const bottomLimit = window.innerHeight - height - 64;
    if (top > bottomLimit) top = Math.max(floor, Math.min(bottomLimit, at.y - height - gap));
    tray.style.left = `${left}px`;
    tray.style.top = `${top}px`;
}

function selectInboxMessage(row, point) {
    const host = document.getElementById('messages-thread-list');
    const id = row?.getAttribute('data-inbox-msg-id') || '';
    if (!id) return;
    inboxSelectedId = id;
    inboxReactionGuardUntil = Date.now() + 700;
    try { window.getSelection()?.removeAllRanges(); } catch { /* the tray must not sit inside a text selection */ }
    host?.querySelectorAll('.community-post-row').forEach((el) => {
        el.classList.toggle('is-selected', el === row);
        el.classList.remove('is-pressing');
    });
    document.getElementById('messages-thread-home')?.classList.add('hidden');
    const bar = document.getElementById('messages-select-bar');
    bar?.classList.remove('hidden');
    bar?.classList.add('flex');
    const entry = selectedInboxEntry(host);
    const mine = inboxReactionActorId(row.getAttribute('data-inbox-device-id') || '');
    const mineKey = entry ? (entry.reactedBy && entry.reactedBy[mine]) : '';
    const tray = ensureInboxReactionTray();
    tray.querySelectorAll('[data-inbox-react-pick]').forEach((btn) => {
        const key = btn.getAttribute('data-inbox-react-pick');
        btn.classList.toggle('bg-white/15', key && key === mineKey);
        btn.classList.toggle('ring-1', key && key === mineKey);
        btn.classList.toggle('ring-white/40', key && key === mineKey);
    });
    placeInboxReactionTray(point);
    syncInboxCopyButton(entry);
    triggerHaptic();
}

function bindInboxThreadReactions(host) {
    if (!host || host.dataset.inboxReactBound === '1') return;
    host.dataset.inboxReactBound = '1';
    let longTimer = null;
    let pressPoint = null;
    let pressRow = null;
    let holdFired = false;
    const clearLong = () => {
        if (longTimer) clearTimeout(longTimer);
        longTimer = null;
        pressRow?.classList.remove('is-pressing');
    };
    const listOf = () => host._ntInboxList || [];
    host.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        const bubble = e.target.closest?.('[data-inbox-react-host]');
        if (!bubble || e.target.closest?.('[data-inbox-react], [data-alert-lightbox], [data-alert-video], [data-alert-pdf], [data-nt-gif-replay], .nt-link-preview')) return;
        const row = bubble.closest('[data-inbox-msg-id]');
        if (!row) return;
        holdFired = false;
        pressRow = row;
        pressPoint = { x: e.clientX, y: e.clientY };
        row.classList.add('is-pressing');
        longTimer = setTimeout(() => {
            holdFired = true;
            selectInboxMessage(row, pressPoint);
        }, 420);
    });
    host.addEventListener('pointerup', clearLong);
    host.addEventListener('pointercancel', clearLong);
    host.addEventListener('pointermove', (e) => {
        if (!longTimer || !pressPoint) return;
        if (Math.abs(e.clientX - pressPoint.x) + Math.abs(e.clientY - pressPoint.y) > 12) clearLong();
    });
    host.addEventListener('contextmenu', (e) => {
        if (e.target.closest?.('[data-inbox-react-host]')) e.preventDefault();
    });
    host.addEventListener('click', (e) => {
        if (holdFired) {
            holdFired = false;
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        const poster = e.target.closest?.('[data-alert-lightbox]');
        if (poster && host.contains(poster)) {
            e.preventDefault();
            const src = poster.getAttribute('data-alert-lightbox');
            if (src && typeof window.openLightbox === 'function') window.openLightbox(src, poster);
            return;
        }
        const pdfBtn = e.target.closest?.('[data-alert-pdf]');
        if (pdfBtn && host.contains(pdfBtn)) {
            e.preventDefault();
            if (typeof window.openAlertPdf === 'function') window.openAlertPdf(pdfBtn.getAttribute('data-alert-pdf'));
            return;
        }
        const chip = e.target.closest?.('[data-inbox-react]');
        if (!chip) return;
        e.preventDefault();
        const row = chip.closest('[data-inbox-msg-id]');
        if (!row) return;
        openInboxReactionsModal(row, listOf());
    });
    const tray = ensureInboxReactionTray();
    tray.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-inbox-react-pick]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const row = host.querySelector(`[data-inbox-msg-id="${CSS.escape(inboxSelectedId)}"]`);
        if (!row) return;
        applyThreadInboxReaction(row, listOf(), btn.getAttribute('data-inbox-react-pick'));
    });
    if (!document.documentElement.dataset.inboxSelectAway) {
        document.documentElement.dataset.inboxSelectAway = '1';
        document.addEventListener('pointerdown', (e) => {
            if (!inboxSelectedId) return;
            if (Date.now() < inboxReactionGuardUntil) return;
            if (e.target.closest?.('#messages-thread-list .is-selected, #inbox-reaction-tray, #messages-select-bar')) return;
            clearInboxSelection();
        });
    }
}

async function applyThreadInboxReaction(row, list, emoji) {
    const messageId = row.getAttribute('data-inbox-msg-id');
    const deviceId = row.getAttribute('data-inbox-device-id') || getThreadDeviceId();
    const entry = (list || []).find((m) => String(m.id) === String(messageId));
    if (!messageId || !deviceId || !entry || !emoji) return;
    const notifyAdmin = isAdminInboxMessage(entry, messageId) && !isAdminAuthed();
    const next = await submitInboxReaction({ deviceId, messageId, entry, emoji, notifyAdmin });
    if (!next) {
        if (typeof showToast === 'function') showToast('Could not save reaction.', 'error');
        return;
    }
    Object.assign(entry, next);
    const chips = row.querySelector('[data-inbox-react-chips]');
    const actor = inboxReactionActorId(deviceId);
    if (chips) chips.outerHTML = renderInboxReactionChips(entry, actor, row.classList.contains('justify-end'));
    if (inboxSelectedId === String(messageId)) selectInboxMessage(row, null);
}

async function postCommuterInboxCopy({ text, feedbackType, feedbackId, attachmentUrl, attachmentUrls }) {
    const deviceId = getThreadDeviceId();
    if (!deviceId || !text) return false;
    if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
        try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
    }
    let authToken = '';
    if (window.firebaseAuth?.currentUser && window.firebaseGetIdToken) {
        try { authToken = await window.firebaseGetIdToken(window.firebaseAuth.currentUser, true); } catch { /* ignore */ }
    }
    const msgId = `cm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
        from: 'commuter',
        deviceId,
        message: String(text).slice(0, 2000),
        timestamp: Date.now(),
        type: feedbackType || 'general',
        read: true,
        appVersion: APP_VERSION,
        routeId: $currentRouteId.get() || 'none',
        diagnostics: feedbackDiagnostics(),
        ...await messagePlaceFields(),
        ...chatScopeFields(),
    };
    if (feedbackId) payload.feedbackId = String(feedbackId);
    if (attachmentUrl) payload.attachmentUrl = attachmentUrl;
    if (Array.isArray(attachmentUrls) && attachmentUrls.length) payload.attachmentUrls = attachmentUrls;
    rememberLocalInbox({ id: msgId, ...payload });
    const authParam = authToken ? `?auth=${encodeURIComponent(authToken)}` : '';
    const res = await fetch(
        `${DYNAMIC_BASE_URL}inbox/${encodeURIComponent(deviceId)}/${msgId}.json${authParam}`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }
    );
    return res.ok;
}

export async function openMessagesThread(replyToAcknowledge = latestPendingAdminReply) {
    if (accountNeedsEmailVerify()) {
        triggerHaptic();
        showToast('Verify your email before opening messages.', 'info', 4000);
        openAccountModal();
        openAccountProfile();
        return;
    }
    import('./account.js').then((m) => m.recordAccountActivity?.('messages_open')).catch(() => {});
    triggerHaptic();
    closeAppHub(true);
    document.getElementById('developer-reply-banner')?.classList.add('hidden');
    const openingDeviceId = getThreadDeviceId();
    if (replyToAcknowledge) {
        rememberAcknowledgedInboxReplies([replyToAcknowledge], openingDeviceId);
        syncInboxBadges(0);
    }
    const host = document.getElementById('messages-thread-list');
    const local = readLocalInbox().filter(inboxMessageInScope);
    if (host) {
        if (local.length) renderMessagesThread(local);
        else host.innerHTML = '<p class="text-xs text-gray-400 text-center py-8">Loading…</p>';
    }
    paintThreadContactRow();
    setThreadContactOpen(false);
    setTimeout(() => {
        try { window.ntFitAppViewport?.(); } catch { /* ignore */ }
        openSmoothModal('messages-thread-modal');
        syncFeedbackModalViewport();
        autosizeMessagesThreadInput();
    }, 50);
    try {
        const list = await fetchInboxThread();
        renderMessagesThread(list);
        const deviceId = getThreadDeviceId();
        if (deviceId) markInboxDelivered(deviceId, list).catch(() => {});
        const unread = list.filter((m) => !isCommuterInboxMsg(m) && !m.read && m.id);
        if (unread.length && deviceId) {
            rememberAcknowledgedInboxReplies(unread, deviceId);
            markInboxRead(deviceId, unread).catch(() => {});
            syncInboxBadges(0);
            import('./account.js').then((m) => m.recordAccountActivity?.('admin_reply_read', { count: unread.length })).catch(() => {});
        }
    } catch {
        renderMessagesThread(readLocalInbox());
    }
}

/** Open Feedback Hub on the message an admin reacted to. */
export async function focusFeedbackReaction(messageId) {
    const id = String(messageId || '').trim();
    if (!id) return;
    try {
        await openMessagesThread();
    } catch { /* the local thread can still scroll */ }
    const host = document.getElementById('messages-thread-list');
    const row = host?.querySelector(`[data-inbox-msg-id="${CSS.escape(id)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.add('is-selected');
    window.setTimeout(() => row.classList.remove('is-selected'), 1800);
}

/**
 * Fill #notice-modal with a notice using the same sanitize/CSS/poll path users see.
 * mode: 'live' | 'preview' | 'archive'
 */
export function renderServiceAlertModal(notice, options = {}) {
    injectRichTextStyles();
    const modal = document.getElementById('notice-modal');
    const content = document.getElementById('notice-content');
    const timestamp = document.getElementById('notice-timestamp');
    if (!modal || !content || !notice) return false;

    const mode = options.mode || 'live';
    const severity = notice.severity || 'info';
    if (mode === 'live') delete modal.dataset.alertPreview;
    else modal.dataset.alertPreview = '1';

    const modalCard = document.getElementById('notice-modal-card') || modal.firstElementChild;
    if (modalCard) {
        modalCard.classList.remove('border-red-500', 'border-yellow-500', 'border-blue-500', 'border-red-200', 'dark:border-red-900/50');
        if (severity === 'critical') modalCard.classList.add('border-red-500');
        else if (severity === 'warning') modalCard.classList.add('border-yellow-500');
        else modalCard.classList.add('border-blue-500');
    }

    const strip = document.getElementById('notice-modal-strip');
    const signoffEl = document.getElementById('notice-modal-signoff');
    const chipEl = document.getElementById('notice-modal-sev-chip');
    const pinEl = document.getElementById('notice-modal-pin');
    const stripCls = severity === 'critical'
        ? 'nt-alert-strip-critical bg-red-600 text-white'
        : severity === 'warning'
            ? 'nt-alert-strip-warning bg-amber-500 text-gray-900'
            : 'nt-alert-strip-info bg-blue-50 text-blue-800';
    if (strip) {
        strip.className = `nt-alert-strip flex items-center justify-between gap-2 px-4 py-2 shrink-0 ${stripCls}`;
    }
    const signoff = String(notice.authorName || notice.signoff || 'Next Train Ops').replace(/^[-—–]\s*/, '').trim() || 'Next Train Ops';
    if (signoffEl) signoffEl.textContent = signoff;
    if (chipEl) {
        chipEl.textContent = severity === 'critical'
            ? '🔴 Critical'
            : severity === 'warning'
                ? '🟡 Warning'
                : 'Info';
    }
    if (pinEl) {
        const pinned = isNoticePinned(notice);
        pinEl.classList.toggle('hidden', !pinned);
        if (pinned) pinEl.innerHTML = ALERT_PIN_SVG;
        else pinEl.innerHTML = '';
    }

    const modalHeader = document.getElementById('notice-modal-title') || modal.querySelector('h3');
    if (modalHeader) {
        modalHeader.textContent = severity === 'critical'
            ? 'Critical advisory'
            : severity === 'warning'
                ? 'Service warning'
                : 'Service info';
        modalHeader.classList.add('sr-only');
    }

    const layout = layoutAlertPost(notice);
    const titleHtml = layout.title
        ? `<h3 class="text-base font-black text-gray-900 dark:text-white leading-snug mb-2">${linkedPlainHtml(layout.title)}</h3>`
        : '';
    let formattedMsg = sanitizeHTML(layout.body);
    if (alertCopyNeedsSeeMore(layout.body)) {
        formattedMsg = buildAlertSeeMoreMarkup(formattedMsg);
    }
    if (options.prefixHtml) formattedMsg = `${options.prefixHtml}${formattedMsg}`;

    if (notice.sourceName) {
        const sName = escapeHTML(notice.sourceName);
        const sUrl = notice.sourceUrl && isSafeHref(notice.sourceUrl) ? escapeHTML(notice.sourceUrl) : null;
        const innerCitation = sUrl
            ? `<a href="${sUrl}" target="_blank" rel="noopener" class="hover:underline text-blue-600 dark:text-blue-400 font-medium flex items-center">${sName} <svg class="w-3 h-3 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg></a>`
            : `<span class="font-medium text-gray-700 dark:text-gray-300">${sName}</span>`;
        formattedMsg += `<div class="nt-alert-source mt-2 w-fit max-w-full"><span class="uppercase tracking-wider">Source</span><span class="flex items-center space-x-1">${innerCitation}</span></div>`;
    }

    const posterUrls = layout.imageUrls;
    let posterHtml = '';
    if (posterUrls.length) {
        const cells = posterUrls.map((path) => {
            const href = resolveAlertImageSrc(path);
            if (!href) return '';
            const src = escapeHTML(href);
            if (shouldHoldPicture(href)) {
                const row = imageMetaForUrl(notice?.imageMeta, path);
                const previewAttr = row.preview ? ` data-nt-preview="${escapeHTML(row.preview)}"` : '';
                const bytesAttr = row.bytes > 0 ? ` data-nt-bytes="${row.bytes}"` : '';
                return `<button type="button" data-alert-lightbox="${src}" data-alert-notice-id="${escapeHTML(String(notice.id || ''))}" data-alert-expires="${escapeHTML(String(notice.expiresAt || ''))}"${previewAttr}${bytesAttr} class="relative block w-full min-h-[8rem] focus:outline-none cursor-zoom-in rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 shadow-sm bg-gray-100 dark:bg-gray-900"><span class="nt-alert-poster-loading absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-900 pointer-events-none" aria-hidden="true"><span class="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600"></span></span><img alt="" referrerpolicy="no-referrer" class="nt-alert-poster-img w-full h-auto max-h-56 min-h-[8rem] object-contain bg-gray-100 dark:bg-gray-900 opacity-0"></button>`;
            }
            rememberPicture(href);
            const onclick = lightboxOnclickJs(href);
            if (!onclick) return '';
            return `<button type="button" onclick='event.stopPropagation(); ${onclick}' class="relative block w-full min-h-[8rem] focus:outline-none cursor-zoom-in rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 shadow-sm bg-gray-100 dark:bg-gray-900"><img src="${src}" alt="" referrerpolicy="no-referrer" class="w-full h-auto max-h-56 min-h-[8rem] object-contain bg-gray-100 dark:bg-gray-900"></button>`;
        }).join('');
        const grid = posterUrls.length > 1 ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1';
        posterHtml = `<div class="${grid} mt-2 mb-1">${cells}</div>`;
    }
    const mediaHtml = `${posterHtml}${renderAlertVideoMarkup(layout.videoUrls, videoPosterMap(notice?.linkPreview, layout.videoUrls))}`;
    if (linkPreviewMarkup(notice).includes('nt-community-share-card')) formattedMsg = stripCommunityShareUrls(formattedMsg);
    else formattedMsg = embedCommunityShareCards(formattedMsg);
    formattedMsg = stripInlineLinkPreviews(formattedMsg);
    content.innerHTML = `${titleHtml}${mediaHtml}${linkPreviewMarkup(notice)}${formattedMsg}`;
    ensureLightboxPlusBadges(content);

    if (notice.ctaUrl && notice.ctaText && !sanitizeAlertVideoUrl(notice.ctaUrl)) {
        content.innerHTML += `
            <a href="${escapeHTML(notice.ctaUrl)}" target="_blank" rel="noopener" class="mt-4 flex items-center justify-center w-full bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-800 text-blue-700 dark:text-blue-300 font-bold py-2.5 px-4 rounded-lg transition-colors text-xs uppercase tracking-wide border border-blue-200 dark:border-blue-800 shadow-sm focus:outline-none">
                ${escapeHTML(notice.ctaText)}
                <svg class="w-4 h-4 ml-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
            </a>`;
    }

    if (notice.poll && notice.poll.active) {
        content.innerHTML += buildPollShellHtml({ ...notice, severity: severity || notice.severity }, { mode });
        const pollEl = content.querySelector('[data-poll-shell]');
        if (pollEl) hydratePollResults(pollEl);
    }

    hydrateAlertPosterImages(content);
    hydrateLinkPreviews(content, REPLY_WORKER_URL);
    if (content.dataset.ntModalPoster !== '1') {
        content.dataset.ntModalPoster = '1';
        content.addEventListener('click', (event) => {
            const lightbox = event.target.closest?.('[data-alert-lightbox]');
            if (!lightbox || lightbox.dataset.ntPosterHeld === '1' || lightbox.dataset.ntPosterChecking === '1') return;
            event.preventDefault();
            const src = lightbox.getAttribute('data-alert-lightbox');
            if (src && typeof window.openLightbox === 'function') window.openLightbox(src, lightbox);
        });
    }

    if (timestamp) {
        if (options.timestampHtml) {
            timestamp.innerHTML = options.timestampHtml;
        } else {
            const posted = notice.repostedAt || notice.postedAt || notice.timestamp;
            if (posted) {
                const label = (notice.isRepost || notice.repostedAt) ? 'Reposted' : 'Posted';
                timestamp.textContent = `${label}: ${formatAppDate(posted, { withTime: true })}`;
            } else if (mode === 'preview') {
                timestamp.textContent = 'Preview - not posted yet';
            } else {
                timestamp.textContent = '';
            }
        }
    }

    const skipHashClose = () => {
        if (typeof closeSmoothModal === 'function') closeSmoothModal('notice-modal', true);
        else modal.classList.add('hidden');
        delete modal.dataset.alertPreview;
    };

    const closeNotice = () => {
        if (mode !== 'live') {
            skipHashClose();
            return;
        }
        if (location.hash === '#notice') history.back();
        else closeSmoothModal('notice-modal');
    };

    const oldCloseBtn = document.getElementById('notice-modal-close-btn')
        || modal.querySelector('button.bg-red-600, button.bg-blue-600, button.bg-yellow-600');
    modal.querySelectorAll('.nt-notice-actions, .nt-notice-admin').forEach((el) => el.remove());

    let baseColorClass = 'bg-blue-600 hover:bg-blue-700';
    if (severity === 'critical') baseColorClass = 'bg-red-600 hover:bg-red-700';
    else if (severity === 'warning') baseColorClass = 'bg-yellow-600 hover:bg-yellow-700';

    const btnContainer = document.createElement('div');
    btnContainer.className = 'nt-notice-actions flex space-x-2 mt-4 pt-4 border-t border-gray-100 dark:border-gray-700 w-full';

    const leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.id = 'notice-close-btn';
    leftBtn.className = 'flex-1 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-white font-bold py-2.5 px-4 rounded-lg shadow-sm transition-colors focus:outline-none';
    if (mode === 'preview') {
        leftBtn.textContent = 'Edit';
        leftBtn.onclick = () => {
            triggerHaptic();
            skipHashClose();
            if (typeof options.onEdit === 'function') options.onEdit();
        };
    } else {
        leftBtn.textContent = 'Close';
        leftBtn.onclick = () => {
            closeNotice();
            if (typeof options.onClose === 'function') options.onClose();
        };
    }
    btnContainer.appendChild(leftBtn);

    const rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    if (mode === 'preview') {
        rightBtn.className = `flex-1 ${baseColorClass} text-white font-bold py-2.5 px-4 rounded-lg shadow-sm transition-colors focus:outline-none`;
        rightBtn.textContent = 'Post';
        rightBtn.onclick = () => {
            triggerHaptic();
            skipHashClose();
            if (typeof options.onPost === 'function') options.onPost();
        };
        btnContainer.appendChild(rightBtn);
    } else if (mode === 'archive') {
        if (typeof options.onRevive === 'function') {
            rightBtn.className = 'flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-lg shadow-sm transition-colors focus:outline-none';
            rightBtn.textContent = 'Revive';
            rightBtn.onclick = () => {
                triggerHaptic();
                skipHashClose();
                options.onRevive();
            };
            btnContainer.appendChild(rightBtn);
        }
    } else {
        rightBtn.className = 'flex-1 bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-bold py-2.5 px-4 rounded-lg border border-blue-500/70 dark:border-blue-400/70 shadow-none transition-colors focus:outline-none flex items-center justify-center';
        const replySvg = '<svg class="w-4 h-4 mr-1.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>';
        rightBtn.innerHTML = `${replySvg} Reply`;
        rightBtn.onclick = () => {
            triggerHaptic();
            const rawHtml = repairMojibake(notice?.message || notice?.text || '');
            let truncatedMsg = htmlToPlainSnippet(rawHtml, 6);
            truncatedMsg = truncatedMsg.replace(/[—–].*/, '').trim();
            openFeedbackReplyFromOverlay('notice-modal', {
                label: 'Replying to Advisory:',
                snippet: truncatedMsg,
                rawMsg: truncatedMsg,
                alertId: notice?.id || '',
                alertKind: 'notice',
                quotedText: noticeQuotePlain(notice),
            });
        };
        btnContainer.appendChild(rightBtn);
    }

    if (oldCloseBtn) {
        oldCloseBtn.style.display = 'none';
        oldCloseBtn.parentNode?.appendChild(btnContainer);
    } else {
        content.parentNode?.appendChild(btnContainer);
    }

    if (mode === 'live' && isAdminAuthed() && notice?.id) {
        const adminWrap = document.createElement('div');
        adminWrap.className = 'nt-notice-admin flex flex-col gap-2 mt-2 w-full';
        const pinAdmin = document.createElement('button');
        pinAdmin.type = 'button';
        pinAdmin.className = 'w-full bg-gray-900 hover:bg-gray-800 text-white font-black py-2.5 px-4 rounded-lg text-[11px] uppercase tracking-wide focus:outline-none';
        pinAdmin.textContent = isNoticePinned(notice) ? 'Unpin from feed' : 'Pin to bottom of feed';
        pinAdmin.onclick = async () => {
            triggerHaptic();
            const ok = await toggleAlertPinned(notice);
            if (!ok) return;
            const next = getCachedLiveNotices().find((n) => String(n.id) === String(notice.id) && String(n._sourceKey || '') === String(notice._sourceKey || ''))
                || { ...notice, pinned: !isNoticePinned(notice), pinnedAt: isNoticePinned(notice) ? null : Date.now() };
            renderServiceAlertModal(next, options);
        };
        adminWrap.appendChild(pinAdmin);
        if (notice.poll?.active) {
            const rawOn = !!(notice.poll.showRawCounts || notice.poll.showParticipantCount);
            const countAdmin = document.createElement('button');
            countAdmin.type = 'button';
            countAdmin.className = 'w-full bg-gray-900 hover:bg-gray-800 text-white font-black py-2.5 px-4 rounded-lg text-[11px] uppercase tracking-wide focus:outline-none';
            countAdmin.textContent = rawOn ? 'Hide raw counts' : 'Show raw counts';
            countAdmin.onclick = async () => {
                triggerHaptic();
                const ok = await toggleAlertPollRawCounts(notice);
                if (!ok) return;
                const next = getCachedLiveNotices().find((n) => String(n.id) === String(notice.id) && String(n._sourceKey || '') === String(notice._sourceKey || ''))
                    || { ...notice, poll: { ...notice.poll, showRawCounts: !rawOn } };
                renderServiceAlertModal(next, options);
            };
            adminWrap.appendChild(countAdmin);
        }
        btnContainer.parentNode?.appendChild(adminWrap);
    }

    const topCloseBtn = document.getElementById('notice-modal-x')
        || modal.querySelector('#notice-modal-strip button')
        || modal.querySelector('button.text-gray-400');
    if (topCloseBtn) {
        topCloseBtn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (mode === 'preview') {
                skipHashClose();
                if (typeof options.onEdit === 'function') options.onEdit();
            } else if (mode === 'archive') {
                skipHashClose();
                if (typeof options.onClose === 'function') options.onClose();
            } else if (location.hash === '#notice') {
                history.back();
            } else {
                closeSmoothModal('notice-modal');
            }
        };
    }

    return true;
}

if (typeof window !== 'undefined') {
    window.renderServiceAlertModal = renderServiceAlertModal;
    window.prepareRichHtml = prepareRichHtml;
    window.injectRichTextStyles = injectRichTextStyles;
}

let alertsCheckGen = 0;
let alertsCheckInFlight = null;
let alertsCheckInFlightKey = '';

function alertsUiOpen() {
    const channel = document.getElementById('alerts-channel');
    return !!(channel && !channel.classList.contains('hidden'));
}

export async function checkServiceAlerts(opts = {}) {
    const force = opts?.force === true;
    const bellBtn = document.getElementById('notice-bell');
    const dot = document.getElementById('notice-dot');
    const modal = document.getElementById('notice-modal');
    if (!bellBtn) return;

    const deviceId = $deviceId.get() || safeStorage.getItem('next_train_device_id');
    const routeId = $currentRouteId.get();
    const region = $userRegion.get() || 'GP';
    const flightKey = `${region}|${routeId || ''}|${deviceId || ''}|${force ? 1 : 0}`;
    if (alertsCheckInFlight && alertsCheckInFlightKey === flightKey) {
        return alertsCheckInFlight;
    }
    const gen = ++alertsCheckGen;
    alertsCheckInFlightKey = flightKey;
    alertsCheckInFlight = (async () => {
    try {
        // Notices first so a route swap does not wait on the inbox round-trip.
        const noticesPromise = fetchUnionNotices(region, routeId, { force }).then((validNotices) => {
            if (gen !== alertsCheckGen) return null;
            if (sharedAlertSheetOpen()) {
                noteSharedBoardNotices(validNotices);
                return validNotices;
            }
            setCachedLiveNotices(validNotices);
            const channel = document.getElementById('alerts-channel');
            if (channel && !channel.classList.contains('hidden')) {
                renderAlertsChannel(validNotices);
            }
            if (!validNotices.length) {
                bellBtn.classList.add('invisible');
                bellBtn.classList.remove('hidden');
                bellBtn.setAttribute('aria-hidden', 'true');
                bellBtn.setAttribute('tabindex', '-1');
                if (dot) dot.classList.add('hidden');
            } else applyBellFromNotices(validNotices);
            return validNotices;
        });

        // 1. Commuter inbox (admin replies)
        let adminReply = null;
        if (deviceId) {
            try {
                let acknowledgementRaw = safeStorage.getItem(INBOX_REPLY_ACKS_KEY);
                if (!acknowledgementRaw && safeStorage.getResilientItem) {
                    acknowledgementRaw = await safeStorage.getResilientItem(INBOX_REPLY_ACKS_KEY);
                }
                const localAcknowledgements = parseInboxReplyAcks(acknowledgementRaw);
                const inboxRes = await fetch(`${DYNAMIC_BASE_URL}inbox/${deviceId}.json?t=${Date.now()}`);
                if (inboxRes.ok) {
                    const ct = inboxRes.headers.get('content-type') || '';
                    if (ct.includes('text/html')) throw new Error('Captive Portal Detected');
                    const inboxData = await inboxRes.json();
                    if (inboxData) {
                        markInboxDelivered(deviceId, inboxEntriesFromMap(inboxData)).catch(() => {});
                        const unreadKeys = Object.keys(inboxData).filter((k) => {
                            const entry = inboxData[k];
                            if (!inboxMessageInScope({ ...entry, id: k })) return false;
                            const locallyAcknowledged = inboxReplyIsAcknowledged(localAcknowledgements, deviceId, entry, k);
                            return inboxReplyStillVisible(entry, Date.now(), locallyAcknowledged);
                        });
                        syncInboxBadges(unreadKeys.length);
                        if (unreadKeys.length > 0) {
                            const latestKey = unreadKeys.sort((a, b) => (inboxData[b].timestamp || 0) - (inboxData[a].timestamp || 0))[0];
                            adminReply = { ...inboxData[latestKey], _key: latestKey };
                        }
                    }
                }
            } catch (e) {
                console.warn('Inbox fetch failed', e);
            }
        }

        const replyBanner = document.getElementById('developer-reply-banner');
        const viewReplyBtn = document.getElementById('view-reply-btn');
        latestPendingAdminReply = adminReply;

        if (adminReply && replyBanner) {
            replyBanner.classList.remove('hidden');

            if (viewReplyBtn) {
                window.__ntOpenAdminReply = () => openMessagesThread(adminReply);
                viewReplyBtn.onclick = () => openMessagesThread(adminReply);
            }

            const devReplyCloseTop = document.querySelector('#developer-reply-modal button.text-gray-400');
            if (devReplyCloseTop) {
                devReplyCloseTop.onclick = (e) => {
                    e.preventDefault();
                    if (location.hash === '#devreply') history.back();
                    else closeSmoothModal('developer-reply-modal');
                };
            }
        } else if (replyBanner) {
            replyBanner.classList.add('hidden');
        }

        const validNotices = await noticesPromise;
        if (gen !== alertsCheckGen) return;
        if (sharedAlertSheetOpen()) return;
        if (!validNotices || validNotices.length === 0) return;

        const autoNotice = pickAutoOpenNotice(validNotices);
        if (autoNotice && !window._alertsChannelOpening) {
            window._alertsChannelOpening = true;
            whenIdleForAutoNotices(() => {
                if (sharedAlertSheetOpen() || !canAutoOpenHomeNotices()) {
                    window._alertsChannelOpening = false;
                    return;
                }
                showToast('Opening a service update', 'info', 1000);
                setTimeout(() => {
                    if (sharedAlertSheetOpen() || !canAutoOpenHomeNotices()) {
                        window._alertsChannelOpening = false;
                        return;
                    }
                    triggerHaptic();
                    trackAlertEvent('auto_open_alert', {
                        severity: autoNotice.severity || 'critical',
                        route_id: routeId || 'all',
                        notice_id: autoNotice.id || '',
                    });
                    openAlertsChannel({
                        notices: validNotices,
                        highlightId: autoNotice.id || null,
                        resetVisible: true,
                        focusTop: true,
                    });
                    window._alertsChannelOpening = false;
                }, 1000);
            });
        }
        const pushNotice = autoNotice || validNotices[0];
        if (pushNotice) {
            import('./push-notify.js').then((m) => {
                m.maybeNotifyOfficialNotice?.(pushNotice, { toast: !autoNotice });
            }).catch(() => {});
        }

        const topCloseBtn = modal?.querySelector('button.text-gray-400');
        if (topCloseBtn && modal?.dataset?.alertPreview !== '1') {
            topCloseBtn.onclick = (e) => {
                e.preventDefault();
                if (location.hash === '#notice') history.back();
                else closeSmoothModal('notice-modal');
            };
        }
    } catch (e) {
        console.warn('Service alerts check failed', e);
    }
    })().finally(() => {
        if (alertsCheckInFlightKey === flightKey) {
            alertsCheckInFlight = null;
            alertsCheckInFlightKey = '';
        }
    });
    return alertsCheckInFlight;
}

export function initHub() {
    if (typeof window === 'undefined') return;

    window.repairMojibake = repairMojibake;
    window.closeAppHub = closeAppHub;
    window.restoreFeedbackReturnOverlay = restoreFeedbackReturnOverlay;
    window.openAppHub = openAppHub;
    window.resetProfile = resetProfile;
    window.performHardCacheClear = performHardCacheClear;
    window.showCacheClearWarning = showCacheClearWarning;
    window.checkServiceAlerts = checkServiceAlerts;
    window.submitPollVote = submitPollVote;
    window.openMessagesThread = openMessagesThread;
    window.renderServiceAlertModal = renderServiceAlertModal;
    window.prepareRichHtml = prepareRichHtml;
    window.injectRichTextStyles = injectRichTextStyles;
    window.openFeedbackReplyFromOverlay = openFeedbackReplyFromOverlay;
    window.submitAdvisoryReplyFromLightbox = submitAdvisoryReplyFromLightbox;
    window.openFeedbackModal = openFeedbackModal;
    window.syncFeedbackModalViewport = syncFeedbackModalViewport;
    bindChatAccountListener();
    injectRichTextStyles();
    initAlertsChannel();
    bindMapOverrideSaveListener();
    bindPasswordReveal({
        inputId: 'account-password',
        buttonId: 'account-toggle-password-btn',
        openIconId: 'account-eye-open-icon',
        closedIconId: 'account-eye-closed-icon',
    });

    if (!window.__ntPollVoteBound) {
        window.__ntPollVoteBound = true;
        document.addEventListener('click', (e) => {
            const seeMore = e.target?.closest?.('[data-alert-see-more]');
            if (seeMore) {
                e.preventDefault();
                e.stopPropagation();
                expandAlertSeeMore(seeMore);
                return;
            }
            const viewBtn = e.target?.closest?.('[data-poll-view-results]');
            if (viewBtn) {
                e.preventDefault();
                const wrap = viewBtn.closest('[data-poll-shell], [id^="poll-container-"]');
                let pollMeta = null;
                try { pollMeta = JSON.parse(wrap?.dataset?.pollMeta || 'null'); } catch { pollMeta = null; }
                const pollId = wrap?.getAttribute('data-poll-shell') || '';
                if (pollId && readVotedPollOption(pollId)) return;
                if (pollMeta && !isPollOpen(pollMeta)) {
                    if (wrap && pollId) {
                        renderPollResultsInto(wrap, pollId, pollMeta, '', pollMeta.severity);
                    }
                    return;
                }
                shakePollVoteButtons(wrap);
                showToast('Vote first to see the results.', 'info');
                return;
            }
            const submitBtn = e.target?.closest?.('[data-poll-submit]');
            if (submitBtn) {
                e.preventDefault();
                if (document.getElementById('notice-modal')?.dataset?.alertPreview === '1') {
                    showToast('Preview only - votes are not recorded.', 'info');
                    return;
                }
                const wrap = submitBtn.closest('[data-poll-shell], [id^="poll-container-"]');
                let pollMeta = null;
                try { pollMeta = JSON.parse(wrap?.dataset?.pollMeta || 'null'); } catch { pollMeta = null; }
                if (wrap?.getAttribute('data-poll-open') === '0' || (pollMeta && !isPollOpen(pollMeta))) {
                    showToast('This poll is closed.', 'info');
                    return;
                }
                const selected = [...(wrap?.querySelectorAll('.nt-poll-vote.is-selected') || [])];
                if (!selected.length) {
                    shakePollVoteButtons(wrap);
                    showToast('Pick at least one answer.', 'info');
                    return;
                }
                const keys = selected.map((btn) => btn.getAttribute('data-poll-opt')).filter(Boolean);
                const texts = selected.map((btn) => btn.getAttribute('data-poll-text')).filter(Boolean);
                submitPollVote(
                    selected[0].getAttribute('data-poll-id'),
                    keys[0],
                    texts.join(', '),
                    pollMeta,
                    keys
                );
                return;
            }
            const btn = e.target?.closest?.('.nt-poll-vote');
            if (!btn) return;
            e.preventDefault();
            if (document.getElementById('notice-modal')?.dataset?.alertPreview === '1') {
                showToast('Preview only - votes are not recorded.', 'info');
                return;
            }
            const wrap = btn.closest('[data-poll-shell], [id^="poll-container-"]');
            let pollMeta = null;
            try { pollMeta = JSON.parse(wrap?.dataset?.pollMeta || 'null'); } catch { pollMeta = null; }
            if (wrap?.getAttribute('data-poll-open') === '0' || (pollMeta && !isPollOpen(pollMeta))) {
                showToast('This poll is closed.', 'info');
                return;
            }
            if (pollAllowsMultiple(pollMeta) || wrap?.getAttribute('data-poll-multi') === '1') {
                if (readVotedPollOption(btn.getAttribute('data-poll-id') || '')) {
                    showToast('You have already voted on this poll.', 'warning');
                    return;
                }
                btn.classList.toggle('is-selected');
                syncPollMultiSubmitState(wrap);
                return;
            }
            submitPollVote(
                btn.getAttribute('data-poll-id'),
                btn.getAttribute('data-poll-opt'),
                btn.getAttribute('data-poll-text'),
                pollMeta
            );
        });
    }

    // Close inbox / notice modals when browser back clears their hash
    if (!window._hubAlertPopstateBound) {
        window._hubAlertPopstateBound = true;
        window.addEventListener('popstate', () => {
            const hash = location.hash;
            const replyModal = document.getElementById('developer-reply-modal');
            const noticeModal = document.getElementById('notice-modal');
            if (replyModal && !replyModal.classList.contains('hidden') && hash !== '#devreply') {
                closeSmoothModal('developer-reply-modal');
            }
            // Keep notice open while lightbox (#lightbox) or static map preview is on top
            if (noticeModal && !noticeModal.classList.contains('hidden')
                && hash !== '#notice' && hash !== '#lightbox' && hash !== '#prasa-map') {
                closeSmoothModal('notice-modal');
            }
            const alertsEl = document.getElementById('alerts-channel');
            if (alertsEl && !alertsEl.classList.contains('hidden')
                && hash !== '#alerts' && hash !== '#lightbox' && hash !== '#map' && hash !== '#feedback') {
                closeSmoothModal('alerts-channel');
            }
        });
    }

    syncProfileDisplay();
    syncHapticsToggle();
    syncChangelogBadge();
    maybeForceShowChangelog();
    $userProfile.subscribe(syncProfileDisplay);

    // Colour packs (delegated; also bound via hydratePrefs)
    setColourPack(getColourPack());
    bindColourPackControls();

    // Account / community / delay-reports pull firebase-vendor. Idle-defer so
    // home LCP is not competing with Auth+RTDB. First user intent still boots
    // them immediately (openAppHub, Community tab, live-board hydrate).
    const idleImport = (loader) => {
        const run = () => { try { loader(); } catch { /* ignore */ } };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4500 });
        else setTimeout(run, 2500);
    };

    idleImport(() => {
        import('./account.js')
            .then(({ bindAccountUi, initAccount }) => {
                bindAccountUi();
                initAccount();
            })
            .catch(() => {});
    });

    // Cloaked shadow-ban UX (looks like bad connectivity — never disclose ban)
    const runShadowBanCloak = () =>
        import('./trust.js').then((m) => m.applyShadowBanCloak()).catch(() => {});
    idleImport(runShadowBanCloak);
    // Re-check periodically so bans applied mid-session still take effect
    setInterval(runShadowBanCloak, 90_000);

    // Delay reports (Phase 5)
    idleImport(() => {
        import('./delay-reports.js').then((m) => m.bindDelayReportUi()).catch(() => {});
    });

    // Route community (Phase 6)
    window.ntOpenCommunityProfile = (uid) => {
        import('./community.js').then((m) => m.openCommunityProfileFromAdmin?.(uid)).catch(() => {});
    };
    idleImport(() => {
        import('./community.js').then((m) => m.bindCommunityUi()).catch(() => {});
    });

    // Live ride sharing / last-seen (Wave 3)
    import('./ride-pings.js').then((m) => m.bindRideCheckInUi()).catch(() => {});

    // Notifications pref (Phase 8 stub)
    import('./prefs.js').then(({ getNotifyPref, setNotifyPref, setNotifyCategories, syncNotifyUi }) => {
        syncNotifyUi(getNotifyPref());
        const toggle = document.getElementById('settings-notify-toggle');
        const cb = document.getElementById('settings-notify-checkbox');
        const apply = (on) => { setNotifyPref(on); triggerHaptic(); };
        toggle?.addEventListener('click', (e) => {
            const t = e.target;
            if (t.tagName !== 'INPUT' && t.tagName !== 'LABEL') {
                apply(!(cb?.checked));
            }
        });
        cb?.addEventListener('change', (e) => apply(e.target.checked));
        document.querySelectorAll('[data-notify-category]').forEach((input) => {
            input.addEventListener('change', () => {
                const id = input.getAttribute('data-notify-category');
                if (!id) return;
                setNotifyCategories({ [id]: !!input.checked });
            });
        });
    }).catch(() => {});

    // Profile
    document.getElementById('settings-profile-btn')?.addEventListener('click', resetProfile);

    // Haptics
    const hapticsToggle = document.getElementById('settings-haptics-toggle');
    const hapticsCb = document.getElementById('settings-haptics-checkbox');
    const applyHaptics = (on) => {
        safeStorage.setItem('hapticsEnabled', on ? 'true' : 'false');
        if (hapticsCb) hapticsCb.checked = on;
        if (on) triggerHaptic();
        if (typeof window.pushSignedInPrefs === 'function') {
            window.pushSignedInPrefs({ hapticsEnabled: !!on });
        }
    };
    hapticsToggle?.addEventListener('click', (e) => {
        const t = e.target;
        if (t.tagName !== 'INPUT' && t.tagName !== 'LABEL') {
            applyHaptics(!hapticsAreEnabled());
        }
    });
    hapticsCb?.addEventListener('change', (e) => applyHaptics(e.target.checked));

    // Network map pinch/pan/zoom (SPA map-viewer parity)
    setupMapLogic();

    /** In-app sheet for guide / interactive map — keeps planner state (no full remount). */
    const isMapSheetUrl = (url) => /\/map(?:\.html)?(?:\?|#|$)/i.test(String(url || ''));

    const applySheetChrome = (overlay, mode, title) => {
        const chrome = document.getElementById('nt-inapp-sheet-chrome');
        const titleEl = document.getElementById('nt-inapp-sheet-title');
        const frame = document.getElementById('nt-inapp-sheet-frame');
        const isMap = mode === 'map';
        overlay.dataset.sheetMode = isMap ? 'map' : 'guide';
        if (chrome) {
            chrome.className = isMap
                ? 'absolute top-0 left-0 right-0 z-10 flex items-center justify-between gap-2 px-3 pointer-events-none'
                : 'relative shrink-0 z-10 flex items-center justify-between gap-3 px-3 py-2.5 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm';
        }
        const closeBtn = document.getElementById('nt-inapp-sheet-close');
        if (closeBtn) {
            closeBtn.className = isMap
                ? 'pointer-events-auto inline-flex items-center justify-center gap-1 text-sm font-bold text-gray-800 dark:text-white bg-white/95 dark:bg-gray-800/95 border border-gray-300 dark:border-gray-600 rounded-xl shadow-lg h-9 min-h-[2.25rem] max-h-[2.25rem] py-0 px-3 mt-[max(0.5rem,env(safe-area-inset-top))] box-border hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none'
                : 'inline-flex items-center text-sm font-bold text-blue-600 dark:text-blue-400 px-2 py-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/30 focus:outline-none';
        }
        if (titleEl) {
            if (isMap) {
                titleEl.textContent = '';
                titleEl.classList.add('hidden');
            } else {
                titleEl.textContent = title || '';
                titleEl.classList.remove('hidden');
            }
        }
        // Guide keeps a right spacer for title centering; map leaves the row open for Network Lines.
        const spacer = chrome?.querySelector('[data-nt-sheet-spacer]');
        if (spacer) spacer.classList.toggle('hidden', isMap);
        if (frame) {
            frame.className = isMap
                ? 'absolute inset-0 w-full h-full border-0 bg-gray-100 dark:bg-gray-900'
                : 'relative flex-1 w-full border-0 bg-white dark:bg-gray-900 min-h-0';
            // Paint iframe chrome before navigation — blank iframe defaults to white.
            const isDark = document.documentElement.classList.contains('dark');
            frame.style.backgroundColor = isMap
                ? (isDark ? '#111827' : '#f3f4f6')
                : (isDark ? '#111827' : '#ffffff');
        }
    };

    const showSheetOverlay = (overlay) => {
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
        document.body.classList.add('overflow-hidden');
        window.__ntInAppSheetOpen = true;
        if (overlay.dataset.sheetMode === 'map') {
            import('./ui.js').then((m) => m.setImmersiveChrome?.(true)).catch(() => {});
        }
    };

    const hideSheetOverlay = (overlay) => {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        document.body.classList.remove('overflow-hidden');
        window.__ntInAppSheetOpen = false;
        import('./ui.js').then((m) => m.setImmersiveChrome?.(false)).catch(() => {});
        const frame = document.getElementById('nt-inapp-sheet-frame');
        // Delay blanking so users never see an empty white iframe flash.
        setTimeout(() => {
            if (overlay.classList.contains('hidden') && frame && !overlay.classList.contains('flex')) {
                frame.src = 'about:blank';
            }
        }, 320);
    };

    const postMapAdminAuth = (win) => {
        if (!win) return;
        try {
            win.postMessage({ type: 'nt-map-admin', authed: isAdminAuthed() }, '*');
        } catch { /* ignore */ }
    };
    const hideSheetFallback = () => {
        document.getElementById('nt-inapp-sheet-fallback')?.classList.add('hidden');
    };
    const showSheetFallback = (kind = 'offline') => {
        const box = document.getElementById('nt-inapp-sheet-fallback');
        if (!box) return;
        box.classList.remove('hidden');
        const titleEl = box.querySelector('[data-sheet-fallback-title]');
        const bodyEl = box.querySelector('[data-sheet-fallback-body]');
        const offline = kind === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (titleEl) titleEl.textContent = offline ? 'Map isn’t available offline' : 'Map didn’t load';
        if (bodyEl) {
            bodyEl.textContent = offline
                ? 'This phone does not have a saved copy of this map yet. Open it once while you are online, or stay on the live board until you have a stronger signal.'
                : 'The map could not be opened. Try again when you have a signal.';
        }
    };
    const armSheetMapFallback = (frame, nextUrl) => {
        hideSheetFallback();
        if (!frame) return;
        if (frame._ntSheetWatch) clearTimeout(frame._ntSheetWatch);
        const wait = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 2500 : 8000;
        let loaded = false;
        const onLoad = () => {
            let mapReady = false;
            try {
                const href = frame.contentWindow?.location?.href || '';
                const doc = frame.contentDocument;
                mapReady = !!(href && href !== 'about:blank' && doc && (doc.getElementById('map') || doc.getElementById('map-cold-start')));
            } catch { /* chrome-error:// */ }
            if (!mapReady) {
                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                    showSheetFallback('offline');
                }
                return;
            }
            loaded = true;
            if (frame._ntSheetWatch) clearTimeout(frame._ntSheetWatch);
            hideSheetFallback();
            postMapAdminAuth(frame.contentWindow);
            frame.removeEventListener('load', onLoad);
            frame.removeEventListener('error', onError);
        };
        const onError = () => {
            if (!loaded) showSheetFallback(navigator.onLine === false ? 'offline' : 'generic');
        };
        frame.addEventListener('load', onLoad);
        frame.addEventListener('error', onError);
        frame._ntSheetWatch = setTimeout(() => {
            if (!loaded) showSheetFallback(navigator.onLine === false ? 'offline' : 'generic');
        }, wait);
        const retry = document.getElementById('nt-inapp-sheet-retry');
        if (retry) {
            retry.onclick = () => {
                hideSheetFallback();
                frame.src = nextUrl || frame.src;
                armSheetMapFallback(frame, nextUrl);
            };
        }
    };

    const openInAppSheet = (url, title) => {
        let overlay = document.getElementById('nt-inapp-sheet');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'nt-inapp-sheet';
            overlay.className = 'fixed inset-0 z-[220] hidden flex-col bg-gray-50 dark:bg-gray-900';
            overlay.innerHTML = `
                <div id="nt-inapp-sheet-chrome" class="relative shrink-0 z-10 flex items-center justify-between gap-3 px-3 py-2.5 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 shadow-sm">
                    <button type="button" id="nt-inapp-sheet-close" class="inline-flex items-center text-sm font-bold text-blue-600 dark:text-blue-400 px-2 py-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/30 focus:outline-none">
                        <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
                        Back
                    </button>
                    <span id="nt-inapp-sheet-title" class="text-sm font-black text-gray-900 dark:text-white truncate"></span>
                    <span data-nt-sheet-spacer class="w-16" aria-hidden="true"></span>
                </div>
                <iframe id="nt-inapp-sheet-frame" title="In-app page" class="relative flex-1 w-full border-0 bg-white dark:bg-gray-900 min-h-0"></iframe>
                <div id="nt-inapp-sheet-fallback" class="hidden absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center bg-gray-100 dark:bg-gray-950">
                    <p data-sheet-fallback-title class="text-sm font-black text-gray-900 dark:text-white">Map isn’t available offline</p>
                    <p data-sheet-fallback-body class="text-[12px] text-gray-500 dark:text-gray-400 leading-snug max-w-sm">This phone does not have a saved copy of this map yet. Open it once while you are online, or stay on the live board until you have a stronger signal.</p>
                    <button type="button" id="nt-inapp-sheet-retry" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-[11px] font-bold focus:outline-none">Try again</button>
                </div>`;
            document.body.appendChild(overlay);
            const closeSheet = () => {
                if (overlay.classList.contains('hidden')) return;
                hideSheetOverlay(overlay);
                if (location.hash === '#sheet') {
                    try { history.back(); } catch { /* ignore */ }
                }
            };
            const navigateSheet = (nextUrl, nextTitle) => {
                const frame = document.getElementById('nt-inapp-sheet-frame');
                const mode = isMapSheetUrl(nextUrl) || (!nextUrl && /network map/i.test(String(nextTitle || '')))
                    ? 'map'
                    : 'guide';
                // Title-only updates (map embed handshake) keep current URL/mode.
                if (!nextUrl && nextTitle) {
                    if (mode === 'guide' || overlay.dataset.sheetMode === 'guide') {
                        const titleEl = document.getElementById('nt-inapp-sheet-title');
                        if (titleEl) titleEl.textContent = nextTitle;
                    }
                    showSheetOverlay(overlay);
                    return;
                }
                applySheetChrome(overlay, mode, nextTitle || title);
                showSheetOverlay(overlay);
                if (frame && nextUrl) {
                    const isDark = document.documentElement.classList.contains('dark');
                    frame.style.backgroundColor = mode === 'map'
                        ? (isDark ? '#111827' : '#f3f4f6')
                        : (isDark ? '#111827' : '#ffffff');
                    requestAnimationFrame(() => {
                        if (document.getElementById('nt-inapp-sheet') === overlay && !overlay.classList.contains('hidden')) {
                            if (mode === 'map') armSheetMapFallback(frame, nextUrl);
                            frame.src = nextUrl;
                        }
                    });
                }
            };
            document.getElementById('nt-inapp-sheet-close')?.addEventListener('click', closeSheet);
            window.addEventListener('popstate', () => {
                if (location.hash !== '#sheet' && !overlay.classList.contains('hidden')) {
                    hideSheetOverlay(overlay);
                }
            });
            window.__ntCloseInAppSheet = closeSheet;
            window.__ntNavigateInAppSheet = navigateSheet;
            window.__ntOpenSeoPage = (nextUrl) => {
                const dest = String(nextUrl || '').trim();
                if (!dest) return;
                try { hideSheetOverlay(overlay); } catch { /* ignore */ }
                try { window.location.assign(dest); } catch { /* ignore */ }
            };
            const sheetFrame = document.getElementById('nt-inapp-sheet-frame');
            sheetFrame?.addEventListener('load', () => {
                if (overlay.classList.contains('hidden')) return;
                let href = '';
                try { href = sheetFrame.contentWindow?.location?.href || ''; } catch { return; }
                if (!href || href.startsWith('about:')) return;
                let path = '';
                try { path = new URL(href).pathname.replace(/\/+$/, '') || '/'; } catch { return; }
                if (/\/guide\.html?$/i.test(path) || /\/map\.html?$/i.test(path)) return;
                window.__ntOpenSeoPage(href);
            });
        }
        const mode = isMapSheetUrl(url) ? 'map' : 'guide';
        applySheetChrome(overlay, mode, title);
        const frame = document.getElementById('nt-inapp-sheet-frame');
        // Show themed chrome first, then navigate — avoids a white flash before map.html paints.
        showSheetOverlay(overlay);
        if (frame) {
            const isDark = document.documentElement.classList.contains('dark');
            frame.style.backgroundColor = mode === 'map'
                ? (isDark ? '#111827' : '#f3f4f6')
                : (isDark ? '#111827' : '#ffffff');
            // Defer src one frame so the overlay/iframe background is composited first.
            requestAnimationFrame(() => {
                if (document.getElementById('nt-inapp-sheet') === overlay && !overlay.classList.contains('hidden')) {
                    if (mode === 'map') armSheetMapFallback(frame, url);
                    frame.src = url;
                }
            });
        }
        // Opening from sidenav uses closeAppHub(true), which leaves #sidenav on the stack.
        // Replace that entry so one Back returns to the real previous screen (not a blank stop).
        try {
            if (location.hash === '#sheet' || location.hash === '#sidenav') {
                history.replaceState({ ntSheet: true }, '', '#sheet');
            } else {
                history.pushState({ ntSheet: true }, '', '#sheet');
            }
        } catch { /* ignore */ }
    };

    // In-app Network Map follows the region the commuter already picked.
    function networkMapSheetUrl() {
        let region = 'GP';
        try {
            const saved = safeStorage.getItem('userRegion');
            if (saved === 'GP' || saved === 'WC' || saved === 'KZN' || saved === 'EC') region = saved;
        } catch { /* keep GP */ }
        return withBase(`/map.html?region=${encodeURIComponent(region)}`);
    }

    // Map-tab embed calls this for the Full screen control — never from map.html boot.
    window.__ntOpenNetworkMapSheet = () => openInAppSheet(networkMapSheetUrl(), 'Network Map');
    window.__ntFullscreenMapTab = () => {
        if (typeof window.fullscreenMapTab === 'function') {
            window.fullscreenMapTab();
            return;
        }
        const host = document.getElementById('view-map');
        const active = document.fullscreenElement || document.webkitFullscreenElement;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (host && active && (active === host || host.contains(active)) && exit) {
            const out = exit.call(document);
            if (out && typeof out.catch === 'function') out.catch(() => {});
            return;
        }
        const req = host?.requestFullscreen || host?.webkitRequestFullscreen;
        if (!req) return;
        try {
            const result = req.call(host);
            if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch { /* ignore */ }
    };

    // Full map (regions + Network Lines). The home Map tab is the stripped
    // "where is my train" view, so this deliberately does NOT switch tabs.
    document.getElementById('sidenav-interactive-map-btn')?.addEventListener('click', () => {
        triggerHaptic();
        closeAppHub(true);
        setTimeout(() => {
            trackAnalyticsEvent('open_interactive_map', { location: 'sidenav' });
            openInAppSheet(networkMapSheetUrl(), 'Network Map');
        }, 120);
    });

    // Updates
    document.getElementById('check-updates-btn')?.addEventListener('click', () => {
        trackAnalyticsEvent('check_updates_click', { location: 'sidenav' });
        showCacheClearWarning();
    });
    const openPhoneReset = () => showPhoneResetWarning();
    document.getElementById('reset-phone-btn')?.addEventListener('click', openPhoneReset);
    document.getElementById('account-reset-phone-btn')?.addEventListener('click', openPhoneReset);

    // About / Help / Changelog
    const championLinkIcon = (kind) => {
        if (kind === 'facebook') {
            return '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/></svg>';
        }
        // WhatsApp number + channel share the same glyph
        return '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>';
    };
    const paintAboutChampions = async () => {
        const host = document.getElementById('about-champions');
        const list = document.getElementById('about-champions-list');
        if (!host || !list) return;
        let rows = [];
        try {
            rows = await fetchCommunityChampions();
        } catch {
            rows = [];
        }
        if (!rows.length) {
            host.classList.add('hidden');
            list.innerHTML = '';
            return;
        }
        list.innerHTML = rows.map((row) => {
            // Contact icons only when admin filled those fields.
            const links = (row.links || []).map((link) => (
                `<a href="${escapeHTML(link.href)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:text-blue-600 dark:hover:text-blue-400 transition-colors" aria-label="${escapeHTML(link.label)}" title="${escapeHTML(link.label)}">${championLinkIcon(link.kind)}</a>`
            )).join('');
            return `<div class="flex items-center justify-between gap-3">
                <div class="min-w-0 text-left">
                    <p class="text-sm font-bold text-gray-900 dark:text-white leading-tight truncate">${escapeHTML(row.name)}</p>
                    <p class="text-[10px] text-gray-500 dark:text-gray-400 tracking-wide mt-0.5">${escapeHTML(row.region)}</p>
                </div>
                ${links ? `<div class="flex items-center gap-1.5 shrink-0">${links}</div>` : ''}
            </div>`;
        }).join('');
        host.classList.remove('hidden');
    };
    document.getElementById('settings-about-btn')?.addEventListener('click', () => {
        triggerHaptic();
        closeAppHub(true);
        const ver = document.getElementById('about-version-label');
        if (ver) {
            const edition = (getLatestChangelog()?.title) || 'Next Train';
            ver.textContent = `Version ${APP_VERSION} (${edition})`;
        }
        paintAboutChampions();
        setTimeout(() => {
            trackAnalyticsEvent('view_about_page', { location: 'sidenav' });
            openSmoothModal('about-modal');
        }, 50);
    });
    document.getElementById('close-about-btn')?.addEventListener('click', () => closeSmoothModal('about-modal'));
    document.getElementById('settings-help-btn')?.addEventListener('click', () => {
        triggerHaptic();
        closeAppHub(true);
        setTimeout(() => {
            trackAnalyticsEvent('view_user_guide', { location: 'sidenav' });
            openInAppSheet(withBase('/guide.html'), 'Commuter Guide');
        }, 120);
    });
    document.getElementById('settings-app-version')?.addEventListener('click', openChangelog);

    // Feedback (live board CTA + Settings Support row)
    bindFeedbackViewportHandling();
    const openFeedback = async (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        triggerHaptic();
        const location = e?.currentTarget?.id === 'feedback-btn-planner'
            ? 'planner'
            : e?.currentTarget?.id === 'settings-feedback-btn'
                ? 'settings'
                : 'board';
        clearFeedbackReplyMode();
        restoreFeedbackReturnOverlay(); // drop any parked alert/inbox overlay from a prior reply
        closeAppHub(true);
        try {
            const thread = await fetchInboxThread();
            if (thread.length) {
                openMessagesThread();
                return;
            }
        } catch { /* fall through to the form */ }
        setTimeout(() => openFeedbackModal({ location, skipClear: true }), 50);
    };
    document.getElementById('feedback-btn')?.addEventListener('click', openFeedback);
    document.getElementById('feedback-btn-planner')?.addEventListener('click', openFeedback);
    // Messages row: always the commuter thread (compose lives inside it).
    document.getElementById('settings-feedback-btn')?.addEventListener('click', () => {
        trackAnalyticsEvent('open_feedback_modal', { location: 'settings' });
        openMessagesThread();
    });
    document.getElementById('messages-thread-close')?.addEventListener('click', () => {
        clearInboxSelection();
        closeSmoothModal('messages-thread-modal');
    });
    document.getElementById('messages-select-back')?.addEventListener('click', (e) => {
        e.preventDefault();
        clearInboxSelection();
    });
    document.getElementById('messages-select-copy')?.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const host = document.getElementById('messages-thread-list');
        if (!inboxPlainText(selectedInboxEntry(host))) return;
        const ok = await copyInboxSelection(host);
        if (ok) clearInboxSelection();
    });
    document.getElementById('messages-select-share')?.addEventListener('click', (e) => {
        e.preventDefault();
        shareInboxSelection(document.getElementById('messages-thread-list'));
    });
    const contactToggle = document.getElementById('messages-thread-contact-toggle');
    const toggleThreadContact = () => {
        setThreadContactOpen(contactToggle?.getAttribute('aria-expanded') !== 'true');
    };
    // touchend, not a later click: iOS drops the keyboard when the tap blurs
    // the message field, and a delayed focus cannot bring it back.
    contactToggle?.addEventListener('touchend', (event) => {
        event.preventDefault();
        toggleThreadContact();
        contactToggle.dataset.ntTouchToggle = '1';
    });
    contactToggle?.addEventListener('click', () => {
        if (contactToggle.dataset.ntTouchToggle === '1') {
            delete contactToggle.dataset.ntTouchToggle;
            return;
        }
        toggleThreadContact();
    });
    document.getElementById('messages-thread-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = document.getElementById('messages-thread-input');
        const sendBtn = document.getElementById('messages-thread-send');
        const threadFile = document.getElementById('messages-thread-file');
        const hasFile = !!(threadFile?.files?.length);
        let text = input?.value?.trim() || '';
        if (!text && hasFile) text = '(attachment)';
        if (text.length < 5 && !hasFile) {
            showToast('Please write a bit more (at least 5 characters).', 'error');
            return;
        }
        const contactField = paintContactField(document.getElementById('messages-thread-contact'), { toast: true, persist: true });
        if (!contactField.ok) {
            setThreadContactOpen(true);
            return;
        }
        const email = signedInContactEmail() || contactField.value || resolveThreadContact();
        const limit = checkFeedbackRate();
        if (!limit.ok) {
            showToast(limit.message, 'error');
            paintFeedbackWait(limit, 'messages-thread-hint');
            return;
        }
        const safety = checkContentSafety(text);
        if (safety.verdict === 'block') {
            showToast(safety.message, 'error');
            const hint = document.getElementById('messages-thread-hint');
            if (hint) hint.textContent = safety.message;
            return;
        }
        if (safety.verdict === 'review') {
            const deviceId = getThreadDeviceId() || 'unknown';
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone;
            await queueAutoModeration({
                source: 'feedback_thread',
                reason: safety.reason,
                body: text,
                routeId: $currentRouteId.get() || null,
                deviceId,
                contact: email || null,
                publish: {
                    kind: 'feedback',
                    payload: {
                        type: 'thread_reply',
                        text,
                        email,
                        status: 'unread',
                        appVersion: APP_VERSION,
                        routeId: $currentRouteId.get() || 'none',
                        region: $userRegion.get() || 'GP',
                        timestamp: Date.now(),
                        userAgent: navigator.userAgent,
                        deviceId,
                        isPWA: isStandalone,
                        attachmentsHeld: hasFile,
                        quotedText: String(document.getElementById('feedback-reply-context')?.dataset.quotedText || '').trim() || null,
                        diagnostics: feedbackDiagnostics(),
                        ...await messagePlaceFields(),
                        ...chatScopeFields(),
                    },
                },
            });
            recordRateHit(FEEDBACK_RATE_KEY, { windowMs: FEEDBACK_WINDOW_MS });
            if (input) input.value = '';
            showToast(safety.message, 'info');
            const hint = document.getElementById('messages-thread-hint');
            if (hint) {
                hint.textContent = hasFile
                    ? `${safety.message} (Attachments were not held — resend them after approval if needed.)`
                    : safety.message;
            }
            return;
        }
        if (sendBtn) sendBtn.disabled = true;
        try {
            if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
                await window.firebaseSignInAnonymously(window.firebaseAuth);
            }
            let authToken = '';
            if (window.firebaseAuth?.currentUser && window.firebaseGetIdToken) {
                authToken = await window.firebaseGetIdToken(window.firebaseAuth.currentUser, true);
            }
            if (!authToken) {
                throw new Error('Could not send just now. Check your connection and try again.');
            }
            let attachmentUrls = [];
            if (hasFile) {
                attachmentUrls = await uploadFeedbackAttachments(threadFile.files);
            }
            const payload = {
                type: 'thread_reply',
                text,
                email,
                attachmentUrl: attachmentUrls[0] || null,
                attachmentUrls: attachmentUrls.length ? attachmentUrls : null,
                status: 'unread',
                appVersion: APP_VERSION,
                routeId: $currentRouteId.get() || 'none',
                region: $userRegion.get() || 'GP',
                timestamp: Date.now(),
                userAgent: navigator.userAgent,
                deviceId: getThreadDeviceId() || 'unknown',
                isPWA: window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone,
                diagnostics: feedbackDiagnostics(),
                ...await messagePlaceFields(),
                ...chatScopeFields(),
            };
            const authParam = authToken ? `?auth=${authToken}` : '';
            const res = await fetch(`${DYNAMIC_BASE_URL}feedback.json${authParam}`, {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error(`Failed (${res.status})`);
            const created = await res.json().catch(() => ({}));
            recordRateHit(FEEDBACK_RATE_KEY, { windowMs: FEEDBACK_WINDOW_MS });
            if (!signedInContactEmail()) persistValidContact(email);
            await postCommuterInboxCopy({
                text,
                feedbackType: 'thread_reply',
                feedbackId: created?.name,
                attachmentUrl: attachmentUrls[0] || null,
                attachmentUrls,
            });
            if (input) input.value = '';
            if (threadFile) threadFile.value = '';
            paintThreadFileChip(threadFile);
            autosizeMessagesThreadInput();
            renderMessagesThread(await fetchInboxThread());
            showToast('Message sent.', 'success');
        } catch (err) {
            showToast(err?.message || 'Could not send message.', 'error');
        } finally {
            if (sendBtn) sendBtn.disabled = false;
        }
    });
    document.getElementById('feedback-text')?.addEventListener('input', () => {
        const hint = document.getElementById('feedback-mod-hint');
        const safety = checkContentSafety(document.getElementById('feedback-text')?.value || '', { live: true });
        if (hint && !feedbackWaitCancel) {
            hint.textContent = safety.verdict === 'block' ? safety.message : '';
        }
    });
    document.getElementById('feedback-email')?.addEventListener('input', () => {
        paintContactField(document.getElementById('feedback-email'), { showError: false });
    });
    document.getElementById('feedback-email')?.addEventListener('blur', () => {
        const el = document.getElementById('feedback-email');
        paintContactField(el, { persist: !!el?.value?.trim(), showError: true });
    });
    document.getElementById('messages-thread-input')?.addEventListener('input', () => {
        autosizeMessagesThreadInput();
        const hint = document.getElementById('messages-thread-hint');
        const safety = checkContentSafety(document.getElementById('messages-thread-input')?.value || '', { live: true });
        if (!hint || feedbackWaitCancel) return;
        if (safety.verdict === 'block') {
            hint.textContent = safety.message;
            return;
        }
        const contactVal = document.getElementById('messages-thread-contact')?.value || '';
        const msg = document.getElementById('messages-thread-input')?.value || '';
        hint.textContent = (!contactVal.trim() && looksLikeContactOnlyMessage(msg))
            ? 'If this is your number or email, put it in the contact field and write your message below.'
            : '';
    });
    document.getElementById('feedback-submit-btn')?.addEventListener('click', submitFeedback);
    // Clear reply mode when modal is cancelled/closed via footer/X
    document.querySelectorAll('#feedback-modal [onclick*="feedback-modal"]').forEach((btn) => {
        btn.addEventListener('click', () => setTimeout(clearFeedbackReplyMode, 0));
    });
    document.getElementById('feedback-privacy-link')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        triggerHaptic();
        window.openLegal?.('privacy');
    });
    document.getElementById('messages-thread-privacy')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        triggerHaptic();
        window.openLegal?.('privacy');
    });
    document.getElementById('about-contact-btn')?.addEventListener('click', () => {
        trackAlertEvent('click_about_inapp_message', { location: 'about_modal' });
        openFeedbackModal({ location: 'about' });
        const fType = document.getElementById('feedback-type');
        if (fType) fType.value = 'about';
    });
    document.getElementById('about-email-btn')?.addEventListener('click', () => {
        trackAlertEvent('click_about_email', { location: 'about_modal' });
    });

    const fileInput = document.getElementById('feedback-file');
    fileInput?.addEventListener('change', () => {
        const preview = document.getElementById('feedback-file-preview');
        const nameEl = document.getElementById('feedback-file-name');
        if (fileInput.files?.length) {
            if (nameEl) nameEl.textContent = fileInput.files.length === 1
                ? fileInput.files[0].name
                : `${fileInput.files.length} files selected`;
            preview?.classList.remove('hidden');
        } else {
            preview?.classList.add('hidden');
        }
    });
    document.getElementById('feedback-file-remove')?.addEventListener('click', () => {
        if (fileInput) fileInput.value = '';
        document.getElementById('feedback-file-preview')?.classList.add('hidden');
    });

    const threadFileInput = document.getElementById('messages-thread-file');
    threadFileInput?.addEventListener('change', () => paintThreadFileChip(threadFileInput));
    document.getElementById('messages-thread-file-remove')?.addEventListener('click', () => {
        if (threadFileInput) threadFileInput.value = '';
        paintThreadFileChip(threadFileInput);
    });
    document.getElementById('messages-thread-contact')?.addEventListener('input', () => {
        paintContactField(document.getElementById('messages-thread-contact'), { showError: false });
        paintThreadContactSummary();
    });
    document.getElementById('messages-thread-contact')?.addEventListener('blur', () => {
        paintContactField(document.getElementById('messages-thread-contact'), { persist: true, showError: true });
        paintThreadContactSummary();
    });

    // Legal in sidenav
    document.querySelectorAll('.hub-legal-link').forEach((btn) => {
        btn.addEventListener('click', () => {
            const type = btn.getAttribute('data-legal') || 'terms';
            closeAppHub(true);
            setTimeout(() => window.openLegal?.(type), 50);
        });
    });

    // Admin password eye is bound after stampAdminChrome (login lives in a <template>).

    // Poll notices soon after boot. Idle poll is slow while Alerts is closed;
    // opening the channel / visibility / route change still refresh immediately.
    const ALERTS_IDLE_POLL_MS = 150 * 1000;
    const ALERTS_OPEN_POLL_MS = 45 * 1000;
    setTimeout(() => checkServiceAlerts({ force: true }), 600);
    setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        checkServiceAlerts({ force: alertsUiOpen() });
    }, ALERTS_IDLE_POLL_MS);
    setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (!alertsUiOpen()) return;
        checkServiceAlerts({ force: true });
    }, ALERTS_OPEN_POLL_MS);
    if (!window.__ntAlertVisibilityBound) {
        window.__ntAlertVisibilityBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') checkServiceAlerts({ force: true });
        });
        const paintAlertsForCurrentRoute = () => {
            const scoped = scopedLiveNotices();
            setCachedLiveNotices(scoped);
            const channel = document.getElementById('alerts-channel');
            if (channel && !channel.classList.contains('hidden')) {
                renderAlertsChannel(scoped, { resetVisible: true });
            }
            applyBellFromNotices(scoped);
            checkServiceAlerts({ force: true });
        };
        $currentRouteId.subscribe(paintAlertsForCurrentRoute);
        $userRegion.subscribe(paintAlertsForCurrentRoute);
    }

    // Prefetch holiday approvals, then show notice only on the home board
    // (stabilized + route selected + Next Train / Trip Planner).
    import('./holiday-approvals.js').then((m) => m.loadHolidayApprovals?.()).catch(() => {});
    setTimeout(() => {
        import('./holiday-notice.js')
            .then((m) => m.maybeShowHolidayNotice?.())
            .catch(() => {});
    }, 3500);
}
