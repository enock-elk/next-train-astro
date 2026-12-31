/**
 * Build-time weekday/Saturday grids for SEO route landings.
 * Reads public/data/full-database.json — never Firebase — so crawlers see durable times.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FARE_CONFIG, ROUTES } from './config.js';
import { getGridOrderManifest, orderGridTrainIds } from './grid-order.js';
import { isRealTime, isExpressSkip, isVariantStationName, timeToSeconds, flattenPublicHolidays, formatTimeDisplay } from './utils.js';
import { displayRouteName, gridStationLabel, stationLabel, wcRoutesWithHolidaySheets } from './seo-routes.js';
import { extraSheetKey, rawSheetHasTrains } from './route-sheets.js';
import { buildBreadcrumbList, clipMetaDescription } from './seo-meta.js';
import {
  extractStationChain,
  measureStationChain,
  primaryDistanceKm,
  bakedDestToDestKm,
  corridorNameList,
  mapCorridorsFromFeatures,
} from './zone-distance-audit.js';

const IGNORE_KEYS = new Set(['STATION', 'COORDINATES', 'KM_MARK', 'row_index']);
const REGION_NESTS = ['gauteng', 'westerncape', 'kzn', 'easterncape'];

let _dump = null;
let _gridOrderDump;

function dumpCandidates() {
    const here = dirname(fileURLToPath(import.meta.url));
    const envPath = String(process.env.SEO_SCHEDULE_DUMP || '').trim();
    const roots = [
        process.cwd(),
        join(here, '../..'),
        join(here, '../../..'),
    ];
    const out = [];
    // Live fetch from prebuild (scripts/fetch-live-schedules-for-seo.mjs) wins over
    // the checked-in GitHub dump so station/route SEO pages match RTDB on deploy.
    if (envPath) out.push(envPath);
    for (const root of roots) {
        out.push(join(root, 'public/data/.seo-build-database.json'));
        out.push(join(root, 'public/data/full-database.json'));
    }
    return out;
}

/** Clear the in-memory dump (tests / fetch-then-build in one process). */
export function clearScheduleDumpCache() {
    _dump = null;
}

export function loadScheduleDump() {
    if (_dump) return _dump;
    const path = dumpCandidates().find((p) => existsSync(p));
    if (!path) {
        throw new Error('public/data/full-database.json not found (SEO timetable SSG)');
    }
    _dump = JSON.parse(readFileSync(path, 'utf8'));
    if (_dump?.westerncape) {
        _dump = { ..._dump, westerncape: flattenPublicHolidays(_dump.westerncape) };
    }
    if (String(path).includes('.seo-build-database.json')) {
        console.log(`SEO timetable SSG: using live build dump (${_dump?._seoLiveFetchedAt || 'no timestamp'})`);
    }
    return _dump;
}

/** Optional checked-in/exported RTDB snapshot for static builds. */
export function loadGridOrderDump() {
    if (_gridOrderDump !== undefined) return _gridOrderDump;
    const paths = dumpCandidates().map((path) => path.replace(/full-database\.json$/, 'grid-order.json'));
    const path = paths.find((candidate) => existsSync(candidate));
    _gridOrderDump = path ? JSON.parse(readFileSync(path, 'utf8')) : null;
    return _gridOrderDump;
}

function sheetFromNode(node, key) {
    if (!key || !node || typeof node !== 'object') return null;
    const candidates = [node[key], node.public_holidays?.[key]];
    for (const nested of candidates) {
        if (Array.isArray(nested) && nested.length) return nested;
        if (Array.isArray(nested?.rows) && nested.rows.length) return nested.rows;
    }
    return null;
}

function metaFromNode(node, key) {
    if (!key || !node || typeof node !== 'object') return null;
    const candidates = [
        node[`${key}_meta`],
        node.public_holidays?.[`${key}_meta`],
        node[key]?.lastUpdated,
        node.public_holidays?.[key]?.lastUpdated,
    ];
    for (const raw of candidates) {
        if (raw == null || raw === '') continue;
        if (typeof raw === 'string' || typeof raw === 'number') return String(raw);
        if (typeof raw === 'object' && raw.lastUpdated) return String(raw.lastUpdated);
    }
    return null;
}

/** Match live-board formatEffectiveDate for SEO "Schedule effective from". */
export function formatSeoEffectiveDate(rawDateStr) {
    if (!rawDateStr || String(rawDateStr).toLowerCase().includes('undefined') || String(rawDateStr) === 'null') {
        return '';
    }
    let cleanStr = String(rawDateStr).replace(/^last updated[:\s-]*/i, '').trim();
    try {
        if (cleanStr.includes(',')) cleanStr = cleanStr.split(',')[0].trim();
        const d = new Date(cleanStr);
        if (!Number.isNaN(d.getTime())) {
            const months = [
                'January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December',
            ];
            return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
        }
    } catch { /* keep cleanStr */ }
    return cleanStr;
}

function lastUpdatedFromSheetRows(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const firstRow = rows[0];
    if (!firstRow || typeof firstRow !== 'object') return null;
    const values = Object.values(firstRow).map(String);
    const dateValueIndex = values.findIndex((v) => /last updated/i.test(v));
    if (dateValueIndex === -1) return null;
    const val = values[dateValueIndex];
    if (val.length > 15) return val;
    if (values[dateValueIndex + 1]) return values[dateValueIndex + 1];
    return null;
}

/**
 * Same overlay idea as live `unwrapDatabase`: region nest wins over a stale
 * top-level copy of the same sheet key (e.g. June root vs August `gauteng`).
 * WC `*_pub` sheets live under westerncape.public_holidays.
 */
export function getSheet(db, key) {
    if (!key || !db) return null;
    for (const nest of REGION_NESTS) {
        const hit = sheetFromNode(db[nest], key);
        if (hit) return hit;
    }
    return sheetFromNode(db, key);
}

/** Sheet `_meta` / lastUpdated with the same nest preference as getSheet. */
export function getSheetMeta(db, key) {
    if (!key || !db) return null;
    for (const nest of REGION_NESTS) {
        const hit = metaFromNode(db[nest], key);
        if (hit) return hit;
    }
    return metaFromNode(db, key);
}

function manifestForSheet(db, key) {
    const root = getGridOrderManifest(db, key);
    if (root) return root;
    for (const nest of REGION_NESTS) {
        const nested = getGridOrderManifest(db?.[nest], key);
        if (nested) return nested;
    }
    return null;
}

export function formatClock(val) {
    if (!isRealTime(val)) return '';
    const s = String(val).trim();
    const parts = s.split(':');
    return `${parts[0]}:${parts[1]}`;
}

function isMetaStation(name) {
    const s = String(name || '').trim();
    if (!s) return true;
    if (/^Last Updated/i.test(s)) return true;
    if (s.toUpperCase() === 'STATION') return true;
    if (isVariantStationName(s)) return true;
    return false;
}

function dataRowsFromSheet(rows) {
    if (!Array.isArray(rows) || rows.length < 2) return [];
    return rows.filter((r) => r && r.STATION && !isMetaStation(r.STATION));
}

function trainIdsFromRow(row) {
    if (!row || typeof row !== 'object') return [];
    return Object.keys(row).filter((k) => !IGNORE_KEYS.has(k));
}

function unionTrainIds(dataRows) {
    const ids = new Set();
    for (const row of dataRows) {
        for (const id of trainIdsFromRow(row)) ids.add(id);
    }
    return [...ids];
}

function rowHasClockInColumns(row, trainIds) {
    return (trainIds || []).some((id) => !!formatClock(row?.[id]));
}

function stationNameFromRow(row) {
    return gridStationLabel(String(row?.STATION || '').replace(/\s+/g, ' ').trim());
}

function findNamedClockedRow(dataRows, trainIds, name) {
    const want = String(name || '').trim().toLowerCase();
    if (!want) return null;
    const named = dataRows.find((r) => stationNameFromRow(r).toLowerCase() === want);
    if (named && rowHasClockInColumns(named, trainIds)) return named;
    return null;
}

function findOriginRow(dataRows, trainIds, originName) {
    return findNamedClockedRow(dataRows, trainIds, originName)
        || dataRows.find((r) => rowHasClockInColumns(r, trainIds))
        || dataRows[0];
}

function firstLastFromRow(row, trainIds) {
    let firstSec = Infinity;
    let lastSec = -1;
    let first = null;
    let last = null;
    for (const id of trainIds) {
        const clock = formatClock(row[id]);
        if (!clock) continue;
        const sec = timeToSeconds(String(row[id]).trim());
        if (sec < firstSec) {
            firstSec = sec;
            first = clock;
        }
        if (sec > lastSec) {
            lastSec = sec;
            last = clock;
        }
    }
    return { first, last };
}

/** Min/max of each train's first non-empty clock (joiners that never hit a named row). */
function firstLastFromTrainsFirstClock(keptRows, trainIds) {
    let firstSec = Infinity;
    let lastSec = -1;
    let first = null;
    let last = null;
    for (const id of trainIds) {
        for (const row of keptRows) {
            const clock = formatClock(row[id]);
            if (!clock) continue;
            const sec = timeToSeconds(String(row[id]).trim());
            if (sec < firstSec) {
                firstSec = sec;
                first = clock;
            }
            if (sec > lastSec) {
                lastSec = sec;
                last = clock;
            }
            break;
        }
    }
    return { first, last };
}

function departuresFromRow(row, trainIds) {
    const out = [];
    for (const id of trainIds) {
        const clock = formatClock(row[id]);
        if (clock) out.push(clock);
    }
    return out;
}

/**
 * @param {object} db
 * @param {string} sheetKey
 * @param {string} [originName]  Terminus we depart from (label, e.g. "Pretoria")
 * @param {{ destName?: string }} [options]
 * First/last are clocks on the origin row (the station named in "From … towards").
 * @returns {{
 *   sheetKey: string,
 *   stations: string[],
 *   trainIds: string[],
 *   cells: string[][],
 *   first: string|null,
 *   last: string|null,
 *   originStation: string,
 *   destStation: string,
 *   departures: string[],
 * } | null}
 */
export function extractSeoGrid(db, sheetKey, originName, options = {}) {
    const rows = getSheet(db, sheetKey);
    const dataRows = dataRowsFromSheet(rows);
    if (!dataRows.length) return null;

    const trainIds = orderGridTrainIds(sheetKey, unionTrainIds(dataRows), dataRows, {
        ...options,
        manifestOrder: options.manifestOrder || manifestForSheet(db, sheetKey),
    });
    if (!trainIds.length) return null;

    const stations = [];
    const cells = [];
    const keptRows = [];
    for (const row of dataRows) {
        if (!rowHasClockInColumns(row, trainIds)) continue;
        const name = stationNameFromRow(row);
        if (!name) continue;
        stations.push(name);
        cells.push(trainIds.map((id) => (isExpressSkip(row[id]) ? 'EXPR' : (formatClock(row[id]) || '-'))));
        keptRows.push(row);
    }
    if (!stations.length) return null;

    const originRow = findOriginRow(keptRows, trainIds, originName);
    const originStation = stationNameFromRow(originRow) || stations[0];
    const destRow = findNamedClockedRow(keptRows, trainIds, options.destName)
        || keptRows.filter((r) => rowHasClockInColumns(r, trainIds)).at(-1)
        || null;
    const destStation = destRow ? stationNameFromRow(destRow) : stations[stations.length - 1];
    const originClocks = originRow ? firstLastFromRow(originRow, trainIds) : { first: null, last: null };
    const { first, last } = originClocks.first
        ? originClocks
        : firstLastFromTrainsFirstClock(keptRows, trainIds);
    const rawEffective = getSheetMeta(db, sheetKey) || lastUpdatedFromSheetRows(rows) || '';
    const effectiveFrom = formatSeoEffectiveDate(rawEffective);
    return {
        sheetKey,
        stations,
        trainIds,
        cells,
        first: first ? formatTimeDisplay(first) : first,
        last: last ? formatTimeDisplay(last) : last,
        originStation,
        destStation,
        departures: departuresFromRow(originRow, trainIds).map((t) => formatTimeDisplay(t)),
        lastUpdated: rawEffective || null,
        effectiveFrom: effectiveFrom || null,
    };
}

/**
 * Weekday (open) + Saturday (details) grids for one ROUTES entry.
 * Direction A = toward destA; B = toward destB. Weekday-A is first.
 */
export function buildRouteSeoTimetable(route) {
    const db = loadScheduleDump();
    const exportedOrders = loadGridOrderDump();
    const keys = route?.sheetKeys || {};
    const origin = stationLabel(route.destA);
    const dest = stationLabel(route.destB);
    const orderOptions = {
        region: route?.region,
        runtimeConfig: exportedOrders?.[route?.region] || exportedOrders?.config?.grid_order?.[route?.region],
    };

    const weekdayA = extractSeoGrid(db, keys.weekday_to_a, dest, { ...orderOptions, destName: origin });
    const weekdayB = extractSeoGrid(db, keys.weekday_to_b, origin, { ...orderOptions, destName: dest });
    const saturdayA = extractSeoGrid(db, keys.saturday_to_a, dest, { ...orderOptions, destName: origin });
    const saturdayB = extractSeoGrid(db, keys.saturday_to_b, origin, { ...orderOptions, destName: dest });

    const labelGrid = (grid, fromName, toward) => {
        if (!grid) return null;
        return {
            ...grid,
            heading: directionGridHeading(fromName, toward),
            destName: toward,
        };
    };

    return {
        origin,
        dest,
        weekday: {
            a: labelGrid(weekdayA, dest, origin),
            b: labelGrid(weekdayB, origin, dest),
        },
        saturday: {
            a: labelGrid(saturdayA, dest, origin),
            b: labelGrid(saturdayB, origin, dest),
        },
        hasWeekday: !!(weekdayA || weekdayB),
        hasSaturday: !!(saturdayA || saturdayB),
    };
}

/**
 * Western Cape public-holiday grids that actually contain times.
 * Sheet keys with an empty placeholder are omitted. Calendar days stay elsewhere.
 */
export function buildWcPublicHolidayTimetables() {
    const db = loadScheduleDump();
    const exportedOrders = loadGridOrderDump();
    const out = [];
    for (const { seed, route } of wcRoutesWithHolidaySheets()) {
        const origin = stationLabel(route.destA);
        const dest = stationLabel(route.destB);
        const orderOptions = {
            region: route?.region,
            runtimeConfig: exportedOrders?.[route?.region] || exportedOrders?.config?.grid_order?.[route?.region],
        };
        const labelGrid = (grid, fromName, toward) => {
            if (!grid) return null;
            return {
                ...grid,
                heading: directionGridHeading(fromName, toward),
            };
        };
        const towardA = labelGrid(
            extractSeoGrid(db, route.sheetKeys?.pub_to_a, dest, { ...orderOptions, destName: origin }),
            dest,
            origin
        );
        const towardB = labelGrid(
            extractSeoGrid(db, route.sheetKeys?.pub_to_b, origin, { ...orderOptions, destName: dest }),
            origin,
            dest
        );
        if (!towardA && !towardB) continue;
        out.push({
            id: route.id,
            slug: seed.slug,
            name: displayRouteName(route),
            a: towardA,
            b: towardB,
        });
    }
    return out;
}

function faqAnswer(text) {
    return { '@type': 'Answer', text };
}

function faqQuestion(name, text) {
    return { '@type': 'Question', name, acceptedAnswer: faqAnswer(text) };
}

function itemListForGrid(grid, name) {
    if (!grid?.departures?.length) return null;
    return {
        '@type': 'ItemList',
        name,
        numberOfItems: grid.departures.length,
        itemListElement: grid.departures.map((clock, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: clock,
        })),
    };
}

/**
 * WebPage + FAQPage + terminus departure lists + Table stubs.
 */
export function buildRouteJsonLd({
    title,
    description,
    pageUrl,
    name,
    origin,
    dest,
    operatingNote,
    timetable,
    regionLabel = '',
    regionUrl = '',
    routesIndexUrl = 'https://nexttrain.co.za/routes.html',
}) {
    const wdA = timetable?.weekday?.a;
    const wdB = timetable?.weekday?.b;
    const faqs = [];

    if (wdB?.first) {
        faqs.push(
            faqQuestion(
                `What time is the first weekday train from ${origin} to ${dest}?`,
                `The first weekday train toward ${dest} arrives at ${wdB.first}${wdB.last ? `. The last arrives at ${wdB.last}` : ''}. Times include trains that join along the line, not only those that start at ${origin}. They are the published Metrorail weekday timetable, not a live countdown.`
            )
        );
    }
    if (wdA?.first) {
        faqs.push(
            faqQuestion(
                `What time is the first weekday train from ${dest} to ${origin}?`,
                `The first weekday train toward ${origin} arrives at ${wdA.first}${wdA.last ? `. The last arrives at ${wdA.last}` : ''}. Times include trains that join along the line, not only those that start at ${dest}. They are the published Metrorail weekday timetable, not a live countdown.`
            )
        );
    }
    faqs.push(
        faqQuestion(
            `Do Metrorail trains run on Sunday on ${origin} to ${dest}?`,
            operatingNote ||
                'Metrorail generally does not run on Sundays. Public holidays vary: some follow a Saturday/holiday timetable; others have no service. Confirm the day type in Next Train before you travel.'
        )
    );
    if (timetable?.hasSaturday) {
        faqs.push(
            faqQuestion(
                `Is there a Saturday timetable for ${origin} to ${dest}?`,
                `Yes. A Saturday sheet is published for this corridor. Open the Saturday section on this page, or the live board in Next Train.`
            )
        );
    }

    const lists = [
        itemListForGrid(wdB, `Weekday departures from ${origin} to ${dest}`),
        itemListForGrid(wdA, `Weekday departures from ${dest} to ${origin}`),
    ].filter(Boolean);

    const tables = [];
    for (const grid of [wdB, wdA]) {
        if (!grid) continue;
        tables.push({
            '@type': 'Table',
            name: `Weekday ${grid.heading}`,
            about: `${grid.originStation} → ${grid.destName} weekday Metrorail times`,
            description: `${grid.stations.length} stations, ${grid.trainIds.length} trains. First ${grid.first || '-'}, last ${grid.last || '-'}.`,
        });
    }

    const crumbs = [
        { name: 'Next Train', url: 'https://nexttrain.co.za/' },
        { name: 'Routes', url: routesIndexUrl || 'https://nexttrain.co.za/routes.html' },
    ];
    if (regionLabel && regionUrl) {
        crumbs.push({ name: regionLabel, url: regionUrl });
    }
    crumbs.push({ name: `${origin} to ${dest}`, url: pageUrl });

    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebPage',
                name: title,
                description,
                url: pageUrl,
                about: name,
                isPartOf: {
                    '@type': 'WebSite',
                    name: 'Metrorail Next Train',
                    url: 'https://nexttrain.co.za/',
                },
            },
            buildBreadcrumbList(crumbs),
            {
                '@type': 'FAQPage',
                mainEntity: faqs,
            },
            ...lists,
            ...tables,
        ],
    };
}

/** Corridor ends in in-app order (destA then destB) — used in H1, <title>, and metadata. */
export const SEO_SCHEDULE_YEAR = 2027;

export function corridorPairLabel(origin, dest) {
    return `${origin} to ${dest}`;
}

/** `{A} to {B} 2027 Train Times` — destA-first, same order as ROUTES.name. */
export function bidirectionalTitle(origin, dest) {
    return `${origin} to ${dest} ${SEO_SCHEDULE_YEAR} Train Times`;
}

/** SEO timetable heading: trains traveling from the far end toward this terminus. */
export function directionGridHeading(fromName, towardName) {
    return `From ${fromName} towards ${towardName}`;
}

/** Weekday train ids for SERP copy (route-name direction first). */
export function seoTrainIdSample(timetable, limit = 4) {
    const primary = timetable?.weekday?.b?.trainIds || [];
    const secondary = timetable?.weekday?.a?.trainIds || [];
    const seen = new Set();
    const out = [];
    for (const id of [...primary, ...secondary]) {
        const token = String(id || '').trim();
        if (!token || seen.has(token)) continue;
        seen.add(token);
        out.push(token);
        if (out.length >= limit) break;
    }
    return out;
}

/** Exact directional phrase for body headings and meta copy. */
export function directionPhrase(from, to) {
    return `${from} to ${to}`;
}

/** @deprecated Use bidirectionalTitle — kept so older verify scripts fail closed if they still import this name. */
export function bothDirectionTitle(origin, dest) {
    return bidirectionalTitle(origin, dest);
}

export function routeDocumentTitle(origin, dest) {
    return `${origin} to ${dest} ${SEO_SCHEDULE_YEAR} Metrorail Train Times | Next Train`;
}

/**
 * Route landing meta — stay inside Google's ~160-character SERP window.
 * Train IDs, fares, and long nearby lists stay on the page body, not in meta.
 */
export function routeMetaDescription(origin, dest, province, opts = {}) {
    const pair = `${origin} to ${dest}`;
    const provinceBit = province ? ` in ${province}` : '';
    let satBit = ' No Sunday service.';
    if (opts.hasSunday === true && opts.hasSaturday === true) satBit = ' Saturday schedule on this page. Sunday trains in Next Train.';
    else if (opts.hasSunday === true) satBit = ' Sunday trains in Next Train.';
    else if (opts.hasSaturday === true) satBit = ' Saturday schedule on this page. No Sunday service.';
    else if (opts.hasSaturday === false) satBit = ' No Saturday or Sunday service.';
    const raw = `${pair} ${SEO_SCHEDULE_YEAR} Metrorail (PRASA) train times and schedule${provinceBit}.${satBit}`;
    return clipMetaDescription(raw);
}

function getDumpValue(db, key) {
    if (!key || !db) return null;
    for (const nest of REGION_NESTS) {
        const node = db[nest];
        const nested = node?.[key] ?? node?.public_holidays?.[key];
        if (nested != null && nested !== '') return nested;
    }
    const root = db[key] ?? db.public_holidays?.[key];
    if (root != null && root !== '') return root;
    return null;
}

function splitSheetKey(key) {
    const m = String(key || '').match(/^(.*)_to_(.*)_(weekday|sat|saturday)$/);
    if (!m) return null;
    return { prefix: m[1], dest: m[2], suffix: `_${m[3]}` };
}

/**
 * Build-time zone for a route. Reads `{sheetKey}_zone` from the dump (region nest
 * first, same overlay as getSheet). Missing zone → Z4 maximum + inferred flag.
 */
export function resolveRouteZone(route, dump = loadScheduleDump()) {
    const keys = Object.values(route?.sheetKeys || {});
    for (const key of keys) {
        const zone = getDumpValue(dump, `${key}_zone`);
        if (zone && FARE_CONFIG.zones[zone]) {
            return { code: zone, inferred: false };
        }
    }
    for (const key of keys) {
        const parts = splitSheetKey(key);
        if (!parts) continue;
        const reverseKey = `${parts.dest}_to_${parts.prefix}${parts.suffix}_zone`;
        const reverseZone = getDumpValue(dump, reverseKey);
        if (reverseZone && FARE_CONFIG.zones[reverseZone]) {
            return { code: reverseZone, inferred: false };
        }
    }
    return { code: 'Z4', inferred: true };
}

function zar(n) {
    return `R${Number(n).toFixed(2)}`;
}

/** Five maximum adult tickets for the route page fare table. */
export function buildRouteFareTable(route, dump = loadScheduleDump()) {
    const { code, inferred } = resolveRouteZone(route, dump);
    const prices = FARE_CONFIG.zones_detailed[code] || FARE_CONFIG.zones_detailed.Z4;
    return {
        zoneCode: code,
        inferred,
        tickets: [
            { label: 'Single', value: zar(prices.single) },
            { label: 'Return', value: zar(prices.return) },
            { label: 'Weekly Mon–Fri', value: zar(prices.weekly_mon_fri) },
            { label: 'Weekly Mon–Sat', value: zar(prices.weekly_mon_sat) },
            { label: 'Monthly', value: zar(prices.monthly) },
        ],
    };
}

export function firstLastSummaryLine(grid) {
    if (!grid) return null;
    const bits = [];
    if (grid.first) bits.push(`first ${grid.first}`);
    if (grid.last) bits.push(`last ${grid.last}`);
    if (!bits.length) return null;
    const at = grid.originStation
        || String(grid.heading || '').replace(/^From\s+/i, '').replace(/\s+towards\s+.+$/i, '')
        || '';
    return `${grid.heading}: ${bits.join(', ')} at ${at}`;
}

/** Ordered stop names for one corridor (weekday B, else weekday A). */
export function corridorStationList(timetable) {
    const grid = timetable?.weekday?.b || timetable?.weekday?.a;
    const seen = new Set();
    const out = [];
    for (const name of grid?.stations || []) {
        const key = String(name || '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(name);
    }
    return out;
}

export function ogTimetableImageUrl(routeId, dir = 'A') {
    const id = encodeURIComponent(routeId || '');
    return `https://nexttrain.co.za/og/timetable.png?rt=${id}&dir=${dir === 'B' ? 'B' : 'A'}&d=wd`;
}

/**
 * Same-origin path into the in-app grid (Download / Share live there).
 * Pass through `withBase()` on GitHub Pages preview.
 */
export function buildRouteGridAppPath(routeId, dir = 'A', day = 'weekday') {
    const params = new URLSearchParams();
    params.set('rt', routeId || '');
    params.set('v', 'g');
    if (dir === 'B') params.set('dir', 'B');
    params.set('d', day === 'saturday' ? 'sa' : 'wd');
    const region = ROUTES[routeId]?.region;
    if (region) params.set('r', region);
    // SEO → app handoff. Must not count as deep_link_open.
    params.set('src', 'seo');
    return `/?${params.toString()}`;
}

/** Live board for this corridor (no grid) — header / “open the app” CTAs. */
export function buildRouteBoardAppPath(routeId) {
    const params = new URLSearchParams();
    params.set('rt', routeId || '');
    const region = ROUTES[routeId]?.region;
    if (region) params.set('r', region);
    // SEO → app handoff. Must not count as deep_link_open.
    params.set('src', 'seo');
    return `/?${params.toString()}`;
}

const DISTANCE_SHEET_ORDER = ['weekday_to_b', 'weekday_to_a', 'saturday_to_b', 'saturday_to_a'];
const TRACK_FILE = {
    GP: 'rail-tracks-GP.geojson',
    WC: 'rail-tracks-WC.geojson',
    KZN: 'rail-tracks-KZN.geojson',
    EC: 'rail-tracks-EC.geojson',
};
const bakedCache = new Map();

function loadBakedFeature(route) {
    const region = String(route?.region || '').toUpperCase();
    const file = TRACK_FILE[region];
    if (!file) return null;
    if (!bakedCache.has(region)) {
        const here = dirname(fileURLToPath(import.meta.url));
        const candidates = [
            join(process.cwd(), 'public/tracks', file),
            join(here, '../../public/tracks', file),
        ];
        const path = candidates.find((p) => existsSync(p));
        if (!path) {
            bakedCache.set(region, null);
        } else {
            try {
                bakedCache.set(region, JSON.parse(readFileSync(path, 'utf8')));
            } catch {
                bakedCache.set(region, null);
            }
        }
    }
    const fc = bakedCache.get(region);
    return (fc?.features || []).find((f) => f?.properties?.routeId === route?.id) || null;
}

/**
 * destA→destB km: painted rail when present, else timed published stops.
 * Same primary figure as the zone-distance audit.
 */
export function seoRouteDistanceKm(route, dump = loadScheduleDump()) {
    const keys = route?.sheetKeys || {};
    const dayDirs = [
        ...DISTANCE_SHEET_ORDER.filter((k) => keys[k]),
        ...Object.keys(keys).filter((k) => !DISTANCE_SHEET_ORDER.includes(k)),
    ];
    for (const dayDir of dayDirs) {
        const sheet = getSheet(dump, keys[dayDir]);
        if (!sheet) continue;
        const rows = Array.isArray(sheet) ? sheet : sheet.rows;
        if (!rows?.length) continue;
        const baked = loadBakedFeature(route);
        const regionFc = bakedCache.get(String(route?.region || '').toUpperCase());
        const chain = extractStationChain({
            rows,
            stationColumnName: 'STATION',
        }, {
            destA: route.destA,
            destB: route.destB,
            mapCorridor: corridorNameList(baked).length >= 2 ? corridorNameList(baked) : undefined,
            mapCorridors: mapCorridorsFromFeatures(regionFc?.features || []),
            bakedFeature: baked,
            bakedFeatures: regionFc?.features || [],
        });
        const measure = measureStationChain(chain);
        const ends = chain.filter((s) => s.lat != null && s.lon != null);
        if (baked && ends.length >= 2) {
            measure.bakedKm = bakedDestToDestKm(baked, ends[0], ends[ends.length - 1]);
        }
        const km = primaryDistanceKm(measure);
        if (km != null && Number.isFinite(km) && km > 0) {
            return Math.round(km * 10) / 10;
        }
    }
    return null;
}

/** Constants-row label. Null when the dump has no measurable chain. */
export function seoRouteDistanceLabel(km) {
    if (km == null || !Number.isFinite(km) || km <= 0) return null;
    return `${km.toFixed(1)} km along published stops`;
}

function seoSheetHasTrains(key) {
    if (!key) return false;
    const rows = getSheet(loadScheduleDump(), key);
    return rawSheetHasTrains({ sheet: rows }, 'sheet');
}

/** Same Sunday-sheet rule as the in-app header: times in either direction. */
export function seoRouteHasSundayTrains(route) {
    if (!route) return false;
    return seoSheetHasTrains(extraSheetKey(route, 'sunday', 'a'))
        || seoSheetHasTrains(extraSheetKey(route, 'sunday', 'b'));
}

/**
 * SEO header Sunday chip. A route page uses that route. A station or corridor
 * uses its routes. A region page uses any active route in the region.
 * A page with no route or region uses any active route.
 */
export function seoHeaderSundayRuns({ routeId = '', routeIds = null, region = '' } = {}) {
    const id = String(routeId || '').trim();
    if (id) return seoRouteHasSundayTrains(ROUTES[id]);
    const ids = Array.isArray(routeIds) ? routeIds.map((value) => String(value || '').trim()).filter(Boolean) : [];
    if (ids.length) return ids.some((routeKey) => seoRouteHasSundayTrains(ROUTES[routeKey]));
    const routes = Object.values(ROUTES).filter((route) => route && route.isActive && route.id !== 'special_event');
    const scoped = region ? routes.filter((route) => route.region === region) : routes;
    return scoped.some((route) => seoRouteHasSundayTrains(route));
}
