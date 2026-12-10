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
