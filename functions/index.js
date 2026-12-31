const { onValueWritten } = require('firebase-functions/v2/database');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { publicPersonalUpdates, activityMerge, activityCreate } = require('./sanitize');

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
