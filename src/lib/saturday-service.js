/**
 * Saturday / public-holiday no-service corridors.
 *
 * Route IDs in SATURDAY_PLACEHOLDER_ROUTES are hardcoded, but the special
 * planner path only runs when those Saturday sheets have no timed trains.
 * Junctions that still appear on another live Saturday route are not blocked;
 * Dijkstra / direct planning take over. Stubs on the closed corridor stay cut.
 * The moment live data appears on the placeholder itself, this path is skipped.
 */
import { ROUTES, REGIONS, SATURDAY_PLACEHOLDER_ROUTES, HERC_KOED_JUNCTIONS } from './config.js';
import { $fullDatabase, $globalStationIndex } from '../store.js';
import { getScheduleFromDb } from './logic.js';
import { isRealTime, normalizeStationName, usesSaturdayScheduleSheet, commuterStationName } from './utils.js';

/** Same occupancy rule as live-board scheduleHasService (avoid importing live-board). */
export function sheetHasTimedService(schedule) {
    if (!schedule?.rows?.length || !Array.isArray(schedule.headers)) return false;
    const stationCol = schedule.stationColumnName || 'STATION';
    const trainCols = schedule.headers.filter((h) => h && h !== stationCol && h !== 'STATION' && h !== 'COORDINATES' && h !== 'KM_MARK' && h !== 'row_index');
    if (trainCols.length === 0) return false;
    return schedule.rows.some((row) => trainCols.some((col) => isRealTime(row[col])));
}

export function routeHasSaturdayTrains(routeId, db = $fullDatabase.get()) {
    const route = ROUTES[routeId];
    if (!route?.sheetKeys || !db) return false;
    const keys = [route.sheetKeys.saturday_to_a, route.sheetKeys.saturday_to_b].filter(Boolean);
    return keys.some((key) => sheetHasTimedService(getScheduleFromDb(db, key)));
}

export function isPlaceholderRouteClosed(routeId, dayType, db = $fullDatabase.get()) {
    if (!SATURDAY_PLACEHOLDER_ROUTES.includes(routeId)) return false;
    const region = ROUTES[routeId]?.region;
    if (!usesSaturdayScheduleSheet(dayType, region)) return false;
    return !routeHasSaturdayTrains(routeId, db);
}

export function stationRouteSet(name) {
    const index = $globalStationIndex.get() || {};
    const norm = normalizeStationName(name);
    if (!norm) return new Set();
    if (index[norm]?.routes) return index[norm].routes;
    const withSuffix = `${norm} STATION`;
    if (index[withSuffix]?.routes) return index[withSuffix].routes;
    for (const key of Object.keys(index)) {
        if (normalizeStationName(key) === norm && index[key]?.routes) return index[key].routes;
    }
    return new Set();
}

/**
 * stub = only on the closed corridor (no Saturday trains).
 * junction = also on another route that still runs (Hercules, Koedoespoort).
 * outside = not on the closed corridor.
 */
export function classifyPlaceholderStation(name, closedRouteId) {
    const routes = stationRouteSet(name);
    if (!routes.has(closedRouteId)) return 'outside';
    for (const id of routes) {
        if (id !== closedRouteId) return 'junction';
    }
    return 'stub';
}

export function isHercKoedJunction(name) {
    return classifyPlaceholderStation(name, 'herc-koed') === 'junction';
}

/** stub | junction | outside */
export function classifyHercKoedStation(name) {
    return classifyPlaceholderStation(name, 'herc-koed');
}

function sharedRouteCount(stationA, stationB) {
    const a = stationRouteSet(stationA);
    const b = stationRouteSet(stationB);
    let n = 0;
    for (const id of a) {
        if (b.has(id)) n += 1;
    }
    return n;
}

export function orderJunctionsForOrigin(origin, junctions = HERC_KOED_JUNCTIONS) {
    return [...junctions].sort((a, b) => sharedRouteCount(origin, b) - sharedRouteCount(origin, a));
}

export function tripNeedsHercKoedBridge(origin, dest) {
    const oRoutes = stationRouteSet(origin);
    const dRoutes = stationRouteSet(dest);
    if (oRoutes.has('herc-koed') || dRoutes.has('herc-koed')) return false;
    const east = ['EAST_LINE'];
    const north = ['NORTH_LINE'];
    const hasLine = (routes, lines) => {
        for (const rId of routes) {
            if (ROUTES[rId] && lines.includes(ROUTES[rId].corridorId)) return true;
        }
        return false;
    };
    return (hasLine(oRoutes, east) && hasLine(dRoutes, north))
        || (hasLine(oRoutes, north) && hasLine(dRoutes, east));
}

/**
 * @returns {null | { kind: 'NO_SERVICE'|'DEST_CUT'|'ORIGIN_CUT', routeId: string, junctions?: string[] }}
 */
export function classifySaturdayPlaceholderTrip(origin, dest, dayType, db = $fullDatabase.get()) {
    for (const routeId of SATURDAY_PLACEHOLDER_ROUTES) {
        if (!isPlaceholderRouteClosed(routeId, dayType, db)) continue;
        const o = classifyPlaceholderStation(origin, routeId);
        const d = classifyPlaceholderStation(dest, routeId);
        // Junctions still have Saturday trains on other routes (e.g. Hercules
        // and Koedoespoort via Pretoria). Let Dijkstra use that walkaround.
        if (o === 'junction' && d === 'junction') continue;
        if (o !== 'outside' && d !== 'outside') {
            return { kind: 'NO_SERVICE', routeId };
        }
        const junctions = routeId === 'herc-koed' ? HERC_KOED_JUNCTIONS : [];
        if (d === 'stub' && o === 'outside') {
            return { kind: 'DEST_CUT', routeId, junctions: orderJunctionsForOrigin(origin, junctions) };
        }
        if (o === 'stub' && d === 'outside') {
            return { kind: 'ORIGIN_CUT', routeId, junctions: orderJunctionsForOrigin(dest, junctions) };
        }
    }
    return null;
}

function noServiceDayWord(dayType, holidayName) {
    if (dayType === 'public_holiday') {
        const name = String(holidayName || '').trim();
        return name || 'public holiday';
    }
    if (dayType === 'sunday') return 'Sunday';
    if (dayType === 'weekday') return 'weekday';
    return 'Saturday';
}

/**
 * Empty-sheet notice. Saturday (the default) keeps the existing sentences.
 * A public-holiday sheet names that day, or the holiday, instead of Saturday.
 */
export function saturdayNoServiceCopy(routeId, dayType = 'saturday', holidayName = '') {
    const dayWord = noServiceDayWord(dayType, holidayName);
    const holidaySheet = dayType === 'public_holiday';
    if (routeId === 'ec-berlin') {
        const body = (holidaySheet || dayType === 'sunday')
            ? `Metrorail Eastern Cape does not have ${dayWord} train service on the East London to Berlin line.`
            : 'Metrorail Eastern Cape does not have Saturday train service on the East London to Berlin line.';
        return { regionLabel: 'Eastern Cape', lineLabel: 'East London to Berlin', body };
    }
    if (routeId === 'herc-koed') {
        const body = (holidaySheet || dayType === 'sunday')
            ? `Metrorail Gauteng does not have ${dayWord} train service on the Hercules to Koedoespoort line.`
            : 'Metrorail Gauteng does not have Saturday train service on the Hercules to Koedoespoort line.';
        return { regionLabel: 'Gauteng', lineLabel: 'Hercules to Koedoespoort', body };
    }
    const route = ROUTES[routeId];
    if (!route) {
        return {
            regionLabel: 'Gauteng',
            lineLabel: 'Hercules to Koedoespoort',
            body: 'Metrorail Gauteng does not have Saturday train service on the Hercules to Koedoespoort line.',
        };
    }
    const regionLabel = REGIONS[route.region]?.name || 'Metrorail';
    const titleEnd = (raw) => stationDisplayName(raw).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    const endA = titleEnd(route.destA);
    const endB = titleEnd(route.destB);
    const lineLabel = endA && endB ? `${endA} to ${endB}` : (route.name || routeId);
    const timetableWord = (holidaySheet || dayType === 'sunday') ? dayWord : 'Saturday';
    return {
        regionLabel,
        lineLabel,
        body: `Metrorail ${regionLabel} does not have a ${timetableWord} timetable for the ${lineLabel} line. The trip planner can check other routes for a way through.`,
    };
}

export function stationDisplayName(raw) {
    return commuterStationName(raw);
}

/**
 * Dynamic Saturday advisory (banner + modal + Reply quote).
 * Boarding blocked vs dest-cut vs generic no-weekend-service.
 */
export function buildSaturdayAdvisoryCopy(payload = {}) {
    const routeId = payload.routeId || 'herc-koed';
    const copy = saturdayNoServiceCopy(routeId);
    const route = ROUTES[routeId];
    const endA = stationDisplayName(route?.destA).toUpperCase();
    const endB = stationDisplayName(route?.destB).toUpperCase();
    const between = endA && endB ? `Lies Between ${endA} & ${endB}` : '';
    const lead = copy.body;

    if (payload.boardingBlocked) {
        const station = stationDisplayName(payload.blockedOrigin);
        return {
            kind: 'boarding',
            badge: 'BOARDING BLOCKED',
            title: station ? `Your selected station: ${station}.` : 'Your selected station.',
            lines: [between].filter(Boolean),
            lead,
            quote: [`Boarding blocked.`, station ? `Your selected station: ${station}.` : '', between, lead]
                .filter(Boolean)
                .join(' '),
        };
    }

    if (payload.saturdayNoService && payload.partialDest) {
        const dest = stationDisplayName(payload.intendedDest);
        return {
            kind: 'severed',
            badge: 'LINE SEVERED',
            title: dest ? `Your selected station: ${dest}.` : 'Your selected station.',
            lines: [between].filter(Boolean),
            lead,
            quote: ['Line Severed.', dest ? `Your selected station: ${dest}.` : '', between, lead]
                .filter(Boolean)
                .join(' '),
        };
    }

    const title = endA && endB
        ? `Between ${stationDisplayName(route?.destA)} & ${stationDisplayName(route?.destB)}`
        : copy.lineLabel;
    return {
        kind: 'none',
        badge: 'NO WEEKEND SERVICE',
        title,
        lines: [],
        lead,
        quote: lead,
    };
}

export function saturdayNoServicePayload(routeId, origin, dest) {
    const copy = saturdayNoServiceCopy(routeId);
    const route = ROUTES[routeId];
    return {
        code: 'ERR_NO_SATURDAY_SERVICE',
        saturdayNoService: true,
        routeId,
        intendedDest: dest,
        blockedOrigin: origin,
        buttonText: 'No weekend service',
        stations: route ? [route.destA, route.destB] : [],
        ...copy,
    };
}
