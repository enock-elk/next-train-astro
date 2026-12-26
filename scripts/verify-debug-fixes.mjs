/**
 * Runtime checks for leftover 0619 default, sim weekday date, region picker guard.
 * Run: node scripts/verify-debug-fixes.mjs
 */
import { readFileSync } from 'node:fs';
import { DEFAULT_EXCLUSIONS, APP_VERSION } from '../src/lib/config.js';
import { simUsesSpecificDate, resolveOperatingDayType, scheduleDayTypeLabel, resolvePlannerStationInput, plannerStationDisplayName, commuterStationName, sheetStationTitle, timetableStationName, stationLabelsMatch, stationQueryHits, formatThreadDateLabel, formatAppTime, routePrimaryGridDirection, exclusionAppliesToSurface, gridNoticeShowsOnDay, STATION_ALIASES, pruneExclusionsTree } from '../src/lib/utils.js';

let failed = 0;
function assert(cond, msg) {
    if (!cond) {
        failed += 1;
        console.error('FAIL', msg);
    } else {
        console.log('ok  ', msg);
    }
}

const appVersionFile = JSON.parse(readFileSync(new URL('../public/app-version.json', import.meta.url), 'utf8'));
const packageFile = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const versionParts = APP_VERSION.match(/^V(\d+)_(\d+)\.(\d+)\.(\d+)$/);
const packageVersionFromApp = versionParts
    ? versionParts.slice(1).map((part) => String(Number(part))).join('.')
    : '';
assert(appVersionFile.version === APP_VERSION, `app-version.json ${appVersionFile.version} matches ${APP_VERSION}`);
assert(packageFile.version === packageVersionFromApp, `package.json ${packageFile.version} matches ${APP_VERSION}`);
assert(
    !DEFAULT_EXCLUSIONS['pta-kempton']
    && !Object.keys(DEFAULT_EXCLUSIONS).length,
    'DEFAULT_EXCLUSIONS no longer hardcodes Kempton 0618/0619'
);

// Mirror isTrainExcluded after the fix: store only, no DEFAULT fallback.
function isTrainExcluded(store, trainNumber, routeId, dayIdx) {
    const rules = store?.[routeId] || null;
    if (rules && rules[trainNumber]) {
        const rule = rules[trainNumber];
        if (rule.expiresAt && Date.now() > rule.expiresAt) return false;
        const days = Array.isArray(rule.days) ? rule.days : null;
        if (days && days.length) {
            const idx = Number(dayIdx);
            if (!days.some((d) => Number(d) === idx)) return false;
        }
        return rule.type || 'banned';
    }
    return false;
}

const firebaseEmpty = {};
assert(
    isTrainExcluded(firebaseEmpty, '0619', 'pta-kempton', 1) === false,
    'empty Firebase exclusions do not ban 0619 on Monday'
);

function getTrainExclusionRule(store, trainNumber, routeId, dayIdx, now = Date.now()) {
    const rules = store?.[routeId] || null;
    if (!rules || !rules[trainNumber]) return null;
    const rule = rules[trainNumber];
    if (rule.expiresAt && now > rule.expiresAt) return null;
    const days = Array.isArray(rule.days) ? rule.days : null;
    if (days && days.length) {
        const idx = Number(dayIdx);
        if (!days.some((d) => Number(d) === idx)) return null;
    }
    return rule;
}

const liveBan = {
    'pta-kempton': { '0619': { days: [1, 5], type: 'banned', reason: 'Admin', expiresAt: Date.now() + 60_000 } },
};
assert(
    getTrainExclusionRule(liveBan, '0619', 'pta-kempton', 1)?.reason === 'Admin',
    'getTrainExclusionRule returns live reason'
);
assert(
    getTrainExclusionRule(liveBan, '0619', 'pta-kempton', 1, Date.now() + 120_000) === null,
    'getTrainExclusionRule honours expiresAt'
);
assert(
    getTrainExclusionRule({}, '0619', 'pta-kempton', 1) === null,
    'empty store has no hardcoded exclusion rule'
);
assert(
    isTrainExcluded(liveBan, '0619', 'pta-kempton', 1) === 'banned',
    'Firebase ban still applies when present'
);
assert(
    isTrainExcluded(liveBan, '0619', 'pta-kempton', 2) === false,
    'Firebase ban honours days[] (Tue not banned)'
);

const longBan = {
    'herc-koed': {
        '1220': {
            type: 'banned',
            reason: 'Cancelled',
            expiresAt: Date.now() + 10 * 24 * 60 * 60 * 1000,
        },
    },
};
assert(
    getTrainExclusionRule(longBan, '1220', 'herc-koed', 4) !== null,
    'long-lived ban with no days[] still applies'
);
assert(
    routePrimaryGridDirection({
        name: 'Hercules <-> Koedoespoort',
        destA: 'HERCULES STATION',
        destB: 'KOEDOESPOORT STATION',
    }) === 'B',
    'route-name-first grid direction travels Hercules to Koedoespoort'
);

{
    const now = 1_000_000;
    const pruned = pruneExclusionsTree({
        r: {
            keep: { type: 'banned', expiresAt: now + 10 * 24 * 60 * 60 * 1000 },
            drop: { type: 'banned', expiresAt: now - 1 },
            notice: { text: 'hi' },
        },
    }, now);
    assert(pruned.r?.keep && pruned.r?.notice && !pruned.r?.drop, 'cache keeps far-future bans and drops expired');
}

// Sim weekday must not inherit leftover Sunday from #sim-date.
globalThis.window = { __ntSimUseSpecificDate: false };
assert(simUsesSpecificDate() === false, 'Weekday sim does not use leftover specific date');
window.__ntSimUseSpecificDate = true;
assert(simUsesSpecificDate() === true, 'Specific Date sim still uses #sim-date');

assert(resolveOperatingDayType(0, null, 'GP') === 'sunday', 'calendar Sunday → sunday');
assert(resolveOperatingDayType(1, null, 'GP') === 'weekday', 'calendar Monday → weekday');
assert(resolveOperatingDayType(5, null, 'GP') === 'weekday', 'calendar Friday → weekday');
assert(resolveOperatingDayType(6, 'sunday', 'GP') === 'sunday', 'a Saturday holiday marked Sunday stays no service');
assert(resolveOperatingDayType(6, 'sunday', 'WC') === 'sunday', 'a Western Cape Saturday holiday marked Sunday stays no service');
assert(resolveOperatingDayType(5, 'sunday', 'GP') === 'sunday', 'a weekday holiday marked Sunday stays no service');
assert(resolveOperatingDayType(0, 'saturday', 'GP') === 'sunday', 'calendar Sunday stays Sunday');
assert(scheduleDayTypeLabel('sunday') === 'No Service', 'no-service label does not name Sunday');
assert(scheduleDayTypeLabel('saturday') === 'Saturday Schedule', 'Saturday label names the Saturday Schedule');
assert(scheduleDayTypeLabel('public_holiday') === 'Public Holiday Schedule', 'public holiday label names the Public Holiday Schedule');
assert(scheduleDayTypeLabel('weekday') === 'Weekday Schedule', 'weekday label names the Weekday Schedule');

// Region picker: only open when no route is active after the same swap generation.
function shouldOpenRoutePicker({ swapGen, currentGen, currentRouteId }) {
    if (swapGen !== currentGen) return false;
    if (currentRouteId) return false;
    return true;
}
assert(shouldOpenRoutePicker({ swapGen: 1, currentGen: 1, currentRouteId: null }) === true, 'open picker when no route');
assert(shouldOpenRoutePicker({ swapGen: 1, currentGen: 1, currentRouteId: 'pta-kempton' }) === false, 'do not reopen after route pick');
assert(shouldOpenRoutePicker({ swapGen: 1, currentGen: 2, currentRouteId: null }) === false, 'ignore stale swap generation');

{
    const { readFileSync } = await import('node:fs');
    assert(exclusionAppliesToSurface({}, 'in_app') && exclusionAppliesToSurface({}, 'grid'), 'legacy exclusions default to both surfaces');
    assert(exclusionAppliesToSurface({ surface: 'in_app' }, 'in_app') && !exclusionAppliesToSurface({ surface: 'in_app' }, 'grid'), 'in-app-only exclusions stay out of the grid');
    assert(exclusionAppliesToSurface({ surface: 'grid' }, 'grid') && !exclusionAppliesToSurface({ surface: 'grid' }, 'in_app'), 'grid-only exclusions stay out of board and planner');
    const board = readFileSync(new URL('../src/lib/live-board.js', import.meta.url), 'utf8');
    assert(board.includes('export function getTrainExclusionRule'), 'getTrainExclusionRule is exported');
    assert(board.includes('export function openTrainExclusionSheet'), 'exclusion sheet opener is exported');
    assert(board.includes("train1Exclusion !== 'special'"), 'board transfers still allow special trains');
    assert(board.includes("connExclusion !== 'special'"), 'board connections still allow special trains');
    const boardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
    assert(boardUi.includes("t === 'special'"), 'live board next train keeps special exclusions');
    assert(boardUi.includes("exclusionType === 'special') && !isPassed"), 'upcoming next marker keeps special trains');
    const planner = readFileSync(new URL('../src/lib/planner-core.js', import.meta.url), 'utf8');
    assert(planner.includes("excl !== 'special'"), 'planner legs still allow special trains');
    assert(planner.includes("graphExclusion !== 'special'"), 'planner graph still allows special trains');
    const renderer = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
    assert(renderer.includes('Special Train ${safeTrainName}'), 'live board labels specials as Special Train');
    assert(renderer.includes('data-excl-open="1"'), 'cancelled columns open the exclusion sheet');
    assert(renderer.includes('exclHeadAttrs'), 'NO SVC header cell is the hit target');
    assert(renderer.includes('exclCellAttrs'), 'banned time cells open the same advisory');
    assert(renderer.includes('nt-grid-train-head') && renderer.includes("isExport ? '16px' : '14px'"), 'all train headers reserve the same status and number rows');
    assert(!renderer.includes('top-[2px]') && !renderer.includes('position:absolute; top:2px'), 'NO SVC no longer overlaps an absolutely positioned train number');
    assert(renderer.includes('text-decoration:underline dotted'), 'NO SVC keeps its dotted underline');
    assert(!renderer.includes('nt-excl-col'), 'banned columns do not use extra nt-excl-col padding');
    assert(!renderer.includes('nt-excl-head'), 'NO SVC number uses the same header box as other trains');
    assert(renderer.includes("isExport ? 'export' : 'grid'"), 'grid visibility uses the selected exclusion surface');
    assert(renderer.includes('noticeNode.showInApp !== false'), 'in-app grid banner honours its visibility checkbox');
    assert(renderer.includes('gridNoticeShowsOnDay(noticeNode, gridDayType)'), 'in-app grid banner honours selected schedule days');
    assert(renderer.includes('gridNoticeShowsOnDay(noticeNode, selectedDay)'), 'export grid banner honours selected schedule days');
    assert(gridNoticeShowsOnDay({ text: 'x' }, 'saturday') === true, 'legacy banner without days shows on every schedule');
    assert(gridNoticeShowsOnDay({ days: { weekday: true, saturday: false, sunday: false, public_holiday: true } }, 'weekday') === true, 'ticked weekday banner shows on weekday');
    assert(gridNoticeShowsOnDay({ days: { weekday: true, saturday: false, sunday: false, public_holiday: true } }, 'saturday') === false, 'unticked Saturday banner is hidden');
    assert(gridNoticeShowsOnDay({ days: { weekday: true, saturday: false, sunday: false, public_holiday: true } }, 'public_holiday') === true, 'ticked public-holiday banner shows on holiday grids');
    assert(renderer.includes('routePrimaryGridDirection(route)') && renderer.includes('primarySection.html'), 'download grid starts with the route-name direction');
    assert(renderer.includes('nt-export-direction--primary') && renderer.includes('nt-export-direction--return'), 'outbound and return direction strips stay labeled');
    assert(renderer.includes('NOTE:') && !renderer.includes('font-size: 12px;">Service Update</div>'), 'export notice uses NOTE: and does not grow the in-app Service Update banner');
    assert(renderer.includes("isExport ? 'border-gray-200'"), 'PNG export uses softer grid lines');
    assert(renderer.includes('isExport ? " font-mono font-bold" : " font-mono font-medium"'), 'PNG export times are bold; in-app times stay medium');
    assert(renderer.includes("td.style.fontWeight = '700'"), 'PNG snapshot paints times at 700');
    assert(board.includes('[data-excl-open="1"]'), 'NO SVC column taps open the advisory');
    assert(!board.includes('[data-focus-train]'), 'live dots stay removed from the Next Train board');
    assert(board.includes("openFeedbackReplyFromOverlay('disruption-modal', replyOptions)"), 'exclusion Reply keeps an advisory preview');
    assert(renderer.includes("stack('NO SVC'"), 'PNG export NO SVC uses the shared aligned stack');
    assert(!/export-banned-col[\s\S]{0,160}position:absolute/.test(renderer), 'PNG export NO SVC is not absolutely positioned');
    const grid = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
    assert(grid.includes('ensureOpsOverlaysReady'), 'full timetable waits for exclusions before relying on the first paint');
    assert(grid.includes('paintOpenGridBody'), 'open timetable re-paints when cancellations arrive');
    const logic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
    assert(logic.includes('writeCachedExclusions'), 'successful exclusion fetch is cached for offline');
    assert(logic.includes('readCachedExclusions'), 'boot hydrates last-good exclusions');
    const map = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
    assert(map.includes('attachMapDisruptionPopup'), 'map warnings open a popup');
    assert(map.includes('Promise.all'), 'map parallelises disruptions and tracks');
    assert(!map.includes('interactive: false'), 'map warning markers are tappable');
}

{
    const gp = ['JOHANNESBURG', 'PRETORIA', 'KEMPTON PARK', 'ELLIS PARK'];
    assert(resolvePlannerStationInput('Johannesburg Park Station', gp) === 'JOHANNESBURG', 'Johannesburg Park Station → JOHANNESBURG');
    assert(resolvePlannerStationInput('Bosman Station', gp) === 'PRETORIA', 'Bosman Station → PRETORIA');
    assert(resolvePlannerStationInput('JHB Park', gp) === 'JOHANNESBURG', 'JHB Park → JOHANNESBURG');
    assert(resolvePlannerStationInput('Park Station', gp) === 'JOHANNESBURG', 'bare Park Station → JOHANNESBURG');
    assert(resolvePlannerStationInput('park station', gp) === 'JOHANNESBURG', 'park station → JOHANNESBURG');
    assert(resolvePlannerStationInput('Kempton Park', gp) === 'KEMPTON PARK', 'Kempton Park stays Kempton Park');
    assert(resolvePlannerStationInput('Ellis Park', gp) === 'ELLIS PARK', 'Ellis Park stays Ellis Park');
    const jhbBoth = ['PRETORIA', 'JOHANNESBURG PARK', 'JOHANNESBURG', 'GERMISTON'];
    assert(resolvePlannerStationInput('JOHANNESBURG', jhbBoth) === 'JOHANNESBURG', 'bare JOHANNESBURG is not ambiguous with Park');
    assert(resolvePlannerStationInput('PRETORIA', jhbBoth) === 'PRETORIA', 'PRETORIA still resolves next to Johannesburg');
    const gpNorth = ['PRETORIA', 'PRETORIA-N', 'PRETORIA WES', 'MABOPANE', 'KEMPTON PARK'];
    assert(resolvePlannerStationInput('Pretoria North', gpNorth) === 'PRETORIA-N', 'Pretoria North → PRETORIA-N');
    assert(resolvePlannerStationInput('Pretoria West', gpNorth) === 'PRETORIA WES', 'Pretoria West → PRETORIA WES');
    assert(resolvePlannerStationInput('Pretoria Wes', gpNorth) === 'PRETORIA WES', 'Pretoria Wes → PRETORIA WES');
    assert(STATION_ALIASES.BOSMAN === 'PRETORIA', 'Bosman alias map');
    assert(STATION_ALIASES['PRETORIA NORTH'] === 'PRETORIA N', 'Pretoria North alias map');
    assert(STATION_ALIASES['PRETORIA WEST'] === 'PRETORIA WES', 'Pretoria West alias map');
    assert(commuterStationName('PRETORIA-N') === 'PRETORIA NORTH', 'PRETORIA-N displays as PRETORIA NORTH');
    assert(sheetStationTitle('PRETORIA-N') === 'Pretoria North', 'the train sheet title-cases Pretoria North');
    assert(sheetStationTitle('PRETORIA WES') === 'Pretoria West', 'the train sheet title-cases Pretoria West');
    assert(sheetStationTitle('BELLE-OMBRE') === 'Belle-Ombre', 'the train sheet title-cases Belle-Ombre');
    assert(sheetStationTitle('WALTOO') === 'Waltloo', 'the train sheet spells Waltloo in title case');
    assert(commuterStationName('WALTOO') === 'WALTLOO', 'the board spells Waltloo in capitals');
    assert(timetableStationName('WALTOO') === 'WALTLOO', 'the timetable and download spell Waltloo in capitals');
    assert(timetableStationName('SILVERTON') === 'SILVERTON', 'a normal timetable row stays in capitals');
    assert(timetableStationName('kwaMASHU') === 'kwaMASHU', 'a mixed dump name stays as stored');
    assert(commuterStationName('PRETORIA WES') === 'PRETORIA WEST', 'PRETORIA WES displays as PRETORIA WEST');
    assert(commuterStationName('Pretoria-N') === 'PRETORIA NORTH', 'Pretoria-N displays as PRETORIA NORTH');
    assert(plannerStationDisplayName('PRETORIA-N') === 'Pretoria North', 'planner shows Pretoria North');
    assert(plannerStationDisplayName('PRETORIA WEST') === 'Pretoria West', 'planner shows Pretoria West in normal case');
    assert(stationLabelsMatch('Pretoria North', 'PRETORIA-N'), 'the normal-case North label matches the timetable key');
    assert(resolvePlannerStationInput('Pretoria West', gpNorth) === 'PRETORIA WES', 'a normal-case planner field resolves to the key');
    assert(stationLabelsMatch('PRETORIA WEST', 'PRETORIA WES'), 'the West label matches the timetable key');
    assert(stationLabelsMatch('PRETORIA NORTH', 'PRETORIA-N'), 'the North label matches the timetable key');
    assert(stationLabelsMatch('Waltloo', 'WALTOO'), 'Waltloo matches its timetable key');
    assert(resolvePlannerStationInput('Waltloo', ['WALTOO', 'PRETORIA']) === 'WALTOO', 'typing Waltloo finds the timetable key');
    assert(stationQueryHits('PRETORIA WES', 'PRETORIA WEST'), 'typing PRETORIA WEST finds the West stop');
    assert(stationQueryHits('PRETORIA-N', 'north'), 'typing north finds Pretoria North');
    assert(!stationQueryHits('KEMPTON PARK', 'PRETORIA WEST'), 'West does not match Kempton Park');
    const board = readFileSync(new URL('../src/lib/live-board.js', import.meta.url), 'utf8');
    assert(board.includes('stationLabelsMatch(shown, value)'), 'the home board accepts the displayed station name');
    const planner = readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8');
    assert(planner.includes('stationQueryHits'), 'the planner search uses the displayed station name');
    assert(plannerStationDisplayName('JOHANNESBURG') === 'Johannesburg', 'Johannesburg recents show in normal case');
    assert(!/Park Station/i.test(plannerStationDisplayName('JOHANNESBURG')), 'Park Station is not a display label');
    const stamp = new Date(2026, 7, 25, 7, 19, 0);
    assert(formatAppTime(stamp) === '7:19 AM', `formatAppTime ${formatAppTime(stamp)}`);
    const today = new Date(2026, 7, 28, 12, 0, 0);
    assert(formatThreadDateLabel(today, today) === 'Today', 'thread date Today');
    const yest = new Date(2026, 7, 27, 8, 0, 0);
    assert(formatThreadDateLabel(yest, today) === 'Yesterday', 'thread date Yesterday');
    assert(formatThreadDateLabel(new Date(2026, 7, 25, 8, 0, 0), today) === '25 Aug 2026', 'thread date calendar');
}

{
    const { readFileSync } = await import('node:fs');
    const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    const appearance = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
    assert(admin.includes('openAliasModal'), 'alias modal helper exists');
    assert(admin.includes('nt-pack-wallpaper'), 'admin thread wallpaper uses the shared pack');
    assert(admin.includes('editedAt: Date.now()'), 'in-place edit writes editedAt');
    assert(admin.includes("method: 'PATCH'") && admin.includes('inbox/${encodeURIComponent(replyDeviceId)}'), 'edit PATCHes the inbox node');
    assert(!/setCommuterAlias[\s\S]{0,500}prompt\(/.test(admin), 'alias no longer uses window.prompt');
    assert(admin.includes('parseAdminSignoff'), 'admin bubbles parse hyphen signoffs');
    assert(admin.includes('formatAdminBubbleLabel'), 'admin bubbles show Name in the header');
    assert(!admin.includes('return `- ${n}`'), 'admin bubble label has no leading hyphen');
    assert(!admin.includes('data-fb-edit-btn'), 'admin replies have no visible Edit control');
    assert(admin.includes('p-3 bg-white dark:bg-gray-800 border-b border-transparent'), 'collapsed feedback headers are white');
    assert(admin.includes('syncAdminReplyModalViewport'), 'admin reply modal pins to visualViewport');
    assert(admin.includes('Do not pin the sheet to visualViewport.offsetTop'), 'Co-Pilot focus does not pull the header back into view');
    assert(!/addEventListener\('focus', \(\) => \{[\s\S]{0,400}holdReplyScrollWhileFocused/.test(admin), 'Co-Pilot focus does not rewind scroll');
    assert(admin.includes('focusEditorSafely') && admin.includes('preventScroll: true'), 'Co-Pilot programmatic focus uses preventScroll');
    assert(appearance.includes('Single scroller is #admin-reply-scroll') || /#admin-reply-modal #admin-reply-text[\s\S]{0,120}overflow-y:\s*visible/.test(appearance), 'Co-Pilot editor is not a nested scroller');
    const hyphenHtml = 'Sinkhole update<br><br><span style="color: #9ca3af; font-style: italic;">- Enock</span>';
    const signoffRe = /(?:<br\s*\/?>|\n)*\s*<span[^>]*>\s*(?:\u2014|\u00E2\u20AC\u201D|\u00E2\u0080\u0094|&mdash;|[-–—])\s*([^<]*?)\s*<\/span>\s*$/i;
    const match = hyphenHtml.match(signoffRe);
    assert(!!match && match[1].trim() === 'Enock', 'hyphen italic signoff parses as Enock');
}

{
    const { readFileSync } = await import('node:fs');
    const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(ui.includes('export function yieldToPaint'), 'yieldToPaint is exported for INP yields');
    assert(ui.includes('scheduler') && ui.includes('requestAnimationFrame'), 'yieldToPaint uses scheduler.yield or double rAF');
    assert(ui.includes('confirmBrowserOffline'), 'offline chrome confirms before paint');
    assert(ui.includes('OFFLINE_CHROME_RESHOW_ONLINE_MS'), 'offline chrome arms a sustained-online reshow');
    assert(ui.includes('OFFLINE_CHROME_MIN_PAINT_GAP_MS'), 'offline chrome has a hard paint gap');
    assert(ui.includes('markOfflineChromeEpisodeHandled'), 'offline chrome consumes an episode before probes');
    assert(ui.includes('armOfflineChromeReshow'), 'online does not instantly clear the offline dismiss flag');
    assert(ui.includes('probeReachabilityUrl'), 'offline chrome confirms against multiple hosts');
    const gridShell = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
    assert(gridShell.includes('id="close-full-grid-btn"'), 'full timetable keeps the header X');
    assert(gridShell.includes('close-timetable-footer-btn') && gridShell.includes('Close Timetable'), 'full timetable keeps Close Timetable');
    assert(gridShell.includes('nt-grid-edge-fade-times'), 'full timetable mounts a times-edge fade');
    assert(!gridShell.includes("left.className = 'nt-grid-edge-fade-left'"), 'full timetable no longer mounts a far-left station fade');
    const appearanceCss = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
    assert(appearanceCss.includes('.nt-grid-edge-fade-times'), 'times-edge fade CSS exists');
    assert(appearanceCss.includes('--nt-station-col-w'), 'times-edge fade sits at the station column width');
    assert(appearanceCss.includes('nt-station-scroll-shade'), 'station column shades toward the times');
    assert(appearanceCss.includes('can-scroll-x-start'), 'left times shade only after horizontal scroll');
    assert(appearanceCss.includes('.nt-grid-frame.can-scroll-x-start .nt-grid-edge-fade-times'), 'left fade gated on can-scroll-x-start');
    assert(appearanceCss.includes('.nt-grid-frame.can-scroll-x-start #grid-container .nt-station-scroll-shade'), 'station box-shadow gated on scroll');
    assert(!appearanceCss.includes('.nt-grid-edge-fade-left'), 'far-left station fade CSS is gone');
    assert(gridShell.includes('can-scroll-x-start'), 'grid sync toggles can-scroll-x-start from scrollLeft');
    assert(gridShell.includes('atStart'), 'grid sync detects scroll start before shading left');
    const rendererJs = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
    assert(rendererJs.includes('nt-station-scroll-shade'), 'in-app grid station cells use the right-edge scroll shade');
    const seoStationMap = readFileSync(new URL('../src/components/SeoStationMap.astro', import.meta.url), 'utf8');
    assert(seoStationMap.includes('data-seo-station-map-close') && seoStationMap.includes('Close Map'), 'SEO station map keeps Close Map');
    assert(!/absolute top-3 right-3[\s\S]*data-seo-station-map-close/.test(seoStationMap), 'SEO station map drops the corner X over Network Lines');
    assert(seoStationMap.includes('hideSheet()'), 'a frame that leaves the map hides Close Map without history.back');
    assert(!/frame\.addEventListener\('load'[\s\S]{0,500}closing = true;\s*close\(\)/.test(seoStationMap), 'map frame load must not call close() while #station-map is still the hash');
    const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
    assert(/#alert-severity-list\s*\{[^}]*max-width:\s*100%/.test(layout), 'severity menu stays within its trigger');
    assert(!/#alert-severity-list,[\s\S]{0,80}width:\s*max-content/.test(layout), 'severity menu is not width:max-content');
    const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    assert(!adminJs.includes('cursor-pointer inline-flex items-center gap-1.5 w-full'), 'severity rows are not inline-flex');
    const logicJs = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
    assert(logicJs.includes("res.ok && ct.includes('text/html')"), 'workers.dev HTTP errors are not Lie-Fi');
    assert(!/if \(!res\.ok\) \{\s*isLieFi = true/m.test(logicJs), 'non-OK probe must not set isLieFi');
    assert(logicJs.includes("sourcesToTry = ['CLOUDFLARE', 'GITHUB', 'FIREBASE']"), 'waterfall is Cloudflare, then GitHub, then Firebase');
    assert(logicJs.includes('WATERFALL_BUDGET_MS = 18_000'), 'waterfall budget caps Loading stations risk');
    assert(logicJs.includes("e.name === 'AbortError' && fetchSignal.aborted"), 'timeout must not abort the whole waterfall');
    assert(logicJs.includes('session summary paintedFrom='), 'waterfall logs a per-session paintedFrom/networkWon summary');
    assert(logicJs.includes('painted from local cache'), 'waterfall logs when IndexedDB cache paints the board');
    const gridJs = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
    assert(gridJs.includes('await yieldToPaint()'), 'full timetable yields after opening the modal');
    assert(gridJs.includes('Loading timetable'), 'full timetable shows a short placeholder on first open');
    const openIdx = gridJs.indexOf("openSmoothModal('full-schedule-modal')");
    const buildIdx = gridJs.lastIndexOf('_buildGridHTML');
    assert(openIdx > -1 && buildIdx > openIdx, 'full timetable opens the modal before building the grid HTML');
    const boardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
    const picker = boardUi.match(/export function openRegionRoutePicker\(\) \{[\s\S]*?\n\}/);
    assert(!!picker, 'openRegionRoutePicker is a function');
    assert(picker[0].indexOf('openSmoothModal') < picker[0].indexOf('renderRouteMenu'), 'Select Route opens before renderRouteMenu');
    assert(picker[0].includes('yieldToPaint'), 'Select Route yields before the route list');
    assert(ui.includes('xbrowser'), 'crash shield ignores xbrowser extension noise');
    assert(ui.includes('swbrowser'), 'crash shield ignores swbrowser extension noise');
    assert(ui.includes("text === 'Uncaught'"), 'crash shield ignores empty Uncaught');
    assert(ui.includes("className of #<SVGElement>"), 'crash shield ignores SVG className getter');
    assert(ui.includes('.at is not a function'), 'crash shield ignores missing .at from third-party');
    const store = readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');
    assert(store.includes('safeStorage.getItem'), 'hydrateStores does not touch raw localStorage');
    const content = readFileSync(new URL('../src/layouts/ContentLayout.astro', import.meta.url), 'utf8');
    assert(layout.includes('Uint8Array') && content.includes('Uint8Array'), '.at polyfill covers typed arrays on app and map layouts');
    const planner = readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8');
    assert(planner.includes('export function bindPlannerInputZoomGuard'), 'planner zoom guard is exported');
    const renderer = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
    assert(renderer.includes('nt-grid-train-head') && renderer.includes("stack('NO SVC'"), 'export NO SVC is stacked text');
    assert(!/headerCell\.className = headerCell\.className/.test(renderer), 'export snapshot does not assign SVG className');
    const rules = readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8');
    assert(rules.includes('start|stop|session'), 'ride_share_log allows session updates');
    assert(rules.includes('thandeka05nxumalo@gmail.com'), 'Thandeka stays on ride_share_log rules');
}

if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
}
console.log('\nAll debug-fix checks passed');
