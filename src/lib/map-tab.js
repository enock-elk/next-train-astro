/**
 * Map tab — embed Leaflet /map + trip-tied location contribution.
 *
 * Presence = coarse GPS until Stop or terminus so others can see you (train optional).
 * Attaching a train still runs the GPS / path / speed / heading checks.
 * `ENFORCE_LIVE_SHARE_VET` blocks a share when those checks fail.
 */
import { withBase, APP_VERSION, ROUTES } from './config.js';
import { showToast, showCheckToast, hideCheckToast, triggerHaptic } from './ui.js';
import { $currentRouteId, $globalStationIndex, $schedules, $userRegion } from '../store.js';
import {
    timeToSeconds, escapeHTML, formatTimeDisplay, isRealTime,
    normalizeStationName, getDistanceFromLatLonInKm, safeStorage, scheduleCacheSlot,
    expandJhbLabel, applyFittedLabel, commuterStationName,
} from './utils.js';
import { currentTime } from './logic.js';
import { currentScheduleData } from './live-board.js';
import { trainGoingLabel, trainGoingFullLabel, trainTowardLabel, trainTerminusName, trainHeadboardTitle, journeyHeadingAtProgress, journeyPositionDetail, progressAlongStopsDetailed, TRACKING_WINDOW_SEC, compareNearbyTrainLikelihood, isGhostTrackable, trainIdsInSchedule, findStopsForTrain, timetableDeviation, formatDeviationLabel } from './train-ghosts.js';
import {
    castRideVote,
    getRideVotesForSharer,
    myRideVote,
    pauseReasonCopy,
    rideVoteTally,
    shareEligibilityForTrain,
    RIDE_OFFTRACK_HARD_M,
    TRAIN_STATUS,
} from './ride-pings.js';
import { relaxLiveShareGuards } from './features.js';
import { isAdminAuthed } from './admin-chrome.js';
import { bindMapOverrideSaveListener } from './map-overrides.js';
import { getLiveTrainFollow } from './live-train-follow.js';
import { formatGpsPingAge, formatLastSeenWithPingClock, gpsPingSuccessAt, RIDE_COAST_MAX_MS, RIDE_GPS_STALE_MS } from './gps-freshness.js';
import { prepareShareSensors } from './permissions.js';
import {
    acquireGeoWatch,
    releaseGeoWatch,
    peekLastGeoFix,
    subscribeGeoFix,
    requestGeoLocateFix,
    waitForGeoFix,
    reusableGeoFix,
    GEO_REUSE_MAX_AGE_MS,
    trustedDisplaySpeedMps,
} from './geo-watch.js';
import {
    fusedHeadingFromPing,
    fusedSpeedFromPing,
    peekMotionFusion,
    readPingMotionClass,
    requestMotionPermission,
} from './motion-fusion.js';

/**
 * Map / board “Share my location” UI. Off until the feature ships to commuters.
 * Flip to true (and re-show MapView / nearby controls) when releasing.
 */
export const LIVE_LOCATION_SHARE_UI_ENABLED = false;

/**
 * Block a train share when GPS / path / speed / heading checks fail.
 */
export const ENFORCE_LIVE_SHARE_VET = true;

/**
 * A train stays linkable for 45 minutes either side of its scheduled time.
 */
export const CONTRIBUTE_WINDOW_SEC = TRACKING_WINDOW_SEC;

/** How far from the train's expected station a rider can be and still match. */
export const CONTRIBUTE_MATCH_KM = 5;

/** Foreground GPS sample window before a share is accepted. */
export const VET_WINDOW_MS = 30 * 1000;
const TRACK_MAX_M = 150;
const STATION_NEAR_M = 250;
const MOVE_MIN_M = 20;
const HIGHWAY_KMH = 90;

/**
 * Others' pins: REST is a backup when the route listener is down.
 * Never poll REST while onValue is live — the listener owns the cache.
 */
const PINGS_POLL_MS = 8 * 1000;
const PINGS_POLL_WITH_LISTENER_MS = 0;
let pingsTimer = 0;
let lastMapPingSig = '';
let trackingCardMode = 'expanded';
let viewedTrain = null;
/** Share-link or tapped train. Stops the pinned corridor from stealing the camera. */
let pendingMapFocus = null;
let lastShareRequest = null;
let shareRestartInFlight = false;
/** @type {((choice: 'proceed' | 'cancel') => void) | null} */
let shareConfirmResolve = null;
let shareChecksToken = 0;

function settleShareConfirm(choice) {
    const resolve = shareConfirmResolve;
    shareConfirmResolve = null;
    if (resolve) resolve(choice);
}

function waitForShareConfirm() {
    settleShareConfirm('cancel');
    return new Promise((resolve) => {
        shareConfirmResolve = resolve;
    });
}

/** running: Close only. fail: Restart + Close. confirm: Proceed + Cancel. */
function setShareChecksMode(mode) {
    const modal = document.getElementById('nt-share-checks-modal') || ensureShareChecksModal();
    const restart = modal.querySelector('#nt-share-checks-restart');
    const proceed = modal.querySelector('#nt-share-checks-proceed');
    const shareAnyway = modal.querySelector('#nt-share-checks-share-anyway');
    const dismiss = modal.querySelector('#nt-share-checks-dismiss');
    restart?.classList.toggle('hidden', mode !== 'fail');
    proceed?.classList.toggle('hidden', mode !== 'confirm');
    shareAnyway?.classList.toggle('hidden', !(mode === 'fail' && isAdminAuthed()));
    if (dismiss) dismiss.textContent = mode === 'confirm' ? 'Cancel' : 'Close';
}
let restoreDragMoved = false;
const MAP_PILL_POS_KEY = 'nt_map_restore_pos';

let frameLoaded = false;
/** @type {{ lat: number, lng: number, accuracy?: number } | null} */
let lastCoords = null;

function ensureShareChecksModal() {
    let modal = document.getElementById('nt-share-checks-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'nt-share-checks-modal';
    modal.className = 'fixed inset-0 z-[148] hidden flex items-end justify-center bg-gray-900/60';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'nt-share-checks-title');
    modal.innerHTML = `
        <div data-sheet-card class="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-b-0 border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
            <div data-sheet-grab class="flex justify-center pt-2 pb-1" aria-hidden="true"><span class="h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600"></span></div>
            <div class="shrink-0 flex items-start justify-between gap-3 px-4 pb-2 border-b border-gray-100 dark:border-gray-800">
                <div class="min-w-0">
                    <p class="text-[9px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-300">Live location checks</p>
                    <h3 id="nt-share-checks-title" class="text-base font-black text-gray-900 dark:text-white leading-tight">Checking your train</h3>
                    <p id="nt-share-checks-status" class="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">Starting checks…</p>
                </div>
                <button type="button" data-share-checks-close class="p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 focus:outline-none" aria-label="Close">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
            <ol id="nt-share-checks-list" class="flex-1 overflow-y-auto custom-scrollbar px-4 py-2 space-y-1"></ol>
            <div id="nt-share-checks-outcome" hidden class="mx-4 mb-2 rounded-lg border px-2.5 py-1.5">
                <p data-share-outcome-label class="text-[9px] font-black uppercase tracking-widest text-gray-500">Outcome</p>
                <p id="nt-share-checks-outcome-text" class="mt-0.5 text-[12px] font-bold leading-tight text-gray-900 dark:text-white"></p>
            </div>
            <div class="shrink-0 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-gray-100 dark:border-gray-800 space-y-1.5">
                <button type="button" id="nt-share-checks-share-anyway" class="hidden w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black focus:outline-none">Share on the map as this train</button>
                <div class="grid grid-cols-2 gap-2">
                    <button type="button" id="nt-share-checks-dismiss" data-share-checks-close class="py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-sm font-bold focus:outline-none">Close</button>
                    <button type="button" id="nt-share-checks-proceed" class="hidden py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black focus:outline-none">Proceed</button>
                    <button type="button" id="nt-share-checks-restart" class="hidden py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold focus:outline-none">Try again</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(modal);
    modal.querySelectorAll('[data-share-checks-close]').forEach((button) => {
        button.addEventListener('click', () => {
            modal.classList.add('hidden');
            settleShareConfirm('cancel');
        });
    });
    modal.querySelector('#nt-share-checks-proceed')?.addEventListener('click', () => {
        modal.classList.add('hidden');
        settleShareConfirm('proceed');
    });
    modal.querySelector('#nt-share-checks-restart')?.addEventListener('click', async () => {
        if (!lastShareRequest || shareRestartInFlight) return;
        shareRestartInFlight = true;
        try {
            await startOnTrainShare({ ...lastShareRequest, skipVolunteer: true, intent: 'onboard' });
        } finally {
            shareRestartInFlight = false;
        }
    });
    modal.querySelector('#nt-share-checks-share-anyway')?.addEventListener('click', async () => {
        const trainId = lastShareRequest?.trainId;
        if (!trainId || !isAdminAuthed()) return;
        modal.classList.add('hidden');
        await shareAdminTrainOnMap(String(trainId));
    });
    return modal;
}

function setShareStatus(text) {
    const status = document.getElementById('nt-share-checks-status');
    if (status) status.textContent = text;
}

function openShareChecks(trainId) {
    shareChecksToken += 1;
    const modal = ensureShareChecksModal();
    modal.classList.remove('hidden');
    const title = modal.querySelector('#nt-share-checks-title');
    const status = modal.querySelector('#nt-share-checks-status');
    const list = modal.querySelector('#nt-share-checks-list');
    if (title) title.textContent = `Checking Train ${trainId}`;
    if (status) status.textContent = 'Starting checks…';
    if (list) list.innerHTML = '';
    const outcome = modal.querySelector('#nt-share-checks-outcome');
    const outcomeText = modal.querySelector('#nt-share-checks-outcome-text');
    if (outcome) {
        outcome.hidden = true;
        outcome.className = 'mx-4 mb-2 rounded-lg border px-2.5 py-1.5';
    }
    if (outcomeText) outcomeText.textContent = '';
    const shareAnyway = modal.querySelector('#nt-share-checks-share-anyway');
    if (shareAnyway && isAdminAuthed()) {
        shareAnyway.textContent = `Share on the map as Train ${trainId}`;
    }
    setShareChecksMode('running');
    settleShareConfirm('cancel');
}

function addShareCheck(label, detail, state = 'pass') {
    const modal = ensureShareChecksModal();
    const list = modal.querySelector('#nt-share-checks-list');
    if (!list) return;
    const row = document.createElement('li');
    const tone = state === 'fail'
        ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30'
        : state === 'defer'
            ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30'
            : 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30';
    row.className = `rounded-lg border ${tone} px-2.5 py-1`;
    const heading = document.createElement('p');
    heading.className = 'text-[11px] font-black leading-tight text-gray-900 dark:text-white';
    heading.textContent = label;
    const body = document.createElement('p');
    body.className = 'text-[11px] leading-tight text-gray-600 dark:text-gray-300';
    body.textContent = detail;
    row.append(heading, body);
    list.appendChild(row);
    row.scrollIntoView({ block: 'nearest' });
}

function setShareOutcome(text, outcome = 'fail') {
    const modal = ensureShareChecksModal();
    const status = modal.querySelector('#nt-share-checks-status');
    if (status) {
        status.textContent = outcome === 'pass'
            ? 'Checks passed'
            : outcome === 'defer'
                ? 'Confirm to share'
                : 'Not sharing';
    }
    const box = modal.querySelector('#nt-share-checks-outcome');
    const body = modal.querySelector('#nt-share-checks-outcome-text');
    const label = modal.querySelector('[data-share-outcome-label]');
    if (!box || !body) return;
    const tone = outcome === 'pass'
        ? 'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-950/40'
        : outcome === 'defer'
            ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40'
            : 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/40';
    const labelTone = outcome === 'pass'
        ? 'text-green-700 dark:text-green-300'
        : outcome === 'defer'
            ? 'text-amber-800 dark:text-amber-300'
            : 'text-red-700 dark:text-red-300';
    const bodyTone = outcome === 'pass'
        ? 'text-green-900 dark:text-green-100'
        : outcome === 'defer'
            ? 'text-amber-950 dark:text-amber-100'
            : 'text-red-900 dark:text-red-100';
    box.hidden = false;
    box.className = `mx-4 mb-2 rounded-lg border px-2.5 py-1.5 ${tone}`;
    if (label) {
        label.textContent = outcome === 'pass'
            ? 'Outcome · train'
            : outcome === 'defer'
                ? 'Outcome · deferred'
                : 'Outcome · blocked';
        label.className = `text-[9px] font-black uppercase tracking-widest ${labelTone}`;
    }
    body.className = `mt-0.5 text-[12px] font-bold leading-tight ${bodyTone}`;
    body.textContent = text;
}

function setShareDecision(text, accepted) {
    const outcome = accepted === 'defer'
        ? 'defer'
        : (accepted === true || accepted === 'pass')
            ? 'pass'
            : 'fail';
    setShareOutcome(text, outcome);
}

function frameEl() {
    return document.getElementById('map-tab-frame');
}

function statusEl() {
    return document.getElementById('map-tab-status');
}

function setStatus(text) {
    const el = statusEl();
    if (!el) return;
    const raw = String(text || '');
    applyFittedLabel(el, raw, expandJhbLabel(raw), false);
}

function trackingDistanceLabel(metres) {
    if (!Number.isFinite(Number(metres))) return 'Unknown';
    const n = Number(metres);
    return n < 1000 ? `${Math.round(n)} m` : `${(n / 1000).toFixed(1)} km`;
}

/** Plain words, not degrees: "Heading east". A grandmother does not read 96° E. */
function trackingHeadingLabel(deg) {
    if (!Number.isFinite(Number(deg))) return 'Unknown';
    const n = ((Math.round(Number(deg)) % 360) + 360) % 360;
    const words = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    const word = words[Math.round(n / 45) % 8];
    return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Trains above this read red on the card: a Metrorail set should not be doing it. */
export const SPEED_ALERT_KMH = 65;

/** "KEMPTON PARK STATION" -> "Kempton Park". */
export function stationTitleCase(name) {
    const base = String(name || '').replace(/\s+STATION$/i, '').trim();
    if (!base) return '';
    return base.toLowerCase().replace(/(^|[\s\-'’(/])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
}

/**
 * Honest position line.
 * Last seen at Mears, last seen approaching Mears, or last seen after Mears.
 */
export function trackingLastSeenLine(place, pingAt) {
    const raw = String(place || '').trim();
    const placed = raw.match(/^(approaching|at|after)\s+(.+)$/i);
    if (placed) {
        const station = stationTitleCase(placed[2]);
        return formatLastSeenWithPingClock(`${placed[1].toLowerCase()} ${station}`, pingAt);
    }
    if (!raw || /^on the route$/i.test(raw)) return formatLastSeenWithPingClock('on the route', pingAt);
    return formatLastSeenWithPingClock(`near ${stationTitleCase(raw)}`, pingAt);
}

/** Card copy spells the unit: "47 minutes late". */
function trackingTimetableLabel(deviation) {
    const raw = formatDeviationLabel(deviation);
    if (!raw) return '';
    return raw.replace(/\b1 min\b/g, '1 minute').replace(/\b(\d+) min\b/g, '$1 minutes');
}

/** "Pretoria → Koedoespoort" from the train's own stop list. */
function trackingRouteLine(trainId, routeId, destination) {
    const stops = findStopsForTrain(String(trainId || ''), routeId ? { routeId } : undefined).stops || [];
    const origin = stationTitleCase(stops[0]?.station);
    const dest = stationTitleCase(trainTerminusName(trainId, destination) || stops[stops.length - 1]?.station);
    if (origin && dest && origin !== dest) return `${origin} → ${dest}`;
    if (dest) return `To ${dest}`;
    return '';
}

function secondsOfDay(ms) {
    const d = new Date(Number(ms) || Date.now());
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}

function trainStatusCopy(status, mine) {
    if (status === TRAIN_STATUS.CANCELLED) {
        return mine ? 'You marked this train as cancelled.' : 'The rider on board says this train was cancelled.';
    }
    if (status === TRAIN_STATUS.STUCK) {
        return mine ? 'You marked this train as stuck. Riders can see it.' : 'The rider on board says this train is stuck here.';
    }
    return '';
}

function setTrackingVoteRow({ show, routeId, sharerDeviceId, up, down }) {
    const row = document.getElementById('map-tracking-votes');
    if (!row) return;
    row.classList.toggle('hidden', !show);
    if (!show) return;
    row.dataset.routeId = String(routeId || '');
    row.dataset.sharer = String(sharerDeviceId || '');
    const mine = routeId && sharerDeviceId ? myRideVote(routeId, sharerDeviceId) : 0;
    setTrackingText('map-tracking-vote-up-count', String(up || 0));
    setTrackingText('map-tracking-vote-down-count', String(down || 0));
    const upBtn = document.getElementById('map-tracking-vote-up');
    const downBtn = document.getElementById('map-tracking-vote-down');
    upBtn?.classList.toggle('nt-vote-on', mine === 1);
    upBtn?.setAttribute('aria-pressed', mine === 1 ? 'true' : 'false');
    downBtn?.classList.toggle('nt-vote-on', mine === -1);
    downBtn?.setAttribute('aria-pressed', mine === -1 ? 'true' : 'false');
}

function setTrackingText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

/** State lives on the pill. The train number stays neutral. */
function paintTrackingTitleTone(stateLabel) {
    const titleEl = document.getElementById('map-tracking-title');
    if (titleEl) {
        ['text-green-700', 'dark:text-green-300', 'text-gray-500', 'dark:text-gray-300', 'text-amber-800', 'dark:text-amber-200', 'text-red-700', 'dark:text-red-300'].forEach((name) => {
            titleEl.classList.remove(name);
        });
        titleEl.classList.add('text-gray-900', 'dark:text-white');
    }
    const pill = document.getElementById('map-tracking-state');
    if (!pill) return;
    pill.textContent = stateLabel || 'Stationary';
    const tone = stateLabel === 'Cancelled'
        ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
        : stateLabel === 'Moving'
            ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200'
            : (stateLabel === 'Paused' || stateLabel === 'GPS lost' || stateLabel === 'Stuck')
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200';
    pill.className = `inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${tone}`;
}

/**
 * What the card says. A fresh fix at 0 km/h is Stationary.
 * Paused is only a held share. A missing fix is GPS lost.
 */
export function trackingDisplayState({ cancelled, stuck, trackingState, pauseReason, pingAt, speedKmh }) {
    if (cancelled) return 'Cancelled';
    if (stuck) return 'Stuck';
    const state = String(trackingState || '');
    const reason = String(pauseReason || '');
    const stale = !Number(pingAt) || (Date.now() - Number(pingAt)) >= Math.max(RIDE_COAST_MAX_MS, RIDE_GPS_STALE_MS);
    if (state === 'paused' && reason !== 'staleGps') return 'Paused';
    if (stale || reason === 'staleGps') return 'GPS lost';
    if (speedKmh != null && speedKmh >= 5) return 'Moving';
    return 'Stationary';
}

function gpsSignalWord(accuracy, stale) {
    if (stale || !Number.isFinite(Number(accuracy))) return 'Lost';
    const metres = Number(accuracy);
    if (metres <= 30) return 'Good';
    if (metres <= 80) return 'Fair';
    return 'Weak';
}

function formatStopClock(seconds) {
    if (!Number.isFinite(Number(seconds))) return '';
    const sec = ((Number(seconds) % 86400) + 86400) % 86400;
    const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    return `${hh}:${mm}`;
}

function trackingNextStop(stops, progress, stationary) {
    if (!stops?.length || !Number.isFinite(Number(progress))) return null;
    const position = journeyPositionDetail(stops, Number(progress), { stationary: !!stationary });
    if (!position) return null;
    const arrived = position.kind === 'at' && position.index >= stops.length - 1;
    let stop = null;
    if (position.kind === 'approaching') stop = stops[position.index];
    else if (position.kind === 'after') stop = stops[Math.min(stops.length - 1, position.index + 1)];
    else if (position.kind === 'at' && position.index < stops.length - 1) stop = stops[position.index + 1];
    else stop = stops[position.index];
    return {
        arrived,
        name: stationTitleCase(stop?.station || position.station),
        due: Number.isFinite(Number(stop?.seconds)) ? Number(stop.seconds) : NaN,
    };
}

function paintTrackingRoute(stops, progress) {
    const host = document.getElementById('map-tracking-route');
    if (!host) return;
    if (!stops || stops.length < 2 || !Number.isFinite(Number(progress))) {
        host.innerHTML = '';
        host.classList.add('hidden');
        return;
    }
    const count = stops.length;
    const bounded = Math.max(0, Math.min(count - 1, Number(progress)));
    const pct = Math.max(0, Math.min(100, (bounded / (count - 1)) * 100));
    const hop = Math.min(count - 2, Math.floor(bounded));
    const nextIdx = Math.min(count - 1, hop + 1);
    const detail = journeyPositionDetail(stops, bounded);
    const hereName = stationTitleCase(detail?.station || stops[hop]?.station);
    const nextName = stationTitleCase(stops[nextIdx]?.station);
    const picked = [];
    const seen = new Set();
    [0, hop, nextIdx, count - 1].forEach((idx) => {
        if (seen.has(idx)) return;
        seen.add(idx);
        const name = stationTitleCase(stops[idx]?.station);
        if (name) picked.push({ name, next: name === nextName && idx === nextIdx });
    });
    const labels = picked.map((item, idx) => {
        const align = idx === 0 ? 'text-left' : (idx === picked.length - 1 ? 'text-right' : 'text-center');
        const tone = item.next
            ? 'text-blue-700 dark:text-blue-300'
            : 'text-gray-500 dark:text-gray-400';
        return `<span class="min-w-0 flex-1 truncate ${align} ${tone}">${escapeHTML(item.name)}</span>`;
    }).join('');
    let caption = '';
    if (detail?.kind === 'at') caption = `At ${hereName}`;
    else if (detail?.kind === 'approaching') caption = `Approaching ${hereName}`;
    else if (detail?.kind === 'after' && nextName && nextName !== hereName) caption = `After ${hereName}, toward ${nextName}`;
    else if (hereName) caption = hereName;
    host.classList.remove('hidden');
    host.innerHTML = `
        <p class="mb-1.5 text-[11px] font-semibold text-gray-700 dark:text-gray-200">${escapeHTML(caption)}</p>
        <div class="relative mx-1.5 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700">
            <div class="absolute inset-y-0 left-0 rounded-full bg-blue-600" style="width:${pct.toFixed(1)}%"></div>
            <span class="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow dark:border-gray-900" style="left:${pct.toFixed(1)}%"></span>
        </div>
        <div class="mt-2 flex items-start justify-between gap-2 text-[10px] font-semibold">${labels}</div>`;
}

function firstFiniteMetric(...vals) {
    for (const v of vals) {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
    }
    return NaN;
}

function trackingIsPaused(active, marker = null, pingAt = 0) {
    if ((marker?.trackingState || active?.trackingState) === 'paused') return true;
    const t = Number(pingAt || 0);
    return !!(active?.trainId) && (!t || (Date.now() - t) >= Math.max(RIDE_COAST_MAX_MS, RIDE_GPS_STALE_MS));
}

function readMapOverlayPos(key) {
    try {
        const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) return saved;
    } catch { /* ignore */ }
    return null;
}

function resetTrackingCardDock() {
    const card = document.getElementById('map-tracking-card');
    if (!card) return;
    card.style.left = '';
    card.style.top = '';
    card.style.right = '';
    card.style.bottom = '';
    card.style.width = '';
    card.style.marginLeft = '';
    card.style.marginRight = '';
    card.style.transform = '';
}

function applyTrackingCardPos() {
    resetTrackingCardDock();
}

function positionTrackingCardFromPill() {
    resetTrackingCardDock();
}

function paintSharePill(active, paused) {
    const restore = document.getElementById('map-tracking-restore');
    if (!restore) return;
    const live = !!(active?.trainId) && !paused;
    restore.classList.toggle('bg-emerald-600', live);
    restore.classList.toggle('bg-gray-900/95', !live);
}

function setTrackingOwnerChrome(mine) {
    ['map-tracking-stop', 'map-tracking-toggle', 'map-tracking-share', 'map-tracking-refresh'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle('hidden', !mine);
        if (mine) {
            el.removeAttribute('hidden');
        } else {
            el.setAttribute('hidden', '');
        }
    });
}

function hideTrackingDetailsCard() {
    import('./ride-pings.js').then((ride) => {
        const active = ride.getActiveShare?.();
        trackingCardMode = (active?.trainId || viewedTrain?.trainId) ? 'minimized' : 'dismissed';
        const own = active
            ? (ride.getCachedRidePings?.(active.routeId) || []).find((p) => p.deviceId === getDeviceId())
            : null;
        renderTrackingStatusCard(active, own || null);
    }).catch(() => {});
}

function renderTrackingStatusCard(active, marker = null) {
    const card = document.getElementById('map-tracking-card');
    const restore = document.getElementById('map-tracking-restore');
    if (!card || !restore) return;
    const subject = viewedTrain?.trainId
        ? { ...(viewedTrain.ping || {}), trainId: viewedTrain.trainId, destination: viewedTrain.ping?.destination || viewedTrain.destination, n: viewedTrain.n }
        : active;
    const subjectMarker = viewedTrain?.trainId ? (viewedTrain.ping || marker) : marker;
    const mine = !viewedTrain?.trainId || !!viewedTrain.mine || !!(active?.trainId && String(active.trainId) === String(subject?.trainId));
    if (!subject?.trainId && !active?.trainId) {
        card.classList.add('hidden');
        restore.classList.add('hidden');
        return;
    }
    if (!subject?.trainId) {
        card.classList.add('hidden');
        restore.classList.add('hidden');
        return;
    }
    const pingAt = gpsPingSuccessAt({
        ...(active || {}),
        ...(subject || {}),
        ...(subjectMarker || {}),
        fixAt: subjectMarker?.fixAt || subject?.fixAt || active?.fixAt,
        acceptedAt: subjectMarker?.acceptedAt || subject?.acceptedAt || active?.acceptedAt,
        lastPingAt: subjectMarker?.lastPingAt || subject?.lastPingAt || active?.lastPingAt,
        at: subjectMarker?.at || subject?.at || active?.at,
    }) || (mine && Number(lastCoords?.t)) || 0;
    const paused = trackingIsPaused(subject, subjectMarker, pingAt);
    let bearing = NaN;
    const liveFix = mine ? (peekLastGeoFix() || lastCoords) : null;
    const liveSpeed = mine ? firstFiniteMetric(liveFix?.speedMps, lastCoords?.speedMps, peekMotionFusion().speedMps) : NaN;
    const pingSpeed = firstFiniteMetric(
        fusedSpeedFromPing(subjectMarker, NaN),
        fusedSpeedFromPing(subject, NaN),
        subjectMarker?.speedMps,
        subject.speedMps,
        mine ? active?.speedMps : NaN,
    );
    const speed = trustedDisplaySpeedMps({
        speedMps: mine && Number.isFinite(liveSpeed) ? liveSpeed : pingSpeed,
        stationary: !!(liveFix?.stationary || lastCoords?.stationary || subjectMarker?.stationary || subject.stationary)
            || readPingMotionClass(subjectMarker) === 'still'
            || readPingMotionClass(subject) === 'still',
    });
    const accuracy = firstFiniteMetric(
        subjectMarker?.accuracy,
        subject.accuracy,
        mine ? active?.accuracy : NaN,
        mine ? lastCoords?.accuracy : NaN,
    );
    const railM = firstFiniteMetric(
        subjectMarker?.railDistanceM,
        subject.railDistanceM,
        mine ? active?.railDistanceM : NaN,
        (subjectMarker?.onRails || subject.onRails) ? 0 : NaN,
    );
    let place = subjectMarker?.lastSeenLabel || subject.lastSeenLabel || subject.station || 'on the route';
    const speedKmh = Number.isFinite(speed) ? Math.round(Math.max(0, speed) * 3.6) : null;
    const speedLabel = speedKmh != null ? `${speedKmh} km/h` : 'Unknown';
    const trainId = String(subject.trainId || '').trim();
    const subjectRouteId = viewedTrain?.routeId || subjectMarker?.routeId || subject.routeId || active?.routeId || $currentRouteId.get();
    const owner = mine && !!active?.trainId && String(active.trainId) === String(subject.trainId);
    const trainStatus = subjectMarker?.trainStatus || subject.trainStatus || (owner ? active?.trainStatus : '') || '';
    const stuck = trainStatus === TRAIN_STATUS.STUCK;
    const cancelled = trainStatus === TRAIN_STATUS.CANCELLED;
    const pauseReason = subjectMarker?.pauseReason || subject.pauseReason || (owner ? active?.pauseReason : '') || '';
    const trackingState = subjectMarker?.trackingState || subject.trackingState || (owner ? active?.trackingState : '') || '';
    const stateLabel = trackingDisplayState({
        cancelled,
        stuck,
        trackingState,
        pauseReason,
        pingAt,
        speedKmh,
    });
    card.setAttribute('data-nt-track-state', stateLabel);
    setTrackingText('map-tracking-title', trainId ? `Train ${trainId}` : 'Tracking train');
    paintTrackingTitleTone(stateLabel);
    setTrackingText('map-tracking-dest', trackingRouteLine(trainId, subjectRouteId, subject.destination));
    setTrackingText('map-tracking-toward', '');
    document.getElementById('map-tracking-toward')?.classList.add('hidden');
    const stops = trainId
        ? (findStopsForTrain(trainId, subjectRouteId ? { routeId: subjectRouteId } : undefined).stops || [])
        : [];
    let progress = subjectMarker?.projectedProgress ?? subject.projectedProgress;
    if (owner && stops.length >= 2) {
        const fix = peekLastGeoFix() || lastCoords;
        const fixLat = Number(fix?.lat);
        const fixLng = Number(fix?.lng ?? fix?.lon);
        if (Number.isFinite(fixLat) && Number.isFinite(fixLng)) {
            const live = progressAlongStopsDetailed(fixLat, fixLng, stops, $globalStationIndex.get() || {});
            // Only trust a fix that is actually on this train's stops. A phone
            // in town must not drag the card back to the origin.
            if (live && Number.isFinite(live.progress) && live.distanceM <= 400) {
                progress = live.progress;
                const livePlace = journeyPositionDetail(stops, live.progress, {
                    stationIndex: $globalStationIndex.get() || {},
                    stationary: speedKmh != null && speedKmh < 5,
                });
                if (livePlace?.label) place = livePlace.label;
            }
        }
    }
    const journeyH = journeyHeadingAtProgress(subject.trainId, progress);
    bearing = firstFiniteMetric(
        subjectMarker?.bearing,
        subject.bearing,
        journeyH,
        fusedHeadingFromPing(subjectMarker),
        fusedHeadingFromPing(subject),
    );
    setTrackingText('map-tracking-last-seen', trackingLastSeenLine(place, pingAt));
    const reasonEl = document.getElementById('map-tracking-reason');
    if (reasonEl) {
        const reason = trainStatusCopy(trainStatus, owner)
            || (stateLabel === 'Paused' ? (pauseReasonCopy(pauseReason, owner) || 'Paused.') : '')
            || (stateLabel === 'GPS lost' ? (pauseReasonCopy(pauseReason || 'staleGps', owner) || '') : '');
        reasonEl.textContent = reason;
        reasonEl.classList.toggle('hidden', !reason);
    }
    const standing = speedKmh != null && speedKmh < 5;
    paintTrackingRoute(stops, progress);
    const nextStop = trackingNextStop(stops, progress, standing);
    const nextKicker = document.getElementById('map-tracking-next-kicker');
    const dueEl = document.getElementById('map-tracking-due');
    if (nextStop?.name) {
        if (nextKicker) nextKicker.textContent = nextStop.arrived ? 'Arrived' : 'Next stop';
        setTrackingText('map-tracking-next', nextStop.name);
        const due = formatStopClock(nextStop.due);
        if (dueEl) {
            dueEl.textContent = due ? `Timetable ${due}` : '';
            dueEl.classList.toggle('hidden', !due);
            if (due) dueEl.removeAttribute('hidden');
            else dueEl.setAttribute('hidden', '');
        }
    } else {
        if (nextKicker) nextKicker.textContent = 'Where it is';
        const placed = String(place || '').trim().match(/^(approaching|at|after)\s+(.+)$/i);
        setTrackingText('map-tracking-next', stationTitleCase(placed ? placed[2] : '') || 'On the route');
        if (dueEl) {
            dueEl.textContent = '';
            dueEl.classList.add('hidden');
            dueEl.setAttribute('hidden', '');
        }
    }
    // Timetable chip: compare the projected position with today's column,
    // interpolating the clock between stations (see timetableDeviation).
    const timingEl = document.getElementById('map-tracking-timing');
    if (timingEl) {
        let timing = '';
        let late = false;
        let early = false;
        if (trainId && Number.isFinite(Number(progress)) && pingAt && stops.length >= 2) {
            const deviation = timetableDeviation(stops, Number(progress), secondsOfDay(pingAt), { stationary: standing });
            timing = trackingTimetableLabel(deviation);
            late = !!deviation && deviation.seconds > 90;
            early = !!deviation && deviation.seconds < -90;
        }
        const known = !!timing;
        timingEl.textContent = timing || 'Not yet';
        timingEl.dataset.trainId = trainId;
        timingEl.dataset.routeId = subjectRouteId || '';
        timingEl.classList.remove('hidden');
        timingEl.removeAttribute('hidden');
        timingEl.classList.toggle('text-red-700', known && late);
        timingEl.classList.toggle('dark:text-red-300', known && late);
        timingEl.classList.toggle('text-blue-700', known && early);
        timingEl.classList.toggle('dark:text-blue-300', known && early);
        timingEl.classList.toggle('text-green-700', known && !late && !early);
        timingEl.classList.toggle('dark:text-green-300', known && !late && !early);
        timingEl.classList.toggle('text-gray-900', !known);
        timingEl.classList.toggle('dark:text-white', !known);
        const timetableLabel = document.getElementById('map-tracking-timetable-label');
        timetableLabel?.classList.toggle('hidden', !timing);
        if (timing) timetableLabel?.removeAttribute('hidden');
        else timetableLabel?.setAttribute('hidden', '');
    }
    setTrackingText('map-tracking-speed', speedLabel);
    const speedEl = document.getElementById('map-tracking-speed');
    const fast = speedKmh != null && speedKmh > SPEED_ALERT_KMH;
    speedEl?.classList.toggle('text-red-600', fast);
    speedEl?.classList.toggle('dark:text-red-400', fast);
    speedEl?.classList.toggle('text-gray-900', !fast);
    speedEl?.classList.toggle('dark:text-white', !fast);
    setTrackingText('map-tracking-heading', trackingHeadingLabel(bearing));
    setTrackingText('map-tracking-gps', formatGpsPingAge(pingAt));
    document.getElementById('map-tracking-gps')?.setAttribute('data-nt-gps-at', pingAt ? String(pingAt) : '');
    document.getElementById('map-tracking-last-seen')?.setAttribute('data-nt-last-place', place || '');
    const railEl = document.getElementById('map-tracking-rail');
    const railFar = Number.isFinite(railM) && railM >= RIDE_OFFTRACK_HARD_M;
    const railText = Number.isFinite(railM)
        ? `${railFar ? 'Off the line' : 'On the line'} · ${trackingDistanceLabel(railM)}`
        : '';
    setTrackingText('map-tracking-rail', railText);
    railEl?.classList.toggle('hidden', !owner || !railText);
    railEl?.classList.toggle('text-red-600', railFar);
    railEl?.classList.toggle('dark:text-red-400', railFar);
    railEl?.classList.toggle('text-gray-500', !railFar);
    railEl?.classList.toggle('dark:text-gray-400', !railFar);
    const signal = gpsSignalWord(accuracy, stateLabel === 'GPS lost');
    setTrackingText('map-tracking-accuracy', Number.isFinite(accuracy) ? `${signal} · ±${Math.round(accuracy)} m` : signal);
    setTrackingText('map-tracking-count', String(Math.max(1, Number(subjectMarker?.n || subject.n) || 1)));
    const showDiag = owner && isAdminAuthed();
    document.getElementById('map-tracking-warning')?.classList.toggle('hidden', !showDiag || !subject.directionWarning);
    setTrackingText('map-tracking-restore-label', `${trainHeadboardTitle(subject.trainId, subject.destination)} · ${stateLabel.toLowerCase()}`);
    const toggle = document.getElementById('map-tracking-toggle');
    if (toggle) {
        toggle.textContent = paused ? 'Restart' : 'Pause';
        toggle.setAttribute('aria-label', paused ? 'Restart sharing' : 'Pause sharing');
    }
    card.classList.toggle('nt-tracking-viewer', !owner);
    card.setAttribute('aria-label', owner ? 'Your train tracking status' : 'This shared train');
    setTrackingOwnerChrome(owner);
    const joinBtn = document.getElementById('map-tracking-join');
    const showJoin = !owner && !!trainId && !cancelled;
    if (joinBtn) {
        joinBtn.classList.toggle('hidden', !showJoin);
        if (showJoin) joinBtn.removeAttribute('hidden');
        else joinBtn.setAttribute('hidden', '');
        joinBtn.textContent = trainId ? `Join train ${trainId}` : 'Join this share';
    }
    // Community trust: anyone watching someone else's train can say whether it
    // is where the map shows it. The sharer never votes on their own share.
    const sharerDeviceId = subjectMarker?.deviceId || subject.deviceId || '';
    const tally = sharerDeviceId && subjectRouteId
        ? rideVoteTally(getRideVotesForSharer(subjectRouteId, sharerDeviceId), { sharerDeviceId })
        : { up: Number(subjectMarker?.voteUp) || 0, down: Number(subjectMarker?.voteDown) || 0 };
    setTrackingVoteRow({
        show: !owner && !!sharerDeviceId && sharerDeviceId !== getDeviceId() && !cancelled,
        routeId: subjectRouteId,
        sharerDeviceId,
        up: tally.up,
        down: tally.down,
    });
    card.classList.toggle('hidden', trackingCardMode !== 'expanded');
    restore.classList.toggle('hidden', trackingCardMode !== 'minimized' || !subject?.trainId);
    paintSharePill(active, active ? trackingIsPaused(active, marker, gpsPingSuccessAt({ ...(active || {}), ...(marker || {}) })) : true);
}

export function showTrackingStatusCard(opts = {}) {
    if (opts.viewed?.trainId) viewedTrain = opts.viewed;
    else if (!opts.keepViewed) viewedTrain = null;
    trackingCardMode = 'expanded';
    import('./ride-pings.js').then((ride) => {
        const active = ride.getActiveShare?.();
        const trainId = viewedTrain?.trainId || active?.trainId;
        const routeId = viewedTrain?.routeId || active?.routeId;
        const trainPings = trainId
            ? (ride.getCachedRidePings?.(routeId) || []).filter((p) => String(p.trainId || '') === String(trainId))
            : [];
        const own = trainPings.find((p) => p.deviceId === getDeviceId());
        const marker = viewedTrain?.ping
            ? { ...viewedTrain.ping, n: viewedTrain.n || trainPings.length || 1 }
            : (own ? { ...own, n: trainPings.length || 1 } : null);
        renderTrackingStatusCard(active, marker);
        requestAnimationFrame(() => applyTrackingCardPos());
    }).catch(() => {});
}

function nowSeconds() {
    const t = (typeof window !== 'undefined' && window.currentTime) ? window.currentTime : currentTime;
    return timeToSeconds(t || '00:00:00');
}

/**
 * Always load map.html. Extensionless `/map` is a document navigation that
 * Workbox used to serve as index.html (second header + bottom bar in the tab).
 * map.html is denylisted from navigateFallback, including on older SWs.
 */
function mapFrameSrc() {
    const frame = frameEl();
    const raw = frame?.getAttribute('data-map-src') || `${withBase('/map.html')}?embed=1`;
    let src = String(raw);
    if (!/\/map\.html(\?|$|#)/.test(src)) {
        src = src.replace(/\/map(\?|$|#)/, '/map.html$1');
    }
    if (!/[?&]v=/.test(src)) {
        src += (src.includes('?') ? '&' : '?') + `v=${encodeURIComponent(APP_VERSION)}`;
    }
    const region = $userRegion.get() || 'GP';
    if (!/[?&]region=/.test(src)) {
        src += `&region=${encodeURIComponent(region)}`;
    } else {
        src = src.replace(/([?&]region=)[^&]*/i, `$1${encodeURIComponent(region)}`);
    }
    return src;
}

let frameWatchdog = 0;

function showFrameFallback(kind = 'generic') {
    document.getElementById('map-tab-placeholder')?.classList.add('hidden');
    const fallback = document.getElementById('map-tab-fallback');
    fallback?.classList.remove('hidden');
    const title = fallback?.querySelector('[data-fallback-title]');
    const body = fallback?.querySelector('[data-fallback-body]');
    const offline = kind === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (title) title.textContent = offline ? 'Map isn’t available offline' : 'Map didn’t load';
    if (body) {
        body.textContent = offline
            ? 'This phone does not have a saved copy of this map yet. Open the map once while you are online, or stay on the live board until you have a stronger signal.'
            : 'The map could not be opened. Reload it when you have a signal, or open the full map in a new tab.';
    }
    setStatus(offline ? 'Map needs a saved copy' : 'Map didn’t load');
}

function armFrameWatchdog() {
    if (frameWatchdog) clearTimeout(frameWatchdog);
    const wait = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 2500 : 8000;
    frameWatchdog = setTimeout(() => {
        if (!frameLoaded) showFrameFallback(navigator.onLine === false ? 'offline' : 'generic');
    }, wait);
}

function ensureFrameSrc(force = false) {
    const frame = frameEl();
    if (!frame) return;
    if (force || !frame.getAttribute('src')) {
        frameLoaded = false;
        document.getElementById('map-tab-fallback')?.classList.add('hidden');
        document.getElementById('map-tab-placeholder')?.classList.add('hidden');
        // Cache-bust on retry so a cached redirect chain isn't replayed.
        const src = force ? `${mapFrameSrc()}&r=${Date.now()}` : mapFrameSrc();
        frame.setAttribute('src', src);
        armFrameWatchdog();
    }
}

function exposeEmbedBridge() {
    if (typeof window === 'undefined') return;
    window.__ntMapTabEmbed = true;
    // Do not set __ntCloseInAppSheet here. map.html treats that flag as “I am the
    // sidenav full-screen sheet” and would open #nt-inapp-sheet over this tab.
}

function postToMap(payload) {
    const frame = frameEl();
    try {
        frame?.contentWindow?.postMessage(payload, '*');
    } catch { /* ignore */ }
}

/** Coords for a station name from the global index (keys are display names). */
function stationCoords(name) {
    const index = $globalStationIndex.get() || {};
    if (!name) return null;
    const direct = index[name];
    if (direct && typeof direct.lat === 'number') return direct;
    const target = normalizeStationName(name);
    for (const [key, value] of Object.entries(index)) {
        if (value && typeof value.lat === 'number' && normalizeStationName(key) === target) return value;
    }
    return null;
}

/**
 * Does the rider's position agree with where this train should be?
 * Returns km to the train's expected station, or null when we can't tell.
 */
function distanceToExpectedStation(candidate, coords) {
    if (!coords || typeof coords.lat !== 'number') return null;
    const st = stationCoords(candidate.station);
    if (!st) return null;
    return getDistanceFromLatLonInKm(coords.lat, coords.lng, st.lat, st.lon);
}

function haversineM(a, b) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lng - a.lng);
    const x =
        Math.sin(dLat / 2) ** 2
        + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
}

function nearestStationMeters(lat, lng) {
    const index = $globalStationIndex.get() || {};
    let best = Infinity;
    Object.values(index).forEach((st) => {
        if (!st || typeof st.lat !== 'number') return;
        const d = getDistanceFromLatLonInKm(lat, lng, st.lat, st.lon) * 1000;
        if (d < best) best = d;
    });
    return Number.isFinite(best) ? best : null;
}

function setVetProgress(pct, label) {
    const bar = document.getElementById('map-vet-bar');
    const wrap = document.getElementById('map-vet-progress');
    const text = document.getElementById('map-vet-label');
    wrap?.classList.remove('hidden');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (text && label) text.textContent = label;
}

function hideVetProgress() {
    document.getElementById('map-vet-progress')?.classList.add('hidden');
}

function sampleFromFix(fix) {
    if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return null;
    return {
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        speed: fix.speedMps,
        heading: fix.heading,
        t: Number.isFinite(fix.t) ? fix.t : Date.now(),
    };
}

function sampleGpsFor(ms, onTick, stopWhen) {
    return new Promise((resolve, reject) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            reject(new Error('Location isn’t available on this device.'));
            return;
        }
        const samples = [];
        const started = Date.now();
        let settled = false;
        let unsub = () => {};
        const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            clearInterval(poll);
            try { unsub(); } catch { /* ignore */ }
            releaseGeoWatch('sample');
            resolve(samples);
        };
        const pushSample = (fix) => {
            if (settled) return;
            const sample = sampleFromFix(fix);
            if (!sample) return;
            const prev = samples[samples.length - 1];
            if (prev && prev.t === sample.t && prev.lat === sample.lat && prev.lng === sample.lng) return;
            samples.push(sample);
            const pct = Math.min(100, ((Date.now() - started) / ms) * 100);
            onTick?.(samples, pct);
            if (typeof stopWhen === 'function' && stopWhen(samples)) finish();
        };
        const timer = setTimeout(finish, ms);
        const poll = setInterval(() => {
            if (typeof stopWhen === 'function' && stopWhen(samples)) finish();
        }, 250);
        const seed = peekLastGeoFix() || lastCoords;
        acquireGeoWatch('sample');
        unsub = subscribeGeoFix(pushSample);
        if (seed) pushSample(seed);
    });
}

async function vetLocationSamples(samples) {
    if (!samples.length) return { ok: false, message: 'Couldn’t get a GPS fix. Try again outdoors.' };
    const first = samples[0];
    const last = samples[samples.length - 1];
    const displacement = haversineM(first, last);
    const dt = Math.max(1, (last.t - first.t) / 1000);
    const speedMps = typeof last.speed === 'number' && last.speed >= 0
        ? last.speed
        : displacement / dt;
    const speedKmh = speedMps * 3.6;
    if (speedKmh > HIGHWAY_KMH) {
        return { ok: false, message: 'That speed doesn’t look like a train.' };
    }
    for (let i = 1; i < samples.length; i++) {
        const d = haversineM(samples[i - 1], samples[i]);
        const s = Math.max(0.2, (samples[i].t - samples[i - 1].t) / 1000);
        if (d / s > 50) {
            return { ok: false, message: 'GPS jumped - try again near the tracks.' };
        }
    }

    const region = $userRegion.get() || 'GP';
    let snap = null;
    try {
        const { snapToRail } = await import('./rail-tracks.js');
        snap = await snapToRail(last.lat, last.lng, region, 400);
    } catch { /* tracks optional */ }

    const nearStation = nearestStationMeters(last.lat, last.lng);
    const atPlatform = nearStation != null && nearStation < STATION_NEAR_M;
    if (snap && snap.distanceM != null && snap.distanceM > TRACK_MAX_M && !atPlatform) {
        return { ok: false, message: 'You need to be near the railway to contribute.' };
    }

    const isMoving = displacement >= MOVE_MIN_M;
    if (!isMoving && !atPlatform && !(snap && snap.distanceM <= TRACK_MAX_M)) {
        return { ok: false, message: 'Stand at a station, or contribute while the train is moving.' };
    }

    let heading = last.heading;
    if ((heading == null || Number.isNaN(heading)) && samples.length >= 2) {
        heading = (Math.atan2(last.lng - first.lng, last.lat - first.lat) * 180) / Math.PI;
    }

    const lat = snap?.ok ? snap.lat : last.lat;
    const lng = snap?.ok ? snap.lon : last.lng;
    lastCoords = { lat, lng, accuracy: last.accuracy };
    return {
        ok: true,
        lat,
        lng,
        heading: typeof heading === 'number' ? heading : null,
        speedMps,
        isMoving,
        atPlatform,
        trackM: snap?.distanceM ?? null,
    };
}

let lastVet = null;

/**
 * 30s foreground sample → snap to track / station. Used before contribute or join.
 */
export async function runContributeVet() {
    if (lastVet && Date.now() - lastVet.at < 60000 && lastVet.result?.ok) {
        return lastVet.result;
    }
    document.getElementById('map-contribute-sheet')?.classList.remove('hidden');
    setStatus('Checking you’re on the railway… 30s');
    setVetProgress(0, 'Hold still or stay on the train - 30 seconds');
    try {
        const samples = await sampleGpsFor(VET_WINDOW_MS, (_s, pct) => {
            const left = Math.max(0, Math.ceil((100 - pct) / 100 * 30));
            setVetProgress(pct, `Checking location… ${left}s`);
            setStatus(`Checking you’re genuine… ${left}s`);
        });
        const vet = await vetLocationSamples(samples);
        hideVetProgress();
        lastVet = { at: Date.now(), result: vet };
        if (!vet.ok) {
            setStatus(vet.message);
            showToast(vet.message, 'error');
        }
        return vet;
    } catch (e) {
        hideVetProgress();
        const msg = e?.code === 1
            ? 'Location permission denied'
            : (e?.message || 'Couldn’t get location');
        setStatus(msg);
        showToast(msg, 'error');
        return { ok: false, message: msg };
    }
}

function pause(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

const ONBOARD_SAMPLE_MS = 8000;

/**
 * I’m on it: start GPS immediately and narrate checks in a dismissable toast.
 * Does not re-check scheduled time — the board already windows reports.
 */
export async function runOnboardToastVet(trainId) {
    openShareChecks(trainId);
    const token = shareChecksToken;
    setShareStatus('Reading this train’s line…');
    const beat = setInterval(() => {
        if (token !== shareChecksToken) {
            clearInterval(beat);
            return;
        }
        const status = document.getElementById('nt-share-checks-status');
        if (status && status.textContent === 'Starting checks…') {
            setShareStatus('Reading this train’s line…');
        }
    }, 800);
    try {
    const imported = await Promise.race([
        import('./train-ghosts.js'),
        pause(12000).then(() => null),
    ]);
    if (!imported || token !== shareChecksToken) {
        if (token === shareChecksToken) {
            addShareCheck('Rail geometry', 'The rail line did not finish loading.', 'fail');
            setShareOutcome('The checks took too long. Try again.', 'fail');
            setShareChecksMode('fail');
        }
        return { ok: false, message: 'The checks took too long. Try again.' };
    }
    const {
        routeHasStationCoords,
        expectedPosition,
        ghostHeadingDeg,
        headingAgrees,
        journeyHeadingDeg,
        railPathForTrain,
        scoreFixToRailPath,
        TRAIN_TRACKER_MAX_M,
        NO_COORDS_MESSAGE,
    } = imported;
    const routeId = $currentRouteId.get();
    const region = $userRegion.get() || 'GP';
    const motionPromise = requestMotionPermission();
    const pathState = { path: null, done: false };
    let abandonSamples = false;
    let checksClosed = false;
    const pathPromise = railPathForTrain(trainId, { routeId, region })
        .then((path) => {
            pathState.path = Array.isArray(path) ? path : [];
            pathState.done = true;
            return pathState.path;
        })
        .catch(() => {
            pathState.path = [];
            pathState.done = true;
            return [];
        });
    const samplesAreFar = (list) => {
        if (!pathState.done || !pathState.path?.length || !list?.length) return false;
        const fix = list[list.length - 1];
        const metres = scoreFixToRailPath(fix.lat, fix.lng, pathState.path)?.distanceM;
        const near = nearestStationMeters(fix.lat, fix.lng);
        const atPlatform = near != null && near < STATION_NEAR_M;
        return Number.isFinite(metres) && metres > TRACK_MAX_M && !atPlatform;
    };
    const samplesPromise = sampleGpsFor(ONBOARD_SAMPLE_MS, (list) => {
        if (checksClosed || token !== shareChecksToken) return;
        const n = list.length;
        const noun = n === 1 ? 'fix' : 'fixes';
        setShareStatus(pathState.done
            ? `Checking your position… ${n} ${noun}`
            : (n ? `Reading this train’s line… ${n} GPS ${noun}` : 'Reading this train’s line…'));
    }, (list) => token !== shareChecksToken || abandonSamples || samplesAreFar(list));
    const fusionWarm = await motionPromise;
    addShareCheck(
        'Motion sensors',
        fusionWarm.sensorsLive || fusionWarm.permission === 'granted'
            ? 'Compass fills heading between GPS pings.'
            : (fusionWarm.permission === 'denied'
                ? 'Sensors blocked. Tracking still uses GPS.'
                : 'No motion sensors. Tracking still uses GPS.'),
        fusionWarm.sensorsLive || fusionWarm.permission === 'granted' || fusionWarm.permission === 'unknown'
            ? 'pass'
            : 'defer'
    );
    if (!routeHasStationCoords(routeId)) {
        abandonSamples = true;
        addShareCheck('Rail geometry', NO_COORDS_MESSAGE, 'fail');
        setShareDecision(NO_COORDS_MESSAGE, false);
        showToast(NO_COORDS_MESSAGE, 'info', 5000);
        return { ok: false, noCoords: true, message: NO_COORDS_MESSAGE };
    }

    addShareCheck('Rail geometry', `Stations are mapped for Train ${trainId}.`);
    setShareStatus('Checking your position…');
    let samples;
    try {
        samples = await Promise.race([
            samplesPromise,
            pause(12000).then(() => 'timeout'),
        ]);
    } catch (e) {
        const msg = e?.code === 1
            ? 'Location permission denied'
            : (e?.message || 'Couldn’t get location');
        addShareCheck('GPS samples', msg, 'fail');
        setShareDecision(msg, false);
        return { ok: false, message: msg };
    }
    if (samples === 'timeout' || token !== shareChecksToken) {
        checksClosed = true;
        abandonSamples = true;
        if (token === shareChecksToken) {
            addShareCheck('GPS samples', 'No GPS fix arrived.', 'fail');
            setShareOutcome('No GPS fix. Try again outdoors.', 'fail');
            setShareChecksMode('fail');
        }
        return { ok: false, message: 'No GPS fix. Try again outdoors.' };
    }
    if (!samples?.length) {
        const msg = 'No GPS fix. Try again outdoors.';
        addShareCheck('GPS samples', msg, 'fail');
        setShareDecision(msg, false);
        return { ok: false, message: msg };
    }
    if (!pathState.done) {
        setShareStatus('Still reading this train’s line…');
        await Promise.race([pathPromise, pause(4000)]);
    }
    if (!pathState.done) {
        const msg = 'The rail line did not finish loading. Try again.';
        addShareCheck('Selected train path', 'The rail line is still loading.', 'defer');
        const lastFix = samples?.[samples.length - 1];
        const near = lastFix ? nearestStationMeters(lastFix.lat, lastFix.lng) : null;
        if (near != null && near > 2500) {
            addShareCheck('Rail proximity', `${formatDistanceM(near)} from the nearest station.`, 'fail');
            setShareOutcome('You need to be near the railway to share this train.', 'fail');
            setShareChecksMode('fail');
            return { ok: false, message: 'You need to be near the railway to share this train.' };
        }
        setShareOutcome(msg, 'fail');
        setShareChecksMode('fail');
        return { ok: false, message: msg };
    }
    const railPath = pathState.path || [];
    if (!railPath.length) {
        addShareCheck(
            'Selected train path',
            'Using the painted corridor. This train’s stops could not be built.',
            'defer'
        );
    } else {
        addShareCheck('Selected train path', `Origin to terminus, ${railPath.length} rail points.`);
    }

    const first = samples[0];
    const last = samples[samples.length - 1];
    addShareCheck('GPS samples', `${samples.length} fixes. Accuracy ${Number.isFinite(last.accuracy) ? `±${Math.round(last.accuracy)} m` : 'unknown'}.`);
    const pathPoint = scoreFixToRailPath(last.lat, last.lng, railPath);
    const metres = pathPoint?.distanceM ?? Infinity;
    addShareCheck(
        'Distance to selected rail path',
        Number.isFinite(metres)
            ? `Closest rail point is ${formatDistanceM(metres)} away.`
            : 'Couldn’t measure distance to this path.',
        Number.isFinite(metres) ? 'pass' : 'fail'
    );
    const nearStation = nearestStationMeters(last.lat, last.lng);
    const atPlatform = nearStation != null && nearStation < STATION_NEAR_M;
    const onRails = metres <= TRACK_MAX_M || atPlatform;
    addShareCheck(
        'Rail proximity',
        atPlatform
            ? `Within ${formatDistanceM(nearStation)} of a platform.`
            : (onRails ? 'Close to this train’s path.' : `${formatDistanceM(metres)} from this train’s path.`),
        onRails ? 'pass' : 'fail'
    );

    const displacement = haversineM(first, last);
    const dt = Math.max(1, (last.t - first.t) / 1000);
    const hasGpsSpeed = typeof last.speed === 'number' && last.speed >= 0 && !Number.isNaN(last.speed);
    const derivedSpeed = displacement / dt;
    const hasDerivedSpeed = samples.length >= 2 && displacement >= MOVE_MIN_M;
    const fusion = peekMotionFusion();
    let speedMps = hasGpsSpeed ? last.speed : (hasDerivedSpeed ? derivedSpeed : null);
    if (speedMps == null && fusion.motionClass === 'ride' && Number.isFinite(fusion.speedMps) && fusion.speedMps >= 1.5) {
        speedMps = fusion.speedMps;
    }
    if (speedMps != null) {
        const kmh = Math.max(0, Math.round(speedMps * 3.6));
        addShareCheck('Movement', `About ${kmh} km/h over ${Math.round(displacement)} m.`);
    } else {
        addShareCheck('Movement', 'No reliable speed yet.', 'defer');
    }

    let heading = last.heading;
    if ((heading == null || Number.isNaN(heading)) && Number.isFinite(fusion.heading)) {
        heading = fusion.heading;
    }
    if ((heading == null || Number.isNaN(heading)) && samples.length >= 2) {
        heading = (Math.atan2(last.lng - first.lng, last.lat - first.lat) * 180) / Math.PI;
    }
    const ghost = expectedPosition(trainId);
    const journeyH = journeyHeadingDeg(trainId);
    const ghostH = ghostHeadingDeg(ghost);
    const targetH = Number.isFinite(journeyH) ? journeyH : ghostH;
    const moving = (speedMps != null && speedMps >= 1.5)
        || displacement >= MOVE_MIN_M
        || (fusion.motionClass === 'ride' && Number.isFinite(fusion.speedMps) && fusion.speedMps >= 1.5);
    const agrees = headingAgrees(heading, targetH);
    const headingPass = !moving || atPlatform || agrees;
    addShareCheck(
        'Direction',
        !moving
            ? 'Waiting until the train moves.'
            : (headingPass ? 'Heading matches this train.' : 'Heading does not match this train.'),
        !moving ? 'defer' : (headingPass ? 'pass' : 'fail')
    );
    const tooFar = !Number.isFinite(metres) || metres > TRAIN_TRACKER_MAX_M;
    lastCoords = {
        lat: onRails && pathPoint ? pathPoint.lat : last.lat,
        lng: onRails && pathPoint ? pathPoint.lon : last.lng,
        accuracy: last.accuracy,
    };

    const attach = onRails && !tooFar && (moving || atPlatform) && headingPass;
    const ok = onRails && !tooFar && headingPass;
    if (!ok) {
        const msg = !onRails
            ? 'You need to be near the railway to share this train.'
            : tooFar
                ? `You’re too far from Train ${trainId}’s rail path`
                : `Heading doesn’t match Train ${trainId}`;
        setShareOutcome(msg, 'fail');
        setShareChecksMode('fail');
        return {
            ok: false,
            message: msg,
            lat: lastCoords.lat,
            lng: lastCoords.lng,
            heading: typeof heading === 'number' && !Number.isNaN(heading) ? heading : null,
            speedMps,
            isMoving: moving,
            metres,
            headingAgrees: agrees,
            attach: false,
            tooFar,
            onRails,
            trackM: Number.isFinite(metres) ? metres : null,
            pathPoint,
            atPlatform,
            actualLat: last.lat,
            actualLng: last.lng,
        };
    }

    setShareOutcome(attach
        ? `You can appear as Train ${trainId}.`
        : `Confirm you are on Train ${trainId}.`, attach ? 'pass' : 'defer');
    return {
        ok: true,
        lat: lastCoords.lat,
        lng: lastCoords.lng,
        heading: typeof heading === 'number' && !Number.isNaN(heading) ? heading : null,
        speedMps,
        isMoving: moving,
        metres,
        headingAgrees: agrees,
        attach,
        tooFar,
        onRails,
        trackM: Number.isFinite(metres) ? metres : null,
        pathPoint,
        atPlatform,
        actualLat: last.lat,
        actualLng: last.lng,
    };
    } finally {
        clearInterval(beat);
    }
}

/**
 * Trains on the live board (and the open planner trip) inside the 45-minute
 * window. When we know the rider's position, each candidate is also scored for
 * whether that position makes sense for the train.
 */
export function listContributeCandidates(coords = lastCoords) {
    const routeId = $currentRouteId.get();
    const station = document.getElementById('station-select')?.value || '';
    const now = nowSeconds();
    /** @type {Array<{ trainId: string, scheduledTime: string, arrivalTime?: string, station: string, destination: string, routeId: string, source: string, driftMin: number, distanceKm: number|null, plausible: boolean }>} */
    const out = [];
    const seen = new Set();

    const push = (c) => {
        if (!c?.trainId || !c.scheduledTime) return;
        if (!isRealTime(c.scheduledTime)) return;
        const dep = timeToSeconds(c.scheduledTime);
        if (dep == null || Number.isNaN(dep)) return;
        const drift = now - dep;
        if (Math.abs(drift) > CONTRIBUTE_WINDOW_SEC) return;
        const key = `${c.routeId}|${c.trainId}|${c.scheduledTime}|${c.station}`;
        if (seen.has(key)) return;
        // Banned trains never show as shareable; specials and today-only columns do.
        if (!relaxLiveShareGuards() && c.trainId !== 'trip') {
            const eligible = shareEligibilityForTrain(c.trainId, c.routeId || routeId);
            if (!eligible.ok && eligible.reason !== 'too_early' && eligible.reason !== 'finished') return;
        }
        seen.add(key);

        const distanceKm = distanceToExpectedStation(c, coords);
        out.push({
            ...c,
            driftMin: Math.round(drift / 60),
            distanceKm,
            // Unknown distance stays linkable — we only block a clear mismatch.
            plausible: relaxLiveShareGuards() || distanceKm == null || distanceKm <= CONTRIBUTE_MATCH_KM,
        });
    };

    // Board schedule keyed by destination
    try {
        Object.entries(currentScheduleData || {}).forEach(([dest, journeys]) => {
            (journeys || []).forEach((j) => {
                const scheduledTime = j.departureTime || j.train1?.departureTime;
                const trainId = j.train || j.train1?.train;
                push({
                    trainId: String(trainId || ''),
                    scheduledTime: String(scheduledTime || ''),
                    arrivalTime: j.arrivalTime || j.train1?.arrivalAtTransfer || '',
                    station: station || j.from || '',
                    destination: dest || j.train1?.headboardDestination || '',
                    routeId,
                    source: 'board',
                });
            });
        });
    } catch { /* ignore */ }

    // Planner: currently viewed trip (if any)
    try {
        const trips = window.currentTripOptions || [];
        const idx = window._plannerCurrentTripIndex || 0;
        const trip = trips[idx];
        if (trip) {
            const legs = trip.legs || (trip.leg1 ? [trip.leg1, trip.leg2, trip.leg3].filter(Boolean) : []);
            const primary = legs[0] || trip;
            const scheduledTime = primary.depTime || trip.depTime;
            const trainId = primary.train || trip.train || trip.trainId;
            push({
                trainId: String(trainId || 'trip'),
                scheduledTime: String(scheduledTime || ''),
                arrivalTime: primary.arrTime || trip.arrTime || '',
                station: trip.from || station,
                destination: trip.to || '',
                routeId: primary.routeId || trip.routeId || routeId,
                source: 'planner',
            });
        }
    } catch { /* ignore */ }

    return out.sort((a, b) => timeToSeconds(a.scheduledTime) - timeToSeconds(b.scheduledTime));
}

function hideContributeSheet() {
    document.getElementById('map-contribute-sheet')?.classList.add('hidden');
}

function formatDistanceM(metres) {
    if (!Number.isFinite(metres)) return 'distance unknown';
    if (metres < 1000) return `${Math.round(metres)} m`;
    return `${(metres / 1000).toFixed(1)} km`;
}

function clockHm(ts) {
    const d = new Date(ts || 0);
    if (Number.isNaN(d.getTime()) || !ts) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function stationShortName(name) {
    return commuterStationName(name);
}

function nearbyRealtimeLine(trainId, extra = {}, pingMod = {}, delayMod = {}) {
    const routeId = extra.routeId || $currentRouteId.get();
    let place = '';
    let when = '';
    try {
        const pings = pingMod.getCachedRidePings?.(routeId) || [];
        const ranked = pingMod.rankVerifiedPings?.(pings, trainId) || [];
        const driver = ranked[0]?.ping;
        if (driver) {
            place = stationShortName(driver.station);
            if (!place && typeof driver.coarseLat === 'number') {
                const near = pingMod.nearestStationOnRoute?.(driver.coarseLat, driver.coarseLng, routeId);
                place = stationShortName(near?.stationName);
            }
            when = clockHm(driver.at);
        }
    } catch { /* optional */ }
    try {
        const reports = delayMod.reportsForTrain?.(trainId, routeId) || [];
        if (!place && reports[0]) {
            place = stationShortName(reports[0].station);
            when = clockHm(reports[0].timestamp);
        }
        const status = delayMod.reportStatusPhrase?.(delayMod.summarizeReportsForTrain?.(trainId, routeId)) || '';
        if (!place && !status) return 'Real-time: -';
        const seen = place ? `last seen ${place}${when ? ` - ${when}` : ''}` : '';
        return `Real-time: ${[seen, status].filter(Boolean).join(' · ') || '-'}`;
    } catch {
        if (!place) return 'Real-time: -';
        return `Real-time: last seen ${place}${when ? ` - ${when}` : ''}`;
    }
}

function hideNearbyTrainsModal() {
    document.getElementById('nt-nearby-trains-modal')?.classList.add('hidden');
}

function weekdayTrainIdsFromSheet() {
    const schedules = $schedules.get() || {};
    const region = $userRegion.get() || 'GP';
    const ids = new Set();
    for (const ab of ['a', 'b']) {
        for (const id of trainIdsInSchedule(schedules[scheduleCacheSlot('weekday', region, ab)])) {
            ids.add(id);
        }
    }
    return [...ids].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function paintAdminPublishTrain() {
    const wrap = document.getElementById('nt-admin-publish-train');
    const select = document.getElementById('nt-admin-train-id');
    if (!wrap || !select) return;
    if (!isAdminAuthed()) {
        wrap.classList.add('hidden');
        return;
    }
    wrap.classList.remove('hidden');
    const ids = weekdayTrainIdsFromSheet();
    const current = select.value;
    select.innerHTML = '';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = ids.length ? 'Select a train id' : 'Type a train id below';
    select.appendChild(blank);
    ids.forEach((id) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = id;
        select.appendChild(opt);
    });
    if (current && ids.includes(current)) select.value = current;
}

async function shareAdminTrainOnMap(trainId) {
    if (!isAdminAuthed()) return { ok: false };
    const id = String(trainId || '').trim();
    if (!id) {
        showToast('Pick or type a train id', 'error');
        return { ok: false };
    }
    const routeId = $currentRouteId.get();
    if (!routeId) {
        showToast('Pick a corridor first', 'error');
        return { ok: false };
    }
    hideNearbyTrainsModal();
    document.getElementById('nt-share-checks-modal')?.classList.add('hidden');
    showToast('Getting your location…', 'info');
    let lat;
    let lng;
    let heading = null;
    let speedMps = null;
    let accuracy = null;
    try {
        const pos = await getPosition();
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        heading = typeof pos.coords.heading === 'number' ? pos.coords.heading : null;
        speedMps = typeof pos.coords.speed === 'number' ? pos.coords.speed : null;
        accuracy = pos.coords.accuracy;
        lastCoords = { lat, lng, accuracy };
    } catch (e) {
        if (lastCoords && Number.isFinite(lastCoords.lat) && Number.isFinite(lastCoords.lng)) {
            lat = lastCoords.lat;
            lng = lastCoords.lng;
            accuracy = lastCoords.accuracy;
        } else {
            showToast(e?.code === 1 ? 'Location permission denied' : 'Couldn’t get your location.', 'error');
            return { ok: false };
        }
    }
    const { switchTab } = await import('./ui.js');
    switchTab('map');
    const shared = await finishRideShare({
        trainId: id,
        station: document.getElementById('station-select')?.value || '',
        routeId,
        lat,
        lng,
        heading,
        speedMps,
        accuracy,
        source: 'admin_manual_train',
        adminOverrideRole: 'train',
        overrideProjected: { lat, lon: lng },
    });
    if (shared?.ok) showToast(`Sharing as Train ${id}`, 'success');
    return shared;
}

async function publishAdminManualTrain() {
    if (!isAdminAuthed()) return;
    const custom = document.getElementById('nt-admin-train-id-custom')?.value?.trim();
    const picked = document.getElementById('nt-admin-train-id')?.value?.trim();
    return shareAdminTrainOnMap(custom || picked);
}

/**
 * Full-screen list of timetable trains scored against the rider's fix.
 */
export async function openNearbyTrainsModal({ lat, lng } = {}) {
    hideContributeSheet();
    const modal = document.getElementById('nt-nearby-trains-modal');
    const list = document.getElementById('nt-nearby-list');
    const empty = document.getElementById('nt-nearby-empty');
    if (!modal || !list) return;

    modal.classList.remove('hidden');
    list.innerHTML = `<p class="text-[12px] font-semibold text-gray-500 dark:text-gray-400 text-center py-6">Finding trains near you…</p>`;
    empty?.classList.add('hidden');
    let pingMod = {};
    try {
        pingMod = await import('./ride-pings.js');
    } catch { /* optional */ }
    const currentShare = pingMod.getActiveShare?.();

    const {
        scoreAllTrainsForFix, TRAIN_TRACKER_MAX_M, timetableWhereLabel,
        routeHasStationCoords, NO_COORDS_MESSAGE, trainGoingFullLabel: goingLabel,
    } = await import('./train-ghosts.js');
    if (!routeHasStationCoords($currentRouteId.get()) && !relaxLiveShareGuards()) {
        list.innerHTML = '';
        empty?.classList.remove('hidden');
        if (empty) empty.textContent = NO_COORDS_MESSAGE;
        showToast(NO_COORDS_MESSAGE, 'info', 5000);
        paintAdminPublishTrain();
        return;
    }

    let coords = (Number.isFinite(lat) && Number.isFinite(lng))
        ? { lat, lng }
        : (lastCoords || (
            Number.isFinite(currentShare?.projectedLat) && Number.isFinite(currentShare?.projectedLng)
                ? { lat: currentShare.projectedLat, lng: currentShare.projectedLng }
                : null
        ));
    if (!coords) {
        try {
            const pos = await getPosition();
            coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            lastCoords = { ...coords, accuracy: pos.coords.accuracy };
        } catch (e) {
            if (lastCoords && Number.isFinite(lastCoords.lat) && Number.isFinite(lastCoords.lng)) {
                coords = lastCoords;
            } else {
                list.innerHTML = '';
                empty?.classList.remove('hidden');
                if (empty) empty.textContent = e?.code === 1
                    ? 'Location is off - allow it to see trains near you.'
                    : (e?.message || 'Couldn’t get your location.');
                paintAdminPublishTrain();
                return;
            }
        }
    }

    let delayMod = {};
    try {
        delayMod = await import('./delay-reports.js');
        await delayMod.fetchRecentRouteReports?.($currentRouteId.get());
    } catch { /* reports optional */ }
    const ranked = relaxLiveShareGuards() && !routeHasStationCoords($currentRouteId.get())
        ? []
        : scoreAllTrainsForFix(coords.lat, coords.lng);
    const board = listContributeCandidates(coords);
    const byId = new Map(board.map((c) => [String(c.trainId), c]));
    const rows = ranked.map((r) => {
        const extra = byId.get(String(r.trainId)) || {};
        return {
            ...extra,
            trainId: r.trainId,
            metres: r.metres,
            ghost: r.ghost,
            plausible: relaxLiveShareGuards() || r.metres <= TRAIN_TRACKER_MAX_M,
            scheduledTime: extra.scheduledTime || '',
            destination: extra.destination || '',
            station: extra.station || document.getElementById('station-select')?.value || '',
            routeId: extra.routeId || $currentRouteId.get(),
            driftMin: extra.driftMin,
        };
    });
    board.forEach((c) => {
        if (rows.some((r) => String(r.trainId) === String(c.trainId))) return;
        rows.push({
            ...c,
            metres: c.distanceKm != null ? c.distanceKm * 1000 : Infinity,
            plausible: relaxLiveShareGuards()
                || (!!c.plausible && (c.distanceKm == null || c.distanceKm * 1000 <= TRAIN_TRACKER_MAX_M)),
        });
    });
    const now = nowSeconds();
    const nearby = rows.filter((c) => {
        if (currentShare?.trainId && String(c.trainId) === String(currentShare.trainId)) return false;
        if (c.ghost && !isGhostTrackable(c.ghost, now)) return false;
        if (Number.isFinite(c.driftMin) && Math.abs(c.driftMin) * 60 > TRACKING_WINDOW_SEC) return false;
        // Today's column, inside its 45 min window, never a banned train.
        if (!relaxLiveShareGuards() && !isAdminAuthed()) {
            const eligible = shareEligibilityForTrain(c.trainId, c.routeId || $currentRouteId.get(), { nowSec: now });
            if (!eligible.ok) return false;
        }
        return true;
    });
    nearby.sort(compareNearbyTrainLikelihood);

    list.innerHTML = '';
    if (currentShare?.trainId) {
        const ownPing = (pingMod.getCachedRidePings?.(currentShare.routeId) || [])
            .find((p) => p.deviceId === getDeviceId());
        const pingAt = gpsPingSuccessAt({ ...(currentShare || {}), ...(ownPing || {}) });
        const statePaused = trackingIsPaused(currentShare, ownPing, pingAt);
        const speedKmhNow = Number.isFinite(Number(ownPing?.speedMps))
            ? Math.round(Math.max(0, Number(ownPing.speedMps)) * 3.6)
            : null;
        const liveLabel = trackingDisplayState({
            cancelled: (ownPing?.trainStatus || currentShare?.trainStatus) === TRAIN_STATUS.CANCELLED,
            stuck: (ownPing?.trainStatus || currentShare?.trainStatus) === TRAIN_STATUS.STUCK,
            trackingState: ownPing?.trackingState || currentShare?.trackingState || '',
            pauseReason: ownPing?.pauseReason || currentShare?.pauseReason || '',
            pingAt,
            speedKmh: speedKmhNow,
        });
        const liveTone = liveLabel === 'Moving'
            ? 'bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-300'
            : liveLabel === 'Cancelled'
                ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300'
                : liveLabel === 'Stationary'
                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    : 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-100';
        const toward = trainTowardLabel(currentShare.trainId, currentShare.destination);
        const current = document.createElement('section');
        current.className = 'rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3';
        current.innerHTML = `
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                    <p class="text-[9px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-300">Currently tracking</p>
                    <p class="text-sm font-black text-gray-900 dark:text-white">Train ${escapeHTML(String(currentShare.trainId))}</p>
                    <p class="mt-0.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">${toward ? escapeHTML(toward) : escapeHTML(liveLabel)}</p>
                </div>
                <span class="shrink-0 px-2 py-1 rounded-full ${liveTone} text-[9px] font-black uppercase">${escapeHTML(liveLabel)}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 mt-3">
                <button type="button" data-current-tracking-details class="py-2 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[11px] font-black">Tracking details</button>
                <button type="button" data-current-tracking-toggle class="py-2 rounded-xl ${statePaused ? 'bg-blue-600 text-white' : 'border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'} text-[11px] font-black">${statePaused ? 'Restart' : 'Pause'}</button>
                <button type="button" data-current-tracking-stop class="col-span-2 py-2 rounded-xl border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-[11px] font-black">Stop sharing</button>
            </div>`;
        current.querySelector('[data-current-tracking-details]')?.addEventListener('click', () => {
            hideNearbyTrainsModal();
            showTrackingStatusCard();
        });
        current.querySelector('[data-current-tracking-toggle]')?.addEventListener('click', async () => {
            if (statePaused) {
                const result = await pingMod.resumeRideShare?.();
                if (!result?.ok && result?.message) showToast(result.message, 'error');
            } else {
                const result = await pingMod.pauseRideShare?.({ reason: 'user' });
                if (!result?.ok && result?.message) showToast(result.message, 'error');
            }
            hideNearbyTrainsModal();
            syncMapShareChrome();
            syncRidePingsToMap();
        });
        current.querySelector('[data-current-tracking-stop]')?.addEventListener('click', async () => {
            const result = await pingMod.stopRideShare?.();
            if (!result?.ok && result?.message) showToast(result.message, 'error');
            hideNearbyTrainsModal();
            syncMapShareChrome();
            syncRidePingsToMap();
        });
        list.appendChild(current);
    }
    if (!nearby.length && !currentShare?.trainId) {
        empty?.classList.remove('hidden');
        paintAdminPublishTrain();
        return;
    }
    empty?.classList.add('hidden');

    nearby.forEach((c) => {
        const dep = c.scheduledTime
            ? (formatTimeDisplay(c.scheduledTime) || String(c.scheduledTime).slice(0, 5))
            : '';
        const when = Number.isFinite(c.driftMin) ? driftLabel(c.driftMin) : '';
        const dist = formatDistanceM(c.metres);
        const dest = c.destination ? String(c.destination).replace(/ STATION$/i, '') : '';
        const going = (goingLabel || trainGoingFullLabel)(c.trainId, dest || c.destination);
        const where = timetableWhereLabel(c.trainId) || '';
        const liveLine = nearbyRealtimeLine(c.trainId, c, pingMod, delayMod);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `w-full text-left px-3.5 py-3 rounded-xl border ${
            c.plausible
                ? 'bg-white dark:bg-gray-800 border-blue-200 dark:border-blue-800 hover:border-blue-500'
                : 'bg-gray-50 dark:bg-gray-800/60 border-gray-200 dark:border-gray-700'
        } focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`;
        btn.innerHTML = `
            <p class="text-sm font-black text-gray-900 dark:text-white">${escapeHTML(going)}</p>
            <p class="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-0.5">${[dep, when, dist].filter(Boolean).join(' · ')}</p>
            ${where ? `<p class="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">${escapeHTML(where)}</p>` : ''}
            <p class="text-[11px] text-gray-600 dark:text-gray-300 mt-0.5">${escapeHTML(liveLine)}</p>
            <p class="text-[11px] mt-1 ${c.plausible ? 'text-blue-600 dark:text-blue-300 font-bold' : 'text-amber-700 dark:text-amber-300'}">${
                ENFORCE_LIVE_SHARE_VET
                    ? (c.plausible
                        ? 'Close enough to track this train'
                        : 'Too far from this train’s path to share it')
                    : 'Tap to share as this train'
            }</p>`;
        btn.addEventListener('click', () => {
            hideNearbyTrainsModal();
            startOnTrainShare({
                trainId: c.trainId,
                station: c.station,
                destination: c.destination || '',
                routeId: c.routeId || $currentRouteId.get(),
                source: c.source === 'planner' ? 'planner_contribute' : 'nearby_modal',
                skipVolunteer: true,
                scheduledTime: c.scheduledTime,
            });
        });
        list.appendChild(btn);
    });
    paintAdminPublishTrain();
}

function driftLabel(driftMin) {
    if (driftMin === 0) return 'due now';
    if (driftMin > 0) return `${driftMin} min ago`;
    return `in ${Math.abs(driftMin)} min`;
}

async function showContributeSheet() {
    return openNearbyTrainsModal();
}

function applyGeoFix(fix) {
    if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return;
    lastCoords = {
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        heading: fix.heading,
        speedMps: fix.speedMps,
        motionClass: fix.motionClass || '',
        stationary: !!fix.stationary,
        t: Number.isFinite(fix.t) ? fix.t : Date.now(),
    };
}

function positionFromFix(fix) {
    return {
        coords: {
            latitude: fix.lat,
            longitude: fix.lng,
            accuracy: fix.accuracy,
            heading: fix.heading ?? null,
            speed: fix.speedMps ?? fix.speed ?? null,
        },
    };
}

function knownMapFix() {
    const watched = reusableGeoFix(peekLastGeoFix());
    if (watched) return watched;
    if (lastCoords && Number.isFinite(lastCoords.lat) && Number.isFinite(lastCoords.lng)) {
        return reusableGeoFix({
            lat: lastCoords.lat,
            lng: lastCoords.lng,
            accuracy: lastCoords.accuracy,
            heading: lastCoords.heading ?? null,
            speedMps: lastCoords.speedMps ?? lastCoords.speed ?? null,
            t: Number.isFinite(lastCoords.t) ? lastCoords.t : Date.now(),
        });
    }
    return null;
}

function getPosition() {
    return new Promise((resolve, reject) => {
        const known = knownMapFix();
        if (known) {
            resolve(positionFromFix(known));
            return;
        }
        waitForGeoFix({ maxAgeMs: GEO_REUSE_MAX_AGE_MS, timeoutMs: 12000 })
            .then((fix) => resolve(positionFromFix(fix)))
            .catch((err) => {
                requestGeoLocateFix()
                    .then((fix) => resolve(positionFromFix(fix)))
                    .catch((locateErr) => {
                        const fallback = knownMapFix();
                        if (fallback) {
                            resolve(positionFromFix(fallback));
                            return;
                        }
                        if (!navigator.geolocation) {
                            reject(new Error('Location isn’t available on this device.'));
                            return;
                        }
                        reject(locateErr || err);
                    });
            });
    });
}

function postFixToMap(type, fix) {
    if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return;
    postToMap({
        type,
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
    });
}

export async function locateOnMapTab() {
    triggerHaptic();
    const last = peekLastGeoFix() || lastCoords;
    if (last && Number.isFinite(last.lat) && Number.isFinite(last.lng)) {
        applyGeoFix(last);
        setStatus(`You’re here · ±${Math.round(lastCoords.accuracy || 0)} m`);
        postFixToMap('nt-map-locate', lastCoords);
    } else {
        setStatus('Getting your location…');
    }
    try {
        const fix = await requestGeoLocateFix({ purpose: 'map' });
        applyGeoFix(fix);
        setStatus(`You’re here · ±${Math.round(lastCoords.accuracy || 0)} m`);
        postFixToMap('nt-map-locate', lastCoords);
        return { ok: true, coords: lastCoords };
    } catch (e) {
        if (e?.cancelled) {
            if (!lastCoords) setStatus('');
            return { ok: false, cancelled: true };
        }
        if (lastCoords) return { ok: true, coords: lastCoords };
        const msg = e?.code === 1
            ? 'Location permission denied'
            : (e?.message || 'Couldn’t get location');
        setStatus(msg);
        showToast(msg, 'error');
        return { ok: false, message: msg };
    }
}

function hideOnTrainSheet() {
    document.getElementById('nt-on-train-sheet')?.classList.add('hidden');
}

/**
 * Classic mode resolves 'primary' | 'secondary' | 'tertiary'. With `choices`
 * ([{ id, label }], up to four) it resolves the chosen id, or 'backdrop'.
 * With `timeoutMs` it resolves 'timeout' when nobody answers; the sheet shows
 * the countdown so the sharer knows the share will not wait forever.
 * @returns {Promise<string>}
 */
export function promptOnTrainSheet({ title, body, primary, secondary, tertiary, choices, timeoutMs = 0 } = {}) {
    return new Promise((resolve) => {
        const sheet = document.getElementById('nt-on-train-sheet');
        const titleEl = document.getElementById('nt-on-train-title');
        const bodyEl = document.getElementById('nt-on-train-body');
        const primaryBtn = document.getElementById('nt-on-train-primary');
        const secondaryBtn = document.getElementById('nt-on-train-secondary');
        const quaternaryBtn = document.getElementById('nt-on-train-quaternary');
        const tertiaryBtn = document.getElementById('nt-on-train-tertiary');
        const timeoutEl = document.getElementById('nt-on-train-timeout');
        const list = Array.isArray(choices) ? choices.filter((c) => c && c.id && c.label).slice(0, 4) : [];
        if (!sheet || !primaryBtn) {
            resolve(list.length ? 'backdrop' : 'secondary');
            return;
        }
        if (titleEl) titleEl.textContent = title || 'Show others where you are?';
        if (bodyEl) bodyEl.textContent = body || '';
        const buttons = [primaryBtn, secondaryBtn, quaternaryBtn, tertiaryBtn];
        const values = [];
        if (list.length) {
            buttons.forEach((btn, i) => {
                if (!btn) return;
                const choice = list[i];
                if (choice) {
                    btn.textContent = choice.label;
                    btn.classList.remove('hidden');
                    values[i] = choice.id;
                } else {
                    btn.classList.add('hidden');
                }
            });
        } else {
            primaryBtn.textContent = primary || 'Show where I am';
            primaryBtn.classList.remove('hidden');
            values[0] = 'primary';
            if (secondaryBtn) {
                secondaryBtn.textContent = secondary || 'Not now';
                secondaryBtn.classList.remove('hidden');
                values[1] = 'secondary';
            }
            quaternaryBtn?.classList.add('hidden');
            if (tertiaryBtn) {
                if (tertiary) {
                    tertiaryBtn.textContent = tertiary;
                    tertiaryBtn.classList.remove('hidden');
                    values[3] = 'tertiary';
                } else {
                    tertiaryBtn.classList.add('hidden');
                }
            }
        }
        sheet.classList.remove('hidden');

        let timer = 0;
        let countdown = 0;
        const clearTimers = () => {
            if (timer) clearTimeout(timer);
            if (countdown) clearInterval(countdown);
            timer = 0;
            countdown = 0;
            if (timeoutEl) {
                timeoutEl.textContent = '';
                timeoutEl.classList.add('hidden');
            }
        };
        const handlers = [];
        const done = (value) => {
            handlers.forEach(([btn, fn]) => btn.removeEventListener('click', fn));
            sheet.removeEventListener('click', onBackdrop);
            clearTimers();
            hideOnTrainSheet();
            resolve(value);
        };
        const onBackdrop = (e) => {
            if (e.target === sheet) done(list.length ? 'backdrop' : 'secondary');
        };
        buttons.forEach((btn, i) => {
            if (!btn || values[i] == null) return;
            const fn = () => done(values[i]);
            handlers.push([btn, fn]);
            btn.addEventListener('click', fn);
        });
        sheet.addEventListener('click', onBackdrop);
        const ms = Number(timeoutMs) || 0;
        if (ms > 0) {
            const endAt = Date.now() + ms;
            const paint = () => {
                if (!timeoutEl) return;
                const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
                timeoutEl.textContent = `Sharing stops in ${left}s if you do not answer`;
                timeoutEl.classList.remove('hidden');
            };
            paint();
            countdown = setInterval(paint, 1000);
            timer = setTimeout(() => done('timeout'), ms);
        }
    });
}

/** Keep the train the commuter opened, else their own share, else the pinned corridor. */
async function focusInterestOrCorridor() {
    if (pendingMapFocus?.trainId) {
        postToMap({
            type: 'nt-map-focus-train',
            trainId: pendingMapFocus.trainId,
            routeId: pendingMapFocus.routeId || '',
            follow: true,
        });
        lastMapPingSig = '';
        syncRidePingsToMap(pendingMapFocus.routeId || undefined);
        return;
    }
    const follow = getLiveTrainFollow();
    if (viewedTrain?.trainId) {
        await focusTrainOnMap(viewedTrain.trainId, {
            routeId: viewedTrain.routeId || '',
            dest: viewedTrain.destination || '',
            viewed: true,
            quiet: true,
        });
        return;
    }
    if (follow?.trainId) {
        await focusTrainOnMap(follow.trainId, {
            routeId: follow.routeId || '',
            dest: follow.dest || '',
            viewed: true,
            quiet: true,
        });
        return;
    }
    try {
        const ride = await import('./ride-pings.js');
        const active = ride.getActiveShare?.();
        if (active?.trainId) {
            await focusTrainOnMap(active.trainId, {
                routeId: active.routeId || '',
                dest: active.destination || '',
                viewed: true,
                quiet: true,
            });
            return;
        }
    } catch { /* corridor fallback */ }
    focusPinnedCorridorOnMap();
    lastMapPingSig = '';
    syncRidePingsToMap();
}

export async function focusTrainOnMap(trainId, opts = {}) {
    if (!trainId) return;
    if (!opts.quiet) triggerHaptic();
    const follow = getLiveTrainFollow();
    const routeId = String(opts.routeId || follow?.routeId || $currentRouteId.get() || '');
    const dest = String(opts.dest || follow?.dest || '');
    pendingMapFocus = {
        trainId: String(trainId),
        routeId,
        dest,
        viewed: opts.viewed !== false,
    };
    const { switchTab } = await import('./ui.js');
    switchTab('map');
    const ride = await import('./ride-pings.js');
    if (routeId && !ride.hasRidePingsListener?.(routeId)) {
        ride.startRidePingsListener?.(routeId, { force: true });
    }
    await syncRidePingsToMap(routeId);
    const send = () => postToMap({
        type: 'nt-map-focus-train',
        trainId: String(trainId),
        routeId,
        follow: true,
    });
    send();
    setTimeout(send, 400);
    setTimeout(send, 1200);
    setTimeout(send, 2800);
    setTimeout(send, 5000);
    if (opts.viewed !== false) {
        const pings = ride.getCachedRidePings?.(routeId) || [];
        const trainPings = pings.filter((p) => String(p.trainId || '') === String(trainId));
        const ping = trainPings[0] || null;
        const active = ride.getActiveShare?.();
        const mine = !!(active?.trainId && String(active.trainId) === String(trainId));
        showTrackingStatusCard({
            viewed: {
                trainId: String(trainId),
                routeId,
                destination: dest || ping?.destination || '',
                ping: ping || (dest ? { trainId: String(trainId), destination: dest } : null),
                n: trainPings.length || 1,
                mine,
            },
        });
    }
}

const locatePromptSeen = new Set();

/** After Locate: if snapped to rails and a ghost is nearby, ask once. */
export async function maybePromptLocateOnTrain(detail) {
    if (!detail || detail.isAuto) return;
    const { isRideCheckInEnabled } = await import('./ride-pings.js');
    if (!isRideCheckInEnabled()) return;
    const lat = Number(detail.lat);
    const lon = Number(detail.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const { snapToRail } = await import('./rail-tracks.js');
    const { resolveTrainAttachment, LOCATE_RAIL_M, LOCATE_GHOST_M } = await import('./train-ghosts.js');
    const region = $userRegion.get() || 'GP';
    const snap = await snapToRail(lat, lon, region, 80);
    if (!snap.ok || (snap.distanceM ?? 999) > LOCATE_RAIL_M) return;

    const decision = resolveTrainAttachment(snap.lat ?? lat, snap.lon ?? lon, null, { maxM: LOCATE_GHOST_M });
    const best = decision.best;
    if (!best?.trainId || best.metres > LOCATE_GHOST_M) return;
    if (locatePromptSeen.has(best.trainId)) return;
    locatePromptSeen.add(best.trainId);

    const choice = await promptOnTrainSheet({
        title: `Are you on train ${best.trainId}?`,
        body: `You’re next to the rails and train ${best.trainId} should be nearby. Share so others can see it?`,
        primary: `Yes - train ${best.trainId}`,
        secondary: 'No thanks',
    });
    if (choice !== 'primary') return;
    await startOnTrainShare({
        trainId: best.trainId,
        station: detail.station || document.getElementById('station-select')?.value || '',
        destination: '',
        routeId: $currentRouteId.get(),
        source: 'locate_prompt',
        skipVolunteer: true,
    });
}

const PARKED_WATCH_KEY = 'ntParkedTrainWatchV1';
const PARKED_POLL_MS = 15000;
let parkedWatchTimer = 0;

function readParkedWatch() {
    try {
        const raw = JSON.parse(safeStorage.getItem(PARKED_WATCH_KEY) || 'null');
        return raw && typeof raw === 'object' ? raw : null;
    } catch {
        return null;
    }
}

function writeParkedWatch(rec) {
    try { safeStorage.setItem(PARKED_WATCH_KEY, JSON.stringify(rec)); } catch { /* ignore */ }
}

function clearParkedWatch() {
    try { safeStorage.removeItem(PARKED_WATCH_KEY); } catch { /* ignore */ }
}

export function stopParkedTrainWatch({ aborted = false } = {}) {
    if (parkedWatchTimer) {
        clearInterval(parkedWatchTimer);
        parkedWatchTimer = 0;
    }
    if (aborted) {
        const rec = readParkedWatch();
        if (rec?.trainId) writeParkedWatch({ ...rec, watching: false, aborted: true, abortedAt: Date.now() });
    }
}

async function parkedWatchTick() {
    if (typeof document !== 'undefined' && document.hidden) {
        stopParkedTrainWatch({ aborted: true });
        return;
    }
    const rec = readParkedWatch();
    if (!rec?.trainId || rec.aborted) {
        stopParkedTrainWatch();
        return;
    }
    if ((rec.until || 0) <= Date.now()) {
        stopParkedTrainWatch();
        showToast('Stopped watching this parked train', 'info');
        return;
    }
    let pos;
    try {
        pos = await getPosition();
    } catch {
        return;
    }
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    lastCoords = { lat, lng, accuracy: pos.coords.accuracy };
    const prev = { lat: rec.lat, lng: rec.lng };
    const displacement = (Number.isFinite(prev.lat) && Number.isFinite(prev.lng))
        ? haversineM(prev, { lat, lng })
        : 0;
    const speedMps = typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
        ? pos.coords.speed
        : displacement / (PARKED_POLL_MS / 1000);
    let heading = typeof pos.coords.heading === 'number' ? pos.coords.heading : null;
    if ((heading == null || Number.isNaN(heading)) && Number.isFinite(prev.lat)) {
        heading = (Math.atan2(lng - prev.lng, lat - prev.lat) * 180) / Math.PI;
    }
    const {
        railPathForTrain, scoreFixToRailPath, journeyHeadingDeg, headingAgrees,
    } = await import('./train-ghosts.js');
    const path = await railPathForTrain(rec.trainId, {
        routeId: rec.routeId,
        region: $userRegion.get() || 'GP',
    });
    const pathPoint = scoreFixToRailPath(lat, lng, path);
    const agrees = headingAgrees(heading, journeyHeadingDeg(rec.trainId));
    const moving = speedMps >= 1.5 || displacement >= MOVE_MIN_M;
    writeParkedWatch({ ...rec, lat, lng, at: Date.now() });
    if (!moving || !agrees) return;
    if (!Number.isFinite(pathPoint?.distanceM) || pathPoint.distanceM > TRACK_MAX_M) return;

    stopParkedTrainWatch();
    clearParkedWatch();
    const shared = await finishRideShare({
        trainId: rec.trainId,
        station: rec.station,
        destination: rec.destination,
        routeId: rec.routeId,
        lat,
        lng,
        heading,
        speedMps,
        source: 'parked_departed',
    });
    if (shared?.ok) {
        showCheckToast(`Sharing Train ${rec.trainId} with other riders`);
        setTimeout(() => hideCheckToast(), 4000);
        scheduleTripWatch({
            trainId: rec.trainId,
            station: rec.station,
            scheduledTime: rec.scheduledTime || '',
            routeId: rec.routeId,
            destination: rec.destination,
        });
    }
}

export function startParkedTrainWatch(payload) {
    stopParkedTrainWatch();
    const rec = {
        trainId: payload.trainId,
        station: payload.station || '',
        destination: payload.destination || '',
        routeId: payload.routeId || $currentRouteId.get(),
        scheduledTime: payload.scheduledTime || '',
        lat: payload.lat,
        lng: payload.lng,
        watching: true,
        aborted: false,
        at: Date.now(),
        until: Date.now() + 10 * 60 * 1000,
    };
    writeParkedWatch(rec);
    bindParkedWatchLifecycle();
    parkedWatchTimer = setInterval(() => { parkedWatchTick().catch(() => {}); }, PARKED_POLL_MS);
}

function bindParkedWatchLifecycle() {
    if (typeof window === 'undefined' || window.__ntParkedWatchBound) return;
    window.__ntParkedWatchBound = true;
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            if (parkedWatchTimer) stopParkedTrainWatch({ aborted: true });
        } else {
            maybeOfferParkedResume();
        }
    });
    window.addEventListener('pagehide', () => {
        if (parkedWatchTimer) stopParkedTrainWatch({ aborted: true });
    });
}

export async function maybeOfferParkedResume() {
    const rec = readParkedWatch();
    if (!rec?.aborted || !rec.trainId) return;
    if ((rec.until || 0) <= Date.now()) {
        clearParkedWatch();
        return;
    }
    const pick = await promptOnTrainSheet({
        title: 'Tracking paused',
        body: 'We couldn’t continue tracking and closed the location to save your battery.',
        primary: 'Continue',
        secondary: 'Close',
    });
    if (pick === 'primary') {
        startParkedTrainWatch(rec);
        showToast('Watching for the train to start moving', 'info');
        return;
    }
    clearParkedWatch();
}

/**
 * Board / map / locate: volunteer sheet → GPS checks → public ping.
 */
export async function startOnTrainShare({
    trainId,
    station,
    destination = '',
    routeId = $currentRouteId.get(),
    source = 'board_on_train',
    skipVolunteer = false,
    scheduledTime = '',
    intent: forcedIntent = '',
    adminOverrideRole = '',
} = {}) {
    lastShareRequest = { trainId, station, destination, routeId, source, scheduledTime, intent: 'onboard', adminOverrideRole };
    triggerHaptic();
    const sensors = await prepareShareSensors();
    if (sensors.location === 'denied' || sensors.location === 'cancelled' || sensors.location === 'unsupported') {
        if (sensors.location === 'unsupported') showToast('Location isn’t available on this device.', 'error');
        return { ok: false, denied: sensors.location === 'denied' };
    }
    const id = trainId === 'trip' ? null : (trainId || null);
    if (!routeId) {
        showToast('Pick a corridor first', 'error');
        return { ok: false };
    }
    if (!id) {
        showToast('Pick a train first', 'error');
        return { ok: false };
    }
    const adminManualTrain = isAdminAuthed() && (
        source === 'admin_manual_train' || adminOverrideRole === 'train'
    );
    // Any signed-in operator can publish as the train. Commuters stay on the vet.
    const adminTrainTest = isAdminAuthed();
    const { routeHasNoScheduledTrains } = await import('./delay-reports.js');
    if (!adminTrainTest && routeHasNoScheduledTrains()) {
        showToast('There are no trains to share today.', 'info');
        return { ok: false };
    }
    // Today's timetable only, inside the 45 min window, never a banned train.
    if (!adminTrainTest && !relaxLiveShareGuards()) {
        const eligible = shareEligibilityForTrain(id, routeId);
        if (!eligible.ok) {
            showToast(eligible.message || `Train ${id} can’t be shared right now.`, 'info', 4500);
            setStatus(eligible.message || 'This train can’t be shared right now');
            return { ok: false, reason: eligible.reason, message: eligible.message };
        }
    }

    hideContributeSheet();

    let intent = forcedIntent === 'waiting' || forcedIntent === 'onboard' ? forcedIntent : 'onboard';
    if (!skipVolunteer && !forcedIntent) {
        const choice = await promptOnTrainSheet({
            title: trainGoingLabel(id, destination),
            body: `Are you on ${trainGoingLabel(id, destination)}? Your location is shared as this train so other commuters can follow it.`,
            primary: 'I’m on it',
            secondary: 'Not now',
        });
        if (choice !== 'primary') {
            return { ok: false, cancelled: true };
        }
        intent = 'onboard';
    }

    if (intent === 'waiting') {
        showToast('Location is shared only when you are on the train.', 'info');
        return { ok: false, cancelled: true };
    }

    setStatus('Checking your location…');
    const vet = await runOnboardToastVet(id);
    const overrideRole = adminTrainTest ? 'train' : 'auto';

    if (!vet.ok) {
        setShareChecksMode('fail');
        if (!vet.noCoords) hideCheckToast();
        return vet;
    }

    const { expectedPosition, ghostHeadingDeg, headingAgrees } = await import('./train-ghosts.js');
    const finalId = id;
    const st = station || document.getElementById('station-select')?.value || '';
    let moving = !!(vet.isMoving || (typeof vet.speedMps === 'number' && vet.speedMps >= 1.5));

    if (!vet.attach && !moving) {
        hideCheckToast();
        const parked = await promptOnTrainSheet({
            title: 'Is the train moving?',
            body: 'This train may still be at the station. If you are on it, you can share its location for other commuters.',
            primary: 'Yes, we’re moving',
            secondary: 'It’s still at the station',
            tertiary: 'Cancel',
        });
        if (parked !== 'primary' && parked !== 'secondary') {
            return { ok: false, cancelled: true };
        }
        if (parked === 'primary') {
            showCheckToast('Checking movement again…');
            try {
                const extra = await sampleGpsFor(5000);
                if (extra?.length >= 2) {
                    const a = extra[0];
                    const b = extra[extra.length - 1];
                    const d = haversineM(a, b);
                    const dt = Math.max(1, (b.t - a.t) / 1000);
                    const spd = typeof b.speed === 'number' && b.speed >= 0 ? b.speed : d / dt;
                    moving = spd >= 1.5 || d >= MOVE_MIN_M;
                    vet.lat = b.lat;
                    vet.lng = b.lng;
                    vet.speedMps = spd;
                    let extraH = b.heading;
                    if ((extraH == null || Number.isNaN(extraH)) && extra.length >= 2) {
                        extraH = (Math.atan2(b.lng - a.lng, b.lat - a.lat) * 180) / Math.PI;
                    }
                    vet.heading = extraH;
                    vet.headingAgrees = headingAgrees(extraH, ghostHeadingDeg(expectedPosition(finalId)));
                    lastCoords = { lat: b.lat, lng: b.lng, accuracy: b.accuracy };
                }
            } catch { /* keep the last fix */ }
            hideCheckToast();
        }
    }

    setShareOutcome('You are about to share this train’s location.', 'pass');
    setShareChecksMode('confirm');
    hideCheckToast();
    const confirmed = await waitForShareConfirm();
    if (confirmed !== 'proceed') return { ok: false, cancelled: true };

    const shared = await finishRideShare({
        trainId: finalId,
        station: st,
        destination,
        routeId,
        lat: vet.lat,
        lng: vet.lng,
        heading: vet.heading,
        speedMps: vet.speedMps,
        source: adminManualTrain
            ? 'admin_manual_train'
            : (overrideRole === 'train' ? 'admin_override_train' : source),
        adminOverrideRole: overrideRole === 'train' ? 'train' : '',
        overrideProjected: overrideRole === 'train' ? vet.pathPoint : null,
        quiet: true,
    });
    if (shared?.ok) {
        showToast('Thank you. Other commuters can now follow this train.', 'success');
        scheduleTripWatch({
            trainId: finalId,
            station: st,
            scheduledTime: scheduledTime || '',
            routeId,
            destination,
        });
    } else {
        hideCheckToast();
    }
    return shared;
}

async function finishRideShare({
    trainId, station, destination, routeId, lat, lng, heading, speedMps, accuracy, motionClass, source, waitingFor,
    quiet = false, adminOverrideRole = '', overrideProjected = null,
}) {
    try {
        const { submitRideCheckIn, isRideCheckInEnabled } = await import('./ride-pings.js');
        const { fetchFeatures } = await import('./features.js');
        await fetchFeatures();
        const adminShare = isAdminAuthed() && (
            adminOverrideRole === 'train' || adminOverrideRole === 'person' || source === 'admin_manual_train'
        );
        if (!isRideCheckInEnabled(routeId) && !adminShare) {
            showToast('Ride contribution isn’t on for this corridor yet', 'error');
            setStatus('Contribution not available on this corridor');
            return { ok: false };
        }

        const dest = trainId ? (trainTerminusName(trainId, destination) || destination || null) : (destination || null);
        const result = await submitRideCheckIn({
            routeId,
            station,
            trainId,
            destination: dest,
            coarseLat: lat,
            coarseLng: lng,
            heading,
            speedMps,
            accuracy: accuracy ?? lastCoords?.accuracy ?? null,
            motionClass: motionClass || lastCoords?.motionClass || peekMotionFusion().motionClass || '',
            source: source || 'board_on_train',
            waitingFor: waitingFor || null,
            quiet,
            adminOverrideRole,
            overrideProjected,
        });

        if (!result.ok) {
            if (!result.cancelled) showToast(result.message || 'Couldn’t share', 'error');
            setStatus(result.message || 'Couldn’t share');
            return result;
        }

        setStatus(trainId
            ? `Sharing · train ${trainId}`
            : 'Sharing where you are');
        postToMap({
            type: 'nt-map-contribute',
            lat,
            lng,
            trainId,
            station,
        });
        syncRidePingsToMap(routeId);
        syncMapShareChrome();
        if (trainId) {
            const { startOnboardPingLoop } = await import('./ride-pings.js');
            startOnboardPingLoop();
            viewedTrain = null;
            trackingCardMode = 'minimized';
            syncMapShareChrome();
        }
        return { ok: true, trainId };
    } catch (e) {
        showToast(e?.message || 'Couldn’t share', 'error');
        return { ok: false, message: e?.message };
    }
}

/**
 * Volunteer coarse location for a specific train.
 */
export async function contributeForTrain(candidate) {
    return startOnTrainShare({
        trainId: candidate?.trainId,
        station: candidate?.station,
        destination: candidate?.destination || '',
        routeId: candidate?.routeId || $currentRouteId.get(),
        source: candidate?.source === 'planner' ? 'planner_contribute'
            : candidate?.source === 'map_join' ? 'map_join'
            : 'map_contribute',
        scheduledTime: candidate?.scheduledTime || '',
        skipVolunteer: candidate?.source === 'map_join' || candidate?.skipVolunteer === true,
    });
}

/** Push corridor riders onto the embedded map. Prefer the live listener cache. */
export async function syncRidePingsToMap(routeId = $currentRouteId.get(), { allowRest = true } = {}) {
    if (!routeId) return;
    try {
        const ride = await import('./ride-pings.js');
        const mine = getDeviceId();
        let pings = ride.getCachedRidePings?.(routeId) || [];
        const listening = !!ride.hasRidePingsListener?.(routeId);
        if (allowRest && !listening) {
            pings = await ride.fetchRouteRidePings(routeId);
            // Votes ride along with the REST backup when the listener is down.
            await ride.fetchRouteRideVotes?.(routeId);
        }
        const markers = typeof ride.compactPingsForMap === 'function'
            ? await ride.compactPingsForMap(pings, { mineDeviceId: mine, routeId })
            : (pings || [])
                .filter((p) => typeof p.coarseLat === 'number' && typeof p.coarseLng === 'number')
                .map((p) => ({
                    lat: p.coarseLat,
                    lng: p.coarseLng,
                    trainId: ride.pingPublicTrainId(p),
                    station: p.station || '',
                    at: p.at,
                    acceptedAt: p.acceptedAt,
                    fixAt: p.fixAt,
                    lastPingAt: p.lastPingAt,
                    lastSeenLabel: p.lastSeenLabel || p.station || '',
                    expiresAt: p.expiresAt,
                    heading: p.heading,
                    speedMps: readPingMotionClass(p) === 'still' ? 0 : p.speedMps,
                    motionClass: readPingMotionClass(p),
                    mine: p.deviceId === mine,
                    n: 1,
                    routeId: p.routeId || routeId,
                }));
        if (viewedTrain?.trainId && !markers.some((m) => String(m.trainId || '') === String(viewedTrain.trainId))) {
            viewedTrain = null;
            trackingCardMode = 'dismissed';
        }
        const groupedMine = markers.find((m) => m.mine) || null;
        const ownPing = (pings || []).find((p) => p.deviceId === mine) || null;
        const ownMetrics = groupedMine
            ? { ...ownPing, ...groupedMine, n: groupedMine?.n || 1 }
            : ownPing;
        renderTrackingStatusCard(ride.getActiveShare?.(), ownMetrics);
        const sig = markers.map((m) => `${m.trainId || ''}:${m.lat}:${m.lng}:${m.n || 1}:${m.mine ? 1 : 0}:${m.at || 0}:${m.fixAt || ''}:${m.acceptedAt || ''}:${m.bearing || ''}:${m.trackingState || ''}:${m.accuracy || ''}:${m.railDistanceM || ''}:${m.speedMps || ''}:${m.heading || ''}:${m.motionClass || ''}:${m.trainStatus || ''}`).join('|');
        if (sig === lastMapPingSig) return;
        lastMapPingSig = sig;
        postToMap({
            type: 'nt-map-ride-pings',
            pings: markers,
            followTrainId: mapFollowTrainId(ride),
        });

        const others = markers.filter((m) => !m.mine).length;
        if (others > 0) {
            setStatus(`${others} rider${others === 1 ? '' : 's'} sharing on this corridor`);
        }
    } catch { /* optional */ }
}

export function syncMapShareChrome() {
    const btn = document.getElementById('map-tab-stop-btn');
    if (!btn) return;
    import('./ride-pings.js').then((ride) => {
        const mine = ride.getActiveShare();
        const on = !!mine;
        btn.classList.toggle('hidden', !on);
        if (on) {
            btn.removeAttribute('hidden');
            btn.setAttribute('aria-hidden', 'false');
        } else {
            btn.setAttribute('hidden', '');
            btn.setAttribute('aria-hidden', 'true');
        }
        if (!mine) {
            renderTrackingStatusCard(null);
            return;
        }
        const own = (ride.getCachedRidePings?.(mine.routeId) || []).find((p) => p.deviceId === getDeviceId());
        const pingAt = gpsPingSuccessAt({ ...(mine || {}), ...(own || {}) });
        const paused = trackingIsPaused(mine, own, pingAt);
        btn.textContent = paused ? 'Restart' : 'Stop sharing';
        btn.title = paused ? 'Restart sharing this train' : 'Stop sharing your location as this train';
        btn.setAttribute('aria-label', paused
            ? (mine.trainId ? `Restart sharing Train ${mine.trainId}` : 'Restart sharing')
            : (mine.trainId ? `Stop sharing Train ${mine.trainId}` : 'Stop sharing'));
        btn.classList.toggle('bg-red-50', !paused);
        btn.classList.toggle('dark:bg-red-950/40', !paused);
        btn.classList.toggle('border-red-200', !paused);
        btn.classList.toggle('dark:border-red-800', !paused);
        btn.classList.toggle('text-red-700', !paused);
        btn.classList.toggle('dark:text-red-300', !paused);
        btn.classList.toggle('hover:bg-red-100', !paused);
        btn.classList.toggle('dark:hover:bg-red-900/50', !paused);
        btn.classList.toggle('bg-blue-50', paused);
        btn.classList.toggle('dark:bg-blue-950/40', paused);
        btn.classList.toggle('border-blue-200', paused);
        btn.classList.toggle('dark:border-blue-800', paused);
        btn.classList.toggle('text-blue-700', paused);
        btn.classList.toggle('dark:text-blue-300', paused);
        btn.classList.toggle('hover:bg-blue-100', paused);
        btn.classList.toggle('dark:hover:bg-blue-900/50', paused);
        renderTrackingStatusCard(mine, own || null);
    }).catch(() => {});
}

function getDeviceId() {
    try {
        return localStorage.getItem('next_train_device_id') || '';
    } catch {
        return '';
    }
}

function startPingsPolling() {
    stopPingsPolling();
    const schedule = async () => {
        let ms = PINGS_POLL_MS;
        let allowRest = true;
        try {
            const ride = await import('./ride-pings.js');
            const id = $currentRouteId.get();
            if (ride.hasRidePingsListener?.(id)) {
                // Listener owns updates; paint from cache only, no REST.
                allowRest = false;
                ms = 15 * 1000;
            }
        } catch { /* keep REST interval */ }
        pingsTimer = setTimeout(async () => {
            if (document.getElementById('view-map')?.classList.contains('active')) {
                await syncRidePingsToMap($currentRouteId.get(), { allowRest });
            }
            if (pingsTimer) schedule();
        }, ms || PINGS_POLL_MS);
    };
    schedule();
}

function stopPingsPolling() {
    if (pingsTimer) clearTimeout(pingsTimer);
    pingsTimer = 0;
}

export function openContributePicker() {
    if (!LIVE_LOCATION_SHARE_UI_ENABLED) return;
    import('./ride-pings.js').then((m) => m.startPresenceShare({ source: 'map_presence' })).catch(() => {
        triggerHaptic();
        showContributeSheet();
    });
}

const TRIP_WATCH_KEY = 'ntTripWatchV1';
let tripWatchTimer = 0;

function scheduledTimeToMs(scheduledTime) {
    const sec = timeToSeconds(scheduledTime);
    if (!scheduledTime || !Number.isFinite(sec)) return NaN;
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() + sec * 1000;
}

export function clearTripWatch() {
    if (tripWatchTimer) {
        clearTimeout(tripWatchTimer);
        tripWatchTimer = 0;
    }
    try { safeStorage.removeItem(TRIP_WATCH_KEY); } catch { /* ignore */ }
}

/** After a train attach: later ask late vs didn’t board if they’re still at the station. */
export function scheduleTripWatch({ trainId, station, scheduledTime, routeId, destination } = {}) {
    clearTripWatch();
    if (!trainId) return;
    const depMs = scheduledTimeToMs(scheduledTime);
    const fireAt = Number.isFinite(depMs)
        ? depMs + 2 * 60 * 1000
        : Date.now() + 3 * 60 * 1000;
    const delay = Math.min(8 * 60 * 1000, Math.max(90 * 1000, fireAt - Date.now()));
    const payload = {
        trainId,
        station: station || '',
        scheduledTime: scheduledTime || '',
        routeId: routeId || '',
        destination: destination || '',
        fireAt: Date.now() + delay,
    };
    try { safeStorage.setItem(TRIP_WATCH_KEY, JSON.stringify(payload)); } catch { /* ignore */ }
    tripWatchTimer = setTimeout(() => runTripWatch(payload), delay);
}

export function resumeTripWatch() {
    if (tripWatchTimer) return;
    let raw = null;
    try { raw = JSON.parse(safeStorage.getItem(TRIP_WATCH_KEY) || 'null'); } catch { return; }
    if (!raw?.trainId) return;
    const delay = (raw.fireAt || 0) - Date.now();
    if (delay > 20 * 60 * 1000) {
        clearTripWatch();
        return;
    }
    tripWatchTimer = setTimeout(() => runTripWatch(raw), Math.max(0, delay));
}

async function runTripWatch(watch) {
    tripWatchTimer = 0;
    try { safeStorage.removeItem(TRIP_WATCH_KEY); } catch { /* ignore */ }
    const { getActiveShare, stopRideShare } = await import('./ride-pings.js');
    const mine = getActiveShare();
    if (!mine || String(mine.trainId || '') !== String(watch.trainId)) return;

    let pos;
    try {
        pos = await getPosition();
    } catch {
        return;
    }
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    lastCoords = { lat, lng, accuracy: pos.coords.accuracy };

    const st = stationCoords(watch.station);
    const stationM = st
        ? haversineM({ lat, lng }, { lat: st.lat, lng: st.lon ?? st.lng })
        : Infinity;
    if (stationM > STATION_NEAR_M) return;

    const pick = await promptOnTrainSheet({
        title: `Still at ${watch.station || 'the station'}?`,
        body: `Train ${watch.trainId} should have left. We can’t tell if it’s running late or you didn’t board.`,
        primary: 'Train is late',
        secondary: 'I didn’t board',
        tertiary: 'I’m on it',
    });

    if (pick === 'primary') {
        const { submitQuickDelayReport } = await import('./delay-reports.js');
        const result = await submitQuickDelayReport({
            routeId: watch.routeId || mine.routeId,
            trainId: watch.trainId,
            scheduledTime: watch.scheduledTime,
            station: watch.station,
            destination: watch.destination,
            status: 'late',
            lateBucket: 'unsure',
            source: 'trip_watch',
        });
        if (!result.ok && result.quiet) return;
        showToast(
            result.ok ? 'Thanks - we’ll show this train as late' : (result.message || 'Couldn’t send the late report'),
            result.ok ? 'success' : 'error',
        );
        return;
    }
    if (pick === 'secondary') {
        await stopRideShare({ quiet: true });
        showToast('Thanks - we stopped tracking you', 'success');
        return;
    }
    showToast(`Still showing you on train ${watch.trainId}`, 'info');
}

/**
 * Soft offer when a planner trip leaves within 15 minutes.
 * On tap: quick sign-in if needed, then share as a train tracker only if
 * the rider is close to the departure station.
 */
export function maybeOfferPlannerContribute() {
    const bannerId = 'planner-contribute-banner';
    let banner = document.getElementById(bannerId);
    const results = document.getElementById('planner-results-section');
    if (!results || results.classList.contains('hidden')) {
        banner?.remove();
        return;
    }

    const candidates = listContributeCandidates().filter((c) => c.source === 'planner');
    const c = candidates[0];
    if (!c?.trainId) {
        banner?.remove();
        return;
    }

    const untilSec = timeToSeconds(c.scheduledTime) - nowSeconds();
    if (untilSec > 15 * 60 || untilSec < -2 * 60) {
        banner?.remove();
        return;
    }

    const from = stationCoords(c.station);
    if (!relaxLiveShareGuards() && lastCoords && from) {
        const d = haversineM(lastCoords, { lat: from.lat, lng: from.lon ?? from.lng });
        if (d > 800) {
            banner?.remove();
            return;
        }
    }

    if (!banner) {
        banner = document.createElement('div');
        banner.id = bannerId;
        banner.className = 'mx-4 mb-3 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50';
        results.insertBefore(banner, results.firstChild);
    }

    const mins = Math.max(1, Math.round(Math.abs(untilSec) / 60));
    const when = untilSec >= 0 ? `Leaves in about ${mins} min` : `Due about ${mins} min ago`;
    banner.innerHTML = `
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <p class="text-[11px] font-black text-gray-900 dark:text-white">${when}.</p>
          <p class="text-[10px] text-gray-600 dark:text-gray-400 leading-snug">Share this trip to help other riders - and earn points.</p>
        </div>
        <button type="button" id="planner-contribute-go" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[10px] font-bold">Share this trip</button>
        <button type="button" id="planner-contribute-dismiss" class="shrink-0 p-1 text-gray-400" aria-label="Dismiss">✕</button>
      </div>`;
    document.getElementById('planner-contribute-go')?.addEventListener('click', () => {
        sharePlannerTrip(c);
    });
    document.getElementById('planner-contribute-dismiss')?.addEventListener('click', () => banner.remove());
}

async function sharePlannerTrip(c) {
    showToast('Checking you’re near the station…', 'info');
    let pos;
    try {
        pos = await getPosition();
    } catch {
        showToast('Location is needed to share this trip.', 'error');
        return;
    }
    lastCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const from = stationCoords(c.station);
    const nearStation = relaxLiveShareGuards() || (from
        ? haversineM(lastCoords, { lat: from.lat, lng: from.lon ?? from.lng }) <= 400
        : false);

    if (nearStation) {
        const { switchTab } = await import('./ui.js');
        switchTab('map');
        startOnTrainShare({
            trainId: c.trainId,
            station: c.station,
            destination: c.destination || '',
            routeId: c.routeId || $currentRouteId.get(),
            source: 'planner_contribute',
            skipVolunteer: true,
            scheduledTime: c.scheduledTime,
        });
        return;
    }

    await finishRideShare({
        trainId: null,
        station: c.station,
        destination: c.destination || '',
        routeId: c.routeId || $currentRouteId.get(),
        lat: lastCoords.lat,
        lng: lastCoords.lng,
        source: 'planner_presence_far',
    });
    const pick = await promptOnTrainSheet({
        title: 'You’re a bit far from the station',
        body: `Other riders can see you, but not as a train tracker for ${c.trainId}. Get closer to ${c.station || 'the station'} to appear on that train.`,
        primary: 'See trains near you',
        secondary: 'OK',
    });
    if (pick === 'primary') openNearbyTrainsModal({ lat: lastCoords.lat, lng: lastCoords.lng });
}

function pinnedMapFocus() {
    const region = $userRegion.get() || 'GP';
    const routeId = $currentRouteId.get() || safeStorage.getItem(`defaultRoute_${region}`) || '';
    return { region, routeId };
}

function mapFollowTrainId(ride) {
    if (pendingMapFocus?.trainId) return String(pendingMapFocus.trainId);
    if (viewedTrain?.trainId) return String(viewedTrain.trainId);
    const follow = getLiveTrainFollow();
    if (follow?.trainId) return String(follow.trainId);
    const active = ride?.getActiveShare?.();
    return active?.trainId ? String(active.trainId) : '';
}

function focusPinnedCorridorOnMap() {
    if (pendingMapFocus?.trainId || viewedTrain?.trainId || getLiveTrainFollow()?.trainId) return;
    const { region, routeId } = pinnedMapFocus();
    const routeName = ROUTES[routeId]?.name ? String(ROUTES[routeId].name).replace(/<->/g, ' to ') : '';
    const regionNames = { GP: 'Gauteng', WC: 'Western Cape', KZN: 'KwaZulu-Natal', EC: 'Eastern Cape' };
    setStatus(routeName || `${regionNames[region] || region} network`);
    postToMap({ type: 'nt-map-focus-route', region, routeId });
}

export function activateMapTab() {
    exposeEmbedBridge();
    ensureFrameSrc();
    acquireGeoWatch('map');
    const { region, routeId } = pinnedMapFocus();
    const routeName = ROUTES[routeId]?.name ? String(ROUTES[routeId].name).replace(/<->/g, ' to ') : '';
    const regionNames = { GP: 'Gauteng', WC: 'Western Cape', KZN: 'KwaZulu-Natal', EC: 'Eastern Cape' };
    setStatus(routeName || `${regionNames[region] || region} network`);
    if (frameLoaded) {
        focusInterestOrCorridor();
    }
    import('./ride-pings.js').then((m) => {
        m.stopShareIfIdle?.();
        const id = $currentRouteId.get();
        if (id && !m.hasRidePingsListener?.(id)) m.startRidePingsListener?.(id, { force: true });
    }).catch(() => {});
    startPingsPolling();
    syncMapShareChrome();
}

export function deactivateMapTab() {
    hideContributeSheet();
    stopPingsPolling();
    releaseGeoWatch('map');
    import('./ride-pings.js').then((m) => {
        // Listeners (and the sharer watching others) drop the RTDB watch off-map.
        // Sharer GPS uses the `share` geo holder + onboard loop, which stay up.
        m.stopRidePingsListener?.();
    }).catch(() => {});
}

function mapTabFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isMapTabFullscreen() {
    const host = document.getElementById('view-map');
    const active = mapTabFullscreenElement();
    return !!(host && active && (active === host || host.contains(active)));
}

function notifyMapFullscreen(on) {
    postToMap({ type: 'nt-map-fullscreen', on: !!on });
}

export function fullscreenMapTab() {
    const host = document.getElementById('view-map');
    if (!host) return false;
    try {
        if (isMapTabFullscreen()) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            if (!exit) return false;
            const result = exit.call(document);
            if (result && typeof result.catch === 'function') result.catch(() => {});
            return true;
        }
        const req = host.requestFullscreen || host.webkitRequestFullscreen;
        if (!req) return false;
        const result = req.call(host);
        if (result && typeof result.catch === 'function') result.catch(() => {});
        return true;
    } catch {
        return false;
    }
}

function bindMapFullscreenChrome() {
    if (typeof document === 'undefined' || window.__ntMapFullscreenBound) return;
    window.__ntMapFullscreenBound = true;
    const sync = () => notifyMapFullscreen(isMapTabFullscreen());
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
}

function bindTrackingRestoreDrag() {
    const el = document.getElementById('map-tracking-restore');
    const host = el?.parentElement;
    if (!el || !host || el.dataset.ntDragBound === '1') return;
    el.dataset.ntDragBound = '1';
    const saved = readMapOverlayPos(MAP_PILL_POS_KEY);
    if (saved) {
        el.style.left = `${saved.left}px`;
        el.style.top = `${saved.top}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
    }
    let dragging = false;
    let grabX = 0;
    let grabY = 0;
    let startX = 0;
    let startY = 0;
    el.addEventListener('pointerdown', (ev) => {
        if (ev.button != null && ev.button !== 0) return;
        const r = el.getBoundingClientRect();
        dragging = true;
        restoreDragMoved = false;
        startX = ev.clientX;
        startY = ev.clientY;
        grabX = ev.clientX - r.left;
        grabY = ev.clientY - r.top;
        try { el.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) restoreDragMoved = true;
        if (!restoreDragMoved) return;
        ev.preventDefault();
        const box = host.getBoundingClientRect();
        const left = ev.clientX - box.left - grabX;
        const top = ev.clientY - box.top - grabY;
        const maxL = Math.max(8, box.width - el.offsetWidth - 8);
        const maxT = Math.max(8, box.height - el.offsetHeight - 8);
        el.style.left = `${Math.min(maxL, Math.max(8, left))}px`;
        el.style.top = `${Math.min(maxT, Math.max(8, top))}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
    });
    el.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        if (!restoreDragMoved) return;
        try {
            sessionStorage.setItem(MAP_PILL_POS_KEY, JSON.stringify({
                left: parseFloat(el.style.left),
                top: parseFloat(el.style.top),
            }));
        } catch { /* ignore */ }
    });
}

function bindTrackingCardDrag() {
    const el = document.getElementById('map-tracking-card');
    if (!el || el.dataset.ntDragBound === '1') return;
    el.dataset.ntDragBound = '1';
    resetTrackingCardDock();
    let dragging = false;
    let startY = 0;
    let lastY = 0;
    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        const dy = Math.max(0, lastY - startY);
        el.style.transition = 'transform 0.22s ease-out';
        if (dy > 80) {
            el.style.transform = `translateY(${Math.max(dy, el.getBoundingClientRect().height)}px)`;
            trackingCardMode = 'minimized';
            syncRidePingsToMap();
            setTimeout(() => {
                el.style.transition = 'none';
                el.style.transform = '';
                requestAnimationFrame(() => { el.style.transition = ''; });
            }, 220);
            return;
        }
        el.style.transform = '';
        setTimeout(() => { el.style.transition = ''; }, 220);
    };
    el.addEventListener('pointerdown', (ev) => {
        if (ev.button != null && ev.button !== 0) return;
        if (ev.target?.closest?.('button, a, input, textarea, select')) return;
        const scroller = document.getElementById('map-tracking-card-body');
        if (scroller?.contains(ev.target) && scroller.scrollTop > 2) return;
        dragging = true;
        startY = ev.clientY;
        lastY = ev.clientY;
        el.style.transition = 'none';
        try { el.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        lastY = ev.clientY;
        const dy = Math.max(0, ev.clientY - startY);
        if (dy > 0) ev.preventDefault();
        el.style.transform = dy ? `translateY(${dy}px)` : '';
    }, { passive: false });
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
}

async function shareLiveTrain() {
    const ride = await import('./ride-pings.js');
    const { buildLiveTrainShareUrl } = await import('./share-links.js');
    const active = ride.getActiveShare?.();
    if (!active?.trainId) return;
    const dest = trainTerminusName(active.trainId, active.destination);
    const url = buildLiveTrainShareUrl({
        trainId: active.trainId,
        routeId: active.routeId,
        destination: dest,
    });
    const title = dest ? `Train ${active.trainId} to ${dest} is live` : `Train ${active.trainId} is live`;
    const text = dest
        ? `A rider is sharing Train ${active.trainId} toward ${dest} in Next Train.`
        : `A rider is sharing Train ${active.trainId} in Next Train.`;
    triggerHaptic();
    try {
        if (navigator.share) await navigator.share({ title, text, url });
        else {
            await navigator.clipboard.writeText(url);
            showToast('Live train link copied', 'success');
        }
    } catch {
        try {
            await navigator.clipboard.writeText(url);
            showToast('Live train link copied', 'success');
        } catch {
            showToast('Could not share link.', 'error');
        }
    }
}

function tickTrackingShareReadout() {
    const card = document.getElementById('map-tracking-card');
    const restore = document.getElementById('map-tracking-restore');
    const cardOn = !!(card && !card.classList.contains('hidden'));
    const pillOn = !!(restore && !restore.classList.contains('hidden'));
    if (!cardOn && !pillOn) return;
    const gps = document.getElementById('map-tracking-gps');
    const at = Number(gps?.getAttribute('data-nt-gps-at') || 0);
    if (!at) return;
    if (gps) gps.textContent = formatGpsPingAge(at);
    const seen = document.getElementById('map-tracking-last-seen');
    const place = seen?.getAttribute('data-nt-last-place') || '';
    if (seen && place) seen.textContent = trackingLastSeenLine(place, at);
    const cardState = card?.getAttribute('data-nt-track-state') || '';
    const saidHeld = /Paused|Cancelled|Stuck|GPS lost/.test(cardState);
    if ((Date.now() - at) >= Math.max(RIDE_COAST_MAX_MS, RIDE_GPS_STALE_MS) && !saidHeld) {
        import('./ride-pings.js').then((ride) => {
            const active = ride.getActiveShare?.();
            const own = active
                ? (ride.getCachedRidePings?.(active.routeId) || []).find((p) => p.deviceId === getDeviceId())
                : null;
            renderTrackingStatusCard(active, viewedTrain?.ping || own || null);
        }).catch(() => {});
    }
}

function locateSharedTrainOnMap() {
    import('./ride-pings.js').then((ride) => {
        const active = ride.getActiveShare?.();
        if (active?.trainId) focusTrainOnMap(active.trainId);
    }).catch(() => {});
}

export function bindMapTabUi() {
    if (typeof document === 'undefined' || window.__ntMapTabBound) return;
    window.__ntMapTabBound = true;
    if (!window.__ntTrackingReadoutTick) {
        window.__ntTrackingReadoutTick = setInterval(tickTrackingShareReadout, 1000);
    }
    bindMapOverrideSaveListener();
    window.__ntFullscreenMapTab = fullscreenMapTab;
    exposeEmbedBridge();
    bindTrackingRestoreDrag();
    bindTrackingCardDrag();
    bindMapFullscreenChrome();
    subscribeGeoFix((fix) => {
        applyGeoFix(fix);
        postFixToMap('nt-map-user-location', fix);
        const mapOn = document.getElementById('view-map')?.classList.contains('active');
        if (mapOn && lastCoords) {
            setStatus(`You’re here · ±${Math.round(lastCoords.accuracy || 0)} m`);
        }
    });
    setInterval(() => {
        const mapOn = document.getElementById('view-map')?.classList.contains('active');
        if (mapOn) syncRidePingsToMap();
        const card = document.getElementById('map-tracking-card');
        const restore = document.getElementById('map-tracking-restore');
        if (card?.classList.contains('hidden') && restore?.classList.contains('hidden')) return;
        import('./ride-pings.js').then((ride) => {
            const active = ride.getActiveShare?.();
            const follow = getLiveTrainFollow();
            const trainId = viewedTrain?.trainId || follow?.trainId || active?.trainId;
            if (!trainId) return;
            const routeId = viewedTrain?.routeId || follow?.routeId || active?.routeId;
            const pings = ride.getCachedRidePings?.(routeId) || [];
            const trainPings = pings.filter((p) => String(p.trainId || '') === String(trainId) && ride.isLiveTrainShareActive?.(p));
            if (viewedTrain?.trainId && !trainPings.length) {
                viewedTrain = null;
                trackingCardMode = 'dismissed';
                renderTrackingStatusCard(active, null);
                return;
            }
            const own = trainPings.find((p) => p.deviceId === getDeviceId());
            const ping = viewedTrain?.trainId
                ? (trainPings[0] || null)
                : (own || null);
            if (viewedTrain?.trainId && ping) {
                viewedTrain = { ...viewedTrain, ping, n: trainPings.length || viewedTrain.n || 1 };
            }
            renderTrackingStatusCard(active, ping);
        }).catch(() => {});
    }, 1000);
    if (document.getElementById('view-map')?.classList.contains('active')) {
        acquireGeoWatch('map');
    }

    // Hide share controls until LIVE_LOCATION_SHARE_UI_ENABLED ships.
    if (!LIVE_LOCATION_SHARE_UI_ENABLED) {
        ['map-tab-contribute-btn', 'map-tab-share-btn', 'map-contribute-sheet', 'nt-nearby-presence'].forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.classList.add('hidden');
            el.setAttribute('hidden', '');
            el.setAttribute('aria-hidden', 'true');
        });
    }

    document.getElementById('map-tab-contribute-btn')?.addEventListener('click', () => {
        openContributePicker();
    });
    document.getElementById('map-tab-nearby-btn')?.addEventListener('click', () => {
        triggerHaptic();
        openNearbyTrainsModal();
    });
    document.getElementById('map-tab-stop-btn')?.addEventListener('click', async () => {
        triggerHaptic();
        const ride = await import('./ride-pings.js');
        const mine = ride.getActiveShare?.();
        const own = mine
            ? (ride.getCachedRidePings?.(mine.routeId) || []).find((p) => p.deviceId === getDeviceId())
            : null;
        const pingAt = gpsPingSuccessAt({ ...(mine || {}), ...(own || {}) });
        if (mine && trackingIsPaused(mine, own, pingAt)) {
            const result = await ride.resumeRideShare?.();
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        } else {
            const result = await ride.stopRideShare();
            if (!result.ok && result.message) showToast(result.message, 'error');
        }
        syncMapShareChrome();
        syncRidePingsToMap();
    });
    document.getElementById('map-tracking-stop')?.addEventListener('click', async () => {
        triggerHaptic();
        const { stopRideShare } = await import('./ride-pings.js');
        const result = await stopRideShare();
        if (!result.ok && result.message) showToast(result.message, 'error');
        syncMapShareChrome();
        syncRidePingsToMap();
    });
    const onVote = async (vote) => {
        const row = document.getElementById('map-tracking-votes');
        const routeId = row?.dataset.routeId || '';
        const sharerDeviceId = row?.dataset.sharer || '';
        if (!routeId || !sharerDeviceId) return;
        triggerHaptic();
        const result = await castRideVote({ routeId, sharerDeviceId, vote });
        if (!result.ok && result.message) {
            showToast(result.message, 'error');
            return;
        }
        if (result.vote === 1) showToast('Thanks. Marked as accurate.', 'success');
        else if (result.vote === -1) showToast('Thanks. Marked as not here.', 'info');
        const tally = rideVoteTally(getRideVotesForSharer(routeId, sharerDeviceId), { sharerDeviceId });
        setTrackingVoteRow({ show: true, routeId, sharerDeviceId, up: tally.up, down: tally.down });
        lastMapPingSig = '';
        syncRidePingsToMap(routeId);
    };
    document.getElementById('map-tracking-vote-up')?.addEventListener('click', () => { onVote(1).catch(() => {}); });
    document.getElementById('map-tracking-vote-down')?.addEventListener('click', () => { onVote(-1).catch(() => {}); });
    document.getElementById('map-tracking-toggle')?.addEventListener('click', async () => {
        triggerHaptic();
        const ride = await import('./ride-pings.js');
        const mine = ride.getActiveShare?.();
        if (!mine) return;
        const own = (ride.getCachedRidePings?.(mine.routeId) || []).find((p) => p.deviceId === getDeviceId());
        const pingAt = gpsPingSuccessAt({ ...(mine || {}), ...(own || {}) });
        if (trackingIsPaused(mine, own, pingAt)) {
            const result = await ride.resumeRideShare?.();
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        } else {
            const result = await ride.pauseRideShare?.({ reason: 'user' });
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        }
        syncMapShareChrome();
        syncRidePingsToMap();
    });
    document.getElementById('map-tracking-refresh')?.addEventListener('click', async () => {
        triggerHaptic();
        const btn = document.getElementById('map-tracking-refresh');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Refreshing…';
        }
        try {
            const ride = await import('./ride-pings.js');
            const result = await ride.refreshRideShareGps?.();
            if (!result?.ok && result?.message) showToast(result.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Refresh GPS';
            }
            syncMapShareChrome();
            syncRidePingsToMap();
        }
    });
    document.getElementById('map-tracking-join')?.addEventListener('click', () => {
        const trainId = String(viewedTrain?.trainId || '').trim();
        if (!trainId) return;
        triggerHaptic();
        contributeForTrain({
            trainId,
            routeId: viewedTrain?.routeId || $currentRouteId.get(),
            station: viewedTrain?.ping?.station || document.getElementById('station-select')?.value || '',
            destination: viewedTrain?.destination || viewedTrain?.ping?.destination || '',
            source: 'map_join',
            skipVolunteer: true,
        });
    });
    document.getElementById('map-tracking-share')?.addEventListener('click', () => {
        shareLiveTrain();
    });
    document.getElementById('map-tracking-minimize')?.addEventListener('click', () => {
        trackingCardMode = 'minimized';
        syncRidePingsToMap();
    });
    document.getElementById('map-tracking-timing')?.addEventListener('click', () => {
        const el = document.getElementById('map-tracking-timing');
        const trainId = String(el?.dataset.trainId || '').trim();
        const routeId = String(el?.dataset.routeId || '').trim();
        if (!trainId || !routeId) {
            showToast('Full timetable for this train is not available.', 'error');
            return;
        }
        triggerHaptic();
        import('./planner-ui.js').then((mod) => {
            if (typeof mod.openPlannerTrainSheet === 'function') mod.openPlannerTrainSheet(routeId, trainId);
            else showToast('Full timetable for this train is not available.', 'error');
        }).catch(() => {
            showToast('Full timetable for this train is not available.', 'error');
        });
    });
    document.getElementById('map-tracking-restore-open')?.addEventListener('click', (ev) => {
        if (restoreDragMoved) {
            ev.preventDefault();
            restoreDragMoved = false;
            return;
        }
        showTrackingStatusCard({ keepViewed: true });
    });
    document.getElementById('map-tracking-locate')?.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (restoreDragMoved) {
            restoreDragMoved = false;
            return;
        }
        triggerHaptic();
        locateSharedTrainOnMap();
    });
    window.addEventListener('nt-ride-pings-updated', (ev) => {
        syncMapShareChrome();
        if (document.getElementById('view-map')?.classList.contains('active')) {
            syncRidePingsToMap(ev?.detail?.routeId);
        }
    });
    // Back-compat if old Share button id remains in cache
    document.getElementById('map-tab-share-btn')?.addEventListener('click', () => {
        openContributePicker();
    });
    document.getElementById('map-contribute-cancel')?.addEventListener('click', hideContributeSheet);
    document.getElementById('nt-nearby-close')?.addEventListener('click', hideNearbyTrainsModal);
    document.getElementById('nt-nearby-dismiss')?.addEventListener('click', hideNearbyTrainsModal);
    document.getElementById('nt-admin-publish-train-btn')?.addEventListener('click', () => {
        publishAdminManualTrain();
    });
    document.getElementById('nt-nearby-trains-modal')?.addEventListener('click', (e) => {
        if (e.target?.id === 'nt-nearby-trains-modal') hideNearbyTrainsModal();
    });
    document.getElementById('nt-nearby-presence')?.addEventListener('click', async () => {
        if (!LIVE_LOCATION_SHARE_UI_ENABLED) return;
        hideNearbyTrainsModal();
        const { getActiveShare, startPresenceShare } = await import('./ride-pings.js');
        if (getActiveShare()) return;
        startPresenceShare({ source: 'nearby_presence', skipVolunteer: true, openNearby: false });
    });
    resumeTripWatch();
    bindParkedWatchLifecycle();
    const parked = readParkedWatch();
    if (parked?.aborted) maybeOfferParkedResume();
    else if (parked?.watching && (parked.until || 0) > Date.now()) startParkedTrainWatch(parked);

    document.getElementById('map-tab-retry')?.addEventListener('click', () => {
        ensureFrameSrc(true);
    });

    const frame = frameEl();
    frame?.addEventListener('load', () => {
        try {
            const doc = frame.contentDocument;
            const nestedSpa = !!(doc && (
                doc.getElementById('bottom-nav')
                || doc.getElementById('nt-header')
                || doc.documentElement?.classList.contains('nt-map-iframe-escape')
            ));
            if (nestedSpa) {
                let innerHref = '';
                try { innerHref = frame.contentWindow?.location?.href || ''; } catch { innerHref = ''; }
                const bounced = /[?&]ntMapEsc=1/.test(innerHref) || /[?&]ntMapEsc=1/.test(frame.getAttribute('src') || '');
                if (bounced) {
                    showFrameFallback();
                    return;
                }
                const src = frame.getAttribute('src') || '';
                if (!/\/map\.html/.test(src)) {
                    ensureFrameSrc(true);
                    return;
                }
                // Layout bounce to map.html is in flight — wait for the next load.
                return;
            }
        } catch { /* cross-origin */ }
        let mapReady = false;
        try {
            const href = frame.contentWindow?.location?.href || '';
            const doc = frame.contentDocument;
            mapReady = !!(href && href !== 'about:blank' && doc && (doc.getElementById('map') || doc.getElementById('map-cold-start')));
        } catch { /* chrome-error:// and other blocked documents */ }
        if (!mapReady) {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                showFrameFallback('offline');
            }
            return;
        }
        frameLoaded = true;
        if (frameWatchdog) clearTimeout(frameWatchdog);
        document.getElementById('map-tab-placeholder')?.classList.add('hidden');
        document.getElementById('map-tab-fallback')?.classList.add('hidden');
        lastMapPingSig = '';
        try {
            frame.contentWindow?.postMessage({ type: 'nt-map-admin', authed: isAdminAuthed() }, '*');
        } catch { /* ignore */ }
        focusInterestOrCorridor();
    });
    frame?.addEventListener('error', () => {
        if (!frameLoaded) showFrameFallback(navigator.onLine === false ? 'offline' : 'generic');
    });

    window.addEventListener('message', (ev) => {
        const data = ev?.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'nt-map-location' && typeof data.lat === 'number') {
            lastCoords = {
                lat: data.lat,
                lng: data.lng,
                accuracy: data.accuracy,
                t: Date.now(),
            };
            setStatus(`You’re here · ±${Math.round(lastCoords.accuracy || 0)} m`);
        }
        if (data.type === 'nt-map-request-locate') {
            locateOnMapTab();
        }
        if (data.type === 'nt-map-join-train' && data.trainId) {
            const routeId = $currentRouteId.get();
            const station = document.getElementById('station-select')?.value || data.station || '';
            contributeForTrain({
                trainId: String(data.trainId),
                scheduledTime: data.scheduledTime || '',
                station,
                destination: data.destination || '',
                routeId: data.routeId || routeId,
                source: 'map_join',
                skipVolunteer: true,
            });
        }
        if (data.type === 'nt-map-stop-share') {
            import('./ride-pings.js').then(async ({ stopRideShare }) => {
                const result = await stopRideShare();
                if (!result.ok && result.message) showToast(result.message, 'error');
                syncMapShareChrome();
                lastMapPingSig = '';
                syncRidePingsToMap();
            }).catch(() => {});
        }
        if (data.type === 'nt-map-resume-share') {
            import('./ride-pings.js').then(async ({ resumeRideShare }) => {
                const result = await resumeRideShare();
                if (!result?.ok && result?.message) showToast(result.message, 'error');
                syncMapShareChrome();
                lastMapPingSig = '';
                syncRidePingsToMap();
            }).catch(() => {});
        }
        if (data.type === 'nt-map-pause-share') {
            import('./ride-pings.js').then(async ({ pauseRideShare }) => {
                const result = await pauseRideShare({ reason: 'user' });
                if (!result?.ok && result?.message) showToast(result.message, 'error');
                syncMapShareChrome();
                lastMapPingSig = '';
                syncRidePingsToMap();
            }).catch(() => {});
        }
        if (data.type === 'nt-map-open-timetable') {
            const trainId = String(data.trainId || '').trim();
            const routeId = String(data.routeId || '').trim() || $currentRouteId.get();
            if (!trainId || !routeId) return;
            import('./planner-ui.js').then((mod) => {
                if (typeof mod.openPlannerTrainSheet === 'function') {
                    mod.openPlannerTrainSheet(routeId, trainId);
                }
            }).catch(() => {
                showToast('Full timetable for this train is not available.', 'error');
            });
        }
        if (data.type === 'nt-map-show-tracking-details' && data.trainId) {
            import('./ride-pings.js').then((ride) => {
                const active = ride.getActiveShare?.();
                const mine = !!(active?.trainId && String(active.trainId) === String(data.trainId));
                showTrackingStatusCard({
                    viewed: {
                        trainId: String(data.trainId),
                        routeId: data.routeId || $currentRouteId.get(),
                        ping: data.ping || null,
                        n: data.n || 1,
                        mine,
                    },
                });
            }).catch(() => {});
        }
        if (data.type === 'nt-map-close-tracking') {
            hideTrackingDetailsCard();
        }
    });
}

if (typeof window !== 'undefined') {
    window.activateMapTab = activateMapTab;
    window.openContributePicker = openContributePicker;
    window.contributeForTrain = contributeForTrain;
    window.startOnTrainShare = startOnTrainShare;
    window.focusTrainOnMap = focusTrainOnMap;
    window.maybePromptLocateOnTrain = maybePromptLocateOnTrain;
    window.maybeOfferPlannerContribute = maybeOfferPlannerContribute;
    window.openNearbyTrainsModal = openNearbyTrainsModal;
    window.clearTripWatch = clearTripWatch;
    window.bindMapTabUi = bindMapTabUi;
    window.locateOnMapTab = locateOnMapTab;
    window.syncMapShareChrome = syncMapShareChrome;
    window.showTrackingStatusCard = showTrackingStatusCard;
    // Legacy name used by map-app share FAB — route to contribute picker
    window.shareMyLocation = openContributePicker;
    window.promptOnTrainSheet = promptOnTrainSheet;
    window.maybeOfferParkedResume = maybeOfferParkedResume;
    window.startParkedTrainWatch = startParkedTrainWatch;
    window.fullscreenMapTab = fullscreenMapTab;
    window.__ntFullscreenMapTab = fullscreenMapTab;
}
