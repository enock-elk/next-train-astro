/**
 * Live presence — show where you are (train optional) until Stop or terminus.
 *
 * RTDB: ride_pings/{routeId}/{deviceId}
 * {
 *   routeId, deviceId, station, trainId?, waitingFor?, destination?,
 *   at, expiresAt, uid?, email?, coarseLat?, coarseLng?, appVersion, source,
 *   trackingState?, pauseReason?, projected*?, bearing?, lastSeenLabel?,
 *   trainStatus? ('stuck' | 'cancelled'), voteResetAt?
 * }
 * Community trust: ride_votes/{routeId}/{sharerDeviceId}/{voterDeviceId} = { vote: 1|-1, at, voterDeviceId, uid? }
 * trainId is set only when the rider is on-path and moving. Waiting / far
 * shares keep trainId null so clocks and the dashboard stay off that train.
 *
 * No GPS trails — optional coarse coords only to snap station / show on Leaflet.
 * Safety TTL is 10 minutes of no session activity. Rules still allow a write
 * up to 30 minutes (`expiresAt <= at + 1800000`). Uploads pause while the app
 * is in the background, so a forgotten phone does not keep sliding that window.
 * Stop deletes this phone's one row. Viewers hide a row once `expiresAt` passes.
 * The corridor listener attaches only while the map is open.
 */
import { APP_VERSION, DYNAMIC_BASE_URL, ROUTES } from './config.js';
import { isAdminAuthed, getPinnedRouteIds } from './admin-chrome.js';
import { safeStorage, escapeHTML, normalizeStationName, getDistanceFromLatLonInKm, formatTimeDisplay } from './utils.js';
import { $currentRouteId, $deviceId, $globalStationIndex } from '../store.js';
import { $account, offerNextTrainAccount } from './account.js';
import { showToast, triggerHaptic } from './ui.js';
import { bootFirebase } from './firebase-boot.js';
import { locationBlocksGps } from './permissions.js';
import { FEATURE_KEYS, fetchFeatures, isFeatureEnabled, isRideCheckInPinned, relaxLiveShareGuards } from './features.js';
import {
    expectedPosition,
    isStationAheadOfGhost,
    lagMinutesFromFix,
    addMinutesToTime,
    headingAgrees,
    alignBearingToJourney,
    findStopsForTrain,
    progressAlongStops,
    progressAlongStopsDetailed,
    journeyHeadingAtProgress,
    journeyHeadingDeg,
    journeyPositionLabel,
    journeyPositionDetail,
    timetableDeviation,
    buildDeviationSample,
    trainGoingLabel,
    trainTerminusName,
    railPathForTrain,
    scoreFixToRailPath,
    coordsForStation,
    haversineM,
    stopsForTrain,
    liveMapTrainBan,
    TRACKING_WINDOW_SEC,
} from './train-ghosts.js';
import { TRACKER_SNAP_MAX_M } from './rail-tracks.js';
import { exclusionAppliesToSurface, scheduleCacheSlot, timeToSeconds } from './utils.js';
import { $globalExclusions, $schedules, $userRegion } from '../store.js';
import { startBackgroundTicker } from './background-ticker.js';
import { peekCachedRouteReports, isReportStillLive, routeHasNoScheduledTrains } from './delay-reports.js';
import { awardShareMarks, contributionDayKey, rememberContributionDetail } from './rider-marks.js';
import {
    formatGpsPingAge,
    formatGpsPingClock,
    formatLastSeenWithPingClock,
    gpsPingSuccessAt,
    isRidePingCoastOver,
    isRidePingGpsStale,
    RIDE_COAST_MAX_MS,
    RIDE_GPS_STALE_MS,
    RIDE_INTERPOLATION_MAX_MS,
} from './gps-freshness.js';
import {
    imuPredictFromGpsAnchor,
    IMU_LOCAL_TICK_MS,
    peekMotionFusion,
    readPingMotionClass,
    requestMotionPermission,
    startMotionFusion,
    stopMotionFusion,
} from './motion-fusion.js';

/** Sliding share TTL. Last successful ping + this window, then the session ends. */
export const RIDE_SHARE_IDLE_MS = 10 * 60 * 1000;
/**
 * A browser tab left open, or killed and stopped days later, must not record
 * a multi-day share. Live sharing stops at this cap. The contribution uses it too.
 */
export const RIDE_SHARE_MAX_MS = 4 * 60 * 60 * 1000;
/** Alias kept for callers / verifies: idle window is the write TTL. */
export const RIDE_PING_TTL_MS = RIDE_SHARE_IDLE_MS;
export {
    formatGpsPingAge,
    formatGpsPingClock,
    formatLastSeenWithPingClock,
    gpsPingSuccessAt,
    isRidePingCoastOver,
    isRidePingGpsStale,
    RIDE_COAST_MAX_MS,
    RIDE_GPS_STALE_MS,
    RIDE_INTERPOLATION_MAX_MS,
};
/** Pause, then drop the train share if the rider stays off the rails this long. */
export const RIDE_OFFTRACK_GRACE_MS = 3 * 60 * 1000;
/** Drop immediately if GPS is this far from the selected rail, even inside the grace window. */
export const RIDE_OFFTRACK_HARD_M = 400;
/** After “I’m still on it”, skip another off-track drop prompt for this long. */
export const RIDE_OFFTRACK_STAY_MS = 5 * 60 * 1000;
/** While the phone is off the rail, do not open another “Still on this train?” sheet sooner than this. */
export const OFFTRACK_PROMPT_MS = 15 * 1000;
const SESSION_POINTS_KEY = 'nt_ride_share_session_points';

/** Pause vs drop while a regular rider is sharing as a train. */
export function offTrackShareDecision({ offTrackSince = 0, distanceM = null, now = Date.now() } = {}) {
    if (Number.isFinite(distanceM) && distanceM >= RIDE_OFFTRACK_HARD_M) return 'drop_far';
    if (offTrackSince && (now - Number(offTrackSince) >= RIDE_OFFTRACK_GRACE_MS)) return 'drop_grace';
    return 'pause';
}

function readSessionPoints() {
    const n = Number(safeStorage.getItem(SESSION_POINTS_KEY) || 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function addSessionPoints(added) {
    const n = Number(added) || 0;
    if (n <= 0) return readSessionPoints();
    const next = readSessionPoints() + n;
    safeStorage.setItem(SESSION_POINTS_KEY, String(next));
    return next;
}

function clearSessionPoints() {
    safeStorage.removeItem(SESSION_POINTS_KEY);
}
export const TRACKING_STATE = Object.freeze({
    ACTIVE: 'active',
    PAUSED: 'paused',
    STOPPED: 'stopped',
});
const REVERSE_PROGRESS_TOLERANCE = 0.08;
const CONSENSUS_MIN_BAND = 0.2;
const ACTIVE_KEY = 'ridePingActiveV1';
const SHARE_SESSION_KEY = 'nt_ride_share_session';
/**
 * Publish cadence (RTDB writes). Kept inside the map-gold 18s grey window so a
 * parked heartbeat can miss once (8s × 2 = 16s < 18s) without greying early.
 * Moving stays modest; paused shares write even less often.
 */
export const ONBOARD_FAST_PING_MS = 5 * 1000;
export const ONBOARD_MOVING_PING_MS = 6 * 1000;
export const ONBOARD_STATIONARY_PING_MS = 8 * 1000;
/** Paused / stuck shares: slow RTDB writes; receivers already show paused chrome. */
export const ONBOARD_PAUSED_PING_MS = 20 * 1000;
/** Stop a share that stays near 0 km/h this long (wall clock). */
export const STATIONARY_AUTO_STOP_MS = 45 * 60 * 1000;
/** Ask for a new GPS sample this often while the last one is older than this. */
export const SHARE_EAGER_GPS_MS = 3 * 1000;
/**
 * Loop tick matches the GPS ask. A due broadcast still uses the slower
 * publish cadence, so this does not write Firebase every 3 seconds.
 */
const ONBOARD_LOOP_TICK_MS = SHARE_EAGER_GPS_MS;
/** Pause to grey after this many missed 3s tries (3s × 6 = 18s). */
export const SHARE_GPS_MISS_LIMIT = 6;
/**
 * A 12-coach Metrorail set is about 240 m. Sharers farther apart than this
 * along the rail are not the same train, so their positions are not averaged.
 */
export const STANDARD_TRAIN_LENGTH_M = 250;
const DIRECTION_CONFLICT_MIN_SAMPLES = 3;
const DIRECTION_CONFLICT_MIN_MS = 20 * 1000;
/** Fixes that walk backwards along the stop chain must persist this long before we pause. */
export const REVERSE_SUSTAIN_MS = 20 * 1000;
/** Metres from the scheduled stop chain beyond which a fix is not on this train’s line at all. */
export const TRAIN_CHAIN_MAX_M = 900;
/** A share prompt nobody answers stops the share after this long. */
export const SHARE_PROMPT_TIMEOUT_MS = 90 * 1000;
/** Parked at an intermediate platform this long: ask whether the train is stuck. */
export const DWELL_PROMPT_MS = 4 * 60 * 1000;
/** Ask again about a stuck train after this long. */
export const DWELL_REPROMPT_MS = 8 * 60 * 1000;
/** Speed under which the sharer counts as parked. */
const DWELL_SPEED_MPS = 1;
export const TRAIN_STATUS = Object.freeze({
    MOVING: 'moving',
    STUCK: 'stuck',
    CANCELLED: 'cancelled',
});

/** Community trust votes on a live share. RTDB: ride_votes/{routeId}/{sharerDeviceId}/{voterDeviceId}. */
export const RIDE_VOTE_WINDOW_MS = 20 * 60 * 1000;
/** Need at least this many down votes before a share can be suppressed. */
export const RIDE_VOTE_MIN_DOWN = 3;
/** Down minus up must reach this (down ≥ 2× up and net ≤ -3) before a share is hidden. */
export const RIDE_VOTE_SUPPRESS_NET = 3;

/** @type {Record<string, () => void>} */
const routeListeners = {};
/** @type {Record<string, object[]>} */
const routeCache = {};

function getDeviceId() {
    return $deviceId.get() || safeStorage.getItem('next_train_device_id') || 'unknown';
}

export function isRideCheckInEnabled(routeId = $currentRouteId.get()) {
    return isFeatureEnabled(FEATURE_KEYS.RIDE_CHECKIN, routeId || '');
}

function currentDayIndexValue() {
    if (typeof window !== 'undefined' && Number.isFinite(Number(window.currentDayIndex))) return Number(window.currentDayIndex);
    return new Date().getDay();
}

function currentDayTypeValue() {
    if (typeof window !== 'undefined' && window.currentDayType) return String(window.currentDayType);
    return 'weekday';
}

function currentClockSeconds() {
    if (typeof window !== 'undefined' && window.currentTime) {
        const sec = timeToSeconds(window.currentTime);
        if (Number.isFinite(sec)) return sec;
    }
    const d = new Date();
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}

/**
 * RTDB `exclusions/` rule for this train today (same expiry / days / surface
 * logic as live-board's isTrainExcluded). `'special'` is a running train that
 * the board flags; anything else truthy is a ban.
 */
export function trainBanType(trainId, routeId, opts = {}) {
    const rules = (opts.exclusions || $globalExclusions.get() || {})[String(routeId || '')];
    const rule = rules?.[String(trainId || '')];
    if (!rule) return false;
    const now = Number.isFinite(opts.now) ? opts.now : Date.now();
    if (rule.expiresAt && now > rule.expiresAt) return false;
    const days = Array.isArray(rule.days) ? rule.days : null;
    if (days && days.length) {
        const idx = Number(opts.dayIdx ?? currentDayIndexValue());
        if (!days.some((d) => Number(d) === idx)) return false;
    }
    if (!exclusionAppliesToSurface(rule, 'in_app')) return false;
    return rule.type || 'banned';
}

/** Stops from today's day-type sheets only (both directions). Never yesterday's or Saturday's column. */
export function todaysStopsForTrain(trainId, routeId, opts = {}) {
    const dayType = opts.dayType || currentDayTypeValue();
    const region = ROUTES[routeId]?.region || $userRegion.get() || 'GP';
    const schedules = opts.schedules || $schedules.get() || {};
    let anySheet = false;
    for (const ab of ['a', 'b']) {
        const sheet = schedules[scheduleCacheSlot(dayType, region, ab, ROUTES[routeId] || null)];
        if (!sheet?.rows?.length) continue;
        anySheet = true;
        const stops = stopsForTrain(sheet, trainId);
        if (stops.length) return { stops, anySheet };
    }
    return { stops: [], anySheet };
}

/**
 * Can this train be shared right now? Today's timetable only, inside the
 * 45-minute window either side of its run, never a banned train. Specials
 * (board-flagged but running) are fine.
 * @returns {{ ok: boolean, reason?: string, message?: string, stops?: object[], special?: boolean }}
 */
export function shareEligibilityForTrain(trainId, routeId, opts = {}) {
    const id = String(trainId || '').trim();
    if (!id) return { ok: false, reason: 'no_train', message: 'Pick a train first.' };
    const ban = trainBanType(id, routeId, opts);
    if (ban && ban !== 'special') {
        return { ok: false, reason: 'banned', message: `Train ${id} is not running today, so it can’t be shared.` };
    }
    const { stops, anySheet } = todaysStopsForTrain(id, routeId, opts);
    if (!stops.length) {
        if (!anySheet) {
            // Timetable not loaded yet (cold start): fall back to any known column
            // rather than blocking; the onboard loop re-checks once sheets arrive.
            const fallback = findStopsForTrain(id, { routeId }).stops;
            if (fallback.length) return { ok: true, stops: fallback, special: ban === 'special', unverified: true };
        }
        return { ok: false, reason: 'not_today', message: `Train ${id} is not on today’s timetable.` };
    }
    const nowSec = Number.isFinite(opts.nowSec) ? opts.nowSec : currentClockSeconds();
    const windowSec = Number.isFinite(opts.windowSec) ? opts.windowSec : TRACKING_WINDOW_SEC;
    const first = stops[0].seconds;
    const last = stops[stops.length - 1].seconds;
    if (nowSec < first - windowSec) {
        return { ok: false, reason: 'too_early', message: `Train ${id} isn’t due yet. Sharing opens 45 minutes before it leaves.` };
    }
    if (nowSec > last + windowSec) {
        return { ok: false, reason: 'finished', message: `Train ${id} has finished its trip for today.` };
    }
    return { ok: true, stops, special: ban === 'special' };
}

/** Green chip / tracker entry: admin, a region or route allow-list, or a pinned corridor. */
export function canSeeLiveShareChrome(routeId = $currentRouteId.get()) {
    if (isAdminAuthed()) return true;
    const current = String(routeId || '');
    if (current && isRideCheckInPinned(current)) return true;
    const pins = getPinnedRouteIds();
    if (!pins.length) return false;
    if (current && !pins.includes(current)) return false;
    const ids = current ? [current] : pins;
    return ids.some((id) => isRideCheckInPinned(id));
}

function isMyDevicePing(p) {
    const deviceId = getDeviceId();
    return !!(p && deviceId && p.deviceId === deviceId);
}

function iAmSharingTrain(trainId, routeId = $currentRouteId.get()) {
    const id = String(trainId || '');
    if (!id) return false;
    const mine = getActiveShare();
    if (mine && String(mine.trainId || '') === id && (!mine.routeId || mine.routeId === routeId)) return true;
    return activePings(getCachedRidePings(routeId)).some((p) => isMyDevicePing(p) && String(p.trainId || '') === id);
}

/**
 * Chip / map / tracker copy. Never call a solo self-share “1 rider”.
 * @param {{ count?: number, iAmSharing?: boolean }} opts
 */
export function sharingStatusCopy({ count = 0, iAmSharing = false } = {}) {
    const n = Math.max(0, Number(count) || 0);
    if (iAmSharing) {
        const others = Math.max(0, n - 1);
        if (others <= 0) return 'You’re sharing';
        if (others === 1) return 'You and 1 other are sharing';
        return `You and ${others} others are sharing`;
    }
    if (n <= 0) return '';
    if (n === 1) return '1 sharing';
    return `${n} sharing`;
}

export const TERMINUS_APPROACH_SLACK = 0.12;
export const TERMINUS_TRAVELED_SLACK = 0.5;
export const TERMINUS_PLATFORM_M = 120;
export const TERMINUS_LEAVE_M = 150;
export const TERMINUS_ARRIVAL_FRACTION = 0.88;

/**
 * End the share only after the rider has actually travelled toward the last
 * stop. Sitting at the terminus when sharing starts (admin test, wait at
 * Pretoria, attach on arrival) must not kill the session on the first GPS tick.
 */
export function terminusStopShouldFire({
    atLast = false,
    lastIndex = 0,
    minProgressSeen = null,
} = {}) {
    if (!atLast) return false;
    if (!Number.isFinite(lastIndex) || lastIndex < 1) return false;
    if (!Number.isFinite(minProgressSeen)) return false;
    return minProgressSeen < lastIndex - TERMINUS_TRAVELED_SLACK;
}

/** True only on the last platform, not midway on the last hop (Mears → Pretoria). */
export function atTerminusPlatform({
    nearestIsLast = false,
    progress = null,
    lastIndex = 0,
    distanceToLastM = null,
} = {}) {
    if (!nearestIsLast) return false;
    if (Number.isFinite(distanceToLastM) && distanceToLastM <= TERMINUS_PLATFORM_M) return true;
    if (Number.isFinite(progress) && Number.isFinite(lastIndex) && lastIndex >= 1) {
        return progress >= lastIndex - (1 - TERMINUS_ARRIVAL_FRACTION);
    }
    return false;
}

export function shouldPromptLeftTrain({
    arrivedAtTerminus = false,
    distanceToLastM = null,
    leftPrompted = false,
} = {}) {
    if (!arrivedAtTerminus || leftPrompted) return false;
    return Number.isFinite(distanceToLastM) && distanceToLastM > TERMINUS_LEAVE_M;
}

export function remainingCorridorTerminusFromStops(stops, routeId) {
    const route = ROUTES[routeId];
    if (!route || !stops?.length) return null;
    const lastN = normalizeStationName(stops[stops.length - 1]?.station);
    if (!lastN) return null;
    if (lastN === normalizeStationName(route.destA) || lastN === normalizeStationName(route.destB)) {
        return null;
    }
    const firstN = normalizeStationName(stops[0]?.station);
    if (firstN === normalizeStationName(route.destA)) return route.destB;
    if (firstN === normalizeStationName(route.destB)) return route.destA;
    return route.destB || null;
}

export function trainEndsAtStation(trainId, stationName) {
    const { stops } = findStopsForTrain(String(trainId || ''));
    if (!stops.length || !stationName) return false;
    return normalizeStationName(stops[stops.length - 1]?.station) === normalizeStationName(stationName);
}

function shareProgressAlongTrain(trainId, lat, lng) {
    const { stops } = findStopsForTrain(String(trainId || ''));
    if (!stops.length || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return { stops, progress: null, lastIndex: Math.max(0, stops.length - 1) };
    }
    return {
        stops,
        progress: progressAlongStops(lat, lng, stops, $globalStationIndex.get() || {}),
        lastIndex: stops.length - 1,
    };
}

function distanceToLastStopM(trainId, lat, lng) {
    const { stops } = findStopsForTrain(String(trainId || ''));
    const last = stops[stops.length - 1];
    const coords = coordsForStation(last?.station, $globalStationIndex.get() || {});
    if (!coords || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return haversineM(lat, lng, coords.lat, coords.lng);
}

function shareReachedTerminus(trainId, lat, lng, station, share = {}) {
    if (share.terminusStay) return false;
    const id = String(trainId || '');
    if (!id) return false;
    const { stops, progress, lastIndex } = shareProgressAlongTrain(id, lat, lng);
    if (!stops.length) return false;
    const last = stops[lastIndex]?.station;
    const nearestIsLast = !!(station && last && normalizeStationName(station) === normalizeStationName(last));
    const atLast = atTerminusPlatform({
        nearestIsLast,
        progress,
        lastIndex,
        distanceToLastM: distanceToLastStopM(id, lat, lng),
    });
    const minSeen = Number.isFinite(share.minProgressSeen) ? share.minProgressSeen : progress;
    return terminusStopShouldFire({
        atLast,
        lastIndex,
        minProgressSeen: minSeen,
    });
}

function nextMinProgressSeen(share, trainId, lat, lng) {
    const { progress } = shareProgressAlongTrain(trainId, lat, lng);
    if (progress == null) return share?.minProgressSeen;
    const prev = Number.isFinite(share?.minProgressSeen) ? share.minProgressSeen : progress;
    return Math.min(prev, progress);
}

function persistActiveSharePatch(patch) {
    const active = getActiveShare();
    if (!active) return null;
    const next = { ...active, ...patch };
    safeStorage.setItem(ACTIVE_KEY, JSON.stringify(next));
    return next;
}

let sharePromptOpen = false;

/**
 * Ask the sharer before the share changes state. Every prompt times out: a
 * phone left in a pocket must not keep a stale train on everyone's map.
 * @returns {Promise<'keep'|'stop'|'switch'|'stuck'|'cancelled'|'timeout'|'busy'>}
 */
async function confirmShareContinue({
    title,
    body,
    keepLabel,
    stopLabel,
    switchLabel,
    choices,
    timeoutMs = SHARE_PROMPT_TIMEOUT_MS,
} = {}) {
    if (sharePromptOpen) return 'busy';
    sharePromptOpen = true;
    try {
        const { promptOnTrainSheet } = await import('./map-tab.js');
        if (Array.isArray(choices) && choices.length) {
            const choice = await promptOnTrainSheet({ title, body, choices, timeoutMs });
            if (choice === 'timeout' || choice === 'backdrop') return 'timeout';
            return choices.some((c) => c.id === choice) ? choice : 'stop';
        }
        const choice = await promptOnTrainSheet({
            title,
            body,
            primary: switchLabel || keepLabel,
            secondary: switchLabel ? keepLabel : stopLabel,
            tertiary: switchLabel ? stopLabel : undefined,
            timeoutMs,
        });
        if (choice === 'timeout') return 'timeout';
        if (switchLabel) {
            if (choice === 'primary') return 'switch';
            if (choice === 'secondary') return 'keep';
            return 'stop';
        }
        return choice === 'primary' ? 'keep' : 'stop';
    } catch {
        return 'busy';
    } finally {
        sharePromptOpen = false;
    }
}

/**
 * Commuter-readable reason shown on the tracking card while a share is paused.
 * `mine` is the person whose phone is sharing. Everyone else gets the viewer line.
 */
export function pauseReasonCopy(reason, mine = false) {
    const own = !!mine;
    switch (String(reason || '')) {
        case 'user':
            return own ? 'Paused. You paused this share.' : 'Paused by the person sharing.';
        case 'offTrack':
            return own
                ? 'Paused. This phone is not on this train’s line right now.'
                : 'Paused. The shared position is off this train’s line.';
        case 'offTrain':
            return own
                ? 'Paused. This phone is on the corridor, not on this train’s route.'
                : 'Paused. The shared position is not on this train’s route.';
        case 'direction':
        case 'reverseProgress':
            return own
                ? 'Paused. This phone is moving against this train’s direction.'
                : 'Paused. The shared position is moving against this train’s direction.';
        case 'staleGps':
            return own
                ? 'Paused. This phone is still getting a GPS fix.'
                : 'Paused. The live position is a moment behind.';
        case 'offline':
            return own ? 'Paused. This phone is offline.' : 'Paused. The person sharing is offline.';
        case 'geometryUnavailable':
            return 'Paused. No rail line is available for this corridor yet.';
        case 'community':
            return 'Paused. Other riders reported this position as inaccurate.';
        case 'dwell':
            return own
                ? 'Paused. Checking whether this train is still moving.'
                : 'Paused. The train may be waiting at a station.';
        default: return reason ? 'Paused.' : '';
    }
}

async function ensureAuthToken(forceRefresh = false) {
    if (!window.firebaseAuth) await bootFirebase();
    if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
        try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
    }
    if (window.firebaseAuth?.currentUser && window.firebaseGetIdToken) {
        try {
            return await window.firebaseGetIdToken(window.firebaseAuth.currentUser, forceRefresh);
        } catch {
            return '';
        }
    }
    return '';
}

/**
 * RTDB REST answers 401 for both "bad token" and "rules deny". The ride_pings
 * rules in firebase-database.rules.json must be deployed for live sharing to
 * work at all: `npm run firebase:rules`.
 */
function permissionMessage(status) {
    if (status === 401 || status === 403) {
        return 'Live sharing isn’t enabled on the server yet (database rules not deployed).';
    }
    return `Couldn’t share your location (${status}).`;
}

function ageLabel(at) {
    const mins = Math.max(0, Math.round((Date.now() - (at || Date.now())) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    return `${Math.round(mins / 60)}h ago`;
}

function activePings(list) {
    const now = Date.now();
    return (list || []).filter((p) => {
        if (!p || (p.expiresAt || 0) <= now || (p.at || 0) <= now - RIDE_PING_TTL_MS) return false;
        return !!(p.station || (typeof p.coarseLat === 'number' && typeof p.coarseLng === 'number'));
    });
}

function peekStoredShare() {
    try {
        return JSON.parse(safeStorage.getItem(ACTIVE_KEY) || 'null');
    } catch {
        return null;
    }
}


function roundCoord(value) {
    return Math.round(value * 100000) / 100000;
}

/**
 * Validate and project one train fix onto trusted geometry for this route and
 * bind it to the scheduled origin-to-terminus stop sequence.
 */
export async function projectTrainTrackerFix({
    lat,
    lng,
    trainId,
    routeId,
    previousProgress = null,
    allowReverse = false,
    speedMps = null,
    stationIndex = $globalStationIndex.get() || {},
    schedules,
} = {}) {
    const id = String(trainId || '');
    const route = ROUTES[routeId];
    const { stops } = findStopsForTrain(id, schedules ? { schedules, routeId } : { routeId });
    const stationary = Number.isFinite(Number(speedMps)) && Number(speedMps) < 1.5;
    if (!id || !route) {
        return { ok: false, state: TRACKING_STATE.PAUSED, reason: 'geometryUnavailable', geometryUnavailable: true };
    }
    let snap;
    try {
        const { snapToRail, TRACKER_SNAP_MAX_M } = await import('./rail-tracks.js');
        snap = await snapToRail(lat, lng, route.region || 'GP', TRACKER_SNAP_MAX_M, routeId);
    } catch {
        return { ok: false, state: TRACKING_STATE.PAUSED, reason: 'geometryUnavailable', geometryUnavailable: true };
    }
    if (!snap.ok) {
        return {
            ok: false,
            state: TRACKING_STATE.PAUSED,
            reason: snap.geometryUnavailable ? 'geometryUnavailable' : 'offTrack',
            geometryUnavailable: !!snap.geometryUnavailable,
            distanceM: snap.distanceM,
        };
    }
    const projected = stops.length >= 2
        ? progressAlongStopsDetailed(snap.lat, snap.lon, stops, stationIndex)
        : null;
    if (!projected) {
        const near = nearestStationOnRoute(snap.lat, snap.lon, routeId);
        return {
            ok: true,
            state: TRACKING_STATE.ACTIVE,
            geometryUnavailable: false,
            usedCorridorFallback: true,
            projectedLat: roundCoord(snap.lat),
            projectedLng: roundCoord(snap.lon),
            projectedProgress: Number.isFinite(snap.routeFraction) ? snap.routeFraction : 0,
            routeProgressM: snap.routeM,
            distanceM: snap.distanceM,
            lastSeenLabel: near?.stationName || 'on the route',
            // No stop chain, so the rail tangent cannot be aligned to travel.
            // Receivers treat payload.bearing as the travel direction; leave it
            // out and let them fall back to the terminus position on the path.
            bearing: null,
        };
    }
    const progress = projected.progress;
    // On the corridor rail but nowhere near this train's own origin-to-terminus
    // chain (beyond its terminus, on another branch): not this train.
    if (Number.isFinite(projected.distanceM) && projected.distanceM > TRAIN_CHAIN_MAX_M) {
        return {
            ok: false,
            state: TRACKING_STATE.PAUSED,
            reason: 'offTrain',
            geometryUnavailable: false,
            distanceM: projected.distanceM,
            progress,
        };
    }
    const reverseTolerance = allowReverse ? 0.35 : REVERSE_PROGRESS_TOLERANCE;
    if (Number.isFinite(previousProgress) && progress < previousProgress - reverseTolerance) {
        return {
            ok: false,
            state: TRACKING_STATE.PAUSED,
            reason: 'reverseProgress',
            geometryUnavailable: false,
            progress,
            distanceM: snap.distanceM,
        };
    }
    const journeyH = journeyHeadingAtProgress(id, progress, { stationIndex, ...(schedules ? { schedules } : {}) })
        ?? journeyHeadingDeg(id, { stationIndex, ...(schedules ? { schedules } : {}) });
    const position = journeyPositionDetail(stops, progress, { stationIndex, stationary });
    return {
        ok: true,
        state: TRACKING_STATE.ACTIVE,
        geometryUnavailable: false,
        projectedLat: roundCoord(snap.lat),
        projectedLng: roundCoord(snap.lon),
        projectedProgress: progress,
        routeProgressM: snap.routeM,
        distanceM: snap.distanceM,
        lastSeenLabel: position?.label || journeyPositionLabel(stops, progress, { stationIndex, stationary }),
        atStationIndex: position?.kind === 'at' ? position.index : null,
        stopCount: stops.length,
        // Station-to-station timetable heading, not GPS/campus tangent.
        bearing: Number.isFinite(journeyH)
            ? journeyH
            : alignBearingToJourney(snap.trackBearing, journeyH),
    };
}

export function adaptiveOnboardPingMs(speedMps, trackingState = '') {
    if (String(trackingState || '') === TRACKING_STATE.PAUSED) return ONBOARD_PAUSED_PING_MS;
    const speed = Number(speedMps);
    if (!Number.isFinite(speed) || speed < 1.5) return ONBOARD_STATIONARY_PING_MS;
    return speed >= 3 ? ONBOARD_FAST_PING_MS : ONBOARD_MOVING_PING_MS;
}

/** One PUT of the latest pose. A hung socket is aborted. A failed try retries that same pose. */
export const SHARE_UPLOAD_TIMEOUT_MS = 4 * 1000;
/** No successful upload for this long: abort the stuck send and try the latest pose again. */
export const SHARE_UPLOAD_STALL_MS = 20 * 1000;

/**
 * Successful writes stay on the adaptive cadence.
 * The first failure may retry immediately. Later failures wait out the cadence
 * so a dead radio does not write a burst when it returns.
 */
export function shareUploadDue({
    now = Date.now(),
    lastOkAt = 0,
    lastAttemptAt = 0,
    failStreak = 0,
    intervalMs = ONBOARD_MOVING_PING_MS,
    force = false,
} = {}) {
    if (force) return true;
    const sinceOk = lastOkAt ? now - lastOkAt : Infinity;
    const sinceTry = lastAttemptAt ? now - lastAttemptAt : Infinity;
    if (failStreak <= 0 && sinceOk < intervalMs) return false;
    if (failStreak >= 2 && sinceTry < intervalMs) return false;
    return true;
}

/** Sustained mismatch detector. Stationary, inaccurate and interchange samples are not evidence. */
export function updateDirectionObservation(previous = {}, {
    speedMps,
    heading,
    expectedHeading,
    accuracy,
    nearInterchange = false,
    now = Date.now(),
} = {}) {
    const reliable = Number(speedMps) >= 1.5
        && Number.isFinite(heading)
        && Number.isFinite(expectedHeading)
        && (!Number.isFinite(accuracy) || Number(accuracy) <= 50);
    if (nearInterchange) {
        return {
            conflicts: 0,
            consistent: Number(previous.consistent || 0),
            conflictSince: 0,
            warning: false,
        };
    }
    if (!reliable) return { ...previous, warning: !!previous.warning };
    if (headingAgrees(Number(heading), Number(expectedHeading))) {
        const consistent = Number(previous.consistent || 0) + 1;
        return {
            conflicts: 0,
            consistent,
            conflictSince: 0,
            warning: consistent < 2 && !!previous.warning,
        };
    }
    const conflicts = Number(previous.conflicts || 0) + 1;
    const conflictSince = Number(previous.conflictSince || now);
    return {
        conflicts,
        consistent: 0,
        conflictSince,
        warning: conflicts >= DIRECTION_CONFLICT_MIN_SAMPLES
            && now - conflictSince >= DIRECTION_CONFLICT_MIN_MS,
    };
}

function shareSessionIdle(raw, now = Date.now()) {
    if (!raw) return true;
    const start = Number(raw.startedAt) || 0;
    if (start && now - start >= RIDE_SHARE_MAX_MS) return true;
    const real = Number(raw.lastRealPingAt) || 0;
    if (real && now - real >= RIDE_SHARE_IDLE_MS) return true;
    if ((raw.expiresAt || 0) <= now) return true;
    const last = Number(raw.lastPingAt || raw.at || 0);
    return !!(last && now - last >= RIDE_SHARE_IDLE_MS);
}

/** End stamped on the contribution. Never the wall clock days after the last real ping. */
export function shareRecordedEnd(raw, now = Date.now()) {
    const start = Number(raw?.startedAt) || 0;
    const activity = Number(raw?.lastRealPingAt || raw?.lastPingAt || raw?.at || start) || now;
    const idleEnd = activity + RIDE_SHARE_IDLE_MS;
    const hardEnd = start > 0 ? start + RIDE_SHARE_MAX_MS : idleEnd;
    const end = Math.min(now, idleEnd, hardEnd);
    return start && end < start ? start : end;
}

export function getActiveShare() {
    const raw = peekStoredShare();
    if (!raw || shareSessionIdle(raw)) return null;
    return raw;
}

export function hasRidePingsListener(routeId) {
    return !!(routeId && routeListeners[routeId]);
}

let idleStopInFlight = false;
let lastIdleAttempt = 0;
let shareWatchTimer = 0;
let shareIdleBound = false;

let ridePingDisconnectPath = '';
let ridePingDisconnectCancel = null;

/**
 * A dropped socket must not delete the ping. expiresAt hides a share that has
 * truly gone. This cancels any onDisconnect remove left from an older build.
 */
async function armRidePingOnDisconnect() {
    await cancelRidePingOnDisconnect();
}

async function cancelRidePingOnDisconnect() {
    const od = ridePingDisconnectCancel;
    ridePingDisconnectCancel = null;
    ridePingDisconnectPath = '';
    if (!od || typeof od.cancel !== 'function') return;
    try { await od.cancel(); } catch { /* ignore */ }
}

/** Prolonged 0 km/h share → auto-stop (max duration still caps via RIDE_SHARE_MAX_MS). */
async function maybeAutoStopStationaryShare(active, pos) {
    if (!active?.trainId) return false;
    const speed = Number(pos?.speedMps);
    const now = Date.now();
    let since = Number(active.stationarySince || 0) || 0;
    if (Number.isFinite(speed) && speed >= 1.5) {
        if (since) persistActiveSharePatch({ stationarySince: 0 });
        return false;
    }
    if (!since) {
        since = now;
        persistActiveSharePatch({ stationarySince: since });
        active.stationarySince = since;
        return false;
    }
    if (now - since < STATIONARY_AUTO_STOP_MS) return false;
    await stopRideShare({ reason: 'stationary_timeout', quiet: true });
    return true;
}

function startShareIdleWatch() {
    if (typeof document !== 'undefined' && !shareIdleBound) {
        shareIdleBound = true;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') stopShareIfIdle();
        });
        window.addEventListener('pagehide', () => {
            const raw = peekStoredShare();
            if (!raw || !shareSessionIdle(raw)) return;
            void stopRideShare({ reason: 'idle', quiet: true, waitForOnboard: false, keepalive: true });
        });
    }
    if (shareWatchTimer) return;
    shareWatchTimer = setInterval(() => { stopShareIfIdle(); }, 15 * 1000);
}

function stopShareIdleWatch() {
    if (shareWatchTimer) {
        clearInterval(shareWatchTimer);
        shareWatchTimer = 0;
    }
}

/** Expire a share that has had no ping activity for 10 minutes (or whose TTL elapsed). */
export async function stopShareIfIdle({ waitForOnboard = true } = {}) {
    const raw = peekStoredShare();
    if (!raw || !shareSessionIdle(raw) || idleStopInFlight) return false;
    if (Date.now() - lastIdleAttempt < 5000) return false;
    lastIdleAttempt = Date.now();
    idleStopInFlight = true;
    try {
        const hidden = typeof document !== 'undefined' && document.hidden;
        await stopRideShare({ reason: 'idle', quiet: hidden, waitForOnboard });
        return true;
    } finally {
        idleStopInFlight = false;
    }
}

/**
 * One map marker per train (plus unattached people). Drops deviceId / uid / email
 * so the iframe never needs other riders' identifiers. Same-train pings are
 * averaged only when they sit on the rails and on that train’s path.
 */
export async function compactPingsForMap(pings, { mineDeviceId = '', routeId = '' } = {}) {
    const trains = {};
    const loose = [];
    (pings || []).forEach((p) => {
        if (typeof p?.coarseLat !== 'number' || typeof p?.coarseLng !== 'number') return;
        if (String(p.trackingState || '') === TRACKING_STATE.STOPPED) return;
        if ((p.expiresAt || 0) <= Date.now()) return;
        const state = p.trackingState || TRACKING_STATE.ACTIVE;
        // Community-suppressed sharers vanish for everyone except themselves
        // and operators' test trains.
        const tally = tallyForPing(p, routeId);
        if (tally.suppressed && p.deviceId !== mineDeviceId && p.adminOverrideRole !== 'train') return;
        const keepsAcceptedTrain = !!(
            p.trainId
            && (state === TRACKING_STATE.ACTIVE || state === TRACKING_STATE.PAUSED)
            && typeof p.projectedLat === 'number'
            && typeof p.projectedLng === 'number'
            && Number.isFinite(p.projectedProgress)
        );
        const publicId = pingPublicTrainId(p);
        const trainId = keepsAcceptedTrain ? String(p.trainId) : (publicId || '');
        const lat = trainId ? p.projectedLat : p.coarseLat;
        const lng = trainId ? p.projectedLng : p.coarseLng;
        const row = {
            lat,
            lng,
            trainId: trainId || '',
            station: p.station || '',
            at: p.at || 0,
            expiresAt: p.expiresAt,
            heading: p.heading,
            speedMps: readPingMotionClass(p) === 'still' ? 0 : p.speedMps,
            motionClass: readPingMotionClass(p),
            mine: p.deviceId === mineDeviceId,
            routeId: p.routeId || routeId,
            projectedProgress: p.projectedProgress,
            routeProgressM: p.routeProgressM,
            railDistanceM: p.railDistanceM,
            bearing: p.bearing,
            trackingState: state,
            acceptedAt: p.acceptedAt,
            fixAt: p.fixAt,
            lastPingAt: p.lastPingAt,
            lastSeenLabel: p.lastSeenLabel || p.station || '',
            destination: p.destination || '',
            accuracy: p.accuracy,
            pauseReason: p.pauseReason || '',
            trainStatus: p.trainStatus || '',
            adminOverrideRole: p.adminOverrideRole || '',
            deviceId: p.deviceId || '',
            voteUp: tally.up,
            voteDown: tally.down,
        };
        if (!trainId) return;
        (trains[trainId] = trains[trainId] || []).push(row);
    });
    const out = [];
    for (const trainId of Object.keys(trains)) {
        const list = trains[trainId];
        const active = consensusProjectedPings(list);
        const paused = list
            .filter((p) =>
                (
                    p.trackingState === TRACKING_STATE.PAUSED
                    || (p.trackingState === TRACKING_STATE.ACTIVE && isRidePingCoastOver(p))
                )
                && Number.isFinite(p.projectedProgress)
                && Number.isFinite(p.lat)
                && Number.isFinite(p.lng)
            )
            .sort((a, b) => gpsPingSuccessAt(b) - gpsPingSuccessAt(a));
        // Fresh GPS wins. Stale/unreachable sharers drop out of `active`; another
        // rider's accurate ping becomes the driver. If nobody is reachable, keep
        // the last projected point and paint it paused (grey).
        const blend = active.length ? blendSameTrainSharers(active, trainId) : null;
        const kept = blend?.members?.length ? blend.members : paused.slice(0, 1);
        if (!kept.length) continue;
        const painted = blend?.painted || kept[0];
        const driver = blend?.anchor || painted;
        const newest = kept.reduce((a, b) => (gpsPingSuccessAt(a) >= gpsPingSuccessAt(b) ? a : b), kept[0]);
        const metricPing = (key) => {
            const hit = [...kept, ...list].find((p) => typeof p?.[key] === 'number' && Number.isFinite(p[key]));
            return hit ? hit[key] : null;
        };
        const pausedOnly = active.length === 0;
        const mapRoute = newest.routeId || routeId;
        // Banned trains stay off the map. A special still runs. A cancelled
        // share is hidden. An operator's own test of a banned train stays
        // on that phone only.
        const ban = liveMapTrainBan(trainId, mapRoute);
        if (ban && !list.some((p) => p.mine && p.adminOverrideRole === 'train')) continue;
        if (list.some((p) => p.trainStatus === TRAIN_STATUS.CANCELLED)) continue;
        const paintedProgress = Number.isFinite(painted.projectedProgress)
            ? painted.projectedProgress
            : median(kept.map((p) => p.projectedProgress));
        const motionSource = blend?.members?.length > 1 ? driver : newest;
        out.push({
            lat: painted.lat,
            lng: painted.lng,
            trainId,
            n: blend?.members?.length || active.length || list.length,
            mine: list.some((p) => p.mine),
            at: newest.at,
            expiresAt: newest.expiresAt,
            heading: motionSource.heading ?? newest.heading ?? metricPing('heading'),
            speedMps: (() => {
                const cls = readPingMotionClass(motionSource) || readPingMotionClass(newest);
                if (cls === 'still') return 0;
                const speed = motionSource.speedMps ?? newest.speedMps;
                return typeof speed === 'number' ? speed : metricPing('speedMps');
            })(),
            motionClass: readPingMotionClass(motionSource) || readPingMotionClass(newest),
            station: newest.station,
            routeId: newest.routeId,
            bearing: (() => {
                const journeyH = journeyHeadingAtProgress(trainId, paintedProgress);
                return Number.isFinite(journeyH)
                    ? journeyH
                    : (Number.isFinite(driver.bearing) ? driver.bearing : null);
            })(),
            onRails: true,
            projectedProgress: paintedProgress,
            routeProgressM: Number.isFinite(Number(painted.routeProgressM))
                ? painted.routeProgressM
                : driver.routeProgressM,
            railDistanceM: typeof newest.railDistanceM === 'number' ? newest.railDistanceM : metricPing('railDistanceM'),
            trackingState: pausedOnly ? TRACKING_STATE.PAUSED : TRACKING_STATE.ACTIVE,
            acceptedAt: newest.acceptedAt || driver.acceptedAt || metricPing('acceptedAt'),
            fixAt: newest.fixAt || driver.fixAt || metricPing('fixAt'),
            lastPingAt: newest.lastPingAt || driver.lastPingAt,
            lastSeenLabel: newest.lastSeenLabel || driver.lastSeenLabel,
            destination: trainTerminusName(trainId, newest.destination || driver.lastSeenLabel),
            accuracy: typeof newest.accuracy === 'number' ? newest.accuracy : metricPing('accuracy'),
            pauseReason: pausedOnly ? (newest.pauseReason || 'staleGps') : '',
            // A stuck / cancelled flag from any rider on this train is worth surfacing.
            trainStatus: list.find((p) => p.trainStatus === TRAIN_STATUS.CANCELLED)?.trainStatus
                || list.find((p) => p.trainStatus === TRAIN_STATUS.STUCK)?.trainStatus
                || newest.trainStatus || '',
            // The driver is who a viewer's trust vote lands on.
            deviceId: driver.deviceId || '',
            voteUp: Number(driver.voteUp) || 0,
            voteDown: Number(driver.voteDown) || 0,
        });
    }
    return out.concat(loose);
}

function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return NaN;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Along-track metres when both phones have it, otherwise the distance between projected points. */
function sharerSeparationM(a, b) {
    const am = Number(a?.routeProgressM);
    const bm = Number(b?.routeProgressM);
    if (Number.isFinite(am) && Number.isFinite(bm)) return Math.abs(am - bm);
    if (
        Number.isFinite(a?.lat) && Number.isFinite(a?.lng)
        && Number.isFinite(b?.lat) && Number.isFinite(b?.lng)
    ) {
        return haversineM(a.lat, a.lng, b.lat, b.lng);
    }
    return Infinity;
}

function meanFinite(values) {
    const nums = (values || []).map(Number).filter(Number.isFinite);
    if (!nums.length) return NaN;
    return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}

/**
 * Same-train sharers. Average the on-rail positions only while every phone
 * in the credible cluster is within one train length of the best phone.
 * Farther away, keep that best phone and do not pull the train toward the other.
 */
export function blendSameTrainSharers(pings, trainId) {
    const list = (pings || []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
    if (!list.length) return { members: [], painted: null, anchor: null };
    if (list.length === 1) return { members: list, painted: list[0], anchor: list[0] };
    const ranked = list
        .map((p) => scoreTrackedPing(p, trainId))
        .sort(compareRankedPings);
    const anchor = ranked[0]?.ping || list[0];
    const members = list.filter((p) => sharerSeparationM(anchor, p) <= STANDARD_TRAIN_LENGTH_M);
    if (members.length <= 1) return { members: [anchor], painted: anchor, anchor };
    const lat = meanFinite(members.map((p) => p.lat));
    const lng = meanFinite(members.map((p) => p.lng));
    const projectedProgress = meanFinite(members.map((p) => p.projectedProgress));
    const routeProgressM = meanFinite(members.map((p) => p.routeProgressM));
    const painted = {
        ...anchor,
        lat: Number.isFinite(lat) ? lat : anchor.lat,
        lng: Number.isFinite(lng) ? lng : anchor.lng,
        projectedProgress: Number.isFinite(projectedProgress) ? projectedProgress : anchor.projectedProgress,
        routeProgressM: Number.isFinite(routeProgressM) ? routeProgressM : anchor.routeProgressM,
    };
    return { members, painted, anchor };
}

/** Median/MAD consensus on accepted along-journey progress, never raw GPS. */
export function consensusProjectedPings(pings) {
    const valid = (pings || []).filter((p) =>
        p?.trackingState === TRACKING_STATE.ACTIVE
        && !isRidePingCoastOver(p)
        && Number.isFinite(p.projectedProgress)
        && Number.isFinite(p.lat ?? p.projectedLat)
        && Number.isFinite(p.lng ?? p.projectedLng)
    ).map((p) => ({
        ...p,
        lat: p.lat ?? p.projectedLat,
        lng: p.lng ?? p.projectedLng,
    }));
    if (valid.length < 3) return valid;
    const centre = median(valid.map((p) => p.projectedProgress));
    const mad = median(valid.map((p) => Math.abs(p.projectedProgress - centre)));
    const band = Math.max(CONSENSUS_MIN_BAND, mad * 3);
    return valid.filter((p) => Math.abs(p.projectedProgress - centre) <= band);
}

function stationShort(name) {
    return String(name || '').replace(/ STATION$/i, '').trim() || 'here';
}

export function nearestStationOnRoute(lat, lon, routeId = $currentRouteId.get()) {
    const index = $globalStationIndex.get() || {};
    let best = null;
    for (const [name, coords] of Object.entries(index)) {
        if (!coords || typeof coords.lat !== 'number') continue;
        const routes = coords.routes;
        const onRoute = !routeId
            || (routes && typeof routes.has === 'function' && routes.has(routeId))
            || (Array.isArray(routes) && routes.includes(routeId));
        if (!onRoute) continue;
        const dist = getDistanceFromLatLonInKm(lat, lon, coords.lat, coords.lon ?? coords.lng);
        if (!best || dist < best.distKm) {
            best = { stationName: name, distKm: dist, lat: coords.lat, lon: coords.lon ?? coords.lng };
        }
    }
    return best;
}

export function isTrackingInterchange(stationName, stationIndex = $globalStationIndex.get() || {}) {
    const target = normalizeStationName(stationName || '');
    if (!target) return false;
    const configured = Object.values(ROUTES).some((route) =>
        [route?.transferStation, route?.relayStation]
            .some((name) => normalizeStationName(name || '') === target)
    );
    if (configured) return true;
    const entry = Object.entries(stationIndex).find(([name]) => normalizeStationName(name) === target)?.[1];
    const routes = entry?.routes;
    const count = routes instanceof Set ? routes.size : (Array.isArray(routes) ? routes.length : 0);
    return count > 1;
}

function nearTrackingInterchange(pos, routeId, stationIndex = $globalStationIndex.get() || {}) {
    if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return false;
    const nearest = nearestStationOnRoute(pos.lat, pos.lng, routeId);
    if (!nearest || !isTrackingInterchange(nearest.stationName, stationIndex)) return false;
    const accuracyM = Number.isFinite(pos.accuracy) ? Number(pos.accuracy) : 0;
    const radiusM = Math.min(350, Math.max(250, accuracyM * 2));
    return nearest.distKm * 1000 <= radiusM;
}

async function oneShotGps() {
    const {
        peekLastGeoFix,
        waitForGeoFix,
        requestGeoLocateFix,
        reusableGeoFix,
        GEO_REUSE_MAX_AGE_MS,
    } = await import('./geo-watch.js');
    const last = reusableGeoFix(peekLastGeoFix());
    if (last) return last;
    try {
        return await waitForGeoFix({ maxAgeMs: GEO_REUSE_MAX_AGE_MS, timeoutMs: 12000 });
    } catch (err) {
        try {
            return await requestGeoLocateFix();
        } catch (locateErr) {
            const kept = reusableGeoFix(peekLastGeoFix());
            if (kept) return kept;
            throw locateErr || err;
        }
    }
}

export function getCachedRidePings(routeId = $currentRouteId.get()) {
    return routeCache[routeId] || [];
}

function pingTracksTrain(p, trainId, opts = {}) {
    const id = String(trainId || '');
    if (!id || String(p?.trainId || '') !== id) return false;
    if (relaxLiveShareGuards()) return true;
    if (p.trackingState !== TRACKING_STATE.ACTIVE || isRidePingCoastOver(p)) return false;
    const lat = typeof p.projectedLat === 'number' ? p.projectedLat : null;
    const lng = typeof p.projectedLng === 'number' ? p.projectedLng : null;
    if (lat == null || lng == null) return false;
    if (!Number.isFinite(p.projectedProgress)) return false;
    if (p.adminOverrideRole === 'train') return true;
    const metres = Number(p.railDistanceM);
    if (!Number.isFinite(metres) || metres > TRACKER_SNAP_MAX_M) return false;
    const speed = typeof p.speedMps === 'number' ? p.speedMps : 0;
    // Station / crawl GPS is still an accurate ping. Heading only when moving.
    if (speed >= 1.5 && typeof p.heading === 'number') {
        const scheduledHeading = journeyHeadingAtProgress(id, p.projectedProgress, opts);
        if (!headingAgrees(p.heading, scheduledHeading)) return false;
    }
    return true;
}

/**
 * Credibility for one train. Lower is better.
 * 1) heading agrees with the timetable journey
 * 2) closer to the painted rail
 * 3) fresher GPS fix
 * 4) speed looks like a train
 * 5) tighter accuracy, then the newer write
 * Used when two sharers are farther than one train length and must not be averaged.
 */
export function compareRankedPings(a, b) {
    if (!!a.headingOk !== !!b.headingOk) return a.headingOk ? -1 : 1;
    const dm = (a.metres || Infinity) - (b.metres || Infinity);
    if (dm) return dm;
    const df = (b.fixAt || 0) - (a.fixAt || 0);
    if (df) return df;
    if (!!a.trainLike !== !!b.trainLike) return a.trainLike ? -1 : 1;
    const ds = (a.speedScore || 0) - (b.speedScore || 0);
    if (ds) return ds;
    const dAcc = (Number.isFinite(a.accuracy) ? a.accuracy : 1e9) - (Number.isFinite(b.accuracy) ? b.accuracy : 1e9);
    if (dAcc) return dAcc;
    return (b.at || 0) - (a.at || 0);
}

function scoreTrackedPing(p, trainId, opts = {}) {
    const metres = Number.isFinite(Number(p.railDistanceM)) ? Number(p.railDistanceM) : Infinity;
    const ghostH = journeyHeadingAtProgress(trainId, p.projectedProgress, opts);
    const headingOk = headingAgrees(
        typeof p.heading === 'number' ? p.heading : NaN,
        ghostH
    );
    const speed = typeof p.speedMps === 'number' ? p.speedMps : 0;
    const trainLike = speed >= 3 && speed <= 35;
    const speedScore = trainLike ? 0 : Math.abs(speed - 15);
    return {
        ping: p,
        metres,
        headingOk,
        trainLike,
        speedScore,
        speed,
        fixAt: gpsPingSuccessAt(p),
        at: p.at || 0,
        accuracy: Number.isFinite(Number(p.accuracy)) ? Number(p.accuracy) : NaN,
    };
}

/**
 * Rank verified on-path pings for one train.
 * The map averages projected positions only inside STANDARD_TRAIN_LENGTH_M.
 * Farther apart, this rank picks the more credible phone. Raw GPS is never averaged.
 */
export function rankVerifiedPings(pings, trainId, opts = {}) {
    const id = String(trainId || '');
    if (!id) return [];
    const live = consensusProjectedPings(
        activePings(pings).filter((p) => pingTracksTrain(p, id, opts))
    );
    if (!live.length) return [];
    return live
        .map((p) => scoreTrackedPing(p, id, opts))
        .sort(compareRankedPings);
}

function journeyTrainId(j) {
    return String(j?.train || j?.train1?.train || '').trim();
}

function scheduleDataMap() {
    if (typeof window !== 'undefined' && window.currentScheduleData && typeof window.currentScheduleData === 'object') {
        return window.currentScheduleData;
    }
    return {};
}

function destinationForTrain(trainId, _route) {
    return trainTerminusName(trainId) || null;
}

function pickLiveGroup(pings, opts = {}) {
    if (!pings?.length) return null;
    const byTrain = {};
    pings.forEach((p) => {
        const k = String(p.trainId || '');
        if (!k) return;
        (byTrain[k] || (byTrain[k] = [])).push(p);
    });
    let best = null;
    Object.entries(byTrain).forEach(([trainId, list]) => {
        const ranked = rankVerifiedPings(list, trainId, opts);
        if (!ranked.length) return;
        const driver = ranked[0];
        if (!best || compareRankedPings(driver, best.driver) < 0) {
            best = { trainId, driver, ranked, count: ranked.length };
        }
    });
    return best;
}

/** Live verified group per direction — header pin + badge. Not gated on the viewer’s station. */
export function liveTrackersByDirection(routeId = $currentRouteId.get(), opts = {}) {
    const route = ROUTES[routeId];
    if (!route) return { a: null, b: null };
    const verified = activePings(getCachedRidePings(routeId)).filter((p) => pingTracksTrain(p, p.trainId, opts));
    const buckets = { a: [], b: [] };
    verified.forEach((p) => {
        const dest = destinationForTrain(p.trainId, route);
        if (dest && normalizeStationName(dest) === normalizeStationName(route.destA)) buckets.a.push(p);
        else if (dest && normalizeStationName(dest) === normalizeStationName(route.destB)) buckets.b.push(p);
    });
    return {
        a: pickLiveGroup(buckets.a, opts),
        b: pickLiveGroup(buckets.b, opts),
    };
}

/** Train id others should see — only on-path and moving. Waiting / far = commuter. */
export function pingPublicTrainId(p) {
    if (p?.trainId && p?.adminOverrideRole === 'train') return String(p.trainId);
    if (p?.trainId && relaxLiveShareGuards()) return String(p.trainId);
    return pingTracksTrain(p, p?.trainId) ? String(p.trainId) : null;
}

export function trainHasLivePing(trainId, routeId = $currentRouteId.get()) {
    if (!trainId) return false;
    const id = String(trainId);
    return activePings(getCachedRidePings(routeId)).some((p) => pingTracksTrain(p, id));
}

export function liveTrainIdsForRoute(routeId = $currentRouteId.get()) {
    const ids = new Set();
    activePings(getCachedRidePings(routeId)).forEach((p) => {
        const id = pingPublicTrainId(p);
        if (id) ids.add(String(id));
    });
    return ids;
}

function matchingDelayReport(trainId, routeId) {
    const id = String(trainId || '');
    return peekCachedRouteReports(routeId).some((r) => {
        if (!r || String(r.trainId || '') !== id || !isReportStillLive(r)) return false;
        const s = r.trainStatus || r.status;
        return s === 'late' || s === 'early';
    });
}

/**
 * Lag of the ranked driver ping vs the timetable ghost.
 * Soft label from ≥1 ping; rewrite clocks only with ≥2 devices or 1 ping + a matching delay report.
 * Apply only to stations the ghost has not reached yet (decorateJourneyLive).
 */
export function computeRideDelta(pings, trainId, opts = {}) {
    const id = String(trainId || '');
    if (!id) return null;
    const ranked = rankVerifiedPings(pings, id, opts);
    if (!ranked.length) return null;

    const ghost = expectedPosition(id, opts.now, opts);
    if (!ghost) return null;

    const winner = ranked[0].ping;
    const lat = typeof winner.projectedLat === 'number' ? winner.projectedLat : null;
    const lng = typeof winner.projectedLng === 'number' ? winner.projectedLng : null;
    if (lat == null || lng == null) return null;
    const lagMinRaw = lagMinutesFromFix(lat, lng, ghost, winner.speedMps, opts.stationIndex);
    if (!Number.isFinite(lagMinRaw)) return null;

    const devices = new Set(ranked.map((r) => r.ping.deviceId || r.ping.uid || `${r.ping.coarseLat},${r.ping.coarseLng}`));
    const routeId = opts.routeId || $currentRouteId.get();
    const hasDelay = matchingDelayReport(id, routeId);
    const rounded = Math.round(lagMinRaw);

    return {
        trainId: id,
        lagMin: rounded,
        pingCount: ranked.length,
        deviceCount: devices.size,
        soft: true,
        rewrite: devices.size >= 2 || (devices.size >= 1 && hasDelay),
        ghost,
        liveHint: liveHint(rounded),
        driver: winner,
    };
}

function liveHint(lagMin) {
    if (!Number.isFinite(lagMin)) return 'Live';
    if (lagMin === 0) return 'Live · on time';
    const abs = Math.abs(lagMin);
    return `Live · ~${abs} min ${lagMin > 0 ? 'late' : 'early'}`;
}

export function getRideDelta(trainId, routeId = $currentRouteId.get()) {
    return computeRideDelta(getCachedRidePings(routeId), trainId, { routeId });
}

/** Live clock decoration for a board card whose selected station is still ahead. */
export function decorateJourneyLive(trainId, station, rawTime, arrivalTime, routeId = $currentRouteId.get()) {
    const delta = getRideDelta(trainId, routeId);
    if (!delta?.ghost) {
        return { useLive: false, liveHint: '', schedNote: '', liveTime: rawTime, liveArrival: arrivalTime || '', ahead: false };
    }
    const ahead = isStationAheadOfGhost(station, delta.ghost);
    if (!ahead) {
        return { useLive: false, liveHint: '', schedNote: '', liveTime: rawTime, liveArrival: arrivalTime || '', ahead: false };
    }
    const liveTime = delta.rewrite ? addMinutesToTime(rawTime, delta.lagMin) : rawTime;
    const liveArrival = (delta.rewrite && arrivalTime) ? addMinutesToTime(arrivalTime, delta.lagMin) : (arrivalTime || '');
    return {
        useLive: !!delta.rewrite,
        liveHint: delta.liveHint,
        schedNote: delta.rewrite ? `Sched ${String(rawTime || '').slice(0, 5)}` : '',
        liveTime,
        liveArrival,
        ahead: true,
        delta,
    };
}

function notifyPingsUpdated(routeId) {
    renderRideSeenChip(routeId);
    paintLiveDirectionHeaders(routeId);
    try {
        window.dispatchEvent(new CustomEvent('nt-ride-pings-updated', { detail: { routeId } }));
    } catch { /* ignore */ }
}

/**
 * People (no train) vs trains on this corridor.
 */
export function summarizeRidePings(pings, focusStation = '') {
    const live = activePings(pings);
    if (!live.length) return null;
    const people = live.filter((p) => !pingTracksTrain(p, p.trainId));
    const trainCounts = {};
    live.forEach((p) => {
        if (!pingTracksTrain(p, p.trainId)) return;
        const k = String(p.trainId);
        trainCounts[k] = (trainCounts[k] || 0) + 1;
    });
    const stationCounts = {};
    people.forEach((p) => {
        const s = p.station || '';
        if (!s) return;
        stationCounts[s] = (stationCounts[s] || 0) + 1;
    });
    const topStations = Object.entries(stationCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([s]) => s);
    const topTrain = Object.entries(trainCounts).sort((a, b) => b[1] - a[1])[0] || null;
    const focus = normalizeStationName(focusStation || '');
    const atFocus = focus
        ? live.filter((p) => normalizeStationName(p.station) === focus).length
        : 0;
    const freshest = [...live].sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    return {
        count: live.length,
        totalLive: live.length,
        peopleCount: people.length,
        trainCount: Object.keys(trainCounts).length,
        topTrainId: topTrain ? topTrain[0] : null,
        topTrainSharing: topTrain ? topTrain[1] : 0,
        topStations,
        station: freshest?.station || topStations[0] || '',
        at: freshest?.at,
        trainId: topTrain ? topTrain[0] : null,
        age: ageLabel(freshest?.at),
        stationCounts,
        atFocus,
    };
}

/** True while a rider is still sharing this train (paused counts; Stop / expiry does not). */
export function isLiveTrainShareActive(ping) {
    if (!ping) return false;
    if (String(ping.trackingState || '') === TRACKING_STATE.STOPPED) return false;
    return activePings([ping]).length > 0;
}

/**
 * Look up whether Train `trainId` is still being shared on `routeId`.
 * @returns {Promise<{ status: 'live'|'stopped'|'offline'|'missing', ping?: object }>}
 */
export async function findLiveTrainShare(trainId, routeId) {
    const id = String(trainId || '');
    const rid = String(routeId || '');
    if (!id) return { status: 'missing' };
    const pick = (list) => (list || [])
        .filter((p) => String(p.trainId || '') === id && isLiveTrainShareActive(p))
        .sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (rid && online) {
        const pings = await fetchRouteRidePings(rid);
        const hit = pick(pings);
        if (hit) return { status: 'live', ping: hit };
        return { status: 'stopped' };
    }
    const cached = pick(getCachedRidePings(rid));
    if (cached) return { status: 'live', ping: cached };
    if (!online) return { status: 'offline' };
    return { status: 'stopped' };
}

export async function fetchRouteRidePings(routeId) {
    if (!routeId || !navigator.onLine) return [];
    try {
        // Prefer public read (rules .read: true). A stale ?auth= token makes Firebase
        // REST return 401 even for public paths — fall back without auth.
        const token = await ensureAuthToken();
        const urls = [
            `${DYNAMIC_BASE_URL}ride_pings/${encodeURIComponent(routeId)}.json`,
        ];
        if (token) {
            urls.unshift(`${urls[0]}?auth=${encodeURIComponent(token)}`);
        }
        let data = null;
        for (const url of urls) {
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
                data = await res.json();
                break;
            }
            if (res.status !== 401 && res.status !== 403) break;
        }
        if (!data || typeof data !== 'object') {
            if (routeId) routeCache[routeId] = [];
            return [];
        }
        const list = activePings(Object.values(data));
        routeCache[routeId] = list;
        return list;
    } catch {
        return [];
    }
}

/* ---------------------------------------------------------------------------
 * Community trust votes
 * RTDB: ride_votes/{routeId}/{sharerDeviceId}/{voterDeviceId} = { vote: 1|-1, at, voterDeviceId, uid? }
 * One vote per voter per sharer (re-voting overwrites). Votes age out of the
 * tally after RIDE_VOTE_WINDOW_MS so a bad start does not haunt a good share.
 * ------------------------------------------------------------------------- */

/** @type {Record<string, Record<string, Record<string, { vote: number, at: number }>>>} */
const voteCache = {};
/** @type {Record<string, () => void>} */
const voteListeners = {};

/**
 * Up / down counts for one sharer, with the suppression decision.
 * Suppress only with real volume: at least RIDE_VOTE_MIN_DOWN down votes, down
 * outnumbering up two to one, and a net of RIDE_VOTE_SUPPRESS_NET or worse.
 * A single grumpy rider cannot hide a share; three agreeing riders can.
 * The sharer's own vote never counts. Votes before `resetAt` are ignored
 * (the sharer confirmed "still on it" once after a suppression).
 */
export function rideVoteTally(votesForSharer, {
    now = Date.now(),
    windowMs = RIDE_VOTE_WINDOW_MS,
    sharerDeviceId = '',
    resetAt = 0,
} = {}) {
    let up = 0;
    let down = 0;
    for (const [voter, v] of Object.entries(votesForSharer || {})) {
        if (!v || (sharerDeviceId && voter === sharerDeviceId)) continue;
        const at = Number(v.at || 0);
        if (!at || now - at > windowMs) continue;
        if (resetAt && at < Number(resetAt)) continue;
        const vote = Number(v.vote);
        if (vote === 1) up += 1;
        else if (vote === -1) down += 1;
    }
    const net = up - down;
    const suppressed = down >= RIDE_VOTE_MIN_DOWN
        && down >= up * 2
        && (down - up) >= RIDE_VOTE_SUPPRESS_NET;
    return { up, down, net, suppressed };
}

export function getRideVotesForSharer(routeId, sharerDeviceId) {
    return voteCache[String(routeId || '')]?.[String(sharerDeviceId || '')] || {};
}

export function myRideVote(routeId, sharerDeviceId) {
    const mine = getRideVotesForSharer(routeId, sharerDeviceId)[getDeviceId()];
    const vote = Number(mine?.vote);
    return vote === 1 || vote === -1 ? vote : 0;
}

function tallyForPing(p, routeId) {
    if (!p?.deviceId) return { up: 0, down: 0, net: 0, suppressed: false };
    return rideVoteTally(getRideVotesForSharer(routeId || p.routeId, p.deviceId), {
        sharerDeviceId: p.deviceId,
        resetAt: Number(p.voteResetAt || 0),
    });
}

export async function fetchRouteRideVotes(routeId) {
    if (!routeId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return voteCache[routeId] || {};
    try {
        const res = await fetch(`${DYNAMIC_BASE_URL}ride_votes/${encodeURIComponent(routeId)}.json`, { cache: 'no-store' });
        if (!res.ok) return voteCache[routeId] || {};
        const data = await res.json();
        voteCache[routeId] = data && typeof data === 'object' ? data : {};
        return voteCache[routeId];
    } catch {
        return voteCache[routeId] || {};
    }
}

export async function startRideVotesListener(routeId) {
    if (!routeId || voteListeners[routeId]) return;
    await bootFirebase();
    if (!window.firebaseDb || !window.firebaseDbRef || !window.firebaseDbOnValue) return;
    try {
        const ref = window.firebaseDbRef(window.firebaseDb, `ride_votes/${routeId}`);
        const unsub = window.firebaseDbOnValue(ref, (snap) => {
            const data = snap?.val?.() || null;
            voteCache[routeId] = data && typeof data === 'object' ? data : {};
            if ($currentRouteId.get() === routeId) notifyPingsUpdated(routeId);
            checkOwnShareTrust().catch(() => {});
        }, () => stopRideVotesListener(routeId));
        voteListeners[routeId] = typeof unsub === 'function' ? unsub : () => {};
    } catch (e) {
        console.warn('Ride votes listener failed', e);
    }
}

export function stopRideVotesListener(routeId) {
    if (routeId && voteListeners[routeId]) {
        try { voteListeners[routeId](); } catch { /* ignore */ }
        delete voteListeners[routeId];
        return;
    }
    Object.keys(voteListeners).forEach((id) => {
        try { voteListeners[id](); } catch { /* ignore */ }
        delete voteListeners[id];
    });
}

/**
 * Up (1) or down (-1) vote on another rider's share. Voting the same way again
 * clears the vote. You cannot vote on your own share.
 */
export async function castRideVote({ routeId, sharerDeviceId, vote } = {}) {
    const rid = String(routeId || '');
    const sharer = String(sharerDeviceId || '');
    const me = getDeviceId();
    const value = Number(vote);
    if (!rid || !sharer || !me || me === 'unknown') return { ok: false, message: 'Couldn’t record your vote.' };
    if (sharer === me) return { ok: false, message: 'You can’t vote on your own share.' };
    if (value !== 1 && value !== -1) return { ok: false, message: 'Couldn’t record your vote.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, message: 'You appear offline.' };
    const existing = myRideVote(rid, sharer);
    const clearing = existing === value;
    const now = Date.now();
    const acct = $account.get();
    const payload = clearing ? null : {
        vote: value,
        at: now,
        voterDeviceId: me,
        uid: acct.status === 'signed-in' ? (acct.uid || null) : null,
    };
    try {
        const token = await ensureAuthToken();
        if (!token) throw new Error('Sign-in required to vote (anonymous is fine).');
        const res = await fetch(
            `${DYNAMIC_BASE_URL}ride_votes/${encodeURIComponent(rid)}/${encodeURIComponent(sharer)}/${encodeURIComponent(me)}.json?auth=${encodeURIComponent(token)}`,
            {
                method: clearing ? 'DELETE' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: clearing ? undefined : JSON.stringify(payload),
            }
        );
        if (!res.ok) throw new Error(permissionMessage(res.status));
        const byRoute = voteCache[rid] = voteCache[rid] || {};
        const bySharer = byRoute[sharer] = byRoute[sharer] || {};
        if (clearing) delete bySharer[me];
        else bySharer[me] = { vote: value, at: now };
        triggerHaptic();
        notifyPingsUpdated(rid);
        return { ok: true, vote: clearing ? 0 : value };
    } catch (e) {
        return { ok: false, message: e?.message || 'Couldn’t record your vote.' };
    }
}

let trustCheckInFlight = false;

/**
 * Sharer side of community trust. When riders have voted this share down
 * past the threshold: pause (receivers already hide it), ask once, and if the
 * sharer insists, reset the tally from now. A second suppression ends the share.
 */
async function checkOwnShareTrust() {
    if (trustCheckInFlight) return;
    const active = getActiveShare();
    if (!active?.trainId || active.adminOverrideRole === 'train') return;
    const tally = rideVoteTally(getRideVotesForSharer(active.routeId, getDeviceId()), {
        sharerDeviceId: getDeviceId(),
        resetAt: Number(active.voteResetAt || 0),
    });
    if (!tally.suppressed) return;
    trustCheckInFlight = true;
    try {
        if ((Number(active.communityStrikes) || 0) >= 1) {
            await stopRideShare({ reason: 'community', waitForOnboard: false });
            return;
        }
        await pauseActiveTracker(active, 'community', onboardLatestFix);
        const pick = await confirmShareContinue({
            title: 'Still on this train?',
            body: `${tally.down} riders say this train is not where your phone shows it. If you are on Train ${active.trainId}, keep sharing and we will check again. Otherwise stop sharing.`,
            keepLabel: 'I’m still on it',
            stopLabel: 'Stop sharing',
        });
        if (pick === 'busy') return;
        if (pick !== 'keep') {
            await stopRideShare({ reason: pick === 'timeout' ? 'no_answer' : 'community', waitForOnboard: false });
            return;
        }
        persistActiveSharePatch({ voteResetAt: Date.now(), communityStrikes: 1 });
        await resumeRideShare({ quiet: true });
    } finally {
        trustCheckInFlight = false;
    }
}

export async function startRidePingsListener(routeId, { force = false } = {}) {
    if (!routeId) return;
    stopRidePingsListener(routeId);
    startRideVotesListener(routeId).catch(() => {});
    await fetchFeatures();
    if (!force && !isRideCheckInEnabled(routeId) && !isAdminAuthed()) return;

    await bootFirebase();
    if (!window.firebaseDb || !window.firebaseDbRef || !window.firebaseDbOnValue) return;
    if (window.firebaseAuth && !window.firebaseAuth.currentUser && window.firebaseSignInAnonymously) {
        try { await window.firebaseSignInAnonymously(window.firebaseAuth); } catch { /* optional */ }
    }

    try {
        const ref = window.firebaseDbRef(window.firebaseDb, `ride_pings/${routeId}`);
        const unsub = window.firebaseDbOnValue(ref, (snap) => {
            const data = snap?.val?.() || null;
            maybeDeleteStaleOwnPing(routeId, data);
            routeCache[routeId] = data ? activePings(Object.values(data)) : [];
            if ($currentRouteId.get() === routeId) {
                notifyPingsUpdated(routeId);
            }
        }, () => {
            // Keep this listener. Firebase reconnects the socket.
            // Unsubscribing left the map on the last picture.
        });
        routeListeners[routeId] = typeof unsub === 'function' ? unsub : () => {};
    } catch (e) {
        console.warn('Ride pings listener failed', e);
    }
}

export function stopRidePingsListener(routeId) {
    if (routeId && routeListeners[routeId]) {
        try { routeListeners[routeId](); } catch { /* ignore */ }
        delete routeListeners[routeId];
        stopRideVotesListener(routeId);
        return;
    }
    Object.keys(routeListeners).forEach((id) => {
        try { routeListeners[id](); } catch { /* ignore */ }
        delete routeListeners[id];
    });
    stopRideVotesListener();
}

function pingMatchesAccount(p, uid, emailLc) {
    if (!p) return false;
    if (uid && p.uid && p.uid === uid) return true;
    if (emailLc && p.email && String(p.email).toLowerCase() === emailLc) return true;
    return false;
}

async function findConflictingShare({ deviceId, uid, email, routeId = '' }) {
    if (!uid && !email) return null;
    const emailLc = email ? String(email).toLowerCase() : '';
    const now = Date.now();
    const matches = (p) => {
        if (!p || p.deviceId === deviceId) return false;
        if ((p.expiresAt || 0) <= now) return false;
        return pingMatchesAccount(p, uid, emailLc);
    };
    for (const list of Object.values(routeCache)) {
        const hit = activePings(list).find(matches);
        if (hit) return hit;
    }
    // Never GET root ride_pings.json. Check the current corridor and any prior
    // share route from local storage only (shallow list of candidate routes).
    const candidates = new Set();
    if (routeId) candidates.add(String(routeId));
    try {
        const prev = peekStoredShare();
        if (prev?.routeId) candidates.add(String(prev.routeId));
    } catch { /* ignore */ }
    for (const rid of candidates) {
        if (!rid || routeCache[rid]) continue;
        try {
            const list = await fetchRouteRidePings(rid);
            const found = activePings(list).find(matches);
            if (found) return found;
        } catch { /* ignore */ }
    }
    return null;
}

const staleOwnDeletes = new Set();

/** Remove this phone's row. No read. A refused delete is not retried in a loop. */
async function deleteOwnRidePing(routeId, deviceId, { keepalive = false, token = '' } = {}) {
    const authToken = token || await ensureAuthToken();
    if (!authToken || !routeId || !deviceId) return false;
    try {
        const res = await fetch(
            `${DYNAMIC_BASE_URL}ride_pings/${encodeURIComponent(routeId)}/${encodeURIComponent(deviceId)}.json?auth=${encodeURIComponent(authToken)}`,
            {
                method: 'DELETE',
                keepalive: !!keepalive,
                signal: keepalive ? undefined : AbortSignal.timeout(SHARE_UPLOAD_TIMEOUT_MS),
            }
        );
        return res.ok;
    } catch {
        return false;
    }
}

/**
 * The map snapshot already includes this phone's old row. Delete it once so
 * the next map open does not download it again. Another person's row stays.
 */
function maybeDeleteStaleOwnPing(routeId, data) {
    if (!routeId || !data || typeof data !== 'object' || getActiveShare()) return;
    const id = getDeviceId();
    const row = data[id];
    if (!row || typeof row !== 'object') return;
    const now = Date.now();
    const dead = String(row.trackingState || '') === TRACKING_STATE.STOPPED
        || (Number(row.expiresAt) || 0) <= now;
    if (!dead) return;
    const key = `${routeId}/${id}`;
    if (staleOwnDeletes.has(key)) return;
    staleOwnDeletes.add(key);
    deleteOwnRidePing(routeId, id).catch(() => {});
}

async function expireRemoteShare(ping) {
    if (!ping?.routeId || !ping?.deviceId) return { ok: false, message: 'Couldn’t find the other share.' };
    const now = Date.now();
    const payload = {
        routeId: ping.routeId,
        deviceId: ping.deviceId,
        station: ping.station || 'here',
        at: now,
        expiresAt: now,
        appVersion: APP_VERSION,
        source: 'stop_remote',
    };
    if (ping.trainId) payload.trainId = ping.trainId;
    if (ping.waitingFor) payload.waitingFor = ping.waitingFor;
    if (ping.destination) payload.destination = ping.destination;
    if (ping.uid) payload.uid = ping.uid;
    if (typeof ping.coarseLat === 'number') payload.coarseLat = ping.coarseLat;
    if (typeof ping.coarseLng === 'number') payload.coarseLng = ping.coarseLng;
    if (typeof ping.heading === 'number') payload.heading = ping.heading;
    if (typeof ping.speedMps === 'number') payload.speedMps = ping.speedMps;
    try {
        const token = await ensureAuthToken();
        if (!token) throw new Error('Sign-in required to stop the other share.');
        const removed = await deleteOwnRidePing(ping.routeId, ping.deviceId, { token });
        if (removed) {
            appendRideShareLog({
                action: 'stop',
                routeId: ping.routeId,
                trainId: ping.trainId || null,
                deviceId: ping.deviceId,
                uid: ping.uid,
                email: ping.email,
                source: 'stop_remote',
                at: now,
            });
            return { ok: true };
        }
        const res = await fetch(
            `${DYNAMIC_BASE_URL}ride_pings/${encodeURIComponent(ping.routeId)}/${encodeURIComponent(ping.deviceId)}.json?auth=${encodeURIComponent(token)}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            }
        );
        if (!res.ok) throw new Error(permissionMessage(res.status));
        appendRideShareLog({
            action: 'stop',
            routeId: ping.routeId,
            trainId: ping.trainId || null,
            deviceId: ping.deviceId,
            uid: ping.uid,
            email: ping.email,
            source: 'stop_remote',
            at: now,
        });
        return { ok: true };
    } catch (e) {
        return { ok: false, message: e?.message || 'Couldn’t stop the other share' };
    }
}

async function putRideShareLog(region, entryId, payload, token) {
    const res = await fetch(
        `${DYNAMIC_BASE_URL}ride_share_log/${encodeURIComponent(region)}/${encodeURIComponent(entryId)}.json?auth=${encodeURIComponent(token)}`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }
    );
    return res.ok;
}

async function patchRideShareLog(region, entryId, patch, token, keepalive = false) {
    const res = await fetch(
        `${DYNAMIC_BASE_URL}ride_share_log/${encodeURIComponent(region)}/${encodeURIComponent(entryId)}.json?auth=${encodeURIComponent(token)}`,
        {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
            keepalive: !!keepalive,
        }
    );
    return res.ok;
}

/** Operator log only. One row when the hop changes, and at most every 3 minutes. */
const SHARE_PASS_GAP_MS = 3 * 60 * 1000;
const SHARE_PASS_CAP = 36;
let sharePasses = [];
let sharePassDirty = false;
let sharePassFlushAt = 0;
let sharePassFlushTimer = 0;
let sharePassWaitTries = 0;

function sharePassHop(row) {
    return `${row?.trainId || ''}|${row?.hopFrom || ''}|${row?.hopTo || ''}|${row?.phase || ''}`;
}

function sharePassesBlob() {
    let rows = sharePasses.slice(-SHARE_PASS_CAP);
    let text = JSON.stringify(rows);
    while (text.length > 7500 && rows.length > 1) {
        rows = rows.slice(1);
        text = JSON.stringify(rows);
    }
    sharePasses = rows;
    return text.length <= 7500 ? text : '';
}

function clearSharePasses() {
    sharePasses = [];
    sharePassDirty = false;
    sharePassWaitTries = 0;
    if (sharePassFlushTimer) {
        clearTimeout(sharePassFlushTimer);
        sharePassFlushTimer = 0;
    }
}

function noteSharePass(payload, { force = false } = {}) {
    const trainId = String(payload?.trainId || '');
    const progress = Number(payload?.projectedProgress);
    if (!trainId || !Number.isFinite(progress)) return;
    const routeId = String(payload?.routeId || '');
    const { stops } = findStopsForTrain(trainId, { routeId });
    if (!stops?.length) return;
    const sample = buildDeviationSample({
        trainId,
        routeId,
        region: String(ROUTES[routeId]?.region || ''),
        stops,
        progress,
        at: Number(payload?.at) || Date.now(),
        speedMps: payload?.speedMps,
        accuracy: payload?.accuracy,
        trainStatus: payload?.trainStatus || 'moving',
    });
    if (!sample) return;
    const row = {
        at: sample.at,
        trainId: sample.trainId,
        dayType: sample.dayType,
        hopFrom: sample.hopFrom,
        hopTo: sample.hopTo,
        phase: sample.phase,
        scheduledSec: sample.scheduledSec,
        deviationSec: sample.deviationSec,
        progress: sample.progress,
        speedMps: sample.speedMps,
    };
    const prev = sharePasses[sharePasses.length - 1];
    const changed = !prev || sharePassHop(prev) !== sharePassHop(row);
    const stale = !prev || (row.at - prev.at) >= SHARE_PASS_GAP_MS;
    if (!changed && !stale && !force) return;
    if (prev && !changed && !stale && force) {
        sharePasses[sharePasses.length - 1] = row;
    } else {
        sharePasses.push(row);
        if (sharePasses.length > SHARE_PASS_CAP) sharePasses = sharePasses.slice(-SHARE_PASS_CAP);
    }
    sharePassDirty = true;
    scheduleSharePassFlush();
}

function scheduleSharePassFlush(delay) {
    if (sharePassFlushTimer) return;
    const wait = delay != null
        ? delay
        : Math.max(5000, SHARE_PASS_GAP_MS - (Date.now() - sharePassFlushAt));
    sharePassFlushTimer = setTimeout(() => {
        sharePassFlushTimer = 0;
        void flushSharePasses(false);
    }, wait);
}

async function flushSharePasses(keepalive) {
    if (!sharePassDirty || !sharePasses.length) return;
    const session = readShareSession();
    if (!session?.id || !session.region) {
        sharePassWaitTries += 1;
        if (sharePassWaitTries <= 8) scheduleSharePassFlush(15000);
        return;
    }
    const blob = sharePassesBlob();
    if (!blob) return;
    try {
        const token = await ensureAuthToken();
        if (!token) return;
        const ok = await patchRideShareLog(session.region, session.id, { passes: blob }, token, keepalive);
        if (ok) {
            sharePassDirty = false;
            sharePassFlushAt = Date.now();
            sharePassWaitTries = 0;
        }
    } catch { /* the next station change tries again */ }
}

if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void flushSharePasses(true);
    });
}

function readShareSession() {
    try {
        return JSON.parse(safeStorage.getItem(SHARE_SESSION_KEY) || 'null');
    } catch {
        return null;
    }
}

function writeShareSession(row) {
    try {
        if (!row) safeStorage.removeItem(SHARE_SESSION_KEY);
        else safeStorage.setItem(SHARE_SESSION_KEY, JSON.stringify(row));
    } catch { /* ignore */ }
}

async function appendRideShareLog({ action, routeId, trainId, deviceId, uid, email, source, at }) {
    if (action === 'onboard_ping') return;
    const fbUid = (typeof window !== 'undefined' && window.firebaseAuth?.currentUser?.uid) || uid || null;
    if (!fbUid || !routeId || !deviceId) return;
    const region = String(ROUTES[routeId]?.region || 'GP');
    const now = at || Date.now();
    const payload = {
        region,
        routeId,
        deviceId,
        uid: fbUid,
        source: source || '',
        at: now,
        appVersion: APP_VERSION,
    };
    if (trainId) payload.trainId = String(trainId);
    if (email) payload.email = String(email);
    try {
        const token = await ensureAuthToken();
        if (!token) return;
        const existing = readShareSession();
        const ownSession = !!(existing && existing.uid === fbUid && existing.id && existing.region);

        if (action === 'stop') {
            const passes = deviceId === getDeviceId() && sharePassDirty ? sharePassesBlob() : '';
            if (ownSession) {
                const patch = {
                    action: 'session',
                    status: 'stopped',
                    stoppedAt: now,
                    at: now,
                    source: source || 'stop',
                    stopSource: source || 'stop',
                };
                if (passes) patch.passes = passes;
                const ok = await patchRideShareLog(existing.region, existing.id, patch, token);
                if (ok) {
                    if (deviceId === getDeviceId()) clearSharePasses();
                    writeShareSession(null);
                    return;
                }
            }
            const entryId = `ls_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
            const stopPayload = { ...payload, action: 'stop' };
            if (passes) stopPayload.passes = passes;
            const wrote = await putRideShareLog(region, entryId, stopPayload, token);
            if (wrote && deviceId === getDeviceId()) clearSharePasses();
            writeShareSession(null);
            return;
        }

        if (action !== 'start') return;

        if (ownSession) {
            const patch = {
                action: 'session',
                status: 'live',
                at: now,
                source: source || existing.source || '',
                routeId,
            };
            if (trainId) patch.trainId = String(trainId);
            const ok = await patchRideShareLog(existing.region, existing.id, patch, token);
            if (ok) {
                writeShareSession({
                    ...existing,
                    routeId,
                    trainId: trainId || existing.trainId || '',
                });
                return;
            }
        }
        const entryId = `ls_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const sessionPayload = { ...payload, action: 'session', status: 'live', startedAt: now };
        let ok = await putRideShareLog(region, entryId, sessionPayload, token);
        if (!ok) {
            ok = await putRideShareLog(region, entryId, { ...payload, action: 'start' }, token);
        }
        if (ok) {
            writeShareSession({
                id: entryId,
                region,
                uid: fbUid,
                deviceId,
                routeId,
                trainId: trainId || '',
                startedAt: now,
            });
        }
    } catch { /* optional history */ }
}

/**
 * Share a ride from the current station / optional train (no continuous GPS).
 */
export async function submitRideCheckIn({
    routeId = $currentRouteId.get(),
    station,
    trainId = null,
    destination = null,
    coarseLat = null,
    coarseLng = null,
    heading = null,
    speedMps = null,
    accuracy = null,
    motionClass = '',
    source = 'board_checkin',
    waitingFor = null,
    quiet = false,
    trackingState = null,
    pauseReason = '',
    adminOverrideRole = '',
    overrideProjected = null,
    projectedFix = null,
    gpsFixAt = null,
    trainStatus = '',
    liveFix = true,
    uploadSignal = null,
} = {}) {
    await fetchFeatures();
    const trustedAdminOverride = isAdminAuthed() && (adminOverrideRole === 'train' || adminOverrideRole === 'person')
        ? adminOverrideRole
        : '';
    if (!isRideCheckInEnabled(routeId) && !trustedAdminOverride) {
        return { ok: false, message: 'Ride sharing isn’t on for this corridor yet.' };
    }
    const onboardSource = String(source || '').startsWith('onboard_') || source === 'stop';
    if (trainId && !onboardSource && trustedAdminOverride !== 'train' && !relaxLiveShareGuards()) {
        const eligible = shareEligibilityForTrain(trainId, routeId);
        if (!eligible.ok) return { ok: false, reason: eligible.reason, message: eligible.message };
    }
    let st = (station || document.getElementById('station-select')?.value || '').trim();
    if (!st && typeof coarseLat === 'number' && typeof coarseLng === 'number') {
        st = nearestStationOnRoute(coarseLat, coarseLng, routeId)?.stationName || '';
    }
    if (!routeId) return { ok: false, message: 'Pick a corridor first.' };
    if (!st && trustedAdminOverride) st = 'here';
    if (trainId) {
        destination = trainTerminusName(trainId, destination) || destination || null;
    }
    if (
        source !== 'onboard_ping'
        && source !== 'stop'
        && source !== 'onboard_off_path'
        && trustedAdminOverride !== 'train'
        && routeHasNoScheduledTrains()
    ) {
        return { ok: false, message: 'There are no trains to share today.' };
    }
    if (!st && relaxLiveShareGuards()) st = 'here';
    if (!st) return { ok: false, message: 'Pick a station or allow location.' };
    const heartbeatShare = String(source || '').startsWith('onboard_')
        || source === 'stop'
        || source === 'admin_override_train';
    if (!navigator.onLine && !heartbeatShare) return { ok: false, message: 'You appear offline.' };
    if (!heartbeatShare && !trustedAdminOverride && $account.get()?.status !== 'signed-in') {
        const signed = await offerNextTrainAccount({
            title: 'Only signed-in users can share',
            body: 'Would you like to quickly create a Next Train account so you can share this train and open more features?',
            wait: true,
        });
        if (!signed && $account.get()?.status !== 'signed-in') {
            return { ok: false, cancelled: true };
        }
    }

    const deviceId = getDeviceId();
    const now = Date.now();
    const acct = $account.get();
    const uid = acct.status === 'signed-in' ? acct.uid : null;
    const email = acct.status === 'signed-in' ? (acct.email || null) : null;
    if (source !== 'onboard_ping' && source !== 'stop' && source !== 'onboard_off_path') {
        const clash = await findConflictingShare({ deviceId, uid, email, routeId });
        if (clash) {
            const trainBit = clash.trainId ? ` Train ${clash.trainId}` : '';
            const { promptOnTrainSheet } = await import('./map-tab.js');
            const choice = await promptOnTrainSheet({
                title: 'Already sharing elsewhere',
                body: `You’re already sharing${trainBit} on another device. Stop that share and continue here?`,
                primary: 'Stop the other share',
                secondary: 'Keep the other share',
            });
            if (choice !== 'primary') {
                return { ok: false, cancelled: true, message: 'Still sharing on the other device.' };
            }
            const stopped = await expireRemoteShare(clash);
            if (!stopped.ok) return { ok: false, message: stopped.message };
        }
    }
    const previous = peekStoredShare();
    if (!String(source || '').startsWith('onboard_') && source !== 'stop') {
        clearSessionPoints();
    }
    let projection = projectedFix?.ok ? projectedFix : null;
    let resolvedState = trackingState;
    let resolvedPauseReason = pauseReason;
    if (trainId && trustedAdminOverride === 'train' && !overrideProjected && Number.isFinite(coarseLat) && Number.isFinite(coarseLng)) {
        const path = await railPathForTrain(trainId, { routeId, region: ROUTES[routeId]?.region || 'GP' });
        overrideProjected = scoreFixToRailPath(coarseLat, coarseLng, path);
    }
    if (trainId && projection?.ok && !resolvedState) {
        resolvedState = TRACKING_STATE.ACTIVE;
        resolvedPauseReason = '';
    } else if (trainId && !resolvedState) {
        const previousProgress = previous?.routeId === routeId && String(previous?.trainId || '') === String(trainId)
            ? previous.projectedProgress
            : null;
        projection = await projectTrainTrackerFix({
            lat: coarseLat,
            lng: coarseLng,
            trainId,
            routeId,
            previousProgress,
            speedMps,
        });
        resolvedState = projection.ok ? TRACKING_STATE.ACTIVE : TRACKING_STATE.PAUSED;
        resolvedPauseReason = projection.ok ? '' : projection.reason;
    }
    if (trainId && trustedAdminOverride === 'train' && overrideProjected) {
        // pathFraction is 0–1 along the painted line. The card reads progress as
        // a stop index, so 0.4 was "between Pretoria and Mears" even at Koedoespoort.
        const snapLat = Number(overrideProjected.lat);
        const snapLng = Number(overrideProjected.lon);
        const chainStops = findStopsForTrain(trainId, { routeId }).stops || [];
        const stationIndex = $globalStationIndex.get() || {};
        const chain = progressAlongStopsDetailed(snapLat, snapLng, chainStops, stationIndex);
        const along = Number.isFinite(chain?.progress) ? chain.progress : null;
        const position = along != null
            ? journeyPositionDetail(chainStops, along, {
                stationIndex,
                stationary: Number.isFinite(Number(speedMps)) && Number(speedMps) < 1.5,
            })
            : null;
        const journeyH = along != null ? journeyHeadingAtProgress(trainId, along, { stationIndex }) : null;
        projection = {
            ok: true,
            projectedLat: roundCoord(snapLat),
            projectedLng: roundCoord(snapLng),
            routeProgressM: Number.isFinite(overrideProjected.routeM) ? overrideProjected.routeM : 0,
            distanceM: Number.isFinite(overrideProjected.distanceM)
                ? overrideProjected.distanceM
                : (Number.isFinite(chain?.distanceM) ? chain.distanceM : 0),
            lastSeenLabel: position?.label || st,
            bearing: Number.isFinite(journeyH)
                ? journeyH
                : alignBearingToJourney(overrideProjected.trackBearing, heading),
        };
        if (along != null) projection.projectedProgress = along;
        resolvedState = TRACKING_STATE.ACTIVE;
        resolvedPauseReason = '';
    }
    if (!resolvedState) resolvedState = TRACKING_STATE.ACTIVE;
    const fusion = peekMotionFusion();
    if (!(typeof heading === 'number' && Number.isFinite(heading)) && Number.isFinite(fusion.heading)) {
        heading = fusion.heading;
    }
    if (!(typeof speedMps === 'number' && Number.isFinite(speedMps) && speedMps >= 1.5)
        && fusion.motionClass === 'ride'
        && Number.isFinite(fusion.speedMps)
        && fusion.speedMps >= 1.5) {
        speedMps = fusion.speedMps;
    }
    const resolvedMotion = readPingMotionClass(fusion)
        || readPingMotionClass({ motionClass })
        || readPingMotionClass(previous);
    if (resolvedMotion === 'still') speedMps = 0;
    const payload = {
        routeId,
        deviceId,
        station: st,
        trainId: trainId || null,
        waitingFor: waitingFor || null,
        destination: destination || null,
        at: now,
        startedAt: Number(previous?.startedAt) || now,
        expiresAt: now + RIDE_SHARE_IDLE_MS,
        uid,
        coarseLat: typeof coarseLat === 'number' ? Math.round(coarseLat * 1000) / 1000 : null,
        coarseLng: typeof coarseLng === 'number' ? Math.round(coarseLng * 1000) / 1000 : null,
        heading: typeof heading === 'number' ? Math.round(heading) : (typeof previous?.heading === 'number' ? previous.heading : null),
        speedMps: typeof speedMps === 'number' ? Math.round(speedMps * 10) / 10 : (typeof previous?.speedMps === 'number' ? previous.speedMps : null),
        accuracy: typeof accuracy === 'number' ? Math.round(accuracy) : (typeof previous?.accuracy === 'number' ? previous.accuracy : null),
        appVersion: APP_VERSION,
        source: source || 'board_checkin',
        trackingState: resolvedState,
    };
    if (resolvedMotion) payload.motionClass = resolvedMotion;
    if (trustedAdminOverride) payload.adminOverrideRole = trustedAdminOverride;
    if (resolvedPauseReason) payload.pauseReason = resolvedPauseReason;
    const resolvedTrainStatus = Object.values(TRAIN_STATUS).includes(trainStatus)
        ? trainStatus
        : (Object.values(TRAIN_STATUS).includes(previous?.trainStatus) && onboardSource ? previous.trainStatus : '');
    if (trainId && resolvedTrainStatus && resolvedTrainStatus !== TRAIN_STATUS.MOVING) payload.trainStatus = resolvedTrainStatus;
    if (Number.isFinite(Number(previous?.voteResetAt)) && Number(previous?.voteResetAt) > 0) payload.voteResetAt = Number(previous.voteResetAt);
    if (projection?.ok) {
        payload.projectedLat = projection.projectedLat;
        payload.projectedLng = projection.projectedLng;
        payload.projectedProgress = projection.projectedProgress;
        payload.routeProgressM = Math.round(projection.routeProgressM);
        payload.railDistanceM = Math.round(projection.distanceM);
        payload.acceptedAt = now;
        payload.fixAt = Number(gpsFixAt || previous?.fixAt || now) || now;
        payload.lastSeenLabel = projection.lastSeenLabel || st;
        if (Number.isFinite(projection.bearing)) payload.bearing = Math.round(projection.bearing);
    } else if (resolvedState === TRACKING_STATE.PAUSED && previous) {
        for (const key of ['projectedLat', 'projectedLng', 'projectedProgress', 'routeProgressM', 'railDistanceM', 'acceptedAt', 'fixAt', 'lastSeenLabel', 'bearing', 'speedMps', 'accuracy', 'heading', 'motionClass']) {
            if (payload[key] == null && previous[key] != null) payload[key] = previous[key];
        }
    }

    try {
        const { allowRtdbWrite, recordRtdbWrite } = await import('./rtdb-rate.js');
        const gate = allowRtdbWrite('ridePing');
        if (!gate.ok) return { ok: false, rateLimited: true, message: 'Please wait a moment before updating your share.' };
        const token = await ensureAuthToken();
        if (!token) throw new Error('Sign-in required to share (anonymous is fine).');
        const authParam = `?auth=${encodeURIComponent(token)}`;
        const res = await fetch(
            `${DYNAMIC_BASE_URL}ride_pings/${encodeURIComponent(routeId)}/${encodeURIComponent(deviceId)}.json${authParam}`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: uploadSignal || AbortSignal.timeout(SHARE_UPLOAD_TIMEOUT_MS),
            }
        );
        if (!res.ok) throw new Error(permissionMessage(res.status));
        recordRtdbWrite('ridePing');
        if (heartbeatShare) {
            const sentAt = Date.now();
            lastShareUploadOkAt = sentAt;
            lastShareUploadAttemptAt = sentAt;
            onboardLastBroadcastAt = sentAt;
            shareUploadFailStreak = 0;
        }
        if (source !== 'stop') {
            armRidePingOnDisconnect(routeId, deviceId).catch(() => {});
        } else {
            cancelRidePingOnDisconnect().catch(() => {});
        }
        safeStorage.setItem(ACTIVE_KEY, JSON.stringify({
            routeId, station: st, trainId: trainId || null, destination: destination || null,
            at: now, lastPingAt: now, lastRealPingAt: liveFix ? now : (Number(previous?.lastRealPingAt) || now), startedAt: previous?.startedAt || now, expiresAt: payload.expiresAt,
            trackingState: payload.trackingState, pauseReason: payload.pauseReason || '',
            projectedLat: payload.projectedLat, projectedLng: payload.projectedLng,
            projectedProgress: payload.projectedProgress, routeProgressM: payload.routeProgressM,
            railDistanceM: payload.railDistanceM,
            acceptedAt: payload.acceptedAt, lastSeenLabel: payload.lastSeenLabel, bearing: payload.bearing,
            accuracy: payload.accuracy,
            speedMps: payload.speedMps,
            heading: payload.heading,
            motionClass: payload.motionClass || '',
            fixAt: payload.fixAt || previous?.fixAt || now,
            directionObservation: previous?.directionObservation || null,
            directionWarning: !!previous?.directionWarning,
            adminOverrideRole: payload.adminOverrideRole || '',
            source: payload.source,
            offTrackSince: projection?.ok ? 0 : (previous?.offTrackSince || 0),
            offTrackStayUntil: projection?.ok ? 0 : (Number(previous?.offTrackStayUntil) || 0),
            offTrackPromptAt: Number(previous?.offTrackPromptAt) || 0,
            terminusStay: Boolean(previous?.terminusStay),
            terminusArrived: Boolean(previous?.terminusArrived),
            leftTrainPrompted: Boolean(previous?.leftTrainPrompted),
            hubSwitchStay: Boolean(previous?.hubSwitchStay),
            directionStay: Boolean(previous?.directionStay),
            minProgressSeen: nextMinProgressSeen(previous, trainId, coarseLat, coarseLng),
            trainStatus: resolvedTrainStatus || '',
            voteResetAt: Number(previous?.voteResetAt) || 0,
            communityStrikes: Number(previous?.communityStrikes) || 0,
            reverseSince: projection?.ok ? 0 : (Number(previous?.reverseSince) || 0),
            dwellSince: Number(previous?.dwellSince) || 0,
            dwellStationIndex: Number.isFinite(previous?.dwellStationIndex) ? previous.dwellStationIndex : null,
            dwellPromptedAt: Number(previous?.dwellPromptedAt) || 0,
        }));
        startShareIdleWatch();
        const existing = getCachedRidePings(routeId).filter((p) => p.deviceId !== deviceId);
        routeCache[routeId] = activePings([payload, ...existing]);
        if (source !== 'onboard_ping' && source !== 'stop' && source !== 'onboard_off_path') {
            appendRideShareLog({
                action: 'start',
                routeId,
                trainId: trainId || null,
                deviceId,
                uid,
                email,
                source: source || 'board_checkin',
                at: now,
            });
        }
        const toastMsg = trainId
            ? `Others can see ${trainId}${destination ? ` → ${stationShort(destination)}` : ''}`
            : waitingFor
                ? `You’re visible as a commuter - not on train ${waitingFor} yet`
                : `You’re visible at ${stationShort(st)}`;
        const others = activePings(getCachedRidePings(routeId))
            .filter((p) => String(p.trainId || '') === String(trainId || '') && p.deviceId !== deviceId);
        const marks = awardShareMarks({
            joinedLive: !!(trainId && others.length > 0),
            confirmedCloser: source === 'closer_confirm',
            trainId: trainId || '',
            detail: {
                trainId: trainId || '',
                routeId: routeId || '',
                origin: st || '',
                destination: destination || '',
                startedAt: previous?.startedAt || now,
            },
        });
        if (marks?.added) addSessionPoints(marks.added);
        if (payload.trainId && Number.isFinite(Number(payload.projectedProgress)) && payload.trackingState !== 'stopped') {
            noteSharePass(payload);
        }
        if (!quiet) showToast(toastMsg, 'success');
        notifyPingsUpdated(routeId);
        return { ok: true, ping: payload };
    } catch (e) {
        return { ok: false, message: e?.message || 'Couldn’t share your location' };
    }
}

export async function stopRideShare({ quiet = false, reason = '', waitForOnboard = true, keepalive = false } = {}) {
    const active = peekStoredShare();
    const routeId = active?.routeId || $currentRouteId.get();
    const deviceId = getDeviceId();
    if (!routeId || !deviceId) return { ok: false };
    stopOnboardPingLoop();
    await cancelRidePingOnDisconnect().catch(() => {});
    if (waitForOnboard) await onboardProjectionChain.catch(() => {});
    const station = active?.station || document.getElementById('station-select')?.value || 'Unknown';
    const now = Date.now();
    const endedAt = shareRecordedEnd(active, now);
    const shareDetail = {
        trainId: active?.trainId || '',
        routeId: active?.routeId || routeId || '',
        origin: active?.station || station || '',
        destination: active?.destination || '',
        startedAt: Number(active?.startedAt) || undefined,
        endedAt,
        lastRealPingAt: Number(active?.lastRealPingAt) || undefined,
    };
    const shareKeys = new Set([
        `share:${contributionDayKey(new Date(Number(active?.startedAt) || endedAt))}`,
        `share:${contributionDayKey(new Date(endedAt))}`,
    ]);
    shareKeys.forEach((key) => rememberContributionDetail(key, shareDetail));
    const payload = {
        routeId,
        deviceId,
        station,
        trainId: active?.trainId || null,
        at: now,
        expiresAt: now,
        appVersion: APP_VERSION,
        source: 'stop',
        trackingState: TRACKING_STATE.STOPPED,
    };
    for (const key of ['projectedLat', 'projectedLng', 'projectedProgress', 'routeProgressM', 'railDistanceM', 'acceptedAt', 'lastSeenLabel', 'bearing']) {
        if (active?.[key] != null) payload[key] = active[key];
    }
    if (reason === 'cancelled') payload.trainStatus = TRAIN_STATUS.CANCELLED;
    try {
        const token = await ensureAuthToken();
        if (!token) throw new Error('Couldn’t stop sharing');
        const removed = await deleteOwnRidePing(routeId, deviceId, { keepalive, token });
        if (!removed) {
            const res = await fetch(
                `${DYNAMIC_BASE_URL}ride_pings/${encodeURIComponent(routeId)}/${encodeURIComponent(deviceId)}.json?auth=${encodeURIComponent(token)}`,
                {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                    keepalive: !!keepalive,
                    signal: keepalive ? undefined : AbortSignal.timeout(SHARE_UPLOAD_TIMEOUT_MS),
                }
            );
            if (!res.ok) throw new Error(permissionMessage(res.status));
        }
        const sessionPoints = readSessionPoints();
        safeStorage.removeItem(ACTIVE_KEY);
        clearSessionPoints();
        stopOnboardPingLoop();
        stopShareIdleWatch();
        import('./geo-watch.js').then((g) => g.releaseGeoWatch('share')).catch(() => {});
        noteSharePass({
            trainId: active?.trainId || null,
            routeId,
            projectedProgress: active?.projectedProgress,
            at: now,
            speedMps: active?.speedMps,
            accuracy: active?.accuracy,
            trainStatus: reason === 'cancelled' ? 'cancelled' : (active?.trainStatus || 'moving'),
        }, { force: true });
        appendRideShareLog({
            action: 'stop',
            routeId,
            trainId: active?.trainId || null,
            deviceId,
            uid: $account.get().status === 'signed-in' ? $account.get().uid : null,
            email: $account.get().status === 'signed-in' ? ($account.get().email || null) : null,
            source: reason ? `stop_${reason}` : 'stop',
            at: now,
        });
        notifyPingsUpdated(routeId);
        import('./map-tab.js').then((m) => m.clearTripWatch?.()).catch(() => {});
        if (reason === 'off_track_far' || reason === 'off_track_grace') {
            import('./rider-marks.js').then((m) => {
                m.showShareThanksOverlay({ points: sessionPoints });
            }).catch(() => {});
            if (!quiet) {
                showToast('Sharing stopped. You were no longer on this corridor.', 'info', 4000);
            }
        } else if (!quiet) {
            const msg = reason === 'terminus'
                ? 'Sharing stopped at the last station.'
                : reason === 'direction'
                    ? 'Sharing stopped. Your movement no longer matched this train.'
                    : reason === 'idle'
                        ? 'Sharing ended after 30 minutes idle'
                        : reason === 'no_answer'
                            ? 'Sharing stopped. We didn’t hear back from you.'
                            : reason === 'community'
                                ? 'Sharing stopped. Other riders reported this position as inaccurate.'
                                : reason === 'cancelled'
                                    ? 'Thanks. Sharing stopped and the train is marked as cancelled.'
                                    : reason === 'alighted'
                                        ? 'Sharing stopped. Thanks for riding with us.'
                                        : 'Sharing ended';
            showToast(msg, 'info');
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, message: e?.message || 'Couldn’t stop sharing' };
    }
}

let onboardPingTimer = 0;
let onboardImuTimer = 0;
let onboardImuBusy = false;
let onboardGpsRefreshBusy = false;
let onboardGpsRailAnchor = null;
let onboardGeoUnsub = null;
let onboardProjectionChain = Promise.resolve();
let onboardLatestFix = null;
let onboardPendingFix = null;
let onboardPendingOptions = null;
let onboardDrainRunning = false;
let onboardLastBroadcastAt = 0;
let onboardWatchStartedAt = 0;
let onboardGeneration = 0;
let shareGpsMisses = 0;
let onboardGpsDroughtSince = 0;
let shareUploadPending = null;
let shareUploadFlight = null;
let shareUploadAbort = null;
let shareUploadFailStreak = 0;
let lastShareUploadOkAt = 0;
let lastShareUploadAttemptAt = 0;
let shareUploadRestartedAt = 0;
let shareUploadForce = false;
let shareUploadRecoveryBound = false;

function clearShareUpload() {
    try { shareUploadAbort?.abort(); } catch { /* already finished */ }
    shareUploadAbort = null;
    shareUploadFlight = null;
    shareUploadPending = null;
    shareUploadFailStreak = 0;
    lastShareUploadOkAt = 0;
    lastShareUploadAttemptAt = 0;
    shareUploadRestartedAt = 0;
    shareUploadForce = false;
}

function bindShareUploadRecovery() {
    if (shareUploadRecoveryBound || typeof window === 'undefined') return;
    shareUploadRecoveryBound = true;
    window.addEventListener('online', () => { pumpShareUpload(true); });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (lastShareUploadOkAt && Date.now() - lastShareUploadOkAt < SHARE_UPLOAD_TIMEOUT_MS) return;
        pumpShareUpload(true);
    });
}

function scheduleShareUpload(args) {
    if (!args) return;
    shareUploadPending = args;
    bindShareUploadRecovery();
    pumpShareUpload(false);
}

function pumpShareUpload(force) {
    if (force) shareUploadForce = true;
    if (shareUploadFlight || !shareUploadPending) return;
    const active = getActiveShare();
    const interval = adaptiveOnboardPingMs(
        shareUploadPending.speedMps,
        shareUploadPending.trackingState || active?.trackingState
    );
    if (!shareUploadDue({
        lastOkAt: lastShareUploadOkAt,
        lastAttemptAt: lastShareUploadAttemptAt,
        failStreak: shareUploadFailStreak,
        intervalMs: interval,
        force: shareUploadForce,
    })) return;
    shareUploadForce = false;
    const args = shareUploadPending;
    shareUploadPending = null;
    const generation = onboardGeneration;
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch { /* ignore */ } }, SHARE_UPLOAD_TIMEOUT_MS);
    shareUploadAbort = ctrl;
    const flightToken = ctrl;
    shareUploadFlight = flightToken;
    submitRideCheckIn({ ...args, uploadSignal: ctrl.signal }).then((result) => {
        if (generation !== onboardGeneration) return;
        lastShareUploadAttemptAt = Date.now();
        if (result?.ok) {
            shareUploadFailStreak = 0;
            lastShareUploadOkAt = Date.now();
            onboardLastBroadcastAt = lastShareUploadOkAt;
        } else if (!shareUploadPending) {
            shareUploadFailStreak += 1;
            shareUploadPending = args;
        } else {
            shareUploadFailStreak += 1;
        }
    }).catch(() => {
        if (generation !== onboardGeneration) return;
        lastShareUploadAttemptAt = Date.now();
        shareUploadFailStreak += 1;
        if (!shareUploadPending) shareUploadPending = args;
    }).finally(() => {
        clearTimeout(timer);
        if (shareUploadAbort === ctrl) shareUploadAbort = null;
        if (shareUploadFlight === flightToken) shareUploadFlight = null;
        if (generation === onboardGeneration && shareUploadPending) pumpShareUpload(false);
    });
}

function restartStuckShareUpload() {
    const now = Date.now();
    if (onboardDrainRunning) return;
    if (shareUploadRestartedAt && now - shareUploadRestartedAt < SHARE_UPLOAD_STALL_MS) return;
    const lastOk = lastShareUploadOkAt || onboardWatchStartedAt;
    if (!lastOk || now - lastOk < SHARE_UPLOAD_STALL_MS) return;
    if (lastShareUploadOkAt && now - lastShareUploadOkAt < SHARE_UPLOAD_STALL_MS) return;
    shareUploadRestartedAt = now;
    try { shareUploadAbort?.abort(); } catch { /* ignore */ }
    shareUploadAbort = null;
    shareUploadFlight = null;
    shareUploadFailStreak = 0;
    if (onboardLatestFix) queueOnboardFix(onboardLatestFix, { forceBroadcast: true });
    else pumpShareUpload(true);
}

export function stopOnboardPingLoop() {
    onboardGeneration++;
    clearShareUpload();
    if (onboardPingTimer) {
        onboardPingTimer.stop();
        onboardPingTimer = 0;
    }
    if (onboardImuTimer) {
        clearInterval(onboardImuTimer);
        onboardImuTimer = 0;
    }
    onboardImuBusy = false;
    onboardGpsRefreshBusy = false;
    onboardGpsRailAnchor = null;
    stopMotionFusion();
    if (onboardGeoUnsub) {
        onboardGeoUnsub();
        onboardGeoUnsub = null;
    }
    onboardLatestFix = null;
    onboardPendingFix = null;
    onboardPendingOptions = null;
    onboardLastBroadcastAt = 0;
    onboardWatchStartedAt = 0;
    shareGpsMisses = 0;
    onboardGpsDroughtSince = 0;
}

async function pauseActiveTracker(active, reason, pos = null) {
    const paused = {
        ...active,
        trackingState: TRACKING_STATE.PAUSED,
        pauseReason: reason,
        at: Date.now(),
        offTrackSince: active.offTrackSince || Date.now(),
    };
    safeStorage.setItem(ACTIVE_KEY, JSON.stringify(paused));
    scheduleShareUpload({
        routeId: active.routeId,
        station: active.station,
        trainId: active.trainId,
        destination: active.destination || null,
        coarseLat: pos?.lat ?? active.projectedLat ?? null,
        coarseLng: pos?.lng ?? active.projectedLng ?? null,
        heading: pos?.heading ?? active.heading ?? null,
        speedMps: pos?.speedMps ?? active.speedMps ?? null,
        accuracy: pos?.accuracy ?? active.accuracy ?? null,
        motionClass: pos?.motionClass || active.motionClass || '',
        source: 'onboard_paused',
        quiet: true,
        trackingState: TRACKING_STATE.PAUSED,
        pauseReason: reason,
        adminOverrideRole: active.adminOverrideRole || '',
    });
    pumpShareUpload(true);
    return { ok: true, queued: true };
}

export async function pauseRideShare({ reason = 'user', quiet = false } = {}) {
    const active = getActiveShare();
    if (!active?.trainId) return { ok: false, message: 'You’re not sharing' };
    const result = await pauseActiveTracker(active, reason, onboardLatestFix);
    if (!quiet && reason === 'user') {
        showToast('Sharing paused. Restart when you are ready.', 'info');
    }
    return result?.ok === false ? result : { ok: true };
}

export async function resumeRideShare({ quiet = false } = {}) {
    const active = peekStoredShare();
    if (!active?.trainId || shareSessionIdle(active)) {
        return { ok: false, message: 'You’re not sharing' };
    }
    persistActiveSharePatch({ trackingState: TRACKING_STATE.ACTIVE, pauseReason: '' });
    if (!onboardGeoUnsub) startOnboardPingLoop();
    else if (onboardLatestFix) queueOnboardFix(onboardLatestFix, { forceBroadcast: true });
    else {
        import('./geo-watch.js').then((g) => {
            const last = g.peekLastGeoFix();
            if (last) queueOnboardFix(last, { forceBroadcast: true });
        }).catch(() => {});
    }
    if (!quiet) showToast('Sharing restarted', 'success');
    notifyPingsUpdated(active.routeId);
    return { ok: true };
}

/** Sender Refresh GPS: restart the watch, pull a new fix, and push it. */
export async function refreshRideShareGps({ quiet = false } = {}) {
    const active = getActiveShare();
    if (!active?.trainId) {
        return { ok: false, message: 'You’re not sharing' };
    }
    if (onboardGpsRefreshBusy) return { ok: true, busy: true };
    onboardGpsRefreshBusy = true;
    try {
        const g = await import('./geo-watch.js');
        g.acquireGeoWatch('share');
        g.restartShareWatch();
        const attempt = await g.attemptShareGpsFix({ timeoutMs: 8000 });
        const fix = attempt?.fresh ? attempt.fix : null;
        if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) {
            if (!quiet && !attempt?.busy) showToast('Couldn’t get a fresh GPS fix', 'error');
            return attempt?.busy
                ? { ok: true, busy: true }
                : { ok: false, message: 'Couldn’t get a fresh GPS fix' };
        }
        shareGpsMisses = 0;
        onboardGpsDroughtSince = 0;
        onboardLatestFix = fix;
        if (active.trackingState === TRACKING_STATE.PAUSED && active.pauseReason === 'user') {
            if (!quiet) showToast('GPS updated', 'success');
            return { ok: true, paused: true };
        }
        if (!onboardGeoUnsub) startOnboardPingLoop();
        queueOnboardFix(fix, { forceBroadcast: true });
        if (!quiet) showToast('GPS refreshed', 'success');
        return { ok: true };
    } catch (err) {
        const msg = err?.message || 'Couldn’t get a fresh GPS fix';
        if (!quiet) showToast(msg, 'error');
        return { ok: false, message: msg };
    } finally {
        onboardGpsRefreshBusy = false;
    }
}

function cacheLocalProjectedFix(active, pos, projection, near, observation) {
    const now = Date.now();
    const deviceId = getDeviceId();
    const local = {
        routeId: active.routeId,
        deviceId,
        station: near?.stationName || active.station,
        trainId: active.trainId,
        destination: active.destination || null,
        at: now,
        acceptedAt: now,
        fixAt: Number(pos.t || now),
        expiresAt: active.expiresAt || now + RIDE_SHARE_IDLE_MS,
        coarseLat: pos.lat,
        coarseLng: pos.lng,
        heading: Number.isFinite(pos.heading) ? pos.heading : null,
        speedMps: Number.isFinite(pos.speedMps) ? pos.speedMps : null,
        motionClass: readPingMotionClass(pos) || readPingMotionClass(peekMotionFusion()),
        accuracy: Number.isFinite(pos.accuracy) ? pos.accuracy : null,
        trackingState: TRACKING_STATE.ACTIVE,
        projectedLat: projection.projectedLat,
        projectedLng: projection.projectedLng,
        projectedProgress: projection.projectedProgress,
        routeProgressM: projection.routeProgressM,
        railDistanceM: projection.distanceM,
        bearing: projection.bearing,
        lastSeenLabel: projection.lastSeenLabel,
        source: 'onboard_local',
    };
    const stored = {
        ...active,
        station: local.station,
        trackingState: TRACKING_STATE.ACTIVE,
        pauseReason: '',
        projectedLat: local.projectedLat,
        projectedLng: local.projectedLng,
        projectedProgress: local.projectedProgress,
        routeProgressM: Math.round(local.routeProgressM),
        railDistanceM: Math.round(local.railDistanceM),
        acceptedAt: now,
        fixAt: local.fixAt,
        lastSeenLabel: local.lastSeenLabel,
        bearing: local.bearing,
        heading: local.heading,
        speedMps: local.speedMps,
        motionClass: local.motionClass || '',
        accuracy: local.accuracy,
        offTrackSince: 0,
        offTrackStayUntil: 0,
        terminusStay: Boolean(active.terminusStay),
        terminusArrived: Boolean(active.terminusArrived),
        leftTrainPrompted: Boolean(active.leftTrainPrompted),
        hubSwitchStay: Boolean(active.hubSwitchStay),
        directionStay: observation?.warning ? Boolean(active.directionStay) : false,
        directionObservation: observation,
        directionWarning: !!observation?.warning,
        minProgressSeen: nextMinProgressSeen(active, active.trainId, pos.lat, pos.lng),
    };
    safeStorage.setItem(ACTIVE_KEY, JSON.stringify(stored));
    const existing = getCachedRidePings(active.routeId).filter((p) => p.deviceId !== deviceId);
    routeCache[active.routeId] = activePings([local, ...existing]);
    notifyPingsUpdated(active.routeId);
    return stored;
}

async function suggestConnectingTrain(trainId, routeId, hubStation) {
    const { stops } = findStopsForTrain(String(trainId || ''));
    const dest = remainingCorridorTerminusFromStops(stops, routeId);
    if (!dest || !hubStation) return null;
    try {
        const { planDirectTrip } = await import('./planner-core.js');
        const dayType = (typeof window !== 'undefined' && window.currentDayType) || 'weekday';
        const result = planDirectTrip(hubStation, dest, dayType, false, {});
        const trips = Array.isArray(result?.trips) ? result.trips : [];
        const next = trips.find((t) => String(t.train || '') !== String(trainId || ''));
        if (!next?.train) return null;
        return {
            trainId: String(next.train),
            depTime: String(next.depTime || '').slice(0, 5),
            dest,
        };
    } catch {
        return null;
    }
}

async function processOnboardFix(pos, { forceBroadcast = false, generation = onboardGeneration } = {}) {
    if (generation !== onboardGeneration) return;
    if (!pos || await stopShareIfIdle({ waitForOnboard: false })) return;
    if (generation !== onboardGeneration) return;
    const active = getActiveShare();
    if (!active?.trainId) {
        stopOnboardPingLoop();
        return;
    }
    if (active.trackingState === TRACKING_STATE.PAUSED && active.pauseReason === 'user') {
        return;
    }
    const autoPaused = active.trackingState === TRACKING_STATE.PAUSED && active.pauseReason !== 'user';
    const near = nearestStationOnRoute(pos.lat, pos.lng, active.routeId);
    const minProgressSeen = nextMinProgressSeen(active, active.trainId, pos.lat, pos.lng);
    if (Number.isFinite(minProgressSeen) && minProgressSeen !== active.minProgressSeen) {
        persistActiveSharePatch({ minProgressSeen });
        active.minProgressSeen = minProgressSeen;
    }
    if (active.terminusStay) {
        const { progress, lastIndex } = shareProgressAlongTrain(active.trainId, pos.lat, pos.lng);
        const distLast = distanceToLastStopM(active.trainId, pos.lat, pos.lng);
        const last = shareProgressAlongTrain(active.trainId, pos.lat, pos.lng).stops?.slice(-1)[0]?.station;
        const nearestIsLast = !!(near?.stationName && last
            && normalizeStationName(near.stationName) === normalizeStationName(last));
        const atPlatform = atTerminusPlatform({
            nearestIsLast,
            progress,
            lastIndex,
            distanceToLastM: distLast,
        });
        if (atPlatform || (progress != null && progress < lastIndex - TERMINUS_TRAVELED_SLACK)) {
            persistActiveSharePatch({ terminusStay: false });
            active.terminusStay = false;
        }
    }
    const { stops, progress, lastIndex } = shareProgressAlongTrain(active.trainId, pos.lat, pos.lng);
    const distLast = distanceToLastStopM(active.trainId, pos.lat, pos.lng);
    const lastStop = stops[lastIndex]?.station;
    const nearestIsLast = !!(near?.stationName && lastStop
        && normalizeStationName(near.stationName) === normalizeStationName(lastStop));
    const atPlatform = atTerminusPlatform({
        nearestIsLast,
        progress,
        lastIndex,
        distanceToLastM: distLast,
    });
    if (atPlatform && !active.terminusArrived) {
        persistActiveSharePatch({ terminusArrived: true });
        active.terminusArrived = true;
    }
    const connectingDest = remainingCorridorTerminusFromStops(stops, active.routeId);
    let handledHub = false;
    if (atPlatform && connectingDest && !active.hubSwitchStay) {
        const next = await suggestConnectingTrain(active.trainId, active.routeId, lastStop);
        if (next?.trainId) {
            handledHub = true;
            const destLabel = String(next.dest || connectingDest).replace(/ STATION$/i, '');
            const when = next.depTime ? ` departing ${next.depTime}` : '';
            const pick = await confirmShareContinue({
                title: 'Switch trains?',
                body: `Train ${active.trainId} ends here. Switch to Train ${next.trainId}${when} toward ${destLabel}, or keep sharing this train.`,
                switchLabel: `Switch to ${next.trainId}`,
                keepLabel: 'Stay on this train',
                stopLabel: 'Stop sharing',
            });
            if (pick === 'busy') return;
            if (pick === 'stop' || pick === 'timeout') {
                await stopRideShare({ reason: pick === 'timeout' ? 'no_answer' : 'hub_switch', waitForOnboard: false });
                return;
            }
            if (pick === 'switch') {
                persistActiveSharePatch({
                    trainId: next.trainId,
                    destination: next.dest || connectingDest,
                    hubSwitchStay: true,
                    terminusStay: false,
                    terminusArrived: false,
                    leftTrainPrompted: false,
                    minProgressSeen: null,
                    projectedProgress: null,
                });
                active.trainId = next.trainId;
                active.destination = next.dest || connectingDest;
                active.hubSwitchStay = true;
                active.terminusStay = false;
                active.terminusArrived = false;
                active.leftTrainPrompted = false;
            } else {
                persistActiveSharePatch({ hubSwitchStay: true });
                active.hubSwitchStay = true;
            }
        }
    }
    if (!handledHub && shareReachedTerminus(active.trainId, pos.lat, pos.lng, near?.stationName || active.station, active)) {
        const pick = await confirmShareContinue({
            title: 'Has this train arrived?',
            body: `You’re at the last station for Train ${active.trainId}. Stop sharing if it has arrived, or keep going if you’re still on it.`,
            keepLabel: 'Still on the train',
            stopLabel: 'Yes, we’ve arrived',
        });
        if (pick === 'busy') return;
        if (pick !== 'keep') {
            await stopRideShare({ reason: 'terminus', waitForOnboard: false });
            return;
        }
        persistActiveSharePatch({ terminusStay: true, terminusArrived: true });
        active.terminusStay = true;
        active.terminusArrived = true;
    }
    if (shouldPromptLeftTrain({
        arrivedAtTerminus: !!active.terminusArrived,
        distanceToLastM: distLast,
        leftPrompted: !!active.leftTrainPrompted,
    })) {
        const pick = await confirmShareContinue({
            title: 'Have you left this train?',
            body: 'Your location has moved away from the last station. Stop sharing if you have left, or keep going if you are still on it.',
            keepLabel: 'I’m still on it',
            stopLabel: 'I’ve left the train',
        });
        if (pick === 'busy') return;
        if (pick !== 'keep') {
            await stopRideShare({ reason: 'left_terminus', waitForOnboard: false });
            return;
        }
        persistActiveSharePatch({ leftTrainPrompted: true });
        active.leftTrainPrompted = true;
    }
    let resumeAfterPrompt = false;
    if (active.adminOverrideRole === 'train' && isAdminAuthed()) {
        // Signed-in operator test only. The rail check, dwell prompt, and
        // direction prompt must not pause or stop this share.
        let overrideProjected = null;
        try {
            const path = await railPathForTrain(active.trainId, {
                routeId: active.routeId,
                region: ROUTES[active.routeId]?.region || 'GP',
            });
            overrideProjected = scoreFixToRailPath(pos.lat, pos.lng, path);
        } catch {
            overrideProjected = null;
        }
        if (generation !== onboardGeneration) return;
        const due = forceBroadcast || autoPaused
            || Date.now() - onboardLastBroadcastAt >= adaptiveOnboardPingMs(pos.speedMps, active.trackingState);
        if (!due) return;
        if (generation !== onboardGeneration) return;
        if (await maybeAutoStopStationaryShare(active, pos)) return;
        scheduleShareUpload({
            routeId: active.routeId,
            station: near?.stationName || active.station,
            trainId: active.trainId,
            destination: active.destination || null,
            coarseLat: pos.lat,
            coarseLng: pos.lng,
            heading: pos.heading,
            speedMps: pos.speedMps,
            accuracy: pos.accuracy,
            motionClass: pos.motionClass || '',
            source: 'admin_override_train',
            quiet: true,
            adminOverrideRole: 'train',
            overrideProjected,
            trainStatus: active.trainStatus || '',
            gpsFixAt: Number(pos.t || Date.now()),
            liveFix: pos.live !== false,
        });
        return;
    }

    const nearInterchange = nearTrackingInterchange(pos, active.routeId);
    const projection = await projectTrainTrackerFix({
        lat: pos.lat,
        lng: pos.lng,
        trainId: active.trainId,
        routeId: active.routeId,
        previousProgress: active.projectedProgress,
        allowReverse: nearInterchange,
        speedMps: pos.speedMps,
    });
    if (generation !== onboardGeneration) return;
    if (!projection.ok && projection.reason === 'reverseProgress') {
        // A train only travels one way. Fixes that walk backwards along the
        // stop chain are GPS scatter until they persist: hold the last on-rail
        // pose (no glyph flip for receivers), then pause and ask.
        const now = Date.now();
        const reverseSince = Number(active.reverseSince) || now;
        if (now - reverseSince < REVERSE_SUSTAIN_MS) {
            if (!active.reverseSince) persistActiveSharePatch({ reverseSince });
            return;
        }
        await pauseActiveTracker({ ...active, offTrackSince: 0 }, 'direction', pos);
        const pick = await confirmShareContinue({
            title: 'Still on this train?',
            body: `Your phone is moving against Train ${active.trainId}’s direction of travel, so sharing is paused. Sharing will stop unless you are still on it.`,
            keepLabel: 'I’m still on it',
            stopLabel: 'Stop sharing',
        });
        if (pick === 'busy') return;
        if (pick !== 'keep') {
            await stopRideShare({ reason: pick === 'timeout' ? 'no_answer' : 'direction', waitForOnboard: false });
            return;
        }
        // Trust the rider: forget the old progress so the next fix re-anchors
        // wherever the train really is, and stay quiet about direction for now.
        persistActiveSharePatch({
            reverseSince: 0,
            projectedProgress: null,
            minProgressSeen: null,
            directionStay: true,
            directionWarning: false,
            offTrackSince: 0,
            trackingState: TRACKING_STATE.ACTIVE,
            pauseReason: '',
        });
        if (onboardLatestFix) queueOnboardFix(onboardLatestFix, { forceBroadcast: true });
        return;
    }
    if (active.reverseSince) {
        persistActiveSharePatch({ reverseSince: 0 });
        active.reverseSince = 0;
    }
    if (!projection.ok) {
        const now = Date.now();
        if (active.offTrackStayUntil && now < Number(active.offTrackStayUntil)) {
            await pauseActiveTracker({ ...active, offTrackSince: 0 }, projection.reason || 'offTrack', pos);
            return;
        }
        const offTrackSince = active.offTrackSince || now;
        const decision = offTrackShareDecision({
            offTrackSince,
            distanceM: projection.distanceM,
        });
        if (decision === 'drop_far' || decision === 'drop_grace') {
            await pauseActiveTracker({ ...active, offTrackSince }, projection.reason || 'offTrack', pos);
            const promptedAt = Number(active.offTrackPromptAt) || 0;
            if (now - promptedAt < OFFTRACK_PROMPT_MS) return;
            persistActiveSharePatch({ offTrackPromptAt: now });
            active.offTrackPromptAt = now;
            const pick = await confirmShareContinue({
                title: 'Still on this train?',
                body: decision === 'drop_far'
                    ? 'Your location is no longer on this train’s path. Sharing will stop unless you are still on it.'
                    : 'We have not seen you on this train’s path for a few minutes. Sharing will stop unless you are still on it.',
                keepLabel: 'I’m still on it',
                stopLabel: 'Stop sharing',
            });
            if (pick === 'busy') return;
            if (pick !== 'keep') {
                await stopRideShare({
                    reason: pick === 'timeout'
                        ? 'no_answer'
                        : (decision === 'drop_far' ? 'off_track_far' : 'off_track_grace'),
                    waitForOnboard: false,
                });
                return;
            }
            const offTrackStayUntil = now + RIDE_OFFTRACK_STAY_MS;
            persistActiveSharePatch({ offTrackSince: 0, offTrackStayUntil });
            await pauseActiveTracker({
                ...active,
                offTrackSince: 0,
                offTrackStayUntil,
            }, projection.reason || 'offTrack', pos);
            return;
        }
        await pauseActiveTracker({ ...active, offTrackSince }, projection.reason || 'offTrack', pos);
        return;
    }

    const expectedHeading = journeyHeadingAtProgress(active.trainId, projection.projectedProgress);
    let observation = updateDirectionObservation(active.directionObservation, {
        speedMps: pos.speedMps,
        heading: pos.heading,
        expectedHeading,
        accuracy: pos.accuracy,
        nearInterchange,
    });
    if (observation.warning && !active.directionStay) {
        // Pause first so receivers see why the glyph stopped, then ask.
        await pauseActiveTracker({ ...active, offTrackSince: 0 }, 'direction', pos);
        const pick = await confirmShareContinue({
            title: 'Still on this train?',
            body: `Your movement does not match Train ${active.trainId}’s direction, so sharing is paused. Sharing will stop unless you are still on it.`,
            keepLabel: 'I’m still on it',
            stopLabel: 'Stop sharing',
        });
        if (pick === 'busy') return;
        if (pick !== 'keep') {
            await stopRideShare({ reason: pick === 'timeout' ? 'no_answer' : 'direction', waitForOnboard: false });
            return;
        }
        persistActiveSharePatch({
            directionStay: true,
            directionWarning: false,
            offTrackSince: 0,
            trackingState: TRACKING_STATE.ACTIVE,
            pauseReason: '',
        });
        active.directionStay = true;
        active.offTrackSince = 0;
        observation = { ...observation, warning: false, conflicts: 0 };
        resumeAfterPrompt = true;
    } else if (!observation.warning && active.directionStay) {
        persistActiveSharePatch({ directionStay: false });
        active.directionStay = false;
    }
    const dwell = await handleDwellAtPlatform(active, pos, stops, projection.projectedProgress, {
        generation,
        atStationIndex: projection.atStationIndex,
    });
    if (dwell === 'busy' || dwell === 'stopped') return;
    if (dwell === 'changed') resumeAfterPrompt = true;
    onboardGpsRailAnchor = {
        lat: projection.projectedLat,
        lng: projection.projectedLng,
        t: Number(pos.t || Date.now()),
    };
    const local = cacheLocalProjectedFix(active, pos, projection, near, observation);
    if (await maybeAutoStopStationaryShare(active, pos)) return;
    const interval = adaptiveOnboardPingMs(pos.speedMps, active.trackingState);
    if (!forceBroadcast && !autoPaused && !resumeAfterPrompt && Date.now() - onboardLastBroadcastAt < interval) return;
    if (generation !== onboardGeneration) return;
    scheduleShareUpload({
        routeId: local.routeId,
        station: local.station,
        trainId: local.trainId,
        destination: local.destination || null,
        coarseLat: pos.lat,
        coarseLng: pos.lng,
        heading: pos.heading,
        speedMps: pos.speedMps,
        accuracy: pos.accuracy,
        motionClass: pos.motionClass || '',
        source: (active.trackingState === TRACKING_STATE.PAUSED || resumeAfterPrompt) ? 'onboard_resume' : 'onboard_ping',
        quiet: true,
        projectedFix: projection,
        trainStatus: active.trainStatus || '',
        gpsFixAt: Number(pos.t || local.fixAt || Date.now()),
        liveFix: pos.live !== false,
    });
}

/**
 * Parked at an intermediate platform for DWELL_PROMPT_MS: ask the sharer what
 * is happening instead of leaving a silent, motionless glyph on everyone's map.
 * Returns 'none' | 'changed' (status changed, broadcast now) | 'busy' | 'stopped'.
 */
async function handleDwellAtPlatform(active, pos, stops, progress, { generation, atStationIndex = null } = {}) {
    const now = Date.now();
    const speed = Number(pos.speedMps);
    const parked = !Number.isFinite(speed) || speed < DWELL_SPEED_MPS;
    const lastIndex = (stops?.length || 0) - 1;
    let index = Number.isFinite(atStationIndex) ? atStationIndex : null;
    if (index == null && Number.isFinite(progress) && stops?.length >= 2) {
        const position = journeyPositionDetail(stops, progress, { stationary: parked });
        index = position?.kind === 'at' ? position.index : null;
    }
    const intermediate = Number.isFinite(index) && index > 0 && index < lastIndex;

    if (!parked || !intermediate) {
        const patch = {};
        if (active.dwellSince || active.dwellStationIndex != null) {
            patch.dwellSince = 0;
            patch.dwellStationIndex = null;
            patch.dwellPromptedAt = 0;
        }
        // Back up to running speed: a stuck train is clearly moving again.
        if (active.trainStatus === TRAIN_STATUS.STUCK && Number.isFinite(speed) && speed >= 3) {
            patch.trainStatus = '';
            active.trainStatus = '';
            Object.assign(active, patch);
            persistActiveSharePatch(patch);
            return 'changed';
        }
        if (Object.keys(patch).length) {
            Object.assign(active, patch);
            persistActiveSharePatch(patch);
        }
        return 'none';
    }

    if (active.dwellStationIndex !== index || !active.dwellSince) {
        const patch = { dwellSince: now, dwellStationIndex: index, dwellPromptedAt: 0 };
        Object.assign(active, patch);
        persistActiveSharePatch(patch);
        return 'none';
    }
    const dwelledMs = now - Number(active.dwellSince);
    const sinceAsk = active.dwellPromptedAt ? now - Number(active.dwellPromptedAt) : Infinity;
    if (dwelledMs < DWELL_PROMPT_MS || sinceAsk < DWELL_REPROMPT_MS) return 'none';
    if (generation !== onboardGeneration) return 'busy';

    const stationName = stationShort(stops[index]?.station || active.station);
    const minutes = Math.max(1, Math.round(dwelledMs / 60000));
    const pick = await confirmShareContinue({
        title: 'Is the train moving?',
        body: `Train ${active.trainId} has been standing at ${stationName} for about ${minutes} min. Let other riders know what is happening.`,
        choices: [
            { id: 'keep', label: 'Still on it, moving soon' },
            { id: 'stuck', label: 'Train is stuck here' },
            { id: 'cancelled', label: 'Train was cancelled' },
            { id: 'stop', label: 'I got off' },
        ],
    });
    if (pick === 'busy') return 'busy';
    if (generation !== onboardGeneration) return 'stopped';
    if (pick === 'timeout') {
        await stopRideShare({ reason: 'no_answer', waitForOnboard: false });
        return 'stopped';
    }
    if (pick === 'stop') {
        await stopRideShare({ reason: 'alighted', waitForOnboard: false });
        return 'stopped';
    }
    if (pick === 'cancelled') {
        try {
            const { submitQuickDelayReport } = await import('./delay-reports.js');
            await submitQuickDelayReport({
                routeId: active.routeId,
                trainId: active.trainId,
                scheduledTime: String(stops[0]?.time || '').slice(0, 5),
                station: stops[index]?.station || active.station,
                destination: active.destination || stops[lastIndex]?.station || '',
                status: 'cancelled',
                source: 'live_share',
            });
        } catch { /* the stop ping still carries trainStatus cancelled */ }
        await stopRideShare({ reason: 'cancelled', waitForOnboard: false });
        return 'stopped';
    }
    const patch = { dwellPromptedAt: now };
    if (pick === 'stuck') {
        patch.trainStatus = TRAIN_STATUS.STUCK;
        showToast('Thanks. Riders can see this train is stuck.', 'info');
    }
    Object.assign(active, patch);
    persistActiveSharePatch(patch);
    return pick === 'stuck' || active.trainStatus === TRAIN_STATUS.STUCK ? 'changed' : 'none';
}

function queueOnboardFix(pos, options) {
    if (!pos) return;
    onboardLatestFix = pos;
    onboardPendingFix = pos;
    onboardPendingOptions = {
        forceBroadcast: !!(onboardPendingOptions?.forceBroadcast || options?.forceBroadcast),
    };
    if (onboardDrainRunning) return;
    const generation = onboardGeneration;
    onboardDrainRunning = true;
    onboardProjectionChain = onboardProjectionChain
        .catch(() => {})
        .then(async () => {
            try {
                while (generation === onboardGeneration && onboardPendingFix) {
                    const latest = onboardPendingFix;
                    const pendingOptions = onboardPendingOptions || {};
                    onboardPendingFix = null;
                    onboardPendingOptions = null;
                    await processOnboardFix(latest, { ...pendingOptions, generation });
                }
            } finally {
                onboardDrainRunning = false;
                if (onboardPendingFix && onboardGeoUnsub) {
                    queueOnboardFix(onboardPendingFix, onboardPendingOptions || {});
                }
            }
        });
}

function queueOnboardPause(reason, pos = null) {
    const generation = onboardGeneration;
    onboardProjectionChain = onboardProjectionChain
        .catch(() => {})
        .then(async () => {
            if (generation !== onboardGeneration) return;
            const current = getActiveShare();
            if (!current?.trainId) return;
            if (current.trackingState === TRACKING_STATE.PAUSED && current.pauseReason === reason) return;
            await pauseActiveTracker(current, reason, pos);
        });
    return onboardProjectionChain;
}

async function tickOnboardImu() {
    if (onboardImuBusy) return;
    const generation = onboardGeneration;
    const active = getActiveShare();
    if (!active?.trainId || active.trackingState === TRACKING_STATE.PAUSED) return;
    const fusion = peekMotionFusion();
    if (!fusion.running) return;
    const lastGps = onboardLatestFix;
    if (!lastGps || lastGps.fromImu) return;
    const gpsAge = Date.now() - Number(lastGps.t || 0);
    if (!Number.isFinite(gpsAge) || gpsAge < 200 || gpsAge >= RIDE_GPS_STALE_MS) return;
    if (!onboardGpsRailAnchor || !Number.isFinite(onboardGpsRailAnchor.lat) || !Number.isFinite(onboardGpsRailAnchor.lng)) return;
    const heading = Number.isFinite(fusion.heading)
        ? fusion.heading
        : (Number.isFinite(active.bearing) ? active.bearing : lastGps.heading);
    const speedMps = Number.isFinite(fusion.speedMps) ? fusion.speedMps : lastGps.speedMps;
    const predicted = imuPredictFromGpsAnchor(onboardGpsRailAnchor, {
        motionClass: fusion.motionClass,
        heading,
        speedMps,
    }, Date.now());
    if (!predicted) return;
    onboardImuBusy = true;
    try {
        const projection = await projectTrainTrackerFix({
            lat: predicted.lat,
            lng: predicted.lng,
            trainId: active.trainId,
            routeId: active.routeId,
            previousProgress: active.projectedProgress,
        });
        if (!projection.ok || generation !== onboardGeneration) return;
        const current = getActiveShare();
        if (!current?.trainId || current.trackingState === TRACKING_STATE.PAUSED) return;
        cacheLocalProjectedFix(current, {
            ...lastGps,
            lat: predicted.lat,
            lng: predicted.lng,
            heading,
            speedMps,
            motionClass: fusion.motionClass,
            fromImu: true,
        }, projection, null, current.directionObservation);
    } finally {
        onboardImuBusy = false;
    }
}

/**
 * Every accepted fix moves the local pill. Firebase receives a ping on the
 * publish cadence while this app is visible. A hidden app does not upload,
 * so leaving the phone in another app does not keep the share alive.
 */
export function startOnboardPingLoop() {
    stopOnboardPingLoop();
    startMotionFusion();
    startShareIdleWatch();
    const active = getActiveShare();
    onboardLastBroadcastAt = Number(active?.lastPingAt || active?.at || 0);
    onboardWatchStartedAt = Date.now();
    import('./geo-watch.js').then((g) => {
        g.acquireGeoWatch('share');
        onboardGeoUnsub = g.subscribeGeoFix((fix) => {
            if (!fix || fix.fromImu) return;
            if (Date.now() - Number(fix.t || 0) <= SHARE_EAGER_GPS_MS + 500) {
                shareGpsMisses = 0;
                onboardGpsDroughtSince = 0;
            }
            queueOnboardFix(fix);
        });
        const last = g.peekLastGeoFix();
        if (last) queueOnboardFix(last);
    }).catch(() => {});
    onboardImuTimer = setInterval(() => {
        tickOnboardImu().catch(() => {});
    }, IMU_LOCAL_TICK_MS);
    let loopBusy = false;
    onboardPingTimer = startBackgroundTicker(async () => {
        if (loopBusy) return;
        loopBusy = true;
        try {
            await onboardLoopTick();
        } catch { /* next tick retries */ } finally {
            loopBusy = false;
        }
    }, ONBOARD_LOOP_TICK_MS);
}

let shareGpsAttemptPending = false;
let shareGpsKickAt = 0;

/**
 * Ask for one high-accuracy sample without blocking the publish tick.
 * A 2.8s abort was ending the read before Android returned a fix, so the
 * share sat in the 18s grey window while the chip was still working.
 */
function kickEagerShareGps() {
    const now = Date.now();
    if (shareGpsAttemptPending) return;
    if (shareGpsKickAt && now - shareGpsKickAt < 500) return;
    shareGpsKickAt = now;
    shareGpsAttemptPending = true;
    import('./geo-watch.js').then(({ attemptShareGpsFix }) => attemptShareGpsFix()).then((attempt) => {
        const afterFixAt = Number(onboardLatestFix?.t || 0);
        const stillOld = !afterFixAt || Date.now() - afterFixAt >= SHARE_EAGER_GPS_MS;
        if (attempt?.fresh && attempt.fix) {
            shareGpsMisses = 0;
            onboardGpsDroughtSince = 0;
            onboardLatestFix = attempt.fix;
        } else if (attempt?.denied || attempt?.needsPrompt) {
            shareGpsMisses = 0;
        } else if (!stillOld) {
            shareGpsMisses = 0;
            onboardGpsDroughtSince = 0;
        } else if (!attempt?.busy) {
            shareGpsMisses += 1;
            if (!onboardGpsDroughtSince) onboardGpsDroughtSince = Date.now();
        }
    }).catch(() => {
        shareGpsMisses += 1;
        if (!onboardGpsDroughtSince) onboardGpsDroughtSince = Date.now();
    }).finally(() => {
        shareGpsAttemptPending = false;
    });
}

async function onboardLoopTick() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const current = getActiveShare();
    if (!current?.trainId) {
        if (peekStoredShare()) void stopShareIfIdle({ waitForOnboard: false });
        stopOnboardPingLoop();
        return;
    }
    if (current.trackingState === TRACKING_STATE.PAUSED && current.pauseReason === 'user') {
        return;
    }
    if (locationBlocksGps()) return;
    restartStuckShareUpload();
    const lastFixAt = Number(onboardLatestFix?.t || 0);
    const age = lastFixAt ? Date.now() - lastFixAt : Infinity;
    if (age >= SHARE_EAGER_GPS_MS) kickEagerShareGps();
    const droughtFor = onboardGpsDroughtSince ? Date.now() - onboardGpsDroughtSince : 0;
    if (!shareGpsAttemptPending && (shareGpsMisses >= SHARE_GPS_MISS_LIMIT || droughtFor >= RIDE_GPS_STALE_MS)) {
        await queueOnboardPause('staleGps', onboardLatestFix);
        return;
    }
    const due = Date.now() - onboardLastBroadcastAt >= adaptiveOnboardPingMs(onboardLatestFix?.speedMps, current.trackingState)
        || current.trackingState === TRACKING_STATE.PAUSED;
    if (due && onboardLatestFix) queueOnboardFix(onboardLatestFix, { forceBroadcast: true });
}

/**
 * Anyone on the corridor: one GPS fix, no train required.
 * After a share, open Trains near you so they can attach if they’re close.
 */
export async function startPresenceShare({
    source = 'board_presence',
    skipVolunteer = false,
    openNearby = true,
} = {}) {
    const { LIVE_LOCATION_SHARE_UI_ENABLED } = await import('./map-tab.js');
    if (!LIVE_LOCATION_SHARE_UI_ENABLED) {
        return { ok: false, disabled: true };
    }
    triggerHaptic();
    requestMotionPermission();
    const routeId = $currentRouteId.get();
    if (!routeId) {
        showToast('Pick a corridor first', 'error');
        return { ok: false };
    }
    await fetchFeatures();
    if (!isRideCheckInEnabled(routeId)) {
        showToast('Live sharing isn’t on for this corridor yet', 'error');
        return { ok: false };
    }

    const existing = getActiveShare();
    if (existing) {
        showToast('Already visible on this device', 'info');
        return { ok: true, already: true };
    }

    if (!skipVolunteer) {
        const { promptOnTrainSheet } = await import('./map-tab.js');
        const choice = await promptOnTrainSheet({
            title: 'Show others where you are?',
            body: 'Share a rough location so others on this corridor can see you. You don’t have to be on a train. Stop when you are done, or sharing ends at the last station.',
            primary: 'Show where I am',
            secondary: 'Not now',
        });
        if (choice !== 'primary') return { ok: false, cancelled: true };
    }

    let coords = null;
    try {
        coords = await oneShotGps();
    } catch (e) {
        if (e?.code === 1) {
            showToast('Location is off - we can’t show you on the map', 'error');
        }
    }

    let station = document.getElementById('station-select')?.value || '';
    if (coords) {
        const near = nearestStationOnRoute(coords.lat, coords.lng, routeId);
        if (near && (!station || near.distKm < 3)) station = near.stationName;
    }

    const result = await submitRideCheckIn({
        routeId,
        station,
        trainId: null,
        coarseLat: coords?.lat ?? null,
        coarseLng: coords?.lng ?? null,
        heading: coords?.heading,
        speedMps: coords?.speedMps,
        motionClass: coords?.motionClass || '',
        source,
    });
    if (!result.ok) {
        if (result.message) showToast(result.message, 'error');
        return result;
    }

    if (coords && openNearby) {
        try {
            const { openNearbyTrainsModal } = await import('./map-tab.js');
            openNearbyTrainsModal({ lat: coords.lat, lng: coords.lng });
        } catch { /* optional */ }
    }

    try {
        const { syncRidePingsToMap } = await import('./map-tab.js');
        syncRidePingsToMap?.(routeId);
    } catch { /* map tab optional */ }

    return result;
}

function syncRidePresenceRow() {
    const row = document.getElementById('ride-presence-row');
    if (!row) return;
    const nearbyBtn = document.getElementById('ride-nearby-btn');
    const chip = document.getElementById('ride-seen-chip');
    const nearbyShown = !!(nearbyBtn && !nearbyBtn.classList.contains('hidden') && isAdminAuthed());
    const chipShown = !!(chip && !chip.classList.contains('hidden') && (chip.innerHTML || '').trim());
    row.hidden = !(nearbyShown || chipShown);
}

export function renderRideSeenChip(routeId = $currentRouteId.get()) {
    const host = document.getElementById('ride-seen-chip');
    const cta = document.getElementById('ride-checkin-btn');
    if (!host) return;

    const mine = getActiveShare();
    if (!mine && peekStoredShare()) stopShareIfIdle();
    if (!isRideCheckInEnabled(routeId) && !mine) {
        host.classList.add('hidden');
        host.innerHTML = '';
        cta?.classList.add('hidden');
        document.getElementById('ride-nearby-btn')?.classList.add('hidden');
        paintLiveDirectionHeaders(routeId);
        syncRidePresenceRow();
        return;
    }

    cta?.classList.add('hidden');
    if (isAdminAuthed()) document.getElementById('ride-nearby-btn')?.classList.remove('hidden');
    else document.getElementById('ride-nearby-btn')?.classList.add('hidden');
    paintLiveDirectionHeaders(routeId);

    if (mine) {
        host.classList.add('hidden');
        host.innerHTML = '';
        syncRidePresenceRow();
        return;
    }

    host.classList.add('hidden');
    host.innerHTML = '';
    syncRidePresenceRow();
}

export async function refreshRideSeenSurface(routeId = $currentRouteId.get()) {
    await fetchFeatures();
    renderRideSeenChip(routeId);
    const mapOpen = typeof document !== 'undefined'
        && document.getElementById('view-map')?.classList.contains('active');
    // The corridor listener stays off the home board. Opening the map attaches it.
    if (!mapOpen) {
        stopRidePingsListener(routeId);
        return;
    }
    if (!routeListeners[routeId]) startRidePingsListener(routeId, { force: true });
}

export function setDirectionHeaderLabel(headerEl, destUpper) {
    if (!headerEl) return;
    headerEl.classList.add('flex', 'items-center', 'justify-center', 'gap-1.5', 'flex-wrap');
    let span = headerEl.querySelector('[data-header-dest]');
    if (!span) {
        const existing = headerEl.querySelector('.text-blue-500, .text-blue-400');
        const label = destUpper || existing?.textContent || '…';
        headerEl.innerHTML = `Next Train to <span data-header-dest class="text-blue-500 dark:text-blue-400">${escapeHTML(label)}</span>`;
        span = headerEl.querySelector('[data-header-dest]');
    } else if (destUpper) {
        span.textContent = destUpper;
    }
}

export function paintLiveDirectionHeaders(routeId = $currentRouteId.get()) {
    void routeId;
}

function hideLiveTrackerSheet() {
    document.getElementById('nt-live-tracker-modal')?.classList.add('hidden');
    document.getElementById('nt-live-tracker-stop')?.classList.add('hidden');
}

function trackerStopRow(stop, { pin, first, last }) {
    const name = escapeHTML(String(stop.station || '').replace(/ STATION$/i, ''));
    const time = escapeHTML(formatTimeDisplay(stop.time) || String(stop.time || '').slice(0, 5));
    const textClass = last
        ? 'text-gray-900 dark:text-white font-bold'
        : first
            ? 'text-gray-900 dark:text-white font-bold'
            : 'text-gray-700 dark:text-gray-300 font-medium';
    const marker = pin
        ? '<span class="absolute -left-[3px] top-1.5 w-1 h-5 rounded bg-green-500" aria-hidden="true"></span>'
        : `<span class="absolute -left-[3px] top-2 w-1 h-4 rounded ${last ? 'bg-red-500' : 'bg-blue-500'}" aria-hidden="true"></span>`;
    return `<div class="flex justify-between text-xs py-1.5 relative pl-5">
        ${marker}
        <span class="${textClass}">${name}</span>
        <span class="font-mono ${textClass}">${time}</span>
    </div>`;
}

function liveBetweenRow() {
    return `<div class="flex items-center gap-2 text-[11px] font-bold text-green-700 dark:text-green-400 py-1 relative pl-5">
        <span class="absolute -left-[3px] top-1 w-1 h-5 rounded bg-green-500" aria-hidden="true"></span>
        Live here
    </div>`;
}

export function openLiveTrackerSheet(trainId, routeId = $currentRouteId.get(), { silent = false } = {}) {
    const modal = document.getElementById('nt-live-tracker-modal');
    const list = document.getElementById('nt-live-tracker-list');
    const title = document.getElementById('nt-live-tracker-title');
    const sub = document.getElementById('nt-live-tracker-sub');
    if (!modal || !list || !trainId) return;
    if (!canSeeLiveShareChrome(routeId) && !iAmSharingTrain(trainId, routeId)) return;

    if (!silent) triggerHaptic();
    const id = String(trainId);
    modal.dataset.trainId = id;
    modal.dataset.routeId = String(routeId || '');
    const ranked = rankVerifiedPings(getCachedRidePings(routeId), id);
    const { stops } = findStopsForTrain(id);
    const driver = ranked[0]?.ping;
    const route = ROUTES[routeId];
    const dest = destinationForTrain(id, route) || '';
    if (title) title.textContent = trainGoingLabel(id, dest);
    const iAmSharing = iAmSharingTrain(id, routeId);
    if (sub) {
        sub.textContent = ranked.length
            ? `${sharingStatusCopy({ count: ranked.length, iAmSharing })} · clock follows the closest heading match`
            : 'No verified live share on this train right now';
    }
    const stop = document.getElementById('nt-live-tracker-stop');
    if (stop) stop.classList.toggle('hidden', !iAmSharing);

    if (!stops.length) {
        list.innerHTML = '<p class="text-sm font-semibold text-gray-500 dark:text-gray-400 text-center py-6">No station list for this train.</p>';
        modal.classList.remove('hidden');
        return;
    }

    const driverProg = (driver && typeof driver.projectedProgress === 'number')
        ? driver.projectedProgress
        : null;
    const lastIdx = driverProg == null ? -1 : Math.floor(driverProg);
    const frac = driverProg == null ? 0 : driverProg - lastIdx;
    const onStation = driverProg != null && (frac < 0.12 || frac > 0.88);
    const pinStationIdx = !onStation
        ? -1
        : (frac > 0.88 ? Math.min(stops.length - 1, lastIdx + 1) : lastIdx);

    let html = '<div class="border-l-2 border-gray-300 dark:border-gray-600 ml-2 space-y-0">';
    stops.forEach((stop, i) => {
        html += trackerStopRow(stop, {
            pin: onStation && i === pinStationIdx,
            first: i === 0,
            last: i === stops.length - 1,
        });
        if (!onStation && driverProg != null && i === lastIdx) {
            html += liveBetweenRow();
        }
    });
    html += '</div>';
    list.innerHTML = html;
    modal.classList.remove('hidden');
}

export function bindRideCheckInUi() {
    if (typeof document === 'undefined' || window.__ntRideCheckInBound) return;
    window.__ntRideCheckInBound = true;

    document.getElementById('ride-checkin-btn')?.addEventListener('click', async () => {
        triggerHaptic();
        const action = document.getElementById('ride-checkin-btn')?.getAttribute('data-presence-action');
        if (action === 'stop' || getActiveShare()) {
            const result = await stopRideShare();
            if (!result.ok && result.message) showToast(result.message, 'error');
            return;
        }
        await startPresenceShare({ source: 'board_presence' });
    });

    document.getElementById('ride-nearby-btn')?.addEventListener('click', () => {
        if (!isAdminAuthed()) return;
        triggerHaptic();
        import('./map-tab.js').then((m) => m.openNearbyTrainsModal()).catch(() => {});
    });

    document.addEventListener('click', (e) => {
        const people = e.target.closest?.('[data-focus-map]');
        if (people) {
            e.preventDefault();
            import('./ui.js').then((m) => m.switchTab?.('map')).catch(() => {});
            return;
        }
        const onTrain = e.target.closest?.('[data-on-train]');
        if (onTrain) {
            e.preventDefault();
            import('./map-tab.js').then((m) => m.startOnTrainShare({
                trainId: onTrain.getAttribute('data-on-train'),
                station: onTrain.getAttribute('data-station') || document.getElementById('station-select')?.value || '',
                destination: onTrain.getAttribute('data-dest') || '',
                routeId: onTrain.getAttribute('data-route') || $currentRouteId.get(),
                source: 'board_on_train',
                scheduledTime: onTrain.getAttribute('data-time') || '',
            })).catch(() => {});
        }
    });

    window.addEventListener('nt-locate-fix', (ev) => {
        const detail = ev?.detail;
        if (!detail || detail.isAuto) return;
        import('./map-tab.js').then((m) => m.maybePromptLocateOnTrain(detail)).catch(() => {});
    });

    let lastRoute = '';
    $currentRouteId.subscribe((id) => {
        if (lastRoute && lastRoute !== id) stopRidePingsListener(lastRoute);
        lastRoute = id || '';
        if (id) refreshRideSeenSurface(id);
    });

    document.getElementById('station-select')?.addEventListener('change', () => {
        renderRideSeenChip($currentRouteId.get());
    });

    window.addEventListener('nt-features-updated', () => {
        refreshRideSeenSurface($currentRouteId.get());
    });
    window.addEventListener('nt-ride-pings-updated', (event) => {
        const modal = document.getElementById('nt-live-tracker-modal');
        if (!modal || modal.classList.contains('hidden') || !modal.dataset.trainId) return;
        const routeId = modal.dataset.routeId || $currentRouteId.get();
        if (event?.detail?.routeId && event.detail.routeId !== routeId) return;
        openLiveTrackerSheet(modal.dataset.trainId, routeId, { silent: true });
    });

    document.getElementById('nt-live-tracker-close')?.addEventListener('click', hideLiveTrackerSheet);
    document.getElementById('nt-live-tracker-dismiss')?.addEventListener('click', hideLiveTrackerSheet);
    document.getElementById('nt-live-tracker-stop')?.addEventListener('click', async () => {
        const result = await stopRideShare();
        if (!result.ok && result.message) showToast(result.message, 'error');
        hideLiveTrackerSheet();
    });
    document.getElementById('nt-live-tracker-modal')?.addEventListener('click', (e) => {
        if (e.target?.id === 'nt-live-tracker-modal') hideLiveTrackerSheet();
    });

    fetchFeatures().then(() => refreshRideSeenSurface($currentRouteId.get())).catch(() => {});
}

if (typeof window !== 'undefined') {
    window.submitRideCheckIn = submitRideCheckIn;
    window.startPresenceShare = startPresenceShare;
    window.stopRideShare = stopRideShare;
    window.pauseRideShare = pauseRideShare;
    window.resumeRideShare = resumeRideShare;
    window.refreshRideShareGps = refreshRideShareGps;
    window.refreshRideSeenSurface = refreshRideSeenSurface;
    window.renderRideSeenChip = renderRideSeenChip;
    window.bindRideCheckInUi = bindRideCheckInUi;
    window.computeRideDelta = computeRideDelta;
    window.getRideDelta = getRideDelta;
    window.decorateJourneyLive = decorateJourneyLive;
    window.rankVerifiedPings = rankVerifiedPings;
    window.paintLiveDirectionHeaders = paintLiveDirectionHeaders;
    window.liveTrainIdsForRoute = liveTrainIdsForRoute;
    window.openLiveTrackerSheet = openLiveTrackerSheet;
    window.setDirectionHeaderLabel = setDirectionHeaderLabel;
    window.getCachedRidePings = getCachedRidePings;
    window.stopShareIfIdle = stopShareIfIdle;
    window.compactPingsForMap = compactPingsForMap;
    window.nearestStationOnRoute = nearestStationOnRoute;
    window.canSeeLiveShareChrome = canSeeLiveShareChrome;
    window.sharingStatusCopy = sharingStatusCopy;
    window.shareEligibilityForTrain = shareEligibilityForTrain;
    window.castRideVote = castRideVote;
    window.rideVoteTally = rideVoteTally;
    window.pauseReasonCopy = pauseReasonCopy;
}
