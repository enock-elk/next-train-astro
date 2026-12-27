/**
 * Operator brief. Built only when an operator opens it.
 * Counts come from logs the app already keeps. Google Analytics is not in here.
 * The written note is optional and must not invent a date the digest does not have.
 */
import { scheduleOverrideAppliesToday } from './schedule-override.js';
import { GRANTABLE_FEATURES } from './features.js';
import { HOLIDAY_NAMES, ROUTES, SATURDAY_PLACEHOLDER_ROUTES, SPECIAL_DATES } from './config.js';
import { CORRIDOR_INSIGHTS, SEO_INSIGHTS, displayRouteName, listSeoCorridors } from './seo-routes.js';

export const BRIEF_DISMISS_KEY = 'nt_operator_brief_hidden_day';
export const BRIEF_LOOKAHEAD_DAYS = 2;
const DIGEST_MAX = 12000;

const FEATURE_LABELS = Object.fromEntries(
    GRANTABLE_FEATURES.map((item) => [item.key, item.label])
);

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function scrubOperatorText(value, max = 500) {
    return String(value || '')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
        .replace(/\b(?:\+?27|0)\d[\d\s-]{7,}\d\b/g, '[phone]')
        .replace(/Bearer\s+\S+/gi, 'Bearer [token]')
        .replace(/eyJ[A-Za-z0-9_-]{20,}/g, '[token]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max);
}

function stripMarks(value) {
    return String(value || '')
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export function johannesburgClock(now = Date.now()) {
    const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    });
    const parts = Object.fromEntries(
        fmt.formatToParts(new Date(now)).map((part) => [part.type, part.value])
    );
    const year = Number(parts.year);
    const month = Number(parts.month);
    const day = Number(parts.day);
    return {
        year,
        month,
        day,
        weekday: parts.weekday,
        hour: Number(parts.hour),
        minute: Number(parts.minute),
        key: `${parts.year}-${parts.month}-${parts.day}`,
        label: new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Johannesburg',
            weekday: 'long',
            day: 'numeric',
            month: 'long',
        }).format(new Date(now)),
    };
}

function clockFromParts(year, month, day, hour = 12) {
    return johannesburgClock(Date.UTC(year, month - 1, day, hour - 2, 0, 0));
}

function addDays(clock, days) {
    return clockFromParts(clock.year, clock.month, clock.day + days, 12);
}

function sameDay(a, b) {
    return a.year === b.year && a.month === b.month && a.day === b.day;
}

function dayPhrase(clock, target) {
    if (sameDay(clock, target)) return 'Today';
    const tomorrow = addDays(clock, 1);
    if (sameDay(tomorrow, target)) return 'Tomorrow';
    return target.label;
}

function firstMonday(year, month) {
    for (let day = 1; day <= 7; day += 1) {
        const clock = clockFromParts(year, month, day, 12);
        if (clock.weekday === 'Mon' && clock.month === month) return clock;
    }
    return clockFromParts(year, month, 1, 12);
}

function monthDayKey(clock) {
    return `${String(clock.month).padStart(2, '0')}-${String(clock.day).padStart(2, '0')}`;
}

export function greetingForHour(hour) {
    const n = Number(hour);
    if (n < 5) return 'Night brief';
    if (n < 12) return 'Morning brief';
    if (n < 17) return 'Afternoon brief';
    if (n < 22) return 'Evening brief';
    return 'Night brief';
}

/**
 * Sky behind the brief. Johannesburg hour, same bands as the greeting.
 * Afternoon is a bright blue sky with a sun, the way a weather card looks after noon.
 */
export function briefSky(hour) {
    const n = Number(hour);
    if (n >= 5 && n < 12) {
        return {
            name: 'morning',
            background: 'radial-gradient(circle at 84% 8%, #fff6d8 0 16px, rgba(255,246,216,0) 40px), linear-gradient(180deg, #7eb6ef 0%, #b7dcff 58%, #ffe3bf 100%)',
            ink: '#0f2744',
            muted: 'rgba(15,39,68,0.78)',
        };
    }
    if (n >= 12 && n < 17) {
        return {
            name: 'afternoon',
            background: 'radial-gradient(circle at 78% 12%, #fff7c2 0 18px, #ffe08a 7%, rgba(255,224,138,0) 20%), linear-gradient(180deg, #2f95ee 0%, #7ecbff 42%, #e5f5ff 74%, #fff3cc 100%)',
            ink: '#0b2744',
            muted: 'rgba(11,39,68,0.76)',
        };
    }
    if (n >= 17 && n < 22) {
        return {
            name: 'evening',
            background: 'radial-gradient(circle at 80% 18%, #ffd29a 0 14px, rgba(255,210,154,0) 36px), linear-gradient(180deg, #243e8a 0%, #c45c2a 62%, #f0b429 100%)',
            ink: '#fff7ed',
            muted: 'rgba(255,247,237,0.88)',
        };
    }
    return {
        name: 'night',
        background: 'linear-gradient(180deg, #071426 0%, #16325c 58%, #0c2344 100%)',
        ink: '#f8fafc',
        muted: 'rgba(226,232,240,0.86)',
    };
}

export function briefDismissed(storage, now = Date.now()) {
    try {
        return storage?.getItem(BRIEF_DISMISS_KEY) === johannesburgClock(now).key;
    } catch {
        return false;
    }
}

export function dismissBrief(storage, now = Date.now()) {
    try { storage?.setItem(BRIEF_DISMISS_KEY, johannesburgClock(now).key); } catch { /* ignore */ }
}

export function restoreBrief(storage) {
    try { storage?.removeItem(BRIEF_DISMISS_KEY); } catch { /* ignore */ }
}

const REGION_NAMES = {
    GP: 'Gauteng',
    WC: 'Western Cape',
    KZN: 'KwaZulu-Natal',
    EC: 'Eastern Cape',
};

/** Recurring rules already written on the route pages. Anchor must still be in the insight. */
const REGION_RULE_BITS = [
    { id: 'pta-kempton', anchor: 'Mondays or Fridays', line: 'Pretoria to Kempton Park: trains 0618 and 0619 do not run on Mondays or Fridays. They run Tuesday to Thursday so the Blue Train and Rovos Rail can pass.' },
    { id: 'pta-pien', anchor: 'peaks', line: 'Pretoria to Pienaarspoort: the peaks mix shuttle workings that turn at Koedoespoort with through trains. Off-peak is mostly Pretoria to Pienaarspoort the whole way. Some Mamelodi trains stop short at Mamelodi Gardens.' },
    { id: 'pta-dewildt', anchor: 'testing new sets', line: 'Pretoria to De Wildt: some off-peak trains are taken out when PRASA is testing new sets, so the middle of the day can be thinner than the weekday grid.' },
    { id: 'kzn-bridgecity', anchor: 'selected Wednesdays', line: 'Durban to Bridge City: on selected Wednesdays some off-peak trains are held for planned maintenance.' },
    { id: 'kzn-umlazi', anchor: 'selected days', line: 'Durban to Umlazi: certain off-peak trains do not run on selected days because of planned maintenance. The pages do not name the day.' },
    { id: 'kzn-winklespruit', anchor: 'selected days', line: 'Durban to Winklespruit: certain off-peak trains do not run on selected days because of planned maintenance. The pages do not name the day.' },
    { id: 'kzn-catoridge', anchor: 'first Monday', line: 'Durban to Cato Ridge: the first Monday of each month has no booked Metrorail unless PRASA says otherwise.' },
];

function regionInsightCards() {
    const rules = { GP: [], WC: [], KZN: [], EC: [] };
    const others = { GP: [], WC: [], KZN: [], EC: [] };
    const used = new Set();
    REGION_RULE_BITS.forEach((bit) => {
        const text = String(SEO_INSIGHTS[bit.id] || '');
        const code = ROUTES[bit.id]?.region;
        if (!code || !rules[code] || !text.includes(bit.anchor)) return;
        rules[code].push(bit.line);
        used.add(bit.id);
    });
    const pushOther = (code, line) => {
        if (code && others[code] && line) others[code].push(line);
    };
    Object.entries(SEO_INSIGHTS).forEach(([routeId, text]) => {
        const route = ROUTES[routeId];
        const code = route?.region;
        const name = displayRouteName(route);
        const body = String(text || '').trim();
        if (routeId === 'kzn-umlazi' && body.includes('15 km/h')) {
            pushOther(code, `${name}. All trains run at 15 km/h between Umlazi and Reunion until the track can be improved.`);
            return;
        }
        if (routeId === 'pta-kempton') {
            pushOther(code, `${name}. Pretoria to Irene is the inner stretch of this line. A sinkhole near Centurion in early 2026 was patched and trains are running again.`);
            return;
        }
        if (routeId === 'pta-dewildt') {
            pushOther(code, `${name}. For Marabastad or Gezina, get off at Hercules. For Atteridgeville, get off at Pretoria West. For Mamelodi, Tembisa, Kempton Park, Germiston or Johannesburg, change at Pretoria.`);
            return;
        }
        if (used.has(routeId)) return;
        pushOther(code, `${name}. ${body}`);
    });
    const corridors = listSeoCorridors();
    Object.entries(CORRIDOR_INSIGHTS).forEach(([slug, text]) => {
        const corridor = corridors.find((row) => row.slug === slug);
        const label = corridor?.label || 'Corridor';
        pushOther(corridor?.region || '', `${label}. ${String(text || '').trim()}`);
    });
    const cards = ['GP', 'WC', 'KZN', 'EC'].map((code) => {
        const lines = rules[code];
        return {
            id: `region-${code}`,
            kicker: REGION_NAMES[code],
            tone: lines.length ? 'watch' : 'quiet',
            title: lines.length ? 'Recurring rules' : 'No recurring rule on the route pages',
            body: lines.length
                ? lines.join('\n\n')
                : 'Nothing on these route pages names a day, a peak, or a held train.',
            details: lines,
            region: code,
        };
    });
    const details = ['GP', 'WC', 'KZN', 'EC']
        .filter((code) => others[code].length)
        .map((code) => `${REGION_NAMES[code]}: ${others[code].join(' ')}`);
    cards.push({
        id: 'country-other',
        kicker: 'Others',
        tone: 'calm',
        title: 'Standing notes from the route pages',
        body: 'These are the corridor notes that are not a day rule.',
        details,
        region: '',
    });
    return cards;
}

export function alertDraftFromBriefCard(card) {
    const title = String(card?.title || '').trim();
    const parts = [card?.body, ...(Array.isArray(card?.details) ? card.details : [])]
        .map((line) => String(line || '').trim())
        .filter(Boolean)
        .filter((line, index, list) => list.indexOf(line) === index);
    const message = `${title ? `<h3>${esc(title)}</h3>` : ''}${parts.map((line) => `<p>${esc(line)}</p>`).join('')}`;
    const region = ['GP', 'WC', 'KZN', 'EC'].includes(card?.region) ? card.region : '';
    return {
        title,
        message,
        target: region ? `all_${region}` : 'all',
        severity: card?.tone === 'watch' ? 'warning' : 'info',
    };
}

export function upcomingOpsNotes(now = Date.now()) {
    const clock = johannesburgClock(now);
    const notes = [];
    const seen = new Set();
    for (let offset = 0; offset <= 1; offset += 1) {
        const day = addDays(clock, offset);
        const when = dayPhrase(clock, day);
        const monday = firstMonday(day.year, day.month);
        if (sameDay(day, monday)) {
            const id = `cato-${day.key}`;
            if (!seen.has(id)) {
                seen.add(id);
                notes.push({
                    id,
                    kicker: 'Ahead',
                    tone: 'watch',
                    title: `${when}, Cato Ridge has no booked Metrorail`,
                    body: 'Transnet takes the Cato Ridge line on the first Monday of the month. No Metrorail is booked unless PRASA says otherwise.',
                    details: ['KwaZulu-Natal: Cato Ridge has no booked Metrorail unless PRASA says otherwise.'],
                    region: 'KZN',
                });
            }
        }
        if (day.weekday === 'Sat') {
            notes.push({
                id: `sat-${day.key}`,
                kicker: 'Ahead',
                tone: 'watch',
                title: `${when} has no trains on two lines`,
                body: 'Hercules to Koedoespoort and East London to Berlin have no Saturday trains and no public-holiday trains.\n\nHercules and Koedoespoort still have Saturday trains on other routes.',
                details: [
                    'Gauteng: Hercules to Koedoespoort has no Saturday trains. Other routes at those stations still run.',
                    'Eastern Cape: East London to Berlin has no Saturday trains.',
                ],
            });
        }
        if (day.weekday === 'Mon' || day.weekday === 'Fri') {
            notes.push({
                id: `blue-${day.key}`,
                kicker: 'Ahead',
                tone: 'calm',
                title: `${when}, trains 0618 and 0619 do not run`,
                body: 'Those two stay off on Mondays and Fridays so the Blue Train and Rovos Rail can pass. Tuesday to Thursday they run.',
                details: ['Gauteng: trains 0618 and 0619 stay off so the Blue Train and Rovos Rail can pass.'],
                region: 'GP',
            });
        }
        if (day.weekday === 'Wed') {
            notes.push({
                id: `wed-${day.key}`,
                kicker: 'Check the sheet',
                tone: 'calm',
                title: `${when} may hold some KwaZulu-Natal off-peak trains`,
                body: 'Bridge City holds some off-peak trains on selected Wednesdays. Umlazi and Winklespruit hold some off-peak trains on selected days. The pages do not name which day. Check that sheet before you post a notice.',
                details: ['KwaZulu-Natal: the pages do not name which day. Check that sheet before you post a notice.'],
                region: 'KZN',
            });
        }
        const holidayKey = monthDayKey(day);
        const holidayType = SPECIAL_DATES[holidayKey];
        const holidayName = HOLIDAY_NAMES[holidayKey];
        if (holidayType && holidayName) {
            const noService = holidayType === 'sunday' && day.weekday !== 'Sat';
            notes.push({
                id: `hol-${day.key}`,
                kicker: 'Ahead',
                tone: noService ? 'watch' : 'calm',
                title: `${when} is ${holidayName}`,
                body: noService
                    ? 'That day has no service.'
                    : 'Gauteng, KwaZulu-Natal, and Eastern Cape follow the Saturday sheet. Western Cape may use the public-holiday sheet or the Saturday sheet. Hercules to Koedoespoort and East London to Berlin stay closed.',
                details: noService
                    ? ['No Service in Gauteng, Western Cape, KwaZulu-Natal, or Eastern Cape.']
                    : [
                        'Gauteng, KwaZulu-Natal, and Eastern Cape follow the Saturday sheet.',
                        'Western Cape may use the public-holiday sheet or the Saturday sheet.',
                    ],
            });
        }
    }
    notes.push(...regionInsightCards());
    return notes;
}

function asList(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'object') return Object.values(value).filter(Boolean);
    return [];
}

function topEntries(map, limit = 3) {
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

function stationPlain(value) {
    return String(value || '').replace(/ STATION/gi, '').replace(/\s+/g, ' ').trim();
}

const RECENT_MS = 48 * 60 * 60 * 1000;

function rowTime(row) {
    return Number(row?.timestamp || row?.at || row?.exportedAt || row?.flushedAt || 0);
}

function tripPairName(row) {
    const origin = stationPlain(row?.origin);
    const dest = stationPlain(row?.destination || row?.dest);
    if (!origin || !dest) return '';
    return `${origin} to ${dest}`;
}

function tallyTrips(list) {
    const regionCounts = {};
    const dayCounts = {};
    const pairCounts = {};
    const pairUsers = {};
    let saturday = 0;
    let noSaturdayLine = 0;
    let cato = 0;
    let direct = 0;
    let transfer = 0;
    const users = new Set();
    list.forEach((row) => {
        const origin = stationPlain(row.origin);
        const dest = stationPlain(row.destination || row.dest);
        const region = String(row.region || '').toUpperCase();
        const day = String(row.dayType || 'unknown');
        const who = String(row.userId || row.deviceId || '');
        if (region) regionCounts[region] = (regionCounts[region] || 0) + 1;
        dayCounts[day] = (dayCounts[day] || 0) + 1;
        const key = tripPairName(row);
        if (key) {
            pairCounts[key] = (pairCounts[key] || 0) + 1;
            if (!pairUsers[key]) pairUsers[key] = new Set();
            if (who) pairUsers[key].add(who);
        }
        if (day === 'saturday' || day === 'sat') saturday += 1;
        const routes = Array.isArray(row.routeIds) ? row.routeIds : [];
        if ((day === 'saturday' || day === 'public_holiday') && routes.some((id) => SATURDAY_PLACEHOLDER_ROUTES.includes(id))) {
            noSaturdayLine += 1;
        }
        const blob = `${origin} ${dest}`.toUpperCase();
        if (blob.includes('CATO')) cato += 1;
        const hops = Number(row.transfers || 0);
        if (hops > 0) transfer += 1;
        else direct += 1;
        if (who) users.add(who);
    });
    return {
        sample: list.length,
        users: users.size,
        saturday,
        noSaturdayLine,
        cato,
        direct,
        transfer,
        pairCounts,
        pairUsers,
        top: topEntries(pairCounts, 3),
        topRegion: topEntries(regionCounts, 1)[0] || null,
        dayCounts,
    };
}

function peopleCount(tally, pair) {
    const set = tally.pairUsers[pair];
    if (set && set.size) return set.size;
    return tally.pairCounts[pair] || 0;
}

export function summarizeTrips(rows, pairs, usersEver = 0, now = Date.now()) {
    const list = asList(rows).filter((row) => rowTime(row) > 0);
    const pairIndex = pairs && typeof pairs === 'object' && !Array.isArray(pairs) ? pairs : {};
    const recent = tallyTrips(list.filter((row) => rowTime(row) >= now - RECENT_MS));
    const week = tallyTrips(list.filter((row) => rowTime(row) >= now - WEEK_MS));
    const prev = tallyTrips(list.filter((row) => {
        const at = rowTime(row);
        return at >= now - (2 * WEEK_MS) && at < now - WEEK_MS;
    }));
    const names = new Set([
        ...Object.keys(week.pairCounts),
        ...Object.keys(prev.pairCounts),
    ]);
    let comparison = null;
    names.forEach((pair) => {
        const thisWeek = peopleCount(week, pair);
        const weekBefore = peopleCount(prev, pair);
        const gap = Math.abs(thisWeek - weekBefore);
        if (!comparison || gap > comparison.gap) {
            comparison = { pair, thisWeek, weekBefore, gap };
        }
    });
    const recentPairs = Object.values(pairIndex)
        .filter((pair) => pair && (pair.origin || pair.destination) && Number(pair.lastSeen || 0) >= now - RECENT_MS)
        .sort((a, b) => Number(b.lastSeen || 0) - Number(a.lastSeen || 0))
        .slice(0, 5)
        .map((pair) => `${stationPlain(pair.origin)} to ${stationPlain(pair.destination)}`);
    return {
        sample: recent.sample,
        usersInSample: recent.users,
        usersEver: Number(usersEver) || 0,
        pairsEver: Object.keys(pairIndex).length,
        saturday: recent.saturday,
        noSaturdayLine: recent.noSaturdayLine,
        cato: recent.cato,
        direct: recent.direct,
        transfer: recent.transfer,
        top: recent.top,
        topRegion: recent.topRegion ? { code: recent.topRegion[0], count: recent.topRegion[1] } : null,
        recentPairs,
        dayCounts: recent.dayCounts,
        weekPlans: week.sample,
        prevWeekPlans: prev.sample,
        weekPeople: week.users,
        prevWeekPeople: prev.users,
        comparison,
    };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function withinWeek(row, now) {
    const at = Number(row?.timestamp || row?.at || row?.exportedAt || 0);
    if (!at) return true;
    return at >= now - WEEK_MS;
}

export function summarizeFails(fails, now = Date.now()) {
    const list = asList(fails).filter((row) => withinWeek(row, now));
    const reasons = {};
    const pairs = {};
    list.forEach((row) => {
        const reason = String(row.reason || 'UNKNOWN');
        reasons[reason] = (reasons[reason] || 0) + 1;
        const origin = stationPlain(row.origin);
        const dest = stationPlain(row.destination || row.dest);
        if (origin && dest) {
            const key = `${origin} to ${dest}`;
            pairs[key] = (pairs[key] || 0) + 1;
        }
    });
    return {
        sample: list.length,
        reasons: topEntries(reasons, 4),
        pairs: topEntries(pairs, 3),
    };
}

export function summarizeFares(votes) {
    const list = asList(votes);
    let agree = 0;
    let disagree = 0;
    let widest = null;
    const types = {};
    list.forEach((row) => {
        if (row.agree) agree += 1;
        else disagree += 1;
        const type = String(row.ticketType || 'single');
        types[type] = (types[type] || 0) + 1;
        const quoted = Number(row.quotedPrice);
        const reported = Number(row.reportedPrice);
        if (!Number.isFinite(quoted) || !Number.isFinite(reported)) return;
        const gap = Math.abs(reported - quoted);
        if (!widest || gap > widest.gap) {
            widest = {
                gap,
                origin: stationPlain(row.origin),
                destination: stationPlain(row.destination || row.dest),
                quoted,
                reported,
                ticketType: type,
            };
        }
    });
    return { sample: list.length, agree, disagree, widest, types };
}

function crashEntries(crashes) {
    if (Array.isArray(crashes)) {
        return crashes.filter((row) => row && typeof row === 'object').map((row, index) => [String(row.id || index), row]);
    }
    if (crashes && typeof crashes === 'object') {
        return Object.entries(crashes).filter(([, row]) => row && typeof row === 'object');
    }
    return [];
}

export function summarizeCrashes(crashes, now = Date.now()) {
    const list = crashEntries(crashes)
        .map(([key, row]) => ({
            id: String(row.id || key || ''),
            error: scrubOperatorText(row.error || row.message || row.preview || row.kind || 'Crash report', 180),
            version: String(row.appVersion || row.version || ''),
            at: Number(row.timestamp || row.exportedAt || row.at || 0),
        }))
        .filter((row) => (row.id || row.error) && withinWeek(row, now))
        .sort((a, b) => b.at - a.at)
        .slice(0, 8);
    const versions = {};
    list.forEach((row) => {
        if (row.version) versions[row.version] = (versions[row.version] || 0) + 1;
    });
    return { sample: list.length, recent: list, versions };
}

export function summarizeFeatures(features) {
    const bag = features && typeof features === 'object' ? features : {};
    return Object.keys(FEATURE_LABELS).map((key) => {
        const entry = bag[key];
        const on = entry === true || entry?.enabled === true;
        const routes = Array.isArray(entry?.routeIds) ? entry.routeIds.map(String) : [];
        const regions = Array.isArray(entry?.regionIds) ? entry.regionIds.map(String) : [];
        let scope = 'off';
        if (on && routes.includes('*')) scope = 'on for every route';
        else if (on) {
            const names = [...regions, ...routes].filter((id) => id && id !== '*').slice(0, 6);
            scope = names.length ? `on for ${names.join(', ')}` : 'on';
        }
        return { key, label: FEATURE_LABELS[key], on, scope };
    });
}

export function summarizeScheduleOverride(config) {
    const regions = config?.regions && typeof config.regions === 'object' ? config.regions : {};
    return ['GP', 'WC', 'KZN', 'EC'].map((code) => {
        const row = regions[code] || {};
        if (!scheduleOverrideAppliesToday(row)) return `${code} is on its normal sheet`;
        const day = String(row.dayType || 'override').replace(/_/g, ' ');
        const title = scrubOperatorText(row.title || '', 80);
        return title ? `${code} is showing the ${day} sheet: ${title}` : `${code} is showing the ${day} sheet`;
    });
}

function hoursLeft(expiresAt, now) {
    const ms = Number(expiresAt) - now;
    if (!Number.isFinite(ms)) return null;
    return Math.max(0, Math.round(ms / 3600000));
}

export function summarizeExpiring(items, now = Date.now()) {
    const soon = asList(items)
        .map((item) => ({
            type: String(item.type || 'Item'),
            label: scrubOperatorText(item.label || '', 120),
            routeId: String(item.routeId || ''),
            expiresAt: Number(item.expiresAt) || 0,
            hours: item.expiresAt ? hoursLeft(item.expiresAt, now) : null,
        }))
        .filter((item) => item.label)
        .sort((a, b) => {
            if (!a.expiresAt && !b.expiresAt) return 0;
            if (!a.expiresAt) return 1;
            if (!b.expiresAt) return -1;
            return a.expiresAt - b.expiresAt;
        });
    const withinTwoDays = soon.filter((item) => item.hours != null && item.hours <= 48);
    return {
        total: soon.length,
        soon: withinTwoDays.slice(0, 4),
        soonCount: withinTwoDays.length,
        permanent: soon.filter((item) => item.hours == null).length,
    };
}

function comparisonSentence(row) {
    if (!row) return '';
    const { pair, thisWeek, weekBefore } = row;
    if (thisWeek > weekBefore) {
        return `More people searched ${pair} this week than the week before (${thisWeek} this week, ${weekBefore} the week before).`;
    }
    if (thisWeek < weekBefore) {
        return `Fewer people searched ${pair} this week than the week before (${thisWeek} this week, ${weekBefore} the week before).`;
    }
    if (thisWeek) {
        return `${pair} was searched by the same number of people this week and the week before (${thisWeek}).`;
    }
    return '';
}

function tripCard(summary) {
    const compared = comparisonSentence(summary.comparison);
    if (!summary.sample && !summary.weekPlans && !summary.prevWeekPlans) {
        return {
            id: 'trips',
            kicker: 'Trip plans',
            tone: 'quiet',
            title: 'No plans in the last 48 hours',
            body: compared || 'A phone sends a batch after 5 successful plans. Nothing in the last 48 hours, this week, or the week before.',
        };
    }
    const top = summary.top[0];
    const facts = [];
    if (top) facts.push({ label: 'Most asked', value: `${top[0]} · ${top[1]} in the last 48 hours` });
    else if (summary.sample) facts.push({ label: 'Last 48 hours', value: `${summary.sample} plans` });
    facts.push({ label: 'This week', value: `${summary.weekPlans || 0} plans` });
    facts.push({ label: 'Week before', value: `${summary.prevWeekPlans || 0} plans` });
    if (summary.weekPeople || summary.prevWeekPeople) {
        facts.push({
            label: 'People',
            value: `${summary.weekPeople || 0} searched this week, ${summary.prevWeekPeople || 0} the week before`,
        });
    }
    if (compared) facts.push({ label: 'Compared', value: compared });
    if (summary.saturday) facts.push({ label: 'Saturday', value: `${summary.saturday} plans in the last 48 hours` });
    if (summary.noSaturdayLine) {
        facts.push({
            label: 'No Service',
            value: `${summary.noSaturdayLine} Saturday or holiday plans use a line that has no trains that day.`,
        });
    }
    if (summary.cato) facts.push({ label: 'Cato Ridge', value: `${summary.cato} plans name Cato Ridge.` });
    if (summary.direct || summary.transfer) {
        facts.push({ label: 'Direct', value: String(summary.direct || 0) });
        facts.push({ label: 'Change trains', value: String(summary.transfer || 0) });
    }
    if (summary.topRegion) {
        const name = REGION_NAMES[summary.topRegion.code] || summary.topRegion.code;
        facts.push({ label: name, value: `${summary.topRegion.count} of the plans in the last 48 hours` });
    }
    return {
        id: 'trips',
        kicker: 'Trip plans',
        tone: summary.noSaturdayLine || summary.cato ? 'watch' : 'calm',
        title: top ? top[0] : 'Plans in the last 48 hours',
        body: facts.map((row) => `${row.label}: ${row.value}`).join('\n\n'),
        facts,
        details: summary.top.map(([pair, count]) => `${pair} (${count} in the last 48 hours)`).concat(summary.recentPairs || []),
    };
}

function failCard(summary) {
    if (!summary.sample) {
        return {
            id: 'fails',
            kicker: 'Routing',
            tone: 'quiet',
            title: 'No routing failures in this sample',
            body: 'The latest failure cards are empty. A quiet sample still does not mean every search worked on phones that have not reported yet.',
        };
    }
    const reason = summary.reasons[0];
    const pair = summary.pairs[0];
    const reasonText = reason ? `${reason[0]} is the most common reason (${reason[1]}).` : '';
    const pairText = pair ? `The pair that fails most here is ${pair[0]} (${pair[1]}).` : '';
    return {
        id: 'fails',
        kicker: 'Routing',
        tone: 'watch',
        title: `${summary.sample} routing failures in this sample`,
        body: `${reasonText} ${pairText}`.trim(),
        details: summary.reasons.map(([name, count]) => `${name} (${count})`).concat(
            summary.pairs.map(([pair, count]) => pair + ` (${count})`)
        ),
    };
}

function fareCard(summary) {
    if (!summary.sample) {
        return {
            id: 'fares',
            kicker: 'Fares',
            tone: 'quiet',
            title: 'No fare notes in this sample',
            body: 'Commuters have not sent a fare correction in the latest cards.',
        };
    }
    const wide = summary.widest && summary.widest.gap > 0
        ? ` The widest gap is R${summary.widest.gap} on ${summary.widest.origin} to ${summary.widest.destination} (quoted R${summary.widest.quoted}, reported R${summary.widest.reported}, ${summary.widest.ticketType}).`
        : '';
    return {
        id: 'fares',
        kicker: 'Fares',
        tone: summary.disagree ? 'watch' : 'calm',
        title: summary.disagree
            ? `${summary.disagree} fare notes say the quote was wrong`
            : 'Fare notes match the quote',
        body: `${summary.sample} notes in this sample. ${summary.agree} agreed and ${summary.disagree} did not.${wide}`,
        details: wide ? [wide.trim()] : [],
    };
}

function crashCard(summary) {
    if (!summary.recent.length) {
        return {
            id: 'crashes',
            kicker: 'Crashes',
            tone: 'quiet',
            title: 'No crash cards in this sample',
            body: 'You can still send one crash log from System Health when a report arrives.',
        };
    }
    const latest = summary.recent[0];
    return {
        id: 'crashes',
        kicker: 'Crashes',
        tone: 'watch',
        title: `${summary.sample} crash cards, newest first`,
        body: `Latest: ${latest.error}${latest.version ? ` on ${latest.version}` : ''}. Open Explain on a card to send that log for a reading. Emails and phone numbers are removed first.`,
        details: summary.recent.map((row) => `${row.error}${row.version ? ` (${row.version})` : ''}`),
    };
}

function expiryCard(summary) {
    if (!summary.total) {
        return {
            id: 'expiring',
            kicker: 'Expiring',
            tone: 'quiet',
            title: 'Nothing is live in State Monitor',
            body: 'No alert, disruption, grid notice, exclusion, or maintenance banner is active.',
        };
    }
    if (!summary.soonCount) {
        return {
            id: 'expiring',
            kicker: 'Expiring',
            tone: 'calm',
            title: `${summary.total} live items, none due within 48 hours`,
            body: summary.permanent
                ? `${summary.permanent} of them have no expiry.`
                : 'The next expiry is further out than two days.',
        };
    }
    const lines = summary.soon.map((item) => {
        const when = item.hours === 0 ? 'under an hour' : (item.hours === 1 ? 'in 1 hour' : `in ${item.hours} hours`);
        const label = stripMarks(item.label) || item.type;
        return { type: item.type, label, when };
    });
    const more = summary.soonCount > summary.soon.length
        ? `${summary.soonCount - summary.soon.length} more are also inside 48 hours.`
        : '';
    const facts = lines.map((item) => ({ label: item.type, value: `${item.label} (${item.when})` }));
    if (more) facts.push({ label: 'Also', value: more });
    const title = summary.soonCount === 1
        ? '1 item expires within 48 hours'
        : `${summary.soonCount} items expire within 48 hours`;
    return {
        id: 'expiring',
        kicker: 'Expiring',
        tone: 'watch',
        title,
        body: facts.map((row) => `${row.label}: ${row.value}`).join('\n\n'),
        facts,
        details: facts.map((row) => `${row.label}: ${row.value}`),
    };
}

function settingsCard(features, sheets, appVersion) {
    const on = features.filter((item) => item.on).map((item) => `${item.label} ${item.scope}`);
    const off = features.filter((item) => !item.on).map((item) => item.label);
    const featureLine = on.length ? `On: ${on.join('. ')}.` : 'Every listed switch is off.';
    const offLine = off.length ? ` Off: ${off.join(', ')}.` : '';
    const sheetLine = sheets.length ? ` ${sheets.join('. ')}.` : '';
    return {
        id: 'settings',
        kicker: 'This build',
        tone: 'calm',
        title: appVersion || 'Current build',
        body: `${featureLine}${offLine}${sheetLine}`.replace(/\s+/g, ' ').trim(),
        details: on.concat(off.map((label) => `Off: ${label}`)).concat(sheets),
    };
}

function railCard(issues) {
    const list = Array.isArray(issues) ? issues.filter(Boolean) : [];
    if (!list.length) return null;
    const lines = list.slice(0, 8).map((item) => {
        const region = REGION_NAMES[item.region] || item.region || 'Network';
        const stretch = item.stretch || 'the whole route';
        const name = item.route ? `${item.route}, ` : '';
        const tier = item.tier === 'CRITICAL' ? ' Critical.' : '';
        return `${region}: ${name}${stretch}.${tier}`;
    });
    return {
        id: 'rail',
        kicker: 'Rail',
        tone: 'watch',
        title: list.length === 1 ? '1 live rail issue' : `${list.length} live rail issues`,
        body: lines[0],
        details: lines,
    };
}

const SCHEDULE_COPY_REGIONS = [
    ['gauteng', 'Gauteng'],
    ['westerncape', 'Western Cape'],
    ['kzn', 'KwaZulu-Natal'],
    ['easterncape', 'Eastern Cape'],
];

/** Parse a Firebase schedule stamp such as "12/23/2026, 2:11:16 PM". */
export function parseScheduleStamp(value) {
    const text = String(value || '').trim();
    const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return null;
    let hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = Number(match[6]);
    const ampm = match[7].toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    const stamp = Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2]), hour, minute, second);
    return Number.isFinite(stamp) ? stamp : null;
}

function stampLabel(value) {
    const text = String(value || '').trim();
    return text || 'missing';
}

export function summarizeScheduleCopies(copies) {
    if (!copies || typeof copies !== 'object') return null;
    const firebase = copies.firebase && typeof copies.firebase === 'object' ? copies.firebase : {};
    const cloudflare = copies.cloudflare && typeof copies.cloudflare === 'object' ? copies.cloudflare : {};
    const github = copies.github && typeof copies.github === 'object' ? copies.github : {};
    const issues = [];
    const facts = [];
    for (const [key, label] of SCHEDULE_COPY_REGIONS) {
        const fb = firebase[key];
        const cf = cloudflare[key];
        const gh = github[key];
        facts.push({
            label,
            value: `Firebase ${stampLabel(fb)}. Cloudflare ${stampLabel(cf)}. GitHub ${stampLabel(gh)}.`,
        });
        const fbTime = parseScheduleStamp(fb);
        const cfTime = parseScheduleStamp(cf);
        const ghTime = parseScheduleStamp(gh);
        if (!fbTime) {
            issues.push(`${label}: Firebase stamp could not be read.`);
            continue;
        }
        if (!cfTime) issues.push(`${label}: Cloudflare stamp could not be read. Firebase is ${stampLabel(fb)}.`);
        else if (fbTime > cfTime) {
            issues.push(`${label}: Firebase ${stampLabel(fb)} is ahead of Cloudflare ${stampLabel(cf)}. Purge the cache.`);
        }
        if (!ghTime) issues.push(`${label}: GitHub fallback stamp could not be read. Firebase is ${stampLabel(fb)}.`);
        else if (fbTime > ghTime) {
            issues.push(`${label}: Firebase ${stampLabel(fb)} is ahead of the GitHub fallback ${stampLabel(gh)}. Update the fallback dump.`);
        }
    }
    const kempton = copies.kemptonWeekday && typeof copies.kemptonWeekday === 'object' ? copies.kemptonWeekday : null;
    if (kempton) {
        for (const [key, label] of [['pta_to_kemp_weekday', 'Pretoria to Kempton Park weekday'], ['kemp_to_pta_weekday', 'Kempton Park to Pretoria weekday']]) {
            const stations = Array.isArray(kempton[key]) ? kempton[key].map((name) => String(name || '').toUpperCase()) : [];
            if (!stations.length) issues.push(`${label} sheet could not be read.`);
            else if (!stations.some((name) => name.includes('PRETORIA'))) {
                issues.push(`${label} sheet does not list Pretoria. First stop is ${stations[0] || 'missing'}.`);
            }
        }
    }
    return { issues, facts, behind: issues.length > 0 };
}

function scheduleCopyCard(copies) {
    const summary = summarizeScheduleCopies(copies);
    if (!summary) return null;
    if (!summary.behind) {
        return {
            id: 'schedule-copies',
            kicker: 'Schedules',
            tone: 'calm',
            title: 'Schedule copies match',
            body: 'Firebase, Cloudflare, and the GitHub fallback carry the same region stamps.',
            facts: summary.facts,
        };
    }
    return {
        id: 'schedule-copies',
        kicker: 'Schedules',
        tone: 'watch',
        title: summary.issues.length === 1 ? '1 schedule copy is behind' : `${summary.issues.length} schedule copies need a fix`,
        body: summary.issues[0],
        details: summary.issues,
        facts: summary.facts,
    };
}

export function buildOperatorBrief(input = {}) {
    const now = Number(input.now) || Date.now();
    const clock = johannesburgClock(now);
    const trips = summarizeTrips(input.trips, input.pairs, input.usersEver, now);
    const fails = summarizeFails(input.fails, now);
    const fares = summarizeFares(input.fares);
    const crashes = summarizeCrashes(input.crashes, now);
    const features = summarizeFeatures(input.features);
    const sheets = summarizeScheduleOverride(input.scheduleOverride);
    const copies = scheduleCopyCard(input.scheduleCopies);
    const expiring = summarizeExpiring(input.expiring, now);
    const ahead = upcomingOpsNotes(now);
    const rail = railCard(input.disruptions);
    const cards = [
        ...ahead,
        ...(rail ? [rail] : []),
        ...(copies ? [copies] : []),
        expiryCard(expiring),
        tripCard(trips),
        failCard(fails),
        fareCard(fares),
        crashCard(crashes),
        settingsCard(features, sheets, input.appVersion || ''),
    ];
    const watch = cards.find((card) => card.tone === 'watch');
    const digest = {
        when: clock.label,
        hour: clock.hour,
        appVersion: String(input.appVersion || ''),
        ahead: ahead.map((card) => ({ title: card.title, body: card.body })),
        expiring,
        trips,
        fails,
        fares,
        crashes: {
            sample: crashes.sample,
            recent: crashes.recent.map((row) => ({ error: row.error, version: row.version })),
        },
        features: features.map((item) => ({ label: item.label, scope: item.scope })),
        sheets,
        analytics: 'These counts are first-party logs already stored for operators. Google Analytics and Clarity are not included.',
    };
    return {
        clock,
        greeting: greetingForHour(clock.hour),
        headline: watch?.title || cards[0]?.title || 'Nothing urgent in this sample',
        cards,
        crashes: crashes.recent,
        digest,
    };
}

const ALERT_ICON = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>';

function briefFacts(facts) {
    if (!Array.isArray(facts) || !facts.length) return '';
    return `<dl class="nt-brief-facts">${facts.map((row) => (
        `<div class="nt-brief-fact"><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`
    )).join('')}</dl>`;
}

function briefParagraphs(text) {
    const blocks = String(text || '').split(/\n\n+/).map((line) => line.trim()).filter(Boolean);
    if (!blocks.length) return '';
    return blocks.map((block, index) => (
        `<p class="${index ? 'mt-2' : 'mt-1'} text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${esc(block)}</p>`
    )).join('');
}

export function briefLauncherHtml({ hidden = false, clock } = {}) {
    const when = clock || johannesburgClock();
    const greeting = greetingForHour(when.hour);
    const sky = briefSky(when.hour);
    if (hidden) {
        return `<button type="button" id="operator-brief-restore" class="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-900 px-4 py-3 text-left text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none">Show the brief</button>`;
    }
    return `
        <div class="relative">
            <button type="button" id="operator-brief-open" data-brief-sky="${esc(sky.name)}" class="w-full text-left rounded-3xl px-5 py-4 pr-12 shadow-md focus:outline-none" style="background: ${sky.background}; color: ${sky.ink};">
                <p class="text-[11px] font-bold uppercase tracking-[0.16em]" style="color: ${sky.muted}">${esc(greeting)}</p>
                <p class="mt-1 text-lg font-semibold leading-tight">See the brief</p>
                <p class="mt-1 text-sm leading-snug" style="color: ${sky.muted}">${esc(when.label)}. Expiring items, plans, failures, and the lines to watch.</p>
            </button>
            <button type="button" id="operator-brief-dismiss" class="absolute top-3 right-3 p-1.5 rounded-full hover:bg-black/10 focus:outline-none" style="color: ${sky.ink}" aria-label="Dismiss">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
            </button>
        </div>`;
}

function toneClass(tone) {
    if (tone === 'watch') return 'border-amber-200/80 dark:border-amber-700/60';
    if (tone === 'quiet') return 'border-slate-200 dark:border-slate-700';
    return 'border-indigo-100 dark:border-indigo-900/60';
}

export function localBriefNote(model) {
    const cards = Array.isArray(model?.cards) ? model.cards : [];
    const watch = cards.filter((card) => card?.tone === 'watch');
    const first = watch[0] || cards[0];
    if (!first) return 'Nothing in this sample needs a note.';
    const lead = stripMarks(`${first.title}. ${String(first.body || '').split('\n\n')[0]}`);
    const second = watch[1] || cards.find((card) => card !== first);
    const follow = second
        ? stripMarks(`${second.title}. ${String(second.body || '').split('\n\n')[0]}`)
        : 'The cards below are the rest of this brief.';
    return `${lead}\n\n${follow}`;
}

export function briefReportHtml(model) {
    const sky = briefSky(model?.clock?.hour);
    const cards = (model?.cards || []).map((card, index) => {
        const details = Array.isArray(card.details) ? card.details.filter(Boolean) : [];
        const extra = details.length
            ? `<div data-brief-detail class="hidden mt-2 space-y-1">${details.map((line) => `<p class="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">${esc(line)}</p>`).join('')}</div>`
            : '';
        const facts = briefFacts(card.facts);
        return `
        <article data-brief-card data-brief-index="${index}" class="relative min-w-0 max-w-full overflow-hidden break-words rounded-3xl border ${toneClass(card.tone)} bg-white/95 dark:bg-gray-900/80 px-4 pt-3 pb-12 shadow-sm text-left w-full cursor-pointer">
            <p class="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">${esc(card.kicker)}</p>
            <h3 class="mt-1 text-base font-semibold text-slate-900 dark:text-white leading-snug">${esc(card.title)}</h3>
            ${facts || briefParagraphs(card.body)}
            ${extra}
            <button type="button" class="operator-brief-alert absolute bottom-3 right-3 p-2 rounded-full text-rose-600 dark:text-rose-300 focus:outline-none" data-brief-index="${index}" aria-label="Add to alerts">${ALERT_ICON}</button>
        </article>`;
    }).join('');
    const crashes = (model?.crashes || []).map((row) => `
        <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-gray-900/70 px-3 py-2">
            <p class="text-sm text-slate-800 dark:text-slate-100 leading-snug">${esc(row.error)}</p>
            <p class="mt-1 text-[11px] text-slate-500">${esc(row.version || 'Version not recorded')}</p>
            <button type="button" class="operator-brief-crash mt-2 w-full rounded-xl bg-slate-900 text-white text-xs font-bold py-2 focus:outline-none" data-crash-id="${esc(row.id)}">Explain this crash</button>
            <p class="operator-brief-crash-note mt-2 hidden text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap"></p>
        </div>`).join('');
    return `
        <div class="min-h-full w-full min-w-0 overflow-x-hidden px-4 pt-6 pb-10" data-brief-sky="${esc(sky.name)}" style="background: ${sky.background};">
            <div class="max-w-lg w-full min-w-0 mx-auto">
                <div class="flex items-start justify-between gap-3 px-1 py-2" style="color: ${sky.ink};">
                    <div>
                        <p class="text-[11px] font-bold uppercase tracking-[0.18em]" style="color: ${sky.muted}">${esc(model?.greeting || 'Brief')}</p>
                        <h2 class="mt-1 text-2xl font-semibold leading-tight">${esc(model?.headline || '')}</h2>
                        <p class="mt-1 text-sm" style="color: ${sky.muted}">${esc(model?.clock?.label || '')}</p>
                    </div>
                    <button type="button" id="operator-brief-close" class="shrink-0 p-2 rounded-full bg-black/10 focus:outline-none" style="color: ${sky.ink}" aria-label="Close">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <section class="nt-brief-meaning mt-4 rounded-3xl px-4 py-4 shadow-lg">
                    <p class="nt-brief-meaning-kicker">What this means</p>
                    <p id="operator-brief-note" class="nt-brief-meaning-body">Writing a note from this sample.</p>
                </section>
                <div class="mt-4 space-y-3">${cards}</div>
                ${crashes ? `<details class="mt-4"><summary class="cursor-pointer text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 px-1">Crashes this week</summary><div class="mt-2 space-y-2">${crashes}</div></details>` : ''}
                <p class="mt-4 text-[11px] leading-relaxed text-slate-500">Counts are from trip plans, fare notes, routing failures, and crash cards saved for operators. Google Analytics is not in this brief. A plan is a search, not a boarding.</p>
            </div>
        </div>`;
}

function briefRules() {
    return [
        'You write a short brief for the two Next Train operators.',
        'Use only facts in the digest. If a fact is missing, say it is not in this sample.',
        'Do not invent a date, a Wednesday, a train number, a fare, or a reopening.',
        'Do not mention a device id, an email, or a phone number.',
        'Say what the numbers mean for the next day or two, in plain sentences.',
        'South African English. No em dashes. Two short paragraphs.',
        'Return JSON only, with a text field.',
    ].join('\n');
}

export function buildBriefRequest(digest) {
    const text = JSON.stringify(digest || {}).slice(0, DIGEST_MAX);
    if (text.length < 3) throw new Error('There is nothing to summarise.');
    return {
        systemInstruction: { parts: [{ text: briefRules() }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
            maxOutputTokens: 700,
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'object',
                properties: { text: { type: 'string' } },
                required: ['text'],
            },
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
        },
    };
}

/** A reading from the crash line itself, when the written note is not available. */
export function localCrashReading(crash) {
    const version = String(crash?.appVersion || crash?.version || '').trim();
    const versionBit = version ? ` This card is from ${version}.` : '';
    const raw = [crash?.error, crash?.preview, crash?.stack, crash?.raw]
        .map((part) => String(part || ''))
        .filter(Boolean)
        .join('\n');
    const missing = raw.match(/does not provide an export named ['"]([^'"]+)['"]/);
    if (missing) {
        return `The page asked for ${missing[1]}, and the module that loaded does not export it. That is a phone still holding an older page while a newer file arrived, or the other way around.${versionBit} The line above is the crash. A written note was not available.`;
    }
    const undef = raw.match(/([A-Za-z_$][\w$]*) is not defined/);
    if (undef) {
        return `${undef[1]} was called, and this build does not define it.${versionBit} The line above is the crash. A written note was not available.`;
    }
    const line = scrubOperatorText(
        String(crash?.error || crash?.preview || '').trim() || raw,
        400,
    );
    if (line && !/^crash report$/i.test(line)) {
        return `${line}${versionBit} A written note was not available, so this is the log itself.`;
    }
    return 'A reading is not available for this log yet. The line above is the crash.';
}

export function buildCrashExplainRequest(crash) {
    const clean = {
        error: scrubOperatorText(crash?.error || '', 400),
        preview: scrubOperatorText(crash?.preview || '', 1200),
        stack: scrubOperatorText(crash?.stack || '', 1500),
        version: String(crash?.appVersion || '').slice(0, 40),
        routeId: String(crash?.routeId || '').slice(0, 40),
    };
    if (!clean.error && !clean.preview && !clean.stack) {
        throw new Error('That crash log is empty.');
    }
    return {
        systemInstruction: {
            parts: [{
                text: [
                    'You explain one Next Train crash log for an operator.',
                    'Use only this log. Say what failed and what to check.',
                    'If the log is thin, say so.',
                    'Do not invent a file, a line, or a fix that is not written here.',
                    'Do not repeat an email, a phone number, or a token.',
                    'South African English. No em dashes. One short paragraph.',
                    'Return JSON only, with a text field.',
                ].join('\n'),
            }],
        },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(clean) }] }],
        generationConfig: {
            maxOutputTokens: 500,
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'object',
                properties: { text: { type: 'string' } },
                required: ['text'],
            },
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
        },
    };
}

export function buildSecurityExplainRequest(finding) {
    const watches = Array.isArray(finding?.watches) ? finding.watches.slice(0, 8).map((watch) => ({
        title: scrubOperatorText(watch?.title || watch?.kind || '', 80),
        count: Number(watch?.count || 0) || 0,
        when: scrubOperatorText(watch?.when || '', 40),
        detail: scrubOperatorText(watch?.detail || '', 120),
        files: Number(watch?.files || 0) || 0,
    })) : [];
    const clean = {
        address: scrubOperatorText(finding?.address || '', 64),
        place: scrubOperatorText(finding?.place || '', 80),
        network: scrubOperatorText(finding?.network || '', 80),
        browser: scrubOperatorText(finding?.browser || '', 180),
        first: scrubOperatorText(finding?.first || '', 40),
        last: scrubOperatorText(finding?.last || '', 40),
        accounts: scrubOperatorText(finding?.accounts || '', 160),
        watches,
    };
    if (!clean.address && !clean.network && !watches.length) {
        throw new Error('That security finding is empty.');
    }
    return {
        systemInstruction: {
            parts: [{
                text: [
                    'You explain one Next Train security finding for an operator.',
                    'Use only this finding. Say what happened, when, and what was counted.',
                    'If a field is missing, say it was not stored.',
                    'Do not invent a person, a route, or a motive.',
                    'Do not repeat a token.',
                    'South African English. No em dashes. One short paragraph.',
                    'Return JSON only, with a text field.',
                ].join('\n'),
            }],
        },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(clean) }] }],
        generationConfig: {
            maxOutputTokens: 500,
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'object',
                properties: { text: { type: 'string' } },
                required: ['text'],
            },
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
        },
    };
}

export function localSecurityReading(finding) {
    const watches = Array.isArray(finding?.watches) ? finding.watches : [];
    const names = watches.map((watch) => String(watch?.title || watch?.kind || '').trim()).filter(Boolean);
    const place = String(finding?.place || '').trim();
    const network = String(finding?.network || '').trim();
    const when = String(finding?.last || finding?.first || '').trim();
    const bits = [];
    if (names.length) bits.push(`This network tripped ${names.join(', ')}.`);
    else bits.push('This network is on the security list.');
    if (place) bits.push(`The request came from ${place}.`);
    if (network) bits.push(`The network that reached us is ${network}.`);
    if (when) bits.push(`The last time on this finding is ${when}.`);
    bits.push('The rows above are the log.');
    return bits.join(' ');
}

export function parseBriefText(raw) {
    let data = raw;
    if (typeof raw === 'string') {
        const trimmed = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        try { data = JSON.parse(trimmed); } catch { return ''; }
    }
    return scrubOperatorText(String(data?.text || '').replace(/[\u2014\u2013]/g, ', '), 2000);
}
