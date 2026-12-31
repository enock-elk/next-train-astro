/**
 * Per-route Sunday and Special sheets stay off the weekday and Saturday keys
 * until that route is enabled and the tab has times.
 */
import { ROUTES } from '../src/lib/config.js';
import {
    chosenPeriodSheet,
    configuredRouteSheetMode,
    effectiveRouteSheetMode,
    extraSheetKey,
    normalizeRouteSheetDates,
    periodSheetMiss,
    periodSheetReady,
    routeSheetEntryApplies,
    scaledWindowOpen,
    setCachedRouteSheets,
    setRouteSheetDatabaseReader,
    suggestedSheetTab,
    tempSheetReady,
    tempWindowOpen,
} from '../src/lib/route-sheets.js';
import { routeSheetKeyForDay, scheduleCacheSlot, usableScheduleDate } from '../src/lib/utils.js';
import { setCachedFestiveNotice } from '../src/lib/festive-notice.js';

let failed = 0;
function assert(cond, msg) {
    if (cond) return;
    failed += 1;
    console.error(`FAIL ${msg}`);
}

const pien = ROUTES['pta-pien'];
const mab = ROUTES['pta-mabopane'];
const kap = ROUTES['ct-kapteinsklip'];
const berlin = ROUTES['ec-berlin'];

assert(extraSheetKey(pien, 'sunday', 'a') === 'pien_to_pta_sun', 'Pienaarspoort Sunday toward Pretoria');
assert(extraSheetKey(pien, 'sunday', 'b') === 'pta_to_pien_sun', 'Pretoria Sunday toward Pienaarspoort');
assert(extraSheetKey(pien, 'special', 'b') === 'pta_to_pien_special', 'Pretoria Special toward Pienaarspoort');
assert(suggestedSheetTab(pien, 'sunday', 'a') === 'PIEN-to-PTA_Sun', 'Sunday tab name');
assert(suggestedSheetTab(pien, 'special', 'b') === 'PTA-to-PIEN_Special', 'Special tab name');
assert(extraSheetKey(berlin, 'sunday', 'b') === 'eastl_to_berln_sun', 'Eastern Cape Sunday key');
assert(extraSheetKey(pien, 'scaled', 'b') === 'pta_to_pien_scaled', 'scaled replaces the day suffix on the route key');
assert(extraSheetKey(ROUTES['ct-kraai'], 'scaled', 'b') === 'ct_to_kraai_scaled', 'Kraaifontein scaled key ends in scaled');
assert(extraSheetKey(pien, 'temp', 'b') === 'pta_to_pien_temp', 'a temporary tab syncs as pta_to_pien_temp');
assert(suggestedSheetTab(pien, 'temp', 'b') === 'PTA-to-PIEN_Temp', 'Temporary tab name');
assert(!Object.values(ROUTES['kzn-crossmoor'].sheetKeys).some((key) => /_sun$|_special$/.test(key)), 'existing sheetKeys stay weekday and Saturday');

setCachedRouteSheets(null);
setRouteSheetDatabaseReader(() => null);
assert(routeSheetKeyForDay(pien, 'weekday', 'b') === 'pta_to_pien_weekday', 'weekday key unchanged');
assert(routeSheetKeyForDay(pien, 'saturday', 'a') === 'pien_to_pta_sat', 'Saturday key unchanged');
assert(routeSheetKeyForDay(pien, 'sunday', 'a') === null, 'bare Sunday does not borrow weekday');
assert(scheduleCacheSlot('sunday', 'GP', 'a') === 'weekday_to_a', 'untargeted Sunday cache slot stays weekday');
assert(routeSheetKeyForDay(kap, 'public_holiday', 'a') === kap.sheetKeys.pub_to_a, 'WC public holiday key unchanged');
assert(usableScheduleDate('14 December 2026'), 'a sheet date is usable');
assert(usableScheduleDate('Last Updated: 14 December 2026'), 'a labelled sheet date is usable');
assert(!usableScheduleDate('UNSPECIFIED'), 'UNSPECIFIED is not a sheet date');
assert(!usableScheduleDate('Last Updated: UNSPECIFIED'), 'a labelled UNSPECIFIED stamp is not a sheet date');

setCachedRouteSheets({
    routes: {
        'pta-pien': {
            sunday: { active: true, dates: [] },
            special: { active: true, dates: ['2026-11-08'], title: 'Special service' },
        },
        'pta-mabopane': {
            special: { active: true, dates: ['2026-11-09'] },
        },
    },
});

assert(configuredRouteSheetMode('pta-pien', 'sunday', '2026-11-08') === 'special', 'special wins over Sunday on that date');
assert(configuredRouteSheetMode('pta-mabopane', 'sunday', '2026-11-08') === null, 'Mabopane is not pulled in');
assert(configuredRouteSheetMode('pta-mabopane', 'weekday', '2026-11-09') === 'special', 'another route can be special on another day');
assert(configuredRouteSheetMode('pta-pien', 'sunday', '2026-11-15') === 'sunday', 'later Sunday uses the Sunday sheet');
assert(configuredRouteSheetMode('pta-pien', 'weekday', '2026-11-09') === null, 'a one-day special does not change Monday');
assert(routeSheetEntryApplies({ active: true, dates: [] }, '2026-11-08') === true, 'empty dates stay on');
assert(normalizeRouteSheetDates('2026-11-08, 2026-11-08\n2026-11-15').join(',') === '2026-11-08,2026-11-15', 'dates are unique and sorted');

setRouteSheetDatabaseReader(() => null);
assert(effectiveRouteSheetMode(pien, 'sunday', '2026-11-08') === 'special', 'switch is trusted before the timetable download');

setRouteSheetDatabaseReader(() => ({
    pta_to_pien_special: [{ STATION: 'PRETORIA', '0601': '08:00' }],
}));
assert(effectiveRouteSheetMode(pien, 'sunday', '2026-11-08') === 'special', 'a timed special column swaps that route');
assert(routeSheetKeyForDay(pien, 'sunday', 'b', '2026-11-08') === 'pta_to_pien_special', 'board reads the special key');
assert(scheduleCacheSlot('sunday', 'GP', 'b', pien, '2026-11-08') === 'special_to_b', 'parsed slot is special_to_b');
assert(routeSheetKeyForDay(mab, 'sunday', 'a', '2026-11-08') === null, 'Mabopane Sunday stays no service');

setRouteSheetDatabaseReader(() => ({
    pien_to_pta_weekday: [{ STATION: 'PRETORIA', '0601': '05:00' }],
}));
assert(effectiveRouteSheetMode(pien, 'sunday', '2026-11-08') === null, 'special with no times does not replace the board');
assert(routeSheetKeyForDay(pien, 'weekday', 'a', '2026-11-09') === 'pien_to_pta_weekday', 'Monday stays on the weekday sheet');

setCachedRouteSheets(null);
setRouteSheetDatabaseReader(() => null);

const strand = ROUTES['ct-strnd'];
const eerst = ROUTES['ct-eerst'];
const bellv = ROUTES['ct-bellv'];
setRouteSheetDatabaseReader(() => ({
    ct_to_strnd_sun: [{ STATION: 'CAPE TOWN', '3201': '06:20' }],
    strnd_to_ct_sun: [{ STATION: 'STRAND', '3200': '05:10' }],
    eerst_to_ct_sun: [{ STATION: 'EERSTE RIVER', '2300': '05:40' }],
}));
assert(effectiveRouteSheetMode(strand, 'sunday', '2026-11-08') === 'sunday', 'Sunday times are used on a Sunday without a route switch');
assert(routeSheetKeyForDay(strand, 'sunday', 'b', '2026-11-08') === 'ct_to_strnd_sun', 'Cape Town to Strand reads the Sunday sheet');
assert(routeSheetKeyForDay(eerst, 'sunday', 'a', '2026-11-08') === 'eerst_to_ct_sun', 'Eerste River Sunday sheet is picked up');
assert(effectiveRouteSheetMode(bellv, 'sunday', '2026-11-08') === null, 'a route with no Sunday times stays no service');
assert(effectiveRouteSheetMode(strand, 'weekday', '2026-11-09') === null, 'Sunday times do not replace Monday');
assert(effectiveRouteSheetMode(strand, 'sunday', '2026-12-25') === null, 'a weekday marked no service does not borrow Sunday times');
assert(effectiveRouteSheetMode(strand, 'sunday') === 'sunday', 'opening the Sunday sheet uses the times');
assert(effectiveRouteSheetMode(strand, 'sunday', '2026-12-27') === 'sunday', 'the next calendar Sunday uses the Sunday sheet');
assert(scheduleCacheSlot('sunday', 'WC', 'b', strand, '2026-11-08') === 'sunday_to_b', 'parsed Sunday slot is sunday_to_b');

setRouteSheetDatabaseReader(() => null);
assert(routeSheetKeyForDay(strand, 'sunday', 'a') === null, 'Sunday without a download does not invent times');

const grid = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8'));
assert(grid.includes('data-day="sunday"'), 'the timetable day list can offer Sunday');
assert(grid.includes('data-day="scaled"') && grid.includes('scaledWindowOpen'), 'the timetable day list offers Scaled only while the festive window is open');
assert(grid.includes('data-day="temporary"') && grid.includes('tempWindowOpen'), 'the timetable day list offers Temporary only while the temporary window is open');
const plannerUi = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8'));
assert(plannerUi.includes('data-day="scaled"') && plannerUi.includes('scaledWindowOpen'), 'the planner day list offers Scaled only while the festive window is open');
assert(plannerUi.includes('data-day="temporary"') && plannerUi.includes('tempWindowOpen'), 'the planner day list offers Temporary only while the temporary window is open');
const adminJs = await import('node:fs').then((fs) => fs.readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8'));
assert(adminJs.includes('id="route-temp-save"') && adminJs.includes('/temp.json'), 'Holiday Notices can save a temporary sheet window');
assert(adminJs.includes('A temporary sheet needs a start and an end.'), 'a temporary sheet needs both times');
assert(grid.includes('routeHasSundayService'), 'Sunday is offered only when that line has Sunday times');
assert(grid.includes("else if (raw.day === 'sunday') day = 'sunday'"), 'a Sunday timetable link opens Sunday');
assert(!grid.includes("raw.day === 'saturday' || raw.day === 'sunday') day = 'saturday'"), 'a Sunday timetable link is not folded onto Saturday');
const boardUi = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8'));
assert(!boardUi.includes("dayOverride === 'sunday' ? 'weekday'"), 'Check Sunday schedule reads the Sunday sheet');
const plannerCore = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/lib/planner-core.js', import.meta.url), 'utf8'));
assert(plannerCore.includes("dayType === 'sunday' || dayType === 'public_holiday' || dayType === 'scaled' || dayType === 'temporary') && dayType !== getCurrentDayType()"), 'picking Sunday in Trip Planner is an explicit Sunday search');
const og = await import('node:fs').then((fs) => fs.readFileSync(new URL('../workers/nexttrain-og/src/schedule.js', import.meta.url), 'utf8'));
assert(og.includes("replace(/_weekday$/, '_sun')"), 'a Sunday share preview reads the Sunday sheet');

const scaledStart = Date.parse('2026-12-24T04:00:00+02:00');
const scaledEnd = Date.parse('2027-01-10T22:00:00+02:00');
setCachedFestiveNotice({ regions: { WC: { banner: 'off', scaledStart, scaledEnd } } });
setRouteSheetDatabaseReader(() => ({
    ct_to_kraai_scaled: [{ STATION: 'CAPE TOWN', '2501': '06:00' }],
    kraai_to_ct_scaled: [{ STATION: 'KRAAIFONTEIN', '2500': '05:30' }],
}));
assert(routeSheetKeyForDay(ROUTES['ct-kraai'], 'sunday', 'b', '2026-12-27') === 'ct_to_kraai_scaled', 'an open scaled window replaces the Sunday key');
assert(scheduleCacheSlot('weekday', 'WC', 'a', ROUTES['ct-kraai'], '2026-12-27') === 'scaled_to_a', 'an open scaled window uses the scaled cache slot');
assert(routeSheetKeyForDay(ROUTES['ct-kraai'], 'weekday', 'b', '2026-12-20') === 'ct_to_kraai_weekday', 'before the scaled window the weekday key stays');
setCachedFestiveNotice({ regions: { WC: { banner: 'off', sheet: 'sat', scaledStart, scaledEnd } } });
setRouteSheetDatabaseReader(() => ({
    kraai_to_ct_sat: [{ STATION: 'KRAAIFONTEIN', '2500': '07:00' }],
    ct_to_kraai_sat: [{ STATION: 'CAPE TOWN', '2501': '07:30' }],
}));
assert(periodSheetReady(ROUTES['ct-kraai'], '2026-12-27') === 'sat', 'a region period can point at the Saturday sheet');
assert(routeSheetKeyForDay(ROUTES['ct-kraai'], 'sunday', 'b', '2026-12-27') === 'ct_to_kraai_sat', 'the Saturday period replaces the Sunday key');
setCachedRouteSheets({
    routes: {
        'ct-kraai': { period: { active: true, start: scaledStart, end: scaledEnd, sheet: 'weekday' } },
    },
});
setRouteSheetDatabaseReader(() => ({
    kraai_to_ct_weekday: [{ STATION: 'KRAAIFONTEIN', '2500': '06:10' }],
    ct_to_kraai_weekday: [{ STATION: 'CAPE TOWN', '2501': '06:40' }],
    kraai_to_ct_sat: [{ STATION: 'KRAAIFONTEIN', '2500': '07:00' }],
}));
assert(chosenPeriodSheet(ROUTES['ct-kraai'], '2026-12-27') === 'weekday', 'a route period wins over the region period');
assert(routeSheetKeyForDay(ROUTES['ct-kraai'], 'sunday', 'b', '2026-12-27') === 'ct_to_kraai_weekday', 'the route period key is used');
setCachedFestiveNotice({ regions: { WC: { banner: 'off', sheet: 'scaled', scaledStart, scaledEnd } } });
setCachedRouteSheets(null);
setRouteSheetDatabaseReader(() => ({
    ct_to_kraai_weekday: [{ STATION: 'CAPE TOWN', '2501': '05:00' }],
}));
assert(periodSheetReady(ROUTES['ct-kraai'], '2026-12-27') === '', 'an empty scaled tab does not swap the board');
assert(periodSheetMiss(ROUTES['ct-kraai'], '2026-12-27') === 'kraai_to_ct_scaled', 'the empty period key is named');
assert(routeSheetKeyForDay(ROUTES['ct-kraai'], 'weekday', 'b', '2026-12-27') === 'ct_to_kraai_weekday', 'an empty period sheet keeps the weekday key');
setCachedFestiveNotice({ regions: { GP: { banner: 'off', sheet: 'pub', scaledStart, scaledEnd } } });
assert(chosenPeriodSheet(ROUTES['pta-pien'], '2026-12-27') === '', 'Gauteng cannot be pointed at a public-holiday sheet');
setCachedFestiveNotice(null);

const tempStart = Date.parse('2026-12-28T04:00:00+02:00');
const tempEnd = Date.parse('2026-12-30T22:00:00+02:00');
setCachedRouteSheets({
    routes: {
        'pta-pien': { temp: { active: true, start: tempStart, end: tempEnd } },
    },
});
setRouteSheetDatabaseReader(() => ({
    pta_to_pien_temp: [{ STATION: 'PRETORIA', '0601': '07:15' }],
    pien_to_pta_temp: [{ STATION: 'PIENAARSPOORT', '0600': '06:40' }],
    pta_to_pien_weekday: [{ STATION: 'PRETORIA', '0601': '05:00' }],
}));
assert(tempWindowOpen(pien, '2026-12-29') === true, 'the temporary window is open on a day inside it');
assert(tempWindowOpen(pien, '2026-12-27') === false, 'the day before the temporary window stays closed');
assert(tempSheetReady(pien, '2026-12-29') === true, 'a timed temporary tab is ready inside the window');
assert(routeSheetKeyForDay(pien, 'weekday', 'b', '2026-12-29') === 'pta_to_pien_temp', 'an open temporary window replaces the weekday key');
assert(scheduleCacheSlot('weekday', 'GP', 'b', pien, '2026-12-29') === 'temp_to_b', 'an open temporary window uses the temporary cache slot');
assert(routeSheetKeyForDay(pien, 'weekday', 'b', '2026-12-27') === 'pta_to_pien_weekday', 'outside the temporary window the weekday key stays');
assert(tempWindowOpen(mab, '2026-12-29') === false, 'another route is not pulled into the temporary window');
setRouteSheetDatabaseReader(() => ({
    pta_to_pien_weekday: [{ STATION: 'PRETORIA', '0601': '05:00' }],
}));
assert(tempSheetReady(pien, '2026-12-29') === false, 'an empty temporary tab does not swap the board');
assert(routeSheetKeyForDay(pien, 'weekday', 'b', '2026-12-29') === 'pta_to_pien_weekday', 'an empty temporary tab keeps the weekday key');
setCachedFestiveNotice({ regions: { GP: { banner: 'off', scaledStart: tempStart, scaledEnd: tempEnd } } });
setRouteSheetDatabaseReader(() => ({
    pta_to_pien_temp: [{ STATION: 'PRETORIA', '0601': '07:15' }],
    pien_to_pta_temp: [{ STATION: 'PIENAARSPOORT', '0600': '06:40' }],
    pta_to_pien_scaled: [{ STATION: 'PRETORIA', '0601': '06:30' }],
    pien_to_pta_scaled: [{ STATION: 'PIENAARSPOORT', '0600': '06:00' }],
}));
assert(scaledWindowOpen(pien, '2026-12-29') === true, 'the festive window is open for that route');
assert(routeSheetKeyForDay(pien, 'weekday', 'b', '2026-12-29') === 'pta_to_pien_temp', 'a temporary sheet wins over the festive scaled sheet');
setCachedFestiveNotice(null);

setCachedRouteSheets(null);
setRouteSheetDatabaseReader(() => null);

if (failed) {
    console.error(`${failed} route-sheet check(s) failed`);
    process.exit(1);
}
console.log('route sheets ok');
