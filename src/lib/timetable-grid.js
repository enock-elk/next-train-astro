/**
 * Full timetable grid UI + route deep-link handling
 */
import { ROUTES, HOLIDAY_NAMES } from './config.js';
import { safeStorage, escapeHTML, displayStationName, routeArrowSvg, routePrimaryGridDirection, scheduleCacheSlot, normalizeScheduleSheetDay, schedulesBelongToRoute, routeSheetKeyForDay, usableScheduleDate } from './utils.js';
import { $currentRouteId, $userRegion, $schedules, $fullDatabase, $globalExclusions, $globalDisruptions, $opsOverlaysReady } from '../store.js';
import { loadAllSchedules, ensureRoutePinnedForRegion, processRouteDataFromDBAsync } from './logic.js';
import { showToast, triggerHaptic, openSmoothModal, closeSmoothModal, switchTab, toggleDropdownScrim, yieldToPaint } from './ui.js';
import { simulateNextActiveService, routeHasSaturdayService, routeHasSundayService, scheduleHasService, openTrainMarkSheet, openProvisionalTrainSheet } from './live-board.js';
import { effectiveRouteSheetMode, operatingCalendarIso, periodSheetReady, scaledSheetReady, scaledWindowOpen, tempSheetReady, tempWindowOpen } from './route-sheets.js';
import {
    buildRouteShareUrl,
    parseRouteDeepLinkParams,
    stripShareParamsFromUrl,
    isSeoAppHandoff,
} from './share-links.js';
import { consumeShareDeeplinkSnapshot, peekShareDeeplinkSnapshot, armSlowDeeplinkToast, lockShareBoot, noteDeeplinkSurface, adoptShareHome } from './deeplink.js';

function centerInScroller(scroller, el, axis) {
    if (!scroller || !el) return;
    const sRect = scroller.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    if (axis === 'y') {
        scroller.scrollTop += eRect.top - sRect.top - (sRect.height - eRect.height) / 2;
    } else {
        scroller.scrollLeft += eRect.left - sRect.left - (sRect.width - eRect.width) / 2;
    }
}

function syncGridEdgeFade() {
    const grid = document.getElementById('grid-container');
    const frame = grid?.closest('.nt-grid-frame');
    if (!grid || !frame) return;
    // Shades only signal content outside the viewport: right when more trains
    // are off-screen to the right; left (station→times) only after a horizontal
    // scroll so the first visible train is never shaded at scrollLeft 0.
    const overflow = grid.scrollWidth - grid.clientWidth > 8;
    const scrollLeft = grid.scrollLeft;
    const atStart = scrollLeft <= 4;
    const atEnd = scrollLeft + grid.clientWidth >= grid.scrollWidth - 8;
    frame.classList.toggle('can-scroll-x', overflow && !atEnd);
    frame.classList.toggle('can-scroll-x-start', overflow && !atStart);
    const stationCol = grid.querySelector('.nt-station-col, th.sticky.left-0, td.sticky.left-0');
    const stationW = stationCol ? Math.round(stationCol.getBoundingClientRect().width) : 0;
    if (stationW > 0) frame.style.setProperty('--nt-station-col-w', `${stationW}px`);
}

function bindGridEdgeFade() {
    const grid = document.getElementById('grid-container');
    if (!grid || grid.dataset.ntEdgeFade === '1') return;
    grid.dataset.ntEdgeFade = '1';
    const frame = grid.closest('.nt-grid-frame');
    // Drop the old far-left fade; ensure the times-edge fade node exists.
    frame?.querySelectorAll('.nt-grid-edge-fade-left').forEach((el) => el.remove());
    if (frame && !frame.querySelector('.nt-grid-edge-fade-times')) {
        const timesFade = document.createElement('div');
        timesFade.className = 'nt-grid-edge-fade-times';
        timesFade.setAttribute('aria-hidden', 'true');
        frame.appendChild(timesFade);
    }
    grid.addEventListener('scroll', syncGridEdgeFade, { passive: true });
}

function alignOpenGrid() {
    const grid = document.getElementById('grid-container');
    if (!grid) return;
    centerInScroller(grid, document.getElementById('grid-selected-row'), 'y');
    centerInScroller(grid, document.getElementById('grid-active-col'), 'x');
    syncGridEdgeFade();
}

let lastGridBody = null;
let gridSchedulesRefreshBound = false;
let gridSchedulesRefreshPrimed = false;
let gridReloadPendingFor = '';
/** One pending VIEW FULL TIMETABLE tap. Tap-around clears it so load cannot stack overlays. */
let gridOpenIntent = null;
let gridRouteIntentPrimed = false;
/** One view_full_grid per open; day/dir switches must not re-count. */
let gridViewEventOpen = false;
let gridRenderGen = 0;

const GRID_LOADING_HTML = '<div class="p-6 text-center text-sm text-gray-500 dark:text-gray-400 font-bold">Loading timetable…</div>';

const GRID_INTENT_BLOCKING_MODALS = [
    'route-modal', 'fare-modal', 'alerts-channel', 'notice-modal', 'schedule-modal',
    'profile-modal', 'feedback-modal', 'about-modal', 'legal-modal', 'messages-thread-modal',
    'dev-modal', 'login-modal', 'holiday-notice-modal', 'exit-modal', 'cache-clear-modal',
    'region-confirm-modal', 'schedule-override-modal',
];

function scheduleBundleHasRows(scheds) {
    if (!scheds || typeof scheds !== 'object') return false;
    return ['weekday_to_a', 'weekday_to_b', 'saturday_to_a', 'saturday_to_b', 'sunday_to_a', 'sunday_to_b', 'scaled_to_a', 'scaled_to_b', 'temp_to_a', 'temp_to_b', 'pub_to_a', 'pub_to_b']
        .some((key) => Array.isArray(scheds[key]?.rows) && scheds[key].rows.length > 0);
}

export function shouldHonorGridOpenIntent(intent, ctx = {}) {
    if (!intent || !intent.routeId) return false;
    if (ctx.currentRouteId && ctx.currentRouteId !== intent.routeId) return false;
    if (ctx.activeTab && ctx.activeTab !== 'next-train') return false;
    if (ctx.homeTabActive === false) return false;
    if (ctx.hubOpen) return false;
    const open = Array.isArray(ctx.openModalIds) ? ctx.openModalIds : [];
    if (open.some((id) => id && id !== 'full-schedule-modal')) return false;
    return true;
}

export function collectGridIntentContext() {
    if (typeof document === 'undefined') {
        return { currentRouteId: '', activeTab: 'next-train', homeTabActive: true, hubOpen: false, openModalIds: [] };
    }
    const home = document.getElementById('view-next-train');
    const openModalIds = GRID_INTENT_BLOCKING_MODALS.filter((id) => {
        const el = document.getElementById(id);
        return !!(el && !el.classList.contains('hidden'));
    });
    let activeTab = 'next-train';
    try { activeTab = safeStorage.getItem('activeTab') || 'next-train'; } catch { /* ignore */ }
    return {
        currentRouteId: $currentRouteId.get() || '',
        activeTab,
        homeTabActive: !home || home.classList.contains('active'),
        hubOpen: document.body?.classList.contains('sidenav-open'),
        openModalIds,
    };
}

export function cancelPendingGridOpen() {
    gridOpenIntent = null;
}

export function markFullGridClosed() {
    gridViewEventOpen = false;
}

function closeFullGridModal() {
    markFullGridClosed();
    if (typeof location !== 'undefined' && location.hash === '#grid') {
        history.back();
        return;
    }
    closeSmoothModal('full-schedule-modal');
}

function tryHonorPendingGridOpen(scheds = $schedules.get()) {
    const intent = gridOpenIntent;
    if (!intent) return false;
    if (!shouldHonorGridOpenIntent(intent, collectGridIntentContext())) return false;
    if (!schedulesBelongToRoute(scheds, intent.routeId) || !scheduleBundleHasRows(scheds)) return false;
    const dir = intent.direction;
    const day = intent.dayOverride;
    gridOpenIntent = null;
    if (gridReloadPendingFor === intent.routeId) gridReloadPendingFor = '';
    renderFullScheduleGrid(dir, day, { silent: true });
    return true;
}

function bindGridScheduleRouteRefresh() {
    if (gridSchedulesRefreshBound) return;
    gridSchedulesRefreshBound = true;
    $schedules.subscribe((scheds) => {
        if (!gridSchedulesRefreshPrimed) {
            gridSchedulesRefreshPrimed = true;
            return;
        }
        if (tryHonorPendingGridOpen(scheds)) return;
        const modal = document.getElementById('full-schedule-modal');
        if (!modal || modal.classList.contains('hidden')) return;
        const routeId = $currentRouteId.get();
        if (!schedulesBelongToRoute(scheds, routeId) || !scheduleBundleHasRows(scheds)) return;
        const dir = lastGridBody?.direction || (typeof window !== 'undefined' ? window._gridSwapDir : null) || 'A';
        const day = lastGridBody?.selectedDay || null;
        renderFullScheduleGrid(dir, day, { silent: true });
    });
    $currentRouteId.subscribe((routeId) => {
        if (!gridRouteIntentPrimed) {
            gridRouteIntentPrimed = true;
            return;
        }
        if (gridOpenIntent && gridOpenIntent.routeId !== routeId) cancelPendingGridOpen();
    });
}

/** Holiday name for the calendar day, when the open sheet is a public holiday. */
function holidayNoticeName() {
    const now = new Date();
    const key = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return HOLIDAY_NAMES?.[key] || '';
}
let gridExclRefreshBound = false;

/** Wait briefly for exclusions so VIEW FULL TIMETABLE is not race-blind. */
function ensureOpsOverlaysReady(timeoutMs = 2800) {
    if ($opsOverlaysReady.get()) return Promise.resolve(true);
    return new Promise((resolve) => {
        let settled = false;
        const done = (ready) => {
            if (settled) return;
            settled = true;
            try { unsub(); } catch { /* ignore */ }
            clearTimeout(timer);
            resolve(ready);
        };
        const unsub = $opsOverlaysReady.subscribe((v) => {
            if (v) done(true);
        });
        const timer = setTimeout(() => done($opsOverlaysReady.get()), timeoutMs);
        if ($opsOverlaysReady.get()) done(true);
    });
}

function paintOpenGridBody() {
    const grid = document.getElementById('grid-container');
    const modal = document.getElementById('full-schedule-modal');
    if (!grid || !modal || modal.classList.contains('hidden') || !lastGridBody) return;
    if ($currentRouteId.get() !== lastGridBody.routeId) return;
    if (!schedulesBelongToRoute($schedules.get(), lastGridBody.routeId)) return;
    const {
        noServiceSheet, schedule, routeName, routeSheetKey, routeId, targetDayIdx, isTodayType,
        sheetDayType, holidayName,
    } = lastGridBody;
    grid.innerHTML = noServiceSheet
        ? (typeof window.Renderer?._buildNoSaturdayGridHTML === 'function'
            ? window.Renderer._buildNoSaturdayGridHTML(schedule, routeName, routeId, sheetDayType || 'saturday', holidayName || '')
            : grid.innerHTML)
        : window.Renderer._buildGridHTML(schedule, routeSheetKey, routeId, targetDayIdx, isTodayType, false, lastGridBody.selectedDay);
    if (noServiceSheet) bindNoWeekendWeekdaySwitch(lastGridBody.direction || window._gridSwapDir || 'A');
    bindGridExpressSkips();
    bindGridKempNotes();
    bindGridProvNotes();
    bindGridViaNotes();
    window.Renderer?.fitGridStatusTags?.(grid);
}

function bindGridExpressSkips() {
    const grid = document.getElementById('grid-container');
    if (!grid || grid.dataset.exprBound === '1') return;
    grid.dataset.exprBound = '1';
    grid.addEventListener('click', (e) => {
        const btn = e.target?.closest?.('[data-expr-skip="1"]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const station = btn.getAttribute('data-expr-station') || 'this station';
        const train = btn.getAttribute('data-expr-train') || 'This train';
        openTrainMarkSheet({
            train,
            body: `Train ${train} does not stop at ${station}.`,
            badge: 'EXPR',
        });
    });
}

function bindGridKempNotes() {
    const grid = document.getElementById('grid-container');
    if (!grid || grid.dataset.kempBound === '1') return;
    grid.dataset.kempBound = '1';
    const open = (el) => {
        const train = el?.getAttribute?.('data-kemp-train') || 'This train';
        const fromKempton = el?.getAttribute?.('data-kemp-from') === '1';
        openTrainMarkSheet({
            train,
            body: fromKempton
                ? `Train ${train} starts at Kempton Park. Irene is not the first stop.`
                : `Train ${train} continues to Kempton Park. Irene is not the last stop.`,
            badge: 'KEMP',
        });
    };
    grid.addEventListener('click', (e) => {
        const hit = e.target?.closest?.('[data-kemp-open="1"]');
        if (!hit || e.target?.closest?.('[data-expr-skip="1"]')) return;
        e.preventDefault();
        open(hit);
    });
    grid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const hit = e.target?.closest?.('[data-kemp-open="1"]');
        if (!hit || hit.tagName === 'TD') return;
        e.preventDefault();
        open(hit);
    });
}

function bindGridProvNotes() {
    const grid = document.getElementById('grid-container');
    if (!grid || grid.dataset.provBound === '1') return;
    grid.dataset.provBound = '1';
    const open = (el) => {
        const train = el?.getAttribute?.('data-prov-train') || 'This train';
        openProvisionalTrainSheet(train);
    };
    grid.addEventListener('click', (e) => {
        const hit = e.target?.closest?.('[data-prov-open="1"]');
        if (!hit || e.target?.closest?.('[data-expr-skip="1"]')) return;
        e.preventDefault();
        open(hit);
    });
    grid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const hit = e.target?.closest?.('[data-prov-open="1"]');
        if (!hit || hit.tagName === 'TD') return;
        e.preventDefault();
        open(hit);
    });
}

function bindGridViaNotes() {
    const grid = document.getElementById('grid-container');
    if (!grid || grid.dataset.viaBound === '1') return;
    grid.dataset.viaBound = '1';
    const open = (el) => {
        const train = el?.getAttribute?.('data-via-train') || 'This train';
        const route = el?.getAttribute?.('data-via-route') || 'that';
        openTrainMarkSheet({
            train,
            body: `Train ${train} goes via the ${route} route.`,
            badge: route,
        });
    };
    grid.addEventListener('click', (e) => {
        const hit = e.target?.closest?.('[data-via-open="1"]');
        if (!hit || e.target?.closest?.('[data-expr-skip="1"]')) return;
        e.preventDefault();
        e.stopPropagation();
        open(hit);
    });
    grid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const hit = e.target?.closest?.('[data-via-open="1"]');
        if (!hit || hit.tagName === 'TD') return;
        e.preventDefault();
        open(hit);
    });
}

function bindNoWeekendWeekdaySwitch(direction) {
    document.getElementById('grid-switch-weekday-btn')?.addEventListener('click', () => {
        renderFullScheduleGrid(direction, 'weekday');
    });
    document.getElementById('grid-plan-trip-btn')?.addEventListener('click', () => {
        const routeId = lastGridBody?.routeId;
        const route = ROUTES[routeId];
        const dir = direction === 'B' ? 'B' : 'A';
        closeSmoothModal('full-schedule-modal', true);
        if (typeof location !== 'undefined' && location.hash === '#grid') {
            try { history.replaceState({ tab: 'planner' }, '', '#planner'); } catch { /* ignore */ }
        }
        switchTab('trip-planner');
        if (!route) return;
        const origin = dir === 'A' ? route.destB : route.destA;
        const dest = dir === 'A' ? route.destA : route.destB;
        import('./planner-ui.js').then((mod) => {
            mod.planFromEmptyWeekendGrid(origin, dest, route.region);
        }).catch(() => {
            showToast('Could not open the trip planner.', 'info', 2500);
        });
    });
}

function bindGridExclusionRefresh() {
    if (gridExclRefreshBound) return;
    gridExclRefreshBound = true;
    let exclPrimed = false;
    let overlayPrimed = false;
    $globalExclusions.subscribe(() => {
        if (!exclPrimed) { exclPrimed = true; return; }
        paintOpenGridBody();
    });
    $opsOverlaysReady.subscribe((ready) => {
        if (!overlayPrimed) { overlayPrimed = true; return; }
        if (ready) paintOpenGridBody();
    });
    let disrPrimed = false;
    $globalDisruptions.subscribe(() => {
        if (!disrPrimed) { disrPrimed = true; return; }
        paintOpenGridBody();
    });
}

function buildGridShareUrl(routeId, direction, dayType) {
    const day = (dayType === 'saturday' || dayType === 'sunday' || dayType === 'public_holiday' || dayType === 'scaled' || dayType === 'temporary')
        ? dayType
        : 'weekday';
    const dir = direction === 'B' ? 'B' : 'A';
    return buildRouteShareUrl({ routeId, view: 'grid', dir, day });
}

export function buildFareShareUrl(routeId) {
    return buildRouteShareUrl({ routeId, view: 'fares' });
}

export function parseRouteDeepLink() {
    if (typeof location === 'undefined') return null;
    const snap = peekShareDeeplinkSnapshot();
    if (snap && snap.kind === 'live') return null;
    const fromUrl = parseRouteDeepLinkParams(location.search);
    // A chip click sets prefer so the pasted timetable wins over the page URL.
    // Otherwise the page URL wins, so a Hercules page cannot open Pretoria.
    const raw = (snap && snap.kind === 'route' && snap.prefer)
        ? snap
        : ((fromUrl && fromUrl.routeId)
            ? fromUrl
            : ((snap && snap.kind === 'route') ? snap : null));
    if (!raw || !ROUTES[raw.routeId]) return null;
    // Grid day: Saturday, Sunday, and WC public holiday each open their own sheet.
    let day = 'weekday';
    if (raw.day === 'public_holiday') day = 'public_holiday';
    else if (raw.day === 'saturday') day = 'saturday';
    else if (raw.day === 'sunday') day = 'sunday';
    else if (raw.day === 'scaled') day = 'scaled';
    else if (raw.day === 'temporary') day = 'temporary';
    return {
        routeId: raw.routeId,
        view: raw.view,
        dir: raw.dir,
        day,
        region: raw.region || null,
        src: raw.src || '',
        fromSnapshot: !!(snap && snap.kind === 'route' && !(fromUrl && fromUrl.routeId)),
    };
}

/**
 * Cold-start / share deep link: open the linked route (and grid when view=grid).
 * SPA parity: honor shared route + region so legacy `?action=route&route=…` still works.
 */
export async function applyRouteDeepLink() {
    const link = parseRouteDeepLink();
    if (!link) return false;

    const route = ROUTES[link.routeId];
    if (!route || !route.isActive) return false;

    if (link.fromSnapshot || peekShareDeeplinkSnapshot()?.kind === 'route') consumeShareDeeplinkSnapshot();

    const seoHandoff = isSeoAppHandoff(link);
    lockShareBoot();
    const slowToast = armSlowDeeplinkToast(seoHandoff ? 'Opening Next Train' : 'Still opening this link');

    try { document.getElementById('welcome-modal')?.classList.add('hidden'); } catch { /* ignore */ }
    const region = ['GP', 'WC', 'KZN', 'EC'].includes(link.region) ? link.region : route.region;
    // SEO Open in Next Train only browses.
    // A saved region and route stay in storage. A new visitor is not pinned by the link.
    // A shared timetable becomes the saved route, including for a first visit.
    if (seoHandoff) {
        $currentRouteId.set(link.routeId);
        ensureRoutePinnedForRegion(region, { persistRegion: false });
        $currentRouteId.set(link.routeId);
    } else {
        adoptShareHome(link.routeId);
        $currentRouteId.set(link.routeId);
        ensureRoutePinnedForRegion(region, { persistRegion: true });
        $currentRouteId.set(link.routeId);
    }
    const openCommunity = link.view === 'community';
    // Home would treat the later Community switch as leaving the link, and Welcome would swallow it.
    if (!openCommunity) noteDeeplinkSurface('home', { loadDefaults: false });
    if (openCommunity) {
        slowToast.cancel();
        import('./community.js').then((m) => {
            if (seoHandoff) {
                try { sessionStorage.setItem('nt_community_from_seo', '1'); } catch { /* ignore */ }
            }
            // Welcome can copy the saved region back over the in-memory browse. Put the linked region back
            // without writing it into storage, then open that room.
            if (region && $userRegion.get() !== region) {
                let previous = '';
                try { previous = safeStorage.getItem('userRegion') || ''; } catch { /* ignore */ }
                $userRegion.set(region);
                try {
                    if (previous && previous !== region) safeStorage.setItem('userRegion', previous);
                    else if (!previous) safeStorage.removeItem('userRegion');
                } catch { /* ignore */ }
            }
            // Set the surface in this turn, immediately before the switch.
            noteDeeplinkSurface('community', { loadDefaults: false });
            m.queueCommunityFocus?.(link.routeId, '');
            switchTab('community');
        }).catch(() => {});
    }
    import('./prefs.js').then(({ syncInAppChrome }) => syncInAppChrome()).catch(() => {});

    // Strip share params — renderFullScheduleGrid will push #grid so Close/Back stays in-app
    stripShareParamsFromUrl();

    // Cache and the bundled dump paint the sheet. Do not wait out the network waterfall
    // (a forced reload used to hold the grid until Firebase finished).
    loadAllSchedules(false).catch(() => {});

    const sheetsReady = (scheds) => (
        $currentRouteId.get() === link.routeId
        && schedulesBelongToRoute(scheds, link.routeId)
        && scheduleBundleHasRows(scheds)
    );

    const paint = () => {
        $currentRouteId.set(link.routeId);
        if (typeof window.findNextTrains === 'function') window.findNextTrains();
        if (typeof window.updateNextTrainView === 'function') window.updateNextTrainView();
        slowToast.cancel();
        if (typeof window.trackAnalyticsEvent === 'function' && !isSeoAppHandoff(link)) {
            window.trackAnalyticsEvent('deep_link_open', {
                type: 'route',
                route_id: link.routeId,
                view: link.view || 'board',
                region_id: region || '',
            });
        }
        if (!seoHandoff) showToast(`Opened shared route: ${route.name}`, 'success', 2000);
        if (link.view === 'grid') {
            renderFullScheduleGrid(link.dir, link.day);
        } else if (link.view === 'fares' || link.view === 'fare') {
            import('./live-board-ui.js')
                .then((m) => m.openFareModalForCurrentRoute?.())
                .catch(() => { /* ignore */ });
        }
    };

    if (sheetsReady($schedules.get())) {
        paint();
        return true;
    }

    let unsub = () => {};
    let painted = false;
    const giveUp = setTimeout(() => {
        if (painted) return;
        painted = true;
        try { unsub(); } catch { /* ignore */ }
        slowToast.cancel();
        if (!openCommunity) showToast('Connection timeout: Could not load this timetable.', 'error');
    }, 12000);
    unsub = $schedules.subscribe((scheds) => {
        if (painted || !sheetsReady(scheds)) return;
        painted = true;
        clearTimeout(giveUp);
        try { unsub(); } catch { /* ignore */ }
        paint();
    });
    if (painted) {
        try { unsub(); } catch { /* ignore */ }
    }
    return true;
}

export async function renderFullScheduleGrid(direction = null, dayOverride = null, opts = {}) {
    const renderGen = ++gridRenderGen;
    if (!opts.silent) triggerHaptic();
    bindGridScheduleRouteRefresh();
    const routeId = $currentRouteId.get();
    const route = ROUTES[routeId];
    const scheds = $schedules.get() || {};
    if (!route || !window.Renderer?._buildGridHTML) {
        showToast('Loading latest schedules... please wait.', 'info', 2000);
        return;
    }
    // Same-region corridor swap keeps generic weekday_to_a slots until the new
    // route finishes parsing. Never paint Mabopane chrome over Pienaarspoort rows.
    if (!schedulesBelongToRoute(scheds, routeId) || !scheduleBundleHasRows(scheds)) {
        const alreadyWaiting = !!(gridOpenIntent && gridOpenIntent.routeId === routeId);
        gridOpenIntent = { routeId, direction, dayOverride };
        const db = $fullDatabase.get();
        const memoryKey = route?.sheetKeys?.weekday_to_a;
        const memorySheet = memoryKey ? db?.[memoryKey] : null;
        const canSlice = !!(memorySheet && (Array.isArray(memorySheet) || typeof memorySheet === 'object'));
        if (canSlice) {
            processRouteDataFromDBAsync(route, db).then((schedules) => {
                if ($currentRouteId.get() !== routeId || !schedules?._routeId) return;
                $schedules.set(schedules);
                tryHonorPendingGridOpen();
            }).catch(() => { /* the saved copy still opens below */ });
            return;
        }
        if (gridReloadPendingFor !== routeId) {
            gridReloadPendingFor = routeId;
            const toastTimer = setTimeout(() => {
                if (gridOpenIntent && gridOpenIntent.routeId === routeId) {
                    showToast('Loading latest schedules... please wait.', 'info', 2000);
                }
            }, 1200);
            loadAllSchedules(false).then(() => {
                clearTimeout(toastTimer);
                tryHonorPendingGridOpen();
            }).catch(() => {
                clearTimeout(toastTimer);
            }).finally(() => {
                if (gridReloadPendingFor === routeId) gridReloadPendingFor = '';
            });
        } else if (!alreadyWaiting) {
            showToast('Loading latest schedules... please wait.', 'info', 2000);
        }
        return;
    }
    gridOpenIntent = null;
    direction = direction === 'A' || direction === 'B'
        ? direction
        : routePrimaryGridDirection(route);

    const currentDayType = (typeof window !== 'undefined' && window.currentDayType) || 'weekday';
    let selectedDay = dayOverride || currentDayType;
    let targetDayIdx = (typeof window !== 'undefined' && typeof window.currentDayIndex === 'number')
        ? window.currentDayIndex
        : new Date().getDay();
    let autoForwarded = false;

    const isWc = route.region === 'WC';
    if (!dayOverride) {
        let hasServiceToday = false;
        if (currentDayType === 'saturday') {
            hasServiceToday = routeHasSaturdayService(scheds);
        } else if (currentDayType === 'public_holiday') {
            const slot = scheduleCacheSlot('public_holiday', route.region, direction.toLowerCase());
            hasServiceToday = scheduleHasService(scheds[slot]) || routeHasSaturdayService(scheds);
        } else if (currentDayType === 'sunday') {
            const sundayAsOf = targetDayIdx === 0 ? null : operatingCalendarIso();
            if (tempSheetReady(route, sundayAsOf) || periodSheetReady(route, sundayAsOf)) {
                const slot = scheduleCacheSlot('sunday', route.region, direction.toLowerCase(), route, sundayAsOf);
                hasServiceToday = scheduleHasService(scheds[slot]);
            } else {
                const mode = effectiveRouteSheetMode(route, 'sunday', sundayAsOf);
                if (mode === 'sunday' || mode === 'special') {
                    const dir = direction.toLowerCase();
                    hasServiceToday = scheduleHasService(scheds[`${mode}_to_${dir}`])
                        || scheduleHasService(scheds[`${mode}_to_a`])
                        || scheduleHasService(scheds[`${mode}_to_b`]);
                }
            }
        } else {
            const testKey = scheduleCacheSlot(currentDayType, route.region, direction.toLowerCase(), route);
            hasServiceToday = scheduleHasService(scheds[testKey]);
        }
        if (!hasServiceToday) {
            const dest = direction === 'A' ? route.destA : route.destB;
            const stationSelect = document.getElementById('station-select');
            const selectedStation = stationSelect ? stationSelect.value : '';
            const simResult = simulateNextActiveService(selectedStation, dest);
            if (simResult && simResult.daysAhead > 0) {
                selectedDay = simResult.dayInfo.type;
                targetDayIdx = simResult.dayInfo.idx;
                autoForwarded = true;
            } else if (currentDayType === 'sunday') {
                selectedDay = 'weekday';
                targetDayIdx = 1;
                autoForwarded = true;
            }
        }
    } else if (dayOverride !== currentDayType) {
        if (dayOverride === 'weekday') targetDayIdx = 1;
        else if (dayOverride === 'saturday' || dayOverride === 'public_holiday') targetDayIdx = 6;
        else if (dayOverride === 'sunday') targetDayIdx = 0;
    }

    // Sunday uses this route's Sunday or Special tab when that tab has times.
    // An open temporary window uses the _temp tab. An open scaled window uses _scaled.
    const tempOn = tempSheetReady(route);
    const periodSheet = tempOn ? '' : periodSheetReady(route);
    const scaledOn = !tempOn && (periodSheet === 'scaled' || scaledSheetReady(route));
    const periodOn = tempOn || !!periodSheet;
    const gridMode = tempOn ? 'temp' : (periodSheet || effectiveRouteSheetMode(route, selectedDay));
    const sheetDayType = tempOn
        ? 'temporary'
        : (periodSheet === 'scaled'
        ? 'scaled'
        : (periodSheet === 'sun' || gridMode === 'sunday'
            ? 'sunday'
            : (periodSheet === 'sat'
                ? 'saturday'
                : (periodSheet === 'pub'
                    ? 'public_holiday'
                    : (periodSheet === 'weekday'
                        ? 'weekday'
                        : ((gridMode === 'special' || gridMode === 'sunday')
                            ? gridMode
                            : (selectedDay === 'sunday'
                                ? 'sunday'
                                : normalizeScheduleSheetDay(selectedDay, route.region))))))))
    const sheetKey = scheduleCacheSlot(
        selectedDay,
        route.region,
        direction.toLowerCase(),
        (periodOn || scaledOn || gridMode === 'sunday' || gridMode === 'special') ? route : null
    );
    const noSatService = !periodOn && sheetDayType === 'saturday' && !routeHasSaturdayService(scheds);
    const noPubService = !periodOn && sheetDayType === 'public_holiday'
        && !scheduleHasService(scheds[sheetKey])
        && !routeHasSaturdayService(scheds);
    const noSunService = !periodOn && selectedDay === 'sunday' && gridMode !== 'sunday' && gridMode !== 'special';
    const noServiceSheet = noSatService || noPubService || noSunService;
    // Station list for no-weekend routes comes from the matching weekday sheet
    const weekdaySheetKey = `weekday_to_${direction.toLowerCase()}`;
    // A holiday sheet can list the stations and still have no trains. Keep that
    // station list. The weekday sheet for this spur is the long Northern Line.
    const holidayStationSheet = noPubService && scheds[sheetKey]?.rows?.length
        ? scheds[sheetKey]
        : null;
    const schedule = noServiceSheet
        ? (holidayStationSheet || scheds[weekdaySheetKey] || scheds.weekday_to_a || scheds.weekday_to_b)
        : scheds[sheetKey];
    if (!noServiceSheet && !schedule?.rows?.length) {
        showToast(`No ${sheetDayType === 'public_holiday' ? 'public holiday' : sheetDayType} schedule available for this route.`, 'error');
        return;
    }
    if (noServiceSheet && !schedule?.rows?.length) {
        showToast('No station list available for this route.', 'error');
        return;
    }

    let modal = document.getElementById('full-schedule-modal');
    const alreadyOpen = !!(modal && !modal.classList.contains('hidden'));
    const isFirstOpen = !gridViewEventOpen && !alreadyOpen;
    if (isFirstOpen && typeof window.trackAnalyticsEvent === 'function') {
        gridViewEventOpen = true;
        window.trackAnalyticsEvent('view_full_grid', {
            route: route.name,
            route_id: routeId,
            direction,
            day: selectedDay,
            region_id: route.region || '',
        });
    }

    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'full-schedule-modal';
        modal.className = 'fixed inset-0 bg-white dark:bg-gray-900 z-[125] hidden flex items-center justify-center p-0 full-screen backdrop-blur-md transition-opacity duration-300';
        modal.innerHTML = `
            <div class="bg-white dark:bg-gray-900 rounded-none shadow-2xl w-full h-full min-h-0 flex flex-col overflow-hidden relative transform">
                <div class="px-3 py-1.5 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center gap-2 bg-gray-50 dark:bg-gray-800 z-20 shrink-0">
                    <h3 class="flex-grow min-w-0"></h3>
                    <button type="button" id="close-full-grid-btn" class="p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 shrink-0" aria-label="Close">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <div id="grid-controls" class="px-1.5 py-1.5 flex items-center gap-1 relative z-10 shrink-0 min-w-0"></div>
                <div class="nt-grid-frame relative flex-1 min-h-0">
                    <div id="grid-container" class="h-full overflow-auto bg-white dark:bg-gray-900 relative z-10"></div>
                    <div class="nt-grid-edge-fade" aria-hidden="true"></div>
                    <div class="nt-grid-edge-fade-times" aria-hidden="true"></div>
                </div>
                <div class="shrink-0 p-3 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 z-20">
                    <button type="button" id="close-timetable-footer-btn" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg shadow-md transition-colors text-sm focus:outline-none">Close Timetable</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        const closeGrid = () => {
            closeFullGridModal();
        };
        document.getElementById('close-full-grid-btn')?.addEventListener('click', closeGrid);
        document.getElementById('close-timetable-footer-btn')?.addEventListener('click', closeGrid);
    } else if (!document.getElementById('close-timetable-footer-btn')) {
        const shell = modal.firstElementChild;
        if (shell && !shell.querySelector('#close-timetable-footer-btn')) {
            const footer = document.createElement('div');
            footer.className = 'shrink-0 p-3 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 z-20';
            footer.innerHTML = '<button type="button" id="close-timetable-footer-btn" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg shadow-md transition-colors text-sm focus:outline-none">Close Timetable</button>';
            shell.appendChild(footer);
            document.getElementById('close-timetable-footer-btn')?.addEventListener('click', () => {
                closeFullGridModal();
            });
        }
    }

    // Open first so the tap can paint (INP), then build the heavy grid HTML.
    if (!alreadyOpen) {
        const gridEl = document.getElementById('grid-container');
        const sameBody = !!(lastGridBody
            && lastGridBody.routeId === routeId
            && lastGridBody.direction === direction
            && lastGridBody.selectedDay === selectedDay);
        if (gridEl && (!gridEl.innerHTML.trim() || !sameBody)) {
            gridEl.innerHTML = GRID_LOADING_HTML;
        }
        openSmoothModal('full-schedule-modal');
        if (typeof location !== 'undefined' && location.hash !== '#grid') {
            try { history.pushState({ modal: 'grid' }, '', '#grid'); } catch { /* ignore */ }
        }
        await yieldToPaint();
        if (renderGen !== gridRenderGen) return;
        if (!modal || modal.classList.contains('hidden')) return;
    }

    const destName = displayStationName(window.Renderer._applyUIIntercepts(direction === 'A' ? route.destA : route.destB));
    const oppositeDestName = displayStationName(window.Renderer._applyUIIntercepts(direction === 'A' ? route.destB : route.destA));
    let effectiveDate = 'Standard Schedule';
    const dateCandidates = [schedule?.lastUpdated];
    if (sheetDayType === 'public_holiday') {
        dateCandidates.push(scheds.pub_to_a?.lastUpdated, scheds.pub_to_b?.lastUpdated);
        if (!scheduleHasService(scheds.pub_to_a) && !scheduleHasService(scheds.pub_to_b)) {
            dateCandidates.push(scheds.saturday_to_a?.lastUpdated, scheds.saturday_to_b?.lastUpdated);
        }
    }
    const rawDate = dateCandidates.find((value) => usableScheduleDate(value));
    if (rawDate) {
        const cleanDate = String(rawDate).replace(/^last updated[:\s-]*/i, '').trim();
        effectiveDate = `Effective: ${cleanDate}`;
    } else if (noServiceSheet) {
        effectiveDate = 'Effective: Unknown';
    }

    const headerTitle = modal.querySelector('h3');
    if (headerTitle) {
        headerTitle.innerHTML = `
            <div class="flex flex-col w-full min-w-0 leading-tight">
                <span class="text-sm font-bold text-blue-600 dark:text-blue-400 truncate">Showing trains to ${escapeHTML(destName)}</span>
                <span class="text-[9px] text-gray-400 font-mono truncate">${escapeHTML(effectiveDate)}</span>
            </div>`;
    }

    const isWk = sheetDayType === 'weekday';
    const isSat = sheetDayType === 'saturday';
    const isPub = sheetDayType === 'public_holiday';
    const isSun = sheetDayType === 'sunday';
    const isScaled = sheetDayType === 'scaled';
    const isTemp = sheetDayType === 'temporary';
    const hasSunday = routeHasSundayService(scheds);
    const showScaled = scaledWindowOpen(route);
    const showTemp = tempWindowOpen(route);
    const wkLabel = 'Mon - Fri';
    const satLabel = isWc ? 'Saturday' : 'Sat / Hol';
    const pubLabel = 'Public holiday';
    const sunLabel = 'Sunday';
    const dayDisplay = isTemp ? 'Temporary' : (isScaled ? 'Scaled' : (isSun ? sunLabel : (isPub ? pubLabel : (isSat ? satLabel : wkLabel))));
    const shareUrl = buildGridShareUrl(routeId, direction, sheetDayType);

    if (typeof window !== 'undefined') {
        window._gridShareState = { routeId, dir: direction, day: sheetDayType };
        window.shareCurrentGrid = async () => {
            triggerHaptic();
            const data = { url: shareUrl };
            try {
                if (navigator.share) await navigator.share(data);
                else {
                    await navigator.clipboard.writeText(shareUrl);
                    showToast('Schedule link copied to clipboard!', 'success');
                }
            } catch {
                try {
                    await navigator.clipboard.writeText(shareUrl);
                    showToast('Schedule link copied to clipboard!', 'success');
                } catch {
                    showToast('Could not share link.', 'error');
                }
            }
        };
    }

    if (!window._gridOutsideClickListener) {
        window._gridOutsideClickListener = (e) => {
            const list = document.getElementById('grid-day-list');
            const chevron = document.getElementById('grid-day-chevron');
            if (list && !list.classList.contains('hidden') && !e.target.closest('#grid-day-dropdown-container')) {
                if (typeof toggleDropdownScrim === 'function') toggleDropdownScrim();
                else {
                    list.classList.add('hidden');
                    if (chevron) chevron.classList.remove('rotate-180');
                }
            }
        };
        document.addEventListener('click', window._gridOutsideClickListener);
    }

    const controlsDiv = document.getElementById('grid-controls');
    if (controlsDiv) {
        const satSelected = isSat && !isPub;
        const sundayOption = hasSunday ? `
                    <li data-day="sunday" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer ${isWc ? 'border-b' : ''} flex items-center ${isSun ? 'is-on' : ''}">
                        ${sunLabel}
                    </li>` : '';
        const scaledOption = showScaled ? `
                    <li data-day="scaled" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer border-b flex items-center ${isScaled ? 'is-on' : ''}">
                        Scaled
                    </li>` : '';
        const tempOption = showTemp ? `
                    <li data-day="temporary" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer border-b flex items-center ${isTemp ? 'is-on' : ''}">
                        Temporary
                    </li>` : '';
        const pubOption = isWc ? `
                    <li data-day="public_holiday" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer flex items-center ${isPub ? 'is-on' : ''}">
                        ${pubLabel}
                    </li>` : '';
        controlsDiv.className = 'px-1.5 py-1.5 flex items-center gap-1 relative z-10 shrink-0 min-w-0';
        controlsDiv.innerHTML = `
            <div class="flex items-center gap-1 min-w-0 flex-1 relative" id="grid-day-dropdown-container">
                <button type="button" id="grid-day-trigger" class="flex items-center gap-1 text-[10px] font-bold border rounded-full px-2 py-1 focus:outline-none shrink-0 whitespace-nowrap">
                    <span id="grid-day-display">${dayDisplay}</span>
                    <svg id="grid-day-chevron" class="w-3 h-3 shrink-0 transform transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                <ul id="grid-day-list" class="absolute z-[200] top-[115%] left-0 mt-1 border rounded-xl shadow-2xl hidden flex-col overflow-hidden text-left min-w-[170px]">
                    <li data-day="weekday" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer border-b flex items-center ${isWk ? 'is-on' : ''}">
                        ${wkLabel}
                    </li>
                    <li data-day="saturday" role="option" class="px-4 py-3 text-sm font-bold cursor-pointer ${(hasSunday || isWc) ? 'border-b' : ''} flex items-center ${satSelected ? 'is-on' : ''}">
                        ${satLabel}${!routeHasSaturdayService(scheds) ? '<span class="ml-2 text-[11px] font-semibold text-amber-600 dark:text-amber-400">No trains</span>' : ''}
                    </li>
                    ${sundayOption}
                    ${scaledOption}
                    ${tempOption}
                    ${pubOption}
                </ul>
                <button type="button" id="grid-swap-dir-btn" class="inline-flex items-center justify-center gap-0.5 text-[10px] font-bold rounded-full px-2 py-1 focus:outline-none shrink-0 whitespace-nowrap max-w-[11rem]" title="Swap direction">
                    ${routeArrowSvg('inline-block w-3 h-3 shrink-0')} <span class="truncate">${escapeHTML(oppositeDestName)}</span>
                </button>
            </div>
            <div class="flex items-center gap-1 shrink-0">
                <button type="button" id="grid-export-btn" ${noServiceSheet ? 'disabled aria-disabled="true"' : ''} class="flex items-center gap-0.5 px-1.5 py-1 rounded-full border text-[10px] font-bold whitespace-nowrap focus:outline-none ${noServiceSheet ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}" title="${noServiceSheet ? 'Download unavailable (no weekend timetable)' : 'Download'}">
                    <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                    <span>Download</span>
                </button>
                <button type="button" id="grid-share-btn" ${noServiceSheet ? 'disabled aria-disabled="true"' : ''} class="flex items-center gap-0.5 px-1.5 py-1 rounded-full border text-[10px] font-bold whitespace-nowrap focus:outline-none ${noServiceSheet ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}" title="${noServiceSheet ? 'Share unavailable (no weekend timetable)' : 'Share Link'}">
                    <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"></path></svg>
                    <span>Share</span>
                </button>
            </div>`;

        document.getElementById('grid-day-trigger')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof toggleDropdownScrim === 'function') toggleDropdownScrim('grid-day-list', 'grid-day-chevron');
            else {
                document.getElementById('grid-day-list')?.classList.toggle('hidden');
            }
        });
        controlsDiv.querySelectorAll('#grid-day-list li[data-day]').forEach((li) => {
            li.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const day = li.getAttribute('data-day');
                if (typeof toggleDropdownScrim === 'function') toggleDropdownScrim();
                else {
                    document.getElementById('grid-day-list')?.classList.add('hidden');
                    document.getElementById('grid-day-chevron')?.classList.remove('rotate-180');
                }
                // Explicit dayOverride so Sat/Hol is never auto-forwarded away
                renderFullScheduleGrid(direction, day);
            });
        });
        document.getElementById('grid-swap-dir-btn')?.addEventListener('click', () => {
            renderFullScheduleGrid(direction === 'A' ? 'B' : 'A', sheetDayType);
        });
        if (!noServiceSheet) {
            document.getElementById('grid-export-btn')?.addEventListener('click', () => {
                if (typeof window.takeGridSnapshot === 'function') window.takeGridSnapshot(direction, sheetDayType);
            });
            document.getElementById('grid-share-btn')?.addEventListener('click', () => {
                if (typeof window.shareCurrentGrid === 'function') window.shareCurrentGrid();
            });
        }
    }

    const isTodayType = !autoForwarded && (
        (currentDayType === 'weekday' && sheetDayType === 'weekday') ||
        (currentDayType === 'saturday' && sheetDayType === 'saturday') ||
        (currentDayType === 'sunday' && sheetDayType === 'sunday') ||
        (currentDayType === 'public_holiday' && sheetDayType === 'public_holiday')
    );
    const routeSheetKey = (gridMode === 'sunday' || gridMode === 'special')
        ? (routeSheetKeyForDay(route, selectedDay, direction.toLowerCase()) || sheetKey)
        : (route.sheetKeys?.[sheetKey] || sheetKey);
    if (typeof window !== 'undefined') window._gridSwapDir = direction;
    lastGridBody = {
        noServiceSheet,
        schedule,
        routeName: route.name,
        routeSheetKey,
        routeId,
        direction,
        targetDayIdx,
        isTodayType,
        selectedDay,
        sheetDayType,
        holidayName: sheetDayType === 'public_holiday' ? (holidayNoticeName() || '') : '',
    };
    if (typeof window !== 'undefined') window._gridSelectedDay = selectedDay;
    const html = noServiceSheet
        ? (typeof window.Renderer._buildNoSaturdayGridHTML === 'function'
            ? window.Renderer._buildNoSaturdayGridHTML(schedule, route.name, routeId, sheetDayType, sheetDayType === 'public_holiday' ? (holidayNoticeName() || '') : '')
            : `<div class="p-6 text-center text-sm text-gray-600 dark:text-gray-300">No weekend service on this route. <button type="button" id="grid-switch-weekday-btn" class="underline font-bold">Switch to Mon - Fri</button></div>`)
        : window.Renderer._buildGridHTML(schedule, routeSheetKey, routeId, targetDayIdx, isTodayType, false, selectedDay);
    const grid = document.getElementById('grid-container');
    if (grid) grid.innerHTML = html;
    if (noServiceSheet) bindNoWeekendWeekdaySwitch(direction);
    bindGridExpressSkips();
    bindGridKempNotes();
    bindGridProvNotes();
    bindGridViaNotes();
    bindGridExclusionRefresh();

    if (alreadyOpen && modal?.classList.contains('hidden')) {
        openSmoothModal('full-schedule-modal');
    }
    window.Renderer?.fitGridStatusTags?.(grid);
    if (typeof location !== 'undefined' && location.hash !== '#grid') {
        try { history.pushState({ modal: 'grid' }, '', '#grid'); } catch { /* ignore */ }
    }
    if (!$opsOverlaysReady.get()) {
        ensureOpsOverlaysReady().then(() => paintOpenGridBody());
    }

    bindGridEdgeFade();
    setTimeout(() => {
        alignOpenGrid();
    }, 100);
}

export function attachTimetableGridGlobals() {
    if (typeof window === 'undefined') return;
    window.renderFullScheduleGrid = renderFullScheduleGrid;
    window.applyRouteDeepLink = applyRouteDeepLink;
    window.cancelPendingGridOpen = cancelPendingGridOpen;
    window.markFullGridClosed = markFullGridClosed;
}
