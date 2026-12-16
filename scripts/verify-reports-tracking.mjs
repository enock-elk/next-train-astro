/**
 * Report freshness, tracking window, nearby ranking.
 * Run: node scripts/verify-reports-tracking.mjs
 */
import {
    TRACKING_WINDOW_SEC,
    compareNearbyTrainLikelihood,
    isGhostTrackable,
    progressAlongStopsDetailed,
    journeyPositionLabel,
    timetableDeviation,
    alignBearingToJourney,
    railPathForTrain,
    listTrainsInWindow,
    liveMapTrainBan,
} from '../src/lib/train-ghosts.js';
import {
    closestPointOnPath,
    trustedEdgeThresholdM,
    projectToTrustedFeature,
    trackBearingDeg,
    TRACKER_SNAP_MAX_M,
    paintedPathForRoute,
} from '../src/lib/rail-tracks.js';
import {
    adaptiveOnboardPingMs,
    shareUploadDue,
    SHARE_UPLOAD_TIMEOUT_MS,
    SHARE_UPLOAD_STALL_MS,
    compactPingsForMap,
    consensusProjectedPings,
    isRidePingGpsStale,
    isTrackingInterchange,
    ONBOARD_FAST_PING_MS,
    ONBOARD_MOVING_PING_MS,
    ONBOARD_STATIONARY_PING_MS,
    SHARE_EAGER_GPS_MS,
    SHARE_GPS_MISS_LIMIT,
    STANDARD_TRAIN_LENGTH_M,
    RIDE_SHARE_IDLE_MS,
    RIDE_SHARE_MAX_MS,
    shareRecordedEnd,
    blendSameTrainSharers,
    pingPublicTrainId,
    projectTrainTrackerFix,
    terminusStopShouldFire,
    atTerminusPlatform,
    remainingCorridorTerminusFromStops,
    shouldPromptLeftTrain,
    TRACKING_STATE,
    updateDirectionObservation,
    SHARE_PROMPT_TIMEOUT_MS,
    REVERSE_SUSTAIN_MS,
    DWELL_PROMPT_MS,
    OFFTRACK_PROMPT_MS,
    TRAIN_STATUS,
    rideVoteTally,
    shareEligibilityForTrain,
} from '../src/lib/ride-pings.js';
import {
    formatGpsPingAge,
    formatGpsPingClock,
    formatLastSeenWithPingClock,
    gpsPingSuccessAt,
    RIDE_COAST_MAX_MS,
    RIDE_GPS_STALE_MS,
    RIDE_INTERPOLATION_MAX_MS,
    isRidePingCoastOver,
} from '../src/lib/gps-freshness.js';
import { refineMotionFix, confirmStationaryWatchTick, reusableGeoFix, locateFixOrLast, GEO_REUSE_MAX_AGE_MS } from '../src/lib/geo-watch.js';
import { $globalExclusions } from '../src/store.js';
import {
    applyMotionFusionToFix,
    classifyMotion,
    deadReckonFix,
    fusedHeadingFromPing,
    fusedSpeedFromPing,
    imuPredictFromGpsAnchor,
    ingestMotionGpsFix,
    mixHeading,
    peekMotionFusion,
    readPingMotionClass,
    resetMotionFusionForTest,
    startMotionFusion,
    wrap360,
} from '../src/lib/motion-fusion.js';
import { readFileSync } from 'node:fs';
import {
    WEEKDAY_REPORT_MAX_AGE_MS,
    WEEKEND_REPORT_MAX_AGE_MS,
    reportSurfaceWindowMs,
    isReportStillLive,
    isAfterReportCurfew,
    isSameLocalDay,
    expiredReportsFromToday,
    routeHasNoScheduledTrains,
} from '../src/lib/delay-reports.js';

const failures = [];
function assert(cond, msg) {
    if (!cond) failures.push(msg);
}

assert(TRACKING_WINDOW_SEC === 45 * 60, 'tracking window is 45 minutes');
assert(TRACKER_SNAP_MAX_M === 100, 'train fixes never widen beyond 100m');
assert(WEEKDAY_REPORT_MAX_AGE_MS === 60 * 60 * 1000, 'weekday reports last one hour');
assert(WEEKEND_REPORT_MAX_AGE_MS === 3 * 60 * 60 * 1000, 'weekend reports keep a 3-hour window');
assert(reportSurfaceWindowMs('weekday') === WEEKDAY_REPORT_MAX_AGE_MS, 'weekday surface window');
assert(reportSurfaceWindowMs('saturday') === WEEKEND_REPORT_MAX_AGE_MS, 'saturday surface window');
assert(reportSurfaceWindowMs('sunday') === WEEKEND_REPORT_MAX_AGE_MS, 'sunday surface window');

const nowMs = Date.parse('2026-09-10T11:00:00+02:00');
const nowSec = 11 * 3600;
const fresh = {
    timestamp: nowMs - 20 * 60 * 1000,
    scheduledTime: '10:30:00',
    trainStatus: 'late',
    lateBucket: '11-20',
    statusOpen: 'open',
};
assert(isReportStillLive(fresh, { nowMs, nowSec, dayType: 'weekday' }), 'fresh weekday late report stays');

const hourOld = { ...fresh, timestamp: nowMs - 61 * 60 * 1000 };
assert(!isReportStillLive(hourOld, { nowMs, nowSec, dayType: 'weekday' }), 'weekday reports older than an hour hide');
assert(isReportStillLive(hourOld, { nowMs, nowSec, dayType: 'saturday' }), 'weekend reports can stay past one hour');

const wayPast = {
    timestamp: nowMs - 10 * 60 * 1000,
    scheduledTime: '08:00:00',
    trainStatus: 'early',
    statusOpen: 'open',
};
assert(!isReportStillLive(wayPast, { nowMs, nowSec, dayType: 'weekday' }), 'trains well past their time hide');

const finished = {
    finished: true,
    started: true,
    nowSec,
    stops: [{ seconds: nowSec - 2 * 3600 }, { seconds: nowSec - 2 * 3600 }],
};
assert(!isGhostTrackable(finished, nowSec), 'ghost two hours after last stop is not trackable');

const justArrived = {
    finished: true,
    started: true,
    nowSec,
    stops: [{ seconds: nowSec - 600 }, { seconds: nowSec - 600 }],
};
assert(isGhostTrackable(justArrived, nowSec), 'ghost 10 minutes after last stop stays trackable');

const ranked = [
    { trainId: 'far', metres: 4000, plausible: false, ghost: { finished: false } },
    { trainId: 'done', metres: 80, plausible: true, ghost: { finished: true } },
    { trainId: 'near', metres: 120, plausible: true, ghost: { finished: false } },
].sort(compareNearbyTrainLikelihood);
assert(ranked[0].trainId === 'near', 'most likely nearby train is first');
assert(ranked[1].trainId === 'done', 'just-finished trains rank after live ones');
assert(ranked[2].trainId === 'far', 'implausible trains rank last');

const mixedFeature = {
    properties: { chordHops: 1 },
    geometry: {
        type: 'LineString',
        coordinates: [[28, -25], [28.001, -25], [28.002, -25], [28.03, -25]],
    },
};
const trustedThreshold = trustedEdgeThresholdM(mixedFeature);
assert(trustedThreshold >= 250 && trustedThreshold <= 700, 'mixed route derives a bounded trusted-edge threshold');
assert(
    trustedEdgeThresholdM({ ...mixedFeature, properties: { chordHops: 0 } }) > 1000,
    'chord-free OSM route keeps its full geometry'
);
const chordMidpoint = projectToTrustedFeature(mixedFeature, -25, 28.016);
assert(
    chordMidpoint?.distanceM > TRACKER_SNAP_MAX_M,
    'a point on the long synthetic chord is not accepted as trusted rail'
);
const closestRailPoint = closestPointOnPath([[0, 0], [0, 0.01]], 0.001, 0.005);
assert(
    Math.abs(closestRailPoint?.lat || 0) < 0.000001
        && Math.abs((closestRailPoint?.lon || 0) - 0.005) < 0.000001,
    'selected-path distance projects onto the rail segment, not only its vertices'
);
assert(
    closestRailPoint?.distanceM > 110 && closestRailPoint?.distanceM < 112,
    'selected-path distance reports metres to the closest rail point'
);
assert(
    closestRailPoint?.pathFraction > 0.49 && closestRailPoint?.pathFraction < 0.51,
    'selected-path projection records journey progress'
);
assert(
    Number.isFinite(closestRailPoint?.trackBearing)
        && Math.abs((((closestRailPoint.trackBearing % 360) + 360) % 360) - 90) < 1,
    'east-west rail segment reports a local eastward track bearing'
);
assert(Math.abs(trackBearingDeg(0, 0, 0.01, 0)) < 1, 'northbound segment bearing is ~0');
assert(Math.abs(trackBearingDeg(0, 0, 0, 0.01) - 90) < 1, 'eastbound segment bearing is ~90');
assert(alignBearingToJourney(90, 270) === 270, 'undirected east tangent flips to match westbound travel');
assert(alignBearingToJourney(15, 10) === 15, 'track tangent close to travel is kept');
assert(alignBearingToJourney(null, 42) === 42, 'missing track tangent falls back to journey heading');

const stationaryFix = refineMotionFix(
    { lat: -25, lng: 28.00007, accuracy: 10, heading: null, speedMps: 1.1, t: 11000 },
    { lat: -25, lng: 28, accuracy: 10, heading: 90, speedMps: 0, t: 1000 }
);
assert(stationaryFix?.speedMps === 0 && stationaryFix.stationary, 'GPS drift inside accuracy clamps to stationary');
const movingFix = refineMotionFix(
    { lat: -25, lng: 28.001, accuracy: 5, heading: null, speedMps: null, t: 11000 },
    { lat: -25, lng: 28, accuracy: 5, heading: null, speedMps: null, t: 1000 }
);
assert(movingFix?.speedMps > 8 && movingFix?.heading > 80 && movingFix?.heading < 100, 'meaningful movement derives speed and heading');
assert(refineMotionFix(
    { lat: -25, lng: 28.1, accuracy: 5, heading: 90, speedMps: 5, t: 2000 },
    { lat: -25, lng: 28, accuracy: 5, heading: 90, speedMps: 5, t: 1000 }
) === null, 'implausible GPS jump is rejected');
const poorAccuracyFix = refineMotionFix(
    { lat: -25, lng: 28.0006, accuracy: 200, heading: 90, speedMps: 12, t: 6000 },
    { lat: -25, lng: 28, accuracy: 200, heading: null, speedMps: 0, t: 1000 }
);
assert(poorAccuracyFix?.speedMps === 0 && poorAccuracyFix.stationary, 'poor-accuracy displacement cannot impersonate train speed');
const homeJitter = refineMotionFix(
    { lat: -25, lng: 28.00008, accuracy: 18, heading: null, speedMps: 1.6, t: 11000 },
    { lat: -25, lng: 28, accuracy: 18, heading: null, speedMps: 0, t: 1000 }
);
assert(homeJitter?.speedMps === 0 && homeJitter.stationary, '5 km/h OS jitter inside the accuracy circle is stationary');
const walkFive = refineMotionFix(
    { lat: -25, lng: 28.00014, accuracy: 6, heading: null, speedMps: 1.39, t: 11000 },
    { lat: -25, lng: 28, accuracy: 6, heading: null, speedMps: 0, stationary: true, t: 1000 }
);
assert(walkFive && !walkFive.stationary && walkFive.speedMps >= 1.2 && walkFive.speedMps < 2, 'real 5 km/h walking still reports speed');
assert(refineMotionFix(
    { lat: -25, lng: 28, accuracy: 20, heading: null, speedMps: 1.6, t: 1000 },
    null
)?.speedMps === 0, 'first GPS sample does not show jitter as speed');
assert(refineMotionFix(
    { lat: -25, lng: 28.01, accuracy: 5, heading: 90, speedMps: 10, t: 1000 },
    { lat: -25, lng: 28, accuracy: 5, heading: 90, speedMps: 10, t: 1000 }
) === null, 'non-newer GPS timestamp is ignored');
const heardAgain = confirmStationaryWatchTick(
    { lat: -25.75, lng: 28.19, accuracy: 12, heading: null, speedMps: 0, t: 1000 },
    { lat: -25.75, lng: 28.19, accuracy: 12, heading: 174, speedMps: 0, t: 1000 },
    4000
);
assert(heardAgain?.t === 4000 && heardAgain.stationary, 'a repeated stationary GPS callback still counts as a live ping');
assert(
    confirmStationaryWatchTick(
        { lat: -26, lng: 29, accuracy: 8, t: 1000 },
        { lat: -25.75, lng: 28.19, accuracy: 8, t: 1000 },
        4000
    ) === null,
    'a repeated callback that jumped is not treated as a live ping'
);

const mapPin = { lat: -25.75, lng: 28.19, accuracy: 99, heading: null, speedMps: 0, t: 50_000 };
assert(reusableGeoFix(mapPin, 50_000 + 8_000), 'map pin younger than 8s is reusable');
assert(reusableGeoFix(mapPin, 50_000 + 25_000), 'map pin younger than 30s is reusable');
assert(!reusableGeoFix(mapPin, 50_000 + GEO_REUSE_MAX_AGE_MS + 1), 'stale map pin is not reused');
assert(!reusableGeoFix({ lat: -25.75, lng: 28.19, accuracy: 99 }, 50_000), 'untimed fix is not reused');
assert(
    locateFixOrLast(null, mapPin, 50_000 + 5_000)?.lat === mapPin.lat,
    'failed high-accuracy locate keeps the map pin'
);
assert(
    locateFixOrLast(
        { lat: -25.751, lng: 28.191, accuracy: 20 },
        mapPin,
        50_000 + 5_000
    )?.lat === -25.751,
    'trusted high-accuracy locate wins over the map pin'
);
assert(RIDE_GPS_STALE_MS === 18000 && RIDE_INTERPOLATION_MAX_MS === 18000, 'sharer GPS loss and interpolation stay on an 18 second window');
assert(RIDE_COAST_MAX_MS === 60000, 'receivers coast for a minute between uploads');
assert(!isRidePingCoastOver({ acceptedAt: Date.now() - 20000 }), 'a 20 second gap is still on the map');
assert(isRidePingCoastOver({ acceptedAt: Date.now() - 60000 }), 'a minute without a fix ends the coast');
assert(SHARE_UPLOAD_TIMEOUT_MS === 4000 && SHARE_UPLOAD_STALL_MS === 20000, 'upload abort is 4s and the internal restart is 20s');
assert(shareUploadDue({ now: 10000, lastOkAt: 6000, failStreak: 0, intervalMs: 5000 }) === false, 'a successful share does not write again inside the cadence');
assert(shareUploadDue({ now: 10000, lastOkAt: 0, lastAttemptAt: 9000, failStreak: 1, intervalMs: 5000 }) === true, 'the first failed upload may retry');
assert(shareUploadDue({ now: 10000, lastOkAt: 0, lastAttemptAt: 8000, failStreak: 2, intervalMs: 5000 }) === false, 'later failures wait out the cadence');
assert(ONBOARD_FAST_PING_MS === 5000 && ONBOARD_MOVING_PING_MS === 6000 && ONBOARD_STATIONARY_PING_MS === 8000, 'onboard bands publish on the slower RTDB cadence');
assert(SHARE_EAGER_GPS_MS === 3000 && SHARE_GPS_MISS_LIMIT === 6, 'GPS is tried every 3 seconds and pauses after 6 misses');
assert(SHARE_EAGER_GPS_MS * SHARE_GPS_MISS_LIMIT === RIDE_GPS_STALE_MS, 'six 3 second misses are the 18 second pause');
assert(RIDE_SHARE_IDLE_MS === 10 * 60 * 1000, 'share stops after 10 minutes idle');
assert(RIDE_SHARE_MAX_MS === 4 * 60 * 60 * 1000, 'a share cannot record longer than 4 hours');
{
    const start = 1_700_000_000_000;
    const late = start + (43 * 60 * 60 * 1000) + (56 * 60 * 1000);
    const capped = shareRecordedEnd({ startedAt: start, lastPingAt: start + (5 * 60 * 1000), lastRealPingAt: start + (5 * 60 * 1000) }, late);
    assert(capped === start + (15 * 60 * 1000), 'a late stop ends 10 minutes after the last real ping');
    const hard = shareRecordedEnd({ startedAt: start, lastRealPingAt: late, lastPingAt: late }, late);
    assert(hard === start + RIDE_SHARE_MAX_MS, 'a share that stays alive is capped at 4 hours');
}
assert(STANDARD_TRAIN_LENGTH_M === 250, 'same-train average stays inside one train length');
assert(ONBOARD_STATIONARY_PING_MS * 2 < RIDE_GPS_STALE_MS, 'a parked heartbeat can miss once and still beat the 18s grey window');
assert(adaptiveOnboardPingMs(12) === ONBOARD_FAST_PING_MS, 'fast train broadcasts on the fast band');
assert(adaptiveOnboardPingMs(2) === ONBOARD_MOVING_PING_MS, 'slow movement broadcasts on the moving band');
assert(adaptiveOnboardPingMs(0) === ONBOARD_STATIONARY_PING_MS, 'a parked share broadcasts on the stationary band');
assert(adaptiveOnboardPingMs(0, 'paused') === 20000, 'a paused share writes even slower');
assert(SHARE_PROMPT_TIMEOUT_MS === 90000, 'share prompts time out after 90 seconds');
assert(OFFTRACK_PROMPT_MS === 15000, 'off-track still-on-this-train prompt waits 15 seconds before asking again');
assert(REVERSE_SUSTAIN_MS === 20000, 'backward progress must persist 20 seconds before the share pauses');
assert(DWELL_PROMPT_MS === 4 * 60 * 1000, 'parked at an intermediate platform for 4 minutes asks whether the train is stuck');
assert(TRAIN_STATUS.STUCK === 'stuck' && TRAIN_STATUS.CANCELLED === 'cancelled', 'train status values are stable for rules and receivers');

{
    const now = Date.now();
    const votes = {
        a: { vote: -1, at: now - 60000 },
        b: { vote: -1, at: now - 60000 },
        c: { vote: -1, at: now - 60000 },
        me: { vote: 1, at: now - 60000 },
    };
    assert(rideVoteTally(votes, { sharerDeviceId: 'me' }).suppressed, 'three agreeing down votes hide a share');
    assert(rideVoteTally(votes, { sharerDeviceId: 'me' }).up === 0, 'the sharer’s own vote never counts');
    assert(!rideVoteTally({ a: { vote: -1, at: now } }).suppressed, 'one grumpy rider cannot hide a share');
    assert(!rideVoteTally({
        a: { vote: -1, at: now }, b: { vote: -1, at: now }, c: { vote: -1, at: now },
        d: { vote: 1, at: now }, e: { vote: 1, at: now },
    }).suppressed, 'down votes must outnumber up votes two to one');
    assert(!rideVoteTally(votes, { sharerDeviceId: 'me', resetAt: now - 1000 }).suppressed, 'votes before the sharer’s reset are ignored');
    assert(!rideVoteTally({ a: { vote: -1, at: now - 25 * 60000 }, b: { vote: -1, at: now - 25 * 60000 }, c: { vote: -1, at: now - 25 * 60000 } }).suppressed, 'votes older than 20 minutes expire');
}
{
    const sheet = {
        headers: ['STATION', '1000', '2000'],
        rows: [
            { STATION: 'ORIGIN', 1000: '10:00:00', 2000: '12:00:00' },
            { STATION: 'TERMINUS', 1000: '10:30:00', 2000: '12:30:00' },
        ],
    };
    const schedules = { weekday_to_a: sheet };
    const base = { schedules, dayType: 'weekday', exclusions: {} };
    assert(shareEligibilityForTrain('1000', 'pta-pien', { ...base, nowSec: 10 * 3600 + 600 }).ok, 'a running train on today’s sheet is shareable');
    assert(shareEligibilityForTrain('1000', 'pta-pien', { ...base, nowSec: 9 * 3600 + 20 * 60 }).ok, 'shareable 40 minutes before departure');
    assert(shareEligibilityForTrain('1000', 'pta-pien', { ...base, nowSec: 9 * 3600 }).reason === 'too_early', 'an hour before departure is too early');
    assert(shareEligibilityForTrain('1000', 'pta-pien', { ...base, nowSec: 11 * 3600 + 30 * 60 }).reason === 'finished', 'an hour after arrival the trip is finished');
    assert(shareEligibilityForTrain('3000', 'pta-pien', { ...base, nowSec: 10 * 3600 }).reason === 'not_today', 'a train not on today’s sheet cannot be shared');
    assert(shareEligibilityForTrain('1000', 'pta-pien', {
        ...base, nowSec: 10 * 3600, exclusions: { 'pta-pien': { 1000: { type: 'banned' } } },
    }).reason === 'banned', 'a banned train cannot be shared');
    assert(shareEligibilityForTrain('1000', 'pta-pien', {
        ...base, nowSec: 10 * 3600, exclusions: { 'pta-pien': { 1000: { type: 'special' } } },
    }).ok, 'a special train is still shareable');
    assert(shareEligibilityForTrain('1000', 'pta-pien', {
        ...base, nowSec: 10 * 3600, exclusions: { 'pta-pien': { 1000: { type: 'banned', expiresAt: Date.now() - 1000 } } },
    }).ok, 'an expired ban does not block sharing');
}
assert(!isRidePingGpsStale({ acceptedAt: Date.now() - 17000 }), 'a 17 second GPS ping is still live');
assert(isRidePingGpsStale({ acceptedAt: Date.now() - 18000 }), 'an 18 second GPS ping is stale');
assert(!terminusStopShouldFire({
    atLast: true, lastIndex: 12, minProgressSeen: 12,
}), 'sitting at the last station when sharing starts does not end the share');
assert(terminusStopShouldFire({
    atLast: true, lastIndex: 12, minProgressSeen: 4,
}), 'reaching the last station after travelling the corridor prompts to confirm arrival');
assert(!atTerminusPlatform({
    nearestIsLast: true, progress: 1.5, lastIndex: 2, distanceToLastM: 400,
}), 'between Mears and Pretoria is not the Pretoria platform');
assert(atTerminusPlatform({
    nearestIsLast: true, progress: 1.95, lastIndex: 2, distanceToLastM: 40,
}), 'on the last platform is arrival');
assert(!shouldPromptLeftTrain({
    arrivedAtTerminus: false, distanceToLastM: 400, leftPrompted: false,
}), 'leaving prompt waits until the rider actually arrived');
assert(shouldPromptLeftTrain({
    arrivedAtTerminus: true, distanceToLastM: 180, leftPrompted: false,
}), 'walking off the last platform asks if they left the train');
assert(
    remainingCorridorTerminusFromStops(
        [{ station: 'PRETORIA STATION' }, { station: 'KOEDOESPOORT STATION' }],
        'pta-pien',
    ) === 'PIENAARSPOORT STATION',
    'a Pretoria shuttle that ends at Koedoespoort still has Pienaarspoort ahead',
);
assert(
    remainingCorridorTerminusFromStops(
        [{ station: 'PRETORIA STATION' }, { station: 'PIENAARSPOORT STATION' }],
        'pta-pien',
    ) === null,
    'a through train to Pienaarspoort does not ask to switch',
);

let directionObservation = updateDirectionObservation({}, {
    speedMps: 10, heading: 270, expectedHeading: 90, accuracy: 8, now: 1000,
});
directionObservation = updateDirectionObservation(directionObservation, {
    speedMps: 10, heading: 270, expectedHeading: 90, accuracy: 8, now: 12000,
});
directionObservation = updateDirectionObservation(directionObservation, {
    speedMps: 10, heading: 270, expectedHeading: 90, accuracy: 8, now: 23000,
});
assert(directionObservation.warning, 'sustained reliable opposite travel raises direction warning');
const stationaryObservation = updateDirectionObservation(directionObservation, {
    speedMps: 0, heading: 270, expectedHeading: 90, accuracy: 8, now: 24000,
});
assert(stationaryObservation.warning, 'stationary sample is not evidence that clears direction warning');
const hubObservation = updateDirectionObservation(directionObservation, {
    speedMps: 10, heading: 270, expectedHeading: 90, accuracy: 8, nearInterchange: true, now: 24000,
});
assert(!hubObservation.warning && hubObservation.conflicts === 0, 'interchange proximity suspends direction enforcement');
assert(isTrackingInterchange('KOEDOESPOORT STATION', {}), 'configured Koedoespoort transfer is tracking-lenient');
assert(isTrackingInterchange('SHARED', { SHARED: { routes: new Set(['a', 'b']) } }), 'multi-route station is tracking-lenient');

const stops = [
    { station: 'ORIGIN' },
    { station: 'MIDDLE' },
    { station: 'TERMINUS' },
];
const stationIndex = {
    ORIGIN: { lat: -25, lon: 28 },
    MIDDLE: { lat: -25, lon: 28.01 },
    TERMINUS: { lat: -25, lon: 28.02 },
};
const projected = progressAlongStopsDetailed(-25, 28.015, stops, stationIndex);
assert(projected?.progress > 1 && projected.progress < 2, 'journey projection stays on ordered stop sequence');
assert(
    journeyPositionLabel(stops, projected?.progress, { stationIndex }) === 'after MIDDLE',
    'until the next station is closer the train is after the last one'
);
assert(
    journeyPositionLabel(stops, 1.7, { stationIndex }) === 'approaching TERMINUS',
    'once the next station is closer the train is approaching it'
);
assert(journeyPositionLabel(stops, 1.2) === 'at MIDDLE', 'before midpoint stays at the last passed station');
assert(journeyPositionLabel(stops, 2) === 'at TERMINUS', 'last stop is at the terminus');

const pienStops = [
    { station: 'PRETORIA', seconds: 10 * 3600 + 30 * 60 },
    { station: 'MEARS STREET', seconds: 10 * 3600 + 33 * 60 },
    { station: 'KOEDOESPOORT', seconds: 10 * 3600 + 49 * 60 },
    { station: 'SILVERTON', seconds: 10 * 3600 + 52 * 60 },
    { station: 'PIENAARSPOORT', seconds: 11 * 3600 + 15 * 60 },
];
const pienIndex = {
    PRETORIA: { lat: -25.75864361043285, lon: 28.189866445989118 },
    'MEARS STREET': { lat: -25.759836388884576, lon: 28.201559350093763 },
    KOEDOESPOORT: { lat: -25.72608149772232, lon: 28.27872645216183 },
    SILVERTON: { lat: -25.727388634278455, lon: 28.29699912151972 },
    PIENAARSPOORT: { lat: -25.734672061252613, lon: 28.426968817228143 },
};
const atKoedoes = progressAlongStopsDetailed(-25.72608, 28.27873, pienStops, pienIndex);
assert(atKoedoes && atKoedoes.progress > 1.5 && atKoedoes.progress < 2.5, 'Koedoespoort is on its own stop, not the Pretoria to Mears hop');
const koedoesLate = timetableDeviation(pienStops, atKoedoes.progress, 11 * 3600 + 18 * 60, { stationIndex: pienIndex });
assert(koedoesLate && koedoesLate.seconds > 20 * 60 && koedoesLate.seconds < 40 * 60, 'lateness at Koedoespoort uses the Koedoespoort clock, not Mears');
const mearsLate = timetableDeviation(pienStops, 0.4, 11 * 3600 + 18 * 60, { stationIndex: pienIndex });
assert(mearsLate && mearsLate.seconds > 40 * 60, 'a stop-index of 0.4 is still the Mears hop, which is why a line fraction must not be stored there');

const acceptedAt = Date.now();
const consensus = consensusProjectedPings([
    { trackingState: TRACKING_STATE.ACTIVE, acceptedAt, projectedProgress: 1.0, projectedLat: -25, projectedLng: 28 },
    { trackingState: TRACKING_STATE.ACTIVE, acceptedAt, projectedProgress: 1.05, projectedLat: -25, projectedLng: 28.001 },
    { trackingState: TRACKING_STATE.ACTIVE, acceptedAt, projectedProgress: 8, projectedLat: -25, projectedLng: 28.2 },
    { trackingState: TRACKING_STATE.PAUSED, acceptedAt, projectedProgress: 1.02, projectedLat: -25, projectedLng: 28.001 },
]);
assert(consensus.length === 2, 'progress consensus rejects paused and along-route outlier pings');

const pausedAt = Date.now();
const pausedMarkers = await compactPingsForMap([{
    deviceId: 'paused-device',
    routeId: 'pta-pien',
    trainId: '1000',
    station: 'MIDDLE',
    coarseLat: -25.1,
    coarseLng: 28.1,
    projectedLat: -25,
    projectedLng: 28.01,
    projectedProgress: 1,
    routeProgressM: 12400,
    acceptedAt: pausedAt - 45000,
    at: pausedAt,
    expiresAt: pausedAt + 600000,
    bearing: 92,
    speedMps: 0,
    accuracy: 18,
    lastSeenLabel: 'At MIDDLE',
    trackingState: TRACKING_STATE.PAUSED,
    pauseReason: 'offline',
}], { mineDeviceId: 'observer', routeId: 'pta-pien' });
assert(pausedMarkers.length === 1, 'paused train remains visible on the map');
assert(pausedMarkers[0]?.trackingState === TRACKING_STATE.PAUSED, 'paused map marker exposes paused status');
assert(
    pausedMarkers[0]?.lat === -25 && pausedMarkers[0]?.lng === 28.01,
    'paused map marker stays at its last accepted projected position'
);
assert(pausedMarkers[0]?.bearing === 92, 'paused map marker preserves accepted bearing');
assert(pausedMarkers[0]?.routeProgressM === 12400, 'paused map marker exposes rail distance');
assert(pausedMarkers[0]?.accuracy === 18, 'paused map marker exposes GPS accuracy');
assert(pausedMarkers[0]?.motionClass === '', 'legacy paused pings without motionClass still compact');

resetMotionFusionForTest();
assert(wrap360(-90) === 270, 'heading wrap stays 0-360');
assert(Math.abs(mixHeading(350, 10, 1) - 10) < 0.01, 'heading mix crosses 0');
assert(classifyMotion({ accelVar: 0.1, speedMps: 0, meanAccel: 0.1 }) === 'still', 'low accel is still');
assert(classifyMotion({ accelVar: 0.2, speedMps: 8 }) === 'ride', 'cruise speed is ride');
assert(classifyMotion({ accelVar: 1.2, speedMps: 1.4 }) === 'walk', 'bouncy low speed is walk');
assert(readPingMotionClass({ motionClass: 'RIDE' }) === 'ride', 'receivers normalise motionClass');
assert(readPingMotionClass({ motionClass: 'nope' }) === '', 'junk motionClass is ignored');
assert(readPingMotionClass({}) === '', 'missing motionClass is legacy GPS');
assert(fusedSpeedFromPing({ motionClass: 'still', speedMps: 12 }) === 0, 'still pins receiver speed at 0');
assert(fusedSpeedFromPing({ motionClass: 'ride' }, 12) === 12, 'ride without speed uses fallback');
assert(!Number.isFinite(fusedSpeedFromPing({ motionClass: 'ride' }, NaN)), 'display speed does not invent a ride cruise');
assert(fusedSpeedFromPing({ speedMps: 7.2 }) === 7.2, 'legacy speed still interpolates');
assert(fusedHeadingFromPing({ heading: 450 }) === 90, 'receiver heading wraps');
const imuAnchor = { lat: -25, lng: 28, t: 1000 };
const imuFusion = { motionClass: 'ride', heading: 0, speedMps: 10 };
const imuOne = imuPredictFromGpsAnchor(imuAnchor, imuFusion, 2000);
const imuTwo = imuPredictFromGpsAnchor(imuAnchor, imuFusion, 3000);
assert(imuOne && imuTwo && imuOne.fromImu && imuTwo.t === 1000, 'IMU predict stays on the GPS clock');
assert(
    Math.abs((imuTwo.lat - imuAnchor.lat) - 2 * (imuOne.lat - imuAnchor.lat)) < 1e-8,
    'repeated IMU ticks from the same GPS rail pose do not compound'
);
assert(imuPredictFromGpsAnchor(imuAnchor, { motionClass: 'walk', heading: 0, speedMps: 1.4 }, 2000) == null, 'walk does not dead-reckon the train');
assert(imuPredictFromGpsAnchor(imuAnchor, { motionClass: 'still', heading: 90, speedMps: 0 }, 2000) == null, 'still does not dead-reckon the train');
startMotionFusion();
ingestMotionGpsFix({ lat: -25, lng: 28, heading: 90, speedMps: 10, t: 1000 }, 1000);
const fusedFix = applyMotionFusionToFix({ lat: -25, lng: 28.001, heading: null, speedMps: 10, t: 2000 }, 2000);
assert(Number.isFinite(fusedFix.heading), 'sender fusion fills an empty GPS heading');
const predicted = deadReckonFix({ lat: -25, lng: 28, t: 1000 }, { heading: 90, speedMps: 10 }, 2000);
assert(predicted && predicted.fromImu && predicted.t === 1000, 'IMU predict keeps the GPS clock');
assert(deadReckonFix({ lat: -25, lng: 28, t: 1000 }, { heading: 90, speedMps: 10 }, 1000 + 6000) == null, 'IMU predict stops after 4.8s');
resetMotionFusionForTest();
assert(peekMotionFusion().running === false, 'fusion resets in tests');

const fusedMarkers = await compactPingsForMap([{
    deviceId: 'fused-device',
    routeId: 'pta-pien',
    trainId: '1000',
    station: 'MIDDLE',
    coarseLat: -25.1,
    coarseLng: 28.1,
    projectedLat: -25,
    projectedLng: 28.01,
    projectedProgress: 1,
    acceptedAt: Date.now(),
    fixAt: Date.now(),
    at: Date.now(),
    expiresAt: Date.now() + 600000,
    heading: 88,
    speedMps: 9.4,
    motionClass: 'ride',
    trackingState: TRACKING_STATE.ACTIVE,
}], { mineDeviceId: 'fused-device', routeId: 'pta-pien' });
assert(fusedMarkers[0]?.motionClass === 'ride', 'receivers keep sender motionClass');
assert(fusedMarkers[0]?.speedMps === 9.4, 'receivers keep fused speed');
assert(fusedMarkers[0]?.heading === 88, 'receivers keep fused heading');
const stillMarkers = await compactPingsForMap([{
    deviceId: 'still-device',
    routeId: 'pta-pien',
    trainId: '1000',
    station: 'MIDDLE',
    coarseLat: -25.1,
    coarseLng: 28.1,
    projectedLat: -25,
    projectedLng: 28.01,
    projectedProgress: 1,
    acceptedAt: Date.now(),
    fixAt: Date.now(),
    at: Date.now(),
    expiresAt: Date.now() + 600000,
    heading: 88,
    speedMps: 11,
    motionClass: 'STILL',
    trackingState: TRACKING_STATE.ACTIVE,
}], { mineDeviceId: 'still-device', routeId: 'pta-pien' });
assert(stillMarkers[0]?.motionClass === 'still', 'receivers normalise sender STILL');
assert(stillMarkers[0]?.speedMps === 0, 'compact still pings pin receiver speed at 0');
const staleActiveMarkers = await compactPingsForMap([{
    deviceId: 'stale-active',
    routeId: 'pta-pien',
    trainId: '1000',
    station: 'MIDDLE',
    coarseLat: -25.1,
    coarseLng: 28.1,
    projectedLat: -25,
    projectedLng: 28.01,
    projectedProgress: 1,
    acceptedAt: Date.now() - 120000,
    at: Date.now() - 120000,
    expiresAt: Date.now() + 600000,
    bearing: 92,
    trackingState: TRACKING_STATE.ACTIVE,
}], { routeId: 'pta-pien' });
assert(
    staleActiveMarkers[0]?.trackingState === TRACKING_STATE.PAUSED,
    'a stale active write remains visible as a stationary paused marker'
);
const nowSwitch = Date.now();
const switchedMarkers = await compactPingsForMap([
    {
        deviceId: 'stale-rider',
        routeId: 'pta-pien',
        trainId: '1000',
        station: 'ORIGIN',
        coarseLat: -25.1,
        coarseLng: 28.1,
        projectedLat: -25.0,
        projectedLng: 28.0,
        projectedProgress: 0.4,
        acceptedAt: nowSwitch - 8000,
        fixAt: nowSwitch - 8000,
        at: nowSwitch - 8000,
        expiresAt: nowSwitch + 600000,
        speedMps: 12,
        railDistanceM: 8,
        trackingState: TRACKING_STATE.ACTIVE,
    },
    {
        deviceId: 'fresh-rider',
        routeId: 'pta-pien',
        trainId: '1000',
        station: 'MIDDLE',
        coarseLat: -25.2,
        coarseLng: 28.2,
        projectedLat: -25.02,
        projectedLng: 28.02,
        projectedProgress: 1.1,
        acceptedAt: nowSwitch - 1000,
        fixAt: nowSwitch - 1000,
        at: nowSwitch - 1000,
        expiresAt: nowSwitch + 600000,
        speedMps: 0,
        railDistanceM: 6,
        trackingState: TRACKING_STATE.ACTIVE,
    },
], { mineDeviceId: 'observer', routeId: 'pta-pien' });
assert(switchedMarkers.length === 1, 'one train marker when two riders share it');
assert(switchedMarkers[0]?.trackingState === TRACKING_STATE.ACTIVE, 'a fresh rider keeps the train live');
assert(
    switchedMarkers[0]?.lat === -25.02 && switchedMarkers[0]?.lng === 28.02,
    'the train switches to the reachable rider’s last GPS'
);
assert(switchedMarkers[0]?.n === 1, 'a far second phone is not counted into the averaged train');

const closeNow = Date.now();
const closeMarkers = await compactPingsForMap([
    {
        deviceId: 'coach-a',
        routeId: 'pta-pien',
        trainId: '1001',
        station: 'MIDDLE',
        coarseLat: -25,
        coarseLng: 28,
        projectedLat: -25,
        projectedLng: 28,
        projectedProgress: 1,
        routeProgressM: 1000,
        railDistanceM: 12,
        acceptedAt: closeNow - 2000,
        fixAt: closeNow - 2000,
        at: closeNow - 2000,
        expiresAt: closeNow + 600000,
        speedMps: 10,
        accuracy: 20,
        trackingState: TRACKING_STATE.ACTIVE,
    },
    {
        deviceId: 'coach-b',
        routeId: 'pta-pien',
        trainId: '1001',
        station: 'MIDDLE',
        coarseLat: -25.0007,
        coarseLng: 28,
        projectedLat: -25.0007,
        projectedLng: 28,
        projectedProgress: 1.02,
        routeProgressM: 1080,
        railDistanceM: 14,
        acceptedAt: closeNow - 1000,
        fixAt: closeNow - 1000,
        at: closeNow - 1000,
        expiresAt: closeNow + 600000,
        speedMps: 10,
        accuracy: 18,
        trackingState: TRACKING_STATE.ACTIVE,
    },
], { routeId: 'pta-pien' });
assert(closeMarkers.length === 1, 'two phones on one train stay one marker');
assert(closeMarkers[0]?.n === 2, 'both phones count while they are within a train length');
assert(
    Math.abs(closeMarkers[0].lat - (-25.00035)) < 1e-9 && closeMarkers[0].lng === 28,
    'phones within a train length are averaged on the projected rail'
);
assert(closeMarkers[0]?.deviceId === 'coach-a', 'the vote stays on the more credible phone');

const apartNow = Date.now();
const apartMarkers = await compactPingsForMap([
    {
        deviceId: 'near-rail',
        routeId: 'pta-pien',
        trainId: '1002',
        station: 'ORIGIN',
        coarseLat: -25,
        coarseLng: 28,
        projectedLat: -25,
        projectedLng: 28,
        projectedProgress: 0.2,
        routeProgressM: 0,
        railDistanceM: 8,
        acceptedAt: apartNow - 4000,
        fixAt: apartNow - 4000,
        at: apartNow - 4000,
        expiresAt: apartNow + 600000,
        speedMps: 12,
        accuracy: 30,
        trackingState: TRACKING_STATE.ACTIVE,
    },
    {
        deviceId: 'far-phone',
        routeId: 'pta-pien',
        trainId: '1002',
        station: 'TERMINUS',
        coarseLat: -25.01,
        coarseLng: 28,
        projectedLat: -25.01,
        projectedLng: 28,
        projectedProgress: 4,
        routeProgressM: 900,
        railDistanceM: 40,
        acceptedAt: apartNow - 500,
        fixAt: apartNow - 500,
        at: apartNow - 500,
        expiresAt: apartNow + 600000,
        speedMps: 4,
        accuracy: 12,
        trackingState: TRACKING_STATE.ACTIVE,
    },
], { routeId: 'pta-pien' });
assert(apartMarkers.length === 1, 'a distant second phone does not create a second marker');
assert(
    apartMarkers[0]?.lat === -25 && apartMarkers[0]?.lng === 28,
    'past one train length the closer-to-rail phone wins, even if the other fix is newer'
);
assert(apartMarkers[0]?.n === 1, 'the distant phone is not averaged in');
const blendClose = blendSameTrainSharers([
    { lat: -25, lng: 28, routeProgressM: 0, projectedProgress: 0, railDistanceM: 10, fixAt: 1, trackingState: TRACKING_STATE.ACTIVE },
    { lat: -25.001, lng: 28, routeProgressM: 80, projectedProgress: 0.1, railDistanceM: 10, fixAt: 2, trackingState: TRACKING_STATE.ACTIVE },
], '1001');
assert(blendClose.members.length === 2, 'blend keeps both phones inside one train length');
const blendFar = blendSameTrainSharers([
    { lat: -25, lng: 28, routeProgressM: 0, projectedProgress: 0, railDistanceM: 5, fixAt: 1, deviceId: 'a', trackingState: TRACKING_STATE.ACTIVE },
    { lat: -25.02, lng: 28, routeProgressM: 2000, projectedProgress: 2, railDistanceM: 5, fixAt: 9, deviceId: 'b', trackingState: TRACKING_STATE.ACTIVE },
], '1001');
assert(blendFar.members.length === 1 && blendFar.painted?.lat === blendFar.anchor?.lat, 'blend does not average phones a train apart');
assert(
    pingPublicTrainId({
        trainId: '1000',
        trackingState: TRACKING_STATE.ACTIVE,
        acceptedAt: Date.now(),
        projectedLat: -25,
        projectedLng: 28,
        projectedProgress: 1,
        railDistanceM: 10,
        speedMps: 0,
    }) === '1000',
    'a stationary on-rail GPS ping still counts as an accurate train ping'
);

const mapAppSource = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
const mapPageSource = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
const mapViewSource = readFileSync(new URL('../src/components/MapView.astro', import.meta.url), 'utf8');
const mapTabSource = readFileSync(new URL('../src/lib/map-tab.js', import.meta.url), 'utf8');
const ridePingsSource = readFileSync(new URL('../src/lib/ride-pings.js', import.meta.url), 'utf8');
assert(!ridePingsSource.includes('overrideProjected.pathFraction'), 'a share does not store the 0-1 line fraction as the stop index');
assert(ridePingsSource.includes('progressAlongStopsDetailed(snapLat, snapLng, chainStops, stationIndex)'), 'an operator share projects the phone onto this train’s stops');
assert(!mapTabSource.includes('pathFraction: 0'), 'a manual share does not pin the train at the origin');
assert(mapTabSource.includes('No GPS fix arrived'), 'a hung GPS check ends instead of staying on Starting checks');
const geoWatchSource = readFileSync(new URL('../src/lib/geo-watch.js', import.meta.url), 'utf8');
const boardSource = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
const liveBoardSource = readFileSync(new URL('../src/components/LiveBoard.astro', import.meta.url), 'utf8');
const timetableSource = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
assert(mapAppSource.includes('nt-live-train-oval'), 'map marker is two merged rail ovals');
assert(mapAppSource.includes('style="transform:rotate('), 'map marker rotates with accepted bearing');
assert(mapAppSource.includes('function railOvalYawDeg'), 'map marker yaws the long axis onto the rail');
assert(mapAppSource.includes('bearing - 90'), 'horizontal oval yaw is geographic bearing minus 90');
assert(mapAppSource.includes('nt-map-user-location'), 'embed map paints parent watch fixes without recentering');
assert(mapAppSource.includes('nt-map-request-locate'), 'locate button asks the parent to recenter');
assert(mapAppSource.includes('enableHighAccuracy: false'), 'standalone map watch is fused, not GPS-only');
assert(!mapAppSource.includes('enableHighAccuracy: true});'), 'map no longer starts a Leaflet high-accuracy watch');
assert(mapTabSource.includes('acquireGeoWatch'), 'map tab holds the fused geo watch while visible');
assert(!mapTabSource.includes('requestAccountSignIn'), 'map share does not open Welcome back before the checks finish');
assert(ridePingsSource.includes('offerNextTrainAccount') && ridePingsSource.includes('heartbeatShare'), 'a new live share asks for an account at publish, and GPS heartbeats do not');
assert(mapTabSource.includes('releaseGeoWatch'), 'leaving the map tab drops the map geo-watch holder');
assert(ridePingsSource.includes("acquireGeoWatch('share')"), 'an active share keeps the geo watch');
assert(ridePingsSource.includes('payload.motionClass'), 'sender writes motionClass on the existing ride_pings node');
assert(ridePingsSource.includes('tickOnboardImu'), 'sender dead-reckons locally between GPS pings');
assert(ridePingsSource.includes('onboardGpsRailAnchor'), 'IMU ticks start from the last GPS rail pose');
assert(ridePingsSource.includes('imuPredictFromGpsAnchor'), 'sender uses the shared IMU predict helper');
assert(ridePingsSource.includes('motionClass: pos.motionClass'), 'onboard writes the fused class from that GPS fix');
assert(ridePingsSource.includes("resolvedMotion === 'still'"), 'sender still pings write speed 0');
assert(ridePingsSource.includes('readPingMotionClass(fusion)'), 'live fusion class wins over a stale GPS tag');
assert(ridePingsSource.includes('startMotionFusion'), 'an active share starts device-motion fusion');
assert(ridePingsSource.includes('motionClass: readPingMotionClass'), 'compacted map pings carry motionClass to receivers');
assert(geoWatchSource.includes('applyMotionFusionToFix'), 'GPS watch applies fusion before listeners see a fix');
assert(mapTabSource.includes('requestMotionPermission'), 'share tap requests iOS motion permission');
assert(mapTabSource.includes('fusedSpeedFromPing(subjectMarker, NaN)'), 'tracking card does not invent a ride cruise');
assert(mapTabSource.includes('readPingMotionClass(p)'), 'map fallback compact sanitises motionClass');
assert(mapAppSource.includes("motionClass === 'still'"), 'map iframe pins a still ping');
assert(mapAppSource.includes("newest.motionClass || '').trim().toLowerCase()"), 'map iframe normalises sender motionClass');
assert(mapAppSource.includes('motionClass: motionClass'), 'map iframe forwards motionClass to the tracking card');
assert(!ridePingsSource.includes("document.hidden) {\n            await queueOnboardPause('staleGps')"), 'hidden documents do not pause an active share');
assert(ridePingsSource.includes('queueOnboardPause(\'staleGps\', onboardLatestFix)'), 'share still pauses when GPS is actually stale');
assert(ridePingsSource.includes('alignBearingToJourney'), 'projected pings use rail tangent aligned to travel');
assert(geoWatchSource.includes('watchPosition'), 'geo watch uses a single watchPosition');
assert(geoWatchSource.includes('enableHighAccuracy: false'), 'seek watch is fused / low power');
assert(geoWatchSource.includes('enableHighAccuracy: true'), 'an active share uses a high-accuracy watch');
assert(geoWatchSource.includes("holders.has('share')"), 'share keeps GPS running while the document is hidden');
assert(geoWatchSource.includes('SHARE_SILENT_RESTART_MS'), 'a silent share watch is restarted');
assert(geoWatchSource.includes('requestFreshShareFix'), 'silent share watch also one-shots GPS');
assert(geoWatchSource.includes('SHARE_FRESH_OPTS'), 'share one-shot GPS uses maximumAge 0');
assert(geoWatchSource.includes("holders.has('share')") && geoWatchSource.includes('pagehide'), 'pagehide keeps an active share watch');
assert(geoWatchSource.includes('now - osT'), 'cached OS GPS timestamps are not treated as stale');
assert(ridePingsSource.includes('SHARE_EAGER_GPS_MS'), 'onboard loop refreshes GPS before the 15s grey window');
assert(ridePingsSource.includes('refreshRideShareGps'), 'sender can force a GPS ping');
assert(ridePingsSource.includes('usedCorridorFallback'), 'missing train stop list still snaps to the corridor');
assert(mapViewSource.includes('id="map-tracking-refresh"'), 'tracking card has Refresh GPS');
assert(mapTabSource.includes('map-tracking-refresh'), 'Refresh GPS is wired on the sender card');
assert(!mapTabSource.includes('Couldn’t build the selected train'), 'share checks do not block on a missing train path');
assert(mapTabSource.includes('painted corridor'), 'share checks fall back to the painted corridor');
assert(geoWatchSource.includes('wakeLock.request'), 'sharing requests a screen wake lock to keep GPS live');
assert(geoWatchSource.includes('confirmStationaryWatchTick'), 'repeated stationary GPS callbacks stay live');
assert(geoWatchSource.includes("holders.add"), 'geo watch is reference-counted by map and share');
assert(geoWatchSource.includes('reusableGeoFix'), 'locate can keep a fresh fused map pin');
assert(geoWatchSource.includes('locateFixOrLast'), 'failed high-accuracy locate falls back to the map pin');
assert(mapTabSource.includes('knownMapFix'), 'nearby trains reuse the painted map pin');
assert(mapTabSource.includes("acquireGeoWatch('sample')"), 'onboard GPS sampling uses the fused watch, not a second one');
assert(!mapTabSource.includes('enableHighAccuracy: true, maximumAge: 0'), 'onboard sampling no longer starts a GPS-only watch');
assert(ridePingsSource.includes('reusableGeoFix'), 'presence share reuses the fused map pin');
assert(mapPageSource.includes('nt-live-train-oval'), 'map page styles the merged ovals');
assert(mapPageSource.includes('border-radius: 999px'), 'map marker uses a capsule oval');
assert(mapAppSource.includes('interpolateRideMarkerLatLng'), 'remote map marker interpolates bounded received corrections');
assert(mapAppSource.includes('interpolateAlongRidePath'), 'train interpolation follows the painted rail, not a Euclidean jump');
assert(mapAppSource.includes('STATION_APPROACH_M'), 'trains slow approaching a station');
assert(mapAppSource.includes('STATION_DWELL_SEC'), 'trains dwell when GPS is at a station');
assert(mapAppSource.includes('RIDE_INTERPOLATION_MAX_MS = 18000'), 'map interpolation caps at 18 seconds');
assert(mapAppSource.includes('A successful GPS ping always cancels'), 'a new GPS ping retargets and cancels the previous glide');
assert(mapAppSource.includes('applyRideTrainStalePause'), 'receivers grey the glyph when the coast window ends');
assert(mapAppSource.includes('RIDE_COAST_MAX_MS = 60000'), 'receivers coast on the rail for up to a minute');
assert(mapAppSource.includes('function coastRideMarker'), 'receivers slide along the rail between uploads');
assert(ridePingsSource.includes('SHARE_UPLOAD_TIMEOUT_MS = 4 * 1000'), 'a share upload aborts after 4 seconds');
assert(ridePingsSource.includes('function scheduleShareUpload'), 'GPS does not wait on the upload');
assert(ridePingsSource.includes('export function shareUploadDue'), 'a failed upload retries one pose on the same cadence');
assert(mapAppSource.includes('updateStationCallouts(pts)'), 'station callouts follow the moving train between pings');
assert(mapPageSource.includes('transition: none !important'), 'the sharing station callout does not fade');
assert(mapViewSource.includes('id="map-tracking-join"'), 'a receiver can join the train from the tracking card');
assert(mapTabSource.includes('map-tracking-join') && mapTabSource.includes("source: 'map_join'"), 'Join this train starts a share on that train');
assert(mapTabSource.includes('tickTrackingShareReadout'), 'the sharing card clock updates every second');
assert(mapTabSource.includes('PINGS_POLL_MS = 8 * 1000'), 'receivers REST-poll ride pings every 8 seconds when the listener is down');
assert(mapTabSource.includes('allowRest'), 'map skips REST while the ride_pings listener is live');
assert(geoWatchSource.includes('attemptShareGpsFix'), 'a share asks for a GPS fix on its own cadence');
assert(geoWatchSource.includes('timeout: 8000'), 'a GPS try is allowed 8 seconds so a high-accuracy fix can finish');
assert(geoWatchSource.includes('if (shareFixInFlight) return'), 'a silent-watch restart waits while a GPS try is in flight');
assert(ridePingsSource.includes('kickEagerShareGps'), 'the share loop asks for GPS without waiting out the chip');
assert(ridePingsSource.includes('shareGpsAttemptPending'), 'a GPS drought does not pause while a fix is still being read');
assert(ridePingsSource.includes('This phone is still getting a GPS fix.'), 'sharer pause copy talks about this phone');
assert(ridePingsSource.includes('The live position is a moment behind.'), 'viewer pause copy talks about the shared position');
assert(!ridePingsSource.includes('from the sharer'), 'pause copy does not call the person sharing a sharer');
assert(mapTabSource.includes('pauseReasonCopy(pauseReason, owner)'), 'tracking card picks pause copy for the person looking');
assert(mapTabSource.includes('nt-tracking-viewer'), 'viewer tracking card uses the compact viewer layout');
assert(mapTabSource.includes('owner && isAdminAuthed()'), 'direction warning stays on the admin sharer card');
assert(mapViewSource.includes('nt-tracking-viewer'), 'viewer card style is in the map markup');
assert(mapViewSource.includes('Join this share'), 'viewer card offers a button to join the share');
assert(ridePingsSource.includes('SHARE_GPS_MISS_LIMIT'), 'the share pauses after six missed GPS tries');
assert(ridePingsSource.includes('blendSameTrainSharers'), 'same-train phones are blended on the rail');
assert(ridePingsSource.includes('STANDARD_TRAIN_LENGTH_M'), 'the blend is limited to one train length');
assert(mapTabSource.includes('if (mapOn) syncRidePingsToMap()'), 'map tab recompacts pings so a fresh rider can take over');
assert(ridePingsSource.includes('}, ONBOARD_LOOP_TICK_MS)'), 'onboard loop ticks on the worker-backed 3 second cadence');
assert(ridePingsSource.includes('autoPaused'), 'a successful GPS ping after grey pause broadcasts immediately');
assert(mapAppSource.includes('rideFacingAlongPath'), 'train yaw follows the painted-rail tangent');
assert(mapAppSource.includes('snapTrainToRail'), 'train centre is snapped onto the painted rail');
assert(mapAppSource.includes('found.trackCoords'), 'train snap uses the painted GOLD line, not a station chord');
assert(mapAppSource.includes('paintLiveTrainIcon'), 'pill yaw is reapplied after setIcon');
assert(mapAppSource.includes('applyTrainGlyphYaw'), 'glyph rotates with the rail while interpolating');
assert(mapAppSource.includes('separate along-track'), 'opposing trains stay on the rail instead of offsetting sideways');
assert(mapAppSource.includes('source of truth'), 'animation stays tied to commuter GPS fixes');
assert(mapAppSource.includes("paused || motionClass === 'still', {"), 'own share still glides; only a paused or still ping snaps');
assert(!mapAppSource.includes('mine || paused'), 'own share is no longer snapped instantly');
assert(mapAppSource.includes('let marker = rideTrainMarkers[trainId]'), 'train markers are retained by train id');
assert(mapAppSource.includes('readableTrainLabelDeg'), 'train number has a dedicated readable angle');
assert(mapAppSource.includes('readable > 90') && mapAppSource.includes('readable < -90'), 'train number is bounded to -90 through 90 degrees');
assert(mapAppSource.includes('nt-live-train-nose'), 'train glyph has a forward tip on the rail axis');
assert(!mapAppSource.includes('nt-live-train-wake-ripple'), 'train glyph does not paint >>> wake chevrons');
assert(!mapPageSource.includes('nt-live-train-wake'), 'map CSS does not keep the wake chevrons');
assert(mapPageSource.includes('prefers-reduced-motion: reduce'), 'train motion respects reduced-motion preference');
assert(mapAppSource.includes("type: 'nt-map-show-tracking-details'"), 'train click opens the tracking details card');
assert(mapAppSource.includes("ping: Object.assign({}, newest"), 'train click sends the snapped rail ping, not a thin newest row');
assert(mapTabSource.includes('firstFiniteMetric'), 'tracking card fills speed/accuracy/rail from last GPS instead of Unknown');
assert(mapTabSource.includes('mine ? lastCoords?.accuracy'), 'own-share accuracy can fall back to the map pin');
assert(ridePingsSource.includes("'speedMps', 'accuracy', 'heading'"), 'paused pings keep last speed/accuracy/heading');
assert(ridePingsSource.includes('onboardLatestFix'), 'user Pause passes the last GPS sample');
assert(!mapAppSource.includes('marker.bindPopup'), 'train markers do not use the Leaflet popup tooltip');
assert(mapAppSource.includes("type: 'nt-map-close-tracking'"), 'tapping the map closes tracking details');
assert(mapAppSource.includes('Always sit on the painted corridor'), 'trains snap to the painted rail even when GPS is off the yard');
assert(mapTabSource.includes('paintSharePill'), 'share restore pill turns green while the commuter is sharing');
assert(mapTabSource.includes("restore.classList.toggle('bg-emerald-600', live)"), 'live share pill is emerald');
assert(mapTabSource.includes('viewedTrain'), 'tapping a train fills the tracking card for that train');
assert(mapTabSource.includes('setTrackingOwnerChrome'), 'viewers do not see Stop/Pause/Share on someone else’s train');
assert(mapTabSource.includes('formatLastSeenWithPingClock'), 'tracking card Last seen uses the GPS ping clock');
assert(mapTabSource.includes('formatGpsPingAge'), 'tracking card GPS cell is ping age');
assert(ridePingsSource.includes('payload.fixAt'), 'successful GPS pings store fixAt');
assert(ridePingsSource.includes('gpsFixAt'), 'onboard broadcasts pass the GPS sample time');
assert(mapViewSource.includes('id="map-tracking-card"'), 'current contributor has a bottom tracking card');
assert(mapViewSource.includes('id="map-tracking-dest"'), 'tracking card destination sits under the train number');
assert(mapTabSource.includes('translateY'), 'tracking card pulls down to hide');
assert(mapTabSource.includes('applyTrackingCardPos'), 'tracking card opens docked at the bottom');
assert(mapTabSource.includes('`Train ${trainId}`'), 'tracking card title is the train number');
assert(mapTabSource.includes('function trackingDisplayState'), 'a fresh stop is Stationary and a missing fix is GPS lost');
assert(mapTabSource.includes("return 'Stationary'"), 'zero speed is not labelled paused');
assert(mapTabSource.includes("return 'GPS lost'"), 'a missing fix is not labelled paused');
assert(mapViewSource.includes('Real-Time:'), 'tracking status line labels Real-Time');
assert(mapViewSource.includes('id="map-tracking-timetable-label"'), 'timetable label sits above the late line');
assert(mapTabSource.includes('trackingTimetableLabel'), 'late line spells minutes on the tracking card');
assert(mapTabSource.includes('RIDE_OFFTRACK_HARD_M'), 'on-rail distance uses the off-track check');
assert(mapAppSource.includes('spec && spec.far'), 'far zoom can hide the train number');
assert(mapAppSource.includes("var numHtml = (spec && spec.far)"), 'zoomed-out glyphs omit the train number');
assert(mapTabSource.includes('nt-share-checks-proceed'), 'passed checks ask before sharing');
assert(mapTabSource.includes('You are about to share this train’s location.'), 'passed checks confirm a train share');
assert(!mapTabSource.includes('you will appear as a person'), 'checks do not offer a person share');
assert(readFileSync(new URL('../src/lib/features.js', import.meta.url), 'utf8').includes('regionIds'), 'experimental features keep a region allow-list');
assert(readFileSync(new URL('../src/lib/admin-chrome.js', import.meta.url), 'utf8').includes('scheduleExperimentalFeatureRecheck'), 'enabled users recheck experimental features after open');
assert(ridePingsSource.includes('TRACKING_STATE.STOPPED) return'), 'stopped shares leave the map');
assert(mapTabSource.includes('openPlannerTrainSheet'), 'late or early line opens the full timesheet');
assert(mapViewSource.includes('id="map-tracking-minimize"'), 'tracking card is minimizable');
assert(!mapViewSource.includes('id="map-tracking-dismiss"'), 'tracking card has no close button');
assert(mapViewSource.includes('decoration-dotted'), 'late or early line is dotted');
assert(mapAppSource.includes('function ensureSharedRailLine'), 'a shared train paints its rail line');
assert(mapAppSource.includes('function keepFollowedTrainInView'), 'a moving shared train stays in view until the commuter pans');
assert(mapTabSource.includes('Currently tracking'), 'Nearby trains shows the current tracked train status');
assert(mapTabSource.includes('data-current-tracking-details'), 'Nearby current train opens tracking details');
assert(mapTabSource.includes('renderTrackingStatusCard') && mapTabSource.includes('trackingCardMode'), 'tracking metrics keep updating while the card is minimized');
assert(mapTabSource.includes("setInterval(() => {") && mapTabSource.includes('map-tracking-warning'), 'tracking dashboard refreshes its live metrics and warning');
assert(ridePingsSource.includes('subscribeGeoFix') && ridePingsSource.includes('adaptiveOnboardPingMs'), 'train sharing consumes every fix and broadcasts adaptively');
assert(ridePingsSource.includes("title: 'Has this train arrived?'"), 'last station asks if the train has arrived');
assert(ridePingsSource.includes("title: 'Have you left this train?'"), 'leaving the last station asks if sharing should stop');
assert(ridePingsSource.includes("title: 'Switch trains?'"), 'a shuttle that ends at a hub offers the connecting train');
assert(ridePingsSource.includes("keepLabel: 'Still on the train'"), 'last-station prompt can keep sharing');
assert(ridePingsSource.includes("stopLabel: 'Yes, we’ve arrived'"), 'last-station prompt can confirm arrival');
assert(ridePingsSource.includes("title: 'Still on this train?'"), 'off-track and direction mismatch ask before stopping');
assert(ridePingsSource.includes('OFFTRACK_PROMPT_MS'), 'off-track prompt is rate limited');
assert(ridePingsSource.includes('must not pause or stop this share'), 'admin train test is not stopped by the rail check');
assert(mapTabSource.includes('const adminTrainTest = isAdminAuthed()'), 'a signed-in admin can share as the train without the commuter vet');
assert(ridePingsSource.includes('offTrackStayUntil'), 'still-on-it snoozes another off-track drop');
assert(ridePingsSource.includes('sharePromptOpen'), 'overlapping share prompts do not stack');
assert(ridePingsSource.includes("reason === 'direction'"), 'direction mismatch can end the share after the prompt');
assert(ridePingsSource.includes('cacheLocalProjectedFix'), 'owner pill updates locally before Firebase');
assert(ridePingsSource.includes("source: 'onboard_local'"), 'local projected position is distinct from broadcast telemetry');
assert(ridePingsSource.includes('{ silent: true }'), 'open timetable tracker refreshes without repeated haptics');
assert(ridePingsSource.includes('onboardGeneration'), 'stale queued writes are invalidated when sharing stops');
assert(ridePingsSource.includes('await onboardProjectionChain'), 'stop waits behind any in-flight location write');
assert(ridePingsSource.includes('onboardPendingFix = pos') && ridePingsSource.includes('while (generation === onboardGeneration && onboardPendingFix)'), 'slow writes coalesce queued GPS fixes to the latest sample');
assert(ridePingsSource.includes('queueOnboardPause'), 'lifecycle pauses serialize behind location writes');
assert(ridePingsSource.includes('onboardWatchStartedAt'), 'share can become stale before its first GPS callback');
assert(ridePingsSource.includes('Math.min(350'), 'interchange GPS leniency has a bounded radius');
assert(ridePingsSource.includes('firebaseGetIdToken(window.firebaseAuth.currentUser, forceRefresh)'), 'adaptive pings reuse cached auth tokens');
assert(mapTabSource.includes("modal.id = 'nt-share-checks-modal'"), 'train sharing opens the live checks bottom sheet');
assert(mapTabSource.includes('nt-share-checks-outcome'), 'live checks paint a separate Outcome strip');
assert(mapTabSource.includes('items-end') && mapTabSource.includes('data-sheet-grab'), 'live checks sheet docks to the bottom and pulls down');
assert(mapTabSource.includes('env(safe-area-inset-bottom)'), 'live checks buttons sit above the home indicator');
assert(mapTabSource.includes('Closest rail point is'), 'distance check keeps a short description');
assert(!mapTabSource.includes('Compass and motion sensors will fill heading'), 'motion check description is shortened');
assert(mapTabSource.includes("state === 'defer'"), 'deferred checks use an amber tone');
assert(mapTabSource.includes('border-green-200'), 'successful checks paint green');
assert(mapTabSource.includes('border-amber-200'), 'deferred checks paint orange');
assert(mapTabSource.includes('border-red-200'), 'blocking checks paint red');
assert(!mapTabSource.includes("addShareCheck('Decision'"), 'Decision is the outcome, not a check row');
assert(mapTabSource.includes('Try again'), 'live checks can be tried again');
assert(mapTabSource.includes('Distance to selected rail path'), 'checks measure the selected train path');
assert(!mapTabSource.includes('from Train ${finalId} - sharing as a commuter'), 'share result does not describe distance from a train');
assert(mapTabSource.includes('Share on the map as this train') || mapTabSource.includes('publishAdminManualTrain'), 'admin nearby sheet publishes a test train onto the map');
assert(!mapTabSource.includes('Admin map marker override'), 'admin checks no longer expose Auto/Train/Person radios');
assert(mapTabSource.includes("source: 'admin_manual_train'"), 'admin nearby sheet can publish a weekday train id');
assert(mapTabSource.includes('shareAdminTrainOnMap'), 'admin publish skips rail-path checks and opens the map');
assert(mapTabSource.includes('Share on the map as Train'), 'admin checks sheet has a clear share-anyway button');
assert(ridePingsSource.includes("trustedAdminOverride !== 'train'"), 'admin train override bypasses the empty-day guard');
assert(ridePingsSource.includes('!isRideCheckInEnabled(routeId) && !trustedAdminOverride'), 'admin test share is allowed when ride check-in is off');
assert(ridePingsSource.includes('function noteSharePass'), 'a live share records a lateness sample');
assert(ridePingsSource.includes('SHARE_PASS_GAP_MS'), 'lateness samples are not written on every GPS fix');
assert(ridePingsSource.includes('passes: blob') && ridePingsSource.includes('ride_share_log'), 'lateness samples go on the operator share log');
assert(!/ride_pings\/\$\{[^}]+\}\/\$\{[^}]+\}\.json[\s\S]{0,180}passes/.test(ridePingsSource), 'lateness samples are not written on the public ride ping');
assert(ridePingsSource.includes('{ force = false }'), 'map tab can listen for ride pings when the corridor flag is off');
assert(ridePingsSource.includes('!force && !isRideCheckInEnabled(routeId) && !isAdminAuthed()'), 'corridor flag still gates commuter listeners');
assert(!ridePingsSource.includes('scoreTrainForFix'), 'verified live pings are not measured against a timetable ghost');
assert(ridePingsSource.includes('Number(p.railDistanceM)'), 'verified live pings use distance to rail');
assert(pingPublicTrainId({ trainId: '1000', adminOverrideRole: 'train' }) === '1000', 'admin train override paints the train marker');
assert(pingPublicTrainId({ trainId: '1000', adminOverrideRole: 'person' }) === null, 'admin person override does not paint the train marker');
const databaseRules = readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8');
assert(databaseRules.includes("newData.child('passes').val().length <= 8000"), 'a lateness note stays under 8000 characters');
assert(
    databaseRules.includes("newData.child('adminOverrideRole').val() === 'train'")
        && databaseRules.includes("auth.token.email === 'thandeka05nxumalo@gmail.com'"),
    'database rules restrict marker overrides to the operator allowlist'
);
assert(!boardSource.includes('nt-live-train-pulse'), 'Next Train cards have no sharing pulse');
assert(!liveBoardSource.includes('nt-timetable-live-dot'), 'full timetable control has no sharing dot');
assert(!timetableSource.includes('paintLiveTrainDots'), 'full timetable does not paint sharing dots');

const originalFetch = globalThis.fetch;
globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
        features: [{
            type: 'Feature',
            properties: { routeId: 'pta-pien', chordHops: 0 },
            geometry: { type: 'LineString', coordinates: [[28, -25], [28.01, -25], [28.02, -25]] },
        }],
    }),
});
const trackerSchedule = {
    headers: ['STATION', '1000'],
    rows: [
        { STATION: 'ORIGIN', 1000: '10:00:00' },
        { STATION: 'MIDDLE', 1000: '10:10:00' },
        { STATION: 'TERMINUS', 1000: '10:20:00' },
    ],
};
const acceptedFix = await projectTrainTrackerFix({
    lat: -25.0002,
    lng: 28.005,
    trainId: '1000',
    routeId: 'pta-pien',
    stationIndex,
    schedules: [trackerSchedule],
});
assert(acceptedFix.ok && acceptedFix.distanceM < 100, 'route-specific fix projects within the strict rail limit');
assert(acceptedFix.projectedProgress > 0 && acceptedFix.projectedProgress < 1, 'accepted fix is bounded to journey progress');
const offTrackFix = await projectTrainTrackerFix({
    lat: -25.01,
    lng: 28.005,
    trainId: '1000',
    routeId: 'pta-pien',
    stationIndex,
    schedules: [trackerSchedule],
});
assert(
    !offTrackFix.ok && offTrackFix.reason === 'offTrack' && !offTrackFix.geometryUnavailable,
    'off-track fix is distinct from unavailable geometry'
);
const reverseFix = await projectTrainTrackerFix({
    lat: -25,
    lng: 28.002,
    trainId: '1000',
    routeId: 'pta-pien',
    previousProgress: 1,
    stationIndex,
    schedules: [trackerSchedule],
});
assert(!reverseFix.ok && reverseFix.reason === 'reverseProgress', 'reverse journey progress pauses tracking');
const interchangeReverseFix = await projectTrainTrackerFix({
    lat: -25,
    lng: 28.002,
    trainId: '1000',
    routeId: 'pta-pien',
    previousProgress: 0.4,
    allowReverse: true,
    stationIndex,
    schedules: [trackerSchedule],
});
assert(interchangeReverseFix.ok, 'interchange grace permits temporary reverse projection');
const missingRouteGeometry = await projectTrainTrackerFix({
    lat: -25,
    lng: 28.005,
    trainId: '1000',
    routeId: 'pta-mabopane',
    stationIndex,
    schedules: [trackerSchedule],
});
assert(
    !missingRouteGeometry.ok && missingRouteGeometry.geometryUnavailable,
    'missing route geometry is distinct from an off-track fix'
);
const painted = await paintedPathForRoute('pta-pien', 'GP');
assert(painted?.length >= 2, 'painted GOLD path is available for pta-pien in the mock');
const fallbackPath = await railPathForTrain('9999', {
    routeId: 'pta-pien',
    region: 'GP',
    schedules: [{ headers: ['STATION'], rows: [{ STATION: 'ORIGIN' }] }],
    stationIndex: {},
});
assert(fallbackPath?.length >= 2, 'missing train stop list still uses the painted corridor');
const corridorFix = await projectTrainTrackerFix({
    lat: -25.0002,
    lng: 28.005,
    trainId: '9999',
    routeId: 'pta-pien',
    stationIndex,
    schedules: [{ headers: ['STATION'], rows: [{ STATION: 'ORIGIN' }] }],
});
assert(corridorFix.ok && corridorFix.usedCorridorFallback, 'thin stop list still snaps to the corridor');
globalThis.fetch = originalFetch;

assert(routeHasNoScheduledTrains('sunday'), 'Sunday has no trains to report');
assert(!routeHasNoScheduledTrains('weekday', 'GP', {
    weekday_to_a: {
        headers: ['STATION', '0600'],
        rows: [{ STATION: 'PRETORIA', '0600': '06:00:00' }],
    },
}), 'weekday sheet with a clock is service');

const curfewMs = new Date(2026, 8, 10, 23, 59, 0).getTime();
assert(isAfterReportCurfew(curfewMs), '23:59 is report curfew');
assert(!isAfterReportCurfew(new Date(2026, 8, 10, 23, 58, 0).getTime()), '23:58 is still before curfew');
assert(!isReportStillLive(fresh, { nowMs: curfewMs, nowSec: 23 * 3600 + 59 * 60, dayType: 'weekday' }), 'live reports hide at 23:59');

const morning = new Date(2026, 8, 10, 11, 0, 0).getTime();
const staleToday = {
    timestamp: new Date(2026, 8, 10, 7, 0, 0).getTime(),
    scheduledTime: '06:30:00',
    trainStatus: 'late',
    lateBucket: '1-5',
    statusOpen: 'open',
};
assert(isSameLocalDay(staleToday.timestamp, morning), 'stale report is still today');
assert(!isReportStillLive(staleToday, { nowMs: morning, nowSec: 11 * 3600, dayType: 'weekday' }), 'hour-plus morning report is not live');
const expired = expiredReportsFromToday([staleToday], { nowMs: morning, nowSec: 11 * 3600, dayType: 'weekday' });
assert(expired.length === 1, 'expired accordion keeps today’s stale reports');
assert(expiredReportsFromToday([fresh], { nowMs, nowSec, dayType: 'weekday' }).length === 0, 'live reports stay out of expired');
assert(expiredReportsFromToday([staleToday], { nowMs: curfewMs }).length === 0, 'expired accordion also hides at 23:59');

{
    const now = Date.UTC(2026, 8, 14, 13, 20, 23);
    assert(gpsPingSuccessAt({ fixAt: 9, acceptedAt: 8, at: 7 }) === 9, 'fixAt is the last GPS success');
    assert(gpsPingSuccessAt({ acceptedAt: 8, at: 7 }) === 8, 'acceptedAt is used when fixAt is missing');
    const clock = formatGpsPingClock(now);
    assert(/^\d{2}:\d{2}:\d{2}$/.test(clock), `GPS clock has seconds: ${clock}`);
    assert(formatGpsPingAge(now - 5000, now) === '5 sec', 'sub-minute GPS age keeps seconds');
    assert(formatGpsPingAge(now - 65000, now) === '1m 5 sec', 'GPS age after a minute still shows seconds');
    assert(formatLastSeenWithPingClock('PRETORIA', now) === `Last seen PRETORIA - ${clock}`, 'Last seen includes the ping clock');
}

{
    const at = Date.now();
    const ping = (trainId, extra = {}) => ({
        deviceId: extra.deviceId || `dev-${trainId}`,
        routeId: 'pta-pien',
        trainId,
        station: 'MIDDLE',
        coarseLat: -25.1,
        coarseLng: 28.1,
        projectedLat: -25,
        projectedLng: 28.01,
        projectedProgress: 1,
        acceptedAt: at,
        at,
        expiresAt: at + 600000,
        trackingState: TRACKING_STATE.ACTIVE,
        ...extra,
    });
    const prevWindow = globalThis.window;
    globalThis.window = { currentDayIndex: 1 };
    $globalExclusions.set({
        'pta-pien': {
            '0619': { type: 'banned', days: [1, 5] },
            '0701': { type: 'special', days: [1] },
        },
    });
    const schedule = {
        headers: ['STATION', '0619', '0701', '0802'],
        rows: [
            { STATION: 'A', '0619': '08:00:00', '0701': '08:05:00', '0802': '08:10:00' },
            { STATION: 'B', '0619': '08:30:00', '0701': '08:35:00', '0802': '08:40:00' },
        ],
    };
    const monday = listTrainsInWindow(8 * 3600, { routeId: 'pta-pien', dayIdx: 1, schedules: [schedule] });
    assert(!monday.includes('0619'), 'a Monday ban hides 0619 from live tracking');
    assert(monday.includes('0701'), 'a special train stays in live tracking');
    assert(monday.includes('0802'), 'a train with no ban stays in live tracking');
    const tuesday = listTrainsInWindow(8 * 3600, { routeId: 'pta-pien', dayIdx: 2, schedules: [schedule] });
    assert(tuesday.includes('0619'), '0619 returns on Tuesday when the ban is Mon and Fri');
    assert(liveMapTrainBan('0701', 'pta-pien', { dayIdx: 1 }) === false, 'special is not a map ban');
    const markers = await compactPingsForMap([
        ping('0619'),
        ping('0701'),
        ping('0802', { trainStatus: TRAIN_STATUS.CANCELLED }),
    ], { mineDeviceId: 'observer', routeId: 'pta-pien' });
    const markerIds = markers.map((m) => m.trainId);
    assert(!markerIds.includes('0619'), 'map hides a train banned today');
    assert(markerIds.includes('0701'), 'map shows a special train');
    assert(!markerIds.includes('0802'), 'map hides a cancelled share');
    const own = await compactPingsForMap([
        ping('0619', { deviceId: 'operator', adminOverrideRole: 'train' }),
    ], { mineDeviceId: 'operator', routeId: 'pta-pien' });
    assert(own.length === 1 && own[0].trainId === '0619', 'operator test of a banned train stays on that phone');
    $globalExclusions.set({});
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
}

if (failures.length) {
    console.error('verify-reports-tracking failed:');
    failures.forEach((f) => console.error(' -', f));
    process.exit(1);
}
console.log('verify-reports-tracking: ok');
