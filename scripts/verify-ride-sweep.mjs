/**
 * Abandoned ride sweeper. A live share must stay.
 * Run: node scripts/verify-ride-sweep.mjs
 */
import { readFileSync } from 'node:fs';
import {
    abandonedRidePing,
    planAbandonedRideDeletes,
    RIDE_SWEEP_COAST_MS,
    RIDE_SWEEP_GRACE_MS,
    RIDE_SWEEP_IDLE_MS,
    RIDE_SWEEP_MAX_RUN_MS,
} from '../src/lib/ride-sweep.js';
import { RIDE_COAST_MAX_MS } from '../src/lib/gps-freshness.js';
import { RIDE_SHARE_IDLE_MS, RIDE_SHARE_MAX_MS } from '../src/lib/ride-pings.js';

const failures = [];
function assert(cond, message) {
    if (!cond) failures.push(message);
}

const now = 1_700_000_000_000;
const minute = 60 * 1000;

assert(RIDE_SWEEP_IDLE_MS === RIDE_SHARE_IDLE_MS, 'sweep silence matches the receiver hide window');
assert(RIDE_SWEEP_MAX_RUN_MS === RIDE_SHARE_MAX_MS, 'sweep knows the four hour cap');
assert(RIDE_SWEEP_COAST_MS === RIDE_COAST_MAX_MS, 'sweep waits out the receiver coast');
assert(RIDE_SWEEP_IDLE_MS > RIDE_SWEEP_COAST_MS, 'receivers finish coasting before a row can be abandoned');

const live = {
    at: now - 5 * 1000,
    fixAt: now - 5 * 1000,
    expiresAt: now + 10 * minute,
    startedAt: now - 30 * minute,
};
assert(abandonedRidePing(live, now) === false, 'a share received a few seconds ago stays');

const coasting = {
    at: now - 30 * 1000,
    expiresAt: now + 9 * minute,
    startedAt: now - 2 * 60 * minute,
};
assert(abandonedRidePing(coasting, now) === false, 'a share inside the one minute coast stays');

const tunnel = {
    at: now - 5 * minute,
    expiresAt: now + 5 * minute,
    startedAt: now - 40 * minute,
};
assert(abandonedRidePing(tunnel, now) === false, 'a five minute gap with time left on the expiry stays');

const justExpired = {
    at: now - (10 * minute + 30 * 1000),
    expiresAt: now - 30 * 1000,
    startedAt: now - 60 * minute,
};
assert(abandonedRidePing(justExpired, now) === false, 'the two minute grace keeps a row that only just expired');

const forgotten = {
    at: now - (10 * minute + RIDE_SWEEP_GRACE_MS + minute),
    expiresAt: now - (RIDE_SWEEP_GRACE_MS + minute),
    startedAt: now - 90 * minute,
};
assert(abandonedRidePing(forgotten, now) === true, 'a share receivers dropped, past the grace, is abandoned');

const longButLive = {
    at: now - 8 * 1000,
    fixAt: now - 8 * 1000,
    expiresAt: now + 10 * minute,
    startedAt: now - (RIDE_SWEEP_MAX_RUN_MS + 30 * minute),
};
assert(abandonedRidePing(longButLive, now) === false, 'a four hour share that is still arriving stays');

const longAndQuiet = {
    at: now - 20 * minute,
    expiresAt: now - 8 * minute,
    startedAt: now - (RIDE_SWEEP_MAX_RUN_MS + 30 * minute),
};
assert(abandonedRidePing(longAndQuiet, now) === true, 'a four hour share that stopped arriving is abandoned');

const justStarted = {
    at: now - 15 * minute,
    expiresAt: now - 5 * minute,
    startedAt: now - 3 * minute,
};
assert(abandonedRidePing(justStarted, now) === false, 'a session that only just started is not abandoned');

const noClock = { station: 'Pretoria' };
assert(abandonedRidePing(noClock, now) === false, 'a row with no received time stays');

const plan = await planAbandonedRideDeletes({
    now,
    listRoutes: async () => ['pta_jhb', 'live_only'],
    listExpired: async (routeId) => {
        if (routeId === 'live_only') return { usr_live: live };
        return { usr_old: forgotten, usr_fresh: live };
    },
});
assert(plan.paths.length === 1 && plan.paths[0] === 'ride_pings/pta_jhb/usr_old', 'only the abandoned row is queued');
assert(plan.kept === 2, 'live rows that slipped into the query are kept');

const worker = readFileSync(new URL('../workers/nexttrain-community/worker.js', import.meta.url), 'utf8');
assert(worker.includes("orderBy: '\"expiresAt\"'"), 'the sweep reads by expiry, not the whole corridor');
assert(worker.includes("shallow: 'true'"), 'route names are a shallow key list');
assert(worker.includes("event?.cron || '') === '0 * * * *'"), 'the sweep runs on the hourly cron');
assert(!/sweepAbandonedRidePings[\s\S]{0,800}rtdbGet\(env, 'ride_pings'\)/.test(worker), 'the sweep does not download every ride row');

const rules = JSON.parse(readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8'));
assert(rules.rules.ride_pings.$routeId['.indexOn'].includes('expiresAt'), 'expired rows can be queried without reading live ones');
const validate = rules.rules.ride_pings.$routeId.$deviceId['.validate'];
assert(validate.includes('startedAt'), 'a share may record when it started');

const ridePings = readFileSync(new URL('../src/lib/ride-pings.js', import.meta.url), 'utf8');
assert(ridePings.includes('startedAt: Number(previous?.startedAt) || now'), 'the upload carries the session start on the same write');

if (failures.length) {
    console.error('verify-ride-sweep failed:');
    failures.forEach((line) => console.error(' - ' + line));
    process.exit(1);
}
console.log('verify-ride-sweep: ok');
