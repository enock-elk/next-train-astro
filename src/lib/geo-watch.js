import { applyMotionFusionToFix } from './motion-fusion.js';
import { startBackgroundTicker } from './background-ticker.js';
import {
    locationBlocksGps,
    locationReadyForWatch,
    markLocationDenied,
    requestLocationFromTap,
    showLocationDeniedSheet,
} from './permissions.js';

/**
 * One geolocation watch for the map tab and an active share.
 *
 * Map-only seek uses fused / network location. An active share upgrades to
 * high-accuracy GPS and keeps the watch running while the document is hidden
 * so the tracking card stays live. Locate can still request a short
 * high-accuracy fix. Map-only hidden / locked documents drop the watch and
 * keep the last fix. Holders ('map' | 'share') decide when to seek.
 */
const holders = new Set();
const listeners = new Set();

/** @type {{ lat: number, lng: number, accuracy: number|null, heading: number|null, speedMps: number|null, t: number } | null} */
let lastFix = null;
/** @type {number | null} */
let watchId = null;
let boundLifecycle = false;
let mode = 'off';
let lastWatchCallbackAt = 0;
let shareWatchdogTimer = 0;
let wakeLockSentinel = null;
let wantShareWakeLock = false;
let shareFixInFlight = false;
/** 1 permission, 2 unavailable, 3 timeout. 0 means the last callback was a fix. */
let lastGeoErrorCode = 0;
let wakeLockDeniedNoted = false;

const SEEK_OPTS = { enableHighAccuracy: false, maximumAge: 2500, timeout: 15000 };
const SHARE_OPTS = { enableHighAccuracy: true, maximumAge: 1000, timeout: 9000 };
const LOCATE_OPTS = { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 };
const STATIONARY_SPEED_MPS = 1.5;
const MAX_PLAUSIBLE_SPEED_MPS = 70;
/** Restart a silent share watch after three missed 3s tries, not on every attempt. */
const SHARE_SILENT_RESTART_MS = 9 * 1000;
/** Manual Refresh GPS / resume. The share loop uses the shorter attempt below. */
const SHARE_FRESH_OPTS = { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 };
/**
 * One try while sharing. Eight seconds lets a high-accuracy chip finish.
 * The share loop does not start another try while this one is in flight.
 */
const SHARE_ATTEMPT_OPTS = { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 };

/** Map pin / last fused sample is still good enough to attach or list nearby trains. */
export const GEO_REUSE_MAX_AGE_MS = 30 * 1000;

function distanceM(a, b) {
    if (!a || !b) return 0;
    const rad = Math.PI / 180;
    const p1 = a.lat * rad;
    const p2 = b.lat * rad;
    const dp = (b.lat - a.lat) * rad;
    const dl = (b.lng - a.lng) * rad;
    const h = Math.sin(dp / 2) ** 2
        + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearingDeg(a, b) {
    const rad = Math.PI / 180;
    const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad)
        - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
}

/**
 * Accuracy-aware motion sample. Displacement inside the combined GPS circle is
 * stationary even when the OS reports ~5 km/h jitter. Real walking at 5 km/h
 * still reports once the fix leaves that circle. Cruise-speed first samples
 * (~14 km/h+) are trusted before a second point exists.
 */
export function refineMotionFix(raw, previous = null) {
    if (!raw || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) return null;
    if (Number.isFinite(raw.accuracy) && raw.accuracy > 250) return null;
    if (!previous || !Number.isFinite(previous.t)) {
        const reported = Number.isFinite(raw.speedMps) ? raw.speedMps : 0;
        const cruise = reported >= 4;
        return {
            ...raw,
            speedMps: cruise ? reported : 0,
            stationary: !cruise,
        };
    }
    if (raw.t <= previous.t) return null;
    const dt = Math.max(0.25, (raw.t - previous.t) / 1000);
    const movedM = distanceM(previous, raw);
    const derivedSpeed = movedM / dt;
    if (derivedSpeed > MAX_PLAUSIBLE_SPEED_MPS) return null;

    const accuracy = Number.isFinite(raw.accuracy) ? raw.accuracy : 25;
    const previousAccuracy = Number.isFinite(previous.accuracy) ? previous.accuracy : accuracy;
    const uncertaintyM = Math.max(
        6,
        Math.min(200, Math.hypot(accuracy, previousAccuracy) * 0.75)
    );
    const reportedSpeed = Number.isFinite(raw.speedMps) ? raw.speedMps : null;
    // Sitting still: the pin has not left the accuracy blob. Ignore OS speed.
    const stationary = movedM <= uncertaintyM;
    if (stationary) {
        return {
            ...raw,
            speedMps: 0,
            heading: Number.isFinite(previous.heading) ? previous.heading : raw.heading,
            movedM,
            stationary: true,
        };
    }

    const measuredSpeed = reportedSpeed != null && reportedSpeed >= STATIONARY_SPEED_MPS
        ? reportedSpeed
        : derivedSpeed;
    const previousSpeed = previous.stationary
        ? measuredSpeed
        : (Number.isFinite(previous.speedMps) ? previous.speedMps : measuredSpeed);
    return {
        ...raw,
        speedMps: Math.max(0, previousSpeed * 0.35 + measuredSpeed * 0.65),
        heading: movedM > uncertaintyM
            ? bearingDeg(previous, raw)
            : (Number.isFinite(raw.heading) ? raw.heading : previous.heading),
        movedM,
        stationary: false,
    };
}

/**
 * Card / ping display: prefer the refined stationary flag. Do not floor real
 * 5 km/h walking; only hide a sample already marked stationary.
 */
export function trustedDisplaySpeedMps({ speedMps, stationary } = {}) {
    if (stationary) return 0;
    const speed = Number(speedMps);
    if (!Number.isFinite(speed) || speed < 0) return NaN;
    return speed;
}

/**
 * Android fused/GPS often re-delivers the same coords with the same timestamp
 * while stationary. That is still a successful GPS callback; bump `t` so the
 * tracking card stays live without jumping the pin.
 */
export function confirmStationaryWatchTick(raw, previous, now = Date.now()) {
    if (!raw || !previous) return null;
    if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) return null;
    if (!Number.isFinite(previous.lat) || !Number.isFinite(previous.lng)) return null;
    if (!(Number(raw.t) <= Number(previous.t))) return null;
    const moved = distanceM(previous, raw);
    const band = Math.max(6, Number(raw.accuracy) || Number(previous.accuracy) || 25);
    if (moved > band * 1.5) return null;
    return {
        ...previous,
        ...raw,
        t: now,
        speedMps: 0,
        heading: Number.isFinite(previous.heading) ? previous.heading : raw.heading,
        stationary: true,
    };
}

function fromCoords(coords, timestamp = Date.now()) {
    return {
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
        heading: typeof coords.heading === 'number' && Number.isFinite(coords.heading)
            ? coords.heading
            : null,
        speedMps: typeof coords.speed === 'number' && coords.speed >= 0
            ? coords.speed
            : null,
        t: Number.isFinite(timestamp) ? timestamp : Date.now(),
    };
}

function emit(fix) {
    const next = applyMotionFusionToFix(fix);
    lastFix = next;
    listeners.forEach((fn) => {
        try { fn(next); } catch { /* listener */ }
    });
}

function clearWatch() {
    if (watchId != null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
    }
    watchId = null;
    mode = 'off';
}

function desiredWatchKind() {
    if (holders.has('share')) return 'share';
    if (holders.size === 0) return 'off';
    if (typeof document !== 'undefined' && document.hidden) return 'off';
    return 'map';
}

function hiddenCachedFix(coords, osT, now) {
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!hidden) return false;
    const osFresh = Number.isFinite(osT) && (now - osT) <= 2000;
    if (osFresh) return false;
    const raw = fromCoords(coords, Number.isFinite(osT) ? osT : now);
    const moved = lastFix && distanceM(lastFix, raw) > Math.max(12, Number(raw.accuracy) || 25);
    return !moved;
}

function ingestWatchPosition(pos) {
    lastWatchCallbackAt = Date.now();
    if (!pos?.coords) return;
    const osT = Number(pos.timestamp);
    const now = Date.now();
    if (hiddenCachedFix(pos.coords, osT, now)) return;
    // Cached OS timestamps make a live callback look 30-60s stale.
    const t = Number.isFinite(osT) && (now - osT) <= 2000 ? osT : now;
    const raw = fromCoords(pos.coords, t);
    const fix = refineMotionFix(raw, lastFix) || confirmStationaryWatchTick(raw, lastFix) || {
        ...raw,
        t: now,
        speedMps: Number.isFinite(raw.speedMps) ? raw.speedMps : 0,
        stationary: true,
    };
    if (fix) emit({ ...fix, live: true });
}

function startWatch(kind) {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (kind !== 'map' && kind !== 'share') return;
    if (locationBlocksGps()) {
        clearWatch();
        return;
    }
    if (!locationReadyForWatch()) return;
    if (watchId != null && mode === kind) return;
    clearWatch();
    watchId = navigator.geolocation.watchPosition(
        (pos) => {
            lastGeoErrorCode = 0;
            ingestWatchPosition(pos);
        },
        (err) => {
            lastWatchCallbackAt = lastWatchCallbackAt || Date.now();
            lastGeoErrorCode = Number(err?.code) || 2;
            if (lastGeoErrorCode === 1) {
                markLocationDenied();
                showLocationDeniedSheet();
                clearWatch();
                syncShareWatchdog(false);
            }
        },
        kind === 'share' ? SHARE_OPTS : SEEK_OPTS
    );
    mode = kind;
    if (lastFix) emit(lastFix);
}

function syncShareWatchdog(on) {
    if (!on) {
        if (shareWatchdogTimer) {
            shareWatchdogTimer.stop();
            shareWatchdogTimer = 0;
        }
        return;
    }
    if (shareWatchdogTimer) return;
    // Worker-backed so a backgrounded tab cannot throttle the restart check.
    shareWatchdogTimer = startBackgroundTicker(() => {
        if (desiredWatchKind() !== 'share') return;
        if (shareFixInFlight) return;
        if (locationBlocksGps() || lastGeoErrorCode === 1 || lastGeoErrorCode === 2) return;
        const last = lastWatchCallbackAt || 0;
        if (last && Date.now() - last < SHARE_SILENT_RESTART_MS) return;
        clearWatch();
        startWatch('share');
    }, 3000);
}

async function syncShareWakeLock(on) {
    wantShareWakeLock = on;
    if (!on) {
        try { await wakeLockSentinel?.release(); } catch { /* ignore */ }
        wakeLockSentinel = null;
        return;
    }
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
        if (wakeLockSentinel) return;
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
            wakeLockSentinel = null;
            if (wantShareWakeLock && typeof document !== 'undefined' && !document.hidden) {
                syncShareWakeLock(true);
            }
        });
    } catch {
        if (!wakeLockDeniedNoted) {
            wakeLockDeniedNoted = true;
            import('./ui.js').then(({ showToast }) => {
                showToast('The screen may sleep, and this share can go quiet until you wake the phone.', 'info');
            }).catch(() => {});
        }
    }
}

function applyWatch() {
    const kind = desiredWatchKind();
    syncShareWakeLock(kind === 'share');
    syncShareWatchdog(kind === 'share');
    if (kind === 'off') {
        clearWatch();
        return;
    }
    startWatch(kind);
}

function bindLifecycle() {
    if (boundLifecycle || typeof document === 'undefined') return;
    boundLifecycle = true;
    document.addEventListener('visibilitychange', () => {
        applyWatch();
        // Back from another app while sharing: the OS may have frozen the
        // watch. Re-arm the wake lock and pull one fresh fix straight away.
        if (!document.hidden && holders.has('share')) {
            clearWatch();
            startWatch('share');
            requestFreshShareFix().catch(() => {});
        }
    });
    // Page Lifecycle: Chrome freezes hidden tabs after ~5 min and fires
    // `resume` when the commuter returns. Treat it like becoming visible.
    document.addEventListener('resume', () => {
        if (!holders.has('share')) return;
        clearWatch();
        startWatch('share');
        requestFreshShareFix().catch(() => {});
    });
    window.addEventListener('nt-location-granted', () => {
        lastGeoErrorCode = 0;
        if (holders.size) applyWatch();
    });
    window.addEventListener('nt-prime-wake', () => {
        syncShareWakeLock(true);
    });
    window.addEventListener('nt-release-wake', () => {
        if (holders.has('share')) return;
        syncShareWakeLock(false);
    });
    window.addEventListener('pagehide', () => {
        // Keep an active share watch alive. Clearing here is why GPS went
        // 30-60s stale after Android TWA lifecycle events.
        if (holders.has('share')) {
            applyWatch();
            return;
        }
        clearWatch();
        syncShareWatchdog(false);
        syncShareWakeLock(false);
    });
    window.addEventListener('pageshow', () => {
        applyWatch();
    });
}

export function peekLastGeoFix() {
    return lastFix;
}

/**
 * Keep the map pin / last fused sample when a second GPS request times out
 * or refineMotionFix drops a jump. Android often fails getCurrentPosition
 * while watchPosition is already painting a usable fix.
 */
export function reusableGeoFix(fix, now = Date.now(), maxAgeMs = GEO_REUSE_MAX_AGE_MS) {
    if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return null;
    if (!Number.isFinite(fix.t) || now - fix.t > maxAgeMs) return null;
    return fix;
}

export function locateFixOrLast(refined, last = lastFix, now = Date.now(), maxAgeMs = GEO_REUSE_MAX_AGE_MS) {
    if (refined && Number.isFinite(refined.lat) && Number.isFinite(refined.lng)) return refined;
    return reusableGeoFix(last, now, maxAgeMs);
}

export function subscribeGeoFix(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function acquireGeoWatch(holder) {
    if (!holder) return;
    bindLifecycle();
    holders.add(String(holder));
    applyWatch();
}

export function releaseGeoWatch(holder) {
    holders.delete(String(holder));
    applyWatch();
}

export function geoWatchHolders() {
    return [...holders];
}

/** Restart the high-accuracy share watch without dropping the share holder. */
export function restartShareWatch() {
    if (desiredWatchKind() !== 'share') {
        acquireGeoWatch('share');
        return;
    }
    clearWatch();
    startWatch('share');
}

/**
 * One high-accuracy sample for an active share.
 * `fresh` is true only when this call received a new GPS callback.
 * A timeout or a fallback to the previous fix is not a success, so the
 * share loop can count misses and pause after six of them.
 */
export function attemptShareGpsFix({ timeoutMs = SHARE_ATTEMPT_OPTS.timeout } = {}) {
    const timeout = Math.max(500, Number(timeoutMs) || SHARE_ATTEMPT_OPTS.timeout);
    return new Promise((resolve) => {
        if (locationBlocksGps()) {
            resolve({ ok: false, fresh: false, denied: true, code: 1 });
            return;
        }
        if (!locationReadyForWatch()) {
            resolve({ ok: false, fresh: false, code: 1, needsPrompt: true });
            return;
        }
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            resolve({ ok: false, fresh: false });
            return;
        }
        if (shareFixInFlight) {
            resolve({ ok: false, fresh: false, busy: true });
            return;
        }
        shareFixInFlight = true;
        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            shareFixInFlight = false;
            resolve(result);
        };
        const timer = setTimeout(() => finish({ ok: false, fresh: false }), timeout + 400);
        acquireGeoWatch('share');
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                clearTimeout(timer);
                lastWatchCallbackAt = Date.now();
                if (!pos?.coords) {
                    finish({ ok: false, fresh: false });
                    return;
                }
                const osT = Number(pos.timestamp);
                const now = Date.now();
                if (hiddenCachedFix(pos.coords, osT, now)) {
                    finish({ ok: false, fresh: false, cached: true });
                    return;
                }
                const raw = fromCoords(pos.coords, now);
                const next = refineMotionFix(raw, lastFix) || confirmStationaryWatchTick(raw, lastFix) || raw;
                const fix = next ? { ...next, live: true } : null;
                if (fix) emit(fix);
                finish(fix ? { ok: true, fresh: true, fix } : { ok: false, fresh: false });
            },
            (err) => {
                clearTimeout(timer);
                const code = Number(err?.code) || 0;
                lastGeoErrorCode = code || 2;
                if (code === 1) {
                    markLocationDenied();
                    showLocationDeniedSheet();
                    finish({ ok: false, fresh: false, denied: true, code: 1 });
                    return;
                }
                finish({ ok: false, fresh: false, code, timeout: code === 3 });
            },
            { ...SHARE_ATTEMPT_OPTS, timeout }
        );
    });
}

/**
 * Force a new GPS sample for an active share (Refresh GPS / resume).
 * Stamps `t` to now so a cached OS position cannot grey the card.
 * On failure this still resolves the previous fix for callers that only
 * need a coordinate. That fallback is not a new fix: use attemptShareGpsFix
 * when a miss must count.
 */
export function requestFreshShareFix() {
    return attemptShareGpsFix({ timeoutMs: SHARE_FRESH_OPTS.timeout }).then((attempt) => {
        if (attempt?.fresh && attempt.fix) return attempt.fix;
        if (lastFix) return lastFix;
        throw Object.assign(new Error(
            typeof navigator === 'undefined' || !navigator.geolocation
                ? 'Location isn’t available on this device.'
                : 'Couldn’t get a GPS fix.'
        ), { code: 2 });
    });
}

function readLocateFix() {
    return new Promise((resolve, reject) => {
        const reuse = () => reusableGeoFix(lastFix);
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            const kept = reuse();
            if (kept) {
                resolve(kept);
                return;
            }
            reject(Object.assign(new Error('Location isn’t available on this device.'), { code: 2 }));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                lastGeoErrorCode = 0;
                const fix = refineMotionFix(fromCoords(pos.coords, pos.timestamp), lastFix);
                const chosen = locateFixOrLast(fix, lastFix);
                if (!chosen) {
                    reject(Object.assign(new Error('Location jumped too far to trust.'), { code: 2 }));
                    return;
                }
                if (chosen === fix) emit(fix);
                resolve(chosen);
            },
            (err) => {
                const code = Number(err?.code) || 0;
                if (code === 1) {
                    markLocationDenied();
                    showLocationDeniedSheet();
                    reject(err);
                    return;
                }
                const kept = reuse();
                if (kept) {
                    resolve(kept);
                    return;
                }
                reject(err);
            },
            LOCATE_OPTS
        );
    });
}

export function requestGeoLocateFix(opts = {}) {
    const purpose = opts.purpose || 'map';
    if (locationBlocksGps()) {
        showLocationDeniedSheet();
        return Promise.reject(Object.assign(new Error('Location permission denied'), { code: 1 }));
    }
    if (!locationReadyForWatch()) {
        return requestLocationFromTap(purpose).then((state) => {
            if (state !== 'granted') {
                const code = state === 'timeout' ? 3 : (state === 'unavailable' || state === 'unsupported' ? 2 : 1);
                throw Object.assign(new Error(
                    state === 'denied' ? 'Location permission denied' : 'Location isn’t available on this device.'
                ), { code, cancelled: state === 'cancelled' });
            }
            return readLocateFix();
        });
    }
    return readLocateFix();
}

export function waitForGeoFix({ maxAgeMs = GEO_REUSE_MAX_AGE_MS, timeoutMs = 12000 } = {}) {
    if (lastFix && Date.now() - lastFix.t <= maxAgeMs) {
        return Promise.resolve(lastFix);
    }
    bindLifecycle();
    if (holders.size === 0) acquireGeoWatch('wait');
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            unsub();
            releaseGeoWatch('wait');
            fn(value);
        };
        const timer = setTimeout(() => {
            if (lastFix) finish(resolve, lastFix);
            else finish(reject, Object.assign(new Error('Couldn’t get a GPS fix.'), { code: 3 }));
        }, timeoutMs);
        const unsub = subscribeGeoFix((fix) => {
            if (fix && Date.now() - fix.t <= maxAgeMs) finish(resolve, fix);
        });
    });
}
