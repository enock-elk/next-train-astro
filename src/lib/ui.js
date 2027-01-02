/**
 * METRORAIL NEXT TRAIN 2.0 - UI CORE UTILITIES
 * -----------------------------------------------------------------------------
 * The "Waiter". This module provides globally accessible, pure UI functions 
 * (Modals, Toasts, Haptics, Scrims) designed for the Astro MPA architecture.
 * It is completely decoupled from business logic and routing engines.
 */

import { safeStorage, escapeHTML } from './utils.js';
import { isAdminAuthed, canAccessPilotSurface, canOpenTrackingMap } from './admin-chrome.js';
import { trackAnalyticsEvent, sendAnalyticsNow } from './analytics.js';
import { DYNAMIC_BASE_URL, APP_VERSION, COMMUNITY_WORKER_FALLBACK_URL, COMMUNITY_WORKER_URL, LEGAL_TEXTS, withBase } from './config.js';
import { $deviceId, $currentRouteId, $userRegion } from '../store.js';
import { markPendingReload, isSettledForAutoNotices, whenSettledForAutoNotices } from './session-stability.js';
import { clearLiveTrainFollow, isLiveTrainFollowActive } from './live-train-follow.js';
import {
    helpUrl,
    mailtoSupportUrl,
    facebookSupportUrl,
    stashLastCrash,
    SUPPORT_EMAIL,
} from './recovery.js';
import { sanitizeAttachmentDisplayUrl } from './attachments.js';
import { alertSharePath } from './share-links.js';
import { alertVideoPosterUrl, preferSavedPosterSrc } from './alerts-feed.js';
import { pinchGestureMove, pinchGestureStart, zoomAboutPoint } from './pinch-math.js';
import { downloadImageFile } from './save-image.js';
import { holdLeaveForWelcome } from './deeplink.js';


/** Vibrations are opt-in. Missing key (new users) means off. */
export function hapticsAreEnabled() {
    try {
        return safeStorage.getItem('hapticsEnabled') === 'true';
    } catch {
        return false;
    }
}

// --- GLOBAL HAPTIC ENGINE ---
export function triggerHaptic() {
    try {
        if (hapticsAreEnabled() && navigator.vibrate) {
            setTimeout(() => { try { navigator.vibrate(50); } catch (e) {} }, 0);
        }
    } catch(e) {}
}

/** Bottom-nav tap only. Shorter than a button haptic. A horizontal swipe does not call this. */
export function triggerNavTick() {
    try {
        if (hapticsAreEnabled() && navigator.vibrate) {
            navigator.vibrate(10);
        }
    } catch (e) {}
}

/** Let the next frame paint before heavy DOM work (INP). */
export function yieldToPaint() {
    const sched = typeof globalThis !== 'undefined' ? globalThis.scheduler : undefined;
    if (sched && typeof sched.yield === 'function') return sched.yield();
    if (typeof requestAnimationFrame === 'function') {
        return new Promise((resolve) => {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => resolve());
            });
        });
    }
    return Promise.resolve();
}

/**
 * Show/hide a password field. Bind after the input exists in the document
 * (admin login lives in a stamped <template>, so boot-time getElementById misses it).
 */
export function bindPasswordReveal({ inputId, buttonId, openIconId, closedIconId }) {
    const input = document.getElementById(inputId);
    const btn = document.getElementById(buttonId);
    if (!input || !btn || btn.dataset.revealBound === '1') return;
    btn.dataset.revealBound = '1';
    const openIcon = openIconId ? document.getElementById(openIconId) : null;
    const closedIcon = closedIconId ? document.getElementById(closedIconId) : null;
    const sync = () => {
        const hidden = input.type === 'password';
        btn.setAttribute('aria-label', hidden ? 'Show password' : 'Hide password');
        btn.setAttribute('aria-pressed', hidden ? 'false' : 'true');
        openIcon?.classList.toggle('hidden', !hidden);
        closedIcon?.classList.toggle('hidden', hidden);
    };
    btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        input.type = input.type === 'password' ? 'text' : 'password';
        sync();
    });
    sync();
}

const FULL_SCREEN_OVERLAY_IDS = ['messages-thread-modal', 'dev-modal', 'account-modal'];

function syncFullOverlayChrome() {
    if (typeof document === 'undefined') return;
    const on = FULL_SCREEN_OVERLAY_IDS.some((id) => {
        const el = document.getElementById(id);
        return !!(el && !el.classList.contains('hidden'));
    });
    document.documentElement.classList.toggle('nt-full-overlay', on);
}

// --- GLOBAL SCROLL-LOCK PROTOCOL ---
export function lockBackgroundScroll() {
    if (typeof document !== 'undefined') document.body.classList.add('modal-active');
    syncFullOverlayChrome();
}

export function unlockBackgroundScroll() {
    if (typeof document !== 'undefined') document.body.classList.remove('modal-active');
    syncFullOverlayChrome();
}


// --- SPATIAL MODAL ENGINE ---
if (typeof window !== 'undefined') {
    window._isModalAnimating = false;
    window.__ntModalPopLockUntil = 0;
}

function armModalPopLock() {
    if (typeof window === 'undefined') return;
    window.__ntModalPopLockUntil = Date.now() + 500;
}

function isModalPopLocked() {
    if (typeof window === 'undefined') return false;
    return Date.now() < (window.__ntModalPopLockUntil || 0);
}

/** One close per tap when the overlay and a button both call closeSmoothModal. */
const modalCloseLatch = new Set();

/** Modal id → history hash (SPA back-button stack). */
const MODAL_HASH = {
    'fare-modal': '#fare',
    'schedule-modal': '#schedule',
    'full-schedule-modal': '#grid',
    'route-modal': '#route',
    'profile-modal': '#profile',
    'feedback-modal': '#feedback',
    'messages-thread-modal': '#messages',
    'about-modal': '#about',
    'help-modal': '#help',
    // legal-modal uses #privacy / #terms (see openLegal); #legal is a legacy alias
    'map-modal': '#prasa-map',
    'notice-modal': '#notice',
    'alerts-channel': '#alerts',
    'developer-reply-modal': '#devreply',
    'delay-report-modal': '#delay-report',
    'reports-feed-modal': '#commuter-reports',
    'disruption-modal': '#disruption',
    'planner-train-sheet-modal': '#train-sheet',
    'planner-fare-breakdown-sheet': '#trip-fare',
    'community-reactions-modal': '#community-reactions',
    'inbox-reactions-modal': '#inbox-reactions',
    'cache-clear-modal': '#cacheclear',
    'phone-reset-modal': '#phone-reset',
    'phone-reset-network-modal': '#phone-reset-network',
    'account-modal': '#account',
    'login-modal': '#login',
    'dev-modal': '#dev',
    'admin-ticket-view-modal': '#roadmap-ticket',
    'changelog-modal': '#changelog',
    'admin-changelog-modal': '#admin-build',
    'sched-qa-delta-modal': '#qa-delta',
    'welcome-modal': '#welcome',
    'trip-map-modal': '#trip-map',
    'community-presence-info-modal': '#community-presence',
    'region-confirm-modal': '#regionconfirm',
    'blackbox-modal': '#blackbox',
    'bb-pin-modal': '#bb-pin',
    'network-struggle-modal': '#network-struggle',
    'redirect-modal': '#redirect',
    'exit-modal': '#exit-confirm',
    'schedule-day-modal': '#schedule-day',
};

function hashForModal(modalId) {
    return MODAL_HASH[modalId] || null;
}

/** Account sheets and inner pages sit above #account. Keep in sync with account.js. */
const ACCOUNT_SHEET_HASHES = new Set(['#account-points', '#account-name', '#account-badge', '#account-contrib', '#account-profile', '#account-notifications', '#account-data', '#account-appearance']);

function isAccountSheetHash(hash) {
    return ACCOUNT_SHEET_HASHES.has(hash || '');
}

function isLegalHash(hash) {
    return hash === '#privacy' || hash === '#terms' || hash === '#legal';
}

function legalHashForType(type) {
    return type === 'terms' ? '#terms' : '#privacy';
}

function anyFixedModalOpen() {
    const alerts = document.getElementById('alerts-channel');
    const alertsOpen = !!(alerts && !alerts.classList.contains('hidden'));
    const lightbox = document.getElementById('alert-image-lightbox');
    const lightboxOpen = !!(lightbox && !lightbox.classList.contains('hidden'));
    return !!document.querySelector('div[id$="-modal"].fixed:not(.hidden)') || alertsOpen || lightboxOpen;
}

/** Instantly hide a fixed overlay (no animation). Used when history.back() must not leave it up. */
function hideCommunityReactionTray() {
    const tray = document.getElementById('community-reaction-sheet');
    if (!tray) return;
    tray.classList.add('hidden');
    tray.style.zIndex = '';
}

function hideFixedModal(modalId) {
    if (modalId === 'community-reactions-modal') hideCommunityReactionTray();
    const modal = document.getElementById(modalId);
    if (!modal) return;
    const inner = modal.firstElementChild;
    if (inner && inner.classList.contains('scale-100')) {
        inner.classList.remove('scale-100');
        inner.classList.add('scale-95');
    }
    modal.classList.add('hidden');
    modal.classList.remove('opacity-0');
    if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
        unlockBackgroundScroll();
    }
}

export function closeSmoothModal(modalId, fromPopState = false) {
    if (typeof window === 'undefined') return;
    if (window._adminDrillBackLock && modalId === 'dev-modal') return;
    if (modalId === 'full-schedule-modal') markFullGridClosedFromUi();

    // No corridor yet: keep Select Route up so Close / Back cannot land on the empty board.
    if (modalId === 'route-modal' && !$currentRouteId.get()) {
        const routeModal = document.getElementById('route-modal');
        if (routeModal && !routeModal.classList.contains('hidden')) {
            try {
                if (location.hash !== '#route') history.pushState({ modal: 'route-modal' }, '', '#route');
            } catch { /* ignore */ }
            return;
        }
    }

    // Backdrop click and the Close control can both fire for one tap.
    if (modalCloseLatch.has(modalId)) return;
    modalCloseLatch.add(modalId);
    setTimeout(() => modalCloseLatch.delete(modalId), 450);

    // Drilled Dev Mode: step back one panel (or to the grid) — never close the whole modal
    if (modalId === 'dev-modal' && window.Admin && window.Admin.isGridMode === false) {
        if (typeof window.Admin.stepDrillBack === 'function') {
            window.Admin.stepDrillBack({ fromPopState });
            return;
        }
        if (typeof window.Admin.exitDrillToGrid === 'function') {
            window.Admin.exitDrillToGrid({ fromPopState });
            return;
        }
    }

    const hash = hashForModal(modalId);
    // Prefer popping history so Back stack stays consistent (popstate closes with fromPopState)
    // Dev Mode: skip history.back() when hash is #dev-* (panel) — that overshot to home
    if (!fromPopState) {
        const isDevHash = modalId === 'dev-modal' && ((location.hash || '') === '#dev' || (location.hash || '').startsWith('#dev-'));
        // Pop #dev so the page underneath, often About, keeps its own Back step.
        if (isDevHash) {
            try { history.back(); } catch { /* ignore */ }
            return;
        }
    }

    // After feedback closes (incl. popstate), restore any parked overlay (e.g. admin inbox reply)
    if (modalId === 'feedback-modal') {
        setTimeout(() => {
            try {
                if (typeof window.restoreFeedbackReturnOverlay === 'function') {
                    window.restoreFeedbackReturnOverlay();
                }
            } catch { /* ignore */ }
        }, fromPopState ? 40 : 320);
    }

    window._isModalAnimating = true;
    setTimeout(() => { window._isModalAnimating = false; }, 350);

    // Failsafe telemetry wipe for admin panel. The loading toast is until-dismiss,
    // so closing Dev Mode has to take it down here. A fetch already in flight
    // must not paint it again.
    if (modalId === 'dev-modal' && window.Admin) {
        if (window.Admin.telemetryInterval) {
            clearInterval(window.Admin.telemetryInterval);
            window.Admin.telemetryInterval = null;
        }
        window.Admin._telemetryGen = (window.Admin._telemetryGen || 0) + 1;
        const telemetryToast = window.Admin._telemetryLoadToast || 'Loading telemetry…';
        if (typeof hideToastIfMessage === 'function') {
            hideToastIfMessage(telemetryToast);
            setTimeout(() => hideToastIfMessage(telemetryToast), 400);
        }
    } else if (window.Admin && window.Admin.telemetryInterval) {
        clearInterval(window.Admin.telemetryInterval);
        window.Admin.telemetryInterval = null;
    }
    
    // Ensure cinematic scrim is released when ANY modal closes
    if (typeof toggleDropdownScrim === 'function') toggleDropdownScrim();
    
    if (modalId === 'community-reactions-modal') hideCommunityReactionTray();
    if (modalId === 'messages-thread-modal') {
        const inboxSheet = document.getElementById('inbox-reactions-modal');
        if (inboxSheet && !inboxSheet.classList.contains('hidden')) {
            inboxSheet.classList.add('hidden');
            if ((location.hash || '') === '#inbox-reactions') {
                try { history.replaceState({ modal: 'messages-thread-modal' }, '', '#messages'); } catch { /* the thread close still pops */ }
            }
        }
    }

    const modal = document.getElementById(modalId);
    if (modal) {
        const inner = modal.firstElementChild;
        if (inner && inner.classList.contains('scale-100')) {
            inner.classList.remove('scale-100');
            inner.classList.add('scale-95');
        }
        modal.classList.add('opacity-0');
        setTimeout(() => {
            if (modal.classList.contains('opacity-0')) {
                modal.classList.add('hidden');
                modal.classList.remove('opacity-0');
            }
            if (!fromPopState) {
                const shouldPop = (modalId === 'legal-modal' && isLegalHash(location.hash))
                    || (hash && location.hash === hash && modalId !== 'dev-modal');
                if (shouldPop) {
                    armModalPopLock();
                    try { history.back(); } catch { /* ignore */ }
                    if (modalId === 'alerts-channel' && typeof window !== 'undefined') {
                        window.__ntAlertsParkHome = false;
                    }
                }
            }
            if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
                unlockBackgroundScroll();
            } else {
                syncFullOverlayChrome();
            }
        }, 300);
    } else if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
        unlockBackgroundScroll();
    } else {
        syncFullOverlayChrome();
    }
}

function cancelPendingGridOpenFromUi() {
    try {
        if (typeof window !== 'undefined' && typeof window.cancelPendingGridOpen === 'function') {
            window.cancelPendingGridOpen();
        }
    } catch { /* ignore */ }
}

function markPassengerSelection() {
    let current = '';
    try { current = safeStorage.getItem('userProfile') || ''; } catch { /* ignore */ }
    if (!current) {
        current = (document.getElementById('account-passenger-type-display')?.textContent || '').trim();
    }
    document.querySelectorAll('#profile-modal [data-passenger]').forEach((btn) => {
        const on = btn.getAttribute('data-passenger') === current;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
}

function markFullGridClosedFromUi() {
    try {
        if (typeof window !== 'undefined' && typeof window.markFullGridClosed === 'function') {
            window.markFullGridClosed();
        }
    } catch { /* ignore */ }
}

export function openSmoothModal(modalId, customOrigin = null, opts = null) {
    if (typeof window === 'undefined') return;
    if (modalId && modalId !== 'full-schedule-modal') cancelPendingGridOpenFromUi();
    window._isModalAnimating = true;
    setTimeout(() => { window._isModalAnimating = false; }, 350);

    if (modalId === 'map-modal' && typeof window.ensureMapImageLoaded === 'function') {
        try { window.ensureMapImageLoaded(); } catch { /* ignore */ }
    }

    const modal = document.getElementById(modalId);
    if (modalId === 'profile-modal') markPassengerSelection();
    const wasHidden = !modal || modal.classList.contains('hidden');
    const skipHash = !!(opts && opts.skipHash);

    if (modal && modal.firstElementChild) {
        const inner = modal.firstElementChild;
        // Clean previous origins
        inner.style.transformOrigin = '';
        inner.classList.remove('origin-top-right', 'origin-bottom-left', 'origin-center', 'origin-bottom');
        
        // Spatial Origin Mapping
        if (customOrigin === 'top-right' || modalId === 'notice-modal') {
            inner.classList.add('origin-top-right');
        } else if (customOrigin === 'dev-banner') {
            const banner = document.getElementById('developer-reply-banner');
            if (banner) {
                const rect = banner.getBoundingClientRect();
                inner.style.transformOrigin = `${rect.left + (rect.width / 2)}px ${rect.top + (rect.height / 2)}px`;
            } else {
                inner.classList.add('origin-top');
            }
        } else {
            inner.classList.add('origin-center'); // Default
        }
        
        modal.classList.remove('hidden');
        if (inner.classList.contains('scale-100') && !inner.classList.contains('scale-95')) {
            inner.classList.remove('scale-100');
            inner.classList.add('scale-95');
        }
        // Force reflow, then spring open (scale-95 → scale-100)
        void modal.offsetWidth;
        modal.classList.remove('opacity-0');
        if (inner.classList.contains('scale-95')) {
            requestAnimationFrame(() => {
                inner.classList.remove('scale-95');
                inner.classList.add('scale-100');
            });
        }
        lockBackgroundScroll();
        syncFullOverlayChrome();
        ensureSheetGrab(modal);
    }

    if (modalId === 'route-modal') {
        try { window.syncRouteModalCloseBtn?.(); } catch { /* ignore */ }
    }

    // Push history so Android/iOS Back closes this overlay instead of leaving the tab.
    // skipHash: admin archive previews stay on #dev-* so close/X never pops drill-back.
    const hash = hashForModal(modalId);
    if (!skipHash && wasHidden && hash && location.hash !== hash) {
        try { history.pushState({ modal: modalId }, '', hash); } catch { /* ignore */ }
    }
}

/**
 * Central Back / popstate handler (Guardian-style): close top overlay, then planner results, then tabs.
 */
export function bindHistoryBackNavigation() {
    if (typeof window === 'undefined' || window.__ntHistoryBackBound) return;
    window.__ntHistoryBackBound = true;

    // PWA standalone: SPA exit-trap so Android Back can prompt before leaving
    try {
        let exitTrapSet = false;
        try { exitTrapSet = sessionStorage.getItem('exitTrapSet') === 'true'; } catch { /* ignore */ }
        if (!exitTrapSet) {
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
            if (isStandalone) {
                history.replaceState({ view: 'exit-trap' }, '', '#exit');
                history.pushState({ view: 'home' }, '', '#home');
            } else if (!location.hash) {
                history.replaceState({ view: 'home' }, '', '#home');
            }
            try { sessionStorage.setItem('exitTrapSet', 'true'); } catch { /* ignore */ }
        }
    } catch { /* ignore */ }

    window.addEventListener('popstate', () => {
        setTimeout(() => {
            if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
                unlockBackgroundScroll();
            }
        }, 350);

        const hashNow = location.hash || '';
        if (hashNow === '#exit') {
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
            if (isStandalone) {
                const activeTab = safeStorage.getItem('activeTab');
                if (activeTab === 'trip-planner' || activeTab === 'community' || activeTab === 'map') {
                    history.pushState({ view: 'home' }, '', '#home');
                    switchTab('next-train');
                    return;
                }
                openSmoothModal('exit-modal');
                history.pushState({ view: 'home' }, '', '#home');
                return;
            }
        }

        if (isModalPopLocked()) {
            return;
        }

        if (window._isLightboxMode) {
            closeLightbox(true);
            return;
        }

        const reactionSheet = document.getElementById('alerts-reaction-breakdown');
        if (reactionSheet && !reactionSheet.classList.contains('hidden') && typeof window.__ntHideAlertReactionBreakdown === 'function') {
            window.__ntHideAlertReactionBreakdown(true);
            return;
        }

        // Alerts channel parks the home board (same as sidenav #sheet). Closing
        // it must not switchTab / remount Next Train.
        const alertsEl = document.getElementById('alerts-channel');
        const alertsOpen = (alertsEl && !alertsEl.classList.contains('hidden')) || window.__ntAlertsOpen || window.__ntAlertsParkHome;
        if (alertsOpen && hashNow !== '#alerts' && hashNow !== '#lightbox' && hashNow !== '#feedback' && hashNow !== '#map') {
            closeSmoothModal('alerts-channel', true);
            window.__ntAlertsOpen = false;
            window.__ntAlertsParkHome = false;
            return;
        }

        const adminLightbox = document.getElementById('admin-lightbox-modal');
        if (adminLightbox && !adminLightbox.classList.contains('hidden')) {
            if (window.Admin?.closeLightbox) window.Admin.closeLightbox(true);
            else adminLightbox.classList.add('hidden');
            return;
        }

        // The brief sits on Dev Mode. Back closes the alert sheet, then the brief.
        if (typeof window.Admin?.onBriefPopState === 'function' && window.Admin.onBriefPopState()) {
            return;
        }

        // Security and the Sentry list sit on Dev Mode. Back closes the sheet
        // that is on screen. It must not step the hub underneath and leave the sheet up.
        if (typeof window.Admin?.onAdminOverlayPopState === 'function' && window.Admin.onAdminOverlayPopState()) {
            return;
        }

        if (window._isSidenavClosing) return;

        // Phone Back must leave Dev Hub. A drilled panel steps back inside the
        // hub. The grid, or a back that has already left the #dev hash, closes it.
        // Options staying open underneath must not swallow that press.
        const devEl = document.getElementById('dev-modal');
        const devOpen = !!(devEl && !devEl.classList.contains('hidden'));
        if (devOpen) {
            const devHash = hashNow === '#dev' || hashNow.startsWith('#dev-');
            const drilledId = window.Admin?.panelIdFromDevHash?.(hashNow) || '';
            // A monitor route sits on the same #dev-moderation-queue-panel hash.
            // Handle that Back before the hash restore, or the thread stays open.
            if (document.getElementById('mq-body')?.classList.contains('mq-showing-thread') && window.Admin) {
                const selected = document.getElementById('mq-body')?.classList.contains('mq-message-selected');
                if (selected && window.Admin._mqClearSelection?.()) {
                    if (drilledId !== 'moderation-queue-panel') {
                        window.Admin._drillStack = ['moderation-queue-panel'];
                        window.Admin.showDrilledPanel?.('moderation-queue-panel', { quiet: true });
                    }
                    window.Admin._mqThreadPushed = false;
                    window.Admin._mqRestoreThreadHistory?.();
                    return;
                }
                window.Admin._mqCloseThread?.({ fromPop: true });
                if (drilledId !== 'moderation-queue-panel') {
                    window.Admin._drillStack = ['moderation-queue-panel'];
                    try {
                        history.pushState(
                            { adminPanel: 'moderation-queue-panel', drillStack: ['moderation-queue-panel'] },
                            '',
                            '#dev-moderation-queue-panel'
                        );
                    } catch { /* the thread is already closed */ }
                    window.Admin.showDrilledPanel?.('moderation-queue-panel', { quiet: true });
                }
                return;
            }
            // A System Controls or Diagnostics section sits on the same panel hash.
            // Close that section before the hash restore, or Back leaves the panel.
            if (window.Admin?.closeOpenAdminPanelDrillFromBack?.({ fromPop: true })) {
                return;
            }
            if (drilledId && typeof window.Admin?.syncDrillFromHash === 'function') {
                window.Admin.syncDrillFromHash({ fromPopState: true });
                return;
            }
            if (devHash && window.Admin && window.Admin.isGridMode === false) {
                window.Admin.exitDrillToGrid?.({ fromPopState: true });
                return;
            }
            closeSmoothModal('dev-modal', true);
            return;
        }

        // Points / name / badge / trip sheets are not *-modal. Close only the top
        // sheet so Back lands on the account screen that opened it.
        if (typeof window.__ntAccountSheetOnPop === 'function' && window.__ntAccountSheetOnPop(hashNow)) {
            return;
        }

        const openModalIds = Array.from(document.querySelectorAll('div[id$="-modal"].fixed:not(.hidden)')).map((modal) => modal.id);
        const topModalId = (() => {
            let highestZ = -1;
            let topId = '';
            document.querySelectorAll('div[id$="-modal"].fixed:not(.hidden)').forEach((modal) => {
                let zIndex = 0;
                const zMatch = modal.className.match(/z-\[?(\d+)\]?/);
                if (zMatch?.[1]) zIndex = parseInt(zMatch[1], 10);
                const inlineZ = parseInt(modal.style?.zIndex, 10);
                if (Number.isFinite(inlineZ)) zIndex = Math.max(zIndex, inlineZ);
                if (!zIndex) {
                    const computedZ = window.getComputedStyle(modal).zIndex;
                    if (computedZ !== 'auto') zIndex = parseInt(computedZ, 10) || 0;
                }
                if (zIndex >= highestZ) {
                    highestZ = zIndex;
                    topId = modal.id;
                }
            });
            return topId;
        })();
        const restoreHash = (hash, state) => {
            if ((location.hash || '') === hash) return;
            try { history.pushState(state, '', hash); } catch { /* the highlight is already cleared */ }
        };
        if (typeof window.__ntInboxSelectionOpen === 'function' && window.__ntInboxSelectionOpen()
            && (!topModalId || topModalId === 'messages-thread-modal')) {
            window.__ntClearInboxSelection?.();
            restoreHash('#messages', { modal: 'messages-thread-modal' });
            return;
        }
        if (typeof window.__ntCommunitySelectionOpen === 'function' && window.__ntCommunitySelectionOpen()
            && openModalIds.length === 0) {
            window.__ntClearCommunitySelection?.();
            restoreHash('#community', { tab: 'community' });
            return;
        }

        // Close the top overlay first (Account over Options, archived alert over Dev Mode).
        // Never close Dev Mode while a panel is drilled in — that was jumping users to home.
        // A pop that lands on this overlay's own hash must leave it up (profile over account).
        const openModals = Array.from(document.querySelectorAll('div[id$="-modal"].fixed:not(.hidden)'));
        if (openModals.length > 0) {
            let highestZ = -1;
            let modalToClose = null;
            openModals.forEach((modal) => {
                let zIndex = 0;
                const zMatch = modal.className.match(/z-\[?(\d+)\]?/);
                if (zMatch?.[1]) zIndex = parseInt(zMatch[1], 10);
                else {
                    const computedZ = window.getComputedStyle(modal).zIndex;
                    if (computedZ !== 'auto') zIndex = parseInt(computedZ, 10) || 0;
                }
                // Inline z-index (admin elevates notice/disruption previews to 260)
                const inlineZ = parseInt(modal.style?.zIndex, 10);
                if (Number.isFinite(inlineZ)) zIndex = Math.max(zIndex, inlineZ);
                if (zIndex >= highestZ) {
                    highestZ = zIndex;
                    modalToClose = modal.id;
                }
            });
            if (modalToClose && modalToClose !== 'dev-modal') {
                const ownerHash = hashForModal(modalToClose);
                if (ownerHash && ownerHash === hashNow) return;
                if (modalToClose === 'account-modal' && isAccountSheetHash(hashNow)) return;
                closeSmoothModal(modalToClose, true);
                return;
            }
        }

        if (document.body.classList.contains('sidenav-open')) {
            if (hashNow === '#sidenav') return;
            if (typeof window.closeAppHub === 'function') window.closeAppHub(true);
            return;
        }

        // A community monitor route sits on the panel. Back closes that route,
        // not the whole Dev Mode grid.
        if (document.getElementById('mq-body')?.classList.contains('mq-showing-thread')) {
            const selected = document.getElementById('mq-body')?.classList.contains('mq-message-selected');
            if (selected && window.Admin?._mqClearSelection?.()) {
                window.Admin._mqThreadPushed = false;
                window.Admin._mqRestoreThreadHistory?.();
                return;
            }
            window.Admin?._mqCloseThread?.({ fromPop: true });
            const stillPanel = window.Admin?.panelIdFromDevHash?.(hashNow) === 'moderation-queue-panel';
            if (!stillPanel && window.Admin) {
                window.Admin._drillStack = ['moderation-queue-panel'];
                try {
                    history.pushState(
                        { adminPanel: 'moderation-queue-panel', drillStack: ['moderation-queue-panel'] },
                        '',
                        '#dev-moderation-queue-panel'
                    );
                } catch { /* the thread is already closed */ }
                window.Admin.showDrilledPanel?.('moderation-queue-panel', { quiet: true });
            }
            return;
        }

        // Drilled admin hash: restore that panel (Roadmap ← Feedback, GSM ← Review)
        const adminPanelId = window.Admin && typeof window.Admin.panelIdFromDevHash === 'function'
            ? window.Admin.panelIdFromDevHash(hashNow)
            : '';
        if (adminPanelId && window.Admin && typeof window.Admin.syncDrillFromHash === 'function') {
            window.Admin.syncDrillFromHash({ fromPopState: true });
            return;
        }

        // Drilled admin panel with no panel hash: step back (previous panel or grid, not home)
        if (window.Admin && window.Admin.isGridMode === false) {
            if (typeof window.Admin.stepDrillBack === 'function') {
                window.Admin.stepDrillBack({ fromPopState: true });
            } else if (typeof window.Admin.exitDrillToGrid === 'function') {
                window.Admin.exitDrillToGrid({ fromPopState: true });
            }
            return;
        }

        // Grid Dev Mode: now safe to close the whole modal
        if (openModals.length > 0) {
            const onlyDev = openModals.length === 1 && openModals[0].id === 'dev-modal';
            const topIsDev = openModals.some((m) => m.id === 'dev-modal')
                && !openModals.some((m) => m.id !== 'dev-modal');
            if (onlyDev || topIsDev) {
                closeSmoothModal('dev-modal', true);
                return;
            }
        }

        const resultsSection = document.getElementById('planner-results-section');
        if (resultsSection && !resultsSection.classList.contains('hidden')) {
            const hashNow = location.hash || '';
            // Closing map/disruption/etc. restores #planner-results via history.back().
            // Modal hashes sit on top of results — never wipe the trip while they are open
            // or when we land back on #planner-results.
            const keepPlannerResults = hashNow === '#planner-results'
                || hashNow === '#map'
                || hashNow === '#prasa-map'
                || hashNow === '#train-sheet'
                || hashNow === '#fare'
                || hashNow === '#trip-map'
                || hashNow === '#sheet'
                || hashNow === '#sidenav'
                || hashNow === '#lightbox'
                || hashNow === '#feedback'
                || hashNow === '#notice'
                || hashNow === '#alerts'
                || hashNow.startsWith('#disruption');
            if (keepPlannerResults) {
                if (hashNow === '#planner-results' && typeof window.restorePlannerResultsView === 'function') {
                    try { window.restorePlannerResultsView(); } catch { /* ignore */ }
                }
                return;
            }
            if (typeof window.hidePlannerResults === 'function') window.hidePlannerResults();
            return;
        }

        const hash = location.hash;
        if (!hash || hash === '#home') {
            const activeTab = safeStorage.getItem('activeTab');
            if (activeTab === 'trip-planner' || activeTab === 'community' || activeTab === 'map') {
                switchTab('next-train');
            }
        } else if (hash === '#planner' || hash === '#planner-results') {
            if (safeStorage.getItem('activeTab') !== 'trip-planner') switchTab('trip-planner');
            if (hash === '#planner-results' && typeof window.restorePlannerResultsView === 'function') {
                try { window.restorePlannerResultsView(); } catch { /* ignore */ }
            }
        } else if (hash === '#community') {
            if (canAccessPilotSurface('community') && safeStorage.getItem('activeTab') !== 'community') switchTab('community');
            else if (!canAccessPilotSurface('community')) switchTab('next-train');
        } else if (hash === '#map') {
            if (canOpenTrackingMap() && safeStorage.getItem('activeTab') !== 'map') switchTab('map');
            else if (!canOpenTrackingMap()) switchTab('next-train');
        }
    });
}


// --- CINEMATIC SCRIM ENGINE ---
let _inlineDropdownDismissBound = false;

export function toggleDropdownScrim(listId = null, chevronId = null) {
    if (typeof window === 'undefined') return;
    const scrim = document.getElementById('global-dropdown-scrim');
    if (!scrim) return;

    const allLists = ['sidenav-region-list', 'route-modal-region-list', 'custom-time-list', 'main-day-list', 'header-day-list', 'grid-day-list'];
    const allChevrons = ['sidenav-region-chevron', 'route-modal-region-chevron', 'custom-time-chevron', 'main-day-chevron', 'header-day-chevron', 'grid-day-chevron'];

    // Maps each dropdown list to the outer wrapper that owns the stacking context.
    // grid-day-list must elevate #grid-controls (not the inner chip) — a child z-index
    // cannot escape a parent stacking context, and the scrim sits at z-90 in the modal.
    const wrapperMap = {
        'sidenav-region-list': 'sidenav-region-wrapper',
        'route-modal-region-list': 'route-modal-region-container',
        'custom-time-list': 'custom-time-dropdown-container',
        'main-day-list': 'planner-day-select-container',
        'header-day-list': 'planner-header-badge',
        'grid-day-list': 'grid-controls'
    };

    const Z_ELEVATED = 'z-[160]';
    const Z_BASELINE = 'z-10';
    const Z_STALE = ['z-[160]', 'z-[60]', 'z-30', 'z-10'];
    const PLANNER_INLINE_LISTS = ['main-day-list', 'header-day-list', 'custom-time-list'];

    if (!_inlineDropdownDismissBound && typeof document !== 'undefined') {
        _inlineDropdownDismissBound = true;
        document.addEventListener('pointerdown', (e) => {
            const openId = PLANNER_INLINE_LISTS.find((id) => {
                const el = document.getElementById(id);
                return el && !el.classList.contains('hidden');
            });
            if (!openId) return;
            const list = document.getElementById(openId);
            const wrap = list?.parentElement;
            if (list?.contains(e.target) || wrap?.contains(e.target)) return;
            toggleDropdownScrim();
        });
    }

    const resetAllWrappers = () => {
        allLists.forEach((id) => {
            const wrapperId = wrapperMap[id];
            const wrapper = wrapperId ? document.getElementById(wrapperId) : null;
            const el = document.getElementById(id);
            const targetEl = wrapper || (el ? el.parentElement : null);
            if (targetEl) {
                Z_STALE.forEach((cls) => targetEl.classList.remove(cls));
                targetEl.classList.add(Z_BASELINE);
            }
        });
    };

    if (listId) {
        const list = document.getElementById(listId);
        const chevron = document.getElementById(chevronId);
        if (!list) return;

        const isOpening = list.classList.contains('hidden');

        // 1. Close all other dropdowns cleanly
        allLists.forEach((id, idx) => {
            const el = document.getElementById(id);
            const chev = document.getElementById(allChevrons[idx]);
            if (el && id !== listId) el.classList.add('hidden');
            if (chev && allChevrons[idx] !== chevronId) chev.classList.remove('rotate-180');
        });

        // 2. Toggle target and Scrim
        if (isOpening) {
            const isInlineDropdown = ['main-day-list', 'header-day-list', 'custom-time-list', 'grid-day-list'].includes(listId);

            const gridModal = list.closest('#full-schedule-modal');
            // For inline Travel Day menus inside the full timetable, the scrim MUST
            // live inside the modal's `.transform` shell (same stacking context as
            // #grid-controls). Appending it to #full-schedule-modal makes the scrim
            // a sibling ABOVE that shell, so elevating controls to z-160 cannot
            // escape and Saturday / Hol stays untappable.
            const gridShell = gridModal
                ? (list.closest('.transform') || gridModal.querySelector(':scope > .transform') || gridModal.firstElementChild)
                : null;
            const container = list.closest('#sidenav')
                || (isInlineDropdown && gridShell)
                || (!isInlineDropdown && gridModal)
                || list.closest('.transform')
                || list.closest('.view-section')
                || list.closest('#main-content')
                || document.body;

            // Let Travel Day / time menus paint below the trigger without being clipped by the shell
            document.querySelectorAll('.view-section.dropdown-escape').forEach((el) => el.classList.remove('dropdown-escape'));
            document.getElementById('main-content')?.classList.remove('dropdown-escape');
            if (isInlineDropdown && container?.classList?.contains('view-section')) {
                container.classList.add('dropdown-escape');
                document.getElementById('main-content')?.classList.add('dropdown-escape');
            }

            if (scrim.parentNode !== container) {
                container.appendChild(scrim);
            }

            scrim.classList.remove('bg-black/20', 'bg-black/40', 'bg-black/60', 'bg-transparent', 'z-[40]', 'z-[90]');

            if (container === document.body) {
                scrim.classList.remove('absolute', 'rounded-xl', 'rounded-2xl', 'rounded-lg', 'z-[40]', 'z-[90]');
                scrim.classList.add('fixed', 'z-[150]', isInlineDropdown ? 'bg-transparent' : 'bg-black/40');
            } else {
                scrim.classList.remove('fixed', 'z-[150]');
                scrim.classList.add('absolute');

                // Inline menus use a transparent dismiss layer BELOW the elevated
                // trigger (z-160). Opaque modal dims can sit higher.
                if (container.id === 'sidenav') scrim.classList.add('z-[40]', 'bg-transparent');
                else if (container.id === 'full-schedule-modal') scrim.classList.add(isInlineDropdown ? 'z-[40]' : 'z-[90]', isInlineDropdown ? 'bg-transparent' : 'bg-black/40');
                else if (container.classList.contains('view-section')) scrim.classList.add('z-[40]', isInlineDropdown ? 'bg-transparent' : 'bg-black/60');
                else if (container.id === 'main-content') scrim.classList.add(isInlineDropdown ? 'z-[40]' : 'z-[90]', isInlineDropdown ? 'bg-transparent' : 'bg-black/60');
                else scrim.classList.add(isInlineDropdown ? 'z-[40]' : 'z-[90]', isInlineDropdown ? 'bg-transparent' : 'bg-black/60');

                if (container.classList.contains('rounded-xl')) scrim.classList.add('rounded-xl');
                else if (container.classList.contains('rounded-2xl')) scrim.classList.add('rounded-2xl');
                else if (container.id === 'main-content') scrim.classList.add('rounded-lg');
            }

            resetAllWrappers();
            const activeWrapperId = wrapperMap[listId];
            const activeWrapper = activeWrapperId ? document.getElementById(activeWrapperId) : null;
            const targetActiveEl = activeWrapper || list.parentElement;
            
            if (targetActiveEl) {
                Z_STALE.forEach((cls) => targetActiveEl.classList.remove(cls));
                targetActiveEl.classList.add(Z_ELEVATED, 'relative');
            }

            list.classList.remove('hidden');
            if (chevron && chevronId !== 'grid-day-chevron') chevron.classList.add('rotate-180');
            if (chevronId === 'grid-day-chevron' && chevron) chevron.classList.remove('rotate-180');

            if (PLANNER_INLINE_LISTS.includes(listId)) scrim.classList.add('pointer-events-none');
            else scrim.classList.remove('pointer-events-none');
            
            scrim.classList.remove('hidden');
            void scrim.offsetWidth; 
            scrim.classList.remove('opacity-0');
        } else {
            list.classList.add('hidden');
            if (chevron) chevron.classList.remove('rotate-180');
            resetAllWrappers();
            document.querySelectorAll('.view-section.dropdown-escape').forEach((el) => el.classList.remove('dropdown-escape'));
            document.getElementById('main-content')?.classList.remove('dropdown-escape');
            scrim.classList.remove('pointer-events-none');
            
            scrim.classList.add('opacity-0');
            setTimeout(() => { if (scrim.classList.contains('opacity-0')) scrim.classList.add('hidden'); }, 300);
        }
    } else {
        // Force Close All
        allLists.forEach((id, idx) => {
            const el = document.getElementById(id);
            const chev = document.getElementById(allChevrons[idx]);
            if (el) el.classList.add('hidden');
            if (chev) chev.classList.remove('rotate-180');
        });
        resetAllWrappers();
        document.querySelectorAll('.view-section.dropdown-escape').forEach((el) => el.classList.remove('dropdown-escape'));
        document.getElementById('main-content')?.classList.remove('dropdown-escape');
        scrim.classList.remove('pointer-events-none');
        
        scrim.classList.add('opacity-0');
        setTimeout(() => { if (scrim.classList.contains('opacity-0')) scrim.classList.add('hidden'); }, 300);
    }
}


// --- GLOBAL TOAST NOTIFICATIONS ---
let toastTimeout = null;
let lastToastAt = 0;
const toastLastByKey = new Map();
const toastShownAt = [];
const TOAST_GLOBAL_GAP_MS = 1200;
const TOAST_WINDOW_MS = 30_000;
const TOAST_MAX_PER_WINDOW = 4;
/** A new tap or send may repeat the same words. One double-tap still paints once. */
const TOAST_ACTION_GAP_MS = 400;
const TOAST_COOLDOWN_MS = {
    info: 8_000,
    success: 8_000,
    warning: 20_000,
    error: 25_000,
};
/** Same hold as "Found: Rissik Station (0.5km)". */
const TOAST_MATCH_MS = 2500;
/** A longer sentence, or a status that has to stay up, may run a little past that. */
const TOAST_LONG_MS = 4000;

function toastHoldMs(message, duration, options = {}) {
    if (options.untilDismiss) return 0;
    if (options.persist) return TOAST_LONG_MS;
    const text = String(message || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
    const extra = Math.max(0, text.length - 64) * 18;
    const fromLength = Math.min(TOAST_LONG_MS, TOAST_MATCH_MS + extra);
    const asked = Number(duration);
    if (!Number.isFinite(asked) || asked <= TOAST_MATCH_MS) return fromLength;
    return Math.min(TOAST_LONG_MS, Math.max(fromLength, asked));
}

function toastMessageKey(message, type) {
    const text = String(message || '').replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim().slice(0, 180);
    return `${type}:${text}`;
}

function toastAllowsShow(message, type, options = {}) {
    const now = Date.now();
    const key = toastMessageKey(message, type);
    const action = options.action === true;
    const cooldown = action
        ? TOAST_ACTION_GAP_MS
        : (Number(options.cooldownMs) > 0
            ? Number(options.cooldownMs)
            : (TOAST_COOLDOWN_MS[type] || TOAST_COOLDOWN_MS.info));
    const lastSame = toastLastByKey.get(key) || 0;
    if (!options.refresh && lastSame && now - lastSame < cooldown) return false;
    if (!action && !options.force && lastToastAt && now - lastToastAt < TOAST_GLOBAL_GAP_MS) return false;
    while (toastShownAt.length && now - toastShownAt[0] > TOAST_WINDOW_MS) toastShownAt.shift();
    if (!action && !options.force && toastShownAt.length >= TOAST_MAX_PER_WINDOW) return false;
    toastLastByKey.set(key, now);
    lastToastAt = now;
    toastShownAt.push(now);
    if (toastLastByKey.size > 80) {
        const oldest = toastLastByKey.keys().next().value;
        toastLastByKey.delete(oldest);
    }
    return true;
}

export function showToast(message, type = 'info', duration = 2500, actionHTML = '', options = {}) { 
    const plainToast = String(message || '').replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
    if (plainToast) {
        try {
            const level = type === 'error' ? 'warn' : 'info';
            window.ntTrace?.(level, `NT Toast: ${type} ${plainToast}`.slice(0, 220));
        } catch { /* the black box is optional */ }
    }
    if (type === 'error' && plainToast) console.error('Toast:', plainToast);
    if (typeof document === 'undefined') return false;
    const toastEl = document.getElementById('toast');
    const errorToast = type === 'error';
    const center = options.center === true;
    const fitLine = options.fitLine === true;
    const persist = !!options.persist;
    const untilDismiss = !!options.untilDismiss;
    const dismissible = errorToast || !!options.dismissible || untilDismiss;
    const holdMs = toastHoldMs(message, duration, { persist, untilDismiss });

    // Debounce spamming. Ignore if the exact same message is already visible.
    // A new tap or send (options.action) may show that line again.
    if (!options.refresh && !options.action && toastEl && toastEl.classList.contains('show') && toastEl.innerText.includes(message.replace(/<[^>]*>?/gm, '').trim())) {
        return true;
    }
    if (!toastAllowsShow(message, type, options)) return false;

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = null;
    const safeDuration = holdMs;

    // Inject Toast CSS dynamically if not present
    if (!document.getElementById('toast-guardian-style')) {
        const style = document.createElement('style');
        style.id = 'toast-guardian-style';
        style.innerHTML = `
            #toast { 
                position: fixed; 
                bottom: 24px; 
                left: 50%; 
                transform: translateX(-50%) translateY(150%); 
                opacity: 0; 
                transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s ease; 
                pointer-events: none; 
                z-index: 9999;
                width: max-content;
                max-width: 90vw;
            }
            #toast.show { 
                transform: translateX(-50%) translateY(0); 
                opacity: 1; 
                pointer-events: auto; 
            }
        `;
        document.head.appendChild(style);
    }

    if (!toastEl) return false;

    let bgClass = "bg-gray-900/90 dark:bg-gray-800/95";
    let textClass = "text-white";
    let borderClass = "border-gray-700 dark:border-gray-600";
    let iconHTML = '';

    if (type === 'success') {
        bgClass = "bg-green-900/95 dark:bg-green-800/95";
        borderClass = "border-green-700 dark:border-green-600";
        iconHTML = `<svg class="w-4 h-4 text-green-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>`;
    } else if (type === 'error') {
        bgClass = "bg-red-900/95 dark:bg-red-800/95";
        borderClass = "border-red-700 dark:border-red-600";
        iconHTML = `<svg class="w-4 h-4 text-red-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
    } else if (type === 'slow') {
        bgClass = "bg-orange-600/95 dark:bg-orange-700/95";
        borderClass = "border-orange-500 dark:border-orange-400";
        iconHTML = `<svg class="w-4 h-4 text-orange-100 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
    } else if (type === 'warning') {
        bgClass = "bg-yellow-900/95 dark:bg-yellow-800/95";
        borderClass = "border-yellow-700 dark:border-yellow-600";
        iconHTML = `<svg class="w-4 h-4 text-yellow-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>`;
    }

    // Prefer one row: grow with the copy, keep icons tight, use almost the full phone width.
    const actionLabel = String(options.actionLabel || '').replace(/[<>&"]/g, '').trim();
    const preferOneLine = fitLine || (!actionHTML && !actionLabel && plainToast.length > 0 && plainToast.length <= 64);
    const widthClass = preferOneLine
        ? 'w-max max-w-[calc(100vw-0.75rem)]'
        : 'w-[min(24rem,calc(100vw-0.75rem))] max-w-[calc(100vw-0.75rem)]';
    toastEl.className = `flex items-center justify-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-2xl shadow-2xl backdrop-blur-md border ${bgClass} ${borderClass} ${textClass} ${widthClass}`;
    // #toast sets width and max-width as an id rule. Inline wins so this line can stay one line.
    if (preferOneLine) {
        toastEl.style.width = 'max-content';
        toastEl.style.maxWidth = 'calc(100vw - 0.75rem)';
        toastEl.style.textAlign = 'center';
    } else {
        toastEl.style.width = '';
        toastEl.style.maxWidth = 'calc(100vw - 0.75rem)';
        toastEl.style.textAlign = '';
    }

    const dismissHTML = dismissible
        ? `<button type="button" class="nt-toast-dismiss shrink-0 -mr-0.5 p-0.5 rounded-full hover:bg-white/10 focus:outline-none" aria-label="Dismiss"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg></button>`
        : '';

    const oneLineCopy = preferOneLine
        ? 'text-[11px] sm:text-xs font-semibold leading-snug tracking-normal text-center whitespace-nowrap'
        : `text-[11px] sm:text-xs font-semibold leading-snug tracking-normal whitespace-normal break-words ${errorToast ? 'text-left max-h-40 overflow-y-auto' : 'text-center line-clamp-2'}`;
    const rowClass = preferOneLine
        ? 'flex items-center justify-center gap-1 min-w-0 max-w-full text-center'
        : 'flex items-center justify-center gap-1 min-w-0 flex-1 text-center';
    // Icon sits flush left; shrink-0 keeps the glyph from eating text width.
    const leadingIcon = iconHTML
        ? iconHTML.replace('flex-shrink-0', 'flex-shrink-0 -ml-0.5')
        : '';

    toastEl.innerHTML = `
        <div class="${rowClass}">
            ${leadingIcon}
            <span class="${oneLineCopy}">${message}</span>
        </div>
        ${actionHTML ? `<div class="pl-1.5 border-l border-white/20 shrink-0">${actionHTML}</div>` : ''}
        ${dismissHTML}
    `;
    // If nowrap overflows the phone, allow a second line instead of clipping.
    if (preferOneLine && !fitLine) {
        requestAnimationFrame(() => {
            const span = toastEl.querySelector('span');
            if (!span || !toastEl.classList.contains('show')) return;
            if (span.scrollWidth <= span.clientWidth + 1) return;
            span.classList.remove('whitespace-nowrap');
            span.classList.add('whitespace-normal', 'break-words', 'line-clamp-2', 'text-left');
            toastEl.classList.remove('w-max');
            toastEl.style.width = '';
        });
    }

    if (actionLabel) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'nt-toast-action shrink-0 ml-1 px-2 py-1 rounded-lg bg-white/15 text-[11px] font-bold focus:outline-none';
        action.textContent = actionLabel;
        const dismissBtn = toastEl.querySelector('.nt-toast-dismiss');
        if (dismissBtn) toastEl.insertBefore(action, dismissBtn);
        else toastEl.appendChild(action);
    }
    toastEl.querySelector('.nt-toast-dismiss')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toastEl.classList.remove('show');
        if (toastTimeout) clearTimeout(toastTimeout);
    });
    const clickable = typeof options.onClick === 'function';
    toastEl.style.cursor = clickable ? 'pointer' : '';
    toastEl.onclick = clickable
        ? (e) => {
            if (e.target.closest?.('.nt-toast-dismiss')) return;
            toastEl.classList.remove('show');
            if (toastTimeout) clearTimeout(toastTimeout);
            options.onClick();
        }
        : null;
    
    // Prevent pull-to-refresh ghost triggers
    toastEl.ontouchmove = (e) => e.stopPropagation();
    
    toastEl.classList.add('show');
    if (safeDuration > 0) {
        toastTimeout = setTimeout(() => { toastEl.classList.remove('show'); }, safeDuration);
    }
    return true;
}

/** Short "Copied" confirmation. Shows again if the same line is already up. */
export function showCopyToast() {
    showToast('Copied', 'success', 2500, '', { force: true, refresh: true });
}

/** Hide the toast only when it is still showing this message, so a later toast stays. */
export function hideToastIfMessage(message) {
    if (typeof document === 'undefined') return;
    const toastEl = document.getElementById('toast');
    if (!toastEl || !toastEl.classList.contains('show')) return;
    const needle = String(message || '').replace(/\s+/g, ' ').trim();
    if (!needle) return;
    const text = String(toastEl.innerText || '').replace(/\s+/g, ' ');
    if (!text.includes(needle)) return;
    toastEl.classList.remove('show');
    if (toastTimeout) clearTimeout(toastTimeout);
    lastToastAt = 0;
}

const CHECK_TOAST_ID = 'nt-check-toast';

function ensureCheckToastEl() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById(CHECK_TOAST_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = CHECK_TOAST_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.className = 'nt-check-toast hidden';
    el.innerHTML = `
        <p class="nt-check-toast-text text-sm font-medium tracking-wide leading-snug pr-2"></p>
        <button type="button" class="nt-check-toast-close shrink-0 p-1 rounded-full hover:bg-white/10 focus:outline-none" aria-label="Dismiss">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>`;
    if (!document.getElementById('nt-check-toast-style')) {
        const style = document.createElement('style');
        style.id = 'nt-check-toast-style';
        style.textContent = `
            .nt-check-toast {
                position: fixed;
                left: 50%;
                bottom: calc(4.75rem + var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px)));
                transform: translateX(-50%);
                z-index: 160;
                width: max-content;
                max-width: min(92vw, 26rem);
                display: flex;
                align-items: flex-start;
                gap: 0.5rem;
                padding: 0.7rem 0.85rem;
                border-radius: 1rem;
                background: rgba(17, 24, 39, 0.94);
                color: #f9fafb;
                border: 1px solid rgba(55, 65, 81, 0.9);
                box-shadow: 0 12px 32px rgba(0,0,0,0.28);
                backdrop-filter: blur(10px);
            }
            .nt-check-toast.hidden { display: none !important; }
            html.dark .nt-check-toast { background: rgba(17, 24, 39, 0.96); }
        `;
        document.head.appendChild(style);
    }
    document.body.appendChild(el);
    el.querySelector('.nt-check-toast-close')?.addEventListener('click', () => hideCheckToast());
    return el;
}

/** Non-intrusive, dismissable status chip above the bottom nav (GPS / I’m on it checks). */
export function showCheckToast(message) {
    if (typeof document === 'undefined') return;
    const el = ensureCheckToastEl();
    if (!el) return;
    const text = el.querySelector('.nt-check-toast-text');
    if (text) text.textContent = String(message || '');
    el.classList.remove('hidden');
}

export function hideCheckToast() {
    document.getElementById(CHECK_TOAST_ID)?.classList.add('hidden');
}


// --- LIGHTBOX ENGINE ---
let lbScale = 1;
let lbX = 0;
let lbY = 0;
let lbDismissY = 0;
let lbPanning = false;
let lbStartX = 0;
let lbStartY = 0;
let lbRawX = 0;
let lbRawY = 0;
let lbPinch = null;
let lbMoved = false;
let lbTracking = false;
let lbLastTap = 0;
let lbTapX = 0;
let lbTapY = 0;
/* iPad fires a click after the touch double tap. That second call toggles the zoom straight back off. */
let lbTouchZoomUntil = 0;
let lbSlides = [];
let lbSlide = 0;
let lbDragX = 0;
let lbAxis = '';
let lbStepping = false;
const LB_ZOOM = 2.5;
const LB_DISMISS_PX = 96;
const LB_STEP_PX = 56;

function lightboxEls() {
    return {
        overlay: document.getElementById('alert-image-lightbox'),
        stage: document.getElementById('alert-image-lightbox-stage'),
        img: document.getElementById('alert-image-lightbox-img'),
    };
}

function resetAlertLightboxTransform() {
    lbScale = 1;
    lbX = 0;
    lbY = 0;
    lbDismissY = 0;
    lbPanning = false;
    lbPinch = null;
    lbMoved = false;
    lbTracking = false;
    lbLastTap = 0;
    lbTouchZoomUntil = 0;
    const { img, overlay } = lightboxEls();
    if (img) {
        img.style.transition = '';
        img.style.transform = 'translate(0px, 0px) scale(1)';
    }
    if (overlay) {
        overlay.style.transition = '';
        overlay.style.backgroundColor = '';
    }
}

function applyAlertLightboxTransform() {
    const { img, overlay, stage } = lightboxEls();
    if (img) img.style.transform = `translate(${lbX}px, ${lbY + lbDismissY}px) scale(${lbScale})`;
    stage?.classList.toggle('is-zoomed', lbScale > 1.01);
    if (!overlay) return;
    if (lbScale <= 1 && lbDismissY > 0) {
        const fade = Math.max(0.25, 1 - (lbDismissY / 320));
        overlay.style.backgroundColor = `rgba(0,0,0,${fade.toFixed(3)})`;
    } else {
        overlay.style.backgroundColor = '';
    }
}

function lightboxState() {
    return { scale: lbScale, x: lbX, y: lbY };
}

/** Clamp to the picture. The stage is much larger than a letterboxed photo on iPad. */
function lightboxFrameSize() {
    const { img, stage } = lightboxEls();
    return {
        w: img?.offsetWidth || stage?.clientWidth || 0,
        h: img?.offsetHeight || stage?.clientHeight || 0,
    };
}

function applyLightboxState(next, animate) {
    lbScale = next.scale;
    lbX = next.x;
    lbY = next.y;
    lbDismissY = 0;
    const { img } = lightboxEls();
    if (img) img.style.transition = animate ? 'transform 160ms ease' : 'none';
    applyAlertLightboxTransform();
    if (animate && img) window.setTimeout(() => { img.style.transition = ''; }, 180);
}

/** Double tap zooms toward the tap. A second double tap returns to fit. */
function zoomLightboxAt(clientX, clientY, nextScale = LB_ZOOM) {
    const { img, stage } = lightboxEls();
    if (!img) return;
    if (lbScale > 1.05 && nextScale === LB_ZOOM) {
        applyLightboxState({ scale: 1, x: 0, y: 0 }, true);
        return;
    }
    const rect = img.getBoundingClientRect();
    const frame = lightboxFrameSize();
    applyLightboxState(zoomAboutPoint(
        lightboxState(),
        clientX,
        clientY,
        rect,
        nextScale,
        frame.w,
        frame.h,
    ), true);
}

function snapLightboxDismiss() {
    const { img, overlay } = lightboxEls();
    if (img) img.style.transition = 'transform 180ms ease';
    if (overlay) overlay.style.transition = 'background-color 180ms ease';
    lbDismissY = 0;
    applyAlertLightboxTransform();
    window.setTimeout(() => {
        if (img) img.style.transition = '';
        if (overlay) overlay.style.transition = '';
    }, 220);
}

function clampAlertLightboxPan() {
    const frame = lightboxFrameSize();
    if (!(frame.w > 0) || !(frame.h > 0)) return;
    const limitX = Math.max(0, (frame.w * lbScale - frame.w) / 2);
    const limitY = Math.max(0, (frame.h * lbScale - frame.h) / 2);
    if (lbX > limitX) lbX = limitX;
    if (lbX < -limitX) lbX = -limitX;
    if (lbY > limitY) lbY = limitY;
    if (lbY < -limitY) lbY = -limitY;
}

function lightboxPosterHost(src, host) {
    if (host?.nodeType === 1) {
        const wrap = host.matches?.('[data-alert-lightbox]') ? host : host.closest?.('[data-alert-lightbox]');
        if (wrap) return wrap;
    }
    try {
        const posters = document.querySelectorAll('[data-alert-lightbox]');
        let fallback = null;
        for (const el of posters) {
            if (el.getAttribute('data-alert-lightbox') !== src) continue;
            if (el.getAttribute('data-alert-ready') === '1') return el;
            fallback = fallback || el;
        }
        return fallback;
    } catch { /* ignore */ }
    return null;
}

function ensureLightboxStatus() {
    let el = document.getElementById('alert-image-lightbox-status');
    if (el) return el;
    const stage = document.getElementById('alert-image-lightbox-stage');
    if (!stage) return null;
    el = document.createElement('div');
    el.id = 'alert-image-lightbox-status';
    el.className = 'absolute inset-0 z-[5] hidden flex-col items-center justify-center gap-3 px-6 text-center text-white pointer-events-none';
    el.innerHTML = `<svg class="h-8 w-8 animate-spin text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg><p data-lb-status-text class="text-sm font-semibold">Loading picture</p>`;
    stage.appendChild(el);
    return el;
}

function showLightboxStatus(message, spinning) {
    const el = ensureLightboxStatus();
    if (!el) return;
    const text = el.querySelector('[data-lb-status-text]');
    if (text) text.textContent = message;
    el.querySelector('svg')?.classList.toggle('hidden', !spinning);
    el.classList.remove('hidden');
    el.classList.add('flex');
}

function hideLightboxStatus() {
    const el = document.getElementById('alert-image-lightbox-status');
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
}

/** Paint the full-screen picture and say so while it is still arriving. */
function paintLightboxImage(displaySrc) {
    const { img } = lightboxEls();
    if (!img || !displaySrc) return;
    const finish = () => {
        if (img.naturalWidth > 0) {
            hideLightboxStatus();
            return;
        }
        const decoded = typeof img.decode === 'function' ? img.decode() : Promise.resolve();
        Promise.resolve(decoded).then(() => {
            if (img.naturalWidth > 0) hideLightboxStatus();
            else showLightboxStatus('Could not load this picture', false);
        }, () => showLightboxStatus('Could not load this picture', false));
    };
    img.onload = finish;
    img.onerror = () => showLightboxStatus('Could not load this picture', false);
    showLightboxStatus('Loading picture', true);
    if (img.getAttribute('src') !== displaySrc) img.src = displaySrc;
    else if (img.complete) finish();
}

/** Reuse the saved poster so full view does not fetch the picture again. */
function resolveLightboxDisplaySrc(src, host) {
    try {
        const wrap = lightboxPosterHost(src, host);
        const poster = wrap?.querySelector?.('img') || null;
        const objectUrl = wrap?.getAttribute('data-alert-object-url') || '';
        const live = poster && poster.naturalWidth > 0
            ? (poster.currentSrc || poster.getAttribute('src') || poster.src || '')
            : '';
        const saved = preferSavedPosterSrc(objectUrl, live, '');
        if (saved) return saved;
        const imgs = document.querySelectorAll('img');
        for (const node of imgs) {
            if (node.id === 'alert-image-lightbox-img') continue;
            const live = node.currentSrc || node.src || '';
            if ((live === src || node.getAttribute('src') === src) && node.naturalWidth > 0) {
                return live || src;
            }
        }
    } catch { /* ignore */ }
    return src;
}

function videoPreviewHost(host) {
    if (!host || host.nodeType !== 1) return null;
    if (host.matches?.('[data-alert-video]')) return host;
    return host.closest?.('[data-alert-video]') || null;
}

/** The still on a video cell. Full view shows this picture and does not play the video. */
function videoPreviewStill(host) {
    const el = videoPreviewHost(host);
    if (!el) return '';
    const poster = el.querySelector('[data-alert-video-poster]');
    const page = el.querySelector('[data-alert-video-play]')?.getAttribute('data-alert-video-src')
        || poster?.getAttribute('data-alert-video-page')
        || '';
    const live = poster ? (poster.currentSrc || poster.getAttribute('src') || '') : '';
    const still = alertVideoPosterUrl(page) || live;
    const safe = sanitizeAttachmentDisplayUrl(still);
    if (safe) return safe;
    return String(still).startsWith('blob:') ? String(still) : '';
}

function lightboxGalleryBlocked() {
    return !!lightboxEls().overlay?.dataset?.ntFeedbackGallery;
}

/**
 * Pictures already on the open Alerts channel, or in the open community
 * chat, in the order they appear. One step, no wrap.
 */
function collectChannelSlides(host) {
    const node = host?.nodeType === 1 ? host : null;
    if (!node || lightboxGalleryBlocked()) return [];
    const channel = document.getElementById('alerts-channel');
    const community = document.getElementById('community-feed-list');
    const root = (channel && channel.contains(node))
        ? channel
        : (community && community.contains(node))
            ? community
            : null;
    if (!root) return [];
    const slides = [];
    root.querySelectorAll('[data-alert-lightbox], [data-alert-video]').forEach((el) => {
        if (el.matches('[data-alert-lightbox]')) {
            const src = el.getAttribute('data-alert-lightbox') || '';
            if (src) slides.push({ host: el, kind: 'image', src });
            return;
        }
        const still = videoPreviewStill(el);
        if (still) slides.push({ host: el, kind: 'video', src: still });
    });
    return slides;
}

function slideDisplaySrc(slide) {
    if (!slide) return '';
    if (slide.kind === 'video') return videoPreviewStill(slide.host) || slide.src || '';
    return resolveLightboxDisplaySrc(slide.src, slide.host);
}

function rememberLightboxSlides(host) {
    lbSlides = collectChannelSlides(host);
    const node = host?.nodeType === 1 ? host : null;
    const index = node
        ? lbSlides.findIndex((slide) => slide.host === node || slide.host.contains(node))
        : -1;
    lbSlide = index >= 0 ? index : 0;
    lbAxis = '';
    lbDragX = 0;
}

function ensureLightboxStrip() {
    const { stage, img } = lightboxEls();
    if (!stage || !img) return null;
    let strip = document.getElementById('alert-image-lightbox-strip');
    if (strip) return strip;
    strip = document.createElement('div');
    strip.id = 'alert-image-lightbox-strip';
    const makePeer = (id) => {
        const el = document.createElement('img');
        el.id = id;
        el.alt = '';
        el.draggable = false;
        el.decoding = 'async';
        el.className = 'max-w-full max-h-full object-contain select-none pointer-events-none';
        return el;
    };
    stage.insertBefore(strip, img);
    strip.append(makePeer('alert-image-lightbox-prev'), img, makePeer('alert-image-lightbox-next'));
    return strip;
}

function placeLightboxStrip(dx, animate) {
    const strip = ensureLightboxStrip();
    if (!strip) return;
    strip.style.transition = animate ? 'transform 180ms ease' : 'none';
    strip.style.transform = `translateX(${dx}px)`;
}

function assignLightboxFrame(el, src) {
    if (!el) return;
    if (!src) {
        if (el.getAttribute('src')) el.removeAttribute('src');
        return;
    }
    if (el.getAttribute('src') !== src) el.src = src;
}

/** The picture on either side is already in the stage, so a sideways swipe reveals it. */
function primeLightboxNeighbors() {
    ensureLightboxStrip();
    assignLightboxFrame(
        document.getElementById('alert-image-lightbox-prev'),
        slideDisplaySrc(lbSlides[lbSlide - 1]),
    );
    assignLightboxFrame(
        document.getElementById('alert-image-lightbox-next'),
        slideDisplaySrc(lbSlides[lbSlide + 1]),
    );
    syncLightboxSteps();
}

function syncLightboxSteps() {
    const prev = document.getElementById('alert-image-lightbox-step-prev');
    const next = document.getElementById('alert-image-lightbox-step-next');
    const open = lbSlides.length > 1 && !lightboxGalleryBlocked();
    if (prev) prev.hidden = !(open && lbSlide > 0);
    if (next) next.hidden = !(open && lbSlide < lbSlides.length - 1);
}

function stepLightbox(dir) {
    const index = lbSlide + dir;
    if (index < 0 || index >= lbSlides.length || lightboxGalleryBlocked()) return;
    const width = lightboxEls().stage?.clientWidth || 320;
    finishLightboxStep(index, dir > 0 ? -width : width);
}

function showLightboxSlide(index) {
    if (index < 0 || index >= lbSlides.length) return;
    const slide = lbSlides[index];
    if (!slide) return;
    lbSlide = index;
    lbAxis = '';
    lbDragX = 0;
    lbStepping = false;
    resetAlertLightboxTransform();
    placeLightboxStrip(0, false);
    paintLightboxImage(slideDisplaySrc(slide));
    primeLightboxNeighbors();
    announceLightboxNotice(slide.host);
}

/**
 * The neighbour element already holds the next picture. Promote that element
 * so the settle does not clear the stage and wait on a new download.
 */
function adoptLightboxNeighbor(index) {
    const goingNext = index > lbSlide;
    const prev = document.getElementById('alert-image-lightbox-prev');
    const current = document.getElementById('alert-image-lightbox-img');
    const next = document.getElementById('alert-image-lightbox-next');
    const incoming = goingNext ? next : prev;
    const recycle = goingNext ? prev : next;
    const hasFrame = !!(incoming && incoming.getAttribute('src'));
    if (hasFrame && current && recycle) {
        incoming.id = 'alert-image-lightbox-img';
        current.id = goingNext ? 'alert-image-lightbox-prev' : 'alert-image-lightbox-next';
        recycle.id = goingNext ? 'alert-image-lightbox-next' : 'alert-image-lightbox-prev';
        incoming.style.transform = '';
        current.style.transform = '';
        recycle.style.transform = '';
    }
    const slide = lbSlides[index];
    if (!slide) {
        lbStepping = false;
        return;
    }
    lbSlide = index;
    lbAxis = '';
    lbDragX = 0;
    resetAlertLightboxTransform();
    placeLightboxStrip(0, false);
    if (!hasFrame) paintLightboxImage(slideDisplaySrc(slide));
    else hideLightboxStatus();
    primeLightboxNeighbors();
    announceLightboxNotice(slide.host);
    lbStepping = false;
}

function finishLightboxStep(index, exitX) {
    if (lbStepping || index < 0 || index >= lbSlides.length) return;
    lbStepping = true;
    primeLightboxNeighbors();
    lbScale = 1;
    lbX = 0;
    lbY = 0;
    lbDismissY = 0;
    const { img } = lightboxEls();
    if (img) {
        img.style.transition = 'none';
        img.style.transform = 'translate(0px, 0px) scale(1)';
    }
    placeLightboxStrip(exitX, true);
    const strip = document.getElementById('alert-image-lightbox-strip');
    let settled = false;
    const done = (event) => {
        if (event && event.target !== strip) return;
        if (settled) return;
        settled = true;
        strip?.removeEventListener('transitionend', done);
        adoptLightboxNeighbor(index);
    };
    strip?.addEventListener('transitionend', done);
    window.setTimeout(() => done(), 220);
}

function commitLightboxDrag() {
    if (lbAxis !== 'x') return false;
    const drag = lbDragX;
    const width = lightboxEls().stage?.clientWidth || 320;
    lbAxis = '';
    lbDragX = 0;
    if (drag <= -LB_STEP_PX && lbSlide < lbSlides.length - 1) {
        finishLightboxStep(lbSlide + 1, -width);
        return true;
    }
    if (drag >= LB_STEP_PX && lbSlide > 0) {
        finishLightboxStep(lbSlide - 1, width);
        return true;
    }
    lbX = 0;
    lbY = 0;
    lbDismissY = 0;
    const { img } = lightboxEls();
    if (img) img.style.transform = 'translate(0px, 0px) scale(1)';
    placeLightboxStrip(0, true);
    return true;
}

function trackLightboxAxis(dx, dy) {
    if (lbAxis || Math.hypot(dx, dy) <= 12) return;
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.15;
    if (horizontal && (lightboxGalleryBlocked() || lbSlides.length < 2)) lbAxis = 'skip';
    else lbAxis = horizontal ? 'x' : 'y';
}

function followLightboxDrag(dx) {
    let drag = dx;
    const atStart = lbSlide <= 0 && drag > 0;
    const atEnd = lbSlide >= lbSlides.length - 1 && drag < 0;
    if (lbSlides.length < 2 || atStart || atEnd) drag *= 0.28;
    lbDragX = drag;
    lbX = 0;
    lbY = 0;
    lbDismissY = 0;
    const { img, overlay } = lightboxEls();
    if (img) {
        img.style.transition = 'none';
        img.style.transform = 'translate(0px, 0px) scale(1)';
    }
    if (overlay) overlay.style.transition = '';
    placeLightboxStrip(drag, false);
}

function lightboxImageExt(type, src) {
    const kind = String(type || '').toLowerCase();
    if (kind.includes('gif') || /\.gif(\?|$)/i.test(src)) return 'gif';
    if (kind.includes('png') || /\.png(\?|$)/i.test(src)) return 'png';
    if (kind.includes('webp') || /\.webp(\?|$)/i.test(src)) return 'webp';
    return 'jpg';
}

/** A cross-origin host (an image link on a community message) has no CORS, so the save goes through the community worker. */
async function fetchLightboxBlob(src) {
    try {
        const res = await fetch(src, { credentials: 'omit' });
        if (res.ok) {
            const blob = await res.blob();
            if (blob.size && (!blob.type || blob.type.startsWith('image/'))) return blob;
        }
    } catch { /* the image host did not allow the page to read the file */ }
    if (!/^https:\/\//i.test(src)) return null;
    const base = String(COMMUNITY_WORKER_URL || (typeof window !== 'undefined' && window.COMMUNITY_WORKER_URL) || COMMUNITY_WORKER_FALLBACK_URL).replace(/\/$/, '');
    if (!base) return null;
    const res = await fetch(`${base}/media/file?u=${encodeURIComponent(src)}`, { credentials: 'omit' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size || (blob.type && !blob.type.startsWith('image/'))) return null;
    return blob;
}

/** Save the picture already on screen. The tap is the only fetch. */
async function downloadLightboxImage() {
    const img = document.getElementById('alert-image-lightbox-img');
    const src = img?.currentSrc || img?.src || '';
    if (!src) return;
    try {
        const blob = await fetchLightboxBlob(src);
        if (!blob) throw new Error('download');
        const type = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
        const file = new File([blob], `next-train.${lightboxImageExt(type, src)}`, { type });
        await downloadImageFile(file);
        showToast('Download started', 'success');
    } catch {
        showToast('Could not download this picture', 'error');
    }
}

function bindAlertImageLightbox() {
    if (typeof document === 'undefined' || window._alertLightboxBound) return;
    window._alertLightboxBound = true;
    const { overlay, stage } = lightboxEls();
    document.getElementById('alert-image-lightbox-close')?.addEventListener('click', (e) => {
        e.preventDefault();
        closeLightbox();
    });
    document.getElementById('alert-image-lightbox-step-prev')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        stepLightbox(-1);
    });
    document.getElementById('alert-image-lightbox-step-next')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        stepLightbox(1);
    });
    document.getElementById('alert-image-lightbox-download')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        downloadLightboxImage();
    });
    document.getElementById('alert-image-lightbox-share')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        shareLightboxPhoto();
    });
    const blockPageZoom = (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
    };
    if (overlay) {
        overlay.style.touchAction = 'none';
        overlay.addEventListener('touchstart', blockPageZoom, { passive: false });
        overlay.addEventListener('touchmove', blockPageZoom, { passive: false });
        overlay.addEventListener('gesturestart', (e) => e.preventDefault());
        overlay.addEventListener('gesturechange', (e) => e.preventDefault());
        overlay.addEventListener('gestureend', (e) => e.preventDefault());
    }
    if (!stage) return;
    stage.style.touchAction = 'none';
    const zoomCenter = () => {
        const rect = stage.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    stage.querySelector('[data-nt-zoom="in"]')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const c = zoomCenter();
        zoomLightboxAt(c.x, c.y, Math.min(5, lbScale * 1.35));
    });
    stage.querySelector('[data-nt-zoom="out"]')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const c = zoomCenter();
        zoomLightboxAt(c.x, c.y, lbScale / 1.35);
    });
    stage.querySelector('[data-nt-zoom-controls]')?.addEventListener('mousedown', (e) => e.stopPropagation());
    stage.addEventListener('wheel', (e) => {
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        e.preventDefault();
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const { img } = lightboxEls();
        const rect = (img || stage).getBoundingClientRect();
        const frame = lightboxFrameSize();
        applyLightboxState(zoomAboutPoint(
            lightboxState(),
            e.clientX,
            e.clientY,
            rect,
            lbScale * Math.exp(-delta * 0.0016),
            frame.w,
            frame.h,
        ), false);
    }, { passive: false });
    stage.addEventListener('mousedown', (e) => {
        if (e.target?.closest?.('[data-nt-zoom-controls]')) return;
        e.preventDefault();
        lbStartX = e.clientX - lbX;
        lbStartY = e.clientY - lbY;
        lbRawX = e.clientX;
        lbRawY = e.clientY;
        lbPanning = true;
        lbAxis = '';
        lbDragX = 0;
    });
    stage.addEventListener('mouseup', () => {
        if (lbPanning && lbAxis === 'x') commitLightboxDrag();
        lbPanning = false;
        lbAxis = '';
    });
    stage.addEventListener('mouseleave', () => {
        if (lbPanning && lbAxis === 'x') commitLightboxDrag();
        lbPanning = false;
        lbAxis = '';
    });
    stage.addEventListener('mousemove', (e) => {
        if (!lbPanning) return;
        e.preventDefault();
        if (lbScale <= 1) {
            const dx = e.clientX - lbRawX;
            const dy = e.clientY - lbRawY;
            trackLightboxAxis(dx, dy);
            if (lbAxis === 'x') {
                followLightboxDrag(dx);
                return;
            }
            lbX = 0;
            lbY = 0;
            applyAlertLightboxTransform();
            return;
        }
        lbX = e.clientX - lbStartX;
        lbY = e.clientY - lbStartY;
        clampAlertLightboxPan();
        applyAlertLightboxTransform();
    });
    stage.addEventListener('dblclick', (e) => {
        e.preventDefault();
        if (Date.now() < lbTouchZoomUntil) return;
        zoomLightboxAt(e.clientX, e.clientY);
    });
    stage.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
            e.preventDefault();
            lbPanning = false;
            lbTracking = false;
            lbMoved = true;
            lbAxis = '';
            lbDragX = 0;
            lbDismissY = 0;
            const { img } = lightboxEls();
            const rect = (img || stage).getBoundingClientRect();
            lbPinch = pinchGestureStart(lightboxState(), rect, e.touches[0], e.touches[1]);
            if (img) img.style.transition = 'none';
            return;
        }
        if (e.touches.length === 1) {
            if (lbStepping) return;
            lbRawX = e.touches[0].clientX;
            lbRawY = e.touches[0].clientY;
            if (Date.now() - lbLastTap < 420 && Math.hypot(lbRawX - lbTapX, lbRawY - lbTapY) < 56) {
                e.preventDefault();
            }
            lbStartX = lbRawX - lbX;
            lbStartY = lbRawY - lbY;
            lbPanning = lbScale > 1;
            lbTracking = true;
            lbMoved = false;
            lbAxis = '';
            lbDragX = 0;
            lbDismissY = 0;
        }
    }, { passive: false });
    stage.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && lbPinch) {
            e.preventDefault();
            lbMoved = true;
            const { img } = lightboxEls();
            const frame = lightboxFrameSize();
            const next = pinchGestureMove(
                lbPinch,
                e.touches[0],
                e.touches[1],
                frame.w,
                frame.h,
            );
            lbScale = next.scale;
            lbX = next.x;
            lbY = next.y;
            lbDismissY = 0;
            if (img) img.style.transition = 'none';
            applyAlertLightboxTransform();
            return;
        }
        if (!lbTracking || e.touches.length !== 1) return;
        const x = e.touches[0].clientX;
        const y = e.touches[0].clientY;
        const dx = x - lbRawX;
        const dy = y - lbRawY;
        if (Math.hypot(dx, dy) > 12) lbMoved = true;
        if (lbScale > 1) {
            e.preventDefault();
            lbX = x - lbStartX;
            lbY = y - lbStartY;
            clampAlertLightboxPan();
            applyAlertLightboxTransform();
            return;
        }
        if (lbStepping) return;
        trackLightboxAxis(dx, dy);
        // At fit, a sideways swipe moves to the next picture. A downward swipe closes.
        if (lbAxis === 'x') {
            e.preventDefault();
            lbMoved = true;
            followLightboxDrag(dx);
            return;
        }
        if (lbAxis === 'y' && dy > 12) {
            e.preventDefault();
            const { img, overlay } = lightboxEls();
            if (img) img.style.transition = '';
            if (overlay) overlay.style.transition = '';
            lbDismissY = dy;
            lbX = 0;
            applyAlertLightboxTransform();
        }
    }, { passive: false });
    stage.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) {
            const wasPinch = !!lbPinch;
            lbPinch = null;
            if (wasPinch && lbScale < 1.02) {
                applyLightboxState({ scale: 1, x: 0, y: 0 }, true);
                lbTracking = false;
                lbPanning = false;
                return;
            }
        }
        if (e.touches.length === 1) {
            lbRawX = e.touches[0].clientX;
            lbRawY = e.touches[0].clientY;
            lbStartX = lbRawX - lbX;
            lbStartY = lbRawY - lbY;
            lbPanning = lbScale > 1;
            lbTracking = true;
            lbMoved = true;
            return;
        }
        if (e.touches.length > 0) return;
        lbTracking = false;
        lbPanning = false;
        if (lbAxis === 'x') {
            commitLightboxDrag();
            return;
        }
        lbAxis = '';
        if (lbScale <= 1 && lbDismissY > LB_DISMISS_PX) {
            lbDismissY = 0;
            closeLightbox();
            return;
        }
        if (lbDismissY > 0) snapLightboxDismiss();
        if (lbMoved) return;
        const t = e.changedTouches && e.changedTouches[0];
        const tx = t ? t.clientX : lbRawX;
        const ty = t ? t.clientY : lbRawY;
        const now = Date.now();
        const coarse = window.matchMedia('(pointer: coarse)').matches;
        const windowMs = coarse ? 420 : 280;
        const slop = coarse ? 56 : 36;
        if (now - lbLastTap < windowMs && Math.hypot(tx - lbTapX, ty - lbTapY) < slop) {
            e.preventDefault();
            lbLastTap = 0;
            lbTouchZoomUntil = Date.now() + 700;
            zoomLightboxAt(tx, ty);
            return;
        }
        lbLastTap = now;
        lbTapX = tx;
        lbTapY = ty;
    }, { passive: false });
    document.addEventListener('keydown', (e) => {
        if (!window._isLightboxMode || lightboxGalleryBlocked() || lbScale > 1) return;
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        e.preventDefault();
        stepLightbox(dir);
    });
}

function lightboxNoticeMeta(host) {
    const node = host?.nodeType === 1 ? host : null;
    if (!node?.getAttribute && !node?.closest) return null;
    const card = node.closest?.('.nt-alert-card, [data-alert-post]') || null;
    const id = node.getAttribute?.('data-alert-notice-id')
        || card?.getAttribute?.('data-alert-id')
        || '';
    const src = node.getAttribute?.('data-alert-src')
        || card?.getAttribute?.('data-alert-src')
        || '';
    if (!id) return null;
    return { id: String(id), src: String(src || '') };
}

function announceLightboxNotice(host) {
    const meta = lightboxNoticeMeta(host);
    const { overlay } = lightboxEls();
    const node = host?.nodeType === 1 ? host : null;
    const photo = node?.getAttribute?.('data-alert-photo') || '';
    const share = document.getElementById('alert-image-lightbox-share');
    if (overlay) {
        if (meta) {
            overlay.dataset.ntNoticeId = meta.id;
            overlay.dataset.ntNoticeSrc = meta.src;
        } else {
            delete overlay.dataset.ntNoticeId;
            delete overlay.dataset.ntNoticeSrc;
        }
        const linked = !!(meta && photo && !overlay.dataset.ntFeedbackGallery);
        if (linked) overlay.dataset.ntPhoto = photo;
        else delete overlay.dataset.ntPhoto;
        share?.classList.toggle('hidden', !linked);
    }
    try {
        window.dispatchEvent(new CustomEvent('nt-alert-lightbox', { detail: meta }));
    } catch { /* ignore */ }
}

function lightboxPhotoShareUrl() {
    const { overlay } = lightboxEls();
    const id = overlay?.dataset.ntNoticeId || '';
    const photo = overlay?.dataset.ntPhoto || '';
    if (!id || !photo) return '';
    const origin = (typeof location !== 'undefined' && /^https?:$/.test(location.protocol))
        ? location.origin
        : 'https://nexttrain.co.za';
    return `${origin}${alertSharePath(overlay.dataset.ntNoticeSrc || 'all', id, photo)}`;
}

async function shareLightboxPhoto() {
    const url = lightboxPhotoShareUrl();
    if (!url) return;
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
        showToast('Could not share this photo', 'error');
    }
}

function lightboxCandidateSrc(url, host) {
    const wrap = lightboxPosterHost(url, host) || (host?.nodeType === 1 ? host : null);
    const posterImg = wrap?.querySelector?.('img.nt-alert-poster-img') || wrap?.querySelector?.('img') || null;
    const loaded = !!(posterImg && posterImg.naturalWidth > 0);
    const blob = String(wrap?.getAttribute?.('data-alert-object-url') || '');
    const live = String(posterImg?.currentSrc || posterImg?.getAttribute?.('src') || '');
    const objectUrl = preferSavedPosterSrc(blob, live, '');
    if (objectUrl.startsWith('blob:')) return { src: objectUrl, wrap, posterImg, loaded: true };
    const direct = sanitizeAttachmentDisplayUrl(url);
    const tries = [
        direct,
        wrap?.getAttribute?.('data-alert-lightbox'),
        loaded ? (posterImg.currentSrc || posterImg.getAttribute('src') || '') : '',
    ];
    for (const candidate of tries) {
        const safe = sanitizeAttachmentDisplayUrl(candidate);
        if (safe) return { src: safe, wrap, posterImg, loaded };
    }
    return { src: '', wrap, posterImg, loaded };
}

export function openLightbox(url, host) {
    if (typeof window === 'undefined') return;
    const videoHost = videoPreviewHost(host);
    const still = videoHost ? videoPreviewStill(videoHost) : '';
    const picked = still
        ? { src: still, wrap: videoHost, loaded: true }
        : lightboxCandidateSrc(url, host);
    const src = picked.src;
    if (!src) return;
    const wrap = picked.wrap;
    const loaded = picked.loaded;
    const ready = !wrap || wrap.getAttribute('data-alert-ready') === '1' || loaded || /^https:\/\//i.test(src) || src.startsWith('blob:');
    if (!ready) return;
    triggerHaptic();
    bindAlertImageLightbox();
    const { overlay, img } = lightboxEls();
    if (!overlay || !img) return;
    window._isLightboxMode = true;
    history.pushState({ modal: 'lightbox' }, '', '#lightbox');
    lockBackgroundScroll();
    resetAlertLightboxTransform();
    img.alt = 'Image Preview';
    img.decoding = 'async';
    const displaySrc = still || resolveLightboxDisplaySrc(src, wrap || host);
    const devOpen = !!document.getElementById('dev-modal') && !document.getElementById('dev-modal').classList.contains('hidden');
    if (devOpen) {
        overlay.style.zIndex = '10050';
        overlay.dataset.ntAdminLift = '1';
    }
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
    ensureLightboxStrip();
    placeLightboxStrip(0, false);
    paintLightboxImage(displaySrc);
    announceLightboxNotice(wrap || host);
    rememberLightboxSlides(wrap || host);
    primeLightboxNeighbors();
}

export function closeLightbox(fromPopState = false) {
    if (typeof window === 'undefined') return;
    if (!fromPopState && (location.hash === '#lightbox' || location.hash === '#prasa-map')) {
        history.back();
        return;
    }

    const { overlay, img } = lightboxEls();
    if (overlay && !overlay.classList.contains('hidden')) {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        if (overlay.dataset.ntAdminLift) {
            overlay.style.zIndex = '';
            delete overlay.dataset.ntAdminLift;
        }
        resetAlertLightboxTransform();
        placeLightboxStrip(0, false);
        assignLightboxFrame(document.getElementById('alert-image-lightbox-prev'), '');
        assignLightboxFrame(document.getElementById('alert-image-lightbox-next'), '');
        lbSlides = [];
        lbSlide = 0;
        syncLightboxSteps();
        lbAxis = '';
        lbDragX = 0;
        lbStepping = false;
        hideLightboxStatus();
        if (img) img.alt = '';
        announceLightboxNotice(null);
        window._isLightboxMode = false;
        if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
            unlockBackgroundScroll();
        } else {
            lockBackgroundScroll();
        }
    } else if (!anyFixedModalOpen() && !document.body.classList.contains('sidenav-open')) {
        window._isLightboxMode = false;
        unlockBackgroundScroll();
    } else {
        window._isLightboxMode = false;
    }
}

// --- GLOBAL ERROR SHIELD (Safe Mode Protocol) ---
export function initGlobalErrorHandler() {
    if (typeof window === 'undefined') return;

    /** Plain console line. No address, path, or stack. ntTrace survives drop_console. */
    const traceFault = function(where, msg) {
        const raw = String(msg || '').replace(/\s+/g, ' ').trim();
        const plain = raw
            .replace(/https?:\/\/\S+/gi, '')
            .replace(/\bat\s+\S+.*?:\d+(?::\d+)?/g, '')
            .replace(/\b[\w./-]+\.(?:js|mjs|ts|astro):\d+(?::\d+)?/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140);
        const line = `${where}. ${plain || 'A part of the app failed.'}`;
        try {
            if (typeof window.ntTrace === 'function') window.ntTrace('error', line);
        } catch { /* the fault still stands */ }
    };

    const shouldIgnoreGlobalError = function(msg, url, error) {
        const text = String(msg || (error && error.message) || '').trim();
        if (!text || text === 'Uncaught' || /^Uncaught\s*$/i.test(text)) return true;
        const IGNORED_ERRORS = [
            "Script error.", "_AutofillCallbackHandler", "ResizeObserver loop limit exceeded",
            "ResizeObserver loop completed with undelivered notifications.",
            "Unexpected end of input", "Unexpected token", "Unexpected token '<'",
            "Unexpected end of JSON input", "JSON.parse: unexpected end of data",
            "chrome-extension", "ethereum", "__firefox__", "DarkReader",
            "xbrowser", "swbrowser",
            "Failed to execute 'measure' on 'Performance'",
            "className of #<SVGElement>",
            ".at is not a function",
            "reading 'getItem'",
            "setting 'innerHTML'",
            "auth/network-request-failed",
            "auth/popup-closed-by-user",
            "auth/cancelled-popup-request"
        ];
        if (IGNORED_ERRORS.some(err => text.indexOf(err) > -1)) return true;
        const src = String(url || '') + ' ' + (error && error.stack ? String(error.stack) : '');
        if (/chrome-extension:|moz-extension:|safari-extension:/i.test(src)) return true;
        if (/reading 'startsWith'/i.test(text) && /chrome-extension:|moz-extension:|safari-extension:/i.test(src)) return true;
        return false;
    };

    window.onerror = function(msg, url, line, col, error) {
        // Sentry ErrorEvent Unwrap
        if (typeof msg === 'object') {
            msg = (msg.message) ? msg.message : ((error && error.message) ? error.message : "Unknown Error Object");
        }

        if (shouldIgnoreGlobalError(msg, url, error)) {
            const ignored = String(msg || '');
            if (/auth\/network-request-failed/i.test(ignored)) {
                traceFault('Sign-in fault', 'The sign-in check could not reach the network.');
            }
            console.warn("Global Error Suppressed (Ignored Keyword):", msg);
            return false;
        }

        // Admin island quarantine: ops will see/fix these; never crash-report or
        // Safe-Mode the commuter shell because an admin panel threw.
        {
            const adminStack = error && error.stack ? String(error.stack) : '';
            const urlText = String(url || '');
            const hash = String((typeof location !== 'undefined' && location.hash) || '');
            const adminNoise =
                window.__ntAdminSessionActive === true ||
                /admin\.js/i.test(urlText) ||
                /admin\.js/i.test(adminStack) ||
                hash === '#dev' ||
                hash === '#login' ||
                hash.startsWith('#dev-');
            if (adminNoise) {
                traceFault('Admin panel fault', msg);
                return false;
            }
        }

        // Blind-Spot Shield: Ignore invisible eval() scripts (Ad blockers/Extensions)
        if (!url || String(url) === 'undefined' || String(url) === 'null' || String(url).trim() === '') {
            return false;
        }

        // Cross-Origin Error Firewall (Third-Party Ad Immunity)
        try {
            const errHost = new URL(String(url), location.href).hostname;
            if (errHost && errHost !== location.hostname) {
                return false;
            }
        } catch (parseErr) {
            return false;
        }

        traceFault('App fault', msg);
        console.error("Global Error Caught:", msg);
        
        const overlay = document.getElementById('loading-overlay');
        const content = document.getElementById('main-content');
        const welcome = document.getElementById('welcome-modal');
        const onboardingVisible = !!(welcome && !welcome.classList.contains('hidden'));
        
        if (overlay) overlay.style.display = 'none';
        if (content) {
            content.style.display = '';
            content.style.visibility = '';
        }
        
        // Strike 1: Silent Recovery
        let hasReloaded = false;
        try { hasReloaded = sessionStorage.getItem('error_reloaded'); } catch(e) {}

        // Do not refresh a visibly active Welcome flow. Fall through to the
        // surfaced recovery path so onboarding state is not silently discarded.
        if (!hasReloaded && !onboardingVisible) {
            try { sessionStorage.setItem('error_reloaded', 'true'); } catch(e) {}
            markPendingReload('error_recovery', 1000);
            setTimeout(() => window.location.reload(), 1000);
            return false;
        }

        // Strike 2: Safe Mode → lifeboat (inline CSS so Tailwind breakage still reads)
        console.log("🛡️ Guardian: Strike 2 Error intercepted. Deploying Safe Mode.");
        
        const crashId = Date.now() + '_' + Math.random().toString(36).substr(2, 5);
        const stackText = error && error.stack ? String(error.stack) : 'N/A';
        const errorDetails = `Error: ${msg}\nLine: ${line}:${col}\nURL: ${url}\nStack: ${stackText}`;
        stashLastCrash(errorDetails);

        const crashPayload = {
            error: String(msg),
            line: `${line}:${col}`,
            url: String(url),
            stack: stackText,
            raw: JSON.stringify({
                message: String(msg),
                line,
                col,
                url: String(url),
                stack: stackText,
                name: error && error.name ? error.name : undefined,
            }, null, 2),
            timestamp: Date.now(),
            userAgent: navigator.userAgent,
            routeId: $currentRouteId.get() || 'none',
            appVersion: typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown',
            deviceId: $deviceId.get() || 'unknown',
            kind: 'runtime_error',
        };
        
        try {
            import('./rtdb-auth.js').then(({ rtdbAuthQuery }) => rtdbAuthQuery()).then((authQ) => {
                fetch(`${DYNAMIC_BASE_URL}sys_logs/crashes/${crashId}.json${authQ || ''}`, {
                    method: 'PUT',
                    body: JSON.stringify(crashPayload)
                }).catch(()=>{});
            }).catch(()=>{});
        } catch(e) {}

        const recoveryHref = helpUrl('crash');
        const fbHref = facebookSupportUrl();
        const mailHref = mailtoSupportUrl('Next Train crash report', errorDetails.slice(0, 1800));
        const homeHref = withBase('/');

        // Prefer full lifeboat when possible (reset + contact form + Firebase distress)
        try {
            const preferLifeboat = sessionStorage.getItem('nt_safe_mode_inline') !== '1';
            if (preferLifeboat) {
                sessionStorage.setItem('nt_safe_mode_inline', '1');
                markPendingReload('safe_mode_lifeboat', 400);
                setTimeout(() => { window.location.replace(recoveryHref); }, 350);
                return false;
            }
        } catch (e) { /* fall through to inline */ }

        document.body.innerHTML = `
            <div style="position:fixed;inset:0;background:#0f172a;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#f1f5f9">
                <div style="width:64px;height:64px;border-radius:999px;background:rgba(239,68,68,0.15);display:flex;align-items:center;justify-content:center;margin-bottom:20px;font-size:28px">⚠️</div>
                <h2 style="font-size:1.4rem;font-weight:800;margin:0 0 8px">App crashed</h2>
                <p style="color:#94a3b8;font-size:0.9rem;margin:0 0 22px;max-width:20rem;line-height:1.45">
                    A fatal error stopped Next Train. Reset the saved copy on this device, or contact us - Facebook · ${SUPPORT_EMAIL}
                </p>
                <div style="width:100%;max-width:20rem;display:flex;flex-direction:column;gap:10px">
                    <a href="${recoveryHref}" style="display:block;background:#2563eb;color:#fff;font-weight:700;padding:14px 16px;border-radius:12px;text-decoration:none">Open recovery help</a>
                    <button type="button" id="safe-mode-clear-btn" style="background:#c2410c;color:#fff;font-weight:700;padding:14px 16px;border-radius:12px;border:0;cursor:pointer">Reset saved data &amp; restart</button>
                    <a href="${fbHref}" target="_blank" rel="noopener" style="display:block;background:#1877f2;color:#fff;font-weight:700;padding:14px 16px;border-radius:12px;text-decoration:none">Facebook</a>
                    <a href="${mailHref}" style="display:block;background:transparent;color:#e2e8f0;font-weight:700;padding:14px 16px;border-radius:12px;text-decoration:none;border:1px solid rgba(148,163,184,0.35)">Email ${SUPPORT_EMAIL}</a>
                    <a href="${homeHref}" style="display:block;color:#94a3b8;font-size:0.85rem;font-weight:600;padding:8px;text-decoration:underline">Try home again</a>
                </div>
            </div>
        `;

        document.getElementById('safe-mode-clear-btn')?.addEventListener('click', async () => {
            try {
                const keep = localStorage.getItem('next_train_device_id');
                const viewedReplies = localStorage.getItem('ntInboxAcknowledgedV1');
                localStorage.clear();
                sessionStorage.clear();
                if (keep) localStorage.setItem('next_train_device_id', keep);
                if (viewedReplies) localStorage.setItem('ntInboxAcknowledgedV1', viewedReplies);
            } catch (ex) {}
            try {
                if (window.indexedDB) indexedDB.deleteDatabase('NextTrainDB');
            } catch (ex) {}
            try {
                if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    for (const reg of regs) await reg.unregister();
                }
            } catch (ex) {}
            markPendingReload('safe_mode_cache_clear', 800);
            const go = () => { window.location.href = withBase('/') + '?v=' + Date.now(); };
            if (window.caches) {
                caches.keys().then((k) => Promise.all(k.map((n) => caches.delete(n)))).finally(go);
            } else {
                go();
            }
        });
        
        return false;
    };

    window.addEventListener('unhandledrejection', (event) => {
        const reason = event && event.reason;
        const msg = reason && (reason.message || String(reason)) || '';
        if (shouldIgnoreGlobalError(msg, '', reason)) {
            if (/auth\/network-request-failed/i.test(String(msg || ''))) {
                traceFault('Sign-in fault', 'The sign-in check could not reach the network.');
            }
            try { event.preventDefault(); } catch { /* ignore */ }
            return;
        }
        traceFault('App fault', msg);
    });
}

// --- TAB SHELL (ported from old SPA ui.js for Phase 1) ---
export function moveTabIndicator(element) {
    const indicator = document.getElementById('tab-sliding-indicator');
    if (!indicator || !element) return;
    requestAnimationFrame(() => {
        indicator.style.width = `${element.offsetWidth}px`;
        indicator.style.transform = `translateX(${element.offsetLeft}px)`;
        indicator.style.left = '0px';
    });
}

/** The screen that is actually open. The highlight follows this, not a stale tab id. */
function visibleShellTab() {
    if (typeof document === 'undefined') return 'next-train';
    if (document.getElementById('view-map')?.classList.contains('active')) return 'map';
    if (document.getElementById('view-community')?.classList.contains('active')) return 'community';
    if (document.getElementById('view-trip-planner')?.classList.contains('active')) return 'trip-planner';
    return 'next-train';
}

/** Sync Home · Plan · Map · Community · Options on the bottom bar. */
export function syncBottomNavActive(tab) {
    if (typeof document === 'undefined') return;
    const home = document.getElementById('bottom-nav-home');
    const plan = document.getElementById('bottom-nav-plan');
    const map = document.getElementById('bottom-nav-map');
    const community = document.getElementById('bottom-nav-community');
    const options = document.getElementById('bottom-nav-options');
    if (!home && !plan && !map && !community && !options) return;

    const swiping = document.getElementById('app-scroll')?.classList.contains('is-tab-swiping');
    const seen = visibleShellTab();
    const use = swiping && tab ? tab : (seen || tab || safeStorage.getItem('activeTab') || 'next-train');
    if (!swiping && use && use !== 'options' && safeStorage.getItem('activeTab') !== use) {
        safeStorage.setItem('activeTab', use);
    }
    const mode = use === 'community'
        ? 'community'
        : (use === 'map' ? 'map' : (use === 'trip-planner' ? 'plan' : 'home'));
    const hubOpen = document.body.classList.contains('sidenav-open');
    const paint = (el, on) => {
        if (!el) return;
        el.classList.toggle('is-active', on);
        el.classList.toggle('text-gray-400', !on);
        el.classList.toggle('dark:text-gray-500', !on);
        el.setAttribute('aria-current', on ? 'page' : 'false');
    };
    paint(home, !hubOpen && mode === 'home');
    paint(plan, !hubOpen && mode === 'plan');
    paint(map, !hubOpen && mode === 'map');
    paint(community, !hubOpen && mode === 'community');
    paint(options, hubOpen);
    glideBottomNavPill();
}

function prefersReducedMotion() {
    try {
        return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    } catch {
        return false;
    }
}

let _navPillKey = '';
let _navPillWatch = false;

/** Place the shared bottom-nav chip on the selected tab. First paint snaps. */
export function glideBottomNavPill(opts = {}) {
    if (typeof document === 'undefined') return;
    const nav = document.getElementById('bottom-nav');
    const grid = document.getElementById('bottom-nav-grid');
    const pill = document.getElementById('bottom-nav-pill');
    if (!nav || !grid || !pill) return;
    bindBottomNavPillWatch();
    if (nav.classList.contains('hidden') || nav.getAttribute('aria-hidden') === 'true') {
        grid.classList.remove('is-pill-ready');
        pill.style.removeProperty('opacity');
        _navPillKey = '';
        return;
    }
    const active = [...grid.querySelectorAll('.bottom-nav-item.is-active')].find((el) => {
        return !el.classList.contains('hidden') && el.getAttribute('aria-hidden') !== 'true';
    });
    const glyph = active?.querySelector('.nt-nav-glyph');
    if (!glyph) {
        grid.classList.remove('is-pill-ready');
        pill.style.removeProperty('opacity');
        _navPillKey = '';
        return;
    }
    const gridBox = grid.getBoundingClientRect();
    const glyphBox = glyph.getBoundingClientRect();
    if (gridBox.width < 8 || glyphBox.width < 8) return;
    const x = Math.round((glyphBox.left - gridBox.left) * 10) / 10;
    const y = Math.round((glyphBox.top - gridBox.top) * 10) / 10;
    const w = Math.round(glyphBox.width * 10) / 10;
    const h = Math.round(glyphBox.height * 10) / 10;
    const key = `${active.id}:${x}:${y}:${w}:${h}`;
    const first = !grid.classList.contains('is-pill-ready');
    // WhatsApp-style: the chip appears on the tapped tab. It does not travel across the bar.
    const still = true;
    if (!opts.force && key === _navPillKey && !first) return;
    _navPillKey = key;
    if (still) grid.classList.add('is-pill-still');
    pill.style.width = `${w}px`;
    pill.style.height = `${h}px`;
    pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    pill.style.removeProperty('opacity');
    grid.classList.add('is-pill-ready');
    if (still) {
        requestAnimationFrame(() => {
            grid.classList.remove('is-pill-still');
        });
    }
}

function bindBottomNavPillWatch() {
    if (_navPillWatch || typeof window === 'undefined') return;
    const nav = document.getElementById('bottom-nav');
    const grid = document.getElementById('bottom-nav-grid');
    if (!nav || !grid) return;
    _navPillWatch = true;
    const remeasure = () => {
        const active = document.querySelector('#bottom-nav-grid .bottom-nav-item.is-active');
        const sameTab = !!(active && _navPillKey.startsWith(`${active.id}:`));
        glideBottomNavPill({ instant: sameTab, force: true });
    };
    if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => requestAnimationFrame(remeasure));
        ro.observe(grid);
        grid.querySelectorAll('.nt-nav-glyph').forEach((el) => ro.observe(el));
    }
    window.addEventListener('resize', remeasure);
    window.addEventListener('orientationchange', remeasure);
    if (typeof MutationObserver !== 'undefined') {
        const mo = new MutationObserver(() => requestAnimationFrame(remeasure));
        mo.observe(nav, { attributes: true, attributeFilter: ['class', 'aria-hidden'] });
        // is-active is painted by syncBottomNavActive, which already glides.
        // Watching class here would snap the pill and cancel that glide.
        grid.querySelectorAll('.bottom-nav-item').forEach((el) => {
            mo.observe(el, { attributes: true, attributeFilter: ['hidden', 'aria-hidden'] });
        });
    }
}

function toggleThumbFromEvent(target) {
    if (!target || target.nodeType !== 1) return null;
    if (target.classList?.contains('toggle-checkbox')) return target;
    const labelled = target.closest?.('label[for]');
    if (labelled?.htmlFor) {
        const byId = document.getElementById(labelled.htmlFor);
        if (byId?.classList?.contains('toggle-checkbox')) return byId;
    }
    const wrap = target.closest?.('label, .relative, button');
    return wrap?.querySelector?.('.toggle-checkbox') || null;
}

function clearTogglePress() {
    document.querySelectorAll('.toggle-checkbox.is-pressed').forEach((el) => {
        el.classList.remove('is-pressed');
    });
}

/** Squash the thumb on press, stretch it while it travels, then round it out. */
export function bindToggleSquash() {
    if (typeof document === 'undefined' || document.documentElement.dataset.ntToggleSquash === '1') return;
    document.documentElement.dataset.ntToggleSquash = '1';
    document.addEventListener('pointerdown', (event) => {
        const thumb = toggleThumbFromEvent(event.target);
        if (!thumb || thumb.disabled) return;
        thumb.classList.add('is-pressed');
    }, true);
    document.addEventListener('pointerup', clearTogglePress, true);
    document.addEventListener('pointercancel', clearTogglePress, true);
    document.addEventListener('keydown', (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        const thumb = toggleThumbFromEvent(event.target);
        if (!thumb || thumb.disabled) return;
        thumb.classList.add('is-pressed');
    }, true);
    document.addEventListener('keyup', (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        clearTogglePress();
    }, true);
    document.addEventListener('change', (event) => {
        const thumb = event.target;
        if (!thumb?.classList?.contains('toggle-checkbox')) return;
        thumb.classList.remove('is-pressed');
        if (prefersReducedMotion()) return;
        thumb.classList.add('is-traveling');
        window.clearTimeout(thumb._ntSquashTimer);
        thumb._ntSquashTimer = window.setTimeout(() => {
            thumb.classList.remove('is-traveling');
        }, 180);
    }, true);
}

/**
 * Auto-open service alerts / public-holiday notices only on the home board:
 * app stabilized, a route already selected, Next Train or Trip Planner tab,
 * and no blocking overlay (welcome, route picker, map sheet, community, Dev Mode, …).
 */
export function canAutoOpenHomeNotices() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    if (!isSettledForAutoNotices()) return false;

    const routeId = typeof $currentRouteId?.get === 'function' ? $currentRouteId.get() : null;
    if (!routeId) return false;

    if (safeStorage.getItem('welcomeSeen') !== 'true') return false;
    const welcome = document.getElementById('welcome-modal');
    if (welcome && !welcome.classList.contains('hidden')) return false;

    const tab = safeStorage.getItem('activeTab') || 'next-train';
    if (tab !== 'next-train' && tab !== 'trip-planner') return false;

    const hash = (location.hash || '').toLowerCase();
    const homeHashes = new Set(['', '#home', '#planner', '#planner-results']);
    if (hash && !homeHashes.has(hash)) return false;

    const sheet = document.getElementById('nt-inapp-sheet');
    if (sheet && !sheet.classList.contains('hidden') && sheet.classList.contains('flex')) return false;

    const alerts = document.getElementById('alerts-channel');
    if (alerts && !alerts.classList.contains('hidden')) return false;

    // Sidenav / any modal already owns the screen — don't stack auto-popups.
    if (document.body.classList.contains('sidenav-open')) return false;
    if (document.body.classList.contains('modal-active')) return false;

    return true;
}

/** Debounced nudge so deferred auto-notices fire once the user lands on a home tab. */
let _homeNoticeNudgeTimer = 0;
export function nudgeHomeAutoNotices() {
    if (typeof window === 'undefined') return;
    if (_homeNoticeNudgeTimer) clearTimeout(_homeNoticeNudgeTimer);
    _homeNoticeNudgeTimer = setTimeout(() => {
        _homeNoticeNudgeTimer = 0;
        whenSettledForAutoNotices(() => {
            if (!canAutoOpenHomeNotices()) return;
            try { window.checkServiceAlerts?.(); } catch { /* ignore */ }
            try { window.maybeShowHolidayNotice?.(); } catch { /* ignore */ }
        });
    }, 450);
}

/** Hide the bottom bar in full-screen sheets (sidenav Network Map). */
export function setImmersiveChrome(on) {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('nt-immersive', !!on);
    if (on) {
        const bottomNav = document.getElementById('bottom-nav');
        if (!bottomNav) return;
        bottomNav.classList.add('hidden');
        bottomNav.setAttribute('aria-hidden', 'true');
        return;
    }
    // Respect welcomeSeen / nt-onboarding — do not force-show during Welcome.
    import('./prefs.js').then(({ applyNavChrome }) => applyNavChrome()).catch(() => {
        const bottomNav = document.getElementById('bottom-nav');
        if (!bottomNav) return;
        bottomNav.classList.remove('hidden');
        bottomNav.setAttribute('aria-hidden', 'false');
    });
}

/** Community sheets belong to that tab. Leaving it hides reactions and the account card. */
function dismissCommunityTabSheets() {
    const tray = document.getElementById('community-reaction-sheet');
    if (tray) {
        tray.classList.add('hidden');
        tray.style.zIndex = '';
    }
    hideFixedModal('community-reactions-modal');
    hideFixedModal('community-attach-modal');
    const profileCard = document.getElementById('community-profile-card');
    const profileSheet = profileCard?.querySelector('[data-sheet-card]');
    if (profileSheet) profileSheet.style.transform = '';
    hideFixedModal('community-profile-card');
    if (location.hash === '#community-reactions') {
        try { history.replaceState(history.state || { tab: 'community' }, '', '#community'); } catch { /* ignore */ }
    }
}

export function switchTab(tab, opts = null) {
    if (typeof document === 'undefined') return;
    try { window.Admin?.hideInboxReactionPicker?.(); } catch { /* feedback tray is optional */ }

    if (tab === 'map' && !canOpenTrackingMap()) tab = 'next-train';
    if (tab !== 'next-train') cancelPendingGridOpenFromUi();
    if (tab === 'community' && !isAdminAuthed() && !canAccessPilotSurface('community')) {
        tab = 'next-train';
    }

    if (document.body.classList.contains('sidenav-open') && typeof window.closeAppHub === 'function') {
        window.closeAppHub(true);
    }

    // A shared trip, message, or alert stays up until they leave it.
    if (holdLeaveForWelcome(tab)) return;

    const prev = safeStorage.getItem('activeTab') || 'next-train';
    if (tab !== 'community' && prev === 'community') dismissCommunityTabSheets();

    if (tab === 'trip-planner') {
        if (location.hash !== '#planner' && location.hash !== '#planner-results') {
            history.pushState({ tab: 'planner' }, '', '#planner');
        }
    } else if (tab === 'map') {
        if (location.hash !== '#map') {
            history.pushState({ tab: 'map' }, '', '#map');
        }
    } else if (tab === 'community') {
        if (location.hash !== '#community' && !location.hash.startsWith('#community/')) {
            history.pushState({ tab: 'community' }, '', '#community');
        }
    } else if (location.hash !== '#home' && location.hash !== '') {
        // Legal / fare hashes must survive the home tab paint. Replacing
        // #privacy with #home is why Meta and cold links landed on the board.
        const keepHash = location.hash === '#privacy'
            || location.hash === '#terms'
            || location.hash === '#legal'
            || location.hash === '#fare'
            || location.hash === '#account'
            || location.hash === '#alerts'
            || location.hash.startsWith('#alerts/')
            || isAccountSheetHash(location.hash);
        if (!keepHash) {
            history.replaceState({ tab: 'next-train' }, '', '#home');
        }
    }

    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view-section').forEach(v => v.classList.remove('active'));

    let targetBtn;
    if (tab === 'next-train') {
        targetBtn = document.getElementById('tab-next-train');
        document.getElementById('view-next-train')?.classList.add('active');
    } else if (tab === 'map') {
        targetBtn = document.getElementById('tab-map');
        document.getElementById('view-map')?.classList.add('active');
    } else if (tab === 'community') {
        targetBtn = document.getElementById('tab-community');
        document.getElementById('view-community')?.classList.add('active');
    } else {
        targetBtn = document.getElementById('tab-trip-planner');
        document.getElementById('view-trip-planner')?.classList.add('active');
    }

    if (targetBtn) {
        targetBtn.classList.add('active');
        setTimeout(() => moveTabIndicator(targetBtn), 50);
    }
    document.getElementById('tab-next-train')?.setAttribute('aria-selected', tab === 'next-train' ? 'true' : 'false');
    document.getElementById('tab-trip-planner')?.setAttribute('aria-selected', tab === 'trip-planner' ? 'true' : 'false');
    document.getElementById('tab-map')?.setAttribute('aria-selected', tab === 'map' ? 'true' : 'false');
    document.getElementById('tab-community')?.setAttribute('aria-selected', tab === 'community' ? 'true' : 'false');
    safeStorage.setItem('activeTab', tab);
    syncBottomNavActive(tab);

    // Presence only while Community is visible. Bind first so a cold Community
    // tab (before hub idle-import) still has click handlers.
    if (tab === 'community') {
        const cachedOpen = typeof window.parkCommunityOpen === 'function' && window.parkCommunityOpen();
        if (!cachedOpen) {
            document.querySelector('#view-community .community-feed-scroll')?.classList.add('is-parking');
            document.getElementById('community-feed-loading')?.classList.remove('hidden');
        }
        import('./community.js').then((m) => {
            m.bindCommunityUi?.();
            m.openRouteCommunity?.();
        }).catch(() => {});
    } else if (prev === 'community') {
        import('./community.js').then((m) => m.leaveCommunityRoom?.()).catch(() => {});
    }

    // Map tab: load iframe + handshake
    if (tab === 'map') {
        import('./map-tab.js').then((m) => m.activateMapTab?.()).catch(() => {});
    } else if (prev === 'map') {
        if (isLiveTrainFollowActive()) clearLiveTrainFollow();
        import('./map-tab.js').then((m) => m.deactivateMapTab?.()).catch(() => {});
    }

    // Alerts / holiday notices deferred while off home tabs should fire on return.
    if (tab === 'next-train' || tab === 'trip-planner') {
        nudgeHomeAutoNotices();
    }
    try {
        window.dispatchEvent(new CustomEvent('nt-tab-changed', { detail: { tab } }));
    } catch { /* ignore */ }

    let linkSurface = '';
    try { linkSurface = sessionStorage.getItem('nt_deeplink_surface') || ''; } catch { /* ignore */ }
    const leftLink = (linkSurface === 'community' && prev === 'community' && tab !== 'community')
        || (linkSurface === 'map' && prev === 'map' && tab !== 'map')
        || (linkSurface === 'planner' && prev === 'trip-planner' && tab !== 'trip-planner')
        || (linkSurface === 'home' && prev === 'next-train' && tab !== 'next-train');
    if (leftLink) {
        import('./deeplink.js').then((m) => m.finishDeeplinkVisit?.()).catch(() => {});
    }
}

export function initTabIndicator() {
    if (typeof document === 'undefined') return;
    const tabNext = document.getElementById('tab-next-train');
    if (!tabNext) return;
    const container = tabNext.parentElement;
    if (!container) return;
    container.classList.add('relative');

    const updateIndicator = () => {
        const currentActive = document.querySelector('.tab-btn.active') || document.getElementById('tab-next-train');
        if (currentActive) moveTabIndicator(currentActive);
    };

    if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => requestAnimationFrame(updateIndicator));
        ro.observe(container);
    } else {
        requestAnimationFrame(() => setTimeout(updateIndicator, 150));
    }
    window.addEventListener('resize', updateIndicator);
    requestAnimationFrame(updateIndicator);
    if (!window.__ntNavViewWatch && typeof MutationObserver !== 'undefined') {
        window.__ntNavViewWatch = true;
        const watch = () => {
            if (document.getElementById('app-scroll')?.classList.contains('is-tab-swiping')) return;
            syncBottomNavActive();
        };
        const mo = new MutationObserver(watch);
        document.querySelectorAll('.view-section').forEach((el) => {
            mo.observe(el, { attributes: true, attributeFilter: ['class'] });
        });
    }
}

function swipeTabOrder() {
    const order = ['next-train', 'trip-planner'];
    const mapBtn = document.getElementById('bottom-nav-map');
    const communityBtn = document.getElementById('bottom-nav-community');
    if (mapBtn && !mapBtn.classList.contains('hidden')) order.push('map');
    const communityShown = document.documentElement.getAttribute('data-pilot-community') === '1'
        || (isAdminAuthed() && !communityBtn?.classList.contains('hidden'));
    if (communityBtn && communityShown) order.push('community');
    return order;
}

function swipeViewId(tab) {
    if (tab === 'next-train') return 'view-next-train';
    if (tab === 'map') return 'view-map';
    if (tab === 'community') return 'view-community';
    return 'view-trip-planner';
}

export function setupSwipeNavigation() {
    if (typeof document === 'undefined') return;
    let touchStartX = 0;
    let touchStartY = 0;
    let lastX = 0;
    let lastT = 0;
    let tracking = false;
    let horizontal = false;
    let swipeIgnore = false;
    let peer = null;
    let current = null;
    let direction = 0;
    let edgeForward = false;
    const contentArea = document.getElementById('main-content');
    const scroller = document.getElementById('app-scroll');
    if (!contentArea || !scroller) return;

    const swipeBlocked = () => {
        const mapModal = document.getElementById('map-modal');
        const tripMapModal = document.getElementById('trip-map-modal');
        if (document.documentElement.classList.contains('nt-full-overlay')) return true;
        if (document.querySelector('div[id$="-modal"].fixed:not(.hidden)')) return true;
        return document.body.classList.contains('sidenav-open') ||
            (mapModal && !mapModal.classList.contains('hidden')) ||
            (tripMapModal && !tripMapModal.classList.contains('hidden'));
    };

    const swipeIgnoreFrom = (target) => !!target?.closest?.(
        'input, textarea, select, [contenteditable="true"], #account-modal, .community-post-row, #community-reaction-sheet, #community-reactions-modal, #community-route-list, #community-composer-shell, #community-reply-bar, #map-tab-frame, .map-tab-pane, iframe'
    );

    const clearSwipe = () => {
        scroller.classList.remove('is-tab-swiping');
        [current, peer].forEach((el) => {
            if (!el) return;
            el.classList.remove('is-swipe-current', 'is-swipe-peer');
            el.style.transform = '';
            el.style.transition = '';
            el.style.top = '';
            el.style.height = '';
        });
        peer = null;
        current = null;
        direction = 0;
        horizontal = false;
        tracking = false;
        edgeForward = false;
        syncBottomNavActive(safeStorage.getItem('activeTab') || 'next-train');
    };

    const placePeer = (dx, animate) => {
        if (!current || !peer) return;
        const width = current.offsetWidth || scroller.clientWidth || 1;
        peer.style.top = `${current.offsetTop}px`;
        peer.style.height = `${current.offsetHeight}px`;
        const transition = animate ? 'transform 0.22s ease' : 'none';
        current.style.transition = transition;
        peer.style.transition = transition;
        current.style.transform = `translateX(${dx}px)`;
        peer.style.transform = `translateX(${dx + (direction * width)}px)`;
        const order = swipeTabOrder();
        const cur = safeStorage.getItem('activeTab') || 'next-train';
        const safeCur = order.includes(cur) ? cur : 'next-train';
        const next = order[Math.max(0, order.indexOf(safeCur)) + direction];
        const passed = Math.abs(dx) > width * 0.2;
        syncBottomNavActive(passed && next ? next : safeCur);
    };

    contentArea.addEventListener('touchstart', (e) => {
        if (swipeBlocked() || e.touches.length !== 1) return;
        swipeIgnore = swipeIgnoreFrom(e.target);
        if (swipeIgnore) return;
        clearSwipe();
        tracking = true;
        horizontal = false;
        touchStartX = e.touches[0].screenX;
        touchStartY = e.touches[0].screenY;
        lastX = touchStartX;
        lastT = Date.now();
    }, { passive: true });

    contentArea.addEventListener('touchmove', (e) => {
        if (!tracking || swipeIgnore || swipeBlocked() || e.touches.length !== 1) return;
        const x = e.touches[0].screenX;
        const y = e.touches[0].screenY;
        const dx = x - touchStartX;
        const dy = y - touchStartY;
        lastX = x;
        lastT = Date.now();
        if (!horizontal) {
            if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
            if (Math.abs(dy) > Math.abs(dx)) {
                tracking = false;
                return;
            }
            horizontal = true;
            const order = swipeTabOrder();
            const cur = safeStorage.getItem('activeTab') || 'next-train';
            const safeCur = order.includes(cur) ? cur : 'next-train';
            const idx = Math.max(0, order.indexOf(safeCur));
            direction = dx < 0 ? 1 : -1;
            const nextIdx = idx + direction;
            if (nextIdx < 0 || nextIdx >= order.length) {
                edgeForward = direction > 0 && Math.abs(dx) > 24;
                tracking = false;
                horizontal = false;
                return;
            }
            current = document.getElementById(swipeViewId(safeCur));
            peer = document.getElementById(swipeViewId(order[nextIdx]));
            if (!current || !peer) {
                tracking = false;
                return;
            }
            scroller.classList.add('is-tab-swiping');
            current.classList.add('is-swipe-current');
            peer.classList.add('is-swipe-peer');
        }
        if (!horizontal) return;
        if (e.cancelable) e.preventDefault();
        const width = current?.offsetWidth || 1;
        const clamped = Math.max(-width, Math.min(width, dx));
        placePeer(clamped);
    }, { passive: false });

    const finish = (e) => {
        const endX = e.changedTouches?.[0]?.screenX ?? lastX;
        const dx = endX - touchStartX;
        if (edgeForward && dx < -50 && !horizontal) {
            edgeForward = false;
            tracking = false;
            if (!holdLeaveForWelcome('options')) {
                import('./hub.js').then((m) => m.openAppHub?.()).catch(() => {});
            }
            return;
        }
        if (!tracking || swipeIgnore) {
            tracking = false;
            return;
        }
        const width = current?.offsetWidth || scroller.clientWidth || 1;
        const dt = Math.max(1, Date.now() - lastT);
        const velocity = (endX - lastX) / dt;
        const commit = horizontal && (Math.abs(dx) > width * 0.28 || Math.abs(velocity) > 0.45);
        if (!commit || !peer || !current) {
            if (horizontal && current && peer) {
                placePeer(0, true);
                const done = () => clearSwipe();
                current.addEventListener('transitionend', done, { once: true });
                setTimeout(done, 260);
            } else {
                clearSwipe();
            }
            return;
        }
        const order = swipeTabOrder();
        const cur = safeStorage.getItem('activeTab') || 'next-train';
        const safeCur = order.includes(cur) ? cur : 'next-train';
        const idx = Math.max(0, order.indexOf(safeCur));
        const nextTab = order[idx + direction];
        current.style.transition = 'transform 0.2s ease';
        peer.style.transition = 'transform 0.2s ease';
        const end = direction < 0 ? width : -width;
        current.style.transform = `translateX(${end}px)`;
        peer.style.transform = 'translateX(0px)';
        let settled = false;
        const settle = () => {
            if (settled) return;
            settled = true;
            if (nextTab) switchTab(nextTab);
            clearSwipe();
        };
        peer.addEventListener('transitionend', settle, { once: true });
        setTimeout(settle, 240);
        tracking = false;
        horizontal = false;
    };

    contentArea.addEventListener('touchend', finish, { passive: true });
    contentArea.addEventListener('touchcancel', () => {
        if (horizontal && current && peer) {
            placePeer(0, true);
            setTimeout(clearSwipe, 240);
        } else {
            clearSwipe();
        }
    }, { passive: true });
}

/**
 * @param {'privacy'|'terms'} type
 * @param {{ fromHash?: boolean }} [opts] fromHash: hash already set (cold link / alias normalize)
 */
export function openLegal(type, opts = {}) {
    if (typeof document === 'undefined') return;
    const titleEl = document.getElementById('legal-modal-title');
    const contentEl = document.getElementById('legal-modal-content');
    if (!contentEl) return;

    const resolved = type === 'terms' ? 'terms' : 'privacy';
    if (resolved === 'privacy') {
        if (titleEl) titleEl.textContent = 'Privacy Policy';
        contentEl.innerHTML = LEGAL_TEXTS.privacy;
    } else {
        if (titleEl) titleEl.textContent = 'Terms of Use';
        contentEl.innerHTML = LEGAL_TEXTS.terms;
    }

    const targetHash = legalHashForType(resolved);
    try {
        if (location.hash === '#legal') {
            history.replaceState({ modal: 'legal-modal', legal: resolved }, '', targetHash);
        } else if (!opts.fromHash && location.hash !== targetHash) {
            history.pushState({ modal: 'legal-modal', legal: resolved }, '', targetHash);
        }
    } catch { /* ignore */ }

    openSmoothModal('legal-modal');
    trackAnalyticsEvent('view_legal_doc', { doc: resolved });
}

export function bindPlannerShellModals() {
    if (typeof document === 'undefined') return;

    const closeHelp = () => closeSmoothModal('help-modal');
    document.getElementById('close-help-btn')?.addEventListener('click', closeHelp);
    document.getElementById('close-help-btn-2')?.addEventListener('click', closeHelp);

    const closeLegal = () => closeSmoothModal('legal-modal');
    document.getElementById('close-legal-btn')?.addEventListener('click', closeLegal);
    document.getElementById('close-legal-btn-2')?.addEventListener('click', closeLegal);

    document.querySelectorAll('.planner-legal-link').forEach((btn) => {
        btn.addEventListener('click', () => {
            const type = btn.getAttribute('data-legal') || 'terms';
            openLegal(type);
        });
    });
}

/**
 * Show the bottom offline toast with auto-dismiss.
 * @param {number} minIntervalMs
 * @param {'offline'|'liefi'|'weak'} [mode]
 */
export function showOfflineToast(minIntervalMs = 0, mode = 'offline') {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    // Product: only true-offline toast chrome (no liefi / weak variants)
    if (mode !== 'offline') return;
    const offlineToast = document.getElementById('offline-toast');
    if (!offlineToast) return;

    const now = Date.now();
    if (minIntervalMs > 0) {
        const last = window._lastOfflineToastTime || 0;
        if (now - last < minIntervalMs) return;
        window._lastOfflineToastTime = now;
    }

    offlineToast.classList.remove('pointer-events-none');
    offlineToast.classList.add('pointer-events-auto');
    const col = offlineToast.querySelector('.flex.flex-col') || offlineToast.lastElementChild;
    if (col) {
        // Offline-only chrome (no liefi/weak alternate banners/toasts)
        col.innerHTML = `
            <span class="text-sm font-bold tracking-wide">You are offline.</span>
            <span class="text-[10px] text-gray-300 leading-snug">Pull down to refresh when signal returns.</span>
        `;
    }

    offlineToast.classList.remove('translate-y-[150%]', 'opacity-0');
    if (window._lieFiToastTimeout) clearTimeout(window._lieFiToastTimeout);
    window._lieFiToastTimeout = setTimeout(() => {
        offlineToast.classList.add('translate-y-[150%]', 'opacity-0');
    }, 7000);
}

export function hideOfflineToast() {
    if (typeof document === 'undefined') return;
    const offlineToast = document.getElementById('offline-toast');
    if (offlineToast) offlineToast.classList.add('translate-y-[150%]', 'opacity-0');
}

/** Only paint offline chrome after the app is visible and still offline. */
const OFFLINE_CHROME_HOLD_MS = 4000;
const OFFLINE_CHROME_AUTO_HIDE_MS = 7000;
/** After a show/dismiss, require this much sustained online before another paint. */
const OFFLINE_CHROME_RESHOW_ONLINE_MS = 300_000;
/** Hard floor between paints even if the episode flag was cleared early. */
const OFFLINE_CHROME_MIN_PAINT_GAP_MS = 300_000;
const OFFLINE_CHROME_CONFIRM_MS = 2000;
let _offlineChromeTimer = null;
let _offlineChromeHideTimer = null;
let _offlineChromeReshowTimer = null;
let _offlineChromeBound = false;
let _offlineChromeConfirming = false;
let _offlineChromeLastPaintAt = 0;

function offlineDock() {
    return typeof document !== 'undefined' ? document.getElementById('offline-wrapper') : null;
}

function clearOfflineChromeTimers() {
    if (_offlineChromeTimer) {
        clearTimeout(_offlineChromeTimer);
        _offlineChromeTimer = null;
    }
    if (_offlineChromeHideTimer) {
        clearTimeout(_offlineChromeHideTimer);
        _offlineChromeHideTimer = null;
    }
}

function cancelOfflineChromeReshow() {
    if (_offlineChromeReshowTimer) {
        clearTimeout(_offlineChromeReshowTimer);
        _offlineChromeReshowTimer = null;
    }
}

/** Mark this offline episode handled so flaps cannot re-queue the dock. */
function markOfflineChromeEpisodeHandled() {
    if (typeof window !== 'undefined') window._hasShownOfflineToast = true;
}

function offlineChromePaintGapOpen() {
    if (!_offlineChromeLastPaintAt) return true;
    return Date.now() - _offlineChromeLastPaintAt >= OFFLINE_CHROME_MIN_PAINT_GAP_MS;
}

/** Clear the once-per-episode flag only after sustained online (not radio flaps). */
function armOfflineChromeReshow() {
    if (typeof window === 'undefined') return;
    cancelOfflineChromeReshow();
    _offlineChromeReshowTimer = setTimeout(() => {
        _offlineChromeReshowTimer = null;
        if (typeof navigator !== 'undefined' && navigator.onLine) {
            window._hasShownOfflineToast = false;
        }
    }, OFFLINE_CHROME_RESHOW_ONLINE_MS);
}

/**
 * Any HTTP response (including 403/5xx) means a path to the public internet
 * exists. Campus firewalls often blackhole workers.dev while GitHub / Firebase
 * still answer — do not paint "You are offline" in that case.
 */
async function probeReachabilityUrl(url, timeoutMs = OFFLINE_CHROME_CONFIRM_MS, parentSignal) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onParent = () => controller.abort();
    if (parentSignal) {
        if (parentSignal.aborted) controller.abort();
        else parentSignal.addEventListener('abort', onParent, { once: true });
    }
    try {
        await fetch(url, { signal: controller.signal, cache: 'no-store' });
        return true;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', onParent);
    }
}

/**
 * navigator.onLine flaps on slow/flaky mobile radios and captive campus Wi‑Fi.
 * Confirm the tab is still marked offline and that several public endpoints
 * cannot get through before painting "You are offline."
 */
async function confirmBrowserOffline() {
    if (typeof document === 'undefined' || typeof navigator === 'undefined') return false;
    if (document.visibilityState !== 'visible' || navigator.onLine) return false;
    const stamp = Date.now();
    const probes = [
        `https://cache.nexttrain.co.za/schedules/easterncape.json?offlineChrome=${stamp}`,
        `https://nexttrain-cache.enock.workers.dev/schedules/easterncape.json?offlineChrome=${stamp}`,
        `https://metrorail-next-train-default-rtdb.firebaseio.com/.json?shallow=true&offlineChrome=${stamp}`,
        `https://nexttrain.co.za/app-version.json?offlineChrome=${stamp}`,
    ];
    try { console.log('NT OfflineChrome: confirm start (OS offline, visible tab)'); } catch { /* ignore */ }
    const stopProbes = new AbortController();
    const answered = await new Promise((resolve) => {
        let pending = probes.length;
        let settled = false;
        const finish = (value) => {
            if (settled) return;
            settled = true;
            stopProbes.abort();
            resolve(value);
        };
        for (const url of probes) {
            let host = url;
            try { host = new URL(url).hostname; } catch { /* ignore */ }
            probeReachabilityUrl(url, OFFLINE_CHROME_CONFIRM_MS, stopProbes.signal).then((ok) => {
                pending -= 1;
                if (document.visibilityState !== 'visible' || navigator.onLine) {
                    finish(false);
                    return;
                }
                if (ok) {
                    try { console.log(`NT OfflineChrome: ${host} answered — not painting offline dock`); } catch { /* ignore */ }
                    finish(false);
                    return;
                }
                try { console.warn(`NT OfflineChrome: ${host} failed`); } catch { /* ignore */ }
                if (pending === 0) finish(true);
            }).catch(() => {
                pending -= 1;
                if (pending === 0) finish(true);
            });
        }
    });
    if (!answered) return false;
    const really = document.visibilityState === 'visible' && !navigator.onLine;
    try {
        console.warn(`NT OfflineChrome: all probes failed → paint=${really}`);
    } catch { /* ignore */ }
    return really;
}

function paintOfflineChromeDock() {
    const wrap = offlineDock();
    if (wrap) wrap.classList.remove('hidden');
    const oi = document.getElementById('offline-indicator');
    if (oi) {
        oi.style.removeProperty('display');
        oi.dataset.struggleUi = '1';
    }
    markOfflineChromeEpisodeHandled();
    _offlineChromeLastPaintAt = Date.now();
    if (_offlineChromeHideTimer) clearTimeout(_offlineChromeHideTimer);
    _offlineChromeHideTimer = setTimeout(() => {
        _offlineChromeHideTimer = null;
        hideOfflineChrome({ dismissed: true });
    }, OFFLINE_CHROME_AUTO_HIDE_MS);
}

export function hideOfflineChrome(opts = {}) {
    clearOfflineChromeTimers();
    hideOfflineToast();
    const wrap = offlineDock();
    if (wrap) wrap.classList.add('hidden');
    const oi = typeof document !== 'undefined' ? document.getElementById('offline-indicator') : null;
    if (oi) {
        oi.style.removeProperty('display');
        delete oi.dataset.struggleUi;
    }
    if (opts.dismissed) markOfflineChromeEpisodeHandled();
    // Offline chrome clears the maintenance strip. Put it back once the phone is online again.
    if (typeof navigator !== 'undefined' && navigator.onLine && typeof document !== 'undefined' && !document.getElementById('maintenance-banner')) {
        try { checkMaintenanceStatus(); } catch { /* ignore */ }
    }
}

export function scheduleOfflineChrome() {
    if (typeof document === 'undefined' || typeof navigator === 'undefined') return;
    if (document.visibilityState !== 'visible' || navigator.onLine) {
        hideOfflineChrome();
        return;
    }
    // A new offline episode while the reshow arm is pending keeps the dismiss.
    cancelOfflineChromeReshow();
    if (typeof window !== 'undefined' && window._hasShownOfflineToast) return;
    if (!offlineChromePaintGapOpen()) return;
    if (_offlineChromeTimer || _offlineChromeConfirming) return;
    _offlineChromeTimer = setTimeout(() => {
        _offlineChromeTimer = null;
        if (document.visibilityState !== 'visible' || navigator.onLine) return;
        if (window._hasShownOfflineToast) return;
        if (!offlineChromePaintGapOpen()) return;
        // Consume the episode before probes so radio flaps / failed confirms
        // cannot re-queue "You are offline" every few seconds on mobile data.
        markOfflineChromeEpisodeHandled();
        _offlineChromeConfirming = true;
        confirmBrowserOffline().then((reallyOffline) => {
            _offlineChromeConfirming = false;
            if (!reallyOffline) return;
            if (document.visibilityState !== 'visible' || navigator.onLine) return;
            if (!offlineChromePaintGapOpen()) return;
            paintOfflineChromeDock();
        }).catch(() => {
            _offlineChromeConfirming = false;
        });
    }, OFFLINE_CHROME_HOLD_MS);
}

export function bindOfflineChrome() {
    if (_offlineChromeBound || typeof window === 'undefined') return;
    _offlineChromeBound = true;
    window.addEventListener('offline', () => {
        cancelOfflineChromeReshow();
        scheduleOfflineChrome();
    });
    window.addEventListener('online', () => {
        hideOfflineChrome();
        armOfflineChromeReshow();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') hideOfflineChrome();
        else scheduleOfflineChrome();
    });
    document.addEventListener('click', (e) => {
        const el = e.target instanceof Element ? e.target : e.target?.parentElement;
        if (!el) return;
        if (el.closest('#offline-refresh-btn')) {
            e.preventDefault();
            e.stopPropagation();
            try { window.location.reload(); } catch { /* ignore */ }
            return;
        }
        if (el.closest('#offline-dismiss-btn')) {
            e.preventDefault();
            e.stopPropagation();
            hideOfflineChrome({ dismissed: true });
        }
    });
    scheduleOfflineChrome();
}

/**
 * Yellow hazard strip from Firebase config/maintenance.json.
 *
 * Supported shapes:
 * - Legacy boolean: true
 * - Legacy flat: { active, message, regions?, routes?, expiresAt?, url? }
 * - Multi-item: { active, items: { id: { active, message, regions?, routes?, expiresAt?, url? } } }
 *
 * Client shows at most one strip: most specific match wins (route > region > network).
 * Root active: false pauses all items.
 * An optional url makes that strip clickable. A Next Train link opens that page.
 * Any other http(s) link asks before leaving Next Train.
 */

const NEXT_TRAIN_LINK_HOSTS = new Set([
    'nexttrain.co.za',
    'www.nexttrain.co.za',
    'lab.nexttrain.co.za',
]);

/** Keep http(s) and in-app paths. Drop javascript:, data:, and anything else. */
export function normalizeMaintenanceUrl(raw) {
    let text = String(raw || '').trim();
    if (!text) return '';
    if (text.startsWith('/') && !text.startsWith('//')) return text;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) text = `https://${text}`;
    try {
        const base = (typeof location !== 'undefined' && location.href) ? location.href : 'https://nexttrain.co.za/';
        const parsed = new URL(text, base);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return parsed.href;
    } catch {
        return '';
    }
}

/** Next Train pages load at once. Other hosts are outbound. */
export function isNextTrainMaintenanceUrl(raw) {
    const href = normalizeMaintenanceUrl(raw);
    if (!href) return false;
    if (href.startsWith('/') && !href.startsWith('//')) return true;
    try {
        const parsed = new URL(href);
        const host = parsed.hostname.toLowerCase();
        if (NEXT_TRAIN_LINK_HOSTS.has(host) || host.endsWith('.nexttrain.co.za')) return true;
        if (typeof location !== 'undefined' && host && host === String(location.hostname || '').toLowerCase()) return true;
        return false;
    } catch {
        return false;
    }
}

function clearMaintenanceBanner() {
    const banner = document.getElementById('maintenance-banner');
    if (banner) banner.remove();
    document.getElementById('app-header')?.classList.remove('nt-maint-active');
}

function normalizeMaintScopeList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((v) => String(v || '').trim()).filter(Boolean);
}

/** Expand payload into a flat list of banner items (legacy → one synthetic item). */
export function listMaintenanceItems(maintData) {
    if (maintData === true) {
        return [{ id: '_legacy', active: true, message: 'MAINTENANCE IN PROGRESS', regions: [], routes: [], expiresAt: null, url: '' }];
    }
    if (!maintData || typeof maintData !== 'object') return [];

    const itemsObj = maintData.items;
    if (itemsObj && typeof itemsObj === 'object' && !Array.isArray(itemsObj)) {
        return Object.keys(itemsObj).map((key) => {
            const it = itemsObj[key] || {};
            return {
                id: String(it.id || key),
                active: it.active !== false,
                message: String(it.message || '').trim(),
                icon: it.icon || '',
                tone: it.tone || '',
                url: normalizeMaintenanceUrl(it.url || it.link),
                regions: normalizeMaintScopeList(it.regions).map((r) => r.toUpperCase()),
                routes: normalizeMaintScopeList(it.routes),
                expiresAt: it.expiresAt ? Number(it.expiresAt) : null,
                createdAt: it.createdAt || null,
                updatedAt: it.updatedAt || null,
                updatedBy: it.updatedBy || null,
            };
        });
    }

    // Flat legacy object
    return [{
        id: '_legacy',
        active: !!maintData.active,
        message: String(maintData.message || '').trim() || 'MAINTENANCE IN PROGRESS',
        icon: maintData.icon || '',
        tone: maintData.tone || '',
        url: normalizeMaintenanceUrl(maintData.url || maintData.link),
        regions: normalizeMaintScopeList(maintData.regions).map((r) => r.toUpperCase()),
        routes: normalizeMaintScopeList(maintData.routes),
        expiresAt: maintData.expiresAt ? Number(maintData.expiresAt) : null,
        createdAt: maintData.createdAt || null,
        updatedAt: maintData.updatedAt || null,
        updatedBy: maintData.updatedBy || null,
    }];
}

export function isMaintenanceItemLive(item, now = Date.now()) {
    if (!item || item.active === false) return false;
    const exp = item.expiresAt ? Number(item.expiresAt) : 0;
    if (exp > 0 && exp <= now) return false;
    return true;
}

/** Scope match for a single item (same rules as legacy flat payload). */
export function isMaintenanceItemInScope(item) {
    if (!item) return false;
    const regions = Array.isArray(item.regions) ? item.regions.map((r) => String(r).toUpperCase()) : [];
    const routes = Array.isArray(item.routes) ? item.routes.map(String) : [];
    if (!regions.length && !routes.length) return true;

    let userRegion = '';
    try { userRegion = String($userRegion.get() || '').toUpperCase(); } catch { /* ignore */ }
    if (!userRegion) {
        try { userRegion = String(safeStorage.getItem('userRegion') || '').toUpperCase(); } catch { /* ignore */ }
    }

    let userRoute = '';
    try { userRoute = String($currentRouteId.get() || '').trim(); } catch { /* ignore */ }

    const regionOk = !regions.length || (!!userRegion && regions.includes(userRegion));

    if (routes.length) {
        if (userRoute) return routes.includes(userRoute) && regionOk;
        return regions.length ? regionOk : false;
    }
    return regionOk;
}

function maintenanceSpecificityScore(item) {
    if (item?.routes?.length) return 2;
    if (item?.regions?.length) return 1;
    return 0;
}

/** Pick the single banner this device should show (or null). */
export function pickMaintenanceBanner(maintData, now = Date.now()) {
    if (maintData === true) {
        return { id: '_legacy', active: true, message: 'MAINTENANCE IN PROGRESS', regions: [], routes: [], expiresAt: null, url: '' };
    }
    if (!maintData || typeof maintData !== 'object') return null;

    // Root pause (multi-item + flat)
    if (maintData.active === false) return null;

    // Flat legacy without items: require active === true.
    // A multi-item payload can keep older root fields. Those fields must not hide a live item.
    if (!maintData.items && maintData.active !== true) return null;

    const candidates = listMaintenanceItems(maintData)
        .filter((it) => isMaintenanceItemLive(it, now) && isMaintenanceItemInScope(it));
    if (!candidates.length) return null;

    candidates.sort((a, b) => {
        const ds = maintenanceSpecificityScore(b) - maintenanceSpecificityScore(a);
        if (ds) return ds;
        const ae = a.expiresAt || Number.POSITIVE_INFINITY;
        const be = b.expiresAt || Number.POSITIVE_INFINITY;
        return ae - be;
    });
    const picked = candidates[0];
    // A payload that only stored the link on the root still opens that link
    // when the strip on screen is the same notice older apps already read.
    if (picked && !picked.url) {
        const rootUrl = normalizeMaintenanceUrl(maintData.url || maintData.link);
        const rootMessage = String(maintData.message || '').trim();
        if (rootUrl && (!rootMessage || rootMessage === picked.message)) picked.url = rootUrl;
    }
    return picked;
}

/** Whether this device should see the maintenance banner for the given payload. */
export function isMaintenanceVisibleToUser(maintData) {
    return !!pickMaintenanceBanner(maintData);
}

const MAINT_ICON_PATHS = {
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 8h.01"/>',
    bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M13.7 21a2 2 0 01-3.4 0"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h16.9a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9"/>',
};

function maintenanceIconKey(raw) {
    const key = String(raw || '').trim().toLowerCase();
    if (key === 'none' || key === 'off') return 'none';
    if (MAINT_ICON_PATHS[key]) return key;
    return 'wrench';
}

function maintenanceToneClass(raw) {
    const key = String(raw || '').trim().toLowerCase();
    if (key === 'green') return 'nt-maint-tone-green';
    if (key === 'blue') return 'nt-maint-tone-blue';
    if (key === 'red') return 'nt-maint-tone-red';
    return 'nt-maint-tone-amber';
}

function maintenanceIconHtml(iconKey) {
    if (iconKey === 'none') return '';
    const path = MAINT_ICON_PATHS[iconKey] || MAINT_ICON_PATHS.wrench;
    return `<svg class="nt-maint-wrench" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function maintenanceLinkMarkHtml() {
    return '<svg class="nt-maint-link-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
}

function applyMaintenanceBannerLink(banner, url, message) {
    if (!banner) return;
    const href = normalizeMaintenanceUrl(url);
    banner.dataset.maintUrl = href;
    if (!href) {
        banner.classList.remove('nt-maint-has-link');
        banner.setAttribute('role', 'status');
        banner.removeAttribute('tabindex');
        banner.removeAttribute('aria-label');
        return;
    }
    banner.classList.add('nt-maint-has-link');
    banner.setAttribute('role', 'button');
    banner.setAttribute('tabindex', '0');
    banner.setAttribute('aria-label', `${String(message || 'Maintenance').trim()}. Open link`);
}

function openMaintenanceBannerLink(banner) {
    const href = normalizeMaintenanceUrl(banner?.dataset?.maintUrl);
    if (!href) return;
    if (isNextTrainMaintenanceUrl(href)) {
        const target = href.startsWith('/') ? new URL(href, window.location.origin).href : href;
        window.location.assign(target);
        return;
    }
    showRedirectModal(href, 'You are about to leave Next Train.');
}

/** Scroll long maintenance copy as a marquee; keep short copy still.
 *  Speed stays constant for a long line. The duration is not capped, and it
 *  is not rewritten when the width has not changed, so a resize or a poll
 *  does not restart the loop. */
export function syncMaintenanceMarquee(banner) {
    if (!banner || typeof window === 'undefined') return;
    const marquee = banner.querySelector('.nt-maint-marquee');
    const track = banner.querySelector('.nt-maint-track');
    const label = banner.querySelector('.nt-maint-label');
    if (!marquee || !track || !label) return;
    const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    // The trailing gap is padding on each copy once the loop is running.
    // Leave it out of the overflow test so a line that fits stays still.
    const gap = banner.classList.contains('nt-maint-is-marquee')
        ? (parseFloat(window.getComputedStyle(label).paddingRight) || 0)
        : 0;
    const textWidth = Math.max(0, label.scrollWidth - gap);
    const overflow = textWidth > (marquee.clientWidth + 2);
    const want = overflow && !reduceMotion;
    if (banner.classList.contains('nt-maint-is-marquee') !== want) {
        banner.classList.toggle('nt-maint-is-marquee', want);
    }
    if (!want) {
        if (track.style.animationDuration) track.style.animationDuration = '';
        track.style.removeProperty('--nt-maint-shift');
        track.dataset.shiftPx = '';
        return;
    }
    // One copy, including the gap painted as padding. The shift is that exact
    // width, so a long line does not hitch when the loop repeats.
    const distance = Math.max(label.offsetWidth, 80);
    const prev = Number(track.dataset.shiftPx || 0);
    if (Math.abs(prev - distance) <= 2 && track.style.animationDuration) return;
    track.dataset.shiftPx = String(distance);
    track.style.setProperty('--nt-maint-shift', `-${distance}px`);
    const seconds = Math.max(8, distance / 36);
    track.style.animationDuration = `${seconds.toFixed(2)}s`;
}

export async function checkMaintenanceStatus() {
    // Maintenance is an online ops signal. Never show it while offline / Lie-Fi / captive.
    if (typeof navigator === 'undefined' || !navigator.onLine) {
        clearMaintenanceBanner();
        return;
    }
    if (typeof window !== 'undefined' && window.isLieFi) {
        clearMaintenanceBanner();
        return;
    }

    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}config/maintenance.json?t=${Date.now()}`, {
            cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) throw new Error('Captive Portal Detected');

        const maintData = await res.json();
        const existingBanner = document.getElementById('maintenance-banner');
        const picked = pickMaintenanceBanner(maintData);
        const customMessage = (picked && picked.message) ? picked.message : 'MAINTENANCE IN PROGRESS';

        if (picked) {
            // Still offline-looking? Prefer the offline badge over maintenance.
            if (!navigator.onLine || (typeof window !== 'undefined' && window.isLieFi)) {
                clearMaintenanceBanner();
                return;
            }
            const placeBanner = (banner) => {
                // In-flow strip immediately above #app-header so it scrolls away
                // with the name (not position:absolute over the title, not sticky).
                banner.removeAttribute('style');
                const toneClass = maintenanceToneClass(picked?.tone);
                const iconKey = maintenanceIconKey(picked?.icon);
                const label = escapeHTML(String(customMessage).toUpperCase());
                const linkUrl = normalizeMaintenanceUrl(picked?.url);
                const signature = `${toneClass}|${iconKey}|${label}|${linkUrl}`;
                // A poll that paints the same line used to rebuild the marquee and
                // the scroll jumped back to the start.
                const same = banner.dataset.maintSig === signature && banner.querySelector('.nt-maint-track');
                if (!same) {
                    const linkClass = linkUrl ? ' nt-maint-has-link' : '';
                    banner.className = toneClass ? `nt-maint-strip ${toneClass}${linkClass}` : `nt-maint-strip${linkClass}`;
                    banner.dataset.maintSig = signature;
                    const iconHtml = maintenanceIconHtml(iconKey);
                    const linkHtml = linkUrl ? maintenanceLinkMarkHtml() : '';
                    banner.innerHTML = `<span class="nt-maint-inner">${iconHtml}<span class="nt-maint-marquee"><span class="nt-maint-track"><span class="nt-maint-label">${label}</span><span class="nt-maint-label" aria-hidden="true">${label}</span></span></span>${linkHtml}</span>`;
                }
                applyMaintenanceBannerLink(banner, linkUrl, customMessage);
                const header = document.getElementById('app-header');
                const mainAppNode = document.getElementById('main-content');
                header?.classList.remove('nt-maint-active');
                if (header && header.parentNode) {
                    if (banner.nextElementSibling !== header) {
                        header.parentNode.insertBefore(banner, header);
                    }
                } else if (mainAppNode) {
                    if (banner.parentNode !== mainAppNode) mainAppNode.prepend(banner);
                } else if (!banner.parentNode) {
                    document.body.prepend(banner);
                }
                requestAnimationFrame(() => {
                    try { syncMaintenanceMarquee(banner); } catch { /* ignore */ }
                });
            };

            if (!existingBanner) {
                const banner = document.createElement('div');
                banner.id = 'maintenance-banner';
                placeBanner(banner);
            } else {
                placeBanner(existingBanner);
                existingBanner.style.display = '';
            }
        } else if (existingBanner) {
            clearMaintenanceBanner();
        }
    } catch (_) {
        // A blip must not wipe a strip that is already on screen. The next successful
        // read clears it when the notice is gone. Offline still clears it above.
        if (typeof navigator !== 'undefined' && !navigator.onLine) clearMaintenanceBanner();
    }
}

/** Boot + online + light poll so admin toggles appear without a full reload. */
export function bindMaintenanceBanner() {
    if (typeof window === 'undefined' || window.__ntMaintBound) return;
    window.__ntMaintBound = true;
    window.checkMaintenanceStatus = checkMaintenanceStatus;
    window.clearMaintenanceBanner = clearMaintenanceBanner;
    window.isMaintenanceVisibleToUser = isMaintenanceVisibleToUser;
    window.listMaintenanceItems = listMaintenanceItems;
    window.pickMaintenanceBanner = pickMaintenanceBanner;
    window.syncMaintenanceMarquee = syncMaintenanceMarquee;
    window.normalizeMaintenanceUrl = normalizeMaintenanceUrl;
    window.isNextTrainMaintenanceUrl = isNextTrainMaintenanceUrl;

    document.addEventListener('click', (event) => {
        const banner = event.target?.closest?.('#maintenance-banner.nt-maint-has-link');
        if (!banner) return;
        event.preventDefault();
        openMaintenanceBannerLink(banner);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const banner = event.target?.closest?.('#maintenance-banner.nt-maint-has-link');
        if (!banner || event.target !== banner) return;
        event.preventDefault();
        openMaintenanceBannerLink(banner);
    });

    checkMaintenanceStatus();
    window.addEventListener('online', () => { checkMaintenanceStatus(); });
    window.addEventListener('offline', () => { clearMaintenanceBanner(); });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkMaintenanceStatus();
    });
    window.addEventListener('resize', () => {
        const banner = document.getElementById('maintenance-banner');
        if (banner) syncMaintenanceMarquee(banner);
    }, { passive: true });
    setInterval(() => { checkMaintenanceStatus(); }, 5 * 60 * 1000);

    // Re-evaluate when the user switches region/route (scoped banners)
    try {
        $userRegion.subscribe(() => { checkMaintenanceStatus(); });
        $currentRouteId.subscribe(() => { checkMaintenanceStatus(); });
    } catch { /* store unavailable */ }
}

/** Chrome/Edge installability + WebView fallback — strict SPA ui.js parity. */
export function bindPwaInstallPrompt() {
    if (typeof window === 'undefined' || window.__ntPwaInstallBound) return;
    window.__ntPwaInstallBound = true;

    const installBtn = document.getElementById('install-app-btn');
    const installBtnPlanner = document.getElementById('install-app-btn-planner');

    const ua = navigator.userAgent || navigator.vendor || window.opera || '';
    const isWebView = (ua.indexOf('FBAN') > -1) || (ua.indexOf('FBAV') > -1) || (ua.indexOf('Instagram') > -1) || (ua.indexOf('Line') > -1);
    const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    const isAndroid = /android/i.test(ua);

    const showInstallButton = () => {
        // SPA: hide entirely for iOS WebViews
        if (isWebView && isIOS) {
            if (installBtn) installBtn.classList.add('hidden');
            if (installBtnPlanner) installBtnPlanner.classList.add('hidden');
            return;
        }

        if (installBtn) installBtn.classList.remove('hidden');
        if (installBtnPlanner) installBtnPlanner.classList.remove('hidden');

        if (isWebView) {
            const escapeIcon = `<svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>`;
            if (installBtn) {
                installBtn.innerHTML = `${escapeIcon} Open in Browser to Install`;
                installBtn.classList.replace('bg-green-500', 'bg-blue-600');
                installBtn.classList.replace('hover:bg-green-600', 'hover:bg-blue-700');
            }
            if (installBtnPlanner) {
                installBtnPlanner.innerHTML = `${escapeIcon} Open in Browser to Install`;
                installBtnPlanner.classList.replace('bg-green-500', 'bg-blue-600');
                installBtnPlanner.classList.replace('hover:bg-green-600', 'hover:bg-blue-700');
            }
        }
    };

    // Already-installed standalone session — never offer install again
    const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
    if (isStandalone) {
        if (installBtn) installBtn.classList.add('hidden');
        if (installBtnPlanner) installBtnPlanner.classList.add('hidden');
        return;
    }

    if (window.deferredInstallPrompt || window.__ntDeferredInstallPrompt || isWebView) {
        showInstallButton();
    } else {
        window.addEventListener('pwa-install-ready', () => { showInstallButton(); });
    }

    // Late prompt (SW ready after binder) — keep parity with head capture
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        window.deferredInstallPrompt = e;
        window.__ntDeferredInstallPrompt = e;
        showInstallButton();
    });

    window.addEventListener('appinstalled', () => {
        window.deferredInstallPrompt = null;
        window.__ntDeferredInstallPrompt = null;
        if (installBtn) installBtn.classList.add('hidden');
        if (installBtnPlanner) installBtnPlanner.classList.add('hidden');
        trackAnalyticsEvent('install_app_accepted', { location: 'main_view' });
    });

    const handleInstallClick = () => {
        triggerHaptic();
        trackAnalyticsEvent('install_app_click', { location: 'main_view', is_webview: isWebView });

        if (isWebView) {
            trackAnalyticsEvent('install_app_webview_click', { location: 'main_view' });
            if (isAndroid) {
                const deviceId = (() => {
                    try { return localStorage.getItem('next_train_device_id') || ''; } catch { return ''; }
                })();
                const host = location.host || 'nexttrain.co.za';
                window.location.href = `intent://${host}/?uid=${deviceId}#Intent;scheme=https;package=com.android.chrome;end;`;
            }
            return;
        }

        if (installBtn) installBtn.classList.add('hidden');
        if (installBtnPlanner) installBtnPlanner.classList.add('hidden');

        const promptEvent = window.deferredInstallPrompt || window.__ntDeferredInstallPrompt;
        if (promptEvent) {
            promptEvent.prompt();
            Promise.resolve(promptEvent.userChoice).then((choiceResult) => {
                if (choiceResult?.outcome !== 'accepted') {
                    trackAnalyticsEvent('install_app_dismissed', { location: 'main_view' });
                }
                window.deferredInstallPrompt = null;
                window.__ntDeferredInstallPrompt = null;
            }).catch(() => {
                window.deferredInstallPrompt = null;
                window.__ntDeferredInstallPrompt = null;
            });
        }
    };

    if (installBtn) installBtn.addEventListener('click', handleInstallClick);
    if (installBtnPlanner) installBtnPlanner.addEventListener('click', handleInstallClick);
}

/** SPA OfflineTracker — queue analytics while offline, flush on reconnect. */
export const OfflineTracker = {
    queueKey: 'analytics_queue',
    _flushTimer: null,
    _flushWaitStarted: 0,
    gaReady() {
        return typeof window !== 'undefined' && window.__ntGaReady === true && typeof window.gtag === 'function';
    },
    enqueue(eventName, params) {
        try {
            const queue = JSON.parse(safeStorage.getItem(OfflineTracker.queueKey) || '[]');
            queue.push({ event: eventName, params: params || {}, timestamp: Date.now() });
            if (queue.length > 50) queue.shift();
            safeStorage.setItem(OfflineTracker.queueKey, JSON.stringify(queue));
        } catch (e) {
            console.warn('OfflineTracker Error:', e);
        }
    },
    flush() {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (!OfflineTracker.gaReady()) {
            if (!OfflineTracker._flushWaitStarted) OfflineTracker._flushWaitStarted = Date.now();
            if (Date.now() - OfflineTracker._flushWaitStarted > 25000) {
                OfflineTracker._flushWaitStarted = 0;
                return;
            }
            if (OfflineTracker._flushTimer) return;
            OfflineTracker._flushTimer = setTimeout(() => {
                OfflineTracker._flushTimer = null;
                OfflineTracker.flush();
            }, 400);
            return;
        }
        OfflineTracker._flushWaitStarted = 0;
        try {
            const queue = JSON.parse(safeStorage.getItem(OfflineTracker.queueKey) || '[]');
            if (queue.length === 0) return;
            const processNext = () => {
                if ((typeof navigator !== 'undefined' && !navigator.onLine) || queue.length === 0) {
                    if (queue.length > 0) safeStorage.setItem(OfflineTracker.queueKey, JSON.stringify(queue));
                    else safeStorage.removeItem(OfflineTracker.queueKey);
                    return;
                }
                if (!OfflineTracker.gaReady()) {
                    safeStorage.setItem(OfflineTracker.queueKey, JSON.stringify(queue));
                    OfflineTracker.flush();
                    return;
                }
                const item = queue[0];
                const enriched = { ...(item.params || {}), offline_captured: true, original_ts: item.timestamp };
                try {
                    sendAnalyticsNow(item.event, enriched);
                    queue.shift();
                    if (queue.length > 0) safeStorage.setItem(OfflineTracker.queueKey, JSON.stringify(queue));
                    else safeStorage.removeItem(OfflineTracker.queueKey);
                } catch {
                    safeStorage.setItem(OfflineTracker.queueKey, JSON.stringify(queue));
                    return;
                }
                if (queue.length > 0) setTimeout(processNext, 300);
            };
            processNext();
        } catch (e) {
            console.warn('OfflineTracker Flush Error:', e);
        }
    },
};

/** Leave-app confirm (SPA showRedirectModal). */
export function showRedirectModal(url, message) {
    const msgEl = document.getElementById('redirect-message');
    if (msgEl && message) msgEl.textContent = message;
    const confirmBtn = document.getElementById('redirect-confirm-btn');
    const cancelBtn = document.getElementById('redirect-cancel-btn');
    history.pushState({ modal: 'redirect' }, '', '#redirect');
    openSmoothModal('redirect-modal');

    const cleanup = () => {
        confirmBtn?.removeEventListener('click', confirmHandler);
        cancelBtn?.removeEventListener('click', cancelHandler);
    };
    const confirmHandler = () => {
        triggerHaptic();
        window.open(url, '_blank', 'noopener,noreferrer');
        if (location.hash === '#redirect') history.back();
        else closeSmoothModal('redirect-modal');
        cleanup();
    };
    const cancelHandler = () => {
        if (location.hash === '#redirect') history.back();
        else closeSmoothModal('redirect-modal');
        cleanup();
    };
    confirmBtn?.addEventListener('click', confirmHandler);
    cancelBtn?.addEventListener('click', cancelHandler);
}

export function bindExitAndRedirectModals() {
    if (typeof window === 'undefined' || window.__ntExitRedirectBound) return;
    window.__ntExitRedirectBound = true;

    document.getElementById('exit-cancel-btn')?.addEventListener('click', () => {
        closeSmoothModal('exit-modal');
    });
    document.getElementById('exit-confirm-btn')?.addEventListener('click', () => {
        if (navigator.app && typeof navigator.app.exitApp === 'function') {
            navigator.app.exitApp();
            return;
        }
        closeSmoothModal('exit-modal');
        setTimeout(() => {
            document.body.innerHTML = `
                <div class="fixed inset-0 bg-gray-900 flex flex-col items-center justify-center p-6 text-center z-[9999]">
                    <div class="w-16 h-16 bg-gray-800 rounded-full flex items-center justify-center mb-6 shadow-inner">
                        <svg class="w-8 h-8 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    </div>
                    <h2 class="text-2xl font-black text-white mb-2 tracking-tight">Session Closed</h2>
                    <p class="text-gray-400 text-sm">It is now safe to swipe this app away or close the tab.</p>
                </div>`;
            try { window.close(); } catch { /* ignore */ }
        }, 300);
    });
}

function installAnalyticsOfflineBridge() {
    if (typeof window === 'undefined' || window.__ntAnalyticsOfflineBound) return;
    window.__ntAnalyticsOfflineBound = true;
    window.OfflineTracker = OfflineTracker;
    window.trackAnalyticsEvent = trackAnalyticsEvent;

    window.addEventListener('online', () => OfflineTracker.flush());
    window.addEventListener('nt-ga-ready', () => OfflineTracker.flush());
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        OfflineTracker.flush();
        try {
            const id = window.NEXT_TRAIN_DEVICE_ID || safeStorage.getItem('next_train_device_id');
            if (id && typeof window.clarity === 'function') {
                window.clarity('identify', id);
                window.clarity('set', 'custom_id', id);
            }
        } catch { /* ignore */ }
    });
}

/**
 * A click on the dimmed blur around a partial sheet closes it.
 * Full-screen sheets have no blur strip. The sheet body is a child, so taps inside stay put.
 * Select Route still refuses to close when no corridor is chosen (closeSmoothModal).
 */
function scrollableAncestor(node, dy, dx) {
    let el = node && node.nodeType === 1 ? node : node?.parentElement;
    const horizontal = Math.abs(dx || 0) > Math.abs(dy || 0) + 2;
    if (horizontal && el?.closest) {
        const grid = el.closest('#grid-container');
        if (grid && grid.scrollWidth > grid.clientWidth + 2) return true;
    }
    while (el && el !== document.body && el !== document.documentElement) {
        if (el.id === 'alert-image-lightbox') return true;
        const style = window.getComputedStyle(el);
        const overflowY = `${style.overflowY} ${style.overflow}`;
        if (/(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight + 2) {
            const atTop = el.scrollTop <= 0;
            const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
            if (dy < 0 && !atTop) return true;
            if (dy > 0 && !atBottom) return true;
            return false;
        }
        el = el.parentElement;
    }
    return false;
}

/** A short sheet must not drag the page or admin panel behind it. */
function bindModalBackgroundGuard() {
    if (typeof document === 'undefined' || window.__ntModalScrollGuard) return;
    window.__ntModalScrollGuard = true;
    let lastY = 0;
    let lastX = 0;
    document.addEventListener('touchstart', (event) => {
        lastY = event.touches?.[0]?.clientY || 0;
        lastX = event.touches?.[0]?.clientX || 0;
    }, { passive: true, capture: true });
    const block = (event, dy, dx) => {
        if (!document.body.classList.contains('modal-active')) return;
        if (scrollableAncestor(event.target, dy, dx)) return;
        event.preventDefault();
    };
    document.addEventListener('touchmove', (event) => {
        const y = event.touches?.[0]?.clientY || 0;
        const x = event.touches?.[0]?.clientX || 0;
        const dy = lastY - y;
        const dx = lastX - x;
        lastY = y;
        lastX = x;
        block(event, dy, dx);
    }, { passive: false, capture: true });
    document.addEventListener('wheel', (event) => {
        block(event, event.deltaY, event.deltaX);
    }, { passive: false, capture: true });
}

function bindBlurBackdropDismiss() {
    if (typeof document === 'undefined' || window.__ntBlurDismissBound) return;
    window.__ntBlurDismissBound = true;
    document.addEventListener('click', (ev) => {
        const el = ev.target;
        if (!el || el.nodeType !== 1 || !el.id || ev.target !== el) return;
        if (el.id === 'nt-on-train-sheet') return;
        if (el.classList.contains('hidden') || el.classList.contains('full-screen')) return;
        if (!el.classList.contains('fixed')) return;
        const cls = typeof el.className === 'string' ? el.className : '';
        if (!cls.includes('inset-0') || !cls.includes('backdrop-blur')) return;
        // The fifth tap opens this sheet under the same finger. The next tap
        // lands on the dimmed page and must not close it.
        if (el.id === 'login-modal' && Date.now() < (window.__ntOperatorUnlockUntil || 0)) return;
        if (el.id === 'holiday-notice-modal') {
            const btn = document.getElementById('holiday-notice-close');
            if (btn) {
                btn.click();
                return;
            }
        }
        closeSmoothModal(el.id);
    });
}

/** Bottom sheets that rise from the bottom. Pull down on the card to close. */
const BOTTOM_SHEET_CLOSE = {
    'planner-fare-breakdown-sheet': () => closeSmoothModal('planner-fare-breakdown-sheet'),
    'community-reactions-modal': () => closeSmoothModal('community-reactions-modal'),
    'community-profile-card': () => closeSmoothModal('community-profile-card'),
    'inbox-reactions-modal': () => closeSmoothModal('inbox-reactions-modal'),
    'alerts-reaction-breakdown': () => window.__ntHideAlertReactionBreakdown?.(),
    'reports-feed-modal': () => closeSmoothModal('reports-feed-modal'),
    'nt-nearby-trains-modal': () => document.getElementById('nt-nearby-close')?.click(),
    'community-attach-modal': () => {
        if (typeof window.__ntCloseCommunityAttach === 'function') window.__ntCloseCommunityAttach();
        else document.getElementById('community-attach-modal')?.classList.add('hidden');
    },
    'nt-live-tracker-modal': () => document.getElementById('nt-live-tracker-close')?.click(),
    'nt-share-checks-modal': () => document.querySelector('#nt-share-checks-modal [data-share-checks-close]')?.click(),
    'nt-on-train-sheet': () => document.getElementById('nt-on-train-secondary')?.click()
        || document.getElementById('nt-on-train-tertiary')?.click(),
    'account-badge-how-sheet': () => document.getElementById('account-badge-how-overlay')?.click(),
    'account-contrib-sheet': () => document.getElementById('account-contrib-overlay')?.click(),
    'account-points-sheet': () => document.getElementById('account-points-overlay')?.click(),
    'login-modal': () => closeSmoothModal('login-modal'),
};

function isBottomSheetHost(el) {
    if (!el || el.nodeType !== 1 || !el.id) return false;
    if (el.classList.contains('hidden')) return false;
    if (BOTTOM_SHEET_CLOSE[el.id]) return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    return el.classList.contains('fixed') && cls.includes('items-end') && cls.includes('inset-0');
}

function sheetCardFromHost(host) {
    const marked = host.querySelector(':scope > [data-sheet-card]');
    if (marked) return marked;
    return host.querySelector(':scope > div:not([aria-hidden]):not([data-breakdown-scrim])') || host.firstElementChild;
}

const SHEET_GRAB_HTML = '<div data-sheet-grab class="flex justify-center pt-2 pb-1" aria-hidden="true"><span class="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span></div>';

function cardHasSheetGrab(card) {
    if (!card) return true;
    if (card.querySelector('[data-sheet-grab]')) return true;
    return /h-1 w-10 rounded-full|w-10 h-1 rounded-full/.test(card.innerHTML.slice(0, 700));
}

function ensureSheetGrab(host) {
    if (!host || host.nodeType !== 1 || host.classList.contains('hidden')) return;
    if (!isBottomSheetHost(host)) return;
    const card = sheetCardFromHost(host);
    if (!card || card === host || cardHasSheetGrab(card)) return;
    card.insertAdjacentHTML('afterbegin', SHEET_GRAB_HTML);
}

function watchBottomSheetGrabs() {
    if (typeof document === 'undefined' || window.__ntSheetGrabWatch || typeof MutationObserver === 'undefined') return;
    window.__ntSheetGrabWatch = true;
    const paint = (el) => {
        if (!el || el.nodeType !== 1 || !el.id || el.classList.contains('hidden')) return;
        ensureSheetGrab(el);
    };
    const obs = new MutationObserver((records) => {
        records.forEach((rec) => {
            if (rec.type === 'attributes') paint(rec.target);
            rec.addedNodes?.forEach((node) => paint(node));
        });
    });
    obs.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        subtree: true,
    });
}

function bindBottomSheetPullDismiss() {
    if (typeof document === 'undefined' || window.__ntSheetPullBound) return;
    window.__ntSheetPullBound = true;
    watchBottomSheetGrabs();
    let drag = null;
    let swallowClick = false;

    const resolveHost = (target) => {
        let node = target;
        while (node && node !== document.body) {
            if (isBottomSheetHost(node)) return node;
            node = node.parentElement;
        }
        return Object.keys(BOTTOM_SHEET_CLOSE)
            .map((id) => document.getElementById(id))
            .find((el) => el && !el.classList.contains('hidden') && el.contains(target)) || null;
    };

    const onStart = (clientY, target) => {
        const host = resolveHost(target);
        if (!host) return;
        const card = sheetCardFromHost(host);
        if (!card || !card.contains(target)) return;
        const el = target?.nodeType === 1 ? target : target?.parentElement;
        if (!el) return;
        // Fields keep their tap. Other sheets keep buttons as taps. The attach
        // sheet is mostly poster buttons under a grab line, so a downward pull
        // there still dismisses, and a short tap still picks the poster.
        const control = el.closest('button, a, input, textarea, select, label, option');
        if (control && (host.id !== 'community-attach-modal' || control.closest('input, textarea, select') || control.matches('input, textarea, select'))) return;
        const scrollers = card.querySelectorAll('[class*="overflow-y"], .overflow-y-auto, .custom-scrollbar');
        for (const sc of scrollers) {
            if (sc.contains(el) && sc.scrollTop > 2) return;
        }
        drag = {
            host,
            card,
            startY: clientY,
            lastY: clientY,
            moved: false,
        };
        card.style.transition = 'none';
        card.style.willChange = 'transform';
    };

    const onMove = (clientY, event) => {
        if (!drag) return;
        const dy = Math.max(0, clientY - drag.startY);
        drag.lastY = clientY;
        drag.moved = dy > 6;
        drag.card.style.transform = `translateY(${dy}px)`;
        if (event && dy > 0) event.preventDefault();
    };

    const onEnd = () => {
        if (!drag) return;
        const { host, card, startY, lastY, moved } = drag;
        const dy = Math.max(0, lastY - startY);
        drag = null;
        if (moved) {
            swallowClick = true;
            setTimeout(() => { swallowClick = false; }, 400);
        }
        card.style.transition = 'transform 0.22s ease-out';
        const shouldClose = dy > 80;
        if (shouldClose) {
            // Keep the card off-screen while the overlay hides. Clearing the
            // translate while transition-transform is still on slides the empty
            // sheet back up from the bottom during the fade.
            card.style.transform = `translateY(${Math.max(dy, card.getBoundingClientRect().height)}px)`;
            const close = BOTTOM_SHEET_CLOSE[host.id] || (() => closeSmoothModal(host.id));
            setTimeout(() => {
                card.style.transition = 'none';
                host.style.transition = 'none';
                close();
                setTimeout(() => {
                    card.style.transform = '';
                    card.style.willChange = '';
                    requestAnimationFrame(() => {
                        card.style.transition = '';
                        host.style.transition = '';
                    });
                }, 340);
            }, 200);
            return;
        }
        card.style.transform = '';
        setTimeout(() => {
            card.style.transition = '';
            card.style.willChange = '';
        }, 220);
    };

    document.addEventListener('click', (ev) => {
        if (!swallowClick || !ev.isTrusted) return;
        swallowClick = false;
        ev.preventDefault();
        ev.stopPropagation();
    }, { capture: true });
    document.addEventListener('touchstart', (ev) => {
        const t = ev.touches?.[0];
        if (!t) return;
        onStart(t.clientY, ev.target);
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', (ev) => {
        if (!drag) return;
        const t = ev.touches?.[0];
        if (!t) return;
        onMove(t.clientY, ev);
    }, { passive: false, capture: true });
    document.addEventListener('touchend', onEnd, { capture: true });
    document.addEventListener('touchcancel', onEnd, { capture: true });
}

// --- ATTACH EXPORTS TO WINDOW FOR GLOBAL HTML ACCESS ---
if (typeof window !== 'undefined') {
    window.triggerHaptic = triggerHaptic;
    window.triggerNavTick = triggerNavTick;
    window.hapticsAreEnabled = hapticsAreEnabled;
    window.bindPasswordReveal = bindPasswordReveal;
    window.openSmoothModal = openSmoothModal;
    window.closeSmoothModal = closeSmoothModal;
    window.hideToastIfMessage = hideToastIfMessage;
    window.toggleDropdownScrim = toggleDropdownScrim;
    window.showToast = showToast;
    window.showCheckToast = showCheckToast;
    window.hideCheckToast = hideCheckToast;
    window.showOfflineToast = showOfflineToast;
    window.hideOfflineToast = hideOfflineToast;
    window.hideOfflineChrome = hideOfflineChrome;
    window.scheduleOfflineChrome = scheduleOfflineChrome;
    window.openLightbox = openLightbox;
    window.ntPaintAlertLightbox = paintLightboxImage;
    window.closeLightbox = closeLightbox;
    window.lockBackgroundScroll = lockBackgroundScroll;
    window.unlockBackgroundScroll = unlockBackgroundScroll;
    window.switchTab = switchTab;
    window.syncBottomNavActive = syncBottomNavActive;
    window.glideBottomNavPill = glideBottomNavPill;
    window.setImmersiveChrome = setImmersiveChrome;
    window.openLegal = openLegal;
    window.bindPwaInstallPrompt = bindPwaInstallPrompt;
    window.bindHistoryBackNavigation = bindHistoryBackNavigation;
    window.checkMaintenanceStatus = checkMaintenanceStatus;
    window.isMaintenanceVisibleToUser = isMaintenanceVisibleToUser;
    window.listMaintenanceItems = listMaintenanceItems;
    window.pickMaintenanceBanner = pickMaintenanceBanner;
    window.bindMaintenanceBanner = bindMaintenanceBanner;
    window.showRedirectModal = showRedirectModal;
    window.OfflineTracker = OfflineTracker;

    // Boot the Error Handler immediately
    initGlobalErrorHandler();
    bindHistoryBackNavigation();
    bindBlurBackdropDismiss();
    bindBottomSheetPullDismiss();
    bindModalBackgroundGuard();
    bindToggleSquash();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            bindBottomNavPillWatch();
            glideBottomNavPill({ instant: true });
        });
    } else {
        bindBottomNavPillWatch();
        glideBottomNavPill({ instant: true });
    }
    installAnalyticsOfflineBridge();
    // Defer until #main-content exists (this module can load before the shell)
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            bindMaintenanceBanner();
            bindExitAndRedirectModals();
        });
    } else {
        bindMaintenanceBanner();
        bindExitAndRedirectModals();
    }

    import('./deeplink.js').then((m) => {
        m.bindPwaSameOriginLinks();
        m.bindDeeplinkHashChange();
    }).catch(() => {});

    bindOfflineChrome();
    // Online/offline chrome is owned by bindOfflineChrome (hold + confirm + reshow arm).
    // These listeners only clear maintenance and flush the offline tracker.
    window.addEventListener('online', () => {
        OfflineTracker.flush();
        try { window.isLieFi = false; } catch { /* ignore */ }
        try { window.resetReachabilityProbe?.(); } catch { /* ignore */ }
        setTimeout(() => {
            try { window.ensureReachabilityProbed?.(); } catch { /* ignore */ }
            OfflineTracker.flush();
        }, 400);
    });
    window.addEventListener('offline', () => {
        clearMaintenanceBanner();
    });
}