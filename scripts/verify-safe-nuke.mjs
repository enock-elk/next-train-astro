/**
 * Deterministic safe-NUKE verification.
 * Run: node scripts/verify-safe-nuke.mjs
 */
import { readFileSync } from 'node:fs';
import {
    KILLSWITCH_APPLIED_KEY,
    KILLSWITCH_PENDING_KEY,
    cacheClearPolicy,
    createAsyncMutex,
    destructiveNetworkIsSafe,
    isProtectedVolatileKey,
    newestUnappliedKillswitchTimestamp,
    shouldDeleteCacheForPolicy,
    shouldSeedFreshKillswitch,
    VOLATILE_FLUSH_PROTECTED_KEYS,
    VOLATILE_FLUSH_PROTECTED_PREFIXES,
} from '../src/lib/utils.js';
import { ALERT_IMAGE_CACHE, ALERT_IMAGE_INDEX_KEY } from '../src/lib/alert-image-cache.js';
import { FORCE_UPDATE_REQUIRED } from '../src/lib/config.js';
import {
    pickNewestAppVersion,
    pickForceUpdateTarget,
    isAppVersionNewer,
    isDumpAheadOfOrigin,
    isIncomingWorkerDownloaded,
    shouldToastAutomaticUpdate,
    listAppVersionProbeUrls,
    crucialUpdateToastHtml,
} from '../src/lib/app-update.js';
import {
    welcomeSeenFromPinnedSession,
    inferRegionFromPins,
} from '../src/lib/utils.js';

const failures = [];
const assert = (condition, message) => {
    if (!condition) failures.push(message);
};

// Mutex is FIFO, deduplicates destructive overlap, and unlocks after rejection.
const mutex = createAsyncMutex();
const order = [];
let active = 0;
let maxActive = 0;
const first = mutex.runExclusive(async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    order.push('first:start');
    await Promise.resolve();
    order.push('first:end');
    active -= 1;
});
const second = mutex.runExclusive(async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    order.push('second');
    active -= 1;
});
await Promise.all([first, second]);
assert(maxActive === 1, 'mutex never overlaps tasks');
assert(order.join(',') === 'first:start,first:end,second', 'mutex preserves FIFO order');
await mutex.runExclusive(async () => { throw new Error('expected'); }).catch(() => {});
let recovered = false;
await mutex.runExclusive(async () => { recovered = true; });
assert(recovered, 'mutex unlocks after a rejected task');

// A pending interrupted timestamp and a newer remote value collapse to one target.
assert(newestUnappliedKillswitchTimestamp(12, 11, 10) === 12, 'newest remote timestamp wins');
assert(newestUnappliedKillswitchTimestamp(11, 13, 10) === 13, 'newest interrupted timestamp wins');
assert(newestUnappliedKillswitchTimestamp(12, 12, 12) === 0, 'already-applied timestamp clears once');
assert(newestUnappliedKillswitchTimestamp('bad', 14, 13) === 14, 'invalid remote value cannot hide pending work');
assert(KILLSWITCH_APPLIED_KEY !== KILLSWITCH_PENDING_KEY, 'pending and applied markers are distinct');

// Identity, auth/admin sessions, preferences, queues, and optional schedule snapshots survive.
for (const key of [
    'next_train_device_id',
    'userProfile',
    'theme',
    'colourPack',
    'navStyle',
    'authUid',
    'firebase:authUser:app:[DEFAULT]',
    'analytics_queue',
    'nt_trip_plan_queue_v1',
    KILLSWITCH_APPLIED_KEY,
    KILLSWITCH_PENDING_KEY,
]) {
    assert(isProtectedVolatileKey(key), `protected localStorage key: ${key}`);
}
assert(isProtectedVolatileKey('full_db_GP', { preserveSchedules: true }), 'last-good local schedule can be protected');
assert(!isProtectedVolatileKey('full_db_GP'), 'manual volatile flush may clear its local schedule copy');
assert(!isProtectedVolatileKey('throwaway_runtime_flag'), 'unrelated volatile keys remain clearable');

// Destructive operations require all three independent network signals.
assert(destructiveNetworkIsSafe({ online: true, lieFi: false, preflight: 'ok' }), 'usable network passes guard');
assert(!destructiveNetworkIsSafe({ online: false, lieFi: false, preflight: 'ok' }), 'offline blocks destruction');
assert(!destructiveNetworkIsSafe({ online: true, lieFi: true, preflight: 'ok' }), 'Lie-Fi blocks destruction');
assert(!destructiveNetworkIsSafe({ online: true, lieFi: false, preflight: 'timeout' }), 'failed preflight blocks destruction');

// System and manual sources intentionally have different cleanup behavior.
const system = cacheClearPolicy('system_killswitch');
const manual = cacheClearPolicy('check_updates');
const factory = cacheClearPolicy('modal_confirm');
assert(!system.unregisterServiceWorkers && system.preservePrecache, 'killswitch preserves active SW and precache shell');
assert(system.preserveScheduleCaches && !system.deleteScheduleDatabase, 'killswitch preserves last-good schedules');
assert(!system.flushLocalStorage && !system.resetLook && !system.showUpdatedToast, 'killswitch preserves state and avoids success toast');
assert(manual.downloadThenSwap && manual.preservePrecache, 'Check for Updates keeps the cached shell until the incoming install finishes');
assert(!manual.unregisterServiceWorkers && !manual.flushLocalStorage, 'Check for Updates does not wipe before the incoming install');
assert(!manual.resetLook && !manual.deleteScheduleDatabase && manual.showUpdatedToast, 'Check for Updates keeps look/schedules and still toasts');
assert(!shouldDeleteCacheForPolicy('workbox-precache-v9', system), 'killswitch keeps current precache');
assert(!shouldDeleteCacheForPolicy('schedule-dump', system), 'killswitch keeps schedule runtime cache');
assert(shouldDeleteCacheForPolicy('static-runtime', system), 'killswitch removes obsolete static runtime cache');
assert(shouldDeleteCacheForPolicy('astro-hashed', system), 'killswitch removes obsolete hashed asset cache');
assert(shouldDeleteCacheForPolicy(ALERT_IMAGE_CACHE, system), 'killswitch removes cached alert posters');
assert(!shouldDeleteCacheForPolicy('workbox-precache-v9', manual), 'Check for Updates keeps the precache');
assert(shouldDeleteCacheForPolicy(ALERT_IMAGE_CACHE, factory), 'factory reset removes cached alert posters');
assert(!VOLATILE_FLUSH_PROTECTED_KEYS.includes(ALERT_IMAGE_INDEX_KEY), 'alert image index is not a protected localStorage key');
assert(!VOLATILE_FLUSH_PROTECTED_PREFIXES.some((prefix) => ALERT_IMAGE_INDEX_KEY.startsWith(prefix)), 'alert image index is not under a protected prefix');
assert(!isProtectedVolatileKey(ALERT_IMAGE_INDEX_KEY), 'alert image index is flushed on nuke');
assert(isProtectedVolatileKey('nt_holiday_seen_map_v1'), 'holiday dismiss map survives volatile flush');
assert(isProtectedVolatileKey('seen_holiday_week_09-24_2026'), 'holiday week seen keys survive volatile flush');

assert(FORCE_UPDATE_REQUIRED === true, 'FORCE_UPDATE_REQUIRED is true for this build');

const logic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
const hub = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
const update = readFileSync(new URL('../src/lib/app-update.js', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
assert(logic.includes('killswitchCheckPromise'), 'concurrent killswitch calls share one in-flight check');
assert(logic.includes("safeStorage.setItem(KILLSWITCH_PENDING_KEY"), 'killswitch writes pending marker before cleanup');
{
    const appliedWrite = 'safeStorage.setItem(KILLSWITCH_APPLIED_KEY';
    const cleanupAt = logic.indexOf("performHardCacheClear('system_killswitch')");
    const seedAt = logic.indexOf('if (shouldSeedFreshKillswitch(');
    const pendingAt = logic.indexOf('safeStorage.setItem(KILLSWITCH_PENDING_KEY');
    const writes = [];
    for (let at = logic.indexOf(appliedWrite); at !== -1; at = logic.indexOf(appliedWrite, at + 1)) writes.push(at);
    assert(writes.length === 2, 'killswitch has one first-visit seed and one post-cleanup applied write');
    assert(writes[1] > cleanupAt, 'killswitch marks applied only after cleanup');
    assert(seedAt > -1 && writes[0] > seedAt && writes[0] < pendingAt && pendingAt < cleanupAt,
        'the only applied write before cleanup is the first-visit seed, ahead of the pending marker');
}
assert(shouldSeedFreshKillswitch({ freshProfile: true, pending: null, applied: null, target: 1794268612915 }), 'first visit seeds the live killswitch');
assert(!shouldSeedFreshKillswitch({ freshProfile: false, pending: null, applied: null, target: 1794268612915 }), 'returning profile still runs the NUKE');
assert(!shouldSeedFreshKillswitch({ freshProfile: undefined, pending: null, applied: null, target: 1794268612915 }), 'a page without the boot snapshot still runs the NUKE');
assert(!shouldSeedFreshKillswitch({ freshProfile: true, pending: '1794268612915', applied: null, target: 1794268612915 }), 'interrupted NUKE always resumes');
assert(!shouldSeedFreshKillswitch({ freshProfile: true, pending: null, applied: '1794268612915', target: 1794268612999 }), 'a newer killswitch in the same session still runs the NUKE');
assert(!shouldSeedFreshKillswitch({ freshProfile: true, pending: null, applied: null, target: 0 }), 'no target, no seed');
{
    const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
    const snapAt = layout.indexOf('window.__ntFreshProfile =');
    const snap = layout.slice(snapAt, snapAt + 500);
    assert(snapAt > -1, 'Layout snapshots a first-visit profile');
    assert(snapAt < layout.indexOf('navigator.serviceWorker.register('), 'snapshot runs before this page registers a worker');
    assert(snapAt < layout.indexOf("localStorage.setItem('next_train_device_id'"), 'snapshot runs before the device id is written');
    for (const signal of ['navigator.serviceWorker.controller', "'app_installed_version'", "'next_train_device_id'", "'last_killswitch_timestamp'", "'nt_killswitch_pending_timestamp'"]) {
        assert(snap.includes(signal), `first-visit snapshot checks ${signal}`);
    }
}
assert(logic.includes("setInterval(() => poke({ visibleOnly: true }), 60_000)"), 'visible online sessions check NUKE every 60s');
assert(hub.indexOf('probeReachability(3500)') < hub.indexOf("if ('caches' in window)"), 'killswitch preflights before Cache Storage changes');
assert(hub.includes("performHardCacheClear('check_updates', {"), 'manual Check for Updates still goes through the update path');
assert(hub.includes("policy.systemKillswitch || source === 'check_updates'"), 'Check for Updates still preflights');
assert(hub.includes('policy.systemKillswitch && isLieFi'), 'manual retry probes again instead of trusting a stale Lie-Fi flag');
assert(hub.includes('openCacheClearConfirm'), 'Check for Updates asks before downloading');
assert(!hub.includes('openNetworkSlowConfirm'), 'Check for Updates does not ask to proceed on a slow network');
assert(hub.includes('installIncomingServiceWorker'), 'Check for Updates downloads the incoming worker before dropping the cached shell');
assert(hub.includes('Kept your saved app. Try again on a stronger connection.'), 'failed Check for Updates keeps the cached app');
assert(!hub.includes('skipNetworkPreflight'), 'Check for Updates cannot skip the network preflight');
assert(hub.includes('resetPhoneKeepDeviceId'), 'Reset this App keeps a device id path');
assert(hub.includes('closeAppHub(true)'), 'Reset this App closes the side menu before it reloads');
assert(hub.includes('window.location.reload()'), 'Reset this App reloads instead of only dropping the menu hash');
assert(hub.includes('waitForResetStep'), 'Reset this App does not wait forever on sign-out or storage');
{
    const resetAt = hub.indexOf('export function showPhoneResetWarning');
    const resetBody = hub.slice(resetAt, resetAt + 1400);
    assert(resetBody.includes('openPhoneResetNetworkConfirm'), 'Reset this App asks when the connection is weak');
    assert(resetBody.includes('probeReachability(3500)'), 'Reset this App probes the connection');
    assert(resetBody.indexOf('probeReachability(3500)') < resetBody.indexOf('resetPhoneKeepDeviceId()'), 'Reset this App probes before it wipes');
}
assert(hub.includes("deleteIndexedDatabase('GuardianIdentityDB')"), 'Reset this phone clears the pinned identity store');
const layoutSentry = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
const contentSentry = readFileSync(new URL('../src/layouts/ContentLayout.astro', import.meta.url), 'utf8');
assert(layoutSentry.includes('err.injectUri') && contentSentry.includes('err.injectUri'), 'Sentry ignores an injected browser rejection');
assert(layoutSentry.includes('app_version') && contentSentry.includes('app_version'), 'Sentry tags the app version');
assert(layoutSentry.includes("ntSentryVersion + ' · '") && contentSentry.includes("ntSentryVersion + ' · '"), 'Sentry error subjects start with the app version');
assert(layoutSentry.includes("This browser doesn't support the API's required features"), 'Sentry ignores unsupported Firebase messaging');
const identitySrc = readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8');
const scheduleSrc = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
assert(identitySrc.includes('db.onclose') && identitySrc.includes("db.transaction('IdentityStore'"), 'the identity store drops a closed IndexedDB connection');
assert(scheduleSrc.includes('catch (err)') && scheduleSrc.includes('db.transaction(STORE_NAME'), 'the schedule store guards a closing IndexedDB transaction');
assert(hub.includes('next_train_device_id'), 'Reset this phone writes the user id back');
assert(!hub.includes("path + '?v=' + Date.now()"), 'Reset this phone does not invent a numeric hop');
assert(hub.includes("source !== 'system_killswitch'"), 'admin NUKE never resets look or flushes prefs');
assert(update.indexOf('await activateWaitingServiceWorker()') < update.indexOf("reloadToApplyUpdate('version_enforce')"), 'forced update activates waiting SW before reload');
assert(update.includes("window.addEventListener('online', attempt)"), 'forced update retries immediately when online');
assert(update.includes("document.visibilityState === 'visible'"), 'forced update defers until visible');
assert(update.includes('peekIncomingVersionReport'), 'force update peeks published versions on the network');
assert(update.includes('listAppVersionProbeUrls'), 'version peek lists same-origin app-version.json');
assert(!update.includes('jsdelivr.net/gh/enock-elk/next-train-astro@main/public/app-version.json'), 'version peek does not call jsDelivr');
assert(!update.includes('raw.githubusercontent.com/enock-elk/next-train-astro/main/public/app-version.json'), 'version peek does not call GitHub raw');
assert(!update.includes('enock-elk.github.io/next-train-astro/app-version.json'), 'version peek does not call GitHub Pages');
assert(update.includes('reloadToApplyUpdate'), 'updates reload the same URL');
assert(!update.includes("path + '?v=' + Date.now()"), 'forced update does not invent a numeric ?v= hop');
assert(update.includes("NEW APP VERSION found"), 'console logs when a new app version is found');
assert(update.includes('NT Version:') && update.includes('window.ntTrace'), 'version found, installed, and replaced lines reach the black box');
assert(update.includes('replacing ${APP_VERSION} with ${target}'), 'a trace names the shell being replaced');
assert(hub.includes('feedbackDiagnostics'), 'feedback carries phone, network, and signal');
assert(update.includes('NOT downloaded'), 'console logs when the incoming version did not download');
assert(update.includes('Restarting now to implement'), 'console logs when restart will implement the new version');
assert(hub.includes('☢️ GUARDIAN NUKE'), 'Check for Updates / NUKE path logs NUKE');
assert(logic.includes('☢️ GUARDIAN NUKE found'), 'killswitch logs when a NUKE is found');
assert(logic.includes('NUKE listener armed'), 'killswitch listener announces itself');
assert(update.includes('unstickStaleServiceWorker'), 'stuck SW can be unregistered so one shell can land');
assert(!/safeStorage\.setItem\('app_installed_version', newVersion/.test(update), 'do not record incoming version before the new shell runs');

assert(pickNewestAppVersion(['V9_09.20.1', 'V9_09.20.3', 'V9_09.19.11']) === 'V9_09.20.3', 'newest-wins version probe prefers 20.3 over 20.1');
assert(pickNewestAppVersion(['V9_09.20.1'], 'V9_09.20.3') === 'V9_09.20.3', 'newest-wins can keep the running shell when probes are older');
assert(isAppVersionNewer('V9_09.20.4', 'V9_09.20.3'), '20.4 is newer than 20.3');
assert(
    pickForceUpdateTarget({ version: 'V9_09.20.3', originVersion: 'V9_09.20.3' }, 'V9_09.20.1') === 'V9_09.20.3',
    'origin 20.3 forces a 20.1 shell'
);
assert(
    pickForceUpdateTarget({ version: 'V9_09.20.4', originVersion: 'V9_09.20.3' }, 'V9_09.20.3') === 'V9_09.20.4',
    'dump-ahead still peeks newest so install can run; already_current blocks auto reload'
);
assert(
    pickForceUpdateTarget({ version: 'V9_09.20.3', originVersion: 'V9_09.20.1' }, 'V9_09.20.1') === 'V9_09.20.3',
    'stale origin JSON still yields the dump so PWA/TWA can install'
);
assert(
    isDumpAheadOfOrigin({ version: 'V9_09.21.3', originVersion: 'V9_09.21.1' }, 'V9_09.21.1'),
    'github dump newer than production origin is dump-ahead'
);
assert(
    !isDumpAheadOfOrigin({ version: 'V9_09.21.3', originVersion: 'V9_09.21.3' }, 'V9_09.21.1'),
    'origin matching the dump is not dump-ahead'
);
assert(isIncomingWorkerDownloaded({ ok: true, reason: 'waiting' }), 'waiting SW counts as downloaded');
assert(isIncomingWorkerDownloaded({ ok: true, reason: 'installed' }), 'installed SW counts as downloaded');
assert(!isIncomingWorkerDownloaded({ ok: true, reason: 'already_current' }), 'already_current is not a downloaded shell');
assert(!isIncomingWorkerDownloaded({ ok: false, reason: 'timeout' }), 'timeout is not a downloaded shell');
assert(
    shouldToastAutomaticUpdate({ downloaded: true, newer: true, dumpAhead: false }),
    'auto toast after a newer host shell is on disk'
);
assert(
    !shouldToastAutomaticUpdate({ downloaded: false, newer: true, dumpAhead: false }),
    'auto toast does not fire before download'
);
assert(
    !shouldToastAutomaticUpdate({ downloaded: true, newer: true, dumpAhead: true }),
    'dump-ahead never toasts even if some other worker is waiting'
);
assert(update.includes('will not toast or restart until the worker actually installs'), 'dump-ahead already_current stays silent');
const crucial = crucialUpdateToastHtml('V9_10.16.01');
assert(crucial.startsWith('Crucial system update incoming: '), 'crucial line leads with the sentence');
assert(crucial.includes('<span class="whitespace-nowrap">V9_10.16.01.</span>'), 'version stays one token on that line');
assert(update.includes('center: true') && update.includes('fitLine: true'), 'crucial toast centres when the version uses the next line');
assert(update.includes("el.style.textAlign = 'center'"), 'fallback banner centres the crucial line');
assert(ui.includes("toastEl.style.textAlign = 'center'"), 'fit line centres the toast copy');
assert(ui.includes('options.fitLine === true'), 'fit line is opt-in so other toasts stay as they are');
assert(isAppVersionNewer('V9_10.16.01', 'V9_10.15.13'), '16.01 compares newer than 15.13');
assert(isAppVersionNewer('V9_10.16.02', 'V9_10.16.01'), 'same-day build number increments');
assert(
    update.indexOf('isIncomingWorkerDownloaded') < update.indexOf('showCrucialUpdateToast'),
    'forced update checks download before the crucial toast'
);
const probeUrls = listAppVersionProbeUrls();
assert(probeUrls.some((url) => url.includes('app-version.json')), 'probe list includes app-version.json');
assert(
    welcomeSeenFromPinnedSession((key) => (key === 'defaultRoute_GP' ? 'pta-pien' : null)),
    'a pinned route counts as welcomeSeen'
);
assert(!welcomeSeenFromPinnedSession(() => null), 'empty storage is a new session');
assert(inferRegionFromPins((key) => (key === 'defaultRoute_WC' ? 'ct-bellv' : null)) === 'WC', 'region is inferred from the pin');

if (failures.length) {
    console.error(`verify-safe-nuke: ${failures.length} failed`);
    for (const failure of failures) console.error(' -', failure);
    process.exit(1);
}

console.log('verify-safe-nuke: ok');
