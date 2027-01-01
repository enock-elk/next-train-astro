/**
 * Short schedule fact for a Co-Pilot draft.
 * Uses the same holiday approval, day type, and sheet window as the board.
 * Does not put the timetable in the prompt.
 */
import { HOLIDAY_NAMES, REGIONS, ROUTES, SATURDAY_PLACEHOLDER_ROUTES, SPECIAL_DATES } from './config.js';
import { resolveHolidayDayType, setCachedHolidayApprovals } from './holiday-approvals.js';
import { setCachedFestiveNotice } from './festive-notice.js';
import {
    effectiveRouteSheetMode,
    periodSheetReady,
    rawSheetHasTrains,
    setCachedRouteSheets,
    setRouteSheetDatabaseReader,
    tempSheetReady,
} from './route-sheets.js';
import { displayRouteName } from './seo-routes.js';
import {
    isRealTime,
    resolveOperatingDayType,
    resolveScheduleSheetFamily,
    routeSheetKeyForDay,
} from './utils.js';

const MONTHS = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

const ASK_RE = /\b(today|tomorrow|tonight|train there|trains? running|is there (?:a |any )?trains?|are there trains?|new year|what time|first train|last train|which trains)\b/i;
const TIME_ASK_RE = /\b(what time|first train|last train|which trains|depart)/i;

export function johannesburgIso(when = new Date()) {
    const date = when instanceof Date ? when : new Date(when);
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
}

function johannesburgClock(when = new Date()) {
    const date = when instanceof Date ? when : new Date(when);
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Johannesburg',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).formatToParts(date);
    const get = (type) => parts.find((part) => part.type === type)?.value || '';
    const hour = get('hour');
    const minute = get('minute');
    const dayPeriod = get('dayPeriod').toUpperCase();
    return {
        iso: johannesburgIso(date),
        weekday: get('weekday'),
        label: `${get('weekday')} ${get('day')} ${get('month')} ${get('year')}`,
        clock: `${hour}:${minute} ${dayPeriod}`,
    };
}

function addDays(iso, days) {
    const start = Date.parse(`${iso}T12:00:00+02:00`);
    return johannesburgIso(new Date(start + days * 24 * 60 * 60 * 1000));
}

function weekdayOf(iso) {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Johannesburg',
        weekday: 'long',
    }).format(new Date(`${iso}T12:00:00+02:00`));
}

function labelOf(iso) {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Johannesburg',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(new Date(`${iso}T12:00:00+02:00`));
}

function calendarDow(iso) {
    const weekday = weekdayOf(iso);
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(weekday);
}

export function asksScheduleDay(text) {
    const value = String(text || '');
    if (ASK_RE.test(value)) return true;
    if (/\b\d{4}-\d{2}-\d{2}\b/.test(value)) return true;
    if (/\b\d{1,2}\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(value)) return true;
    return false;
}

export function asksScheduleTime(text) {
    return TIME_ASK_RE.test(String(text || ''));
}

function namedDates(text, todayIso) {
    const found = [];
    const isoHits = String(text || '').match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
    isoHits.forEach((iso) => found.push(iso));
    const named = String(text || '').matchAll(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+(\d{4}))?\b/gi);
    for (const match of named) {
        const day = String(match[1]).padStart(2, '0');
        const month = String(MONTHS[match[2].toLowerCase()]).padStart(2, '0');
        let year = match[3] || todayIso.slice(0, 4);
        let iso = `${year}-${month}-${day}`;
        if (!match[3] && iso < todayIso) iso = `${Number(year) + 1}-${month}-${day}`;
        found.push(iso);
    }
    if (/\bnew year'?s day\b/i.test(text) || /\bnew year\b/i.test(text)) {
        const year = todayIso.slice(5) === '01-01' ? todayIso.slice(0, 4) : String(Number(todayIso.slice(0, 4)) + 1);
        found.push(`${year}-01-01`);
    }
    return [...new Set(found)];
}

export function scheduleDaysAsked(text, todayIso) {
    const value = String(text || '');
    const days = [];
    if (/\btoday\b/i.test(value) || /\btonight\b/i.test(value)) days.push({ iso: todayIso, word: 'today' });
    if (/\btomorrow\b/i.test(value)) days.push({ iso: addDays(todayIso, 1), word: 'tomorrow' });
    namedDates(value, todayIso).forEach((iso) => {
        if (!days.some((day) => day.iso === iso)) days.push({ iso, word: '' });
    });
    if (!days.length && asksScheduleDay(value)) days.push({ iso: todayIso, word: 'today' });
    return days;
}

function sheetHasTimes(db, key) {
    return rawSheetHasTrains(db, key);
}

function clockLabel(raw) {
    const text = String(raw || '').trim();
    const match = text.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
    if (!match) return '';
    return `${String(match[1]).padStart(2, '0')}:${match[2]}`;
}

function directionEnds(db, key) {
    const rows = db?.[key];
    if (!Array.isArray(rows)) return null;
    const times = [];
    rows.forEach((row) => {
        if (!row || typeof row !== 'object') return;
        Object.keys(row).forEach((col) => {
            if (col === 'STATION' || col === 'COORDINATES' || col === 'KM_MARK') return;
            const label = clockLabel(row[col]);
            if (label && (isRealTime(label) || isRealTime(String(row[col]).trim()))) times.push(label);
        });
    });
    if (!times.length) return null;
    times.sort();
    return { first: times[0], last: times[times.length - 1] };
}

function routeRuns(route, dayType, iso, db) {
    if (!route) return { runs: false, sheet: 'none' };
    const sheetAsOf = dayType === 'sunday' && calendarDow(iso) !== 0 ? iso : iso;
    if (tempSheetReady(route, sheetAsOf)) return { runs: true, sheet: 'temporary' };
    const period = periodSheetReady(route, sheetAsOf);
    if (period === 'scaled') return { runs: true, sheet: 'scaled' };
    if (period === 'sun') return { runs: true, sheet: 'sunday' };
    if (period === 'sat' || period === 'pub' || period === 'weekday') {
        return { runs: true, sheet: period === 'pub' ? 'public holiday' : period === 'sat' ? 'Saturday' : 'weekday' };
    }
    const mode = effectiveRouteSheetMode(route, dayType, sheetAsOf);
    if (mode === 'special' || mode === 'sunday') return { runs: true, sheet: mode };
    if (dayType === 'sunday') return { runs: false, sheet: 'none' };
    const family = resolveScheduleSheetFamily(dayType, route.region);
    if (family === 'saturday' && SATURDAY_PLACEHOLDER_ROUTES.includes(route.id)) {
        return { runs: false, sheet: 'none' };
    }
    if (!db) return { runs: null, sheet: family };
    const keyA = routeSheetKeyForDay(route, dayType, 'a', sheetAsOf);
    const keyB = routeSheetKeyForDay(route, dayType, 'b', sheetAsOf);
    const has = sheetHasTimes(db, keyA) || sheetHasTimes(db, keyB);
    if (!has) return { runs: false, sheet: 'none' };
    return { runs: true, sheet: family === 'public_holiday' ? 'public holiday' : family === 'saturday' ? 'Saturday' : 'weekday' };
}

function daySentence(route, region, day, db, includeTimes) {
    const dateKey = day.iso.slice(5);
    const holidayType = resolveHolidayDayType(dateKey, region, Number(day.iso.slice(0, 4))) || SPECIAL_DATES[dateKey] || null;
    const dayType = resolveOperatingDayType(calendarDow(day.iso), holidayType, region);
    const holidayName = HOLIDAY_NAMES[dateKey] || '';
    const service = routeRuns(route, dayType, day.iso, db);
    const when = day.word ? `${day.word[0].toUpperCase()}${day.word.slice(1)} is ${labelOf(day.iso)}` : labelOf(day.iso);
    const holidayBit = holidayName ? `, ${holidayName}` : '';
    const approved = holidayType && resolveHolidayDayType(dateKey, region, Number(day.iso.slice(0, 4))) === holidayType;
    const regionName = REGIONS[region]?.name || region;
    const line = route ? displayRouteName(route).replace(' to ', ' to ') : 'This line';
    if (service.runs == null) {
        return { ok: false, text: '', noService: false, hours: [] };
    }
    if (!service.runs) {
        const approvedNoService = approved && dayType === 'sunday';
        const why = approvedNoService
            ? `${regionName} approved that day as no service. ${line} has no trains${day.word ? ` ${day.word}` : ''}.`
            : `${line} has no trains${day.word ? ` ${day.word}` : ''}.`;
        return {
            ok: true,
            noService: true,
            hours: [],
            text: `${when}${holidayBit}. ${why}`,
        };
    }
    const sheetName = service.sheet === 'temporary' ? 'Temporary'
        : service.sheet === 'scaled' ? 'Scaled'
            : service.sheet === 'sunday' || service.sheet === 'special' ? 'Sunday'
                : service.sheet;
    let text = `${when}${holidayBit}. ${line} runs the ${sheetName} sheet.`;
    const hours = [];
    if (includeTimes && db && route) {
        const keyA = routeSheetKeyForDay(route, dayType, 'a', day.iso);
        const keyB = routeSheetKeyForDay(route, dayType, 'b', day.iso);
        const a = directionEnds(db, keyA);
        const b = directionEnds(db, keyB);
        if (a) {
            text += ` Toward ${displayRouteName(route).split(' to ')[0]}, first ${a.first}, last ${a.last}.`;
            hours.push(a.first, a.last);
        }
        if (b) {
            const dest = displayRouteName(route).split(' to ')[1] || 'the other end';
            text += ` Toward ${dest}, first ${b.first}, last ${b.last}.`;
            hours.push(b.first, b.last);
        }
    }
    return { ok: true, noService: false, hours, text };
}

/**
 * Build the fact. `configs` is what the worker read.
 * `askedAt` is the commuter message time, so tomorrow stays the day they meant.
 */
export function buildReplyScheduleFact({ text, routeId, region, askedAt, configs } = {}) {
    const message = String(text || '');
    if (!asksScheduleDay(message)) {
        return { asked: false, ok: true, text: '', noService: false, hours: [] };
    }
    const route = ROUTES[String(routeId || '').trim()] || null;
    const code = String(region || route?.region || '').toUpperCase();
    if (!route || !REGIONS[code]) {
        return { asked: true, ok: false, text: '', noService: false, hours: [], reason: 'The route for this schedule question is not known.' };
    }
    if (!configs || configs.approvals == null) {
        return { asked: true, ok: false, text: '', noService: false, hours: [], reason: 'The holiday approval for this day could not be read.' };
    }
    setCachedHolidayApprovals(configs.approvals);
    setCachedFestiveNotice(configs.festive || null);
    setCachedRouteSheets(configs.routeSheets || null);
    const db = configs.schedule || null;
    setRouteSheetDatabaseReader(() => db);

    const asked = askedAt ? new Date(askedAt) : new Date();
    const clock = johannesburgClock(asked);
    const days = scheduleDaysAsked(message, clock.iso);
    const includeTimes = asksScheduleTime(message);
    const bits = [`Today is ${clock.label}, ${clock.clock} Johannesburg.`];
    let noService = false;
    const hours = [];
    for (const day of days) {
        const sentence = daySentence(route, code, day, db, includeTimes);
        if (!sentence.ok) {
            return { asked: true, ok: false, text: '', noService: false, hours: [], reason: 'The timetable for this day could not be read.' };
        }
        bits.push(sentence.text);
        if (sentence.noService) noService = true;
        hours.push(...sentence.hours);
    }
    bits.push('Use this fact. Do not add hours, a festive window, or a first train unless this fact states them.');
    return { asked: true, ok: true, text: bits.join(' '), noService, hours, days };
}

export function draftBreaksScheduleFact(reply, fact) {
    if (!fact?.asked || !fact.ok) return '';
    const text = String(reply || '');
    if (!text) return '';
    const saysRunning = /\b(yes[,.]?\s+)?trains? (?:are |is )?running\b/i.test(text)
        || /\btrains? are running\b/i.test(text)
        || /\bfestive season schedule\b/i.test(text);
    const saysNone = /\bno (?:train|trains|service)\b/i.test(text) || /\bnot running\b/i.test(text);
    if (fact.noService && saysRunning && !saysNone) {
        return 'Draft says trains are running on a day the app shows no service.';
    }
    if (fact.noService && !saysNone && /\b(yes|running|festive)\b/i.test(text)) {
        return 'Draft says trains are running on a day the app shows no service.';
    }
    const hours = text.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi) || [];
    const clockHours = text.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g) || [];
    const named = [...hours, ...clockHours];
    if (!named.length) return '';
    const allowed = (fact.hours || []).map((item) => String(item).toLowerCase());
    const factText = String(fact.text || '').toLowerCase();
    const extra = named.find((item) => {
        const clean = item.toLowerCase().replace(/\s+/g, ' ');
        return !allowed.includes(clean) && !factText.includes(clean);
    });
    if (extra) return 'Draft names a time the schedule fact does not contain.';
    return '';
}
