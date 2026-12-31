/**
 * Per-route Sunday and Special sheets.
 *
 * Weekday and Saturday keys stay on ROUTES.sheetKeys. A Sunday tab
 * PTA-to-PIEN_Sun syncs as pta_to_pien_sun. A special tab
 * PTA-to-PIEN_Special syncs as pta_to_pien_special. A scaled tab
 * syncs as pta_to_pien_scaled. A temporary tab syncs as pta_to_pien_temp.
 *
 * config/route_sheets can turn a route on. A Sunday tab that already has
 * times is used on a Sunday, and when the Sunday sheet is opened directly.
 * Other routes stay on their normal day. An empty tab does not replace the board.
 */
import { DYNAMIC_BASE_URL, ROUTES } from './config.js';
import { normalizePeriodSheet, regionPeriodSheet } from './festive-notice.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const META_KEYS = new Set(['STATION', 'COORDINATES', 'KM_MARK', 'row_index', 'lastUpdated', 'headers', 'rows']);

let cachedConfig = null;
let loadedAt = 0;
let loadPromise = null;
let readDatabase = () => null;
let readAsOf = () => null;
let asOfOverride = null;
const asOfStack = [];

const RECHECK_MS = 3 * 60 * 1000;

export function setRouteSheetDatabaseReader(fn) {
    readDatabase = typeof fn === 'function' ? fn : () => null;
}

/** Sim "specific date", or null for the real Johannesburg day. */
export function setRouteSheetAsOfReader(fn) {
    readAsOf = typeof fn === 'function' ? fn : () => null;
}

/** Planner lookahead. Nested calls restore the previous day. */
export function pushRouteSheetAsOf(asOf) {
    asOfStack.push(asOfOverride);
    asOfOverride = asOf || null;
    return () => {
        asOfOverride = asOfStack.length ? asOfStack.pop() : null;
    };
}

export function routeSheetAsOfNow() {
    return asOfOverride;
}

export function normalizeRouteSheetDates(raw) {
    if (raw == null || raw === '') return [];
    const parts = Array.isArray(raw) ? raw : String(raw).split(/[\s,;]+/);
    const out = [];
    const seen = new Set();
    for (const part of parts) {
        const day = String(part || '').trim().slice(0, 10);
        if (!DATE_RE.test(day) || seen.has(day)) continue;
        seen.add(day);
        out.push(day);
    }
    out.sort();
    return out;
}

/** Johannesburg calendar YYYY-MM-DD. */
export function johannesburgDateKey(date = new Date()) {
    try {
        const fmt = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Johannesburg',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
        const key = fmt.format(date);
        if (DATE_RE.test(key)) return key;
    } catch { /* fall through */ }
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function dateFromIso(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 10, 0, 0));
}

function resolveAsOf(asOf) {
    if (asOf instanceof Date) return asOf;
    if (typeof asOf === 'string' && DATE_RE.test(asOf)) return dateFromIso(asOf);
    const reader = readAsOf();
    if (typeof reader === 'string' && DATE_RE.test(reader)) return dateFromIso(reader);
    if (reader instanceof Date) return reader;
    return new Date();
}

/** Johannesburg calendar date for the sim pin, or for today. */
export function operatingCalendarIso(asOf = null) {
    return johannesburgDateKey(resolveAsOf(asOf));
}

export function isoIsCalendarSunday(iso) {
    const key = String(iso || '').slice(0, 10);
    if (!DATE_RE.test(key)) return false;
    return dateFromIso(key).getUTCDay() === 0;
}

/**
 * Date that keeps a weekday marked no service off the Sunday sheet.
 * Null means the Sunday sheet itself: a calendar Sunday, or Sunday forced on.
 */
export function sundaySheetAsOf(dayIndex, preOverrideDayType = null) {
    if (dayIndex === 0) return null;
    if (preOverrideDayType && preOverrideDayType !== 'sunday') return null;
    return operatingCalendarIso();
}

export function routeSheetEntryApplies(entry, asOf = null) {
    if (!entry || entry.active !== true) return false;
    const dates = normalizeRouteSheetDates(entry.dates);
    if (!dates.length) return true;
    return dates.includes(johannesburgDateKey(resolveAsOf(asOf)));
}

/**
 * Firebase key for a Sunday or Special direction.
 * Derived from the weekday key so existing sheetKeys objects stay unchanged.
 */
export function extraSheetKey(route, family, ab = 'a') {
    const dir = ab === 'b' || ab === 'B' ? 'b' : 'a';
    const slot = family === 'sunday' ? 'sunday' : (family === 'special' ? 'special' : (family === 'scaled' ? 'scaled' : (family === 'temp' ? 'temp' : '')));
    if (!slot) return '';
    const explicit = route?.sheetKeys?.[`${slot}_to_${dir}`];
    if (explicit) return String(explicit);
    const weekday = route?.sheetKeys?.[`weekday_to_${dir}`];
    if (!weekday || !/_weekday$/.test(String(weekday))) return '';
    const suffix = slot === 'sunday' ? 'sun' : (slot === 'special' ? 'special' : (slot === 'temp' ? 'temp' : 'scaled'));
    return String(weekday).replace(/_weekday$/, `_${suffix}`);
}

/** Spreadsheet tab that syncs to extraSheetKey. PIEN-to-PTA_Sun, PTA-to-PIEN_Special. */
export function suggestedSheetTab(route, family, ab = 'a') {
    const key = extraSheetKey(route, family, ab);
    if (!key) return '';
    const suffix = key.endsWith('_sun') ? 'Sun' : (key.endsWith('_scaled') ? 'Scaled' : (key.endsWith('_temp') ? 'Temp' : 'Special'));
    const base = key.replace(/_(sun|special|scaled|temp)$/, '');
    const parts = base.split('_').map((part) => (part === 'to' ? 'to' : part.toUpperCase()));
    return `${parts.join('-')}_${suffix}`;
}

export function getCachedRouteSheets() {
    return cachedConfig;
}

/** Test hook. Pass null to clear. */
export function setCachedRouteSheets(config) {
    cachedConfig = config && typeof config === 'object' ? config : null;
}

function routeRow(routeId) {
    const id = String(routeId || '');
    const row = cachedConfig?.routes?.[id];
    return row && typeof row === 'object' ? row : null;
}

/** 'special' | 'sunday' | null from the switch alone. Special wins. */
export function configuredRouteSheetMode(routeId, dayType, asOf = null) {
    const row = routeRow(routeId);
    if (!row) return null;
    const when = asOf != null ? asOf : asOfOverride;
    if (routeSheetEntryApplies(row.special, when)) return 'special';
    if (dayType === 'sunday' && routeSheetEntryApplies(row.sunday, when)) return 'sunday';
    return null;
}

export function rawSheetHasTrains(db, key) {
    if (!db || !key) return false;
    let rows = db[key];
    if (!rows) return false;
    if (!Array.isArray(rows) && typeof rows === 'object') {
        if (Array.isArray(rows.rows)) rows = rows.rows;
        else {
            rows = Object.keys(rows)
                .filter((k) => k !== 'lastUpdated' && k !== 'headers' && k !== 'rows')
                .map((k) => rows[k])
                .filter((row) => row && typeof row === 'object');
        }
    }
    if (!Array.isArray(rows)) return false;
    return rows.some((row) => {
        if (!row || typeof row !== 'object') return false;
        return Object.keys(row).some((col) => {
            if (META_KEYS.has(col)) return false;
            if (/^last updated/i.test(col)) return false;
            const value = row[col];
            return value != null && String(value).trim() !== '';
        });
    });
}

export function familyHasTrains(db, route, family) {
    if (!db || !route || (family !== 'sunday' && family !== 'special' && family !== 'scaled' && family !== 'temp')) return false;
    return rawSheetHasTrains(db, extraSheetKey(route, family, 'a'))
        || rawSheetHasTrains(db, extraSheetKey(route, family, 'b'));
}

function periodFamilyHasTimes(db, route, sheet) {
    if (!db || !route) return false;
    if (sheet === 'scaled') return familyHasTrains(db, route, 'scaled');
    if (sheet === 'sun') return familyHasTrains(db, route, 'sunday');
    if (sheet === 'sat') {
        return rawSheetHasTrains(db, route.sheetKeys?.saturday_to_a) || rawSheetHasTrains(db, route.sheetKeys?.saturday_to_b);
    }
    if (sheet === 'pub') {
        return rawSheetHasTrains(db, route.sheetKeys?.pub_to_a) || rawSheetHasTrains(db, route.sheetKeys?.pub_to_b);
    }
    if (sheet === 'weekday') {
        return rawSheetHasTrains(db, route.sheetKeys?.weekday_to_a) || rawSheetHasTrains(db, route.sheetKeys?.weekday_to_b);
    }
    return false;
}

function routePeriodCovers(period, asOf) {
    if (!period || period.active !== true) return false;
    const start = Number(period.start);
    const end = Number(period.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return false;
    const iso = operatingCalendarIso(asOf);
    const dayStart = Date.parse(`${iso}T00:00:00+02:00`);
    if (!Number.isFinite(dayStart)) return false;
    const dayEnd = dayStart + (24 * 60 * 60 * 1000) - 1;
    return dayStart <= end && dayEnd >= start;
}

/** Route period wins over the region period. Empty means no period applies. */
export function chosenPeriodSheet(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj) return '';
    const when = asOf != null ? asOf : asOfOverride;
    const period = routeRow(id)?.period;
    if (routePeriodCovers(period, when)) {
        return normalizePeriodSheet(routeObj.region, period.sheet);
    }
    return regionPeriodSheet(routeObj.region, when);
}

/**
 * Period sheet to paint. Empty when no period is open, or when the chosen key has no times.
 * A missing timetable download does not swap the board.
 */
export function periodSheetReady(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj) return '';
    const when = asOf != null ? asOf : asOfOverride;
    const sheet = chosenPeriodSheet(routeObj, when);
    if (!sheet) return '';
    const db = readDatabase();
    if (!db) return '';
    return periodFamilyHasTimes(db, routeObj, sheet) ? sheet : '';
}

/** Key the open period asked for, when that key has no times. */
export function periodSheetMiss(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj) return '';
    const when = asOf != null ? asOf : asOfOverride;
    const sheet = chosenPeriodSheet(routeObj, when);
    if (!sheet || periodSheetReady(routeObj, when)) return '';
    if (sheet === 'scaled') return extraSheetKey(routeObj, 'scaled', 'a');
    if (sheet === 'sun') return extraSheetKey(routeObj, 'sunday', 'a');
    if (sheet === 'sat') return routeObj.sheetKeys?.saturday_to_a || '';
    if (sheet === 'pub') return routeObj.sheetKeys?.pub_to_a || '';
    return routeObj.sheetKeys?.weekday_to_a || '';
}

/**
 * Scaled sheet replaces the normal day key while the region window is open
 * and that route's _scaled tab has times. A missing tab keeps the usual sheet.
 */
export function scaledSheetReady(route, asOf = null) {
    return periodSheetReady(route, asOf) === 'scaled';
}

/** True when this route has a temporary start and end, and asOf falls inside them. */
export function tempWindowOpen(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const when = asOf != null ? asOf : asOfOverride;
    return routePeriodCovers(routeRow(id)?.temp, when);
}

/**
 * Temporary sheet replaces the normal day key while that route's window is open
 * and the _temp tab has times. An empty tab keeps the usual sheet.
 */
export function tempSheetReady(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj || !tempWindowOpen(routeObj, asOf)) return false;
    const db = readDatabase();
    if (!db) return false;
    return familyHasTrains(db, routeObj, 'temp');
}

/** Festive window is open for this route, even when the scaled tab is still empty. */
export function scaledWindowOpen(route, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj) return false;
    const when = asOf != null ? asOf : asOfOverride;
    return chosenPeriodSheet(routeObj, when) === 'scaled';
}

/**
 * Sheet family to paint. Null keeps the normal weekday / Saturday / no-service path.
 * Before the timetable download, an operator switch is trusted. After it, empty tabs do not swap the board.
 * A Sunday tab with times is used on a calendar Sunday, and when no date is passed
 * (the Sunday sheet itself). A weekday that is only marked Sunday stays no service.
 */
export function effectiveRouteSheetMode(route, dayType, asOf = null) {
    const id = typeof route === 'string' ? route : route?.id;
    const when = asOf != null ? asOf : asOfOverride;
    const configured = configuredRouteSheetMode(id, dayType, when);
    const routeObj = route && typeof route === 'object' && route.sheetKeys ? route : ROUTES[id];
    if (!routeObj) return null;
    if (configured === 'special') {
        const db = readDatabase();
        if (!db) return 'special';
        return familyHasTrains(db, routeObj, 'special') ? 'special' : null;
    }
    if (dayType !== 'sunday') return null;
    const db = readDatabase();
    if (configured === 'sunday') {
        if (!db) return 'sunday';
        return familyHasTrains(db, routeObj, 'sunday') ? 'sunday' : null;
    }
    const dated = asOf != null || asOfOverride != null;
    if (dated && !isoIsCalendarSunday(operatingCalendarIso(when))) return null;
    if (!db) return null;
    return familyHasTrains(db, routeObj, 'sunday') ? 'sunday' : null;
}

export function routeSheetNote(route, dayType, asOf = null) {
    const mode = effectiveRouteSheetMode(route, dayType, asOf);
    if (!mode) return null;
    const id = typeof route === 'string' ? route : route?.id;
    const entry = routeRow(id)?.[mode === 'special' ? 'special' : 'sunday'] || {};
    const title = String(entry.title || '').trim();
    const body = String(entry.body || '').trim();
    return {
        mode,
        title: title || (mode === 'sunday' ? 'Sunday Schedule' : 'Special'),
        body: body || (mode === 'sunday'
            ? 'Sunday trains are running on this line today.'
            : 'This line is using its special timetable today.'),
    };
}

export async function fetchRouteSheets(force = false) {
    if (loadedAt && !force && (Date.now() - loadedAt) < RECHECK_MS) return cachedConfig;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
        const before = JSON.stringify(cachedConfig?.routes || null);
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}config/route_sheets.json`);
            loadedAt = Date.now();
            if (res.ok) {
                const data = await res.json();
                cachedConfig = (data && typeof data === 'object' && !data.error) ? data : null;
            }
        } catch {
            loadedAt = Date.now();
        }
        loadPromise = null;
        const after = JSON.stringify(cachedConfig?.routes || null);
        if (before !== after && typeof window !== 'undefined' && typeof window.updateTime === 'function') {
            try { window.updateTime(); } catch { /* ignore */ }
        }
        return cachedConfig;
    })();
    return loadPromise;
}

if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        fetchRouteSheets(false);
    });
    window.fetchRouteSheets = fetchRouteSheets;
    window.extraSheetKey = extraSheetKey;
    window.suggestedSheetTab = suggestedSheetTab;
    window.normalizeRouteSheetDates = normalizeRouteSheetDates;
}
