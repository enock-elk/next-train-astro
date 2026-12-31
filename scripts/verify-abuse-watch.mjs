/**
 * Security watch: hourly edge buckets, one operator read, no database.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    acceptBlocked,
    acceptDevReport,
    acceptProbe,
    acceptSchedule,
    acceptScheduleWatch,
    acceptSheet,
    emptyBucket,
    hashNet,
    nearestStation,
    isRegionSchedule,
    isSheetImage,
    readAbuseSummary,
    recordDevReport,
    summarizeAbuse,
    ABUSE_TTL_SECONDS,
    ABUSE_WINDOW_HOURS,
} from '../workers/abuse-log.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

const bridge = read('src/lib/admin-bridge.js');
ok(bridge.includes("reportDevProbe('unlock')"), 'a check that does not open Dev Hub is reported');
ok(bridge.includes("reportDevProbe('refused', user?.email)"), 'a refused Google account is reported');
ok(bridge.includes('/abuse/dev'), 'the report goes to the telemetry worker');
ok(!bridge.includes('reportDevProbe(\'unlock\')') || bridge.indexOf("reportDevProbe('unlock')") > bridge.indexOf('openLoginModal()'), 'the report follows the sign-in sheet');

const admin = read('public/js/admin.js');
ok(admin.includes('id="abuse-body" class="p-2 hidden"'), 'Security stays closed until it is opened');
ok(admin.includes('data-security-scroll-body') && admin.includes('min-h-0 flex-1 overflow-y-auto'), 'the Security scrollbar sits outside the finding text');
ok(admin.includes('absolute inset-0 flex w-full flex-col'), 'the Security page uses the screen width');
ok(admin.includes('/admin/abuse-summary'), 'Security reads one summary');
ok(!/setInterval\([\s\S]{0,80}loadAbuse/.test(admin), 'opening Security does not start a poll');
ok(admin.includes('watchSecurityEvents'), 'each admin Dev Hub checks Security');
ok(admin.includes('Open Security'), 'a suspicious watch shows a modal that points at Security');
ok(admin.includes('admin-security-full'), 'Security opens a full view');
ok(admin.includes('data-security-copy-logs') && admin.includes('copyBlackBoxLogs(0'), 'Security can copy the full console log');
ok(admin.includes('onAdminOverlayPopState') && admin.includes("_pushAdminOverlayHistory('security')"), 'phone Back closes the Security view');
ok(read('src/lib/ui.js').includes('Admin.onAdminOverlayPopState'), 'Back reaches Security before Dev Hub');
ok(!admin.includes('Wi-Fi or mobile'), 'Security leaves out Wi-Fi or mobile, because the edge never sees the radio');
ok(!admin.includes('Not on the request. The sheet or timetable file'), 'Security leaves out the pinned route, because the request never carries it');
ok(admin.includes('Summarise this finding'), 'each security finding can be summarised');
ok(admin.includes('data-security-read'), 'a security summary can be read aloud');
ok(admin.includes('data-security-ack'), 'a security finding can be acknowledged');
ok(admin.includes('nt_security_viewed_v1'), 'a viewed security finding stays cleared on this phone');
ok(admin.includes('ntPrimeOperatorSpeech'), 'Read aloud unlocks the player on the tap');
ok(read('src/lib/operator-speech.js').includes('primeOperatorSpeech'), 'the voice player can be unlocked before the clip arrives');
ok(admin.includes('nt-security-value'), 'Security values wrap on their own side');
ok(admin.includes('30 * 60 * 1000'), 'the admin check repeats every 30 minutes while Dev Hub is open');
ok(admin.includes('last 3 days'), 'Security says it covers the last 3 days');
ok(admin.includes('Images of one route'), 'Security names repeated images of one route');
ok(admin.includes('purge guesses'), 'Security names purge guesses');
ok(ABUSE_WINDOW_HOURS === 72, 'the watch covers 3 days');
ok(ABUSE_TTL_SECONDS >= ABUSE_WINDOW_HOURS * 3600, 'hourly buckets last at least as long as the watch');

const edge = read('workers/nexttrain-edge/worker.js');
const edgeCfg = read('workers/nexttrain-edge/wrangler.jsonc');
ok(edge.includes('recordSheetView') && edge.includes('return res'), 'a printed sheet is counted after the same file is returned');
ok(edge.includes("url.pathname === '/app-version.json'"), 'update probes stay on the edge worker');
ok(edgeCfg.includes('nexttrain.co.za/images/schedules/*'), 'printed sheets are routed');
ok(edge.includes('railTrackFetchAllowed') && edge.includes("site === 'same-origin'"), 'a rail file is served only to the map on this site');
ok(edgeCfg.includes('nexttrain.co.za/tracks/rail-tracks-*'), 'rail files are routed through the edge worker');
ok(edgeCfg.includes('lab.nexttrain.co.za/tracks/rail-tracks-*'), 'lab rail files use the same edge rule');
ok(edge.includes('ADMIN_SCRIPT') && edgeCfg.includes('nexttrain.co.za/js/admin.js') && edgeCfg.includes('lab.nexttrain.co.za/js/admin.js'), 'admin.js is refused unless the page on this site asks for it');
ok(!edgeCfg.includes('nexttrain.co.za/_astro/'), 'hashed assets stay off the worker');

const cache = read('workers/nexttrain-cache/worker.js');
ok(cache.includes('recordBlocked') && cache.includes('noteScheduleRead'), 'the cache edge counts refusals and watches heavy timetable reads');
ok(!cache.includes('recordScheduleRead'), 'an ordinary timetable read does not write KV');
ok(cache.includes('SCHEDULE_HOUR_WATCH') && cache.includes('recordScheduleWatch'), 'KV is written only after one network crosses the timetable watch line');
ok(cache.includes('isRegionSchedule'), 'only region schedule files are counted');

const telemetry = read('workers/nexttrain-telemetry/worker.js');
ok(telemetry.includes("url.pathname === '/abuse/dev'"), 'dev reports have a route');
ok(telemetry.includes("url.pathname === '/admin/abuse-summary'"), 'the summary is an operator route');
ok(telemetry.includes('requireConfiguredKey: true'), 'the summary does not skip auth');
ok(cache.includes('recordProbe'), 'a refused purge is counted');
ok(edge.includes("recordProbe(env, request, ADMIN_SCRIPT.test(url.pathname) ? 'admin' : 'tracks')"), 'a refused map file is counted');
ok(telemetry.includes("recordProbe(env, request, 'operator')"), 'a refused operator check is counted');

const notes = read('src/lib/admin-changelog.js');
const note = notes.split("'V10_12.11.6'")[1]?.split("'V10_12.11.5'")[0] || '';
ok(note.includes('Security accordion'), 'build notes name the Security accordion');
ok(!/about-story-mark|About portrait|five taps/i.test(note), 'build notes do not describe the tap mark');
ok(note.includes('No database read'), 'build notes say there is no database read');
ok(!notes.includes("abuse/"), 'build notes do not invent a database path');

ok(isSheetImage('/images/schedules/wc/sheet.jpg'), 'a sheet jpg counts');
ok(!isSheetImage('/images/schedules/manifest.json'), 'the catalogue manifest is not a sheet');
ok(!isSheetImage('/images/schedules/wc/../alerts/x.jpg'), 'a path that steps out does not count');
ok(isRegionSchedule('/schedules/gauteng.json'), 'a region file counts');
ok(!isRegionSchedule('/full-database.json'), 'the full dump is not a region file');

const now = Date.UTC(2026, 11, 11, 18, 0, 0);
const quiet = emptyBucket();
ok(summarizeAbuse([quiet]).dev.status === 'quiet', 'an empty hour is quiet');

const refused = emptyBucket();
acceptDevReport(refused, { kind: 'refused', email: 'enockelk@gmail.com', net: 'aaaa1111', country: 'ZA', now });
ok(refused.refused.length === 0, 'an operator address is not stored');
acceptDevReport(refused, { kind: 'refused', email: 'Someone@Example.com', net: 'bbbb2222', country: 'ZA', now });
ok(refused.refused[0].email === 'someone@example.com', 'a refused account is stored in lower case');
ok(summarizeAbuse([refused]).dev.status === 'watch', 'one refused account is Watch');

const flood = emptyBucket();
for (let i = 0; i < 12; i += 1) {
    acceptDevReport(flood, { kind: 'unlock', net: 'cccc3333', country: 'ZA', now });
}
ok(flood.devAttempts === 10, 'ten reports an hour are kept and the rest are dropped');

const unlocks = emptyBucket();
const quietUnlocks = emptyBucket();
quietUnlocks.devByNet.dddd4444 = { count: 7, country: 'ZA' };
ok(summarizeAbuse([quietUnlocks]).dev.status === 'quiet', 'seven checks from one network stay quiet');
for (let i = 0; i < 8; i += 1) unlocks.devByNet.dddd4444 = { count: 8, country: 'ZA' };
ok(summarizeAbuse([unlocks]).dev.status === 'watch', 'eight checks from one network is Watch');

const sheets = emptyBucket();
for (let i = 0; i < 25; i += 1) {
    acceptSheet(sheets, { net: 'eeee5555', country: 'DE', path: `/images/schedules/wc/s${i}.jpg`, now: now + i * 1000 });
}
const sheetSummary = summarizeAbuse([sheets]);
ok(sheetSummary.sheets.status === 'watch' && sheetSummary.sheets.watch[0].files === 25, '25 sheets in 10 minutes is Watch');
ok(sheetSummary.sheets.watch[0].saved?.[0]?.path?.startsWith('/images/schedules/'), 'a sheet watch names the files');
ok(summarizeAbuse([unlocks]).dev.watch?.[0]?.net === 'dddd4444', 'a Dev Hub watch names the network');

const spaced = emptyBucket();
for (let i = 0; i < 25; i += 1) {
    acceptSheet(spaced, { net: 'ffff6666', country: 'ZA', path: `/images/schedules/gp/s${i}.jpg`, now: now + i * 11 * 60 * 1000 });
}
ok(summarizeAbuse([spaced]).sheets.status === 'quiet', 'the same 25 sheets spread over hours stay quiet');

const repeats = emptyBucket();
for (let i = 0; i < 6; i += 1) {
    acceptSheet(repeats, { net: 'iiii9999', country: 'ZA', path: '/images/schedules/gp/gp-pta-pien-weekday-inbound.jpg', now: now + i * 1000 });
}
ok(summarizeAbuse([repeats]).sheets.status === 'watch', 'six saves of one image is Watch');
ok(summarizeAbuse([repeats]).sheets.watch[0].repeats === 6, 'the same image is counted');

const oneRoute = emptyBucket();
for (const name of ['weekday-inbound', 'weekday-outbound', 'saturday-inbound', 'saturday-outbound']) {
    acceptSheet(oneRoute, { net: 'jjjj0000', country: 'ZA', path: `/images/schedules/gp/gp-pta-pien-${name}.jpg`, now });
}
const routeSheets = summarizeAbuse([oneRoute]).sheets;
ok(routeSheets.status === 'watch' && routeSheets.watch[0].corridorFiles === 4, 'four images of one route is Watch');

const few = emptyBucket();
acceptSheet(few, { net: 'kkkk1111', country: 'ZA', path: '/images/schedules/wc/wc-central-weekday-inbound.jpg', now });
acceptSheet(few, { net: 'kkkk1111', country: 'ZA', path: '/images/schedules/wc/wc-central-weekday-outbound.jpg', now: now + 1000 });
ok(summarizeAbuse([few]).sheets.status === 'quiet', 'two images of one route stay quiet');

const purge = emptyBucket();
acceptProbe(purge, { kind: 'purge', net: 'llll2222', country: 'ZA' });
ok(summarizeAbuse([purge]).probes.status === 'watch', 'one purge guess is Watch');
const operatorQuiet = emptyBucket();
for (let i = 0; i < 4; i += 1) acceptProbe(operatorQuiet, { kind: 'operator', net: 'mmmm3333', country: 'ZA' });
ok(summarizeAbuse([operatorQuiet]).probes.status === 'quiet', 'four refused operator checks stay quiet');
acceptProbe(operatorQuiet, { kind: 'operator', net: 'mmmm3333', country: 'ZA' });
ok(summarizeAbuse([operatorQuiet]).probes.operator.watch[0].count === 5, 'five refused operator checks is Watch');
const tracks = emptyBucket();
for (let i = 0; i < 3; i += 1) acceptProbe(tracks, { kind: 'tracks', net: 'nnnn4444', country: '' });
ok(summarizeAbuse([tracks]).probes.tracks.watch[0].count === 3, 'three refused map files is Watch');

const schedules = emptyBucket();
for (let i = 0; i < 12; i += 1) acceptSchedule(schedules, { net: 'gggg7777', country: 'ZA', path: '/schedules/gauteng.json', now });
ok(summarizeAbuse([schedules]).schedules.status === 'quiet', '12 schedule reads stay quiet');
acceptSchedule(schedules, { net: 'gggg7777', country: 'ZA', path: '/schedules/gauteng.json', now });
ok(summarizeAbuse([schedules]).schedules.watch[0].count === 13, '13 schedule reads in one hour is Watch');
ok(summarizeAbuse([schedules]).schedules.watch[0].files?.[0]?.path === '/schedules/gauteng.json', 'a timetable watch names the region file');
const watched = emptyBucket();
acceptScheduleWatch(watched, { net: 'gggg7777', country: 'ZA', path: '/schedules/gauteng.json', now, count: 12 });
ok(summarizeAbuse([watched]).schedules.status === 'quiet', 'a stored count of 12 stays quiet');
acceptScheduleWatch(watched, { net: 'gggg7777', country: 'ZA', path: '/schedules/gauteng.json', now, count: 13 });
ok(summarizeAbuse([watched]).schedules.watch[0].count === 13, 'a stored count of 13 is Watch');
ok(admin.includes('blocked`)}'), 'Security shows firewall refusals beside Live times');

const blocked = emptyBucket();
for (let i = 0; i < 30; i += 1) acceptBlocked(blocked, { net: 'hhhh8888', country: '' });
ok(summarizeAbuse([blocked]).schedules.blocked === 30, 'firewall refusals are counted');
ok(summarizeAbuse([blocked]).schedules.status === 'watch', 'a burst of refusals is Watch');

const kv = new Map();
const fakeKv = {
    async get(key, type) {
        const raw = kv.get(key);
        if (!raw) return null;
        return type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { kv.set(key, value); },
};
const env = { ABUSE_LOG: fakeKv, ABUSE_IP_SALT: 'test-salt' };
const request = new Request('https://nexttrain-telemetry.enock.workers.dev/abuse/dev', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.9' },
    body: JSON.stringify({ kind: 'refused', email: 'nope@example.com' }),
});
Object.defineProperty(request, 'cf', { value: { country: 'US' } });
await recordDevReport(env, request, { kind: 'refused', email: 'nope@example.com' });
const summary = await readAbuseSummary(env, Date.now());
ok(summary.dev.refused.some((row) => row.email === 'nope@example.com'), 'the summary reads the hour just written');
ok(JSON.stringify(summary).includes('203.0.113.9'), 'the operator summary keeps the address');
ok(summary.actors?.some((row) => row.ip === '203.0.113.9'), 'a refused sign-in is grouped under that address');
ok(nearestStation(-25.75864361043285, 28.189866445989118)?.name === 'PRETORIA', 'Pretoria station is the nearest pin to its own coordinates');
ok(nearestStation(51.5, -0.12) === null, 'a network far from the railway has no nearest station');
ok(admin.includes('Nearest station'), 'Security names the nearest station');
const hashed = await hashNet('203.0.113.9', 'test-salt');
ok(hashed.length === 8, 'a network is an 8 character hash');

if (failures.length) {
    console.error('verify-abuse-watch failed:\n - ' + failures.join('\n - '));
    process.exit(1);
}
console.log('verify-abuse-watch: ok');
