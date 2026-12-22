/**
 * Festive planner banner. Admins set the banner per region in Dev Hub.
 * Festive times now sit on the usual weekday and Saturday keys.
 * A dedicated scaled-down sheet can come later.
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
