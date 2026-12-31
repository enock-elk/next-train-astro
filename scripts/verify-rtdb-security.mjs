/**
 * RTDB + community worker security gates that must not break commuter writes.
 * Run: node scripts/verify-rtdb-security.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { corsOriginAllowed } from '../workers/nexttrain-community/worker.js';
import { sanitizeCommunityPhotoUrl } from '../src/lib/community-photo.js';

const require = createRequire(import.meta.url);
const { publicPersonalUpdates, activityMerge, activityCreate } = require('../functions/sanitize.js');

const rulesText = await readFile(new URL('../firebase-database.rules.json', import.meta.url), 'utf8');
const rules = JSON.parse(rulesText).rules;
const worker = await readFile(new URL('../workers/nexttrain-community/worker.js', import.meta.url), 'utf8');
const cache = await readFile(new URL('../workers/nexttrain-cache/worker.js', import.meta.url), 'utf8');
const hub = await readFile(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
const blackbox = await readFile(new URL('../src/lib/blackbox.js', import.meta.url), 'utf8');
const ui = await readFile(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
const community = await readFile(new URL('../src/lib/community.js', import.meta.url), 'utf8');

assert.equal(rules['.read'], false);
assert.equal(rules['.write'], false);
assert.match(rules.exclusions['.write'], /thandeka05nxumalo@gmail\.com/);
assert.match(rules.schedules['.write'], /enockelk@gmail\.com/);
assert.match(rules.feedback.$feedbackId['.write'], /auth != null/);
assert.match(rules.feedback.$feedbackId['.validate'], /timestamp/);
assert.deepEqual(rules.feedback['.indexOn'], ['timestamp'], 'feedback unread badge can orderBy timestamp');
assert.deepEqual(rules.sys_logs.crashes['.indexOn'], ['timestamp'], 'crash badge can orderBy timestamp');
assert.deepEqual(rules.sys_logs.routing_fails['.indexOn'], ['timestamp'], 'dead-end badge can orderBy timestamp');
assert.match(rules.sys_logs.crashes.$crashId['.write'], /auth != null/);
assert.match(rules.sys_logs.blackbox.$exportId['.write'], /auth != null/);
assert.match(rules.sys_logs.routing_fails.$deadEndId['.write'], /auth != null/);
assert.match(rules.sys_logs.trip_plans.$batchId['.write'], /auth != null/);
assert.match(rules.sys_logs.trip_plan_users.$userId['.write'], /auth != null/);
assert.match(rules.sys_logs.trip_plan_pairs.$pairId['.write'], /auth != null/);
assert.match(rules.sys_logs.fare_votes.$voteId['.write'], /auth != null && !data.exists()/);
assert.match(rules.sys_logs.fare_ticket_photos.$voteId['.write'], /auth != null && !data.exists()/);
assert.match(
    rules.route_community.$routeId.posts.$postId.replyCount['.validate'],
    /newData\.val\(\) === data\.val\(\) \+ 1/,
);
assert.match(rules.delay_reports.$reportId['.validate'], /length <= 280/);
assert.deepEqual(rules.delay_reports['.indexOn'], ['routeId', 'timestamp', 'trainKey'], 'delay-report badge can orderBy timestamp');
assert.deepEqual(rules.moderation_queue['.indexOn'], ['timestamp'], 'community queue badge can orderBy timestamp');
assert.deepEqual(rules.account_deletions['.indexOn'], ['status'], 'deletion badge can orderBy status');
assert.deepEqual(rules.account_directory['.indexOn'], ['createdAt'], 'account directory can orderBy createdAt');
assert.match(rules.account_directory.$uid['.write'], /sign_in_provider != 'anonymous'/, 'guests cannot write the account directory');
assert.match(rules.devices.$deviceId.presence['.write'], /auth != null && newData\.exists\(\)/, 'a phone can overwrite its last open');
assert.match(rules.devices.$deviceId.presence['.validate'], /!newData\.hasChild\('email'\)/, 'a last open cannot store an email');
assert.match(rules.devices.$deviceId.presence['.validate'], /appVersion/, 'a last open can store the app version');
assert.doesNotMatch(rules.devices.$deviceId['.write'], /presence/, 'the device link itself stays closed to guests');
assert.match(rules.devices.$deviceId['.write'], /!data\.child\('uid'\)\.exists\(\)/, 'a signed-in account can claim a device that has no owner yet');
assert.match(rules.devices.$deviceId['.write'], /data\.child\('uid'\)\.val\(\) === auth\.uid/, 'a device already owned by this account can be updated');
assert.match(rules.devices.$deviceId['.write'], /newData\.child\('uid'\)\.val\(\) === auth\.uid/, 'the claim must set the signed-in account');
assert.match(rules.devices.$deviceId['.write'], /sign_in_provider != 'anonymous'/, 'a guest cannot claim a device');
assert.doesNotMatch(rules.devices.$deviceId['.write'], /!data\.child\('uid'\)\.exists\(\) \|\| true/, 'a device owned by another account stays refused');
const accountSrc = await readFile(new URL('../src/lib/account.js', import.meta.url), 'utf8');
assert.match(accountSrc, /const linkDevice = async \(id\) => \{[\s\S]{0,420}catch \{/, 'a refused device link does not stop the account save');
assert.match(accountSrc, /account_directory\/\$\{user\.uid\}[\s\S]{0,280}createdAt: existing\?\.createdAt \|\| accountCreatedAt/, 'the account directory write keeps createdAt');
const opsDirectoryWrite = accountSrc.slice(accountSrc.indexOf('export async function pushSignedInOps'), accountSrc.indexOf('const PHONE_OPEN_MS'));
assert.match(opsDirectoryWrite, /account_directory\/\$\{user\.uid\}/, 'a later account stamp updates the directory');
assert.doesNotMatch(opsDirectoryWrite, /createdAt/, 'a later account stamp does not create a directory row without createdAt');
assert.match(rules.account_directory.$uid['.validate'], /newData\.hasChild\('createdAt'\)/, 'a directory row cannot be created without createdAt');
assert.equal(rules.inbox.$deviceId['.read'], true, 'inbox stays readable without a new auth gate so Messages on older shells still load');
assert.match(rules.inbox.$deviceId.$messageId['.write'], /newData\.child\('from'\)\.val\(\) === data\.child\('from'\)\.val\(\)/, 'a feedback edit cannot change who sent it');
assert.match(rules.reply_inbox.$authorUid['.read'], /auth\.uid === \$authorUid/, 'a reply notice is readable only by the post author');
assert.match(rules.reply_inbox.$authorUid.$replyId['.validate'], /posts'\)\.child\(\$replyId\)\.child\('uid'\)/, 'a reply notice can be written only for a quoted reply that exists');
assert.match(rules.reply_inbox.$authorUid.$replyId['.validate'], /replyTo'\)\.child\('postId'\)\.val\(\) === newData\.child\('postId'\)\.val\(\)/, 'a reply notice must quote the author message');
assert.doesNotMatch(rules.reply_inbox.$authorUid.$replyId['.validate'], /replies'\)\.child\(\$replyId\)/, 'a reply notice follows the quoted message, not the old reply thread');
assert.match(rules.reply_inbox.$authorUid.$replyId['.validate'], /!newData\.hasChild\('email'\)/, 'a reply notice cannot store an email');
assert.match(rules.reply_inbox.$authorUid.$replyId['.validate'], /!newData\.hasChild\('deviceId'\)/, 'a reply notice cannot store a phone id');
assert.match(
    rules.route_community.$routeId.posts.$postId['.validate'],
    /\(!newData\.hasChild\('email'\) \|\| \(newData\.child\('email'\)\.isString\(\) && newData\.child\('email'\)\.val\(\)\.length <= 120\)\)/,
    'an older app may send an email, and it cannot be longer than 120 characters',
);
assert.match(rules.route_community.$routeId.posts.$postId['.validate'], /deviceId'\)\.val\(\)\.length <= 120/);
assert.match(rules.route_community.$routeId.posts.$postId.replies.$replyId['.validate'], /email'\)\.val\(\)\.length <= 120/);
const postValidate = rules.route_community.$routeId.posts.$postId['.validate'];
const replyValidate = rules.route_community.$routeId.posts.$postId.replies.$replyId['.validate'];
for (const [label, rule] of [['post', postValidate], ['reply', replyValidate]]) {
    assert.match(rule, /displayName'\)\.val\(\)\.length <= 80/, `${label} display name stays within 80 characters`);
    assert.match(rule, /data\.child\('displayName'\)\.val\(\)/, `${label} keeps an older stored name when that field is unchanged`);
    assert.match(rule, /photoURL'\)\.val\(\)\.length <= 2000/, `${label} photo address stays within 2000 characters`);
    assert.match(rule, /photoURL'\)\.val\(\)\.beginsWith\('https:\/\/'\)/, `${label} photo address must be https`);
    assert.match(rule, /data\.child\('photoURL'\)\.val\(\)/, `${label} keeps an older stored photo when that field is unchanged`);
    assert.match(rule, /uid'\)\.val\(\)\.length <= 128/, `${label} uid stays within 128 characters`);
    assert.match(rule, /station'\)\.val\(\)\.length <= 80/, `${label} station stays within 80 characters`);
    assert.match(rule, /replyTo'\)\.child\('body'\)\.val\(\)\.length <= 120/, `${label} quote stays within 120 characters`);
    assert.match(rule, /linkPreview/, `${label} link preview is limited to an operator or an unchanged card`);
    assert.match(rule, /data\.child\('linkPreview'\)\.val\(\)/, `${label} keeps an unchanged link preview on a later edit`);
}
assert.match(postValidate, /postId'\)\.val\(\) === \$postId/, 'a post id must match its database key');
assert.match(replyValidate, /replyId'\)\.val\(\) === \$replyId/, 'a reply id must match its database key');
const dirty = publicPersonalUpdates('pta-pien', 'cp_1', {
    email: 'rider@example.com',
    deviceId: 'usr_old',
    diagnostics: { phone: 'model' },
    uid: 'abc',
    timestamp: 5,
    replies: { cr_1: { deviceId: 'usr_reply', uid: 'def', timestamp: 6 } },
});
assert.equal(dirty.updates['route_community/pta-pien/posts/cp_1/email'], null);
assert.equal(dirty.updates['route_community/pta-pien/posts/cp_1/deviceId'], null);
assert.equal(dirty.updates['route_community/pta-pien/posts/cp_1/diagnostics'], null);
assert.equal(dirty.updates['route_community/pta-pien/posts/cp_1/replies/cr_1/deviceId'], null);
assert.equal(dirty.contacts[0].email, 'rider@example.com');
assert.equal(dirty.contacts[0].deviceId, 'usr_old');
assert.equal(dirty.contacts[1].kind, 'reply');
assert.equal(dirty.contacts[1].deviceId, 'usr_reply');
assert.equal(Object.keys(activityMerge('pta-pien', dirty.contacts[0], null)).length, 0, 'a missing operator row is left for the phone to create');
assert.equal(activityCreate('pta-pien', dirty.contacts[0])['community_activity/pta-pien/cp_1/email'], 'rider@example.com');
assert.equal(activityCreate('pta-pien', dirty.contacts[0])['community_activity/pta-pien/cp_1/deviceId'], 'usr_old');
assert.equal(activityCreate('pta-pien', dirty.contacts[0])['community_index/pta-pien/cp_1/u'], 'abc');
assert.equal(activityCreate('pta-pien', { ...dirty.contacts[1], hidden: true })['community_index/pta-pien/cr_1/u'], undefined);
assert.equal(Object.keys(activityMerge('pta-pien', dirty.contacts[0], { email: 'rider@example.com', deviceId: 'usr_old' })).length, 0);
assert.equal(Object.keys(publicPersonalUpdates('pta-pien', 'cp_1', { uid: 'abc', body: 'hi' }).updates).length, 0);
assert.match(community, /community_activity\/\$\{encodeURIComponent\(target\.routeId\)\}/, 'opening a person can read the private activity row');
assert.match(community, /deviceId: replyDeviceId/, 'opening a person keeps the phone id used to reply');
assert.match(rules.delay_reports.$reportId['.validate'], /!newData\.hasChild\('deviceId'\)/, 'a delay report cannot store a phone id');
assert.match(rules.ride_pings.$routeId.$deviceId['.validate'], /!newData\.hasChild\('email'\)/, 'a public train share cannot store an email');
assert.match(worker, /stripPublicPersonalData/, 'the community worker can delete personal fields already stored on public rows');
assert.doesNotMatch(community, /diagnostics: feedbackDiagnostics\(\),\s*\n\s*\};/, 'a public community payload does not carry phone diagnostics');
assert.match(rules.users.$uid['.validate'], /shadowBanned/, 'an account cannot lift its own ban');
assert.match(rules.shadow_bans['.read'], /enockelk@gmail\.com/, 'the ban index is operator-only');
assert.match(rules.shadow_bans.$id['.validate'], /!newData\.hasChild\('email'\)/, 'the ban index cannot store an email');
assert.match(rules.schedule_history['.read'], /enockelk@gmail\.com/, 'timetable history is operator-only');
assert.equal(rules.schedule_history['.read'] === rules.schedules['.read'], false, 'phones cannot read timetable history');
assert.match(rules.shadow_ban_history['.read'], /enockelk@gmail\.com/, 'ban history is operator-only');
assert.match(rules.shadow_ban_history.$id['.validate'], /!newData\.hasChild\('email'\)/, 'ban history cannot store an email');
assert.match(rules.shadow_ban_history.$id['.validate'], /!newData\.hasChild\('phone'\)/, 'ban history cannot store a phone id');
assert.match(worker, /const contactEmail/, 'the public community write keeps the email off the room');
assert.doesNotMatch(worker, /email: String\(body\.email/);
assert.equal(rules.config.community_champions['.read'], true, 'community champions config is publicly readable for About');
assert.match(rules.config['.write'], /thandeka05nxumalo@gmail\.com/, 'Thandeka can write config including champions');

const env = {
    ALLOWED_ORIGINS: 'https://lab.nexttrain.co.za,https://nexttrain.co.za,https://enock-elk.github.io',
};
assert.equal(corsOriginAllowed('https://nexttrain.co.za', env), true);
assert.equal(corsOriginAllowed('https://lab.nexttrain.co.za', env), true);
assert.equal(corsOriginAllowed('https://preview.next-train-lab.pages.dev', env), true);
assert.equal(corsOriginAllowed('https://evil.pages.dev', env), false);
assert.equal(corsOriginAllowed('https://attacker.github.io', env), false);
assert.doesNotMatch(worker, /host\.endsWith\('\.pages\.dev'\)/);
assert.doesNotMatch(worker, /host\.endsWith\('\.github\.io'\)/);

assert.equal(
    sanitizeCommunityPhotoUrl('https://lh3.googleusercontent.com/a/photo'),
    'https://lh3.googleusercontent.com/a/photo',
);
assert.equal(sanitizeCommunityPhotoUrl('javascript:alert(1)'), null);
assert.equal(sanitizeCommunityPhotoUrl('https://evil.example/x.png'), null);
assert.equal(sanitizeCommunityPhotoUrl('data:image/svg+xml,<svg>'), null);
assert.match(community, /sanitizeCommunityPhotoUrl/);
assert.match(worker, /sanitizeCommunityPhotoUrl/);

assert.match(hub, /if \(!authToken\) \{\s*throw new Error\('Could not send just now/);
assert.match(hub, /inboxMediaFromHtml\(sanitizeHTML\(commuterFeedbackText\(raw\)\)/, 'a commuter feedback message is sanitized before it is shown');
assert.match(blackbox, /rtdbAuthQuery/);
assert.match(ui, /rtdbAuthQuery/);
assert.match(cache, /https:\/\/lab\.nexttrain\.co\.za/);
assert.match(cache, /\.next-train-lab\.pages\.dev/);

console.log('verify-rtdb-security: ok');
