/**
 * Every station in the schedule dump shows in normal case on commuter
 * surfaces, without breaking apostrophes, kwa- prefixes, particles or keys.
 * Run: node scripts/verify-station-names.mjs
 */
import { readFileSync } from 'node:fs';
import {
    displayStationName,
    sheetStationTitle,
    plannerStationDisplayName,
    timetableStationName,
    normalizeStationName,
    commuterStationName,
} from '../src/lib/utils.js';

const failures = [];
const assert = (cond, msg) => {
    if (cond) console.log(`ok   ${msg}`);
    else { console.log(`FAIL ${msg}`); failures.push(msg); }
};

const cases = {
    ATTERIDGEVILLE: 'Atteridgeville',
    'PRETORIA  ': 'Pretoria',
    "DUFF'S ROAD": "Duff's Road",
    "MITCHELL'S PLAIN": "Mitchell's Plain",
    "SIMON'S TOWN": "Simon's Town",
    "KING'S REST": "King's Rest",
    kwaMASHU: 'kwaMashu',
    kwaNDENGEZI: 'kwaNdengezi',
    'VAN DER STEL': 'Van der Stel',
    'VAN RIEBEECKPARK': 'Van Riebeeckpark',
    'DE WILDT': 'De Wildt',
    'DU TOIT': 'Du Toit',
    'GA-RANKUWA': 'Ga-Rankuwa',
    'BELLE-OMBRE': 'Belle-Ombre',
    'ST JAMES': 'St James',
    'KOEBERG RD': 'Koeberg Rd',
    'PRETORIA-N': 'Pretoria North',
    'PRETORIA WES': 'Pretoria West',
    WALTOO: 'Waltloo',
    'JOHANNESBURG STATION': 'Johannesburg',
    'UJ CAMPUS': 'UJ Campus',
};
for (const [raw, want] of Object.entries(cases)) {
    const got = displayStationName(raw);
    assert(got === want, `${JSON.stringify(raw)} → ${JSON.stringify(want)} (got ${JSON.stringify(got)})`);
}
assert(sheetStationTitle("DUFF'S ROAD") === "Duff's Road", 'the train sheet uses the same normal case');
assert(plannerStationDisplayName('MABOPANE') === 'Mabopane', 'planner fields use the same normal case');
assert(timetableStationName('SILVERTON') === 'SILVERTON', 'the timetable grid and PNG export keep capitals');
assert(timetableStationName('kwaMASHU') === 'kwaMASHU', 'the timetable keeps a mixed dump name as stored');
assert(displayStationName('') === '' && displayStationName(null) === '', 'empty input stays empty');

const dump = JSON.parse(readFileSync(new URL('../public/data/full-database.json', import.meta.url), 'utf8'));
const names = new Set();
const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 8) return;
    if (Array.isArray(node)) { node.forEach((x) => walk(x, depth + 1)); return; }
    for (const [k, v] of Object.entries(node)) {
        if (/^station$/i.test(k) && typeof v === 'string') names.add(v);
        walk(v, depth + 1);
    }
};
walk(dump, 0);
const stations = [...names].filter((n) => /[A-Za-z]/.test(n) && !/^last updated/i.test(n) && !n.startsWith('='));
assert(stations.length > 300, `dump has ${stations.length} station names`);

const bad = [];
for (const raw of stations) {
    const shown = displayStationName(raw);
    const problems = [];
    if (!shown) problems.push('empty');
    if (/'[A-Z]/.test(shown)) problems.push("capital after apostrophe");
    if (/[a-z]/.test(raw) === false && shown === shown.toUpperCase() && !/^[A-Z]{2,4}( |$)/.test(shown)) problems.push('still all capitals');
    if (/\s{2,}|^\s|\s$/.test(shown)) problems.push('stray spaces');
    if (normalizeStationName(commuterStationName(shown)) !== normalizeStationName(commuterStationName(raw))) problems.push('key no longer matches');
    if (problems.length) bad.push(`${JSON.stringify(raw)} → ${JSON.stringify(shown)}: ${problems.join(', ')}`);
}
assert(bad.length === 0, `every dump station shows cleanly${bad.length ? `\n  ${bad.slice(0, 20).join('\n  ')}` : ''}`);

if (failures.length) {
    console.log(`\n${failures.length} check(s) failed`);
    process.exit(1);
}
console.log('\nstation names ok');
