/**
 * METRORAIL NEXT TRAIN - PLANNER UI (V7_06.17 - Astro MPA Migration)
 * --------------------------------------------------------------
 * THE "HEAD CHEF" (Controller)
 * * This module handles user interaction, DOM updates, and event listeners.
 * It calls the pure logic functions from planner-core.js.
 * * PHASE 8: Astro ESM Migration & Iframe Sandbox Hardening (Removed fatal alert() calls).
 */

import { 
    $isSimMode, $userRegion, $currentRouteId, $globalStationIndex, 
    $globalDisruptions, $opsOverlaysReady, $masterStationList, $ghostStationList, $userProfile, $fullDatabase, $simTime
} from '../store.js';
import { ROUTES, FARE_CONFIG, fareMultiplierForProfile, fareMultiplierForListedTicket, SPECIAL_DATES, HOLIDAY_NAMES } from './config.js';
import { resolveHolidayDayType } from './holiday-approvals.js';
import { smoothPathFromStops, nearestPathIndex, loadRegionBundle } from './rail-tracks.js';
import { applyForksToStops, fetchTrackForks } from './map-overrides.js';
import { 
    normalizeStationName, timeToSeconds, formatTimeDisplay, 
    escapeHTML, getDistanceFromLatLonInKm, safeStorage, usesWeekdayScheduleSheet,
    resolveOperatingDayType, simUsesSpecificDate, formatAppDate,
    resolvePlannerStationInput, plannerStationDisplayName, displayStationName, sheetStationTitle, masterListHasStation, stationQueryHits,
    resolveStationLatLon, weekdaySheetsForRoute
} from './utils.js';
import { planUnifiedTrip, extractTrainSheetStops } from './planner-core.js';
import { noticeQuotePlain } from './feedback-quote.js';
import { describeTrainSheetDayNote, paintAdvisoryFrame, trainSheetOperatingLabel, routeTrainIsProvisional, provisionalMarkHtml, openProvisionalTrainSheet } from './live-board.js';
import { saturdayNoServiceCopy, buildSaturdayAdvisoryCopy, stationDisplayName } from './saturday-service.js';
import { buildPlannerShareUrl, buildRouteShareUrl, parsePlannerDeepLink, stripShareParamsFromUrl, compactTime, isSeoAppHandoff } from './share-links.js';
import { consumeShareDeeplinkSnapshot, peekShareDeeplinkSnapshot, armSlowDeeplinkToast, lockShareBoot } from './deeplink.js';
import { ensureRoutePinnedForRegion, loadAllSchedules } from './logic.js';
import { festiveBannerMode, onFestiveNoticeChange } from './festive-notice.js';
import { scaledWindowOpen, tempWindowOpen } from './route-sheets.js';
import { showToast, switchTab, triggerHaptic, openSmoothModal, closeSmoothModal, unlockBackgroundScroll } from './ui.js';
import {
    logRoutingFail,
    enqueueSuccessfulTripPlan,
    submitFareVote,
    hasFareVoteBeenSent,
    fareVoteCooldownKey,
    roundFareVoteRand,
    ensurePlannerFareOverrides,
    applyApprovedPlannerFare,
    putFareTicketPhoto,
} from './planner-telemetry.js';
import {
    ensureRouteFares,
    capZoneForSingleRoute,
    singleRouteIdFromList,
    dumpZoneForRoute,
} from './route-fares.js';
import { sniffAttachmentFile } from './attachments.js';
import { enterFeedbackReplyMode, openFeedbackModal } from './hub.js';
import { prepareRichHtml } from './rich-text.js';
import { trackAnalyticsEvent } from './analytics.js';
import { isAdminAuthed, applyAdminAuthedChrome } from './admin-chrome.js';
import {
    suggestZoneFromKm,
    ZONE_KM_RANGE_LABELS,
    isTrainTime,
    bakedDestToDestKm,
    extractMapStationChain,
    mapCorridorsFromFeatures,
    corridorNameList,
    stationAuditKey,
    mergeBakedCoordLookup,
} from './zone-distance-audit.js';

/** Last planner results view — survive map modal / hash pops */
let lastPlannerSnapshot = null;

/** True when regional DB + station index are usable for routing. */
function plannerDatabaseReady() {
    const db = $fullDatabase.get();
    const idx = $globalStationIndex.get();
    return !!(db && idx && Object.keys(idx).length > 0);
}

/** SPA always planned against a hydrated regional DB. Wait / nudge load if cold. */
async function ensurePlannerDatabase(timeoutMs = 12000) {
    if (plannerDatabaseReady()) return true;
    ensureRoutePinnedForRegion($userRegion.get() || 'GP');
    try { await loadAllSchedules(true); } catch (e) { /* poll below */ }
    if (plannerDatabaseReady()) return true;
    const started = Date.now();
    return await new Promise((resolve) => {
        const id = setInterval(() => {
            if (plannerDatabaseReady()) {
                clearInterval(id);
                resolve(true);
            } else if (Date.now() - started >= timeoutMs) {
                clearInterval(id);
                resolve(false);
            }
        }, 200);
    });
}

/** Lucide-style icons for planner error cards / disruption chrome (replaces emoji). */
function plannerIcon(name, className = 'w-4 h-4') {
    const paths = {
        calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
        ban: '<circle cx="12" cy="12" r="9"/><path d="M5.5 5.5l13 13"/>',
        moon: '<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
        alert: '<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
        xCircle: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>',
        stop: '<path d="M12 2l9 4.5v6.7c0 5.4-3.7 10.1-9 11.3-5.3-1.2-9-5.9-9-11.3V6.5L12 2z"/><path d="M9 12h6"/>',
        message: '<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
        circle: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
    };
    const body = paths[name];
    if (!body) return '';
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function openDisruptionOnclick(id) {
    if (!id) return '';
    const safe = String(id).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return `onclick="if(typeof window.openDisruptionModal === 'function') window.openDisruptionModal('${safe}')"`;
}

function trainTerminatesRuleHtml(stationName, disruptionId) {
    const inner = `${plannerIcon('stop', 'w-3.5 h-3.5')} TRAIN TERMINATES @ ${stationName}`;
    const click = openDisruptionOnclick(disruptionId);
    const text = click
        ? `<button type="button" ${click} class="font-bold text-[10px] text-red-700 dark:text-red-400 inline-flex items-center gap-1.5 shrink-0 bg-transparent border-0 p-0 appearance-none pointer-events-auto cursor-pointer">${inner}</button>`
        : `<span class="font-bold text-[10px] text-red-700 dark:text-red-400 inline-flex items-center gap-1.5 shrink-0">${inner}</span>`;
    return `
        <div class="relative my-3 z-20 w-full flex items-center gap-2 pointer-events-none select-none" role="status">
            <div class="flex-1 border-t border-red-200 dark:border-red-900/60" aria-hidden="true"></div>
            ${text}
            <div class="flex-1 border-t border-red-200 dark:border-red-900/60" aria-hidden="true"></div>
        </div>
    `;
}

function openPlannerFareModal(routeId) {
    const id = String(routeId || '').trim();
    if (!id) return;
    if (typeof window.openFareModalForRoute === 'function') {
        window.openFareModalForRoute(id);
        return;
    }
    import('./live-board-ui.js').then((m) => {
        if (typeof m.openFareModalForRoute === 'function') m.openFareModalForRoute(id);
    }).catch(() => {});
}

function bindPlannerTrainSheetFare() {
    const fareEl = document.getElementById('planner-train-sheet-fare');
    if (!fareEl || fareEl.dataset.ntFareBound === '1') return;
    fareEl.dataset.ntFareBound = '1';
    fareEl.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPlannerFareModal(fareEl.dataset.routeId);
    });
}

// --- Astro MPA Migration Shims ---
const getCurrentDayType = () => typeof window !== 'undefined' && window.currentDayType ? window.currentDayType : 'weekday';
const getCurrentTime = () => typeof window !== 'undefined' && window.currentTime ? window.currentTime : "12:00:00";
const resolveTripDisruptions = (routeId, stops) => {
    const fn = (typeof window !== 'undefined' && typeof window.getTripDisruptions === 'function')
        ? window.getTripDisruptions
        : null;
    if (!fn) return [];
    const day = (typeof window !== 'undefined' && window.selectedPlannerDay) || getCurrentDayType();
    return fn(routeId, stops, day) || [];
};
const stripStationSuffix = (name) => String(name || '').replace(/ STATION/gi, '').trim();
const bareStationName = (name) => displayStationName(stripStationSuffix(name));

function plannerHistoryStationLabel(name) {
    const masterList = getMasterStationList();
    const resolved = resolvePlannerStationInput(name, masterList) || name;
    return displayStationName(stripStationSuffix(resolved));
}

/** Reject sheet header / "Last Updated" rows that leaked into station lists. */
const isSheetMetaStationName = (name) => {
    const bare = stripStationSuffix(name).toUpperCase();
    if (!bare) return true;
    if (bare === 'STATION' || bare === 'COORDINATES' || bare === 'KM_MARK' || bare === 'KM MARK') return true;
    if (bare.startsWith('LAST U') || bare.startsWith('LAST UPDATED')) return true;
    if (bare.startsWith('UPDATED:') || bare === 'UPDATED') return true;
    return false;
};

const getMasterStationList = () => {
    let list = [];
    if (typeof window !== 'undefined' && window.MASTER_STATION_LIST && window.MASTER_STATION_LIST.length > 0) {
        list = window.MASTER_STATION_LIST;
    } else {
        list = $masterStationList.get() || [];
    }
    return (list || []).filter((s) => !isSheetMetaStationName(s));
};

function resolveStationFromInput(inputEl, list = getMasterStationList()) {
    if (!inputEl) return '';
    if (inputEl.dataset.resolvedValue) {
        return resolvePlannerStationInput(inputEl.dataset.resolvedValue, list)
            || inputEl.dataset.resolvedValue;
    }
    return resolvePlannerStationInput(inputEl.value, list);
}

const getGhostStationList = () => {
    let list = [];
    if (typeof window !== 'undefined' && Array.isArray(window.GHOST_STATION_LIST) && window.GHOST_STATION_LIST.length > 0) {
        list = window.GHOST_STATION_LIST;
    } else {
        list = $ghostStationList.get() || [];
    }
    return (list || []).filter((s) => !isSheetMetaStationName(s));
};

/** Small Levenshtein for short station names (Did you mean). */
function stationEditDistance(a, b) {
    const s = String(a || '');
    const t = String(b || '');
    const n = s.length;
    const m = t.length;
    if (!n) return m;
    if (!m) return n;
    const prev = new Array(m + 1);
    const cur = new Array(m + 1);
    for (let j = 0; j <= m; j++) prev[j] = j;
    for (let i = 1; i <= n; i++) {
        cur[0] = i;
        for (let j = 1; j <= m; j++) {
            const cost = s.charCodeAt(i - 1) === t.charCodeAt(j - 1) ? 0 : 1;
            cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        }
        for (let j = 0; j <= m; j++) prev[j] = cur[j];
    }
    return prev[m];
}

/**
 * Fuzzy station suggestions when strict filter returns nothing.
 * Short queries: prefix/contains only. Edit-distance only for longer typos,
 * and only when the first letter matches (blocks QUEE → DUBE).
 * @param {string} query
 * @param {string[]} candidates
 * @param {number} [limit=3]
 */
function fuzzyStationSuggestions(query, candidates, limit = 3) {
    const q = bareStationName(query).toUpperCase();
    if (q.length < 3 || !Array.isArray(candidates) || !candidates.length) return [];
    // Pure edit-distance is too noisy under ~5 chars (QUEE↔DUBE).
    const allowEditDistance = q.length >= 5;
    const maxDist = q.length >= 8 ? 2 : 1;
    const scored = [];
    for (const raw of candidates) {
        const bare = bareStationName(raw).toUpperCase();
        if (!bare) continue;
        let rank = 99;
        let dist = stationEditDistance(q, bare);
        if (bare.startsWith(q)) {
            rank = 0;
            dist = 0;
        } else if (bare.includes(q)) {
            rank = 1;
            dist = 0;
        } else if (allowEditDistance) {
            const first = bare.split(/\s+/)[0] || bare;
            // Same initial letter required — avoids unrelated short anagrams/near-misses
            if (first.charAt(0) === q.charAt(0)) {
                const d2 = stationEditDistance(q, first);
                if (d2 <= maxDist && d2 / Math.max(q.length, 1) <= 0.34) {
                    rank = 2 + d2;
                    dist = d2;
                }
            }
        }
        if (rank < 99) scored.push({ raw, rank, dist });
    }
    scored.sort((a, b) => a.rank - b.rank || a.dist - b.dist || a.raw.localeCompare(b.raw));
    const out = [];
    const seen = new Set();
    for (const row of scored) {
        if (seen.has(row.raw)) continue;
        seen.add(row.raw);
        out.push(row.raw);
        if (out.length >= limit) break;
    }
    return out;
}

function notifyGhostStation(stationName) {
    const label = bareStationName(stationName) || 'This station';
    if (typeof showToast === 'function') {
        showToast(
            `${label} is inactive - PRASA does not currently operate service at this station.`,
            'info',
            4500
        );
    }
}

/** Clock used for off-peak fare window (sim-aware). */
function plannerFareClockParts() {
    try {
        if ($isSimMode.get() && ($simTime.get() || '')) {
            const parts = String($simTime.get()).split(':');
            return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
        }
    } catch { /* ignore */ }
    try {
        if (typeof window !== 'undefined' && window.currentTime && String(window.currentTime).includes(':')) {
            const parts = String(window.currentTime).split(':');
            return { h: parseInt(parts[0], 10) || 0, m: parseInt(parts[1], 10) || 0 };
        }
    } catch { /* ignore */ }
    const now = new Date();
    return { h: now.getHours(), m: now.getMinutes() };
}

/** Resolve assigned fare zone for a corridor (same rules as live board). */
function resolvePlannerRouteZone(routeId) {
    return dumpZoneForRoute(routeId);
}

/** Km zone, capped at the confirmed corridor long fare when the trip is one route. */
async function resolvePlannerQuoteZone(trip, km) {
    await ensureRouteFares();
    const kmZone = suggestZoneFromKm(km);
    const routeId = singleRouteIdFromList(collectTripRoutes(trip));
    if (!routeId) return kmZone;
    return capZoneForSingleRoute(kmZone, routeId);
}

function computeZoneFare(zoneCode) {
    if (!zoneCode || !FARE_CONFIG.zones[zoneCode]) return null;
    const profile = FARE_CONFIG.profiles[$userProfile.get()] || FARE_CONFIG.profiles.Adult;
    let useOffPeak = false;
    const dayType = selectedPlannerDay || getCurrentDayType();
    const dayAllowsOffPeak = FARE_CONFIG.offPeakEveryDay === true || usesWeekdayScheduleSheet(dayType);
    if (dayAllowsOffPeak) {
        const { h, m } = plannerFareClockParts();
        const decimalTime = h + (m / 60);
        if (decimalTime >= FARE_CONFIG.offPeakStart && decimalTime < FARE_CONFIG.offPeakEnd) {
            useOffPeak = true;
        }
    }
    const multiplier = fareMultiplierForProfile($userProfile.get(), useOffPeak);
    let finalPrice = FARE_CONFIG.zones[zoneCode] * multiplier;
    finalPrice = roundBoardFare(finalPrice);
    return {
        zone: zoneCode,
        price: finalPrice,
        priceLabel: formatBoardFareLabel(finalPrice),
        isOffPeak: useOffPeak,
    };
}

function clockPartsFromDepTime(depTime) {
    const parts = String(depTime || '').split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return { h, m };
}

/** Peak / off-peak from the trip's own day type + departure time. */
export function computeZoneFareForTrip(zoneCode, trip = {}) {
    if (!zoneCode || !FARE_CONFIG.zones[zoneCode]) return null;
    const profileName = $userProfile.get() || 'Adult';
    const profile = FARE_CONFIG.profiles[profileName] || FARE_CONFIG.profiles.Adult;
    const dayType = trip.dayType || selectedPlannerDay || getCurrentDayType();
    const dayAllowsOffPeak = FARE_CONFIG.offPeakEveryDay === true || usesWeekdayScheduleSheet(dayType);
    let useOffPeak = false;
    if (dayAllowsOffPeak) {
        const clock = clockPartsFromDepTime(trip.depTime) || plannerFareClockParts();
        const decimalTime = clock.h + (clock.m / 60);
        if (decimalTime >= FARE_CONFIG.offPeakStart && decimalTime < FARE_CONFIG.offPeakEnd) {
            useOffPeak = true;
        }
    }
    const multiplier = fareMultiplierForProfile(profileName, useOffPeak);
    const rawPrice = FARE_CONFIG.zones[zoneCode] * multiplier;
    const finalPrice = roundBoardFare(rawPrice);
    const alwaysDiscount = !!(profile.alwaysDiscount);
    return {
        zone: zoneCode,
        price: finalPrice,
        rawPrice,
        priceLabel: formatBoardFareLabel(finalPrice),
        rawPriceLabel: formatRawFareLabel(rawPrice),
        isOffPeak: useOffPeak,
        alwaysDiscount,
        dayType,
        depTime: trip.depTime || '',
        profile: profileName,
    };
}

/** Same as the Next Train fare button: nearest R0.50 (R8.4 → R8.5, R7.2 → R7). */
function roundBoardFare(raw) {
    let finalPrice = Number(raw);
    if (!Number.isFinite(finalPrice)) return 0;
    return Math.round(finalPrice * 2) / 2;
}

function formatBoardFareLabel(raw) {
    return String(roundBoardFare(raw));
}

function formatRawFareLabel(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return '0';
    const rounded = Math.round(n * 100) / 100;
    if (Number.isInteger(rounded)) return String(rounded);
    return String(rounded);
}

/** Board-style ticket rows under the trip's Single price (peak table, profile multiplier). */
export function plannerTicketRowsHtml(zone, fare) {
    const single = `
            <div class="flex justify-between gap-3 pt-2 border-t border-gray-100 dark:border-gray-800"><dt class="text-gray-500 dark:text-gray-400">Fare - Single Trip</dt><dd><button type="button" id="planner-fare-raw-toggle" class="font-black text-gray-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded" aria-pressed="false" title="Show calculated price">R${escapeHTML(fare.priceLabel)}</button></dd></div>`;
    const prices = zone && FARE_CONFIG.zones_detailed?.[zone];
    if (!prices) return single;
    const profileName = fare.profile || 'Adult';
    const money = (base, kind) => formatBoardFareLabel(Number(base) * fareMultiplierForListedTicket(profileName, kind));
    const row = (label, extra, base, kind) => {
        if (base == null || !Number.isFinite(Number(base))) return '';
        return `
            <div class="flex justify-between gap-3"><dt class="text-gray-500 dark:text-gray-400">${label}${extra || ''}</dt><dd class="font-black text-gray-900 dark:text-white">R${escapeHTML(money(base, kind))}</dd></div>`;
    };
    return `${single}${row('Return Trip', '', prices.return, 'return')}${row('Weekly', ' <span class="opacity-70 font-normal">(Mon-Fri)</span>', prices.weekly_mon_fri, 'pass')}${row('Weekly', ' <span class="opacity-70 font-normal">(Mon-Sat)</span>', prices.weekly_mon_sat, 'pass')}${row('Monthly Pass', '', prices.monthly, 'pass')}`;
}

function plannerMoneySvg(className = 'w-3.5 h-3.5') {
    return `<svg class="${className} shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7.5h13.5A1.5 1.5 0 0118 9v9a1.5 1.5 0 01-1.5 1.5H3A1.5 1.5 0 011.5 18V9A1.5 1.5 0 013 7.5z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 7.5V6A1.5 1.5 0 017.5 4.5H21A1.5 1.5 0 0122.5 6v9A1.5 1.5 0 0121 16.5h-3"/><circle cx="10.5" cy="13.5" r="1.75"/></svg>`;
}

function openPassengerTypePicker() {
    triggerHaptic();
    const modal = document.getElementById('profile-modal');
    if (modal) {
        modal.style.zIndex = '160';
        modal.dataset.fromFare = '1';
    }
    openSmoothModal('profile-modal');
}

/** @type {{ trip: object, km: number|null, crowKm: number|null, zone: string } | null} */
let lastPlannerFareContext = null;

function canShowTripPrice() {
    return true;
}

function roundTripKm(km) {
    if (!Number.isFinite(km) || km <= 0) return null;
    return Math.round(km * 10) / 10;
}

function pathLengthKm(path) {
    if (!path || path.length < 2) return null;
    let km = 0;
    for (let i = 1; i < path.length; i++) {
        km += getDistanceFromLatLonInKm(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]);
    }
    return roundTripKm(km);
}

function resolveTripStopCoords(stop, index = $globalStationIndex.get() || {}) {
    if (!stop) return null;
    const station = normalizeStationName(stop.station || stop.name || stop);
    if (!station) return null;
    const idx = index[station];
    const lat = stop.lat ?? idx?.lat ?? null;
    const lon = stop.lon ?? idx?.lon ?? null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { station, name: station, lat, lon };
}

function tripEndpoints(trip) {
    const stops = collectTripStops(trip);
    const index = $globalStationIndex.get() || {};
    const first = resolveTripStopCoords(trip?.from, index)
        || resolveTripStopCoords(stops[0], index);
    const last = resolveTripStopCoords(trip?.to, index)
        || resolveTripStopCoords(stops[stops.length - 1], index);
    return { first, last, stops };
}

async function kmAlongMapStops(stops, region, routeId) {
    const enriched = stops.map((s) => ({
        ...s,
        routeId: s.routeId || routeId || '',
    })).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
    if (enriched.length < 2) return null;
    try {
        const path = await smoothPathFromStops(enriched, region);
        return pathLengthKm(path);
    } catch {
        return null;
    }
}

/**
 * Along-rail km using the static network map / painted corridor, not the
 * union of every branch printed on a shared timetable sheet.
 */
async function getSmoothTripDistanceKm(trip) {
    const routes = collectTripRoutes(trip);
    const fallbackRouteId = routes[0]?.id || '';
    const region = $userRegion.get() || 'GP';
    const { first, last } = tripEndpoints(trip);

    try {
        const bundle = await loadRegionBundle(region);
        const features = bundle?.features || [];
        const byId = bundle?.byId;
        const bakedKm = (feature, a, b) => roundTripKm(bakedDestToDestKm(feature, a, b));

        if (first && last && routes.length <= 1) {
            const km = bakedKm(byId?.get(fallbackRouteId), first, last);
            if (km != null) return km;
        }

        const legs = Array.isArray(trip?.legs) && trip.legs.length
            ? trip.legs
            : [trip?.leg1, trip?.leg2, trip?.leg3].filter(Boolean);
        if (legs.length > 1 && byId) {
            let sum = 0;
            let ok = true;
            for (const leg of legs) {
                const legStops = collectTripStops({ stops: leg.stops || [], from: leg.from, to: leg.to });
                const a = resolveTripStopCoords(legStops[0]) || resolveTripStopCoords(leg.from);
                const b = resolveTripStopCoords(legStops[legStops.length - 1]) || resolveTripStopCoords(leg.to);
                const km = bakedKm(byId.get(leg.route?.id), a, b);
                if (km == null) {
                    ok = false;
                    break;
                }
                sum += km;
            }
            if (ok && sum > 0) return roundTripKm(sum);
        }

        if (first && last && features.length) {
            const lookup = new Map();
            const index = $globalStationIndex.get() || {};
            Object.keys(index).forEach((name) => {
                const hit = resolveTripStopCoords({ station: name, lat: index[name]?.lat, lon: index[name]?.lon }, index);
                if (hit) lookup.set(stationAuditKey(name), hit);
            });
            for (const feature of features) mergeBakedCoordLookup(lookup, feature);
            const chain = extractMapStationChain(
                mapCorridorsFromFeatures(features),
                first.station,
                last.station,
                lookup,
                corridorNameList(byId?.get(fallbackRouteId)),
            );
            const km = await kmAlongMapStops(chain || [], region, fallbackRouteId);
            if (km != null) return km;
            if (chain?.length >= 2) {
                const a = chain.find((s) => Number.isFinite(s.lat));
                const b = [...chain].reverse().find((s) => Number.isFinite(s.lat));
                const hop = bakedKm(byId?.get(fallbackRouteId), a, b);
                if (hop != null) return hop;
            }
        }
    } catch { /* fall through to timed stops */ }

    const enriched = collectTripStops(trip).map((s) => {
        const hit = resolveTripStopCoords(s);
        return hit ? { ...s, ...hit, routeId: s.routeId || fallbackRouteId } : null;
    }).filter(Boolean);
    if (enriched.length < 2) return getTripDistanceKm(trip);
    const smoothed = await kmAlongMapStops(enriched, region, fallbackRouteId);
    return smoothed != null ? smoothed : getTripDistanceKm(trip);
}

function plannerFareVoteOrigin(trip) {
    return normalizeStationName(trip?.from || plannerOrigin || '');
}

function plannerFareVoteDestination(trip) {
    return normalizeStationName(trip?.to || plannerDest || '');
}

function plannerFareVoteInput(trip, { km, crowKm, zone, fare } = {}, extra = {}) {
    return {
        origin: plannerFareVoteOrigin(trip),
        destination: plannerFareVoteDestination(trip),
        routeIds: collectTripRoutes(trip).map((r) => r.id).filter(Boolean),
        km,
        crowKm,
        smoothKm: km,
        abKm: crowKm,
        zone,
        quotedPrice: fare?.price,
        reportedPrice: extra.reportedPrice != null ? extra.reportedPrice : fare?.price,
        agree: extra.agree !== false,
        ticketType: extra.ticketType || 'single',
        isOffPeak: !!fare?.isOffPeak,
        dayType: fare?.dayType || null,
        depTime: fare?.depTime || '',
        profile: fare?.profile || 'Adult',
        region: $userRegion.get() || null,
    };
}

function releasePlannerFareTicketPreview() {
    const wrap = document.getElementById('planner-fare-vote');
    const url = wrap?.dataset.fareTicketPreview || '';
    if (url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
}

function showPlannerFareVoteThanks(wrap) {
    if (!wrap) return;
    wrap.dataset.fareHold = '1';
    const preview = wrap.dataset.fareTicketPreview || '';
    wrap.innerHTML = '<p class="text-sm font-semibold text-gray-700 dark:text-gray-200">Thanks. That helps us check the fare.</p>';
    if (!preview) return;
    const img = document.createElement('img');
    img.src = preview;
    img.alt = 'Ticket photo';
    img.className = 'mt-3 w-full max-h-56 object-contain rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900';
    wrap.appendChild(img);
}

async function uploadPlannerFareTicket(voteId, file) {
    const { bootFirebase } = await import('./firebase-boot.js');
    await bootFirebase();
    if (!window.firebaseStorage || !window.firebaseStorageRef || !window.firebaseUploadBytesResumable || !window.firebaseGetDownloadURL) {
        throw new Error('Could not attach photo. Check your connection and try again.');
    }
    const kind = await sniffAttachmentFile(file);
    if (!kind || !String(kind.mime || '').startsWith('image/')) {
        throw new Error('Use a photo of the ticket.');
    }
    const safeId = String(voteId || '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80);
    if (!safeId) throw new Error('Could not attach photo.');
    const storageReference = window.firebaseStorageRef(window.firebaseStorage, `fare_tickets/${safeId}.${kind.ext}`);
    const task = window.firebaseUploadBytesResumable(storageReference, file, { contentType: kind.mime });
    await new Promise((resolve, reject) => {
        task.on('state_changed', null, reject, resolve);
    });
    return window.firebaseGetDownloadURL(task.snapshot.ref);
}

function showPlannerFareTicketPrompt(wrap, voteId) {
    if (!wrap || !voteId) {
        showPlannerFareVoteThanks(wrap);
        return;
    }
    wrap.innerHTML = `
        <p class="text-sm font-semibold text-gray-700 dark:text-gray-200">Thanks. Add a photo of your ticket? Optional.</p>
        <div class="mt-2 grid grid-cols-2 gap-2">
            <button type="button" id="planner-fare-ticket-skip" class="inline-flex items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 font-bold py-2.5 px-3 text-sm border border-gray-200 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">Skip</button>
            <button type="button" id="planner-fare-ticket-add" class="inline-flex items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">Add photo</button>
        </div>
        <img id="planner-fare-ticket-preview" alt="Ticket photo" class="mt-3 hidden w-full max-h-56 object-contain rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900" />
        <input id="planner-fare-ticket-file" type="file" accept="image/*" capture="environment" class="hidden" />
    `;
    const fileInput = document.getElementById('planner-fare-ticket-file');
    const addBtn = document.getElementById('planner-fare-ticket-add');
    const skipBtn = document.getElementById('planner-fare-ticket-skip');
    skipBtn?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        showPlannerFareVoteThanks(wrap);
    });
    addBtn?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        fileInput?.click();
    });
    fileInput?.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        wrap.dataset.fareHold = '1';
        const preview = document.getElementById('planner-fare-ticket-preview');
        const previous = wrap.dataset.fareTicketPreview || '';
        if (previous.startsWith('blob:')) {
            try { URL.revokeObjectURL(previous); } catch { /* ignore */ }
        }
        const objectUrl = URL.createObjectURL(file);
        wrap.dataset.fareTicketPreview = objectUrl;
        if (preview) {
            preview.src = objectUrl;
            preview.classList.remove('hidden');
        }
        const note = wrap.querySelector('p');
        if (note) note.textContent = 'Adding photo…';
        addBtn.disabled = true;
        skipBtn.disabled = true;
        try {
            const ticketUrl = await uploadPlannerFareTicket(voteId, file);
            await putFareTicketPhoto(voteId, { ticketUrl });
            showPlannerFareVoteThanks(wrap);
            const thanks = wrap.querySelector('p');
            if (thanks) thanks.textContent = 'Thanks. Photo added.';
        } catch (e) {
            if (note) note.textContent = 'Thanks. Add a photo of your ticket? Optional.';
            if (addBtn) addBtn.disabled = false;
            if (skipBtn) skipBtn.disabled = false;
            if (typeof showToast === 'function') showToast(e.message || 'Could not attach photo.', 'info', 2500);
        }
    });
}

function bindPlannerFareVote(trip, detail) {
    const wrap = document.getElementById('planner-fare-vote');
    if (!wrap) return;
    const yesBtn = document.getElementById('planner-fare-vote-yes');
    const noBtn = document.getElementById('planner-fare-vote-no');
    const correct = document.getElementById('planner-fare-vote-correct');
    const amount = document.getElementById('planner-fare-vote-amount');
    const ticketTypeEl = document.getElementById('planner-fare-vote-type');
    const sendBtn = document.getElementById('planner-fare-vote-send');
    let voting = false;
    const yesClass = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
    const quietClass = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 font-bold py-2.5 px-3 text-sm border border-gray-200 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';
    const paintFareChoice = (chosen) => {
        if (yesBtn) {
            yesBtn.className = chosen === 'yes' ? yesClass : quietClass;
            yesBtn.setAttribute('aria-pressed', chosen === 'yes' ? 'true' : 'false');
        }
        if (noBtn) {
            noBtn.className = chosen === 'no' ? yesClass : quietClass;
            noBtn.setAttribute('aria-pressed', chosen === 'no' ? 'true' : 'false');
        }
    };
    const sendVote = async (extra) => {
        let km = detail?.km;
        let crowKm = detail?.crowKm;
        if (km == null) km = await getSmoothTripDistanceKm(trip);
        if (crowKm == null) crowKm = getCrowFliesTripKm(trip);
        const ticketType = ticketTypeEl?.value || 'single';
        return submitFareVote(plannerFareVoteInput(trip, { ...detail, km, crowKm }, { ...extra, ticketType }));
    };
    const afterVote = (res, extra = {}) => {
        if (res?.ok && res.voteId && extra.agree === false) showPlannerFareTicketPrompt(wrap, res.voteId);
        else showPlannerFareVoteThanks(wrap);
    };
    yesBtn?.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (voting) return;
        voting = true;
        yesBtn.disabled = true;
        noBtn && (noBtn.disabled = true);
        try {
            afterVote(await sendVote({ agree: true }), { agree: true });
        } catch {
            showPlannerFareVoteThanks(wrap);
        }
    });
    noBtn?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        wrap.dataset.fareHold = '1';
        paintFareChoice('no');
        correct?.classList.remove('hidden');
        ticketTypeEl?.focus();
    });
    sendBtn?.addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (voting) return;
        const reported = roundFareVoteRand(amount?.value);
        if (reported < 1 || reported > 500) {
            if (typeof showToast === 'function') showToast('Enter a whole rand amount.', 'info', 2500);
            return;
        }
        voting = true;
        sendBtn.disabled = true;
        try {
            afterVote(await sendVote({ agree: false, reportedPrice: reported }), { agree: false });
        } catch {
            showPlannerFareVoteThanks(wrap);
        }
    });
}

function fillPlannerFareBreakdown(trip, { km, crowKm, zone, fare } = {}) {
    const body = document.getElementById('planner-fare-breakdown-body');
    if (!body || !fare) return;
    releasePlannerFareTicketPreview();
    fare = applyApprovedPlannerFare(fare, trip) || fare;
    lastPlannerFareContext = { trip, km, crowKm, zone, fare };
    const fareOdStation = (s) => String(s || '')
        .replace(/ STATION$/i, '')
        .trim()
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
    const origin = fareOdStation(plannerFareVoteOrigin(trip));
    const dest = fareOdStation(plannerFareVoteDestination(trip));
    const odEl = document.getElementById('planner-fare-od');
    if (odEl) {
        odEl.textContent = origin && dest ? `${origin} -> ${dest}` : '';
    }
    const band = ZONE_KM_RANGE_LABELS[zone] || '';
    const dayLabel = fare.dayType === 'saturday' ? 'Saturday'
        : fare.dayType === 'sunday' ? 'Sunday'
        : fare.dayType === 'public_holiday' ? 'Public holiday'
        : 'Weekday';
    const depLabel = fare.depTime ? formatTimeDisplay(compactTime(fare.depTime)) : '';
    const peakLabel = fare.alwaysDiscount
        ? '50% all day'
        : (fare.isOffPeak ? 'Off-peak' : 'Peak');
    const peakWhen = [dayLabel, depLabel ? `@ ${depLabel}` : ''].filter(Boolean).join(' ');
    const peakTitle = fare.alwaysDiscount ? 'Discount' : 'Peak / off-peak';
    const kmLabel = km != null ? `${km} km` : 'Unavailable';
    const crowLabel = crowKm != null ? `${crowKm} km` : 'Unavailable';
    const profileLabel = escapeHTML(fare.profile || 'Adult');
    const voteKey = fareVoteCooldownKey({
        origin: plannerFareVoteOrigin(trip),
        destination: plannerFareVoteDestination(trip),
        dayType: fare.dayType,
        isOffPeak: fare.isOffPeak,
        profile: fare.profile || 'Adult',
    });
    const showVote = canShowTripPrice(trip) && !hasFareVoteBeenSent(voteKey);
    const voteHtml = showVote ? `
        <div id="planner-fare-vote" class="pt-3 mt-1 border-t border-gray-100 dark:border-gray-800">
            <p class="text-sm font-semibold text-gray-800 dark:text-gray-100">Is this what you paid?</p>
            <div class="mt-2 grid grid-cols-2 gap-2">
                <button type="button" id="planner-fare-vote-no" class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 font-bold py-2.5 px-3 text-sm border border-gray-200 dark:border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                    <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    No
                </button>
                <button type="button" id="planner-fare-vote-yes" class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                    <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
                    Yes
                </button>
            </div>
            <div id="planner-fare-vote-correct" class="hidden mt-3 space-y-2">
                <label for="planner-fare-vote-type" class="block text-xs font-bold text-gray-500 dark:text-gray-400">Which ticket?</label>
                <select id="planner-fare-vote-type" class="w-full h-11 px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-400">
                    <option value="single">Single</option>
                    <option value="return">Return</option>
                    <option value="weekly_mon_fri">Weekly Mon-Fri</option>
                    <option value="weekly_mon_sat">Weekly Mon-Sat</option>
                    <option value="monthly">Monthly</option>
                </select>
                <label for="planner-fare-vote-amount" class="block text-xs font-bold text-gray-500 dark:text-gray-400">What did you pay for that ticket?</label>
                <div class="flex items-center gap-2">
                    <span class="text-sm font-black text-gray-900 dark:text-white">R</span>
                    <input id="planner-fare-vote-amount" type="number" inputmode="numeric" min="1" max="500" step="1" class="min-w-0 flex-1 h-11 px-3 rounded-xl bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 text-sm font-bold text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-400" />
                    <button type="button" id="planner-fare-vote-send" class="shrink-0 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">Send</button>
                </div>
            </div>
        </div>
    ` : '';
    body.innerHTML = `
        <dl class="space-y-3 text-sm text-gray-700 dark:text-gray-200">
            <div class="flex justify-between gap-3"><dt class="text-gray-500 dark:text-gray-400">Distance</dt><dd class="font-bold">${escapeHTML(kmLabel)}</dd></div>
            <div data-admin-authed-only hidden inert aria-hidden="true" class="flex justify-between gap-3"><dt class="text-gray-500 dark:text-gray-400">Straight-line</dt><dd class="font-bold">${escapeHTML(crowLabel)}</dd></div>
            <div data-admin-authed-only hidden inert aria-hidden="true" class="flex justify-between gap-3"><dt class="text-gray-500 dark:text-gray-400">Zone</dt><dd class="font-bold">${escapeHTML(zone || '-')}${band ? ` <span class="font-medium text-gray-500 dark:text-gray-400">(${escapeHTML(band)})</span>` : ''}</dd></div>
            <div class="flex justify-between gap-3"><dt class="text-gray-500 dark:text-gray-400">${escapeHTML(peakTitle)}</dt><dd class="text-right font-normal"><span class="font-bold">${escapeHTML(peakLabel)}</span>${peakWhen ? ` (${escapeHTML(peakWhen)})` : ''}</dd></div>
            <div class="flex justify-between gap-3 items-center"><dt class="text-gray-500 dark:text-gray-400">Profile</dt><dd><button type="button" id="planner-fare-profile-btn" class="font-bold text-blue-600 dark:text-blue-400 underline decoration-dotted underline-offset-2 hover:text-blue-700 dark:hover:text-blue-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded px-1">${profileLabel}</button></dd></div>
            ${plannerTicketRowsHtml(zone, fare)}
        </dl>
        ${voteHtml}
    `;
    try { applyAdminAuthedChrome(isAdminAuthed()); } catch { /* ignore */ }
    document.getElementById('planner-fare-profile-btn')?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPassengerTypePicker();
    });
    const rawBtn = document.getElementById('planner-fare-raw-toggle');
    if (rawBtn && fare.rawPriceLabel && fare.rawPriceLabel !== fare.priceLabel) {
        rawBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const showingRaw = rawBtn.getAttribute('aria-pressed') === 'true';
            rawBtn.setAttribute('aria-pressed', showingRaw ? 'false' : 'true');
            rawBtn.textContent = showingRaw ? `R${fare.priceLabel}` : `R${fare.rawPriceLabel}`;
            rawBtn.title = showingRaw ? 'Show calculated price' : 'Show board price';
        });
    }
    if (showVote) bindPlannerFareVote(trip, { km, crowKm, zone, fare });
}

async function refreshOpenPlannerFare() {
    const ctx = lastPlannerFareContext;
    const sheet = document.getElementById('planner-fare-breakdown-sheet');
    if (!ctx?.trip) return;
    const zone = await resolvePlannerQuoteZone(ctx.trip, ctx.km);
    const fare = applyApprovedPlannerFare(computeZoneFareForTrip(zone, ctx.trip), ctx.trip);
    if (!fare) return;
    if (sheet && !sheet.classList.contains('hidden')) {
        const vote = document.getElementById('planner-fare-vote');
        if (vote?.dataset.fareHold === '1') {
            hydratePlannerFareButton(ctx.trip);
            return;
        }
        fillPlannerFareBreakdown(ctx.trip, { ...ctx, zone, fare });
    }
    hydratePlannerFareButton(ctx.trip);
}

function openPlannerFareBreakdown(trip, detail) {
    fillPlannerFareBreakdown(trip, detail);
    openSmoothModal('planner-fare-breakdown-sheet');
}

async function hydratePlannerFareButton(trip) {
    if (!canShowTripPrice() || !trip) return;
    const btn = document.querySelector('[data-nt-trip-fare="1"]');
    if (!btn) return;
    await ensurePlannerFareOverrides();
    const km = await getSmoothTripDistanceKm(trip);
    const crowKm = getCrowFliesTripKm(trip);
    const zone = await resolvePlannerQuoteZone(trip, km);
    const fare = applyApprovedPlannerFare(computeZoneFareForTrip(zone, trip), trip);
    if (!fare) {
        btn.hidden = true;
        return;
    }
    btn.hidden = false;
    const priceEl = btn.querySelector('[data-nt-trip-fare-price]');
    if (priceEl) priceEl.textContent = `R${fare.priceLabel}`;
    btn.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPlannerFareBreakdown(trip, { km, crowKm, zone, fare });
    };
}

function collectTripRoutes(trip) {
    const routes = [];
    const push = (r) => {
        if (r && r.id && !routes.some((x) => x.id === r.id)) routes.push(r);
    };
    if (Array.isArray(trip?.legs)) trip.legs.forEach((leg) => push(leg?.route));
    push(trip?.leg1?.route);
    push(trip?.leg2?.route);
    push(trip?.leg3?.route);
    push(trip?.route);
    return routes;
}

function collectTripStops(trip) {
    const stops = [];
    const pushStop = (s) => {
        const name = normalizeStationName(s?.station || s?.name || s);
        if (!name) return;
        // Shared WC sheets print Strand / Stellenbosch / Northern Line on one
        // grid. Rows the train does not call have "---" and are not a path.
        if (s && s.time != null && String(s.time).trim() !== '' && !isTrainTime(s.time)) return;
        if (stops.length && normalizeStationName(stops[stops.length - 1].station) === name) return;
        stops.push({
            station: name,
            lat: s?.lat ?? null,
            lon: s?.lon ?? null,
            routeId: s?.routeId || null,
        });
    };
    if (Array.isArray(trip?.stops) && trip.stops.length) {
        trip.stops.forEach(pushStop);
    } else if (Array.isArray(trip?.legs) && trip.legs.length) {
        trip.legs.forEach((leg) => (leg.stops || []).forEach(pushStop));
    } else {
        [trip?.leg1, trip?.leg2, trip?.leg3].forEach((leg) => {
            if (!leg) return;
            (leg.stops || []).forEach(pushStop);
        });
    }
    if (!stops.length && trip?.from && trip?.to) {
        pushStop(trip.from);
        pushStop(trip.to);
    }
    return stops;
}

/** Exported for fare-distance tests. Same stop list the trip fare uses. */
export function collectTripStopsForDistance(trip) {
    return collectTripStops(trip);
}

/** Est. along-route km from stop coords (crow-flies hops); null if too thin. */
function getTripDistanceKm(trip) {
    const index = $globalStationIndex.get() || {};
    const stops = collectTripStops(trip);
    if (stops.length < 2) return null;
    let km = 0;
    let hops = 0;
    for (let i = 1; i < stops.length; i++) {
        let a = stops[i - 1];
        let b = stops[i];
        if (a.lat == null || a.lon == null) {
            const idx = index[normalizeStationName(a.station)];
            if (idx) { a = { ...a, lat: idx.lat, lon: idx.lon }; }
        }
        if (b.lat == null || b.lon == null) {
            const idx = index[normalizeStationName(b.station)];
            if (idx) { b = { ...b, lat: idx.lat, lon: idx.lon }; }
        }
        if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) continue;
        km += getDistanceFromLatLonInKm(a.lat, a.lon, b.lat, b.lon);
        hops++;
    }
    if (!hops || !Number.isFinite(km) || km <= 0) return null;
    return Math.round(km * 10) / 10;
}

/** Straight-line km between the first and last trip stations only. */
export function getCrowFliesTripKm(trip) {
    const index = $globalStationIndex.get() || {};
    const stops = collectTripStops(trip);
    if (stops.length < 2) return null;
    const resolve = (s) => {
        if (Number.isFinite(s.lat) && Number.isFinite(s.lon)) return s;
        const idx = index[normalizeStationName(s.station)];
        if (idx && Number.isFinite(idx.lat) && Number.isFinite(idx.lon)) {
            return { ...s, lat: idx.lat, lon: idx.lon };
        }
        return s;
    };
    const first = resolve(stops[0]);
    const last = resolve(stops[stops.length - 1]);
    if (!Number.isFinite(first.lat) || !Number.isFinite(first.lon)
        || !Number.isFinite(last.lat) || !Number.isFinite(last.lon)) {
        return null;
    }
    const km = getDistanceFromLatLonInKm(first.lat, first.lon, last.lat, last.lon);
    if (!Number.isFinite(km) || km <= 0) return null;
    return Math.round(km * 10) / 10;
}

/** Zone fare for planner trip (sums unique corridor routes on multi-leg). */
function getTripFareSummary(trip) {
    const routes = collectTripRoutes(trip);
    if (!routes.length) return null;
    let total = 0;
    let zones = [];
    let anyOffPeak = false;
    let any = false;
    for (const route of routes) {
        const zone = resolvePlannerRouteZone(route.id);
        const fare = computeZoneFare(zone);
        if (!fare) continue;
        any = true;
        total += fare.price;
        zones.push(fare.zone);
        if (fare.isOffPeak) anyOffPeak = true;
    }
    if (!any) return null;
    total = roundBoardFare(total);
    return {
        priceLabel: formatBoardFareLabel(total),
        zones,
        isOffPeak: anyOffPeak,
        multiRoute: routes.length > 1,
    };
}

function formatPlannerMetaLine(trip) {
    const km = getTripDistanceKm(trip);
    const fare = getTripFareSummary(trip);
    const bits = [];
    if (km != null) bits.push(`~${km} km`);
    if (fare) {
        bits.push(`R${fare.priceLabel}${fare.isOffPeak ? ' off-peak' : ''}`);
    }
    return bits.length ? bits.join(' · ') : '';
}

/** Phase 5 — inject recent crowd delay reports under an active trip card */
async function injectPlannerCrowdDelay(trip) {
    const slot = document.getElementById('planner-crowd-delay-slot');
    if (!slot || !trip) return;
    try {
        const routeIds = [];
        if (trip.route?.id) routeIds.push(trip.route.id);
        if (Array.isArray(trip.legs)) {
            trip.legs.forEach((leg) => {
                if (leg?.route?.id) routeIds.push(leg.route.id);
            });
        }
        if (Array.isArray(trip.mergedLegs)) {
            trip.mergedLegs.forEach((leg) => {
                if (leg?.route?.id) routeIds.push(leg.route.id);
            });
        }
        const { getPlannerCrowdDelayHtml } = await import('./delay-reports.js');
        const html = await getPlannerCrowdDelayHtml(routeIds);
        if (document.getElementById('planner-crowd-delay-slot') === slot) {
            slot.innerHTML = html || '';
        }
    } catch (e) {
        /* non-fatal */
    }
}

// --- CLIENT STATE ---
export let plannerOrigin = null;
export let plannerDest = null;
export let currentTripOptions = []; 
export let currentPlannerStatus = 'NO_PATH';
export let currentPlannerErrorPayload = null; 
export let selectedPlannerDay = null;
/** Day type the current search was planned for. The results menu can move to the next running day. */
let plannerSearchDayType = null;
/** ISO date (YYYY-MM-DD) when user picks a specific calendar day */
export let selectedPlannerDate = null;
/** Last custom date, kept after a Weekday/Saturday check so results can reopen it. */
let rememberedPlannerDate = null;
/** Preferred depart time from the last executeTripPlan call (for disruption replan). */
let lastPlannerPreferredTime = null;
/** Signature of disruptions used for the currently shown planner result. */
let lastPlannerDisruptionSig = '';
let plannerDisrListenBound = false;
let plannerSearchGen = 0;

function disruptionSignature(disr = $globalDisruptions.get()) {
    try {
        const flat = Object.values(disr || {}).flat().map((d) => `${d?.id}|${d?.tier}|${(d?.stations || []).join(',')}`);
        return flat.sort().join(';');
    } catch {
        return '';
    }
}

/** Wait briefly for exclusions/disruptions fetch so sinkhole cuts are not race-blind. */
async function ensureOpsOverlaysReady(timeoutMs = 2800) {
    if ($opsOverlaysReady.get()) return true;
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

function resolveDayTypeFromIso(isoDate) {
    if (!isoDate || typeof isoDate !== 'string') return null;
    const parts = isoDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const day = d.getDay();
    const key = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const region = (typeof $userRegion?.get === 'function' ? $userRegion.get() : null) || 'GP';
    const holidayType = resolveHolidayDayType(key, region, parts[0]) || (SPECIAL_DATES && SPECIAL_DATES[key]) || null;
    // Calendar Sunday wins; WC remaps holiday saturday → public_holiday.
    const dayType = resolveOperatingDayType(day, holidayType, region);
    return { dayType, dayIndex: day, label: isoDate };
}

/** MM-DD key for the planner's active calendar day (picked date, sim date, or today). */
function plannerActiveDateKey() {
    if (selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)) {
        return selectedPlannerDate.slice(5);
    }
    try {
        if ($isSimMode.get() && simUsesSpecificDate()) {
            const dateInput = typeof document !== 'undefined' ? document.getElementById('sim-date') : null;
            if (dateInput instanceof HTMLInputElement && dateInput.value && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
                return dateInput.value.slice(5);
            }
        }
    } catch { /* ignore */ }
    const now = new Date();
    return `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Weekday of the planner's active calendar day. 0 is Sunday. */
function plannerActiveWeekday() {
    if (selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)) {
        const [y, m, d] = selectedPlannerDate.split('-').map(Number);
        return new Date(y, m - 1, d).getDay();
    }
    try {
        if ($isSimMode.get() && simUsesSpecificDate()) {
            const dateInput = typeof document !== 'undefined' ? document.getElementById('sim-date') : null;
            if (dateInput instanceof HTMLInputElement && dateInput.value && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
                const [y, m, d] = dateInput.value.split('-').map(Number);
                return new Date(y, m - 1, d).getDay();
            }
        }
    } catch { /* ignore */ }
    return new Date().getDay();
}

/** Holiday no-service on the day being planned, if that mark is what made the day Sunday-typed. */
function plannerNoServiceHoliday() {
    const holiday = getPlannerHolidayContext();
    if (!holiday || holiday.scheduleType !== 'sunday') return null;
    return holiday;
}

/**
 * When the active planner day is a mapped public holiday, return name + schedule override.
 * Only surfaces when planning "that" calendar day (picked date, or today/sim — not a generic Sat/Sun override).
 */
function getPlannerHolidayContext() {
    const hasPickedDate = !!(selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate));
    const searchDay = plannerSearchDayType || selectedPlannerDay;
    const planningGenericDayType = !hasPickedDate
        && searchDay
        && searchDay !== getCurrentDayType();
    // User explicitly picked Mon–Fri / Sat / Sun for a different day-type — don't claim a holiday.
    // The results menu may later show the next running day. That is not a new search.
    if (planningGenericDayType) return null;

    const dateKey = plannerActiveDateKey();
    if (!dateKey) return null;
    const region = $userRegion.get() || 'GP';
    const year = selectedPlannerDate && /^\d{4}/.test(selectedPlannerDate)
        ? Number(selectedPlannerDate.slice(0, 4))
        : new Date().getFullYear();
    const scheduleType = resolveHolidayDayType(dateKey, region, year) || SPECIAL_DATES?.[dateKey];
    if (!scheduleType) return null;
    return {
        dateKey,
        name: String(HOLIDAY_NAMES?.[dateKey] || '').trim(),
        scheduleType,
    };
}

/** Schedule label for a holiday when the public holiday name is missing. */
function plannerHolidayFallbackLabel(holiday) {
    if (!holiday) return '';
    const region = $userRegion.get() || 'GP';
    const iso = selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)
        ? selectedPlannerDate
        : `${new Date().getFullYear()}-${holiday.dateKey}`;
    const parts = iso.split('-').map(Number);
    const dow = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1).getDay();
    const operating = resolveOperatingDayType(dow, holiday.scheduleType, region);
    if (operating === 'sunday') return dow === 0 ? 'Sunday' : 'No Service';
    if (operating === 'public_holiday') return 'Public Holiday Schedule';
    if (operating === 'saturday') return 'Saturday Schedule';
    if (operating === 'weekday') return 'Weekday Schedule';
    return 'No Service';
}

/** Holiday name when known, otherwise the schedule that is actually in place. */
function plannerHolidayDisplayLabel(holiday = getPlannerHolidayContext()) {
    if (!holiday) return '';
    return holiday.name || plannerHolidayFallbackLabel(holiday);
}

/** Regions run their own timetables, so a no-service line names this region. */
function plannerMetrorailLabel() {
    const region = String($userRegion.get() || 'GP').trim().toUpperCase() || 'GP';
    return `Metrorail ${region}`;
}

function plannerNoServiceHtml(dayPhrase) {
    return `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">${plannerMetrorailLabel()} has <span class="text-blue-700 dark:text-blue-300">no service</span> on ${dayPhrase}.</p>`;
}

/** Day the commuter is planning, for copy that must not always say Saturday. */
function plannerSearchDayLabel() {
    const holiday = getPlannerHolidayContext();
    const day = selectedPlannerDay || getCurrentDayType();
    if (holiday && (day === 'public_holiday' || day === 'saturday' || day === 'sunday' || !selectedPlannerDay)) {
        return plannerHolidayDisplayLabel(holiday);
    }
    if (day === 'public_holiday') return 'Public Holiday';
    if (day === 'saturday') return 'Saturday';
    if (day === 'sunday') return plannerActiveWeekday() === 0 ? 'Sunday' : 'No Service';
    return 'Weekdays';
}

/**
 * Shared planner results notice — one layout, tone-driven colour.
 * Tones: schedule | critical | warning | layover
 */
/**
 * Attach 2+ planner notices into one stacked card (no inter-card gap).
 * A single notice is returned unchanged with its own chrome.
 */
function stackPlannerNotices(...chunks) {
    const parts = chunks.filter((h) => h && String(h).trim());
    if (!parts.length) return '';
    if (parts.length === 1) return parts[0];
    return `<div class="planner-notice-stack mb-3 rounded-xl overflow-hidden shadow-sm border border-gray-200/90 dark:border-gray-700 divide-y divide-gray-200/80 dark:divide-gray-700 [&>.planner-notice]:!mb-0 [&>.planner-notice]:!rounded-none [&>.planner-notice]:!border-0 [&>.planner-notice]:!shadow-none">${parts.join('')}</div>`;
}

function buildPlannerNotice({
    tone = 'schedule',
    title = '',
    bodyHtml = '',
    footerHtml = '',
    actionHtml = '',
    icon = 'alert',
    interactive = null, // { onclickAttr, detailsLabel }
}) {
    // Wash + accent bar sit on the right with the icon (gradient originates top-right).
    const tones = {
        schedule: {
            border: 'border-blue-200/90 dark:border-blue-900/60',
            bar: 'bg-blue-500',
            wash: 'bg-gradient-to-bl from-blue-50 via-white to-white dark:from-blue-950/40 dark:via-gray-900 dark:to-gray-900',
            title: 'text-blue-800 dark:text-blue-300',
            iconWrap: 'bg-blue-100 dark:bg-blue-900/50 border-blue-200/80 dark:border-blue-800/60',
            icon: 'text-blue-600 dark:text-blue-300',
            details: 'text-blue-500/80 dark:text-blue-400/80 group-hover:text-blue-600 dark:group-hover:text-blue-300',
            ring: 'focus-visible:ring-blue-400',
        },
        critical: {
            border: 'border-red-200/90 dark:border-red-900/60',
            bar: 'bg-red-500',
            wash: 'bg-gradient-to-bl from-red-50 via-white to-white dark:from-red-950/50 dark:via-gray-900 dark:to-gray-900',
            title: 'text-red-700 dark:text-red-300',
            iconWrap: 'bg-red-100 dark:bg-red-900/50 border-red-200/80 dark:border-red-800/60',
            icon: 'text-red-600 dark:text-red-300',
            details: 'text-red-500/80 dark:text-red-400/80 group-hover:text-red-600 dark:group-hover:text-red-300',
            ring: 'focus-visible:ring-red-400',
        },
        warning: {
            border: 'border-amber-200/90 dark:border-amber-900/60',
            bar: 'bg-amber-500',
            wash: 'bg-gradient-to-bl from-amber-50 via-white to-white dark:from-amber-950/40 dark:via-gray-900 dark:to-gray-900',
            title: 'text-amber-800 dark:text-amber-300',
            iconWrap: 'bg-amber-100 dark:bg-amber-900/50 border-amber-200/80 dark:border-amber-800/60',
            icon: 'text-amber-600 dark:text-amber-300',
            details: 'text-amber-600/80 dark:text-amber-400/80 group-hover:text-amber-700 dark:group-hover:text-amber-300',
            ring: 'focus-visible:ring-amber-400',
        },
        layover: {
            border: 'border-orange-200/90 dark:border-orange-900/60',
            bar: 'bg-orange-500',
            wash: 'bg-gradient-to-bl from-orange-50 via-white to-white dark:from-orange-950/40 dark:via-gray-900 dark:to-gray-900',
            title: 'text-orange-800 dark:text-orange-300',
            iconWrap: 'bg-orange-100 dark:bg-orange-900/50 border-orange-200/80 dark:border-orange-800/60',
            icon: 'text-orange-600 dark:text-orange-300',
            details: 'text-orange-600/80 dark:text-orange-400/80',
            ring: 'focus-visible:ring-orange-400',
        },
    };
    const t = tones[tone] || tones.schedule;
    const iconKey = icon === 'calendar' ? 'calendar'
        : icon === 'moon' ? 'moon'
        : icon === 'ban' ? 'ban'
        : icon === 'stop' ? 'stop'
        : 'alert';
    const iconSvg = plannerIcon(iconKey, `w-5 h-5 ${t.icon}`);
    const chevronSvg = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"></path></svg>`;
    const detailsLabel = interactive?.detailsLabel || 'Details';
    const detailsHtml = interactive?.onclickAttr
        ? `<span class="planner-notice-details inline-flex items-center gap-0.5 text-[10px] font-bold ${t.details} whitespace-nowrap">${escapeHTML(detailsLabel)} ${chevronSvg}</span>`
        : '';

    // SVG sits high and right. Details is the far bottom-right of that column, below the icon.
    // No enter-animation — planner pulse re-renders and was replaying fade-in (glitch).
    const inner = `
        <div class="flex items-stretch">
            <div class="planner-notice-body relative flex-1 min-w-0 pl-3.5 pr-2 pt-3 pb-3 text-left">
                <h4 class="planner-notice-title text-sm font-bold ${t.title} leading-tight mb-1">${escapeHTML(title)}</h4>
                <div class="planner-notice-copy text-xs text-gray-600 dark:text-gray-400 leading-snug space-y-1 text-left">${bodyHtml}</div>
                ${footerHtml ? `<div class="mt-3">${footerHtml}</div>` : ''}
            </div>
            <div class="planner-notice-aside shrink-0 min-w-[4.5rem] pt-2 pr-1.5 pb-2 pl-1 flex flex-col items-end justify-between"${detailsHtml ? '' : ' aria-hidden="true"'}>
                <div class="planner-notice-icon w-9 h-9 rounded-full ${t.iconWrap} flex items-center justify-center pointer-events-none">
                    ${iconSvg}
                </div>
                ${detailsHtml ? `<div class="planner-notice-details-row mt-auto pt-3">${detailsHtml}</div>` : ''}
            </div>
        </div>
        ${actionHtml ? `<div class="planner-notice-action px-3 pb-3">${actionHtml}</div>` : ''}
    `;

    const shellClass = `planner-notice planner-notice-${tone in tones ? tone : 'schedule'} group w-full text-left mb-3 overflow-hidden`;
    if (interactive?.onclickAttr) {
        return `
            <button ${interactive.onclickAttr} class="${shellClass} focus:outline-none ${t.ring}">
                ${inner}
            </button>
        `;
    }
    return `<div class="${shellClass}">${inner}</div>`;
}

/** Shrink notice body lines so they stay on one row when the card allows. */
function fitPlannerNoticeCopy(root) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    const nodes = scope.querySelectorAll('.planner-notice-copy p');
    nodes.forEach((el) => {
        const shell = el.closest('.planner-notice');
        const shellW = shell?.clientWidth || 0;
        // Community (or any other tab) hides the planner, so a resize then
        // reports no width. Clearing the fitted size there put the larger
        // stylesheet size back when the commuter returned.
        if (shellW < 40) return;
        const aside = shell?.querySelector('.planner-notice-aside');
        const bar = shell?.querySelector('.planner-notice-bar');
        const limit = shellW - (aside?.offsetWidth || 0) - (bar?.offsetWidth || 0) - 28;
        if (limit < 40) return;
        el.style.fontSize = '';
        el.style.whiteSpace = '';
        const maxPx = 14;
        const minPx = 10;
        el.style.whiteSpace = 'nowrap';
        el.style.fontSize = `${maxPx}px`;
        const fits = () => el.scrollWidth <= limit + 0.5;
        if (fits()) return;
        let best = minPx;
        let found = false;
        for (let size = maxPx; size >= minPx; size -= 0.25) {
            el.style.fontSize = `${size}px`;
            if (fits()) {
                best = size;
                found = true;
                break;
            }
        }
        el.style.fontSize = `${best}px`;
        if (!found) el.style.whiteSpace = 'normal';
    });
}

function scheduleFitPlannerNotices(root) {
    const run = () => fitPlannerNoticeCopy(root);
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
            run();
            requestAnimationFrame(run);
        });
    } else run();
}

if (typeof window !== 'undefined' && !window.__ntPlannerNoticeFitBound) {
    window.__ntPlannerNoticeFitBound = true;
    window.addEventListener('resize', () => scheduleFitPlannerNotices());
}

/** Day-bridge line for rollover / sunday-mapped holiday plans. */
function showingTrainsForLine(trip) {
    const label = trip?.dayLabel || 'Tomorrow';
    return `Showing the next available option for <b>${escapeHTML(String(label))}</b>.`;
}

/** Compact day label for tight chrome (dropdown / Departure badge). Full name stays in notices. */
function compactPlannerDayLabel(label, trip = null) {
    if (!label) return label;
    const trimmed = String(label).trim();
    const shortDays = new Set([
        'Tomorrow', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
    ]);
    if (shortDays.has(trimmed)) return trimmed;
    if (trip?.isHoliday) return 'Holiday';
    if (/^Tomorrow\s*\(/i.test(trimmed)) return 'Holiday';
    const holidays = Object.values(HOLIDAY_NAMES || {});
    if (holidays.some((h) => trimmed === h || trimmed.includes(h))) return 'Holiday';
    // Any other long non-weekday label (observed holidays, etc.)
    if (trimmed.length > 9) return 'Holiday';
    return trimmed;
}

/**
 * Holiday schedule notice. Sunday-mapped holidays include the day being shown
 * when a trip is provided. Pass absorbSunday:true when a dedicated no-service
 * notice will carry the holiday copy (avoid double banners).
 */
function buildHolidayNoticeHtml(trip = null, { absorbSunday = false } = {}) {
    const holiday = getPlannerHolidayContext();
    if (!holiday) return '';
    if (absorbSunday && holiday.scheduleType === 'sunday') return '';

    const holidayName = holiday.name;
    const dayPhrase = holidayName ? escapeHTML(holidayName) : 'this day';
    let bodyHtml;
    if (holiday.scheduleType === 'sunday') {
        bodyHtml = plannerNoServiceHtml(dayPhrase);
        if (trip?.dayLabel || trip?.dayOffset) {
            bodyHtml += `<p>${showingTrainsForLine(trip)}</p>`;
        }
    } else {
        const region = $userRegion.get() || 'GP';
        const iso = selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)
            ? selectedPlannerDate
            : `${new Date().getFullYear()}-${holiday.dateKey}`;
        const parts = iso.split('-').map(Number);
        const dow = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1).getDay();
        const operating = resolveOperatingDayType(dow, holiday.scheduleType, region);
        const sheetLabel = operating === 'public_holiday'
            ? 'Public Holiday Schedule'
            : (operating === 'saturday'
                ? 'Saturday Schedule'
                : (operating === 'sunday' ? '' : 'Weekday Schedule'));
        if (operating === 'sunday' || !sheetLabel) {
            bodyHtml = plannerNoServiceHtml(dayPhrase);
        } else if (holidayName) {
            bodyHtml = `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Metrorail is running the <span class="text-blue-700 dark:text-blue-300">${sheetLabel}</span> for ${escapeHTML(holidayName)}.</p>`;
        } else {
            bodyHtml = `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Metrorail is running the <span class="text-blue-700 dark:text-blue-300">${sheetLabel}</span>.</p>`;
        }
    }

    return buildPlannerNotice({
        tone: 'schedule',
        title: holidayName || plannerHolidayFallbackLabel(holiday),
        bodyHtml,
        icon: 'calendar',
    });
}

function saturdayAdvisoryOnclick(routeId) {
    const id = String(routeId || 'herc-koed').replace(/'/g, "\\'");
    return `type="button" onclick="if(typeof window.openSaturdayServiceModal === 'function') window.openSaturdayServiceModal('${id}')"`;
}

function buildLineSeveredNoticeHtml(payload, fallbackTo = '') {
    if (!payload) return '';
    const intended = payload.intendedDest || 'Destination';
    const partial = payload.partialDest || payload.partialOrigin || fallbackTo;
    const disrId = payload.disruptionId || '';
    const safeIntended = escapeHTML(String(intended).replace(/ STATION/gi, ''));
    const safePartial = escapeHTML(String(partial).replace(/ STATION/gi, ''));
    const satOnclick = payload.saturdayNoService
        ? saturdayAdvisoryOnclick(payload.routeId)
        : null;
    const onclickAttr = satOnclick || (disrId
        ? `type="button" onclick="if(typeof window.openDisruptionModal === 'function') window.openDisruptionModal('${String(disrId).replace(/'/g, "\\'")}')"`
        : null);

    if (payload.saturdayNoService && payload.boardingBlocked) {
        const originLabel = escapeHTML(String(payload.blockedOrigin || '').replace(/ STATION/gi, ''));
        const fromLabel = escapeHTML(String(payload.partialOrigin || partial).replace(/ STATION/gi, ''));
        return buildPlannerNotice({
            tone: 'critical',
            title: 'Boarding blocked',
            bodyHtml: `
                <p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Cannot depart from <span class="text-red-700 dark:text-red-300">${originLabel || safeIntended}</span> on Saturday.</p>
                <p>Showing trains from <span class="font-bold text-gray-800 dark:text-gray-200">${fromLabel}</span>.</p>
            `,
            icon: 'alert',
            interactive: onclickAttr ? { onclickAttr, detailsLabel: 'Details' } : null,
        });
    }

    return buildPlannerNotice({
        tone: 'critical',
        title: 'Line severed',
        bodyHtml: `
            <p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Cannot reach <span class="text-red-700 dark:text-red-300">${safeIntended}</span>${payload.saturdayNoService ? ' on Saturdays' : ''}.</p>
            <p>Showing trains terminating at <span class="font-bold text-gray-800 dark:text-gray-200">${safePartial}</span>.</p>
        `,
        icon: 'alert',
        interactive: onclickAttr ? { onclickAttr, detailsLabel: 'Details' } : null,
    });
}

function presentedPlannerDayType(trip) {
    const offset = Number(trip?.dayOffset) || 0;
    if (offset > 0 && typeof window !== 'undefined' && typeof window.getLookaheadDayInfo === 'function') {
        const info = window.getLookaheadDayInfo(offset);
        if (info?.type) return info.type;
    }
    const explicit = trip?.dayType;
    if (explicit === 'weekday' || explicit === 'saturday' || explicit === 'sunday' || explicit === 'public_holiday') {
        return explicit;
    }
    const label = String(trip?.dayLabel || '').toLowerCase();
    if (label.includes('sunday')) return 'sunday';
    if (label.includes('public holiday') || label.includes('pub hol')) return 'public_holiday';
    if (label.includes('saturday')) return 'saturday';
    if (/(monday|tuesday|wednesday|thursday|friday|weekday)/.test(label)) return 'weekday';
    return selectedPlannerDay || getCurrentDayType();
}

/** Keep the search-form and results-header day dropdowns on the day actually shown. */
function syncPlannerDayControls(dayType) {
    if (!dayType) return;
    selectedPlannerDate = null;
    selectedPlannerDay = dayType;
    if (typeof window !== 'undefined') {
        window.selectedPlannerDay = dayType;
        window.selectedPlannerDate = null;
    }
    const display = document.getElementById('main-day-display');
    if (display) display.textContent = plannerDayDisplayText(dayType);
    const list = document.getElementById('main-day-list');
    if (list) {
        list.querySelectorAll('li[data-day]').forEach((li) => {
            li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            if (li.getAttribute('data-day') === dayType) {
                li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            }
        });
    }
}

function formatPlannerDateLabel(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (Number.isNaN(date.getTime())) return '';
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return '';
    return formatAppDate(date);
}

function plannerDayDisplayText(value, isoDate = selectedPlannerDate) {
    const satLabel = 'Saturday';
    const holidayLabel = plannerHolidayDisplayLabel();
    if (holidayLabel) return holidayLabel;
    if (value === 'specific' || (isoDate && value !== 'weekday' && value !== 'saturday' && value !== 'sunday' && value !== 'public_holiday')) {
        return formatPlannerDateLabel(isoDate) || 'Pick a date…';
    }
    if (isoDate && (value === 'weekday' || value === 'saturday' || value === 'sunday' || value === 'public_holiday')) {
        const dated = formatPlannerDateLabel(selectedPlannerDate || isoDate);
        if (dated) return dated;
    }
    if (value === 'weekday') return 'Weekday (Mon-Fri)';
    if (value === 'saturday') return satLabel;
    if (value === 'public_holiday') return 'Public Holiday';
    if (value === 'sunday') return plannerNoServiceHoliday() && plannerActiveWeekday() !== 0 ? 'No Service' : 'Sunday';
    if (value === 'scaled') return 'Scaled';
    if (value === 'temporary') return 'Temporary';
    return 'Weekday (Mon-Fri)';
}

/** Visible viewport (above the software keyboard). Layout height stays full. */
function visibleViewportRect() {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const top = vv?.offsetTop || 0;
    const height = vv?.height || window.innerHeight || document.documentElement.clientHeight || 0;
    return { top, height, bottom: top + height };
}

function keyboardOpen() {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('nt-keyboard');
}

/**
 * Undo the browser's focus / IME scroll on From so the planner does not jump.
 * Select To Station is at the bottom: do not pin #app-scroll, or the blue
 * header stays locked in view and the list cannot rise with the field.
 */
function holdPlannerScroll(input) {
    if (input && input.id === 'planner-to-search') return;
    const scroller = document.getElementById('app-scroll');
    if (!scroller) return;
    const y = scroller.scrollTop;
    const pin = () => { scroller.scrollTop = y; };
    pin();
    requestAnimationFrame(pin);
    [50, 120, 280].forEach((ms) => setTimeout(pin, ms));
}

/**
 * Size the open list under the field (legacy SPA behaviour).
 * Do not scroll #app-scroll / the focused input — that jump was confusing on mobile.
 */
function positionDropdownAroundTrigger(list, trigger, maxHeight = 240) {
    if (!list || !trigger || list.classList.contains('hidden')) return;
    const vis = visibleViewportRect();
    const triggerRect = trigger.getBoundingClientRect();
    let viewportBottom = vis.bottom;
    const nav = document.getElementById('bottom-nav');
    if (!keyboardOpen() && nav && !nav.classList.contains('hidden')) {
        const navRect = nav.getBoundingClientRect();
        if (navRect.height > 0 && navRect.top > triggerRect.bottom && navRect.top < vis.bottom) {
            viewportBottom = Math.min(viewportBottom, navRect.top);
        }
    }

    const gap = 8;
    const below = Math.max(0, viewportBottom - triggerRect.bottom - gap);
    const cap = Math.max(maxHeight, Math.round(vis.height * 0.7));
    const room = below > 0 ? below : cap;
    list.style.maxHeight = `${Math.max(64, Math.min(cap, room))}px`;
    list.style.bottom = 'auto';
    list.style.marginTop = '0';

    const parentRect = list.parentElement?.getBoundingClientRect();
    if (!parentRect) return;
    list.style.top = `${Math.round(triggerRect.bottom - parentRect.top + gap)}px`;
}

export let plannerPulse = null; 
export let plannerExpandedState = new Set(); 
export let tripMapInstance = null;
export let tripMapRouteLine = null;
export let tripMapMarkers = [];
let tripMapInitTimeout = null;
let tripMapDestroyTimeout = null;
/** When true, trip-map station labels include departure/arrival times. */
let tripMapShowStationTimes = false;

function destroyTripMapInstance() {
    if (tripMapInitTimeout) clearTimeout(tripMapInitTimeout);
    if (tripMapDestroyTimeout) clearTimeout(tripMapDestroyTimeout);
    tripMapInitTimeout = null;
    tripMapDestroyTimeout = null;
    if (tripMapInstance) {
        try {
            tripMapInstance.stopLocate();
            tripMapInstance.off();
            tripMapInstance.remove();
        } catch (e) { /* ignore */ }
        tripMapInstance = null;
    }
    tripMapRouteLine = null;
    tripMapMarkers = [];
    const mapCanvas = document.getElementById('trip-map-canvas');
    if (mapCanvas) mapCanvas.innerHTML = '';
    if (typeof window !== 'undefined') window._isMapInitializing = false;
}

/** Tear down Leaflet only after the modal has faded out — avoids a white flash. */
function scheduleTripMapDestroy(delayMs = 320) {
    if (tripMapDestroyTimeout) clearTimeout(tripMapDestroyTimeout);
    tripMapDestroyTimeout = setTimeout(() => {
        tripMapDestroyTimeout = null;
        destroyTripMapInstance();
    }, delayMs);
}

function closeTripMapModal() {
    if (typeof location !== 'undefined' && location.hash === '#trip-map') {
        try { history.back(); } catch (e) { closeSmoothModal('trip-map-modal'); }
    } else {
        closeSmoothModal('trip-map-modal');
    }
    scheduleTripMapDestroy();
}

if (typeof window !== 'undefined' && !window.__ntTripMapPopBound) {
    window.__ntTripMapPopBound = true;
    window.addEventListener('popstate', () => {
        if (location.hash !== '#trip-map' && (tripMapInstance || document.getElementById('trip-map-modal'))) {
            scheduleTripMapDestroy();
        }
    });
}

// --- GUARDIAN PHASE 1: ROUTER BLEED & GREY SCREEN INTERCEPTOR ---
if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
        const tripMapCloseBtn = e.target.closest('#close-trip-map-btn, #close-trip-map-btn-2');
        if (tripMapCloseBtn) {
            if (tripMapCloseBtn.dataset.isClosing === "true") {
                e.preventDefault();
                e.stopPropagation();
                console.log("🛡️ Guardian: Suppressed double-tap on Map Close button (Router Bleed Prevented).");
                return;
            }
            tripMapCloseBtn.dataset.isClosing = "true";
            setTimeout(() => { delete tripMapCloseBtn.dataset.isClosing; }, 1000);
        }
    }, true);
}

// --- INTERACTIVE SELECTORS & ACTIONS ---

export function toggleCustomTimeDropdown(e) {
    if (e) e.stopPropagation();
    const list = document.getElementById('custom-time-list');
    if (!list) return;
    
    const isOpening = list.classList.contains('hidden');
    
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim('custom-time-list', 'custom-time-chevron');
    } else {
        const chevron = document.getElementById('custom-time-chevron');
        list.classList.toggle('hidden');
        if (!list.classList.contains('hidden')) {
            if (chevron) chevron.classList.add('rotate-180');
        } else {
            if (chevron) chevron.classList.remove('rotate-180');
        }
    }
    
    if (isOpening) {
        setTimeout(() => {
            const selected = list.querySelector('.bg-blue-600');
            if (selected) selected.scrollIntoView({ block: 'nearest' });
        }, 10);
    }
}

export function showNextPlannerTrain() {
    const index = Number(window._plannerCurrentTripIndex);
    const next = (Number.isFinite(index) ? index : 0) + 1;
    if (currentTripOptions && next < currentTripOptions.length) {
        selectCustomTrip(next);
        return;
    }
    offerNextAvailableDay();
}

function offerNextAvailableDay() {
    const trip = currentTripOptions?.[Number(window._plannerCurrentTripIndex) || 0] || currentTripOptions?.[0];
    const origin = String(trip?.from || '').replace(/ STATION/gi, '').trim();
    const dest = String(trip?.to || '').replace(/ STATION/gi, '').trim();
    if (!origin || !dest) return;
    let sheet = document.getElementById('planner-next-day-sheet');
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = 'planner-next-day-sheet';
        sheet.className = 'fixed inset-0 bg-black bg-opacity-70 z-[140] hidden flex items-center justify-center p-4 backdrop-blur-sm';
        document.body.appendChild(sheet);
    }
    sheet.innerHTML = `
        <div class="nt-confirm-card w-full max-w-sm p-6">
            <div class="text-center">
                <div class="nt-confirm-icon mx-auto mb-4" aria-hidden="true">
                    <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                </div>
                <h3 class="nt-type-title mb-2">See next available day</h3>
                <p class="text-sm text-gray-500 dark:text-gray-400 mb-6">There are no more trains for this trip today.</p>
            </div>
            <div class="flex gap-3">
                <button type="button" data-next-day="cancel" class="flex-1 nt-btn-neutral focus:outline-none">Cancel</button>
                <button type="button" data-next-day="go" class="flex-1 nt-btn-primary focus:outline-none">See next day</button>
            </div>
        </div>`;
    sheet.onclick = (event) => {
        const action = event.target?.closest?.('[data-next-day]')?.getAttribute('data-next-day');
        if (action === 'cancel' || event.target === sheet) {
            closeSmoothModal('planner-next-day-sheet');
            return;
        }
        if (action === 'go') {
            closeSmoothModal('planner-next-day-sheet');
            executeManualRollover(origin, dest);
        }
    };
    openSmoothModal('planner-next-day-sheet');
}

export function selectCustomTrip(idx) {
    if (!currentTripOptions || idx >= currentTripOptions.length) return;
    
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim(); 
    } else {
        const list = document.getElementById('custom-time-list');
        const chevron = document.getElementById('custom-time-chevron');
        if (list) list.classList.add('hidden');
        if (chevron) chevron.classList.remove('rotate-180');
    }
    
    selectPlannerTrip(idx);
}

export function toggleMainDayDropdown(e) {
    if (e) e.stopPropagation();
    syncPlannerDayDropdownForRegion();
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim('main-day-list', 'main-day-chevron');
    } else {
        const list = document.getElementById('main-day-list');
        const chevron = document.getElementById('main-day-chevron');
        if (!list) return;
        list.classList.toggle('hidden');
        if (!list.classList.contains('hidden')) {
            if (chevron) chevron.classList.add('rotate-180');
        } else {
            if (chevron) chevron.classList.remove('rotate-180');
        }
    }
    const list = document.getElementById('main-day-list');
    if (list && !list.classList.contains('hidden')) {
        const trigger = list.previousElementSibling;
        requestAnimationFrame(() => positionDropdownAroundTrigger(list, trigger, 256));
    }
}

/** Single-button travel-day date sheet (replaces the second native date field). */
function openPlannerDateSheet() {
    let modal = document.getElementById('planner-date-sheet');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'planner-date-sheet';
        modal.className = 'fixed inset-0 bg-black/70 z-[210] hidden flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm';
        modal.innerHTML = `
            <div class="bg-white dark:bg-gray-800 w-full sm:max-w-sm sm:rounded-2xl rounded-t-2xl shadow-2xl border border-gray-200 dark:border-gray-700 px-5 pb-8 pt-2">
                <div data-sheet-grab class="flex justify-center pb-2" aria-hidden="true"><span class="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span></div>
                <div class="flex items-center justify-between mb-3">
                    <div>
                        <p class="text-[10px] font-bold text-blue-600 dark:text-blue-400">Travel day</p>
                        <h3 class="text-base font-black text-gray-900 dark:text-white">Pick a date</h3>
                    </div>
                    <button type="button" id="planner-date-sheet-cancel" class="text-gray-400 hover:text-gray-600 p-2 focus:outline-none" aria-label="Close">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <button type="button" id="planner-date-sheet-row" class="w-full mb-4 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 flex items-center justify-between text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label="Pick a date">
                    <span id="planner-date-sheet-label" class="text-base font-medium text-gray-900 dark:text-white pointer-events-none">Pick a date</span>
                    <svg class="w-5 h-5 text-gray-400 shrink-0 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                </button>
                <input type="date" id="planner-date-sheet-input" class="absolute w-px h-px opacity-0 pointer-events-none" tabindex="-1" aria-hidden="true" />
                <button type="button" id="planner-date-sheet-apply" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl text-sm shadow-sm focus:outline-none">Set travel day</button>
            </div>`;
        document.body.appendChild(modal);
        document.getElementById('planner-date-sheet-cancel')?.addEventListener('click', () => {
            if (typeof closeSmoothModal === 'function') closeSmoothModal('planner-date-sheet');
            else modal.classList.add('hidden');
        });
        document.getElementById('planner-date-sheet-apply')?.addEventListener('click', () => {
            const inp = document.getElementById('planner-date-sheet-input');
            const val = inp?.value;
            if (!val) {
                if (typeof showToast === 'function') showToast('Please pick a date.', 'error');
                return;
            }
            applyPlannerSpecificDate(val);
            if (typeof closeSmoothModal === 'function') closeSmoothModal('planner-date-sheet');
            else modal.classList.add('hidden');
        });
        const dateInput = document.getElementById('planner-date-sheet-input');
        const openDatePicker = () => {
            if (!dateInput) return;
            try {
                if (typeof dateInput.showPicker === 'function') dateInput.showPicker();
                else dateInput.focus();
            } catch {
                dateInput.focus();
            }
        };
        document.getElementById('planner-date-sheet-row')?.addEventListener('click', () => {
            openDatePicker();
        });
        dateInput?.addEventListener('change', () => {
            const label = document.getElementById('planner-date-sheet-label');
            if (label) label.textContent = formatPlannerDateLabel(dateInput.value) || 'Pick a date';
        });
        dateInput?.addEventListener('input', () => {
            const label = document.getElementById('planner-date-sheet-label');
            if (label) label.textContent = formatPlannerDateLabel(dateInput.value) || 'Pick a date';
        });
    }
    const inp = document.getElementById('planner-date-sheet-input');
    if (inp) {
        const seed = selectedPlannerDate || rememberedPlannerDate;
        if (seed) inp.value = seed;
        else {
            const t = new Date();
            inp.value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
        }
        const label = document.getElementById('planner-date-sheet-label');
        if (label) label.textContent = formatPlannerDateLabel(inp.value) || 'Pick a date';
    }
    if (typeof openSmoothModal === 'function') openSmoothModal('planner-date-sheet');
    else modal.classList.remove('hidden');
}

export function selectMainDay(e, value, text) {
    if (e) {
        e.preventDefault?.();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
    }
    
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim(); 
    } else {
        const list = document.getElementById('main-day-list');
        const chevron = document.getElementById('main-day-chevron');
        if (list) list.classList.add('hidden');
        if (chevron) chevron.classList.remove('rotate-180');
    }

    const dateWrap = document.getElementById('planner-specific-date-wrap');
    if (dateWrap) dateWrap.classList.add('hidden');

    if (value === 'specific') {
        openPlannerDateSheet();
        return;
    }

    selectedPlannerDate = null;
    selectedPlannerDay = value;
    if (typeof window !== 'undefined') window.selectedPlannerDay = value;

    const display = document.getElementById('main-day-display');
    if (display) display.textContent = plannerHolidayDisplayLabel() || text || plannerDayDisplayText(value);

    const list = document.getElementById('main-day-list');
    if (list) {
        list.querySelectorAll('li[data-day]').forEach((li) => {
            li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            if (li.getAttribute('data-day') === value) {
                li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            }
        });
    }
}

function replayDayType(raw) {
    const day = String(raw || '').toLowerCase();
    if (day === 'weekday' || day === 'saturday' || day === 'sunday' || day === 'public_holiday') return day;
    if (day.includes('sat')) return 'saturday';
    if (day.includes('sun')) return 'sunday';
    if (day.includes('holiday')) return 'public_holiday';
    return '';
}

/** Open Trip Planner on a recorded fail: that calendar day in Johannesburg, and that clock. */
export function replayPlannerSearch({ origin, destination, dayType, time, isoDate } = {}) {
    const from = canonicalPlannerStation(origin);
    const to = canonicalPlannerStation(destination);
    if (!from || !to) {
        if (typeof showToast === 'function') showToast('Could not resolve those stations.', 'error');
        return false;
    }
    writePlannerStationField('planner-from-search', 'planner-from', from);
    writePlannerStationField('planner-to-search', 'planner-to', to);
    const dated = String(isoDate || '').trim();
    const resolved = /^\d{4}-\d{2}-\d{2}$/.test(dated) ? resolveDayTypeFromIso(dated) : null;
    if (resolved) {
        selectedPlannerDate = dated;
        rememberedPlannerDate = dated;
        selectedPlannerDay = resolved.dayType;
        if (typeof window !== 'undefined') {
            window.selectedPlannerDay = selectedPlannerDay;
            window.selectedPlannerDate = dated;
        }
        const display = document.getElementById('main-day-display');
        if (display) display.textContent = plannerDayDisplayText('specific', dated);
        const list = document.getElementById('main-day-list');
        if (list) {
            list.querySelectorAll('li[data-day]').forEach((li) => {
                li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                if (li.getAttribute('data-day') === 'specific') {
                    li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                }
            });
        }
    } else {
        const day = replayDayType(dayType);
        if (day) selectMainDay(null, day, plannerDayDisplayText(day));
    }
    let clock = String(time || '').trim();
    if (/^\d{1,2}:\d{2}$/.test(clock)) clock = `${clock}:00`;
    if (clock && /^\d{1,2}:\d{2}:\d{2}$/.test(clock)) {
        const [h, m, s] = clock.split(':');
        clock = `${String(h).padStart(2, '0')}:${m}:${s}`;
    } else {
        clock = null;
    }
    switchTab('trip-planner');
    executeTripPlan(from, to, clock);
    return true;
}

export function applyPlannerSpecificDate(isoDate) {
    const resolved = resolveDayTypeFromIso(isoDate);
    if (!resolved) {
        if (typeof showToast === 'function') showToast('Please pick a valid date.', 'error');
        return;
    }
    selectedPlannerDate = isoDate;
    rememberedPlannerDate = isoDate;
    selectedPlannerDay = resolved.dayType;
    if (typeof window !== 'undefined') {
        window.selectedPlannerDay = selectedPlannerDay;
        window.selectedPlannerDate = isoDate;
    }
    const display = document.getElementById('main-day-display');
    if (display) display.textContent = plannerDayDisplayText('specific', isoDate);
    const list = document.getElementById('main-day-list');
    if (list) {
        list.querySelectorAll('li[data-day]').forEach((li) => {
            li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            if (li.getAttribute('data-day') === 'specific') {
                li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
            }
        });
    }
    const results = document.getElementById('planner-results-section');
    if (results && !results.classList.contains('hidden')) {
        const label = formatPlannerDateLabel(isoDate) || 'that date';
        if (typeof showToast === 'function') showToast('Switched to ' + label, 'info', 1500);
        rerunPlannerSearch();
    }
}

function plannerSearchStations() {
    let fromStation = '';
    let toStation = '';
    if (typeof currentTripOptions !== 'undefined' && currentTripOptions.length > 0) {
        fromStation = currentTripOptions[0].from;
        toStation = currentTripOptions[0].to;
    } else {
        const fromInput = document.getElementById('planner-from-search');
        const toInput = document.getElementById('planner-to-search');
        fromStation = (fromInput && fromInput.dataset.resolvedValue) ? fromInput.dataset.resolvedValue : '';
        toStation = (toInput && toInput.dataset.resolvedValue) ? toInput.dataset.resolvedValue : '';
    }
    return { fromStation, toStation };
}

function rerunPlannerSearch() {
    const { fromStation, toStation } = plannerSearchStations();
    if (fromStation && toStation) {
        executeTripPlan(fromStation, toStation);
    } else if (typeof showToast === 'function') {
        showToast('Could not resolve stations for new date.', 'error');
    }
}

export function toggleHeaderDayDropdown(e) {
    if (e) e.stopPropagation();
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim('header-day-list', 'header-day-chevron');
    } else {
        const list = document.getElementById('header-day-list');
        const chevron = document.getElementById('header-day-chevron');
        if (!list) return;
        list.classList.toggle('hidden');
        if (!list.classList.contains('hidden')) {
            if (chevron) chevron.classList.add('rotate-180');
        } else {
            if (chevron) chevron.classList.remove('rotate-180');
        }
    }
}

export function selectHeaderDay(e, value, text) {
    if (e) e.stopPropagation();
    
    if (typeof window !== 'undefined' && window.toggleDropdownScrim) {
        window.toggleDropdownScrim(); 
    } else {
        const list = document.getElementById('header-day-list');
        const chevron = document.getElementById('header-day-chevron');
        if (list) list.classList.add('hidden');
        if (chevron) chevron.classList.remove('rotate-180');
    }

    if (typeof triggerHaptic === 'function') triggerHaptic();
    if (value === 'specific') {
        openPlannerDateSheet();
        return;
    }
    if (selectedPlannerDate) rememberedPlannerDate = selectedPlannerDate;
    selectedPlannerDate = null;
    selectedPlannerDay = value;
    if (typeof window !== 'undefined') {
        window.selectedPlannerDate = null;
        window.selectedPlannerDay = value;
    }
    
    const daySelectDisp = document.getElementById('main-day-display');
    if (daySelectDisp) {
        let mainTxt = plannerDayDisplayText(value);
        daySelectDisp.textContent = mainTxt;
        
        const mList = document.getElementById('main-day-list');
        if (mList) {
            mList.querySelectorAll('li').forEach(li => {
                li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                if (li.textContent === mainTxt) {
                    li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                }
            });
        }
    }
    
    if (typeof showToast === 'function') {
        showToast("Switched to " + text, "info", 1500);
    }
    
    const stations = plannerSearchStations();
    if (stations.fromStation && stations.toStation) {
        executeTripPlan(stations.fromStation, stations.toStation);
    } else if (typeof showToast === 'function') {
        showToast("Could not resolve stations for new date.", "error");
    }
}

export function hidePlannerResults() {
    if (typeof plannerPulse !== 'undefined' && plannerPulse) { clearInterval(plannerPulse); plannerPulse = null; }
    const inputSection = document.getElementById('planner-input-section');
    const resultsSection = document.getElementById('planner-results-section');
    if (inputSection) inputSection.classList.remove('hidden');
    if (resultsSection) resultsSection.classList.add('hidden');
    plannerExpandedState.clear();
    restoreLastPlannerStations();
    // Recent trips live on the search screen — refresh after leaving results
    try { renderPlannerHistory(); } catch { /* ignore */ }
}

function writePlannerStationField(inputId, selectId, station) {
    const name = String(station || '').trim();
    if (!name) return;
    const input = document.getElementById(inputId);
    const select = document.getElementById(selectId);
    if (select) {
        if (!Array.from(select.options).some((opt) => opt.value === name)) {
            select.appendChild(new Option(plannerStationDisplayName(name) || name, name));
        }
        select.value = name;
    }
    if (input) {
        input.value = plannerStationDisplayName(name);
        input.dataset.resolvedValue = name;
    }
}

/** Drop the last search when the region changes, so those stations are not written back. */
export function clearPlannerStationMemory() {
    plannerOrigin = null;
    plannerDest = null;
    lastPlannerSnapshot = null;
    currentTripOptions = [];
    currentPlannerStatus = 'NO_PATH';
    currentPlannerErrorPayload = null;
    try { sessionStorage.removeItem('nt_planner_snap'); } catch { /* ignore */ }
}

/** Put the stations from the search just run back on the form. */
function restoreLastPlannerStations() {
    if (!plannerOrigin || !plannerDest) return;
    writePlannerStationField('planner-from-search', 'planner-from', plannerOrigin);
    writePlannerStationField('planner-to-search', 'planner-to', plannerDest);
}

/** Open the sidenav GPS Network Map sheet. Never the live-tracking Map tab. */
export function openPlannerNetworkMap() {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    const resultsSection = document.getElementById('planner-results-section');
    if (resultsSection) resultsSection.classList.remove('hidden');
    if (typeof location !== 'undefined' && location.hash !== '#planner-results' && location.hash !== '#sheet') {
        try { history.pushState({ view: 'planner-results' }, '', '#planner-results'); } catch { /* ignore */ }
    }
    try {
        sessionStorage.setItem('nt_map_from_planner', '1');
    } catch { /* ignore */ }
    if (typeof window !== 'undefined' && typeof window.__ntOpenNetworkMapSheet === 'function') {
        try { trackAnalyticsEvent('click_network_map', { location: 'planner' }); } catch { /* ignore */ }
        window.__ntOpenNetworkMapSheet();
        return;
    }
    // Last resort: official PRASA PNG, still not the live Map tab.
    if (typeof openSmoothModal === 'function') openSmoothModal('map-modal');
}

function capturePlannerSnapshot(extra = {}) {
    lastPlannerSnapshot = {
        origin: plannerOrigin,
        dest: plannerDest,
        status: currentPlannerStatus,
        errorPayload: currentPlannerErrorPayload,
        tripCount: (currentTripOptions || []).length,
        tripIndex: window._plannerCurrentTripIndex || 0,
        at: Date.now(),
        ...extra,
    };
    try {
        sessionStorage.setItem('nt_planner_snap', JSON.stringify({
            origin: lastPlannerSnapshot.origin,
            dest: lastPlannerSnapshot.dest,
            status: lastPlannerSnapshot.status,
            errorPayload: lastPlannerSnapshot.errorPayload,
            tripIndex: lastPlannerSnapshot.tripIndex,
        }));
    } catch { /* ignore */ }
}

/** Re-show results after map/modal back if the shell was cleared. */
export function restorePlannerResultsView() {
    const resultsSection = document.getElementById('planner-results-section');
    const inputSection = document.getElementById('planner-input-section');
    if (!resultsSection) return false;

    // Already showing with content — keep it
    const list = document.getElementById('planner-results-list');
    if (!resultsSection.classList.contains('hidden') && list && list.innerHTML.trim()) {
        return true;
    }

    const snap = lastPlannerSnapshot;
    if (!snap && (currentTripOptions?.length || currentPlannerErrorPayload || currentPlannerStatus)) {
        // In-memory state still present
        resultsSection.classList.remove('hidden');
        if (inputSection) inputSection.classList.add('hidden');
        if (currentTripOptions?.length) {
            renderSelectedTrip(list, window._plannerCurrentTripIndex || 0);
        }
        return true;
    }
    if (!snap) return false;

    plannerOrigin = snap.origin;
    plannerDest = snap.dest;
    currentPlannerStatus = snap.status;
    currentPlannerErrorPayload = snap.errorPayload;
    resultsSection.classList.remove('hidden');
    if (inputSection) inputSection.classList.add('hidden');

    if (currentTripOptions?.length) {
        renderSelectedTrip(list, snap.tripIndex || 0);
        return true;
    }
    // Error-only snapshot: re-run plan to rebuild the card (schedules still in memory)
    if (snap.origin && snap.dest) {
        executeTripPlan(snap.origin, snap.dest);
        return true;
    }
    return false;
}

function bindAdvisoryReplyButton({ snippet, rawMsg, alertId = '', location = 'planner_disruption_reply', quotedText = '' }) {
    const card = document.getElementById('disruption-modal-card');
    const replyBtn = document.getElementById('disruption-modal-reply-btn')
        || Array.from(card?.querySelectorAll('button') || []).find((b) => b.textContent.includes('Reply'));
    if (!replyBtn) return;
    replyBtn.onclick = (e) => {
        e.preventDefault();
        if (typeof triggerHaptic === 'function') triggerHaptic();
        enterFeedbackReplyMode({
            label: 'Replying to Advisory:',
            snippet,
            rawMsg: rawMsg || snippet,
            alertId,
            alertKind: 'disruption',
            quotedText,
        });
        if (typeof closeSmoothModal === 'function') closeSmoothModal('disruption-modal');
        setTimeout(() => {
            openFeedbackModal({ location, skipClear: true });
        }, 350);
    };
}

/** Restore the blue corridor ends on “Lies Between A & B”. */
function paintSaturdayBetweenLine(line) {
    const raw = String(line || '');
    const match = raw.match(/^Lies Between\s+(.+?)\s+&\s+(.+)$/i);
    if (!match) return escapeHTML(raw);
    return `Lies Between <span class="text-blue-600 dark:text-blue-400">${escapeHTML(match[1])}</span> & <span class="text-blue-600 dark:text-blue-400">${escapeHTML(match[2])}</span>`;
}

export function openSaturdayServiceModal(routeId = 'herc-koed') {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    paintAdvisoryFrame('critical');
    const payload = {
        ...(currentPlannerErrorPayload || {}),
        routeId: routeId || currentPlannerErrorPayload?.routeId || 'herc-koed',
    };
    const copy = buildSaturdayAdvisoryCopy(payload);
    const titleEl = document.getElementById('disruption-modal-stations');
    const bodyEl = document.getElementById('disruption-modal-body');
    const badgeEl = document.getElementById('disruption-modal-tier-badge');
    const timeEl = document.getElementById('disruption-modal-timestamp');
    const iconEl = document.getElementById('disruption-icon-svg');
    if (titleEl) {
        const extra = (copy.lines || []).filter(Boolean);
        titleEl.innerHTML = `<span class="block">${escapeHTML(copy.title)}</span>${
            extra.map((line) => `<span class="block mt-2 text-[13px] font-bold tracking-normal normal-case text-slate-700 dark:text-slate-200">${paintSaturdayBetweenLine(line)}</span>`).join('')
        }`;
    }
    if (bodyEl) bodyEl.textContent = copy.lead || saturdayNoServiceCopy(payload.routeId).body;
    if (badgeEl) {
        badgeEl.className = "w-full text-center text-[10px] font-black uppercase tracking-widest text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 py-2.5 rounded-lg border border-red-200 dark:border-red-800/50";
        badgeEl.innerHTML = `${plannerIcon('circle', 'w-2.5 h-2.5 inline-block mr-1.5 align-[-1px] text-red-500')} ${escapeHTML(copy.badge)}`;
        if (iconEl) iconEl.setAttribute('class', 'w-5 h-5 mr-2 text-red-500');
    }
    if (timeEl) {
        timeEl.textContent = 'Timetable: Saturday / public holiday';
        timeEl.classList.remove('hidden');
    }
    bindAdvisoryReplyButton({
        snippet: copy.quote,
        rawMsg: copy.quote,
        alertId: `saturday-${payload.routeId || 'planner'}`,
        location: 'planner_saturday_reply',
    });
    if (typeof openSmoothModal === 'function') openSmoothModal('disruption-modal');
}

export function openDisruptionModal(id) {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    if (String(id || '').startsWith('saturday-')) {
        openSaturdayServiceModal(String(id).slice('saturday-'.length));
        return;
    }

    let targetDisruption = null;
    const globalDisruptions = $globalDisruptions.get();
    if (globalDisruptions) {
        for (const routeId in globalDisruptions) {
            const found = globalDisruptions[routeId].find(d => d.id === id);
            if (found) {
                targetDisruption = found;
                break;
            }
        }
    }
    
    if (!targetDisruption) {
        if (typeof showToast === 'function') showToast("Disruption details not found.", "error");
        return;
    }
    
    const titleEl = document.getElementById('disruption-modal-stations');
    const bodyEl = document.getElementById('disruption-modal-body');
    const badgeEl = document.getElementById('disruption-modal-tier-badge');
    const timeEl = document.getElementById('disruption-modal-timestamp');
    const iconEl = document.getElementById('disruption-icon-svg');
    
    const cleanStr = (s) => s ? s.replace(/</g, "&lt;").replace(/>/g, "&gt;") : "";
    
    let locationText = "Route-Wide Advisory";
    if (targetDisruption.stations && targetDisruption.stations.length >= 2) {
        locationText = `Between <span class="text-blue-600 dark:text-blue-400">${cleanStr(targetDisruption.stations[0]).replace(' STATION', '')}</span> & <span class="text-blue-600 dark:text-blue-400">${cleanStr(targetDisruption.stations[1]).replace(' STATION', '')}</span>`;
    } else if (targetDisruption.stations && targetDisruption.stations.length === 1) {
        locationText = `At <span class="text-blue-600 dark:text-blue-400">${cleanStr(targetDisruption.stations[0]).replace(' STATION', '')}</span>`;
    } else if (targetDisruption.routeId && ROUTES[targetDisruption.routeId]) {
        const r = ROUTES[targetDisruption.routeId];
        locationText = `Between <span class="text-blue-600 dark:text-blue-400">${cleanStr(r.destA).replace(' STATION', '')}</span> & <span class="text-blue-600 dark:text-blue-400">${cleanStr(r.destB).replace(' STATION', '')}</span>`;
    }
    if (titleEl) titleEl.innerHTML = locationText;
    
    if (bodyEl) {
        const raw = targetDisruption.message || targetDisruption.longExplanation || "No additional details provided.";
        bodyEl.innerHTML = prepareRichHtml(raw);
    }
    
    paintAdvisoryFrame(targetDisruption.tier === 'CRITICAL' ? 'critical' : 'caution');
    if (badgeEl) {
        if (targetDisruption.tier === 'CRITICAL') {
            badgeEl.className = "w-full text-center text-[10px] font-black uppercase tracking-widest text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 py-2.5 rounded-lg border border-red-200 dark:border-red-800/50";
            badgeEl.innerHTML = `${plannerIcon('circle', 'w-2.5 h-2.5 inline-block mr-1.5 align-[-1px] text-red-500')} CRITICAL SERVICE DISRUPTION`;
            // SVGElement.className is read-only (SVGAnimatedString) — use setAttribute
            if (iconEl) iconEl.setAttribute('class', 'w-5 h-5 mr-2 text-red-500');
        } else {
            badgeEl.className = "w-full text-center text-[10px] font-black uppercase tracking-widest text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 py-2.5 rounded-lg border border-yellow-200 dark:border-yellow-800/50";
            badgeEl.innerHTML = `${plannerIcon('circle', 'w-2.5 h-2.5 inline-block mr-1.5 align-[-1px] text-yellow-500')} EXPECT DELAYS / SINGLE TRACK`;
            if (iconEl) iconEl.setAttribute('class', 'w-5 h-5 mr-2 text-yellow-500');
        }
    }
    
    if (timeEl) {
        if (targetDisruption.postedAt) {
            const d = new Date(targetDisruption.postedAt);
            timeEl.textContent = `Posted: ${formatAppDate(d, { withTime: true })}`;
        } else {
            timeEl.textContent = "Posted: Recently";
        }
        timeEl.classList.remove('hidden');
    }

    const shortLocation = locationText.replace(/<[^>]*>?/gm, '');
    const advisoryTitle = targetDisruption.buttonText || (targetDisruption.tier === 'CRITICAL' ? 'Line Severed' : 'Expect Delays');
    const rawMsg = `${advisoryTitle} - ${shortLocation}`;
    bindAdvisoryReplyButton({
        snippet: rawMsg,
        rawMsg,
        alertId: targetDisruption.id || '',
        location: 'planner_disruption_reply',
        quotedText: noticeQuotePlain(targetDisruption),
    });
    
    if (typeof openSmoothModal === 'function') openSmoothModal('disruption-modal');
}

/** Same major stops as the network map: corridor ends plus transfer and relay hubs. */
function tripMajorStationNames() {
    if (tripMajorStationNames.names) return tripMajorStationNames.names;
    const names = new Set();
    Object.values(ROUTES).forEach((route) => {
        [route.destA, route.destB, route.transferStation, route.relayStation].forEach((raw) => {
            const name = String(raw || '').replace(/ STATION/gi, '').trim().toUpperCase();
            if (name) names.add(name);
        });
    });
    tripMajorStationNames.names = names;
    return names;
}

export function extractTripCoordinates(tripIndex) {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    if (!currentTripOptions || !currentTripOptions[tripIndex]) return;
    
    const trip = currentTripOptions[tripIndex];
    const coordinates = [];
    const stationNames = [];
    const validStops = []; 
    const globalStationIndex = $globalStationIndex.get();

    const addStops = (stopsArray, routeId) => {
        if (!stopsArray) return;
        stopsArray.forEach(stop => {
            if (stop.time === "---") return;

            const name = normalizeStationName(stop.station);
            // Transfer station: same name as previous stop → keep arrive, attach depart
            if (stationNames.length > 0 && stationNames[stationNames.length - 1] === name) {
                const last = validStops[validStops.length - 1];
                if (last && stop.time) last.timeOut = stop.time;
                if (last && routeId && !last.routeId) last.routeId = routeId;
                return;
            }

            stationNames.push(name);

            if (globalStationIndex && globalStationIndex[name] && globalStationIndex[name].lat) {
                const coord = [globalStationIndex[name].lat, globalStationIndex[name].lon];
                coordinates.push(coord);

                validStops.push({
                    name: name,
                    lat: coord[0],
                    lon: coord[1],
                    time: stop.time || null,
                    timeOut: null,
                    routeId: routeId || null
                });
            }
        });
    };

    if (trip.type === 'DIRECT') {
        addStops(trip.stops, trip.route?.id);
    } else if (trip.type === 'TRANSFER') {
        addStops(trip.leg1.stops, trip.leg1.route?.id);
        addStops(trip.leg2.stops, trip.leg2.route?.id);
    } else if (trip.type === 'DOUBLE_TRANSFER') {
        addStops(trip.leg1.stops, trip.leg1.route?.id);
        addStops(trip.leg2.stops, trip.leg2.route?.id);
        addStops(trip.leg3.stops, trip.leg3.route?.id);
    } else if (trip.type === 'MULTI_TRANSFER' || trip.legs) {
        trip.legs.forEach(leg => addStops(leg.stops, leg.route?.id));
    }

    if (coordinates.length === 0) {
        if (typeof showToast === 'function') showToast("Coordinate data unavailable for this route.", "error");
        return;
    }

    const routeData = {
        origin: normalizeStationName(trip.from),
        destination: normalizeStationName(trip.to),
        path: coordinates,        
        stationNames: stationNames, 
        validStops: validStops,   
        globalDisruptions: $globalDisruptions.get() || {},
        trip,
    };

    if (typeof trackAnalyticsEvent === 'function') {
        trackAnalyticsEvent('open_live_map', {
            origin: trip.from.replace(' STATION', ''),
            destination: trip.to.replace(' STATION', ''),
            trip_type: trip.type
        });
    }

    if (typeof window !== 'undefined' && typeof window.openTripMapRenderer === 'function') {
        window.openTripMapRenderer(routeData);
    } else {
        openTripMapRenderer(routeData);
    }
}

// --- CLIENT-SIDE LAZY-LOADED LEAFLET MAP (parity with map.html chrome) ---
export async function openTripMapRenderer(routeData) {
    if (typeof window === 'undefined') return;
    triggerHaptic();

    if (window._isMapInitializing || window._isRenderingHeavy) {
        console.warn('🛡️ Guardian: Suppressed rapid map initialization (Mutex Lock or Canvas Render active).');
        return;
    }
    window._isMapInitializing = true;

    if (!navigator.onLine && !window.L) {
        showToast('Internet connection required to load live map.', 'error');
        window._isMapInitializing = false;
        return;
    }

    showToast('Loading live map...', 'info', 1500);

    if (!document.getElementById('live-map-custom-styles')) {
        const style = document.createElement('style');
        style.id = 'live-map-custom-styles';
        style.textContent = `
            .gps-pulse { width: 16px; height: 16px; background: #3b82f6; border-radius: 50%; box-shadow: 0 0 0 rgba(59, 130, 246, 0.4); animation: ntGpsPulse 2s infinite; border: 3px solid white; }
            @keyframes ntGpsPulse { 0% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.7); } 70% { box-shadow: 0 0 0 15px rgba(59, 130, 246, 0); } 100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0); } }
            .custom-div-icon { background: transparent; border: none; }
            .dark .leaflet-tile-pane,
            #trip-map-modal.nt-map-tiles-dark .leaflet-tile-pane { filter: invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%); }
            #trip-map-modal.nt-map-tiles-light .leaflet-tile-pane { filter: none; }
            .tooltip-dynamic { transition: opacity 0.3s ease, font-size 0.2s ease; font-family: inherit; opacity: 0; }
            .leaflet-tooltip.tooltip-halo { background: transparent !important; border: none !important; box-shadow: none !important; white-space: nowrap; color: #1f2937; text-shadow: -1.5px -1.5px 0 #ffffff, 1.5px -1.5px 0 #ffffff, -1.5px 1.5px 0 #ffffff, 1.5px 1.5px 0 #ffffff; pointer-events: none !important; }
            .dark .leaflet-tooltip.tooltip-halo { color: #ffffff !important; text-shadow: -1px -1px 0 rgba(0,0,0,0.8), 1px -1px 0 rgba(0,0,0,0.8), -1px 1px 0 rgba(0,0,0,0.8), 1px 1px 0 rgba(0,0,0,0.8), 0 0 8px rgba(0,0,0,0.9) !important; }
            .leaflet-tooltip.tooltip-halo::before { display: none !important; }
            .disruption-line-overlay { animation: ntDashPulse 1.5s linear infinite; }
            @keyframes ntDashPulse { to { stroke-dashoffset: -22; } }
        `;
        document.head.appendChild(style);
    }

    if (!window.L) {
        try {
            await new Promise((resolve, reject) => {
                const link = document.createElement('link');
                link.rel = 'stylesheet';
                link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';
                link.integrity = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
                link.crossOrigin = 'anonymous';
                document.head.appendChild(link);
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';
                script.integrity = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
                script.crossOrigin = 'anonymous';
                script.onload = resolve;
                script.onerror = reject;
                document.head.appendChild(script);
            });
        } catch (e) {
            showToast('Could not open the map.', 'error');
            window._isMapInitializing = false;
            return;
        }
    }

    let modal = document.getElementById('trip-map-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'trip-map-modal';
        modal.className = 'fixed inset-0 bg-black bg-opacity-90 z-[120] hidden flex items-center justify-center p-0 full-screen backdrop-blur-md transition-opacity duration-300';
        modal.innerHTML = `
            <div class="bg-gray-100 dark:bg-gray-900 rounded-none shadow-2xl w-full h-full flex flex-col transform transition-transform duration-300 scale-100 overflow-hidden relative">
                <div class="p-4 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 z-20 relative shrink-0 shadow-sm">
                    <div class="flex flex-col min-w-0">
                        <h3 class="text-base font-black text-gray-900 dark:text-white truncate tracking-tight mb-0.5" id="trip-map-title">Route Map</h3>
                        <p class="text-xs font-bold truncate" id="trip-map-subtitle"><span id="trip-map-stop-count" class="text-blue-600 dark:text-blue-400">Loading...</span><span id="trip-map-distance" class="text-gray-900 dark:text-white"></span></p>
                    </div>
                </div>

                <div class="flex-grow w-full bg-gray-200 dark:bg-gray-800 relative z-10 min-h-0">
                    <div id="trip-map-canvas" class="absolute inset-0 bg-gray-200 dark:bg-gray-800"></div>

                    <div id="trip-map-top-controls" class="absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2 pointer-events-none">
                        <button type="button" id="custom-theme-btn" class="pointer-events-auto w-11 h-11 flex items-center justify-center bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-300 dark:border-gray-600 text-amber-500 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors focus:outline-none" aria-label="Toggle theme">${plannerIcon('sun', 'w-5 h-5')}</button>
                        <button type="button" id="trip-map-times-toggle" class="pointer-events-auto w-11 h-11 flex items-center justify-center bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-300 dark:border-gray-600 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors focus:outline-none" aria-label="Show station times" aria-pressed="false" title="Show station times">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                        </button>
                    </div>

                    <div class="absolute bottom-6 right-4 z-[1000] pointer-events-none">
                        <button type="button" id="custom-locate-btn" class="w-14 h-14 flex items-center justify-center bg-white dark:bg-gray-800 rounded-full shadow-lg border border-gray-300 dark:border-gray-600 hover:scale-105 transition-transform pointer-events-auto text-gray-400 focus:outline-none" aria-label="Locate me">
                            <svg class="w-6 h-6" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>
                        </button>
                    </div>
                </div>

                <div class="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 z-20 relative shrink-0">
                    <button type="button" id="close-trip-map-btn-2" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-md transition-colors focus:outline-none">Close Map</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('close-trip-map-btn')?.addEventListener('click', closeTripMapModal);
        document.getElementById('close-trip-map-btn-2')?.addEventListener('click', closeTripMapModal);
    } else {
        // Migrate older trip-map chrome (zoom / footer times text button)
        modal.querySelector('#custom-zoom-in')?.closest('.flex.flex-col')?.remove();
        const footerTimes = modal.querySelector('#close-trip-map-btn-2')?.parentElement?.querySelector('#trip-map-times-toggle');
        if (footerTimes && !footerTimes.closest('#trip-map-top-controls')) footerTimes.remove();
        const canvasWrap = modal.querySelector('#trip-map-canvas')?.parentElement;
        if (canvasWrap && !modal.querySelector('#trip-map-top-controls')) {
            const stack = document.createElement('div');
            stack.id = 'trip-map-top-controls';
            stack.className = 'absolute top-3 right-3 z-[1000] flex flex-col items-end gap-2 pointer-events-none';
            stack.innerHTML = `
                <button type="button" id="custom-theme-btn" class="pointer-events-auto w-11 h-11 flex items-center justify-center bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-300 dark:border-gray-600 text-amber-500 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors focus:outline-none" aria-label="Toggle theme">${plannerIcon('sun', 'w-5 h-5')}</button>
                <button type="button" id="trip-map-times-toggle" class="pointer-events-auto w-11 h-11 flex items-center justify-center bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-300 dark:border-gray-600 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors focus:outline-none" aria-label="Show station times" aria-pressed="false" title="Show station times">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </button>`;
            canvasWrap.appendChild(stack);
            modal.querySelector('#custom-theme-btn:not(#trip-map-top-controls #custom-theme-btn)')?.remove();
        }
    }

    // Reset times toggle each open (off by default)
    tripMapShowStationTimes = false;
    const timesToggleBtn = document.getElementById('trip-map-times-toggle');
    if (timesToggleBtn) {
        timesToggleBtn.setAttribute('aria-pressed', 'false');
        timesToggleBtn.setAttribute('aria-label', 'Show station times');
        timesToggleBtn.title = 'Show station times';
        timesToggleBtn.classList.remove('text-blue-600', 'dark:text-blue-400', 'bg-blue-50', 'dark:bg-blue-900/40', 'border-blue-300', 'dark:border-blue-700');
        timesToggleBtn.classList.add('text-gray-400');
    }

    try {
        if (location.hash !== '#trip-map') history.pushState({ modal: 'trip-map' }, '', '#trip-map');
    } catch (e) { /* ignore */ }
    openSmoothModal('trip-map-modal');

    if (tripMapInitTimeout) clearTimeout(tripMapInitTimeout);
    if (tripMapDestroyTimeout) clearTimeout(tripMapDestroyTimeout);
    tripMapDestroyTimeout = null;

    tripMapInitTimeout = setTimeout(async () => {
        if (tripMapInstance) {
            try {
                tripMapInstance.stopLocate();
                tripMapInstance.off();
                tripMapInstance.remove();
            } catch (e) { /* ignore */ }
            tripMapInstance = null;
            const mapCanvas = document.getElementById('trip-map-canvas');
            if (mapCanvas) mapCanvas.innerHTML = '';
        }
        tripMapRouteLine = null;
        tripMapMarkers = [];

        try {
            const L = window.L;
            const mapCanvasEl = document.getElementById('trip-map-canvas');
            if (mapCanvasEl) {
                mapCanvasEl.classList.add('bg-gray-200', 'dark:bg-gray-800');
                mapCanvasEl.style.backgroundColor = '';
            }
            tripMapInstance = L.map('trip-map-canvas', {
                zoomControl: false,
                attributionControl: true
            });
            try { tripMapInstance.getContainer().style.background = 'transparent'; } catch (e) { /* ignore */ }

            const voyagerUrl = (typeof window.ntCartoVoyagerUrl === 'function')
                ? window.ntCartoVoyagerUrl()
                : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
            L.tileLayer(voyagerUrl, {
                maxZoom: 19,
                subdomains: 'abcd',
                attribution: '&copy; OpenStreetMap &copy; CARTO'
            }).addTo(tripMapInstance);

            const routeLayerGroup = L.layerGroup().addTo(tripMapInstance);
            const createDot = (bgColor, size) => L.divIcon({
                className: 'custom-div-icon',
                html: `<div style="background-color:${bgColor}; width: ${size}px; height: ${size}px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
                iconSize: [size, size],
                iconAnchor: [size / 2, size / 2]
            });

            // Prefer baked rail geometry. A saved fork draws only the branch this trip uses.
            const region = $userRegion.get() || 'GP';
            let drawStops = routeData.validStops || [];
            try {
                const forks = await fetchTrackForks();
                const forked = applyForksToStops(drawStops, forks);
                if (forked && forked.length > 1) drawStops = forked;
            } catch { /* draw the full stop list */ }
            const stationPath = drawStops
                .map((s) => [s.lat, s.lon])
                .filter((p) => p && p.length === 2 && !isNaN(p[0]) && !isNaN(p[1]));
            if (routeData.trip && routeData.tripKm == null) {
                try { routeData.tripKm = await getSmoothTripDistanceKm(routeData.trip); } catch { /* subtitle omits km */ }
            }
            let drawPath = stationPath;
            try {
                const smoothed = await smoothPathFromStops(drawStops, region);
                if (smoothed && smoothed.length > 1) {
                    drawPath = smoothed;
                } else if (drawStops.length > 1) {
                    console.warn('Guardian: trip map rail snap returned null — drawing station chords.');
                }
            } catch (e) {
                console.warn('Guardian: trip map rail snap failed, using station chords.', e);
            }

            const drawRouteElements = () => {
                routeLayerGroup.clearLayers();
                const currentPath = drawPath;
                const currentOrigin = routeData.origin || '';
                const currentDest = routeData.destination || '';
                const currentValidStops = drawStops;

                const titleEl = document.getElementById('trip-map-title');
                if (titleEl) {
                    const titleCase = (s) => String(s || '')
                        .replace(/ STATION/gi, '')
                        .trim()
                        .toLowerCase()
                        .replace(/\b\w/g, (c) => c.toUpperCase());
                    titleEl.textContent = `${titleCase(currentOrigin)} To ${titleCase(currentDest)}`;
                }
                const subTitleEl = document.getElementById('trip-map-subtitle');
                if (subTitleEl) {
                    const stopCount = currentValidStops.length || stationPath.length;
                    const countEl = document.getElementById('trip-map-stop-count');
                    const distEl = document.getElementById('trip-map-distance');
                    const countText = `${stopCount} stops along route`;
                    const distText = routeData.tripKm != null ? ` · ${routeData.tripKm} km` : '';
                    if (countEl && distEl) {
                        countEl.textContent = countText;
                        distEl.textContent = distText;
                    } else {
                        subTitleEl.textContent = `${countText}${distText}`;
                    }
                }

                if (currentPath.length === 0) return null;

                const polyline = L.polyline(currentPath, {
                    color: '#3b82f6',
                    weight: 6,
                    opacity: 0.8,
                    lineCap: 'round',
                    lineJoin: 'round'
                }).addTo(routeLayerGroup);
                L.polyline(currentPath, {
                    color: '#3b82f6',
                    weight: 18,
                    opacity: 0,
                    lineCap: 'round',
                    lineJoin: 'round',
                    interactive: true
                }).addTo(routeLayerGroup);
                tripMapRouteLine = polyline;

                const majorLabelClass = 'font-bold text-[11px] text-gray-900 dark:text-white z-50 tooltip-dynamic tooltip-halo';
                const minorLabelClass = 'font-medium text-[9.5px] text-gray-700 dark:text-gray-300 tooltip-dynamic tooltip-halo minor-station-tooltip';
                const stationLabel = (name, time, timeOut = null) => {
                    const clean = String(name || '').replace(/ STATION/gi, '');
                    if (!tripMapShowStationTimes) return clean;
                    const tIn = time && time !== '---' ? formatTimeDisplay(time) : '';
                    const tOut = timeOut && timeOut !== '---' ? formatTimeDisplay(timeOut) : '';
                    if (tIn && tOut && tIn !== tOut) return `${clean} · ${tIn} → ${tOut}`;
                    if (tIn) return `${clean} · ${tIn}`;
                    if (tOut) return `${clean} · ${tOut}`;
                    return clean;
                };
                const escapeTripHtml = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({
                    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
                }[c]));
                const tripStationPopup = (role, name, time, timeOut = null) => {
                    const title = escapeTripHtml(String(name || '').replace(/ STATION/gi, ''));
                    let when = '';
                    if (tripMapShowStationTimes) {
                        const tIn = time && time !== '---' ? formatTimeDisplay(time) : '';
                        const tOut = timeOut && timeOut !== '---' ? formatTimeDisplay(timeOut) : '';
                        if (tIn && tOut && tIn !== tOut) when = `${tIn} → ${tOut}`;
                        else when = tIn || tOut || '';
                    }
                    const pretty = title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
                    const roleHtml = role ? `<p class="nt-map-card-kicker">${escapeTripHtml(role)}</p>` : '';
                    const timeHtml = when ? `<p class="nt-map-card-meta">${escapeTripHtml(when)}</p>` : '';
                    return `<div class="nt-map-card">${roleHtml}<p class="nt-map-card-title">${pretty}</p>${timeHtml}</div>`;
                };
                const bindTripStation = (marker, role, name, time, timeOut = null) => marker
                    .bindPopup(tripStationPopup(role, name, time, timeOut), { maxWidth: 240, className: 'nt-map-popup' })
                    .on('click', function () { this.openPopup(); });

                tripMapMarkers = [];
                const majorStops = tripMajorStationNames();
                if (currentValidStops.length > 0) {
                    currentValidStops.forEach((stop, idx) => {
                        if (idx !== 0 && idx !== currentValidStops.length - 1) {
                            const major = majorStops.has(String(stop.name || '').replace(/ STATION/gi, '').trim().toUpperCase());
                            const m = L.circleMarker([stop.lat, stop.lon], {
                                radius: major ? 5 : 2.5,
                                color: major ? '#1f2937' : '#3b82f6',
                                weight: major ? 2 : 1,
                                fillColor: '#ffffff',
                                fillOpacity: 1
                            }).bindTooltip(stationLabel(stop.name, stop.time, stop.timeOut), {
                                permanent: true, direction: 'top', offset: [0, -5], className: major ? majorLabelClass : minorLabelClass
                            });
                            bindTripStation(m, 'Stop', stop.name, stop.time, stop.timeOut).addTo(routeLayerGroup);
                            const hit = L.circleMarker([stop.lat, stop.lon], {
                                radius: major ? 14 : 12,
                                opacity: 0,
                                fillOpacity: 0,
                                interactive: true
                            }).addTo(routeLayerGroup);
                            hit.on('click', () => m.openPopup());
                            tripMapMarkers.push(m);
                        }
                    });
                }

                const startLatLng = currentValidStops[0]
                    ? [currentValidStops[0].lat, currentValidStops[0].lon]
                    : currentPath[0];
                const endLatLng = currentValidStops.length
                    ? [currentValidStops[currentValidStops.length - 1].lat, currentValidStops[currentValidStops.length - 1].lon]
                    : currentPath[currentPath.length - 1];
                const startStop = currentValidStops[0];
                const endStop = currentValidStops.length
                    ? currentValidStops[currentValidStops.length - 1]
                    : null;

                bindTripStation(
                    L.marker(startLatLng, { icon: createDot('#22c55e', 14) })
                        .bindTooltip(`<b>Start:</b> ${stationLabel(currentOrigin, startStop?.time, startStop?.timeOut)}`, {
                            permanent: true, direction: 'top', offset: [0, -10], className: majorLabelClass
                        }),
                    'Start',
                    currentOrigin,
                    startStop?.time,
                    startStop?.timeOut
                ).addTo(routeLayerGroup);

                bindTripStation(
                    L.marker(endLatLng, { icon: createDot('#ef4444', 14) })
                        .bindTooltip(`<b>End:</b> ${stationLabel(currentDest, endStop?.time, endStop?.timeOut)}`, {
                            permanent: true, direction: 'top', offset: [0, -10], className: majorLabelClass
                        }),
                    'End',
                    currentDest,
                    endStop?.time,
                    endStop?.timeOut
                ).addTo(routeLayerGroup);

                const activeDisruptions = routeData.globalDisruptions || {};
                if (currentValidStops.length > 0) {
                    const drawnIds = new Set();
                    const tripStopsForDisr = currentValidStops.map((s) => ({ station: s.name }));
                    const routeIdsForDisr = [...new Set(currentValidStops.map((s) => s.routeId).filter(Boolean))];
                    const allowedDisrIds = new Set();
                    for (const rid of routeIdsForDisr) {
                        resolveTripDisruptions(rid, tripStopsForDisr).forEach((hit) => {
                            if (hit?.id) allowedDisrIds.add(hit.id);
                        });
                    }
                    const stopOnTripPath = (stop) => {
                        if (!stop || !Number.isFinite(stop.lat) || !Number.isFinite(stop.lon)) return false;
                        const i = nearestPathIndex(currentPath, stop.lat, stop.lon);
                        if (i < 0 || !currentPath[i]) return false;
                        return getDistanceFromLatLonInKm(currentPath[i][0], currentPath[i][1], stop.lat, stop.lon) <= 0.9;
                    };
                    Object.values(activeDisruptions).flat().forEach((d) => {
                        if (!d || drawnIds.has(d.id) || !d.stations || d.stations.length === 0) return;
                        const normStationsEarly = d.stations.map((s) => normalizeStationName(s));
                        const namedOnTrip = (normName) => currentValidStops.some((vs) => normalizeStationName(vs.name) === normName);
                        const bothStopsOnTrip = normStationsEarly.length >= 2 && normStationsEarly.slice(0, 2).every(namedOnTrip);
                        // Empty allow-set used to paint every global cut onto this polyline
                        // (Olifantsfontein–Kempton Park snapping onto Pretoria–Rissik).
                        // A cut whose two stations are actually on this trip still draws.
                        if (!allowedDisrIds.has(d.id) && !bothStopsOnTrip) return;
                        const normStations = d.stations.map((s) => normalizeStationName(s));
                        const isCritical = d.tier === 'CRITICAL';
                        const color = isCritical ? '#ef4444' : '#eab308';

                        if (normStations.length >= 2) {
                            const resolveStop = (normName) => {
                                const live = currentValidStops.find((vs) => normalizeStationName(vs.name) === normName);
                                if (live) return live;
                                const idx = $globalStationIndex.get()?.[normName];
                                if (idx && Number.isFinite(idx.lat) && Number.isFinite(idx.lon)) {
                                    return { name: normName, lat: idx.lat, lon: idx.lon };
                                }
                                const ghost = (typeof window !== 'undefined' && window.GHOST_STATION_INDEX)
                                    ? window.GHOST_STATION_INDEX[normName]
                                    : null;
                                if (ghost && Number.isFinite(ghost.lat) && Number.isFinite(ghost.lon)) {
                                    return { name: normName, lat: ghost.lat, lon: ghost.lon };
                                }
                                return null;
                            };
                            const s1 = resolveStop(normStations[0]);
                            const s2 = resolveStop(normStations[1]);
                            if (!s1 || !s2 || !stopOnTripPath(s1) || !stopOnTripPath(s2)) return;
                            drawnIds.add(d.id);
                            const i1 = nearestPathIndex(currentPath, s1.lat, s1.lon);
                            const i2 = nearestPathIndex(currentPath, s2.lat, s2.lon);
                            if (i1 < 0 || i2 < 0) return;
                            const start = Math.min(i1, i2);
                            const end = Math.max(i1, i2);
                            const segment = currentPath.slice(start, end + 1);
                            if (segment.length < 2) return;
                            L.polyline(segment, {
                                color, weight: 10, opacity: 0.8, dashArray: '10, 12',
                                lineCap: 'round', lineJoin: 'round', className: 'disruption-line-overlay'
                            }).on('click', () => {
                                if (typeof window.openDisruptionModal === 'function') window.openDisruptionModal(d.id);
                            }).addTo(routeLayerGroup);
                            const midPoint = currentPath[Math.floor((start + end) / 2)];
                            if (midPoint) {
                                L.marker(midPoint, {
                                    icon: L.divIcon({
                                        className: 'custom-div-icon',
                                        html: `<div class="flex items-center justify-center rounded-full shadow-lg border-2 border-white" style="width:22px;height:22px;background-color:${color};"><span class="text-[11px] text-white font-black">${isCritical ? '✕' : '!'}</span></div>`,
                                        iconSize: [22, 22], iconAnchor: [11, 11]
                                    })
                                }).bindTooltip(`<b>${isCritical ? 'LINE SEVERED' : 'EXPECT DELAYS'}</b>`, {
                                    permanent: true, direction: 'top', offset: [0, -10],
                                    className: 'font-bold text-[10px] text-gray-900 z-50 tooltip-dynamic tooltip-halo'
                                }).on('click', () => {
                                    if (typeof window.openDisruptionModal === 'function') window.openDisruptionModal(d.id);
                                }).addTo(routeLayerGroup);
                            }
                        } else if (normStations.length === 1) {
                            const idx1 = currentValidStops.findIndex((vs) => normalizeStationName(vs.name) === normStations[0]);
                            if (idx1 === -1) return;
                            drawnIds.add(d.id);
                            const s1 = currentValidStops[idx1];
                            L.marker([s1.lat, s1.lon], {
                                icon: L.divIcon({
                                    className: 'custom-div-icon',
                                    html: `<div class="flex items-center justify-center rounded-full shadow-lg border-2 border-white" style="width:24px;height:24px;background-color:${color};"><span class="text-xs text-white font-black">${isCritical ? '✕' : '!'}</span></div>`,
                                    iconSize: [24, 24], iconAnchor: [12, 12]
                                })
                            }).bindTooltip(`<b>${isCritical ? 'STATION INCIDENT' : 'STATION DELAYS'}</b>`, {
                                permanent: true, direction: 'top', offset: [0, -12],
                                className: 'font-bold text-[10px] text-gray-900 z-50 tooltip-dynamic tooltip-halo'
                            }).on('click', () => {
                                if (typeof window.openDisruptionModal === 'function') window.openDisruptionModal(d.id);
                            }).addTo(routeLayerGroup);
                        }
                    });
                }

                return polyline;
            };

            const initialPolyline = drawRouteElements();
            if (initialPolyline) {
                tripMapInstance.fitBounds(initialPolyline.getBounds(), { padding: [50, 50] });
            }

            const themeBtn = document.getElementById('custom-theme-btn');
            modal.classList.remove('nt-map-tiles-dark', 'nt-map-tiles-light');
            let isDarkNow = document.documentElement.classList.contains('dark');
            const paintThemeBtn = () => {
                if (!themeBtn) return;
                themeBtn.innerHTML = isDarkNow ? plannerIcon('moon', 'w-5 h-5') : plannerIcon('sun', 'w-5 h-5');
                themeBtn.classList.toggle('text-indigo-400', isDarkNow);
                themeBtn.classList.toggle('text-amber-500', !isDarkNow);
            };
            if (themeBtn) {
                themeBtn.setAttribute('aria-label', 'Map colour');
                paintThemeBtn();
                themeBtn.onclick = () => {
                    isDarkNow = !isDarkNow;
                    modal.classList.toggle('nt-map-tiles-dark', isDarkNow);
                    modal.classList.toggle('nt-map-tiles-light', !isDarkNow);
                    paintThemeBtn();
                };
            }

            const paintTimesBtn = (btn) => {
                if (!btn) return;
                const on = tripMapShowStationTimes;
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                btn.setAttribute('aria-label', on ? 'Hide station times' : 'Show station times');
                btn.title = on ? 'Hide station times' : 'Show station times';
                btn.classList.toggle('text-blue-600', on);
                btn.classList.toggle('dark:text-blue-400', on);
                btn.classList.toggle('bg-blue-50', on);
                btn.classList.toggle('dark:bg-blue-900/40', on);
                btn.classList.toggle('border-blue-300', on);
                btn.classList.toggle('dark:border-blue-700', on);
                btn.classList.toggle('text-gray-400', !on);
            };

            let lastKnownLatLng = null;
            let userMarker = null;
            let userRadius = null;
            let isManualLocate = false;
            const pulsingIcon = L.divIcon({
                className: 'custom-div-icon',
                html: '<div class="gps-pulse"></div>',
                iconSize: [16, 16],
                iconAnchor: [8, 8]
            });
            const locateBtn = document.getElementById('custom-locate-btn');
            const locateIcon = locateBtn ? locateBtn.querySelector('svg') : null;

            tripMapInstance.on('locationfound', (e) => {
                lastKnownLatLng = e.latlng;
                const radius = e.accuracy / 2;
                if (!userMarker) {
                    userMarker = L.marker(e.latlng, { icon: pulsingIcon, zIndexOffset: 1000 }).addTo(tripMapInstance)
                        .bindPopup(`<div class="text-xs font-bold text-center text-gray-900">You are here<br><span class="text-[10px] text-gray-500 font-normal">Within ${Math.round(radius)} meters</span></div>`);
                    userRadius = L.circle(e.latlng, radius, {
                        color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.15, weight: 1
                    }).addTo(tripMapInstance);
                } else {
                    userMarker.setLatLng(e.latlng);
                    userRadius.setLatLng(e.latlng);
                    userRadius.setRadius(radius);
                }
                if (locateIcon) {
                    locateIcon.classList.remove('animate-spin', 'text-gray-400');
                    locateIcon.classList.add('text-blue-600', 'dark:text-blue-400');
                }
                if (isManualLocate) {
                    tripMapInstance.flyTo(e.latlng, 15, { duration: 1.5 });
                    isManualLocate = false;
                }
            });

            tripMapInstance.on('locationerror', (e) => {
                if (locateIcon) {
                    locateIcon.classList.remove('animate-spin', 'text-blue-600', 'dark:text-blue-400');
                    locateIcon.classList.add('text-gray-400');
                }
                if (e.code !== 1) console.warn('Location error:', e.message);
            });

            tripMapInstance.locate({ setView: false, watch: true, enableHighAccuracy: true });

            if (locateBtn) {
                locateBtn.onclick = () => {
                    triggerHaptic();
                    if (lastKnownLatLng) {
                        tripMapInstance.flyTo(lastKnownLatLng, 15, { duration: 1.5 });
                    } else {
                        if (locateIcon) {
                            locateIcon.classList.remove('text-gray-400');
                            locateIcon.classList.add('animate-spin', 'text-blue-600', 'dark:text-blue-400');
                        }
                        isManualLocate = true;
                        tripMapInstance.locate({ setView: false, enableHighAccuracy: true, maxZoom: 15 });
                    }
                };
            }

            const updateTooltipSize = () => {
                const zoom = tripMapInstance.getZoom();
                document.querySelectorAll('.tooltip-dynamic').forEach((t) => {
                    t.style.opacity = zoom < 11 ? '0' : '1';
                });
                if (zoom >= 11 && zoom < 13) {
                    document.querySelectorAll('.minor-station-tooltip').forEach((t) => { t.style.opacity = '0'; });
                }
            };
            tripMapInstance.on('zoomend', updateTooltipSize);
            updateTooltipSize();

            const timesBtn = document.getElementById('trip-map-times-toggle');
            if (timesBtn) {
                paintTimesBtn(timesBtn);
                timesBtn.onclick = () => {
                    if (typeof triggerHaptic === 'function') triggerHaptic();
                    tripMapShowStationTimes = !tripMapShowStationTimes;
                    paintTimesBtn(timesBtn);
                    drawRouteElements();
                    updateTooltipSize();
                };
            }
        } catch (e) {
            console.error('Map Init Error:', e);
            showToast('Could not open live map.', 'error');
        } finally {
            window._isMapInitializing = false;
        }
    }, 350);
}

// --- TIMELINE BUILDER VIEW ENGINE ---

function plannerSheetDayLabel(dayType, routeId, trainId) {
    return trainSheetOperatingLabel(dayType, routeId, trainId);
}

const _plannerTrainTerminusCache = new Map();

function plannerTrainSheetFacts(routeId, trainId) {
    const id = String(trainId || '').trim();
    const route = String(routeId || '').trim();
    const empty = { terminus: '', viaLabel: '' };
    if (!id || !route) return empty;
    const dayType = selectedPlannerDay || getCurrentDayType();
    const key = `${route}|${id}|${dayType}`;
    if (_plannerTrainTerminusCache.has(key)) return _plannerTrainTerminusCache.get(key);
    const sheet = extractTrainSheetStops(route, id, dayType);
    const facts = {
        terminus: sheet?.terminus ? PlannerRenderer.applyUIIntercepts(sheet.terminus) : '',
        viaLabel: sheet?.viaLabel || '',
    };
    _plannerTrainTerminusCache.set(key, facts);
    return facts;
}

/** Last real stop, or the further Irene/Kempton terminus on the same day. */
function plannerTrainColumnTerminus(routeId, trainId) {
    return plannerTrainSheetFacts(routeId, trainId).terminus;
}

function plannerTrainViaLabel(routeId, trainId) {
    return plannerTrainSheetFacts(routeId, trainId).viaLabel;
}

function plannerTrainHeadboardLabel(routeId, trainId) {
    const terminus = plannerTrainColumnTerminus(routeId, trainId);
    const id = String(trainId || '').trim();
    if (terminus && id) return `${terminus} Train ${id}`;
    if (id) return `Train ${id}`;
    return terminus || 'Train';
}

function plannerTrainNameButton(routeId, dest, trainId, extraClass = '') {
    const fromColumn = plannerTrainColumnTerminus(routeId, trainId);
    const via = plannerTrainViaLabel(routeId, trainId);
    const destSafe = escapeHTML(fromColumn || String(dest || '').replace(/ STATION/gi, ''));
    const trainSafe = escapeHTML(String(trainId || ''));
    const routeSafe = escapeHTML(String(routeId || ''));
    const routeJs = String(routeId || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const trainJs = String(trainId || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const label = destSafe ? `${destSafe} Train ${trainSafe}` : `Train ${trainSafe}`;
    const viaHtml = via
        ? `<span class="block max-w-full break-words text-[10px] font-bold leading-tight normal-case tracking-normal">Via ${escapeHTML(via)}</span>`
        : '';
    const stack = via ? 'flex-col items-start text-left' : 'items-center';
    const nameLine = via ? 'break-words underline decoration-dotted underline-offset-2 decoration-1 decoration-blue-400/60' : 'break-words';
    const btnLine = via ? '' : 'underline decoration-dotted underline-offset-2 decoration-1 decoration-blue-400/60';
    const nameBtn = `<button type="button" class="planner-train-name-btn inline-flex ${stack} gap-0.5 max-w-full min-w-0 ${btnLine} font-medium hover:decoration-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-sm ${extraClass}" data-route-id="${routeSafe}" data-train-id="${trainSafe}" onclick="event.stopPropagation(); if(typeof window.openPlannerTrainSheet==='function') window.openPlannerTrainSheet('${routeJs}','${trainJs}')"><span class="${nameLine}">${label}</span>${viaHtml}</button>`;
    const prov = routeTrainIsProvisional(routeId, trainId, selectedPlannerDay || getCurrentDayType())
        ? provisionalMarkHtml(trainId)
        : '';
    if (!prov) return nameBtn;
    return `<span class="inline-flex items-baseline gap-1 max-w-full min-w-0 flex-wrap">${nameBtn}${prov}</span>`;
}

export function openPlannerTrainSheet(routeId, trainId) {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    const dayType = selectedPlannerDay || getCurrentDayType();
    const sheet = extractTrainSheetStops(routeId, trainId, dayType);
    if (!sheet) {
        if (typeof showToast === 'function') showToast('Full timetable for this train is not available.', 'error');
        return;
    }
    const origin = PlannerRenderer.applyUIIntercepts(sheet.origin);
    const terminus = PlannerRenderer.applyUIIntercepts(sheet.terminus);
    const via = sheet.viaLabel || '';
    const titleEl = document.getElementById('planner-train-sheet-title');
    const dirEl = document.getElementById('planner-train-sheet-direction');
    const dayEl = document.getElementById('planner-train-sheet-day');
    const fareEl = document.getElementById('planner-train-sheet-fare');
    const listEl = document.getElementById('planner-train-sheet-stops');
    if (titleEl) titleEl.textContent = `${terminus} Train ${sheet.trainId}`;
    const provEl = document.getElementById('planner-train-sheet-prov');
    if (provEl) {
        const on = routeTrainIsProvisional(sheet.route.id, sheet.trainId, sheet.dayType);
        provEl.hidden = !on;
        provEl.classList.toggle('hidden', !on);
        provEl.onclick = on
            ? (event) => {
                event.preventDefault();
                event.stopPropagation();
                openProvisionalTrainSheet(sheet.trainId);
            }
            : null;
    }
    if (dirEl) {
        dirEl.style.whiteSpace = 'pre-line';
        dirEl.textContent = via ? `${origin} → ${terminus}\nVia ${via}` : `${origin} → ${terminus}`;
    }
    const liveEl = document.getElementById('planner-train-sheet-live');
    if (liveEl) {
        liveEl.classList.add('hidden');
        liveEl.textContent = '';
        import('./ride-pings.js').then((m) => {
            const ranked = typeof m.rankVerifiedPings === 'function'
                ? m.rankVerifiedPings(m.getCachedRidePings(sheet.route.id), sheet.trainId)
                : [];
            if (!ranked.length) return;
            const mine = typeof m.getActiveShare === 'function'
                && String(m.getActiveShare()?.trainId || '') === String(sheet.trainId);
            const copy = typeof m.sharingStatusCopy === 'function'
                ? m.sharingStatusCopy({ count: ranked.length, iAmSharing: mine })
                : `${ranked.length} sharing`;
            const last = String(ranked[0]?.ping?.station || '').replace(/ STATION$/i, '').trim();
            liveEl.textContent = [copy, last].filter(Boolean).join(' · ');
            liveEl.classList.remove('hidden');
        }).catch(() => {});
    }
    if (dayEl) {
        dayEl.textContent = plannerSheetDayLabel(sheet.dayType, sheet.route?.id, sheet.trainId);
        const note = describeTrainSheetDayNote(sheet.dayType, sheet.route?.id, sheet.trainId);
        dayEl.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            const kicker = document.getElementById('schedule-day-kicker');
            const titleEl = document.getElementById('schedule-day-title');
            const bodyEl = document.getElementById('schedule-day-body');
            if (kicker) kicker.textContent = 'This train';
            if (titleEl) titleEl.textContent = note.title || 'Schedule';
            if (bodyEl) bodyEl.textContent = note.body || '';
            const ok = document.getElementById('schedule-day-ok');
            if (ok && ok.getAttribute('data-day-ok') !== '1') {
                ok.setAttribute('data-day-ok', '1');
                ok.addEventListener('click', () => {
                    if (typeof closeSmoothModal === 'function') closeSmoothModal('schedule-day-modal');
                });
            }
            if (typeof openSmoothModal === 'function') openSmoothModal('schedule-day-modal');
        };
    }
    const zone = resolvePlannerRouteZone(sheet.route.id);
    const detailed = zone && FARE_CONFIG.zones_detailed?.[zone];
    if (fareEl) {
        fareEl.dataset.routeId = sheet.route.id;
        if (detailed?.single != null) {
            fareEl.textContent = `Max. Single Fare · R${Number(detailed.single).toFixed(2)}`;
        } else {
            fareEl.textContent = 'Fare';
        }
        bindPlannerTrainSheetFare();
    }
    if (listEl) {
        listEl.innerHTML = sheet.stops.map((stop, i) => {
            const isEnd = i === 0 || i === sheet.stops.length - 1;
            const name = escapeHTML(PlannerRenderer.applyUIIntercepts(stop.station));
            const time = escapeHTML(stop.express ? 'EXPR' : formatTimeDisplay(stop.time));
            const weight = isEnd ? 'font-black text-slate-900 dark:text-white' : 'font-semibold text-slate-700 dark:text-slate-200';
            const role = i === 0 ? 'Origin' : (i === sheet.stops.length - 1 ? 'Terminus' : '');
            return `
                <li class="flex items-center justify-between gap-3 py-2.5 ${i ? 'border-t border-slate-100 dark:border-slate-700/70' : ''}">
                    <div class="min-w-0">
                        <p class="text-sm ${weight} truncate">${name}</p>
                        ${role ? `<p class="text-[10px] font-bold text-blue-500/80 mt-0.5">${role}</p>` : ''}
                    </div>
                    <span class="font-mono text-sm font-bold ${weight} tabular-nums">${time}</span>
                </li>`;
        }).join('');
    }
    if (typeof openSmoothModal === 'function') openSmoothModal('planner-train-sheet-modal');
    if (typeof trackAnalyticsEvent === 'function') {
        trackAnalyticsEvent('view_planner_train_sheet', {
            route_id: sheet.route.id,
            train_id: sheet.trainId,
            day_type: sheet.dayType || dayType || '',
            zone: zone || '',
        });
    }
}

export const PlannerRenderer = {
    isMidnightRollover: () => {
        if (typeof currentPlannerStatus !== 'undefined' && currentPlannerStatus === 'ALL_DEPARTED') return false;

        const isToday = (!selectedPlannerDay || selectedPlannerDay === getCurrentDayType());
        if (!isToday || currentTripOptions.length === 0) return false;
        
        const nowSec = timeToSeconds(getCurrentTime());
        let latestDep = 0;
        currentTripOptions.forEach(t => {
            const sec = timeToSeconds(t.depTime);
            if (sec > latestDep) latestDep = sec;
        });
        
        return nowSec > latestDep;
    },

    format12h: (timeStr) => {
        if (!timeStr) return "--:--";
        const [h, m] = timeStr.split(':');
        let hour = parseInt(h, 10);
        const suffix = hour >= 12 ? 'PM' : 'AM';
        hour = hour % 12 || 12;
        return `${hour}:${m} ${suffix}`;
    },

    formatDuration: (totalMinutes) => {
        if (totalMinutes < 60) return `${totalMinutes} min`;
        const h = Math.floor(totalMinutes / 60);
        const m = totalMinutes % 60;
        return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
    },

    applyUIIntercepts: (stationName) => sheetStationTitle(stationName),

    buildTransferBadge: ({ opacity = '', title, waitStr, connectLabel = 'Connect to', connectValue, variant = 'transfer' }) => {
        let iconBg = 'bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400';
        let titleColor = 'text-blue-600 dark:text-blue-400';
        let waitColor = 'text-gray-900 dark:text-white';
        let leftBorder = 'border-l-blue-500';
        let centerSvg = `<svg class="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`;
        if (variant === 'extended') {
            iconBg = 'bg-orange-100 dark:bg-orange-900/50 text-orange-600 dark:text-orange-400';
            titleColor = 'text-orange-600 dark:text-orange-400';
            waitColor = 'text-orange-600 dark:text-orange-400';
            leftBorder = 'border-l-orange-500';
            centerSvg = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
        } else if (variant === 'instant') {
            iconBg = 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400';
            titleColor = 'text-emerald-600 dark:text-emerald-400';
            waitColor = 'text-emerald-600 dark:text-emerald-400';
            leftBorder = 'border-l-emerald-500';
            centerSvg = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`;
        }
        const rightCol = connectValue ? `
        <div class="flex flex-col items-end text-right min-w-0 flex-1 pl-2">
            <span class="text-[10px] text-gray-500 dark:text-gray-400 font-bold leading-none mb-1">${connectLabel}</span>
            <span class="font-bold text-[10px] text-blue-600 dark:text-blue-400 leading-tight truncate w-full" title="${escapeHTML(String(connectValue || ''))}">${escapeHTML(connectValue)}</span>
        </div>` : '';
        return `
        <div class="border-l-2 border-gray-300 dark:border-gray-600 ml-2 ${opacity}">
            <div class="relative py-2 z-20 w-full">
                <div class="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 border-l-4 ${leftBorder} p-2.5 flex items-center justify-between w-[calc(100%+2px)] -ml-[2px] shadow-md">
                    <div class="flex items-center min-w-0 pr-3">
                        <div class="w-8 h-8 rounded-full ${iconBg} flex items-center justify-center shrink-0 mr-2.5 shadow-sm">${centerSvg}</div>
                        <div class="flex flex-col items-start min-w-0">
                            <span class="flex items-center text-[10px] font-bold ${titleColor} leading-none mb-1 truncate w-full" title="${title}">${title}</span>
                            <span class="font-bold text-[11px] ${waitColor} leading-none truncate">${waitStr} Wait</span>
                        </div>
                    </div>
                    ${rightCol}
                </div>
            </div>
        </div>`;
    },

    renderLegTimeline: (leg, fromStation, toStation, legId, isFinalDest = false, renderedAlerts = new Set(), initialSevered = false) => {
        const formatStation = (s) => PlannerRenderer.applyUIIntercepts(s);
        let trainDest = plannerTrainColumnTerminus(leg.route?.id, leg.train);
        
        // --- THE UNIFIED SUB-LEG RENDERER ---
        const renderSubLeg = (stops, subFrom, subTo, subLegId, subIsFinalDest, subTrain, subTrainDest, subInitialSevered) => {
            const fullValidStops = stops.filter(s => s.time !== "---");
            const disruptions = resolveTripDisruptions(leg.route.id, fullValidStops);
            let isSevered = subInitialSevered;
            let html = '';

            const getInjectionHtml = (idx) => {
                let inj = '';
                disruptions.filter(d => d.triggerStopIndex === idx).forEach(d => {
                    if (renderedAlerts.has(d.id)) return;
                    renderedAlerts.add(d.id);
                    
                    const cleanStr = (s) => s ? s.replace(/</g, "&lt;").replace(/>/g, "&gt;") : "";
                    const safeBtnText = d.buttonText ? cleanStr(d.buttonText) : (d.tier === 'CRITICAL' ? 'Advisory' : 'Read Advisory');
                    
                    let locationText = "Route-Wide Advisory";
                    if (d.stations && d.stations.length >= 2) {
                        locationText = `Between ${cleanStr(d.stations[0].replace(' STATION', ''))} & ${cleanStr(d.stations[1].replace(' STATION', ''))}`;
                    } else if (d.stations && d.stations.length === 1) {
                        locationText = `At ${cleanStr(d.stations[0].replace(' STATION', ''))}`;
                    } else if (d.routeId && typeof ROUTES !== 'undefined' && ROUTES[d.routeId]) {
                        const r = ROUTES[d.routeId];
                        locationText = `Between ${cleanStr(r.destA.replace(' STATION', ''))} & ${cleanStr(r.destB.replace(' STATION', ''))}`;
                    }

                    if (d.tier === 'CRITICAL') {
                        const justSevered = !isSevered;
                        isSevered = true; 
                        
                        window._trackedSeverances = window._trackedSeverances || new Set();
                        if (justSevered && !window._trackedSeverances.has(d.id)) {
                            window._trackedSeverances.add(d.id);
                            if (typeof trackAnalyticsEvent === 'function') {
                                trackAnalyticsEvent('planner_trip_severed', { 
                                    origin: fromStation.replace(/ STATION/gi, ''),
                                    destination: toStation.replace(/ STATION/gi, ''),
                                    disruption_id: d.id, 
                                    route_id: leg.route.id 
                                });
                            }
                        }

                        // Compact terminus marker only — LINE SEVERED details live in the top warning.
                        if (!justSevered) return;
                        const termStationName = cleanStr(fullValidStops[idx].station.replace(' STATION', '')).toUpperCase();
                        inj += trainTerminatesRuleHtml(termStationName, d.id);
                    } else {
                        const linkSvg = `<svg class="w-3 h-3 mr-1 text-gray-400 dark:text-gray-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`;
                        
                        // Existing WARNING mid-timeline advisory only — thinner sibling of shared warning notice.
                        inj += `
                            <div class="relative py-2 z-20 w-full">
                                <button type="button" onclick="if(typeof window.openDisruptionModal === 'function') window.openDisruptionModal('${d.id}')" class="w-full text-left rounded-lg border border-amber-200/90 dark:border-amber-900/50 bg-amber-50/80 dark:bg-amber-950/30 px-2.5 py-2 flex items-center justify-between gap-2 shadow-sm hover:border-amber-300 dark:hover:border-amber-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400">
                                    <div class="flex flex-col items-start min-w-0 pr-1">
                                        <span class="text-amber-800 dark:text-amber-300 font-bold text-[10px] leading-none mb-1 flex items-center gap-1">
                                            ${plannerIcon('alert', 'w-3.5 h-3.5')} Expect Delays
                                        </span>
                                        <div class="text-gray-500 dark:text-gray-400 leading-snug flex items-center min-w-0 w-full">
                                            ${linkSvg} <span class="font-medium text-[9px] truncate">${locationText}</span>
                                        </div>
                                    </div>
                                    <span class="bg-gray-800 dark:bg-gray-700 text-gray-100 dark:text-white px-2.5 py-1.5 rounded-md text-[10px] font-bold shrink-0 truncate max-w-[110px]">${safeBtnText}</span>
                                </button>
                            </div>
                        `;
                    }
                });
                return inj;
            };

            const isFirstOrigin = subLegId.includes('direct') || subLegId.includes('leg1') || subLegId.includes('l1-');
            const depDotClass = isSevered ? "bg-gray-400 opacity-70 w-3 h-3 -left-[7px] top-1.5" : 
                                (isFirstOrigin ? "bg-green-500 ring-4 ring-green-100 dark:ring-green-900 w-4 h-4 -left-[9px] top-0" : "bg-blue-500 w-3 h-3 -left-[7px] top-1.5");
            const depTextClass = isSevered ? "text-gray-400 dark:text-gray-600 opacity-70" : "text-gray-900 dark:text-white";
            const depTrainClass = isSevered ? "text-gray-400 opacity-70" : "text-blue-500";
            
            html += `
                <div class="relative pl-6 pb-2 border-l-2 border-gray-300 dark:border-gray-600 ml-2">
                    <div class="absolute rounded-full ${depDotClass}"></div>
                    <div class="flex flex-col">
                        <div class="flex justify-between items-center mb-1">
                            <span class="font-bold ${depTextClass} text-sm">Depart ${displayStationName(subFrom)}</span>
                            <span class="font-mono font-bold ${depTextClass} text-sm">${formatTimeDisplay(stops[0].time)}</span>
                        </div>
                        <div class="text-xs ${depTrainClass} font-medium mb-2">
                            ${plannerTrainNameButton(leg.route?.id, subTrainDest, subTrain, depTrainClass)}
                        </div>
                    </div>
                </div>
            `;
                    
            const injAtOrigin = getInjectionHtml(0);
            html += injAtOrigin ? `<div class="border-l-2 border-gray-300 dark:border-gray-600 ml-2">${injAtOrigin}</div>` : '';

            const intermediateStops = fullValidStops.slice(1, -1);
            if (intermediateStops.length > 0) {
                let innerHtml = '';
                for (let idx = 0; idx < intermediateStops.length; idx++) {
                    const stop = intermediateStops[idx];
                    const globalIdx = idx + 1; 
                    
                    // GUARDIAN FIX: Dynamic CSS variables for greyed-out state flow
                    let textClass = isSevered ? "text-gray-400 dark:text-gray-500 opacity-50 grayscale" : "text-gray-700 dark:text-gray-300 font-medium";
                    let dotClass = isSevered ? "bg-gray-300 dark:bg-gray-700 opacity-50 grayscale" : "bg-blue-500 border-2 border-white dark:border-gray-800";
                    
                    innerHtml += `
                        <div class="flex justify-between text-xs py-1.5 relative pl-5">
                            <div class="absolute -left-[5px] top-2 w-3 h-3 rounded-full ${dotClass}"></div>
                            <span class="${textClass}">${displayStationName(stop.station)}</span>
                            <span class="font-mono ${textClass}">${formatTimeDisplay(stop.time)}</span>
                        </div>
                    `;
                    
                    const injHtml = getInjectionHtml(globalIdx);
                    if (injHtml) innerHtml += injHtml;
                    
                    // GUARDIAN FIX: Removed timeline truncation (break;) to allow visual fracture flow
                }
                
                const hasCritical = disruptions.some(d => d.tier === 'CRITICAL');
                const isExpanded = plannerExpandedState.has(subLegId) || hasCritical;
                
                // Keep the border intact, let individual stops handle their own greyness
                html += `
                    <div class="border-l-2 border-gray-300 dark:border-gray-600 ml-2">
                        <button id="btn-${subLegId}" onclick="if(typeof window.togglePlannerStops === 'function') window.togglePlannerStops('${subLegId}')" class="nt-chip px-3 py-1 transition-colors mb-2 mt-1.5 w-fit ml-5 focus:outline-none">
                            ${isExpanded ? 'Hide stops' : 'Show all stops'}
                        </button>
                        <div id="${subLegId}" class="${isExpanded ? "" : "hidden"} space-y-1 pb-2">${innerHtml}</div>
                    </div>
                `;
            } else {
                html += `<div class="border-l-2 border-gray-300 dark:border-gray-600 ml-2 h-4"></div>`;
            }

            // GUARDIAN FIX: Removed `if (!isSevered)` wrapper so the final destination always renders
            const arrGlobalIdx = fullValidStops.length - 1;
            const isEndDot = subIsFinalDest && !isSevered;
            const arrDotClass = isSevered ? "bg-gray-300 dark:bg-gray-700 w-3 h-3 -left-[7px] top-1.5 opacity-50 grayscale" : 
                                (isEndDot ? "bg-red-500 ring-4 ring-red-100 dark:ring-red-900 w-4 h-4 -left-[9px] top-0" : "bg-blue-500 w-3 h-3 -left-[7px] top-1.5");
            const arrTextClass = isSevered ? "text-gray-400 dark:text-gray-500 opacity-50 grayscale font-bold" : "text-gray-900 dark:text-white font-bold";
            const arrBorderClass = subIsFinalDest ? "border-l-2 border-transparent" : "border-l-2 border-gray-300 dark:border-gray-600";
            
            let arrLabel = subIsFinalDest ? displayStationName(subTo) : 'Arrive ' + displayStationName(subTo);
            if (isSevered) {
                arrLabel = `${displayStationName(subTo)}`;
            }

            html += `
                <div class="relative pl-6 ${arrBorderClass} ml-2 pb-2">
                    <div class="absolute rounded-full ${arrDotClass}"></div>
                    <div class="flex justify-between items-center mb-1">
                        <span class="${arrTextClass} text-sm">${arrLabel}</span>
                        <span class="font-mono ${arrTextClass} text-sm">${formatTimeDisplay(fullValidStops[arrGlobalIdx].time)}</span>
                    </div>
                </div>
            `;
            
            const finalInj = getInjectionHtml(arrGlobalIdx);
            if (finalInj) html += `<div class="${subIsFinalDest ? 'border-l-2 border-transparent' : 'border-l-2 border-gray-300 dark:border-gray-600'} ml-2">${finalInj}</div>`;

            // Partial journeys alight at the disruption boundary — isTripSevered treats that
            // as "safe", so the mid-timeline CRITICAL injection never fires. Force the
            // TRAIN TERMINATES block so users still see the hard stop at the partial dest.
            const forcePartialTerminus = subIsFinalDest
                && !isSevered
                && !currentPlannerErrorPayload?.boardingBlocked
                && (
                    currentPlannerStatus === 'PARTIAL_JOURNEY'
                    || !!(typeof window !== 'undefined' && window._plannerForcePartialTerminus)
                );
            if (forcePartialTerminus) {
                const termStationName = String(
                    (currentPlannerErrorPayload && currentPlannerErrorPayload.partialDest) || subTo || ''
                ).replace(/ STATION/gi, '').replace(/</g, '&lt;').replace(/>/g, '&gt;').toUpperCase();
                html += trainTerminatesRuleHtml(
                    termStationName,
                    currentPlannerErrorPayload && currentPlannerErrorPayload.disruptionId
                );
            }

            return { html, isSevered };
        };

        if (leg.isRelayComposite && leg.internalTransfer) {
            const it = leg.internalTransfer;
            const sName = formatStation(it.station.replace(' STATION', ''));
            const waitStr = PlannerRenderer.formatDuration(Math.floor(it.wait / 60));
            
            const transferIndex = leg.stops.findIndex(s => normalizeStationName(s.station) === normalizeStationName(it.station));
            const stopsBefore = transferIndex !== -1 ? leg.stops.slice(0, transferIndex + 1) : [];
            const stopsAfter = transferIndex !== -1 ? leg.stops.slice(transferIndex + 1) : leg.stops;

            let train1Dest = plannerTrainColumnTerminus(leg.route?.id, it.train1);
            let train2Dest = plannerTrainColumnTerminus(leg.route?.id, it.train2) || trainDest;

            const leg1 = renderSubLeg(stopsBefore, fromStation, sName, `${legId}-A`, false, it.train1, train1Dest, initialSevered);
            let combinedHtml = leg1.html;

            const transferOpacity = leg1.isSevered ? "opacity-50 grayscale" : "";
            const waitMins = Math.floor(it.wait / 60);
            const isExtended = waitMins >= 240;
            const isInstant = waitMins === 0;

            let bridgeTitle = 'INTERNAL TRANSFER';
            const transferVariant = isExtended ? 'extended' : (isInstant ? 'instant' : 'transfer');
            if (isExtended) bridgeTitle = 'EXTENDED LAYOVER';
            else if (isInstant) bridgeTitle = 'INSTANT TRANSFER';

            combinedHtml += PlannerRenderer.buildTransferBadge({
                opacity: transferOpacity,
                title: `${bridgeTitle} @ ${sName}`,
                waitStr,
                connectLabel: 'Switch to',
                connectValue: plannerTrainHeadboardLabel(leg.route?.id, it.train2),
                variant: transferVariant
            });

            const leg2 = renderSubLeg(stopsAfter, sName, toStation, `${legId}-B`, isFinalDest, it.train2, train2Dest, leg1.isSevered);
            combinedHtml += leg2.html;
            
            return { html: combinedHtml, isSevered: leg2.isSevered };
        } else {
            return renderSubLeg(leg.stops, fromStation, toStation, legId, isFinalDest, leg.train, trainDest, initialSevered);
        }
    },

    /** Line Severed / Expect Delays / Long Layover — attached when multiple. */
    buildTripAdvisoryStack: (step, leadingNotices = []) => {
        let activeDisr = null;

        if (typeof window !== 'undefined' && typeof window.getTripDisruptions === 'function') {
            const checkStops = (stops, routeId) => {
                const day = selectedPlannerDay || getCurrentDayType();
                const disr = window.getTripDisruptions(routeId, stops, day);
                if (disr.some(d => d.tier === 'CRITICAL')) activeDisr = disr.find(d => d.tier === 'CRITICAL');
                else if (disr.some(d => d.tier === 'WARNING') && !activeDisr) activeDisr = disr.find(d => d.tier === 'WARNING');
            };

            if (step.type === 'DIRECT') checkStops(step.stops, step.route.id);
            else if (step.type === 'TRANSFER') { checkStops(step.leg1.stops, step.leg1.route.id); checkStops(step.leg2.stops, step.leg2.route.id); }
            else if (step.type === 'DOUBLE_TRANSFER') { checkStops(step.leg1.stops, step.leg1.route.id); checkStops(step.leg2.stops, step.leg2.route.id); checkStops(step.leg3.stops, step.leg3.route.id); }
            else if (step.type === 'MULTI_TRANSFER' && step.legs) { step.legs.forEach(l => checkStops(l.stops, l.route.id)); }
        }

        if (typeof currentPlannerStatus !== 'undefined' && currentPlannerStatus === 'PARTIAL_JOURNEY' && currentPlannerErrorPayload) {
            const partialTerminus = currentPlannerErrorPayload.partialDest;
            if (partialTerminus) {
                try {
                    const normTerminus = normalizeStationName(partialTerminus);
                    const globalList = Object.values($globalDisruptions.get() || {}).flat();
                    const criticalSeverance = globalList.find(d =>
                        d.tier === 'CRITICAL'
                        && d.stations
                        && d.stations.map(s => normalizeStationName(s)).includes(normTerminus)
                    );
                    if (criticalSeverance) activeDisr = criticalSeverance;
                } catch { /* ignore */ }
            }
        }

        let lineSeveredNotice = '';
        if (currentPlannerStatus === 'PARTIAL_JOURNEY' && currentPlannerErrorPayload) {
            lineSeveredNotice = buildLineSeveredNoticeHtml(currentPlannerErrorPayload, step.to);
        }

        let alertBanner = '';
        if (activeDisr) {
            const disrId = activeDisr.id || '';
            const onclickAttr = disrId
                ? `type="button" onclick="if(typeof window.openDisruptionModal === 'function') window.openDisruptionModal('${String(disrId).replace(/'/g, "\\'")}')"`
                : null;
            const alreadyCovered = currentPlannerStatus === 'PARTIAL_JOURNEY'
                && currentPlannerErrorPayload
                && String(currentPlannerErrorPayload.disruptionId || '') === String(disrId);
            if (activeDisr.tier === 'CRITICAL') {
                if (!alreadyCovered) {
                    alertBanner = buildPlannerNotice({
                        tone: 'critical',
                        title: 'Line severed',
                        bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Critical service disruption on this corridor.</p>`,
                        icon: 'alert',
                        interactive: onclickAttr ? { onclickAttr, detailsLabel: 'Details' } : null,
                    });
                }
            } else {
                alertBanner = buildPlannerNotice({
                    tone: 'warning',
                    title: 'Expect delays',
                    bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Minor service delays on this corridor.</p>`,
                    icon: 'alert',
                    interactive: onclickAttr ? { onclickAttr, detailsLabel: 'Details' } : null,
                });
            }
        }

        let layoverBanner = '';
        let maxWaitMins = 0;
        let hubName = '';
        const checkLayover = (arr, dep, hub) => {
            let wait = Math.floor((timeToSeconds(dep) - timeToSeconds(arr)) / 60);
            if (wait < 0) wait += 14400;
            if (wait > maxWaitMins) { maxWaitMins = wait; hubName = hub; }
        };
        if (step.type === 'TRANSFER') checkLayover(step.leg1.arrTime, step.leg2.depTime, step.transferStation);
        if (step.type === 'DOUBLE_TRANSFER') { checkLayover(step.leg1.arrTime, step.leg2.depTime, step.hub1); checkLayover(step.leg2.arrTime, step.leg3.depTime, step.hub2); }
        if (step.type === 'MULTI_TRANSFER' && step.legs) {
            for (let i = 0; i < step.legs.length - 1; i++) checkLayover(step.legs[i].arrTime, step.legs[i + 1].depTime, step.legs[i].to);
        }
        if (maxWaitMins >= 240) {
            const waitStr = PlannerRenderer.formatDuration(maxWaitMins);
            const hubLabel = escapeHTML(PlannerRenderer.applyUIIntercepts(hubName));
            layoverBanner = buildPlannerNotice({
                tone: 'layover',
                title: 'Long layover',
                bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">This trip includes a <span class="text-orange-700 dark:text-orange-300">${escapeHTML(waitStr)}</span> wait at <span class="font-bold text-gray-800 dark:text-gray-200">${hubLabel}</span>.</p>`,
                icon: 'alert',
            });
        }

        return stackPlannerNotices(...leadingNotices, lineSeveredNotice, alertBanner, layoverBanner);
    },

    buildCard: (step, isNextDay, allOptions, selectedIndex, leadingNotices = []) => {
        const selector = PlannerRenderer.renderOptionsSelector(allOptions, selectedIndex, isNextDay);
        return `
            <div class="bg-transparent overflow-visible flex flex-col">
                ${PlannerRenderer.buildTripAdvisoryStack(step, leadingNotices)}
                <div class="nt-card nt-planner-trip overflow-visible flex flex-col">
                    <div class="nt-card-section px-4 pt-4 pb-4">
                        ${PlannerRenderer.renderHeader(step, isNextDay)}
                    </div>
                    ${selector ? `<div class="nt-card-section px-4 pt-3 pb-3">${selector}</div>` : ''}
                    <div class="nt-card-section px-4 py-3 flex-grow overflow-visible">
                        <p class="nt-eyebrow mb-3">Journey timeline</p>
                        ${PlannerRenderer.renderTimeline(step)}
                    </div>
                    <div class="nt-card-section px-4 py-3">
                        <button type="button" onclick="if(typeof window.extractTripCoordinates === 'function') window.extractTripCoordinates(${selectedIndex})" class="nt-planner-map-btn nt-btn-tonal w-full active:scale-[0.99] focus:outline-none">
                            <svg class="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"></polygon><line x1="9" y1="3" x2="9" y2="18"></line><line x1="15" y1="6" x2="15" y2="21"></line></svg>
                            View trip on map
                        </button>
                    </div>
                </div>
            </div>
        `;
    },

    renderHeader: (step, isNextDay) => {
        let transferCount = 0;
        if (step.type === 'MULTI_TRANSFER') {
            transferCount = step.legs ? step.legs.length - 1 : (step.transferCount || 3);
            if (step.legs) {
                step.legs.forEach(leg => { if (leg.isRelayComposite) transferCount += 1; });
            }
        } else {
            transferCount = step.type === 'DOUBLE_TRANSFER' ? 2 : (step.type === 'TRANSFER' ? 1 : 0);
            if (step.leg1 && step.leg1.isRelayComposite) transferCount += 1;
            if (step.leg2 && step.leg2.isRelayComposite) transferCount += 1;
            if (step.leg3 && step.leg3.isRelayComposite) transferCount += 1;
        }

        const colorClass = transferCount > 0 ? 'text-yellow-600 dark:text-yellow-400' : (isNextDay ? 'text-orange-600 dark:text-orange-400' : 'text-blue-600 dark:text-blue-400');
        
        const headerLabel = plannerTripKindLabel(transferCount, isNextDay);

        const { countdown, duration, isDeparted } = PlannerRenderer.calculateTimes(step, isNextDay);

        let stateBadge = "";
        
        if (isNextDay) {
             const dayShown = step.dayLabel ? compactPlannerDayLabel(step.dayLabel, step) : 'Tomorrow';
             const dynamicDayText = `Departure: ${escapeHTML(String(dayShown))}`;
             stateBadge = `<div class="flex flex-col items-start min-w-0">
                            <p class="nt-eyebrow">Departure</p>
                            <p class="mt-0.5 flex items-center text-sm font-bold text-orange-600 dark:text-orange-400">
                            <svg class="w-4 h-4 mr-1 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                            ${escapeHTML(String(dayShown))}
                            </p>
                          </div>`;
        } else if (isDeparted) {
            stateBadge = `
                <div class="flex flex-col items-start min-w-0">
                    <p class="nt-eyebrow">Departed</p>
                    <button type="button" onclick="if(typeof window.showNextPlannerTrain === 'function') window.showNextPlannerTrain();" class="planner-departed-next nt-btn-tonal nt-btn-sm mt-1 whitespace-nowrap focus:outline-none">
                        Show Next Train <svg class="w-3 h-3 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 5l7 7-7 7M5 5l7 7-7 7"></path></svg>
                    </button>
                </div>
            `;
        } else {
             stateBadge = `<div class="flex flex-col items-start min-w-0">
                            <p class="nt-eyebrow">Departs</p>
                            <p class="text-sm font-bold text-gray-900 dark:text-white mt-0.5">${countdown}</p>
                          </div>`;
        }

        return `
            <div class="bg-transparent">
                <div class="flex items-center justify-start mb-3">
                    <span class="text-xs font-bold ${colorClass}">${headerLabel}</span>
                </div>
                <div class="flex justify-between items-center">
                    <div class="text-left flex-1 w-0 pr-2">
                        <p class="nt-eyebrow">Depart</p>
                        <p class="text-base sm:text-lg font-bold text-gray-900 dark:text-white leading-tight mt-0.5 break-words" title="${displayStationName(step.from)}">${displayStationName(step.from)}</p>
                        <p class="nt-type-display mt-1">${plannerClock24(step.depTime)}</p>
                    </div>
                    
                    <button onclick="if(typeof window.swapPlannerResults === 'function') window.swapPlannerResults()" class="nt-icon-btn shrink-0 focus:outline-none" title="Reverse trip" aria-label="Reverse trip">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>
                    </button>

                    <div class="text-right flex-1 w-0 pl-2">
                        <p class="nt-eyebrow">Arrive</p>
                        <p class="text-base sm:text-lg font-bold text-gray-900 dark:text-white leading-tight mt-0.5 break-words" title="${displayStationName(step.to)}">${displayStationName(step.to)}</p>
                        <p class="nt-type-display mt-1">${plannerClock24(step.arrTime)}</p>
                    </div>
                </div>
                <div class="flex justify-between items-start mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                     <div class="flex flex-col items-start min-w-0 pr-2">
                        ${stateBadge}
                     </div>
                     <div class="flex flex-col items-end text-right shrink-0 pl-2">
                        <p class="nt-eyebrow">Total time</p>
                        <p class="text-sm font-bold text-gray-900 dark:text-white mt-0.5 whitespace-nowrap">${duration}</p>
                     </div>
                </div>
                ${canShowTripPrice(step) ? `<button type="button" data-nt-trip-fare="1" class="planner-trip-fare focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                        <span class="inline-flex items-center gap-1.5 text-sm font-semibold">${plannerMoneySvg('w-4 h-4')}Trip fare</span>
                        <span class="inline-flex items-center gap-1 text-base font-black tabular-nums leading-none"><span data-nt-trip-fare-price>R-</span></span>
                     </button>` : ''}
            </div>
        `;
    },

    renderOptionsSelector: (allOptions, selectedIndex, isNextDay) => {
        if (!allOptions || allOptions.length === 0) return '';
        const nowSec = timeToSeconds(getCurrentTime());
        const isToday = (!selectedPlannerDay || selectedPlannerDay === getCurrentDayType());
        const midnightRollover = PlannerRenderer.isMidnightRollover();

        let selectedText = "";

        const optionsHtml = allOptions.map((opt, idx) => {
            const depSec = timeToSeconds(opt.depTime);
            // GUARDIAN PHASE 14: If it's a future day, it's never "past" compared to today's clock
            let isPast = isToday && !midnightRollover && !opt.dayLabel && (depSec < nowSec);
            let label = "";
            
            // GUARDIAN V7: Accurately count composite relays and Dijkstra legs
            let transferCount = 0;
            if (opt.type === 'MULTI_TRANSFER') {
                transferCount = opt.legs ? opt.legs.length - 1 : (opt.transferCount || 3);
                if (opt.legs) {
                    opt.legs.forEach(leg => { if (leg.isRelayComposite) transferCount += 1; });
                }
            } else {
                transferCount = opt.type === 'DOUBLE_TRANSFER' ? 2 : (opt.type === 'TRANSFER' ? 1 : 0);
                if (opt.leg1 && opt.leg1.isRelayComposite) transferCount += 1;
                if (opt.leg2 && opt.leg2.isRelayComposite) transferCount += 1;
                if (opt.leg3 && opt.leg3.isRelayComposite) transferCount += 1;
            }

            const changeLabel = plannerChangeLabel(transferCount);
            if (opt.dayLabel) label = ` · ${escapeHTML(compactPlannerDayLabel(opt.dayLabel, opt))}`;
            else if (midnightRollover) label = ' · Tomorrow';
            const clockLine = `${plannerClock24(opt.depTime)} → ${plannerClock24(opt.arrTime)}`;
            const detailLine = `${escapeHTML(plannerTripDurationLabel(opt))} · ${escapeHTML(changeLabel)}${label}`;
            const isSelected = (idx === selectedIndex);
            if (isSelected) {
                selectedText = `<span class="block truncate">${clockLine}</span><span class="block truncate text-right text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-0.5">${detailLine}</span>`;
            }
            const rowTone = isSelected
                ? 'bg-blue-600 text-white hover:bg-blue-700 border-transparent'
                : (isPast
                    ? 'text-gray-400 dark:text-gray-500 opacity-70 hover:bg-gray-50 dark:hover:bg-gray-800'
                    : 'text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-gray-700');
            const detailTone = isSelected ? 'text-blue-100' : (isPast ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-400');

            return `
                <li onclick="if(typeof window._selectCustomTrip === 'function') window._selectCustomTrip(${idx})" class="px-3.5 py-2.5 border-b border-gray-100 dark:border-gray-700 cursor-pointer text-sm font-medium transition-colors ${rowTone}">
                    <span class="block font-bold tabular-nums">${clockLine}</span>
                    <span class="block text-right text-[11px] font-semibold mt-0.5 ${detailTone}">${detailLine}</span>
                </li>
            `;
        }).join('');

        return `
            <div class="relative" id="custom-time-dropdown-container">
                <style>
                    @keyframes gentleRingPulse {
                        0%, 100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0); }
                        50% { box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.25); }
                    }
                    .planner-gentle-pulse {
                        animation: gentleRingPulse 1.5s ease-in-out 4; /* Stops gracefully after 6 seconds */
                    }
                </style>
                <label class="nt-eyebrow mb-1.5 block">Departure time</label>
                <div onclick="this.classList.remove('planner-gentle-pulse'); if(typeof window._toggleCustomTimeDropdown === 'function') window._toggleCustomTimeDropdown(event)" class="w-full bg-gray-50 dark:bg-gray-900/50 border border-transparent text-gray-900 dark:text-white text-sm rounded-xl p-3 focus:outline-none font-bold cursor-pointer flex justify-between items-center transition-colors hover:border-blue-400 group planner-gentle-pulse">
                    <span id="custom-time-display" class="block min-w-0 flex-1 pr-2 leading-tight">${selectedText}</span>
                    <svg class="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0 transform transition-transform" id="custom-time-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </div>
                <ul id="custom-time-list" class="absolute z-[200] w-full left-0 rounded-xl shadow-2xl max-h-64 overflow-y-auto hidden mt-1 custom-scrollbar flex flex-col text-left">
                    ${optionsHtml}
                </ul>
            </div>
        `;
    },

    renderInstruction: (step) => `
        <div class="py-2 mb-2 border-b border-gray-100 dark:border-gray-800">
            <div class="flex items-start bg-blue-50/50 dark:bg-blue-900/10 p-3 rounded-lg border border-blue-100 dark:border-blue-800/50">
                <svg class="w-4 h-4 mr-2 mt-0.5 text-blue-500 dark:text-blue-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
                <p class="text-xs text-gray-700 dark:text-gray-300 leading-snug">
                    <b>Instruction:</b><br> 
                    Take train <b>${step.train}</b> on the <b>${step.route.name}</b> line.
                </p>
            </div>
        </div>
    `,

    renderTimeline: (step) => {
        const renderedAlerts = new Set();
        
        if (step.type === 'TRANSFER') return PlannerRenderer.renderTransferTimeline(step, renderedAlerts);
        if (step.type === 'DOUBLE_TRANSFER') return PlannerRenderer.renderDoubleTransferTimeline(step, renderedAlerts);
        if (step.type === 'MULTI_TRANSFER') return PlannerRenderer.renderMultiTransferTimeline(step, renderedAlerts);
        
        return `
            <div class="mt-4 ml-0 space-y-0">
                ${PlannerRenderer.renderLegTimeline(step, step.from, step.to, `stops-direct-${step.train}`, true, renderedAlerts, false).html}
            </div>
        `;
    },

    renderMultiTransferTimeline: (step, renderedAlerts) => {
        if (!step.legs || step.legs.length === 0) return '';
        let html = '<div class="mt-4 ml-0 space-y-0">';

        let currentSevered = false;

        for (let i = 0; i < step.legs.length; i++) {
            const leg = step.legs[i];
            const isFinalDest = (i === step.legs.length - 1);
            const legId = `l${i+1}-${step.train}`;
            
            const legResult = PlannerRenderer.renderLegTimeline(leg, leg.from, leg.to, legId, isFinalDest, renderedAlerts, currentSevered);
            html += legResult.html;
            currentSevered = legResult.isSevered;

            if (!isFinalDest) {
                const nextLeg = step.legs[i+1];
                const arr = timeToSeconds(leg.arrTime);
                const dep = timeToSeconds(nextLeg.depTime);
                const waitMins = Math.floor((dep - arr) / 60);
                const waitStr = PlannerRenderer.formatDuration(waitMins);
                const hubName = PlannerRenderer.applyUIIntercepts(leg.to);
                const trainDest = plannerTrainColumnTerminus(nextLeg.route?.id, nextLeg.train);

                const isExtended = waitMins >= 240; 
                if (isExtended && !renderedAlerts.has('excessive_layover')) {
                    renderedAlerts.add('excessive_layover');
                    if (typeof trackAnalyticsEvent === 'function') {
                        trackAnalyticsEvent('planner_excessive_layover', {
                            origin: step.from.replace(/ STATION/gi, ''),
                            destination: step.to.replace(/ STATION/gi, ''),
                            hub: hubName,
                            wait_mins: waitMins
                        });
                    }
                }

                const transferOpacity = currentSevered ? "opacity-50 grayscale" : "";
                const isInstant = waitMins === 0;
                let bridgeTitle = `TRANSFER ${i+1}`;
                if (isExtended) bridgeTitle = 'EXTENDED LAYOVER';
                else if (isInstant) bridgeTitle = `INSTANT TRANSFER ${i+1}`;

                html += PlannerRenderer.buildTransferBadge({
                    opacity: transferOpacity,
                    title: bridgeTitle,
                    waitStr,
                    connectLabel: 'Connect to',
                    connectValue: plannerTrainHeadboardLabel(nextLeg.route?.id, nextLeg.train),
                    variant: isExtended ? 'extended' : (isInstant ? 'instant' : 'transfer')
                });
            }
        }

        html += '</div>';
        return html;
    },

    renderTransferTimeline: (step, renderedAlerts) => {
        const hubArr = timeToSeconds(step.leg1.arrTime);
        const hubDep = timeToSeconds(step.leg2.depTime);
        const waitMins = Math.floor((hubDep - hubArr) / 60);
        const waitStr = PlannerRenderer.formatDuration(waitMins);
        
        let train2Dest = plannerTrainColumnTerminus(step.leg2.route?.id, step.leg2.train);

        const leg1Result = PlannerRenderer.renderLegTimeline(step.leg1, step.from, step.transferStation, `stops-leg1-${step.train}`, false, renderedAlerts, false);
        const transferOpacity = leg1Result.isSevered ? "opacity-50 grayscale" : "";

        const isExtended = waitMins >= 240; 
        if (isExtended && !renderedAlerts.has('excessive_layover')) {
            renderedAlerts.add('excessive_layover');
            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('planner_excessive_layover', {
                    origin: step.from.replace(/ STATION/gi, ''),
                    destination: step.to.replace(/ STATION/gi, ''),
                    hub: PlannerRenderer.applyUIIntercepts(step.transferStation),
                    wait_mins: waitMins
                });
            }
        }

        const isInstant = waitMins === 0;
        let bridgeTitle = 'TRANSFER REQUIRED';
        if (isExtended) bridgeTitle = 'EXTENDED LAYOVER';
        else if (isInstant) bridgeTitle = 'INSTANT TRANSFER';

        const standardTransferBlock = PlannerRenderer.buildTransferBadge({
            opacity: transferOpacity,
            title: bridgeTitle,
            waitStr,
            connectLabel: 'Connect to',
            connectValue: plannerTrainHeadboardLabel(step.leg2.route?.id, step.leg2.train),
            variant: isExtended ? 'extended' : (isInstant ? 'instant' : 'transfer')
        });

        const leg2Result = PlannerRenderer.renderLegTimeline(step.leg2, step.transferStation, step.to, `stops-leg2-${step.train}`, true, renderedAlerts, leg1Result.isSevered);

        return `
            <div class="mt-4 ml-0 space-y-0">
                ${leg1Result.html}
                ${standardTransferBlock}
                ${leg2Result.html}
            </div>
        `;
    },

    renderDoubleTransferTimeline: (step, renderedAlerts) => {
        const arr1 = timeToSeconds(step.leg1.arrTime);
        const dep2 = timeToSeconds(step.leg2.depTime);
        const wait1Mins = Math.floor((dep2 - arr1) / 60);
        const wait1Str = PlannerRenderer.formatDuration(wait1Mins);

        const arr2 = timeToSeconds(step.leg2.arrTime);
        const dep3 = timeToSeconds(step.leg3.depTime);
        const wait2Mins = Math.floor((dep3 - arr2) / 60);
        const wait2Str = PlannerRenderer.formatDuration(wait2Mins);

        const formatStation = (s) => PlannerRenderer.applyUIIntercepts(s);
        const hub1Name = formatStation(step.hub1);
        
        let train2Dest = plannerTrainColumnTerminus(step.leg2.route?.id, step.leg2.train);
        let train3Dest = plannerTrainColumnTerminus(step.leg3.route?.id, step.leg3.train);

        const leg1Result = PlannerRenderer.renderLegTimeline(step.leg1, step.from, step.hub1, `l1-${step.train}`, false, renderedAlerts, false);
        const transferOpacity1 = leg1Result.isSevered ? "opacity-50 grayscale" : "";

        const isExtended1 = wait1Mins >= 240; 
        if (isExtended1 && !renderedAlerts.has('excessive_layover')) {
            renderedAlerts.add('excessive_layover');
            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('planner_excessive_layover', {
                    origin: step.from.replace(/ STATION/gi, ''),
                    destination: step.to.replace(/ STATION/gi, ''),
                    hub: hub1Name,
                    wait_mins: wait1Mins
                });
            }
        }

        const isInstant1 = wait1Mins === 0;
        let bridgeTitle1 = 'TRANSFER 1';
        if (isExtended1) bridgeTitle1 = 'EXTENDED LAYOVER';
        else if (isInstant1) bridgeTitle1 = 'INSTANT TRANSFER 1';

        // FIX: transfer1 connects to train2 (not train3)
        const transferBlock1 = PlannerRenderer.buildTransferBadge({
            opacity: transferOpacity1,
            title: bridgeTitle1,
            waitStr: wait1Str,
            connectLabel: 'Connect to',
            connectValue: plannerTrainHeadboardLabel(step.leg2.route?.id, step.leg2.train),
            variant: isExtended1 ? 'extended' : (isInstant1 ? 'instant' : 'transfer')
        });

        const leg2Result = PlannerRenderer.renderLegTimeline(step.leg2, step.hub1, step.hub2, `l2-${step.train}`, false, renderedAlerts, leg1Result.isSevered);
        const transferOpacity2 = leg2Result.isSevered ? "opacity-50 grayscale" : "";

        const isExtended2 = wait2Mins >= 240; 
        if (isExtended2 && !renderedAlerts.has('excessive_layover')) {
            renderedAlerts.add('excessive_layover');
            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('planner_excessive_layover', {
                    origin: step.from.replace(/ STATION/gi, ''),
                    destination: step.to.replace(/ STATION/gi, ''),
                    hub: formatStation(step.hub2),
                    wait_mins: wait2Mins
                });
            }
        }

        const isInstant2 = wait2Mins === 0;
        let bridgeTitle2 = 'TRANSFER 2';
        if (isExtended2) bridgeTitle2 = 'EXTENDED LAYOVER';
        else if (isInstant2) bridgeTitle2 = 'INSTANT TRANSFER 2';

        const transferBlock2 = PlannerRenderer.buildTransferBadge({
            opacity: transferOpacity2,
            title: bridgeTitle2,
            waitStr: wait2Str,
            connectLabel: 'Connect to',
            connectValue: plannerTrainHeadboardLabel(step.leg3.route?.id, step.leg3.train),
            variant: isExtended2 ? 'extended' : (isInstant2 ? 'instant' : 'transfer')
        });

        const leg3Result = PlannerRenderer.renderLegTimeline(step.leg3, step.hub2, step.to, `l3-${step.train}`, true, renderedAlerts, leg2Result.isSevered);

        return `
            <div class="mt-4 ml-0 space-y-0">
                ${leg1Result.html}
                ${transferBlock1}
                ${leg2Result.html}
                ${transferBlock2}
                ${leg3Result.html}
            </div>
        `;
    },

    calculateTimes: (step, isNextDay) => {
        const nowSec = timeToSeconds(getCurrentTime());
        const depSec = timeToSeconds(step.depTime);
        const arrSec = timeToSeconds(step.arrTime);
        const isToday = (!selectedPlannerDay || selectedPlannerDay === getCurrentDayType());
        let countdown = "Scheduled";
        let isDeparted = false;
        
        const midnightRollover = PlannerRenderer.isMidnightRollover();
        
        let effectiveDepSec = depSec;
        let isTomorrowOverride = false;
        
        if (midnightRollover || step.dayLabel) { 
            const offsetMultiplier = step.dayOffset ? step.dayOffset : 1;
            effectiveDepSec += (86400 * offsetMultiplier); 
            isTomorrowOverride = true; 
        }

        if (isToday && !isTomorrowOverride) {
            if (effectiveDepSec > nowSec) {
                const diff = effectiveDepSec - nowSec;
                const h = Math.floor(diff / 3600);
                const m = Math.floor((diff % 3600) / 60);
                // Use &lt; so innerHTML never treats "< 1" as a broken tag (garbled/CJK glyphs)
                countdown = h > 0 ? PlannerRenderer.formatDuration(Math.floor(diff / 60)) : (m === 0 ? '&lt; 1 min' : `${m} min`);
            } else { countdown = ''; isDeparted = true; }
        }
        
        const durSec = arrSec - depSec;
        const durMins = Math.floor(durSec / 60);
        return { countdown, duration: PlannerRenderer.formatDuration(durMins), isDeparted };
    }
};

/** Keep Travel Day options in sync with region (WC gets standalone Public Holiday). */
function syncPlannerDayDropdownForRegion() {
    const list = document.getElementById('main-day-list');
    if (!list) return;
    const region = $userRegion.get() || 'GP';
    const satLabel = 'Saturday';
    const satLi = list.querySelector('li[data-day="saturday"]');
    if (satLi) {
        satLi.textContent = satLabel;
        satLi.setAttribute('onclick', `if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'saturday', '${satLabel}')`);
    }
    let pubLi = list.querySelector('li[data-day="public_holiday"]');
    if (region === 'WC') {
        if (!pubLi) {
            pubLi = document.createElement('li');
            pubLi.setAttribute('data-day', 'public_holiday');
            pubLi.className = 'p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700';
            pubLi.textContent = 'Public Holiday';
            pubLi.setAttribute('onclick', "if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'public_holiday', 'Public Holiday')");
            const sundayLi = list.querySelector('li[data-day="sunday"]');
            if (sundayLi) list.insertBefore(pubLi, sundayLi);
            else list.appendChild(pubLi);
        }
    } else if (pubLi) {
        pubLi.remove();
        if (selectedPlannerDay === 'public_holiday') {
            selectedPlannerDay = 'saturday';
            const display = document.getElementById('main-day-display');
            if (display && !selectedPlannerDate) display.textContent = plannerDayDisplayText('saturday');
        }
    }
    const display = document.getElementById('main-day-display');
    if (display && !selectedPlannerDate && selectedPlannerDay) {
        display.textContent = plannerDayDisplayText(selectedPlannerDay);
    }
}

// --- INITIALIZATION ---
export function initPlanner() {
    // Vite HMR / re-entry used to stack duplicate click listeners on the swap
    // button (on top of the old inline onclick) → even swaps looked like a no-op.
    if (typeof window !== 'undefined' && window.__ntPlannerInitBound) {
        syncPlannerDayDropdownForRegion();
        return;
    }
    if (typeof window !== 'undefined') window.__ntPlannerInitBound = true;

    if (typeof window !== 'undefined' && !window.__ntPlannerHistoryListSub) {
        window.__ntPlannerHistoryListSub = true;
        $masterStationList.subscribe(() => {
            try { renderPlannerHistory(); } catch { /* ignore */ }
        });
    }

    // When live disruptions arrive after a plan, re-run so Irene/Centurion cuts
    // replace sinkhole-blind through-trips (first open race).
    if (!plannerDisrListenBound) {
        plannerDisrListenBound = true;
        $globalDisruptions.listen(() => {
            try {
                if (!plannerOrigin || !plannerDest) return;
                const resultsSec = document.getElementById('planner-results-section');
                if (!resultsSec || resultsSec.classList.contains('hidden')) return;
                const sig = disruptionSignature();
                if (sig === lastPlannerDisruptionSig) return;
                console.log('🛡️ Guardian: Disruptions updated — replanning active trip.');
                executeTripPlan(plannerOrigin, plannerDest, lastPlannerPreferredTime, { quiet: true });
            } catch (e) {
                console.warn('🛡️ Guardian: Disruption replan failed', e);
            }
        });
    }

    const fromSelect = document.getElementById('planner-from');
    const toSelect = document.getElementById('planner-to');
    const swapBtn = document.getElementById('planner-swap-btn');
    const searchBtn = document.getElementById('planner-search-btn');
    const resetBtn = document.getElementById('planner-reset-btn');
    const locateBtn = document.getElementById('planner-locate-btn');
    const backBtn = document.getElementById('planner-back-btn');
    const closeFareSheet = () => {
        releasePlannerFareTicketPreview();
        closeSmoothModal('planner-fare-breakdown-sheet');
    };
    document.getElementById('planner-fare-breakdown-close')?.addEventListener('click', closeFareSheet);
    document.getElementById('planner-fare-breakdown-done')?.addEventListener('click', closeFareSheet);
    document.getElementById('planner-fare-breakdown-sheet')?.addEventListener('click', (ev) => {
        if (ev.target === ev.currentTarget) closeFareSheet();
    });

    if (typeof window !== 'undefined' && !window.__ntPlannerFareReactionsBound) {
        window.__ntPlannerFareReactionsBound = true;
        const refreshPlannerFareSurfaces = () => {
            const idx = typeof window._plannerCurrentTripIndex === 'number'
                ? window._plannerCurrentTripIndex
                : 0;
            const trip = currentTripOptions[idx];
            const container = document.getElementById('planner-results-list');
            if (trip && container && currentTripOptions.length && !plannerDepartureMenuOpen()) {
                renderSelectedTrip(container, idx);
            }
            refreshOpenPlannerFare();
        };
        if (typeof $userProfile?.subscribe === 'function') {
            $userProfile.subscribe(() => {
                try { refreshPlannerFareSurfaces(); } catch { /* ignore */ }
            });
        }
        window.addEventListener('nt-features-updated', () => {
            try { refreshPlannerFareSurfaces(); } catch { /* ignore */ }
        });
        document.getElementById('profile-modal')?.addEventListener('transitionend', () => {
            const modal = document.getElementById('profile-modal');
            if (modal?.classList.contains('hidden')) {
                modal.style.zIndex = '';
                delete modal.dataset.fromFare;
            }
        });
    }

    const inputSection = document.getElementById('planner-input-section');
    if (inputSection && !document.getElementById('planner-day-select-container')) {
        const daySelectDiv = document.createElement('div');
        daySelectDiv.id = "planner-day-select-container";
        // z-10 baseline — toggleDropdownScrim elevates to z-[160] while open.
        // Do not use z-30 here; a leftover scale class can fight the elevate pass.
        daySelectDiv.className = "mb-4 relative z-10"; 
        
        let selDay = (typeof selectedPlannerDay !== 'undefined' && selectedPlannerDay) ? selectedPlannerDay : getCurrentDayType();
        let selText = plannerDayDisplayText(selDay, selectedPlannerDate);
        const region = $userRegion.get() || 'GP';
        const satLabel = 'Saturday';
        const regionRoutes = Object.values(ROUTES).filter((route) => route && route.region === region && route.isActive !== false);
        const showScaled = regionRoutes.some((route) => scaledWindowOpen(route));
        const showTemp = regionRoutes.some((route) => tempWindowOpen(route));
        const pubLi = region === 'WC'
            ? `<li data-day="public_holiday" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'public_holiday', 'Public Holiday')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'public_holiday' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Public Holiday</li>`
            : '';
        const scaledLi = showScaled
            ? `<li data-day="scaled" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'scaled', 'Scaled')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'scaled' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Scaled</li>`
            : '';
        const tempLi = showTemp
            ? `<li data-day="temporary" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'temporary', 'Temporary')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'temporary' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Temporary</li>`
            : '';

        daySelectDiv.innerHTML = `
            <label class="block text-xs font-bold text-gray-700 dark:text-gray-200 ml-1 mb-1">Travel day</label>
            <div onclick="if(typeof window._toggleMainDayDropdown === 'function') window._toggleMainDayDropdown(event)" class="w-full p-3 rounded-xl bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-900 dark:text-white focus:outline-none cursor-pointer flex justify-between items-center shadow-sm hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors">
                <span id="main-day-display">${selText}</span>
                <svg id="main-day-chevron" class="w-5 h-5 text-gray-500 shrink-0 transform transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
            </div>
            <ul id="main-day-list" class="absolute z-[200] top-full mt-2 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl hidden flex-col overflow-hidden text-left max-h-[min(40vh,16rem)] overflow-y-auto custom-scrollbar">
                <li data-day="weekday" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'weekday', 'Weekday (Mon-Fri)')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'weekday' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Weekday (Mon-Fri)</li>
                <li data-day="saturday" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'saturday', '${satLabel}')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'saturday' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">${satLabel}</li>
                ${pubLi}
                ${scaledLi}
                ${tempLi}
                <li data-day="sunday" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'sunday', 'Sunday')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors border-b border-gray-100 dark:border-gray-700 ${selDay === 'sunday' && !selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Sunday</li>
                <li data-day="specific" onclick="if(typeof window._selectMainDay === 'function') window._selectMainDay(event, 'specific', 'Pick a date…')" class="p-4 text-sm font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${selectedPlannerDate ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400' : ''}">Pick a date…</li>
            </ul>
            <!-- Legacy wrap kept hidden for any external refs; date picking uses the sheet modal -->
            <div id="planner-specific-date-wrap" class="hidden" aria-hidden="true">
                <input type="date" id="planner-specific-date" value="${selectedPlannerDate || ''}" tabindex="-1" />
            </div>
        `;
        inputSection.insertBefore(daySelectDiv, searchBtn);
        // Keep space under the day picker so the downward menu isn't clipped by the shell
        inputSection.classList.add('pb-8');
    }

    if (inputSection && !document.getElementById('planner-history-container')) {
        const historyContainer = document.createElement('div');
        historyContainer.id = 'planner-history-container';
        historyContainer.className = "mt-6 pt-4 border-t border-gray-200 dark:border-gray-700 hidden";
        inputSection.appendChild(historyContainer);
        
        historyContainer.addEventListener('click', (e) => {
            const clearBtn = e.target.closest('#planner-history-clear-btn');
            const historyItem = e.target.closest('.planner-history-item-btn');
            
            if (clearBtn) {
                try {
                    PLANNER_HISTORY_REGIONS.forEach((r) => safeStorage.removeItem(`plannerHistory_${r}`));
                    safeStorage.removeItem(PLANNER_HISTORY_MERGED_KEY);
                } catch (ex) { /* ignore */ }
                renderPlannerHistory();
            } else if (historyItem) {
                const fullFrom = historyItem.getAttribute('data-full-from');
                const fullTo = historyItem.getAttribute('data-full-to');
                const region = historyItem.getAttribute('data-region') || '';
                if (fullFrom && fullTo && typeof window.restorePlannerSearch === 'function') {
                    window.restorePlannerSearch(fullFrom, fullTo, region);
                }
            }
        });
        
        renderPlannerHistory();
    }

    const infoBtn = document.getElementById('planner-info-btn');
    if (infoBtn) {
        infoBtn.addEventListener('click', () => {
            if (typeof triggerHaptic === 'function') triggerHaptic();
            if (typeof openSmoothModal === 'function') {
                openSmoothModal('help-modal');
            } else {
                const helpModal = document.getElementById('help-modal');
                if (helpModal) helpModal.classList.remove('hidden');
            }
        });
    }

    const plannerTab = document.getElementById('tab-trip-planner');
    if (plannerTab) {
        let pClickCount = 0;
        let pClickTimer = null;
        plannerTab.addEventListener('click', () => {
            pClickCount++;
            if (pClickTimer) clearTimeout(pClickTimer);
            pClickTimer = setTimeout(() => { pClickCount = 0; }, 1000);
            
            if (pClickCount >= 5) {
                pClickCount = 0;
                const portrait = document.getElementById('about-story-mark');
                if (portrait) portrait.click(); 
            }
        });
    }

    bindPlannerTrainSheetFare();

    if (!fromSelect || !toSelect) return;

    setupAutocomplete('planner-from-search', 'planner-from');
    setupAutocomplete('planner-to-search', 'planner-to');

    if (locateBtn) {
        locateBtn.addEventListener('click', () => {
            const icon = locateBtn.querySelector('svg');
            if (icon) icon.classList.add('animate-spin');

            import('./geo-watch.js').then(({ requestGeoLocateFix }) => requestGeoLocateFix({ purpose: 'planner' })).then((fix) => {
                    const userLat = fix.lat;
                    const userLon = fix.lng;
                    let candidates = [];
                    const globalIndex = $globalStationIndex.get();
                    const weekdaySheets = weekdaySheetsForRoute(
                        ROUTES[$currentRouteId.get()],
                        null,
                        $fullDatabase.get(),
                    );
                    if (globalIndex) {
                        for (const [stationName, coords] of Object.entries(globalIndex)) {
                            const ll = resolveStationLatLon(stationName, coords, weekdaySheets);
                            if (!ll) continue;
                            const dist = getDistanceFromLatLonInKm(userLat, userLon, ll.lat, ll.lon);
                            if (!Number.isFinite(dist)) continue;
                            candidates.push({ stationName, dist });
                        }
                        candidates.sort((a, b) => a.dist - b.dist);
                    }

                    if (candidates.length > 0 && candidates[0].dist <= 6) { 
                        const nearest = candidates[0];
                        fromSelect.value = nearest.stationName;
                        const fromInputSearch = document.getElementById('planner-from-search');
                        if (fromInputSearch) {
                            fromInputSearch.value = plannerStationDisplayName(nearest.stationName);
                            fromInputSearch.dataset.resolvedValue = nearest.stationName;
                        }
                        
                        filterToOptions();
                        if (typeof showToast === 'function') showToast(`Located: ${nearest.stationName.replace(' STATION', '')} (${nearest.dist.toFixed(1)}km)`, "success");
                        
                        if (typeof trackAnalyticsEvent === 'function') {
                            trackAnalyticsEvent('planner_auto_locate', { station: nearest.stationName });
                        }
                    } else {
                        if (typeof showToast === 'function') showToast("No stations found nearby.", "error");
                    }
                    if (icon) icon.classList.remove('animate-spin');
            }).catch((err) => {
                    if (err?.cancelled || err?.code === 1) {
                        if (icon) icon.classList.remove('animate-spin');
                        return;
                    }
                    if (typeof showToast === 'function') showToast("Could not retrieve location.", "error");
                    if (icon) icon.classList.remove('animate-spin');
            });
        });
    }

    const filterToOptions = () => {
        const fromInputEl = document.getElementById('planner-from-search');
        const toInputEl = document.getElementById('planner-to-search');
        
        const selectedFrom = (fromInputEl && fromInputEl.dataset.resolvedValue) ? fromInputEl.dataset.resolvedValue : fromSelect.value;
        const selectedTo = (toInputEl && toInputEl.dataset.resolvedValue) ? toInputEl.dataset.resolvedValue : toSelect.value;

        Array.from(toSelect.options).forEach(opt => {
            if (opt.value === selectedFrom && opt.value !== "") {
                opt.disabled = true;
                opt.hidden = true; 
            } else {
                opt.disabled = false;
                opt.hidden = false;
            }
        });
        
        if (selectedFrom && selectedFrom !== "" && selectedTo === selectedFrom) {
            toSelect.value = "";
            if (toInputEl) {
                toInputEl.value = "";
                delete toInputEl.dataset.resolvedValue;
            }
        }
    };
    
    fromSelect.addEventListener('change', filterToOptions);
    const fromInput = document.getElementById('planner-from-search');
    if(fromInput) fromInput.addEventListener('change', filterToOptions);

    if (swapBtn) {
        swapBtn.addEventListener('click', () => {
            if (typeof window.swapPlannerResults === 'function') {
                window.swapPlannerResults();
            }
        });
    }

    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            if (typeof triggerHaptic === 'function') triggerHaptic(); 

            const fromInputSearch = document.getElementById('planner-from-search');
            const toInputSearch = document.getElementById('planner-to-search');

            const from = resolveStationFromInput(fromInputSearch);
            const to = resolveStationFromInput(toInputSearch);
            const masterList = getMasterStationList();

            if (from && fromInputSearch) {
                fromInputSearch.value = plannerStationDisplayName(from);
                fromInputSearch.dataset.resolvedValue = from;
            }
            if (to && toInputSearch) {
                toInputSearch.value = plannerStationDisplayName(to);
                toInputSearch.dataset.resolvedValue = to;
            }

            const fromSelect = document.getElementById('planner-from');
            const toSelect = document.getElementById('planner-to');
            if (fromSelect && from) {
                if (!fromSelect.querySelector(`option[value="${from}"]`)) {
                    fromSelect.appendChild(new Option(from, from));
                }
                fromSelect.value = from;
            }
            if (toSelect && to) {
                if (!toSelect.querySelector(`option[value="${to}"]`)) {
                    toSelect.appendChild(new Option(to, to));
                }
                toSelect.value = to;
            }

            if (!from || !to) {
                if (typeof showToast === 'function') showToast("Please select valid stations from the list.", "error");
                return;
            }
            // Stale To/From from another province must not search (Johannesburg ↔ Wellington while on GP).
            if (masterList?.length && (!masterListHasStation(from, masterList) || !masterListHasStation(to, masterList))) {
                if (typeof showToast === 'function') {
                    showToast('Those stations are not on this region network. Switch region or pick stations from the list.', 'error');
                }
                return;
            }
            if (samePlannerStation(from, to)) {
                if (typeof showToast === 'function') showToast("Origin and Destination cannot be the same.", "error");
                return;
            }

            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('planner_search', {
                    origin: from,
                    destination: to,
                    day: typeof selectedPlannerDay !== 'undefined' && selectedPlannerDay ? selectedPlannerDay : 'unknown'
                });
            }

            executeTripPlan(from, to);
        });
    }

    const resetAction = () => {
        if (typeof triggerHaptic === 'function') triggerHaptic();
        hidePlannerResults();
        
        if (typeof location !== 'undefined' && location.hash === '#planner-results') {
            history.replaceState({ view: 'planner' }, '', '#planner');
        }
    };

    if (resetBtn) resetBtn.addEventListener('click', resetAction);
    if (backBtn) backBtn.addEventListener('click', resetAction);

    const tabNextTrain = document.getElementById('tab-next-train');
    if (tabNextTrain) {
        tabNextTrain.addEventListener('click', () => {
            if (typeof location !== 'undefined' && location.hash === '#planner-results') {
                history.replaceState({ view: 'home' }, '', '#home');
                hidePlannerResults();
            }
        });
    }

    syncPlannerDayDropdownForRegion();
    if (typeof window !== 'undefined' && !window.__ntPlannerDayRegionSub) {
        window.__ntPlannerDayRegionSub = true;
        $userRegion.subscribe(() => {
            syncPlannerDayDropdownForRegion();
            try { renderPlannerHistory(); } catch { /* ignore */ }
        });
    }
}

/** Max recent trips shown in the planner UI (telemetry flush size is separate). */
const PLANNER_HISTORY_DISPLAY_CAP = 5;
const PLANNER_HISTORY_REGIONS = ['GP', 'WC', 'KZN', 'EC'];
const PLANNER_HISTORY_MERGED_KEY = 'plannerHistory_all';

function readPlannerHistoryArray(key) {
    try {
        const raw = JSON.parse(safeStorage.getItem(key) || '[]');
        return Array.isArray(raw) ? raw : [];
    } catch {
        return [];
    }
}

function plannerHistoryDedupeKey(item) {
    return `${String(item.from || '').toUpperCase()}|${String(item.to || '').toUpperCase()}`;
}

function normalizePlannerHistoryItem(item, fallbackRegion) {
    if (!item?.from || !item?.to) return null;
    return {
        from: item.from,
        to: item.to,
        fullFrom: item.fullFrom || item.from,
        fullTo: item.fullTo || item.to,
        at: Number(item.at) || 0,
        region: item.region || fallbackRegion || null,
    };
}

/** Union per-region keys + merged list so trips survive a province swap. */
function unionPlannerHistory() {
    const byKey = new Map();
    const absorb = (list, fallbackRegion) => {
        for (const raw of list || []) {
            const item = normalizePlannerHistoryItem(raw, fallbackRegion);
            if (!item) continue;
            const key = plannerHistoryDedupeKey(item);
            const prev = byKey.get(key);
            if (!prev || item.at > prev.at) byKey.set(key, item);
        }
    };
    absorb(readPlannerHistoryArray(PLANNER_HISTORY_MERGED_KEY), null);
    PLANNER_HISTORY_REGIONS.forEach((region) => {
        absorb(readPlannerHistoryArray(`plannerHistory_${region}`), region);
    });
    return [...byKey.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
}

function persistMergedPlannerHistory(list) {
    const cap = (list || []).slice(0, PLANNER_HISTORY_DISPLAY_CAP);
    safeStorage.setItem(PLANNER_HISTORY_MERGED_KEY, JSON.stringify(cap));
}

/** Recent trips stored on the signed-in account. Display cap stays 5 per region. */
export function accountPlannerHistoryPayload() {
    return unionPlannerHistory().slice(0, 20).map((item) => ({
        from: String(item.from || '').slice(0, 80),
        to: String(item.to || '').slice(0, 80),
        fullFrom: String(item.fullFrom || item.from || '').slice(0, 120),
        fullTo: String(item.fullTo || item.to || '').slice(0, 120),
        at: Number(item.at) || 0,
        region: PLANNER_HISTORY_REGIONS.includes(item.region) ? item.region : null,
    }));
}

export function mergeAccountPlannerHistory(remoteList) {
    const incoming = Array.isArray(remoteList)
        ? remoteList
        : (remoteList && typeof remoteList === 'object' ? Object.values(remoteList) : []);
    if (!incoming.length) return;
    const byRegion = {};
    PLANNER_HISTORY_REGIONS.forEach((region) => {
        byRegion[region] = readPlannerHistoryArray(`plannerHistory_${region}`);
    });
    incoming.forEach((raw) => {
        const item = normalizePlannerHistoryItem(raw, raw?.region || 'GP');
        if (!item) return;
        const region = PLANNER_HISTORY_REGIONS.includes(item.region) ? item.region : 'GP';
        const list = byRegion[region];
        const key = plannerHistoryDedupeKey(item);
        const idx = list.findIndex((row) => plannerHistoryDedupeKey(row) === key);
        if (idx === -1) list.push(item);
        else if ((Number(item.at) || 0) > (Number(list[idx].at) || 0)) list[idx] = item;
    });
    PLANNER_HISTORY_REGIONS.forEach((region) => {
        const rows = byRegion[region]
            .slice()
            .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
            .slice(0, PLANNER_HISTORY_DISPLAY_CAP);
        safeStorage.setItem(`plannerHistory_${region}`, JSON.stringify(rows));
    });
    persistMergedPlannerHistory(unionPlannerHistory());
    try { renderPlannerHistory(); } catch { /* planner view may not be open */ }
}

/** Persist every successful Plan Trip for the on-device Recent Trips list (max 5). */
export function savePlannerHistory(from, to, opts = {}) {
    if (!from || !to || typeof from !== 'string' || typeof to !== 'string') return;
    const masterList = getMasterStationList();
    const canonicalFrom = resolvePlannerStationInput(from, masterList) || from;
    const canonicalTo = resolvePlannerStationInput(to, masterList) || to;
    const cleanFrom = stripStationSuffix(canonicalFrom).toUpperCase();
    const cleanTo = stripStationSuffix(canonicalTo).toUpperCase();
    const incomingKey = plannerHistoryDedupeKey({ from: cleanFrom, to: cleanTo });
    const region = $userRegion.get() || 'GP';
    const historyKey = 'plannerHistory_' + region;

    let history = readPlannerHistoryArray(historyKey);
    history = history.filter((item) => plannerHistoryDedupeKey(item) !== incomingKey);
    history.unshift({
        from: cleanFrom,
        to: cleanTo,
        fullFrom: canonicalFrom,
        fullTo: canonicalTo,
        at: Date.now(),
        region,
    });
    if (history.length > PLANNER_HISTORY_DISPLAY_CAP) {
        history = history.slice(0, PLANNER_HISTORY_DISPLAY_CAP);
    }

    safeStorage.setItem(historyKey, JSON.stringify(history));
    persistMergedPlannerHistory(unionPlannerHistory());
    renderPlannerHistory();
    import('./account.js').then((m) => m.pushAccountRecentTrips?.()).catch(() => {});
}

export function renderPlannerHistory() {
    const container = document.getElementById('planner-history-container');
    if (!container) return;

    const currentRegion = $userRegion.get() || 'GP';
    const historyKey = 'plannerHistory_' + currentRegion;
    const rawCurrent = readPlannerHistoryArray(historyKey);
    let validHistory = unionPlannerHistory();
    const masterList = getMasterStationList();
    const listReady = Array.isArray(masterList) && masterList.length > 0;

    if (listReady) {
        validHistory = validHistory.filter((item) => {
            const itemRegion = item.region || currentRegion;
            // Other provinces stay visible even when this region's index is loaded.
            if (itemRegion !== currentRegion) return true;
            return masterListHasStation(item.fullFrom || item.from, masterList)
                && masterListHasStation(item.fullTo || item.to, masterList);
        });
    }

    if (validHistory.length > PLANNER_HISTORY_DISPLAY_CAP) {
        validHistory = validHistory.slice(0, PLANNER_HISTORY_DISPLAY_CAP);
    }

    // Only persist a filter wipe for *this* region's key when its index is ready.
    // Do not rewrite the region key from the last-5 display union — older same-region
    // trips must stay stored so a province swap cannot delete them.
    if (listReady) {
        const currentFiltered = rawCurrent.filter((item) => {
            const norm = normalizePlannerHistoryItem(item, currentRegion);
            if (!norm) return false;
            return masterListHasStation(norm.fullFrom || norm.from, masterList)
                && masterListHasStation(norm.fullTo || norm.to, masterList);
        });
        // Never rewrite a populated region list to empty — aliases or a half-ready
        // index must not wipe recents the commuter just searched.
        if (currentFiltered.length === 0 && rawCurrent.length > 0) {
            /* keep stored history */
        } else if (JSON.stringify(currentFiltered) !== JSON.stringify(rawCurrent)) {
            safeStorage.setItem(historyKey, JSON.stringify(currentFiltered));
        }
        persistMergedPlannerHistory(validHistory);
    }

    if (validHistory.length === 0) {
        container.classList.add('hidden');
        return;
    }

    container.classList.remove('hidden');
    container.innerHTML = `
        <div class="flex items-center justify-between mb-2 px-1">
             <p class="text-xs font-bold text-gray-700 dark:text-gray-200">Recent trips</p>
             <button id="planner-history-clear-btn" class="text-[10px] text-gray-400 hover:text-red-500 focus:outline-none">Clear</button>
        </div>
        <div class="flex flex-col gap-2">
            ${validHistory.map((item) => `
                <button class="planner-history-item-btn w-full flex items-center justify-between gap-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg px-3 py-2 shadow-sm hover:border-blue-50 hover:bg-blue-50 dark:hover:bg-gray-700 transition-colors group text-left focus:outline-none"
                    data-full-from="${escapeHTML(item.fullFrom)}" data-full-to="${escapeHTML(item.fullTo)}" data-region="${escapeHTML(item.region || '')}">
                    <span class="text-xs font-bold text-gray-700 dark:text-gray-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center min-w-0">
                        <span class="truncate">${escapeHTML(plannerHistoryStationLabel(item.from))}</span>
                        <svg class="w-3 h-3 mx-1.5 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
                        <span class="truncate">${escapeHTML(plannerHistoryStationLabel(item.to))}</span>
                    </span>
                    <svg class="w-3 h-3 text-gray-300 group-hover:text-blue-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
                </button>`).join('')}
        </div>
    `;
}

/**
 * iOS used to zoom planner inputs on focus. Viewport lock lives on the layout
 * meta; this export stays so older inline callers do not throw.
 */
export function lockPlannerInputZoom() {}

export function bindPlannerInputZoomGuard() {
    if (typeof window === 'undefined') return;
    try { window.bindPlannerInputZoomGuard = bindPlannerInputZoomGuard; } catch { /* ignore */ }
    lockPlannerInputZoom();
}

export function setupAutocomplete(inputId, selectId) {
    bindPlannerInputZoomGuard();
    const input = document.getElementById(inputId);
    const select = document.getElementById(selectId);
    if (!input || !select) return;

    select.classList.add('hidden');
    if (input.parentNode && input.parentNode instanceof HTMLElement) input.parentNode.style.position = 'relative';

    let chevron = input.parentNode.querySelector('#planner-from-chevron, .planner-station-chevron');
    if (!chevron) {
        chevron = document.createElement('div');
        chevron.className = "planner-station-chevron absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 cursor-pointer p-2 hover:text-blue-500 z-10 transition-colors";
        chevron.innerHTML = `<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>`;
        input.parentNode.appendChild(chevron);
    }

    const list = document.createElement('ul');
    list.className = "absolute z-50 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-b-lg shadow-xl max-h-60 overflow-y-auto hidden mt-1 left-0 custom-scrollbar text-left";
    if (inputId === 'planner-from-search') list.id = 'planner-from-autocomplete-list';
    else if (inputId === 'planner-to-search') list.id = 'planner-to-autocomplete-list';
    input.parentNode.appendChild(list);
    let renderGen = 0;
    let lastFilter = null;

    const pickActiveStation = (station) => {
        input.value = bareStationName(station);
        input.dataset.resolvedValue = station;
        if (select) {
            if (!select.querySelector(`option[value="${station}"]`)) {
                const opt = document.createElement('option');
                opt.value = station;
                opt.textContent = displayStationName(station);
                select.appendChild(opt);
            }
            select.value = station;
            select.dispatchEvent(new Event('change'));
        }
        list.classList.add('hidden');
        lastFilter = null;
    };

    const renderList = (filterText = '') => {
        const rawFilter = filterText.trim();
        if (!list.classList.contains('hidden') && lastFilter === rawFilter && list.childElementCount > 0) {
            holdPlannerScroll(input);
            positionDropdownAroundTrigger(list, input, 240);
            return;
        }
        lastFilter = rawFilter;
        const gen = ++renderGen;
        list.innerHTML = '';
        const val = rawFilter.toUpperCase();
        const masterList = getMasterStationList();
        const ghostList = getGhostStationList();

        let oppositeValue = "";
        if (inputId === 'planner-from-search') {
            const toInput = document.getElementById('planner-to-search');
            oppositeValue = (toInput && toInput.dataset.resolvedValue) ? toInput.dataset.resolvedValue : "";
        } else if (inputId === 'planner-to-search') {
            const fromInput = document.getElementById('planner-from-search');
            oppositeValue = (fromInput && fromInput.dataset.resolvedValue) ? fromInput.dataset.resolvedValue : "";
        }

        let matches = val.length === 0
            ? masterList
            : masterList.filter((s) => stationQueryHits(s, rawFilter));
        if (oppositeValue) matches = matches.filter((s) => s !== oppositeValue);

        // Ghosts only when the user is typing a name (not in the full browse list)
        let ghostMatches = [];
        if (val.length > 0) {
            ghostMatches = ghostList.filter((s) => stationQueryHits(s, rawFilter) && s !== oppositeValue);
            // Prefer prefix hits (QUEE → Queenswood) over weaker contains-only ghosts
            ghostMatches.sort((a, b) => {
                const ba = bareStationName(a).toUpperCase();
                const bb = bareStationName(b).toUpperCase();
                const pa = ba.startsWith(val) ? 0 : 1;
                const pb = bb.startsWith(val) ? 0 : 1;
                return pa - pb || ba.localeCompare(bb);
            });
        }

        const hasStrongGhostHit = ghostMatches.some((s) =>
            bareStationName(s).toUpperCase().startsWith(val)
        );

        // Did-you-mean only when there is no active hit AND no clear inactive prefix hit
        let didYouMean = [];
        if (val.length >= 3 && matches.length === 0 && !hasStrongGhostHit) {
            didYouMean = fuzzyStationSuggestions(rawFilter, masterList, 3)
                .filter((s) => s !== oppositeValue);
        }

        let ghostSuggest = [];
        if (val.length >= 3 && matches.length === 0 && ghostMatches.length === 0) {
            ghostSuggest = fuzzyStationSuggestions(rawFilter, ghostList, 3)
                .filter((s) => s !== oppositeValue);
        }

        const appendActive = (station, parent = list) => {
            const li = document.createElement('li');
            li.className = "p-3 border-b border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors";
            li.textContent = bareStationName(station);
            li.onclick = () => pickActiveStation(station);
            parent.appendChild(li);
        };

        const appendGhost = (station, parent = list) => {
            const li = document.createElement('li');
            li.className = "p-3 border-b border-gray-100 dark:border-gray-700 cursor-pointer text-sm font-medium text-gray-400 dark:text-gray-500 transition-colors opacity-70";
            li.innerHTML = `<span class="line-through decoration-gray-300 dark:decoration-gray-600">${escapeHTML(bareStationName(station))}</span>
                <span class="ml-2 text-[10px] font-bold text-gray-400 dark:text-gray-500">Inactive</span>`;
            li.onclick = () => {
                notifyGhostStation(station);
                // Do not resolve ghost as origin/destination
            };
            parent.appendChild(li);
        };

        const FIRST_PAINT = 40;
        const head = matches.slice(0, FIRST_PAINT);
        const tail = matches.slice(FIRST_PAINT);
        head.forEach((station) => appendActive(station));

        if (!matches.length && !didYouMean.length && !ghostMatches.length && !ghostSuggest.length) {
            const li = document.createElement('li');
            li.className = "p-3 text-sm text-gray-400 italic";
            li.textContent = val.length ? "No stations found" : "No stations loaded";
            list.appendChild(li);
        }

        list.classList.remove('hidden');
        holdPlannerScroll(input);
        positionDropdownAroundTrigger(list, input, 240);

        const finishExtras = () => {
            if (gen !== renderGen) return;
            if (didYouMean.length) {
                const header = document.createElement('li');
                header.className = "px-3 pt-2 pb-1 text-[10px] font-bold text-gray-400";
                header.textContent = "Did you mean";
                list.appendChild(header);
                didYouMean.forEach((station) => appendActive(station));
            }
            const allGhosts = [...ghostMatches, ...ghostSuggest];
            if (allGhosts.length) {
                const header = document.createElement('li');
                header.className = "px-3 pt-2 pb-1 text-[10px] font-bold text-gray-400";
                header.textContent = "Inactive stations";
                list.appendChild(header);
                allGhosts.forEach((station) => appendGhost(station));
            }
        };

        if (tail.length) {
            let offset = 0;
            const CHUNK = 50;
            const paintTail = () => {
                if (gen !== renderGen) return;
                const frag = document.createDocumentFragment();
                const end = Math.min(offset + CHUNK, tail.length);
                for (; offset < end; offset++) appendActive(tail[offset], frag);
                list.appendChild(frag);
                if (offset < tail.length) requestAnimationFrame(paintTail);
                else finishExtras();
            };
            requestAnimationFrame(paintTail);
        } else {
            finishExtras();
        }
    };

    input.addEventListener('input', () => { 
        delete input.dataset.resolvedValue;
        if (select) select.value = ""; 
        lastFilter = null;
        renderList(input.value); 
    });
    
    input.addEventListener('focus', () => {
        try { input.select(); } catch { /* ignore */ }
        holdPlannerScroll(input);
        renderList('');
    });

    window.visualViewport?.addEventListener('resize', () => {
        if (list.classList.contains('hidden')) return;
        holdPlannerScroll(input);
        requestAnimationFrame(() => positionDropdownAroundTrigger(list, input, 240));
    }, { passive: true });
    
    chevron.addEventListener('click', (e) => { 
        e.preventDefault();
        e.stopPropagation(); 
        if (list.classList.contains('hidden')) {
            lastFilter = null;
            renderList('');
            holdPlannerScroll(input);
        } else {
            list.classList.add('hidden');
            lastFilter = null;
        }
    });
    
    if (typeof document !== 'undefined') {
        document.addEventListener('click', (e) => {
            const target = e.target;
            if (target && target instanceof Node && !input.contains(target) && !list.contains(target) && !chevron.contains(target)) {
                list.classList.add('hidden');
                lastFilter = null;
            }
        });
    }
}

/**
 * Cold-start / shared planner links (short `plan=` + legacy SPA `action=planner`).
 * SPA parity: honor link `region`, pin a route first (schedules need it), then poll stations.
 */
export async function applyPlannerDeepLink() {
    if (typeof location === 'undefined') return false;

    const snap = peekShareDeeplinkSnapshot();
    const link = (snap && snap.kind === 'planner')
        ? parsePlannerDeepLink(snap)
        : parsePlannerDeepLink(location.search);
    if (!link || link.kind !== 'planner') return false;
    // Only clear snapshot when it was ours (leave route snaps for applyRouteDeepLink)
    if (snap && snap.kind === 'planner') consumeShareDeeplinkSnapshot();

    lockShareBoot();
    const slowToast = armSlowDeeplinkToast('Still opening this link');

    try { document.getElementById('welcome-modal')?.classList.add('hidden'); } catch { /* ignore */ }
    import('./prefs.js').then(({ syncInAppChrome }) => syncInAppChrome()).catch(() => {});

    // SPA boot pins a route before handleShortcutActions — without it loadAllSchedules returns early
    // and MASTER_STATION_LIST never fills → "Connection timeout".
    const targetRegion = (link.region && ['GP', 'WC', 'KZN', 'EC'].includes(link.region))
        ? link.region
        : ($userRegion.get() || 'GP');
    const pinned = ensureRoutePinnedForRegion(targetRegion, { persistRegion: false });
    if (!pinned) {
        slowToast.cancel();
        showToast('Could not load trip data for this region.', 'error');
        stripShareParamsFromUrl();
        return false;
    }

    // Paint-first: open the planner immediately. A warm station list plans in this turn.
    // Cache / the bundled dump fill the list without waiting for the network waterfall.
    const loadPromise = loadAllSchedules(false).catch(() => {});

    if (typeof switchTab === 'function') switchTab('trip-planner');
    else if (typeof window.switchTab === 'function') window.switchTab('trip-planner');
    import('./deeplink.js').then((m) => m.noteDeeplinkSurface?.('planner', { loadDefaults: false })).catch(() => {});

    stripShareParamsFromUrl();

    const revealSearching = () => {
        const resultsContainer = document.getElementById('planner-results-list');
        if (resultsContainer && !document.getElementById('planner-spinner-text')) {
            resultsContainer.innerHTML = `
            <div class="min-h-[400px] flex flex-col justify-center items-center text-center p-4">
                <svg class="w-10 h-10 animate-spin mx-auto text-blue-500 mb-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                <div id="planner-spinner-text" class="text-sm font-bold text-gray-600 dark:text-gray-400 animate-pulse">Searching all possible routes...</div>
            </div>`;
        }
        document.getElementById('planner-input-section')?.classList.add('hidden');
        document.getElementById('planner-results-section')?.classList.remove('hidden');
    };

    return await new Promise((resolve) => {
        let settled = false;
        let unsub = () => {};
        let attempts = 0;
        const maxAttempts = 48;
        let checkReady = 0;
        let giveUp = 0;
        const finish = (ok) => {
            if (settled) return;
            settled = true;
            clearInterval(checkReady);
            clearTimeout(giveUp);
            try { unsub(); } catch { /* ignore */ }
            slowToast.cancel();
            resolve(ok);
        };
        const tryPlan = () => {
            if (settled) return false;
            const list = getMasterStationList();
            if (!list || !list.length) return false;
            const fromId = resolvePlannerStationInput(link.from, list);
            const toId = resolvePlannerStationInput(link.to, list);
            if (!fromId || !toId) {
                if (attempts < maxAttempts) return false;
                showToast('Could not resolve stations for shared trip.', 'error');
                finish(false);
                return false;
            }

            const fromSelect = document.getElementById('planner-from');
            const toSelect = document.getElementById('planner-to');
            const fromInput = document.getElementById('planner-from-search');
            const toInput = document.getElementById('planner-to-search');
            if (fromSelect) fromSelect.value = fromId;
            if (toSelect) toSelect.value = toId;
            if (fromInput) {
                fromInput.value = plannerStationDisplayName(fromId);
                fromInput.dataset.resolvedValue = fromId;
            }
            if (toInput) {
                toInput.value = plannerStationDisplayName(toId);
                toInput.dataset.resolvedValue = toId;
            }

            if (link.day) {
                // A share records the sheet the trip used. On a no-service day, plan today
                // so the search looks ahead and keeps the holiday notice.
                const todayType = getCurrentDayType();
                selectedPlannerDay = (todayType === 'sunday' && link.day !== 'sunday')
                    ? todayType
                    : link.day;
                plannerSearchDayType = selectedPlannerDay;
                const mainDayDisplay = document.getElementById('main-day-display');
                const headerDayDisplay = document.getElementById('header-day-display');
                const mainTxt = plannerDayDisplayText(selectedPlannerDay);
                const headerTxt = selectedPlannerDay === 'weekday' ? 'Weekday'
                    : (selectedPlannerDay === 'saturday' ? 'Saturday'
                    : (selectedPlannerDay === 'public_holiday' ? 'Public Holiday'
                    : (plannerDayDisplayText(selectedPlannerDay) === 'No Service' ? 'No service' : 'Sunday')));
                if (mainDayDisplay) mainDayDisplay.textContent = mainTxt;
                if (headerDayDisplay) headerDayDisplay.textContent = headerTxt;
                const mList = document.getElementById('main-day-list');
                if (mList) {
                    mList.querySelectorAll('li').forEach((li) => {
                        li.classList.remove('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                        if (li.textContent?.trim() === mainTxt) {
                            li.classList.add('bg-blue-50', 'dark:bg-gray-700', 'text-blue-600', 'dark:text-blue-400');
                        }
                    });
                }
            }

            let timeParam = link.time || null;
            if (timeParam && /^\d{1,2}:\d{2}$/.test(timeParam)) timeParam = `${timeParam}:00`;

            slowToast.cancel();
            executeTripPlan(fromId, toId, timeParam);
            showToast('Loaded shared trip plan', 'success');
            if (typeof window.trackAnalyticsEvent === 'function' && !isSeoAppHandoff(link)) {
                window.trackAnalyticsEvent('deep_link_open', {
                    type: 'planner',
                    from: fromId,
                    to: toId,
                    legacy: !!link.legacy,
                    region_id: link.region || '',
                });
            }
            finish(true);
            return true;
        };

        if (tryPlan()) return;

        revealSearching();
        unsub = $masterStationList.subscribe(() => { tryPlan(); });
        if (settled) {
            try { unsub(); } catch { /* ignore */ }
            return;
        }

        checkReady = setInterval(() => {
            attempts += 1;
            if (attempts % 4 === 0) {
                ensureRoutePinnedForRegion(targetRegion);
                if (!getMasterStationList()?.length) {
                    loadPromise.then(() => {
                        if (!settled && !getMasterStationList()?.length) {
                            loadAllSchedules(false).catch(() => {});
                        }
                    });
                }
            }
            tryPlan();
        }, 250);
        giveUp = setTimeout(() => {
            if (tryPlan()) return;
            console.warn('[DeepLink] Timed out waiting for station list.');
            const list = getMasterStationList();
            showToast(list?.length
                ? 'Could not resolve stations for shared trip.'
                : 'Connection timeout: Could not load trip data.', 'error');
            finish(false);
        }, 12000);
    });
}

/** One list key for "Berlin" and "Berlin Station". */
function canonicalPlannerStation(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    const list = getMasterStationList() || [];
    const resolved = resolvePlannerStationInput(raw, list);
    if (resolved) return resolved;
    return normalizeStationName(raw) || raw;
}

function samePlannerStation(a, b) {
    const left = normalizeStationName(a);
    const right = normalizeStationName(b);
    return !!(left && right && left === right);
}

// --- ORCHESTRATION ---
export function executeTripPlan(origin, dest, preferredTime = null, opts = {}) {
    const quiet = opts?.quiet === true;
    const fromCanon = canonicalPlannerStation(origin);
    const toCanon = canonicalPlannerStation(dest);
    if (fromCanon) origin = fromCanon;
    if (toCanon) dest = toCanon;
    if (samePlannerStation(origin, dest)) {
        if (typeof showToast === 'function') showToast('Origin and destination cannot be the same.', 'error');
        return;
    }
    lastPlannerPreferredTime = preferredTime;
    plannerOrigin = origin;
    plannerDest = dest;
    try { savePlannerHistory(origin, dest); } catch { /* ignore */ }
    const resultsContainer = document.getElementById('planner-results-list');
    const searchGen = ++plannerSearchGen;
    if (resultsContainer && !quiet) {
        resultsContainer.innerHTML = `
        <div class="min-h-[400px] flex flex-col justify-center items-center text-center p-4">
            <svg class="w-10 h-10 animate-spin mx-auto text-blue-500 mb-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
            <div id="planner-spinner-text" class="text-sm font-bold text-gray-600 dark:text-gray-400 animate-pulse">Searching all possible routes...</div>
        </div>
    `;
    }
    // Keep loading header as centred "Your Journey" (not the day/share toolbar)
    const headerTitle = document.querySelector('#planner-results-section h4');
    if (headerTitle && !quiet) {
        headerTitle.className = 'text-lg font-bold text-gray-900 dark:text-white text-center justify-self-center px-1 m-0';
        headerTitle.textContent = 'Your Journey';
    }
    const shareSlot = document.querySelector('#planner-results-section .planner-share-slot');
    if (shareSlot && !quiet) {
        shareSlot.className = 'planner-share-slot justify-self-end min-h-[32px] flex items-center justify-end';
        shareSlot.innerHTML = '';
    }

    let isSearching = !quiet;
    const updateSpinnerText = (text) => {
        const el = document.getElementById('planner-spinner-text');
        if (el && isSearching) el.textContent = text;
    };
    const spinnerTimers = quiet ? [] : [
        setTimeout(() => updateSpinnerText("Evaluating alternative corridors..."), 3500),
        setTimeout(() => updateSpinnerText("Line Severance detected. Rerouting..."), 7000),
        setTimeout(() => updateSpinnerText("Calculating partial journeys..."), 10500)
    ];
    
    const inputSecEl = document.getElementById('planner-input-section');
    if (inputSecEl && !quiet) inputSecEl.classList.add('hidden');
    
    const resultsSecEl = document.getElementById('planner-results-section');
    if (resultsSecEl) resultsSecEl.classList.remove('hidden');
    
    if (!quiet) plannerExpandedState.clear();

    if (!quiet && typeof location !== 'undefined' && location.hash !== '#planner-results') {
        history.pushState({ view: 'planner-results' }, '', '#planner-results');
    }

    if (!selectedPlannerDay) selectedPlannerDay = getCurrentDayType();
    plannerSearchDayType = selectedPlannerDay;
    if (typeof window !== 'undefined') window.selectedPlannerDay = selectedPlannerDay;

    setTimeout(async () => {
        let plannerResponse = { status: 'NO_PATH', trips: [] };
        const dbReady = await ensurePlannerDatabase();
        if (!dbReady) {
            spinnerTimers.forEach(t => clearTimeout(t));
            isSearching = false;
            showToast('Schedules still loading - try again in a moment.', 'error', 3500);
            if (resultsContainer) {
                resultsContainer.innerHTML = `
                    <div class="min-h-[400px] flex flex-col justify-center items-center text-center p-6">
                        <p class="text-base font-bold text-gray-800 dark:text-gray-100 mb-2">Schedules still loading</p>
                        <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">The regional timetable has not finished downloading yet. Please try your search again.</p>
                        <button type="button" id="planner-retry-after-load" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-5 rounded-xl text-sm">Try again</button>
                    </div>`;
                document.getElementById('planner-retry-after-load')?.addEventListener('click', () => {
                    executeTripPlan(origin, dest, preferredTime);
                });
            }
            return;
        }

        spinnerTimers.forEach(t => clearTimeout(t));
        if (searchGen !== plannerSearchGen) return;
        isSearching = false;
        if (typeof planUnifiedTrip === 'function') {
            const extContext = {};
            if ($isSimMode.get() && simUsesSpecificDate()) {
                const dateInput = document.getElementById('sim-date');
                if (dateInput instanceof HTMLInputElement && dateInput.value) {
                    extContext.simBaseDate = dateInput.value;
                }
            }
            if (selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)) {
                extContext.specificDate = selectedPlannerDate;
            }
            try {
                plannerResponse = await planUnifiedTrip(origin, dest, selectedPlannerDay, extContext);
            } catch (e) {
                console.error('🛡️ Guardian: planUnifiedTrip failed', e);
                plannerResponse = { status: 'NO_PATH', trips: [], errorPayload: null };
            }
        }
        if (searchGen !== plannerSearchGen) return;

        lastPlannerDisruptionSig = disruptionSignature();
        currentTripOptions = plannerResponse.trips || [];
        currentPlannerStatus = plannerResponse.status;
        currentPlannerErrorPayload = plannerResponse.errorPayload || null; 
        const errorPayload = plannerResponse.errorPayload; 
        
        if (currentTripOptions.length > 0) {
            let nextTripIndex = 0;
            
            if (preferredTime) {
                const targetSec = timeToSeconds(preferredTime);
                let closestDist = Infinity;
                
                currentTripOptions.forEach((trip, index) => {
                    const tripSec = timeToSeconds(trip.depTime);
                    const dist = Math.abs(tripSec - targetSec);
                    if (dist < closestDist) {
                        closestDist = dist;
                        nextTripIndex = index;
                    }
                });
            } else {
                const nowSec = timeToSeconds(getCurrentTime());
                const isToday = (!selectedPlannerDay || selectedPlannerDay === getCurrentDayType());
                
                let isMidnightRollover = false;
                if (isToday && currentTripOptions.length > 0) {
                    const latestDep = Math.max(...currentTripOptions.map(t => timeToSeconds(t.depTime)));
                    if (nowSec > latestDep) isMidnightRollover = true;
                }
                
                if (currentPlannerStatus === 'SUNDAY_ROLLOVER' || currentPlannerStatus === 'IMPOSSIBLE_TODAY' || currentPlannerStatus === 'NO_MORE_TODAY') {
                    nextTripIndex = 0;
                } else if (currentTripOptions.length > 0 && currentTripOptions[0].dayLabel) {
                    nextTripIndex = 0;
                } else if (isMidnightRollover) {
                    nextTripIndex = 0;
                } else {
                    const idx = currentTripOptions.findIndex(t => timeToSeconds(t.depTime) >= nowSec);
                    if (idx !== -1) nextTripIndex = idx;
                    else nextTripIndex = currentTripOptions.length - 1;
                }
            }

            plannerOrigin = origin;
            plannerDest = dest;
            renderSelectedTrip(resultsContainer, nextTripIndex);
            startPlannerPulse(nextTripIndex);
            capturePlannerSnapshot({ kind: 'trips' });
            try { savePlannerHistory(origin, dest, { status: currentPlannerStatus }); } catch { /* ignore */ }
            try {
                const sample = currentTripOptions[nextTripIndex] || currentTripOptions[0];
                enqueueSuccessfulTripPlan({
                    origin,
                    destination: dest,
                    dayType: selectedPlannerDay || getCurrentDayType(),
                    specificDate: selectedPlannerDate || null,
                    depTime: sample?.depTime || null,
                    arrTime: sample?.arrTime || null,
                    transfers: Array.isArray(sample?.legs) ? Math.max(0, sample.legs.length - 1) : null,
                });
            } catch { /* ignore telemetry */ }

        } else {
            if (typeof trackAnalyticsEvent === 'function') {
                trackAnalyticsEvent('planner_no_result', { 
                    origin: origin, 
                    destination: dest,
                    failure_reason: currentPlannerStatus,
                    day_type: selectedPlannerDay || null,
                });
            }
            if (currentPlannerStatus !== 'SAME_STATION') {
                logRoutingFail({
                    origin,
                    destination: dest,
                    reason: currentPlannerStatus,
                    dayType: selectedPlannerDay || getCurrentDayType(),
                    timeOfDay: (getCurrentTime() || '').slice(0, 5),
                });
            }
            
            updatePlannerHeader("No Route Found", false);
            plannerOrigin = origin;
            plannerDest = dest;

            let errorTitle = "No Valid Route";
            let errorMsg = "";
            let showFeedbackBtn = false;
            let showReplyBtn = false;
            let errorTone = 'warn';
            const cleanO = origin.replace(/ STATION/gi, '').trim();
            const cleanD = dest.replace(/ STATION/gi, '').trim();
            const safeO = cleanO.replace(/'/g, "\\'");
            const safeD = cleanD.replace(/'/g, "\\'");

            switch (currentPlannerStatus) {
                case 'SAME_STATION':
                    errorTitle = "Same station";
                    errorTone = 'info';
                    errorMsg = `<p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">Origin and destination are the same. Pick a different stop to plan a trip.</p>`;
                    break;
                case 'ERR_CROSS_REGION':
                    errorTitle = "Cross-region trip";
                    errorTone = 'info';
                    errorMsg = `<p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">Next Train routes within one province network at a time. Choose stations in the same region.</p>`;
                    break;
                case 'ERR_NO_SERVICE_TODAY': {
                    errorTitle = "No timetable match";
                    errorTone = 'warn';
                    const dayLabel = escapeHTML(plannerSearchDayLabel());
                    errorMsg = `<p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">We could not find this trip in the timetables we have for ${dayLabel}. If you can make this trip on ${dayLabel}, reply below and share the timetable, or explain how you do it. You can also check the network map for cancellations.</p>`;
                    showReplyBtn = true;
                    break;
                }
                case 'ERR_NO_SATURDAY_SERVICE': {
                    errorTitle = "No weekend service";
                    errorTone = 'danger';
                    const copy = saturdayNoServiceCopy(errorPayload?.routeId);
                    const line = escapeHTML(copy.lineLabel);
                    errorMsg = `
                        <p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">${escapeHTML(copy.body)}</p>
                        <button type="button" onclick="if(typeof window.openSaturdayServiceModal==='function') window.openSaturdayServiceModal('${String(errorPayload?.routeId || 'herc-koed').replace(/'/g, "\\'")}')"
                            class="w-full text-left mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800/60 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
                            <div class="flex items-center justify-between gap-2">
                                <span class="inline-flex items-center gap-1.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                                    ${plannerIcon('circle', 'w-2.5 h-2.5 text-red-500')} No weekend service
                                </span>
                                <svg class="w-4 h-4 text-red-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                            </div>
                            <p class="text-[11px] text-red-700/90 dark:text-red-300/90 mt-1.5 leading-snug">Tap for details on the ${line} line</p>
                        </button>
                    `;
                    if (errorPayload?.boardingBlocked && Array.isArray(errorPayload.alternateOrigins) && errorPayload.alternateOrigins.length) {
                        const intended = errorPayload.intendedDest || cleanD;
                        errorMsg += `
                            <div class="mt-4 space-y-2">
                                <p class="text-[10px] font-bold text-gray-400">Board beyond the cut</p>
                                ${errorPayload.alternateOrigins.map((a) => {
                                    const st = String(a.station || '').replace(/'/g, "\\'");
                                    const destSt = String(dest).replace(/'/g, "\\'");
                                    return `<button type="button" onclick="if(typeof window.planFromAlternateOrigin==='function') window.planFromAlternateOrigin('${st}','${destSt}')"
                                        class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 transition-colors focus:outline-none text-left">
                                        <span class="text-xs font-bold text-gray-800 dark:text-gray-100">Plan from <span class="text-blue-600 dark:text-blue-400">${escapeHTML(a.label || a.station)}</span> → ${escapeHTML(intended)}</span>
                                        <svg class="w-4 h-4 text-blue-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                                    </button>`;
                                }).join('')}
                                <p class="text-[10px] text-gray-500 dark:text-gray-400 leading-snug">You may need other transport to reach the alternate station first.</p>
                            </div>`;
                    }
                    errorMsg += `
                        <button type="button" onclick="if(typeof window.executeManualRollover==='function') window.executeManualRollover('${safeO}', '${safeD}')" class="planner-next-day-cta w-full mt-4 nt-btn-primary focus:outline-none">
                            See next available day
                            <svg class="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
                        </button>`;
                    break;
                }
                case 'ERR_ACTIVE_SUSPENSION': {
                    errorTitle = errorPayload?.boardingBlocked ? "Boarding blocked" : "Route suspended";
                    errorTone = 'danger';
                    const btnText = errorPayload?.buttonText || 'Line Severed';
                    const disrId = errorPayload?.disruptionId || '';
                    const stationHint = (errorPayload?.stations || [])
                        .map((s) => String(s).replace(/ STATION/gi, ''))
                        .filter(Boolean)
                        .slice(0, 2);
                    const between = stationHint.length >= 2
                        ? ` between <b>${escapeHTML(stationHint[0])}</b> and <b>${escapeHTML(stationHint[1])}</b>`
                        : '';
                    const blockedOrigin = errorPayload?.blockedOrigin || cleanO;
                    const intended = errorPayload?.intendedDest || cleanD;

                    let primaryCard = '';
                    if (disrId) {
                        primaryCard = `
                            <button type="button" onclick="if(typeof window.openDisruptionModal==='function') window.openDisruptionModal('${String(disrId).replace(/'/g, "\\'")}')"
                                class="w-full text-left mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800/60 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="inline-flex items-center gap-1.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                                        ${plannerIcon('circle', 'w-2.5 h-2.5 text-red-500')} ${escapeHTML(btnText)}
                                    </span>
                                    <svg class="w-4 h-4 text-red-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                                </div>
                                <p class="text-[11px] text-red-700/90 dark:text-red-300/90 mt-1.5 leading-snug">Tap for incident details</p>
                            </button>`;
                    }

                    let altHtml = '';
                    const alts = errorPayload?.alternateOrigins || [];
                    if (alts.length) {
                        altHtml = `
                            <div class="mt-4 space-y-2">
                                <p class="text-[10px] font-bold text-gray-400">Board beyond the cut</p>
                                ${alts.map((a) => {
                                    const st = String(a.station || '').replace(/'/g, "\\'");
                                    const destSt = String(dest).replace(/'/g, "\\'");
                                    return `<button type="button" onclick="if(typeof window.planFromAlternateOrigin==='function') window.planFromAlternateOrigin('${st}','${destSt}')"
                                        class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500 transition-colors focus:outline-none text-left">
                                        <span class="text-xs font-bold text-gray-800 dark:text-gray-100">Plan from <span class="text-blue-600 dark:text-blue-400">${escapeHTML(a.label || a.station)}</span> → ${escapeHTML(intended)}</span>
                                        <svg class="w-4 h-4 text-blue-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
                                    </button>`;
                                }).join('')}
                                <p class="text-[10px] text-gray-500 dark:text-gray-400 leading-snug">You may need other transport to reach the alternate station first.</p>
                            </div>`;
                    }

                    const lead = errorPayload?.boardingBlocked
                        ? `You can’t depart from <b>${escapeHTML(blockedOrigin)}</b> toward <b>${escapeHTML(intended)}</b>${between} while this segment is cut.`
                        : `Service is halted${between}. A physical path exists, but trains can’t complete this journey right now.`;

                    errorMsg = `
                        <p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">${lead}</p>
                        ${primaryCard}
                        ${altHtml}
                    `;
                    break;
                }
                case 'ERR_TIMETABLE_MISMATCH':
                    errorTitle = "No timed connection";
                    errorMsg = `<p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">Stations are linked on the network map, but this day’s timetable has no workable train sequence for the full trip. Try another travel day, or report a better connection below.</p>`;
                    showFeedbackBtn = true;
                    if (errorPayload?.hasIncident && errorPayload?.disruptionId) {
                        const btnText = errorPayload.buttonText || 'Line Severed';
                        errorMsg += `
                            <button type="button" onclick="if(typeof window.openDisruptionModal==='function') window.openDisruptionModal('${String(errorPayload.disruptionId).replace(/'/g, "\\'")}')"
                                class="mt-3 w-full text-left px-3 py-2.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300 focus:outline-none">
                                Active incident: ${escapeHTML(btnText)}
                            </button>`;
                    }
                    break;
                case 'ERR_DISCONNECTED_GRAPH':
                default:
                    errorTitle = "No connection found";
                    errorMsg = `<p class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">We couldn’t find a viable path on the current schedules. Check the network map, or report the route if you believe it should exist.</p>`;
                    showFeedbackBtn = true;
                    break;
            }

            const mapBtnClass = showReplyBtn
                ? 'flex-1 min-w-0 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-3 rounded-xl shadow-md transition-colors flex items-center justify-center focus:outline-none text-sm'
                : 'w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-md transition-colors flex items-center justify-center focus:outline-none text-sm';
            let actionBtn = `
                <div class="${showReplyBtn ? 'flex gap-2' : ''}">
                <button type="button" onclick="if(typeof window.openPlannerNetworkMap==='function') window.openPlannerNetworkMap()" class="${mapBtnClass}">
                    <svg class="w-5 h-5 mr-2 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"></path></svg>
                    Open Network Map
                </button>
                ${showReplyBtn ? `<button type="button" onclick="if(typeof window.openFeedbackForNoServiceDay==='function') window.openFeedbackForNoServiceDay('${safeO}', '${safeD}')" class="shrink-0 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 font-bold py-3 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center focus:outline-none text-sm">Reply</button>` : ''}
                </div>
            `;

            if (showFeedbackBtn) {
                actionBtn += `
                    <button type="button" onclick="if(typeof window.openFeedbackForMissingRoute==='function') window.openFeedbackForMissingRoute('${safeO}', '${safeD}')" class="mt-2 w-full bg-transparent border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-bold py-2.5 px-4 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-center focus:outline-none text-sm">
                        Report Missing Route
                    </button>
                `;
            }

            if (resultsContainer) {
                resultsContainer.innerHTML = renderErrorCard(errorTitle, errorMsg, actionBtn, errorTone);
            }
            capturePlannerSnapshot({ kind: 'error' });
            try { savePlannerHistory(origin, dest, { status: currentPlannerStatus }); } catch { /* ignore */ }
        }
    }, 100); 
}

/** Re-plan using an alternate origin beyond a line cut. */
export function planFromAlternateOrigin(newOrigin, dest) {
    if (!newOrigin || !dest) return;
    if (typeof triggerHaptic === 'function') triggerHaptic();
    const fromSelect = document.getElementById('planner-from');
    const toSelect = document.getElementById('planner-to');
    const fromInput = document.getElementById('planner-from-search');
    const toInput = document.getElementById('planner-to-search');
    const fullFrom = String(newOrigin);
    const fullTo = String(dest);
    if (fromSelect) fromSelect.value = fullFrom;
    if (toSelect) toSelect.value = fullTo;
    if (fromInput) {
        fromInput.value = plannerStationDisplayName(fullFrom);
        fromInput.dataset.resolvedValue = fullFrom;
    }
    if (toInput) {
        toInput.value = plannerStationDisplayName(fullTo);
        toInput.dataset.resolvedValue = fullTo;
    }
    executeTripPlan(fullFrom, fullTo);
}

/** Last complex-trip ping so the 30s pulse does not spam Clarity/GA. */
let lastComplexRouteTrackedKey = '';

function plannerClock24(timeStr) {
    const parts = String(timeStr || '').trim().split(':');
    const hour = parseInt(parts[0], 10);
    const minute = parseInt(parts[1], 10);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return '--:--';
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function plannerChangeLabel(count) {
    const n = Number(count) || 0;
    if (n <= 0) return 'Direct';
    if (n === 1) return '1 change';
    return `${n} changes`;
}

function plannerTripKindLabel(count, isNextDay) {
    if (isNextDay) return 'Future trip';
    const n = Number(count) || 0;
    if (n <= 0) return 'Direct trip';
    if (n === 1) return 'Trip with 1 change';
    return `Trip with ${n} changes`;
}

function plannerTripDurationLabel(step) {
    let mins = Math.floor((timeToSeconds(step?.arrTime) - timeToSeconds(step?.depTime)) / 60);
    if (!Number.isFinite(mins)) return '';
    if (mins < 0) mins += 1440;
    return PlannerRenderer.formatDuration(mins);
}

function plannerDepartureMenuOpen() {
    const list = typeof document !== 'undefined' ? document.getElementById('custom-time-list') : null;
    return !!(list && !list.classList.contains('hidden'));
}

function plannerTransferCount(step) {
    if (!step) return 0;
    if (step.type === 'MULTI_TRANSFER') {
        let n = step.legs ? step.legs.length - 1 : (step.transferCount || 3);
        if (step.legs) {
            step.legs.forEach((leg) => { if (leg.isRelayComposite) n += 1; });
        }
        return n;
    }
    let n = step.type === 'DOUBLE_TRANSFER' ? 2 : (step.type === 'TRANSFER' ? 1 : 0);
    if (step.leg1 && step.leg1.isRelayComposite) n += 1;
    if (step.leg2 && step.leg2.isRelayComposite) n += 1;
    if (step.leg3 && step.leg3.isRelayComposite) n += 1;
    return n;
}

export function renderSelectedTrip(container, index) {
    const menuWasOpen = plannerDepartureMenuOpen();
    const menuScroll = menuWasOpen ? (document.getElementById('custom-time-list')?.scrollTop || 0) : 0;
    window._plannerCurrentTripIndex = index; // GUARDIAN: Synchronize global state for Custom Dropdowns
    const selectedTrip = currentTripOptions[index];
    if (!selectedTrip) return;

    const transfers = plannerTransferCount(selectedTrip);
    if (transfers >= 1) {
        const key = `${selectedTrip.train || ''}|${selectedTrip.depTime || ''}|${selectedTrip.type || ''}|${index}`;
        if (lastComplexRouteTrackedKey !== key) {
            lastComplexRouteTrackedKey = key;
            trackAnalyticsEvent('complex_route_rendered', {
                transfers,
                type: selectedTrip.type || '',
                origin: String(selectedTrip.from || '').replace(/ STATION/gi, ''),
                destination: String(selectedTrip.to || '').replace(/ STATION/gi, ''),
            });
        }
    }

    const isTomorrow = selectedTrip.dayLabel !== undefined;
    const midnightRollover = PlannerRenderer.isMidnightRollover();

    const effectivelyTomorrow = isTomorrow || midnightRollover;

    if (currentPlannerStatus === 'ALL_DEPARTED') {
        renderAllDepartedResult(container, currentTripOptions, index);
    } else if (currentPlannerStatus === 'PARTIAL_JOURNEY') {
        renderTripResult(container, currentTripOptions, index, true);
    } else if (effectivelyTomorrow) {
        // GUARDIAN PHASE 13: Distinct handling for Mathematically Impossible routes vs simply missing the last train
        if (currentPlannerStatus === 'SUNDAY_ROLLOVER') {
            renderSundayRolloverResult(container, currentTripOptions, index);
        } else if (currentPlannerStatus === 'IMPOSSIBLE_TODAY') {
            renderImpossibleTodayResult(container, currentTripOptions, index);
        } else {
            // After "See next available day" (or any next-day FOUND), show a
            // forward-looking bridge — not another "no more trains today" wall.
            renderNextDayResult(container, currentTripOptions, index);
        }
    } else {
        renderTripResult(container, currentTripOptions, index);
    }
    hydratePlannerFareButton(selectedTrip);
    scheduleFitPlannerNotices(container);
    if (menuWasOpen) {
        const list = document.getElementById('custom-time-list');
        if (list && list.classList.contains('hidden')) {
            toggleCustomTimeDropdown();
            if (menuScroll) list.scrollTop = menuScroll;
        }
    }
}

export function startPlannerPulse(currentIndex) {
    if (plannerPulse) clearInterval(plannerPulse);
    if (selectedPlannerDay && selectedPlannerDay !== getCurrentDayType()) return;

    let trackedIndex = currentIndex;
    plannerPulse = setInterval(() => {
        if (plannerDepartureMenuOpen()) return;
        const trip = currentTripOptions[trackedIndex];
        if (!trip) return;
        if (typeof window !== 'undefined' && typeof window._plannerCurrentTripIndex !== 'undefined') trackedIndex = window._plannerCurrentTripIndex;
        renderSelectedTrip(document.getElementById('planner-results-list'), trackedIndex);
    }, 30000); 
}

if (typeof window !== 'undefined') {
    window.selectPlannerTrip = selectPlannerTrip;
    window.togglePlannerStops = togglePlannerStops;
    window.shareCurrentGrid = shareCurrentGrid;
    window.executeManualRollover = executeManualRollover;
    window.swapPlannerResults = swapPlannerResults;
    window.openFeedbackForMissingRoute = openFeedbackForMissingRoute;
    window.openFeedbackForNoServiceDay = openFeedbackForNoServiceDay;
    window.restorePlannerSearch = restorePlannerSearch;
    window.runQuotedPlannerTrip = runQuotedPlannerTrip;
    window.openDisruptionModal = openDisruptionModal;
    window.openSaturdayServiceModal = openSaturdayServiceModal;
    window.openPlannerTrainSheet = openPlannerTrainSheet;
    window.extractTripCoordinates = extractTripCoordinates;
    window.hidePlannerResults = hidePlannerResults;
    window.clearPlannerStationMemory = clearPlannerStationMemory;
    window.openPlannerNetworkMap = openPlannerNetworkMap;
    window.restorePlannerResultsView = restorePlannerResultsView;
    window.planFromAlternateOrigin = planFromAlternateOrigin;
    window._toggleCustomTimeDropdown = toggleCustomTimeDropdown;
    window._selectCustomTrip = selectCustomTrip;
    window.showNextPlannerTrain = showNextPlannerTrain;
    window._toggleMainDayDropdown = toggleMainDayDropdown;
    window._selectMainDay = selectMainDay;
    window.replayPlannerSearch = replayPlannerSearch;
    window._applyPlannerSpecificDate = applyPlannerSpecificDate;
    window._toggleHeaderDayDropdown = toggleHeaderDayDropdown;
    window._selectHeaderDay = selectHeaderDay;
    window.openTripMapRenderer = openTripMapRenderer;
}

export function selectPlannerTrip(index) {
    const idx = parseInt(index, 10);
    if (!currentTripOptions || !currentTripOptions[idx]) return;
    
    if (typeof trackAnalyticsEvent === 'function') {
        const trip = currentTripOptions[idx];
        trackAnalyticsEvent('planner_trip_select', { 
            train: trip.train, 
            time: trip.depTime,
            type: trip.type
        });
    }

    plannerExpandedState.clear();
    renderSelectedTrip(document.getElementById('planner-results-list'), idx);
    startPlannerPulse(idx);
}

export function togglePlannerStops(id) {
    const el = document.getElementById(id);
    const btn = document.getElementById(`btn-${id}`);
    if (!el) return;

    el.classList.toggle('hidden');
    const isHidden = el.classList.contains('hidden');

    if (isHidden) plannerExpandedState.delete(id);
    else plannerExpandedState.add(id);

    if (btn) btn.textContent = isHidden ? 'Show all stops' : 'Hide stops';
}

export async function shareCurrentGrid() {
    if (typeof triggerHaptic === 'function') triggerHaptic(); 
    
    const handleCopySuccess = () => {
        if (typeof window !== 'undefined' && window.showToast) {
            window.showToast('Schedule link copied to clipboard!', 'success');
        } else {
            console.log('Schedule link copied to clipboard!');
        }
    };

    const state = window._gridShareState || {};
    const routeId = state.routeId || $currentRouteId.get();
    const dir = state.dir || 'A';
    const day = state.day || 'weekday';
    const shareUrl = buildRouteShareUrl({
        routeId,
        view: 'grid',
        dir,
        day,
        origin: 'https://nexttrain.co.za',
    });
    const data = { url: shareUrl };
    
    try {
        if (navigator.share) {
            await navigator.share(data);
            trackAnalyticsEvent('click_share', { location: 'grid_link', route_id: routeId || '' });
        } else {
            try {
                await navigator.clipboard.writeText(shareUrl);
                handleCopySuccess();
                trackAnalyticsEvent('click_share', { location: 'grid_link', route_id: routeId || '' });
            } catch {
                const textArea = document.createElement('textarea');
                textArea.value = shareUrl;
                document.body.appendChild(textArea);
                textArea.select();
                document.execCommand('copy');
                document.body.removeChild(textArea);
                handleCopySuccess();
                trackAnalyticsEvent('click_share', { location: 'grid_link', route_id: routeId || '' });
            }
        }
    } catch (e) {
        if (e?.name === 'AbortError') return;
        if (typeof window.showToast === 'function') {
            window.showToast('Could not share link.', 'error');
        }
    }
}

export function executeManualRollover(origin, dest) {
    if (typeof triggerHaptic === 'function') triggerHaptic();

    // Weekend / no-service sheets: land on the next weekday with trains, not
    // "tomorrow" (often still Saturday/Sunday), which re-shows the same error.
    const day = selectedPlannerDay || getCurrentDayType();
    const weekendish = day === 'saturday' || day === 'public_holiday' || day === 'sunday'
        || currentPlannerStatus === 'ERR_NO_SATURDAY_SERVICE';

    let rolloverOffset = 1;
    if (weekendish && typeof window.getLookaheadDayInfo === 'function') {
        // Keep dayType aligned with "today" so planUnifiedTrip does not treat
        // weekday as an explicit override (which freezes the search day).
        // Dropdowns update after results exist (syncPlannerDayControls).
        selectedPlannerDay = getCurrentDayType();
        if (selectedPlannerDay === 'sunday') selectedPlannerDay = 'weekday';
        if (typeof window !== 'undefined') window.selectedPlannerDay = selectedPlannerDay;
        for (let i = 1; i <= 7; i++) {
            const info = window.getLookaheadDayInfo(i);
            if (info && info.type === 'weekday') {
                rolloverOffset = i;
                break;
            }
        }
    }

    window._forceManualRollover = true;
    window._plannerRolloverOffset = rolloverOffset;
    executeTripPlan(origin, dest);
}

export function openFeedbackForNoServiceDay(origin, dest) {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    const dayLabel = plannerSearchDayLabel();
    const from = String(origin || '').replace(/ STATION/gi, '').trim();
    const to = String(dest || '').replace(/ STATION/gi, '').trim();
    const snippet = `${from} to ${to} on ${dayLabel}`;
    enterFeedbackReplyMode({
        label: 'Replying about this trip:',
        snippet,
        rawMsg: snippet,
        alertKind: 'planner',
        location: 'planner_no_service_reply',
    });
    setTimeout(() => {
        openFeedbackModal({ location: 'planner_no_service_reply', skipClear: true });
    }, 50);
}

export function openFeedbackForMissingRoute(origin, dest) {
    if (typeof triggerHaptic === 'function') triggerHaptic();
    openFeedbackModal({ location: 'planner_missing_route' });

    setTimeout(() => {
        const msgBox = document.getElementById('feedback-text') || document.querySelector('#feedback-modal textarea');
        if (msgBox instanceof HTMLTextAreaElement) {
            const contextStr = `[Failed Route Attempt: ${origin} to ${dest}]\n\nHello, I usually make this trip by...`;
            msgBox.value = contextStr;
            msgBox.focus();
        }
    }, 350); 
}

/** Open the trip planner on a quoted failed search and run it. */
export async function runQuotedPlannerTrip(origin, dest, dayType, region) {
    const day = ['weekday', 'saturday', 'sunday', 'public_holiday'].includes(dayType) ? dayType : '';
    if (day) {
        syncPlannerDayControls(day);
        const headerDayDisplay = document.getElementById('header-day-display');
        if (headerDayDisplay) {
            headerDayDisplay.textContent = day === 'weekday'
                ? 'Weekday'
                : (day === 'saturday' ? 'Saturday' : (day === 'sunday' ? 'Sunday' : 'Public Holiday'));
        }
    }
    if (typeof closeSmoothModal === 'function') {
        closeSmoothModal('notice-modal', true);
        closeSmoothModal('disruption-modal', true);
        closeSmoothModal('dev-modal', true);
    }
    try { history.replaceState({ view: 'home' }, '', '#home'); } catch { /* ignore */ }
    if (typeof switchTab === 'function') switchTab('trip-planner');
    const target = ['GP', 'WC', 'KZN', 'EC'].includes(String(region || '').toUpperCase())
        ? String(region).toUpperCase()
        : null;
    await restorePlannerSearch(origin, dest, target, { quiet: true });
}

export async function restorePlannerSearch(fullFrom, fullTo, region, opts = {}) {
    const fromSelect = document.getElementById('planner-from');
    const toSelect = document.getElementById('planner-to');
    const fromInput = document.getElementById('planner-from-search');
    const toInput = document.getElementById('planner-to-search');

    if (fromSelect && toSelect) {
        fromSelect.value = fullFrom;
        toSelect.value = fullTo;
        if (fromInput) {
            fromInput.value = plannerStationDisplayName(fullFrom);
            fromInput.dataset.resolvedValue = fullFrom;
        }
        if (toInput) {
            toInput.value = plannerStationDisplayName(fullTo);
            toInput.dataset.resolvedValue = fullTo;
        }

        if (!selectedPlannerDay) {
            selectedPlannerDay = getCurrentDayType();
        }

        const target = ['GP', 'WC', 'KZN', 'EC'].includes(String(region || '').toUpperCase())
            ? String(region).toUpperCase()
            : null;
        if (target && ($userRegion.get() || 'GP') !== target) {
            ensureRoutePinnedForRegion(target);
            try { await loadAllSchedules(true); } catch { /* still try the restore */ }
        }

        if (!opts.quiet && typeof showToast === 'function') showToast("Restored recent search", "info", 1000);

        if (!opts.quiet && typeof trackAnalyticsEvent === 'function') {
            trackAnalyticsEvent('planner_history_restore', { origin: fullFrom, destination: fullTo, region: target || '' });
        }

        // History is recorded when executeTripPlan starts (canonical names)
        executeTripPlan(fullFrom, fullTo);
    }
}

/** Empty Saturday grid → planner on Saturday, using this corridor's two ends. */
export async function planFromEmptyWeekendGrid(origin, dest, region) {
    const fromCanon = canonicalPlannerStation(origin) || origin;
    const toCanon = canonicalPlannerStation(dest) || dest;
    selectedPlannerDay = 'saturday';
    if (typeof window !== 'undefined') window.selectedPlannerDay = 'saturday';
    const mainDayDisplay = document.getElementById('main-day-display');
    if (mainDayDisplay) mainDayDisplay.textContent = plannerDayDisplayText('saturday');
    const headerDayDisplay = document.getElementById('header-day-display');
    if (headerDayDisplay) headerDayDisplay.textContent = 'Saturday';
    await restorePlannerSearch(fromCanon, toCanon, region, { quiet: true });
}

export function swapPlannerResults() {
    if (typeof window !== 'undefined') {
        if (window.__ntPlannerSwapBusy) return;
        window.__ntPlannerSwapBusy = true;
        setTimeout(() => { window.__ntPlannerSwapBusy = false; }, 0);
    }

    if (typeof triggerHaptic === 'function') triggerHaptic();

    const fromInput = document.getElementById('planner-from-search');
    const toInput = document.getElementById('planner-to-search');
    const fromSelect = document.getElementById('planner-from');
    const toSelect = document.getElementById('planner-to');

    if (!fromInput || !toInput) return;

    let preferredTime = null;
    if (typeof window._plannerCurrentTripIndex !== 'undefined' && typeof currentTripOptions !== 'undefined' && currentTripOptions.length > 0) {
        const selectedIdx = window._plannerCurrentTripIndex;
        if (currentTripOptions[selectedIdx]) {
            preferredTime = currentTripOptions[selectedIdx].depTime;
        }
    }

    // Snapshot both sides before any writes (avoids resolved-value amnesia).
    const tempFromText = fromInput.value;
    const tempToText = toInput.value;
    const tempFromResolved = fromInput.dataset.resolvedValue || '';
    const tempToResolved = toInput.dataset.resolvedValue || '';

    fromInput.value = tempToText;
    toInput.value = tempFromText;

    if (tempToResolved) fromInput.dataset.resolvedValue = tempToResolved;
    else delete fromInput.dataset.resolvedValue;

    if (tempFromResolved) toInput.dataset.resolvedValue = tempFromResolved;
    else delete toInput.dataset.resolvedValue;

    const resolvedFrom = resolveStationFromInput(fromInput);
    const resolvedTo = resolveStationFromInput(toInput);

    if (resolvedFrom) {
        fromInput.dataset.resolvedValue = resolvedFrom;
        fromInput.value = plannerStationDisplayName(resolvedFrom);
        if (fromSelect) {
            if (!fromSelect.querySelector(`option[value="${resolvedFrom}"]`)) fromSelect.appendChild(new Option(resolvedFrom, resolvedFrom));
            fromSelect.value = resolvedFrom;
        }
    } else {
        if (fromSelect) fromSelect.value = "";
    }

    if (resolvedTo) {
        toInput.dataset.resolvedValue = resolvedTo;
        toInput.value = plannerStationDisplayName(resolvedTo);
        if (toSelect) {
            if (!toSelect.querySelector(`option[value="${resolvedTo}"]`)) toSelect.appendChild(new Option(resolvedTo, resolvedTo));
            toSelect.value = resolvedTo;
        }
    } else {
        if (toSelect) toSelect.value = "";
    }

    const resultsSection = document.getElementById('planner-results-section');
    const isOnResultsScreen = resultsSection && !resultsSection.classList.contains('hidden');

    if (!resolvedFrom || !resolvedTo) {
        if (typeof showToast === 'function') showToast("Stations swapped. Please clarify names.", "warning");
        if (isOnResultsScreen) {
            hidePlannerResults();
        } else {
            if (fromSelect) fromSelect.dispatchEvent(new Event('change'));
            if (fromInput) fromInput.dispatchEvent(new Event('change'));
        }
        return; 
    }

    if (isOnResultsScreen) {
        if (typeof showToast === 'function') showToast("Reversing Direction...", "info", 1000);
        executeTripPlan(resolvedFrom, resolvedTo, preferredTime);
    } else {
        if (fromSelect) fromSelect.dispatchEvent(new Event('change'));
        if (fromInput) fromInput.dispatchEvent(new Event('change'));
    }
}

export function getPlanningDayLabel() {
    const holiday = getPlannerHolidayContext();
    if (holiday) {
        if (holiday.name) return holiday.name;
        return plannerHolidayFallbackLabel(holiday);
    }
    const day = selectedPlannerDay || getCurrentDayType();
    if (day === 'sunday') return "No Service";
    if (day === 'public_holiday') return "Public Holiday Schedule";
    if (day === 'saturday') return "Saturday Schedule";
    return "Weekday Schedule";
}

export function updatePlannerHeader(dayLabel, showShare = true) {
    const headerTitle = document.querySelector('#planner-results-section h4');
    const spacer = document.querySelector('#planner-results-section .planner-share-slot'); 
    
    if (headerTitle) {
        headerTitle.innerHTML = "";
        headerTitle.className = "m-0 justify-self-center flex items-center justify-center"; 
        
        const badge = document.createElement("div");
        badge.id = "planner-header-badge";
        badge.className = "relative text-xs font-bold rounded-full flex items-center transition-colors cursor-pointer group h-8"; 
        
        let selDay = selectedPlannerDay || getCurrentDayType();
        const holiday = getPlannerHolidayContext();
        const headerRegion = $userRegion.get() || 'GP';
        const dated = !!(selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate));
        let selText = selDay === 'weekday' ? 'Weekday Schedule'
            : (selDay === 'public_holiday' ? 'Public Holiday Schedule'
            : (selDay === 'saturday' ? 'Saturday Schedule'
            : (plannerActiveWeekday() === 0 ? 'Sunday' : 'No Service')));
        if (holiday) {
            selText = plannerHolidayDisplayLabel(holiday);
        } else if (dated) {
            const dateLabel = formatPlannerDateLabel(selectedPlannerDate);
            if (dateLabel) selText = dateLabel;
        }
        const daySelected = (day) => (!dated && selDay === day)
            ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400'
            : '';
        const customIso = selectedPlannerDate || rememberedPlannerDate || '';
        const customLabel = formatPlannerDateLabel(customIso) || 'Pick a date…';
        const customSelected = dated
            ? 'bg-blue-50 dark:bg-gray-700 text-blue-600 dark:text-blue-400'
            : '';
        const headerPubLi = headerRegion === 'WC'
            ? `<li onclick="if(typeof window._selectHeaderDay === 'function') window._selectHeaderDay(event, 'public_holiday', 'Public Holiday')" class="px-4 py-3 text-xs font-bold border-t border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${daySelected('public_holiday')}">Public Holiday</li>`
            : '';

        badge.innerHTML = `
            <div onclick="if(typeof window._toggleHeaderDayDropdown === 'function') window._toggleHeaderDayDropdown(event)" class="w-full h-full flex items-center justify-center px-2 relative min-w-[7.25rem]">
                <span id="header-day-display" class="truncate font-bold text-xs pr-1 whitespace-nowrap">${escapeHTML(selText)}</span>
                <svg id="header-day-chevron" class="w-3.5 h-3.5 shrink-0 transform transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                
                <ul id="header-day-list" class="absolute top-full left-1/2 -translate-x-1/2 mt-2 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl hidden flex-col overflow-y-auto max-h-[min(40vh,16rem)] custom-scrollbar z-[200] text-left">
                    <li onclick="if(typeof window._selectHeaderDay === 'function') window._selectHeaderDay(event, 'weekday', 'Weekday')" class="px-4 py-3 text-xs font-bold hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${daySelected('weekday')}">Weekday</li>
                    <li onclick="if(typeof window._selectHeaderDay === 'function') window._selectHeaderDay(event, 'saturday', 'Saturday')" class="px-4 py-3 text-xs font-bold border-t border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${daySelected('saturday')}">Saturday</li>
                    ${headerPubLi}
                    <li onclick="if(typeof window._selectHeaderDay === 'function') window._selectHeaderDay(event, 'sunday', 'Sunday')" class="px-4 py-3 text-xs font-bold border-t border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${daySelected('sunday')}">Sunday</li>
                    <li data-day="specific" onclick="if(typeof window._selectHeaderDay === 'function') window._selectHeaderDay(event, 'specific', 'Pick a date…')" class="px-4 py-3 text-xs font-bold border-t border-gray-100 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-700 cursor-pointer text-gray-700 dark:text-gray-200 transition-colors ${customSelected}">${escapeHTML(customLabel)}</li>
                </ul>
            </div>
        `;
        
        headerTitle.appendChild(badge);
        headerTitle.classList.remove('hidden');
    }

    if (spacer) {
        spacer.innerHTML = ""; 
        if (spacer instanceof HTMLElement) spacer.style.display = 'flex'; 
        
        if (showShare) {
            spacer.className = "planner-share-slot justify-self-end min-h-[32px] flex items-center justify-end"; 
            const shareBtn = document.createElement("button");
            shareBtn.type = "button";
            shareBtn.className = "inline-flex items-center text-xs font-bold rounded-full transition-colors group flex-none whitespace-nowrap focus:outline-none h-8";
            shareBtn.title = "Share Trip Plan";
            
            shareBtn.onclick = async () => {
                if (typeof triggerHaptic === 'function') triggerHaptic(); 
                
                const idx = typeof window !== 'undefined' && typeof window._plannerCurrentTripIndex !== 'undefined' ? window._plannerCurrentTripIndex : 0;
                const selectedTrip = currentTripOptions[idx] || currentTripOptions[0];
                let selectedTime = null;
                let fromStation = "";
                let toStation = "";
                
                if (selectedTrip) {
                     selectedTime = selectedTrip.depTime;
                     fromStation = (selectedTrip.from || "").replace(/ STATION/gi, '').trim();
                     toStation = (selectedTrip.to || "").replace(/ STATION/gi, '').trim();
                } else {
                     const fromSearchInput = document.getElementById('planner-from-search');
                     const toSearchInput = document.getElementById('planner-to-search');
                     fromStation = fromSearchInput ? fromSearchInput.value : "";
                     toStation = toSearchInput ? toSearchInput.value : "";
                }
                
                const safeTime = (selectedTime || "").trim();
                const safeDay = (selectedPlannerDay || "").trim();
                const safeRegion = $userRegion.get() || 'GP';
                
                const shareLink = buildPlannerShareUrl({
                    from: fromStation,
                    to: toStation,
                    time: safeTime,
                    day: safeDay,
                    region: safeRegion,
                    origin: 'https://nexttrain.co.za',
                    pathname: '/',
                });
                const data = { url: shareLink };
                
                const handleCopySuccess = () => {
                    if (typeof window !== 'undefined' && window.showToast) {
                        window.showToast('Link copied to clipboard!', 'success');
                    } else {
                        console.log('Link copied to clipboard!');
                    }
                };

                try { 
                    if (navigator.share) await navigator.share(data); 
                    else {
                        const textArea = document.createElement('textarea');
                        textArea.value = shareLink;
                        document.body.appendChild(textArea);
                        textArea.select();
                        document.execCommand('copy');
                        document.body.removeChild(textArea);
                        handleCopySuccess();
                    }
                } catch(e) {}
            };
            
            shareBtn.innerHTML = `
                Share
                <svg class="w-3.5 h-3.5 ml-1 transform transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"></path></svg>
            `;
            
            spacer.appendChild(shareBtn);
        } else {
            spacer.className = "planner-share-slot justify-self-end min-h-[32px] flex items-center justify-end invisible";
            spacer.innerHTML = `<div class="w-14" aria-hidden="true"></div>`;
        }
    }
}

/** Other regions: the festive sheet is still unconfirmed. Inclusive. */
const FESTIVE_SCHEDULE_START = '2026-12-21';
const FESTIVE_SCHEDULE_END = '2027-01-01';
/** Western Cape sheet attached for this window. Inclusive. */
const WC_FESTIVE_START = '2026-12-14';
const WC_FESTIVE_END = '2027-01-10';

function isoFromDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftIsoDate(iso, days) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + (Number(days) || 0));
    return isoFromDate(dt);
}

function isoInFestiveWindow(iso) {
    return !!iso && iso >= FESTIVE_SCHEDULE_START && iso <= FESTIVE_SCHEDULE_END;
}

function isoInWcFestiveWindow(iso) {
    return !!iso && iso >= WC_FESTIVE_START && iso <= WC_FESTIVE_END;
}

function tripIsWesternCape(trip) {
    return collectTripRoutes(trip).some((route) => route?.region === 'WC');
}

/** Calendar day the commuter asked for. A bare Weekday/Saturday pick is not a date. */
function plannerQueryIsoDate() {
    if (selectedPlannerDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedPlannerDate)) return selectedPlannerDate;
    if (selectedPlannerDay && selectedPlannerDay !== getCurrentDayType()) return '';
    try {
        if ($isSimMode.get() && simUsesSpecificDate()) {
            const dateInput = typeof document !== 'undefined' ? document.getElementById('sim-date') : null;
            if (dateInput instanceof HTMLInputElement && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value)) {
                return dateInput.value;
            }
        }
    } catch { /* ignore */ }
    if ($isSimMode.get()) return '';
    return isoFromDate(new Date());
}

function tripFestiveRegion(trip) {
    const route = collectTripRoutes(trip).find((item) => item?.region);
    return route?.region || $userRegion.get() || 'GP';
}

/** One day override on a trip. A named holiday beats the scaled-down sheet. */
function buildDayOverrideNotice(trip, holidayOpts) {
    const holiday = buildHolidayNoticeHtml(trip, holidayOpts);
    if (holiday) return holiday;
    return buildFestiveScheduleNotice(trip);
}

function buildFestiveScheduleNotice(trip) {
    const query = plannerQueryIsoDate();
    const presented = query ? shiftIsoDate(query, Number(trip?.dayOffset) || 0) : '';
    const region = tripFestiveRegion(trip);
    const mode = festiveBannerMode(region);
    if (mode === 'off') return '';
    const inWindow = mode === 'sheet'
        ? (isoInWcFestiveWindow(query) || isoInWcFestiveWindow(presented))
        : (isoInFestiveWindow(query) || isoInFestiveWindow(presented));
    if (!inWindow) return '';
    if (mode === 'sheet') {
        return buildPlannerNotice({
            tone: 'schedule',
            title: 'Cape Town festive sheet',
            bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Western Cape has a scaled-down sheet from 14 December 2026 to 10 January 2027.</p>
            <p>The trip below still uses the schedule on file.</p>`,
            icon: 'calendar',
        });
    }
    return buildPlannerNotice({
        tone: 'schedule',
        title: 'Festive schedule not confirmed',
        bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">This is not the confirmed festive timetable.</p>
            <p>This region does not have a festive sheet yet. The trip below still uses the schedule on file.</p>`,
        icon: 'calendar',
    });
}

onFestiveNoticeChange(() => {
    const container = document.getElementById('planner-results-list');
    if (!container || !currentTripOptions?.length) return;
    const selected = container.querySelector('[data-trip-index].is-on, [aria-selected="true"]');
    const index = Number(selected?.getAttribute('data-trip-index') || 0) || 0;
    renderTripResult(container, currentTripOptions, index);
});

export function renderTripResult(container, trips, selectedIndex = 0, isPartial = false) {
    const selectedTrip = trips[selectedIndex];
    if (!selectedTrip) return; 

    const dayLabel = getPlanningDayLabel();
    
    updatePlannerHeader(dayLabel, true);

    // One day override: the holiday sheet beats the scaled-down sheet.
    const leading = [buildDayOverrideNotice(selectedTrip)].filter(Boolean);
    container.innerHTML = PlannerRenderer.buildCard(selectedTrip, false, trips, selectedIndex, leading)
        + '<div id="planner-crowd-delay-slot"></div>';
    injectPlannerCrowdDelay(selectedTrip);
    scheduleFitPlannerNotices(container);
}

export function renderAllDepartedResult(container, trips, selectedIndex = 0) {
    const selectedTrip = trips[selectedIndex];
    if (!selectedTrip) return;

    const dayLabel = getPlanningDayLabel();
    updatePlannerHeader(dayLabel, true);

    const origin = (selectedTrip.from || "").replace(/ STATION/gi, '').trim();
    const dest = (selectedTrip.to || "").replace(/ STATION/gi, '').trim();
    const safeO = origin.replace(/'/g, "\\'");
    const safeD = dest.replace(/'/g, "\\'");

    const festiveNotice = buildDayOverrideNotice(selectedTrip);
    const departedNotice = buildPlannerNotice({
        tone: 'schedule',
        title: 'All trains departed',
        bodyHtml: `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">There are no more scheduled trains for today.</p>
            <p>Review past trips below, or check the next available schedule.</p>`,
        icon: 'moon',
        actionHtml: `<button type="button" onclick="executeManualRollover('${safeO}', '${safeD}')" class="planner-next-day-cta w-full nt-btn-primary focus:outline-none">
            See next available day
            <svg class="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>
        </button>`,
    });

    container.innerHTML = `
        ${stackPlannerNotices(festiveNotice, departedNotice)}
        ${PlannerRenderer.buildCard(selectedTrip, false, trips, selectedIndex)}
        <div id="planner-crowd-delay-slot"></div>
    `;
    injectPlannerCrowdDelay(selectedTrip);
    scheduleFitPlannerNotices(container);
}

/** Next-day trips after rollover — positive bridge, not a second "all departed" notice. */
export function renderNextDayResult(container, trips, selectedIndex = 0) {
    const selectedTrip = trips[selectedIndex];
    if (!selectedTrip) return;

    const festiveNotice = buildDayOverrideNotice(selectedTrip);
    syncPlannerDayControls(presentedPlannerDayType(selectedTrip));
    const dayLabel = getPlanningDayLabel();
    updatePlannerHeader(dayLabel, true);

    let bodyHtml = `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">${showingTrainsForLine(selectedTrip)}</p>`;
    if (selectedTrip.dayOffset > 1) {
        bodyHtml = `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">No valid connections found for tomorrow.</p>
            <p>${showingTrainsForLine(selectedTrip)}</p>`;
    }

    const scheduleNotice = buildPlannerNotice({
        tone: 'schedule',
        title: 'Next available day',
        bodyHtml,
        icon: 'calendar',
    });

    container.innerHTML = `
        ${stackPlannerNotices(festiveNotice, scheduleNotice)}
        ${PlannerRenderer.buildCard(selectedTrip, true, trips, selectedIndex)}
        <div id="planner-crowd-delay-slot"></div>
    `;
    injectPlannerCrowdDelay(selectedTrip);
    scheduleFitPlannerNotices(container);
}

/** @deprecated Use renderNextDayResult — kept for any external callers. */
export function renderNoMoreTrainsResult(container, trips, selectedIndex = 0, _title = 'No more trains today') {
    return renderNextDayResult(container, trips, selectedIndex);
}

export function renderSundayRolloverResult(container, trips, selectedIndex = 0) {
    const selectedTrip = trips[selectedIndex];
    if (!selectedTrip) return;

    const festiveNotice = buildDayOverrideNotice(selectedTrip, { absorbSunday: true });
    // Read the planned holiday before the day controls move to the next running day.
    const holiday = getPlannerHolidayContext();
    const plannedOnSunday = plannerActiveWeekday() === 0;
    const isHolidaySunday = !!(holiday && holiday.scheduleType === 'sunday');
    // Keep the planned holiday on the travel day and results header. Monday trips
    // are already named in the notice.
    if (!isHolidaySunday) syncPlannerDayControls(presentedPlannerDayType(selectedTrip));
    const dayLabel = getPlanningDayLabel();
    updatePlannerHeader(dayLabel, true);

    // Merge sunday-mapped holiday into this notice (no separate holiday banner).
    const holidayName = isHolidaySunday ? holiday.name : '';
    const rolloverTitle = holidayName
        || (isHolidaySunday ? plannerHolidayFallbackLabel(holiday) : (plannedOnSunday ? 'No Sunday Service' : 'No Service'));

    // No "tomorrow" line here. The next operating day is usually Monday when the planned day has no trains.
    let bodyHtml = isHolidaySunday
        ? plannerNoServiceHtml(holidayName ? escapeHTML(holidayName) : 'this day')
        : (plannedOnSunday
            ? `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">${plannerMetrorailLabel()} does not operate on Sundays.</p>`
            : plannerNoServiceHtml('this day'));
    bodyHtml += `<p>${showingTrainsForLine(selectedTrip)}</p>`;

    const sundayNotice = buildPlannerNotice({
        tone: 'schedule',
        title: rolloverTitle,
        bodyHtml,
        icon: 'calendar',
    });

    container.innerHTML = `
        ${stackPlannerNotices(festiveNotice, sundayNotice)}
        ${PlannerRenderer.buildCard(selectedTrip, true, trips, selectedIndex)}
        <div id="planner-crowd-delay-slot"></div>
    `;
    injectPlannerCrowdDelay(selectedTrip);
    scheduleFitPlannerNotices(container);
}

export function renderImpossibleTodayResult(container, trips, selectedIndex = 0) {
    const selectedTrip = trips[selectedIndex];
    if (!selectedTrip) return;

    const festiveNotice = buildDayOverrideNotice(selectedTrip, { absorbSunday: true });
    syncPlannerDayControls(presentedPlannerDayType(selectedTrip));
    const dayLabel = getPlanningDayLabel();
    updatePlannerHeader(dayLabel, true);
    
    let bodyHtml = `<p class="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">Today's limited schedule does not support this exact route.</p>`;
    if (selectedTrip.dayOffset > 1) {
        bodyHtml += `<p>No valid connections were found for tomorrow.</p>`;
    }
    bodyHtml += `<p>${showingTrainsForLine(selectedTrip)}</p>`;

    const unavailableNotice = buildPlannerNotice({
        tone: 'schedule',
        title: 'Route unavailable today',
        bodyHtml,
        icon: 'calendar',
    });

    container.innerHTML = `
        ${stackPlannerNotices(festiveNotice, unavailableNotice)}
        ${PlannerRenderer.buildCard(selectedTrip, true, trips, selectedIndex)}
        <div id="planner-crowd-delay-slot"></div>
    `;
    injectPlannerCrowdDelay(selectedTrip);
    scheduleFitPlannerNotices(container);
}

export function renderErrorCard(title, message, actionHtml = "", tone = 'warn') {
    const tones = {
        danger: {
            notice: 'critical',
            title: 'text-red-800 dark:text-red-400',
            icon: 'text-red-500',
        },
        warn: {
            notice: 'warning',
            title: 'text-amber-900 dark:text-amber-400',
            icon: 'text-amber-500',
        },
        info: {
            notice: 'schedule',
            title: 'text-blue-900 dark:text-blue-400',
            icon: 'text-blue-500',
        },
    };
    const t = tones[tone] || tones.warn;
    const iconSvg = `<svg class="w-6 h-6 ${t.icon}" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
    return `
        <div class="planner-notice planner-notice-${t.notice} p-4 mb-3 text-left">
            <div class="flex items-start justify-between gap-3 mb-2">
                <h3 class="font-bold text-lg leading-tight ${t.title}">${title}</h3>
                <div class="shrink-0 mt-0.5">${iconSvg}</div>
            </div>
            <div class="pt-1">
                ${message}
            </div>
            <div class="mt-4 space-y-0">
                ${actionHtml}
            </div>
        </div>
    `;
}