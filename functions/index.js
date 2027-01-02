const { onValueWritten } = require('firebase-functions/v2/database');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { publicPersonalUpdates, activityMerge, activityCreate } = require('./sanitize');
const { corridorCapForVote, fareCorrectionCheck } = require('./fare-reason');

const ACTIVITY_WAIT_MS = 8000;

initializeApp({
    databaseURL: 'https://metrorail-next-train-default-rtdb.firebaseio.com',
});

const trigger = {
    ref: '/route_community/{routeId}/posts/{postId}',
    instance: 'metrorail-next-train-default-rtdb',
    region: 'us-central1',
};

/**
 * An older app can still put an email or a phone id on a public message.
 * Copy those onto the operator-only activity row, then delete them.
 * A clean message does not write again.
 */
async function sanitizePublicPost(event) {
    const after = event.data.after.val();
    if (!after || typeof after !== 'object') return;
    const routeId = event.params.routeId;
    const postId = event.params.postId;
    const { updates, contacts } = publicPersonalUpdates(routeId, postId, after);
    if (!Object.keys(updates).length) return;
    const db = getDatabase();
    const missing = [];
    for (const contact of contacts) {
        const snap = await db.ref(`community_activity/${routeId}/${contact.messageId}`).get();
        const existing = snap.val();
        if (existing) Object.assign(updates, activityMerge(routeId, contact, existing));
        else missing.push(contact);
    }
    await db.ref().update(updates);
    let created = 0;
    if (missing.length) {
        // The phone writes its operator row just after the public message.
        // Leave that path free, then keep the email if the phone never wrote it.
        await new Promise((resolve) => setTimeout(resolve, ACTIVITY_WAIT_MS));
        const later = {};
        for (const contact of missing) {
            const snap = await db.ref(`community_activity/${routeId}/${contact.messageId}`).get();
            const existing = snap.val();
            if (existing) Object.assign(later, activityMerge(routeId, contact, existing));
            else {
                Object.assign(later, activityCreate(routeId, contact));
                created += 1;
            }
        }
        if (Object.keys(later).length) await db.ref().update(later);
    }
    console.log(JSON.stringify({
        event: 'public_message_sanitized',
        contacts: contacts.length,
        created,
        fields: Object.keys(updates).length,
    }));
}

exports.sanitizePublicPost = onValueWritten(trigger, sanitizePublicPost);

const SCHEDULE_REGIONS = new Set(['gauteng', 'westerncape', 'kzn', 'easterncape']);
const SCHEDULE_HISTORY_KEEP = 12;

/**
 * Keep the previous region timetable when schedules/{region} is written.
 * Phones never read this path. The operator viewer lists stamps, then
 * downloads one stamp when that copy is opened.
 */
async function snapshotScheduleHistory(event) {
    const region = String(event.params.region || '');
    if (!SCHEDULE_REGIONS.has(region)) return;
    const before = event.data.before.val();
    if (before == null) return;
    const db = getDatabase();
    const stamp = String(Date.now());
    await db.ref(`schedule_history/${region}/${stamp}`).set(before);
    const snap = await db.ref(`schedule_history/${region}`).get();
    const keys = Object.keys(snap.val() || {}).sort();
    const extra = keys.slice(0, Math.max(0, keys.length - SCHEDULE_HISTORY_KEEP));
    for (const old of extra) {
        await db.ref(`schedule_history/${region}/${old}`).remove();
    }
}

exports.snapshotScheduleHistory = onValueWritten({
    ref: '/schedules/{region}',
    instance: 'metrorail-next-train-default-rtdb',
    region: 'us-central1',
}, snapshotScheduleHistory);

function fareSlug(value) {
    return String(value || '')
        .toUpperCase()
        .replace(/ STATION$/i, '')
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 40);
}

function fareDay(dayType) {
    const raw = String(dayType || 'weekday').toLowerCase();
    if (raw === 'saturday' || raw === 'sunday' || raw === 'public_holiday') return raw;
    return 'weekday';
}

function fareKey(vote) {
    const profile = String(vote.profile || 'Adult');
    const always = profile.replace(/^\w/, (c) => c.toUpperCase()) === 'Scholar';
    const peak = always ? 'all' : (vote.isOffPeak ? 'off' : 'peak');
    return [
        fareSlug(vote.origin) || 'ORIGIN',
        fareSlug(vote.destination) || 'DEST',
        fareSlug(profile) || 'ADULT',
        peak,
        fareDay(vote.dayType),
    ].join('__');
}

/**
 * Two different phones that send the same Single correction publish that fare
 * only when the price fits the ticket table and the line's long-haul fare.
 * A split price, or a price outside that range, stays for an operator.
 * This reads fare votes once per new correction, plus the small route-fare caps.
 */
async function autoApproveFareCorrection(event) {
    const vote = event.data.after && event.data.after.val();
    if (!vote || vote.agree !== false) return;
    if (String(vote.ticketType || 'single').toLowerCase() !== 'single') return;
    const price = Number(vote.reportedPrice);
    if (!Number.isFinite(price) || price < 1 || price > 500) return;
    const db = getDatabase();
    const snap = await db.ref('sys_logs/fare_votes').get();
    const votes = snap.val() || {};
    const key = fareKey(vote);
    const devices = new Set();
    const matches = [];
    Object.entries(votes).forEach(([id, row]) => {
        if (!row || row.agree !== false || row.review === 'refuted') return;
        if (String(row.ticketType || 'single').toLowerCase() !== 'single') return;
        if (fareKey(row) !== key || Number(row.reportedPrice) !== price) return;
        const device = String(row.deviceId || row.authUid || '').trim();
        if (!device) return;
        devices.add(device);
        matches.push(id);
    });
    if (devices.size < 2) return;
    const prices = new Set();
    Object.values(votes).forEach((row) => {
        if (!row || row.agree !== false || row.review === 'refuted') return;
        if (String(row.ticketType || 'single').toLowerCase() !== 'single') return;
        if (fareKey(row) !== key) return;
        prices.add(String(Number(row.reportedPrice)));
    });
    if (prices.size !== 1) return;
    const routeFaresSnap = await db.ref('config/route_fares').get();
    const routeFares = routeFaresSnap.val() || {};
    const check = fareCorrectionCheck(vote, corridorCapForVote(vote, routeFares));
    if (!check.ok) return;
    const live = await db.ref(`config/planner_fares/${key}`).get();
    if (Number(live.val()?.price) === price) return;
    await db.ref(`config/planner_fares/${key}`).set({
        origin: String(vote.origin || '').slice(0, 79),
        destination: String(vote.destination || '').slice(0, 79),
        profile: String(vote.profile || 'Adult').slice(0, 40),
        isOffPeak: !!vote.isOffPeak,
        dayType: String(vote.dayType || 'weekday').slice(0, 24),
        price,
        voteId: String(event.params.voteId || '').slice(0, 80),
        quotedPrice: Number(vote.quotedPrice) || null,
        approvedAt: Date.now(),
        approvedBy: 'auto',
    });
    const patch = {};
    matches.forEach((id) => {
        patch[`sys_logs/fare_votes/${id}/review`] = 'saved';
        patch[`sys_logs/fare_votes/${id}/reviewedAt`] = Date.now();
        patch[`sys_logs/fare_votes/${id}/reviewedBy`] = 'auto';
    });
    if (Object.keys(patch).length) await db.ref().update(patch);
}

exports.autoApproveFareCorrection = onValueWritten({
    ref: '/sys_logs/fare_votes/{voteId}',
    instance: 'metrorail-next-train-default-rtdb',
    region: 'us-central1',
}, autoApproveFareCorrection);
