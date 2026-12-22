/**
 * Festive planner banner follows the Dev Hub switch.
 * Missing config leaves Gauteng, KZN, and Eastern Cape off.
 */
import { readFileSync } from 'node:fs';
import {
    defaultFestiveBanner,
    festiveBannerMode,
    normalizeFestiveBanner,
    scaledWindowActive,
    setCachedFestiveNotice,
} from '../src/lib/festive-notice.js';

let failed = 0;
function assert(cond, msg) {
    if (cond) return;
    failed += 1;
    console.error(`FAIL ${msg}`);
}

assert(defaultFestiveBanner('GP') === 'off', 'Gauteng starts with the festive banner off');
assert(defaultFestiveBanner('KZN') === 'off', 'KZN starts with the festive banner off');
assert(defaultFestiveBanner('EC') === 'off', 'Eastern Cape starts with the festive banner off');
assert(defaultFestiveBanner('WC') === 'sheet', 'Western Cape starts on the Cape Town sheet notice');
assert(festiveBannerMode('GP') === 'off', 'a missing festive row leaves Gauteng off');
assert(normalizeFestiveBanner('GP', 'unconfirmed') === 'unconfirmed', 'an admin can turn the unconfirmed banner back on');
assert(normalizeFestiveBanner('WC', 'off') === 'off', 'an admin can hide the Cape Town sheet notice');

const rules = readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8');
assert(rules.includes('"festive"'), 'rules name the festive config row');
assert(rules.includes('config/festive') || rules.includes('"festive"'), 'festive config is readable');

const renderer = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
assert(renderer.includes("'/js/html2canvas.min.js'"), 'timetable download loads the image library from this site');
assert(renderer.includes('HTML2CANVAS_WAIT_MS = 20000'), 'timetable download stops waiting after 20 seconds');
assert(renderer.includes('freezeExportPaint'), 'timetable download freezes the sheet layout before the snapshot');
assert(!renderer.includes('cdnjs.cloudflare.com/ajax/libs/html2canvas'), 'timetable download does not wait on the public CDN');

const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
assert(admin.includes('id="festive-notice-save"'), 'Dev Hub can save the festive notice');
assert(admin.includes('config/festive.json'), 'Dev Hub writes config/festive');
assert(admin.includes('data-festive-scaled-start'), 'Dev Hub asks for a scaled start');
assert(admin.includes('data-festive-scaled-end'), 'Dev Hub asks for a scaled end');
assert(admin.includes('needs both a scaled start and a scaled end'), 'save refuses a half-filled scaled window');
assert(rules.includes('scaledStart') && rules.includes('scaledEnd'), 'rules require both scaled times or neither');

setCachedFestiveNotice(null);
assert(scaledWindowActive('WC') === false, 'a missing window leaves scaled sheets off');
const start = Date.parse('2026-12-24T04:00:00+02:00');
const end = Date.parse('2027-01-10T22:00:00+02:00');
setCachedFestiveNotice({ regions: { WC: { banner: 'sheet', scaledStart: start, scaledEnd: end } } });
assert(scaledWindowActive('WC', '2026-12-24') === true, 'a Johannesburg day inside the window uses scaled sheets');
assert(scaledWindowActive('WC', '2026-12-23') === false, 'the day before the window stays on the usual sheet');
assert(scaledWindowActive('WC', '2027-01-11') === false, 'the day after the window stays on the usual sheet');
assert(scaledWindowActive('GP', '2026-12-24') === false, 'a region with no window stays on the usual sheet');
setCachedFestiveNotice({ regions: { WC: { banner: 'sheet', scaledStart: start } } });
assert(scaledWindowActive('WC', '2026-12-24') === false, 'a start without an end does not open the window');
setCachedFestiveNotice(null);

if (failed) {
    console.error(`${failed} festive-notice check(s) failed`);
    process.exit(1);
}
console.log('festive notice ok');
