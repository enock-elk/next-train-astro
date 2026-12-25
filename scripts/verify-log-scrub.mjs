import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scrubInfraLog, roleForHost, plainJobForUrl } from '../src/lib/log-scrub.js';

const token = 'eyJhbGciOiJub25lIn0.eyJlbWFpbCI6InBlcnNvbkBleGFtcGxlLmNvbSJ9.sig';
const databaseUrl = `https://example-default-rtdb.firebaseio.com/feedback.json?auth=${token}`;
const workerUrl = 'https://example-telemetry.workers.dev/?weeksAgo=0&range=DAU';
const copyUrl = 'https://cdn.jsdelivr.net/gh/example/app@main/public/app-version.json?probe=1';

const databaseLine = scrubInfraLog(
    `NT Waterfall: net fail example-default-rtdb.firebaseio.com/config/killswitch timeout 3000ms in 3004ms`
);
assert.equal(databaseLine, 'NT Waterfall: net fail killswitch timeout 3000ms in 3004ms');
assert.equal(scrubInfraLog(`Fetch failed ${databaseUrl}`), 'Fetch failed feedback');
assert.equal(scrubInfraLog(`Telemetry ${workerUrl}`), 'Telemetry telemetry');
assert.equal(scrubInfraLog(`dump ${copyUrl}`), 'dump version');
assert.equal(scrubInfraLog('probe cache.nexttrain.co.za HTTP 200'), 'probe cache HTTP 200');
assert.equal(scrubInfraLog('cache hit memory key=full_db_GP'), 'cache hit memory key=full_db_GP');
assert.equal(scrubInfraLog(scrubInfraLog(databaseLine)), databaseLine);
assert.equal(roleForHost('example-cache.workers.dev'), 'cache backup');
assert.equal(plainJobForUrl(`https://example-default-rtdb.firebaseio.com/route_community/pta-pien/posts/cp_abc.json?auth=${token}`), 'community room');
assert.equal(
    scrubInfraLog('NT Waterfall: net ok database/route_community/pta-pien/posts/cp_abc HTTP 200'),
    'NT Waterfall: net ok community room HTTP 200'
);
assert.equal(
    scrubInfraLog('NT Waterfall: net fail example-default-rtdb.firebaseio.com/feedback.json?auth=' + token),
    'NT Waterfall: net fail feedback'
);
assert.doesNotMatch(
    scrubInfraLog(`room ${databaseUrl} ${workerUrl} ${copyUrl} route_community/pta-pien/posts/cp_abc`),
    /firebaseio|workers\.dev|jsdelivr|eyJ|auth=|route_community|\/config|\/posts\/|gh\//i
);
assert.equal(scrubInfraLog('at guardianFetch (network/src/lib/logic.js:979:25)'), '');
assert.equal(scrubInfraLog('at guardianFetch (http://127.0.0.1:4321/src/lib/logic.js?t=abc:979:25)'), '');
assert.doesNotMatch(scrubInfraLog('App fault. Cannot read stops\n    at paint (src/lib/ui.js:12:3)'), /ui\.js|at paint/);
assert.doesNotMatch(scrubInfraLog(databaseUrl + ' ' + workerUrl + ' ' + token), /firebaseio|workers\.dev|jsdelivr|eyJ|auth=/i);

const logic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
const box = readFileSync(new URL('../src/components/BlackBoxCapture.astro', import.meta.url), 'utf8');
const blackbox = readFileSync(new URL('../src/lib/blackbox.js', import.meta.url), 'utf8');
assert.match(logic, /abortReason === 'cancelled'/);
assert.doesNotMatch(logic, /probe \$\{host\} failed/);
assert.match(logic, /safeNetReason\(error, timedOut/);
assert.doesNotMatch(logic, /Request to \$\{url\}/);
assert.match(logic, /overlays, then cache, timetable copy, database/);
assert.match(box, /function scrubLog/);
assert.match(box, /var MAX_LINE = 4000/);
assert.match(box, /var MAX_ERROR_LINE = 4000/);
assert.match(box, /firebaseio\\.com/);
assert.match(box, /localStorage.setItem\(LOG_KEY, JSON.stringify\(stored\)\)/);
assert.match(blackbox, /cleanEntries/);
assert.match(blackbox, /scrubInfraLog/);

console.log('verify-log-scrub: ok');
