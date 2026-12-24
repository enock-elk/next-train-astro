/**
 * Festive planner banner, and the scaled-down timetable window.
 * Admins set both per region in Dev Hub.
 * Scaled sheets live on their own route keys, ending in _scaled.
 * The app uses those keys only while the region window is open.
 * Both a start and an end are required before the window can open.
 *
 * Missing config: Western Cape keeps the Cape Town sheet notice.
 * Gauteng, KZN, and Eastern Cape stay off.
 */
import { DYNAMIC_BASE_URL } from './config.js';

const RECHECK_MS = 3 * 60 * 1000;
const REGIONS = ['GP', 'WC', 'KZN', 'EC'];
const MODES = new Set(['off', 'unconfirmed', 'sheet']);

let cachedConfig = null;
let loadedAt = 0;
let loadPromise = null;
const listeners = new Set();

export function defaultFestiveBanner(region) {
    return String(region || '').toUpperCase() === 'WC' ? 'sheet' : 'off';
}

export function normalizeFestiveBanner(region, value) {
    const mode = String(value || '').trim();
    if (MODES.has(mode)) return mode;
    return defaultFestiveBanner(region);
}

export function festiveBannerMode(region) {
    const code = String(region || '').toUpperCase();
    if (!REGIONS.includes(code)) return 'off';
    const saved = cachedConfig?.regions?.[code]?.banner;
    const mode = normalizeFestiveBanner(code, saved);
    if (mode === 'sheet' && code !== 'WC') return 'off';
    return mode;
}

export function getCachedFestiveNotice() {
    return cachedConfig;
}

/** Test hook. Pass null to clear. */
export function setCachedFestiveNotice(config) {
    cachedConfig = config && typeof config === 'object' ? config : null;
}

function scaledBound(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Johannesburg instant for a scaled window.
 * A date-only value covers that whole Johannesburg day.
 */
function scaledAsOfRange(asOf) {
    if (asOf == null || asOf === '') {
        const now = Date.now();
        return { start: now, end: now };
    }
    if (typeof asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
        const start = Date.parse(`${asOf}T00:00:00+02:00`);
        if (!Number.isFinite(start)) return null;
        return { start, end: start + (24 * 60 * 60 * 1000) - 1 };
    }
    const instant = asOf instanceof Date ? asOf.getTime() : Date.parse(asOf);
    if (!Number.isFinite(instant)) return null;
    return { start: instant, end: instant };
}

/** True when this region has a start and an end, and asOf falls inside them. */
export function scaledWindowActive(region, asOf = null) {
    const code = String(region || '').toUpperCase();
    if (!REGIONS.includes(code)) return false;
    const row = cachedConfig?.regions?.[code];
    const start = scaledBound(row?.scaledStart);
    const end = scaledBound(row?.scaledEnd);
    if (start == null || end == null || end <= start) return false;
    const range = scaledAsOfRange(asOf);
    if (!range) return false;
    return range.start <= end && range.end >= start;
}

const PERIOD_SHEETS = new Set(['scaled', 'sat', 'sun', 'pub', 'weekday']);

export function normalizePeriodSheet(region, value) {
    const sheet = String(value || '').trim();
    if (!PERIOD_SHEETS.has(sheet)) return '';
    if (sheet === 'pub' && String(region || '').toUpperCase() !== 'WC') return '';
    return sheet;
}

/**
 * Sheet family for an open region period.
 * A window with no sheet named still means scaled, so an older festive window keeps working.
 */
export function regionPeriodSheet(region, asOf = null) {
    if (!scaledWindowActive(region, asOf)) return '';
    const code = String(region || '').toUpperCase();
    const raw = String(cachedConfig?.regions?.[code]?.sheet || '').trim();
    if (!raw) return 'scaled';
    return normalizePeriodSheet(code, raw);
}

export function onFestiveNoticeChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
}

function notify() {
    listeners.forEach((fn) => {
        try { fn(); } catch { /* ignore */ }
    });
}

export async function fetchFestiveNotice(force = false) {
    if (loadedAt && !force && (Date.now() - loadedAt) < RECHECK_MS) return cachedConfig;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
        const before = JSON.stringify(cachedConfig?.regions || null);
        try {
            const res = await fetch(`${DYNAMIC_BASE_URL}config/festive.json`);
            loadedAt = Date.now();
            if (res.ok) {
                const data = await res.json();
                cachedConfig = (data && typeof data === 'object' && !data.error) ? data : null;
            }
        } catch {
            loadedAt = Date.now();
        }
        loadPromise = null;
        const after = JSON.stringify(cachedConfig?.regions || null);
        if (before !== after) notify();
        return cachedConfig;
    })();
    return loadPromise;
}

if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        fetchFestiveNotice(false);
    });
    window.fetchFestiveNotice = fetchFestiveNotice;
}
