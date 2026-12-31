/**
 * Silent nearest-station locate on the live board and Trip Planner From field.
 * Coordinates stay on-device (findNearestStation).
 *
 * Startup locate runs only for returning commuters (welcomeSeen or a pinned
 * route after IDB restore, and Welcome was not shown this page load). Brand-new
 * cold starts must not open the OS location sheet — they may decline before
 * they know it is useful. Installed PWA / Play Store TWA still treat
 * prompt/unknown as granted after that returning gate. A Chrome tab still
 * requires query=granted (or nt_geo_granted) and will not overwrite a station
 * the commuter set, except the one-shot installed startup refresh.
 * iPhone and iPad report prompt at the start of a visit even when the last
 * grant is still valid. A remembered grant still locates on entry, the same
 * way a tap reuses that grant. An iPhone that has never allowed location does
 * not get a startup sheet just because the home-screen app looks installed.
 */
import { $currentRouteId, $globalStationIndex } from '../store.js';
import { MAX_RADIUS_KM } from './config.js';
import { getDistanceFromLatLonInKm, resolveStationLatLon, welcomeSeenFromPinnedSession } from './utils.js';

export const AUTO_LOCATE_DEBOUNCE_MS = 120_000;
export const AUTO_LOCATE_RETRY_MS = 4_000;
export const AUTO_LOCATE_MAX_FAILS = 3;
export const GEO_GRANTED_KEY = 'nt_geo_granted';

/** How the live-board station was last chosen: geo auto-locate or a manual pick. */
let boardStationSource = 'manual';

export function noteBoardStationSource(source) {
    boardStationSource = source === 'auto' ? 'auto' : 'manual';
}

export function getBoardStationSource() {
    return boardStationSource === 'auto' ? 'auto' : 'manual';
}

/** Station + auto-locate flag for feedback / planner telemetry. */
export function getBoardStationContext() {
    let station = '';
    try {
        if (typeof document !== 'undefined') {
            const select = document.getElementById('station-select');
            const search = document.getElementById('station-search-input');
            // Prefer the hidden select, then the resolved search value, then typed text.
            const raw = select?.value
                || search?.dataset?.resolvedValue
                || search?.value
                || '';
            station = String(raw).replace(/ STATION/gi, '').trim();
        }
    } catch { /* ignore */ }
    return {
        station: station || null,
        stationAutoLocated: boardStationSource === 'auto',
    };
}

let senderStationCache = null;

function nearestIndexedStation(lat, lon) {
    const index = $globalStationIndex.get() || {};
    let bestName = '';
    let bestDist = Infinity;
    Object.entries(index).forEach(([name, entry]) => {
        const ll = resolveStationLatLon(name, entry, []);
        if (!ll) return;
        const dist = getDistanceFromLatLonInKm(lat, lon, ll.lat, ll.lon);
        if (!Number.isFinite(dist) || dist >= bestDist) return;
        bestDist = dist;
        bestName = name;
    });
    if (!bestName || bestDist > MAX_RADIUS_KM) return '';
    return bestName;
}

function readGrantedPosition() {
    return new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) {
            resolve(null);
            return;
        }
        let settled = false;
        const finish = (value) => {
            if (settled) return;
            settled = true;
            resolve(value);
        };
        const timer = setTimeout(() => finish(null), 2200);
        try {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    clearTimeout(timer);
                    finish(pos);
                },
                () => {
                    clearTimeout(timer);
                    finish(null);
                },
                { enableHighAccuracy: false, maximumAge: 120000, timeout: 1800 },
            );
        } catch {
            clearTimeout(timer);
            finish(null);
        }
    });
}

function cleanSenderStation(place) {
    const station = String(place?.station || '').replace(/\s+STATION\s*$/i, '').trim();
    if (!station || /^select a station/i.test(station)) {
        return { station: null, stationAutoLocated: false };
    }
    return {
        station,
        stationAutoLocated: place?.stationAutoLocated === true,
    };
}

/**
 * Closest station at send time. Uses a fix the phone already allowed, then the
 * board station. Does not move the board or open a permission sheet.
 */
export async function captureSenderStation() {
    const now = Date.now();
    if (senderStationCache?.station && now - senderStationCache.at < 20000) {
        return cleanSenderStation(senderStationCache);
    }
    try {
        if (await geolocationAlreadyGranted()) {
            const pos = await readGrantedPosition();
            const lat = Number(pos?.coords?.latitude);
            const lon = Number(pos?.coords?.longitude);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
                rememberGeolocationGranted();
                const station = nearestIndexedStation(lat, lon);
                if (station) {
                    senderStationCache = { at: now, station, stationAutoLocated: true };
                    return cleanSenderStation(senderStationCache);
                }
            }
        }
    } catch { /* the board station still rides along */ }
    return cleanSenderStation(getBoardStationContext());
}

let lastAutoLocateAt = 0;
let lastAutoLocateFailAt = 0;
let autoLocateFailCount = 0;
let autoLocateRetryTimer = 0;
let startupOverwriteArmed = true;
let welcomeShownThisVisit = false;
let returningAtBoot = null;

export function resetAutoLocateDebounce() {
    lastAutoLocateAt = 0;
    lastAutoLocateFailAt = 0;
}

export function noteAutoLocateApplied() {
    lastAutoLocateAt = Date.now();
    lastAutoLocateFailAt = 0;
    autoLocateFailCount = 0;
    noteBoardStationSource('auto');
    if (autoLocateRetryTimer) {
        clearTimeout(autoLocateRetryTimer);
        autoLocateRetryTimer = 0;
    }
}

export function noteAutoLocateFailed() {
    lastAutoLocateAt = 0;
    lastAutoLocateFailAt = Date.now();
    autoLocateFailCount += 1;
    if (autoLocateFailCount > AUTO_LOCATE_MAX_FAILS) return;
    if (typeof window === 'undefined') return;
    if (autoLocateRetryTimer) clearTimeout(autoLocateRetryTimer);
    autoLocateRetryTimer = window.setTimeout(() => {
        autoLocateRetryTimer = 0;
        maybeAutoLocateBoard().catch(() => {});
    }, AUTO_LOCATE_RETRY_MS);
}

export function resetStartupLocateOverwrite() {
    startupOverwriteArmed = true;
}

export function disarmStartupLocateOverwrite() {
    startupOverwriteArmed = false;
}

export function markWelcomeShownThisVisit() {
    welcomeShownThisVisit = true;
}

export function welcomeWasShownThisVisit() {
    return welcomeShownThisVisit;
}

/**
 * Freeze returning-vs-new after pin restore and before Welcome or a share
 * deeplink can mint welcomeSeen for a first-time visitor.
 */
export function snapshotReturningForStartupLocate(getItem) {
    if (returningAtBoot !== null) return returningAtBoot;
    returningAtBoot = welcomeSeenFromPinnedSession(getItem);
    return returningAtBoot;
}

export function isReturningForStartupLocate({ getItem, returning, welcomeShown } = {}) {
    if (returning != null) return !!returning;
    const shown = welcomeShown != null ? !!welcomeShown : welcomeShownThisVisit;
    if (shown) return false;
    if (returningAtBoot !== null) return returningAtBoot;
    return welcomeSeenFromPinnedSession(getItem);
}

export function resetStartupLocateReturningState() {
    welcomeShownThisVisit = false;
    returningAtBoot = null;
}

export function welcomeIsActive(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    const welcome = doc.getElementById('welcome-modal');
    return !!(welcome && !welcome.classList.contains('hidden'));
}

export function nextTrainTabIsActive(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    return !!doc.getElementById('view-next-train')?.classList.contains('active');
}

export function tripPlannerTabIsActive(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    return !!doc.getElementById('view-trip-planner')?.classList.contains('active');
}

function elHasClass(el, className) {
    if (!el) return false;
    const list = el.classList;
    if (list?.contains) return list.contains(className);
    return String(el.className || '').split(/\s+/).includes(className);
}

function fieldHasStation(el) {
    if (!el) return false;
    if (String(el.value || '').trim()) return true;
    if (String(el.dataset?.resolvedValue || '').trim()) return true;
    return false;
}

/** Dropdown open, From field focused, or the commuter is typing a From station. */
export function stationPickerIsEngaged(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc) return false;
    const ntList = doc.getElementById('next-train-autocomplete-list');
    if (ntList && !elHasClass(ntList, 'hidden')) return true;
    const fromList = doc.getElementById('planner-from-autocomplete-list');
    if (fromList && !elHasClass(fromList, 'hidden')) return true;

    const active = doc.activeElement;
    if (!active) return false;
    const id = String(active.id || '');
    if (
        id === 'station-search-input'
        || id === 'station-select'
        || id === 'station-field-wrap'
        || id === 'planner-from-search'
        || id === 'planner-from'
    ) return true;
    if (typeof active.closest === 'function') {
        if (active.closest('#station-field-wrap, #planner-from-field-wrap, #next-train-autocomplete-list, #planner-from-autocomplete-list')) {
            return true;
        }
    }
    if (ntList && typeof ntList.contains === 'function' && ntList.contains(active)) return true;
    if (fromList && typeof fromList.contains === 'function' && fromList.contains(active)) return true;
    return false;
}

/** Next Train station or Trip Planner From already has a value (including leftover typed text). */
export function fromStationIsClaimed(doc = typeof document !== 'undefined' ? document : null, opts = {}) {
    if (!doc) return false;
    const nextTrain = opts.nextTrainActive ?? nextTrainTabIsActive(doc);
    const planner = opts.plannerActive ?? tripPlannerTabIsActive(doc);
    const checkNt = nextTrain || (!nextTrain && !planner);
    const checkPl = planner || (!nextTrain && !planner);
    if (checkNt) {
        if (fieldHasStation(doc.getElementById('station-select'))) return true;
        if (fieldHasStation(doc.getElementById('station-search-input'))) return true;
    }
    if (checkPl) {
        if (fieldHasStation(doc.getElementById('planner-from'))) return true;
        if (fieldHasStation(doc.getElementById('planner-from-search'))) return true;
    }
    return false;
}

function openLocalStorage() {
    try { return localStorage; } catch { return null; }
}

export function hasRememberedGeoGrant(storage) {
    const box = storage === undefined ? openLocalStorage() : storage;
    try {
        return box?.getItem?.(GEO_GRANTED_KEY) === '1';
    } catch {
        return false;
    }
}

export function rememberGeolocationGranted(storage) {
    const box = storage === undefined ? openLocalStorage() : storage;
    try {
        box?.setItem?.(GEO_GRANTED_KEY, '1');
    } catch { /* ignore */ }
}

/**
 * Home-screen PWA, Play Store TWA, or a session that already stamped standalone.
 * @param {{ standalone?: boolean, twa?: boolean }} [signals]
 */
/**
 * iPhone, iPad, and iPod, including iPadOS that reports a Mac desktop agent.
 * @param {{ ios?: boolean, userAgent?: string, platform?: string, maxTouchPoints?: number }} [signals]
 */
export function isIosLocationClient(signals) {
    if (signals && signals.ios != null) return !!signals.ios;
    if (typeof navigator === 'undefined') return false;
    const ua = String(signals?.userAgent ?? navigator.userAgent ?? '');
    const platform = String(signals?.platform ?? navigator.platform ?? '');
    const touch = Number(signals?.maxTouchPoints ?? navigator.maxTouchPoints ?? 0);
    if (/iPad|iPhone|iPod/i.test(ua)) return true;
    return platform === 'MacIntel' && touch > 1;
}

export function isInstalledAppClient(signals) {
    if (signals && (signals.standalone != null || signals.twa != null)) {
        return !!(signals.standalone || signals.twa);
    }
    if (typeof window === 'undefined') return false;
    try {
        if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
        if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
        if (window.matchMedia?.('(display-mode: minimal-ui)').matches) return true;
        if (window.navigator?.standalone) return true;
        if (String(document.referrer || '').indexOf('android-app://') === 0) return true;
        if (sessionStorage.getItem('nt_standalone') === '1') return true;
        if (sessionStorage.getItem('nt_twa') === '1' || localStorage.getItem('nt_twa') === '1') return true;
        if (document.documentElement?.classList?.contains('nt-standalone')) return true;
        if (window.__ntAppClient?.app_source === 'twa' || window.__ntAppClient?.app_source === 'pwa') return true;
    } catch { /* ignore */ }
    return false;
}

export async function geolocationPermissionState() {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unknown';
    try {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        const state = String(status?.state || '');
        if (state === 'granted' || state === 'denied' || state === 'prompt') return state;
        return 'unknown';
    } catch {
        return 'unknown';
    }
}

/**
 * True when startup/silent locate may call getCurrentPosition.
 * Installed clients try unless OS geolocation is denied. Browser tabs stay
 * granted-or-remembered so a regular tab does not open a permission sheet.
 * Safari reports prompt at the start of a visit even when the last grant is
 * still valid. A remembered grant is kept. On a Safari tab, a later visit that
 * reports prompt does not call GPS again, because that call opens the system
 * sheet. A home-screen install keeps the grant longer, so a remembered grant
 * may still locate there. An iOS client that has never allowed location does
 * not use the installed eager path, which would open the system sheet on entry.
 * @param {{ state?: string, remembered?: boolean, installed?: boolean, ios?: boolean }} [opts]
 */
export async function geolocationAlreadyGranted(opts = {}) {
    const state = opts.state != null ? opts.state : await geolocationPermissionState();
    if (state === 'granted') return true;
    if (state === 'denied') return false;
    const remembered = opts.remembered != null ? !!opts.remembered : hasRememberedGeoGrant();
    const ios = opts.ios != null ? !!opts.ios : isIosLocationClient();
    const installed = opts.installed != null ? !!opts.installed : isInstalledAppClient();
    if (remembered) {
        // A Safari tab that reports prompt again would open the system sheet.
        if (ios && !installed && state === 'prompt') return false;
        return true;
    }
    if (ios) return false;
    // Installed PWA / Play TWA: Permissions API is often missing (unknown) or
    // stuck on prompt after the OS already granted location. Eagerly try.
    if (installed && state !== 'denied') return true;
    return false;
}

/** Re-check right before applying GPS so an in-flight locate cannot steal the picker. */
export function shouldApplySilentLocate(doc = typeof document !== 'undefined' ? document : null, opts = {}) {
    if (stationPickerIsEngaged(doc)) {
        disarmStartupLocateOverwrite();
        return false;
    }
    const nextTrainActive = opts.nextTrainActive ?? nextTrainTabIsActive(doc);
    const plannerActive = opts.plannerActive ?? tripPlannerTabIsActive(doc);
    if (!fromStationIsClaimed(doc, { nextTrainActive, plannerActive })) return true;
    const installed = opts.installed != null ? !!opts.installed : isInstalledAppClient();
    const overwrite = opts.startupOverwrite != null ? !!opts.startupOverwrite : (startupOverwriteArmed && installed);
    return overwrite;
}

/** Pure gate used by tests. Does not read Permissions API. */
export function boardIsReadyForAutoLocate({
    welcomeActive = false,
    returningCommuter = true,
    routeId = '',
    nextTrainActive = false,
    plannerActive = false,
    visible = true,
    pickerEngaged = false,
    fromAlreadySet = false,
    startupOverwrite = false,
} = {}) {
    if (welcomeActive) return false;
    if (!returningCommuter) return false;
    if (!String(routeId || '').trim()) return false;
    if (!nextTrainActive && !plannerActive) return false;
    if (visible === false) return false;
    if (pickerEngaged) return false;
    if (fromAlreadySet && !startupOverwrite) return false;
    return true;
}

/**
 * @param {{ now?: number, locate?: function, routeId?: string, granted?: boolean }} [opts]
 * @returns {Promise<boolean>} true if findNearestStation(true) was called
 */
export async function maybeAutoLocateBoard(opts = {}) {
    const now = Number(opts.now) || Date.now();
    if (now - lastAutoLocateAt < AUTO_LOCATE_DEBOUNCE_MS) return false;
    if (lastAutoLocateFailAt && now - lastAutoLocateFailAt < AUTO_LOCATE_RETRY_MS) return false;

    const locate = opts.locate
        || (typeof window !== 'undefined' ? window.findNearestStation : null);
    if (typeof locate !== 'function') return false;

    const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
    const installed = opts.installed != null ? !!opts.installed : isInstalledAppClient();
    const pickerEngaged = opts.pickerEngaged ?? stationPickerIsEngaged(doc);
    if (pickerEngaged) disarmStartupLocateOverwrite();
    const startupOverwrite = opts.startupOverwrite != null
        ? !!opts.startupOverwrite
        : (startupOverwriteArmed && installed && !pickerEngaged);
    const nextTrainActive = opts.nextTrainActive ?? nextTrainTabIsActive(doc);
    const plannerActive = opts.plannerActive ?? tripPlannerTabIsActive(doc);
    const returningCommuter = opts.returningCommuter != null
        ? !!opts.returningCommuter
        : isReturningForStartupLocate({ getItem: opts.getItem });
    const ready = boardIsReadyForAutoLocate({
        welcomeActive: opts.welcomeActive ?? welcomeIsActive(doc),
        returningCommuter,
        routeId: opts.routeId ?? $currentRouteId.get(),
        nextTrainActive,
        plannerActive,
        visible: opts.visible ?? (typeof document === 'undefined' ? true : document.visibilityState === 'visible'),
        pickerEngaged,
        fromAlreadySet: opts.fromAlreadySet ?? fromStationIsClaimed(doc, { nextTrainActive, plannerActive }),
        startupOverwrite,
    });
    if (!ready) return false;

    lastAutoLocateAt = now;
    const granted = opts.granted != null ? !!opts.granted : await geolocationAlreadyGranted({ installed });
    if (!granted) {
        lastAutoLocateAt = 0;
        return false;
    }

    locate(true);
    return true;
}

export function bindAutoLocateTriggers() {
    if (typeof window === 'undefined' || window.__ntAutoLocateBound) return;
    window.__ntAutoLocateBound = true;
    const kick = () => {
        maybeAutoLocateBoard().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') kick();
    });
    window.addEventListener('pageshow', kick);
    window.addEventListener('nt-welcome-closed', kick);
    window.addEventListener('nt-tab-changed', (e) => {
        const tab = e?.detail?.tab;
        if (tab === 'next-train' || tab === 'trip-planner') kick();
    });
}
