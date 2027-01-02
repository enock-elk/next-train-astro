/**
 * A matching fare correction still has to fit the published fare.
 * A shorter trip cannot cost more than the confirmed long haul on that line.
 * A price outside the ticket table stays for an operator.
 */
import { FARE_CONFIG, fareMultiplierForListedTicket, fareMultiplierForProfile } from './config.js';

const TICKETS = new Set(['single', 'return', 'weekly_mon_fri', 'weekly_mon_sat', 'monthly']);

/** Gauteng dump long-haul zones. Used when the live route-fare row is absent. */
export const GP_CORRIDOR_ZONES = {
    'pta-pien': 'Z2',
    'pta-mabopane': 'Z2',
    'mab-belle': 'Z2',
    'pta-dewildt': 'Z2',
    'herc-koed': 'Z1',
    'pta-saul': 'Z1',
    'germ-leralla': 'Z2',
    'germ-kwesine': 'Z2',
    'pta-irene': 'Z1',
    'jhb-germiston': 'Z1',
    'pta-kempton': 'Z3',
    'jhb-rand': 'Z3',
    'jhb-soweto': 'Z2',
    'jhb-midway': 'Z2',
};

function roundHalf(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 2) / 2;
}

function ticketOf(vote) {
    const key = String(vote?.ticketType || 'single').trim().toLowerCase();
    return TICKETS.has(key) ? key : 'single';
}

function profileOf(vote) {
    const raw = String(vote?.profile || 'Adult').trim();
    const titled = raw.replace(/^\w/, (c) => c.toUpperCase());
    return FARE_CONFIG.profiles[raw] ? raw : (FARE_CONFIG.profiles[titled] ? titled : 'Adult');
}

export function listedFareForZone(zone, ticketType, profile, isOffPeak) {
    const row = FARE_CONFIG.zones_detailed[zone];
    if (!row) return null;
    const ticket = TICKETS.has(ticketType) ? ticketType : 'single';
    const base = ticket === 'single' ? row.single : row[ticket];
    if (!Number.isFinite(Number(base))) return null;
    const mult = ticket === 'single'
        ? fareMultiplierForProfile(profile, !!isOffPeak)
        : fareMultiplierForListedTicket(profile, ticket === 'return' ? 'return' : 'pass');
    return roundHalf(Number(base) * mult);
}

export function corridorCapForVote(vote, routeFares = {}, lookupCap = null) {
    const ids = Array.isArray(vote?.routeIds) ? vote.routeIds.map((id) => String(id || '').trim()).filter(Boolean) : [];
    if (ids.length !== 1) return null;
    const routeId = ids[0];
    const row = routeFares && typeof routeFares === 'object' ? routeFares[routeId] : null;
    if (row && row.confirmed === false) return null;
    if (typeof lookupCap === 'function') {
        const live = lookupCap(routeId);
        if (live?.zone) return live;
    }
    if (row && row.confirmed) {
        const zone = (row.zone && FARE_CONFIG.zones[row.zone]) ? row.zone : GP_CORRIDOR_ZONES[routeId];
        if (!zone) return null;
        const adultPeak = Number(row.adultPeak);
        return {
            zone,
            adultPeak: Number.isFinite(adultPeak) && adultPeak >= 1 ? adultPeak : FARE_CONFIG.zones[zone],
            confirmed: true,
        };
    }
    const zone = GP_CORRIDOR_ZONES[routeId];
    if (!zone) return null;
    return { zone, adultPeak: FARE_CONFIG.zones[zone], confirmed: true };
}

export function fareCorrectionCheck(vote, cap = null) {
    const ticket = ticketOf(vote);
    const profile = profileOf(vote);
    const offPeak = ticket === 'single' && !!vote?.isOffPeak;
    const price = roundHalf(vote?.reportedPrice);
    const listed = ['Z1', 'Z2', 'Z3', 'Z4']
        .map((zone) => listedFareForZone(zone, ticket, profile, offPeak))
        .filter((n) => Number.isFinite(n) && n > 0);
    if (!listed.length || !(price >= 1)) {
        return { ok: false, price, floor: 0, ceiling: 0, reason: 'This correction has no usable price.' };
    }
    const floor = Math.min(...listed);
    let ceiling = Math.max(...listed);
    if (cap?.zone) {
        const capPrice = ticket === 'single' && Number.isFinite(Number(cap.adultPeak))
            ? roundHalf(Number(cap.adultPeak) * fareMultiplierForProfile(profile, offPeak))
            : listedFareForZone(cap.zone, ticket, profile, offPeak);
        if (Number.isFinite(capPrice) && capPrice > 0) ceiling = Math.min(ceiling, capPrice);
    }
    if (price < floor || price > ceiling) {
        return {
            ok: false,
            price,
            floor,
            ceiling,
            reason: `R${price} is outside R${floor} to R${ceiling} for this trip.`,
        };
    }
    return { ok: true, price, floor, ceiling, reason: '' };
}
