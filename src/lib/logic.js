/**
 * METRORAIL NEXT TRAIN LOGIC (V8_08.05 - Astro MPA Migration)
 * -----------------------------------------------------------
 * This module manages Data Fetching, Caching (IndexedDB), and Synchronization.
 * It has been migrated to use Nano Stores for global state persistence.
 */

import { 
    $userRegion, $currentRouteId, $userProfile, $fullDatabase, $schedules, 
    $globalStationIndex, $masterStationList, $ghostStationList, $globalExclusions, $globalDisruptions,
    $opsOverlaysReady,
    $isOffline, $isSimMode, $simTime 
} from '../store.js';

import { 
    ROUTES, SPECIAL_DATES, HOLIDAY_NAMES, SATURDAY_PLACEHOLDER_ROUTES, PIPELINE_SOURCES, FIREBASE_BASE_URL, 
    DYNAMIC_BASE_URL, REGIONS, REFRESH_CONFIG, FARE_CONFIG, DEFAULT_EXCLUSIONS, withBase,
    CACHE_EDGE_URL, CACHE_WORKER_DEV_URL,
} from './config.js';

import { 
    normalizeStationName, timeToSeconds, formatTimeDisplay, safeStorage, 
    getDistanceFromLatLonInKm,     resolveOperatingDayType, routeSheetKeyForDay,
    simUsesSpecificDate, isRealTime, usesSaturdayScheduleSheet, resolveScheduleSheetFamily,
    pruneExclusionsTree, readCachedExclusions, writeCachedExclusions,
    KILLSWITCH_APPLIED_KEY, KILLSWITCH_PENDING_KEY,
    newestUnappliedKillswitchTimestamp, shouldSeedFreshKillswitch, createAsyncMutex, flattenPublicHolidays,
    parseStationLatLon, coordsFromTimetableSheets
} from './utils.js';
import { showToast, hideOfflineChrome, scheduleOfflineChrome, openSmoothModal, closeSmoothModal, nudgeHomeAutoNotices } from './ui.js';
import { roleForHost, plainJobForUrl } from './log-scrub.js';
import { loadHolidayApprovals, resolveHolidayDayType } from './holiday-approvals.js';
import {
    fetchScheduleOverride,
    resolveDayTypeWithOverride,
    maybePromptScheduleOverride,
    appliedScheduleOverrideNote,
} from './schedule-override.js';
import {
    getGridOrderManifest,
    setRuntimeGridOrderConfig,
} from './grid-order.js';
import { recordRouteScheduleRevision } from './schedule-revision.js';
import {
    extraSheetKey,
    fetchRouteSheets,
    setRouteSheetAsOfReader,
    setRouteSheetDatabaseReader,
    effectiveRouteSheetMode,
    routeSheetNote,
    sundaySheetAsOf,
    periodSheetReady,
    tempSheetReady,
} from './route-sheets.js';
import { fetchFestiveNotice } from './festive-notice.js';
import { applyMapStationOverrides, fetchMapStationOverrides, readSavedMapStations } from './map-overrides.js';
import { canonicalStationPin } from './station-pins.js';

setRouteSheetDatabaseReader(() => $fullDatabase.get());
setRouteSheetAsOfReader(() => {
    if (typeof document === 'undefined') return null;
    const simActive = $isSimMode.get() || (typeof window !== 'undefined' && !!window.isSimMode);
    if (!simActive || !simUsesSpecificDate()) return null;
    const input = document.getElementById('sim-date');
    const value = input instanceof HTMLInputElement ? input.value : '';
    return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null;
});

// --- MODULE STATE VARIABLES ---
export let regionCheckPromise = Promise.resolve();
export let allStations = []; 
export let currentTime = null;
export let currentDayType = 'weekday'; 
export let currentDayIndex = 0; 
export let currentScheduleData = {};

function saturdaySheetHasTimes(schedule) {
    if (!schedule?.rows?.length || !Array.isArray(schedule.headers)) return false;
    const stationCol = schedule.stationColumnName || 'STATION';
    const trainCols = schedule.headers.filter((h) => h && h !== stationCol && h !== 'STATION' && h !== 'COORDINATES' && h !== 'KM_MARK' && h !== 'row_index');
    if (trainCols.length === 0) return false;
    return schedule.rows.some((row) => trainCols.some((col) => isRealTime(row[col])));
}

/** True when the pinned route has no Saturday times. Known empty corridors count before sheets arrive. */
function currentRouteSaturdayClosed() {
    const s = $schedules.get() || {};
    const hasSheets = ('saturday_to_a' in s) || ('saturday_to_b' in s);
    if (!hasSheets) {
        const id = $currentRouteId.get();
        return !!(id && SATURDAY_PLACEHOLDER_ROUTES.includes(id));
    }
    return !saturdaySheetHasTimes(s.saturday_to_a) && !saturdaySheetHasTimes(s.saturday_to_b);
}

function savedRegionCode() {
    try {
        const saved = safeStorage.getItem('userRegion');
        if (['GP', 'WC', 'KZN', 'EC'].includes(saved)) return saved;
    } catch { /* ignore */ }
    return '';
}

/** GP route stays on the GP holiday line even if the region atom has not settled. */
function headerRegion(opts = {}) {
    const routeId = $currentRouteId.get();
    const routeRegion = routeId && ROUTES[routeId]?.region;
    if (['GP', 'WC', 'KZN', 'EC'].includes(routeRegion)) return routeRegion;
    return opts.region || $userRegion.get() || savedRegionCode() || 'GP';
}

/**
 * Holiday key for the chip. A bare paint (no dateKey arg) uses today, or the
 * pinned sim date. A generic Weekday/Sat/Sun sim keeps dateKey null.
 */
function headerDateParts(opts = {}) {
    if (Object.prototype.hasOwnProperty.call(opts, 'dateKey')) {
        const calendarDay = Number.isFinite(opts.calendarDay) ? opts.calendarDay : currentDayIndex;
        return { calendarDay, dateKey: opts.dateKey || null, year: opts.year || new Date().getFullYear() };
    }
    const simActive = $isSimMode.get() || (typeof window !== 'undefined' && !!window.isSimMode);
    if (simActive && !simUsesSpecificDate()) {
        const idx = (typeof window !== 'undefined' && window.__ntSimDayIndex != null)
            ? Number(window.__ntSimDayIndex)
            : currentDayIndex;
        return { calendarDay: Number.isFinite(idx) ? idx : currentDayIndex, dateKey: null, year: new Date().getFullYear() };
    }
    let dateToCheck = new Date();
    if (simActive && simUsesSpecificDate() && typeof document !== 'undefined') {
        const dateInput = document.getElementById('sim-date');
        if (dateInput instanceof HTMLInputElement && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.value || '')) {
            const parts = dateInput.value.split('-').map(Number);
            dateToCheck = new Date(parts[0], parts[1] - 1, parts[2]);
        }
    }
    const dateKey = `${String(dateToCheck.getMonth() + 1).padStart(2, '0')}-${String(dateToCheck.getDate()).padStart(2, '0')}`;
    return { calendarDay: dateToCheck.getDay(), dateKey, year: dateToCheck.getFullYear() };
}

let headerDayNote = {
    title: 'Schedule',
    body: 'Weekday trains are running on this line today.',
};

function lineServiceName(routeId) {
    return String(ROUTES[routeId]?.name || '').replace(/\s*↔\s*/g, ' <-> ').trim();
}

function noServiceBody(routeId) {
    const name = lineServiceName(routeId);
    return name ? `${name} has no service today.` : 'This line has no service today.';
}

function saturdayClosedBody(routeId) {
    return noServiceBody(routeId);
}

function scheduleDayKicker(holidayName) {
    const holiday = String(holidayName || '').trim();
    return holiday ? `${holiday} Schedule` : "Today's schedule";
}

/** Name the sheet the board is actually using, including festive and temporary. */
export function headerScheduleTypeLabel(route, dayType, asOf, fallback) {
    const dayWord = dayType === 'saturday' ? 'Saturday'
        : (dayType === 'sunday' ? 'Sunday'
        : (dayType === 'public_holiday' ? 'Public Holiday' : 'Weekday'));
    if (route && tempSheetReady(route, asOf)) return `Temporary ${dayWord} Schedule`;
    const period = route ? periodSheetReady(route, asOf) : '';
    if (period === 'scaled') return `Festive ${dayWord} Schedule`;
    if (period === 'sat') return 'Saturday Schedule';
    if (period === 'sun') return 'Sunday Schedule';
    if (period === 'pub') return 'Public Holiday Schedule';
    if (period === 'weekday') return 'Weekday Schedule';
    return fallback;
}

/** Copy for the day-line button. An applied admin force uses that message. */
export function describeHeaderDayNote({
    dayType = 'weekday',
    region = 'GP',
    routeId = '',
    holidayName = '',
    holidayType = null,
    satClosed = false,
    override = null,
    sheetNote = null,
} = {}) {
    const holiday = String(holidayName || '').trim();
    const kicker = scheduleDayKicker(holiday);
    if (sheetNote?.title || sheetNote?.body) {
        return {
            kicker,
            title: String(sheetNote.title || '').trim() || 'Schedule',
            body: String(sheetNote.body || '').trim() || 'This line is using a different timetable today.',
        };
    }
    if (override?.title || override?.body) {
        return {
            kicker,
            title: String(override.title || '').trim() || 'Schedule update',
            body: String(override.body || '').trim() || 'Our team has set this line to the weekday timetable.',
        };
    }
    if (dayType === 'sunday') {
        return { kicker, title: 'No Service', body: noServiceBody(routeId) };
    }
    const publicHoliday = holidayType === 'public_holiday' || holidayType === 'saturday' || dayType === 'public_holiday';
    if (satClosed) {
        return { kicker, title: 'No Service', body: saturdayClosedBody(routeId) };
    }
    if (publicHoliday) {
        const sheet = resolveScheduleSheetFamily(dayType === 'public_holiday' ? 'public_holiday' : 'saturday', region);
        const using = sheet === 'public_holiday'
            ? 'The Western Cape uses its Public Holiday Schedule today.'
            : 'This public holiday uses the Saturday Schedule.';
        return {
            kicker,
            title: sheet === 'public_holiday' ? 'Public Holiday Schedule' : 'Saturday Schedule',
            body: holiday ? `${holiday}. ${using}` : using,
        };
    }
    if (dayType === 'saturday') {
        const running = 'Saturday trains are running on this line today.';
        const title = sheetNote?.title || holiday || 'Saturday Schedule';
        return { kicker, title, body: holiday ? `${holiday}. ${running}` : running };
    }
    const running = 'Weekday trains are running on this line today.';
    const title = sheetNote?.title || holiday || 'Weekday Schedule';
    return { kicker, title, body: holiday ? `${holiday}. ${running}` : running };
}

function openHeaderDayNote() {
    const kicker = document.getElementById('schedule-day-kicker');
    const titleEl = document.getElementById('schedule-day-title');
    const bodyEl = document.getElementById('schedule-day-body');
    if (kicker) kicker.textContent = headerDayNote.kicker || "Today's schedule";
    if (titleEl) titleEl.textContent = headerDayNote.title || 'Schedule';
    if (bodyEl) bodyEl.textContent = headerDayNote.body || '';
    const ok = document.getElementById('schedule-day-ok');
    if (ok && ok.getAttribute('data-day-ok') !== '1') {
        ok.setAttribute('data-day-ok', '1');
        ok.addEventListener('click', () => closeSmoothModal('schedule-day-modal'));
    }
    openSmoothModal('schedule-day-modal');
}

/**
 * Header day chip. Sunday with no Sunday times is No Service. Saturday / GP-holiday shows
 * red No Service when the pinned route has no Saturday times in either direction.
 */
export function paintHeaderDayLabel(opts = {}) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('current-day');
    if (!el) return;
    const region = headerRegion(opts);
    const { calendarDay: day, dateKey, year } = headerDateParts(opts);
    const holidayType = dateKey
        ? (resolveHolidayDayType(dateKey, region, year) || SPECIAL_DATES[dateKey] || null)
        : null;
    let dayType = resolveOperatingDayType(day, holidayType, region);
    dayType = resolveDayTypeWithOverride(dayType, region);
    currentDayType = dayType;
    currentDayIndex = day;
    if (typeof window !== 'undefined') {
        window.currentDayType = currentDayType;
        window.currentDayIndex = currentDayIndex;
    }
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const noSatOnRoute = opts.noSaturdayOnRoute != null ? !!opts.noSaturdayOnRoute : currentRouteSaturdayClosed();
    const satClosed = usesSaturdayScheduleSheet(dayType, region) && noSatOnRoute;
    const pinnedRoute = ROUTES[$currentRouteId.get()] || null;
    let sheetAsOf = (dateKey && year) ? `${year}-${dateKey}` : null;
    if (dayType === 'sunday' && day !== 0 && holidayType !== 'sunday') sheetAsOf = null;
    const sheetMode = effectiveRouteSheetMode(pinnedRoute, dayType, sheetAsOf);
    const sheetNote = routeSheetNote(pinnedRoute, dayType, sheetAsOf);

    let noService = dayType === 'sunday' || satClosed;
    if (sheetMode === 'special' || sheetMode === 'sunday') noService = false;
    const overrideNote = appliedScheduleOverrideNote(region);
    const overrideDayName = String(overrideNote?.title || '').trim();
    let displayType = dayType === 'sunday' ? 'No Service'
        : (dayType === 'public_holiday' ? 'Public Holiday Schedule'
        : (dayType === 'saturday' ? 'Saturday Schedule' : 'Weekday Schedule'));
    if (dateKey && HOLIDAY_NAMES[dateKey]) {
        displayType = dayType === 'sunday'
            ? `${HOLIDAY_NAMES[dateKey]} · No Service`
            : (dayType === 'public_holiday'
                ? `${HOLIDAY_NAMES[dateKey]} · Public Holiday Schedule`
                : (dayType === 'saturday'
                    ? `${HOLIDAY_NAMES[dateKey]} · Saturday Schedule`
                    : `${HOLIDAY_NAMES[dateKey]} · Weekday Schedule`));
    }
    // Forced schedule title becomes the day name chip (e.g. Election Day).
    if (overrideDayName && !noService) {
        displayType = overrideDayName;
    }
    if (satClosed && dayType !== 'sunday') {
        displayType = (dateKey && HOLIDAY_NAMES[dateKey])
            ? `${HOLIDAY_NAMES[dateKey]} · No Service`
            : (overrideDayName ? `${overrideDayName} · No Service` : 'No Service');
    }
    if (sheetMode === 'special' || sheetMode === 'sunday') {
        displayType = String(sheetNote?.title || '').trim()
            || (sheetMode === 'special' ? 'Special' : 'Sunday Schedule');
    } else if (!noService && !overrideDayName) {
        const sheetLabel = headerScheduleTypeLabel(pinnedRoute, dayType, sheetAsOf, '');
        if (sheetLabel) {
            displayType = (dateKey && HOLIDAY_NAMES[dateKey])
                ? `${HOLIDAY_NAMES[dateKey]} · ${sheetLabel}`
                : sheetLabel;
        }
    }
    const typeClass = noService
        ? 'font-bold text-red-600 dark:text-red-400'
        : 'font-bold text-blue-600 dark:text-blue-400';
    el.classList.toggle('nt-day-quiet', noService);
    const html = `${dayNames[day] || ''}<span class="${typeClass}">${displayType}</span>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    const holidayName = dateKey && HOLIDAY_NAMES[dateKey] ? HOLIDAY_NAMES[dateKey] : '';
    headerDayNote = describeHeaderDayNote({
        dayType,
        region,
        routeId: $currentRouteId.get() || '',
        holidayName,
        holidayType,
        satClosed,
        override: overrideNote,
        sheetNote: sheetNote || ((displayType.includes('Festive') || displayType.includes('Temporary'))
            ? {
                title: displayType,
                body: displayType.includes('Temporary')
                    ? 'This line is using its temporary timetable today.'
                    : 'This line is using the festive timetable today.',
            }
            : null),
    });
    fitHeaderDayLabel();
    bindHeaderDayFit();
}

let headerDayFit = null;

/** Fit #current-day to the Next Train title width. Keep the old subtitle face. */
export function fitHeaderDayLabel() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('current-day');
    const title = document.getElementById('app-title');
    if (!el) return;
    const sm = typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches;
    const basePx = sm ? 12 : 11;
    const maxPx = sm ? 13 : 12;
    const minPx = 10;
    const titleW = title ? title.scrollWidth : 0;
    const avail = titleW > 8 ? titleW : (el.closest('.header-brand-block')?.clientWidth || 0);
    // updateTime() lands here every second and the header ResizeObserver on
    // every resize. The search below forces a layout per step, so skip it
    // while the label, its rendered width (pack, font) and the title are
    // where the last fit left them.
    const last = headerDayFit;
    if (last && last.el === el && last.sm === sm && last.avail === avail
        && last.html === el.innerHTML && last.fontSize === el.style.fontSize
        && last.width === el.scrollWidth) {
        return;
    }
    el.style.whiteSpace = 'nowrap';
    el.style.maxWidth = 'none';
    el.style.display = 'inline-block';
    el.style.boxSizing = 'border-box';
    el.style.fontWeight = '';
    el.style.color = '';
    if (avail < 16) {
        el.style.fontSize = `${basePx}px`;
        headerDayFit = null;
        return;
    }
    let lo = minPx;
    let hi = maxPx;
    let best = minPx;
    // Eight halvings of the 10–13px range settle within 0.012px of font size.
    for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        el.style.fontSize = `${mid}px`;
        if (el.scrollWidth <= avail + 0.75) {
            best = mid;
            lo = mid;
        } else {
            hi = mid;
        }
    }
    el.style.fontSize = `${Math.max(minPx, Math.min(best, maxPx))}px`;
    headerDayFit = { el, sm, avail, html: el.innerHTML, fontSize: el.style.fontSize, width: el.scrollWidth };
}

function bindHeaderDayFit() {
    if (typeof window === 'undefined' || window.__ntHeaderDayFitBound) return;
    window.__ntHeaderDayFitBound = true;
    const run = () => fitHeaderDayLabel();
    window.addEventListener('resize', run, { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(run, 80));
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', run, { passive: true });
    }
    if (typeof ResizeObserver !== 'undefined') {
        const header = document.getElementById('app-header');
        if (header) new ResizeObserver(run).observe(header);
    }
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(run).catch(() => {});
    }
    if (document.fonts && typeof document.fonts.addEventListener === 'function') {
        document.fonts.addEventListener('loadingdone', run);
    }
}

if (typeof window !== 'undefined') {
    window.paintHeaderDayLabel = paintHeaderDayLabel;
    window.openHeaderDayNote = openHeaderDayNote;
    window.fitHeaderDayLabel = fitHeaderDayLabel;
}

export let refreshTimer = null;
export let lastTrackedOD = null; 
export let memoryFallbackCache = {}; 
export let lastRenderedMinute = -1;
export let scheduleAbortController = null; 
export let regionSwapGeneration = 0;
export let isLieFi = false;
export let _networkStruggleCount = 0;
let _lastSlowNetworkToastTime = 0;
let _reachabilityProbed = false;
/** Cache-worker origin chosen by the last probe. Empty until the probe, then the schedule read still tries the edge. */
let preferredCacheBaseUrl = '';
/** A dead workers.dev host must not stall the schedule read. */
/**
 * The probe must be a file the edge already caches. config/maintenance.json
 * is uncached, so that probe waited on Firebase and a slow read looked like
 * a dead edge. The phone then downloaded the timetable from Firebase.
 */
const CACHE_EDGE_PROBE_PATH = 'schedules/easterncape.json';
const CACHE_EDGE_PROBE_MS = 3000;
/** Share one in-flight schedule load so board+planner do not abort-restart each other. */
let loadAllSchedulesInFlight = null;
let loadAllSchedulesInFlightKey = '';
/** Client-side overlay stamps — skip re-downloading exclusions/disruptions when fresh. */
/** Match the 20-minute board refresh. An open phone must not re-read these all day. */
const OVERLAY_TTL_MS = 20 * 60 * 1000;
const CONFIG_BURST_MS = 20 * 60 * 1000;
let exclusionsOverlayAt = 0;
let exclusionsOverlayBucket = '';
let disruptionsOverlayAt = 0;
let disruptionsOverlayBucket = '';
const configBurstAtByRegion = new Map();
let schedulePaintMs = 0;
let scheduleLoadStartedAt = 0;

/** Banner/toast only after this much of the current visible session. */
const STRUGGLE_UI_MIN_MS = 15_000;
let _struggleClockStartedAt = 0;
let _pendingStruggleReason = null;
let _struggleUiTimer = null;
let _struggleVisibilityBound = false;

const REGION_DISPLAY_NAMES = { 'GP': 'Gauteng', 'WC': 'Western Cape', 'KZN': 'KwaZulu-Natal', 'EC': 'Eastern Cape' };

function noteStruggleAttempt() {
    bindStruggleVisibilityListener();
    if (!_struggleClockStartedAt) _struggleClockStartedAt = Date.now();
}

function clearStruggleClock() {
    _struggleClockStartedAt = 0;
    _pendingStruggleReason = null;
    if (_struggleUiTimer) {
        clearTimeout(_struggleUiTimer);
        _struggleUiTimer = null;
    }
}

function isActiveForegroundSession() {
    return typeof document !== 'undefined' && document.visibilityState === 'visible';
}

function struggleElapsedOk() {
    return !!_struggleClockStartedAt && (Date.now() - _struggleClockStartedAt >= STRUGGLE_UI_MIN_MS);
}

function bindStruggleVisibilityListener() {
    if (_struggleVisibilityBound || typeof document === 'undefined') return;
    _struggleVisibilityBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            try { hideOfflineChrome(); } catch { /* ignore */ }
            clearStruggleClock();
            return;
        }
        clearStruggleClock();
        scheduleOfflineChrome();
    });
}

function scheduleStruggleUiFlush() {
    bindStruggleVisibilityListener();
    if (_struggleUiTimer) return;
    const tick = () => {
        _struggleUiTimer = null;
        if (!_pendingStruggleReason) return;
        if (!isActiveForegroundSession()) return;
        if (!struggleElapsedOk()) {
            const wait = Math.max(400, STRUGGLE_UI_MIN_MS - (Date.now() - _struggleClockStartedAt));
            _struggleUiTimer = setTimeout(tick, wait);
            return;
        }
        const reason = _pendingStruggleReason;
        _pendingStruggleReason = null;
        paintConnectionStruggleUi(reason);
    };
    const wait = _struggleClockStartedAt
        ? Math.max(400, STRUGGLE_UI_MIN_MS - (Date.now() - _struggleClockStartedAt))
        : STRUGGLE_UI_MIN_MS;
    _struggleUiTimer = setTimeout(tick, wait);
}

function paintConnectionStruggleUi(reason = 'offline') {
    if (typeof document === 'undefined') return;

    // Network guards for non-offline reasons — no banner / toast chrome.
    // Product: only the true-offline dock (above the bottom nav) is shown.
    if (reason !== 'offline') {
        if (reason === 'liefi') isLieFi = true;
        return;
    }

    isLieFi = true;
    try { $isOffline.set(true); } catch { /* ignore */ }

    if (typeof window.clearMaintenanceBanner === 'function') {
        try { window.clearMaintenanceBanner(); } catch { /* ignore */ }
    }

    scheduleOfflineChrome();
}

/**
 * Offline chrome only (banner + toast). Weak / Lie-Fi still arm network guards
 * via isLieFi / captive modal, but do not paint alternate banners.
 * Banner + toast only after 15s of this visible session, and only while the tab is foreground.
 * @param {'offline'|'liefi'|'weak'|'slow_boot'} reason
 */
export function engageConnectionStruggleUi(reason = 'offline') {
    if (typeof document === 'undefined') return;
    noteStruggleAttempt();

    // Non-offline: apply guards immediately; never queue slow/usable banners
    if (reason !== 'offline') {
        if (reason === 'liefi') isLieFi = true;
        return;
    }

    bindStruggleVisibilityListener();

    if (!isActiveForegroundSession() || !struggleElapsedOk()) {
        _pendingStruggleReason = reason;
        scheduleStruggleUiFlush();
        return;
    }

    _pendingStruggleReason = null;
    paintConnectionStruggleUi(reason);
}

/**
 * Active reachability probe (does not trust navigator.onLine).
 * Uses the Cloudflare schedule edge (NetworkOnly in SW) so a cached SW shell
 * cannot fake success.
 * @returns {Promise<'ok'|'offline'|'captive'|'timeout'>}
 */
/** Stable blackbox prefix (ASCII, under the 240-char line cap). */
function traceLine(level, line) {
    try {
        if (typeof window !== 'undefined' && typeof window.ntTrace === 'function') {
            window.ntTrace(level, line);
            return;
        }
        if (level === 'warn') console.warn(line);
        else if (level === 'error') console.error(line);
        else console.log(line);
    } catch { /* ignore */ }
}

/** Survives production drop_console. The inline ntTrace writes DevTools and the black box. */
function waterfallLog(msg) {
    traceLine('log', `NT Waterfall: ${msg}`);
}

function waterfallWarn(msg) {
    traceLine('warn', `NT Waterfall: ${msg}`);
}

function shortHost(url) {
    if (!url || url === 'skipped') return 'skipped';
    try {
        const parsed = new URL(url, 'https://nexttrain.local');
        if ((parsed.hostname === 'nexttrain.co.za' || parsed.hostname === 'www.nexttrain.co.za') && parsed.pathname.includes('/data/')) {
            return 'timetable copy';
        }
        return roleForHost(parsed.hostname);
    } catch { return 'network'; }
}

/** Plain job name. No host, no path, no query, no token. */
function netLabel(url) {
    return plainJobForUrl(url);
}

/** Failure text for the black box. Never the thrown message: that can carry the request address. */
function safeNetReason(error, timedOut, timeoutMs, elapsed) {
    if (timedOut) {
        if (elapsed > timeoutMs + 1500) return `paused timer woke after ${elapsed}ms (limit ${timeoutMs}ms)`;
        return `timeout ${timeoutMs}ms`;
    }
    const name = String(error?.name || '');
    const message = String(error?.message || '');
    if (name === 'AbortError') return 'cancelled';
    if (name === 'TimeoutError' || /timeout/i.test(message)) return 'timeout';
    if (/respondWith|no-response/i.test(message)) return 'service worker did not answer';
    if (/failed to fetch|load failed|networkerror|network error/i.test(message)) return 'no response';
    if (/^HTTP \d+$/.test(message)) return message;
    return 'no response';
}

function safeErrorText(error) {
    const message = String(error?.message || error?.name || 'error').replace(/\s+/g, ' ').trim();
    if (!message || /https?:\/\/|firebaseio\.com|workers\.dev|jsdelivr|eyJ/i.test(message)) {
        return safeNetReason(error, false, 0, 0);
    }
    return message.slice(0, 80);
}

/** Public hosts used when navigator.onLine lies (campus Wi‑Fi / captive radios). */
function reachabilityFallbackUrls(stamp = Date.now()) {
    return [
        `${CACHE_EDGE_URL}${CACHE_EDGE_PROBE_PATH}?probe=${stamp}`,
        `${CACHE_WORKER_DEV_URL}${CACHE_EDGE_PROBE_PATH}?probe=${stamp}`,
        `${FIREBASE_BASE_URL}.json?shallow=true&probe=${stamp}`,
        `https://nexttrain.co.za/app-version.json?probe=${stamp}`,
    ];
}

function isCacheProbeUrl(url) {
    return url.includes('cache.nexttrain.co.za') || url.includes('.workers.dev');
}

function isPublicProbeUrl(url) {
    return url.includes('firebaseio.com') || url.includes('jsdelivr.net') || url.includes('://nexttrain.co.za/') || url.includes('://www.nexttrain.co.za/');
}

async function fetchReachabilityProbe(url, timeoutMs, parentSignal) {
    const controller = new AbortController();
    let abortReason = '';
    const timer = setTimeout(() => {
        abortReason = abortReason || 'timeout';
        controller.abort();
    }, timeoutMs);
    const onParent = () => {
        abortReason = 'cancelled';
        controller.abort();
    };
    if (parentSignal) {
        if (parentSignal.aborted) onParent();
        else parentSignal.addEventListener('abort', onParent, { once: true });
    }
    try {
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        return { res, abortReason };
    } catch (err) {
        if (err && typeof err === 'object') err.ntAbortReason = abortReason;
        throw err;
    } finally {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', onParent);
    }
}

async function settleReachabilityProbe(url, timeoutMs, parentSignal) {
    try {
        const { res, abortReason } = await fetchReachabilityProbe(url, timeoutMs, parentSignal);
        const ct = res.headers.get('content-type') || '';
        const html = res.ok && ct.includes('text/html');
        return { url, res, html, answered: true, httpOk: res.ok && !html, abortReason };
    } catch (err) {
        return {
            url,
            res: null,
            html: false,
            answered: false,
            httpOk: false,
            err,
            abortReason: err?.ntAbortReason || '',
        };
    }
}

/**
 * Campus Wi-Fi often blackholes *.workers.dev. Firebase or the live site answering
 * is enough to continue. cache.nexttrain.co.za wins over workers.dev when both
 * return JSON. A host that never answers is not used for the schedule read.
 */
function classifyReachability(results, onLine) {
    let sawHtml = false;
    let sawJson = false;
    let publicAnswered = false;
    let customOk = false;
    let workersOk = false;
    for (const result of results) {
        if (!result?.answered) continue;
        if (result.html) sawHtml = true;
        if (result.httpOk) sawJson = true;
        if (isPublicProbeUrl(result.url) && !result.html) publicAnswered = true;
        if (result.httpOk && result.url.includes('cache.nexttrain.co.za')) customOk = true;
        if (result.httpOk && result.url.includes('.workers.dev')) workersOk = true;
    }
    preferredCacheBaseUrl = customOk ? CACHE_EDGE_URL : (workersOk ? CACHE_WORKER_DEV_URL : '');
    if (sawHtml && !sawJson && !publicAnswered) return 'captive';
    if (preferredCacheBaseUrl) return 'ok';
    if (publicAnswered || sawJson) return 'timeout';
    if (!onLine) return 'offline';
    return 'timeout';
}

export async function probeReachability(timeoutMs = 3500) {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'ok';
    preferredCacheBaseUrl = '';
    const onLine = navigator.onLine;
    const stamp = Date.now();
    const urls = reachabilityFallbackUrls(stamp);
    const cacheTimeout = Math.min(timeoutMs, CACHE_EDGE_PROBE_MS);
    const publicTimeout = Math.min(timeoutMs, 2500);
    waterfallLog(`probe start onLine=${onLine} isLieFi=${!!isLieFi} timeoutMs=${timeoutMs} parallel=1`);
    if (!onLine) waterfallLog('OS offline — probing cache, database, and timetable copy together');

    const publicProbeAbort = new AbortController();
    const probes = urls.map((url) => settleReachabilityProbe(
        url,
        isCacheProbeUrl(url) ? cacheTimeout : publicTimeout,
        isCacheProbeUrl(url) ? null : publicProbeAbort.signal,
    ));
    const results = await new Promise((resolve) => {
        const settled = [];
        let pending = probes.length;
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            resolve(settled.filter(Boolean));
        };
        probes.forEach((probe, index) => {
            probe.then((result) => {
                settled[index] = result;
                pending -= 1;
                const host = shortHost(result.url);
                if (result.answered) {
                    waterfallLog(`probe ${host} HTTP ${result.res.status} html=${result.html}`);
                } else if (result.abortReason === 'cancelled') {
                    // The cache already answered. This check was stopped on purpose.
                } else if (!onLine) {
                    waterfallWarn(`OS offline — ${host} did not answer`);
                } else if (result.abortReason === 'timeout' || result.err?.name === 'AbortError') {
                    waterfallWarn(`probe ${host} timed out`);
                } else {
                    waterfallWarn(`probe ${host} did not answer`);
                }
                const cachesDone = urls.every((url, i) => !isCacheProbeUrl(url) || settled[i]);
                const cacheUsable = settled.some((row) => row?.httpOk && isCacheProbeUrl(row.url));
                if (cacheUsable) publicProbeAbort.abort();
                const publicHit = settled.some((row) => row?.answered && isPublicProbeUrl(row.url));
                // Cache probes get 3s. A fast Firebase reply does not
                // skip a cache host that is still within that window.
                if (pending === 0 || (cachesDone && (cacheUsable || publicHit))) finish();
            }).catch(() => {
                pending -= 1;
                if (pending === 0) finish();
            });
        });
    });

    const status = classifyReachability(results, onLine);
    if (status === 'captive') {
        const htmlHit = results.find((result) => result?.html);
        waterfallWarn(`probe result=captive (HTML ${htmlHit?.res?.status || 200} from ${shortHost(htmlHit?.url || '')})`);
        isLieFi = true;
        engageConnectionStruggleUi('liefi');
        try { window.triggerNetworkStruggleModal?.('captive'); } catch { /* ignore */ }
        return 'captive';
    }
    if (status === 'offline') {
        waterfallWarn('probe result=offline (OS offline and all fallback hosts failed)');
        engageConnectionStruggleUi('offline');
        return 'offline';
    }
    if (status === 'timeout') {
        const edge = results.find((result) => result?.answered && isCacheProbeUrl(result.url) && !result.httpOk);
        if (edge) {
            waterfallWarn(`probe result=timeout (edge HTTP ${edge.res.status} — not a captive page; timetable copy and database still run)`);
        } else {
            waterfallWarn('probe result=timeout (cache did not answer — timetable copy and database still run)');
        }
        engageConnectionStruggleUi('weak');
        if (!onLine) {
            const answered = results.find((result) => result?.answered);
            if (answered) {
                waterfallLog(`OS offline but ${shortHost(answered.url)} answered HTTP ${answered.res.status} — treat as weak, continue waterfall`);
            }
        }
        return 'timeout';
    }
    isLieFi = false;
    clearStruggleClock();
    if (onLine) {
        try { hideOfflineChrome(); } catch { /* ignore */ }
        try { window.checkMaintenanceStatus?.(); } catch { /* ignore */ }
    }
    waterfallLog(`probe result=ok cache=${shortHost(preferredCacheBaseUrl || CACHE_WORKER_DEV_URL)}`);
    return 'ok';
}

/** @returns {Promise<'ok'|'offline'|'captive'|'timeout'>} */
export async function ensureReachabilityProbed() {
    if (_reachabilityProbed) {
        let cached = 'ok';
        if (typeof navigator !== 'undefined' && !navigator.onLine) cached = 'offline';
        else if (isLieFi) cached = 'captive';
        waterfallLog(`reachability cached → ${cached} (onLine=${typeof navigator !== 'undefined' ? navigator.onLine : '?'} isLieFi=${!!isLieFi})`);
        return cached;
    }
    _reachabilityProbed = true;
    return probeReachability();
}

export function resetReachabilityProbe() {
    _reachabilityProbed = false;
    isLieFi = false;
    preferredCacheBaseUrl = '';
}

export function syncRegionDisplayDom(region) {
    if (typeof document === 'undefined') return;
    const code = region || 'GP';
    const name = REGION_DISPLAY_NAMES[code] || 'Gauteng';
    const sideDisp = document.getElementById('sidenav-region-display');
    const modalDisp = document.getElementById('route-modal-region-display');
    const sideSel = document.getElementById('app-hub-region-select');
    const modalSel = document.getElementById('route-modal-region-select');
    if (sideDisp) sideDisp.textContent = name;
    if (modalDisp) modalDisp.textContent = name;
    if (sideSel) sideSel.value = code;
    if (modalSel) modalSel.value = code;
    applyMapImageForRegion(code);
}

function getRoutesForCurrentRegion() {
    const regionalRoutes = {};
    const region = $userRegion.get() || 'GP';
    for (const key in ROUTES) {
        if (ROUTES[key].region === region) regionalRoutes[key] = ROUTES[key];
    }
    return regionalRoutes;
}

function applyMapImageForRegion(region) {
    if (typeof document === 'undefined') return;
    const mapImageEl = document.getElementById('map-image');
    if (!mapImageEl) return;
    let url = withBase('/images/network-map.png');
    if (region === 'WC') url = withBase('/images/network-map_wc.png');
    else if (region === 'KZN') url = withBase('/images/network-map_kzn.png');
    else if (region === 'EC') url = withBase('/images/network-map_ec.png');
    mapImageEl.dataset.mapSrc = url;
    // Only swap the real src if the map was already loaded (modal opened before).
    const current = mapImageEl.getAttribute('src') || '';
    if (current && !window._isLightboxMode) {
        mapImageEl.src = url;
    }
}

/** Load regional network map only when the map modal opens (lazy). */
export function ensureMapImageLoaded() {
    if (typeof document === 'undefined') return;
    const mapImageEl = document.getElementById('map-image');
    if (!mapImageEl || window._isLightboxMode) return;
    const wanted = mapImageEl.dataset.mapSrc || withBase('/images/network-map.png');
    const current = mapImageEl.getAttribute('src') || '';
    if (!current || current !== wanted) {
        mapImageEl.style.display = '';
        const fallback = mapImageEl.nextElementSibling;
        if (fallback instanceof HTMLElement) {
            fallback.style.display = 'none';
            fallback.classList.add('hidden');
        }
        mapImageEl.src = wanted;
    }
}

function showRegionSwapLoader() {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    const label = overlay.querySelector('p');
    if (label) label.textContent = 'Loading schedules…';
    overlay.style.display = '';
    overlay.classList.remove('hidden');
}

function hideRegionSwapLoader() {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.style.display = 'none';
    const label = overlay.querySelector('p');
    if (label) label.textContent = 'Starting Next Train…';
}

// 🛡️ First-visit region guess: IP → product region, else GP. Never overwrites a saved selection.
// Telemetry truth remains the selected app region (crm_region); IP only pre-selects for new users.
if (typeof window !== 'undefined') {
    let seoRegionHint = '';
    try {
        const p = new URLSearchParams(window.location.search);
        seoRegionHint = String(p.get('region') || p.get('r') || '').toUpperCase();
    } catch { /* ignore */ }

    if (!safeStorage.getItem('userRegion') && !['GP', 'WC', 'KZN', 'EC'].includes(seoRegionHint)) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            // Offline new user: keep atom default GP and persist so analytics has a bucket
            safeStorage.setItem('userRegion', 'GP');
            $userRegion.set('GP');
            console.log('🛡️ Guardian: Offline — defaulting new user region to GP.');
        } else {
            const geoController = new AbortController();
            const geoTimerId = setTimeout(() => geoController.abort(), 1500);

            regionCheckPromise = fetch('https://nexttrain-telemetry.enock.workers.dev/region', { signal: geoController.signal })
                .then((r) => { clearTimeout(geoTimerId); return r.json(); })
                .then((data) => {
                    // Bail if welcome/SEO already chose a region while we were in flight
                    if (safeStorage.getItem('userRegion')) return;
                    const guessed = (data && data.region && ['GP', 'WC', 'KZN', 'EC'].includes(data.region))
                        ? data.region
                        : 'GP';
                    safeStorage.setItem('userRegion', guessed);
                    $userRegion.set(guessed);
                    syncRegionDisplayDom(guessed);
                    try { window.syncCrmRegionAnalytics?.(guessed); } catch { /* ignore */ }
                    console.log(`🛡️ Guardian: First-visit region guess → ${guessed}`);
                })
                .catch(() => {
                    if (safeStorage.getItem('userRegion')) return;
                    safeStorage.setItem('userRegion', 'GP');
                    $userRegion.set('GP');
                    syncRegionDisplayDom('GP');
                    try { window.syncCrmRegionAnalytics?.('GP'); } catch { /* ignore */ }
                    console.log('🛡️ Guardian: IP guess failed — defaulting new user region to GP.');
                });
        }
    }
}

// --- GUARDIAN FETCH WRAPPER ---
/**
 * @param {string} url
 * @param {RequestInit & { ntSoftNetwork?: boolean }} [options]
 *   ntSoftNetwork: schedule waterfall retries — do not trip Lie-Fi on a single
 *   timeout (Clarity: one blocked host used to strand "Loading stations...").
 * @param {number} [timeoutMs]
 */
export async function guardianFetch(url, options = {}, timeoutMs = 8000) {
    // Do not hard-throw on navigator.onLine === false. Campus Wi‑Fi often lies
    // while GitHub / Firebase still answer; let the request fail on its own.
    const softNetwork = !!options.ntSoftNetwork;
    const { ntSoftNetwork: _softFlag, ...fetchOptions } = options;
    const startedAt = Date.now();
    const label = netLabel(url);
    const onLine = typeof navigator !== 'undefined' ? navigator.onLine : '?';
    waterfallLog(`net start ${label} timeoutMs=${timeoutMs} onLine=${onLine}`);
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !navigator.onLine) {
        waterfallLog(`net OS offline ${label} (still attempting)`);
        engageConnectionStruggleUi('offline');
    }
    
    const controller = new AbortController();
    let timedOut = false;
    let rejectTimeout = () => {};
    const timeoutPromise = new Promise((_, reject) => { rejectTimeout = reject; });
    const id = setTimeout(() => {
        timedOut = true;
        controller.abort();
        const timeoutErr = new Error(`Timeout after ${timeoutMs}ms`);
        timeoutErr.name = 'TimeoutError';
        rejectTimeout(timeoutErr);
    }, timeoutMs);
    
    if (fetchOptions.signal) {
        if (fetchOptions.signal.aborted) controller.abort();
        else fetchOptions.signal.addEventListener('abort', () => controller.abort());
    }
    
    try {
        const request = fetch(url, { ...fetchOptions, signal: controller.signal });
        request.catch(() => { /* a late abort must not surface after the timer already won */ });
        const response = await Promise.race([
            request,
            timeoutPromise,
        ]);
        clearTimeout(id);

        // Captive portals often return HTTP 200 with HTML login pages
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
            waterfallWarn(`net fail ${label} captive HTML HTTP ${response.status} in ${Date.now() - startedAt}ms`);
            _networkStruggleCount = 0;
            isLieFi = true;
            engageConnectionStruggleUi('liefi');
            try { window.triggerNetworkStruggleModal?.('captive'); } catch { /* ignore */ }
            throw new Error('Captive Portal Detected');
        }

        isLieFi = false;
        _networkStruggleCount = 0;
        clearStruggleClock();
        waterfallLog(`net ok ${label} HTTP ${response.status} in ${Date.now() - startedAt}ms`);
        
        if (typeof document !== 'undefined') {
            try { hideOfflineChrome(); } catch { /* ignore */ }
            try { window.checkMaintenanceStatus?.(); } catch { /* ignore */ }

            const toastEl = document.getElementById('toast');
            if (toastEl && toastEl.classList.contains('show') && (toastEl.innerText || '').includes('Please wait while we load schedules')) {
                showToast("Connection stabilized. Schedules loading.", "success", 2000);
            }
        }
        return response;
    } catch (error) {
        clearTimeout(id);
        if (fetchOptions.signal && fetchOptions.signal.aborted) {
            isLieFi = false;
            waterfallWarn(`net abort ${label} in ${Date.now() - startedAt}ms`);
            throw error;
        }

        if (error.message === 'Captive Portal Detected') throw error;

        const elapsed = Date.now() - startedAt;
        waterfallWarn(`net fail ${label} ${safeNetReason(error, timedOut, timeoutMs, elapsed)} in ${elapsed}ms`);

        // Per-attempt timeout must NOT surface as AbortError — callers that
        // treat AbortError as "cancel the whole waterfall" would skip GitHub.
        if (timedOut) {
            const timeoutErr = new Error(`Timeout after ${timeoutMs}ms`);
            timeoutErr.name = 'TimeoutError';
            if (!softNetwork) {
                _networkStruggleCount++;
                noteStruggleAttempt();
                if (typeof navigator !== 'undefined' && navigator.onLine) {
                    console.warn(`🛡️ Guardian: ${netLabel(url)} timed out while the phone still says it is online.`);
                    const failThreshold = (typeof window !== 'undefined' && !window._appStabilized) ? 1 : 3;
                    if (_networkStruggleCount >= failThreshold) {
                        const hasRamCache = !!$fullDatabase.get();
                        const hasDiskCache = !!safeStorage.getItem(`full_db_${$userRegion.get() || 'GP'}`);
                        _networkStruggleCount = 0;
                        engageConnectionStruggleUi('liefi');
                        if (!hasRamCache && !hasDiskCache && typeof window !== 'undefined' && typeof window.triggerNetworkStruggleModal === 'function' && struggleElapsedOk() && isActiveForegroundSession()) {
                            window.triggerNetworkStruggleModal();
                        }
                    } else if (struggleElapsedOk() && isActiveForegroundSession()) {
                        const now = Date.now();
                        if (now - _lastSlowNetworkToastTime > 120_000) {
                            _lastSlowNetworkToastTime = now;
                            showToast("Connection is very slow. Still trying...", "warning", 3500, '', { cooldownMs: 120_000 });
                        }
                    }
                } else {
                    engageConnectionStruggleUi('offline');
                }
            }
            throw timeoutErr;
        }

        if (error.name === 'AbortError' || (error.message && (error.message.includes('fetch') || error.message.includes('Network') || error.message.includes('Failed to fetch')))) {
            _networkStruggleCount++;
            noteStruggleAttempt();
            // Soft schedule retries: count noise, but do not hard-stop as Lie-Fi.
            if (softNetwork) {
                throw error;
            }
            // First boot: trip Lie-Fi after 1 failure. Mid-session: need 3 (avoid flapping).
            const failThreshold = (typeof window !== 'undefined' && !window._appStabilized) ? 1 : 3;
            // OS may still report online for Wi‑Fi/mobile without a usable internet path
            if (typeof navigator !== 'undefined' && navigator.onLine) {
                console.warn(`🛡️ Guardian: ${netLabel(url)} failed while the phone still says it is online (possible Lie-Fi).`);
                if (_networkStruggleCount >= failThreshold) {
                    const hasRamCache = !!$fullDatabase.get();
                    const hasDiskCache = !!safeStorage.getItem(`full_db_${$userRegion.get() || 'GP'}`);
                    _networkStruggleCount = 0;
                    engageConnectionStruggleUi('liefi');
                    // Modal also waits for the 15s struggle gate of this visible session.
                    if (!hasRamCache && !hasDiskCache && typeof window !== 'undefined' && typeof window.triggerNetworkStruggleModal === 'function' && struggleElapsedOk() && isActiveForegroundSession()) {
                        window.triggerNetworkStruggleModal();
                    }
                } else if (struggleElapsedOk() && isActiveForegroundSession()) {
                    const now = Date.now();
                    if (now - _lastSlowNetworkToastTime > 120_000) {
                        _lastSlowNetworkToastTime = now;
                        showToast("Connection is very slow. Still trying...", "warning", 3500, '', { cooldownMs: 120_000 });
                    }
                }
            } else {
                engageConnectionStruggleUi('offline');
            }
        }
        throw error;
    }
}

const killswitchMutex = createAsyncMutex();
let killswitchCheckPromise = null;
let killswitchCheckedAt = 0;

/** Nuclear safety valve: safely retire runtime caches when the remote timestamp advances. */
async function runKillswitchCheck() {
    if (typeof window === 'undefined') return false;
    if (typeof navigator !== 'undefined' && (!navigator.onLine || isLieFi)) return false;

    return killswitchMutex.runExclusive(async () => {
        if (Date.now() - killswitchCheckedAt < 55_000) {
            waterfallLog('killswitch skipped, already checked this minute');
            return false;
        }
        killswitchCheckedAt = Date.now();
        const pending = safeStorage.getItem(KILLSWITCH_PENDING_KEY);
        const applied = safeStorage.getItem(KILLSWITCH_APPLIED_KEY);
        let remoteTimestamp = 0;

        try {
            const res = await guardianFetch(
                `${DYNAMIC_BASE_URL}config/killswitch.json?t=${Date.now()}`,
                { cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } },
                3000
            );
            if (res.ok) {
                const data = await res.json();
                remoteTimestamp = data?.timestamp || 0;
            }
        } catch (e) {
            if (!pending) {
                console.warn("Killswitch check failed:", e);
                return false;
            }
            console.warn("Killswitch refresh failed; retrying interrupted cleanup.", e);
        }

        const targetTimestamp = newestUnappliedKillswitchTimestamp(remoteTimestamp, pending, applied);
        if (!targetTimestamp) {
            if (pending) safeStorage.removeItem(KILLSWITCH_PENDING_KEY);
            return false;
        }

        // A first visit loaded this shell from the network a few seconds ago.
        // Restarting it retires nothing and costs the commuter a second cold load.
        if (shouldSeedFreshKillswitch({ freshProfile: window.__ntFreshProfile, pending, applied, target: targetTimestamp })) {
            safeStorage.setItem(KILLSWITCH_APPLIED_KEY, String(targetTimestamp));
            traceLine('log', `NUKE skipped on a first visit: killswitch ${targetTimestamp} recorded as applied.`);
            return false;
        }

        // Write-ahead marker: a terminated tab retries this timestamp next boot.
        safeStorage.setItem(KILLSWITCH_PENDING_KEY, String(targetTimestamp));
        console.log(`☢️ GUARDIAN NUKE found: killswitch timestamp ${targetTimestamp} (last applied ${applied || 'none'}). Downloading retirement, then restart to implement the clean shell.`);

        if (typeof window.performHardCacheClear !== 'function') {
            console.warn('☢️ GUARDIAN NUKE found but performHardCacheClear is not ready. Will retry.');
            return false;
        }
        showToast('Refreshing Next Train.', 'info', 4000, '', { force: true });
        window.__ntNukeToldAt = Date.now();
        const cleared = await window.performHardCacheClear('system_killswitch');
        if (cleared !== true) {
            console.warn('☢️ GUARDIAN NUKE: cleanup did not finish. Will retry. Incoming version not applied yet.');
            return false;
        }

        safeStorage.setItem(KILLSWITCH_APPLIED_KEY, String(targetTimestamp));
        safeStorage.removeItem(KILLSWITCH_PENDING_KEY);
        console.log(`☢️ GUARDIAN NUKE: timestamp ${targetTimestamp} applied. Restart implements the new shell.`);
        return true;
    });
}

export function checkKillswitch(_force = false) {
    if (killswitchCheckPromise) return killswitchCheckPromise;
    killswitchCheckPromise = runKillswitchCheck().finally(() => {
        killswitchCheckPromise = null;
    });
    return killswitchCheckPromise;
}

/** Re-check NUKE when the app is online — including Hub-open sessions that skip schedule load. */
export function bindKillswitchWatch() {
    if (typeof window === 'undefined' || window.__ntKillswitchWatch) return;
    window.__ntKillswitchWatch = true;
    const poke = ({ visibleOnly = false } = {}) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (visibleOnly && typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        checkKillswitch().catch(() => {});
    };
    window.addEventListener('online', () => poke());
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') poke();
    });
    poke();
    setInterval(() => poke({ visibleOnly: true }), 60_000);
    console.log('🛡️ Guardian: NUKE listener armed (every 60s while visible, and on focus/online).');
}

/** Remote special-event route activation without a deploy. */
export async function fetchSpecialEventConfig(force = false) {
    if (typeof navigator !== 'undefined' && (!navigator.onLine || (isLieFi && !force))) return;
    try {
        const timeBucket = Math.floor(Date.now() / 300000);
        const eventResp = await guardianFetch(`${DYNAMIC_BASE_URL}config/special_event.json?t=${timeBucket}`, {}, 4000);
        if (!eventResp.ok) return;
        const eventData = await eventResp.json();
        if (!eventData || !ROUTES['special_event']) return;

        ROUTES['special_event'].isActive = eventData.isActive === true;
        if (eventData.name) ROUTES['special_event'].name = eventData.name;
        if (eventData.destA) ROUTES['special_event'].destA = eventData.destA;
        if (eventData.destB) ROUTES['special_event'].destB = eventData.destB;
        if (eventData.region && ['GP', 'WC', 'KZN', 'EC'].includes(eventData.region)) {
            ROUTES['special_event'].region = eventData.region;
        }

        if (typeof window !== 'undefined' && window.Renderer?.renderRouteMenu) {
            window.Renderer.renderRouteMenu('route-list', getRoutesForCurrentRegion(), $currentRouteId.get());
        }
    } catch (e) {
        console.warn("Failed to fetch special event config", e);
    }
}

/** Public operational grid order. Failure deliberately leaves the frozen fallback active. */
export async function fetchGridOrderConfig(region, signal) {
    const code = String(region || '').trim().toUpperCase();
    if (!code) return null;
    try {
        const bucket = Math.floor(Date.now() / 300000);
        const response = await guardianFetch(
            `${DYNAMIC_BASE_URL}config/grid_order/${encodeURIComponent(code)}.json?t=${bucket}`,
            { cache: 'no-store', signal },
            4000
        );
        if (!response.ok) return null;
        const records = await response.json();
        if (!records || typeof records !== 'object' || Array.isArray(records)) return null;
        setRuntimeGridOrderConfig(code, records);
        return records;
    } catch (error) {
        if (error?.name === 'AbortError') throw error;
        console.warn('Grid order config unavailable, using bundled fallback.');
        return null;
    }
}

// --- DATABASE ENGINE (IndexedDB / Async Storage) ---
const DB_NAME = 'NextTrainDB';
const STORE_NAME = 'SchedulesStore';
const DB_VERSION = 1;

export function initDB() {
    return new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !window.indexedDB) {
            reject(new Error("IndexedDB not supported"));
            return;
        }
        try {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            // Never deleteDatabase here. A blocked or one-off open error used to
            // wipe the only offline timetable, then hang the splash on the delete.
            request.onerror = (e) => reject(e.target.error || new Error("IDB Open Error"));
            request.onblocked = () => reject(new Error("IDB open blocked"));
            request.onsuccess = (e) => resolve(e.target.result);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
            };
        } catch(err) { reject(err); }
    });
}

/** Low-end Android can leave indexedDB.open pending forever. */
const IDB_CACHE_TIMEOUT_MS = 1200;
/** Which store satisfied the latest loadFromLocalCache call. */
let lastLocalCacheTier = 'none';

function withTimeout(promise, ms, label) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const err = new Error(`${label} timed out after ${ms}ms`);
            err.name = 'TimeoutError';
            reject(err);
        }, ms);
        Promise.resolve(promise).then(
            (value) => { clearTimeout(timer); resolve(value); },
            (err) => { clearTimeout(timer); reject(err); },
        );
    });
}

export async function saveToLocalCache(key, data, signal = null) {
    if (signal && signal.aborted) return false;
    const cacheEntry = { timestamp: Date.now(), data: data };
    memoryFallbackCache[key] = cacheEntry;

    try {
        const db = await withTimeout(initDB(), IDB_CACHE_TIMEOUT_MS, 'idb-open');
        if (signal && signal.aborted) return false;
        return new Promise((resolve, reject) => {
            try {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(cacheEntry, key);
                tx.oncomplete = () => {
                    waterfallLog(`cache write idb key=${key}`);
                    resolve(true);
                };
                tx.onerror = () => reject(tx.error);
            } catch (err) {
                reject(err);
            }
        });
    } catch (e) {
        try {
            safeStorage.setItem(key, JSON.stringify(cacheEntry));
            waterfallWarn(`cache write localStorage key=${key} (idb unavailable)`);
        } catch (ex) {
            waterfallWarn(`cache write failed key=${key}`);
        }
        return false;
    }
}

function readLocalStorageCache(key) {
    try {
        const item = safeStorage.getItem(key);
        if (!item) return null;
        const parsed = JSON.parse(item);
        memoryFallbackCache[key] = parsed;
        return parsed;
    } catch {
        return null;
    }
}

export async function loadFromLocalCache(key, signal = null) {
    if (signal && signal.aborted) {
        lastLocalCacheTier = 'aborted';
        return null;
    }
    if (memoryFallbackCache[key]) {
        lastLocalCacheTier = 'memory';
        waterfallLog(`cache hit memory key=${key}`);
        return memoryFallbackCache[key];
    }

    waterfallLog(`cache lookup key=${key} memory=miss`);
    try {
        const db = await withTimeout(initDB(), IDB_CACHE_TIMEOUT_MS, 'idb-open');
        if (signal && signal.aborted) {
            lastLocalCacheTier = 'aborted';
            return null;
        }

        const fromIdb = await withTimeout(new Promise((resolve, reject) => {
            try {
                const tx = db.transaction(STORE_NAME, 'readonly');
                const request = tx.objectStore(STORE_NAME).get(key);
                request.onsuccess = () => {
                    if (signal && signal.aborted) return resolve(null);
                    if (request.result) {
                        memoryFallbackCache[key] = request.result;
                        resolve(request.result);
                    } else resolve(null);
                };
                request.onerror = () => reject(request.error);
            } catch (err) {
                reject(err);
            }
        }), IDB_CACHE_TIMEOUT_MS, 'idb-read');
        if (fromIdb) {
            lastLocalCacheTier = 'idb';
            waterfallLog(`cache hit idb key=${key}`);
            return fromIdb;
        }
        waterfallLog(`cache miss idb key=${key}`);
    } catch (e) {
        waterfallWarn(`cache idb unavailable key=${key} reason=${safeErrorText(e)}`);
    }
    // IDB open success with a missing key used to skip localStorage entirely —
    // that broke offline relaunch when only the localStorage fallback was written.
    const fromLs = readLocalStorageCache(key);
    if (fromLs) {
        lastLocalCacheTier = 'localStorage';
        waterfallLog(`cache hit localStorage key=${key}`);
        return fromLs;
    }
    lastLocalCacheTier = 'miss';
    waterfallLog(`cache miss key=${key} (memory, idb, localStorage)`);
    return null;
}

// --- PARSERS & HELPERS ---

export function parseJSONSchedule(jsonRows, externalMetaDate = null, companionOrder = null) {
    try {
        // Firebase / cache may hand back an object map instead of a dense array.
        let rowsIn = jsonRows;
        if (rowsIn && !Array.isArray(rowsIn) && typeof rowsIn === 'object') {
            if (Array.isArray(rowsIn.rows) && Array.isArray(rowsIn.headers)) {
                return {
                    ...rowsIn,
                    columnOrder: rowsIn.columnOrder || rowsIn._columnOrder || companionOrder || null,
                };
            }
            rowsIn = Object.keys(rowsIn)
                .filter((k) => !['lastUpdated', 'headers', 'rows', 'columnOrder', '_columnOrder'].includes(k))
                .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
                .map((k) => rowsIn[k])
                .filter((r) => r && typeof r === 'object');
        }

        if (!rowsIn || !Array.isArray(rowsIn) || rowsIn.length === 0) 
            return { headers: [], rows: [], stationColumnName: 'STATION', lastUpdated: externalMetaDate };

        let extractedLastUpdated = externalMetaDate;
        
        if (rowsIn.length > 0) {
            const firstRow = rowsIn[0];
            const values = Object.values(firstRow).map(String);
            const dateValueIndex = values.findIndex(v => /last updated/i.test(v));
            if (dateValueIndex !== -1) {
                 let val = values[dateValueIndex];
                 if (val.length > 15) extractedLastUpdated = val;
                 else if (values[dateValueIndex+1]) extractedLastUpdated = values[dateValueIndex+1];
            }
        }

        const cleanRows = rowsIn.filter(row => {
            const s = row['STATION'];
            if (s == null || s === '') return false;
            const lower = String(s).toLowerCase().trim();
            if (lower.startsWith('last updated') || lower.startsWith('updated:')) return false; 
            if (lower.includes('inter-station') || lower.includes('trip')) return false; 
            return true;
        }).map((row) => (typeof row.STATION === 'string' ? row : { ...row, STATION: String(row.STATION) }));

        if (cleanRows.length === 0) return { headers: [], rows: [], stationColumnName: 'STATION', lastUpdated: extractedLastUpdated };

        const allHeaders = new Set();
        cleanRows.forEach(row => { 
            Object.keys(row).forEach(key => { 
                if (key !== 'STATION' && key !== 'COORDINATES' && key !== 'row_index' && key !== 'KM_MARK') allHeaders.add(key); 
            }); 
        });
        const trainNumbers = Array.from(allHeaders).sort();
        
        return {
            stationColumnName: 'STATION',
            headers: ['STATION', ...trainNumbers],
            rows: cleanRows,
            lastUpdated: extractedLastUpdated,
            columnOrder: companionOrder || null,
        };
    } catch (e) {
        return { headers: [], rows: [], stationColumnName: 'STATION', lastUpdated: externalMetaDate };
    }
}

/** Resolve a sheet from the regional fullDatabase (raw array, object map, or pre-parsed). */
export function getScheduleFromDb(db, key) {
    if (!db || !key) return { headers: [], rows: [], stationColumnName: 'STATION', lastUpdated: null };
    return parseJSONSchedule(db[key], db[`${key}_meta`] ?? null, getGridOrderManifest(db, key));
}

export async function processRouteDataFromDBAsync(route, targetDB) {
    if (!targetDB) return {};
    const getSched = async (key) => {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!key) return { headers: [], rows: [], stationColumnName: 'STATION', lastUpdated: null };
        const rows = targetDB[key];
        const metaKey = key + "_meta"; 
        const metaDate = targetDB[metaKey]; 
        return parseJSONSchedule(rows, metaDate, getGridOrderManifest(targetDB, key));
    };
    const hasRows = (sched) => !!(sched && Array.isArray(sched.rows) && sched.rows.length > 0);

    const result = {
        _routeId: route.id || '',
        weekday_to_a: await getSched(route.sheetKeys.weekday_to_a),
        weekday_to_b: await getSched(route.sheetKeys.weekday_to_b),
        saturday_to_a: await getSched(route.sheetKeys.saturday_to_a),
        saturday_to_b: await getSched(route.sheetKeys.saturday_to_b),
        sunday_to_a: await getSched(extraSheetKey(route, 'sunday', 'a')),
        sunday_to_b: await getSched(extraSheetKey(route, 'sunday', 'b')),
        special_to_a: await getSched(extraSheetKey(route, 'special', 'a')),
        special_to_b: await getSched(extraSheetKey(route, 'special', 'b')),
        scaled_to_a: await getSched(extraSheetKey(route, 'scaled', 'a')),
        scaled_to_b: await getSched(extraSheetKey(route, 'scaled', 'b')),
        temp_to_a: await getSched(extraSheetKey(route, 'temp', 'a')),
        temp_to_b: await getSched(extraSheetKey(route, 'temp', 'b')),
    };

    // WC public-holiday sheets (*_pub). Missing/empty → fall back to saturday so UI never breaks.
    if (route.sheetKeys?.pub_to_a || route.sheetKeys?.pub_to_b) {
        let pub_to_a = await getSched(route.sheetKeys.pub_to_a);
        let pub_to_b = await getSched(route.sheetKeys.pub_to_b);
        if (!hasRows(pub_to_a)) pub_to_a = result.saturday_to_a;
        if (!hasRows(pub_to_b)) pub_to_b = result.saturday_to_b;
        result.pub_to_a = pub_to_a;
        result.pub_to_b = pub_to_b;
    }

    return result;
}

export async function buildGlobalStationIndexAsync(targetDB) {
    let tempIndex = {};
    /** @type {Record<string, { lat: number|null, lon: number|null }>} */
    const ghostCandidates = {};
    if (!targetDB) {
        $ghostStationList.set([]);
        if (typeof window !== 'undefined') {
            window.GHOST_STATION_LIST = [];
            window.GHOST_STATION_INDEX = {};
        }
        return tempIndex;
    }

    const hasActiveService = (row, sKey, cKey) => {
        const ignored = new Set([sKey, cKey, 'KM_MARK', 'row_index']);
        return Object.keys(row).some(k => !ignored.has(k) && row[k] && String(row[k]).trim() !== "");
    };

    /** Sheet metadata / header labels that must never become stations. */
    const isSheetMetaStationName = (rawName) => {
        const bare = String(rawName || '')
            .replace(/ STATION$/i, '')
            .trim()
            .toUpperCase();
        if (!bare) return true;
        if (bare === 'STATION' || bare === 'COORDINATES' || bare === 'KM_MARK' || bare === 'KM MARK') return true;
        if (bare === 'VARIANT') return true;
        if (bare.startsWith('LAST U') || bare.startsWith('LAST UPDATED')) return true;
        if (bare.startsWith('UPDATED:') || bare === 'UPDATED') return true;
        return false;
    };

    const parseRowCoords = (row, coordKey) => {
        const parsed = parseStationLatLon(
            (coordKey ? row?.[coordKey] : null) ?? row?.COORDINATES ?? row?.coordinates
        );
        return parsed || { lat: null, lon: null };
    };

    const ingestStationRow = (row, stationKey, coordKey, routeId) => {
        if (!stationKey || !row[stationKey]) return;
        if (isSheetMetaStationName(row[stationKey])) return;
        const stationName = normalizeStationName(row[stationKey]);
        if (isSheetMetaStationName(stationName)) return;
        const coords = parseRowCoords(row, coordKey);
        const fixedPin = canonicalStationPin(stationName);
        if (fixedPin) {
            coords.lat = fixedPin.lat;
            coords.lon = fixedPin.lon;
        }
        if (!hasActiveService(row, stationKey, coordKey)) {
            if (!ghostCandidates[stationName]) {
                ghostCandidates[stationName] = { lat: coords.lat, lon: coords.lon, routes: new Set() };
            } else {
                if (ghostCandidates[stationName].lat == null && coords.lat != null) {
                    ghostCandidates[stationName].lat = coords.lat;
                    ghostCandidates[stationName].lon = coords.lon;
                }
                if (!(ghostCandidates[stationName].routes instanceof Set)) {
                    ghostCandidates[stationName].routes = new Set();
                }
            }
            ghostCandidates[stationName].routes.add(routeId);
            return;
        }
        const hasIncoming = Number.isFinite(coords.lat) && Number.isFinite(coords.lon);
        if (!tempIndex[stationName]) {
            tempIndex[stationName] = {
                lat: hasIncoming ? coords.lat : null,
                lon: hasIncoming ? coords.lon : null,
                routes: new Set(),
            };
        } else if (!Number.isFinite(tempIndex[stationName].lat) && hasIncoming) {
            tempIndex[stationName].lat = coords.lat;
            tempIndex[stationName].lon = coords.lon;
        }
        tempIndex[stationName].routes.add(routeId);
    };

    const routeList = Object.values(ROUTES);
    for (let i = 0; i < routeList.length; i++) {
        const route = routeList[i];
        if (route.region !== $userRegion.get()) continue;
        if (!route.sheetKeys) continue;

        await new Promise(resolve => setTimeout(resolve, 0));

        const sheetKeys = Object.entries(route.sheetKeys).sort(([a], [b]) => {
            const rank = (key) => (String(key).startsWith('weekday') ? 0 : String(key).startsWith('saturday') ? 1 : 2);
            return rank(a) - rank(b);
        });
        ['sunday', 'special', 'scaled', 'temp'].forEach((family) => {
            ['a', 'b'].forEach((ab) => {
                const dbKey = extraSheetKey(route, family, ab);
                if (dbKey) sheetKeys.push([`${family}_to_${ab}`, dbKey]);
            });
        });
        sheetKeys.forEach(([, dbKey]) => {
            let sheetData = targetDB[dbKey];
            if (!sheetData) return;
            if (!Array.isArray(sheetData) && typeof sheetData === 'object') {
                if (Array.isArray(sheetData.rows)) sheetData = sheetData.rows;
                else {
                    sheetData = Object.keys(sheetData)
                        .filter((k) => k !== 'lastUpdated' && k !== 'headers' && k !== 'rows')
                        .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
                        .map((k) => sheetData[k])
                        .filter((r) => r && typeof r === 'object');
                }
            }
            if (!Array.isArray(sheetData)) return;
            
            let headerIndex = -1;
            for (let j = 0; j < Math.min(sheetData.length, 5); j++) {
                 if (Object.values(sheetData[j]).some(val => val && String(val).toUpperCase().includes('STATION'))) {
                     headerIndex = j; break;
                 }
            }
            
            if (headerIndex > -1) {
                 for (let j = headerIndex + 1; j < sheetData.length; j++) {
                      const row = sheetData[j];
                      const headerRow = sheetData[headerIndex];
                      let stationKey = null; let coordKey = null;
                      
                      Object.keys(headerRow).forEach(key => {
                          const valUpper = String(headerRow[key]).toUpperCase();
                          if (valUpper.includes('STATION')) stationKey = key;
                          if (valUpper.includes('COORDINATES')) coordKey = key;
                      });

                      if (!stationKey && row[stationKey]) stationKey = 'STATION';
                      if (!coordKey && row['COORDINATES']) coordKey = 'COORDINATES';

                      ingestStationRow(row, stationKey, coordKey, route.id);
                 }
            } else {
                 sheetData.forEach(row => {
                    let stationKey = row['STATION'] !== undefined ? 'STATION' : null;
                    let coordKey = row['COORDINATES'] !== undefined ? 'COORDINATES' : null;
                    ingestStationRow(row, stationKey, coordKey, route.id);
                });
            }
        });
    }

    // Stations do not move: if a later-day sheet (WC *_pub) omitted COORDINATES,
    // copy weekday lat/lon into any index entry that is still missing them.
    for (let i = 0; i < routeList.length; i++) {
        const route = routeList[i];
        if (route.region !== $userRegion.get()) continue;
        const weekdaySheets = [
            targetDB[route.sheetKeys?.weekday_to_a],
            targetDB[route.sheetKeys?.weekday_to_b],
        ];
        Object.keys(tempIndex).forEach((name) => {
            const entry = tempIndex[name];
            if (Number.isFinite(entry?.lat) && Number.isFinite(entry?.lon)) return;
            const filled = coordsFromTimetableSheets(name, weekdaySheets);
            if (!filled) return;
            entry.lat = filled.lat;
            entry.lon = filled.lon;
        });
    }

    // Ghosts = timetable rows with no service times that never gained active service elsewhere.
    // Keep names for planner (do not board). Index + coords are for admin bans and map geometry.
    const ghostIndex = {};
    const ghosts = Object.keys(ghostCandidates)
        .filter((name) => !tempIndex[name] && !isSheetMetaStationName(name))
        .sort();
    ghosts.forEach((name) => {
        const g = ghostCandidates[name] || {};
        ghostIndex[name] = {
            lat: g.lat ?? null,
            lon: g.lon ?? null,
            routes: Array.from(g.routes instanceof Set ? g.routes : []),
        };
    });
    $ghostStationList.set(ghosts);
    if (typeof window !== 'undefined') {
        window.GHOST_STATION_LIST = ghosts;
        window.GHOST_STATION_INDEX = ghostIndex;
    }

    applyMapStationOverrides(tempIndex, readSavedMapStations());
    applyMapStationOverrides(ghostIndex, readSavedMapStations());
    const indexForRefresh = tempIndex;
    const ghostsForRefresh = ghostIndex;
    const refreshGen = regionSwapGeneration;
    fetchMapStationOverrides().then((fresh) => {
        if (refreshGen !== regionSwapGeneration) return;
        if (!fresh || !Object.keys(fresh).length) return;
        applyMapStationOverrides(indexForRefresh, fresh);
        applyMapStationOverrides(ghostsForRefresh, fresh);
        if ($globalStationIndex.get() === indexForRefresh) {
            $globalStationIndex.set({ ...indexForRefresh });
        }
    }).catch(() => { /* saved pins and timetable coords still stand */ });

    return tempIndex;
}

/**
 * Same-origin schedule dump (`public/data/full-database.json`). Used when IndexedDB
 * is empty so a returning PWA can still paint from the host / SW runtime cache.
 */
async function loadBundledScheduleDump(signal = null) {
    if (typeof fetch === 'undefined') return null;
    const url = withBase('data/full-database.json');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const onAbort = () => { try { ctrl?.abort(); } catch { /* ignore */ } };
    if (signal) {
        if (signal.aborted) return null;
        try { signal.addEventListener('abort', onAbort, { once: true }); } catch { /* ignore */ }
    }
    const timer = setTimeout(onAbort, 4000);
    const startedAt = Date.now();
    waterfallLog('bundled timetable try timeoutMs=4000');
    try {
        const res = await fetch(url, {
            signal: ctrl?.signal,
            cache: 'force-cache',
            headers: { Accept: 'application/json' },
        });
        if (!res || !res.ok) {
            waterfallWarn(`bundled dump miss HTTP ${res ? res.status : 'none'} in ${Date.now() - startedAt}ms`);
            return null;
        }
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('text/html')) {
            waterfallWarn('bundled dump miss HTML (captive or missing file)');
            return null;
        }
        let via = 'unknown';
        try {
            const name = res.url || url;
            const entries = typeof performance !== 'undefined' && performance.getEntriesByName
                ? performance.getEntriesByName(name)
                : [];
            const timing = entries && entries.length ? entries[entries.length - 1] : null;
            if (timing && timing.transferSize === 0 && timing.decodedBodySize > 0) via = 'cache';
            else if (timing && timing.transferSize > 0) via = 'network';
        } catch { /* ignore */ }
        const body = await res.json();
        waterfallLog(`bundled dump hit HTTP ${res.status} via=${via} in ${Date.now() - startedAt}ms`);
        return body;
    } catch (err) {
        waterfallWarn(`bundled dump fail ${err?.name === 'AbortError' ? 'timeout 4000ms' : safeErrorText(err)} in ${Date.now() - startedAt}ms`);
        return null;
    } finally {
        clearTimeout(timer);
        if (signal) {
            try { signal.removeEventListener('abort', onAbort); } catch { /* ignore */ }
        }
    }
}

/** Reveal + stabilize as soon as a route has usable times. Network may still refresh. */
function markSchedulesCoreReady() {
    if (!schedulePaintMs && scheduleLoadStartedAt) {
        schedulePaintMs = Date.now() - scheduleLoadStartedAt;
    }
    if (typeof window === 'undefined') return;
    if (typeof window.revealAppShell === 'function') window.revealAppShell();
    const welcomeModal = typeof document !== 'undefined' ? document.getElementById('welcome-modal') : null;
    const isWelcomeActive = welcomeModal && !welcomeModal.classList.contains('hidden');
    if (!$currentRouteId.get() || isWelcomeActive) return;
    window._appStabilized = true;
    // Community loads when that tab opens. Preloading the room here downloaded
    // the feed, then the unread badge, on every board.
    try {
        sessionStorage.removeItem('nt_safe_mode_inline');
        sessionStorage.removeItem('nt_lifeboat_auto');
    } catch { /* ignore */ }
    if (typeof window.checkAndUnhide === 'function') window.checkAndUnhide();
}

// --- GUARDIAN PHASE B: EAGER RENDERING PROTOCOL ---
async function loadAllSchedulesInner(force = false) {
    const scheduleStartedAt = Date.now();
    schedulePaintMs = 0;
    scheduleLoadStartedAt = scheduleStartedAt;
    if (typeof window !== 'undefined' && window._suppressReloads && !force) {
        waterfallLog('schedule load skipped suppressReloads');
        return;
    }

    let usedCache = false;
    /** What painted the board first this session (cache / bundled / none). */
    let paintedFrom = 'none';
    /** Which network host won the background waterfall (or none / skipped). */
    let networkWon = '';
    /** Per-host outcome so the black box shows the chain, not only the winner. */
    let sourceChain = 'not-started';
    let cacheTier = 'none';
    const currentGen = regionSwapGeneration; 
    
    if (scheduleAbortController) scheduleAbortController.abort();
    scheduleAbortController = new AbortController();
    const fetchSignal = scheduleAbortController.signal;
    const requestedRouteId = $currentRouteId.get();
    
    try {
        // Approvals decide whether today is the holiday sheet. Do not wait on
        // this read before the cached timetable paints.
        void loadHolidayApprovals();

        if (!requestedRouteId) {
            waterfallLog('schedule load skipped no route');
            return;
        }
        const currentRoute = ROUTES[requestedRouteId];
        if (!currentRoute) {
            waterfallLog(`schedule load skipped unknown route=${requestedRouteId}`);
            return;
        }
        const rememberRouteRevision = (database, notify = false) => {
            if ($currentRouteId.get() !== requestedRouteId) return;
            const changed = recordRouteScheduleRevision({
                database,
                route: currentRoute,
                routeId: requestedRouteId,
                dayType: currentDayType,
                storage: safeStorage,
                notify,
            });
            if (changed) showToast('Schedule updated', 'success', 3000);
        };

        const unwrapDatabase = (db, region) => {
            if (!db) return null;
            let regionalData = {};
            if (region === 'GP' && db.gauteng) regionalData = db.gauteng;
            else if (region === 'WC' && db.westerncape) regionalData = db.westerncape;
            else if (region === 'KZN' && db.kzn) regionalData = db.kzn;
            else if (region === 'EC' && db.easterncape) regionalData = db.easterncape;
            else if (region === 'GP' && db.schedules && !db.gauteng) regionalData = db.schedules;
            
            const mergedDb = { ...db, ...regionalData };
            delete mergedDb.gauteng; delete mergedDb.westerncape; delete mergedDb.kzn; delete mergedDb.easterncape; delete mergedDb.schedules;
            // WC pub sheets live under westerncape/public_holidays — flatten for targetDB[key] lookups.
            return flattenPublicHolidays(mergedDb);
        };

        if (!currentRoute.isActive) {
            waterfallLog(`schedule load skipped inactive route=${requestedRouteId}`);
            return;
        }

        // Last-good corridor bans before any board/grid paint (offline + slow overlay fetch).
        try {
            if (!Object.keys($globalExclusions.get() || {}).length) {
                const cachedExcl = readCachedExclusions();
                if (cachedExcl) $globalExclusions.set(cachedExcl);
            }
        } catch { /* ignore */ }

        // 1. EAGER RENDER CACHE LOAD — must run BEFORE any Firebase/trust network calls.
        // Offline PWA relaunch was hanging forever on shadow-ban RTDB get() and never
        // reached IndexedDB, so the board stayed on "Loading stations…".
        const cacheKey = `full_db_${$userRegion.get()}`;
        const cachedDB = await loadFromLocalCache(cacheKey, fetchSignal);
        cacheTier = lastLocalCacheTier;

        if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) return;

        if (cachedDB) {
            try {
                const proposedDB = unwrapDatabase(cachedDB.data, $userRegion.get());
                const proposedSchedules = await processRouteDataFromDBAsync(currentRoute, proposedDB);

                if (currentGen !== regionSwapGeneration) return;

                $fullDatabase.set(proposedDB);
                $schedules.set(proposedSchedules);
                rememberRouteRevision(proposedDB, false);

                usedCache = true;
                paintedFrom = 'cache';
                waterfallLog(`painted from local cache key=${cacheKey} tier=${cacheTier} paintMs=${Date.now() - scheduleStartedAt}`);
                // The station list comes from this line's sheets. The region index
                // and map pins follow, so the dropdown is not waiting on them.
                markSchedulesCoreReady();
                const proposedStationIndex = await buildGlobalStationIndexAsync(proposedDB);
                if (currentGen !== regionSwapGeneration) return;
                $globalStationIndex.set(proposedStationIndex);
                const mList = Object.keys(proposedStationIndex).sort();
                $masterStationList.set(mList);
                if (typeof window !== 'undefined') window.MASTER_STATION_LIST = mList;
            } catch(err) { console.error("🛡️ Guardian: Cached DB shadow-clone parsing failed.", err); }
        } else {
            const bundledDump = await loadBundledScheduleDump(fetchSignal);
            if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) return;
            if (bundledDump) {
                try {
                    const proposedDB = unwrapDatabase(bundledDump, $userRegion.get());
                    const proposedSchedules = await processRouteDataFromDBAsync(currentRoute, proposedDB);
                    if (currentGen !== regionSwapGeneration) return;
                    $fullDatabase.set(proposedDB);
                    $schedules.set(proposedSchedules);
                    rememberRouteRevision(proposedDB, false);
                    usedCache = true;
                    paintedFrom = 'bundled';
                    waterfallLog(`painted from bundled same-origin dump paintMs=${Date.now() - scheduleStartedAt}`);
                    markSchedulesCoreReady();
                    const proposedStationIndex = await buildGlobalStationIndexAsync(proposedDB);
                    if (currentGen !== regionSwapGeneration) return;
                    $globalStationIndex.set(proposedStationIndex);
                    const mList = Object.keys(proposedStationIndex).sort();
                    $masterStationList.set(mList);
                    if (typeof window !== 'undefined') window.MASTER_STATION_LIST = mList;
                    try { await saveToLocalCache(cacheKey, bundledDump, fetchSignal); } catch { /* ignore */ }
                } catch (err) {
                    console.error("🛡️ Guardian: Bundled schedule dump parse failed.", err);
                }
            } else {
                waterfallLog('no local cache and no bundled dump — waiting on network waterfall');
            }
        }


        // 2. BACKGROUND NETWORK SYNC (LIE-FI PROTECTED)
        // Captive Lie-Fi still hard-stops. A false navigator.onLine=false must not
        // skip the waterfall — probeReachability + guardianFetch decide that.
        waterfallLog(`sync start region=${$userRegion.get()} route=${requestedRouteId} force=${!!force} paintedFrom=${paintedFrom} onLine=${typeof navigator !== 'undefined' ? navigator.onLine : '?'} isLieFi=${!!isLieFi}`);
        if (typeof window !== 'undefined' && isLieFi && !force) {
            networkWon = 'halt-lie-fi';
            sourceChain = 'halt-lie-fi';
            waterfallWarn('halt: Lie-Fi hard-stop (background sync skipped)');
            console.log("🛡️ Guardian: Lie-Fi detected. Halting background network sync.");
            // Ensure shell is visible even when cache miss — never leave browser-looking spinner up
            if (typeof window.revealAppShell === 'function') window.revealAppShell();
            if (usedCache || $fullDatabase.get()) markSchedulesCoreReady();
            try { $opsOverlaysReady.set(true); } catch { /* ignore */ }
            return;
        }

        // First-visit IP region guess — only block the network waterfall, never cache paint.
        try { await regionCheckPromise; } catch { /* ignore */ }

        // Cloaked shadow-ban: only when online (Firebase get can hang offline).
        // Never block cached board paint — cloak runs after eager cache above.
        if (typeof window !== 'undefined' && !window.__ntShadowBanCloak && typeof window.trustApplyShadowBanCloak === 'function') {
            try {
                await Promise.race([
                    window.trustApplyShadowBanCloak(),
                    new Promise((r) => setTimeout(r, 3000)),
                ]);
            } catch { /* ignore */ }
        }
        if (typeof window !== 'undefined' && window.__ntShadowBanCloak) {
            await new Promise((r) => setTimeout(r, 2200 + Math.random() * 2800));
            try { $isOffline.set(true); } catch { /* ignore */ }
            // Cached board may already be showing; fail only the network refresh path
            throw new Error('Network request failed');
        }

        // Reachability / captive pre-flight — do not trust navigator.onLine alone
        const reach = await ensureReachabilityProbed();
        waterfallLog(`preflight reach=${reach}`);
        if (reach === 'offline' || reach === 'captive') {
            networkWon = `halt-${reach}`;
            sourceChain = `halt-${reach}`;
            waterfallWarn(`halt: skipping schedule waterfall (reach=${reach})`);
            console.warn("🛡️ Guardian: No usable internet (offline / captive). Skipping network waterfall.");
            try { $opsOverlaysReady.set(true); } catch { /* ignore */ }
            return;
        }
        // 'timeout' / weak: still attempt waterfall — schedules may load slowly
        waterfallLog(`preflight ok to continue (reach=${reach}) — overlays, then cache, timetable copy, database`);

        const burstRegion = $userRegion.get() || '';
        const burstAt = configBurstAtByRegion.get(burstRegion) || 0;
        const burstFresh = !force && burstAt > 0 && (Date.now() - burstAt) < CONFIG_BURST_MS;
        const edgeCacheBucket = Math.floor(Date.now() / 300000);
        if (burstFresh) {
            waterfallLog(`config burst skipped region=${burstRegion} ageMs=${Date.now() - burstAt}`);
        } else {
            configBurstAtByRegion.set(burstRegion, Date.now());
            const dropBurstIfInterrupted = () => {
                if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) {
                    configBurstAtByRegion.delete(burstRegion);
                    return true;
                }
                return false;
            };
            try {
            await fetchGridOrderConfig($userRegion.get(), fetchSignal);
            if (dropBurstIfInterrupted()) return;

            const wasKilled = await checkKillswitch(force);
            if (wasKilled || dropBurstIfInterrupted()) return;

            await Promise.all([
                fetchSpecialEventConfig(force),
                fetchScheduleOverride(false),
                fetchRouteSheets(false),
                fetchFestiveNotice(false),
            ]);
            if (dropBurstIfInterrupted()) return;

        // Ops overlays (ghost trains / disruption badges) — stamp-gated client TTL.
        const overlayNow = Date.now();
        const exclFresh = !force
            && exclusionsOverlayBucket === String(edgeCacheBucket)
            && (overlayNow - exclusionsOverlayAt) < OVERLAY_TTL_MS
            && Object.keys($globalExclusions.get() || {}).length > 0;
        const disrFresh = !force
            && disruptionsOverlayBucket === String(edgeCacheBucket)
            && (overlayNow - disruptionsOverlayAt) < OVERLAY_TTL_MS
            && $opsOverlaysReady.get();
        if (!exclFresh) {
            try {
                const exclResp = await guardianFetch(`${DYNAMIC_BASE_URL}exclusions.json?t=${edgeCacheBucket}`, { signal: fetchSignal }, 4000);
                if (exclResp.ok) {
                    const exclData = await exclResp.json();
                    if (exclData) {
                        const nextExclusions = pruneExclusionsTree(exclData);
                        $globalExclusions.set(nextExclusions);
                        writeCachedExclusions(nextExclusions);
                        exclusionsOverlayAt = Date.now();
                        exclusionsOverlayBucket = String(edgeCacheBucket);
                    }
                }
            } catch (e) {
                console.warn('Exclusions fetch failed, using defaults.');
                try {
                    if (!Object.keys($globalExclusions.get() || {}).length && DEFAULT_EXCLUSIONS) {
                        $globalExclusions.set({ ...DEFAULT_EXCLUSIONS });
                    }
                } catch { /* ignore */ }
            }
        }

        if (!disrFresh) {
            try {
                const disrResp = await guardianFetch(`${DYNAMIC_BASE_URL}disruptions.json?t=${edgeCacheBucket}`, { signal: fetchSignal }, 4000);
                if (disrResp.ok) {
                    const disrData = await disrResp.json();
                    if (disrData) {
                        const now = Date.now();
                        const nextDisruptions = {};
                        Object.keys(disrData).forEach((routeKey) => {
                            const routeObj = disrData[routeKey];
                            if (routeObj && typeof routeObj === 'object') {
                                Object.values(routeObj).forEach((d) => {
                                    if (d && d.routeId && (!d.expiresAt || d.expiresAt > now)) {
                                        if (!nextDisruptions[d.routeId]) nextDisruptions[d.routeId] = [];
                                        nextDisruptions[d.routeId].push(d);
                                    }
                                });
                            }
                        });
                        $globalDisruptions.set(nextDisruptions);
                        disruptionsOverlayAt = Date.now();
                        disruptionsOverlayBucket = String(edgeCacheBucket);
                    }
                }
            } catch (e) {
                console.warn('Disruptions fetch failed.');
            }
        }
            } catch (err) {
                configBurstAtByRegion.delete(burstRegion);
                throw err;
            }
        }
        // Planner must know overlays finished loading (even empty/failed) so it
        // does not publish sinkhole-blind itineraries, then "magically" gain alerts later.
        try { $opsOverlaysReady.set(true); } catch { /* ignore */ }

        // GUARDIAN SMART SYNC: ping lastUpdated only — skip the multi-MB payload
        // when the cached regional DB is already current (critical on metered 3G).
        // WC public holidays sync under westerncape/public_holidays without bumping the
        // root westerncape/lastUpdated, so also ping that child stamp / require *_pub keys.
        let needsDownload = true;
        const fullDatabase = $fullDatabase.get();
        if (usedCache && !force && fullDatabase && fullDatabase.lastUpdated) {
            try {
                const regionCode = $userRegion.get();
                const nodePath = String(REGIONS[regionCode]?.dbNode || '').replace(/\.json$/i, '');
                if (nodePath) {
                    const pingUrl = `${DYNAMIC_BASE_URL}${nodePath}/lastUpdated.json?t=${edgeCacheBucket}`;
                    const pingRes = await guardianFetch(pingUrl, { signal: fetchSignal }, 4000);
                    if (pingRes.ok) {
                        const remoteUpdated = await pingRes.json();
                        if (remoteUpdated && remoteUpdated === fullDatabase.lastUpdated) {
                            let pubStale = false;
                            if (regionCode === 'WC') {
                                const hasPubSheets = Object.keys(fullDatabase).some((k) => (
                                    typeof k === 'string'
                                    && k.endsWith('_pub')
                                    && !k.endsWith('_meta')
                                    && !k.endsWith('_zone')
                                ));
                                try {
                                    const pubPingUrl = `${DYNAMIC_BASE_URL}${nodePath}/public_holidays/lastUpdated.json?t=${edgeCacheBucket}`;
                                    const pubPingRes = await guardianFetch(pubPingUrl, { signal: fetchSignal }, 4000);
                                    if (pubPingRes.ok) {
                                        const remotePubUpdated = await pubPingRes.json();
                                        if (remotePubUpdated
                                            && (!hasPubSheets || remotePubUpdated !== fullDatabase.publicHolidaysLastUpdated)) {
                                            pubStale = true;
                                            console.log('🛡️ Guardian Smart Sync: WC public_holidays updated — forcing schedule refresh.');
                                        }
                                    } else if (!hasPubSheets) {
                                        pubStale = true;
                                    }
                                } catch {
                                    if (!hasPubSheets) pubStale = true;
                                }
                            }
                            if (!pubStale) {
                                console.log('🛡️ Guardian Smart Sync: Schedule is up-to-date. Skipping heavy payload download.');
                                needsDownload = false;
                            }
                        }
                    } else if (usedCache) {
                        needsDownload = false;
                        waterfallLog('lastUpdated did not answer — keeping the timetable already painted');
                    }
                }
            } catch (e) {
                if (usedCache) {
                    needsDownload = false;
                    waterfallLog('lastUpdated did not answer — keeping the timetable already painted');
                } else {
                    console.warn('Smart Sync Ping failed, proceeding with full data fetch.', e);
                }
            }
        }

        if (needsDownload) {
            let newDatabase = null;
            let fetchSuccess = false;
            // Edge first, GitHub dump next, Firebase region file only with nothing painted.
            const sourcesToTry = ['CLOUDFLARE', 'GITHUB', 'FIREBASE'];
            const SOURCE_TIMEOUT_MS = { CLOUDFLARE: 8000, FIREBASE: 7000, GITHUB: 8000 };
            // A timed-out probe used to skip the edge and bill Firebase for the
            // region file. The edge is still the first read. Firebase is last,
            // and only when this phone has nothing painted yet.
            if (!preferredCacheBaseUrl) {
                preferredCacheBaseUrl = CACHE_EDGE_URL;
                waterfallWarn('cache probe missed — still trying the cache before the timetable copy');
            }
            let scheduleSources = sourcesToTry;
            if (paintedFrom === 'cache' || paintedFrom === 'bundled') {
                scheduleSources = scheduleSources.filter((key) => key !== 'FIREBASE');
                waterfallLog('timetable already painted — skipping the database timetable');
            }
            /** Hard ceiling so a blackhole radio cannot sit on Loading stations for minutes. */
            const WATERFALL_BUDGET_MS = 18_000;
            let wonSource = '';
            const sourceOutcomes = [];
            const downloadStartedAt = Date.now();

            waterfallLog(`schedule download start sources=${scheduleSources.join('→')} region=${$userRegion.get()} budgetMs=${WATERFALL_BUDGET_MS} cache=${shortHost(preferredCacheBaseUrl || 'skipped')}`);

            for (const sourceKey of scheduleSources) {
                if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) {
                    sourceOutcomes.push(`${sourceKey}:aborted`);
                    sourceChain = sourceOutcomes.join('>');
                    waterfallWarn(`schedule download aborted before ${sourceKey}`);
                    return;
                }

                const elapsed = Date.now() - downloadStartedAt;
                const budgetLeft = WATERFALL_BUDGET_MS - elapsed;
                if (budgetLeft < 1200) {
                    sourceOutcomes.push(`${sourceKey}:skipped-budget`);
                    waterfallWarn(`budget exhausted (${elapsed}ms) — skipping ${sourceKey} and later sources`);
                    break;
                }

                let regionDbUrl = "";
                if (PIPELINE_SOURCES[sourceKey]) {
                    const sourceConfig = PIPELINE_SOURCES[sourceKey];
                    const nodePath = sourceConfig.useRootNode ? REGIONS[$userRegion.get()].rootNode : REGIONS[$userRegion.get()].dbNode;
                    const base = sourceKey === 'CLOUDFLARE' && preferredCacheBaseUrl
                        ? preferredCacheBaseUrl
                        : sourceConfig.url;
                    regionDbUrl = base + nodePath;
                }
                const separator = regionDbUrl.includes('?') ? '&' : '?';
                regionDbUrl += `${separator}t=${Date.now()}`;

                try {
                    const preferred = SOURCE_TIMEOUT_MS[sourceKey] || 7000;
                    const timeoutMs = Math.max(1200, Math.min(preferred, budgetLeft));
                    waterfallLog(`try ${sourceKey} host=${shortHost(regionDbUrl)} timeoutMs=${timeoutMs} budgetLeftMs=${budgetLeft}`);
                    const response = await guardianFetch(
                        regionDbUrl,
                        { signal: fetchSignal, ntSoftNetwork: true },
                        timeoutMs,
                    );
                    if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) {
                        sourceOutcomes.push(`${sourceKey}:aborted`);
                        sourceChain = sourceOutcomes.join('>');
                        waterfallWarn(`aborted after ${sourceKey} response`);
                        return;
                    }
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    newDatabase = await response.json();
                    if (!newDatabase) throw new Error("Empty database payload");
                    fetchSuccess = true;
                    wonSource = sourceKey;
                    sourceOutcomes.push(`${sourceKey}:ok`);
                    waterfallLog(`success ${sourceKey} HTTP ${response.status} in ${Date.now() - downloadStartedAt}ms`);
                    break; 
                } catch (e) {
                    // Only cancel the whole waterfall on route/user abort — never on
                    // per-host timeout (old bug: AbortError skipped GitHub entirely).
                    if (e.name === 'AbortError' && fetchSignal.aborted) {
                        sourceOutcomes.push(`${sourceKey}:aborted`);
                        sourceChain = sourceOutcomes.join('>');
                        throw e;
                    }
                    sourceOutcomes.push(`${sourceKey}:fail`);
                    waterfallWarn(`fail ${sourceKey}: ${safeErrorText(e)} — trying next`);
                }
            }
            sourceChain = sourceOutcomes.join('>') || 'none';

            if (!fetchSuccess || !newDatabase) {
                // Last resort: same-origin dump already tried at boot, but retry if
                // eager cache missed and every remote host failed (slow phones / TUKS).
                if (!$fullDatabase.get()) {
                    waterfallWarn('all remotes failed — retrying bundled same-origin dump');
                    try {
                        const bundledDump = await loadBundledScheduleDump(fetchSignal);
                        if (bundledDump) {
                            newDatabase = bundledDump;
                            fetchSuccess = true;
                            wonSource = 'BUNDLED';
                            sourceChain = `${sourceChain}>BUNDLED:ok`;
                            waterfallLog('success BUNDLED same-origin dump');
                        }
                    } catch (bundleErr) {
                        waterfallWarn(`bundled dump failed: ${safeErrorText(bundleErr)}`);
                    }
                }
            }

            if (!fetchSuccess || !newDatabase) {
                if ($fullDatabase.get()) {
                    networkWon = 'kept-painted';
                    sourceChain = `${sourceChain}>kept-painted`;
                    waterfallWarn('all remotes failed — keeping the timetable already painted');
                } else {
                    sourceChain = `${sourceChain}>BUNDLED:fail`;
                    waterfallWarn('all sources failed (cache, timetable copy, database, bundled)');
                    throw new Error("All data pipeline endpoints failed");
                }
            }

            if (fetchSuccess && newDatabase) {
            const newStr = JSON.stringify(newDatabase);
            const oldStr = cachedDB ? JSON.stringify(cachedDB.data) : "";
            const downloadedDB = unwrapDatabase(newDatabase, $userRegion.get());

            if (newStr !== oldStr) {
                if (fetchSignal.aborted || $currentRouteId.get() !== requestedRouteId) return; 
                
                try {
                    const proposedSchedules = await processRouteDataFromDBAsync(currentRoute, downloadedDB);
                    if (currentGen !== regionSwapGeneration) return;

                    $fullDatabase.set(downloadedDB);
                    $schedules.set(proposedSchedules);
                    const proposedStationIndex = await buildGlobalStationIndexAsync(downloadedDB);
                    if (currentGen !== regionSwapGeneration) return;
                    $globalStationIndex.set(proposedStationIndex);
                    
                    const mList = Object.keys(proposedStationIndex).sort();
                    $masterStationList.set(mList);
                    if (typeof window !== 'undefined') window.MASTER_STATION_LIST = mList;

                    if (wonSource !== 'BUNDLED') {
                        await saveToLocalCache(cacheKey, newDatabase, fetchSignal);
                    } else {
                        try { await saveToLocalCache(cacheKey, newDatabase, fetchSignal); } catch { /* ignore */ }
                    }
                    networkWon = wonSource;
                    waterfallLog(`applied ${wonSource} payload and saved local cache`);
                } catch(e) { throw e; }
            } else {
                networkWon = wonSource;
                waterfallLog(`applied ${wonSource} but payload unchanged vs cache`);
            }
            rememberRouteRevision(downloadedDB, true);
            }
        } else {
            networkWon = 'skipped-cache-current';
            sourceChain = 'skipped-cache-current';
            waterfallLog('schedule download skipped (smart sync: cache already current)');
        }
    } catch (error) {
        if (error.name === 'AbortError') return;
        waterfallWarn(`sync error: ${safeErrorText(error)}`);
        console.error("Fetch Error:", error);
        const hasUsableData = !!$fullDatabase.get();
        // Fetch errors on a slow-but-online radio must not flash the dock.
        if (!usedCache && !hasUsableData && typeof document !== 'undefined'
            && typeof navigator !== 'undefined' && !navigator.onLine) {
            try { scheduleOfflineChrome(); } catch { /* ignore */ }
        }
    } finally {
        const scheduleMs = Date.now() - scheduleStartedAt;
        waterfallLog(
            `session summary paintedFrom=${paintedFrom} tier=${cacheTier} networkWon=${networkWon || 'none'} `
            + `chain=${sourceChain} tried=CLOUDFLARE>GITHUB>FIREBASE region=${$userRegion.get()} route=${requestedRouteId} `
            + `aborted=${fetchSignal && fetchSignal.aborted ? 'yes' : 'no'} ms=${scheduleMs} paintMs=${schedulePaintMs || 0}`
        );
        if (scheduleMs >= 8000) {
            waterfallWarn(`slow schedule load ${scheduleMs}ms paintMs=${schedulePaintMs || 0} paintedFrom=${paintedFrom} chain=${sourceChain}`);
        }
        if (fetchSignal && fetchSignal.aborted) return;

        const forceReloadBtn = typeof document !== 'undefined' ? document.getElementById('force-reload-btn') : null;
        if (forceReloadBtn) {
            forceReloadBtn.disabled = false;
            const reloadIcon = forceReloadBtn.querySelector('svg');
            if (reloadIcon) reloadIcon.classList.remove('spinning');
        }

        const mainContent = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
        if ($currentRouteId.get() && mainContent) mainContent.style.display = '';

        // Never leave the board on "Loading stations..." after the sync attempt.
        // IndexedDB/bundled already painted when available; this covers cold fails too.
        if (typeof window !== 'undefined') {
            try { window.revealAppShell?.(true); } catch { /* ignore */ }
        }

        const welcomeModal = typeof document !== 'undefined' ? document.getElementById('welcome-modal') : null;
        const isWelcomeActive = welcomeModal && !welcomeModal.classList.contains('hidden');
        if (typeof window !== 'undefined' && $currentRouteId.get() && !isWelcomeActive) {
            markSchedulesCoreReady();
            try {
                if ($masterStationList.get()?.length && typeof window.populateStationList === 'function') {
                    window.populateStationList();
                }
            } catch { /* ignore */ }
            const baseType = window.__ntPreOverrideDayType || window.currentDayType || currentDayType;
            maybePromptScheduleOverride(baseType).catch(() => { /* ignore */ });
            // Home-board auto notices (alerts / holidays) wait for stabilize + route.
            nudgeHomeAutoNotices();
        }
    }
}

/** In-flight schedule stamp check or download, or null when the radio is free. */
export function pendingScheduleLoad() {
    return loadAllSchedulesInFlight;
}

/** Public entry: share one in-flight load per route unless force=true. */
export async function loadAllSchedules(force = false) {
    const routeId = $currentRouteId.get() || '';
    const key = `${regionSwapGeneration}|${routeId}|${force ? 1 : 0}`;
    if (!force && loadAllSchedulesInFlight && loadAllSchedulesInFlightKey === key) {
        return loadAllSchedulesInFlight;
    }
    // A forced refresh supersedes a soft in-flight load.
    loadAllSchedulesInFlightKey = key;
    const run = loadAllSchedulesInner(force).finally(() => {
        if (loadAllSchedulesInFlightKey === key) {
            loadAllSchedulesInFlight = null;
            loadAllSchedulesInFlightKey = '';
        }
    });
    loadAllSchedulesInFlight = run;
    return run;
}

/**
 * SPA deeplink boot parity: loadAllSchedules no-ops without a route.
 * Prefer the user-pinned default; otherwise browse the first active route
 * without writing it as a pin.
 */
export function ensureRoutePinnedForRegion(region, options = {}) {
    const target = ['GP', 'WC', 'KZN', 'EC'].includes(region) ? region : ($userRegion.get() || 'GP');
    const current = $userRegion.get() || 'GP';
    const persistRegion = options.persistRegion !== false;

    if (current !== target) {
        console.log(`🛡️ Guardian: Deeplink soft region pin ${current} → ${target}`);
        regionSwapGeneration++;
        let previousRegion = '';
        if (!persistRegion) {
            try { previousRegion = safeStorage.getItem('userRegion') || ''; } catch { /* ignore */ }
        }
        $userRegion.set(target);
        syncRegionDisplayDom(target);
        if (persistRegion) {
            try { safeStorage.setItem('userRegion', target); } catch { /* ignore */ }
        } else {
            // The region atom writes storage. Put the saved choice back so a link cannot replace it.
            try {
                if (previousRegion) safeStorage.setItem('userRegion', previousRegion);
                else safeStorage.removeItem('userRegion');
            } catch { /* ignore */ }
            waterfallLog(`seo handoff browses ${target} and keeps saved userRegion`);
        }
        try { window.syncCrmRegionAnalytics?.(target); } catch { /* ignore */ }
        // Drop the active sheet only. Other regions' memory timetable entries stay
        // so a wedged IndexedDB can still paint the commuter's home region.
        waterfallLog(`region view ${current} → ${target} kept memory keys=${Object.keys(memoryFallbackCache).join(',') || 'none'}`);
        $fullDatabase.set(null);
        $schedules.set({});
        $globalStationIndex.set({});
        $masterStationList.set([]);
        $ghostStationList.set([]);
        if (typeof window !== 'undefined') {
            window.MASTER_STATION_LIST = [];
            window.GHOST_STATION_LIST = [];
            window.GHOST_STATION_INDEX = {};
        }
        currentScheduleData = {};
        lastTrackedOD = null;
        $currentRouteId.set(null);
        applyMapImageForRegion(target);
    }

    let routeId = $currentRouteId.get();
    if (routeId && ROUTES[routeId]?.region === target && ROUTES[routeId]?.isActive) {
        return routeId;
    }

    let savedDefault = null;
    try { savedDefault = safeStorage.getItem('defaultRoute_' + target); } catch { /* ignore */ }
    if (savedDefault && ROUTES[savedDefault]?.region === target && ROUTES[savedDefault]?.isActive) {
        routeId = savedDefault;
    } else {
        // Browse-only fallback for deeplink / schedule boot — never auto-pin.
        const first = Object.values(ROUTES).find(
            (r) => r.region === target && r.isActive && r.id !== 'special_event'
        );
        routeId = first?.id || null;
    }

    if (routeId) $currentRouteId.set(routeId);
    return routeId;
}

export function executeRegionSwap(newRegion, isFromWelcomeScreen = false) {
    console.log(`🛡️ Guardian: Executing seamless SPA region swap to ${newRegion}...`);
    regionSwapGeneration++;
    
    $userRegion.set(newRegion);
    syncRegionDisplayDom(newRegion);
    try { window.syncCrmRegionAnalytics?.(newRegion); } catch { /* ignore */ }

    waterfallLog(`region swap to ${newRegion} kept memory keys=${Object.keys(memoryFallbackCache).join(',') || 'none'}`);
    $fullDatabase.set(null); 
    $schedules.set({});
    $globalStationIndex.set({}); 
    $masterStationList.set([]);
    $ghostStationList.set([]);
        if (typeof window !== 'undefined') {
            window.MASTER_STATION_LIST = [];
            window.GHOST_STATION_LIST = [];
            window.GHOST_STATION_INDEX = {};
        }
    currentScheduleData = {};
    lastTrackedOD = null;
    $currentRouteId.set(null);

    if (typeof document !== 'undefined') {
        // Keep shell visible; show Loading schedules… instead of a blank board.
        // Welcome already has its list. The loader would flash behind it.
        if (!isFromWelcomeScreen) showRegionSwapLoader();
        const mainContent = document.getElementById('main-content');
        if (mainContent) mainContent.style.display = '';

        const stationSelect = document.getElementById('station-select');
        if (stationSelect) {
            stationSelect.innerHTML = '<option value="">Loading stations...</option>';
            stationSelect.value = '';
        }

        const searchInput = document.getElementById('station-search-input');
        if (searchInput) {
            searchInput.value = '';
            delete searchInput.dataset.resolvedValue;
        }

        const plannerFrom = document.getElementById('planner-from-search');
        const plannerTo = document.getElementById('planner-to-search');
        const plannerFromSelect = document.getElementById('planner-from');
        const plannerToSelect = document.getElementById('planner-to');
        if (plannerFrom) { plannerFrom.value = ''; delete plannerFrom.dataset.resolvedValue; }
        if (plannerTo) { plannerTo.value = ''; delete plannerTo.dataset.resolvedValue; }
        if (plannerFromSelect) {
            plannerFromSelect.innerHTML = '<option value="">Loading stations...</option>';
            plannerFromSelect.value = '';
        }
        if (plannerToSelect) {
            plannerToSelect.innerHTML = '<option value="">Loading stations...</option>';
            plannerToSelect.value = '';
        }

        if (typeof window !== 'undefined' && typeof window.clearPlannerStationMemory === 'function') {
            window.clearPlannerStationMemory();
        }
        if (typeof window !== 'undefined' && typeof window.hidePlannerResults === 'function') {
            window.hidePlannerResults();
        }
    }

    if (typeof window !== 'undefined' && window.Renderer?.renderRouteMenu) {
        window.Renderer.renderRouteMenu('route-list', getRoutesForCurrentRegion(), null);
    }

    applyMapImageForRegion(newRegion);

    // Welcome-screen swaps must not auto-assign / download (race with route pick)
    if (isFromWelcomeScreen) {
        console.log("🛡️ Guardian: Region swapped from Welcome Screen. Skipping auto-assign to prevent race condition.");
        hideRegionSwapLoader();
        return;
    }

    // Restore only a route the user previously pinned for this region.
    // Never invent first-in-list as current/pinned — leave that to the route modal.
    let savedDefault = null;
    try { savedDefault = safeStorage.getItem('defaultRoute_' + newRegion); } catch (e) {}

    let nextRouteId = null;
    if (
        savedDefault &&
        ROUTES[savedDefault] &&
        ROUTES[savedDefault].region === newRegion &&
        ROUTES[savedDefault].isActive
    ) {
        nextRouteId = savedDefault;
    }

    const swapGen = regionSwapGeneration;
    const openRoutePickerAfterSwap = () => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        setTimeout(() => {
            if (swapGen !== regionSwapGeneration) return;
            // Pinned restore or the commuter already picked — stay on the board.
            if ($currentRouteId.get()) return;
            if (window.Renderer?.renderRouteMenu) {
                window.Renderer.renderRouteMenu(
                    'route-list',
                    getRoutesForCurrentRegion(),
                    $currentRouteId.get()
                );
            }
            openSmoothModal('route-modal');
        }, 280);
    };

    if (nextRouteId) {
        $currentRouteId.set(nextRouteId);
        if (typeof window !== 'undefined' && typeof window.updatePinUI === 'function') window.updatePinUI();
        if (typeof window !== 'undefined' && typeof window.updateNextTrainView === 'function') {
            window.updateNextTrainView();
        }

        // Rewrite destination headers immediately (do not wait for schedules / findNextTrains).
        const nextRoute = ROUTES[nextRouteId];
        if (nextRoute && typeof document !== 'undefined') {
            const uiDestA = (typeof window !== 'undefined' && window.Renderer?._applyUIIntercepts)
                ? window.Renderer._applyUIIntercepts(nextRoute.destA)
                : String(nextRoute.destA || '').replace(/ STATION/gi, '');
            const uiDestB = (typeof window !== 'undefined' && window.Renderer?._applyUIIntercepts)
                ? window.Renderer._applyUIIntercepts(nextRoute.destB)
                : String(nextRoute.destB || '').replace(/ STATION/gi, '');
            const pretH = document.getElementById('pretoria-header');
            const pienH = document.getElementById('pienaarspoort-header');
            if (pretH) {
                const span = pretH.querySelector('[data-header-dest]');
                if (span) span.textContent = uiDestA;
                else pretH.innerHTML = `Next Train to <span data-header-dest class="text-blue-500 dark:text-blue-400">${uiDestA}</span>`;
            }
            if (pienH) {
                const span = pienH.querySelector('[data-header-dest]');
                if (span) span.textContent = uiDestB;
                else pienH.innerHTML = `Next Train to <span data-header-dest class="text-blue-500 dark:text-blue-400">${uiDestB}</span>`;
            }
        }

        const pret = typeof document !== 'undefined' ? document.getElementById('pretoria-time') : null;
        const pien = typeof document !== 'undefined' ? document.getElementById('pienaarspoort-time') : null;
        if (window.Renderer?.renderPlaceholder) {
            window.Renderer.renderPlaceholder(pret, pien);
        } else if (window.Renderer?.renderSkeletonLoader) {
            if (pret) window.Renderer.renderSkeletonLoader(pret);
            if (pien) window.Renderer.renderSkeletonLoader(pien);
        }

        loadAllSchedules(false).then(() => {
            hideRegionSwapLoader();
            if (typeof window !== 'undefined' && typeof window.checkServiceAlerts === 'function') {
                window.checkServiceAlerts();
            }
            if (typeof window !== 'undefined' && typeof window.populateStationList === 'function') {
                window.populateStationList();
            }
            if (typeof window !== 'undefined' && typeof window.findNextTrains === 'function') {
                window.findNextTrains();
            }
            if (typeof window !== 'undefined' && typeof window.updateNextTrainView === 'function') {
                window.updateNextTrainView();
            }
            const mainContent = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
            if (mainContent) mainContent.style.display = '';
            // Route already restored from the pin — do not bounce back to Select Route.
        }).catch(() => {
            hideRegionSwapLoader();
            // Still unlock the board with correct region headers if download fails.
            if (typeof window !== 'undefined' && typeof window.findNextTrains === 'function') {
                window.findNextTrains();
            }
            const mainContent = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
            if (mainContent) mainContent.style.display = '';
        });
    } else {
        hideRegionSwapLoader();
        if (typeof window !== 'undefined' && typeof window.updatePinUI === 'function') window.updatePinUI();
        const mainContent = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
        if (mainContent) mainContent.style.display = '';
        openRoutePickerAfterSwap();
    }
}

function regionDisplayName(code) {
    if (code === 'WC') return 'Western Cape';
    if (code === 'KZN') return 'KwaZulu-Natal';
    if (code === 'EC') return 'Eastern Cape';
    return 'Gauteng';
}

/**
 * SPA-parity region change: offline cache gate + confirm modal, then executeRegionSwap.
 * Call this from sidenav / route-modal region pickers — not executeRegionSwap directly.
 */
export async function handleRegionChange(newRegion, selectElement = null) {
    const current = $userRegion.get() || 'GP';
    if (!newRegion || newRegion === current) return;

    if (selectElement) selectElement.value = current;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cachedData = await loadFromLocalCache(`full_db_${newRegion}`);
        if (!cachedData) {
            showToast(
                `Internet required to download ${regionDisplayName(newRegion)} schedules for the first time.`,
                'error',
                4000
            );
            return;
        }
    }

    const confirmModal = typeof document !== 'undefined'
        ? document.getElementById('region-confirm-modal')
        : null;
    const title = document.getElementById('region-confirm-title');
    const desc = document.getElementById('region-confirm-desc');
    const actionBtn = document.getElementById('region-confirm-action-btn');
    const cancelBtn = document.getElementById('region-cancel-btn');

    if (!confirmModal || !actionBtn) {
        safeStorage.setItem('userRegion', newRegion);
        executeRegionSwap(newRegion);
        return;
    }

    try { history.pushState({ modal: 'region-confirm' }, '', '#regionconfirm'); } catch (e) {}
    if (title) title.textContent = 'Switch region?';
    if (desc) desc.textContent = `Are you sure you want to switch to ${regionDisplayName(newRegion)}?`;

    if (typeof window !== 'undefined' && typeof window.closeAppHub === 'function') {
        window.closeAppHub(true);
    }
    setTimeout(() => openSmoothModal('region-confirm-modal'), 50);

    const confirmAction = () => {
        safeStorage.setItem('userRegion', newRegion);
        closeSmoothModal('region-confirm-modal');
        closeSmoothModal('route-modal');
        if (typeof location !== 'undefined' && location.hash === '#regionconfirm') {
            try { history.replaceState({ view: 'home' }, '', '#home'); } catch (e) {}
        }
        setTimeout(() => executeRegionSwap(newRegion), 350);
    };
    const cancelAction = () => {
        // Restore labels to the still-active region (never leave the attempted pick showing)
        syncRegionDisplayDom(current);
        closeSmoothModal('region-confirm-modal');
        if (typeof location !== 'undefined' && location.hash === '#regionconfirm') {
            try { history.replaceState({ view: 'home' }, '', '#home'); } catch (e) {}
        }
    };

    actionBtn.onclick = confirmAction;
    if (cancelBtn) cancelBtn.onclick = cancelAction;
}

export function updateTime() {
    try {
        let day, timeString;
        let dateToCheck = null; 
        const windowSim = typeof window !== 'undefined' && !!window.isSimMode;
        const simActive = $isSimMode.get() || windowSim;
        if (windowSim && !$isSimMode.get()) {
            try { $isSimMode.set(true); } catch { /* ignore */ }
        }
        if (simActive && typeof window !== 'undefined' && window.simTimeStr && !$simTime.get()) {
            try { $simTime.set(window.simTimeStr); } catch { /* ignore */ }
        }
        
        if (simActive) {
            timeString = $simTime.get() || (typeof window !== 'undefined' ? window.simTimeStr : null) || '12:00:00';
            // Only honour #sim-date when the admin chose "Specific Date".
            // initAutoSim pre-fills today; switching Day Type to Weekday used to
            // leave that Sunday/Saturday value in the hidden input and win here.
            if (simUsesSpecificDate()) {
                const dateInput = typeof document !== 'undefined' ? document.getElementById('sim-date') : null;
                if (dateInput instanceof HTMLInputElement && dateInput.value) {
                    const parts = dateInput.value.split('-').map(Number);
                    if (parts.length === 3) {
                        dateToCheck = new Date(parts[0], parts[1] - 1, parts[2]);
                        day = dateToCheck.getDay();
                    }
                }
            }
            if (day === undefined || day === null) {
                const idx = (typeof window !== 'undefined' && window.__ntSimDayIndex != null)
                    ? Number(window.__ntSimDayIndex)
                    : (typeof window !== 'undefined' && window.simDayIndex != null ? Number(window.simDayIndex) : currentDayIndex);
                day = Number.isFinite(idx) ? idx : currentDayIndex;
            }
        } else {
            const now = new Date();
            day = now.getDay(); 
            const p = n => (n < 10 ? '0' + n : n);
            timeString = p(now.getHours()) + ":" + p(now.getMinutes()) + ":" + p(now.getSeconds());
            dateToCheck = now;
        }
        
        currentTime = timeString;
        
        // DOM Updates are safe if we check window
        if (typeof document !== 'undefined') {
            const currentTimeEl = document.getElementById('current-time');
            if (currentTimeEl) {
                if (simActive) {
                    // HH:MM is enough for ops; seconds would jitter without adding clarity
                    const short = String(timeString || '').slice(0, 5);
                    currentTimeEl.textContent = `${short} · SIM`;
                    currentTimeEl.classList.remove('hidden');
                    currentTimeEl.setAttribute('aria-hidden', 'false');
                } else {
                    currentTimeEl.textContent = '';
                    currentTimeEl.classList.add('hidden');
                    currentTimeEl.setAttribute('aria-hidden', 'true');
                }
            }
        }
        
        let dateKey = null;
        let holidayType = null;
        const regionCode = $userRegion.get() || 'GP';
        if (dateToCheck) {
            var m = String(dateToCheck.getMonth() + 1).padStart(2, '0');
            var d = String(dateToCheck.getDate()).padStart(2, '0');
            dateKey = m + "-" + d;
            holidayType = resolveHolidayDayType(dateKey, regionCode, dateToCheck.getFullYear())
                || SPECIAL_DATES[dateKey]
                || null;
        }
        // Calendar Sunday wins over public holiday; WC remaps holiday saturday → public_holiday.
        let newDayType = resolveOperatingDayType(day, holidayType, regionCode);

        const preOverrideDayType = newDayType;
        newDayType = resolveDayTypeWithOverride(newDayType, regionCode);
        
        const dayTypeBefore = currentDayType;
        if (newDayType !== currentDayType) {
            currentDayType = newDayType; 
            currentDayIndex = day; 
        } else { 
            currentDayIndex = day; 
        }
        const dayTypeChanged = currentDayType !== dayTypeBefore;

        paintHeaderDayLabel({
            calendarDay: day,
            dayType: newDayType,
            dateKey,
            region: regionCode,
        });

        // Planner / legacy shims read these from window (after dayType settles)
        if (typeof window !== 'undefined') {
            window.currentTime = currentTime;
            window.currentDayType = currentDayType;
            window.currentDayIndex = currentDayIndex;
            window.__ntPreOverrideDayType = preOverrideDayType;
        }

        // --- MINUTE CHANGE THROTTLED RECALCULATION & LIVE REACTION ---
        let currentMinute = -1;
        if (simActive) {
            const simTimeStr = $simTime.get() || "12:00:00";
            const parts = simTimeStr.split(':');
            if (parts.length > 1) currentMinute = parseInt(parts[1], 10);
        } else {
            currentMinute = new Date().getMinutes();
        }

        // Recalculate once per minute; in sim mode only when sim minute/day changes (not every second).
        // A holiday approval can change the day sheet inside the same minute.
        const simDayKey = simActive ? `${day}|${timeString.slice(0, 5)}` : null;
        const shouldRecalc = dayTypeChanged || (simActive
            ? (window.__ntLastSimKey !== simDayKey)
            : (lastRenderedMinute !== currentMinute));
        if (shouldRecalc) {
            if (simActive) window.__ntLastSimKey = simDayKey;
            else lastRenderedMinute = currentMinute;
            
            if (typeof window !== 'undefined') {
                if (typeof window.findNextTrains === 'function') {
                    window.__ntQuietBoardPaint = true;
                    try {
                        window.findNextTrains();
                    } finally {
                        window.__ntQuietBoardPaint = false;
                    }
                }
                if (dayTypeChanged && typeof window.updateLastUpdatedText === 'function') {
                    window.updateLastUpdatedText();
                }
                
                if (typeof window.updateFareDisplay === 'function') {
                    const activeRoute = $currentRouteId.get();
                    let sKey = null;
                    if (activeRoute && ROUTES[activeRoute]) {
                        const fareAsOf = currentDayType === 'sunday'
                            ? sundaySheetAsOf(currentDayIndex, typeof window !== 'undefined' ? window.__ntPreOverrideDayType : null)
                            : null;
                        sKey = routeSheetKeyForDay(ROUTES[activeRoute], currentDayType, 'a', fareAsOf);
                    }
                    window.updateFareDisplay(sKey, currentTime);
                }
            }
        }

    } catch(e) { console.error("Error in updateTime", e); }
}

export function startClock() { 
    updateTime(); 
    if (typeof window !== 'undefined') {
        setInterval(updateTime, 1000);
    }
}

const PULL_ARM_PX = 168;
const PULL_CLAIM_PX = 36;
const PULL_RING_R = 16;
const PULL_RING_C = 2 * Math.PI * PULL_RING_R;

function alertsChannelOpen() {
    const el = document.getElementById('alerts-channel');
    return !!(el && !el.classList.contains('hidden'));
}

function pullRefreshBlocked() {
    if (typeof document === 'undefined') return true;
    if (document.body.classList.contains('sidenav-open')) return true;
    // Alerts is its own list. A pull there still reloads alerts, including when
    // Community is the tab underneath.
    if (alertsChannelOpen()) return false;
    if (document.body.classList.contains('modal-active')) return true;
    if (document.getElementById('app-scroll')?.classList.contains('is-tab-swiping')) return true;
    const tab = safeStorage.getItem('activeTab') || 'next-train';
    // Community keeps its own refresh button and its own message scroller.
    // Map and Options do not reload from a pull.
    return tab === 'map' || tab === 'options' || tab === 'community';
}

function activePullSurface() {
    if (alertsChannelOpen()) {
        return document.getElementById('alerts-channel-scroll')
            || document.getElementById('alerts-channel');
    }
    return document.getElementById('app-scroll');
}

function chainIsAtTop(start, scroller) {
    if (!scroller) return false;
    let node = start instanceof Element ? start : null;
    while (node && node !== scroller) {
        const style = window.getComputedStyle(node);
        const scrollable = /(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`)
            && node.scrollHeight > node.clientHeight + 2;
        if (scrollable && node.scrollTop > 2) return false;
        node = node.parentElement;
    }
    return scroller.scrollTop <= 2;
}

/** Darken the edge above the bottom bar only while more of the page is below. */
export function initScrollHint() {
    if (typeof document === 'undefined' || window.__ntScrollHintBound) return;
    const scroller = document.getElementById('app-scroll');
    const hint = document.getElementById('nt-scroll-hint');
    if (!scroller || !hint) return;
    window.__ntScrollHintBound = true;
    let topHint = document.getElementById('nt-scroll-hint-top');
    if (!topHint) {
        topHint = document.createElement('div');
        topHint.id = 'nt-scroll-hint-top';
        topHint.className = 'nt-scroll-hint nt-scroll-hint-top';
        topHint.setAttribute('aria-hidden', 'true');
        hint.parentElement?.insertBefore(topHint, hint);
    }
    const sync = () => {
        const mapOpen = document.getElementById('view-map')?.classList.contains('active');
        const remain = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
        hint.classList.toggle('is-on', !mapOpen && remain > 28);
        topHint.classList.toggle('is-on', !mapOpen && scroller.scrollTop > 28);
    };
    scroller.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(sync);
        ro.observe(scroller);
        Array.from(scroller.children).forEach((child) => ro.observe(child));
    }
    sync();
    bindSheetShades();
}

/** Fade the bottom of a sheet only while that sheet still has more below. */
function bindSheetShades() {
    document.querySelectorAll('.nt-sheet-shade').forEach((shade) => {
        const scroller = document.getElementById(shade.getAttribute('data-shade-for') || '');
        if (!scroller || scroller.dataset.shadeBound === '1') return;
        scroller.dataset.shadeBound = '1';
        let topShade = shade.parentElement?.querySelector(':scope > .nt-sheet-shade-top');
        if (!topShade && shade.parentElement) {
            topShade = document.createElement('div');
            topShade.className = 'nt-sheet-shade nt-sheet-shade-top';
            topShade.setAttribute('aria-hidden', 'true');
            shade.parentElement.appendChild(topShade);
        }
        const sync = () => {
            const remain = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
            shade.classList.toggle('is-on', remain > 20);
            topShade?.classList.toggle('is-on', scroller.scrollTop > 20);
        };
        scroller.addEventListener('scroll', sync, { passive: true });
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sync).observe(scroller);
        if (typeof MutationObserver !== 'undefined') {
            new MutationObserver(sync).observe(scroller, { childList: true, subtree: true });
            const modal = scroller.closest('.fixed');
            if (modal) new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['class'] });
        }
        sync();
    });
}

/** Pull down at the top of Next Train, Trip Planner, and Alerts. Community, Map, and Options stay still. */
export function initSessionPullRefresh() {
    if (typeof document === 'undefined' || window.__ntPullRefreshBound) return;
    const scroller = document.getElementById('app-scroll');
    if (!scroller) return;
    window.__ntPullRefreshBound = true;
    let startY = 0;
    let startX = 0;
    let tracking = false;
    let claimed = false;
    let armed = false;
    let hint = null;
    let swallowClick = false;

    const paintHint = (px, ready) => {
        if (!hint) {
            hint = document.createElement('div');
            hint.id = 'nt-pull-refresh';
            hint.setAttribute('aria-hidden', 'true');
            hint.innerHTML = `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
                <circle class="nt-pull-ring" cx="24" cy="24" r="${PULL_RING_R}" fill="none" stroke-width="3" stroke-linecap="round" transform="rotate(-90 24 24)"></circle>
            </svg>`;
            document.body.appendChild(hint);
        }
        const progress = Math.max(0, Math.min(1, px / PULL_ARM_PX));
        if (progress <= 0) {
            hint.hidden = true;
            hint.classList.remove('is-ready');
            return;
        }
        hint.hidden = false;
        hint.classList.toggle('is-ready', !!ready);
        const travel = Math.round(progress * 56);
        hint.style.top = `calc(var(--nt-shell-top, 0px) + 3.15rem + ${travel}px)`;
        const ring = hint.querySelector('.nt-pull-ring');
        if (ring) {
            ring.style.strokeDasharray = `${PULL_RING_C}`;
            ring.style.strokeDashoffset = `${PULL_RING_C * (1 - progress)}`;
        }
    };

    const refreshOpenTab = async () => {
        if (alertsChannelOpen()) {
            const hub = await import('./hub.js');
            await hub.checkServiceAlerts?.({ force: true });
            return;
        }
        const tab = safeStorage.getItem('activeTab') || 'next-train';
        await loadAllSchedules(true);
        if (typeof window.findNextTrains === 'function') window.findNextTrains();
        if (typeof window.updateNextTrainView === 'function') window.updateNextTrainView();
        if (tab === 'trip-planner') {
            const results = document.getElementById('planner-results-section');
            if (results && !results.classList.contains('hidden')) {
                document.getElementById('planner-search-btn')?.click();
            }
        }
        showToast('Updated', 'success', 1600);
    };

    document.addEventListener('touchstart', (event) => {
        tracking = false;
        claimed = false;
        armed = false;
        if (pullRefreshBlocked()) return;
        const surface = activePullSurface();
        const touch = event.touches?.[0];
        if (!touch || !surface || !(event.target instanceof Element) || !surface.contains(event.target)) return;
        // A tap still activates the control. A downward pull used to be ignored
        // entirely when it started on a button or link, so the gesture never
        // armed on a board that is mostly controls.
        if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (!chainIsAtTop(event.target, surface)) return;
        startY = touch.clientY;
        startX = touch.clientX;
        tracking = true;
    }, { capture: true, passive: true });

    document.addEventListener('touchmove', (event) => {
        if (!tracking) return;
        if (pullRefreshBlocked()) {
            tracking = false;
            claimed = false;
            armed = false;
            paintHint(0, false);
            return;
        }
        const touch = event.touches?.[0];
        if (!touch) return;
        const dy = touch.clientY - startY;
        const dx = Math.abs(touch.clientX - startX);
        if (!claimed) {
            if (dy > 8 && dy >= dx && event.cancelable) event.preventDefault();
            if (dy < PULL_CLAIM_PX) {
                if (dx > dy && dy > 12) {
                    tracking = false;
                    paintHint(0, false);
                }
                return;
            }
            if (dx > dy) {
                tracking = false;
                paintHint(0, false);
                return;
            }
            claimed = true;
        }
        if (event.cancelable) event.preventDefault();
        armed = dy >= PULL_ARM_PX;
        paintHint(dy, armed);
    }, { capture: true, passive: false });

    const release = async () => {
        const go = tracking && claimed && armed && !pullRefreshBlocked();
        const ateClick = claimed;
        tracking = false;
        claimed = false;
        armed = false;
        paintHint(0, false);
        if (ateClick) {
            swallowClick = true;
            setTimeout(() => { swallowClick = false; }, 500);
        }
        if (!go || window.__ntPullRefreshing) return;
        window.__ntPullRefreshing = true;
        try {
            await refreshOpenTab();
        } catch { /* the open tab keeps what it already showed */ }
        finally { window.__ntPullRefreshing = false; }
    };
    document.addEventListener('click', (event) => {
        if (!swallowClick || !event.isTrusted) return;
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true });
    document.addEventListener('touchend', () => { release(); }, { capture: true, passive: true });
    document.addEventListener('touchcancel', () => {
        tracking = false;
        claimed = false;
        armed = false;
        paintHint(0, false);
    }, { capture: true, passive: true });
}

// Attach to window namespace for backward-compatible triggers & third-party shims
if (typeof window !== 'undefined') {
    window.startClock = startClock;
    window.currentTime = currentTime;
    window.currentDayType = currentDayType;
    window.currentDayIndex = currentDayIndex;
    // Planner + classic scripts must not depend on admin-bridge for this.
    window.parseJSONSchedule = parseJSONSchedule;
    window.getScheduleFromDb = getScheduleFromDb;
    window.guardianFetch = guardianFetch;
    window.executeRegionSwap = executeRegionSwap;
    window.handleRegionChange = handleRegionChange;
    window.syncRegionDisplayDom = syncRegionDisplayDom;
    window.ensureMapImageLoaded = ensureMapImageLoaded;
    window.checkKillswitch = checkKillswitch;
    window.bindKillswitchWatch = bindKillswitchWatch;
    window.fetchSpecialEventConfig = fetchSpecialEventConfig;
    window.fetchGridOrderConfig = fetchGridOrderConfig;
    window.fetchScheduleOverride = fetchScheduleOverride;
    window.fetchRouteSheets = fetchRouteSheets;
    window.fetchFestiveNotice = fetchFestiveNotice;
    window.updateTime = updateTime;
    window.probeReachability = probeReachability;
    window.ensureReachabilityProbed = ensureReachabilityProbed;
    window.resetReachabilityProbe = resetReachabilityProbe;
    window.engageConnectionStruggleUi = engageConnectionStruggleUi;
    Object.defineProperty(window, 'isLieFi', {
        get: () => isLieFi,
        set: (v) => { isLieFi = v; },
        configurable: true
    });
}