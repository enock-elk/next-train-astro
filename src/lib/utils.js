// --- METRORAIL NEXT TRAIN UTILITIES (V7 06.17 - Guardian Edition) ---
// Pure, stateless helper functions shared across the application.
import { effectiveRouteSheetMode, extraSheetKey, periodSheetReady, tempSheetReady } from './route-sheets.js';

/** True when admin time-sim is pinned to a specific calendar date (not Weekday/Sat/Sun). */
export function simUsesSpecificDate() {
    return typeof window !== 'undefined' && window.__ntSimUseSpecificDate === true;
}

export function pad(num) {
    var s = "00" + num;
    return s.substr(s.length - 2);
}

export function escapeHTML(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, function(m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
}

const APP_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

/**
 * App-wide clock: `7:19 AM` (never locale 07:19).
 */
export function formatAppTime(ts) {
    if (ts == null || ts === '') return '';
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    let hours = d.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes} ${ampm}`;
}

/**
 * App-wide calendar date: `12 Sept 2026` (never locale 2026/09/12).
 * Pass `{ withTime: true }` for `12 Sept 2026, 9:28 PM`.
 */
export function formatAppDate(ts, opts = {}) {
    const withTime = opts === true || !!(opts && opts.withTime);
    if (ts == null || ts === '') return '';
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const date = `${d.getDate()} ${APP_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
    if (!withTime) return date;
    return `${date}, ${formatAppTime(d)}`;
}

/**
 * WhatsApp-style thread/alert date chip: `Today` / `Yesterday` / `12 Sept 2026`.
 */
export function formatThreadDateLabel(ts, now = Date.now()) {
    if (ts == null || ts === '') return '';
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const today = now instanceof Date ? now : new Date(now);
    if (Number.isNaN(today.getTime())) return formatAppDate(d);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return formatAppDate(d);
}

/**
 * Resolve operating day type from calendar DOW + optional holiday schedule type.
 * Calendar Sunday always wins. A Sunday holiday mark stays no service on a Saturday too.
 * WC remaps holiday saturday/public_holiday → public_holiday.
 * Non-WC holidays keep saturday behaviour (including approval value public_holiday).
 */
export function resolveOperatingDayType(calendarDow, holidayType, region) {
    if (calendarDow === 0) return 'sunday';
    if (holidayType === 'sunday') return 'sunday';
    if (holidayType === 'public_holiday' || holidayType === 'saturday') {
        if ((region || 'GP') === 'WC') return 'public_holiday';
        return 'saturday';
    }
    if (holidayType === 'weekday') return 'weekday';
    if (calendarDow === 6) return 'saturday';
    return 'weekday';
}

/**
 * Sheet family used for timetable lookups.
 * WC public holidays use dedicated *_pub sheets; other regions keep Saturday sheets.
 * A bare Sunday with no Sunday tab falls through as weekday for graph fallbacks. Callers that paint the board still stop when that route has no Sunday times.
 */
export function resolveScheduleSheetFamily(dayType, region) {
    if (!dayType || dayType === 'sunday') return 'weekday';
    if (dayType === 'weekday' || dayType === 'monday') return 'weekday';
    if (dayType === 'public_holiday') return region === 'WC' ? 'public_holiday' : 'saturday';
    if (dayType === 'saturday') return 'saturday';
    return 'weekday';
}

/** Timetable sheet family for a logical day type. */
export function usesWeekdayScheduleSheet(dayType, region) {
    return resolveScheduleSheetFamily(dayType, region) === 'weekday' && dayType !== 'sunday';
}

export function usesSaturdayScheduleSheet(dayType, region) {
    return resolveScheduleSheetFamily(dayType, region) === 'saturday';
}

export function usesPublicHolidayScheduleSheet(dayType, region) {
    return resolveScheduleSheetFamily(dayType, region) === 'public_holiday';
}

export function normalizeScheduleSheetDay(dayType, region) {
    if (!dayType || dayType === 'sunday') return 'weekday';
    return resolveScheduleSheetFamily(dayType, region);
}

/** Sheet dates the board and grid may print. UNSPECIFIED is not a date. */
export function usableScheduleDate(raw) {
    if (raw == null) return false;
    const clean = String(raw).replace(/^last updated[:\s-]*/i, '').trim();
    if (!clean || clean.length < 6) return false;
    return !/^(undefined|null|unspecified|unknown)$/i.test(clean);
}

/**
 * Cache slot on the per-route schedules object: weekday_to_a | saturday_to_b | pub_to_a | special_to_a | sunday_to_b.
 * Pass the route when a Sunday or Special sheet may replace that route only.
 */
export function scheduleCacheSlot(dayType, region, ab = 'a', route = null, asOf = null) {
    const dir = ab === 'b' || ab === 'B' ? 'b' : 'a';
    if (route && tempSheetReady(route, asOf)) return `temp_to_${dir}`;
    const period = route ? periodSheetReady(route, asOf) : '';
    if (period === 'scaled') return `scaled_to_${dir}`;
    if (period === 'sun') return `sunday_to_${dir}`;
    if (period === 'sat') return `saturday_to_${dir}`;
    if (period === 'pub') return `pub_to_${dir}`;
    if (period === 'weekday') return `weekday_to_${dir}`;
    if (route) {
        const mode = effectiveRouteSheetMode(route, dayType, asOf);
        if (mode === 'special' || mode === 'sunday') return `${mode}_to_${dir}`;
    }
    const family = resolveScheduleSheetFamily(dayType, region);
    if (family === 'public_holiday') return `pub_to_${dir}`;
    if (family === 'saturday') return `saturday_to_${dir}`;
    return `weekday_to_${dir}`;
}

/**
 * Parsed `$schedules` slots are generic (weekday_to_a, …). Tag them with `_routeId`
 * so a same-region corridor swap cannot paint Mabopane chrome over Pienaarspoort rows.
 */
export function schedulesBelongToRoute(schedules, routeId) {
    if (!routeId || !schedules || typeof schedules !== 'object') return false;
    return String(schedules._routeId || '') === String(routeId);
}

/**
 * Firebase / sheetKeys key for a route direction on the given day type.
 * Sunday with no enabled Sunday or Special sheet returns null, so a bare Sunday
 * does not borrow the weekday tab. Weekday, Saturday, and public-holiday keys are unchanged.
 */
export function routeSheetKeyForDay(route, dayType, ab = 'a', asOf = null) {
    const dir = ab === 'b' || ab === 'B' ? 'b' : 'a';
    const keys = route?.sheetKeys || {};
    if (route && tempSheetReady(route, asOf)) return extraSheetKey(route, 'temp', dir) || null;
    const period = route ? periodSheetReady(route, asOf) : '';
    if (period === 'scaled') return extraSheetKey(route, 'scaled', dir) || null;
    if (period === 'sun') return extraSheetKey(route, 'sunday', dir) || null;
    if (period === 'sat') return keys[`saturday_to_${dir}`] || null;
    if (period === 'pub') return keys[`pub_to_${dir}`] || keys[`saturday_to_${dir}`] || null;
    if (period === 'weekday') return keys[`weekday_to_${dir}`] || null;
    const mode = route ? effectiveRouteSheetMode(route, dayType, asOf) : null;
    if (mode === 'special' || mode === 'sunday') {
        return extraSheetKey(route, mode, dir) || null;
    }
    if (dayType === 'sunday') return null;
    const family = resolveScheduleSheetFamily(dayType, route?.region);
    if (family === 'public_holiday') {
        return keys[`pub_to_${dir}`] || keys[`saturday_to_${dir}`] || null;
    }
    if (family === 'saturday') return keys[`saturday_to_${dir}`] || null;
    return keys[`weekday_to_${dir}`] || null;
}

export function scheduleDayTypeLabel(dayType) {
    if (dayType === 'sunday') return 'No Service';
    if (dayType === 'public_holiday') return 'Public Holiday Schedule';
    if (dayType === 'saturday') return 'Saturday Schedule';
    if (dayType === 'weekday') return 'Weekday Schedule';
    return 'Special schedule';
}

/**
 * WC pub sheets live under westerncape/public_holidays in Firebase and the dump.
 * Flatten so ROUTES.sheetKeys like kap_to_ct_pub resolve as db[key].
 * Keep regional lastUpdated; stash the pub stamp on publicHolidaysLastUpdated.
 */
export function flattenPublicHolidays(db) {
    if (!db || typeof db !== 'object' || Array.isArray(db)) return db;
    const pubNode = db.public_holidays;
    if (!pubNode || typeof pubNode !== 'object' || Array.isArray(pubNode)) return db;
    const rootLastUpdated = db.lastUpdated;
    const pubLastUpdated = pubNode.lastUpdated;
    const { public_holidays: _drop, ...rest } = db;
    const out = { ...rest, ...pubNode };
    delete out.public_holidays;
    if (rootLastUpdated != null) out.lastUpdated = rootLastUpdated;
    if (pubLastUpdated != null) out.publicHolidaysLastUpdated = pubLastUpdated;
    return out;
}

/**
 * Repair common UTF-8-as-Latin1/Windows-1252 mojibake in remote HTML/text
 * (e.g. Firebase notices saved as mojibake em-dash + "Next Train Ops").
 * Bad-side keys use \u escapes so source scanners cannot "fix" them away.
 */
export function repairMojibake(str) {
    if (str == null) return '';
    let s = String(str);
    if (!s) return s;

    // Windows-1252 misread of UTF-8 em dash (E2 80 94) → â + € + ”
    const mojibakeEmDash = '\u00E2\u20AC\u201D';
    // Variant where 0x94 was already an em dash glyph
    const mojibakeEmDashAlt = '\u00E2\u20AC\u2014';
    // Latin-1 misread of same bytes
    const latin1EmDash = '\u00E2\u0080\u0094';
    const exact = [
        [mojibakeEmDash, '\u2014'],
        [mojibakeEmDashAlt, '\u2014'],
        [latin1EmDash, '\u2014'],
        ['\u00E2\u20AC\u201C', '\u2013'], // en dash via CP1252
        ['\u00E2\u0080\u0093', '\u2013'],
        ['\u00E2\u20AC\u00A2', '\u2022'], // bullet via CP1252
        ['\u00E2\u0080\u00A2', '\u2022'],
        ['\u00E2\u20AC\u00A6', '\u2026'],
        ['\u00E2\u0080\u00A6', '\u2026'],
        ['\u00E2\u20AC\u2122', '\u2019'],
        ['\u00E2\u0080\u0099', '\u2019'],
        ['\u00E2\u20AC\u02DC', '\u2018'],
        ['\u00E2\u0080\u0098', '\u2018'],
        ['\u00E2\u20AC\u0153', '\u201C'],
        ['\u00E2\u0080\u009C', '\u201C'],
        ['\u00E2\u20AC\u009D', '\u201D'],
        ['\u00E2\u0080\u009D', '\u201D'],
        ['\u00E2\u2020\u201D', '\u2194'], // â†”
        ['\u00E2\u0086\u0094', '\u2194'],
        ['\u00E2\u02C6\u00A0\u00EF\u00B8\u008F', '⚠️'], // âš ï¸
        ['\u00E2\u009A\u00A0\u00EF\u00B8\u008F', '⚠️'],
        ['\u00E2\u009A\u00A0\uFE0F', '⚠️'],
        ['\u00E2\u009A\u00A0', '\u26A0'],
        ['\u00E2\u02DC\u00A2\uFE0F', '☢️'], // â˜¢️
        ['\u00E2\u0098\u00A2\uFE0F', '☢️'],
        ['\u00E2\u0098\u00A2', '\u2622'],
        ['\u00E2\u009B\u0094', '\u26D4'],
        ['\u00C3\u0097', '\u00D7'],
        ['\u00C2\u00A0', ' '],
        ['\u00C2', ''],
    ];
    for (const [bad, good] of exact) {
        if (bad && s.includes(bad)) s = s.split(bad).join(good);
    }

    // Generic: decode runs that look like UTF-8 misread as Latin-1
    s = s.replace(/[\u00C2-\u00F4][\u0080-\u00FF]{1,5}/g, (match) => {
        try {
            const bytes = Uint8Array.from([...match].map((c) => c.charCodeAt(0) & 0xff));
            const out = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
            if (!out || out.includes('\uFFFD') || out === match) return match;
            return out;
        } catch {
            return match;
        }
    });

    // CP1252 path: map common high chars back to bytes then UTF-8 decode
    s = s.replace(/[\u00C2-\u00F4](?:[\u0080-\u00FF]|[\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013\u2014\u2018\u2019\u201C\u201D\u2020\u2021\u2022\u2026\u2030\u20AC\u2122]){1,6}/g, (match) => {
        const cp1252 = {
            0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
            0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
            0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
            0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
            0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
            0x017E: 0x9E, 0x0178: 0x9F,
        };
        try {
            const bytes = Uint8Array.from([...match].map((ch) => {
                const cp = ch.codePointAt(0);
                if (cp <= 0xff) return cp;
                return cp1252[cp] != null ? cp1252[cp] : cp;
            }).filter((b) => b <= 0xff));
            const out = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
            if (!out || out.includes('\uFFFD') || out === match) return match;
            return out;
        } catch {
            return match;
        }
    });

    return s;
}

/** Adaptable SVG bidirectional arrow for route labels (replaces ↔ emoji / text). */
export function routeArrowSvg(className = 'inline-block w-3.5 h-3.5 mx-0.5 align-[-2px] text-current shrink-0') {
    return `<svg class="${className}" viewBox="0 0 24 12" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M5 6h14M8 3L5 6l3 3M16 3l3 3-3 3" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** One-way arrow for a train that reaches the named end. Not an emoji. */
export function destArrowSvg(className = 'inline-block w-3.5 h-3.5 shrink-0') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function safeRouteInk(colorClass) {
    const c = String(colorClass || '').trim();
    return /^text-(?:\[[#0-9A-Fa-f]+\]|[a-z0-9-]+)$/.test(c) ? c : '';
}

/** `text-[#00a650]` from ROUTES colorClass to `#00a650`. Anything else is ignored. */
export function routeHexFromClass(colorClass) {
    const raw = String(colorClass || '').trim();
    const m = /^text-\[(#[0-9A-Fa-f]{6})\]$/.exec(raw);
    if (m) return m[1].toLowerCase();
    if (raw === 'text-yellow-500') return '#eab308';
    return '';
}

function channelLum(v) {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relLum(rgb) {
    return 0.2126 * channelLum(rgb[0]) + 0.7152 * channelLum(rgb[1]) + 0.0722 * channelLum(rgb[2]);
}

function contrastRatio(a, b) {
    const hi = Math.max(relLum(a), relLum(b));
    const lo = Math.min(relLum(a), relLum(b));
    return (hi + 0.05) / (lo + 0.05);
}

function hexToRgb(hex) {
    const n = parseInt(String(hex || '').replace('#', ''), 16);
    if (!Number.isFinite(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb) {
    return `#${rgb.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Line colour for the route name. Keeps the route hue, and darkens or
 * lightens it until it clears 4.5:1 on the card behind it.
 * `backgroundCss` is a computed `rgb()` / `rgba()` string.
 */
export function readableRouteInk(hex, backgroundCss) {
    const fg = hexToRgb(hex);
    if (!fg) return '';
    const m = String(backgroundCss || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    const bg = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
    if (contrastRatio(fg, bg) >= 4.5) return rgbToHex(fg);
    const toward = relLum(bg) > 0.4 ? [26, 20, 8] : [255, 255, 255];
    let mixed = fg;
    for (let i = 1; i <= 16; i += 1) {
        const t = i / 16;
        mixed = fg.map((c, k) => Math.round(c * (1 - t) + toward[k] * t));
        if (contrastRatio(mixed, bg) >= 4.5) break;
    }
    return rgbToHex(mixed);
}

/**
 * Destination line. Route colour is a small mark, never the text.
 * kind `to` is an arrow plus the end, in neutral ink.
 * kind `from` is a hairline outline chip: a dot in the line colour, the word From, the end.
 * kind `caution` is the warning triangle plus the real last stop, in danger red.
 * `spoken` is the accessible name. The drawn line is hidden from screen readers.
 */
export function trainEndLabelHtml({ kind = 'to', name = '', colorClass = '', spoken = '', size = 'md', align = 'end' } = {}) {
    const safe = escapeHTML(name || '');
    const hex = routeHexFromClass(colorClass);
    const place = align === 'center' ? 'nt-end-center' : 'nt-end-right';
    const scale = size === 'sm' ? ' nt-end-sm' : '';
    const sr = spoken ? `<span class="sr-only">${escapeHTML(spoken)}</span>` : '';
    let inner;
    let tone = '';
    if (kind === 'from') {
        const style = hex ? ` style="--nt-route:${hex}"` : '';
        inner = `<span class="nt-end-from"${style}>${hex ? '<span class="nt-end-dot"></span>' : ''}<span class="nt-end-word">From</span><span class="nt-end-name">${safe}</span></span>`;
    } else if (kind === 'caution') {
        tone = ' nt-end-caution';
        inner = `${warningTriangleSvg('inline-block w-3.5 h-3.5 shrink-0')}<span class="nt-end-name">${safe}</span>`;
    } else {
        inner = `${destArrowSvg()}<span class="nt-end-name">${safe || 'terminus'}</span>`;
    }
    return `<span class="nt-end ${place}${scale}${tone}">${sr}<span class="nt-end-line" aria-hidden="true">${inner}</span></span>`;
}

/** Line colour for a journey stored under the route's display name. */
export function routeInkClass(routes, sourceName) {
    const want = String(sourceName || '').trim().toLowerCase();
    if (!want || !routes) return '';
    const match = Object.values(routes).find((r) => String(r?.name || '').trim().toLowerCase() === want);
    return safeRouteInk(match?.colorClass || '');
}

/** Inline style that feeds the 3px route stripe (`.nt-row-stripe`). Empty when there is no valid hex. */
export function routeStripeStyle(colorClass) {
    const hex = routeHexFromClass(colorClass);
    return hex ? ` style="--nt-route:${hex}"` : '';
}

/** Warning triangle used on shared-corridor "To …" pills (no emoji). */
export function warningTriangleSvg(className = 'inline-block w-3 h-3 mr-0.5 align-[-2px] shrink-0') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`;
}

/** Plain-text route label for titles / a11y (uses ↔). */
export function formatRouteLabelPlain(raw) {
    if (typeof raw !== 'string' || !raw) return 'Select a route';
    return raw.replace(/\s*<->\s*/g, ' ↔ ').replace(/\s*↔\s*/g, ' ↔ ').trim();
}

/**
 * Grid direction is named for its destination. Route labels are named
 * origin-first, so a "Hercules ↔ Koedoespoort" timetable starts with the
 * sheet travelling away from Hercules, toward destB.
 */
export function routePrimaryGridDirection(route) {
    if (!route) return 'A';
    const cleanEnd = (value) => normalizeStationName(String(value || '').replace(/\s+STATION$/i, ''));
    const firstLabel = formatRouteLabelPlain(route.name).split('↔')[0]?.trim() || '';
    const first = cleanEnd(firstLabel);
    const destA = cleanEnd(route.destA);
    const destB = cleanEnd(route.destB);
    if (first && first === destA) return 'B';
    if (first && first === destB) return 'A';
    return 'A';
}

/** Day keys an admin can isolate for `_grid_notice` banners. */
export const GRID_NOTICE_DAY_KEYS = ['weekday', 'saturday', 'sunday', 'public_holiday'];

function normalizeGridNoticeDay(dayType) {
    const key = String(dayType || '').trim().toLowerCase();
    if (key === 'public_holiday' || key === 'holiday') return 'public_holiday';
    if (key === 'saturday') return 'saturday';
    if (key === 'sunday') return 'sunday';
    return 'weekday';
}

/**
 * Route-wide timetable banner: missing `days` means every schedule (legacy).
 * Once any weekday / Saturday / Sunday / public-holiday flag is stored, only
 * the ticked schedules paint the banner.
 */
export function gridNoticeShowsOnDay(notice, dayType) {
    if (!notice) return false;
    const days = notice.days;
    if (days == null) return true;
    const key = normalizeGridNoticeDay(dayType);
    if (Array.isArray(days)) {
        if (!days.length) return true;
        return days.map((d) => normalizeGridNoticeDay(d)).includes(key);
    }
    if (typeof days !== 'object') return true;
    const configured = GRID_NOTICE_DAY_KEYS.some((k) => days[k] === true || days[k] === false);
    if (!configured) return true;
    return days[key] === true;
}

/** Omitted surface keeps legacy exclusions visible in both the app and timetable grid. */
export function exclusionAppliesToSurface(rule, surface = 'in_app') {
    if (!rule) return false;
    const configured = rule.surface === 'in_app' || rule.surface === 'grid'
        ? rule.surface
        : 'both';
    if (configured === 'both') return true;
    return surface === 'grid' || surface === 'export'
        ? configured === 'grid'
        : configured === 'in_app';
}

/**
 * Solid swatch for a route's map colour. Full class strings so Tailwind
 * keeps them. Gauteng values follow the network map; other regions keep
 * the colour they already shipped with.
 */
export function lineSwatchClass(colorClass, kind = 'bg') {
    const c = String(colorClass || '');
    const border = kind === 'border';
    if (c.includes('#937e3b')) return border ? 'border-[#937e3b]' : 'bg-[#937e3b]';
    if (c.includes('#ec008c')) return border ? 'border-[#ec008c]' : 'bg-[#ec008c]';
    if (c.includes('#f58220')) return border ? 'border-[#f58220]' : 'bg-[#f58220]';
    if (c.includes('#f5821f')) return border ? 'border-[#f5821f]' : 'bg-[#f5821f]';
    if (c.includes('#00b9f1')) return border ? 'border-[#00b9f1]' : 'bg-[#00b9f1]';
    if (c.includes('#0071bb')) return border ? 'border-[#0071bb]' : 'bg-[#0071bb]';
    if (c.includes('#ed262e')) return border ? 'border-[#ed262e]' : 'bg-[#ed262e]';
    if (c.includes('#ee1a24')) return border ? 'border-[#ee1a24]' : 'bg-[#ee1a24]';
    if (c.includes('#ee2f33')) return border ? 'border-[#ee2f33]' : 'bg-[#ee2f33]';
    if (c.includes('#036630')) return border ? 'border-[#036630]' : 'bg-[#036630]';
    if (c.includes('#00a651')) return border ? 'border-[#00a651]' : 'bg-[#00a651]';
    if (c.includes('#00a650')) return border ? 'border-[#00a650]' : 'bg-[#00a650]';
    if (c.includes('#a9cf41')) return border ? 'border-[#a9cf41]' : 'bg-[#a9cf41]';
    if (c.includes('#a6ce38')) return border ? 'border-[#a6ce38]' : 'bg-[#a6ce38]';
    if (c.includes('#8f5644')) return border ? 'border-[#8f5644]' : 'bg-[#8f5644]';
    if (c.includes('#00b9f3')) return border ? 'border-[#00b9f3]' : 'bg-[#00b9f3]';
    if (c.includes('#2d88c7')) return border ? 'border-[#2d88c7]' : 'bg-[#2d88c7]';
    if (c.includes('#fad561')) return border ? 'border-[#fad561]' : 'bg-[#fad561]';
    if (c.includes('#0abcf2')) return border ? 'border-[#0abcf2]' : 'bg-[#0abcf2]';
    if (c.includes('#6f2729')) return border ? 'border-[#6f2729]' : 'bg-[#6f2729]';
    if (c.includes('#887c4c')) return border ? 'border-[#887c4c]' : 'bg-[#887c4c]';
    if (c.includes('pink')) return border ? 'border-pink-600' : 'bg-pink-600';
    if (c.includes('sky-700') || c.includes('sky-800')) return border ? 'border-sky-700' : 'bg-sky-700';
    if (c.includes('sky')) return border ? 'border-sky-500' : 'bg-sky-500';
    if (c.includes('green-800')) return border ? 'border-green-800' : 'bg-green-800';
    if (c.includes('green-600')) return border ? 'border-green-600' : 'bg-green-600';
    if (c.includes('lime')) return border ? 'border-lime-500' : 'bg-lime-500';
    if (c.includes('green')) return border ? 'border-green-500' : 'bg-green-500';
    if (c.includes('orange')) return border ? 'border-orange-500' : 'bg-orange-500';
    if (c.includes('purple')) return border ? 'border-purple-500' : 'bg-purple-500';
    if (c.includes('indigo')) return border ? 'border-indigo-500' : 'bg-indigo-500';
    if (c.includes('yellow-600')) return border ? 'border-yellow-600' : 'bg-yellow-600';
    if (c.includes('yellow')) return border ? 'border-yellow-500' : 'bg-yellow-500';
    if (c.includes('red-600')) return border ? 'border-red-600' : 'bg-red-600';
    if (c.includes('red')) return border ? 'border-red-500' : 'bg-red-500';
    if (c.includes('blue')) return border ? 'border-blue-500' : 'bg-blue-500';
    return border ? 'border-gray-400' : 'bg-gray-400';
}

/** HTML route label with SVG arrow between corridor ends. */
export function formatRouteLabelHtml(raw) {
    if (typeof raw !== 'string' || !raw) return escapeHTML('Select a route');
    const parts = raw.split(/\s*<->\s*|\s*↔\s*/);
    if (parts.length < 2) return escapeHTML(raw.trim());
    return parts.map((p) => escapeHTML(p.trim())).filter(Boolean).join(routeArrowSvg());
}

/** Visible "JHB" stands for Johannesburg. Ids such as JHB_WEST are left alone. */
/** Corridor group names in sentence case ("Northern corridor"). Line names stay proper nouns. */
export function corridorEyebrowLabel(label) {
    return String(label || '').replace(/\b(Corridor|Routes)\b/g, (w) => w.toLowerCase());
}

export function expandJhbLabel(text) {
    return String(text ?? '').replace(/\bJHB\b/g, 'Johannesburg');
}

const fittedLabels = new WeakMap();

/**
 * Paint the long label only when it stays on one line inside `el`.
 * Otherwise keep the short label. Nowrap stays only when that short
 * label also fits. A heading that still needs two lines can wrap.
 */
export function applyFittedLabel(el, shortValue, longValue, asHtml = false) {
    if (!el) return;
    const short = shortValue == null ? '' : String(shortValue);
    const long = longValue == null ? short : String(longValue);
    const read = () => (asHtml ? el.innerHTML : el.textContent);
    // Every board refresh refits the same route labels, and a fit forces two
    // to four layouts. Skip it while the text, the box and the rendered width
    // (font, pack) are where the last fit left them.
    const last = fittedLabels.get(el);
    if (last && last.short === short && last.long === long && last.asHtml === asHtml
        && el.style.whiteSpace === 'nowrap' && el.style.overflow === 'hidden' && last.out === read()
        && last.width === el.clientWidth && last.scroll === el.scrollWidth) {
        return;
    }
    fittedLabels.delete(el);
    const write = (value) => {
        if (asHtml) el.innerHTML = value;
        else el.textContent = value;
    };
    el.style.whiteSpace = 'nowrap';
    el.style.overflow = 'hidden';
    el.style.maxWidth = '100%';
    if (typeof window !== 'undefined' && window.getComputedStyle) {
        const display = window.getComputedStyle(el).display;
        if (display === 'inline') el.style.display = 'inline-block';
    }
    let width = 0;
    let scroll = 0;
    const fits = () => {
        width = el.clientWidth;
        scroll = el.scrollWidth;
        return width > 0 && scroll <= width + 1;
    };
    const release = () => {
        el.style.whiteSpace = '';
        el.style.overflow = '';
    };
    // Only a one-line fit with nothing longer left to try is kept. A short
    // fallback must retry the long label: a narrower font or pack, or a box
    // that was unmeasured, can let it fit without the box changing width.
    const remember = () => {
        fittedLabels.set(el, { short, long, asHtml, out: read(), width, scroll });
    };
    const onlyShort = !long || long === short;
    if (onlyShort || el.clientWidth <= 0) {
        write(short);
        if (!fits()) release();
        else if (onlyShort) remember();
        return;
    }
    write(long);
    if (fits()) {
        remember();
        return;
    }
    write(short);
    if (!fits()) release();
}

/**
 * applyFittedLabel for a whole list ({ el, short, long, asHtml }), with every
 * read batched between writes. Per node it forced 2–4 layouts, so a route menu
 * cost dozens of reflows on open. Only for nodes that each sit on their own
 * row: a sibling's label must not change the width another is measured in.
 */
export function applyFittedLabels(items) {
    if (!items.length) return;
    const write = (it, value) => {
        if (it.asHtml) it.el.innerHTML = value;
        else it.el.textContent = value;
    };
    const fits = (el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1;
    const release = (el) => {
        el.style.whiteSpace = '';
        el.style.overflow = '';
    };
    items.forEach(({ el }) => {
        el.style.whiteSpace = 'nowrap';
        el.style.overflow = 'hidden';
        el.style.maxWidth = '100%';
    });
    if (typeof window !== 'undefined' && window.getComputedStyle) {
        const inline = items.filter(({ el }) => window.getComputedStyle(el).display === 'inline');
        inline.forEach(({ el }) => { el.style.display = 'inline-block'; });
    }
    const tryLong = items.map((it) => !!it.long && it.long !== it.short && it.el.clientWidth > 0);
    items.forEach((it, i) => write(it, tryLong[i] ? it.long : it.short));
    const firstFits = items.map(({ el }) => fits(el));
    const retryShort = [];
    items.forEach((it, i) => {
        if (firstFits[i]) return;
        if (tryLong[i]) {
            write(it, it.short);
            retryShort.push(it);
        } else {
            release(it.el);
        }
    });
    const shortFits = retryShort.map(({ el }) => fits(el));
    retryShort.forEach((it, i) => {
        if (!shortFits[i]) release(it.el);
    });
}

/** Route-name nodes marked with data-route-raw. */
export function fitRouteNameNodes(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const items = [];
    root.querySelectorAll('[data-route-raw]').forEach((el) => {
        const raw = el.getAttribute('data-route-raw') || '';
        items.push({
            el,
            short: formatRouteLabelHtml(raw),
            long: formatRouteLabelHtml(expandJhbLabel(raw)),
            asHtml: true,
        });
    });
    applyFittedLabels(items);
}

/** Plain-text nodes marked with data-jhb-short / data-jhb-long. */
export function fitJhbNodes(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const items = [];
    root.querySelectorAll('[data-jhb-long]').forEach((el) => {
        items.push({
            el,
            short: el.getAttribute('data-jhb-short') || '',
            long: el.getAttribute('data-jhb-long') || '',
            asHtml: false,
        });
    });
    applyFittedLabels(items);
}

/** True for timetable clock cells (rejects notes like "Monte", dashes, blanks). */
export function isRealTime(val) {
    if (val == null) return false;
    const s = String(val).trim();
    if (!s || s === '-' || s === '—' || s === '–') return false;
    return /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s);
}

/** Sheet cell EXPRESS means the train does not call at that station. */
export function isExpressSkip(val) {
    return String(val || '').trim().toUpperCase() === 'EXPRESS';
}

/** Reserved timetable row. Not a station. Cells name the branch a train takes. */
export function isVariantStationName(rawName) {
    const bare = String(rawName || '').replace(/ STATION$/i, '').trim().toUpperCase();
    return bare === 'VARIANT';
}

const SHEET_META_COLS = new Set(['STATION', 'COORDINATES', 'KM_MARK', 'row_index']);

/**
 * Branch code for a via note.
 * Sheets spell a Monte Vista working as one cell "Via MV", or as
 * Woodstock "via" / Salt River "Monte" / Koeberg Rd "Vista".
 * A timed call at Maitland is the normal line, not a via mark.
 */
export function canonicalViaCode(code) {
    const key = String(code || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (key === 'MONTE_VISTA' || key === 'VIA_MV' || key === 'VIA_MONTE_VISTA') return 'MONTE_VISTA';
    if (key === 'MAITLAND' || key === 'VIA_MAITLAND') return 'MAITLAND';
    return '';
}

/** Codes an admin may store. Sheet prose is recognised separately. */
export function adminViaCode(code) {
    const key = String(code || '').trim().toUpperCase();
    if (key === 'MONTE_VISTA' || key === 'MAITLAND') return key;
    return '';
}

/**
 * A train that might not run. Printed as 50%, PROVISIONAL, or NOT_GUARANTEED.
 * A clock, EXPRESS, and via words are not this mark.
 */
export function isProvisionalToken(val) {
    const raw = String(val || '').trim().toUpperCase();
    if (!raw || raw === '-' || raw === '—' || raw === '–') return false;
    if (isRealTime(raw) || isExpressSkip(raw)) return false;
    if (raw === '50%' || raw === 'PROVISIONAL' || raw === 'NOT_GUARANTEED' || raw === 'NOT GUARANTEED') return true;
    const key = raw.replace(/[%_\s-]+/g, '_').replace(/^_+|_+$/g, '');
    return key === 'PROVISIONAL' || key === '50' || key === 'NOT_GUARANTEED';
}

/**
 * Train id → true when the sheet says the working is not guaranteed.
 * Structured `schedule.provisional` wins, then a VARIANT cell, then any cell token.
 */
export function provisionalMapFromSchedule(schedule) {
    const map = {};
    const sheet = schedule?.provisional;
    if (sheet && typeof sheet === 'object' && !Array.isArray(sheet)) {
        for (const [id, code] of Object.entries(sheet)) {
            if (code === true || isProvisionalToken(code)) map[String(id)] = true;
        }
    }
    const rows = schedule?.rows || [];
    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        for (const [col, val] of Object.entries(row)) {
            if (SHEET_META_COLS.has(col) || map[String(col)]) continue;
            if (isProvisionalToken(val)) map[String(col)] = true;
        }
    }
    return map;
}

/** Known branch codes. Display label, or empty when the code is not a branch. */
export function variantViaLabel(code) {
    const key = canonicalViaCode(code);
    if (key === 'MONTE_VISTA') return 'Monte Vista';
    if (key === 'MAITLAND') return 'Maitland';
    return '';
}

function viaNoteToken(val) {
    const raw = String(val || '').trim();
    if (!raw || raw === '-' || raw === '—' || raw === '–') return '';
    if (isRealTime(raw) || isExpressSkip(raw)) return '';
    if (raw.length > 24) return '';
    const token = raw.toUpperCase().replace(/[^A-Z]/g, '');
    if (!token || token.length > 12) return '';
    return token;
}

function tokensInOrder(tokens, words) {
    let index = 0;
    for (const token of tokens) {
        if (token === words[index]) index += 1;
        if (index === words.length) return true;
    }
    return false;
}

/**
 * Train id → "Monte Vista" or "Maitland" from sheet structure.
 *
 * Priority inside the sheet:
 * 1. Explicit `schedule.via` map (structured Firebase field)
 * 2. VARIANT meta row
 * 3. Legacy cell prose (`via`/`Monte`/`Vista`, `Via MV`) — kept for older dumps
 *
 * A real clock at Monte Vista or Maitland does not mark the column.
 */
export function variantMapFromSchedule(schedule) {
    const map = {};
    const notes = {};
    const rows = schedule?.rows || [];

    // 1) Structured sheet field: { "3201": "MONTE_VISTA", ... }
    const sheetVia = schedule?.via;
    if (sheetVia && typeof sheetVia === 'object' && !Array.isArray(sheetVia)) {
        for (const [id, code] of Object.entries(sheetVia)) {
            const label = variantViaLabel(code);
            if (label) map[String(id)] = label;
        }
    }

    // 2) VARIANT row (only fills trains not already set by schedule.via)
    for (const row of rows) {
        if (!isVariantStationName(row?.STATION)) continue;
        for (const [col, val] of Object.entries(row)) {
            if (SHEET_META_COLS.has(col) || map[String(col)]) continue;
            const label = variantViaLabel(val);
            if (label) map[String(col)] = label;
        }
    }

    // 3) Legacy prose in station cells (back-compat until dumps are cleaned)
    for (const row of rows) {
        if (isVariantStationName(row?.STATION)) continue;
        for (const [col, val] of Object.entries(row)) {
            if (SHEET_META_COLS.has(col) || map[String(col)]) continue;
            const direct = canonicalViaCode(val);
            if (direct) {
                map[String(col)] = variantViaLabel(direct);
                continue;
            }
            const token = viaNoteToken(val);
            if (!token) continue;
            const id = String(col);
            if (!notes[id]) notes[id] = [];
            notes[id].push(token);
        }
    }
    for (const [col, tokens] of Object.entries(notes)) {
        if (map[col]) continue;
        if (tokensInOrder(tokens, ['VIA', 'MONTE', 'VISTA'])) map[col] = 'Monte Vista';
        else if (tokensInOrder(tokens, ['VIA', 'MAITLAND'])) map[col] = 'Maitland';
    }
    return map;
}

/**
 * Sheet structure first (via map → VARIANT → prose). Admin `grid_order.via`
 * replaces the sheet note for that train (operator force).
 */
export function mergeVariantLabels(schedule, adminVia) {
    const map = variantMapFromSchedule(schedule);
    if (!adminVia || typeof adminVia !== 'object' || Array.isArray(adminVia)) return map;
    for (const [id, code] of Object.entries(adminVia)) {
        const label = variantViaLabel(adminViaCode(code));
        if (label) map[String(id)] = label;
    }
    return map;
}

const VIA_TRAIN_RE = /^\d{4}[a-zA-Z]*$/;

/** `{ trainId: 'MONTE_VISTA' | 'MAITLAND' }` from a grid-order RTDB record. */
export function viaCodesFromGridOrderRecord(record) {
    const via = record?.via;
    if (!via || typeof via !== 'object' || Array.isArray(via)) return {};
    const out = {};
    for (const [id, code] of Object.entries(via)) {
        const train = String(id || '').trim();
        const norm = adminViaCode(code);
        if (!VIA_TRAIN_RE.test(train) || !norm) continue;
        out[train] = norm;
    }
    return out;
}

/**
 * Full PUT body for config/grid_order/{region}/{sheetKey}.
 * A reset drops the saved order and keeps via. An empty via map is omitted
 * so the replace clears marks the operator removed.
 */
export function buildGridOrderWriteRecord({ order, via, action, updatedAt, updatedBy, source } = {}) {
    const record = {
        updatedAt: Number(updatedAt) || Date.now(),
        updatedBy: String(updatedBy || 'unknown'),
        source: String(source || 'admin'),
    };
    if (action === 'reset') record.action = 'reset';
    else if (Array.isArray(order)) record.order = order.slice();
    const clean = viaCodesFromGridOrderRecord({ via });
    if (Object.keys(clean).length) record.via = clean;
    return record;
}

export function formatTimeDisplay(timeStr) {
    if (!isRealTime(timeStr)) return "--:--";
    const parts = String(timeStr).trim().split(':');
    const hour = parseInt(parts[0], 10);
    const minute = parseInt(parts[1], 10);
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Shared-corridor pill label: "Cape Town <-> Retreat" → "Retreat".
 * Strips parenthetical line suffixes so the time box stays short.
 */
export function shortSharedSourceLabel(sourceRoute) {
    let rawName = String(sourceRoute || '').replace(/\bRoute\b/gi, '').trim();
    let routeName = rawName;
    if (rawName.includes('<->')) routeName = rawName.split('<->')[1].trim();
    else if (rawName.includes('•')) routeName = rawName.split('•')[1].trim();
    else if (rawName.includes('↔')) routeName = rawName.split('↔')[1].trim();
    routeName = routeName.replace(/\s*\([^)]*\)\s*$/g, '').trim();
    return routeName || rawName;
}

export function normalizeStationName(name) {
    if (!name) return "";
    return String(name)
        .toUpperCase()
        .replace(/ STATION/g, '')  
        .replace(/-/g, ' ')        
        .replace(/\s+/g, ' ')      
        .trim();
}

/**
 * Typed nicknames → canonical index keys (after normalizeStationName).
 * Exact PARK is Johannesburg Park Station. Kempton Park / Ellis Park / Loftus
 * keep their full names (no substring alias).
 * Pretoria-N / Pretoria Wes are the dump keys; commuters type North / West.
 */
export const STATION_ALIASES = Object.freeze({
    'PARK': 'JOHANNESBURG',
    'JOHANNESBURG PARK': 'JOHANNESBURG',
    'JHB PARK': 'JOHANNESBURG',
    'BOSMAN': 'PRETORIA',
    'PRETORIA BOSMAN': 'PRETORIA',
    'PRETORIA NORTH': 'PRETORIA N',
    'PTA NORTH': 'PRETORIA N',
    'PRETORIA WEST': 'PRETORIA WES',
    'PTA WEST': 'PRETORIA WES',
    'WALTLOO': 'WALTOO',
});

export function resolveStationAlias(raw) {
    const norm = normalizeStationName(raw);
    if (!norm) return '';
    return STATION_ALIASES[norm] || '';
}

/**
 * Dump keys commuters should not read. Lookup values stay PRETORIA-N / PRETORIA WES.
 * Other names stay as stored (board caps). SEO title case is stationLabel.
 */
const COMMUTER_STATION_LABELS = Object.freeze({
    'PRETORIA-N': 'PRETORIA NORTH',
    'PRETORIA N': 'PRETORIA NORTH',
    'PRETORIA NORTH': 'PRETORIA NORTH',
    'PRETORIA WES': 'PRETORIA WEST',
    'PRETORIA WEST': 'PRETORIA WEST',
    WALTOO: 'WALTLOO',
    WALTLOO: 'WALTLOO',
});

export function commuterStationName(raw) {
    const cleaned = String(raw || '').replace(/\s+STATION$/i, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    return COMMUTER_STATION_LABELS[cleaned.toUpperCase()] || cleaned;
}

/**
 * Title case for the full train sheet and the other lists that already
 * title-case every stop. Pretoria North and Pretoria West follow the same
 * case as Belle-Ombre. Board pickers stay on commuterStationName.
 */
export function sheetStationTitle(raw) {
    return displayStationName(raw);
}

const STATION_ACRONYMS = new Set(['CBD', 'UJ', 'UWC', 'CPUT', 'TUT']);
const STATION_LOWER_PARTICLES = new Set(['der', 'den']);

function titleStationWord(word, index) {
    if (!word) return word;
    if (STATION_ACRONYMS.has(word.toUpperCase())) return word.toUpperCase();
    // Dump spelling kwaMASHU / kwaNDENGEZI: keep the lower kwa prefix.
    const kwa = word.match(/^kwa([A-Z].*)$/);
    if (kwa) return `kwa${kwa[1].charAt(0)}${kwa[1].slice(1).toLowerCase()}`;
    const lower = word.toLowerCase();
    if (index > 0 && STATION_LOWER_PARTICLES.has(lower)) return lower;
    // Only the first letter rises. Duff's stays Duff's, not Duff'S.
    return lower.replace(/[a-z]/, (ch) => ch.toUpperCase());
}

/**
 * Commuter-facing station name in normal case (Atteridgeville, Duff's Road,
 * kwaMashu, Van der Stel). Display only: keys, lookups and the timetable
 * grid / PNG export keep their stored capitals (timetableStationName).
 */
export function displayStationName(raw) {
    const named = commuterStationName(raw);
    if (!named) return '';
    let index = 0;
    return named.split(/(\s+|-)/).map((part) => {
        if (!part || /^(\s+|-)$/.test(part)) return part;
        return titleStationWord(part, index++);
    }).join('');
}

/**
 * In-app timetable and the downloaded sheet. Rows are stored in capitals.
 * A corrected spelling (Waltloo, Pretoria North) stays in those capitals.
 * A mixed dump name such as kwaMASHU is left as stored.
 */
export function timetableStationName(raw) {
    const cleaned = String(raw || '').replace(/\s+STATION$/i, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    const named = commuterStationName(cleaned);
    if (cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned)) return named.toUpperCase();
    return named;
}

/** Visible station text in the planner fields. Lookups use the stored key. */
export function plannerStationDisplayName(canonical) {
    return displayStationName(canonical);
}

/**
 * The board shows PRETORIA WEST while the timetable key stays PRETORIA WES.
 * A pick is the same station when either form matches.
 */
export function stationLabelsMatch(shown, stored) {
    const a = normalizeStationName(shown);
    const b = normalizeStationName(String(stored || '').replace(/ STATION/gi, ''));
    if (!a || !b) return false;
    if (a === b) return true;
    const canon = (name) => {
        const alias = STATION_ALIASES[name];
        return alias ? normalizeStationName(alias) : name;
    };
    const ca = canon(a);
    const cb = canon(b);
    if (ca === cb || ca === b || a === cb) return true;
    const da = normalizeStationName(commuterStationName(shown));
    const db = normalizeStationName(commuterStationName(stored));
    return !!(da && db && (da === db || da === b || a === db || da === cb || ca === db));
}

/** True when a typed or tapped label finds this timetable station. */
export function stationQueryHits(storedName, rawFilter) {
    const val = String(rawFilter || '').trim().toUpperCase();
    if (!val) return true;
    const valNorm = normalizeStationName(rawFilter);
    if (String(storedName || '').toUpperCase().includes(val)) return true;
    const display = normalizeStationName(commuterStationName(storedName));
    if (display && (display.includes(val) || (valNorm && display.includes(valNorm)))) return true;
    if (valNorm && stationLabelsMatch(rawFilter, storedName)) return true;
    if (valNorm.length >= 5) {
        return Object.entries(STATION_ALIASES).some(([key, canon]) =>
            (key === valNorm || key.startsWith(valNorm)) && stationLabelsMatch(canon, storedName)
        );
    }
    return false;
}

/**
 * Resolve typed / shared planner text to a name present in `list` (master index keys).
 * Accepts aliases (Bosman → PRETORIA) and unique substring matches.
 */
export function resolvePlannerStationInput(raw, list) {
    if (raw == null) return '';
    let clean = String(raw).trim();
    if (!clean) return '';
    try { clean = decodeURIComponent(clean); } catch { /* already decoded */ }
    clean = clean.replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
    const listArr = Array.isArray(list) ? list : [];
    const norm = normalizeStationName(clean);
    if (!norm) return '';
    const want = STATION_ALIASES[norm] || norm;

    const exact = listArr.find((s) => {
        const b = normalizeStationName(s);
        return b === want || b === norm || String(s).toUpperCase() === clean.toUpperCase();
    });
    if (exact) return exact;

    const matches = listArr.filter((s) => {
        const b = normalizeStationName(s);
        return b.includes(want) || want.includes(b);
    });
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
        const prefer = matches.find((s) => normalizeStationName(s) === want)
            || matches.find((s) => normalizeStationName(s) === norm);
        if (prefer) return prefer;
        const shortest = [...matches].sort((a, b) => normalizeStationName(a).length - normalizeStationName(b).length)[0];
        if (shortest && normalizeStationName(shortest) === want) return shortest;
    }

    // Prefix on an alias key (BOSMA → BOSMAN). Skip short tokens like PARK.
    if (norm.length >= 5) {
        const canons = [...new Set(
            Object.entries(STATION_ALIASES)
                .filter(([k]) => k === norm || k.startsWith(norm))
                .map(([, v]) => v)
        )];
        if (canons.length === 1) {
            const hit = listArr.find((s) => normalizeStationName(s) === canons[0]);
            if (hit) return hit;
        }
    }
    return '';
}

export function masterListHasStation(name, masterList) {
    if (!name || !Array.isArray(masterList) || masterList.length === 0) return false;
    return !!resolvePlannerStationInput(name, masterList);
}

export function timeToSeconds(timeStr) {
    try {
        if (!timeStr) return 0;
        const parts = timeStr.split(':').map(Number);
        const h = parts[0] || 0; const m = parts[1] || 0; const s = parts[2] || 0;
        return (h * 3600) + (m * 60) + s;
    } catch (e) { return 0; }
}

// --- GEOSPATIAL HELPERS ---

export function deg2rad(deg) { 
    return deg * (Math.PI/180); 
}

export function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon/2) * Math.sin(dLon/2); 
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    return R * c; 
}

/** Parse "lat, lon" timetable cells or { lat, lon } index entries. Invalid/blank → null. */
export function parseStationLatLon(raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw === 'object') {
        const lat = Number(raw.lat);
        const lon = Number(raw.lon ?? raw.lng);
        if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
        return null;
    }
    const parts = String(raw).split(',').map((s) => parseFloat(String(s).trim()));
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        return { lat: parts[0], lon: parts[1] };
    }
    return null;
}

export function timetableSheetRows(sheet) {
    if (!sheet) return [];
    if (Array.isArray(sheet)) return sheet;
    if (typeof sheet !== 'object') return [];
    if (Array.isArray(sheet.rows)) return sheet.rows;
    return Object.keys(sheet)
        .filter((k) => k !== 'lastUpdated' && k !== 'headers' && k !== 'rows')
        .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
        .map((k) => sheet[k])
        .filter((r) => r && typeof r === 'object');
}

/** First finite COORDINATES cell for this station across timetable sheets. */
export function coordsFromTimetableSheets(stationName, sheets = []) {
    const want = normalizeStationName(stationName);
    if (!want) return null;
    for (const sheet of sheets) {
        for (const row of timetableSheetRows(sheet)) {
            const name = row?.STATION ?? row?.station;
            if (normalizeStationName(name) !== want) continue;
            const parsed = parseStationLatLon(row.COORDINATES ?? row.coordinates);
            if (parsed) return parsed;
        }
    }
    return null;
}

export function weekdaySheetsForRoute(route, schedules, database) {
    const sheets = [];
    if (schedules?.weekday_to_a) sheets.push(schedules.weekday_to_a);
    if (schedules?.weekday_to_b) sheets.push(schedules.weekday_to_b);
    const keys = route?.sheetKeys;
    if (database && keys) {
        if (keys.weekday_to_a) sheets.push(database[keys.weekday_to_a]);
        if (keys.weekday_to_b) sheets.push(database[keys.weekday_to_b]);
    }
    return sheets;
}

/**
 * Stations do not move: if today's sheet (e.g. WC public holiday) omitted
 * coordinates, reuse weekday coordinates for locate.
 */
export function resolveStationLatLon(stationName, indexEntry, weekdaySheets = []) {
    const fromIndex = parseStationLatLon(indexEntry);
    if (fromIndex) return fromIndex;
    return coordsFromTimetableSheets(stationName, weekdaySheets);
}

// --- GUARDIAN PHASE 1 & 2: RESILIENT STORAGE WRAPPER ---
// Protects against SecurityError (Safari Private Mode) AND Apple ITP 7-Day Purge via IndexedDB Mirroring
// 🛡️ GUARDIAN QUOTA CLEANSER: Nuke legacy 5MB databases from LocalStorage to ensure safeStorage can breathe.

if (typeof window !== 'undefined') {
    try {
        ['GP', 'WC', 'KZN', 'EC'].forEach(region => {
            localStorage.removeItem(`full_db_${region}`);
        });
    } catch(e) {}
}

/** Last-good Firebase `exclusions/` tree for offline boards. Do not drop far-future `expiresAt`. */
export const EXCLUSIONS_CACHE_KEY = 'nt_exclusions_cache';

/**
 * Keep notices and bans that have no expiry, or that have not expired yet.
 * Cancellations set to expire more than a week from today stay in the tree.
 */
export function pruneExclusionsTree(tree, now = Date.now()) {
    const next = {};
    if (!tree || typeof tree !== 'object') return next;
    Object.keys(tree).forEach((routeKey) => {
        const routeExclusions = tree[routeKey];
        if (!routeExclusions || typeof routeExclusions !== 'object' || Array.isArray(routeExclusions)) return;
        const kept = {};
        Object.keys(routeExclusions).forEach((itemKey) => {
            const item = routeExclusions[itemKey];
            if (!item || typeof item !== 'object') return;
            const expiresAt = item.expiresAt != null ? Number(item.expiresAt) : 0;
            if (!expiresAt || expiresAt > now) kept[itemKey] = item;
        });
        if (Object.keys(kept).length) next[routeKey] = kept;
    });
    return next;
}

export function readCachedExclusions(now = Date.now()) {
    try {
        const raw = safeStorage.getItem(EXCLUSIONS_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const pruned = pruneExclusionsTree(parsed, now);
        return Object.keys(pruned).length ? pruned : null;
    } catch {
        return null;
    }
}

export function writeCachedExclusions(tree) {
    try {
        safeStorage.setItem(EXCLUSIONS_CACHE_KEY, JSON.stringify(tree && typeof tree === 'object' ? tree : {}));
    } catch { /* ignore */ }
}

export const KILLSWITCH_APPLIED_KEY = 'last_killswitch_timestamp';
export const KILLSWITCH_PENDING_KEY = 'nt_killswitch_pending_timestamp';

/** Convert remote/storage killswitch values to comparable positive integers. */
export function normalizeKillswitchTimestamp(value) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/** Collapse remote and interrupted work to the newest timestamp not yet applied. */
export function newestUnappliedKillswitchTimestamp(remote, pending, applied) {
    const newest = Math.max(
        normalizeKillswitchTimestamp(remote),
        normalizeKillswitchTimestamp(pending)
    );
    return newest > normalizeKillswitchTimestamp(applied) ? newest : 0;
}

/**
 * A first visit (no controlling worker, no keys from an earlier run, nothing
 * pending or applied) has no older shell to retire, so the current killswitch
 * is recorded as applied instead of restarting a page that just loaded.
 */
export function shouldSeedFreshKillswitch({ freshProfile, pending, applied, target }) {
    return freshProfile === true
        && !normalizeKillswitchTimestamp(pending)
        && !normalizeKillswitchTimestamp(applied)
        && normalizeKillswitchTimestamp(target) > 0;
}

/** Small FIFO promise mutex used to serialize destructive maintenance work. */
export function createAsyncMutex() {
    let tail = Promise.resolve();
    return {
        runExclusive(task) {
            const run = tail.then(() => task());
            tail = run.catch(() => {});
            return run;
        },
    };
}

/** Pure guard shared by NUKE/update checks and deterministic verification. */
export function destructiveNetworkIsSafe({ online = true, lieFi = false, preflight = 'ok' } = {}) {
    return online === true && lieFi !== true && preflight === 'ok';
}

export const PINNED_SESSION_KEYS = Object.freeze([
    'welcomeSeen',
    'userRegion',
    'defaultRoute_GP',
    'defaultRoute_WC',
    'defaultRoute_KZN',
    'defaultRoute_EC',
    'defaultRoute',
]);

const PINNED_SESSION_KEY_SET = new Set(PINNED_SESSION_KEYS);

export function welcomeSeenFromPinnedSession(getItem) {
    const read = typeof getItem === 'function' ? getItem : (key) => safeStorage.getItem(key);
    if (read('welcomeSeen') === 'true') return true;
    if (read('defaultRoute')) return true;
    return ['GP', 'WC', 'KZN', 'EC'].some((region) => !!read(`defaultRoute_${region}`));
}

export function inferRegionFromPins(getItem) {
    const read = typeof getItem === 'function' ? getItem : (key) => safeStorage.getItem(key);
    const stored = read('userRegion');
    if (stored === 'GP' || stored === 'WC' || stored === 'KZN' || stored === 'EC') return stored;
    for (const region of ['GP', 'WC', 'KZN', 'EC']) {
        if (read(`defaultRoute_${region}`)) return region;
    }
    return null;
}

export const VOLATILE_FLUSH_PROTECTED_KEYS = Object.freeze([
    'next_train_device_id',
    'userProfile',
    'theme',
    'hapticsEnabled',
    'userRegion',
    'navStyle',
    'colourPack',
    'welcomeSeen',
    'authUid',
    'activeTab',
    'ntPrefsAccordionOpen',
    'ntDataSaver',
    'ntDataSaverSeen',
    'ntLabEmberSeededV1',
    'ntProdClassicPackV1',
    'analytics_ignore',
    'analytics_queue',
    'nt_trip_plan_queue_v1',
    'last_impression_timestamp',
    'nt_alert_impression_installation_v1',
    'seen_changelog_version',
    'nt_holiday_seen_map_v1',
    'ntInboxLocalV1',
    'ntInboxAcknowledgedV1',
    'defaultRoute_GP',
    'defaultRoute_WC',
    'defaultRoute_KZN',
    'defaultRoute_EC',
    KILLSWITCH_APPLIED_KEY,
    KILLSWITCH_PENDING_KEY,
]);

export const VOLATILE_FLUSH_PROTECTED_PREFIXES = Object.freeze([
    'clever_',
    'cws_',
    'firebase:',
    'plannerHistory_',
    'seen_holiday_',
    'ntInbox',
    'analytics_',
    'nt_alert_impression_v1:',
    'poll_voted_',
]);

export function isProtectedVolatileKey(key, { preserveSchedules = false } = {}) {
    const value = String(key || '');
    if (!value) return false;
    if (VOLATILE_FLUSH_PROTECTED_KEYS.includes(value)) return true;
    if (VOLATILE_FLUSH_PROTECTED_PREFIXES.some((prefix) => value.startsWith(prefix))) return true;
    return preserveSchedules && value.startsWith('full_db_');
}

/** Source-specific cache policy. The remote killswitch keeps the offline lifeline. */
export function cacheClearPolicy(source = 'modal_confirm') {
    const systemKillswitch = source === 'system_killswitch';
    const downloadThenSwap = source === 'check_updates';
    return Object.freeze({
        systemKillswitch,
        downloadThenSwap,
        unregisterServiceWorkers: !systemKillswitch && !downloadThenSwap,
        preservePrecache: systemKillswitch || downloadThenSwap,
        preserveScheduleCaches: systemKillswitch || downloadThenSwap,
        flushLocalStorage: !systemKillswitch && !downloadThenSwap,
        resetLook: !systemKillswitch && !downloadThenSwap,
        deleteScheduleDatabase: !systemKillswitch && !downloadThenSwap,
        showUpdatedToast: !systemKillswitch,
    });
}

export function shouldDeleteCacheForPolicy(name, policy = cacheClearPolicy()) {
    const cacheName = String(name || '');
    if (policy.preservePrecache && /precache/i.test(cacheName)) return false;
    if (policy.preserveScheduleCaches && /schedule-dump/i.test(cacheName)) return false;
    return true;
}

export const safeStorage = {
    memoryFallback: {},

    _writeLocal: function(key, value) {
        if (typeof window === 'undefined') {
            this.memoryFallback[key] = value;
            return;
        }
        try {
            localStorage.setItem(key, value);
        } catch (e) {
            console.warn(`🛡️ Guardian: localStorage.setItem blocked (Quota/Privacy). Using RAM fallback for ${key}.`);
            this.memoryFallback[key] = value;
        }
    },

    _removeLocal: function(key) {
        if (typeof window === 'undefined') {
            delete this.memoryFallback[key];
            return;
        }
        try {
            localStorage.removeItem(key);
        } catch (e) {
            console.warn(`🛡️ Guardian: localStorage.removeItem blocked. Using RAM fallback for ${key}.`);
            delete this.memoryFallback[key];
        }
    },
    
    // Standard Synchronous Get (For UI state, preferences, etc.)
    getItem: function(key) {
        if (typeof window === 'undefined') return this.memoryFallback[key] || null;
        try {
            return localStorage.getItem(key);
        } catch (e) {
            console.warn(`🛡️ Guardian: localStorage.getItem blocked. Using RAM fallback for ${key}.`);
            return this.memoryFallback[key] || null;
        }
    },
    
    // Standard Synchronous Set
    setItem: function(key, value) {
        this._writeLocal(key, value);
        if (PINNED_SESSION_KEY_SET.has(key) && value != null && value !== '') {
            this._putIdb(key, value).catch(() => {});
        }
    },
    
    removeItem: function(key) {
        this._removeLocal(key);
        if (PINNED_SESSION_KEY_SET.has(key)) {
            this._deleteIdb(key).catch(() => {});
        }
    },

    // GUARDIAN PHASE 2 (Identity Protection): Safe Volatile Flush
    // Mass-deletes localStorage to clear zombie cache items, while surgically extracting, 
    // protecting, and restoring core identity/preference keys.
    flushVolatile: function(options = {}) {
        if (typeof window === 'undefined') return;

        const vault = {};
        
        // 1. Extract to RAM Vault (With Ad Network Wildcard Support)
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (isProtectedVolatileKey(key, options)) {
                    vault[key] = localStorage.getItem(key);
                }
            }
        } catch(e) {
            // Fallback if localStorage iteration is blocked
            VOLATILE_FLUSH_PROTECTED_KEYS.forEach(key => {
                const val = this.getItem(key);
                if (val !== null) vault[key] = val;
            });
            // Also preserve regional planner history in the fallback path
            ['GP', 'WC', 'KZN', 'EC'].forEach((region) => {
                const hk = `plannerHistory_${region}`;
                const val = this.getItem(hk);
                if (val !== null) vault[hk] = val;
                if (options.preserveSchedules) {
                    const sk = `full_db_${region}`;
                    const schedule = this.getItem(sk);
                    if (schedule !== null) vault[sk] = schedule;
                }
            });
        }
        
        // 2. Nuke Local Storage Completely
        try {
            localStorage.clear();
        } catch(e) {
            console.warn("🛡️ Guardian: localStorage.clear blocked.");
        }
        this.memoryFallback = {};
        
        // 3. Resurrect from Vault
        Object.keys(vault).forEach(key => {
            this.setItem(key, vault[key]);
        });
        
        console.log("🛡️ Guardian: Volatile cache flushed. Identity & preferences secured and restored.");
    },

    // --- ITP RESILIENCE (IndexedDB Mirroring) ---
    _idbInstance: null,
    _idbOpenPromise: null,
    _mirroredKeys: new Set(),

    _initIDB: function() {
        if (this._idbInstance) return Promise.resolve(this._idbInstance);
        if (this._idbOpenPromise) return this._idbOpenPromise; // Dedup concurrent callers

        this._idbOpenPromise = new Promise((resolve, reject) => {
            if (typeof window === 'undefined' || !window.indexedDB) {
                reject(new Error("IndexedDB not supported or running on server"));
                return;
            }
            try {
                const request = indexedDB.open('GuardianIdentityDB', 1);
                request.onerror = (e) => reject(e.target.error || new Error("IDB Open Error"));
                request.onsuccess = (e) => {
                    const db = e.target.result;
                    db.onclose = () => {
                        if (this._idbInstance === db) {
                            this._idbInstance = null;
                            this._idbOpenPromise = null;
                        }
                    };
                    db.onversionchange = () => {
                        try { db.close(); } catch { /* already closing */ }
                        if (this._idbInstance === db) {
                            this._idbInstance = null;
                            this._idbOpenPromise = null;
                        }
                    };
                    this._idbInstance = db;
                    resolve(this._idbInstance);
                };
                request.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains('IdentityStore')) {
                        db.createObjectStore('IdentityStore');
                    }
                };
            } catch(err) {
                reject(err);
            }
        });
        return this._idbOpenPromise;
    },

    // Asynchronously fetches from localStorage. If missing (purged), resurrects from IndexedDB.
    getResilientItem: async function(key) {
        // Fast path: Check synchronous storage first
        let val = this.getItem(key);
        if (val) {
            // Background sync to ensure IDB is up-to-date (Only once per session to prevent IO storm)
            if (!this._mirroredKeys.has(key)) {
                this._mirroredKeys.add(key);
                this._putIdb(key, val).catch(() => {});
            }
            return val;
        }

        // Slow path: Resurrect from IndexedDB
        try {
            const db = await this._initIDB();
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction('IdentityStore', 'readonly');
                    const request = tx.objectStore('IdentityStore').get(key);
                    request.onsuccess = () => {
                        if (request.result && request.result.value) {
                            console.log(`🛡️ Guardian: Resurrected ${key} from IndexedDB after ITP purge.`);
                            // Restore it to fast synchronous storage for the rest of the session
                            this._writeLocal(key, request.result.value);
                            resolve(request.result.value);
                        } else {
                            resolve(null);
                        }
                    };
                    request.onerror = () => resolve(null); // Fail gracefully
                } catch {
                    resolve(null);
                }
            });
        } catch (e) {
            console.warn("🛡️ Guardian: IDB read failed.", e);
            return null;
        }
    },

    _putIdb: async function(key, value) {
        try {
            const db = await this._initIDB();
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction('IdentityStore', 'readwrite');
                    tx.objectStore('IdentityStore').put({ value: value, timestamp: Date.now() }, key);
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => resolve(false);
                } catch {
                    resolve(false);
                }
            });
        } catch (e) {
            console.warn("🛡️ Guardian: IDB mirror write failed.", e);
            return false;
        }
    },

    _deleteIdb: async function(key) {
        try {
            const db = await this._initIDB();
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction('IdentityStore', 'readwrite');
                    tx.objectStore('IdentityStore').delete(key);
                    tx.oncomplete = () => resolve(true);
                    tx.onerror = () => resolve(false);
                } catch {
                    resolve(false);
                }
            });
        } catch {
            return false;
        }
    },

    // Synchronously saves to localStorage, then asynchronously mirrors to IndexedDB
    setResilientItem: async function(key, value) {
        this._writeLocal(key, value); // Instant UI availability
        this._mirroredKeys.add(key);
        return this._putIdb(key, value);
    },

    removeResilientItem: async function(key) {
        this._removeLocal(key);
        this._mirroredKeys.delete(key);
        return this._deleteIdb(key);
    }
};

// 🛡️ GUARDIAN PHASE 2: Identity ITP Protection Bootstrapper
// The UUID is generated synchronously in index.html to ensure GA4 fires immediately.
// We run a deferred sweep here to mirror it into IndexedDB, permanently shielding it from Apple's 7-Day ITP wipe.
const NT_DID_COOKIE = 'nt_did';

function readDidCookie() {
    if (typeof document === 'undefined') return '';
    try {
        const m = document.cookie.match(/(?:^|; )nt_did=([^;]*)/);
        return m ? decodeURIComponent(m[1]) : '';
    } catch {
        return '';
    }
}

function writeDidCookie(id) {
    if (typeof document === 'undefined' || !id) return;
    try {
        document.cookie = `${NT_DID_COOKIE}=${encodeURIComponent(id)}; max-age=31536000; path=/; SameSite=Lax`;
    } catch { /* ignore */ }
}

export function applyCanonicalDeviceId(id) {
    if (!id) return;
    safeStorage.setItem('next_train_device_id', id);
    writeDidCookie(id);
    if (typeof window !== 'undefined') window.NEXT_TRAIN_DEVICE_ID = id;
    safeStorage.setResilientItem('next_train_device_id', id).catch(() => {});
}

let restoreDevicePromise = null;

function withTimeout(promise, ms, fallback) {
    return new Promise((resolve) => {
        let settled = false;
        const t = setTimeout(() => {
            if (settled) return;
            settled = true;
            resolve(fallback);
        }, ms);
        Promise.resolve(promise).then(
            (v) => {
                if (settled) return;
                settled = true;
                clearTimeout(t);
                resolve(v);
            },
            () => {
                if (settled) return;
                settled = true;
                clearTimeout(t);
                resolve(fallback);
            }
        );
    });
}

/**
 * Prefer the long-lived device id (IndexedDB / cookie) over an id minted this
 * boot after an update or localStorage wipe — inbox/{deviceId} must stay stable.
 */
export function restoreDeviceIdentity() {
    if (typeof window === 'undefined') return Promise.resolve('');
    if (restoreDevicePromise) return restoreDevicePromise;
    restoreDevicePromise = (async () => {
        const ls = safeStorage.getItem('next_train_device_id') || window.NEXT_TRAIN_DEVICE_ID || '';
        const cookie = readDidCookie();
        let idb = null;
        try {
            const db = await withTimeout(safeStorage._initIDB(), 2000, null);
            if (db) {
                idb = await withTimeout(new Promise((resolve) => {
                    try {
                        const tx = db.transaction('IdentityStore', 'readonly');
                        const req = tx.objectStore('IdentityStore').get('next_train_device_id');
                        req.onsuccess = () => resolve(req.result?.value || null);
                        req.onerror = () => resolve(null);
                    } catch {
                        resolve(null);
                    }
                }), 2000, null);
            }
        } catch { /* ignore */ }

        const mintedAgo = (() => {
            const ts = Number(String(ls).split('_').pop());
            return Number.isFinite(ts) ? Date.now() - ts : Infinity;
        })();
        const freshMint = !!ls && mintedAgo < 120000;
        const stable = (freshMint && idb && idb !== ls) ? idb
            : (freshMint && cookie && cookie !== ls) ? cookie
            : (ls || idb || cookie || '');
        if (stable) applyCanonicalDeviceId(stable);
        try { await withTimeout(safeStorage.getResilientItem('ntInboxLocalV1'), 1500, null); } catch { /* optional */ }
        try { await withTimeout(safeStorage.getResilientItem('ntInboxAcknowledgedV1'), 1500, null); } catch { /* optional */ }
        return stable;
    })();
    return restoreDevicePromise;
}

let restorePinnedPromise = null;

/**
 * iOS home-screen PWAs that hopped onto `/?v=` lost localStorage (new site
 * sandbox) while IndexedDB on the origin still held the pin. Resurrect, then
 * treat any defaultRoute_* as welcomeSeen so Check for Updates cannot dump a
 * returning commuter on Welcome.
 */
export function restorePinnedSession() {
    if (typeof window === 'undefined') return Promise.resolve({ welcomeSeen: false, userRegion: null });
    if (restorePinnedPromise) return restorePinnedPromise;
    restorePinnedPromise = (async () => {
        await withTimeout(Promise.all(
            PINNED_SESSION_KEYS.map((key) => safeStorage.getResilientItem(key).catch(() => null))
        ), 2000, null);
        if (welcomeSeenFromPinnedSession()) {
            if (safeStorage.getItem('welcomeSeen') !== 'true') {
                safeStorage.setItem('welcomeSeen', 'true');
                console.log('🛡️ Guardian: Restored welcomeSeen from pinned route (iOS storage hop / ITP).');
            }
            // Layout / hydratePrefs may have run while welcomeSeen was still missing
            // (IDB pin not resurrected yet). Refresh bottom-nav chrome once the pin proves returning.
            if (typeof document !== 'undefined') {
                import('./prefs.js').then(({ syncInAppChrome }) => syncInAppChrome()).catch(() => {});
            }
        }
        const region = inferRegionFromPins();
        if (region && !safeStorage.getItem('userRegion')) {
            safeStorage.setItem('userRegion', region);
            console.log(`🛡️ Guardian: Restored userRegion ${region} from pinned route.`);
        }
        return {
            welcomeSeen: safeStorage.getItem('welcomeSeen') === 'true',
            userRegion: safeStorage.getItem('userRegion') || region,
        };
    })();
    return restorePinnedPromise;
}

export const _mirrorDeviceId = () => {
    if (typeof window === 'undefined') return;
    const currentId = safeStorage.getItem('next_train_device_id');
    if (currentId) {
        applyCanonicalDeviceId(currentId);
    }
};

if (typeof window !== 'undefined') {
    restoreDeviceIdentity().then(() => _mirrorDeviceId()).catch(() => _mirrorDeviceId());
    restorePinnedSession().catch(() => {});

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            _mirrorDeviceId();
        }
    }, { once: true });
}