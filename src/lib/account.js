/**
 * Phase 4 — Passenger account foundation (Firebase Auth).
 * Guest mode remains fully usable; sign-in is optional.
 *
 * RTDB shape (design):
 *   users/{uid}: {
 *     displayName, photoURL, email?, createdAt,
 *     lastSeenAt, region, lastRouteId, appVersion,
 *     deviceIds: { [deviceId]: linkedAtMs | true },
 *     nameHistory: { [at]: { name, at } },
 *     prefs: { showPhotoInAlerts, showMarksInCommunity, notifyCategories, notificationsOn, theme, colourPack, hapticsEnabled, passengerType, pinnedRoutes, dataSaver, updatedAt },
 *     recentTrips: [{ from, to, fullFrom, fullTo, at, region }]
 *     flags: { shadowBanned: false, shadowBannedUntil: 0, role: 'user' },
 *     trustScore: 0
 *   }
 *   devices/{deviceId}: { uid, linkedAt }  — reverse link (migration, not a wipe)
 * GPS is never written to the account.
 */
import { atom } from 'nanostores';
import { bootFirebase } from './firebase-boot.js';
import { canUseInAppGoogleChooser, googleSignInReady, preloadGoogleIdentity, renderAccountGoogleButton, setGoogleButtonCredentialHandler, startGoogleSignIn, startGoogleSignInAfterWait } from './google-sign-in.js';
import { beginProviderSignIn, peekAuthReturn, takeAuthRedirect } from './auth-return.js';
import { rtdbWriteGuard } from './rtdb-rate.js';
import { isAdminEmail, SUPPORT_EMAIL, APP_VERSION, DYNAMIC_BASE_URL, COMMUNITY_WORKER_URL, COMMUNITY_WORKER_FALLBACK_URL, ROUTES } from './config.js';
import { ownCommunityPicture, readAvatarEmoji } from './rider-marks.js';
import { trackAnalyticsEvent } from './analytics.js';
import { safeStorage, applyCanonicalDeviceId } from './utils.js';
import {
    getAuthProviders,
    isAuthProviderActionDisabled,
    loadAuthProviders,
} from './auth-providers.js';
import { $deviceId, $userProfile, $userRegion, $currentRouteId } from '../store.js';
import {
    formatAccountDisplayName,
    clampDisplayName,
    resolveAccountDisplayName,
    refuseDisplayName,
    displayNameMeetsMinimum,
    DISPLAY_NAME_REFUSE_MSG,
    DISPLAY_NAME_MIN_MSG,
} from './display-name.js';
import { paintDataSaverUi, readDataSaver, writeDataSaver } from './data-saver.js';

/** @typedef {'guest' | 'loading' | 'signed-in'} AccountStatus */

export const $account = atom({
    status: /** @type {AccountStatus} */ ('guest'),
    uid: null,
    displayName: null,
    photoURL: null,
    email: null,
    emailVerified: false,
    authProvider: null,
    chatDeviceId: null,
});

let _inited = false;
let _unsubAuth = null;
let _accountUiBusy = false;
let _hydratingPrefs = false;
/** Unsaved picture on Edit profile. Null means the saved picture. */
let profilePictureDraft = null;

const PHOTO_PREF_KEY = 'ntShowPhotoInAlerts';
const MARKS_COMMUNITY_PREF_KEY = 'ntShowMarksInCommunity';

function getDeviceId() {
    return $deviceId.get() || safeStorage.getItem('next_train_device_id') || null;
}

/** Keep the account's first usr_ id on this phone, including a later sign-in. */
function adoptAccountUserId(canonical) {
    const id = String(canonical || '').trim();
    if (!/^usr_[a-z0-9]{4,}_[0-9]{10,13}$/i.test(id)) return '';
    if (getDeviceId() !== id) {
        applyCanonicalDeviceId(id);
        $deviceId.set(id);
        if (typeof window !== 'undefined') window.NEXT_TRAIN_DEVICE_ID = id;
    }
    return id;
}

function stampMs(value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 1e9) return 0;
    return value < 1e12 ? value * 1000 : value;
}

/** Earlier of the link stamp and the epoch baked into usr_…_timestamp. */
export function deviceIdAgeMs(id, linkedAt) {
    const linked = stampMs(linkedAt);
    const m = String(id || '').match(/_(\d{10,13})$/);
    const embedded = m ? stampMs(Number(m[1])) : 0;
    if (embedded && linked) return Math.min(embedded, linked);
    if (embedded) return embedded;
    if (linked) return linked;
    return Number.MAX_SAFE_INTEGER;
}

/** Keep the first-seen time when a later sign-in would stamp "now". */
function earlierDeviceStamp(id, current, now) {
    const age = deviceIdAgeMs(id, typeof current === 'number' ? current : null);
    if (age !== Number.MAX_SAFE_INTEGER) return age;
    return now;
}

/** Oldest linked device wins for admin inbox. Local mint is still recorded. */
export function pickCanonicalChatDeviceId(deviceIds, localId) {
    const ids = [];
    if (deviceIds && typeof deviceIds === 'object' && !Array.isArray(deviceIds)) {
        Object.keys(deviceIds).forEach((id) => { if (id) ids.push(id); });
    }
    if (localId && !ids.includes(localId)) ids.push(localId);
    if (!ids.length) return localId || '';
    ids.sort((a, b) => {
        const ta = deviceIdAgeMs(a, deviceIds?.[a]);
        const tb = deviceIdAgeMs(b, deviceIds?.[b]);
        if (ta !== tb) return ta - tb;
        return String(a).localeCompare(String(b));
    });
    return ids[0];
}

export function readLocalAccountPrefs() {
    let notifyCategories = null;
    try {
        const raw = safeStorage.getItem('ntNotifyCategories');
        if (raw) notifyCategories = JSON.parse(raw);
    } catch { /* ignore */ }
    return {
        showPhotoInAlerts: safeStorage.getItem(PHOTO_PREF_KEY) === '1',
        showMarksInCommunity: safeStorage.getItem(MARKS_COMMUNITY_PREF_KEY) !== '0',
        notifyCategories,
        theme: (() => {
            const stored = safeStorage.getItem('theme');
            return stored === 'dark' || stored === 'system' ? stored : 'light';
        })(),
        colourPack: safeStorage.getItem('colourPack') || 'classic',
        hapticsEnabled: safeStorage.getItem('hapticsEnabled') === 'true',
        passengerType: safeStorage.getItem('userProfile') || $userProfile.get() || 'Adult',
        notificationsOn: safeStorage.getItem('notifyRoomActivity') === 'true',
        dataSaver: readDataSaver(),
        pinnedRoutes: readPinnedRoutes(),
        updatedAt: Date.now(),
    };
}

function readPinnedRoutes() {
    const out = {};
    for (const region of ['GP', 'WC', 'KZN', 'EC']) {
        const id = safeStorage.getItem(`defaultRoute_${region}`);
        if (id) out[region] = String(id).slice(0, 40);
    }
    return out;
}

export const ACCOUNT_OPS_THROTTLE_MS = 60_000;
let lastOpsWriteAt = 0;
let _opsListenersBound = false;
let accountSourceName = '';
let accountCloudRouteId = '';
let accountRouteFetchedFor = '';

function rememberAccountSource(name) {
    const clean = clampDisplayName(name);
    if (clean) accountSourceName = clean;
}

function rememberCloudRoute(id) {
    const clean = String(id || '').trim();
    if (clean && ROUTES[clean]) accountCloudRouteId = clean;
}

/** Signed-in operational fields. Never includes GPS. */
export function accountOpsFields(now = Date.now()) {
    return {
        lastSeenAt: now,
        region: $userRegion.get() || null,
        lastRouteId: $currentRouteId.get() || null,
        appVersion: APP_VERSION,
    };
}

export async function pushSignedInOps({ force = false, now = Date.now() } = {}) {
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous || !window.firebaseDb) return false;
    if (!force && now - lastOpsWriteAt < ACCOUNT_OPS_THROTTLE_MS) return false;
    try {
        const { allowRtdbWrite, recordRtdbWrite } = await import('./rtdb-rate.js');
        const gate = allowRtdbWrite('accountOps');
        if (!gate.ok) return false;
        recordRtdbWrite('accountOps');
    } catch { /* proceed with local throttle only */ }
    lastOpsWriteAt = now;
    const patch = accountOpsFields(now);
    rememberCloudRoute(patch.lastRouteId);
    if ('lat' in patch || 'lon' in patch || 'latitude' in patch || 'longitude' in patch) return false;
    try {
        await window.firebaseDbUpdate(window.firebaseDbRef(window.firebaseDb, `users/${user.uid}`), patch);
        try {
            await window.firebaseDbUpdate(
                window.firebaseDbRef(window.firebaseDb, `account_directory/${user.uid}`),
                {
                    region: patch.region,
                    lastRouteId: patch.lastRouteId,
                    appVersion: patch.appVersion,
                    lastSeenAt: patch.lastSeenAt,
                    updatedAt: now,
                }
            );
        } catch { /* directory rules may lag the users row */ }
        return true;
    } catch {
        return false;
    }
}

const PHONE_OPEN_MS = 60_000;
let phoneOpenDenied = false;
let lastPhoneOpenAt = 0;
let phoneOpenBound = false;

/**
 * One overwrite of last-open on this phone. Signed-in accounts already stamp
 * users/{uid}. Guests stamp devices/{id}/presence only. No read. No timer.
 */
export async function stampPhoneOpen() {
    const now = Date.now();
    if (phoneOpenDenied || now - lastPhoneOpenAt < PHONE_OPEN_MS) return;
    const id = String(getDeviceId() || '').trim();
    if (!/^usr_[A-Za-z0-9_-]{6,120}$/.test(id)) return;
    lastPhoneOpenAt = now;
    try {
        if (!window.firebaseAuth) await bootFirebase();
        if (window.firebaseAuth && window.firebaseOnAuthStateChanged) {
            await new Promise((resolve) => {
                const unsub = window.firebaseOnAuthStateChanged(window.firebaseAuth, () => {
                    try { unsub(); } catch { /* ignore */ }
                    resolve();
                });
            });
        }
        const signedIn = window.firebaseAuth?.currentUser;
        if (signedIn && !signedIn.isAnonymous) return;
        const { rtdbAuthQuery } = await import('./rtdb-auth.js');
        const query = await rtdbAuthQuery();
        if (!query) return;
        const body = {
            lastSeenAt: now,
            appVersion: String(APP_VERSION || '').slice(0, 24),
            region: String($userRegion.get() || '').slice(0, 8) || null,
            lastRouteId: String($currentRouteId.get() || '').slice(0, 40) || null,
        };
        const res = await fetch(`${DYNAMIC_BASE_URL}devices/${encodeURIComponent(id)}/presence.json${query}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (res.status === 401 || res.status === 403) phoneOpenDenied = true;
    } catch {
        /* the next open can try again */
    }
}

export function bindPhoneOpenStamp() {
    if (phoneOpenBound || typeof document === 'undefined') return;
    phoneOpenBound = true;
    stampPhoneOpen().catch(() => {});
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') stampPhoneOpen().catch(() => {});
    });
}

function bindSignedInOpsListeners() {
    if (_opsListenersBound || typeof window === 'undefined') return;
    _opsListenersBound = true;
    const kick = () => {
        paintAccountRoute();
        pushSignedInOps().catch(() => {});
    };
    $userRegion.subscribe(kick);
    $currentRouteId.subscribe(kick);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') kick();
    });
}

export async function applyAccountPrefs(prefs) {
    if (!prefs || typeof prefs !== 'object') return;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    const beforeDark = !!(root && root.classList.contains('dark'));
    const beforePack = (root && root.getAttribute('data-colour-pack')) || 'classic';
    _hydratingPrefs = true;
    try {
        if (prefs.theme === 'dark' || prefs.theme === 'light' || prefs.theme === 'system') {
            safeStorage.setItem('theme', prefs.theme);
            safeStorage.setResilientItem?.('theme', prefs.theme)?.catch?.(() => {});
            try {
                const themeMod = await import('./prefs.js');
                themeMod.paintThemeMode(prefs.theme);
            } catch { /* ignore */ }
        }
        if (prefs.colourPack) {
            try {
                const m = await import('./prefs.js');
                m.setColourPack(prefs.colourPack);
            } catch { /* ignore */ }
        }
        if (typeof prefs.hapticsEnabled === 'boolean') {
            safeStorage.setItem('hapticsEnabled', prefs.hapticsEnabled ? 'true' : 'false');
            const cb = document.getElementById('settings-haptics-checkbox');
            if (cb) cb.checked = prefs.hapticsEnabled;
        }
        if (prefs.passengerType) {
            $userProfile.set(prefs.passengerType);
            safeStorage.setItem('userProfile', prefs.passengerType);
            const display = document.getElementById('settings-profile-display');
            if (display) display.textContent = prefs.passengerType;
            const accountPax = document.getElementById('account-passenger-type-display');
            if (accountPax) accountPax.textContent = prefs.passengerType;
        }
        if (typeof prefs.showPhotoInAlerts === 'boolean') {
            safeStorage.setItem(PHOTO_PREF_KEY, prefs.showPhotoInAlerts ? '1' : '0');
            const box = document.getElementById('account-photo-alerts');
            if (box) box.checked = prefs.showPhotoInAlerts;
        }
        if (typeof prefs.showMarksInCommunity === 'boolean') {
            safeStorage.setItem(MARKS_COMMUNITY_PREF_KEY, prefs.showMarksInCommunity ? '1' : '0');
            const box = document.getElementById('account-marks-community');
            if (box) box.checked = prefs.showMarksInCommunity;
            import('./rider-marks.js').then((m) => m.paintCommunityMarksChip?.()).catch(() => {});
        }
        if (prefs.pinnedRoutes && typeof prefs.pinnedRoutes === 'object') {
            for (const region of ['GP', 'WC', 'KZN', 'EC']) {
                const id = prefs.pinnedRoutes[region];
                if (typeof id === 'string' && id.trim()) {
                    safeStorage.setItem(`defaultRoute_${region}`, id.trim().slice(0, 40));
                }
            }
        }
        if (prefs.dataSaver && typeof prefs.dataSaver === 'object') {
            writeDataSaver({ ...prefs.dataSaver, push: false });
        }
        if (typeof prefs.notificationsOn === 'boolean') {
            safeStorage.setItem('notifyRoomActivity', prefs.notificationsOn ? 'true' : 'false');
            import('./prefs.js').then((m) => m.syncNotifyUi(prefs.notificationsOn)).catch(() => {});
        }
        if (prefs.notifyCategories && typeof prefs.notifyCategories === 'object') {
            try {
                const { NOTIFY_CATEGORY_IDS, syncNotifyUi } = await import('./prefs.js');
                const next = {};
                for (const id of NOTIFY_CATEGORY_IDS) {
                    if (typeof prefs.notifyCategories[id] === 'boolean') next[id] = prefs.notifyCategories[id];
                }
                if (Object.keys(next).length) {
                    const { getNotifyCategories } = await import('./prefs.js');
                    safeStorage.setItem('ntNotifyCategories', JSON.stringify({ ...getNotifyCategories(), ...next }));
                    syncNotifyUi();
                }
            } catch { /* ignore */ }
        }
        try {
            const m = await import('./prefs.js');
            m.syncPrefsAccordionSummary();
        } catch { /* ignore */ }
    } finally {
        _hydratingPrefs = false;
        if (root) {
            const afterDark = root.classList.contains('dark');
            const afterPack = root.getAttribute('data-colour-pack') || 'classic';
            const themeTouched = prefs.theme === 'dark' || prefs.theme === 'light' || prefs.theme === 'system';
            const themeChanged = themeTouched && afterDark !== beforeDark;
            const packChanged = !!prefs.colourPack && afterPack !== beforePack;
            if ((themeChanged || packChanged) && typeof window !== 'undefined' && typeof window.showToast === 'function') {
                window.showToast('Look updated from your account.', 'info');
            }
        }
    }
}

export async function pushSignedInPrefs(partial = {}) {
    if (_hydratingPrefs) return;
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous || !window.firebaseDb) return;
    const payload = { ...readLocalAccountPrefs(), ...partial, updatedAt: Date.now() };
    try {
        await window.firebaseDbUpdate(
            window.firebaseDbRef(window.firebaseDb, `users/${user.uid}/prefs`),
            payload,
        );
    } catch {
        /* local prefs still apply */
    }
}

/** Push pins + ops as soon as a signed-in commuter changes their default route. */
export async function syncAccountPinnedRoutesNow() {
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous) return;
    await Promise.all([
        pushSignedInPrefs({ pinnedRoutes: readPinnedRoutes() }),
        pushSignedInOps({ force: true }),
    ]);
}

/**
 * Lightweight activity breadcrumb on the account node (no GPS).
 * Used for feedback, fares, delays, community, planner telemetry.
 */
export async function recordAccountActivity(kind, extra = {}) {
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous || !window.firebaseDb || !kind) return false;
    try {
        const { allowRtdbWrite, recordRtdbWrite } = await import('./rtdb-rate.js');
        const gate = allowRtdbWrite('accountActivity');
        if (!gate.ok) return false;
        recordRtdbWrite('accountActivity');
    } catch { /* local throttle only */ }
    const now = Date.now();
    const row = {
        kind: String(kind).slice(0, 40),
        at: now,
        region: $userRegion.get() || null,
        routeId: $currentRouteId.get() || null,
        appVersion: APP_VERSION,
        ...extra,
    };
    delete row.lat;
    delete row.lon;
    delete row.latitude;
    delete row.longitude;
    try {
        await window.firebaseDbPush(
            window.firebaseDbRef(window.firebaseDb, `users/${user.uid}/activity`),
            row,
        );
        await pushSignedInOps({ force: true, now });
        return true;
    } catch {
        return false;
    }
}

function welcomeBackToastName(user) {
    const raw = String(user?.displayName || $account.get()?.displayName || '').trim();
    if (raw) return raw.split(/\s+/)[0].slice(0, 24);
    const email = String(user?.email || '').trim();
    if (email.includes('@')) return email.split('@')[0].slice(0, 24);
    return '';
}

export function toastWelcomeBack(user = window.firebaseAuth?.currentUser) {
    if (typeof window.showToast !== 'function') return;
    const name = welcomeBackToastName(user);
    window.showToast(name ? `Welcome back, ${name}` : 'Welcome back', 'success', 3200);
}

function cleanPhotoUrl(value) {
    const url = String(value || '').trim();
    if (!url || url === 'null' || url === 'undefined') return '';
    return url;
}

/** Google keeps its own name on providerData after a custom display name is saved. */
export function providerLegalName(user) {
    const rows = Array.isArray(user?.providerData) ? user.providerData : [];
    for (const row of rows) {
        const providerId = String(row?.providerId || '');
        if (providerId !== 'google.com' && providerId !== 'facebook.com' && providerId !== 'apple.com') continue;
        const name = String(row?.displayName || '').trim();
        if (name) return name.slice(0, 80);
    }
    return '';
}

function providerIdOf(user) {
    const rows = Array.isArray(user?.providerData) ? user.providerData : [];
    return String(rows.find((row) => row?.providerId)?.providerId || (user?.email ? 'password' : '')).slice(0, 40);
}

/** Google often leaves the picture on providerData after user.photoURL is empty. */
export function resolveAuthPhotoURL(user) {
    const direct = cleanPhotoUrl(user?.photoURL);
    if (direct) return direct;
    const rows = Array.isArray(user?.providerData) ? user.providerData : [];
    for (const row of rows) {
        const url = cleanPhotoUrl(row?.photoURL);
        if (url) return url;
    }
    return '';
}

const PROVIDER_ACCOUNT_LABEL = {
    'google.com': 'Google Account',
    'facebook.com': 'Facebook Account',
    'apple.com': 'Apple Account',
};
const SIGN_IN_PROVIDER_KEY = 'ntSignInProvider';
let accountSignInProvider = '';
let accountProviderPhoto = '';

function rememberSignInProvider(id) {
    const clean = PROVIDER_ACCOUNT_LABEL[id] ? id : '';
    accountSignInProvider = clean;
    if (clean) safeStorage.setItem(SIGN_IN_PROVIDER_KEY, clean);
    else safeStorage.removeItem(SIGN_IN_PROVIDER_KEY);
    if (!clean) accountProviderPhoto = '';
}

function photoMatchesProvider(url, providerId) {
    const clean = cleanPhotoUrl(url);
    if (!clean || !PROVIDER_ACCOUNT_LABEL[providerId]) return false;
    let host = '';
    try { host = new URL(clean).hostname.toLowerCase(); } catch { return false; }
    if (providerId === 'google.com') return host.endsWith('.googleusercontent.com') || host.endsWith('.ggpht.com');
    if (providerId === 'facebook.com') {
        return host === 'graph.facebook.com'
            || host.endsWith('.facebook.com')
            || host.endsWith('.fbcdn.net')
            || host.endsWith('.fbsbx.com');
    }
    if (providerId === 'apple.com') return host.endsWith('.apple.com') || host.endsWith('.cdn-apple.com') || host.endsWith('.mzstatic.com');
    return false;
}

function pictureFromProfile(providerId, profile) {
    if (!profile || typeof profile !== 'object') return '';
    if (providerId === 'facebook.com') {
        const nested = profile.picture?.data?.url || (typeof profile.picture === 'object' ? profile.picture?.url : '');
        const url = cleanPhotoUrl(nested);
        if (url && photoMatchesProvider(url, providerId)) return url;
    }
    const direct = cleanPhotoUrl(profile.picture);
    return direct && photoMatchesProvider(direct, providerId) ? direct : '';
}

function linkedProviderId(user, id) {
    if (!PROVIDER_ACCOUNT_LABEL[id]) return '';
    const rows = Array.isArray(user?.providerData) ? user.providerData : [];
    if (!rows.length) return id;
    return rows.some((row) => row?.providerId === id) ? id : '';
}

function oauthProviderRows(user) {
    const rows = Array.isArray(user?.providerData) ? user.providerData : [];
    return rows.filter((row) => PROVIDER_ACCOUNT_LABEL[row?.providerId]);
}

/** The identity provider for this sign-in. Google is not assumed when another provider was used. */
export function activeProviderId(user) {
    const remembered = accountSignInProvider || safeStorage.getItem(SIGN_IN_PROVIDER_KEY) || '';
    const linked = linkedProviderId(user, remembered);
    if (linked) return linked;
    const rows = oauthProviderRows(user);
    if (rows.length === 1) return rows[0].providerId;
    const direct = cleanPhotoUrl(user?.photoURL);
    const byHost = rows.find((row) => photoMatchesProvider(direct, row.providerId));
    if (byHost) return byHost.providerId;
    const withPhoto = rows.find((row) => cleanPhotoUrl(row?.photoURL));
    return withPhoto?.providerId || '';
}

/** Picture and label for the provider they signed in with. Another provider's photo is not reused. */
export function providerAccountPicture(user) {
    const id = activeProviderId(user);
    if (!id) return { id: '', label: '', photo: '' };
    const row = (Array.isArray(user?.providerData) ? user.providerData : []).find((item) => item?.providerId === id);
    const rowPhoto = httpsPhoto(row?.photoURL);
    const direct = photoMatchesProvider(user?.photoURL, id) ? cleanPhotoUrl(user.photoURL) : '';
    const fromSignIn = photoMatchesProvider(accountProviderPhoto, id) ? accountProviderPhoto : '';
    return { id, label: PROVIDER_ACCOUNT_LABEL[id], photo: rowPhoto || direct || fromSignIn };
}

function httpsPhoto(url) {
    const clean = cleanPhotoUrl(url);
    if (!clean) return '';
    try {
        const parsed = new URL(clean);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
        return parsed.href;
    } catch {
        return '';
    }
}

function seedProviderFromAccount(user, storedProvider) {
    if (accountSignInProvider || safeStorage.getItem(SIGN_IN_PROVIDER_KEY)) return;
    const id = linkedProviderId(user, storedProvider);
    if (!id) return;
    const rows = oauthProviderRows(user);
    if (rows.length <= 1 || photoMatchesProvider(user?.photoURL, id)) rememberSignInProvider(id);
}

async function noteProviderCredential(cred) {
    const providerId = String(cred?.providerId || '').trim();
    if (providerId === 'password') {
        rememberSignInProvider('');
        return;
    }
    if (PROVIDER_ACCOUNT_LABEL[providerId]) rememberSignInProvider(providerId);
    let photo = '';
    try {
        const { getAdditionalUserInfo } = await import('firebase/auth');
        const info = getAdditionalUserInfo(cred);
        const id = PROVIDER_ACCOUNT_LABEL[providerId] ? providerId : String(info?.providerId || '');
        if (PROVIDER_ACCOUNT_LABEL[id]) rememberSignInProvider(id);
        photo = pictureFromProfile(id, info?.profile);
    } catch { /* providerData still carries the picture on the next read */ }
    if (!photo) photo = providerAccountPicture(cred?.user).photo;
    if (photo && photoMatchesProvider(photo, activeProviderId(cred?.user) || providerId)) accountProviderPhoto = photo;
}

function publishUser(user, extras = {}) {
    if (!user || user.isAnonymous) {
        emailVerifyBootUid = '';
        $account.set({
            status: 'guest',
            uid: null,
            displayName: null,
            photoURL: null,
            email: null,
            emailVerified: false,
            authProvider: null,
            chatDeviceId: null,
        });
        safeStorage.removeItem('authUid');
        return;
    }
    const chosen = providerAccountPicture(user);
    const photoURL = cleanPhotoUrl(extras.photoURL) || chosen.photo || (chosen.id ? '' : resolveAuthPhotoURL(user)) || null;
    const providerId = Array.isArray(user.providerData)
        ? (user.providerData.find((row) => row?.providerId)?.providerId || null)
        : null;
    const prev = $account.get();
    const keepCustom = !extras.displayName && prev?.uid === user.uid && prev.displayNameCustom && prev.displayName;
    $account.set({
        status: 'signed-in',
        uid: user.uid,
        displayName: extras.displayName || (keepCustom ? prev.displayName : formatAccountDisplayName(user.displayName || (user.email ? user.email.split('@')[0] : 'Passenger'))),
        photoURL,
        email: user.email || null,
        emailVerified: !!user.emailVerified,
        authProvider: extras.authProvider || providerId,
        displayNameCustom: extras.displayNameCustom != null ? !!extras.displayNameCustom : !!keepCustom,
        chatDeviceId: extras.chatDeviceId || $account.get().chatDeviceId || null,
    });
    safeStorage.setItem('authUid', user.uid);
}

async function adoptProviderPhoto(user) {
    if (!user || user.isAnonymous) return '';
    const pick = () => {
        const chosen = providerAccountPicture(user);
        if (chosen.photo) return chosen.photo;
        if (chosen.id) return '';
        return resolveAuthPhotoURL(user);
    };
    let photoURL = pick();
    const oauth = oauthProviderRows(user).length > 0 || !!activeProviderId(user);
    if (!photoURL && oauth && typeof user.reload === 'function' && !user.__ntPhotoReloaded) {
        user.__ntPhotoReloaded = true;
        try {
            await user.reload();
            photoURL = pick();
        } catch { /* keep the letter if this provider has no picture */ }
    }
    if (photoURL && photoURL !== cleanPhotoUrl(user.photoURL) && window.firebaseUpdateProfile) {
        try { await window.firebaseUpdateProfile(user, { photoURL }); } catch { /* RTDB still stores it */ }
    }
    return photoURL;
}

async function waitForFirebase(timeoutMs = 8000) {
    if (typeof window === 'undefined') return false;
    if (window.firebaseAuth) return true;
    await bootFirebase();
    if (window.firebaseAuth) return true;
    return new Promise((resolve) => {
        const t = setTimeout(() => {
            window.removeEventListener('firebase-auth-ready', onReady);
            resolve(!!window.firebaseAuth);
        }, timeoutMs);
        const onReady = () => {
            clearTimeout(t);
            window.removeEventListener('firebase-auth-ready', onReady);
            resolve(!!window.firebaseAuth);
        };
        window.addEventListener('firebase-auth-ready', onReady);
    });
}

function rememberedName(raw) {
    const name = clampDisplayName(raw);
    if (!name || /^(passenger|you|admin|anonymous)$/i.test(name)) return '';
    return name;
}

/** Keep the previous display name on the account when it actually changes. */
function priorNamePatch(existing, nextName, now) {
    const prev = rememberedName(existing?.displayName);
    const next = rememberedName(nextName);
    if (!prev || !next || prev.toLowerCase() === next.toLowerCase()) return {};
    const history = existing?.nameHistory && typeof existing.nameHistory === 'object' ? existing.nameHistory : {};
    const seen = new Set(
        Object.values(history)
            .map((row) => rememberedName(row?.name).toLowerCase())
            .filter(Boolean),
    );
    if (seen.has(prev.toLowerCase())) return {};
    const at = Number(now) || Date.now();
    return { [`nameHistory/${at}`]: { name: prev, at } };
}

function retainedNamesFrom(existing, ...extra) {
    const names = {};
    const add = (raw, at) => {
        const name = rememberedName(raw);
        if (!name) return;
        const when = Number(at) || Date.now();
        if (!names[name] || when < names[name]) names[name] = when;
    };
    extra.forEach((row) => add(row?.name, row?.at));
    add(existing?.displayName, existing?.updatedAt || existing?.createdAt);
    add(existing?.providerName, existing?.createdAt);
    const history = existing?.nameHistory && typeof existing.nameHistory === 'object' ? existing.nameHistory : {};
    Object.values(history).forEach((row) => add(row?.name, row?.at));
    const kept = existing?.retainedNames && typeof existing.retainedNames === 'object' ? existing.retainedNames : {};
    Object.entries(kept).forEach(([name, at]) => add(name, at));
    return names;
}

/**
 * Ensure users/{uid} exists and link current device_id (additive — never wipes prefs).
 * @param {object} user
 * @param {{ customDisplayName?: string }} [opts]
 */
export async function ensureUserProfile(user, opts = {}) {
    if (!user || user.isAnonymous || !window.firebaseDb) return false;
    const deviceId = getDeviceId();
    const userPath = `users/${user.uid}`;
    const now = Date.now();
    const refused = opts.customDisplayName ? refuseDisplayName(opts.customDisplayName) : { ok: true, name: '' };
    const customName = refused.ok ? refused.name : '';

    let stamped = false;
    try {
        const deletedRecord = await restoreDeletedAccount(user);
        if (deletedRecord?.restoreCancelled) return false;
        const snap = await window.firebaseDbGet(window.firebaseDbRef(window.firebaseDb, userPath));
        const existing = snap.exists() ? (snap.val() || {}) : null;
        const storedName = clampDisplayName(existing?.displayName);
        let displayName = resolveAccountDisplayName(user, {
            displayName: customName || existing?.displayName,
            displayNameCustom: !!(customName || existing?.displayNameCustom),
        });
        let askForDisplayName = false;
        if (existing && storedName && !customName) {
            if (!displayNameMeetsMinimum(storedName) || !displayNameMeetsMinimum(displayName)) {
                displayName = storedName;
            }
        } else if (displayName && !displayNameMeetsMinimum(displayName)) {
            displayName = '';
            askForDisplayName = !existing || !storedName;
        }
        const localPrefs = readLocalAccountPrefs();
        const priorIds = existing?.deviceIds && typeof existing.deviceIds === 'object' ? existing.deviceIds : null;
        const mergedDeviceIds = { ...(priorIds || {}) };
        Object.keys(mergedDeviceIds).forEach((id) => {
            mergedDeviceIds[id] = earlierDeviceStamp(id, mergedDeviceIds[id], now);
        });
        if (deviceId && mergedDeviceIds[deviceId] == null) {
            mergedDeviceIds[deviceId] = earlierDeviceStamp(deviceId, null, now);
        }
        const canonical = Object.keys(mergedDeviceIds).length
            ? pickCanonicalChatDeviceId(mergedDeviceIds, '')
            : deviceId;
        const adopted = adoptAccountUserId(canonical) || deviceId;
        if (adopted && mergedDeviceIds[adopted] == null) {
            mergedDeviceIds[adopted] = earlierDeviceStamp(adopted, null, now);
        }
        let presenceMs = 0;
        Object.keys(mergedDeviceIds).forEach((id) => {
            const age = deviceIdAgeMs(id, mergedDeviceIds[id]);
            if (age === Number.MAX_SAFE_INTEGER) return;
            if (!presenceMs || age < presenceMs) presenceMs = age;
        });
        const accountCreatedAt = stampMs(existing?.accountCreatedAt)
            || stampMs(existing?.createdAt)
            || stampMs(deletedRecord?.accountCreatedAt)
            || stampMs(deletedRecord?.createdAt)
            || now;
        const joinedAt = Math.min(accountCreatedAt, presenceMs || accountCreatedAt);
        const chatDeviceId = adopted || pickCanonicalChatDeviceId(mergedDeviceIds, deviceId);
        const ops = accountOpsFields(now);
        const photoURL = (await adoptProviderPhoto(user)) || cleanPhotoUrl(existing?.photoURL) || null;

        const legalName = providerLegalName(user);
        seedProviderFromAccount(user, existing?.provider);
        const provider = activeProviderId(user) || providerIdOf(user);
        const sourceName = legalName || customName || clampDisplayName(existing?.providerName);
        rememberAccountSource(sourceName);
        rememberCloudRoute(existing?.lastRouteId);
        if (!existing) {
            // New accounts only. An existing users/{uid} row keeps the photo choice already stored.
            localPrefs.showPhotoInAlerts = true;
            safeStorage.setItem('ntShowPhotoInAlerts', '1');
            const photoBox = typeof document !== 'undefined' ? document.getElementById('account-photo-alerts') : null;
            if (photoBox) photoBox.checked = true;
            await window.firebaseDbSet(window.firebaseDbRef(window.firebaseDb, userPath), {
                displayName,
                displayNameCustom: !!customName,
                ...(sourceName ? { providerName: sourceName } : {}),
                ...(provider ? { provider } : {}),
                photoURL,
                email: user.email || null,
                createdAt: accountCreatedAt,
                accountCreatedAt,
                joinedAt,
                deviceIds: { ...mergedDeviceIds },
                flags: {
                    shadowBanned: false,
                    shadowBannedUntil: 0,
                    role: 'user',
                },
                trustScore: 0,
                prefs: localPrefs,
                ...ops,
            });
            stamped = true;
        } else {
            const patch = {
                photoURL,
                email: user.email || existing.email || null,
                updatedAt: now,
                ...ops,
            };
            if (!existing.displayNameCustom) {
                patch.displayName = displayName;
            }
            Object.assign(patch, priorNamePatch(existing, patch.displayName || existing.displayName || displayName, now));
            if (legalName) patch.providerName = legalName;
            if (provider) patch.provider = provider;
            Object.keys(mergedDeviceIds).forEach((id) => {
                if (priorIds?.[id] !== mergedDeviceIds[id]) patch[`deviceIds/${id}`] = mergedDeviceIds[id];
            });
            if (existing.accountCreatedAt == null) patch.accountCreatedAt = accountCreatedAt;
            if (existing.joinedAt == null || stampMs(existing.joinedAt) > joinedAt) patch.joinedAt = joinedAt;
            const flags = existing.flags;
            if (!flags) {
                patch.flags = { shadowBanned: false, shadowBannedUntil: 0, role: 'user' };
            } else if (flags.shadowBannedUntil === undefined) {
                patch['flags/shadowBannedUntil'] = 0;
            }
            if (existing.trustScore === undefined) {
                patch.trustScore = 0;
            }
            await window.firebaseDbUpdate(window.firebaseDbRef(window.firebaseDb, userPath), patch);
            stamped = true;

            const remotePrefs = existing.prefs && typeof existing.prefs === 'object' ? existing.prefs : {};
            const hasCloudLook = !!(remotePrefs.updatedAt || remotePrefs.theme || remotePrefs.colourPack
                || remotePrefs.passengerType || typeof remotePrefs.hapticsEnabled === 'boolean');
            if (hasCloudLook) {
                await applyAccountPrefs(remotePrefs);
            } else {
                if (typeof remotePrefs.showPhotoInAlerts === 'boolean') {
                    await applyAccountPrefs({ showPhotoInAlerts: remotePrefs.showPhotoInAlerts });
                }
                if (typeof remotePrefs.showMarksInCommunity === 'boolean') {
                    await applyAccountPrefs({ showMarksInCommunity: remotePrefs.showMarksInCommunity });
                }
                await pushSignedInPrefs();
            }
        }

        const linkDevice = async (id) => {
            if (!id) return;
            try {
                await window.firebaseDbUpdate(
                    window.firebaseDbRef(window.firebaseDb, `devices/${id}`),
                    { uid: user.uid, linkedAt: typeof mergedDeviceIds[id] === 'number' ? mergedDeviceIds[id] : now }
                );
            } catch {
                /* A device already owned by another account stays refused. The directory row still saves. */
            }
        };
        await linkDevice(adopted || deviceId);
        if (deviceId && deviceId !== adopted) await linkDevice(deviceId);

        try {
            const provider = activeProviderId(user) || user.providerData?.[0]?.providerId || (user.email ? 'password' : '');
            const ops = accountOpsFields(now);
            await window.firebaseDbUpdate(
                window.firebaseDbRef(window.firebaseDb, `account_directory/${user.uid}`),
                {
                    displayName: displayName || null,
                    ...(legalName ? { providerName: legalName } : {}),
                    email: user.email || existing?.email || null,
                    createdAt: existing?.createdAt || accountCreatedAt,
                    accountCreatedAt,
                    joinedAt,
                    provider: String(provider || '').slice(0, 40) || null,
                    region: ops.region,
                    lastRouteId: ops.lastRouteId,
                    appVersion: ops.appVersion,
                    lastSeenAt: ops.lastSeenAt,
                    updatedAt: now,
                }
            );
        } catch (dirErr) {
            console.warn('Account directory deferred', dirErr?.message || dirErr);
        }

        await syncAccountRecentTrips(existing?.recentTrips);

        publishUser(user, {
            displayName,
            displayNameCustom: !!(customName || existing?.displayNameCustom),
            chatDeviceId,
            photoURL,
        });
        if (displayName) {
            import('./rider-marks.js')
                .then((m) => m.publishPublicProfile({ displayName }))
                .catch(() => {});
        }
        if (askForDisplayName) askForADisplayName();
    } catch (e) {
        // RTDB rules may block until deployed — Auth session still valid locally
        console.warn('Account profile sync deferred', e?.message || e);
        const photoURL = await adoptProviderPhoto(user);
        publishUser(user, {
            chatDeviceId: pickCanonicalChatDeviceId({ [deviceId]: now }, deviceId),
            photoURL,
        });
        return false;
    }
    return stamped;
}

async function finishAccountSignIn(user, opts = {}) {
    await ensureUserProfile(user, opts);
    if (!user?.uid || window.firebaseAuth?.currentUser?.uid !== user.uid) {
        const err = new Error('Sign-in cancelled.');
        err.code = 'auth/popup-closed-by-user';
        throw err;
    }
}

export async function updateAccountDisplayName(raw, opts = {}) {
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous) throw new Error('Sign in to set a display name.');
    const check = refuseDisplayName(raw);
    if (!check.ok) throw new Error(check.message);
    const custom = check.name;
    const fallback = formatAccountDisplayName(user.displayName || (user.email ? user.email.split('@')[0] : 'Passenger'));
    const fallbackCheck = custom ? null : refuseDisplayName(fallback);
    if (fallbackCheck && !fallbackCheck.ok) throw new Error(fallbackCheck.message);
    const displayName = custom || fallbackCheck.name;
    const photoURL = resolveAuthPhotoURL(user);
    const profileWrite = window.firebaseUpdateProfile
        ? window.firebaseUpdateProfile(user, photoURL ? { displayName, photoURL } : { displayName }).catch(() => {})
        : Promise.resolve();
    const nameWrite = (async () => {
        if (!window.firebaseDb) return;
        const sourceName = clampDisplayName(opts.sourceName);
        if (sourceName) rememberAccountSource(sourceName);
        const profileRow = {
            displayName,
            displayNameCustom: !!custom,
            updatedAt: Date.now(),
            ...(sourceName ? { providerName: sourceName } : {}),
        };
        try {
            const [nameSnap, historySnap] = await Promise.all([
                window.firebaseDbGet(window.firebaseDbRef(window.firebaseDb, `users/${user.uid}/displayName`)),
                window.firebaseDbGet(window.firebaseDbRef(window.firebaseDb, `users/${user.uid}/nameHistory`)),
            ]);
            const existing = {
                displayName: nameSnap.exists() ? nameSnap.val() : '',
                nameHistory: historySnap.exists() ? (historySnap.val() || {}) : {},
            };
            Object.assign(profileRow, priorNamePatch(existing, displayName, profileRow.updatedAt));
        } catch { /* the new name still saves */ }
        if (photoURL) profileRow.photoURL = photoURL;
        await Promise.all([
            window.firebaseDbUpdate(window.firebaseDbRef(window.firebaseDb, `users/${user.uid}`), profileRow),
            window.firebaseDbUpdate(window.firebaseDbRef(window.firebaseDb, `account_directory/${user.uid}`), {
                displayName,
                updatedAt: Date.now(),
            }).catch(() => {}),
        ]);
    })();
    await Promise.all([profileWrite, nameWrite]);
    publishUser(user, { displayName, displayNameCustom: !!custom, photoURL });
    window.dispatchEvent(new CustomEvent('accountchange', { detail: $account.get() }));
    return displayName;
}

export async function initAccount() {
    if (typeof window === 'undefined' || _inited) return;
    _inited = true;
    $account.set({ ...$account.get(), status: 'loading' });

    const ok = await waitForFirebase();
    if (!ok || !window.firebaseAuth) {
        $account.set({ ...$account.get(), status: 'guest' });
        return;
    }

    if (_unsubAuth) _unsubAuth();
    _unsubAuth = window.firebaseOnAuthStateChanged(window.firebaseAuth, async (user) => {
        // Ignore anonymous sessions used for feedback uploads — treat as guest UI
        if (user && user.isAnonymous) {
            publishUser(null);
            import('./rider-marks.js').then((m) => m.switchMarksAccount(null)).catch(() => {});
            import('./operator-badge.js').then((m) => m.syncOperatorMessageBadge()).catch(() => {});
            return;
        }
        let openedFromVerifyLink = false;
        if (user && !user.isAnonymous && typeof location !== 'undefined' && /(?:^|[?&])verified=1(?:&|$)/.test(location.search) && typeof user.reload === 'function') {
            openedFromVerifyLink = true;
            try { await user.reload(); } catch { /* paint the session we already have */ }
            user = window.firebaseAuth?.currentUser || user;
            try {
                const url = new URL(location.href);
                url.searchParams.delete('verified');
                history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
            } catch { /* keep the query */ }
        }
        publishUser(user);
        scheduleVerifyRefresh(user);
        import('./operator-badge.js').then((m) => {
            m.watchOperatorMessageBadge();
            return m.syncOperatorMessageBadge();
        }).catch(() => {});
        if (openedFromVerifyLink && user?.emailVerified) celebrateEmailVerified();
        else if (openedFromVerifyLink && typeof window.showToast === 'function') {
            window.showToast('Open the link in your email, then come back.', 'info');
        }
        if (user && !user.isAnonymous) {
            if (peekAuthReturn()) {
                const returned = await takeAuthRedirect();
                if (returned?.user?.uid === user.uid) {
                    if (returned.providerId) rememberSignInProvider(returned.providerId);
                    if (returned.photoURL && photoMatchesProvider(returned.photoURL, returned.providerId)) {
                        accountProviderPhoto = returned.photoURL;
                    }
                }
            }
            import('./rider-marks.js').then((m) => {
                m.switchMarksAccount(user.uid);
                return m.hydrateRemoteMarks({ persist: true });
            }).catch(() => {});
            const stamped = await ensureUserProfile(user);
            if (!window.firebaseAuth?.currentUser || window.firebaseAuth.currentUser.uid !== user.uid) return;
            if (stamped) lastOpsWriteAt = Date.now();
            else pushSignedInOps({ force: true }).catch(() => {});
            bindSignedInOpsListeners();
        } else {
            import('./rider-marks.js').then((m) => m.switchMarksAccount(null)).catch(() => {});
        }
        window.dispatchEvent(new CustomEvent('accountchange', { detail: $account.get() }));
    });
    watchEmailVerifyOnFocus();
    if (peekAuthReturn() === 'account') await settleAccountRedirect();
}

/** Google sent the phone back from Account. Open Account again, not the home board. */
async function settleAccountRedirect() {
    const result = await takeAuthRedirect();
    if (!result || result.surface !== 'account') return;
    if (result.user && !result.user.isAnonymous) {
        openAccountModal();
        toastWelcomeBack(result.user);
        return;
    }
    showAccountGuestScreen('signin');
    openAccountModal();
    let retried = false;
    try { retried = sessionStorage.getItem('ntGoogleReturnRetry') === '1'; } catch { /* retry stays available */ }
    if (!retried && googleSignInReady()) {
        try { sessionStorage.setItem('ntGoogleReturnRetry', '1'); } catch { /* the retry still runs */ }
        try {
            const cred = await startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'account' });
            if (cred?.user && !cred.user.isAnonymous) {
                try { sessionStorage.removeItem('ntGoogleReturnRetry'); } catch { /* ignore */ }
                await noteProviderCredential(cred);
                await finishAccountSignIn(cred.user);
                toastWelcomeBack(cred.user);
                showAccountHub();
                return;
            }
        } catch { /* the sign-in screen stays open */ }
    }
    try { sessionStorage.removeItem('ntGoogleReturnRetry'); } catch { /* ignore */ }
    if (typeof window.showToast === 'function') window.showToast('Google sign-in did not finish. Check the connection.', 'error');
}

const AUTH_WAIT_MESSAGE = 'Too many attempts. Wait a moment and try again.';
const EMAIL_VERIFY_PENDING_KEY = 'ntEmailVerifyPending';
let emailVerifiedToastShown = false;
let emailVerifiedToastWaiting = false;
let sawUnverifiedEmail = false;
let emailVerifyBootUid = '';
let emailVerifyRefreshInFlight = null;

function verifyStores() {
    if (typeof window === 'undefined') return [];
    return [window.sessionStorage, window.localStorage].filter(Boolean);
}

function rememberVerifyPending(uid) {
    const value = String(uid || '');
    if (!value) return;
    verifyStores().forEach((store) => {
        try { store.setItem(EMAIL_VERIFY_PENDING_KEY, value); } catch { /* the in-memory flag still covers this visit */ }
    });
}

function hasVerifyPending(uid) {
    const value = String(uid || '');
    if (!value) return false;
    return verifyStores().some((store) => {
        try { return store.getItem(EMAIL_VERIFY_PENDING_KEY) === value; } catch { return false; }
    });
}

function clearVerifyPending() {
    verifyStores().forEach((store) => {
        try { store.removeItem(EMAIL_VERIFY_PENDING_KEY); } catch { /* already gone */ }
    });
}

/** Toast once, and only while the app is on screen. Hiding the card does not use the link. */
function celebrateEmailVerified() {
    if (emailVerifiedToastShown) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        emailVerifiedToastWaiting = true;
        return;
    }
    if (typeof window.showToast !== 'function') {
        emailVerifiedToastWaiting = true;
        return;
    }
    window.showToast('Email verified', 'success', 4000, '', { force: true });
    emailVerifiedToastShown = true;
    emailVerifiedToastWaiting = false;
    clearVerifyPending();
}

function syncEmailVerifyCard(state) {
    const needs = accountNeedsEmailVerify(state);
    if (needs) {
        sawUnverifiedEmail = true;
        rememberVerifyPending(state.uid);
    }
    const card = document.getElementById('account-verify-card');
    const wasOpen = !!(card && !card.classList.contains('hidden'));
    if (card) card.classList.toggle('hidden', !needs);
    if (needs && card && !card.dataset.opened) {
        card.dataset.opened = '1';
        setAccountProfileOpen(true);
    }
    if (!needs && state?.emailVerified && (wasOpen || sawUnverifiedEmail || hasVerifyPending(state.uid))) {
        celebrateEmailVerified();
    }
    if (!needs && wasOpen && getAccountPane() === 'profile') requestCloseAccountPane();
}

/**
 * A phone can report focus before it reports the page as visible.
 * The reload still runs. The toast waits until the page is visible.
 */
export function emailVerifyCheckPlan({ visibilityState = 'visible', needsVerify = false, toastShown = false, toastWaiting = false } = {}) {
    return {
        celebrate: visibilityState !== 'hidden' && !!toastWaiting && !toastShown,
        reload: !!needsVerify && !toastShown,
    };
}

function watchEmailVerifyOnFocus() {
    if (typeof document === 'undefined' || window.__ntEmailVerifyWatch) return;
    window.__ntEmailVerifyWatch = true;
    const check = () => {
        const plan = emailVerifyCheckPlan({
            visibilityState: document.visibilityState,
            needsVerify: accountNeedsEmailVerify(),
            toastShown: emailVerifiedToastShown,
            toastWaiting: emailVerifiedToastWaiting,
        });
        if (plan.celebrate) celebrateEmailVerified();
        if (!plan.reload) return;
        refreshVerifiedSession().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') return;
        check();
    });
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
}

/** One reload after sign-in. A later return to the app checks again. */
function scheduleVerifyRefresh(user) {
    if (!user || user.isAnonymous || user.emailVerified) return;
    const provider = user.providerData?.find?.((row) => row?.providerId)?.providerId || '';
    if (provider && provider !== 'password') return;
    if (!user.email) return;
    if (emailVerifyBootUid === user.uid) return;
    emailVerifyBootUid = user.uid;
    refreshVerifiedSession().catch(() => {});
}

function passwordMeetsNewAccountRule(password) {
    const value = String(password || '');
    return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);
}

async function guardAuthAttempt(kind = 'signIn') {
    const { rtdbWriteGuard } = await import('./rtdb-rate.js');
    const message = rtdbWriteGuard(kind === 'signUp' ? 'signUp' : 'signIn');
    if (message) {
        const err = new Error(AUTH_WAIT_MESSAGE);
        err.code = 'auth/too-many-requests';
        throw err;
    }
}

async function finishGoogleCredential(cred) {
    await noteProviderCredential(cred);
    await finishAccountSignIn(cred.user);
    return cred.user;
}

export async function signInWithGoogle(options = {}) {
    const limited = rtdbWriteGuard('signIn');
    if (limited) {
        const err = new Error(AUTH_WAIT_MESSAGE);
        err.code = 'auth/too-many-requests';
        throw err;
    }
    preloadGoogleIdentity();
    const surface = {
        surface: 'account',
        context: options.context === 'signup' ? 'signup' : 'signin',
        chooser: options.chooser === 'full' ? 'full' : 'in-app',
    };
    // The account list must open before any await. A list opened after a wait
    // is dropped, and the phone reports that as a cancelled sign-in.
    // If Google is not ready yet, wait, then finish in this window.
    let attempt;
    if (!googleSignInReady()) {
        const ready = await waitForFirebase(6000);
        if (!ready || !googleSignInReady()) {
            const err = new Error('Sign-in could not start. Check the connection.');
            err.code = 'nt/google-not-ready';
            throw err;
        }
        attempt = startGoogleSignInAfterWait(window.firebaseAuth, surface);
    } else {
        attempt = startGoogleSignIn(window.firebaseAuth, surface);
        const ok = await waitForFirebase();
        if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    }
    try {
        return await finishGoogleCredential(await attempt);
    } catch (e) {
        const code = e?.code || '';
        if (code !== 'auth/network-request-failed' && code !== 'nt/redirect-stayed' && code !== 'nt/google-not-ready') throw e;
        await new Promise((resolve) => setTimeout(resolve, 700));
        const existing = window.firebaseAuth?.currentUser;
        if (existing && !existing.isAnonymous) {
            await finishAccountSignIn(existing);
            return existing;
        }
        if (!googleSignInReady()) throw e;
        return await finishGoogleCredential(await startGoogleSignInAfterWait(window.firebaseAuth, surface));
    }
}

export async function signInWithApple() {
    if (!window.firebaseAuth || typeof window.firebaseSignInWithPopup !== 'function' || typeof window.firebaseOAuthProvider !== 'function') {
        const err = new Error('Sign-in is still loading. Try again.');
        err.code = 'nt/google-not-ready';
        throw err;
    }
    const limited = rtdbWriteGuard('signIn');
    if (limited) {
        const err = new Error(AUTH_WAIT_MESSAGE);
        err.code = 'auth/too-many-requests';
        throw err;
    }
    const provider = new window.firebaseOAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    const attempt = beginProviderSignIn(window.firebaseAuth, provider, 'account');
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    const cred = await attempt;
    await noteProviderCredential(cred);
    await finishAccountSignIn(cred.user);
    return cred.user;
}

export async function signInWithFacebook() {
    if (!window.firebaseAuth || typeof window.firebaseSignInWithPopup !== 'function' || typeof window.firebaseFacebookProvider !== 'function') {
        throw new Error('Facebook sign-in is not available yet.');
    }
    const limited = rtdbWriteGuard('signIn');
    if (limited) {
        const err = new Error(AUTH_WAIT_MESSAGE);
        err.code = 'auth/too-many-requests';
        throw err;
    }
    const provider = new window.firebaseFacebookProvider();
    provider.addScope('public_profile');
    const attempt = beginProviderSignIn(window.firebaseAuth, provider, 'account');
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    const cred = await attempt;
    await noteProviderCredential(cred);
    await finishAccountSignIn(cred.user);
    return cred.user;
}

function deletionRequestDraft(user) {
    const email = user?.email || '';
    return `Please delete my Next Train account.${email ? `\n\n${email}` : ''}`;
}

function openDeletionMail(draft) {
    const href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Account deletion request')}&body=${encodeURIComponent(draft)}`;
    try {
        window.open(href, '_blank', 'noopener');
    } catch {
        window.location.href = href;
    }
}

function notifyOperatorsOfDeletion(draft) {
    const ta = document.getElementById('feedback-text');
    if (ta) ta.value = draft;
    if (typeof window.openFeedbackModal === 'function') {
        window.openFeedbackModal({ location: 'account_delete', skipClear: true });
        const again = document.getElementById('feedback-text');
        if (again && !again.value.trim()) again.value = draft;
        return;
    }
    openDeletionMail(draft);
}

function accountWorkerBase() {
    return COMMUNITY_WORKER_URL || COMMUNITY_WORKER_FALLBACK_URL;
}

async function accountIdToken(user) {
    if (window.firebaseGetIdToken && user) {
        try { return await window.firebaseGetIdToken(user, true); } catch { return ''; }
    }
    return '';
}

let restoreFlight = null;
const RESTORE_ASK_MS = 3 * 30 * 24 * 60 * 60 * 1000;

function restoreAskCopy(row) {
    const deletedAt = Number(row?.deletedAt) || 0;
    const recent = !row?.deidentifiedAt && (!deletedAt || (Date.now() - deletedAt) <= RESTORE_ASK_MS);
    if (recent) return 'You have been on Next Train within the last 3 months. Do you want to reactivate the old account?';
    return 'Do you want to reactivate the old account?';
}

function askRestoreAccount(row) {
    return new Promise((resolve) => {
        const modal = document.getElementById('account-restore-modal');
        const yes = document.getElementById('account-restore-confirm-btn');
        const no = document.getElementById('account-restore-cancel-btn');
        const copy = document.getElementById('account-restore-copy');
        if (!modal || !yes || !no) {
            resolve('cancel');
            return;
        }
        if (copy) copy.textContent = restoreAskCopy(row);
        const finish = (choice) => {
            yes.removeEventListener('click', onYes);
            no.removeEventListener('click', onNo);
            modal.removeEventListener('click', onScrim);
            if (typeof window.closeSmoothModal === 'function') window.closeSmoothModal('account-restore-modal');
            else modal.classList.add('hidden');
            resolve(choice);
        };
        const onYes = () => finish('reactivate');
        const onNo = () => finish('cancel');
        const onScrim = (event) => {
            if (event.target === modal) finish('cancel');
        };
        yes.addEventListener('click', onYes);
        no.addEventListener('click', onNo);
        modal.addEventListener('click', onScrim);
        if (typeof window.openSmoothModal === 'function') window.openSmoothModal('account-restore-modal');
        else modal.classList.remove('hidden');
    });
}

/** A deleted account signs in again on the same Firebase uid. The history row stays. */
async function restoreDeletedAccount(user) {
    if (!user?.uid || user.isAnonymous) return null;
    if (restoreFlight?.uid === user.uid) return restoreFlight.promise;
    const promise = restoreDeletedAccountNow(user);
    restoreFlight = { uid: user.uid, promise };
    try {
        return await promise;
    } finally {
        if (restoreFlight?.promise === promise) restoreFlight = null;
    }
}

async function restoreDeletedAccountNow(user) {
    let row = null;
    try {
        const snap = await window.firebaseDbGet(window.firebaseDbRef(window.firebaseDb, `account_deletions/${user.uid}`));
        row = snap.exists() ? (snap.val() || null) : null;
    } catch { return null; }
    if (!row || row.status !== 'done' || row.returnedAt) return row;
    const choice = await askRestoreAccount(row);
    if (choice !== 'reactivate') {
        await signOutAccount();
        return { restoreCancelled: true };
    }
    const token = await accountIdToken(user);
    if (!token) return row;
    try {
        await fetch(`${accountWorkerBase()}/account/restore`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: '{}',
        });
    } catch { /* the profile write below still keeps the original time */ }
    return row;
}

/** Move the live profile onto the deleted list. Does not wipe Firebase Auth, so the uid stays. */
export async function requestAccountDeletion() {
    const state = $account.get();
    if (isAdminEmail(state.email)) {
        throw new Error('This account cannot be deleted in the app.');
    }
    const ok = await waitForFirebase();
    if (!ok || !window.firebaseAuth || !window.firebaseDb) {
        throw new Error('Cloud sign-in unavailable offline.');
    }
    const user = window.firebaseAuth.currentUser;
    if (!user || user.isAnonymous) {
        throw new Error('Sign in first.');
    }
    const token = await accountIdToken(user);
    if (token) {
        try {
            const res = await fetch(`${accountWorkerBase()}/account/delete`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: '{}',
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
                trackAnalyticsEvent('account_delete', { location: 'account_delete' });
                await signOutAccount();
                closeAccountModal();
                return { removed: true, emailed: data.emailed === true };
            }
            throw new Error(data.error || 'Could not delete this account. Try again.');
        } catch (err) {
            if (err && err.message && !/fetch|network|Failed to fetch/i.test(err.message)) throw err;
            throw new Error('Could not delete this account. Try again.');
        }
    }
    throw new Error('Could not delete this account. Try again.');
}

export async function signInWithEmail(email, password) {
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    await guardAuthAttempt('signIn');
    const cred = await window.firebaseSignIn(window.firebaseAuth, email.trim(), password);
    if (cred.user?.isAnonymous) throw new Error('Unexpected anonymous session.');
    rememberSignInProvider('');
    await finishAccountSignIn(cred.user);
    return cred.user;
}

export async function signUpWithEmail(email, password, displayName) {
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    await guardAuthAttempt('signUp');
    if (!passwordMeetsNewAccountRule(password)) {
        throw new Error('Use at least 8 characters, with a letter and a number.');
    }
    if (displayName?.trim()) {
        const check = refuseDisplayName(displayName);
        if (!check.ok) throw new Error(check.message);
    }
    const cred = await window.firebaseCreateUser(window.firebaseAuth, email.trim(), password);
    try {
        if (cred.user) await sendVerificationEmail(cred.user);
    } catch { /* non-fatal: they can send it again from Account */ }
    rememberSignInProvider('');
    if (displayName?.trim()) {
        const check = refuseDisplayName(displayName);
        if (!check.ok) throw new Error(check.message);
        try {
            await window.firebaseUpdateProfile(cred.user, { displayName: check.name });
        } catch (e) { /* non-fatal */ }
        await finishAccountSignIn(cred.user, { customDisplayName: check.name });
        return cred.user;
    }
    await finishAccountSignIn(cred.user);
    return cred.user;
}

const PASSWORD_RESET_CONTINUE_URL = 'https://nexttrain.co.za/auth-action.html';
const RESET_AGAIN_MS = 60000;
let resetSentAt = 0;

export function oobCodeFromResetLink(value) {
    const compact = String(value || '').replace(/\s+/g, '');
    const match = compact.match(/[?&]oobCode=([^&#]+)/i);
    if (!match) return '';
    try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

export async function sendAccountPasswordReset(email) {
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    if (!email || !String(email).trim()) throw new Error('Enter your email first.');
    if (typeof window.firebaseSendPasswordResetEmail !== 'function') {
        throw new Error('Password reset is unavailable.');
    }
    const address = String(email).trim();
    const settings = { url: PASSWORD_RESET_CONTINUE_URL, handleCodeInApp: false };
    try {
        await window.firebaseSendPasswordResetEmail(window.firebaseAuth, address, settings);
    } catch (e) {
        const code = e?.code || '';
        if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
            await window.firebaseSendPasswordResetEmail(window.firebaseAuth, address);
        } else {
            throw e;
        }
    }
    resetSentAt = Date.now();
}

export async function confirmAccountPasswordReset(link, password) {
    const ok = await waitForFirebase();
    if (!ok) throw new Error('Cloud sign-in unavailable offline.');
    const code = oobCodeFromResetLink(link);
    if (!code) throw new Error('Paste the full link from the newest email.');
    if (!passwordMeetsNewAccountRule(password)) {
        throw new Error('Use at least 8 characters, with a letter and a number.');
    }
    if (typeof window.firebaseVerifyPasswordResetCode !== 'function' || typeof window.firebaseConfirmPasswordReset !== 'function') {
        throw new Error('Password reset is unavailable.');
    }
    await window.firebaseVerifyPasswordResetCode(window.firebaseAuth, code);
    await window.firebaseConfirmPasswordReset(window.firebaseAuth, code, password);
}

export async function resendAccountVerification() {
    const ok = await waitForFirebase();
    if (!ok || !window.firebaseAuth?.currentUser) throw new Error('Sign in first.');
    const user = window.firebaseAuth.currentUser;
    if (user.emailVerified) return true;
    await sendVerificationEmail(user);
    return true;
}

export async function signOutAccount() {
    const ok = await waitForFirebase();
    if (!ok || !window.firebaseAuth) return;
    const user = window.firebaseAuth.currentUser;
    // Don't sign out anonymous if used mid-feedback — only passenger accounts
    if (user && !user.isAnonymous) {
        await window.firebaseSignOut(window.firebaseAuth);
    }
    publishUser(null);
    import('./rider-marks.js').then((m) => m.switchMarksAccount(null)).catch(() => {});
    import('./admin-chrome.js').then((m) => m.applyAdminAuthedChrome(false)).catch(() => {});
}

let accountAuthFlow = false;
let accountAuthFromHub = false;
let accountWasSigned = false;

function paintAccountHubChrome(state = $account.get()) {
    const signed = state?.status === 'signed-in';
    document.getElementById('account-edit-profile-pill')?.classList.toggle('hidden', !signed);
    document.getElementById('account-signin-pill')?.classList.toggle('hidden', signed);
    document.getElementById('account-guest-note')?.classList.toggle('hidden', signed);
    document.getElementById('account-signout-btn')?.classList.toggle('hidden', !signed);
    document.getElementById('account-modal-email')?.classList.toggle('hidden', !signed);
    const profileBtn = document.getElementById('account-profile-toggle');
    if (profileBtn) profileBtn.setAttribute('aria-label', signed ? 'Edit profile' : 'Sign in');
}

/** Settings hub for a guest or a signed-in rider. Local settings stay on this phone. */
export function showAccountHub() {
    if (typeof document === 'undefined') return;
    accountAuthFlow = false;
    accountAuthFromHub = false;
    document.getElementById('account-signed-in')?.classList.remove('hidden');
    document.getElementById('account-guest')?.classList.add('hidden');
    document.getElementById('account-settings-host')?.classList.remove('hidden');
    document.getElementById('account-legal-footer')?.classList.add('hidden');
    paintAccountPane('hub');
    paintAccountHubChrome();
}

export function showAccountGuestScreen(screen) {
    if (typeof document === 'undefined') return;
    const guest = document.getElementById('account-guest');
    if (!guest) return;
    accountAuthFlow = true;
    const name = screen === 'signin' || screen === 'reset' || screen === 'reset-sent' || screen === 'reset-choose' || screen === 'invalid'
        ? screen
        : 'create';
    guest.setAttribute('data-account-screen', name);
    guest.classList.remove('hidden');
    document.getElementById('account-signed-in')?.classList.add('hidden');
    guest.querySelectorAll('[data-account-only]').forEach((el) => {
        const list = (el.getAttribute('data-account-only') || '').split(/\s+/).filter(Boolean);
        el.classList.toggle('hidden', !list.includes(name));
    });
    const title = document.getElementById('account-screen-title');
    const signedOpen = document.getElementById('account-signed-in') && !document.getElementById('account-signed-in').classList.contains('hidden');
    // Hero copy already carries Welcome / Welcome back / Reset — keep the top bar empty.
    if (title && !signedOpen) title.textContent = '';
    document.getElementById('account-settings-host')?.classList.toggle('hidden', !signedOpen);
    document.getElementById('account-prefs-label')?.classList.add('hidden');
    const step = name === 'reset-choose' ? 3 : name === 'reset-sent' ? 2 : name === 'reset' ? 1 : 0;
    guest.querySelectorAll('[data-reset-bar]').forEach((bar) => {
        const on = Number(bar.getAttribute('data-reset-bar')) <= step;
        bar.classList.toggle('bg-[#4C8DFF]', on);
        bar.classList.toggle('bg-gray-200', !on);
        bar.classList.toggle('dark:bg-gray-700', !on);
    });
    const password = document.getElementById('account-password');
    if (password) password.setAttribute('autocomplete', name === 'create' ? 'new-password' : 'current-password');
    if (name === 'reset-sent') {
        const copy = document.getElementById('account-reset-sent-copy');
        const email = document.getElementById('account-email')?.value?.trim();
        if (copy) {
            copy.textContent = email
                ? `Open the newest message sent to ${email}. An older message will not work.`
                : 'Open the newest message. An older message will not work.';
        }
    }
    paintAccountGoogleButton();
}

function paintAccountGoogleButton() {
    if (typeof document === 'undefined') return;
    const host = document.getElementById('account-google-button-host');
    const custom = document.getElementById('account-google-btn');
    if (!host || !custom) return;
    const screen = document.getElementById('account-guest')?.getAttribute('data-account-screen');
    const want = (screen === 'signin' || screen === 'create') && canUseInAppGoogleChooser();
    const showCustom = () => {
        host.classList.add('hidden');
        host.replaceChildren();
        custom.classList.remove('hidden');
        custom.classList.add('flex');
    };
    if (!want) {
        showCustom();
        return;
    }
    const draw = () => {
        host.classList.remove('hidden');
        if (!renderAccountGoogleButton(host)) {
            showCustom();
            return;
        }
        custom.classList.add('hidden');
        custom.classList.remove('flex');
    };
    if (window.google?.accounts?.id) {
        draw();
        return;
    }
    preloadGoogleIdentity();
    const script = document.getElementById('nt-gsi-client');
    if (script && script.dataset.ntGooglePaint !== '1') {
        script.dataset.ntGooglePaint = '1';
        script.addEventListener('load', () => paintAccountGoogleButton(), { once: true });
    }
    showCustom();
}

/** Open sign-in when an action needs an account. Resolves false if they close it. */
export function requestAccountSignIn() {
    if ($account.get()?.status === 'signed-in') return Promise.resolve(true);
    openAccountModal();
    showAccountGuestScreen('signin');
    return waitForSignedIn(120000);
}

let accountGateWaiter = null;

function settleAccountGate(choice) {
    const finish = accountGateWaiter;
    accountGateWaiter = null;
    document.getElementById('nt-account-gate')?.classList.add('hidden');
    if (finish) finish(choice === 'create' || choice === 'signin' ? choice : 'later');
}

function bindAccountGate() {
    if (typeof document === 'undefined' || window.__ntAccountGateBound) return;
    const sheet = document.getElementById('nt-account-gate');
    if (!sheet) return;
    window.__ntAccountGateBound = true;
    sheet.addEventListener('click', (e) => {
        const button = e.target.closest?.('[data-account-gate]');
        if (button) {
            settleAccountGate(button.getAttribute('data-account-gate'));
            return;
        }
        if (e.target === sheet) settleAccountGate('later');
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !accountGateWaiter) return;
        if (document.getElementById('nt-account-gate')?.classList.contains('hidden')) return;
        settleAccountGate('later');
    });
}

/** Ask before opening an account screen. Resolves create, signin, or later. */
export function promptAccountGate({ title, body } = {}) {
    if (typeof document === 'undefined') return Promise.resolve('later');
    bindAccountGate();
    const sheet = document.getElementById('nt-account-gate');
    if (!sheet) return Promise.resolve('later');
    if (accountGateWaiter) settleAccountGate('later');
    const titleEl = document.getElementById('nt-account-gate-title');
    const bodyEl = document.getElementById('nt-account-gate-body');
    if (titleEl) titleEl.textContent = title || 'Only signed-in users can post';
    if (bodyEl) bodyEl.textContent = body || 'Would you like to quickly create a Next Train account so you can post and open more features?';
    sheet.classList.remove('hidden');
    return new Promise((resolve) => {
        accountGateWaiter = resolve;
    });
}

/**
 * Prompt, then open Welcome to Next Train or Welcome back.
 * wait false returns false so the caller does not send on their behalf.
 * wait true stays until they sign in, close the account screen, or time out.
 */
export async function offerNextTrainAccount({ title, body, wait = false } = {}) {
    if ($account.get()?.status === 'signed-in') return true;
    const choice = await promptAccountGate({ title, body });
    if (choice !== 'create' && choice !== 'signin') return false;
    openAccountModal();
    showAccountGuestScreen(choice === 'signin' ? 'signin' : 'create');
    if (!wait) return false;
    return waitForSignedIn(180000);
}

/** The hub is a fixed drawer. The account sheet sits in the page, so the drawer paints over it unless it is parked first. */
function parkHubForAccount() {
    if (typeof document === 'undefined') return;
    const sidenav = document.getElementById('sidenav');
    const overlay = document.getElementById('sidenav-overlay');
    const hubOpen = document.body.classList.contains('sidenav-open')
        || !!sidenav?.classList.contains('translate-x-0')
        || !!sidenav?.classList.contains('open');
    if (sidenav) {
        sidenav.style.transition = 'none';
        sidenav.classList.remove('translate-x-0', 'open', '-translate-x-full');
        sidenav.classList.add('translate-x-full');
    }
    if (overlay) {
        overlay.classList.add('hidden', 'opacity-0');
        overlay.classList.remove('open');
    }
    document.body.classList.remove('sidenav-open');
    if (sidenav) requestAnimationFrame(() => { sidenav.style.transition = ''; });
    if (hubOpen && typeof location !== 'undefined' && location.hash === '#sidenav') {
        try { history.replaceState({ view: 'home' }, '', '#home'); } catch { /* ignore */ }
    }
}

export function openAccountModal() {
    preloadGoogleIdentity();
    parkHubForAccount();
    const modal = typeof document !== 'undefined' ? document.getElementById('account-modal') : null;
    if (modal) {
        modal.style.removeProperty('top');
        modal.style.removeProperty('height');
        modal.style.removeProperty('max-height');
        modal.style.removeProperty('--nt-feedback-vv-top');
        modal.style.removeProperty('--nt-feedback-vv-height');
    }
    if (!accountAuthFlow) showAccountHub();
    if (typeof window.openSmoothModal === 'function') {
        window.openSmoothModal('account-modal');
    }
}

/** Wait until the commuter signs in, closes the account modal, or times out. */
export function waitForSignedIn(timeoutMs = 90000) {
    if ($account.get().status === 'signed-in') return Promise.resolve(true);
    return new Promise((resolve) => {
        let done = false;
        let obs = null;
        const finish = (ok) => {
            if (done) return;
            done = true;
            try { unsub(); } catch { /* ignore */ }
            try { obs?.disconnect(); } catch { /* ignore */ }
            clearTimeout(timer);
            resolve(ok);
        };
        const unsub = $account.subscribe((s) => {
            if (s.status === 'signed-in') finish(true);
        });
        const timer = setTimeout(() => finish($account.get().status === 'signed-in'), timeoutMs);
        const modal = typeof document !== 'undefined' ? document.getElementById('account-modal') : null;
        if (modal && typeof MutationObserver !== 'undefined') {
            setTimeout(() => {
                if (done) return;
                obs = new MutationObserver(() => {
                    if (modal.classList.contains('hidden') && $account.get().status !== 'signed-in') {
                        finish(false);
                    }
                });
                obs.observe(modal, { attributes: true, attributeFilter: ['class'] });
            }, 400);
        }
    });
}

/** Keep in sync with ui.js ACCOUNT_SHEET_HASHES. */
const ACCOUNT_SHEET_HASH = {
    'account-points-sheet': '#account-points',
    'account-name-sheet': '#account-name',
    'account-badge-how-sheet': '#account-badge',
    'account-contrib-sheet': '#account-contrib',
};
const ACCOUNT_SHEET_ORDER = ['account-contrib-sheet', 'account-badge-how-sheet', 'account-name-sheet', 'account-points-sheet'];
const accountSheetStack = [];

const ACCOUNT_PANE_HASH = {
    profile: '#account-profile',
    notifications: '#account-notifications',
    data: '#account-data',
    appearance: '#account-appearance',
};
const ACCOUNT_PANE_TITLE = {
    profile: 'Edit profile',
    notifications: 'Notifications',
    data: 'Data saving',
    appearance: 'Appearance',
};

function getAccountPane() {
    const pane = document.getElementById('account-signed-in')?.getAttribute('data-account-pane') || 'hub';
    return ACCOUNT_PANE_TITLE[pane] ? pane : 'hub';
}

function paintAccountPane(pane) {
    const root = document.getElementById('account-signed-in');
    if (!root) return;
    const next = ACCOUNT_PANE_TITLE[pane] ? pane : 'hub';
    root.setAttribute('data-account-pane', next);
    root.querySelectorAll('[data-account-view]').forEach((el) => {
        el.classList.toggle('hidden', el.getAttribute('data-account-view') !== next);
    });
    const signedOpen = !root.classList.contains('hidden');
    const title = document.getElementById('account-screen-title');
    if (title && signedOpen) title.textContent = ACCOUNT_PANE_TITLE[next] || '';
    document.getElementById('account-profile-toggle')?.setAttribute('aria-expanded', next === 'profile' ? 'true' : 'false');
    if (next === 'profile') {
        const input = document.getElementById('account-edit-display-name');
        if (input && document.activeElement !== input) {
            input.value = $account.get().displayName || '';
        }
    } else if (profilePictureDraft) {
        profilePictureDraft = null;
        paintAccountProfileHero();
    }
    if (next === 'data') paintDataSaverUi();
    const scroller = document.querySelector('[data-account-scroll]');
    if (scroller) scroller.scrollTop = 0;
}

function setAccountPane(pane, opts = {}) {
    const prev = getAccountPane();
    const next = ACCOUNT_PANE_TITLE[pane] ? pane : 'hub';
    paintAccountPane(next);
    if (opts.skipHistory || typeof location === 'undefined') return;
    const hash = ACCOUNT_PANE_HASH[next];
    if (hash && location.hash !== hash) {
        try { history.pushState({ accountPane: next }, '', hash); } catch { /* ignore */ }
    } else if (next === 'hub' && ACCOUNT_PANE_HASH[prev] && location.hash === ACCOUNT_PANE_HASH[prev]) {
        try { history.back(); } catch { /* ignore */ }
    }
}

function requestCloseAccountPane() {
    const pane = getAccountPane();
    const hash = ACCOUNT_PANE_HASH[pane];
    if (hash && typeof location !== 'undefined' && location.hash === hash) {
        try { history.back(); return; } catch { /* fall through */ }
    }
    setAccountPane('hub', { skipHistory: true });
}

function collapseAccountPaneHash() {
    const pane = getAccountPane();
    if (pane !== 'hub' && typeof location !== 'undefined' && location.hash === ACCOUNT_PANE_HASH[pane]) {
        try { history.replaceState({ modal: 'account-modal' }, '', '#account'); } catch { /* ignore */ }
    }
    paintAccountPane('hub');
}

function hideAccountSheetEl(id) {
    document.getElementById(id)?.classList.add('hidden');
    const at = accountSheetStack.lastIndexOf(id);
    if (at >= 0) accountSheetStack.splice(at, 1);
}

function topAccountSheetId() {
    const stacked = accountSheetStack[accountSheetStack.length - 1];
    if (stacked) {
        const el = document.getElementById(stacked);
        if (el && !el.classList.contains('hidden')) return stacked;
    }
    for (const id of ACCOUNT_SHEET_ORDER) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) return id;
    }
    return null;
}

function showAccountSheet(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    const at = accountSheetStack.indexOf(id);
    if (at >= 0) accountSheetStack.splice(at, 1);
    accountSheetStack.push(id);
    const hash = ACCOUNT_SHEET_HASH[id];
    if (hash && location.hash !== hash) {
        try { history.pushState({ accountSheet: id }, '', hash); } catch { /* ignore */ }
    }
}

function requestCloseAccountSheet(id) {
    const hash = ACCOUNT_SHEET_HASH[id];
    if (hash && location.hash === hash) {
        try { history.back(); return; } catch { /* hide below */ }
    }
    hideAccountSheetEl(id);
}

function accountSheetOnPop(hashNow) {
    const top = topAccountSheetId();
    if (top) {
        if (ACCOUNT_SHEET_HASH[top] === hashNow) return false;
        hideAccountSheetEl(top);
        return true;
    }
    const pane = getAccountPane();
    if (pane !== 'hub') {
        if (ACCOUNT_PANE_HASH[pane] === hashNow) return false;
        paintAccountPane('hub');
        return true;
    }
    return false;
}

function closeAccountSheets() {
    for (const id of Object.keys(ACCOUNT_SHEET_HASH)) hideAccountSheetEl(id);
    accountSheetStack.length = 0;
}

export function openAccountProfile() {
    setAccountProfileOpen(true);
}

let _lastTripsPush = '';

/** Merge this phone's recent trips with the account, then write the union back. */
export async function syncAccountRecentTrips(remote) {
    if (typeof window === 'undefined' || !window.firebaseDb || !window.firebaseAuth?.currentUser) return;
    const user = window.firebaseAuth.currentUser;
    if (!user || user.isAnonymous) return;
    try {
        const planner = await import('./planner-ui.js');
        const remoteList = Array.isArray(remote)
            ? remote
            : (remote && typeof remote === 'object' ? Object.values(remote) : []);
        if (remoteList.length) planner.mergeAccountPlannerHistory(remoteList);
        await pushAccountRecentTrips();
    } catch { /* planner still has this phone's list */ }
}

export async function pushAccountRecentTrips() {
    const user = window.firebaseAuth?.currentUser;
    if (!user || user.isAnonymous || !window.firebaseDb) return;
    try {
        const planner = await import('./planner-ui.js');
        const payload = planner.accountPlannerHistoryPayload();
        const key = JSON.stringify(payload);
        if (key === _lastTripsPush) return;
        await window.firebaseDbUpdate(
            window.firebaseDbRef(window.firebaseDb, `users/${user.uid}`),
            { recentTrips: payload, recentTripsAt: Date.now() },
        );
        _lastTripsPush = key;
    } catch {
        _lastTripsPush = '';
    }
}

function askForADisplayName() {
    if (typeof window.showToast === 'function') window.showToast(DISPLAY_NAME_MIN_MSG);
    const welcome = document.getElementById('welcome-modal');
    if (welcome && !welcome.classList.contains('hidden')) return;
    openAccountModal();
    setAccountProfileOpen(true);
}

function setAccountProfileOpen(open) {
    if (open) {
        profilePictureDraft = null;
        setAccountPane('profile');
    } else if (getAccountPane() === 'profile') {
        setAccountPane('hub', { skipHistory: true });
    }
    if (open) {
        const input = document.getElementById('account-edit-display-name');
        if (input && document.activeElement !== input) {
            input.value = $account.get().displayName || '';
        }
        paintAccountProfileHero();
    }
}

function savedAccountPicture(state = $account.get()) {
    const signed = state?.status === 'signed-in';
    const providerPic = signed ? providerAccountPicture(window.firebaseAuth?.currentUser) : { id: '', label: '', photo: '' };
    const pictureState = signed && providerPic.photo ? { ...state, photoURL: providerPic.photo } : state;
    return ownCommunityPicture(signed ? pictureState : null);
}

function previewAccountPicture(state = $account.get()) {
    const saved = savedAccountPicture(state);
    if (!profilePictureDraft || getAccountPane() !== 'profile') return saved;
    const providerPhoto = providerAccountPicture(window.firebaseAuth?.currentUser).photo || '';
    if (profilePictureDraft.mode === 'photo' && providerPhoto) {
        return { ...saved, mode: 'photo', photo: providerPhoto, emoji: '' };
    }
    if (profilePictureDraft.mode === 'emoji') {
        const emoji = profilePictureDraft.emoji || readAvatarEmoji() || PROFILE_EMOJI_CHOICES[0];
        return { ...saved, mode: 'emoji', photo: '', emoji };
    }
    return { ...saved, mode: 'letter', photo: '', emoji: '' };
}

/** Password accounts stay out of messages until the inbox proves the address. */
export function accountNeedsEmailVerify(state = $account.get()) {
    return state?.status === 'signed-in'
        && state.authProvider === 'password'
        && !!state.email
        && !state.emailVerified;
}

function verificationContinueUrl() {
    const fallback = 'https://nexttrain.co.za/?verified=1';
    if (typeof location === 'undefined') return fallback;
    const host = String(location.hostname || '').toLowerCase();
    const allowed = host === 'nexttrain.co.za'
        || host === 'www.nexttrain.co.za'
        || host === 'lab.nexttrain.co.za'
        || host === 'localhost'
        || host === '127.0.0.1'
        || host.endsWith('.next-train-lab.pages.dev')
        || host.endsWith('.github.io');
    if (!allowed) return fallback;
    const path = location.pathname && location.pathname !== '/' ? location.pathname : '/';
    return `${location.origin}${path}?verified=1`;
}

async function sendVerificationEmail(user) {
    if (!user || typeof window.firebaseSendEmailVerification !== 'function') {
        throw new Error('Verification email is unavailable.');
    }
    const settings = { url: verificationContinueUrl(), handleCodeInApp: false };
    try {
        await window.firebaseSendEmailVerification(user, settings);
    } catch (e) {
        const code = e?.code || '';
        if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
            await window.firebaseSendEmailVerification(user);
            return;
        }
        throw e;
    }
}

async function refreshVerifiedSession() {
    if (emailVerifyRefreshInFlight) return emailVerifyRefreshInFlight;
    const run = (async () => {
        const user = window.firebaseAuth?.currentUser;
        if (!user || user.isAnonymous || typeof user.reload !== 'function') return false;
        await user.reload();
        const current = window.firebaseAuth.currentUser;
        if (current) publishUser(current);
        return !!current?.emailVerified;
    })();
    emailVerifyRefreshInFlight = run;
    try {
        return await run;
    } finally {
        if (emailVerifyRefreshInFlight === run) emailVerifyRefreshInFlight = null;
    }
}

export function closeAccountModal() {
    if (accountSheetStack.length || topAccountSheetId()) {
        const top = topAccountSheetId();
        if (top) requestCloseAccountSheet(top);
        return;
    }
    collapseAccountPaneHash();
    if (typeof window.closeSmoothModal === 'function') {
        window.closeSmoothModal('account-modal');
    }
}

/** Sync Settings → Account row from $account */
const PROFILE_EMOJI_CHOICES = ['😀', '😁', '😊', '🙂', '😉', '😎', '🤓', '😺', '🚆', '⭐', '🌟', '💙', '💚', '🙌', '👍', '🙏', '🔥', '✨'];

function accountFullName(state) {
    const user = typeof window !== 'undefined' ? window.firebaseAuth?.currentUser : null;
    const legal = providerLegalName(user);
    if (legal) return { name: legal, locked: true };
    const stored = accountSourceName;
    if (stored) return { name: stored, locked: false };
    return { name: String(state?.displayName || '').trim(), locked: false };
}

function routeTitle(routeId) {
    const raw = String(ROUTES[routeId]?.name || '');
    return raw.replace(/\s*<->\s*/g, ' <-> ').replace(/\s*↔\s*/g, ' <-> ').trim();
}

function accountJoinedLabel() {
    const raw = window.firebaseAuth?.currentUser?.metadata?.creationTime || '';
    const ms = raw ? Date.parse(raw) : 0;
    if (!Number.isFinite(ms) || ms <= 0) return '';
    try {
        const label = new Intl.DateTimeFormat('en-ZA', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Africa/Johannesburg',
        }).format(new Date(ms));
        return label ? `Joined ${label}` : '';
    } catch {
        return '';
    }
}

function paintAccountJoined(signed) {
    const label = signed ? accountJoinedLabel() : '';
    const hub = document.getElementById('account-modal-joined');
    if (hub) {
        hub.textContent = label;
        hub.classList.toggle('hidden', !label);
    }
    const edit = document.getElementById('account-profile-joined');
    if (edit) edit.textContent = label;
}

function paintIdentityDisc(img, letterEl, choice) {
    if (!img || !letterEl) return;
    const failed = img.dataset.ntPhotoFailed || '';
    const photoOk = !!(choice.photo && failed !== choice.photo);
    letterEl.textContent = choice.mode === 'emoji' ? choice.emoji : choice.letter;
    letterEl.classList.toggle('font-normal', choice.mode === 'emoji');
    if (photoOk) {
        img.referrerPolicy = 'no-referrer';
        if (img.getAttribute('src') !== choice.photo) img.src = choice.photo;
        img.classList.remove('hidden');
        letterEl.classList.add('hidden');
        return;
    }
    img.classList.add('hidden');
    if (!choice.photo) img.removeAttribute('src');
    letterEl.classList.remove('hidden');
}

function paintAccountRoute(state = $account.get()) {
    const el = document.getElementById('account-modal-route');
    const signed = state?.status === 'signed-in';
    paintAccountJoined(signed);
    if (!el) return;
    const sessionId = String($currentRouteId.get() || '').trim();
    const id = sessionId || accountCloudRouteId;
    const title = signed ? routeTitle(id) : '';
    el.textContent = title;
    el.classList.toggle('hidden', !title);
    if (signed && !sessionId && !accountCloudRouteId && state.uid && accountRouteFetchedFor !== state.uid) {
        accountRouteFetchedFor = state.uid;
        const uid = state.uid;
        (async () => {
            try {
                if (!window.firebaseDb) await bootFirebase();
                if (!window.firebaseDb || $currentRouteId.get() || $account.get()?.uid !== uid) return;
                const snap = await window.firebaseDbGet(window.firebaseDbRef(window.firebaseDb, `users/${uid}/lastRouteId`));
                if ($currentRouteId.get() || $account.get()?.uid !== uid) return;
                rememberCloudRoute(snap?.exists?.() ? snap.val() : '');
                paintAccountRoute();
            } catch {
                if (accountRouteFetchedFor === uid) accountRouteFetchedFor = '';
            }
        })();
    }
}

function paintAccountProfileHero() {
    const host = document.getElementById('account-profile-avatar');
    const picker = document.getElementById('account-emoji-picker');
    const state = $account.get();
    const signed = state?.status === 'signed-in';
    const providerPic = signed ? providerAccountPicture(window.firebaseAuth?.currentUser) : { id: '', label: '', photo: '' };
    const saved = savedAccountPicture(state);
    const choice = previewAccountPicture(state);
    const storedEmoji = choice.mode === 'emoji' ? choice.emoji : (profilePictureDraft ? '' : readAvatarEmoji());
    if (host) {
        host.replaceChildren();
        host.className = 'flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#e8eefc] text-[28px] font-bold text-[#4C8DFF] shadow-[0_10px_28px_rgba(76,141,255,0.22)] ring-4 ring-[#4C8DFF]/20';
        if (choice.mode === 'photo') {
            const img = document.createElement('img');
            img.src = choice.photo;
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            img.className = 'h-full w-full object-cover';
            img.addEventListener('error', () => {
                host.replaceChildren(document.createTextNode(choice.letter));
            });
            host.appendChild(img);
        } else if (choice.mode === 'emoji') {
            host.textContent = choice.emoji;
            host.classList.add('text-4xl', 'font-normal');
        } else {
            host.textContent = choice.letter;
        }
    }
    const full = accountFullName(state);
    const legal = document.getElementById('account-profile-legal');
    const legalInput = document.getElementById('account-profile-legal-input');
    if (legal) {
        legal.textContent = full.locked ? full.name : '';
        legal.classList.toggle('hidden', !full.locked || !full.name);
    }
    if (legalInput) {
        legalInput.classList.toggle('hidden', full.locked);
        if (!full.locked && document.activeElement !== legalInput) legalInput.value = full.name;
    }
    paintAccountJoined(signed);
    const photoBtn = document.getElementById('account-picture-photo');
    const photoLabel = document.getElementById('account-picture-photo-label');
    const photoImg = document.getElementById('account-picture-photo-img');
    const providerPhoto = providerPic.photo || '';
    if (photoBtn) photoBtn.classList.toggle('hidden', !providerPhoto);
    const modes = document.getElementById('account-picture-modes');
    if (modes) {
        modes.classList.toggle('grid-cols-3', !!providerPhoto);
        modes.classList.toggle('grid-cols-2', !providerPhoto);
    }
    if (photoLabel) photoLabel.textContent = providerPic.label || '';
    if (photoImg && providerPhoto) {
        photoImg.referrerPolicy = 'no-referrer';
        if (photoImg.getAttribute('src') !== providerPhoto) photoImg.src = providerPhoto;
        photoImg.classList.remove('hidden');
    }
    const letterFace = document.getElementById('account-picture-letter-face');
    if (letterFace) letterFace.textContent = choice.letter;
    const hidden = document.getElementById('account-emoji-value');
    if (hidden && document.activeElement?.closest?.('#account-emoji-picker') == null) {
        hidden.value = storedEmoji;
    }
    if (picker && picker.childElementCount === 0) {
        PROFILE_EMOJI_CHOICES.forEach((face) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-account-emoji', face);
            btn.className = 'h-10 w-10 rounded-full bg-white text-xl dark:bg-[#2c2c2e]';
            btn.textContent = face;
            btn.setAttribute('aria-label', face);
            picker.appendChild(btn);
        });
    }
    picker?.classList.toggle('hidden', choice.mode !== 'emoji');
    picker?.querySelectorAll('[data-account-emoji]').forEach((btn) => {
        const on = choice.mode === 'emoji' && (btn.getAttribute('data-account-emoji') || '') === storedEmoji;
        btn.classList.toggle('ring-2', on);
        btn.classList.toggle('ring-[#4C8DFF]', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-account-picture]').forEach((btn) => {
        const on = btn.getAttribute('data-account-picture') === choice.mode;
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const disc = signed ? saved : { mode: 'letter', photo: '', emoji: '', letter: '?' };
    paintIdentityDisc(document.getElementById('account-modal-avatar-img'), document.getElementById('account-modal-avatar-letter'), disc);
    paintIdentityDisc(document.getElementById('settings-account-avatar-img'), document.getElementById('settings-account-avatar-ph'), disc);
}

export function syncAccountSettingsUi(state = $account.get()) {
    if (typeof document === 'undefined') return;
    const nameEl = document.getElementById('settings-account-name');
    const subEl = document.getElementById('settings-account-sub');
    const avatarEl = document.getElementById('settings-account-avatar');
    const avatarImg = document.getElementById('settings-account-avatar-img');
    const avatarPh = document.getElementById('settings-account-avatar-ph');
    const signedBlock = document.getElementById('account-signed-in');
    const guestBlock = document.getElementById('account-guest');
    const modalName = document.getElementById('account-modal-display-name');
    const modalEmail = document.getElementById('account-modal-email');

    const signed = state.status === 'signed-in';
    const showHub = signed || !accountAuthFlow;
    if (nameEl) nameEl.textContent = signed ? (state.displayName || 'Passenger') : 'Account';
    if (subEl) {
        subEl.textContent = state.status === 'loading'
            ? 'Checking…'
            : signed
                ? (state.email || 'Signed in')
                : 'Guest · Sign in optional';
    }
    if (avatarImg && avatarPh) {
        paintIdentityDisc(
            avatarImg,
            avatarPh,
            signed ? ownCommunityPicture(state) : { mode: 'letter', photo: '', emoji: '', letter: '?' },
        );
    }
    if (avatarEl) avatarEl.setAttribute('data-signed-in', signed ? 'true' : 'false');
    if (signedBlock) signedBlock.classList.toggle('hidden', !showHub);
    if (guestBlock) guestBlock.classList.toggle('hidden', showHub || state.status === 'loading');
    const screenTitle = document.getElementById('account-screen-title');
    // Guest heroes already show Welcome / Welcome back / Reset; do not repeat in the top bar.
    if (screenTitle) screenTitle.textContent = signed ? (ACCOUNT_PANE_TITLE[getAccountPane()] || '') : '';
    document.getElementById('account-prefs-label')?.classList.add('hidden');
    document.getElementById('account-settings-host')?.classList.toggle('hidden', !showHub);
    document.getElementById('account-legal-footer')?.classList.toggle('hidden', showHub);
    if (!signed && showHub && accountWasSigned) paintAccountPane('hub');
    accountWasSigned = signed;
    const deleteWrap = document.getElementById('account-delete-wrap');
    const isOperator = signed && isAdminEmail(state.email);
    if (deleteWrap) {
        deleteWrap.classList.toggle('hidden', !signed || isOperator);
    }
    if (!signed) {
        document.getElementById('account-delete-confirm')?.classList.add('hidden');
        const typeInput = document.getElementById('account-delete-type');
        if (typeInput) typeInput.value = '';
        const confirmBtn = document.getElementById('account-delete-confirm-btn');
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.classList.add('opacity-40');
        }
        closeAccountSheets();
        setAccountProfileOpen(false);
        const marksBox = document.getElementById('account-marks-community');
        if (marksBox) delete marksBox.dataset.dirty;
        if (modalName) modalName.textContent = showHub ? 'Guest' : 'Passenger';
        if (modalEmail) modalEmail.textContent = '';
    } else {
        if (modalName) modalName.textContent = state.displayName || 'Passenger';
        if (modalEmail) modalEmail.textContent = state.email || '';
        syncEmailVerifyCard(state);
        const nameInput = document.getElementById('account-edit-display-name');
        if (nameInput && document.activeElement !== nameInput) {
            nameInput.value = state.displayName || '';
        }
    }
    const contribWrap = document.getElementById('account-contrib-wrap');
    if (contribWrap) contribWrap.classList.toggle('hidden', !signed);
    document.getElementById('account-guest-points-wrap')?.classList.add('hidden');
    const sidenavPoints = document.getElementById('settings-account-points');
    if (sidenavPoints) sidenavPoints.classList.toggle('hidden', !signed);
    paintIdentityDisc(
        document.getElementById('account-modal-avatar-img'),
        document.getElementById('account-modal-avatar-letter'),
        signed ? ownCommunityPicture(state) : { mode: 'letter', photo: '', emoji: '', letter: '?' },
    );
    paintAccountRoute(state);
    const marksToggle = document.getElementById('account-marks-community');
    if (marksToggle && marksToggle.dataset.dirty !== '1') {
        import('./rider-marks.js').then((m) => {
            marksToggle.checked = !!m.showMarksInCommunity();
        }).catch(() => {});
    }
    import('./rider-marks.js').then((m) => m.syncRiderMarksUi()).catch(() => {});
    paintAccountProfileHero();
    const paxLabel = $userProfile.get() || document.getElementById('settings-profile-display')?.textContent || 'Adult';
    const accountPax = document.getElementById('account-passenger-type-display');
    if (accountPax) accountPax.textContent = paxLabel;
    if (typeof window.placeAccountSettings === 'function') {
        const accountOn = document.documentElement.getAttribute('data-account-settings') === '1'
            || !document.getElementById('settings-account-btn')?.classList.contains('hidden');
        window.placeAccountSettings(accountOn);
    }
    const cluster = document.getElementById('settings-profile-cluster');
    const hosted = !!cluster?.closest('#account-settings-host');
    if (cluster) cluster.classList.toggle('hidden', signed && hosted);
    if (showHub) paintAccountHubChrome(state);
}

export function syncAuthProviderUi(providers = getAuthProviders(), busy = _accountUiBusy) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-account-provider]').forEach((button) => {
        const provider = button.getAttribute('data-account-provider');
        const unavailable = isAuthProviderActionDisabled(provider, providers, false);
        if (provider === 'apple' || provider === 'facebook') {
            button.classList.toggle('hidden', unavailable);
            button.classList.toggle('flex', !unavailable);
        }
        button.disabled = isAuthProviderActionDisabled(provider, providers, busy);
        button.setAttribute('aria-disabled', button.disabled ? 'true' : 'false');
        button.classList.toggle('nt-account-provider-disabled', unavailable);
        button.querySelector('[data-provider-unavailable]')?.classList.toggle('hidden', !unavailable);
    });
}

function escapeAccountHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
}

function badgeGlyph(kind, filled) {
    const stroke = filled ? '#d97706' : '#9ca3af';
    const fill = filled ? '#fef3c7' : '#f3f4f6';
    const icons = {
        community: `<path d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4-.8L3 20l.8-3.2A7.5 7.5 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>`,
        map: `<path d="M12 21s7-4.5 7-11a7 7 0 10-14 0c0 6.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.2"/>`,
        delay: `<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>`,
        validate: `<path d="M20 6L9 17l-5-5"/>`,
        streak3: `<path d="M12 3l2.1 6.3H21l-5.4 3.9 2.1 6.3L12 15.6 6.3 19.5l2.1-6.3L3 9.3h6.9z"/>`,
        streak5: `<path d="M12 2l3 6 7 .9-5 4.9 1.2 7L12 17.8 5.8 20.8 7 13.8 2 8.9 9 8z"/>`,
    };
    const d = icons[kind] || icons.community;
    return `<svg class="w-7 h-7" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

function badgeSvg(kind, ratio) {
    const pct = Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 100)));
    const top = 100 - pct;
    return `<span class="relative inline-block w-7 h-7 mx-auto">
        <span class="block opacity-40">${badgeGlyph(kind, false)}</span>
        <span class="absolute inset-0 overflow-hidden" style="clip-path: inset(${top}% 0 0 0)">${badgeGlyph(kind, true)}</span>
    </span>`;
}

function closeBadgeHowSheet() {
    requestCloseAccountSheet('account-badge-how-sheet');
}

function closeContributionSheet() {
    requestCloseAccountSheet('account-contrib-sheet');
}

function contributionSheetLines(item, marks) {
    const lines = typeof marks.contributionDetailLines === 'function'
        ? marks.contributionDetailLines(item)
        : [];
    if (item?.action === 'first_share_day') {
        if (!lines.length) lines.push('Trip details were not saved for this share.');
        return lines;
    }
    if (!lines.length && item?.how) lines.push(item.how);
    return lines;
}

function shareTripBlocks(state, marks) {
    const days = typeof marks.listContributionDays === 'function'
        ? marks.listContributionDays(state, { limit: 30 })
        : [];
    const trips = [];
    for (const day of days) {
        for (const item of day.items || []) {
            if (item.action !== 'first_share_day') continue;
            const when = day.day && typeof marks.formatContributionDate === 'function'
                ? marks.formatContributionDate(day.day)
                : '';
            const lines = contributionSheetLines(item, marks);
            trips.push({ when, lines });
        }
    }
    return trips;
}

function openContributionSheet(item, marks) {
    const sheet = document.getElementById('account-contrib-sheet');
    if (!sheet || !item) return;
    const title = document.getElementById('account-contrib-title');
    const points = document.getElementById('account-contrib-points');
    const body = document.getElementById('account-contrib-body');
    if (title) title.textContent = item.title || 'Contribution';
    if (points) {
        const n = Number(item.points) || 0;
        points.textContent = `+${n} ${marks.pointsWord(n)}`;
    }
    if (body) {
        const lines = contributionSheetLines(item, marks);
        body.innerHTML = (lines.length ? lines : ['Points from this action.']).map((line) => (
            `<p>${escapeAccountHtml(line)}</p>`
        )).join('');
    }
    showAccountSheet('account-contrib-sheet');
}

function openBadgeHowSheet(badgeId, state, marks) {
    const sheet = document.getElementById('account-badge-how-sheet');
    const cat = marks.MARK_CATALOG.find((c) => c.id === badgeId);
    if (!sheet || !cat) return;
    const on = marks.badgeUnlocked(badgeId, state);
    const progress = typeof marks.badgeProgress === 'function' ? marks.badgeProgress(badgeId, state) : { current: on ? 1 : 0, total: 1, unlocked: on };
    const title = document.getElementById('account-badge-how-title');
    const status = document.getElementById('account-badge-how-status');
    const body = document.getElementById('account-badge-how-body');
    const how = document.getElementById('account-badge-how-how');
    const bar = document.getElementById('account-badge-how-bar');
    const meter = document.getElementById('account-badge-how-meter');
    const meterLabel = document.getElementById('account-badge-how-meter-label');
    const prereq = document.getElementById('account-badge-how-prereq');
    if (title) title.textContent = cat.title;
    if (status) {
        if (on) status.textContent = 'Unlocked';
        else if (progress.total > 1 && progress.current > 0) status.textContent = `${progress.current} of ${progress.total} service days`;
        else status.textContent = 'Not unlocked yet';
    }
    const ratio = Math.max(0, Math.min(1, Number(progress.ratio) || 0));
    const pct = Math.round(ratio * 100);
    if (bar) bar.style.width = `${pct}%`;
    if (meter) {
        meter.setAttribute('aria-valuenow', String(pct));
        meter.setAttribute('aria-valuemax', '100');
    }
    if (meterLabel) {
        const current = Math.max(0, Number(progress.current) || 0);
        const total = Math.max(1, Number(progress.total) || 1);
        meterLabel.textContent = `${current} of ${total}`;
    }
    if (how) how.textContent = `${cat.how} ${cat.points} ${marks.pointsWord(cat.points)}.`;
    if (body) {
        if (badgeId === 'first_share_day') {
            const trips = shareTripBlocks(state, marks);
            if (trips.length) {
                body.innerHTML = trips.map((trip) => {
                    const head = trip.when
                        ? `<p class="font-semibold text-gray-800 dark:text-gray-100">${escapeAccountHtml(trip.when)}</p>`
                        : '';
                    const rest = trip.lines.map((line) => `<p>${escapeAccountHtml(line)}</p>`).join('');
                    return `<div class="space-y-1">${head}${rest}</div>`;
                }).join('');
            } else if (on) {
                body.textContent = 'Trip details were not saved for this share.';
            } else {
                body.textContent = '';
            }
        } else {
            body.textContent = '';
        }
    }
    const needs = Array.isArray(cat.requires) ? cat.requires : [];
    const missing = needs.filter((id) => !marks.badgeUnlocked(id, state)).map((id) => {
        const row = marks.MARK_CATALOG.find((c) => c.id === id);
        return row?.title || id;
    });
    if (prereq) {
        if (missing.length) {
            prereq.textContent = `Need first: ${missing.join(', ')}.`;
            prereq.classList.remove('hidden');
        } else {
            prereq.textContent = '';
            prereq.classList.add('hidden');
        }
    }
    showAccountSheet('account-badge-how-sheet');
}

function visitorRouteIds() {
    const ids = new Set();
    const current = String($currentRouteId.get() || '');
    if (current) ids.add(current);
    for (const code of ['GP', 'WC', 'KZN', 'EC']) {
        const pinned = safeStorage.getItem(`defaultRoute_${code}`);
        if (pinned) ids.add(String(pinned));
    }
    return [...ids];
}

function pointsFeatureOn(features, key) {
    if (features.isFeatureGranted(key)) return true;
    const region = String($userRegion.get() || '').toUpperCase();
    if (region && features.isFeatureEnabled(key, '', region)) return true;
    return visitorRouteIds().some((id) => features.isFeatureEnabled(key, id));
}

function liveShareOn(features) {
    if (features.isFeatureGranted(features.FEATURE_KEYS.RIDE_CHECKIN)) return true;
    return visitorRouteIds().some((id) => features.isRideCheckInPinned(id));
}

export function visiblePointAction(id, features, chrome) {
    const community = chrome?.canAccessPilotSurface?.('community') === true;
    const share = liveShareOn(features);
    const delay = pointsFeatureOn(features, features.FEATURE_KEYS.DELAY_REPORTS_UI);
    if (id === 'first_community_post' || id === 'community_message') return community;
    if (id === 'first_share_day' || id === 'join_confirm') return share;
    if (id === 'delay_report' || id === 'delay_confirm') return delay;
    if (id === 'streak_3day' || id === 'streak_5day') return community || share || delay;
    return false;
}

export function paintAccountPoints(state) {
    if (typeof document === 'undefined') return;
    Promise.all([
        import('./rider-marks.js'),
        import('./features.js'),
        import('./admin-chrome.js'),
    ]).then(([m, features, chrome]) => {
        const actionOn = (id) => visiblePointAction(id, features, chrome);
        const marksCard = document.getElementById('account-marks-toggle')?.closest('div.rounded-\\[12px\\]');
        if (marksCard) marksCard.classList.toggle('hidden', !actionOn('community_message'));
        const st = state || m.readMarks();
        const tier = m.tierForPoints(st.points);
        const next = m.nextTierForPoints(st.points);
        const progressEl = document.getElementById('account-points-progress');
        const bar = document.getElementById('account-points-bar');
        if (progressEl) {
            if (next) {
                const need = next.min - st.points;
                progressEl.textContent = `${tier.label} · ${st.points} ${m.pointsWord(st.points)}. ${need} more to ${next.label} (${next.min}).`;
            } else {
                progressEl.textContent = `${tier.label} · ${st.points} ${m.pointsWord(st.points)}. Highest level.`;
            }
        }
        if (bar) {
            if (!next) bar.style.width = '100%';
            else {
                const prevMin = tier.min;
                const span = Math.max(1, next.min - prevMin);
                bar.style.width = `${Math.max(6, Math.min(100, ((st.points - prevMin) / span) * 100))}%`;
            }
        }
        const tiers = document.getElementById('account-tier-list');
        if (tiers) {
            tiers.innerHTML = m.MARK_TIERS.map((t) => {
                const here = t.id === tier.id;
                return `<li class="flex justify-between gap-2 ${here ? 'font-bold text-amber-800 dark:text-amber-200' : ''}"><span>${escapeAccountHtml(t.label)}</span><span>${t.min}+ points</span></li>`;
            }).join('');
        }
        const earn = document.getElementById('account-earn-list');
        if (earn) {
            const rows = m.MARK_CATALOG.filter((c) => actionOn(c.id));
            earn.innerHTML = rows.map((c) => (
                `<li><span class="font-semibold text-gray-800 dark:text-gray-200">${escapeAccountHtml(c.title)}</span> · ${c.points} ${m.pointsWord(c.points)}. ${escapeAccountHtml(c.how)}</li>`
            )).join('');
            const earnCard = earn.closest('div.rounded-\\[12px\\]');
            if (earnCard) earnCard.classList.toggle('hidden', !rows.length);
        }
        const contrib = document.getElementById('account-contrib-list');
        if (contrib) {
            const days = typeof m.listContributionDays === 'function'
                ? m.listContributionDays(st)
                : [];
            const painted = new Map();
            const visibleDays = days.map((day) => ({
                ...day,
                items: (day.items || []).filter((item) => actionOn(item.action)),
            })).filter((day) => day.items.length).map((day) => ({
                ...day,
                total: day.items.reduce((sum, item) => sum + (Number(item.points) || 0), 0),
            }));
            contrib.innerHTML = visibleDays.length
                ? visibleDays.map((day) => {
                    const when = day.day && typeof m.formatContributionDate === 'function'
                        ? m.formatContributionDate(day.day)
                        : (day.day ? day.day : 'Earlier');
                    const items = (day.items || []).map((item, index) => {
                        const id = `${day.day || 'earlier'}:${index}`;
                        painted.set(id, item);
                        const label = `${item.title} (+${item.points})`;
                        return `<button type="button" data-contrib-id="${escapeAccountHtml(id)}" class="account-contrib-event w-full text-left rounded-lg px-2.5 py-2 text-[13px] font-semibold text-gray-800 dark:text-gray-100 bg-[#f2f2f7] dark:bg-[#2c2c2e] border border-black/10 dark:border-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">${escapeAccountHtml(label)}</button>`;
                    }).join('');
                    return `<li class="space-y-1.5">
                        <div class="flex justify-between gap-3 px-0.5">
                            <span>${escapeAccountHtml(when)}</span>
                            <span class="shrink-0 font-semibold">+${day.total}</span>
                        </div>
                        <div class="flex flex-col gap-1.5">${items}</div>
                    </li>`;
                }).join('')
                : '<li>No contributions yet. Earn points from the actions above.</li>';
            contrib.onclick = (ev) => {
                const btn = ev.target?.closest?.('[data-contrib-id]');
                if (!btn) return;
                const item = painted.get(btn.getAttribute('data-contrib-id'));
                if (item) openContributionSheet(item, m);
            };
        }
        const grid = document.getElementById('account-badge-grid');
        if (grid) {
            const badges = [
                { id: 'first_community_post', kind: 'community', title: 'First post' },
                { id: 'first_share_day', kind: 'map', title: 'Trip share' },
                { id: 'delay_report', kind: 'delay', title: 'Delay report' },
                { id: 'delay_confirm', kind: 'validate', title: 'Validation' },
                { id: 'streak_3day', kind: 'streak3', title: '3-day streak' },
                { id: 'streak_5day', kind: 'streak5', title: '5-day streak' },
            ].filter((b) => actionOn(b.id));
            grid.innerHTML = badges.map((b) => {
                const progress = m.badgeProgress(b.id, st);
                const on = progress.unlocked;
                const warm = progress.ratio > 0;
                return `<button type="button" data-badge-id="${escapeAccountHtml(b.id)}" class="rounded-xl border px-1.5 py-2 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${warm ? 'border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/20' : 'border-gray-100 dark:border-gray-800 opacity-55'}">${badgeSvg(b.kind, progress.ratio)}<p class="mt-1 text-[9px] font-bold leading-tight ${on ? 'text-amber-800 dark:text-amber-200' : 'text-gray-400'}">${escapeAccountHtml(b.title)}</p></button>`;
            }).join('');
            grid.onclick = (ev) => {
                const btn = ev.target?.closest?.('[data-badge-id]');
                if (!btn) return;
                openBadgeHowSheet(btn.getAttribute('data-badge-id'), st, m);
            };
            const badgeCard = grid.closest('div.rounded-\\[12px\\]');
            if (badgeCard) badgeCard.classList.toggle('hidden', !badges.length);
        }
    }).catch(() => {});
}

export function bindAccountUi() {
    if (typeof document === 'undefined') return;
    if (window.__ntAccountUiBound) return;
    window.__ntAccountUiBound = true;

    const watchPhoto = (imgId, letterId) => {
        const img = document.getElementById(imgId);
        if (!img || img.dataset.ntPhotoWatch === '1') return;
        img.dataset.ntPhotoWatch = '1';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => {
            const failed = img.currentSrc || img.src || '';
            if (failed) img.dataset.ntPhotoFailed = failed;
            img.classList.add('hidden');
            document.getElementById(letterId)?.classList.remove('hidden');
        });
    };
    watchPhoto('account-modal-avatar-img', 'account-modal-avatar-letter');
    watchPhoto('settings-account-avatar-img', 'settings-account-avatar-ph');

    $account.subscribe(syncAccountSettingsUi);
    syncAccountSettingsUi();
    syncAuthProviderUi();
    loadAuthProviders().then((providers) => syncAuthProviderUi(providers)).catch(() => {});
    import('./rider-marks.js').then((m) => m.hydrateRemoteMarks()).catch(() => {});

    const open = () => {
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic();
        openAccountModal();
    };
    document.getElementById('settings-account-btn')?.addEventListener('click', open);

    document.getElementById('account-modal-close')?.addEventListener('click', () => {
        const guest = document.getElementById('account-guest');
        const screen = guest?.getAttribute('data-account-screen') || 'create';
        const guestOpen = guest && !guest.classList.contains('hidden');
        if (guestOpen && screen === 'reset-choose') {
            showAccountGuestScreen('reset-sent');
            return;
        }
        if (guestOpen && accountAuthFromHub) {
            showAccountHub();
            return;
        }
        if (guestOpen && (screen === 'reset' || screen === 'reset-sent')) {
            showAccountGuestScreen('signin');
            return;
        }
        if (guestOpen && screen !== 'create') {
            showAccountGuestScreen('create');
            return;
        }
        if (topAccountSheetId()) {
            closeAccountModal();
            return;
        }
        const signedOpen = document.getElementById('account-signed-in') && !document.getElementById('account-signed-in').classList.contains('hidden');
        if (signedOpen && getAccountPane() !== 'hub') {
            requestCloseAccountPane();
            return;
        }
        closeAccountModal();
    });

    const bindAccountScrollFade = () => {
        const scroller = document.querySelector('[data-account-scroll]');
        const fade = document.getElementById('account-scroll-fade');
        if (!scroller || !fade || scroller.dataset.fadeBound === '1') return;
        scroller.dataset.fadeBound = '1';
        const sync = () => {
            const more = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 8;
            fade.classList.toggle('opacity-0', !more);
            fade.classList.toggle('opacity-100', more);
        };
        scroller.addEventListener('scroll', sync, { passive: true });
        window.addEventListener('resize', sync, { passive: true });
        sync();
        try {
            new ResizeObserver(sync).observe(scroller);
        } catch { /* ignore */ }
    };
    bindAccountScrollFade();

    const setBusy = (busy) => {
        _accountUiBusy = !!busy;
        document.querySelectorAll('[data-account-action]').forEach((el) => {
            if (!el.hasAttribute('data-account-provider')) el.disabled = _accountUiBusy;
            el.classList.toggle('opacity-60', !!busy);
        });
        syncAuthProviderUi(getAuthProviders(), _accountUiBusy);
        if (busy) {
            const wrap = document.getElementById('account-error');
            const text = document.getElementById('account-error-text');
            if (text) text.textContent = '';
            wrap?.classList.add('hidden');
        }
    };
    const clearErr = () => {
        const wrap = document.getElementById('account-error');
        const text = document.getElementById('account-error-text');
        if (text) text.textContent = '';
        wrap?.classList.add('hidden');
    };
    const showErr = (msg) => {
        const wrap = document.getElementById('account-error');
        const text = document.getElementById('account-error-text');
        if (text) text.textContent = msg || 'Something went wrong.';
        wrap?.classList.remove('hidden');
        try { wrap?.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
    };
    const afterSignedIn = (user) => {
        clearErr();
        toastWelcomeBack(user || window.firebaseAuth?.currentUser);
        paintAccountPoints();
    };
    const runEmailSignIn = async () => {
        const email = document.getElementById('account-email')?.value;
        const password = document.getElementById('account-password')?.value;
        if (!email || !password) {
            showErr('Enter email and password.');
            return;
        }
        setBusy(true);
        try {
            const user = await signInWithEmail(email, password);
            afterSignedIn(user);
        } catch (e) {
            const code = e?.code || '';
            if (['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential'].includes(code)) {
                showAccountGuestScreen('invalid');
                showErr('Those details did not match. Try again, or create an account. If you forgot your password, please tap Forgot password.');
            } else {
                showErr(friendlyAuthError(e));
            }
        } finally {
            setBusy(false);
        }
    };

    const runGoogleSignIn = async (chooser) => {
        const screen = document.getElementById('account-guest')?.getAttribute('data-account-screen');
        setBusy(true);
        try {
            const user = await signInWithGoogle({
                context: screen === 'create' ? 'signup' : 'signin',
                chooser,
            });
            afterSignedIn(user);
            showAccountHub();
        } catch (e) {
            showErr(e?.code === 'auth/popup-closed-by-user'
                ? 'Sign-in cancelled.'
                : (friendlyAuthError(e) || 'Google sign-in failed.'));
        } finally {
            setBusy(false);
        }
    };
    document.getElementById('account-google-btn')?.addEventListener('click', () => runGoogleSignIn('in-app'));
    setGoogleButtonCredentialHandler(async (response) => {
        const token = response?.credential;
        if (!token) {
            showErr('Sign-in cancelled.');
            return;
        }
        setBusy(true);
        try {
            const limited = rtdbWriteGuard('signIn');
            if (limited) {
                const err = new Error(AUTH_WAIT_MESSAGE);
                err.code = 'auth/too-many-requests';
                throw err;
            }
            if (!googleSignInReady()) {
                const ready = await waitForFirebase(6000);
                if (!ready || !googleSignInReady()) {
                    const err = new Error('Sign-in could not start. Check the connection.');
                    err.code = 'nt/google-not-ready';
                    throw err;
                }
            }
            const googleCred = window.firebaseGoogleProvider.credential(token);
            const cred = await window.firebaseSignInWithCredential(window.firebaseAuth, googleCred);
            const user = await finishGoogleCredential(cred);
            afterSignedIn(user);
            showAccountHub();
        } catch (e) {
            showErr(friendlyAuthError(e) || 'Google sign-in failed.');
        } finally {
            setBusy(false);
        }
    });
    if (typeof MutationObserver === 'function') {
        let dark = document.documentElement.classList.contains('dark');
        new MutationObserver(() => {
            const next = document.documentElement.classList.contains('dark');
            if (next === dark) return;
            dark = next;
            paintAccountGoogleButton();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }

    document.getElementById('account-apple-btn')?.addEventListener('click', async () => {
        setBusy(true);
        try {
            const user = await signInWithApple();
            afterSignedIn(user);
            showAccountHub();
        } catch (e) {
            showErr(e?.code === 'auth/popup-closed-by-user'
                ? 'Sign-in cancelled.'
                : (friendlyAuthError(e) || 'Apple sign-in failed.'));
        } finally {
            setBusy(false);
        }
    });

    document.getElementById('account-facebook-btn')?.addEventListener('click', async () => {
        setBusy(true);
        try {
            const user = await signInWithFacebook();
            afterSignedIn(user);
        } catch (e) {
            showErr(e?.code === 'auth/popup-closed-by-user' ? 'Sign-in cancelled.' : friendlyAuthError(e));
        } finally {
            setBusy(false);
        }
    });

    document.getElementById('account-email-signin-btn')?.addEventListener('click', () => {
        runEmailSignIn();
    });
    document.getElementById('account-invalid-retry-btn')?.addEventListener('click', () => {
        runEmailSignIn();
    });
    document.getElementById('account-invalid-create-btn')?.addEventListener('click', () => {
        clearErr();
        showAccountGuestScreen('create');
    });

    document.getElementById('account-forgot-btn')?.addEventListener('click', () => {
        clearErr();
        showAccountGuestScreen('reset');
    });
    document.getElementById('account-goto-create')?.addEventListener('click', () => {
        clearErr();
        showAccountGuestScreen('create');
    });
    document.getElementById('account-goto-signin')?.addEventListener('click', () => {
        clearErr();
        showAccountGuestScreen('signin');
    });
    document.getElementById('account-reset-send-btn')?.addEventListener('click', async () => {
        const email = document.getElementById('account-email')?.value;
        setBusy(true);
        try {
            await sendAccountPasswordReset(email);
            if (typeof window.showToast === 'function') window.showToast('Password reset email sent', 'success');
            showAccountGuestScreen('reset-sent');
        } catch (e) {
            showErr(friendlyAuthError(e) || e?.message || 'Could not send reset email.');
        } finally {
            setBusy(false);
        }
    });
    document.getElementById('account-reset-continue-btn')?.addEventListener('click', () => {
        clearErr();
        showAccountGuestScreen('reset-choose');
    });
    document.getElementById('account-reset-again-btn')?.addEventListener('click', async () => {
        const wait = RESET_AGAIN_MS - (Date.now() - resetSentAt);
        if (wait > 0) {
            showErr('Check the newest email. You can send another in a moment. A new email replaces the older link.');
            return;
        }
        const email = document.getElementById('account-email')?.value;
        setBusy(true);
        try {
            await sendAccountPasswordReset(email);
            if (typeof window.showToast === 'function') window.showToast('New email sent. Use that one.', 'success');
            showAccountGuestScreen('reset-sent');
        } catch (e) {
            showErr(friendlyAuthError(e) || e?.message || 'Could not send reset email.');
        } finally {
            setBusy(false);
        }
    });
    document.getElementById('account-reset-save-btn')?.addEventListener('click', async () => {
        const link = document.getElementById('account-reset-link')?.value;
        const password = document.getElementById('account-reset-password')?.value;
        setBusy(true);
        try {
            await confirmAccountPasswordReset(link, password);
            const linkInput = document.getElementById('account-reset-link');
            const passwordInput = document.getElementById('account-reset-password');
            if (linkInput) linkInput.value = '';
            if (passwordInput) passwordInput.value = '';
            if (typeof window.showToast === 'function') window.showToast('Password saved. Sign in with the new one.', 'success');
            showAccountGuestScreen('signin');
        } catch (e) {
            showErr(friendlyAuthError(e) || e?.message || 'Could not save that password.');
        } finally {
            setBusy(false);
        }
    });

    document.getElementById('account-email-signup-btn')?.addEventListener('click', async () => {
        const email = document.getElementById('account-email')?.value;
        const password = document.getElementById('account-password')?.value;
        const displayName = document.getElementById('account-display-name')?.value;
        if (!email || !password) {
            showErr('Enter email and password.');
            return;
        }
        if (!passwordMeetsNewAccountRule(password)) {
            showErr('Use at least 8 characters, with a letter and a number.');
            return;
        }
        setBusy(true);
        try {
            await signUpWithEmail(email, password, displayName);
            showAccountHub();
            if (typeof window.showToast === 'function') {
                window.showToast(
                    accountNeedsEmailVerify() ? 'Check your email to verify this account' : 'Account created',
                    'success',
                );
            }
            paintAccountPoints();
        } catch (e) {
            if (e?.message === DISPLAY_NAME_REFUSE_MSG || e?.message === DISPLAY_NAME_MIN_MSG) {
                if (typeof window.showToast === 'function') window.showToast(e.message);
                showErr(e.message);
            } else {
                showErr(friendlyAuthError(e));
            }
        } finally {
            setBusy(false);
        }
    });

    document.getElementById('account-save-display-name')?.addEventListener('click', async () => {
        const input = document.getElementById('account-edit-display-name');
        const legalInput = document.getElementById('account-profile-legal-input');
        const nameErr = document.getElementById('account-name-error');
        if (nameErr) nameErr.textContent = '';
        const check = refuseDisplayName(input?.value || '');
        if (!check.ok) {
            if (nameErr) nameErr.textContent = check.message;
            showErr(check.message);
            return;
        }
        const legalLocked = !legalInput || legalInput.classList.contains('hidden');
        const legalCheck = legalLocked ? { ok: true, name: '' } : refuseDisplayName(legalInput.value || '');
        if (!legalCheck.ok) {
            if (nameErr) nameErr.textContent = legalCheck.message;
            showErr(legalCheck.message);
            return;
        }
        setBusy(true);
        let showPhoto = false;
        let emoji = '';
        let createdAt = 0;
        let publishPublicProfile = async () => {};
        let prefsPromise = Promise.resolve();
        try {
            const marks = await import('./rider-marks.js');
            publishPublicProfile = marks.publishPublicProfile;
            const mode = document.querySelector('[data-account-picture][aria-pressed="true"]')?.getAttribute('data-account-picture') || 'letter';
            const providerPhoto = providerAccountPicture(window.firebaseAuth?.currentUser).photo;
            showPhoto = mode === 'photo' && !!providerPhoto;
            emoji = mode === 'emoji'
                ? marks.setAvatarEmoji(document.getElementById('account-emoji-value')?.value || readAvatarEmoji() || PROFILE_EMOJI_CHOICES[0])
                : (mode === 'letter' ? marks.setAvatarEmoji('') : readAvatarEmoji());
            safeStorage.setItem('ntShowPhotoInAlerts', showPhoto ? '1' : '0');
            profilePictureDraft = null;
            const user = window.firebaseAuth?.currentUser;
            createdAt = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : 0;
            paintAccountProfileHero();
            const { paintOwnCommunityIdentity } = await import('./community.js');
            paintOwnCommunityIdentity();
            prefsPromise = Promise.all([
                marks.setShowPhotoInAlerts(showPhoto, { publish: false }),
                pushSignedInPrefs({ showPhotoInAlerts: showPhoto }),
            ]);
            if (typeof window.showToast === 'function') window.showToast('Saved', 'success');
        } catch (e) {
            const msg = e?.message || 'Could not save.';
            if (nameErr) nameErr.textContent = msg;
            showErr(msg);
            setBusy(false);
            return;
        }
        setBusy(false);
        try {
            const user = window.firebaseAuth?.currentUser;
            const profileBody = {
                showPhoto,
                photoURL: showPhoto ? providerAccountPicture(user).photo : '',
                avatarEmoji: emoji,
                createdAt: Number.isFinite(createdAt) ? createdAt : 0,
            };
            const namePromise = updateAccountDisplayName(input?.value || '', legalLocked ? {} : { sourceName: legalCheck.name });
            const profilePromise = check.name
                ? publishPublicProfile({ ...profileBody, displayName: check.name })
                : namePromise.then((saved) => publishPublicProfile({ ...profileBody, displayName: saved || '' }));
            const [next] = await Promise.all([namePromise, prefsPromise, profilePromise]);
            if (input && next) input.value = next;
            const { paintOwnCommunityIdentity } = await import('./community.js');
            paintOwnCommunityIdentity();
            paintAccountProfileHero();
        } catch (e) {
            const msg = e?.message || 'Could not save.';
            if ((msg === DISPLAY_NAME_REFUSE_MSG || msg === DISPLAY_NAME_MIN_MSG) && typeof window.showToast === 'function') {
                window.showToast(msg);
            }
            if (nameErr) nameErr.textContent = msg;
            showErr(msg);
        }
    });

    const askSignOutConfirm = () => new Promise((resolve) => {
        const modal = document.getElementById('account-signout-modal');
        const yes = document.getElementById('account-signout-confirm-btn');
        const no = document.getElementById('account-signout-cancel-btn');
        if (!modal || !yes || !no) {
            resolve(typeof window.confirm === 'function' ? window.confirm('Sign out?') : true);
            return;
        }
        const finish = (ok) => {
            yes.removeEventListener('click', onYes);
            no.removeEventListener('click', onNo);
            modal.removeEventListener('click', onScrim);
            if (typeof window.closeSmoothModal === 'function') window.closeSmoothModal('account-signout-modal');
            else modal.classList.add('hidden');
            resolve(ok);
        };
        const onYes = () => finish(true);
        const onNo = () => finish(false);
        const onScrim = (event) => {
            if (event.target === modal) finish(false);
        };
        yes.addEventListener('click', onYes);
        no.addEventListener('click', onNo);
        modal.addEventListener('click', onScrim);
        if (typeof window.openSmoothModal === 'function') window.openSmoothModal('account-signout-modal');
        else modal.classList.remove('hidden');
    });

    document.getElementById('account-signout-btn')?.addEventListener('click', async () => {
        const ok = await askSignOutConfirm();
        if (!ok) return;
        setBusy(true);
        try {
            await signOutAccount();
            if (typeof window.showToast === 'function') window.showToast('Signed out');
        } catch (e) {
            showErr(e?.message || 'Sign-out failed.');
        } finally {
            setBusy(false);
        }
    });

    document.getElementById('account-verify-resend-btn')?.addEventListener('click', async () => {
        setBusy(true);
        try {
            await resendAccountVerification();
            if (typeof window.showToast === 'function') window.showToast('We sent the email again', 'success');
        } catch (e) {
            showErr(e?.message || 'Could not send verification email.');
        } finally {
            setBusy(false);
        }
    });

    const deleteConfirm = document.getElementById('account-delete-confirm');
    const deleteType = document.getElementById('account-delete-type');
    const deleteConfirmBtn = document.getElementById('account-delete-confirm-btn');
    const syncDeleteType = () => {
        const ok = (deleteType?.value || '') === 'DELETE';
        if (deleteConfirmBtn) {
            deleteConfirmBtn.disabled = !ok;
            deleteConfirmBtn.classList.toggle('opacity-40', !ok);
        }
    };
    document.getElementById('account-delete-btn')?.addEventListener('click', () => {
        if (isAdminEmail($account.get().email)) {
            showErr('This account cannot be deleted in the app.');
            return;
        }
        if (deleteType) deleteType.value = '';
        syncDeleteType();
        deleteConfirm?.classList.remove('hidden');
        deleteType?.focus();
    });
    document.getElementById('account-delete-cancel-btn')?.addEventListener('click', () => {
        deleteConfirm?.classList.add('hidden');
        if (deleteType) deleteType.value = '';
        syncDeleteType();
    });
    deleteType?.addEventListener('input', syncDeleteType);
    document.getElementById('account-delete-confirm-btn')?.addEventListener('click', async () => {
        if ((deleteType?.value || '') !== 'DELETE') return;
        setBusy(true);
        try {
            const result = await requestAccountDeletion();
            if (typeof window.showToast === 'function') {
                window.showToast(result?.emailed ? 'Account deleted. A confirmation email is on its way.' : 'Account deleted');
            }
        } catch (e) {
            showErr(e?.message || 'Could not send the deletion request.');
        } finally {
            setBusy(false);
        }
    });

    const openPointsSheet = () => {
        if (!document.getElementById('account-points-sheet')) return;
        paintAccountPoints();
        showAccountSheet('account-points-sheet');
    };
    const closePointsSheet = () => requestCloseAccountSheet('account-points-sheet');
    document.getElementById('account-points-btn')?.addEventListener('click', openPointsSheet);
    document.getElementById('account-points-guest-btn')?.addEventListener('click', openPointsSheet);
    document.getElementById('account-points-close')?.addEventListener('click', closePointsSheet);
    document.getElementById('account-points-overlay')?.addEventListener('click', closePointsSheet);

    document.getElementById('account-profile-toggle')?.addEventListener('click', () => {
        if ($account.get()?.status !== 'signed-in') {
            accountAuthFromHub = true;
            showAccountGuestScreen('signin');
            return;
        }
        setAccountPane('profile');
    });
    document.getElementById('account-open-notifications')?.addEventListener('click', () => {
        setAccountPane('notifications');
    });
    document.getElementById('account-open-data')?.addEventListener('click', () => {
        setAccountPane('data');
    });
    document.getElementById('account-data-pictures-auto')?.addEventListener('click', () => {
        writeDataSaver({ pictures: 'auto' });
    });
    document.getElementById('account-data-pictures-tap')?.addEventListener('click', () => {
        writeDataSaver({ pictures: 'tap' });
    });
    document.getElementById('account-data-link-cards')?.addEventListener('change', (event) => {
        writeDataSaver({ linkCards: !!event.target.checked });
    });
    document.getElementById('account-data-profile-photos')?.addEventListener('change', (event) => {
        writeDataSaver({ profilePhotos: !!event.target.checked });
    });
    paintDataSaverUi();
    document.getElementById('account-open-appearance')?.addEventListener('click', () => {
        setAccountPane('appearance');
    });
    document.getElementById('account-verify-check-btn')?.addEventListener('click', async () => {
        setBusy(true);
        try {
            const ok = await refreshVerifiedSession();
            if (!ok && typeof window.showToast === 'function') {
                window.showToast('Open the link in your email, then try again.', 'info');
            }
        } catch (e) {
            showErr(e?.message || 'Could not check verification yet.');
        } finally {
            setBusy(false);
        }
    });
    document.getElementById('account-passenger-type-btn')?.addEventListener('click', () => {
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic();
        if (typeof window.openSmoothModal === 'function') window.openSmoothModal('profile-modal');
    });
    document.getElementById('account-picture-modes')?.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-account-picture]');
        if (!btn || btn.classList.contains('hidden')) return;
        const mode = btn.getAttribute('data-account-picture');
        const hidden = document.getElementById('account-emoji-value');
        if (mode === 'photo') {
            if (!providerAccountPicture(window.firebaseAuth?.currentUser).photo) return;
            profilePictureDraft = { mode: 'photo', emoji: readAvatarEmoji() };
            paintAccountProfileHero();
            return;
        }
        if (mode === 'letter') {
            profilePictureDraft = { mode: 'letter', emoji: '' };
            if (hidden) hidden.value = '';
            paintAccountProfileHero();
            return;
        }
        const face = (profilePictureDraft?.mode === 'emoji' && profilePictureDraft.emoji)
            || readAvatarEmoji()
            || PROFILE_EMOJI_CHOICES[0];
        profilePictureDraft = { mode: 'emoji', emoji: face };
        if (hidden) hidden.value = face;
        paintAccountProfileHero();
    });
    document.getElementById('account-emoji-picker')?.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-account-emoji]');
        if (!btn) return;
        const face = btn.getAttribute('data-account-emoji') || '';
        const hidden = document.getElementById('account-emoji-value');
        if (hidden) hidden.value = face;
        profilePictureDraft = { mode: 'emoji', emoji: face };
        paintAccountProfileHero();
    });
    const persistMarksVisibility = async (on) => {
        try {
            const { setShowMarksInCommunity } = await import('./rider-marks.js');
            await setShowMarksInCommunity(!!on);
            await pushSignedInPrefs({ showMarksInCommunity: !!on });
        } catch { /* local switch still shows the choice */ }
    };
    document.getElementById('account-marks-toggle')?.addEventListener('click', (e) => {
        const t = e.target;
        if (t.tagName === 'INPUT' || t.tagName === 'LABEL') return;
        const cb = document.getElementById('account-marks-community');
        if (!cb) return;
        cb.checked = !cb.checked;
        delete cb.dataset.dirty;
        persistMarksVisibility(cb.checked);
    });
    document.getElementById('account-marks-community')?.addEventListener('change', (e) => {
        delete e.target.dataset.dirty;
        persistMarksVisibility(e.target.checked);
    });

    document.getElementById('account-badge-how-close')?.addEventListener('click', closeBadgeHowSheet);
    document.getElementById('account-badge-how-overlay')?.addEventListener('click', closeBadgeHowSheet);
    document.getElementById('account-contrib-close')?.addEventListener('click', closeContributionSheet);
    document.getElementById('account-contrib-overlay')?.addEventListener('click', closeContributionSheet);

    paintAccountPoints();
}

function friendlyAuthError(e) {
    const code = e?.code || '';
    if (code === 'auth/invalid-email') return 'Invalid email address.';
    if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        return 'Wrong email or password. If you forgot your password, please tap Forgot password.';
    }
    if (code === 'auth/email-already-in-use') return 'Email already registered. Try Sign in. If you forgot your password, please tap Forgot password.';
    if (code === 'auth/weak-password') return 'Password is too weak.';
    if (code === 'auth/too-many-requests' || /too many/i.test(String(e?.message || ''))) {
        return AUTH_WAIT_MESSAGE;
    }
    if (code === 'auth/network-request-failed' || code === 'nt/redirect-stayed') return 'Sign-in did not finish. Check the connection.';
    if (code === 'nt/google-not-ready') return 'Sign-in could not start. Check the connection.';
    if (code === 'auth/unauthorized-domain') return 'This site cannot sign in. Open nexttrain.co.za.';
    if (code === 'auth/popup-blocked') return 'Google could not open. Check the connection.';
    if (code === 'auth/operation-not-allowed') return 'That sign-in is not enabled yet. Try Google or email.';
    if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        return 'That link has already been replaced. Send one new email and use only that message.';
    }
    if (code === 'auth/account-exists-with-different-credential') {
        return 'That email is already used with another sign-in method.';
    }
    return e?.message || 'Authentication failed.';
}

if (typeof window !== 'undefined') {
    window.__ntAccountSheetOnPop = accountSheetOnPop;
    window.openAccountModal = openAccountModal;
    window.requestAccountSignIn = requestAccountSignIn;
    window.offerNextTrainAccount = offerNextTrainAccount;
    window.promptAccountGate = promptAccountGate;
    window.waitForSignedIn = waitForSignedIn;
    window.signOutAccount = signOutAccount;
    window.paintAccountPoints = paintAccountPoints;
    window.updateAccountDisplayName = updateAccountDisplayName;
    window.formatAccountDisplayName = formatAccountDisplayName;
    window.pushSignedInPrefs = pushSignedInPrefs;
    window.syncAccountPinnedRoutesNow = syncAccountPinnedRoutesNow;
    window.recordAccountActivity = recordAccountActivity;
    window.toastWelcomeBack = toastWelcomeBack;
    window.pickCanonicalChatDeviceId = pickCanonicalChatDeviceId;
    window.$account = $account;
}
