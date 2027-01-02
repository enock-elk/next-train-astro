/**
 * Same fare check as src/lib/fare-reason.js.
 * The Cloud Function cannot import the app module.
 */
const ZONES = {
    Z1: { single: 10, return: 20, weekly_mon_fri: 60, weekly_mon_sat: 75, monthly: 215 },
    Z2: { single: 12, return: 24, weekly_mon_fri: 70, weekly_mon_sat: 80, monthly: 266 },
    Z3: { single: 14, return: 28, weekly_mon_fri: 80, weekly_mon_sat: 100, monthly: 291 },
    Z4: { single: 15, return: 30, weekly_mon_fri: 90, weekly_mon_sat: 120, monthly: 322 },
};
const ZONE_SINGLE = { Z1: 10, Z2: 12, Z3: 14, Z4: 15 };
const PROFILES = {
    Adult: { base: 1, offPeak: 0.6 },
    Scholar: { base: 0.5, offPeak: 0.5, alwaysDiscount: true },
    Pensioner: { base: 1, offPeak: 0.5 },
    Military: { base: 1, offPeak: 0.5 },
};
const TICKETS = new Set(['single', 'return', 'weekly_mon_fri', 'weekly_mon_sat', 'monthly']);
const GP_CORRIDOR_ZONES = {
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
    return PROFILES[raw] ? raw : (PROFILES[titled] ? titled : 'Adult');
}

function singleMultiplier(profile, isOffPeak) {
    const row = PROFILES[profile] || PROFILES.Adult;
    if (row.alwaysDiscount) return row.base;
    return isOffPeak ? row.offPeak : row.base;
}

function listedMultiplier(profile, ticket) {
    if (ticket === 'pass' && profile === 'Scholar') return 1;
    return singleMultiplier(profile, false);
}

function listedFareForZone(zone, ticketType, profile, isOffPeak) {
    const row = ZONES[zone];
    if (!row) return null;
    const ticket = TICKETS.has(ticketType) ? ticketType : 'single';
    const base = ticket === 'single' ? row.single : row[ticket];
    const mult = ticket === 'single'
        ? singleMultiplier(profile, !!isOffPeak)
        : listedMultiplier(profile, ticket === 'return' ? 'return' : 'pass');
    return roundHalf(Number(base) * mult);
}

function corridorCapForVote(vote, routeFares) {
    const ids = Array.isArray(vote?.routeIds) ? vote.routeIds.map((id) => String(id || '').trim()).filter(Boolean) : [];
    if (ids.length !== 1) return null;
    const routeId = ids[0];
    const row = routeFares && typeof routeFares === 'object' ? routeFares[routeId] : null;
    if (row && row.confirmed === false) return null;
    if (row && row.confirmed) {
        const zone = (row.zone && ZONE_SINGLE[row.zone]) ? row.zone : GP_CORRIDOR_ZONES[routeId];
        if (!zone) return null;
        const adultPeak = Number(row.adultPeak);
        return {
            zone,
            adultPeak: Number.isFinite(adultPeak) && adultPeak >= 1 ? adultPeak : ZONE_SINGLE[zone],
        };
    }
    const zone = GP_CORRIDOR_ZONES[routeId];
    if (!zone) return null;
    return { zone, adultPeak: ZONE_SINGLE[zone] };
}

function fareCorrectionCheck(vote, cap) {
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
            ? roundHalf(Number(cap.adultPeak) * singleMultiplier(profile, offPeak))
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

module.exports = {
    GP_CORRIDOR_ZONES,
    corridorCapForVote,
    fareCorrectionCheck,
    listedFareForZone,
};
