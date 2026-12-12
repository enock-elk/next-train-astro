/**
 * Chrome on a registered page address shows the account list in the app.
 * The list is the browser account chooser (FedCM), started in the same turn
 * as the tap. One Tap's prompt status methods report a finished choice as a
 * cancel, so the button does not use them.
 *
 * Every other host, and iPhone, keep the Firebase popup on auth.nexttrain.co.za.
 * That popup is also started in the same turn as the tap. iOS drops a popup
 * opened after an await.
 *
 * The web client id is the public Firebase Google client. It is not a secret.
 */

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

function inAppSignIn(auth, context) {
    if (typeof navigator.credentials?.get !== 'function' || typeof window.firebaseSignInWithCredential !== 'function') {
        return Promise.reject(unavailableSignIn());
    }
    return navigator.credentials.get({
        identity: {
            context: context === 'signup' ? 'signup' : 'signin',
            providers: [{
                configURL: 'https://accounts.google.com/gsi/fedcm.json',
                clientId: GOOGLE_WEB_CLIENT_ID,
            }],
        },
        mediation: 'required',
    }).then((cred) => {
        const token = cred?.token;
        if (!token) throw cancelledSignIn();
        const googleCred = window.firebaseGoogleProvider.credential(token);
        return window.firebaseSignInWithCredential(auth, googleCred);
    }).catch((err) => {
        if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'nt/fedcm-unavailable') throw err;
        if (typeof err?.code === 'string' && err.code.startsWith('auth/')) throw err;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'AbortError') throw cancelledSignIn();
        throw unavailableSignIn();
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
    const context = options.context === 'signup' ? 'signup' : 'signin';
    if (forceAccountChooser || !canUseInAppGoogleChooser()) {
        forceAccountChooser = false;
        return popupSignIn(auth);
    }
    return inAppSignIn(auth, context).catch((err) => {
        if (err?.code !== 'nt/fedcm-unavailable') throw err;
        forceAccountChooser = true;
        const again = new Error('Tap Continue with Google again to choose an account.');
        again.code = 'nt/google-chooser-next';
        throw again;
    });
}
