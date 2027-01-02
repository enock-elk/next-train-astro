/**
 * Fare corrections must fit the published ticket table and the line long haul.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ROUTES } from '../src/lib/config.js';
import { corridorCapForVote, fareCorrectionCheck, GP_CORRIDOR_ZONES } from '../src/lib/fare-reason.js';

const require = createRequire(import.meta.url);
const fn = require('../functions/fare-reason.js');
const dump = JSON.parse(fs.readFileSync(new URL('../public/data/full-database.json', import.meta.url), 'utf8'));

for (const route of Object.values(ROUTES)) {
    if (!route?.id || route.region !== 'GP' || route.id === 'special_event') continue;
    const region = dump.gauteng || {};
    let zone = null;
    for (const key of Object.values(route.sheetKeys || {})) {
        if (region[`${key}_zone`]) {
            zone = region[`${key}_zone`];
            break;
        }
    }
    assert.equal(GP_CORRIDOR_ZONES[route.id], zone, `${route.id} dump zone stays in the fare check`);
    assert.equal(fn.GP_CORRIDOR_ZONES[route.id], zone, `${route.id} function zone matches the dump`);
}

const pienCap = corridorCapForVote({ routeIds: ['pta-pien'] }, {});
assert.equal(pienCap?.zone, 'Z2', 'Pretoria to Pienaarspoort long haul is Z2');
assert.equal(pienCap?.adultPeak, 12, 'Pretoria to Pienaarspoort long haul is R12');

const shortHop = {
    routeIds: ['pta-pien'],
    ticketType: 'single',
    profile: 'Adult',
    isOffPeak: false,
    reportedPrice: 25,
};
const held = fareCorrectionCheck(shortHop, pienCap);
assert.equal(held.ok, false, 'R25 Mamelodi Gardens to Mears is held');
assert.equal(fn.fareCorrectionCheck(shortHop, fn.corridorCapForVote(shortHop, {})).ok, false, 'the function holds the same R25 single');

const fair = fareCorrectionCheck({ ...shortHop, reportedPrice: 12 }, pienCap);
assert.equal(fair.ok, true, 'R12 on that line stays inside the long-haul fare');

const overLine = fareCorrectionCheck({ ...shortHop, reportedPrice: 14 }, pienCap);
assert.equal(overLine.ok, false, 'R14 is a published single, and still above the R12 long haul');

const monthlyLow = fareCorrectionCheck({
    routeIds: ['pta-pien'],
    ticketType: 'monthly',
    profile: 'Adult',
    reportedPrice: 25,
}, pienCap);
assert.equal(monthlyLow.ok, false, 'a R25 monthly is held');

const monthlyOk = fareCorrectionCheck({
    routeIds: ['pta-pien'],
    ticketType: 'monthly',
    profile: 'Adult',
    reportedPrice: 266,
}, pienCap);
assert.equal(monthlyOk.ok, true, 'the Z2 monthly fits that line');

const monthlyHigh = fareCorrectionCheck({
    routeIds: ['pta-pien'],
    ticketType: 'monthly',
    profile: 'Adult',
    reportedPrice: 291,
}, pienCap);
assert.equal(monthlyHigh.ok, false, 'a Z3 monthly is above the Pienaarspoort long haul');

const open = corridorCapForVote({ routeIds: ['pta-pien'] }, { 'pta-pien': { confirmed: false } });
assert.equal(open, null, 'an unconfirmed line does not use the dump ceiling');

console.log('fare reason checks ok');
