/**
 * Home polish: no reserved ad gap, corridor warning is SVG, poster catalog listed.
 * Run: node scripts/verify-home-polish.mjs
 */
import { readFileSync } from 'node:fs';
import { warningTriangleSvg, expandJhbLabel, applyFittedLabel, lineSwatchClass } from '../src/lib/utils.js';
import { APP_VERSION, CHANGELOG_DATA, FARE_CONFIG, FORCE_UPDATE_REQUIRED, ROUTES, changelogDotVisible } from '../src/lib/config.js';
import {
    collectHubOnwardOptions,
    fitStationLabel,
    resolveTransferHubName,
    routeAllowsDualHubOptions,
    shortenStationLabel,
} from '../src/lib/transfer-card.js';
import { formatAccountDisplayName, clampDisplayName, refuseDisplayName, displayNameMeetsMinimum, DISPLAY_NAME_REFUSE_MSG, DISPLAY_NAME_MIN_MSG } from '../src/lib/display-name.js';
import { pickCanonicalChatDeviceId } from '../src/lib/account.js';
import { normalizeAdminChangelogKey } from '../src/lib/admin-changelog.js';
import { hoistAlertImagesFromHtml } from '../src/lib/alerts-feed.js';
import { pinchGestureMove, pinchGestureStart, zoomAboutPoint } from '../src/lib/pinch-math.js';

const failures = [];

{
    assert(expandJhbLabel('JHB <-> Randfontein') === 'Johannesburg <-> Randfontein', 'JHB route end expands');
    assert(expandJhbLabel('Pretoria–JHB Line') === 'Pretoria–Johannesburg Line', 'JHB inside a line name expands');
    assert(expandJhbLabel('JHB_WEST') === 'JHB_WEST', 'corridor ids are not display labels');
    const wide = {
        clientWidth: 400,
        scrollWidth: 0,
        style: {},
        _html: '',
        set innerHTML(value) {
            this._html = value;
            this.scrollWidth = value.length > 40 ? 500 : 200;
        },
        get innerHTML() { return this._html; },
    };
    applyFittedLabel(wide, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(wide.innerHTML.includes('Johannesburg'), 'wide line keeps Johannesburg');
    assert(wide.style.whiteSpace === 'nowrap', 'fitted label cannot wrap');
    const narrow = {
        clientWidth: 120,
        scrollWidth: 0,
        style: {},
        _html: '',
        set innerHTML(value) {
            this._html = value;
            this.scrollWidth = value.includes('Johannesburg') ? 240 : 80;
        },
        get innerHTML() { return this._html; },
    };
    applyFittedLabel(narrow, 'JHB <-> Randfontein', 'Johannesburg <-> Randfontein', true);
    assert(narrow.innerHTML === 'JHB <-> Randfontein', 'narrow line keeps JHB');
    const hidden = {
        clientWidth: 0,
        scrollWidth: 0,
        style: {},
        textContent: '',
    };
    applyFittedLabel(hidden, 'JHB West Line', 'Johannesburg West Line', false);
    assert(hidden.textContent === 'JHB West Line', 'unmeasured line keeps JHB');
    const clipped = {
        clientWidth: 80,
        scrollWidth: 200,
        style: { whiteSpace: '', overflow: '' },
        textContent: '',
    };
    applyFittedLabel(clipped, 'JHB West Line schedules', 'Johannesburg West Line schedules', false);
    assert(clipped.textContent === 'JHB West Line schedules', 'a short heading that cannot fit one line stays JHB');
    assert(clipped.style.whiteSpace === '', 'a short heading that cannot fit one line is allowed to wrap');
    let writes = 0;
    const repeat = {
        clientWidth: 400,
        scrollWidth: 0,
        style: {},
        _html: '',
        widthOf: (value) => (value.includes('Johannesburg') ? 300 : 100),
        set innerHTML(value) {
            writes += 1;
            this._html = value;
            this.scrollWidth = this.widthOf(value);
        },
        get innerHTML() { return this._html; },
    };
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    const fitted = writes;
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(writes === fitted, 'an unchanged route label is not refitted on the next board paint');
    repeat.innerHTML = 'Pretoria';
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(repeat.innerHTML === 'Johannesburg <-> Randfontein', 'a label rewritten elsewhere is fitted again');
    repeat.clientWidth = 200;
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(repeat.innerHTML === 'JHB' && repeat.style.whiteSpace === 'nowrap', 'a narrower box refits to the short label');
    repeat.widthOf = (value) => (value.includes('Johannesburg') ? 180 : 60);
    repeat.scrollWidth = repeat.widthOf(repeat.innerHTML);
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(repeat.innerHTML === 'Johannesburg <-> Randfontein', 'a short fallback tries the long label again after a narrower font');
    repeat.widthOf = (value) => (value.includes('Johannesburg') ? 390 : 260);
    repeat.scrollWidth = repeat.widthOf(repeat.innerHTML);
    applyFittedLabel(repeat, 'JHB', 'Johannesburg <-> Randfontein', true);
    assert(repeat.innerHTML === 'JHB' && repeat.style.whiteSpace === '', 'a label that grew (font swap) is measured again');
    let unmeasuredWrites = 0;
    const unmeasured = {
        clientWidth: 0,
        scrollWidth: 0,
        style: {},
        _text: '',
        set textContent(value) {
            unmeasuredWrites += 1;
            this._text = value;
            this.clientWidth = 200;
            this.scrollWidth = value.includes('Johannesburg') ? 180 : 60;
        },
        get textContent() { return this._text; },
    };
    applyFittedLabel(unmeasured, 'JHB West Line', 'Johannesburg West Line', false);
    assert(unmeasured.textContent === 'JHB West Line', 'an unmeasured label paints short first');
    applyFittedLabel(unmeasured, 'JHB West Line', 'Johannesburg West Line', false);
    assert(unmeasured.textContent === 'Johannesburg West Line' && unmeasuredWrites === 2, 'once measurable, the long label is tried again');
}
function assert(cond, msg) {
    if (!cond) failures.push(msg);
}

const appVersionFile = JSON.parse(readFileSync(new URL('../public/app-version.json', import.meta.url), 'utf8'));
const packageFile = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const versionParts = APP_VERSION.match(/^V(\d+)_(\d+)\.(\d+)\.(\d+)$/);
const packageVersionFromApp = versionParts
    ? versionParts.slice(1).map((part) => String(Number(part))).join('.')
    : '';
assert(appVersionFile.version === APP_VERSION, `app-version.json ${appVersionFile.version} matches ${APP_VERSION}`);
assert(packageFile.version === packageVersionFromApp, `package.json ${packageFile.version} matches ${APP_VERSION}`);
assert(FORCE_UPDATE_REQUIRED === true, 'this ship forces existing shells onto V9_09.17.15');
assert(CHANGELOG_DATA[0].forceShow === false, 'What’s New does not auto-open');
assert(!CHANGELOG_DATA.some((e) => e.forceShow), 'no What’s New card opts into auto-open');
const wn = (id) => CHANGELOG_DATA.find((e) => e.id === id);
assert(wn('V9_09.24.5')?.features?.[0]?.includes('Ticket Prices'), 'V9_09.24.5 What’s New mentions Ticket Prices');
assert(wn('V9_09.24.4')?.features?.[0]?.includes('holiday timetable'), 'V9_09.24.4 What’s New names the holiday timetable');
assert(wn('V9_09.21.1')?.id === 'V9_09.21.1' && wn('V9_09.21.1').features.length === 1, 'What’s New still has V9_09.21.1');
assert(wn('V9_09.21.1').features[0].includes('Opening the app goes from the splash screen'), 'V9_09.21.1 What’s New mentions splash to board');
assert(wn('V9_09.21.1').features[0].includes('Starting Next Train stays on screen'), 'V9_09.21.1 What’s New mentions Starting Next Train');
assert(wn('V9_09.20.2')?.id === 'V9_09.20.2' && wn('V9_09.20.2').features.length === 1, 'keep V9_09.20.2 as the previous What’s New card');
assert(wn('V9_09.20.2').features[0].includes('Trip fare lists Single'), 'V9_09.20.2 What’s New mentions Single Return Weekly Monthly');
assert(wn('V9_09.20.2').features[0].includes('Yes sits on the right'), 'V9_09.20.2 What’s New mentions Yes on the right');
assert(!CHANGELOG_DATA.some((e) => e.id === 'V9_09.18.11'), 'points and badges card is gone from What’s New');
assert(wn('V9_09.18.4')?.id === 'V9_09.18.4' && wn('V9_09.18.4').features.length === 1, 'keep V9_09.18.4 as the previous What’s New card');
assert(wn('V9_09.18.4').features[0].includes('scroll away with the page'), 'V9_09.18.4 What’s New mentions ads scrolling with the page');
assert(wn('V9_09.17.14')?.id === 'V9_09.17.14' && wn('V9_09.17.14').features.length === 1, 'keep V9_09.17.14 as the previous What’s New card');
assert(wn('V9_09.17.14').features[0].includes('shorter trips may cost less'), 'V9_09.17.14 What’s New mentions the ticket note');
assert(wn('V9_09.17.14').features[0].includes('Confirm at the station'), 'V9_09.17.14 What’s New tells commuters to confirm at the station');
assert(wn('V9_09.17.10')?.id === 'V9_09.17.10' && wn('V9_09.17.10').features.length === 1, 'keep V9_09.17.10 as the previous What’s New card');
assert(wn('V9_09.17.10').features[0].includes('Classic and Earthy'), 'V9_09.17.10 What’s New mentions Classic and Earthy');
assert(wn('V9_09.16.3')?.id === 'V9_09.16.3' && wn('V9_09.16.3').features.length === 2, 'keep V9_09.16.3 as the previous What’s New card');
assert(wn('V9_09.16.3').features[0].includes('Classic light'), 'V9_09.16.3 What’s New mentions Classic light');
assert(wn('V9_09.16.3').features[1].includes('Feedback Hub sits flush'), 'V9_09.16.3 What’s New mentions Feedback Hub flush');
assert(wn('V9_09.16.3').features[1].includes('above the keyboard'), 'V9_09.16.3 What’s New mentions Hub typing above the keyboard');
assert(wn('V9_09.16.2')?.id === 'V9_09.16.2' && wn('V9_09.16.2').features.length === 1, 'keep V9_09.16.2 as the previous What’s New card');
assert(wn('V9_09.16.2').features[0].includes('Kapteinsklip'), 'V9_09.16.2 What’s New mentions Kapteinsklip');
assert(wn('V9_09.16.1')?.id === 'V9_09.16.1' && wn('V9_09.16.1').features.length === 1, 'keep V9_09.16.1 as the previous What’s New card');
assert(wn('V9_09.16.1').features[0].includes('iPhone'), 'V9_09.16.1 What’s New mentions iPhone typing');
assert(wn('V9_08.29.2')?.id === 'V9_08.29.2' && wn('V9_08.29.2').features.length === 3, 'keep V9_08.29.2 as the previous What’s New card');
assert(wn('V9_08.28.20'), 'keep V9_08.28.20 as the previous What’s New card');
assert(wn('V9_08.28.19'), 'keep V9_08.28.19 as the previous What’s New card');
assert(wn('V9_08.28.14'), 'keep V9_08.28.14 as the previous What’s New card');
assert(wn('V9_08.28.13'), 'keep V9_08.28.13 as the previous What’s New card');
assert(wn('V9_08.28.11'), 'keep V9_08.28.11 as the previous What’s New card');
assert(wn('V9_08.28.10'), 'keep V9_08.28.10 as the previous What’s New card');
assert(wn('V9_08.28.9'), 'keep V9_08.28.9 as the previous What’s New card');
assert(wn('V9_08.28.8'), 'keep V9_08.28.8 as the previous What’s New card');
assert(wn('V9_08.28.7'), 'keep V9_08.28.7 as the previous What’s New card');
assert(wn('V9_08.28.2'), 'V9_08.28.6–28.3 folded into V9_08.28.2');
assert(wn('V9_08.28.1'), 'keep V9_08.28.1 as the previous production What’s New card');
assert(!CHANGELOG_DATA.some((e) => ['V9_08.28.6', 'V9_08.28.5', 'V9_08.28.4', 'V9_08.28.3'].includes(e.id)), 'folded 28.6–28.3 out of What’s New');
assert(wn('V9_08.29.2').features.some((f) => f.includes('smaller list')), 'V9_08.29.2 What’s New mentions Network Lines size');
assert(wn('V9_08.29.2').features.some((f) => f.includes('follows the rail in all four regions')), 'V9_08.29.2 What’s New mentions every region following rail');
assert(wn('V9_08.29.2').features.some((f) => f.includes('Cato Ridge')), 'V9_08.29.2 What’s New mentions Cato Ridge reaching its terminus');
assert(wn('V9_08.28.20').features.some((f) => f.includes('sits in the middle of its row')), 'V9_08.28.20 What’s New mentions planner title center');
assert(wn('V9_08.28.20').features.some((f) => f.includes('grow upward')), 'V9_08.28.20 What’s New mentions Feedback Hub growing up');
assert(wn('V9_08.28.19').features.some((f) => f.includes('Station choices open at the top')), 'V9_08.28.19 What’s New mentions planner list at the top');
assert(wn('V9_08.28.19').features.some((f) => f.includes('oval bar stays at the bottom')), 'V9_08.28.19 What’s New mentions pinned tabs');
assert(wn('V9_08.28.14').features.some((f) => f.includes('From sits in the same place')), 'V9_08.28.14 What’s New mentions From alignment');
assert(wn('V9_08.28.13').features.some((f) => f.includes('Check for Updates')), 'V9_08.28.13 What’s New still mentions Check for Updates');
assert(wn('V9_08.28.11').features.some((f) => f.includes('Station dots sit on the lines')), 'V9_08.28.11 What’s New mentions station dots');
assert(wn('V9_08.28.10').features.some((f) => f.includes('Park Station')), 'V9_08.28.10 What’s New mentions Park Station');
assert(wn('V9_08.28.9').features.some((f) => f.includes('oval bar stays at the bottom')), 'V9_08.28.9 What’s New mentions pinned tabs');
assert(wn('V9_08.28.8').features.some((f) => f.includes('Max. Single Fare')), 'V9_08.28.8 What’s New mentions train-sheet fares');
assert(wn('V9_08.28.8').features.some((f) => f.includes('Durban to Crossmoor')), 'V9_08.28.8 What’s New mentions Crossmoor train order');
assert(wn('V9_08.28.7').features.some((f) => f.includes('every corridor that stops there')), 'V9_08.28.7 What’s New mentions station corridors');
assert(wn('V9_08.28.7').features.some((f) => f.includes('Show all lines')), 'V9_08.28.7 What’s New mentions restoring the network');
assert(wn('V9_08.28.2').features.some((f) => f.includes('Network Lines')), 'folded 28.2 card still mentions Network Lines');
assert(wn('V9_08.28.2').features.some((f) => f.includes('oval bar')), 'folded 28.2 card still mentions floating tabs');
assert(!/admin|account|password|sign-in|face id|dev hub|deploy|worker|firebase|nuke|analytics|seo|google/i.test(CHANGELOG_DATA[0].features.join(' ')), 'What’s New latest card is commuter-only');
assert(!CHANGELOG_DATA.some((e) => e.id === 'V8_08.16.1' || e.id === 'V8_08.15.1'), 'folded 16.1–15.1 out of What’s New');
assert(!CHANGELOG_DATA.some((e) => ['V8_08.28.5', 'V8_08.28.4', 'V8_08.28.3', 'V8_08.28.2', 'V8_08.28.1', 'V8_08.27.9', 'V8_08.27.8', 'V8_08.27.7', 'V8_08.27.6', 'V8_08.27.5', 'V8_08.27.4', 'V8_08.27.3', 'V8_08.26.2', 'V8_08.26.1'].includes(e.id)), 'folded 28.5–26.1 into V9_08.28.1');
assert(!CHANGELOG_DATA.some((e) => e.id === 'V8_08.18.1'), 'Alerts channel card is gone from What’s New');
{
    const hidden = /alert|the bell|hold to react|trains near|i['’]m on it|community chat|route chat|live location|ride sharing|firebase|global state|\bpoints\b|\bbadges?\b/i;
    const dash = /[\u2014\u2013]/;
    const emoji = /\p{Extended_Pictographic}/u;
    for (const entry of CHANGELOG_DATA) {
        const blob = [entry.title, ...(entry.features || [])].join('\n');
        assert(!hidden.test(blob), `What’s New ${entry.id} has no hidden-test copy`);
        assert(!dash.test(blob), `What’s New ${entry.id} has no em/en dashes`);
        assert(!emoji.test(blob), `What’s New ${entry.id} has no emoji`);
    }
}
{
    const changelogRenderer = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
    assert(changelogRenderer.includes('sanitizeWhatsNewText'), 'What’s New renderer strips em dashes');
    assert(changelogRenderer.includes('changelog-app-version'), 'What’s New header paints APP_VERSION');
    assert(changelogRenderer.includes('changelog-show-earlier'), 'What’s New defers older entries');
    assert(!changelogRenderer.includes('listContainer.innerHTML +='), 'What’s New does not rebuild the list on every entry');
}
const hub = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
assert(hub.includes("welcomeSeen") && hub.includes('maybeForceShowChangelog'), 'What’s New auto-open waits until welcome is done');
assert(hub.includes("if (!latest?.forceShow) return"), 'What’s New auto-open is opt-in via forceShow');
assert(hub.includes('verLabel.textContent = APP_VERSION'), 'sidenav version always paints APP_VERSION');
assert(hub.includes('getChangelogVersionId(latest)'), 'unread What’s New badge still uses the latest public card id');
assert(hub.includes('changelogDotVisible'), 'What’s New dot follows a detailed listing, not the version chip');
assert(changelogDotVisible('', 'V11_12.23.1') === false, 'an older timetable download build does not light the later card');
assert(changelogDotVisible('V11_12.23.1', 'V11_12.23.1') === false, 'opening the timetable download listing clears the dot');
assert(changelogDotVisible('', 'V11_12.22.1') === false, 'an older build does not light the dot for a later card');
assert(changelogDotVisible('', 'V11_12.23.2') === false, 'an older iPhone location build does not light the later card');
assert(changelogDotVisible('V11_12.23.2', 'V11_12.23.2') === false, 'opening the iPhone location listing clears the dot');
assert(changelogDotVisible('', 'V11_12.24.1') === false, 'an older iPhone nearest-station build does not light the later card');
assert(changelogDotVisible('V11_12.24.1', 'V11_12.24.1') === false, 'opening the iPhone nearest-station listing clears the dot');
assert(changelogDotVisible('', 'V11_12.24.2') === false, 'an older wider Trip Planner build does not light the Saturday holiday card');
assert(changelogDotVisible('V11_12.24.2', 'V11_12.24.2') === false, 'opening the wider Trip Planner listing clears the dot');
assert(changelogDotVisible('', 'V11_12.24.3') === false, 'a community notice build with no new What’s New card does not light the dot');
assert(changelogDotVisible('', 'V11_12.24.4') === false, 'an older Saturday holiday build does not light the later card');
assert(changelogDotVisible('V11_12.24.4', 'V11_12.24.4') === false, 'opening the Saturday holiday listing clears the dot');
assert(changelogDotVisible('', 'V11_12.24.12') === false, 'an older next available day build does not light the later card');
assert(changelogDotVisible('V11_12.24.12', 'V11_12.24.12') === false, 'opening the next available day listing clears the dot');
assert(changelogDotVisible('', 'V11_12.25.4') === false, 'an older no-service build does not light the later card');
assert(changelogDotVisible('V11_12.25.4', 'V11_12.25.4') === false, 'opening the no-service listing clears the dot');
assert(changelogDotVisible('', APP_VERSION) === true, 'the linked maintenance notice lights the What’s New dot');
assert(changelogDotVisible(APP_VERSION, APP_VERSION) === false, 'opening the maintenance notice listing clears the dot');
assert(wn('V11_12.25.13').features.some((f) => f.includes('maintenance notice')), 'maintenance What’s New names the linked notice');
assert(wn('V11_12.25.13').features.some((f) => f.includes('Trip options')), 'planner What’s New names the trip options');
assert(wn('V11_12.25.13').forceShow === false, 'maintenance What’s New does not auto-open');
assert(changelogDotVisible('V11_12.25.6', 'V11_12.25.6') === false, 'opening the About award listing clears the dot');
assert(wn('V11_12.25.6').features.some((f) => f.includes('App of the Year')), 'About What’s New names the award post');
assert(wn('V11_12.25.6').forceShow === false, 'About What’s New does not auto-open');
assert(changelogDotVisible('V11_12.25.5', 'V11_12.25.5') === false, 'opening the holiday schedule listing clears the dot');
assert(wn('V11_12.25.5').features.some((f) => f.includes('No service')), 'holiday What’s New says No service');
assert(wn('V11_12.25.5').forceShow === false, 'holiday What’s New does not auto-open');
assert(wn('V11_12.25.4').features.some((f) => f.includes('no service')), 'no-service What’s New says the note for today');
assert(wn('V11_12.25.4').forceShow === false, 'no-service What’s New does not auto-open');
assert(wn('V11_12.24.12').title === 'Next available day', 'next available day What\'s New names the day');
assert(wn('V11_12.24.12').features.some((f) => f.includes('part of that notice')), 'next available day What\'s New says the button is part of the notice');
assert(wn('V11_12.24.12').features.some((f) => f.includes('Show Next Train offers')), 'next available day What\'s New says the last train offers the next day');
assert(wn('V11_12.24.12').forceShow === false, 'next available day What\'s New does not auto-open');
assert(wn('V11_12.24.4').title === 'Saturday holiday', 'Saturday holiday What\'s New names the day');
assert(wn('V11_12.24.4').features.some((f) => f.includes('falls on Saturday')), 'Saturday holiday What\'s New says the Saturday timetable is used');
assert(wn('V11_12.24.4').forceShow === false, 'Saturday holiday What\'s New does not auto-open');
assert(wn('V11_12.24.2').title === 'Wider Trip Planner', 'wider Trip Planner What\'s New names the page');
assert(wn('V11_12.24.2').features.some((f) => f.includes('closer to the screen edges')), 'wider Trip Planner What\'s New says the cards sit closer to the edges');
assert(wn('V11_12.24.2').forceShow === false, 'wider Trip Planner What\'s New does not auto-open');
assert(wn('V11_12.24.1').title === 'Nearest station on iPhone', 'iPhone nearest-station What\'s New names the visit');
assert(wn('V11_12.24.1').features.some((f) => f.includes('nearest station')), 'iPhone nearest-station What\'s New says opening the app finds the station');
assert(wn('V11_12.24.1').forceShow === false, 'iPhone nearest-station What\'s New does not auto-open');
assert(wn('V11_12.23.2').title === 'Location on iPhone', 'iPhone location What\'s New names the visit');
assert(wn('V11_12.23.2').features.some((f) => f.includes('no longer asks for location')), 'iPhone location What\'s New says opening the app no longer asks');
assert(wn('V11_12.23.2').forceShow === false, 'iPhone location What\'s New does not auto-open');
assert(wn('V11_12.23.1').title === 'Timetable download', 'timetable download What\'s New names the sheet');
assert(wn('V11_12.23.1').features.some((f) => f.includes('usual sheet layout')), 'timetable download What\'s New mentions the sheet layout');
assert(wn('V11_12.23.1').forceShow === false, 'timetable download What\'s New does not auto-open');
assert(wn('V11_12.22.2').title === 'Festive trips', 'festive What\'s New names the trips');
assert(wn('V11_12.22.2').features.some((f) => f.includes('no longer says the festive timetable is unconfirmed')), 'festive What\'s New mentions the planner banner');
assert(wn('V11_12.22.2').forceShow === false, 'festive What\'s New does not auto-open');
assert(wn('V11_12.22.1').title === 'Sunday trains', 'Sunday What\'s New names the trains');
assert(wn('V11_12.22.1').features.some((f) => f.includes('full timetable day list includes Sunday')), 'Sunday What\'s New mentions the timetable day list');
assert(wn('V11_12.22.1').forceShow === false, 'Sunday What\'s New does not auto-open');
assert(wn('V11_12.14.4').title === 'A quieter look', 'V11 What\'s New names the quieter look');
assert(wn('V11_12.14.4').features.some((f) => f.includes('colour of that line')), 'V11 What\'s New mentions the route colour');
assert(wn('V11_12.14.4').features.some((f) => f.includes('Trip fare is a button')), 'V11 What\'s New mentions the fare button');
assert(wn('V11_12.14.4').forceShow === false, 'V11 What\'s New does not auto-open');
assert(changelogDotVisible('', 'V10_12.09.2', [{ id: 'V10_12.09.2', features: ['no release notes.'] }]) === false, 'a no-release-notes card does not light the dot');
assert(hub.includes("from './feedback-contact.js'"), 'hub validates optional contact');
assert(hub.includes('paintContactField'), 'hub paints contact validity on input and submit');
{
    const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    const welcome = readFileSync(new URL('../src/components/WelcomeModal.astro', import.meta.url), 'utf8');
    const prefs = readFileSync(new URL('../src/lib/prefs.js', import.meta.url), 'utf8');
    assert(welcome.includes("modal.classList.add('opacity-0')"), 'welcome fades before hide');
    assert(prefs.includes('nt-nav-enter'), 'bottom nav fades in after onboarding');
    assert(ui.includes('armModalPopLock()'), 'overlays fade then pop history');
    assert(ui.includes('Close the top overlay first'), 'Account Back closes Account before Options');
    assert(ui.includes('line-clamp-2'), 'toasts wrap at most two lines');
    assert(ui.includes('preferOneLine'), 'short toasts try to stay on one row');
    assert(ui.includes('calc(100vw - 0.75rem)'), 'toasts use nearly the full phone width');
}

const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
assert(!layout.includes('padding-bottom: 108px'), 'Layout must not reserve 108px for ads');
assert(!layout.includes('min-height: 100px'), 'clever-core must not reserve 100px height');
assert(layout.includes('Never reserve page space'), 'ad overlay comment present');
{
    const accountViewportRule = layout.match(/#nt-shell #account-modal\.fixed\s*\{([\s\S]*?)\n\s*\}/)?.[1] || '';
    assert(accountViewportRule.includes('position: absolute !important'), 'Account overlay fills the same unmeasured shell box as Feedback Hub');
    assert(accountViewportRule.includes('height: auto !important'), 'Account overlay height comes from inset edges');
    assert(accountViewportRule.includes('max-height: none !important'), 'Account overlay is not capped by a viewport token');
    assert(!/var\(--nt-(app-h|shell-h|vv-h)/.test(accountViewportRule), 'Account overlay does not inherit a stale measured height');
}

const ads = readFileSync(new URL('../src/lib/clever-ads.js', import.meta.url), 'utf8');
assert(ads.includes('Never push the board or footer down'), 'setAdPadding is a no-op');
assert(!ads.includes('setAdPadding(true)'), 'ad code must not request reserved padding');

const board = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
const renderer = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
assert(renderer.includes("const borderColor = '#e5e7eb'"), 'export table margins stay light grey');
assert(renderer.includes("let borderClass = isExport ? ''"), 'export cells do not take the dark-mode border class');
assert(renderer.includes("setProperty('border-right', `1px solid ${borderColor}`, 'important')"), 'export time lines use the station column edge only');
assert(renderer.includes("setProperty('--nt-border', borderColor)"), 'export sheet keeps the light border token');
assert(!renderer.includes("const borderColor = '#cbd5e1'"), 'export must not use the darker slate cell border');
assert(renderer.includes("const cellBg = '#ffffff'"), 'export even rows stay white');
assert(renderer.includes("const zebraBg = '#eff6ff'"), 'export odd rows use a light blue shade');
assert(!renderer.includes('dark:bg-gray-800">STN'), 'export STN header does not take the dark surface class');
assert(!renderer.includes('dark:text-gray-400 text-[10px]'), 'export STN codes do not take the dark text class');
assert(renderer.includes("setProperty('background-color', '#e2e8f0', 'important')"), 'export STN header stays light slate');
assert(renderer.includes("setProperty('color', '#64748b', 'important')"), 'export STN codes stay light grey');
assert(renderer.includes('export-zebra'), 'export alternates blue and white rows');
assert(renderer.includes("td.style.boxShadow = 'none'"), 'export time borders stay a flat light line');
assert(renderer.includes('boardHolidayName'), 'empty board names a public holiday');
assert(renderer.includes('This route does not run on ${holidayName}'), 'holiday empty board does not say Saturday');
assert(renderer.includes('APP_VERSION'), 'export footer includes the app version');
assert(renderer.includes('Data Source: PRASA / Metrorail'), 'export cites PRASA / Metrorail');
assert(!renderer.includes('Metrorail Facebook'), 'export data source is not Facebook');
assert(!renderer.includes("weekday: 'long'"), 'generated date has no weekday name');
{
    const footerAt = renderer.indexOf('nt-export-footer');
    const versionAt = renderer.indexOf('APP_VERSION', footerAt);
    const wordmarkAt = renderer.indexOf('NextTrain.co.za', footerAt);
    assert(footerAt > -1 && versionAt > footerAt && wordmarkAt > versionAt, 'quiet version sits above NextTrain.co.za');
}
assert(renderer.includes('nt-export-version'), 'export version is a dedicated overlay');
assert(renderer.includes('position:absolute;top:4px;right:16px'), 'version is out of flow so it does not stretch the footer');
assert(renderer.includes('vertical-align:middle'), 'export note text is vertically centered');
assert(renderer.includes('emptyScheduledBoardHtml'), 'empty scheduled board matches You are here chrome');
assert(renderer.includes("See ${scheduleDayLabel(dayName)} schedule</button>`"), 'no-more-today schedule CTA is a sibling of the incident chip');
assert(renderer.includes('${scheduleBtn}${disruptionHtml}'), 'Track Occupation sits beside See Monday Schedule');
assert(!board.includes('min-h-[96px]'), 'empty board cards do not use the old bordered min-h box');
assert(board.includes("renderEmptyScheduledBoard(element, 'No scheduled trains.')"), 'no scheduled trains uses the compact empty state');
assert(!board.includes('⚠️'), 'upcoming modal has no warning emoji');
assert(!renderer.includes('⚠️'), 'home board has no warning emoji');
assert(board.includes('warningTriangleSvg()'), 'upcoming modal uses warning SVG');
assert(renderer.includes('warningTriangleSvg()'), 'home board uses warning SVG');
assert(warningTriangleSvg().includes('<svg'), 'warningTriangleSvg returns svg');
assert(renderer.includes('emptyBoardHeadline'), 'empty board uses condensed headline helper');
assert(renderer.includes('tryPatchLiveBoardCountdown'), 'minute tick patches countdown text instead of remounting');
assert(renderer.includes('data-nt-countdown'), 'countdown node is stamped for quiet paint');
assert(renderer.includes('stampLiveBoardCard'), 'board cards carry a stable key');
assert(renderer.includes('data-nt-deptime'), 'departure clock is stamped for quiet paint');
assert(renderer.includes('liveBoardStaticKey'), 'empty and no-service cards use static board keys');
assert(renderer.includes('At ${hubLabel}'), 'transfer card names the hub from the journey');
assert(renderer.includes('collectHubOnwardOptions'), 'transfer card uses shared onward-option helper');
assert(renderer.includes('fitOnwardRowLabels'), 'onward dest names shrink only when the row wraps');
assert(renderer.includes('data-nt-onward-row'), 'onward trains are one nowrap row');
assert(renderer.includes('w-full min-w-0 whitespace-nowrap text-center'), 'onward rows are centered');
assert(/data-nt-onward-row class="[^"]*text-center/.test(renderer), 'onward rows use text-center');
assert(/data-nt-onward-row class="[^"]*justify-center/.test(renderer), 'onward rows grow from the middle');
assert(renderer.includes('text-center">At ${hubLabel}'), 'At-hub heading is centered');
assert(!renderer.includes('space-y-1 text-left'), 'hub bottom block is not globally left-aligned');
assert(!renderer.includes('whitespace-nowrap text-left text-[9px]'), 'onward rows are no longer left-aligned');
assert(renderer.includes('To ${hubLabel}'), 'shuttle line names the change station');
assert(!renderer.includes('Connect Train ${conn.train}'), 'old Connect Train heading is gone');
assert(!renderer.includes('italic text-gray-500 dark:text-gray-500 border-t'), 'terminus option is not an italic footnote');
assert(!renderer.includes('text-gray-400 font-bold truncate w-full">To ${connDest}'), 'connect line no longer uses truncate');
assert(renderer.includes('No more trains today · first'), 'empty board one-liner copy');
assert(renderer.includes('first ${dayBit}:'), 'empty board headline uses a trailing colon, not a duplicated time');
assert(!renderer.includes('timeBit'), 'empty board headline no longer appends the time');
assert(!renderer.includes('First train ${dayText} is at:'), 'two-line First train … is at: removed');
assert(!renderer.includes('>No more trains today</div>'), 'standalone No more trains today title removed');
assert(renderer.includes('downloadImageFile'), 'timetable save downloads the file');
assert(readFileSync(new URL('../src/lib/save-image.js', import.meta.url), 'utf8').includes('lastDownloadStamp'), 'download names end with the epoch');
assert(renderer.includes('Saved to gallery'), 'save toast has no emoji in the message');
assert(!renderer.includes('offerSavedImage'), 'timetable save does not open the share sheet');
assert(!renderer.includes('Image saved to gallery'), 'old emoji toast copy removed');

const liveBoard = readFileSync(new URL('../src/lib/live-board.js', import.meta.url), 'utf8');
assert(liveBoard.includes('finalPrice = Math.floor(finalPrice)'), 'fare button floors to the lower rand');
assert(FARE_CONFIG.zones_detailed.Z1.monthly === 215, 'Z1 monthly is the 1 Dec 2026 R215');
assert(FARE_CONFIG.zones_detailed.Z2.monthly === 266, 'Z2 monthly is the 1 Dec 2026 R266');
assert(FARE_CONFIG.zones_detailed.Z3.monthly === 291, 'Z3 monthly is the 1 Dec 2026 R291');
assert(FARE_CONFIG.zones_detailed.Z4.monthly === 322, 'Z4 monthly is the 1 Dec 2026 R322');
assert(FARE_CONFIG.zones.Z1 === 10 && FARE_CONFIG.zones.Z2 === 12 && FARE_CONFIG.zones.Z3 === 14 && FARE_CONFIG.zones.Z4 === 15, 'peak singles are unchanged');
assert(liveBoard.includes('!quietPaint && typeof paintHeaderDayLabel'), 'quiet minute tick skips rewriting the day label');

const logic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
assert(logic.includes('window.__ntQuietBoardPaint = true'), 'minute tick sets quiet board paint before findNextTrains');

const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
assert(ui.includes('OFFLINE_CHROME_HOLD_MS = 4000'), 'offline chrome waits 4s');
assert(ui.includes('OFFLINE_CHROME_AUTO_HIDE_MS = 7000'), 'offline dock auto-hides after 7s');
assert(ui.includes('OFFLINE_CHROME_RESHOW_ONLINE_MS = 300_000'), 'offline chrome waits for 5 minutes sustained online before reshow');
assert(ui.includes('OFFLINE_CHROME_MIN_PAINT_GAP_MS = 300_000'), 'offline chrome enforces a 5 minute paint gap');
assert(ui.includes('markOfflineChromeEpisodeHandled'), 'offline chrome marks an episode before probes so flaps cannot re-queue');
assert(ui.includes('confirmBrowserOffline'), 'offline chrome probes before painting');
assert(ui.includes('probeReachabilityUrl'), 'offline chrome probes more than one public host');
assert(ui.includes('https://nexttrain.co.za/app-version.json'), 'offline confirm falls back to the live site');
assert(ui.includes('firebaseio.com'), 'offline confirm falls back to Firebase');
assert(ui.includes('document.visibilityState !== \'visible\''), 'offline chrome requires visible tab');
assert(ui.includes("offlineDock()"), 'offline chrome toggles #offline-wrapper');
assert(!ui.includes("oi.textContent = 'WORKING OFFLINE'"), 'offline dock keeps mockup copy');
assert(ui.includes("scheduleOfflineChrome();"), 'already-offline boot schedules the dock');
assert(ui.includes("hideOfflineChrome({ dismissed: true })"), 'Close / auto-hide marks the dock dismissed');
assert(ui.includes('armOfflineChromeReshow'), 'online arms sustained reshow instead of clearing dismiss immediately');
assert(ui.includes('cancelOfflineChromeReshow'), 'a new offline episode cancels a pending reshow arm');
assert(logic.includes("res.ok && ct.includes('text/html')"), 'reachability treats only HTML 200 as captive');
assert(logic.includes("engageConnectionStruggleUi('weak')"), 'edge HTTP errors stay weak so the GitHub waterfall can run');
assert(logic.includes('reachabilityFallbackUrls'), 'reachability has Firebase and GitHub fallbacks');
assert(logic.includes('Do not hard-throw on navigator.onLine'), 'guardianFetch does not hard-stop on OS offline');
assert(logic.includes('isLieFi && !force'), 'only Lie-Fi hard-stops the schedule waterfall');
assert(!logic.includes("OS reports offline state."), 'guardianFetch no longer throws the OS-offline Error');
assert(logic.includes('NT Waterfall:'), 'waterfall steps log under NT Waterfall for Black Box');
assert(logic.includes('window.ntTrace'), 'waterfall uses ntTrace so drop_console cannot strip it');
const blackBox = readFileSync(new URL('../src/components/BlackBoxCapture.astro', import.meta.url), 'utf8');
assert(blackBox.includes('window.ntTrace'), 'black box exposes ntTrace');
assert(blackBox.includes('fail: 7 * 24 * HOUR'), 'black box keeps failures longer than noise');
assert(readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8').includes('drop_console: true'), 'production still drops bundled console calls');
assert(logic.includes('try ${sourceKey}'), 'waterfall logs each source attempt');
assert(logic.includes('fail ${sourceKey}'), 'waterfall logs each source failure');
assert(logic.includes('success ${sourceKey}'), 'waterfall logs the winning source');
assert(ui.includes('NT OfflineChrome:'), 'offline dock confirm logs each probe host');
assert(logic.includes("sourcesToTry = ['CLOUDFLARE', 'GITHUB', 'FIREBASE']"), 'waterfall tries the cache edge, then GitHub, then Firebase');
assert(logic.includes('WATERFALL_BUDGET_MS = 18_000'), 'waterfall has an 18s hard budget');
assert(logic.includes('CLOUDFLARE: 8000'), 'Cloudflare schedule timeout is 8s');
assert(logic.includes('FIREBASE: 7000'), 'Firebase schedule timeout is 7s');
assert(logic.includes('lastUpdated did not answer — keeping the timetable already painted'), 'a painted timetable stays when lastUpdated does not answer');
assert(logic.includes('skipping the database timetable'), 'a painted timetable is not downloaded from the database when the edge misses');
assert(logic.includes('cache probe missed — still trying the cache before the timetable copy'), 'a probe miss still tries the cache edge');
assert(logic.includes('schedules/easterncape.json'), 'the cache probe is a cached schedule file, not an uncached Firebase config read');
assert(logic.includes('publicProbeAbort.abort'), 'a cache hit stops the Firebase reachability read');
assert(logic.includes('const OVERLAY_TTL_MS = 20 * 60 * 1000'), 'overlay refresh is 20 minutes');
assert(logic.includes('standardInterval: 20 * 60 * 1000') || readFileSync(new URL('../src/lib/config.js', import.meta.url), 'utf8').includes('standardInterval: 20 * 60 * 1000'), 'board refresh is 20 minutes');
assert(logic.includes('GITHUB: 8000'), 'GitHub schedule timeout is 8s');
assert(logic.includes('ntSoftNetwork: true'), 'schedule waterfall uses soft network retries');
assert(logic.includes("timeoutErr.name = 'TimeoutError'"), 'per-host timeout is not AbortError');
assert(logic.includes("e.name === 'AbortError' && fetchSignal.aborted"), 'only route abort cancels the waterfall');
assert(logic.includes("wonSource = 'BUNDLED'"), 'bundled dump is a last-resort schedule source');
assert(logic.includes('revealAppShell?.(true)'), 'sync finally force-reveals the shell');
assert(ui.includes('PLANNER_INLINE_LISTS'), 'Travel Day scrim does not steal pointer events');
assert(ui.includes('header.parentNode.insertBefore(banner, header)'), 'maintenance bar sits above #app-header inside the scroller');
assert(ui.includes('nt-maint-wrench'), 'maintenance bar uses the wrench SVG');
assert(ui.includes('syncMaintenanceMarquee'), 'long maintenance copy enables a marquee');
assert(ui.includes('nt-maint-track'), 'maintenance marquee duplicates the label for a seamless loop');
assert(ui.includes('nt-maint-has-link'), 'a maintenance strip with a link is marked clickable');
assert(ui.includes('You are about to leave Next Train.'), 'an outbound maintenance link asks before leaving');
assert(!ui.includes('repeating-linear-gradient'), 'maintenance bar is not hazard tape');

const manifest = JSON.parse(readFileSync(new URL('../public/images/alerts/manifest.json', import.meta.url), 'utf8'));
assert(manifest.posters.some((p) => p.file === 'pta-kempton-0618-0619.jpg'), 'manifest lists Kempton poster');
assert(manifest.posters.length >= 10, `manifest has ${manifest.posters.length} posters`);

const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
assert(admin.includes('Admin.loadAlertForReview'), 'GSM Review hydrates the notice into Compose');
assert(admin.includes("sendBtn.textContent = 'Update Alert'"), 'Review sets Update Alert');
assert(admin.includes('pickExpiryExtension'), 'Extend uses a picker, not a fixed +24h');
assert(admin.includes("label: '+4 hours'") && admin.includes("label: '+7 days'"), 'Extend presets include +4h and +7d');
assert(admin.includes('id="excl-train-grid-a"') && admin.includes('id="excl-train-grid-b"'), 'exclusions show both directions');
assert(!admin.includes('id="excl-direction"'), 'exclusion direction dropdown removed');
assert(admin.includes('In-app board and planner') && admin.includes('Timetable grid and PNG'), 'train exception surface checkboxes are distinct');
assert(admin.includes('Show in app timetable') && admin.includes('Show on downloaded grid'), 'grid notice surface checkboxes are distinct');
assert(!admin.includes('Show on download image'), 'old confusing download-image label removed');
assert(!admin.includes('Show NO SVC / SPL tag on export image'), 'old export-image label removed');
assert(admin.includes('id="alert-source-saved"'), 'saved alert sources dropdown');
assert(admin.includes('id="alert-source-name"') && admin.includes('id="alert-source-url"'), 'source name and url fields remain');
assert(admin.includes('id="alert-source-save-btn"'), 'save source control');
assert(admin.includes('nt_admin_alert_sources'), 'sources persist in localStorage');
assert(admin.includes('admin_state/alert_sources'), 'saved sources also live on Firebase');
assert(admin.includes('refreshSavedAlertSources'), 'admin hydrates saved sources from Firebase');
assert(admin.includes('const result = await Admin.upsertSavedAlertSource('), 'source Save waits for the online write');
assert(admin.includes('Source saved online for both operators.'), 'source Save confirms shared online persistence');
assert(admin.includes('online sync failed.'), 'source Save/Delete report online failures');
assert(admin.includes('endOfTodayLocalValue'), 'shared end-of-day expiry helper');
assert(admin.includes('alerts-hub-v2'), 'alert panel rebuild key');
assert(admin.includes('alert-tab-active'), 'Active alerts tab exists');
assert(admin.includes('Active Alerts'), 'Active alerts tab label');
assert(admin.includes('fetchActiveAlerts'), 'Active alerts list loader');
assert(admin.includes('Admin._reviewPostedAt'), 'alert edit keeps the original postedAt');
assert(admin.includes('excl-refine-v3'), 'exclusion panel rebuild key');
assert(admin.includes('Admin.loadExclusionForEdit'), 'admins can open a banned train into the editor');
assert(admin.includes('data-excl-edit'), 'active exception rows are clickable for edit');
assert(admin.includes('id="alert-force-popup"') && admin.includes('id="alert-poll-toggle"'), 'force popup and poll toggles remain');
assert(
    admin.includes('id="excl-grid-notice-in-app"')
    && admin.includes('id="excl-grid-notice-export"')
    && admin.includes('id="excl-grid-notice-day-weekday"')
    && admin.includes('id="excl-grid-notice-day-saturday"')
    && admin.includes('id="excl-grid-notice-day-sunday"')
    && admin.includes('id="excl-grid-notice-day-public_holiday"')
    && admin.includes('id="excl-in-app-toggle"')
    && admin.includes('id="excl-export-toggle"')
    && admin.includes("const surface = showInApp && showOnGrid ? 'both'"),
    'banner and train exceptions support in-app, grid-only, or both, plus schedule-day isolate'
);
assert(admin.includes('openRoadmapOriginal'), 'roadmap opens original feedback or crash');
assert(admin.includes('roadmap-refine-v3'), 'roadmap card redesign is loaded');
assert(admin.includes('id="roadmap-new-ticket"') && admin.includes('basis-full'), 'roadmap is full width and New ticket is its own control');
assert(admin.includes("label: 'Public Holiday sheets'") && admin.includes("label: 'Saturday sheets (holiday default)'"), 'holiday dropdowns split WC vs other regions');
assert(admin.includes('id="alert-poster-select"'), 'admin uses poster dropdown');
assert(!admin.includes('alert-poster-path'), 'admin path input removed');
assert(admin.includes('openAliasModal'), 'alias uses a real modal');
assert(admin.includes("modal.id = 'admin-alias-modal'"), 'alias modal id is admin-alias-modal');
assert(admin.includes('aria-label="Set alias"'), 'Set alias is an SVG control');
assert(admin.includes("icon('pencil'"), 'alias control includes a pencil icon');
assert(!admin.includes('>Set alias</button>'), 'Set alias text button removed');
assert(!/setCommuterAlias[\s\S]{0,500}prompt\(/.test(admin), 'setCommuterAlias no longer uses prompt');
assert(admin.includes('data-fb-more-toggle'), 'Options toggle remains');
assert(admin.includes('flex items-start gap-2 shrink-0 mb-0'), 'contact chips wrap under Options instead of shoving it');
assert(admin.includes('relative shrink-0 ml-auto'), 'Options stays pinned to the top-right');
assert(admin.includes('break-all whitespace-normal inline-flex items-center gap-1 min-w-0'), 'long emails and numbers wrap inside the contact column');
assert(!admin.includes('max-w-[220px] sm:max-w-[300px]'), 'contact chips no longer use a width that fights Options');
assert(!admin.includes("icon('more'"), 'Options dropped the more icon');
assert(admin.includes('feedback-thread-chat'), 'thread wallpaper lives on feedback-thread-chat');
assert(admin.includes('nt-pack-wallpaper'), 'admin thread wallpaper uses the shared pack');
assert(admin.includes('id="fb-list" class="space-y-3 pr-1"'), 'fb-list grows with its messages');
assert(admin.includes('min-h-full'), 'admin canvas grows with list content');
assert(!admin.includes('min-h-screen'), 'admin canvas is not capped to 100vh');
assert(admin.includes("'!mb-0', 'admin-panel-canvas', 'overflow-visible'"), 'drill-down keeps the pack canvas behind lists');
assert(!admin.includes("'!mb-0', 'bg-transparent'"), 'drill-down no longer punches through to the black overlay');
assert(!admin.includes('admin-feedback-styles'), 'feedback panel has no fixed-height sizing override');
assert(!admin.includes('min-height: min(72dvh, 40rem)'), 'feedback panel reserves no blank minimum height');
assert(!admin.includes('max-height: calc(100dvh - 6.5rem)'), 'feedback panel is not capped to an inner scroller');
assert(admin.includes('feedback-thread-chat nt-pack-wallpaper relative space-y-3 p-2 sm:p-3'), 'open chat uses natural content height');
assert(admin.includes('openFeedbackBetaGrant'), 'feedback Options can grant beta features');
assert(admin.includes('Add to beta'), 'feedback Options has Add to beta');
assert(admin.includes('openFeedbackTripPlans'), 'feedback Options can search trip plans');
assert(admin.includes('Press Search to look up this device'), 'trip plan search waits for admin');
assert(admin.includes('bindAdminChangelogClicks'), 'feedback binds build-notes clicks');
assert(!admin.includes('feedback-thread-chat space-y-3 p-2 sm:p-3 flex-1'), 'open chat does not create a nested scrollbar');
assert(!admin.includes("header.scrollIntoView({ behavior: 'smooth', block: 'start' })"), 'opening an admin feedback thread does not auto-scroll to the top');
assert(admin.includes("formatAlertText('link'") && admin.includes("URL ${Admin.icon('globe'"), 'WYSIWYG link control is URL + globe');
assert(/Archived Thread[\s\S]{0,800}openReplyModal/.test(admin), 'archived feedback threads have Reply');
assert(admin.includes('openAdminReplyEditor'), 'admin replies open the editor');
assert(admin.includes('editedAt: Date.now()'), 'edit writes editedAt');
assert(admin.includes('inbox/${encodeURIComponent(replyDeviceId)}/${encodeURIComponent(editingKey)}.json'), 'edit PATCHes inbox/{deviceId}/{msgKey}');
assert(admin.includes("from: 'admin'"), 'admin replies tag from admin');
assert(admin.includes("String(msg.from || '') !== 'commuter'"), 'inbox copies only match commuter rows');
{
    const inboxDevice = {
        commuter1: { from: 'commuter', feedbackId: 'fb1', message: 'help' },
        admin1: { from: 'admin', feedbackId: 'fb1', message: 'on it' },
        legacyAdmin: { feedbackId: 'fb1', message: 'old reply' },
    };
    const matched = Object.entries(inboxDevice)
        .filter(([, msg]) => msg && String(msg.from || '') === 'commuter')
        .map(([key]) => key);
    assert(matched.join(',') === 'commuter1', 'untagged and admin inbox rows are not treated as commuter copies');
}
assert(admin.includes("Does not post a new message or archive the thread."), 'edit path does not POST or archive');

const presence = readFileSync(new URL('../src/lib/community-presence.js', import.meta.url), 'utf8');
assert(presence.includes("el.textContent = 'Just you here'"), 'presence fallback is Just you here');
assert(!presence.includes('Room online'), 'Room online presence copy is gone');
assert(presence.includes("count <= 1 ? 'Just you here'"), 'solo room still says Just you here');
assert(presence.includes('countPresencePeople'), 'presence totals unique people');
assert(presence.includes("host: presenceHostTag()"), 'presence writes the host so lab and production share one room');
assert(presence.includes('s_${presenceHostTag()}_${base}'), 'presence sessions are host-scoped');
const communityView = readFileSync(new URL('../src/components/CommunityView.astro', import.meta.url), 'utf8');
assert(communityView.includes('community-pane relative'), 'Community wallpaper is pinned to the pane');
assert(/community-pane[\s\S]*?nt-pack-wallpaper[\s\S]*?community-feed-scroll/.test(communityView), 'wallpaper sits on the pane, not the flex feed child');
assert(communityView.includes('>Just you here</button>'), 'Community tab placeholder is Just you here');
assert(communityView.includes('id="community-room-about"') && communityView.includes('>Disclaimer</button>') && communityView.includes('border-radius: 999px'), 'the room disclaimer is a pill');
assert(!communityView.includes('decoration-dotted underline-offset-2 hover:text-blue-600 dark:hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm'), 'the disclaimer pill has no dotted underline');
assert(communityView.indexOf('id="community-room-about"') < communityView.indexOf('id="community-presence"'), 'the disclaimer sits left of who is here');
assert(presence.includes('It is not part of PRASA or Metrorail'), 'the room note says Next Train is not part of PRASA');
assert(presence.includes('This chat is for commuters to update each other.'), 'the room note says commuters update each other');
assert(communityView.includes('>Guide</button>'), 'Guide sits as a short label');
assert(communityView.includes('#community-route-list.has-more-below') && communityView.includes('mask-image:'), 'the route list fades when more routes sit below');
assert(!communityView.includes('h-full w-full min-h-0 flex-col'), 'Guide this reply does not stretch a blank panel');
assert(!communityView.includes('>Community</p>'), 'the room does not repeat the Community tab name');
assert(communityView.includes('id="community-marks-chip"'), 'Community chrome keeps the leftover title chip id');
assert(communityView.includes('community-bubble-marks'), 'Community name row can hold medal and points');
assert(communityView.indexOf('community-route-select') < communityView.indexOf('id="community-presence"'), 'presence sits below the route name');
assert(!communityView.includes('mt-6 p-2 rounded-full'), 'refresh button is not padded down to the dropdown');
assert(!communityView.includes('min-h-[1rem]'), 'composer error does not reserve a blank line');
assert(communityView.includes('rows="2"') && communityView.includes('min-h-[3.75rem]') && communityView.includes('rounded-[1.35rem]'), 'community composer matches the Feedback Hub field');
const communityJs = readFileSync(new URL('../src/lib/community.js', import.meta.url), 'utf8');
assert(communityJs.includes('community-bubble-name'), 'name stays on the far left of the bubble row');
assert(communityJs.includes('grouped'), 'consecutive same-author posts still omit the name row');
assert(communityJs.includes('renderBubbleMarksHtml'), 'points render on named bubbles');
assert(communityJs.includes('No posts on this line yet'), 'Community empty heading stays');
assert(communityJs.includes('Be the first to share a heads-up, or ask a question.'), 'Community empty state invites a heads-up or a question');
assert(communityJs.includes('offerNextTrainAccount') && communityJs.includes('ntCommunityComposerDraft'), 'a guest post asks for an account and keeps the typed text');
assert(!communityJs.includes('requestAccountSignIn'), 'community post does not jump straight to Welcome back');
assert(!/shouting match/i.test(communityJs), 'Community empty copy dropped the shouting-match lecture');
assert(communityJs.includes('Please be kind and respectful.'), 'composer kindness placeholder stays');
assert(communityJs.includes('revealCommunityRow') && !communityJs.includes("row.scrollIntoView"), 'a community link scrolls the room only');
assert(communityJs.includes('nt-community-force-flash'), 'a community link rings the message the way an alert does');
assert(communityJs.includes('data-community-react-choose') && communityJs.includes('nt-sheet-above-nav'), 'the grey face opens reaction choices and the sheet stays off the bottom bar');
assert(communityView.includes('id="community-attach-modal"') && communityView.includes('community-poster-grid') && communityView.includes('community-attach-photo') && communityView.includes('community-composer-plus'), 'admin attach opens the poster grid');
const composerFieldAt = communityView.indexOf('id="community-composer"');
const composerWriteAt = communityView.indexOf('id="community-composer-write"');
const composerPlayAt = communityView.indexOf('id="community-composer-speak"');
const composerPlusAt = communityView.indexOf('id="community-attach-btn"');
assert(composerFieldAt >= 0 && composerPlusAt > composerFieldAt && composerWriteAt > composerPlusAt && composerPlayAt > composerWriteAt, 'admin composer is attach, write, then play');
assert(communityJs.includes("words.length > 0") && communityJs.includes("community-composer-write')?.classList.toggle('hidden', !show)"), 'write and play show only when the field has text');
assert(!communityView.includes('>Attach</button>'), 'community attach is not a full-width Attach button');
assert(communityJs.includes("acct.uid === uid"), 'your own reaction uses the name saved on the account');
const hubModals = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
assert(hubModals.includes('#feedback-panel .feedback-thread-chat.nt-pack-wallpaper'), 'feedback wallpaper is scoped darker than bubbles');
assert(hubModals.includes('color-mix(in srgb, #111827 6%, color-mix(in srgb, var(--nt-chrome-header) 16%, var(--nt-canvas)))'), 'feedback wallpaper uses the community wash');
assert(hubModals.includes('id="about-champions"') && hubModals.includes('Next Train Champions'), 'About has Next Train Champions under admin credits');
assert(hubModals.indexOf('Built & maintained by') < hubModals.indexOf('id="about-champions"'), 'Champions sit below Built & Maintained');
const championsJs = readFileSync(new URL('../src/lib/community-champions.js', import.meta.url), 'utf8');
assert(championsJs.includes('whatsappChannel') && championsJs.includes('facebook') && championsJs.includes('COMMUNITY_CHAMPIONS_PATH'), 'champions load WhatsApp, channel, and Facebook from RTDB');
assert(championsJs.includes("config/community_champions") && championsJs.includes('fetchCommunityChampions'), 'About fetches champions from config/community_champions');
assert(championsJs.includes('championContactLinks') && championsJs.includes("kind: 'whatsapp'"), 'contact icons only build when fields are set');
const liveBoardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
assert(liveBoardUi.includes('export function closeFareModal') && liveBoardUi.includes("closeSmoothModal('fare-modal')") && !liveBoardUi.includes("triggerHaptic();\n    closeSmoothModal('fare-modal')"), 'fare modal close does not vibrate');
assert(hub.includes('paintAboutChampions') && hub.includes('fetchCommunityChampions'), 'About paints champions from RTDB');
assert(hub.includes('Contact icons only when admin filled those fields'), 'About only shows contact icons when fields are set');
assert(admin.includes('id="champions-save"') && admin.includes('config/community_champions.json'), 'admin can save champions to RTDB');
assert(admin.includes('champions-whatsapp') && admin.includes('champions-channel') && admin.includes('champions-facebook'), 'admin form has optional contact fields');
const accountJs = readFileSync(new URL('../src/lib/account.js', import.meta.url), 'utf8');
assert(accountJs.includes("getElementById('account-settings-host')?.classList.toggle('hidden', !signed)"), 'welcome screens hide the passenger type block until sign-in');
const delayReports = readFileSync(new URL('../src/lib/delay-reports.js', import.meta.url), 'utf8');
const trainGhosts = readFileSync(new URL('../src/lib/train-ghosts.js', import.meta.url), 'utf8');
assert(hubModals.includes('Create a free account to open more features.'), 'account guest create copy offers more features');
assert(hubModals.includes('Welcome to Next Train') && hubModals.includes('Welcome back'), 'account guest headers are Welcome to Next Train / Welcome back');
assert(hubModals.includes('id="nt-account-gate"') && hubModals.includes('data-account-gate="create"'), 'account gate offers Create account');
assert(accountJs.includes("showAccountGuestScreen(choice === 'signin' ? 'signin' : 'create')"), 'Create account on the prompt opens Welcome to Next Train');
assert(accountJs.includes("if (title && !signedOpen) title.textContent = ''") || accountJs.includes('title.textContent = \'\''), 'account top bar does not repeat Welcome / Welcome back');
assert(hubModals.includes('Sign in to continue on this phone.'), 'account guest sign-in copy is short');
assert(hubModals.includes('id="account-invalid-create-btn"') && hubModals.includes('data-account-only="invalid"'), 'invalid credentials screen nudges Create account');
assert(hubModals.includes('id="account-error-text"'), 'auth errors use a card, not a bare red line');
assert(hubModals.includes('Verify your email'), 'verify card title is Verify your email');
assert(!/route rooms|delay reports|trip sharing/i.test(hubModals.slice(hubModals.indexOf('id="account-modal"'), hubModals.indexOf('id="nt-admin-chrome-template"'))), 'Account panel does not pitch hidden features');
assert(!hubModals.includes('Schedules and trip planning work fully as a guest'), 'account no longer uses schedule/trip-planning pitch');
assert(hubModals.includes('data-account-picture="photo"') && hubModals.includes('>Letter<') && hubModals.includes('>Avatar<'), 'picture choices are the provider photo, a letter, and an avatar');
assert(hubModals.includes('Show my level on Community'), 'Community level opt-out sits with the points sheet');
assert(!hubModals.includes('Show my photo next to my name'), 'the photo switch is gone');
assert(accountJs.includes('ownCommunityPicture'), 'the account picture follows the Community choice');
assert(accountJs.includes("'Google Account'") && accountJs.includes("'Facebook Account'") && accountJs.includes("'Apple Account'") && accountJs.includes('providerAccountPicture'), 'the picture label follows the sign-in provider');
assert(hubModals.includes('id="account-marks-community"'), 'Community level checkbox exists');
assert(hubModals.includes('id="account-profile-toggle"') && hubModals.includes('id="account-profile-panel"'), 'signed-in name, email, and photo open Edit profile');
assert(hubModals.includes('Messages stay locked until this is done'), 'verify card explains messages stay locked');
assert(accountJs.includes('toastWelcomeBack') && accountJs.includes('Welcome back,'), 'sign-in shows Welcome back toast');
assert(accountJs.includes('syncAccountPinnedRoutesNow'), 'pinned routes sync to the account immediately');
assert(accountJs.includes('recordAccountActivity'), 'account activity breadcrumbs exist');
assert(accountJs.includes("screen === 'invalid'"), 'guest screens include invalid credentials');
const welcomeModal = readFileSync(new URL('../src/components/WelcomeModal.astro', import.meta.url), 'utf8');
assert(welcomeModal.includes('syncAccountPinnedRoutesNow'), 'Welcome route pick syncs pins to the account');
assert(hub.includes("recordAccountActivity?.('messages_open')") || hub.includes("recordAccountActivity?.(\"messages_open\")"), 'opening Messages writes account activity');
assert(hubModals.includes('id="account-passenger-type-btn"') && hubModals.includes('id="account-passenger-type-display"'), 'preview shows passenger type');
assert(hubModals.includes('id="account-modal-display-name"') && hubModals.includes('id="account-modal-email"'), 'preview shows name and email');
assert(hubModals.includes('id="account-picture-modes"') && hubModals.includes('toggle-checkbox'), 'picture choices replaced the photo switch');
assert(hubModals.includes('id="account-marks-toggle"'), 'Community level opt-out is a settings toggle');
assert(hubModals.includes('>Save<') && hubModals.includes('id="account-save-display-name"'), 'display name and photo share one Save');
assert(accountJs.includes('profilePictureDraft') && !accountJs.includes('publishPicture'), 'a picture tap stays a draft until Save');
assert(accountJs.includes("profilePictureDraft = null") && accountJs.includes('previewAccountPicture'), 'leaving Edit profile drops an unsaved picture');
assert(!hubModals.includes('id="account-name-sheet"'), 'name edits live on the Edit profile page');
assert(hubModals.includes('id="account-points-sheet"') && hubModals.includes('h-[min(92dvh,100%)]'), 'points open in a tall sheet');
assert(hubModals.includes('Continue with Facebook'), 'guest Facebook sign-in');
assert(hubModals.includes('id="account-facebook-btn"'), 'Facebook button id');
assert(hubModals.includes('Delete account'), 'signed-in delete row');
assert(hubModals.includes('id="account-delete-confirm"'), 'delete confirm sheet');
assert(hubModals.includes('This closes the account in the app.'), 'delete confirm is commuter-facing');
assert(!hubModals.includes('id="account-operator-delete-note"'), 'Account panel does not mention operator logins');
assert(!/for the operators/.test(hubModals.slice(hubModals.indexOf('id="account-modal"'), hubModals.indexOf('id="nt-admin-chrome-template"'))), 'Account panel does not mention operators');
assert(hubModals.includes('id="account-guest-points-wrap"'), 'guest points row can be hidden after sign-out');
assert(hubModals.includes('id="account-settings-host"'), 'Account can host Passenger Type and Theme');
assert(!hubModals.includes('id="account-identity-host"'), 'Passenger Type is no longer a separate Community identity card');
assert(!hubModals.includes('id="account-notify-block"'), 'Account no longer has a duplicate Notifications accordion');
assert(/id="account-modal-close"[\s\S]{0,500}M15 19l-7-7 7-7/.test(hubModals), 'Account close is the back chevron');
assert(!/id="account-modal-close"[\s\S]{0,300}>\s*Back\s*</.test(hubModals), 'Account close is not labelled Back');
assert(hubModals.includes('Create with email') && hubModals.includes('Reset your password'), 'account guest screens keep create-first and reset');
assert(admin.includes('id="fb-filter-done"'), 'feedback filter has Done to close the popover');
assert(admin.includes("e.stopPropagation();\n            }, true)"), 'feedback filter outside click does not close Dev Hub');
assert(hubModals.includes('id="account-reset-send-btn"') && hubModals.includes('id="account-goto-create"'), 'reset and create are their own steps');
assert(hubModals.includes('data-account-screen="create"'), 'account opens on the create account screen');
assert(hubModals.indexOf('id="account-google-btn"') < hubModals.indexOf('id="account-email-signup-btn"'), 'Google sits above email create');
assert(hubModals.includes('id="account-scroll-fade"'), 'account sheet shows a bottom scroll fade');
assert(!/id="account-modal-close"[^>]*>\s*Done\s*</.test(hubModals), 'Account close is not labelled Done');
assert(!/<h3[^>]*>Account<\/h3>/.test(hubModals), 'Account overlay has no large Account title');
assert(hubModals.includes('placeholder="Email or WhatsApp for a reply"'), 'Hub contact placeholder is the shorter line');
assert(hubModals.includes('id="messages-thread-contact-toggle"'), 'Hub contact sits in a row above the message');
assert(hubModals.includes('padding-bottom: max(0.75rem, var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px)));'), 'Hub composer sits on the bottom edge');
assert(ROUTES['pta-pien'].colorClass === 'text-[#937e3b]', 'Pienaarspoort uses the Rissik to Hartbeesspruit olive');
assert(ROUTES['pta-dewildt'].colorClass === 'text-[#f58220]' && ROUTES['pta-mabopane'].colorClass === 'text-[#f58220]' && ROUTES['mab-belle'].colorClass === 'text-[#f58220]', 'De Wildt, Mabopane, and Belle Ombre share the orange north line');
assert(ROUTES['herc-koed'].colorClass === 'text-[#ec008c]', 'Hercules to Koedoespoort uses the Capital Park pink line');
assert(ROUTES['pta-saul'].colorClass === 'text-[#00b9f1]', 'Saulsville uses the light blue line');
assert(ROUTES['jhb-rand'].colorClass === 'text-[#00a651]', 'Randfontein uses the green line');
assert(ROUTES['jhb-soweto'].colorClass === 'text-[#a9cf41]', 'Naledi to Merafe uses the light green line');
assert(ROUTES['jhb-midway'].colorClass === 'text-[#036630]', 'Lenz uses the dark green line');
assert(ROUTES['germ-kwesine'].colorClass === 'text-[#ed262e]' && ROUTES['jhb-germiston'].colorClass === 'text-[#ed262e]', 'Kwesine and Germiston use the red line');
assert(ROUTES['pta-irene'].colorClass === 'text-[#0071bb]' && ROUTES['pta-kempton'].colorClass === 'text-[#0071bb]' && ROUTES['germ-leralla'].colorClass === 'text-[#0071bb]', 'Irene, Kempton Park, and Leralla use the blue line');
assert(ROUTES['ct-malm'].colorClass === 'text-[#a6ce38]', 'Malmesbury uses the lime Worcester line');
assert(ROUTES['ct-simon'].colorClass === 'text-[#ee1a24]', 'Simon\'s Town uses the Southern red line');
assert(ROUTES['ct-flats'].colorClass === 'text-[#8f5644]', 'Retreat uses the Cape Flats brown line');
assert(ROUTES['ct-chrishani'].colorClass === 'text-[#00b9f3]' && ROUTES['ct-kapteinsklip'].colorClass === 'text-[#00b9f3]' && ROUTES['ct-nolu'].colorClass === 'text-[#00b9f3]', 'Chris Hani, Kapteinsklip, and Nolungile use the Central cyan line');
assert(ROUTES['ct-bellv'].colorClass === 'text-[#00a650]' && ROUTES['ct-well'].colorClass === 'text-[#00a650]' && ROUTES['ct-strnd'].colorClass === 'text-[#00a650]' && ROUTES['eerst-dtoit'].colorClass === 'text-[#00a650]', 'Bellville, Wellington, Strand, and Du Toit use the Northern green line');
assert(ROUTES['kzn-umlazi'].colorClass === 'text-[#ee2f33]' && ROUTES['kzn-bridgecity'].colorClass === 'text-[#ee2f33]', 'Umlazi and Bridge City use the kwaMashu red line');
assert(ROUTES['kzn-winklespruit'].colorClass === 'text-[#2d88c7]', 'Winklespruit uses the South Coast blue line');
assert(ROUTES['kzn-crossmoor'].colorClass === 'text-[#fad561]', 'Crossmoor uses the yellow line');
assert(ROUTES['kzn-catoridge'].colorClass === 'text-[#0abcf2]', 'Cato Ridge uses the New Main cyan line');
assert(ROUTES['kzn-pinetown'].colorClass === 'text-[#6f2729]', 'Pinetown uses the Old Main maroon line');
assert(ROUTES['ec-berlin'].colorClass === 'text-[#f5821f]', 'Berlin uses the orange line');
{
    const mapApp = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
    Object.values(ROUTES).forEach((route) => {
        if (!route.isActive) return;
        const hex = String(route.colorClass).match(/#([0-9a-fA-F]{6})/);
        assert(hex, `${route.id} colour is a map hex`);
        assert(mapApp.includes(`'${route.colorClass}': '#${hex[1]}'`), `${route.id} GPS line uses ${route.colorClass}`);
        const swatch = lineSwatchClass(route.colorClass, 'bg');
        assert(swatch === `bg-[#${hex[1]}]`, `${route.id} route stripe uses ${swatch}`);
    });
    assert(mapApp.includes('function routeLineColor(colorClass)'), 'GPS lines resolve colour from the route class');
    assert(mapApp.includes('color: routeLineColor(route.colorClass)'), 'drawn GPS lines use routeLineColor');
    assert(mapApp.includes('/#([0-9a-fA-F]{6})\\b/i'), 'GPS colour falls back to the hex inside colorClass');
    assert(mapApp.includes("color: '#00a650'"), 'Maitland to Mutual uses the Northern green line');
}
assert(!hubModals.includes('#messages-thread-form {\n    flex-shrink: 0;\n    background: transparent;\n    border-top: 0;\n    padding-bottom: calc(var(--nt-nav-h'), 'Hub composer does not reserve a bar-sized gap');
assert(hubModals.includes('id="messages-thread-input" rows="2"'), 'Hub message box starts at two rows');
assert(/id="messages-thread-close"[\s\S]{0,400}M15 19l-7-7 7-7/.test(hubModals), 'Feedback Hub close is the back chevron');
assert(hubModals.includes('id="schedule-day-modal"') && hubModals.includes('id="schedule-day-body"'), 'the day line opens its own schedule note');
assert(!hubModals.includes('Email or WhatsApp if you want a reply'), 'Hub contact placeholder is not the long iOS-clipping line');
assert(hubModals.includes('id="messages-thread-contact-row"') && hubModals.includes('min-w-0'), 'Hub contact row can shrink without changing input font-size');
assert(hubModals.includes('id="account-delete-type"'), 'delete confirm requires typing DELETE');
assert(hubModals.includes('id="account-badge-how-sheet"') && hubModals.includes('id="account-badge-how-close"'), 'badge how-to sheet exists');
assert(
    hubModals.indexOf('id="account-modal-display-name"') < hubModals.indexOf('id="account-points-btn"')
    && hubModals.indexOf('id="account-points-btn"') < hubModals.indexOf('id="account-passenger-type-btn"')
    && hubModals.indexOf('id="account-passenger-type-btn"') < hubModals.indexOf('id="account-open-notifications"')
    && hubModals.indexOf('id="account-open-notifications"') < hubModals.indexOf('id="account-open-data"')
    && hubModals.indexOf('id="account-open-data"') < hubModals.indexOf('id="account-open-appearance"')
    && hubModals.indexOf('id="account-open-appearance"') < hubModals.indexOf('id="account-haptics-slot"')
    && hubModals.indexOf('id="account-haptics-slot"') < hubModals.indexOf('id="account-signout-btn"')
    && hubModals.indexOf('id="account-signout-btn"') < hubModals.indexOf('id="account-reset-phone-btn"')
    && hubModals.indexOf('id="account-reset-phone-btn"') < hubModals.indexOf('id="account-delete-btn"')
    && hubModals.indexOf('id="account-delete-btn"') < hubModals.indexOf('id="account-profile-panel"')
    && hubModals.indexOf('id="account-profile-panel"') < hubModals.indexOf('id="account-settings-host"'),
    'signed-in Account is a hub: identity, points, passenger type, settings, then account actions',
);
assert(
    hubModals.indexOf('id="account-signout-btn"') < hubModals.indexOf('id="account-reset-phone-btn"')
    && hubModals.indexOf('id="account-reset-phone-btn"') < hubModals.indexOf('id="account-delete-btn"')
    && hubModals.indexOf('id="account-delete-btn"') < hubModals.indexOf('id="account-profile-panel"'),
    'Sign out and Reset this App sit at the bottom of the hub, after the quick tiles',
);
assert(hubModals.includes('id="account-danger-actions"') && hubModals.includes('Clears saved routes and settings on this phone'), 'Reset this App is its own row with a short explanation');
assert(!hubModals.includes('min-[360px]:grid-cols-2'), 'Sign out and Reset are stacked rows, not side by side');
assert(hubModals.includes('?from=account'), 'Account legal links return with from=account');
assert(hubModals.includes('account-points-panel'), 'points details live inside Account');
assert(
    hubModals.indexOf('id="account-points-sheet"') < hubModals.indexOf('id="account-marks-community"')
    && hubModals.indexOf('id="account-marks-community"') < hubModals.indexOf('id="account-points-panel"'),
    'Community level switch and the breakdown live in the points sheet',
);
assert(
    hubModals.indexOf('id="account-profile-panel"') < hubModals.indexOf('id="account-profile-legal"')
    && hubModals.indexOf('id="account-profile-legal"') < hubModals.indexOf('id="account-profile-joined"')
    && hubModals.indexOf('id="account-profile-joined"') < hubModals.indexOf('id="account-edit-display-name"')
    && hubModals.indexOf('id="account-edit-display-name"') < hubModals.indexOf('id="account-picture-modes"')
    && hubModals.indexOf('id="account-picture-modes"') < hubModals.indexOf('id="account-save-display-name"')
    && hubModals.indexOf('id="account-signout-btn"') < hubModals.indexOf('id="account-profile-panel"'),
    'Edit profile holds the full name, alias, picture choices, and Save. Sign out stays on the hub',
);
assert(
    hubModals.indexOf('>Picture</p>') < hubModals.indexOf('Used on the Community tab.')
    && hubModals.indexOf('Used on the Community tab.') < hubModals.indexOf('id="account-picture-modes"')
    && hubModals.indexOf('id="account-profile-joined"') < hubModals.indexOf('Used on the Community tab.'),
    'the Community picture note sits under Picture, next to the choices',
);
assert(readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8').includes("traceFault('Admin panel fault'"), 'an admin panel fault is written in plain words');
assert(!accountJs.includes("insertAdjacentElement('afterend'"), 'points panel stays in the tall sheet');
assert(accountJs.includes("openSmoothModal('profile-modal')"), 'passenger type opens the profile modal on the account back stack');
assert(accountJs.includes('#account-points') && accountJs.includes('history.pushState({ accountSheet: id }'), 'account sheets push their own history entry');
assert(accountJs.includes('Trip details were not saved for this share.'), 'a share without stored stations does not fall back to the earn blurb');
assert(accountJs.includes('contributionDetailLines'), 'share sheets use the stored trip lines');
assert(accountJs.includes('resolveAuthPhotoURL') && accountJs.includes('providerData'), 'account photo falls back to the provider picture');
assert(accountJs.includes('setShowMarksInCommunity'), 'level switch saves on its own');
assert(accountJs.includes("cluster.classList.toggle('hidden', signed && hosted)"), 'sidenav Passenger Type hides only while hosted for a signed-in user');
assert(accountJs.includes('setShowPhotoInAlerts') && accountJs.includes("window.showToast('Saved', 'success')"), 'Save writes the alias and the picture together');
assert(hubModals.includes('id="account-points-value"') && !hubModals.includes('id="account-name-marks"'), 'points sit on the Points card');
assert(hubModals.includes('id="account-modal-route"') && accountJs.includes('lastRouteId'), 'the hub shows this session route, then the stored route');
assert(hubModals.includes('id="reports-feed-modal"'), 'VIEW opens a commuter reports list');
assert(hubModals.includes('id="reports-feed-list"'), 'reports list has a feed host');
assert(hubModals.includes('items-end justify-center p-0'), 'reports sheet docks to the bottom');
assert(hubModals.includes('h-[min(88dvh,100%)]'), 'reports sheet occupies viewport height');
assert(!/id="reports-feed-modal"[\s\S]{0,400}scale-95/.test(hubModals), 'reports sheet does not scale-float off the bottom');
assert(delayReports.includes('<details class="group'), 'commuter reports list is an accordion');
assert(delayReports.includes('Expired Reports'), 'stale same-day reports sit under Expired Reports');
assert(delayReports.includes('isAfterReportCurfew'), 'reports hide at 23:59');
assert(delayReports.includes('routeHasNoScheduledTrains'), 'reporting is blocked when there is no timetable');
assert(delayReports.includes('WEEKDAY_REPORT_MAX_AGE_MS = 60 * 60 * 1000'), 'weekday reports expire after one hour');
assert(delayReports.includes('isReportStillLive'), 'stale and past-time reports are filtered');
assert(trainGhosts.includes('TRACKING_WINDOW_SEC = 45 * 60'), 'tracking window is 45 minutes');
assert(hubModals.includes('No trains in the next 45 minutes'), 'nearby empty copy matches the 45-minute window');
assert(!hubModals.includes('id="network-slow-confirm-modal"'), 'Check for Updates has no slow-network confirm');
assert(hubModals.includes('id="cache-clear-modal"'), 'Check for Updates has a confirm popup');
assert(hubModals.includes('This downloads the latest app onto this phone, then restarts Next Train.'), 'Check for Updates confirm explains the restart');
assert(hubModals.includes('Your pinned route stays.'), 'Check for Updates confirm says the pinned route stays');
assert(!hubModals.includes('the look goes back to Classic light'), 'Check for Updates confirm does not reset the look to Classic light');
assert(!hubModals.includes('stuck copy'), 'Check for Updates does not mention stuck copy');
assert(!hubModals.includes('Your network seems slow. Are you sure?'), 'slow-network confirm is not offered');
assert(hubModals.includes('id="nt-admin-publish-train"'), 'admin nearby sheet can publish a test train');
    assert(hubModals.includes('Share on the map as this train'), 'admin publish button copy is Share on the map as this train');
{
    const mapTab = readFileSync(new URL('../src/lib/map-tab.js', import.meta.url), 'utf8');
    const mapView = readFileSync(new URL('../src/components/MapView.astro', import.meta.url), 'utf8');
    const mapApp = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
    const mapPage = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
    const ridePings = readFileSync(new URL('../src/lib/ride-pings.js', import.meta.url), 'utf8');
    const gpsFreshness = readFileSync(new URL('../src/lib/gps-freshness.js', import.meta.url), 'utf8');
    const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
    assert(mapView.includes('id="map-tab-stop-btn"'), 'Map tab has Stop sharing');
    assert(mapView.includes('id="map-tracking-share"'), 'tracking card has a share control');
    assert(mapView.includes('id="map-tracking-locate"'), 'tracking pill can centre on the train');
    assert(mapView.includes('id="map-tracking-toggle"'), 'tracking card can pause or restart');
    assert(mapView.includes('id="map-tracking-refresh"'), 'sender tracking card has Refresh GPS');
    assert(mapTab.includes('refreshRideShareGps'), 'Refresh GPS pushes a new location ping');
    assert(mapView.includes('id="map-tracking-restore-open"'), 'tracking pill opens the card from its position');
    assert(mapTab.includes('ENFORCE_LIVE_SHARE_VET = true'), 'live-share GPS vet is enforced');
    assert(mapTab.includes("'nearby_modal'"), 'Trains near you still starts a share');
    assert(mapTab.includes('skipVolunteer: true'), 'nearby / map join skip the volunteer sheet');
    assert(mapApp.includes('nt-live-train-glyph--mine'), 'map train glyph has a mine state');
    assert(mapApp.includes('nt-live-train-glyph--paused'), 'map train glyph has a paused GPS state');
    assert(mapApp.includes('nt-live-train-glyph--compact'), 'map train glyph shrinks when zoomed out');
    assert(mapApp.includes('nt-live-train-num'), 'map train capsule shows the train number');
    assert(mapApp.includes('nt-live-train-oval'), 'map train glyph is two merged ovals');
    assert(mapApp.includes('style="transform:rotate('), 'map train capsule rotates with bearing');
    assert(mapApp.includes('railOvalYawDeg'), 'map train capsule yaws long-axis along the rail');
    assert(mapApp.includes('watchPosition'), 'map location uses watchPosition');
    assert(mapTab.includes('acquireGeoWatch'), 'map tab acquires the fused geo watch');
    assert(ridePings.includes('pauseRideShare'), 'sharer can pause from the card');
    assert(ridePings.includes('resumeRideShare'), 'sharer can restart a paused share');
    assert(ridePings.includes("pauseReason === 'user'"), 'user pause does not auto-resume');
    assert(mapTab.includes('stopRidePingsListener'), 'leaving Map drops the ride_pings listener');
    assert(ridePings.includes('visibilityState === \'hidden\''), 'a hidden app does not keep uploading a share');
    assert(ridePings.includes('maybeDeleteStaleOwnPing'), 'an expired share row is removed from the snapshot already in hand');
    assert(ridePings.includes('The corridor listener stays off the home board'), 'the home board does not subscribe to live shares');
    assert(mapTab.includes('parentElement'), 'tracking pill drag is relative to the map pane');
    assert(mapTab.includes('nt-map-resume-share'), 'tracking card can restart a paused share');
    assert(mapView.includes('id="map-tracking-toward"'), 'tracking card keeps toward slot');
    assert(mapTab.includes('trainHeadboardTitle'), 'tracking card title is dest Train id');
    assert(mapTab.includes('bindTrackingCardDrag'), 'tracking card pulls down to hide');
    assert(mapTab.includes('resetTrackingCardDock'), 'tracking card stays docked at the bottom');
    assert(mapTab.includes('applyTrackingCardPos'), 'tracking card opens docked, not from a saved spot');
    assert(mapTab.includes('positionTrackingCardFromPill'), 'tracking card opens from the green pill');
    assert(mapView.includes('id="map-tracking-dest"'), 'tracking card destination is off the title row');
    assert(mapView.includes('id="map-tracking-card-drag"'), 'tracking card header is the drag handle');
    assert(mapTab.includes('trustedDisplaySpeedMps'), 'tracking card speed uses refined GPS not jitter');
    assert(mapApp.includes('nt-live-train-ring'), 'map train has a pulse ring around the oval');
    assert(mapApp.includes('applyShareHidesUserDot'), 'sharing a train hides the GPS pulse');
    assert(!mapApp.includes('liveTrainShareLine'), 'map glyph does not print You’re sharing');
    assert(mapTab.includes('nt-map-open-timetable'), 'tracking card can open the train timetable');
    assert(mapApp.includes("z < 11"), 'map train glyph is compact below zoom 11');
    assert(mapApp.includes('nt-live-train-wrap--far'), 'zoomed-out train glyph has a far size');
    assert(mapApp.includes('bearingsOppose'), 'opposite trains offset off the same rail');
    assert(mapApp.includes('nt-station-callout'), 'station names move aside of a covering train');
    assert(mapTab.includes('bindTrackingRestoreDrag'), 'tracking chip can be moved around the map');
    assert(ridePings.includes("title: 'Have you left this train?'"), 'share asks after walking off the last station');
    assert(mapPage.includes('__ntFullscreenMapTab'), 'map fullscreen button does not open the basic network map');
    assert(!mapPage.includes('__ntOpenNetworkMapSheet()'), 'map fullscreen no longer opens the sidenav network map');
    assert(mapPage.includes('nt-live-train-halo'), 'map train ring animation is slow and faint');
    assert(mapPage.includes('overflow: visible'), 'leaflet icon does not clip the pulse');
    assert(mapPage.includes('nt-live-train-num'), 'map page styles the train number');
    assert(gpsFreshness.includes('RIDE_INTERPOLATION_MAX_MS = 18 * 1000'), 'interpolation caps at 18 seconds');
    assert(gpsFreshness.includes('RIDE_GPS_STALE_MS = RIDE_INTERPOLATION_MAX_MS'), 'GPS stale window matches the 18 second interpolation cap');
    assert(ridePings.includes('RIDE_SHARE_IDLE_MS = 10 * 60 * 1000'), 'share stops after 10 minutes idle');
    assert(ridePings.includes('RIDE_GPS_STALE_MS'), 'GPS stale window is exported');
    assert(ridePings.includes('ONBOARD_FAST_PING_MS = 5 * 1000'), 'a moving train publishes every 5 seconds');
    assert(ridePings.includes('ONBOARD_STATIONARY_PING_MS = 8 * 1000'), 'a parked train publishes every 8 seconds');
    assert(ridePings.includes('armRidePingOnDisconnect'), 'sharer cancels a leftover onDisconnect delete');
    assert(ridePings.includes('must not delete the ping'), 'a dropped socket must not delete the live share');
    assert(!ridePings.includes('od.remove()'), 'ride pings are not removed on disconnect');
    assert(!ridePings.includes("() => stopRidePingsListener(routeId)"), 'a listener error does not unsubscribe');
    assert(!ridePings.includes("queueOnboardPause('offline')"), 'a false offline flag does not pause the share');
    assert(ridePings.includes('STATIONARY_AUTO_STOP_MS'), 'prolonged stationary sharing auto-stops');
    assert(ridePings.includes('startBackgroundTicker(') && ridePings.includes('ONBOARD_LOOP_TICK_MS'), 'onboard loop ticks from a Web Worker so background throttling cannot starve it');
    assert(ridePings.includes('SHARE_PROMPT_TIMEOUT_MS = 90 * 1000'), 'unanswered share prompts stop the share after 90 seconds');
    assert(ridePings.includes("title: 'Is the train moving?'") && ridePings.includes("id: 'stuck'") && ridePings.includes("id: 'cancelled'"), 'a parked sharer can mark the train stuck or cancelled');
    assert(ridePings.includes('shareEligibilityForTrain'), 'shares are limited to today’s timetable, the 45 min window and unbanned trains');
    assert(ridePings.includes("ride_votes/") && ridePings.includes('rideVoteTally'), 'riders vote on a share and heavily downvoted shares are suppressed');
    assert(mapView.includes('id="map-tracking-votes"') && mapView.includes('id="map-tracking-vote-up"'), 'tracking card has thumbs up / down for other riders');
    assert(mapView.includes('id="map-tracking-reason"') && mapView.includes('id="map-tracking-timing"'), 'tracking card explains a pause and shows early / late');
    assert(mapTab.includes('SPEED_ALERT_KMH = 65'), 'speed above 65 km/h paints red');
    assert(mapTab.includes('trackingLastSeenLine'), 'last seen says at or approaching honestly');
    assert(mapApp.includes('RIDE_BACK_JITTER_M') && mapApp.includes('rideTravelDirAlongPath'), 'receivers hold the glyph on small backward jitter and never flip the nose from glide direction');
    assert(!mapApp.includes('travelDir < 0'), 'glide direction no longer flips the train glyph');
    assert(mapApp.includes('RIDE_INTERPOLATION_MAX_MS = 18000'), 'map glide matches the 18 second cap');
    assert(mapApp.includes('applyRideTrainStalePause'), 'listeners grey the train when GPS goes stale locally');
    assert(mapTab.includes('RIDE_GPS_STALE_MS'), 'tracking card uses the shared GPS stale window');
    assert(ridePings.includes('compactPingsForMap'), 'map pings are compacted per train');
    assert(ridePings.includes('snapToRail'), 'compact pings snap to rails before averaging');
    assert(ridePings.includes('RIDE_OFFTRACK_GRACE_MS = 3 * 60 * 1000'), 'off-track train share has a 3 minute grace');
    assert(ridePings.includes('offTrackShareDecision'), 'off-track pause vs drop is a named decision');
    assert(ridePings.includes("title: 'Still on this train?'"), 'off-track and direction mismatch ask before stopping');
    assert(ridePings.includes('offTrackStayUntil'), 'still-on-it snoozes another off-track drop');
    assert(ridePings.includes("decision === 'drop_far' || decision === 'drop_grace'"), 'off-path pause ticks do not open the sheet');
    assert(mapApp.includes('readableTrainLabelDeg'), 'train number uses a dedicated readable rail angle');
    assert(mapApp.includes('labelCounterYaw'), 'nested train number counter-rotates to stay within 90 degrees');
    assert(!renderer.includes('nt-live-train-pulse'), 'live board has no sharing dots');
    const timetableGrid = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
    assert(!timetableGrid.includes('paintLiveTrainDots'), 'full timetable grid has no sharing dots');
    assert(timetableGrid.includes('schedulesBelongToRoute'), 'full timetable refuses the previous corridor sheet');
    assert(timetableGrid.includes('bindGridScheduleRouteRefresh'), 'open timetable refreshes when the matching route bundle lands');
    const utilsJs = readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8');
    assert(utilsJs.includes('export function schedulesBelongToRoute'), 'schedule bundles can be tagged to a route');
    const logicJs = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
    assert(logicJs.includes('_routeId: route.id'), 'parsed schedules carry the corridor id');
    const liveBoardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
    assert(liveBoardUi.includes('schedulesBelongToRoute($schedules.get(), routeId)'), 'route change clears mismatched schedule slots');
    assert(mapTab.includes('hasRidePingsListener'), 'map prefers the live listener over REST');
    assert(mapTab.includes('isMapTabFullscreen()'), 'map fullscreen can exit when already full');
    assert(mapView.includes('allow="geolocation; fullscreen"'), 'map iframe allows fullscreen');
    assert(mapPage.includes('data-map-fs-icon="minimize"'), 'fullscreen control becomes minimize');
    assert(mapTab.includes('PINGS_POLL_MS = 8 * 1000'), 'map REST poll is slower when the listener is down');
    assert(mapTab.includes('allowRest'), 'map skips REST while the ride_pings listener is live');
    assert(mapView.includes('Stop sharing'), 'tracking card can stop sharing');
    assert(ridePings.includes('Stop the other share'), 'second device is offered a stop');
    assert(ridePings.includes('appendRideShareLog'), 'share start/stop writes a log');
    assert(ridePings.includes("action: 'session'"), 'share log writes a session node');
    assert(ridePings.includes('nt_ride_share_session'), 'share session id is kept until stop');
    assert(adminJs.includes('setupRideShareManager'), 'admin has a live sharing panel');
    assert(adminJs.includes('live-share-panel'), 'live sharing panel id');
    assert(adminJs.includes('data-ls-region'), 'live sharing panel has region tabs');
    assert(adminJs.includes('groupRideShareLogs'), 'live sharing groups start/stop into sessions');
    assert(adminJs.includes('data-ls-session'), 'share sessions are expandable');
    assert(adminJs.includes('nt-ls-live-dot'), 'live now cards have a GPS pulse');
    assert(adminJs.includes('openAdminChangelogLookup'), 'admin can look up build notes');
    assert(adminJs.includes('admin-changelog-header-btn'), 'System Health has a build notes accordion');
    const featuresJs = readFileSync(new URL('../src/lib/features.js', import.meta.url), 'utf8');
    assert(/export function relaxLiveShareGuards\(\) \{\s*return false;\s*\}/.test(featuresJs), 'lab does not skip live-share GPS guards');
    const ghostsJs = readFileSync(new URL('../src/lib/train-ghosts.js', import.meta.url), 'utf8');
    assert(ghostsJs.includes('journeyHeadingDeg'), 'vet compares heading to the journey');
    assert(ghostsJs.includes('if (!Number.isFinite(userHeading) || !Number.isFinite(ghostHeading)) return false'), 'missing heading is not a match');
    const hubJs = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
    assert(hubJs.includes("performHardCacheClear('check_updates', {"), 'Check for Updates restarts when online');
    const liveBoard = readFileSync(new URL('../src/components/LiveBoard.astro', import.meta.url), 'utf8');
    assert(!liveBoard.includes('id="nt-timetable-live-dot"'), 'VIEW FULL TIMETABLE has no live dot');
    const marksJs = readFileSync(new URL('../src/lib/rider-marks.js', import.meta.url), 'utf8');
    assert(marksJs.includes('hydrateRemoteMarks({ persist = false }'), 'sign-in can force-upload merged marks');
    assert(marksJs.includes('export function marksStorageKey'), 'rider marks are keyed per uid');
    assert(marksJs.includes('ntRiderMarksV1:{uid}') || marksJs.includes('`${STORAGE_KEY}:${uid}`'), 'signed-in marks use ntRiderMarksV1:{uid}');
    assert(marksJs.includes('export function switchMarksAccount'), 'account switch loads that uid only');
    const accountJs = readFileSync(new URL('../src/lib/account.js', import.meta.url), 'utf8');
    assert(accountJs.includes("hydrateRemoteMarks({ persist: true })"), 'sign-in hydrates that uid from users/{uid}/marks');
    assert(accountJs.includes('switchMarksAccount(user.uid)'), 'sign-in drops the previous account points immediately');
    assert(accountJs.includes('updateAccountDisplayName'), 'signed-in users can save a display name');
    assert(accountJs.includes('Look updated from your account.'), 'sign-in toasts when the saved look actually changes');
    assert(hubModals.includes('id="account-edit-display-name"') && hubModals.includes('id="account-save-display-name"'), 'Account has a display name field');
    const adminCl = readFileSync(new URL('../src/lib/admin-changelog.js', import.meta.url), 'utf8');
    assert(adminCl.includes('ADMIN_CHANGELOG'), 'operator build notes exist');
    assert(adminCl.includes(`'${APP_VERSION}'`), `ADMIN_CHANGELOG must include ${APP_VERSION}`);
    assert(adminCl.includes('CHANGELOG_DATA'), 'build notes fall back to What’s New');
    assert(adminCl.includes('listAdminChangelogVersions'), 'build notes list merges What’s New versions');
    assert(adminJs.includes('ntAdminSecureEscape'), 'build notes escape helper is in scope');
}
assert(hubModals.includes('id="account-session-actions"'), 'delete account stays in the session block');
{
    const uiJs = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(uiJs.includes('__ntAccountSheetOnPop'), 'back closes the top account sheet before the account modal');
    assert(uiJs.includes("hashNow === '#sidenav'"), 'back from Account leaves Options open');
}
assert(
    hubModals.indexOf('id="account-signout-btn"') < hubModals.indexOf('id="account-delete-btn"')
    && hubModals.indexOf('id="account-reset-phone-btn"') < hubModals.indexOf('id="account-delete-btn"')
    && hubModals.indexOf('id="account-delete-btn"') < hubModals.indexOf('id="account-settings-host"'),
    'Sign out, Reset, and Delete stay on the hub, with Delete last and above the settings host',
);
assert(!/id="account-signout-btn"[^>]*text-center/.test(hubModals), 'Sign out is not a centered bottom bar');
assert(
    hubModals.indexOf('terms.html') < hubModals.indexOf('id="account-signout-btn"')
    && hubModals.indexOf('privacy.html') < hubModals.indexOf('id="account-signout-btn"'),
    'Terms and Privacy are About rows above Sign out',
);
assert(hubModals.includes('id="account-open-notifications"') && hubModals.includes('id="account-notifications-slot"'), 'Notifications open their own page');
assert(hubModals.includes('id="account-open-data"') && hubModals.includes('data-account-view="data"') && hubModals.includes('Data saving starts off'), 'Data saving opens its own page and starts off');
assert(hubModals.includes('id="account-open-appearance"') && hubModals.includes('id="account-appearance-slot"'), 'Appearance opens its own page');
assert(!hubModals.includes('Changes save as you switch. No Save button needed.'), 'account pages do not explain that switches save themselves');
assert(accountJs.includes('#account-notifications') && accountJs.includes('#account-data') && accountJs.includes('#account-appearance') && accountJs.includes('#account-profile'), 'account inner pages push their own history entry');
assert(hubModals.includes('privacy.html') && hubModals.includes('terms.html') && hubModals.includes('Privacy Policy') && hubModals.includes('Terms of Use'), 'account footer links the public privacy and terms pages');
assert(!hubModals.includes('Bronze · 0 marks'), 'account uses points, not marks');
const riderMarks = readFileSync(new URL('../src/lib/rider-marks.js', import.meta.url), 'utf8');
assert(riderMarks.includes('PHOTO_PREF_KEY') && riderMarks.includes('showPhotoInAlerts'), 'photo pref defaults off');
assert(riderMarks.includes('isServiceDay') && riderMarks.includes('streak_5day'), 'service-day streaks include 3 and 5');
assert(riderMarks.includes("return `${tier.label} · ${state.points} ${pointsWord(state.points)}`"), 'rider label says points');
const layoutAds = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
assert(/#nt-ad-scroll-host \{\s*flex: 0 0 auto/.test(layoutAds), 'ad host does not flex-grow under filled tabs');

const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');
assert(agents.includes('No unsolicited changes'), 'agent instructions forbid unsolicited changes');
assert(agents.includes('Changelog is optional'), 'agent instructions allow shipping without changelog');
assert(agents.includes('no release notes'), 'agent instructions allow no release notes');

assert(routeAllowsDualHubOptions('pta-pien'), 'Pienaarspoort may list two hub options');
assert(!routeAllowsDualHubOptions('jhb-rand'), 'Randfontein does not get a dual hub list');
assert(!routeAllowsDualHubOptions('pta-kempton'), 'direct corridors do not get a dual hub list');
{
    const journey = {
        train1: { terminationStation: 'NEW HUB STATION' },
        connection: {
            train: '1103',
            departureTime: '05:05:00',
            actualDestination: 'MAMELODI GARDENS STATION',
            connectionStation: 'NEW HUB STATION',
        },
        nextFullJourney: {
            train: '1105',
            departureTime: '05:45:00',
            actualDestination: 'PIENAARSPOORT STATION',
        },
    };
    assert(resolveTransferHubName(journey) === 'NEW HUB STATION', 'hub label follows the journey station, not a painted name');
    const pien = collectHubOnwardOptions(journey, 'pta-pien');
    assert(pien.length === 2 && pien[0].train === '1103' && pien[1].train === '1105', 'pta-pien keeps short-turn and terminus options');
    const rand = collectHubOnwardOptions(journey, 'jhb-rand');
    assert(rand.length === 1 && rand[0].train === '1103', 'other shuttle routes keep only the earliest onward train');
}
assert(shortenStationLabel('Mamelodi Gardens') === 'Mamelodi Gard', 'multi-word dest clips the last word first');
assert(shortenStationLabel('Pienaarspoort') === 'Pienaarsp', 'one-word dest drops the last four letters');
assert(fitStationLabel('Mamelodi Gardens', () => false) === 'Mamelodi Gardens', 'full dest stays when the row fits');
assert(fitStationLabel('Mamelodi Gardens', (s) => s === 'Mamelodi Gardens') === 'Mamelodi Gard', 'dest shortens only after a wrap');
assert(fitStationLabel('Pienaarspoort', (s) => s === 'Pienaarspoort') === 'Pienaarsp', 'one-word dest shortens only after a wrap');
assert(liveBoard.includes('routeAllowsDualHubOptions(routeId)'), 'findConnections only builds a second hub option on the allow-list');

const mapView = readFileSync(new URL('../src/components/MapView.astro', import.meta.url), 'utf8');
const mapPage = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
const mapTab = readFileSync(new URL('../src/lib/map-tab.js', import.meta.url), 'utf8');
assert(!mapView.includes('Loading network map'), 'Map tab overlay does not duplicate the iframe loader');
assert(mapPage.includes('Loading network…'), 'iframe keeps one loading heading');
assert(mapPage.includes('M9 19h8.5a3.5 3.5 0 0 0 0-7h-11') && !mapPage.includes('L15 7m0 13V7'), 'map loading mark is a route, not the broken folded map');
assert(!mapPage.includes('Loading Network...'), 'iframe heading is not Title Case Loading Network');
assert(mapTab.includes("map-tab-placeholder')?.classList.add('hidden')"), 'Map tab does not unhide a second loader');
assert(!mapTab.includes("map-tab-placeholder')?.classList.remove('hidden')"), 'Map tab never shows the outer loader');
assert(mapTab.includes('compareNearbyTrainLikelihood'), 'nearby modal ranks likely trains first');

assert(formatAccountDisplayName('Enock Leo Kazembe') === 'Enock LK', 'display name is first word plus remaining initials');
assert(formatAccountDisplayName('Enock') === 'Enock', 'single-word display name stays the first name');
assert(formatAccountDisplayName('Enock LK') === 'Enock LK', 'a saved short name is not abbreviated again');
assert(clampDisplayName('  Enock   LK  ') === 'Enock LK', 'custom display name is trimmed');
assert(refuseDisplayName('').ok === true, 'empty display name is allowed for Auth fallback');
assert(refuseDisplayName('https://spam.example').ok === false, 'display names that look like URLs are refused');
assert(refuseDisplayName('www.spam.com').ok === false, 'www display names are refused');
assert(refuseDisplayName('spam.example.com').ok === false, 'bare-domain display names are refused');
assert(refuseDisplayName('https://spam.example').message === DISPLAY_NAME_REFUSE_MSG, 'refused names toast Choose a different name.');
assert(refuseDisplayName('Sex').ok === false, 'Sex is refused as a display name');
assert(refuseDisplayName('sexy').ok === false, 'sexy is refused as a display name');
assert(refuseDisplayName('Enock').ok === true, 'ordinary first names are still allowed');
assert(refuseDisplayName('60').ok === false, 'a two-character display name is refused');
assert(refuseDisplayName('%^&').ok === false, 'a symbol-only display name is refused');
assert(refuseDisplayName('60').message === DISPLAY_NAME_MIN_MSG, 'short names explain the 3 character rule');
assert(displayNameMeetsMinimum('A1b') === true, 'three characters with a letter or number pass');
assert(accountJs.includes('askForADisplayName'), 'a new account with a short provider name is asked to choose one');
assert(accountJs.includes('displayNameMeetsMinimum(storedName)'), 'an existing short name is kept on later sign-in');
{
    const sidenav = readFileSync(new URL('../src/components/Sidenav.astro', import.meta.url), 'utf8');
    const accountPage = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
    assert(!sidenav.includes('Haptic feedback'), 'Options does not keep the haptic row');
    assert(accountPage.includes('Haptic feedback'), 'haptics row is labelled Haptic feedback');
    assert(!accountPage.includes('>Vibrations<'), 'haptics row is not labelled Vibrations');
    assert(accountPage.includes('id="settings-haptics-toggle"') && accountPage.includes('id="settings-haptics-checkbox"'), 'haptics toggle ids stay');
    assert(accountPage.indexOf('id="settings-haptics-toggle"') < accountPage.indexOf('id="settings-notify-toggle"'), 'Notifications sit after Haptic feedback');
    assert(accountPage.indexOf('id="settings-notify-toggle"') < accountPage.indexOf('id="account-notify-types"'), 'notification types sit under the master toggle');
    assert(!accountPage.includes('Coming later. These stay off.'), 'notification types are enabled');
    assert(accountPage.includes('data-notify-category="incidents"'), 'Incidents is a live notification type');
    assert(accountPage.includes('data-notify-category="delays"'), 'Delays is a live notification type');
    assert(accountPage.includes('id="account-passenger-type-btn"'), 'Passenger type stays on the Account page');
    assert(!sidenav.includes('Passenger type is used on the Community tab.'), 'Options does not keep the passenger type row');
    const chrome = readFileSync(new URL('../src/lib/admin-chrome.js', import.meta.url), 'utf8');
    assert(!chrome.includes('panel.insertBefore(cluster, themeChoice)'), 'Passenger Type is not parked back into Options');
    assert(!chrome.includes("getElementById('settings-theme-toggle')"), 'prefs no longer restack around the old Dark Mode row');
    const liveBoardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
    assert(liveBoardUi.includes('id="fare-confirm-note"'), 'Ticket Prices modal has fare-confirm-note');
    assert(liveBoardUi.includes('Shorter Trips may cost less. Confirm at station.'), 'Z2+ Ticket Prices note mentions shorter trips');
    assert(liveBoardUi.includes("zone === 'Z1'"), 'Z1 keeps the original confirm-at-station note');
    const hubJs = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
    assert(hubJs.includes('chatDeviceId'), 'Feedback Hub prefers the canonical oldest device');
    assert(hubJs.includes('ntChatGuestSince'), 'logout chat is a timestamp slice, not a new user id');
    assert(hubJs.includes('beginGuestChat'), 'logout starts a fresh admin chat on the same device');
    assert(hubJs.includes('mergeGuestChatIntoAccount'), 'sign-in merges the signed-out chat');
    assert(!/safeStorage\.setItem\(\s*['"]next_train_device_id['"]/.test(hubJs), 'logout chat does not replace the device id');
    const marksSrc = readFileSync(new URL('../src/lib/rider-marks.js', import.meta.url), 'utf8');
    assert(marksSrc.includes("requires: ['streak_3day']"), '5-day streak badge requires 3-day streak');
    assert(marksSrc.includes('min: 80'), 'Silver starts at 80 points');
    assert(marksSrc.includes('listContributionDays'), 'contributions group by day');
    assert(marksSrc.includes('formatContributionDate'), 'contribution dates use a fixed format');
    assert(!sidenav.includes('id="settings-theme-toggle"') && !sidenav.includes('id="settings-theme-checkbox"'), 'side nav has no separate Dark Mode switch');
    assert(accountPage.includes('data-account-theme="system"'), 'account appearance can follow the phone');
    assert(accountPage.includes('data-account-theme="light"') && accountPage.includes('data-account-theme="dark"'), 'account appearance keeps light and dark');
    const prefsSrc = readFileSync(new URL('../src/lib/prefs.js', import.meta.url), 'utf8');
    assert(prefsSrc.includes("theme === 'system'"), 'stored system theme is kept');
    assert(prefsSrc.includes('prefers-color-scheme: dark'), 'system theme reads the phone setting');
    const accountSrc = readFileSync(new URL('../src/lib/account.js', import.meta.url), 'utf8');
    assert(accountSrc.includes('formatContributionDate'), 'account list formats contribution dates');
    assert(accountSrc.includes('(+${item.points})'), 'event buttons carry their own points');
    assert(!accountSrc.includes('toLocaleDateString'), 'account contributions do not use locale dates');
    const hubModals = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
    assert(hubModals.includes('id="account-contrib-sheet"'), 'contribution details open in a sheet');
    assert(!hubModals.includes('#settings-theme-toggle'), 'account modal no longer hides a side-nav theme switch');
    assert(prefsSrc.includes("closest?.('[data-account-theme]')") && !prefsSrc.includes("data-account-settings') !== '1'"), 'Light, Dark, and System work in Options and in Account');
    assert(marksSrc.includes('badgeProgress'), 'badges expose fill progress');
    assert(marksSrc.includes('showMarksInCommunity'), 'Community level pref exists');
    assert(marksSrc.includes("el.id === 'settings-account-points'"), 'marks sync does not unhide Options points for guests');
    assert(pickCanonicalChatDeviceId({ usr_new_2000000000000: 2000000000000, usr_old_1000000000000: 1000000000000 }, 'usr_new_2000000000000') === 'usr_old_1000000000000', 'oldest linked device wins for inbox');
    assert(pickCanonicalChatDeviceId({ usr_a_2000000000000: true, usr_b_1000000000000: true }, 'usr_a_2000000000000') === 'usr_b_1000000000000', 'boolean deviceIds fall back to the usr_ epoch suffix');
    assert(pickCanonicalChatDeviceId({ usr_new_1700000000000: 1700000000000, usr_old_1600000000000: 1700000000000 }, 'usr_new_1700000000000') === 'usr_old_1600000000000', 'a later account-link stamp does not hide the older usr_ id');
    const uiJs = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
    assert(uiJs.includes('alert-image-lightbox'), 'alert image preview uses a dedicated overlay');
    assert(!/openLightbox[\s\S]*mapImg\.src\s*=/.test(uiJs), 'openLightbox must not assign #map-image');
    assert(uiJs.includes("FULL_SCREEN_OVERLAY_IDS = ['messages-thread-modal', 'dev-modal', 'account-modal']"), 'Account is a full-screen overlay so ads and board chrome stay covered');
    const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
    const appearance = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
    assert(layout.includes('font-size: max(16px, 1em) !important'), 'Layout keeps the iOS 16px input floor');
    assert(appearance.includes('font-size: max(16px, 1em) !important'), 'appearance.css keeps the iOS 16px input floor');
    assert(appearance.includes('.nt-scroll-hint') && appearance.includes('rgba(15, 23, 42, 0.18)'), 'board fade matches the timetable edge darkening');
    assert(logic.includes('export function initScrollHint'), 'board fade tracks whether more content is below');
    const plannerModals = readFileSync(new URL('../src/components/PlannerModals.astro', import.meta.url), 'utf8');
    assert(plannerModals.includes('id="alert-image-lightbox"') && plannerModals.includes('id="alert-image-lightbox-img"'), 'dedicated alert image lightbox markup exists');
    assert(plannerModals.includes('id="alert-image-lightbox-stage"'), 'alert preview zoom lives on a dedicated stage');
    assert(plannerModals.includes('id="alert-image-lightbox-close"') && plannerModals.indexOf('alert-image-lightbox-stage') < plannerModals.indexOf('alert-image-lightbox-close'), 'Close sits after the image stage');
    assert(plannerModals.includes('shrink-0') && plannerModals.includes('pb-[max(1rem,env(safe-area-inset-bottom))]'), 'Close stays in a bottom bar');
    assert(uiJs.includes('resolveLightboxDisplaySrc') && uiJs.includes('currentSrc'), 'full view reuses the already-decoded poster');
    assert(uiJs.includes('poster.currentSrc'), 'full view paints the feed poster URL first');
    assert(!uiJs.includes('snapshotDecodedImage'), 'full view does not canvas-snapshot the poster');
    assert(!uiJs.includes('toDataURL'), 'full view does not JPEG-encode on open');
    assert(!/img\.removeAttribute\('src'\);\s*img\.alt = 'Image Preview'/.test(uiJs), 'openLightbox does not clear src before showing');
    assert(!/closeLightbox[\s\S]*img\.removeAttribute\('src'\)/.test(uiJs), 'closeLightbox keeps the last poster in memory');
    assert(uiJs.includes('blockPageZoom') && uiJs.includes('gesturestart'), 'alert preview pinch does not zoom the Close chrome');
    const adsJs = readFileSync(new URL('../src/lib/clever-ads.js', import.meta.url), 'utf8');
    assert(adsJs.includes("'account-modal'"), 'ads cloak while Account is open');
}
assert(normalizeAdminChangelogKey('V9_09.11.2 · jhb-soweto') === 'V9_09.11.2', 'version chips strip the route suffix');
assert(normalizeAdminChangelogKey('V9_09.15.5 - extra') === 'V9_09.15.5', 'version chips strip ASCII hyphen suffixes');
{
    const hoisted = hoistAlertImagesFromHtml('<img src="https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg"><button><img src="https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg"></button>');
    assert(hoisted.urls.length === 1, `duplicate inbox imgs hoist to one src, got ${hoisted.urls.length}`);
    assert(!/<img/i.test(hoisted.body), 'hoist removes leftover img tags');
}

{
    const rect = { left: 0, right: 400, top: 0, bottom: 400 };
    const start = { scale: 1, x: 0, y: 0 };
    const gesture = pinchGestureStart(start, rect, { clientX: 250, clientY: 200 }, { clientX: 350, clientY: 200 });
    const zoomed = pinchGestureMove(gesture, { clientX: 200, clientY: 200 }, { clientX: 400, clientY: 200 }, 400, 400);
    const originX = 200;
    const contentX = gesture.contentX;
    const landed = originX + contentX * zoomed.scale + zoomed.x;
    assert(Math.abs(landed - 300) < 0.6, `pinch keeps the midpoint under the fingers, landed ${landed}`);
    assert(zoomed.scale > 1.4 && zoomed.scale < 2.2, `pinch scale follows the finger span, got ${zoomed.scale}`);
    const button = zoomAboutPoint(start, 300, 200, rect, 2, 400, 400);
    const buttonLanded = 200 + ((300 - 200 - 0) / 1) * button.scale + button.x;
    assert(Math.abs(buttonLanded - 300) < 0.6, 'a zoom control keeps the clicked point still');
    const mapJs = readFileSync(new URL('../src/lib/map-viewer.js', import.meta.url), 'utf8');
    assert(mapJs.includes("addEventListener('dblclick'"), 'desktop double click zooms the network map');
    assert(mapJs.includes('pinchGestureMove'), 'map pinch stays under the fingers');
    const mapModal = readFileSync(new URL('../src/components/PlannerModals.astro', import.meta.url), 'utf8');
    assert(mapModal.includes('<ZoomControls />') && mapModal.includes('id="map-container"'), 'the network map has desktop zoom controls');
    assert(!mapModal.includes('cursor-grab'), 'the map does not use a hand cursor before it is zoomed');
}
{
    // INP: the clock tick and board refreshes must not force layouts when
    // nothing on screen changed.
    assert(layout.includes('function recoverAppViewport(keepEnv)') && layout.includes('if (keepEnv !== true) cachedEnv = -1'), 'focusout keeps the cached safe-area inset (INP)');
    assert(layout.includes('setTimeout(function () { recoverAppViewport(true); }, 50)'), 'focusout recovers the viewport without re-probing the inset (INP)');
    assert(logic.includes('let headerDayFit = null') && logic.includes('last.width === el.scrollWidth'), 'day label fit is skipped while nothing changed (INP)');
    const dayFit = logic.match(/export function fitHeaderDayLabel\(\) \{([\s\S]*?)\n\}/)?.[1] || '';
    assert(dayFit.includes('for (let i = 0; i < 8; i++)'), 'day label fit stays at 8 search steps (INP)');
    const utilsSrc = readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8');
    assert(utilsSrc.includes('export function applyFittedLabels') && utilsSrc.includes('const fittedLabels = new WeakMap()'), 'label fits are batched and memoised (INP)');
}
{
    // INP: the uninvited Alerts auto-open waits for idle and a quiet second after a tap.
    const listeners = {};
    const hadWindow = 'window' in globalThis;
    const prevWindow = globalThis.window;
    globalThis.window = {
        _appStabilized: true,
        addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
        requestIdleCallback: (fn) => setTimeout(fn, 0),
    };
    const { whenIdleForAutoNotices } = await import('../src/lib/session-stability.js');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let quietOpened = 0;
    whenIdleForAutoNotices(() => { quietOpened = Date.now(); });
    await sleep(60);
    assert(quietOpened > 0, 'auto-open runs promptly on an idle phone (INP)');
    let tapOpened = 0;
    const tappedAt = Date.now();
    (listeners.pointerdown || []).forEach((fn) => fn());
    whenIdleForAutoNotices(() => { tapOpened = Date.now(); });
    await sleep(500);
    assert(tapOpened === 0, 'auto-open does not land under a fresh tap (INP)');
    await sleep(700);
    assert(tapOpened - tappedAt >= 950, 'auto-open waits a quiet second after the last tap (INP)');
    if (hadWindow) globalThis.window = prevWindow; else delete globalThis.window;
    const hubSrc = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
    const autoOpen = hubSrc.slice(hubSrc.indexOf('const autoNotice = pickAutoOpenNotice'), hubSrc.indexOf('const pushNotice ='));
    assert(autoOpen.includes('whenIdleForAutoNotices(() => {') && autoOpen.includes('canAutoOpenHomeNotices()'), 'critical auto-open waits for idle and still re-checks the home screen (INP)');
}
{
    // CLS: the board must not jump while the app boots.
    const bodyStart = layout.match(/<RecoveryLifeline \/>\s*<script is:inline>([\s\S]*?)<\/script>/)?.[1] || '';
    assert(bodyStart.includes("body.classList.add('nav-bottom')"), 'body has nav-bottom before the board parses (CLS)');
    assert(bodyStart.includes("localStorage.getItem('welcomeSeen') === 'true'") && bodyStart.includes("body.classList.add('chrome-compact')"), 'returning commuters get the compact header before the board parses (CLS)');
    const liveBoardMarkup = readFileSync(new URL('../src/components/LiveBoard.astro', import.meta.url), 'utf8');
    assert(!liveBoardMarkup.includes('min-h-[72px]'), 'board placeholders are not shorter than a departure card (CLS)');
    assert((liveBoardMarkup.match(/min-h-\[96px\]/g) || []).length >= 2, 'both board placeholders reserve the departure card height (CLS)');
}
if (failures.length) {
    console.error('verify-home-polish failed:');
    failures.forEach((f) => console.error(' -', f));
    process.exit(1);
}
console.log('verify-home-polish: ok');
