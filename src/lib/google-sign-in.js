/**
 * Chrome on a registered page address shows the account list in the app.
 * That list is Google's own FedCM prompt. It stays inside the app and sends
 * a complete sign-in request.
 *
 * The raw browser credential call is not used. On a phone it can leave the
 * app and open accounts.google.com without a response_type, which Google
 * shows as Access blocked. The Firebase window is the fallback, and it
 * always sends response_type.
 *
 * The popup is started in the same turn as the tap. iOS drops a popup opened
 * after an await. When that tap is already spent, Google finishes in this
 * same window instead of asking for another tap.
 *
 * The web client id is the public Firebase Google client. It is not a secret.
 */

import { beginProviderSignIn, clearAuthReturn, iosUsesRedirectSignIn, rememberAuthReturn } from './auth-return.js';

const IN_APP_GOOGLE_ORIGINS = new Set([
    'http://localhost',
    'http://localhost:5000',
    'https://metrorail-next-train.firebaseapp.com',
    'https://nexttrain.co.za',
    'https://www.nexttrain.co.za',
    'https://lab.nexttrain.co.za',
    'https://enock-elk.github.io',
]);

const GOOGLE_WEB_CLIENT_ID = '449872137774-10d3t24d4jfi093sv6sgfsi9n25e4p0n.apps.googleusercontent.com';

let forceAccountChooser = false;
let googleButtonHandler = null;

/** Account sign-in uses Google's button so the sheet can offer another account. */
export function setGoogleButtonCredentialHandler(handler) {
    googleButtonHandler = typeof handler === 'function' ? handler : null;
}

function googleButtonTheme() {
    return document.documentElement.classList.contains('dark') ? 'outline_dark' : 'outline';
}

export function renderAccountGoogleButton(host) {
    if (!host || !canUseInAppGoogleChooser()) return false;
    if (!window.google?.accounts?.id || typeof window.google.accounts.id.renderButton !== 'function') return false;
    const width = Math.max(240, Math.min(400, Math.floor(host.clientWidth || host.parentElement?.clientWidth || 320)));
    window.google.accounts.id.initialize({
        client_id: GOOGLE_WEB_CLIENT_ID,
        callback: (response) => {
            if (typeof googleButtonHandler === 'function') googleButtonHandler(response);
        },
        use_fedcm_for_button: true,
        auto_select: false,
    });
    host.replaceChildren();
    window.google.accounts.id.renderButton(host, {
        type: 'standard',
        theme: googleButtonTheme(),
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        width,
    });
    return host.childElementCount > 0;
}

export function preloadGoogleIdentity() {
    if (typeof document === 'undefined') return;
    if (window.google?.accounts?.id || document.getElementById('nt-gsi-client')) return;
    const script = document.createElement('script');
    script.id = 'nt-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    document.head.appendChild(script);
}

/** Next tap opens the full Google account list. Used after the in-app list picked the wrong account. */
export function noteGoogleAccountChooserNeeded() {
    forceAccountChooser = true;
}

export function canUseInAppGoogleChooser() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const host = window.location.hostname;
    const local = host === 'localhost' || host === '127.0.0.1';
    if (!local && !IN_APP_GOOGLE_ORIGINS.has(window.location.origin)) return false;
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return false;
    return /Chrome|Chromium/.test(ua) && !/Edg\/|OPR\/|SamsungBrowser/.test(ua);
}

export function googleSignInReady() {
    return !!(typeof window !== 'undefined'
        && window.firebaseAuth
        && typeof window.firebaseSignInWithPopup === 'function'
        && typeof window.firebaseGoogleProvider === 'function');
}

function surfaceName(options = {}) {
    return options.surface === 'operator' ? 'operator' : 'account';
}

function cancelledSignIn() {
    const err = new Error('cancelled');
    err.code = 'auth/popup-closed-by-user';
    return err;
}

/** Closing Google must settle. A hung popup otherwise leaves the button grey. */
function watchSignInClose(auth, pending, isSettling) {
    return new Promise((resolve, reject) => {
        let done = false;
        let left = false;
        const finish = (err, cred) => {
            if (done) return;
            done = true;
            window.removeEventListener('focus', onReturn);
            window.removeEventListener('blur', onLeave);
            document.removeEventListener('visibilitychange', onVisibility);
            if (err) reject(err);
            else resolve(cred);
        };
        const onLeave = () => {
            left = true;
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') onLeave();
            else onReturn();
        };
        const onReturn = () => {
            if (document.visibilityState === 'hidden') {
                onLeave();
                return;
            }
            if (!left) return;
            window.setTimeout(() => {
                if (done) return;
                if (typeof isSettling === 'function' && isSettling()) return;
                const user = auth?.currentUser;
                if (user && !user.isAnonymous) return;
                finish(cancelledSignIn());
            }, 2000);
        };
        window.addEventListener('blur', onLeave);
        window.addEventListener('focus', onReturn);
        document.addEventListener('visibilitychange', onVisibility);
        pending.then((cred) => finish(null, cred), (err) => finish(err));
    });
}

function popupSignIn(auth) {
    const provider = new window.firebaseGoogleProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return watchSignInClose(auth, window.firebaseSignInWithPopup(auth, provider));
}

/** Same-window Google. Used when the tap can no longer open a popup. */
export function startGoogleSignInAfterWait(auth, options = {}) {
    if (!auth || typeof window.firebaseGoogleProvider !== 'function' || typeof window.firebaseSignInWithRedirect !== 'function') {
        const err = new Error('Sign-in could not start. Check the connection.');
        err.code = 'nt/google-not-ready';
        return Promise.reject(err);
    }
    const provider = new window.firebaseGoogleProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    rememberAuthReturn(surfaceName(options));
    return window.firebaseSignInWithRedirect(auth, provider).then(() => {
        clearAuthReturn();
        const err = new Error('Sign-in did not finish.');
        err.code = 'nt/redirect-stayed';
        throw err;
    }, (err) => {
        clearAuthReturn();
        throw err;
    });
}

function unavailableSignIn() {
    const err = new Error('in-app Google list unavailable');
    err.code = 'nt/fedcm-unavailable';
    return err;
}

function popupNeverOpened(err) {
    const code = err?.code || '';
    return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
}

/** Full Google chooser. A blocked popup continues in this window. */
function openFullChooser(auth, options = {}) {
    forceAccountChooser = false;
    return popupSignIn(auth).catch((err) => {
        if (!popupNeverOpened(err)) throw err;
        return startGoogleSignInAfterWait(auth, options);
    });
}

function inAppSignIn(auth) {
    return new Promise((resolve, reject) => {
        if (!window.google?.accounts?.id || typeof window.firebaseSignInWithCredential !== 'function') {
            reject(unavailableSignIn());
            return;
        }
        let settled = false;
        let left = false;
        let choosing = false;
        const finish = (err, cred) => {
            if (settled) return;
            settled = true;
            window.removeEventListener('focus', onReturn);
            window.removeEventListener('blur', onLeave);
            document.removeEventListener('visibilitychange', onVisibility);
            if (err) reject(err);
            else resolve(cred);
        };
        const onLeave = () => {
            left = true;
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') onLeave();
            else onReturn();
        };
        const onReturn = () => {
            if (document.visibilityState === 'hidden') {
                onLeave();
                return;
            }
            if (!left || settled) return;
            window.setTimeout(() => {
                if (settled || choosing) return;
                const user = auth?.currentUser;
                if (user && !user.isAnonymous) return;
                finish(cancelledSignIn());
            }, 2000);
        };
        window.addEventListener('blur', onLeave);
        window.addEventListener('focus', onReturn);
        document.addEventListener('visibilitychange', onVisibility);
        window.google.accounts.id.initialize({
            client_id: GOOGLE_WEB_CLIENT_ID,
            use_fedcm_for_prompt: true,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: async (response) => {
                choosing = true;
                const token = response?.credential;
                if (!token) {
                    finish(cancelledSignIn());
                    return;
                }
                try {
                    const googleCred = window.firebaseGoogleProvider.credential(token);
                    finish(null, await window.firebaseSignInWithCredential(auth, googleCred));
                } catch (err) {
                    finish(err);
                }
            },
        });
        window.google.accounts.id.prompt((notification) => {
            if (settled) return;
            const dismissed = typeof notification?.isDismissedMoment === 'function' && notification.isDismissedMoment();
            if (dismissed) {
                const reason = typeof notification.getDismissedReason === 'function'
                    ? notification.getDismissedReason()
                    : '';
                // A finished choice also dismisses the list. The credential callback signs them in.
                if (reason === 'credential_returned') return;
                // Closing the list returns to the sign-in screen. The other-account button opens the full chooser.
                finish(cancelledSignIn());
                return;
            }
            const skipped = typeof notification?.isSkippedMoment === 'function' && notification.isSkippedMoment();
            if (skipped) finish(unavailableSignIn());
        });
    });
}

function startGoogleSignInOnce(auth, options = {}) {
    if (!auth || typeof window.firebaseSignInWithPopup !== 'function' || typeof window.firebaseGoogleProvider !== 'function') {
        const err = new Error('Sign-in is still loading.');
        err.code = 'nt/google-not-ready';
        return Promise.reject(err);
    }
    // iPhone drops the popup and returns to the site root, which paints the home board.
    if (iosUsesRedirectSignIn()) {
        const provider = new window.firebaseGoogleProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return beginProviderSignIn(auth, provider, surfaceName(options));
    }
    if (options.chooser === 'full' || forceAccountChooser || !canUseInAppGoogleChooser() || !window.google?.accounts?.id) {
        return openFullChooser(auth, options);
    }
    return inAppSignIn(auth).catch((err) => {
        if (err?.code !== 'nt/fedcm-unavailable') throw err;
        return openFullChooser(auth, options);
    });
}

function signedInUser(auth) {
    const user = auth?.currentUser;
    return user && !user.isAnonymous ? user : null;
}

/**
 * Start Google sign-in. Call this in the tap handler before any await when
 * the popup path must run (the iPhone case, and the full account chooser).
 * Closing the in-app list returns to the sign-in screen. The full chooser
 * opens when the in-app list cannot run.
 * A blocked popup continues in this window. Closing Google settles the tap.
 */
export function startGoogleSignIn(auth, options = {}) {
    return startGoogleSignInOnce(auth, options).catch(async (err) => {
        const code = err?.code || '';
        if (code !== 'auth/network-request-failed' && code !== 'nt/redirect-stayed') throw err;
        await new Promise((resolve) => setTimeout(resolve, 700));
        const user = signedInUser(auth);
        if (user) return { user, providerId: 'google.com' };
        return startGoogleSignInAfterWait(auth, options);
    });
}
