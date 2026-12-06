/**
 * LIVE BOARD UI ORCHESTRATION (Phase 2)
 * Thin controller bridging DOM ↔ live-board.js engine ↔ Renderer
 */
import { ROUTES, FARE_CONFIG, fareMultiplierForListedTicket, getCorridorLabel } from './config.js';
import { normalizeStationName, timeToSeconds, safeStorage, escapeHTML, formatTimeDisplay, formatRouteLabelPlain, formatRouteLabelHtml, expandJhbLabel, applyFittedLabel, fitRouteNameNodes, fitJhbNodes, isRealTime, shortSharedSourceLabel, routeInkClass, routeHexFromClass, routeStripeStyle, trainEndLabelHtml, schedulesBelongToRoute, commuterStationName, sheetStationTitle } from './utils.js';
import { $currentRouteId, $userRegion, $userProfile, $fullDatabase, $schedules } from '../store.js';
import { currentTime, loadAllSchedules, processRouteDataFromDBAsync } from './logic.js';
import { showToast, triggerHaptic, openSmoothModal, closeSmoothModal, yieldToPaint } from './ui.js';
import { applyPilotChrome } from './admin-chrome.js';
import { trackAnalyticsEvent } from './analytics.js';
import { bindAutoLocateTriggers, maybeAutoLocateBoard, noteBoardStationSource } from './auto-locate.js';
import {
    simulateNextActiveService,
    getAllStations,
    getRouteFare,
    getDetailedFare,
    getDetailedFareForRoute,
    populateStationList,
    findNextTrains,
    boardDirectionState,
    sheetsReadyForBoard,
    boardJourneysAreCurrent,
    boardContextKey,
    holdBoardForSheets,
    clearBoardJourneyLists,
    selectedBoardStation,
    updateLastUpdatedText,
    attachLiveBoardGlobals,
    startSmartRefresh,
    buildMergedJourneysForDay,
    commuterEndKey,
    currentScheduleData,
    routeHasSaturdayService
} from './live-board.js';
import { isQuietBoardPaint, liveBoardStaticKey, stampLiveBoardCard } from './live-board-paint.js';
import {
    renderFullScheduleGrid,
    applyRouteDeepLink,
    parseRouteDeepLink,
    attachTimetableGridGlobals
} from './timetable-grid.js';

export { renderFullScheduleGrid, applyRouteDeepLink, parseRouteDeepLink };

const getCurrentTime = () => (typeof window !== 'undefined' && window.currentTime) ? window.currentTime : currentTime;

let boardRefreshQueued = false;
let boardRefreshAgain = false;

/** Paint the pinned route after the tap has drawn, then merge shared corridors. */
export function scheduleBoardRefresh() {
    if (typeof window === 'undefined') {
        findNextTrains();
        updateNextTrainView();
        return;
    }
    if (boardRefreshQueued) {
        boardRefreshAgain = true;
        return;
    }
    boardRefreshQueued = true;
    const finish = () => {
        boardRefreshQueued = false;
        if (boardRefreshAgain) {
            boardRefreshAgain = false;
            scheduleBoardRefresh();
        }
    };
    const run = () => {
        const contextAtPin = boardContextKey();
        let pending = false;
        try {
            pending = !!findNextTrains({ includeShared: false })?.pendingShared;
        } catch (e) {
            console.error(e);
        }
        try { updateNextTrainView(); } catch (e) { console.error(e); }
        if (!pending) {
            finish();
            return;
        }
        const mergeShared = () => {
            try {
                const sameContext = boardContextKey() === contextAtPin;
                if (!sameContext && !sheetsReadyForBoard()) holdBoardForSheets();
                else findNextTrains({ includeShared: true, keepCards: sameContext });
            }
            catch (e) { console.error(e); }
            finish();
        };
        if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') scheduler.yield().then(mergeShared);
        else setTimeout(mergeShared, 0);
    };
    const afterPaint = () => {
        if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') scheduler.yield().then(run);
        else setTimeout(run, 0);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(afterPaint);
    else afterPaint();
}

export function getRoutesForCurrentRegion() {
    const regionalRoutes = {};
    const region = $userRegion.get() || 'GP';
    for (const key in ROUTES) {
        if (ROUTES[key].region === region) regionalRoutes[key] = ROUTES[key];
    }
    return regionalRoutes;
}

/** Hide Select Route Close when there is no current corridor (empty home). */
export function syncRouteModalCloseBtn() {
    const btn = document.getElementById('route-modal-close-btn');
    const overlay = document.getElementById('route-modal');
    const hasRoute = !!$currentRouteId.get();
    if (btn) {
        btn.classList.toggle('hidden', !hasRoute);
        btn.toggleAttribute('disabled', !hasRoute);
        btn.setAttribute('aria-hidden', hasRoute ? 'false' : 'true');
    }
    if (overlay) overlay.dataset.requireRoute = hasRoute ? '0' : '1';
}

/** Region route picker (pin/unpin, cold boot with no pin, header chevron). */
export function openRegionRoutePicker() {
    const routeModal = document.getElementById('route-modal');
    if (routeModal) delete routeModal.dataset.ntRoutePicked;
    const region = $userRegion.get() || 'GP';
    import('./logic.js').then(({ syncRegionDisplayDom }) => {
        syncRegionDisplayDom(region);
    }).catch(() => {});
    openSmoothModal('route-modal');
    syncRouteModalCloseBtn();
    yieldToPaint().then(() => {
        const modal = document.getElementById('route-modal');
        if (!modal || modal.classList.contains('hidden')) return;
        if (typeof window !== 'undefined' && window.Renderer?.renderRouteMenu) {
            window.Renderer.renderRouteMenu('route-list', getRoutesForCurrentRegion(), $currentRouteId.get());
        }
    }).catch(() => {});
}

export function _renderNextTrainList() {
    const input = document.getElementById('station-search-input');
    const select = document.getElementById('station-select');
    const list = document.getElementById('next-train-autocomplete-list');
    if (!input || !select || !list) return;

    const matches = getAllStations();
    const listKey = `${matches.join('\n')}|${$fullDatabase.get() ? '1' : '0'}`;
    if (list.dataset.stationKey === listKey && list.childElementCount > 0) {
        list.classList.remove('hidden');
        return;
    }
    list.innerHTML = '';
    list.classList.remove('hidden');
    const paint = () => {
        if (!list.isConnected || list.classList.contains('hidden')) return;
        list.dataset.stationKey = listKey;
        list.innerHTML = '';
        if (matches.length === 0) {
            const li = document.createElement('li');
            if (!$fullDatabase.get()) {
                li.className = "p-4 text-sm text-blue-600 dark:text-blue-400 font-bold flex items-center justify-center bg-blue-50 dark:bg-blue-900/20";
                li.innerHTML = `<svg class="animate-spin -ml-1 mr-2 h-5 w-5 text-blue-500" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Loading stations... please wait`;
            } else {
                li.className = "p-4 text-sm text-gray-400 italic text-center";
                li.textContent = "No stations on this route";
            }
            list.appendChild(li);
        } else {
            matches.forEach(station => {
                const li = document.createElement('li');
                li.className = "p-3.5 border-b border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-base sm:text-lg font-medium text-gray-700 dark:text-gray-200 transition-colors";
                li.textContent = commuterStationName(station);
                li.onclick = () => {
                    input.value = commuterStationName(station);
                    select.value = station;
                    select.dispatchEvent(new Event('change'));
                    list.classList.add('hidden');
                };
                list.appendChild(li);
            });
        }
    };
    if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function') scheduler.yield().then(paint);
    else setTimeout(paint, 0);
}

export function setupNextTrainAutocomplete() {
    const input = document.getElementById('station-search-input');
    const select = document.getElementById('station-select');
    if (!input || !select) return;

    select.classList.add('hidden');
    input.classList.remove('hidden');
    if (input.parentNode && getComputedStyle(input.parentNode).position === 'static') {
        input.parentNode.style.position = 'relative';
    }

    let list = document.getElementById('next-train-autocomplete-list');
    if (!list && input.parentNode) {
        list = document.createElement('ul');
        list.id = 'next-train-autocomplete-list';
        list.className = "absolute z-50 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-b-lg shadow-xl max-h-60 overflow-y-auto hidden mt-1 left-0 custom-scrollbar text-left";
        input.parentNode.appendChild(list);
    }

    const chevron = document.getElementById('next-train-chevron');
    const fieldWrap = document.getElementById('station-field-wrap') || input.closest('.relative') || input.parentElement;
    const toggle = (e) => {
        if (e) e.stopPropagation();
        if (!list) return;
        if (list.classList.contains('hidden')) _renderNextTrainList();
        else list.classList.add('hidden');
    };

    if (!input.dataset.acBound) {
        input.dataset.acBound = '1';
        input.addEventListener('click', toggle);
        if (chevron) chevron.addEventListener('click', toggle);
        // Wider hit target: empty padding / wrapper around the field also opens the list.
        // The list is rendered *inside* this wrapper, so clicks on an option must be
        // ignored here — otherwise selecting a station closes the list and this
        // handler immediately toggles it back open.
        fieldWrap?.addEventListener('click', (e) => {
            if (list?.contains(e.target)) return;
            if (e.target.closest('#locate-btn')) return;
            if (e.target === input || e.target === chevron || chevron?.contains(e.target)) return;
            toggle(e);
        });
        document.addEventListener('click', (e) => {
            if (!list || list.classList.contains('hidden')) return;
            if (!fieldWrap?.contains(e.target) && !list.contains(e.target)) {
                list.classList.add('hidden');
            }
        });
    }
}

/** True when Trip Planner From already has a station the commuter chose. */
export function plannerFromIsSet(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    const input = doc.getElementById('planner-from-search');
    const select = doc.getElementById('planner-from');
    if (String(input?.value || '').trim()) return true;
    if (String(input?.dataset?.resolvedValue || '').trim()) return true;
    if (String(select?.value || '').trim()) return true;
    return false;
}

/** Mirror Live Board station into Trip Planner "From" field (SPA ui.js parity). */
export function syncPlannerFromMain(stationName) {
    if (!stationName) return;
    if (plannerFromIsSet()) return;
    const plannerInput = document.getElementById('planner-from-search');
    const plannerSelect = document.getElementById('planner-from');
    if (!plannerInput || !plannerSelect) return;
    let opt = Array.from(plannerSelect.options).find((o) => o.value === stationName);
    if (!opt) {
        opt = document.createElement('option');
        opt.value = stationName;
        opt.textContent = commuterStationName(stationName);
        plannerSelect.appendChild(opt);
    }
    plannerSelect.value = stationName;
    plannerInput.value = commuterStationName(stationName);
    plannerInput.dataset.resolvedValue = stationName;
}

export function renderNoService(element, destination) {
    if (!element || !window.Renderer) return;
    const routeId = $currentRouteId.get();
    if (!routeId || !ROUTES[routeId]) return;
    const selectedStation = document.getElementById('station-select')?.value || "";
    const simResult = simulateNextActiveService(selectedStation, destination);
    window.Renderer.renderNoService(element, destination, simResult?.train || null, simResult?.daysAhead || 1);
}

export function renderNoWeekendService(element, destination) {
    if (!element || !window.Renderer) return;
    const routeId = $currentRouteId.get();
    if (!routeId || !ROUTES[routeId]) return;
    const selectedStation = document.getElementById('station-select')?.value || "";
    const simResult = simulateNextActiveService(selectedStation, destination);
    window.Renderer.renderNoWeekendService(element, destination, simResult?.train || null, simResult?.daysAhead || 1);
}

export function renderNextAvailableTrain(element, destination) {
    if (!element || !window.Renderer) return;
    const selectedStation = document.getElementById('station-select')?.value || "";
    const simResult = simulateNextActiveService(selectedStation, destination);
    if (!simResult) {
        const emptyKey = liveBoardStaticKey('empty', destination, 'none');
        if (isQuietBoardPaint() && element.getAttribute('data-nt-board-key') === emptyKey) return;
        window.Renderer.renderEmptyScheduledBoard(element, 'No upcoming trains.');
        stampLiveBoardCard(element, emptyKey);
        return;
    }
    window.Renderer.renderNextAvailableTrain(element, destination, simResult.train, simResult.dayInfo.name, simResult.dayInfo.type, simResult.daysAhead);
}

export function processAndRenderJourney(allJourneys, element, _header, destination) {
    if (!element || !Array.isArray(allJourneys)) return;
    const selectedStation = selectedBoardStation();
    const state = boardDirectionState(selectedStation, destination, sheetsReadyForBoard());
    if (state === 'placeholder') {
        clearBoardJourneyLists();
        const a = document.getElementById('pretoria-time');
        const b = document.getElementById('pienaarspoort-time');
        const key = liveBoardStaticKey('placeholder');
        const shown = (el) => el
            && el.getAttribute('data-nt-board-key') === key
            && String(el.textContent || '').includes('Select station above');
        if (shown(a) && shown(b)) return;
        window.Renderer?.renderPlaceholder?.(a, b);
        return;
    }
    if (state === 'here') {
        if (destination) delete currentScheduleData[destination];
        window.Renderer?.renderAtDestination?.(element);
        return;
    }
    if (state === 'await') {
        const awaitKey = liveBoardStaticKey('await');
        if (element.getAttribute('data-nt-board-key') === awaitKey) return;
        window.Renderer?.renderSkeletonLoader?.(element);
        stampLiveBoardCard(element, awaitKey);
        if (destination) delete currentScheduleData[destination];
        return;
    }
    // Look ahead past invalid cells ("Monte", etc.) to the next real clock departure
    const validJourneys = allJourneys.filter((j) => isRealTime(j.departureTime || j.train1?.departureTime));
    if (destination) currentScheduleData[destination] = validJourneys;
    const nowInSeconds = timeToSeconds(getCurrentTime() || '00:00:00');
    // Cancelled / no-service columns still appear in Upcoming; live board skips them.
    // Special trains (exclusion type special) still run on the board.
    const runnable = validJourneys.filter((j) => {
        const t = j.exclusionType || (j.isExcluded ? 'banned' : null);
        return !t || t === 'special';
    });
    const remaining = runnable.filter(j => timeToSeconds(j.departureTime || j.train1.departureTime) >= nowInSeconds);
    const nextJourney = remaining[0] || null;
    const firstTrainName = runnable.length > 0 ? (runnable[0].train || runnable[0].train1.train) : null;

    if (nextJourney && window.Renderer) {
        const journeyTrainName = nextJourney.train || nextJourney.train1.train;
        nextJourney.isFirstTrain = (journeyTrainName === firstTrainName);
        const remainingNames = new Set(remaining.map(j => j.train || j.train1.train));
        nextJourney.isLastTrain = (remainingNames.size === 1);
        window.Renderer.renderJourney(element, nextJourney, destination);
        import('./delay-reports.js').then((m) => m.hydrateTrainReportSlots(element)).catch(() => {});
        import('./ride-pings.js').then((m) => m.paintLiveDirectionHeaders?.()).catch(() => {});
    } else if (runnable.length === 0 && validJourneys.length === 0) {
        const dayType = (typeof window !== 'undefined' && window.currentDayType) ? window.currentDayType : 'weekday';
        if (dayType === 'saturday' && !routeHasSaturdayService() && typeof window.renderNoWeekendService === 'function') {
            window.renderNoWeekendService(element, destination);
        } else {
            const emptyKey = liveBoardStaticKey('empty', destination, 'nosched');
            const showingEmpty = element.getAttribute('data-nt-board-key') === emptyKey
                && String(element.textContent || '').includes('No scheduled trains');
            if (isQuietBoardPaint() && showingEmpty) return;
            if (!window.Renderer) return;
            window.Renderer.renderEmptyScheduledBoard(element, 'No scheduled trains.');
            stampLiveBoardCard(element, emptyKey);
        }
    } else {
        renderNextAvailableTrain(element, destination);
    }
}

export function updateFareDisplay(sheetKey) {
    const fareContainer = document.getElementById('fare-container');
    const passengerLabel = document.getElementById('passenger-type-label');
    const fareAmount = document.getElementById('fare-amount');
    const fareType = document.getElementById('fare-type');
    if (!fareContainer) return;

    const profile = $userProfile.get() || 'Adult';
    if (passengerLabel) passengerLabel.textContent = profile;

    const fareData = getRouteFare(sheetKey);
    const detailed = getDetailedFare(sheetKey) || getDetailedFare(null);

    // SPA fare chrome: blue wash, absolute chevron, pill fare-type tags
    fareContainer.className = 'mb-4 py-2 px-3 rounded-xl flex items-center justify-between gap-2 shadow-sm min-h-[44px] pr-9 relative transition-colors group bg-blue-50 dark:bg-gray-800 border border-blue-100 dark:border-gray-700';

    const chevron = document.getElementById('fare-chevron');
    if (detailed?.prices) {
        fareContainer.onclick = () => openFareModal(detailed);
        fareContainer.classList.add('cursor-pointer', 'hover:bg-blue-100', 'dark:hover:bg-gray-700');
        fareContainer.setAttribute('aria-label', `${profile} fare details`);
        if (chevron) chevron.classList.remove('hidden');
    } else {
        fareContainer.onclick = null;
        fareContainer.classList.remove('cursor-pointer', 'hover:bg-blue-100', 'dark:hover:bg-gray-700');
        fareContainer.removeAttribute('aria-label');
        if (chevron) chevron.classList.add('hidden');
    }

    if (fareData) {
        if (fareAmount) {
            fareAmount.textContent = `R${fareData.price}`;
            fareAmount.className = 'text-xl font-black text-gray-900 dark:text-white leading-none';
        }
        if (fareType) {
            fareType.classList.remove('hidden');
            if (fareData.isPromo) {
                fareType.textContent = fareData.discountLabel || 'Discounted';
                fareType.className = 'text-[10px] font-bold text-purple-600 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/50 px-1.5 py-0.5 rounded-full mt-0.5 max-w-full truncate inline-block';
            } else if (fareData.isOffPeak) {
                const end = Number(FARE_CONFIG.offPeakEnd);
                const endH = Math.floor(end);
                const endM = Math.round((end - endH) * 60);
                const until = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
                fareType.textContent = `Off-Peak · 40% Off until ${until}`;
                // Darker green ink on a soft wash + border — keeps the green cue without low-contrast text
                fareType.className = 'text-[10px] font-bold text-emerald-900 dark:text-emerald-100 bg-emerald-50 dark:bg-emerald-950/55 border border-emerald-300/80 dark:border-emerald-700/70 px-1.5 py-0.5 rounded-full mt-0.5 max-w-full truncate inline-block';
            } else {
                fareType.textContent = 'Standard Fare';
                fareType.className = 'text-[10px] font-bold text-gray-600 dark:text-gray-400 bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded-full mt-0.5 max-w-full truncate inline-block';
            }
        }
    } else {
        if (fareAmount) {
            fareAmount.textContent = 'R --.--';
            fareAmount.className = 'text-xl font-black text-gray-300 dark:text-gray-600 leading-none';
        }
        if (fareType) fareType.className = 'hidden';
    }

    fareContainer.classList.remove('hidden');
}

export function openFareModalForCurrentRoute() {
    const detailed = getDetailedFare(null);
    if (detailed?.prices) {
        openFareModal(detailed);
        return true;
    }
    showToast('Ticket prices unavailable for this route yet.', 'info', 2200);
    return false;
}

/** Open the ticket-price table for a corridor (full train sheet Max. Single Fare). */
export function openFareModalForRoute(routeId) {
    const id = String(routeId || '').trim();
    const detailed = id ? getDetailedFareForRoute(id) : getDetailedFare(null);
    if (detailed?.prices) {
        openFareModal(detailed, id || undefined);
        return true;
    }
    showToast('Ticket prices unavailable for this route yet.', 'info', 2200);
    return false;
}

/** Ticket Prices vibrates when it opens. Closing does not. */
export function closeFareModal() {
    closeSmoothModal('fare-modal');
}

export function openFareModal(fareDetails, routeIdOverride) {
    triggerHaptic();
    if (!fareDetails) return;

    let modal = document.getElementById('fare-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fare-modal';
        modal.className = 'fixed inset-0 bg-black/80 z-[140] hidden flex items-center justify-center p-4 backdrop-blur-sm transition-opacity duration-300';
        modal.innerHTML = `
            <div class="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm flex flex-col transform transition-transform duration-300 scale-95 max-h-[85vh]">
                <div class="p-4 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center bg-white dark:bg-gray-800 rounded-t-2xl shrink-0">
                    <h3 class="text-lg font-bold text-gray-900 dark:text-white flex flex-col items-start justify-center" id="fare-zone-badge">Ticket Prices</h3>
                    <button type="button" id="fare-modal-x-btn" class="p-2 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-600 transition focus:outline-none" aria-label="Close">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <div class="p-6 overflow-y-auto flex-grow text-gray-700 dark:text-gray-300">
                    <div id="fare-table-content" class="space-y-0"></div>
                    <p id="fare-confirm-note" class="text-[10px] text-gray-500 dark:text-gray-400 text-center mt-6">Prices are subject to change. Confirm at station.</p>
                    <p class="text-[10px] text-gray-500 dark:text-gray-400 text-center mt-1">Off-Peak Fares apply weekdays between 09:30 and 14:30.</p>
                </div>
                <div class="p-4 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-b-2xl shrink-0">
                    <button type="button" id="fare-modal-close-btn" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition-colors focus:outline-none">Close</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        document.getElementById('fare-modal-x-btn')?.addEventListener('click', () => closeFareModal());
        document.getElementById('fare-modal-close-btn')?.addEventListener('click', () => closeFareModal());
    }

    const routeId = routeIdOverride || $currentRouteId.get();
    const routeNameHtml = routeId && ROUTES[routeId] ? formatRouteLabelHtml(ROUTES[routeId].name) : '';
    const zoneEl = document.getElementById('fare-zone-badge');
    if (zoneEl) {
        zoneEl.innerHTML = `
            <div class="flex items-center">Ticket Prices <span class="nt-fare-zone-chip text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/50 ml-2 px-2 py-0.5 rounded-full uppercase tracking-widest">Zone ${String(fareDetails.code || '').replace(/^Z/i, '')}</span></div>
            ${routeNameHtml ? `<span class="text-xs text-gray-500 dark:text-gray-400 font-medium mt-0.5">${routeNameHtml}</span>` : ''}`;
    }

    const tableEl = document.getElementById('fare-table-content');
    if (tableEl && fareDetails.prices) {
        const profileName = $userProfile.get() || 'Adult';
        const prices = fareDetails.prices;
        const calc = (base, kind) => (Math.ceil((base * fareMultiplierForListedTicket(profileName, kind)) * 2) / 2).toFixed(2);
        tableEl.innerHTML = `
            <div class="flex justify-between items-center py-3 border-b border-dashed border-gray-300 dark:border-gray-600"><span class="text-gray-600 dark:text-gray-400 text-sm font-bold">Single Trip</span><span class="font-black text-gray-900 dark:text-white text-lg">R${calc(prices.single, 'single')}</span></div>
            <div class="flex justify-between items-center py-3 border-b border-dashed border-gray-300 dark:border-gray-600"><span class="text-gray-600 dark:text-gray-400 text-sm font-bold">Return Trip</span><span class="font-black text-gray-900 dark:text-white text-lg">R${calc(prices.return, 'return')}</span></div>
            <div class="flex justify-between items-center py-3 border-b border-dashed border-gray-300 dark:border-gray-600"><span class="text-gray-600 dark:text-gray-400 text-sm font-bold">Weekly <span class="opacity-70 font-normal">(Mon-Fri)</span></span><span class="font-black text-gray-900 dark:text-white text-lg">R${calc(prices.weekly_mon_fri, 'pass')}</span></div>
            <div class="flex justify-between items-center py-3 border-b border-dashed border-gray-300 dark:border-gray-600"><span class="text-gray-600 dark:text-gray-400 text-sm font-bold">Weekly <span class="opacity-70 font-normal">(Mon-Sat)</span></span><span class="font-black text-gray-900 dark:text-white text-lg">R${calc(prices.weekly_mon_sat, 'pass')}</span></div>
            <div class="flex justify-between items-center py-3"><span class="text-gray-600 dark:text-gray-400 text-sm font-bold">Monthly Pass</span><span class="font-black text-gray-900 dark:text-white text-lg">R${calc(prices.monthly, 'pass')}</span></div>
            <p class="text-[10px] text-gray-500 dark:text-gray-400 text-center mt-2">Monthly fares apply from 1 December 2026.</p>`;
    }

    const noteEl = document.getElementById('fare-confirm-note');
    if (noteEl) {
        const zone = String(fareDetails.code || '').toUpperCase();
        noteEl.textContent = zone === 'Z1'
            ? 'Prices are subject to change. Confirm at station.'
            : 'Shorter Trips may cost less. Confirm at station.';
    }

    openSmoothModal('fare-modal');
}

/** Shrink the upcoming-trains route line so it never wraps. */
function fitScheduleModalRouteTitle(el) {
    if (!el) return;
    const box = el.parentElement;
    if (!box) return;
    el.style.whiteSpace = 'nowrap';
    el.style.fontSize = '';
    const maxPx = parseFloat(window.getComputedStyle(el).fontSize) || 18;
    const minPx = 11;
    const width = box.clientWidth;
    if (width <= 0) return;
    if (el.scrollWidth <= width + 1) return;
    let lo = minPx;
    let hi = maxPx;
    let best = minPx;
    for (let i = 0; i < 14; i += 1) {
        const mid = (lo + hi) / 2;
        el.style.fontSize = `${mid}px`;
        if (el.scrollWidth <= width + 1) {
            best = mid;
            lo = mid;
        } else {
            hi = mid;
        }
    }
    el.style.fontSize = `${best}px`;
}

function setScheduleModalTitle(fromStationName, destLabel, titleSuffix) {
    const modalTitle = document.getElementById('modal-title');
    const routeEl = document.getElementById('modal-title-route');
    const dayEl = document.getElementById('modal-title-day');
    const routeText = `${fromStationName} → ${destLabel}`;
    const dayLabel = String(titleSuffix || '').replace(/^\s*\(|\)\s*$/g, '').trim();
    if (routeEl) routeEl.textContent = routeText;
    else if (modalTitle) modalTitle.textContent = dayLabel ? `${routeText} (${dayLabel})` : routeText;
    if (dayEl) {
        dayEl.textContent = dayLabel;
        dayEl.classList.toggle('hidden', !dayLabel);
    }
    if (modalTitle) {
        modalTitle.setAttribute('aria-label', dayLabel ? `${routeText} (${dayLabel})` : routeText);
    }
    const runFit = () => fitScheduleModalRouteTitle(routeEl);
    requestAnimationFrame(runFit);
    setTimeout(runFit, 80);
    setTimeout(runFit, 360);
}

/** First explicit pick in a region with no pin becomes that region's default. */
export function pinRouteIfRegionHasNoDefault(routeId) {
    if (!routeId || !ROUTES[routeId] || ROUTES[routeId].isActive === false) return false;
    const region = ROUTES[routeId].region || $userRegion.get() || 'GP';
    const key = 'defaultRoute_' + region;
    try {
        if (safeStorage.getItem(key)) return false;
        safeStorage.setItem(key, routeId);
        import('./account.js').then((m) => m.syncAccountPinnedRoutesNow?.()).catch(() => {});
        return true;
    } catch {
        return false;
    }
}

export function updatePinUI() {
    const routeId = $currentRouteId.get();
    const region = $userRegion.get() || 'GP';
    const pinned = !!routeId && safeStorage.getItem('defaultRoute_' + region) === routeId;
    document.getElementById('pin-outline')?.classList.toggle('hidden', pinned);
    document.getElementById('pin-filled')?.classList.toggle('hidden', !pinned);
    const pinBtn = document.getElementById('pin-route-btn');
    if (pinBtn) pinBtn.title = pinned ? 'Unpin this route' : 'Pin this route as default';
    // SPA parity: the route menu carries the "Pinned:" section, so it must be
    // repainted whenever the pin or the active route changes.
    const routeModal = typeof document !== 'undefined' ? document.getElementById('route-modal') : null;
    const menuOpen = !!(routeModal && !routeModal.classList.contains('hidden'));
    // A route tap closes this sheet. Rebuilding the whole list on that tap
    // was the lag when commuters switched corridors quickly.
    const picking = routeModal?.dataset.ntRoutePicked === '1';
    if (menuOpen && !picking && typeof window !== 'undefined' && window.Renderer?.renderRouteMenu) {
        window.Renderer.renderRouteMenu('route-list', getRoutesForCurrentRegion(), routeId);
    }
    try { applyPilotChrome(); } catch { /* ignore */ }
}

export function selectProfile(profileType) {
    $userProfile.set(profileType);
    safeStorage.setItem('userProfile', profileType);
    closeSmoothModal('profile-modal');
    scheduleBoardRefresh();
    // Keep the open Ticket Prices sheet and homepage fare chip in sync with the
    // session passenger type (scholar / pensioner / adult multipliers).
    try {
        const detailed = getDetailedFare(null);
        if (detailed?.prices) {
            const fareModal = document.getElementById('fare-modal');
            if (fareModal && !fareModal.classList.contains('hidden')) {
                openFareModal(detailed);
            }
            updateFareDisplay(null);
        } else {
            updateFareDisplay(null);
        }
    } catch { /* ignore */ }
    showToast(`Profile set to ${profileType}`, 'success', 1500);
    if (typeof window.pushSignedInPrefs === 'function') {
        window.pushSignedInPrefs({ passengerType: profileType });
    }
}

export function loadUserProfile() {
    const saved = safeStorage.getItem('userProfile');
    if (saved) $userProfile.set(saved);
}

export function updateNextTrainView() {
    const routeId = $currentRouteId.get();
    const route = routeId ? ROUTES[routeId] : null;
    const rawName = route?.name || 'Select a route';
    const labelPlain = formatRouteLabelPlain(rawName);
    const longPlain = expandJhbLabel(labelPlain);
    const shortHtml = formatRouteLabelHtml(rawName);
    const longHtml = formatRouteLabelHtml(expandJhbLabel(rawName));
    const expands = longPlain !== labelPlain;

    const title = document.getElementById('route-subtitle-text');
    if (title) {
        const color = route?.colorClass
            ? `text-base sm:text-lg font-medium ${route.colorClass}`
            : 'text-base sm:text-lg font-medium text-gray-700 dark:text-gray-200';
        const fitClass = expands ? 'whitespace-nowrap overflow-hidden' : 'line-clamp-2';
        title.className = `${color} group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors ${fitClass} w-full text-center leading-tight`;
        const lineHex = String(route?.colorClass || '').match(/#([0-9a-fA-F]{6})/);
        if (lineHex) title.style.setProperty('--nt-line', `#${lineHex[1]}`);
        else title.style.removeProperty('--nt-line');
        if (expands) applyFittedLabel(title, shortHtml, longHtml, true);
        else title.innerHTML = shortHtml;
        title.title = longPlain;
        try {
            if (route?.name) safeStorage.setItem('nt_last_route_label', labelPlain);
            else safeStorage.removeItem('nt_last_route_label');
        } catch { /* ignore */ }
    }

    // Parent corridor under home route pill (all regions)
    const corridorEl = document.getElementById('route-corridor-label');
    const corridor = getCorridorLabel(route);
    if (corridorEl) {
        if (corridor) {
            corridorEl.classList.remove('invisible');
            corridorEl.removeAttribute('aria-hidden');
            applyFittedLabel(corridorEl, corridor, expandJhbLabel(corridor), false);
            corridorEl.title = expandJhbLabel(corridor);
        } else {
            corridorEl.textContent = '';
            corridorEl.classList.add('invisible');
            corridorEl.setAttribute('aria-hidden', 'true');
        }
    }

    // Direction headers: real dest names as soon as a route is known (not "Dest A/B")
    const pretH = document.getElementById('pretoria-header');
    const pienH = document.getElementById('pienaarspoort-header');
    if (route?.destA && route?.destB) {
        const uiA = window.Renderer?._applyUIIntercepts
            ? window.Renderer._applyUIIntercepts(route.destA).toUpperCase()
            : String(route.destA).replace(/ STATION/gi, '').toUpperCase();
        const uiB = window.Renderer?._applyUIIntercepts
            ? window.Renderer._applyUIIntercepts(route.destB).toUpperCase()
            : String(route.destB).replace(/ STATION/gi, '').toUpperCase();
        if (pretH) {
            pretH.classList.add('flex', 'items-center', 'justify-center', 'gap-1.5', 'flex-wrap');
            const span = pretH.querySelector('[data-header-dest]');
            if (span) span.textContent = uiA;
            else pretH.innerHTML = `Next train to <span data-header-dest class="text-blue-500 dark:text-blue-400">${uiA}</span>`;
        }
        if (pienH) {
            pienH.classList.add('flex', 'items-center', 'justify-center', 'gap-1.5', 'flex-wrap');
            const span = pienH.querySelector('[data-header-dest]');
            if (span) span.textContent = uiB;
            else pienH.innerHTML = `Next train to <span data-header-dest class="text-blue-500 dark:text-blue-400">${uiB}</span>`;
        }
        import('./ride-pings.js').then((m) => m.paintLiveDirectionHeaders?.()).catch(() => {});
    } else {
        if (pretH) pretH.innerHTML = 'Next train to <span data-header-dest class="text-blue-500 dark:text-blue-400">…</span>';
        if (pienH) pienH.innerHTML = 'Next train to <span data-header-dest class="text-blue-500 dark:text-blue-400">…</span>';
    }

    // SPA: show/hide the timetable CTA with the route, don't leave a disabled ghost button
    const gridTrigger = document.getElementById('grid-trigger-container');
    if (gridTrigger) {
        gridTrigger.classList.toggle('hidden', !(route && route.isActive));
    }
}

export function openScheduleModal(destination, dayOverride = null) {
    triggerHaptic();
    const modalList = document.getElementById('modal-list');
    if (!modalList) return;

    const routeId = $currentRouteId.get();
    const route = routeId ? ROUTES[routeId] : null;
    if (!route) return;

    const stationSelect = document.getElementById('station-select');
    const selectedStation = stationSelect?.value || '';
    let journeys = [];
    let titleSuffix = '';
    let targetDayIdx = (typeof window !== 'undefined' && window.currentDayIndex !== undefined)
        ? window.currentDayIndex
        : new Date().getDay();

    if (dayOverride) {
        const simResult = typeof window.simulateNextActiveService === 'function'
            ? window.simulateNextActiveService(selectedStation, destination)
            : null;

        if (simResult && simResult.dayInfo?.type === dayOverride) {
            targetDayIdx = simResult.dayInfo.idx;
            titleSuffix = ` (${simResult.dayInfo.name})`;
        } else if (dayOverride === 'weekday') {
            targetDayIdx = 1;
            titleSuffix = ' (Weekday)';
        } else if (dayOverride === 'saturday') {
            targetDayIdx = 6;
            titleSuffix = ' (Weekend/Holiday)';
        } else if (dayOverride === 'public_holiday') {
            targetDayIdx = 6;
            titleSuffix = ' (Public Holiday)';
        }

        // Same shared-corridor merge as See upcoming trains (From De Wildt, etc.).
        if (selectedStation) {
            journeys = buildMergedJourneysForDay({
                route,
                selectedStation,
                destination,
                dayType: dayOverride === 'sunday' ? 'weekday' : dayOverride,
                dayIdx: targetDayIdx,
            });
        }
    } else {
        journeys = currentScheduleData?.[destination] || [];
        if ((!journeys || journeys.length === 0) && selectedStation) {
            const dayType = (typeof window !== 'undefined' && window.currentDayType) || 'weekday';
            journeys = buildMergedJourneysForDay({
                route,
                selectedStation,
                destination,
                dayType,
                dayIdx: targetDayIdx,
            });
        }
    }

    journeys = (journeys || []).filter((j) => isRealTime(j.departureTime || j.train1?.departureTime));
    if (journeys.length === 0) {
        showToast('No trains found for this schedule.', 'error');
        return;
    }

    const fromStationName = selectedStation
        ? (window.Renderer?._applyUIIntercepts(selectedStation) || selectedStation.replace(/ STATION/gi, ''))
        : 'Upcoming Trains';
    const destLabel = window.Renderer?._applyUIIntercepts(destination) || destination.replace(/ STATION/gi, '');
    setScheduleModalTitle(fromStationName, destLabel, titleSuffix);

    const toTitleCase = (str) => sheetStationTitle(str);

    modalList.innerHTML = '';
    const nowSeconds = timeToSeconds(getCurrentTime() || '00:00:00');
    let firstNextTrainFound = false;

    journeys.forEach((j) => {
        const dep = j.departureTime || j.train1?.departureTime;
        const trainName = j.train || j.train1?.train;
        const type = j.type === 'transfer' ? 'Transfer' : 'Direct';
        const exclusionType = j.exclusionType || (j.isExcluded ? 'banned' : null);
        const depSeconds = timeToSeconds(dep);
        let isPassed = false;
        if (!dayOverride) isPassed = depSeconds < nowSeconds;

        let divClass = 'p-3 rounded flex justify-between items-center gap-3 transition-opacity duration-300';
        if (exclusionType && exclusionType !== 'special') {
            divClass += ' bg-red-50 dark:bg-red-900/20 opacity-90';
        } else if (exclusionType === 'special') {
            divClass += ' bg-green-50 dark:bg-green-900/20 opacity-95';
        } else {
            divClass += isPassed
                ? ' bg-gray-50 dark:bg-gray-800 opacity-50 grayscale'
                : ' bg-white dark:bg-gray-700';
        }

        const isForeignLine = !!j.sourceRoute
            && String(j.sourceRoute).trim().toLowerCase() !== String(route.name || '').trim().toLowerCase();
        const lineInk = routeInkClass(ROUTES, j.sourceRoute);
        const stripeStyle = isForeignLine ? routeStripeStyle(lineInk) : '';
        if (stripeStyle) divClass += ' nt-row-stripe';

        const div = document.createElement('div');
        div.className = divClass;
        if (stripeStyle) div.style.setProperty('--nt-route', routeHexFromClass(lineInk));
        if ((!exclusionType || exclusionType === 'special') && !isPassed && !firstNextTrainFound && !dayOverride) {
            div.id = 'next-train-marker';
            firstNextTrainFound = true;
        }

        const ink = routeInkClass(ROUTES, j.sourceRoute) || ROUTES[routeId]?.colorClass || '';
        const listedEnd = toTitleCase(String(destination || '').replace(/ STATION/gi, ''));
        let sharedTag = '';
        if (j.isShared && j.sourceRoute) {
            const routeName = shortSharedSourceLabel(j.sourceRoute);

            if (j.isDivergent) {
                const divDest = toTitleCase(window.Renderer?._applyUIIntercepts(j.actualDestName) || j.actualDestName || '');
                sharedTag = trainEndLabelHtml({
                    kind: 'caution',
                    name: divDest,
                    colorClass: ink,
                    spoken: `Does not continue to ${listedEnd}. Goes to ${divDest}.`,
                });
            } else {
                sharedTag = trainEndLabelHtml({
                    kind: 'from',
                    name: toTitleCase(routeName),
                    colorClass: ink,
                    spoken: `From ${toTitleCase(routeName)}`,
                });
            }
        }

        const formattedDep = formatTimeDisplay(dep);
        let rightPillHTML = '';
        let isShortTrip = false;
        let shortDestName = '';

        if (j.type === 'direct' && j.actualDestination) {
            const actual = commuterEndKey(j.actualDestination);
            const target = commuterEndKey(destination);
            if (actual !== target) {
                isShortTrip = true;
                shortDestName = toTitleCase(String(j.actualDestination).replace(/ STATION/gi, ''));
            }
        }

        if (exclusionType && exclusionType !== 'special') {
            rightPillHTML = '<span class="text-sm font-semibold text-red-600 dark:text-red-400">No service</span>';
        } else if (sharedTag) {
            rightPillHTML = sharedTag;
        } else if (type === 'Direct') {
            const terminusLabel = isShortTrip
                ? shortDestName
                : toTitleCase(String(destination || j.actualDestination || '').replace(/ STATION/gi, ''));
            rightPillHTML = terminusLabel
                ? (isShortTrip
                    ? trainEndLabelHtml({
                        kind: 'caution',
                        name: terminusLabel,
                        colorClass: ink,
                        spoken: `Does not continue to ${listedEnd}. Goes to ${terminusLabel}.`,
                    })
                    : trainEndLabelHtml({
                        kind: 'to',
                        name: terminusLabel,
                        colorClass: ink,
                        spoken: `To ${terminusLabel}`,
                    }))
                : trainEndLabelHtml({ kind: 'to', name: 'terminus', colorClass: ink, spoken: 'To terminus' });
        } else {
            let transferName = '';
            if (j.train1?.headboardDestination) {
                transferName = toTitleCase(String(j.train1.headboardDestination).replace(/ STATION/gi, ''));
                rightPillHTML = trainEndLabelHtml({
                    kind: 'to',
                    name: transferName,
                    colorClass: ink,
                    spoken: `To ${transferName}`,
                });
            } else if (j.train1?.terminationStation) {
                transferName = toTitleCase(String(j.train1.terminationStation).replace(/ STATION/gi, ''));
                rightPillHTML = `<span class="text-sm font-semibold text-gray-500 dark:text-gray-400">Transfer at ${escapeHTML(transferName)}</span>`;
            } else {
                rightPillHTML = '<span class="text-sm font-semibold text-gray-500 dark:text-gray-400">Transfer</span>';
            }
        }

        let metaNote = '';
        if (exclusionType === 'special') metaNote = ' \u00b7 Special';
        if (!exclusionType && j.isLastTrain) metaNote = ' \u00b7 Last train';

        const trainLabelClass = exclusionType && exclusionType !== 'special'
            ? 'text-xs text-red-600 dark:text-red-400'
            : 'text-xs text-gray-500 dark:text-gray-400';
        const depClass = exclusionType && exclusionType !== 'special'
            ? 'text-lg font-bold text-red-700 dark:text-red-300 line-through decoration-red-400/80'
            : 'text-lg font-bold text-gray-900 dark:text-white';

        div.innerHTML = `
            <div class="min-w-0">
                <span class="${depClass} tabular-nums">${escapeHTML(formattedDep)}</span>
            </div>
            <div class="flex flex-col items-end gap-0.5 text-right min-w-0">
                ${rightPillHTML}
                <div class="${trainLabelClass}">Train ${escapeHTML(String(trainName || ''))}${metaNote}</div>
            </div>
        `;
        if (exclusionType && exclusionType !== 'special') {
            div.setAttribute('role', 'button');
            div.tabIndex = 0;
            div.setAttribute('aria-label', `Why train ${trainName} has no service`);
            const openExcl = () => {
                if (typeof window.openTrainExclusionSheet === 'function') {
                    window.openTrainExclusionSheet(routeId, String(trainName || ''), targetDayIdx);
                }
            };
            div.addEventListener('click', openExcl);
            div.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openExcl();
                }
            });
        }
        modalList.appendChild(div);
    });

    openSmoothModal('schedule-modal');

    if (!dayOverride) {
        setTimeout(() => {
            document.getElementById('next-train-marker')?.scrollIntoView({ behavior: 'auto', block: 'start' });
        }, 10);
    } else {
        modalList.scrollTop = 0;
    }
}

export function attachLiveBoardUiGlobals() {
    if (typeof window === 'undefined') return;
    attachTimetableGridGlobals();
    window._renderNextTrainList = _renderNextTrainList;
    window.processAndRenderJourney = processAndRenderJourney;
    window.renderNoService = renderNoService;
    window.renderNoWeekendService = renderNoWeekendService;
    window.syncPlannerFromMain = syncPlannerFromMain;
    window.renderNextAvailableTrain = renderNextAvailableTrain;
    window.updateFareDisplay = updateFareDisplay;
    window.openFareModal = openFareModal;
    window.closeFareModal = closeFareModal;
    window.openFareModalForCurrentRoute = openFareModalForCurrentRoute;
    window.openFareModalForRoute = openFareModalForRoute;
    window.openScheduleModal = openScheduleModal;
    window.selectProfile = selectProfile;
    window.updatePinUI = updatePinUI;
    window.updateNextTrainView = updateNextTrainView;
    window.openRegionRoutePicker = openRegionRoutePicker;
    window.syncRouteModalCloseBtn = syncRouteModalCloseBtn;
}

export function initLiveBoardUi() {
    attachLiveBoardGlobals();
    attachLiveBoardUiGlobals();
    setupNextTrainAutocomplete();
    loadUserProfile();
    updatePinUI();
    updateNextTrainView();
    syncRouteModalCloseBtn();

    if (typeof window !== 'undefined' && !window._gridPopstateBound) {
        window._gridPopstateBound = true;
        window.addEventListener('popstate', () => {
            if (location.hash !== '#grid') {
                const modal = document.getElementById('full-schedule-modal');
                if (modal && !modal.classList.contains('hidden')) {
                    closeSmoothModal('full-schedule-modal');
                }
            }
        });
    }

    // Reactive: schedules load → populate stations + refresh board
    $schedules.subscribe((scheds) => {
        if (scheds && Object.keys(scheds).length > 0) {
            populateStationList();
            updateLastUpdatedText();
            updatePinUI();
            scheduleBoardRefresh();
            maybeAutoLocateBoard().catch(() => {});
        }
    });

    let routeSliceToken = 0;
    $currentRouteId.subscribe((routeId) => {
        syncRouteModalCloseBtn();
        if (!routeId) return;
        updatePinUI();
        const route = ROUTES[routeId];
        const db = $fullDatabase.get();
        const sheetKey = route?.sheetKeys?.weekday_to_a;
        const sheet = sheetKey ? db?.[sheetKey] : null;
        const canSlice = !!(route?.isActive && sheet && (Array.isArray(sheet) || typeof sheet === 'object'));
        // Same region is already in memory. Slice that corridor instead of
        // aborting the dump load and reading IndexedDB again.
        if (canSlice) {
            const token = ++routeSliceToken;
            if (!schedulesBelongToRoute($schedules.get(), routeId)) {
                $schedules.set({});
                // Do not score an empty wipe as "no trains". Hold the cards until the slice lands.
                updateNextTrainView();
                holdBoardForSheets();
            } else {
                scheduleBoardRefresh();
            }
            processRouteDataFromDBAsync(route, db).then((schedules) => {
                if (token !== routeSliceToken || $currentRouteId.get() !== routeId) return;
                if (!schedules?._routeId) return;
                $schedules.set(schedules);
                populateStationList();
                scheduleBoardRefresh();
                maybeAutoLocateBoard().catch(() => {});
            }).catch((err) => console.error(err));
            return;
        }
        routeSliceToken += 1;
        // Drop the previous corridor's generic weekday_to_* slots before reload so
        // VIEW FULL TIMETABLE cannot paint Mabopane chrome over Pienaarspoort rows.
        if (!schedulesBelongToRoute($schedules.get(), routeId)) {
            $schedules.set({});
            updateNextTrainView();
            holdBoardForSheets();
        } else {
            scheduleBoardRefresh();
        }
        // Region swaps clear fullDatabase, so a cache-only guard left the board empty.
        loadAllSchedules(false).then(() => {
            populateStationList();
            scheduleBoardRefresh();
            maybeAutoLocateBoard().catch(() => {});
        });
    });

    const timetableBtn = document.getElementById('view-full-timetable-btn');
    if (timetableBtn && !timetableBtn.dataset.bound) {
        timetableBtn.dataset.bound = '1';
        timetableBtn.addEventListener('click', () => {
            triggerHaptic();
            renderFullScheduleGrid('A');
        });
    }

    const pinBtn = document.getElementById('pin-route-btn');
    if (pinBtn && !pinBtn.dataset.bound) {
        pinBtn.dataset.bound = '1';
        pinBtn.addEventListener('click', () => {
            triggerHaptic();
            const routeId = $currentRouteId.get();
            const region = $userRegion.get() || 'GP';
            if (!routeId) return;
            const key = 'defaultRoute_' + region;
            if (safeStorage.getItem(key) === routeId) {
                safeStorage.removeItem(key);
                // Legacy unsuffixed key would re-pin this corridor on next boot.
                safeStorage.removeItem('defaultRoute');
                trackAnalyticsEvent('click_pin_route', { action: 'unpin', route_id: routeId });
                showToast('Route unpinned.', 'info', 2000);
                updatePinUI();
                openRegionRoutePicker();
            } else {
                safeStorage.setItem(key, routeId);
                trackAnalyticsEvent('click_pin_route', { action: 'pin', route_id: routeId });
                showToast('Route pinned!', 'success', 2000);
                updatePinUI();
            }
            import('./account.js').then((m) => m.syncAccountPinnedRoutesNow?.()).catch(() => {});
            import('./push-notify.js').then((m) => m.refreshPushSubscriptionAudience?.()).catch(() => {});
        });
    }

    const routeBtn = document.getElementById('route-selector-btn');
    const routeChevron = document.getElementById('route-selector-chevron');
    const openRouteModal = async () => {
        triggerHaptic();
        openRegionRoutePicker();
    };
    if (routeBtn && !routeBtn.dataset.bound) {
        routeBtn.dataset.bound = '1';
        routeBtn.addEventListener('click', openRouteModal);
    }
    if (routeChevron && !routeChevron.dataset.bound) {
        routeChevron.dataset.bound = '1';
        routeChevron.addEventListener('click', openRouteModal);
    }

    const termsBtn = document.getElementById('terms-btn');
    if (termsBtn && !termsBtn.dataset.bound) {
        termsBtn.dataset.bound = '1';
        termsBtn.addEventListener('click', () => window.openLegal?.('terms'));
    }
    const privacyBtn = document.getElementById('privacy-btn');
    if (privacyBtn && !privacyBtn.dataset.bound) {
        privacyBtn.dataset.bound = '1';
        privacyBtn.addEventListener('click', () => window.openLegal?.('privacy'));
    }

    const stationSelect = document.getElementById('station-select');
    if (stationSelect && !stationSelect.dataset.bound) {
        stationSelect.dataset.bound = '1';
        stationSelect.addEventListener('change', () => {
            const searchInput = document.getElementById('station-search-input');
            if (searchInput) {
                if (stationSelect.value) {
                    searchInput.value = commuterStationName(stationSelect.value);
                    searchInput.dataset.resolvedValue = stationSelect.value;
                } else {
                    searchInput.value = '';
                    delete searchInput.dataset.resolvedValue;
                }
            }
            noteBoardStationSource('manual');
            // Board paint waits until this tap has drawn. Planner mirror and analytics follow.
            scheduleBoardRefresh();
            const station = stationSelect.value || '';
            const routeId = $currentRouteId.get() || '';
            setTimeout(() => {
                trackAnalyticsEvent('select_station', {
                    station,
                    route_id: routeId,
                });
                syncPlannerFromMain(station);
            }, 0);
        });
    }

    const locateBtn = document.getElementById('locate-btn');
    if (locateBtn && !locateBtn.dataset.bound) {
        locateBtn.dataset.bound = '1';
        locateBtn.addEventListener('click', () => {
            trackAnalyticsEvent('click_auto_locate', { source: 'locate_btn', route_id: $currentRouteId.get() || '' });
            if (typeof window.findNearestStation === 'function') window.findNearestStation(false);
        });
    }

    const shareApp = async () => {
        triggerHaptic();
        const sourceId = document.activeElement?.id || '';
        trackAnalyticsEvent('click_share', { location: sourceId === 'settings-share-btn' ? 'settings' : 'board' });
        const shareText = 'Say Goodbye to Waiting\nUse Next Train to check when your train is due to arrive.';
        const shareData = { title: 'Metrorail Next Train', text: shareText, url: location.origin + location.pathname };
        try {
            if (navigator.share) await navigator.share(shareData);
            else {
                await navigator.clipboard.writeText(shareData.url);
                showToast('Link copied to clipboard!', 'success');
            }
        } catch {
            try {
                await navigator.clipboard.writeText(shareData.url);
                showToast('Link copied to clipboard!', 'success');
            } catch {
                showToast('Could not share', 'error');
            }
        }
    };
    ['settings-share-btn'].forEach((id) => {
        const shareBtn = document.getElementById(id);
        if (shareBtn && !shareBtn.dataset.bound) {
            shareBtn.dataset.bound = '1';
            shareBtn.addEventListener('click', async () => {
                try { window.closeAppHub?.(true); } catch { /* hub optional */ }
                await shareApp();
            });
        }
    });

    document.getElementById('close-modal-btn')?.addEventListener('click', () => closeSmoothModal('schedule-modal'));
    document.getElementById('close-modal-btn-2')?.addEventListener('click', () => closeSmoothModal('schedule-modal'));

    document.querySelectorAll('#view-next-train button').forEach((btn) => {
        const t = (btn.textContent || '').trim();
        if (t === 'Terms of Use' && !btn.dataset.bound) {
            btn.dataset.bound = '1';
            btn.addEventListener('click', () => window.openLegal?.('terms'));
        }
        if (t === 'Privacy Policy' && !btn.dataset.bound) {
            btn.dataset.bound = '1';
            btn.addEventListener('click', () => window.openLegal?.('privacy'));
        }
    });

    // Route modal region picker + route selection
    document.getElementById('route-list')?.addEventListener('click', (e) => {
        const item = e.target.closest('[data-route-id]');
        if (!item) return;
        const id = item.getAttribute('data-route-id');
        if (!id || !ROUTES[id]) return;
        const routeModal = document.getElementById('route-modal');
        if (routeModal) routeModal.dataset.ntRoutePicked = '1';
        triggerHaptic();
        trackAnalyticsEvent(ROUTES[id].isActive ? 'select_route' : 'select_inactive_route', {
            route_id: id,
        });
        // First pick in a region with no pin becomes that region's default.
        // Later browsing does not move the pin — that stays on #pin-route-btn.
        $currentRouteId.set(id);
        pinRouteIfRegionHasNoDefault(id);
        updatePinUI();
        // fromPopState: hide now and skip history.back(). A Back-stack pop
        // during the open animation used to restore #route and reopen this modal.
        if (typeof location !== 'undefined' && location.hash === '#route') {
            try { history.replaceState({ view: 'home' }, '', '#home'); } catch { /* ignore */ }
        }
        closeSmoothModal('route-modal', true);
        // Deferred alert / holiday auto-open after new-user or region route pick.
        import('./ui.js').then((m) => m.nudgeHomeAutoNotices?.()).catch(() => {});
    });

    document.querySelectorAll('#route-modal-region-list [data-region-target]').forEach((li) => {
        li.addEventListener('click', async () => {
            const region = li.getAttribute('data-region-target');
            if (!region) return;
            triggerHaptic();
            // Do not optimistically change the label — cancel must leave the active region shown.
            const { handleRegionChange } = await import('./logic.js');
            await handleRegionChange(region);
        });
    });

    try { startSmartRefresh(); } catch (e) { console.warn('Smart refresh unavailable', e); }
    bindAutoLocateTriggers();
    maybeAutoLocateBoard().catch(() => {});

    if (typeof window !== 'undefined' && !window.__ntJhbFitResize) {
        window.__ntJhbFitResize = true;
        let fitTimer = 0;
        const refit = () => {
            try { updateNextTrainView(); } catch { /* ignore */ }
            const routeList = document.getElementById('route-list');
            const welcomeList = document.getElementById('welcome-route-list');
            if (routeList) {
                fitRouteNameNodes(routeList);
                fitJhbNodes(routeList);
            }
            if (welcomeList) {
                fitRouteNameNodes(welcomeList);
                fitJhbNodes(welcomeList);
            }
        };
        window.addEventListener('resize', () => {
            clearTimeout(fitTimer);
            fitTimer = setTimeout(refit, 80);
        });
    }

    // Keep route-modal region label in sync whenever the store changes
    $userRegion.subscribe((region) => {
        import('./logic.js').then(({ syncRegionDisplayDom }) => {
            syncRegionDisplayDom(region || 'GP');
        }).catch(() => {});
    });

    // Phase 5 — delay report CTA + crowd banner (also bound from hub; safe to double-guard)
    import('./delay-reports.js').then((m) => m.bindDelayReportUi()).catch(() => {});
    // Wave 3 — live ride sharing / last-seen chips
    import('./ride-pings.js').then((m) => m.bindRideCheckInUi()).catch(() => {});

    if (!window.__ntLiveDeltaBound) {
        window.__ntLiveDeltaBound = true;
        let deltaTimer = 0;
        window.addEventListener('nt-ride-pings-updated', () => {
            clearTimeout(deltaTimer);
            deltaTimer = setTimeout(() => {
                try {
                    const route = ROUTES[$currentRouteId.get()];
                    if (!route || typeof window.processAndRenderJourney !== 'function') return;
                    const station = selectedBoardStation();
                    const elA = document.getElementById('pretoria-time');
                    const elB = document.getElementById('pienaarspoort-time');
                    if (!station) {
                        clearBoardJourneyLists();
                        window.Renderer?.renderPlaceholder?.(elA, elB);
                        return;
                    }
                    if (!boardJourneysAreCurrent(route.id, station)) return;
                    const sheetsReady = sheetsReadyForBoard();
                    const data = currentScheduleData || {};
                    const paintLive = (el, dest) => {
                        if (!el) return;
                        const state = boardDirectionState(station, dest, sheetsReady);
                        if (state === 'placeholder') {
                            window.processAndRenderJourney([], el, null, dest);
                            return;
                        }
                        if (state === 'here') {
                            window.Renderer?.renderAtDestination?.(el);
                            return;
                        }
                        if (state !== 'ready') return;
                        const list = data[dest];
                        if (!Array.isArray(list) || list.length === 0) return;
                        window.processAndRenderJourney(list, el, null, dest);
                    };
                    window.__ntQuietBoardPaint = true;
                    try {
                        paintLive(elA, route.destA);
                        paintLive(elB, route.destB);
                    } finally {
                        window.__ntQuietBoardPaint = false;
                    }
                } catch { /* ignore */ }
            }, 50);
        });
    }
}
