/**
 * One permission broker for the map, a live share, and the planner.
 *
 * Answers are granted, prompt, denied, or unsupported.
 * A system sheet is opened only from a tap, and only after one sentence.
 * A denial does not call GPS again. A later grant (site settings) resumes
 * a watch that is already held.
 *
 * A native shell can set window.ntNativePermissions.request(kind) before
 * this module loads. The website does not ask for background location,
 * notifications, a barometer, a step counter, or activity recognition.
 */
import { geolocationPermissionState, hasRememberedGeoGrant, isIosLocationClient, rememberGeolocationGranted } from './auto-locate.js';
import { requestMotionPermission } from './motion-fusion.js';

const SENTENCE = {
    share: 'Location puts you on this train, motion keeps the heading between GPS fixes, and keeping the screen awake stops the share dying when the phone sleeps.',
    map: 'Location shows where you are on this map.',
    planner: 'Location finds the station nearest to you.',
    location: 'Location shows where you are.',
};

/** @type {'granted'|'prompt'|'denied'|'unsupported'|'unknown'} */
let locationState = 'unknown';
let locationDenied = false;
let watchBound = false;
/** @type {PermissionStatus|null} */
let locationStatus = null;

function normalizeAnswer(value) {
    const state = String(value || '');
    if (state === 'granted' || state === 'prompt' || state === 'denied' || state === 'unsupported') return state;
    return 'prompt';
}

function readNativeBridge() {
    if (typeof window === 'undefined') return null;
    const bridge = window.ntNativePermissions;
    if (bridge && typeof bridge.request === 'function') return bridge;
    return null;
}

function hasGeolocation() {
    return typeof navigator !== 'undefined' && !!navigator.geolocation;
}

export function locationBlocksGps() {
    return locationDenied || locationState === 'denied' || locationState === 'unsupported';
}

/** True when a watch may start without opening a permission sheet. */
export function locationReadyForWatch() {
    return syncLocationState() === 'granted';
}

function emitGranted() {
    locationDenied = false;
    locationState = 'granted';
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('nt-location-granted'));
}

function bindLocationWatch() {
    if (watchBound || typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    watchBound = true;
    navigator.permissions.query({ name: 'geolocation' }).then((status) => {
        locationStatus = status;
        applyQueriedState(status?.state);
        status.onchange = () => {
            applyQueriedState(status.state);
            if (status.state === 'granted') {
                hidePermissionSheet();
                emitGranted();
            } else if (status.state === 'denied') {
                locationDenied = true;
                locationState = 'denied';
            }
        };
    }).catch(() => { /* Permissions API missing: a tap still asks */ });
}

function applyQueriedState(state) {
    const next = String(state || '');
    if (next === 'granted') {
        locationDenied = false;
        locationState = 'granted';
        return;
    }
    if (next === 'denied') {
        locationDenied = true;
        locationState = 'denied';
        return;
    }
    if (next === 'prompt') {
        if (!locationDenied) locationState = 'prompt';
    }
}

export function markLocationDenied() {
    locationDenied = true;
    locationState = 'denied';
}

export function markLocationGranted() {
    rememberGeolocationGranted();
    emitGranted();
}

/**
 * granted, prompt, denied, or unsupported.
 * unknown from the Permissions API is prompt when the browser can still ask,
 * and granted when this phone already completed a locate.
 */
export async function permissionState(kind) {
    const name = String(kind || '');
    if (name !== 'location' && name !== 'motion' && name !== 'wake') return 'unsupported';
    const bridge = readNativeBridge();
    if (bridge && typeof bridge.state === 'function') {
        try {
            return normalizeAnswer(await bridge.state(name));
        } catch { /* fall through to the browser */ }
    }
    if (name === 'location') return syncLocationState();
    if (name === 'wake') {
        if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return 'unsupported';
        return 'prompt';
    }
    if (typeof window === 'undefined') return 'unsupported';
    const motion = typeof DeviceMotionEvent !== 'undefined';
    const orient = typeof DeviceOrientationEvent !== 'undefined';
    if (!motion && !orient) return 'unsupported';
    return 'prompt';
}

function syncLocationState() {
    bindLocationWatch();
    if (!hasGeolocation()) {
        locationState = 'unsupported';
        return 'unsupported';
    }
    if (locationDenied || locationState === 'denied') return 'denied';
    if (locationState === 'granted') return 'granted';
    // iOS can show the system sheet again when a new visit calls GPS.
    // A remembered grant must not start a watch or skip the tap path.
    if (!isIosLocationClient() && hasRememberedGeoGrant()) return 'granted';
    if (locationState === 'prompt') return 'prompt';
    return 'prompt';
}

function sheetHost() {
    if (typeof document === 'undefined') return null;
    let modal = document.getElementById('nt-permission-sheet');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'nt-permission-sheet';
    modal.className = 'nt-sheet-above-nav fixed inset-x-0 top-0 z-[160] hidden flex flex-col justify-end bg-gray-900/55';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
        <div class="w-full max-w-md mx-auto rounded-t-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <h2 id="nt-permission-title" class="text-base font-black text-gray-900 dark:text-white">Location</h2>
            <p id="nt-permission-body" class="mt-2 text-sm leading-snug text-gray-600 dark:text-gray-300"></p>
            <div class="mt-4 grid grid-cols-2 gap-2">
                <button type="button" id="nt-permission-cancel" class="py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-sm font-bold">Not now</button>
                <button type="button" id="nt-permission-allow" class="py-2.5 rounded-xl bg-blue-600 text-white text-sm font-black">Continue</button>
            </div>
        </div>`;
    document.body.appendChild(modal);
    return modal;
}

function hidePermissionSheet() {
    document.getElementById('nt-permission-sheet')?.classList.add('hidden');
}

function showSheet({ title, body, allowLabel, cancelLabel, onAllow, onCancel }) {
    const modal = sheetHost();
    if (!modal) {
        onCancel?.();
        return;
    }
    const titleEl = modal.querySelector('#nt-permission-title');
    const bodyEl = modal.querySelector('#nt-permission-body');
    const allow = modal.querySelector('#nt-permission-allow');
    const cancel = modal.querySelector('#nt-permission-cancel');
    if (titleEl) titleEl.textContent = title;
    if (bodyEl) bodyEl.textContent = body;
    if (allow) {
        allow.textContent = allowLabel;
        allow.classList.toggle('hidden', !allowLabel);
        allow.onclick = () => {
            hidePermissionSheet();
            onAllow?.();
        };
    }
    if (cancel) {
        cancel.textContent = cancelLabel || 'Close';
        cancel.classList.toggle('col-span-2', !allowLabel);
        cancel.onclick = () => {
            hidePermissionSheet();
            onCancel?.();
        };
    }
    modal.classList.remove('hidden');
}

function deniedCopy() {
    return 'Location is off for Next Train. In Chrome, tap the lock icon beside the address and set Location to Allow. In the installed app, open the phone’s settings for Next Train and allow Location. This continues when location is allowed.';
}

export function showLocationDeniedSheet() {
    showSheet({
        title: 'Location is off',
        body: deniedCopy(),
        allowLabel: '',
        cancelLabel: 'Close',
        onCancel: () => {},
    });
}

function sentenceFor(purpose) {
    return SENTENCE[purpose] || SENTENCE.location;
}

function callNative(kind) {
    const bridge = readNativeBridge();
    if (!bridge) return null;
    try {
        return Promise.resolve(bridge.request(kind)).then((value) => normalizeAnswer(value));
    } catch {
        return Promise.resolve('denied');
    }
}

function requestSystemLocation() {
    const native = callNative('location');
    if (native) {
        return native.then((state) => {
            if (state === 'granted') markLocationGranted();
            if (state === 'denied') {
                markLocationDenied();
                showLocationDeniedSheet();
            }
            return state;
        });
    }
    return new Promise((resolve) => {
        if (!hasGeolocation()) {
            locationState = 'unsupported';
            resolve('unsupported');
            return;
        }
        navigator.geolocation.getCurrentPosition(
            () => {
                markLocationGranted();
                resolve('granted');
            },
            (err) => {
                const code = Number(err?.code) || 0;
                if (code === 1) {
                    markLocationDenied();
                    showLocationDeniedSheet();
                    resolve('denied');
                    return;
                }
                markLocationGranted();
                resolve(code === 3 ? 'timeout' : 'unavailable');
            },
            { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
        );
    });
}

/**
 * From a tap: if location is prompt, show one sentence, then the system sheet.
 * If it is denied, show how to turn it on and do not call GPS.
 * @param {'share'|'map'|'planner'|'location'} [purpose]
 */
export function requestLocationFromTap(purpose = 'location') {
    bindLocationWatch();
    const native = readNativeBridge();
    if (native && locationState !== 'granted' && locationState !== 'denied') {
        return requestSystemLocation();
    }
    const state = syncLocationState();
    if (state === 'unsupported') return Promise.resolve('unsupported');
    if (state === 'denied') {
        showLocationDeniedSheet();
        return Promise.resolve('denied');
    }
    if (state === 'granted') return Promise.resolve('granted');
    return new Promise((resolve) => {
        showSheet({
            title: 'Allow location',
            body: sentenceFor(purpose),
            allowLabel: 'Continue',
            cancelLabel: 'Not now',
            onAllow: () => {
                requestSystemLocation().then(resolve);
            },
            onCancel: () => resolve('cancelled'),
        });
    });
}

/**
 * Share tap. One sentence, then location, motion, and the screen wake lock.
 * Motion is confirmed by requestMotionPermission (a real event, not a missing iOS API).
 */
export function prepareShareSensors() {
    bindLocationWatch();
    const state = syncLocationState();
    if (state === 'unsupported') {
        return Promise.resolve({ location: 'unsupported', motion: 'unsupported', wake: 'unsupported' });
    }
    if (state === 'denied') {
        showLocationDeniedSheet();
        return Promise.resolve({ location: 'denied', motion: 'prompt', wake: 'prompt' });
    }
    const run = () => {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('nt-prime-wake'));
        }
        const motion = requestMotionPermission();
        const location = state === 'granted' ? Promise.resolve('granted') : requestSystemLocation();
        return Promise.all([location, motion]).then(([loc, fusion]) => {
            if (loc !== 'granted' && loc !== 'timeout' && loc !== 'unavailable' && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('nt-release-wake'));
            }
            return {
                location: loc,
                motion: fusion?.permission || 'prompt',
                wake: 'prompt',
            };
        });
    };
    if (state === 'granted') return run();
    return new Promise((resolve) => {
        showSheet({
            title: 'Share this train',
            body: SENTENCE.share,
            allowLabel: 'Continue',
            cancelLabel: 'Not now',
            onAllow: () => { run().then(resolve); },
            onCancel: () => resolve({ location: 'cancelled', motion: 'prompt', wake: 'prompt' }),
        });
    });
}

export async function request(kind) {
    const name = String(kind || '');
    if (name === 'location') return requestLocationFromTap('location');
    if (name === 'motion') {
        const native = callNative('motion');
        if (native) return native;
        const fusion = await requestMotionPermission();
        return normalizeAnswer(fusion?.permission);
    }
    if (name === 'wake') {
        const native = callNative('wake');
        if (native) return native;
        if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return 'unsupported';
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nt-prime-wake'));
        return 'prompt';
    }
    return 'unsupported';
}

function installPublicBroker() {
    if (typeof window === 'undefined') return;
    const previous = window.ntPermissions;
    const broker = {
        request(kind) {
            if (previous && previous !== broker && typeof previous.request === 'function') {
                return Promise.resolve(previous.request(kind)).then((value) => normalizeAnswer(value));
            }
            return request(kind);
        },
        state: permissionState,
        locationBlocksGps,
    };
    window.ntPermissions = broker;
}

installPublicBroker();
bindLocationWatch();

/** Warm the cached answer so the first tap does not wait on permissions.query. */
export function primePermissionCache() {
    bindLocationWatch();
    if (typeof navigator === 'undefined') return Promise.resolve(syncLocationState());
    return geolocationPermissionState().then((state) => {
        if (state === 'granted' || state === 'denied' || state === 'prompt') applyQueriedState(state);
        return syncLocationState();
    });
}
