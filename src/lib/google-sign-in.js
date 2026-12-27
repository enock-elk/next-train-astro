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
 * after an await.
 *
 * The web client id is the public Firebase Google client. It is not a secret.
 */

import { beginProviderSignIn, iosUsesRedirectSignIn } from './auth-return.js';

const IN_APP_GOOGLE_ORIGINS = new Set([
    'http://localhost',
    'http://localhost:5000',
    'https://metrorail-next-train.firebaseapp.com',
    'https://nexttrain.co.za',
    'https://www.nexttrain.co.za',
    'https://lab.nexttrain.co.za',
]);

const GOOGLE_WEB_CLIENT_ID = '449872137774-10d3t24d4jfi093sv6sgfsi9n25e4p0n.apps.googleusercontent.com';

let forceAccountChooser = false;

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
    if (!IN_APP_GOOGLE_ORIGINS.has(window.location.origin)) return false;
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua)) return false;
    return /Chrome|Chromium/.test(ua) && !/Edg\/|OPR\/|SamsungBrowser/.test(ua);
}

function popupSignIn(auth) {
    const provider = new window.firebaseGoogleProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return window.firebaseSignInWithPopup(auth, provider);
}

function cancelledSignIn() {
    const err = new Error('cancelled');
    err.code = 'auth/popup-closed-by-user';
    return err;
}

function unavailableSignIn() {
    const err = new Error('in-app Google list unavailable');
    err.code = 'nt/fedcm-unavailable';
    return err;
}

function inAppSignIn(auth) {
    return new Promise((resolve, reject) => {
        if (!window.google?.accounts?.id || typeof window.firebaseSignInWithCredential !== 'function') {
            reject(unavailableSignIn());
            return;
        }
        let settled = false;
        const finish = (err, cred) => {
            if (settled) return;
            settled = true;
            if (err) reject(err);
            else resolve(cred);
        };
        window.google.accounts.id.initialize({
            client_id: GOOGLE_WEB_CLIENT_ID,
            use_fedcm_for_prompt: true,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: async (response) => {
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
                // The in-app list cannot add an account. The next tap opens the full chooser.
                forceAccountChooser = true;
                const again = new Error('If your account is not listed, tap Continue with Google again.');
                again.code = 'nt/google-chooser-next';
                finish(again);
                return;
            }
            const skipped = typeof notification?.isSkippedMoment === 'function' && notification.isSkippedMoment();
            if (skipped) finish(unavailableSignIn());
        });
    });
}

/**
 * Start Google sign-in. Call this in the tap handler before any await when
 * the popup path must run (the iPhone case, and the "choose an account" retry).
 */
export function startGoogleSignIn(auth, options = {}) {
    if (!auth || typeof window.firebaseSignInWithPopup !== 'function' || typeof window.firebaseGoogleProvider !== 'function') {
        const err = new Error('Sign-in is still loading. Try again.');
        err.code = 'nt/google-not-ready';
        return Promise.reject(err);
    }
    // iPhone drops the popup and returns to the site root, which paints the home board.
    if (iosUsesRedirectSignIn()) {
        const provider = new window.firebaseGoogleProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        return beginProviderSignIn(auth, provider, options.surface === 'operator' ? 'operator' : 'account');
    }
    if (forceAccountChooser || !canUseInAppGoogleChooser() || !window.google?.accounts?.id) {
        forceAccountChooser = false;
        return popupSignIn(auth);
    }
    return inAppSignIn(auth).catch((err) => {
        if (err?.code !== 'nt/fedcm-unavailable') throw err;
        forceAccountChooser = true;
        const again = new Error('Tap Continue with Google again to choose an account.');
        again.code = 'nt/google-chooser-next';
        throw again;
    });
}
