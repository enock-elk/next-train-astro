/**
 * Admin bridge — login-first isolation.
 *
 * This is the only admin code a commuter downloads: the 5-tap unlock and the
 * operator sign-in sheet. Everything else (build notes, Co-Pilot, QA, charts,
 * public/js/admin.js) lives in admin-island.js, which is imported only after
 * a verified operator session.
 *
 * Verified means an allowlisted email, signed in with Google, email verified.
 * A leaked password alone is not enough: Google adds the second step. The
 * RTDB rules and the community / reply / telemetry workers enforce the same
 * provider, so this client gate is a courtesy, not the lock.
 */
import { isAdminEmail } from './config.js';
import { showToast, hideToastIfMessage, openSmoothModal, closeSmoothModal } from './ui.js';
import { bootFirebase } from './firebase-boot.js';
import { applyAdminAuthedChrome } from './admin-chrome.js';
import { googleSignInReady, noteGoogleAccountChooserNeeded, preloadGoogleIdentity, startGoogleSignIn, startGoogleSignInAfterWait } from './google-sign-in.js';
import { peekAuthReturn, takeAuthRedirect } from './auth-return.js';
import { COMMUNITY_WORKER_FALLBACK_URL, COMMUNITY_WORKER_URL } from './config.js';

export const OPERATOR_SIGN_IN_PROVIDER = 'google.com';

function stampAdminChrome() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('dev-modal') || document.getElementById('login-modal')) return;
    const tpl = document.getElementById('nt-admin-chrome-template');
    if (!tpl?.content) return;
    document.body.appendChild(tpl.content.cloneNode(true));
}

function currentAllowlistedUser() {
    const user = window.firebaseAuth?.currentUser;
    if (!user?.email) return null;
    if (user.isAnonymous) return null;
    return isAdminEmail(user.email) ? user : null;
}

/**
 * Reads the provider of this session from the ID token (local decode, no
 * network unless the token expired). linked providers on the account do not
 * count: a password session on a Google-linked account is still a password session.
 */
const OPERATOR_FACTOR_KEY = 'nt_operator_factor_until';
const OPERATOR_DEVICE_KEY = 'nt_operator_device';

function rememberedFactorUntil() {
    let stored = '';
    try { stored = localStorage.getItem(OPERATOR_FACTOR_KEY) || sessionStorage.getItem(OPERATOR_FACTOR_KEY) || ''; } catch { stored = ''; }
    const until = Number(window.__ntOperatorFactorUntil || stored);
    return Number.isFinite(until) ? until : 0;
}

function rememberOperatorFactor(until) {
    const value = Number(until);
    if (!Number.isFinite(value) || value <= Date.now()) return;
    window.__ntOperatorFactorUntil = value;
    try { localStorage.setItem(OPERATOR_FACTOR_KEY, String(value)); } catch { /* the token claim is enough when it arrives */ }
    try { sessionStorage.setItem(OPERATOR_FACTOR_KEY, String(value)); } catch { /* the local copy is enough */ }
}

function operatorDeviceId() {
    try {
        const existing = String(localStorage.getItem(OPERATOR_DEVICE_KEY) || '');
        if (/^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        const next = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(OPERATOR_DEVICE_KEY, next);
        return next;
    } catch {
        return '';
    }
}

function secondFactorFresh(res) {
    const claim = Number(res?.claims?.nt2faUntil);
    if (Number.isFinite(claim) && claim > Date.now()) return true;
    return rememberedFactorUntil() > Date.now();
}

function operatorWorkerBase() {
    return COMMUNITY_WORKER_URL || COMMUNITY_WORKER_FALLBACK_URL;
}

async function operatorWorker(user, path, body) {
    const token = await user.getIdToken();
    const res = await fetch(`${operatorWorkerBase()}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
}

function escapeOperatorHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[ch]));
}

function operatorSheetHost() {
    let sheet = document.getElementById('operator-2fa-sheet');
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = 'operator-2fa-sheet';
        sheet.className = 'fixed inset-0 z-[220] hidden flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm';
        document.body.appendChild(sheet);
    }
    return sheet;
}

function groupSecret(secret) {
    return String(secret || '').replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
}

async function copyOperatorText(text, okMessage) {
    const value = String(text || '').trim();
    if (!value) return;
    try {
        if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
        await navigator.clipboard.writeText(value);
        showToast(okMessage, 'success');
    } catch {
        showToast('Press and hold the key to copy.', 'info');
    }
}

async function paintOperatorQr(host, otpauth) {
    if (!host || !otpauth) return;
    try {
        const { operatorQrSvg } = await import('./operator-qr.js');
        host.innerHTML = operatorQrSvg(otpauth);
        const svg = host.querySelector('svg');
        if (svg) {
            svg.setAttribute('width', '168');
            svg.setAttribute('height', '168');
            svg.setAttribute('aria-hidden', 'true');
        }
    } catch {
        host.replaceChildren();
    }
}

function askOperatorSetup(started) {
    return new Promise((resolve) => {
        const sheet = operatorSheetHost();
        const secret = String(started?.secret || '').replace(/\s+/g, '');
        const otpauth = String(started?.otpauth || '');
        sheet.innerHTML = `
            <div class="nt-confirm-card flex w-full max-w-sm max-h-[90dvh] flex-col overflow-hidden">
                <div class="min-h-0 flex-1 overflow-y-auto px-5 pt-5">
                    <div class="text-center">
                        <div class="nt-confirm-icon mx-auto mb-3" aria-hidden="true">
                            <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                        </div>
                        <h3 class="nt-type-title mb-2">Set up authenticator</h3>
                        <p class="text-sm text-gray-500 dark:text-gray-400 mb-3">Scan this QR code with your authenticator app.</p>
                    </div>
                    <div id="operator-2fa-qr" class="mx-auto mb-3 flex h-[168px] w-[168px] items-center justify-center overflow-hidden rounded-xl bg-white"></div>
                    <p class="mb-2 text-center text-sm text-gray-500 dark:text-gray-400">Can't scan the QR code? Enter this key in the app.</p>
                    <p id="operator-2fa-secret" class="mb-2 break-all text-center font-mono text-sm tracking-wide">${escapeOperatorHtml(groupSecret(secret))}</p>
                    <button type="button" data-2fa="copy-key" class="nt-btn-neutral mb-2 w-full">Copy key</button>
                    <p class="mb-3 text-center text-xs text-gray-500 dark:text-gray-400">If the app asks for a key type, choose Time based.</p>
                </div>
                <div class="flex gap-3 px-5 pb-5 pt-2">
                    <button type="button" data-2fa="cancel" class="flex-1 nt-btn-neutral focus:outline-none">Cancel</button>
                    <button type="button" data-2fa="go" class="flex-1 nt-btn-primary focus:outline-none">Next</button>
                </div>
            </div>`;
        sheet.classList.remove('hidden');
        paintOperatorQr(document.getElementById('operator-2fa-qr'), otpauth);
        const finish = (value) => {
            sheet.classList.add('hidden');
            sheet.onclick = null;
            resolve(value);
        };
        sheet.onclick = (event) => {
            const action = event.target?.closest?.('[data-2fa]')?.getAttribute('data-2fa');
            if (action === 'copy-key') copyOperatorText(secret, 'Key copied.');
            if (action === 'cancel' || event.target === sheet) finish('');
            if (action === 'go') finish('continue');
        };
    });
}

const OPERATOR_WAIT_LINES = [
    'Checking operator sign-in',
    'Checking authenticator',
    'Authenticating the code',
    'Opening Dev Hub',
];

function paintOperatorWait(message) {
    showToast(message, 'info', 12000, '', { persist: true, refresh: true, force: true });
}

function clearOperatorWait() {
    OPERATOR_WAIT_LINES.forEach((line) => hideToastIfMessage(line));
}

async function pasteOperatorCode() {
    const input = document.getElementById('operator-2fa-code');
    if (!input) return;
    try {
        const raw = String(await navigator.clipboard?.readText?.() || '');
        const digits = raw.replace(/\D/g, '').slice(0, 6);
        if (!digits) {
            showToast('No code on the clipboard.', 'info');
            return;
        }
        input.value = digits;
        input.focus();
    } catch {
        showToast('Allow paste, or type the code.', 'info');
    }
}

function askOperatorCode(message) {
    return new Promise((resolve) => {
        const sheet = operatorSheetHost();
        sheet.innerHTML = `
            <div class="nt-confirm-card w-full max-w-sm p-6">
                <div class="text-center">
                    <div class="nt-confirm-icon mx-auto mb-4" aria-hidden="true">
                        <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                    </div>
                    <h3 class="nt-type-title mb-2">Enter authenticator code</h3>
                    <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">${escapeOperatorHtml(message)}</p>
                </div>
                <div class="relative mb-4">
                    <input id="operator-2fa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" class="h-11 w-full rounded-xl border border-gray-200 bg-white px-11 text-center text-sm tracking-[0.3em] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" placeholder="6-digit code">
                    <button type="button" data-2fa="paste" class="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-gray-500 focus:outline-none dark:text-gray-300" aria-label="Paste code">
                        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"></path></svg>
                    </button>
                </div>
                <div class="flex gap-3">
                    <button type="button" data-2fa="cancel" class="flex-1 nt-btn-neutral focus:outline-none">Cancel</button>
                    <button type="button" data-2fa="go" class="flex-1 nt-btn-primary focus:outline-none">Verify</button>
                </div>
            </div>`;
        sheet.classList.remove('hidden');
        const finish = (value) => {
            sheet.classList.add('hidden');
            sheet.onclick = null;
            sheet.onkeydown = null;
            resolve(value);
        };
        sheet.onclick = (event) => {
            const action = event.target?.closest?.('[data-2fa]')?.getAttribute('data-2fa');
            if (action === 'paste') {
                event.preventDefault();
                pasteOperatorCode();
                return;
            }
            if (action === 'cancel' || event.target === sheet) finish('');
            if (action === 'go') finish(document.getElementById('operator-2fa-code')?.value || '');
        };
        sheet.onkeydown = (event) => {
            if (event.key === 'Enter') finish(document.getElementById('operator-2fa-code')?.value || '');
        };
        document.getElementById('operator-2fa-code')?.focus();
    });
}

function askOperatorRecovery(recovery) {
    const codes = Array.isArray(recovery) ? recovery.filter(Boolean) : [];
    if (!codes.length) return Promise.resolve();
    const recoveryText = codes.join('\n');
    return new Promise((resolve) => {
        const sheet = operatorSheetHost();
        sheet.innerHTML = `
            <div class="nt-confirm-card w-full max-w-sm p-6">
                <div class="text-center">
                    <div class="nt-confirm-icon mx-auto mb-4" aria-hidden="true">
                        <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                    </div>
                    <h3 class="nt-type-title mb-2">Save backup codes</h3>
                    <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">Each code works once if you cannot open the authenticator.</p>
                </div>
                <p class="mb-3 whitespace-pre-wrap text-center font-mono text-xs">${escapeOperatorHtml(recoveryText)}</p>
                <button type="button" data-2fa="copy-recovery" class="nt-btn-neutral mb-3 w-full">Copy codes</button>
                <button type="button" data-2fa="go" class="nt-btn-primary w-full focus:outline-none">Done</button>
            </div>`;
        sheet.classList.remove('hidden');
        const finish = () => {
            sheet.classList.add('hidden');
            sheet.onclick = null;
            resolve();
        };
        sheet.onclick = (event) => {
            const action = event.target?.closest?.('[data-2fa]')?.getAttribute('data-2fa');
            if (action === 'copy-recovery') copyOperatorText(recoveryText, 'Backup codes copied.');
            if (action === 'go') finish();
        };
    });
}

async function startOperatorEnroll(user, fresh = false) {
    const started = await operatorWorker(user, '/operator/2fa/enroll', fresh ? { fresh: true } : {});
    if (!started.res.ok) throw new Error(started.data.error || 'Could not start authenticator setup.');
    return started.data;
}

async function ensureOperatorSecondFactor(user) {
    paintOperatorWait('Checking authenticator');
    const device = operatorDeviceId();
    const status = await operatorWorker(user, `/operator/2fa?device=${encodeURIComponent(device)}`);
    if (!status.res.ok) throw new Error(status.data.error || 'Could not check the authenticator.');
    if (Number(status.data.until) > Date.now()) {
        rememberOperatorFactor(status.data.until);
        await user.getIdToken(true);
        return true;
    }
    let recovery = [];
    if (!status.data.enrolled) {
        clearOperatorWait();
        const started = await startOperatorEnroll(user);
        recovery = Array.isArray(started.recovery) ? started.recovery : [];
        const action = await askOperatorSetup(started);
        if (!action) return false;
    }
    clearOperatorWait();
    const code = await askOperatorCode('Enter the 6-digit code from your authenticator app.');
    if (!code) return false;
    paintOperatorWait('Authenticating the code');
    const verified = await operatorWorker(user, '/operator/2fa/verify', { code, device });
    if (!verified.res.ok) throw new Error(verified.data.error || 'That code did not match.');
    rememberOperatorFactor(verified.data.until);
    await user.getIdToken(true);
    if (recovery.length) await askOperatorRecovery(recovery);
    return true;
}

function tokenIsGoogleOperator(res, user) {
    const provider = res?.signInProvider || res?.claims?.firebase?.sign_in_provider || '';
    const verified = res?.claims?.email_verified === true || user?.emailVerified === true;
    return provider === OPERATOR_SIGN_IN_PROVIDER && verified;
}

async function isGoogleOperatorSession(user = currentAllowlistedUser()) {
    if (!user || user.isAnonymous || !isAdminEmail(user.email)) return false;
    try {
        const cached = await user.getIdTokenResult();
        if (tokenIsGoogleOperator(cached, user)) return true;
        const fresh = await user.getIdTokenResult(true);
        const live = window.firebaseAuth?.currentUser?.uid === user.uid ? window.firebaseAuth.currentUser : user;
        return tokenIsGoogleOperator(fresh, live);
    } catch {
        return false;
    }
}

export async function isVerifiedOperatorSession(user = currentAllowlistedUser()) {
    if (!user || user.isAnonymous || !isAdminEmail(user.email)) return false;
    try {
        const cached = await user.getIdTokenResult();
        if (tokenIsGoogleOperator(cached, user) && secondFactorFresh(cached)) return true;
        // The first token can still be the previous session. One refresh reads the Google sign-in.
        const fresh = await user.getIdTokenResult(true);
        const live = window.firebaseAuth?.currentUser?.uid === user.uid ? window.firebaseAuth.currentUser : user;
        return tokenIsGoogleOperator(fresh, live) && secondFactorFresh(fresh);
    } catch {
        return false;
    }
}

/** A token refresh can fail the first read. One retry keeps an open Dev Hub session. */
async function confirmVerifiedOperator(user) {
    if (await isVerifiedOperatorSession(user)) return true;
    await new Promise((resolve) => setTimeout(resolve, 280));
    if (window.firebaseAuth?.currentUser?.uid !== user?.uid) return false;
    return isVerifiedOperatorSession(user);
}

/** Restore the verified mark when Feedback or another panel still has the Google operator. */
export async function restoreOperatorSession() {
    const user = currentAllowlistedUser();
    if (!user) return null;
    if (!(await confirmVerifiedOperator(user))) return null;
    window.__ntOperatorVerifiedUid = user.uid;
    return user;
}

let _operatorWatchBound = false;

/** admin.js reads __ntOperatorVerifiedUid in isAllowlistedAdmin; keep it true to this session only. */
function watchOperatorSession() {
    if (_operatorWatchBound || typeof window.firebaseOnIdTokenChanged !== 'function' || !window.firebaseAuth) return;
    _operatorWatchBound = true;
    window.firebaseOnIdTokenChanged(window.firebaseAuth, (user) => {
        if (!user) {
            window.__ntOperatorVerifiedUid = null;
            return;
        }
        // Keep the current mark until this same account is checked again.
        // Clearing it first made Feedback ask for an operator sign-in mid-refresh.
        if (window.__ntOperatorVerifiedUid && user.uid !== window.__ntOperatorVerifiedUid) {
            window.__ntOperatorVerifiedUid = null;
        }
        confirmVerifiedOperator(user).then((ok) => {
            if (window.firebaseAuth?.currentUser?.uid !== user.uid) return;
            if (ok) {
                window.__ntOperatorVerifiedUid = user.uid;
                return;
            }
            window.__ntOperatorVerifiedUid = null;
            if (window.__ntAdminAuthed) applyAdminAuthedChrome(false);
        });
    });
}

let _adminLoadPromise = null;

/**
 * Lazy-load + init the admin island once, for a verified operator session only.
 * Returns null for everyone else; callers already treat null as "unavailable".
 */
export function ensureAdminLoaded() {
    if (typeof window === 'undefined') return Promise.resolve(null);
    if (window.__ntAdminReady && window.Admin) return Promise.resolve(window.Admin);
    if (_adminLoadPromise) return _adminLoadPromise;

    _adminLoadPromise = (async () => {
        try {
            await bootFirebase();
            watchOperatorSession();
            const user = currentAllowlistedUser();
            if (!(await isVerifiedOperatorSession(user))) {
                _adminLoadPromise = null;
                return null;
            }
            window.__ntOperatorVerifiedUid = user.uid;
            window.__ntAdminSessionActive = true;
            stampAdminChrome();
            const { loadAdminIsland } = await import('./admin-island.js');
            const admin = await loadAdminIsland();
            window.__ntAdminReady = true;
            console.log('🛡️ Guardian: Admin island loaded (post-auth)');
            return admin;
        } catch (e) {
            console.warn('🛡️ Guardian: Admin island failed to load — commuter app unaffected.', e);
            _adminLoadPromise = null;
            return null;
        }
    })();

    return _adminLoadPromise;
}

export function openDevHubUi() {
    const devModal = document.getElementById('dev-modal');
    if (!devModal) return;
    try {
        if (location.hash !== '#dev') history.pushState({ modal: 'dev' }, '', '#dev');
    } catch { /* ignore */ }
    openSmoothModal('dev-modal');
    try { window.Admin?.renderAdminModules?.(); } catch (e) { console.warn(e); }
    try { window.Admin?.initAutoSim?.(); } catch (e) { console.warn(e); }
}

async function openAdminEntryAfterAuth() {
    paintOperatorWait('Opening Dev Hub');
    const admin = await ensureAdminLoaded();
    if (!admin) {
        clearOperatorWait();
        showToast('Admin tools unavailable', 'error', 2500);
        return false;
    }
    applyAdminAuthedChrome(true);
    openDevHubUi();
    clearOperatorWait();
    showToast('Developer Session Active', 'info');
    return true;
}

let _operatorEntry = null;

/** Close the operator sheet and open Dev Hub once this Google session checks out. */
async function dismissOperatorSheetAndOpenHub(user) {
    if (_operatorEntry) return _operatorEntry;
    const run = (async () => {
        paintOperatorWait('Checking operator sign-in');
        if (!(await isGoogleOperatorSession(user))) {
            clearOperatorWait();
            return false;
        }
        try {
            if (!(await ensureOperatorSecondFactor(user))) {
                clearOperatorWait();
                return 'cancelled';
            }
        } catch (error) {
            clearOperatorWait();
            showToast(error?.message || 'The authenticator check did not finish.', 'error');
            return 'authenticator';
        }
        if (!(await isVerifiedOperatorSession(user))) {
            const status = await operatorWorker(user, '/operator/2fa').catch(() => null);
            if (status?.data?.until) rememberOperatorFactor(status.data.until);
        }
        if (!(await isVerifiedOperatorSession(user))) {
            clearOperatorWait();
            return false;
        }
        const sheet = document.getElementById('login-modal');
        if (sheet && !sheet.classList.contains('hidden')) closeSmoothModal('login-modal', true);
        window.__ntOperatorVerifiedUid = user.uid;
        const ok = await openAdminEntryAfterAuth();
        if (ok) showToast('Welcome back!', 'success');
        return ok;
    })();
    _operatorEntry = run;
    try {
        return await run;
    } finally {
        if (_operatorEntry === run) _operatorEntry = null;
    }
}

let _fiveTapUnlockInFlight = false;

function reportDevProbe(kind, email) {
    const body = { kind: kind === 'refused' ? 'refused' : 'unlock' };
    if (body.kind === 'refused' && email) body.email = String(email).slice(0, 80);
    try {
        fetch('https://nexttrain-telemetry.enock.workers.dev/abuse/dev', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            keepalive: true,
        }).catch(() => {});
    } catch { /* the sign-in sheet still opens */ }
}

/**
 * Five taps on the About page, and nothing else, reach this.
 * A signed-in operator Google session opens Dev Hub with no second sheet.
 * The check reads the token already on the phone. It does not run on its own.
 */
async function unlockDevHubFromFiveTap() {
    if (_fiveTapUnlockInFlight) return;
    _fiveTapUnlockInFlight = true;
    try {
        paintOperatorWait('Checking operator sign-in');
        stampAdminChrome();
        await bootFirebase();
        watchOperatorSession();
        const user = window.firebaseAuth?.currentUser;
        const opened = await dismissOperatorSheetAndOpenHub(user);
        if (opened === true) return;
        clearOperatorWait();
        if (opened === 'cancelled' || opened === 'authenticator') {
            bindBridgeLoginControls();
            openLoginModal();
            return;
        }
        bindBridgeLoginControls();
        openLoginModal();
        reportDevProbe('unlock');
    } finally {
        _fiveTapUnlockInFlight = false;
    }
}

function pressUnlockMark(mark) {
    if (!mark) return;
    mark.classList.add('is-pressed');
    try { navigator.vibrate?.(12); } catch { /* ignore */ }
    let done = false;
    const release = () => {
        if (done) return;
        done = true;
        mark.classList.remove('is-pressed');
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    setTimeout(release, 160);
}

function paintUnlockLeft(count) {
    const mark = document.getElementById('about-story-mark');
    if (!mark) return;
    const left = 5 - Number(count || 0);
    // One accidental tap would say "4 taps left" and give the gate away.
    // The count appears only once 3 taps are left.
    if (left <= 0 || left >= 4) {
        delete mark.dataset.tapsLeft;
        return;
    }
    mark.dataset.tapsLeft = left === 1 ? '1 tap left' : `${left} taps left`;
}

function openLoginModal() {
    const loginModal = document.getElementById('login-modal');
    if (!loginModal) return;
    window.__ntOperatorUnlockUntil = Date.now() + 2000;
    paintUnlockLeft(0);
    try {
        if (location.hash !== '#login') history.pushState({ modal: 'login' }, '', '#login');
    } catch { /* ignore */ }
    openSmoothModal('login-modal');
    preloadGoogleIdentity();
    const loginBtn = document.getElementById('admin-login-btn');
    const spinner = document.getElementById('admin-login-spinner');
    if (loginBtn) {
        loginBtn.disabled = false;
        loginBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    }
    if (spinner) spinner.classList.add('hidden');
}

let _bridgeLoginBound = false;

/**
 * The bridge owns the sign-in sheet for the whole session (admin.js does not
 * bind it). The popup opens before any await: iOS drops popups opened after
 * async work, so Firebase must already be booted when the sheet is shown.
 */
function bindBridgeLoginControls() {
    if (_bridgeLoginBound) return;
    const loginBtn = document.getElementById('admin-login-btn');
    const cancelBtn = document.getElementById('admin-cancel-btn');
    const spinner = document.getElementById('admin-login-spinner');
    if (!loginBtn) return;
    _bridgeLoginBound = true;

    if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
            if (location.hash === '#login') history.back();
            else closeSmoothModal('login-modal');
        });
    }

    loginBtn.addEventListener('click', async () => {
        if (!navigator.onLine || window.isLieFi) {
            showToast('Network disconnected. Cannot authenticate.', 'error');
            return;
        }
        let waitedForGoogle = false;
        if (!googleSignInReady()) {
            waitedForGoogle = true;
            spinner?.classList.remove('hidden');
            loginBtn.disabled = true;
            try { await bootFirebase(); } catch { /* checked below */ }
            if (!googleSignInReady()) {
                spinner?.classList.add('hidden');
                loginBtn.disabled = false;
                showToast('Sign-in could not start. Check the connection.', 'error');
                return;
            }
        }

        const attempt = waitedForGoogle
            ? startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'operator' })
            : startGoogleSignIn(window.firebaseAuth, { surface: 'operator' });

        spinner?.classList.remove('hidden');
        loginBtn.disabled = true;

        try {
            const cred = await attempt;
            const user = cred?.user || window.firebaseAuth?.currentUser;
            if (!user || !isAdminEmail(user.email)) {
                try { await window.firebaseSignOut?.(window.firebaseAuth); } catch { /* ignore */ }
                applyAdminAuthedChrome(false);
                noteGoogleAccountChooserNeeded();
                showToast('That Google account is not an operator. Choose the operator account.', 'error');
                reportDevProbe('refused', user?.email);
                noteGoogleAccountChooserNeeded();
                let alreadyRetried = false;
                try { alreadyRetried = sessionStorage.getItem('ntOperatorChooserRetry') === '1'; } catch { /* retry stays available */ }
                if (!alreadyRetried) {
                    try { sessionStorage.setItem('ntOperatorChooserRetry', '1'); } catch { /* the retry still runs */ }
                    try {
                        const next = await startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'operator' });
                        if (next?.user && isAdminEmail(next.user.email)) {
                            try { sessionStorage.removeItem('ntOperatorChooserRetry'); } catch { /* ignore */ }
                            const opened = await dismissOperatorSheetAndOpenHub(next.user);
                            if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
                        }
                    } catch { /* the sheet stays open */ }
                }
                return;
            }
            const opened = await dismissOperatorSheetAndOpenHub(user);
            if (opened === 'cancelled' || opened === 'authenticator') return;
            if (!opened) showToast('This Google account is not verified for operator access.', 'error');
        } catch (error) {
            const code = error?.code || 'unknown';
            if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                // Google's account bar can report a cancel after it has already signed the operator in.
                await new Promise((resolve) => setTimeout(resolve, 600));
                const signedIn = window.firebaseAuth?.currentUser;
                if (signedIn) {
                    const opened = await dismissOperatorSheetAndOpenHub(signedIn);
                    if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
                }
                return;
            }
            if (code === 'nt/google-chooser-next' || code === 'nt/google-not-ready' || code === 'nt/redirect-stayed' || code === 'auth/network-request-failed') {
                try {
                    const cred = await startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'operator' });
                    const user = cred?.user || window.firebaseAuth?.currentUser;
                    if (user && isAdminEmail(user.email)) {
                        const opened = await dismissOperatorSheetAndOpenHub(user);
                        if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
                    }
                } catch { /* the sheet stays open */ }
                showToast('Sign-in did not finish. Check the connection.', 'error');
                return;
            }
            showToast(`Authentication Failed (${code})`, 'error');
            console.error('Guardian Login Error:', error);
        } finally {
            spinner?.classList.add('hidden');
            loginBtn.disabled = false;
        }
    });
}

/**
 * Arms the 5-tap on the About portrait. Opens the sign-in sheet only.
 * The admin island is not fetched until a verified operator session exists.
 */
function armAdminUnlock() {
    const appTitle = document.getElementById('about-story-mark');
    if (!appTitle || appTitle.dataset.adminUnlockArmed === '1') return;
    appTitle.dataset.adminUnlockArmed = '1';

    let clickCount = 0;
    let clickTimer = null;

    const onUnlockTap = async (e) => {
        // After Admin.init, its own setupLoginAccess owns subsequent unlocks.
        if (window.__ntAdminInited) return;

        e.preventDefault();
        clickCount++;
        if (clickTimer) clearTimeout(clickTimer);
        clickTimer = setTimeout(() => {
            clickCount = 0;
            paintUnlockLeft(0);
        }, 2000);

        if (clickCount < 5) {
            paintUnlockLeft(clickCount);
            return;
        }
        clickCount = 0;
        paintUnlockLeft(0);

        await unlockDevHubFromFiveTap();
    };

    appTitle.addEventListener('pointerdown', (e) => {
        if (e.button != null && e.button !== 0) return;
        pressUnlockMark(appTitle);
    });
    appTitle.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
    });
    appTitle.addEventListener('click', onUnlockTap);
}

/**
 * Boot hook for the commuter app: arm unlock only — zero admin payload.
 */
/**
 * Google sent the phone back from the operator sheet. Open that sheet at once,
 * then finish the session. An auth change on its own does not open Dev Hub.
 */
function settleOperatorRedirect() {
    if (peekAuthReturn() !== 'operator') return;
    stampAdminChrome();
    bindBridgeLoginControls();
    openLoginModal();
    bootFirebase().then(async () => {
        const result = await takeAuthRedirect();
        if (!result || result.surface !== 'operator') return;
        if (result.error || !result.user) {
            let alreadyRetried = false;
            try { alreadyRetried = sessionStorage.getItem('ntOperatorChooserRetry') === '1'; } catch { /* retry stays available */ }
            if (!alreadyRetried) {
                try { sessionStorage.setItem('ntOperatorChooserRetry', '1'); } catch { /* the retry still runs */ }
                try {
                    const cred = await startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'operator' });
                    if (cred?.user) {
                        const opened = await dismissOperatorSheetAndOpenHub(cred.user);
                        if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
                    }
                } catch { /* the sheet stays open */ }
            }
            showToast('Sign-in did not finish. Check the connection.', 'error');
            return;
        }
        const opened = await dismissOperatorSheetAndOpenHub(result.user);
        if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
        try { await window.firebaseSignOut?.(window.firebaseAuth); } catch { /* ignore */ }
        applyAdminAuthedChrome(false);
        noteGoogleAccountChooserNeeded();
        showToast('That Google account is not an operator. Choose the operator account.', 'error');
        let alreadyRetried = false;
        try { alreadyRetried = sessionStorage.getItem('ntOperatorChooserRetry') === '1'; } catch { /* retry stays available */ }
        if (alreadyRetried) return;
        try { sessionStorage.setItem('ntOperatorChooserRetry', '1'); } catch { /* the retry still runs */ }
        try {
            const next = await startGoogleSignInAfterWait(window.firebaseAuth, { surface: 'operator' });
            if (next?.user && isAdminEmail(next.user.email)) {
                try { sessionStorage.removeItem('ntOperatorChooserRetry'); } catch { /* ignore */ }
                const opened = await dismissOperatorSheetAndOpenHub(next.user);
                if (opened === true || opened === 'cancelled' || opened === 'authenticator') return;
            }
        } catch { /* the sheet stays open */ }
    }).catch(() => {
        showToast('Sign-in did not finish. Check the connection.', 'error');
    });
}

export function initAdminBridge() {
    if (typeof window === 'undefined') return;
    window.ensureAdminLoaded = ensureAdminLoaded;
    window.ntRestoreOperatorSession = restoreOperatorSession;
    window.ntOpenOperatorSignIn = () => {
        unlockDevHubFromFiveTap();
    };
    window.__ntPaintUnlockLeft = paintUnlockLeft;
    armAdminUnlock();
    settleOperatorRedirect();
}
