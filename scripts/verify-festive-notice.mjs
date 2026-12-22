/**
 * Festive planner banner follows the Dev Hub switch.
 * Missing config leaves Gauteng, KZN, and Eastern Cape off.
 */
import { readFileSync } from 'node:fs';
import {
    defaultFestiveBanner,
    festiveBannerMode,
    normalizeFestiveBanner,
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

const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
assert(admin.includes('id="festive-notice-save"'), 'Dev Hub can save the festive notice');
assert(admin.includes('config/festive.json'), 'Dev Hub writes config/festive');

if (failed) {
    console.error(`${failed} festive-notice check(s) failed`);
    process.exit(1);
}
console.log('festive notice ok');
