const PERSONAL_FIELDS = ['email', 'deviceId', 'diagnostics', 'contact', 'phone', 'accountUid', 'reportedByEmail'];

function safeId(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 128 && !/[.#$[\]/]/.test(value);
}

function text(value, max) {
    const out = typeof value === 'string' ? value.trim().slice(0, max) : '';
    return out || '';
}

/** Fields on this object that must not stay on a public message. */
function personalPresent(value) {
    const present = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return present;
    for (const field of PERSONAL_FIELDS) {
        if (value[field] != null && value[field] !== '') present[field] = true;
    }
    return present;
}

/**
 * Public nulls for one post, plus the email and phone id to keep on the
 * operator-only activity row. Does not include the activity merge.
 */
function publicPersonalUpdates(routeId, postId, post) {
    const updates = {};
    const contacts = [];
    if (!safeId(routeId) || !safeId(postId) || !post || typeof post !== 'object') {
        return { updates, contacts };
    }
    const postFields = personalPresent(post);
    for (const field of Object.keys(postFields)) {
        updates[`route_community/${routeId}/posts/${postId}/${field}`] = null;
    }
    const postEmail = text(post.email, 120) || text(post.contact, 120);
    const postDevice = text(post.deviceId, 120);
    const postPhone = text(post.phone, 40);
    if (postEmail || postDevice || postPhone) {
        contacts.push({
            messageId: postId,
            kind: 'post',
            postId,
            email: postEmail,
            deviceId: postDevice,
            phone: postPhone,
            uid: text(post.uid, 128),
            timestamp: Number(post.timestamp) || 0,
            hidden: post.hidden === true,
        });
    }
    const replies = post.replies;
    if (replies && typeof replies === 'object' && !Array.isArray(replies)) {
        for (const [replyId, reply] of Object.entries(replies)) {
            if (!safeId(replyId) || !reply || typeof reply !== 'object') continue;
            const replyFields = personalPresent(reply);
            for (const field of Object.keys(replyFields)) {
                updates[`route_community/${routeId}/posts/${postId}/replies/${replyId}/${field}`] = null;
            }
            const replyEmail = text(reply.email, 120) || text(reply.contact, 120);
            const replyDevice = text(reply.deviceId, 120);
            const replyPhone = text(reply.phone, 40);
            if (replyEmail || replyDevice || replyPhone) {
                contacts.push({
                    messageId: replyId,
                    kind: 'reply',
                    postId,
                    email: replyEmail,
                    deviceId: replyDevice,
                    phone: replyPhone,
                    uid: text(reply.uid, 128),
                    timestamp: Number(reply.timestamp) || 0,
                    hidden: reply.hidden === true,
                });
            }
        }
    }
    return { updates, contacts };
}

/**
 * Fill the email and phone id on an operator row the phone already wrote.
 * A missing row is left alone so that phone can still create it.
 */
function activityMerge(routeId, contact, existing) {
    const updates = {};
    const row = existing && typeof existing === 'object' ? existing : null;
    if (!row || !safeId(routeId) || !contact || !safeId(contact.messageId)) return updates;
    const base = `community_activity/${routeId}/${contact.messageId}`;
    if (contact.email && row.email !== contact.email) updates[`${base}/email`] = contact.email;
    if (contact.deviceId && row.deviceId !== contact.deviceId) updates[`${base}/deviceId`] = contact.deviceId;
    if (contact.phone && row.phone !== contact.phone) updates[`${base}/phone`] = contact.phone;
    return updates;
}

/**
 * The phone did not write an operator row. Create one, and the unread mark,
 * without touching a row the phone already owns.
 */
function activityCreate(routeId, contact) {
    const updates = {};
    if (!safeId(routeId) || !contact || !safeId(contact.messageId)) return updates;
    const base = `community_activity/${routeId}/${contact.messageId}`;
    if (contact.email) updates[`${base}/email`] = contact.email;
    if (contact.deviceId) updates[`${base}/deviceId`] = contact.deviceId;
    if (contact.phone) updates[`${base}/phone`] = contact.phone;
    if (contact.uid) updates[`${base}/uid`] = contact.uid;
    updates[`${base}/kind`] = contact.kind === 'reply' ? 'reply' : 'post';
    updates[`${base}/postId`] = contact.postId || contact.messageId;
    if (contact.kind === 'reply') updates[`${base}/replyId`] = contact.messageId;
    const timestamp = contact.timestamp > 0 ? contact.timestamp : Date.now();
    updates[`${base}/timestamp`] = timestamp;
    if (contact.uid && contact.hidden !== true && timestamp > 0) {
        const index = `community_index/${routeId}/${contact.messageId}`;
        updates[`${index}/t`] = timestamp;
        updates[`${index}/u`] = contact.uid;
        if (contact.kind === 'reply' && safeId(contact.postId)) updates[`${index}/p`] = contact.postId;
    }
    return updates;
}

module.exports = {
    PERSONAL_FIELDS,
    publicPersonalUpdates,
    activityMerge,
    activityCreate,
};
