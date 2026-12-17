/**
 * iPhone finishes Google in the same window. A popup is closed by Safari,
 * the return address drops the hash, and the home board paints.
 * The return flag is a query param plus a session value, so the account
 * page or the operator sheet opens again after Google sends her back.
 * getRedirectResult runs only when that flag is set. A normal open does not call it.
 */

const KEY = 'ntAuthReturn';
const MAX_AGE_MS = 10 * 60 * 1000;

export function iosUsesRedirectSignIn(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
    return /iPhone|iPad|iPod/i.test(ua || '');
}

/** Return address with the sheet named in the query. The hash does not survive Google. */
export function authReturnUrl(href, surface) {
    const url = new URL(href, 'https://nexttrain.co.za');
    url.searchParams.set('ntAuth', surface === 'operator' ? 'operator' : 'account');
    url.hash = '';
    const search = url.searchParams.toString();
    return `${url.pathname}${search ? `?${search}` : ''}`;
}

export function rememberAuthReturn(surface) {
    const value = surface === 'operator' ? 'operator' : 'account';
    try {
        sessionStorage.setItem(KEY, JSON.stringify({ surface: value, at: Date.now() }));
    } catch { /* private mode still has the query */ }
    if (typeof location === 'undefined' || typeof history === 'undefined') return;
    try {
        history.replaceState(history.state, '', authReturnUrl(location.href, value));
    } catch { /* the session value still names the sheet */ }
}

export function peekAuthReturn() {
    try {
        const raw = JSON.parse(sessionStorage.getItem(KEY) || 'null');
        const age = Date.now() - Number(raw?.at || 0);
        if ((raw?.surface === 'operator' || raw?.surface === 'account') && age >= 0 && age < MAX_AGE_MS) {
            return raw.surface;
        }
    } catch { /* query below */ }
    try {
        const q = new URLSearchParams(location.search).get('ntAuth');
        if (q === 'operator' || q === 'account') return q;
    } catch { /* no return in progress */ }
    return '';
}

export function clearAuthReturn() {
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    if (typeof location === 'undefined' || typeof history === 'undefined') return;
    try {
        const url = new URL(location.href);
        if (!url.searchParams.has('ntAuth')) return;
        url.searchParams.delete('ntAuth');
        const search = url.searchParams.toString();
        history.replaceState(history.state, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`);
    } catch { /* ignore */ }
}

let flight = null;

export function authReturnPending() {
    return !!flight || peekAuthReturn() !== '';
}

/** One read of the Google return. Later callers share it. No flag means no read. */
export function takeAuthRedirect() {
    if (flight) return flight;
    const surface = peekAuthReturn();
    if (!surface) return Promise.resolve(null);
    if (typeof window === 'undefined' || typeof window.firebaseGetRedirectResult !== 'function' || !window.firebaseAuth) {
        return Promise.resolve(null);
    }
    flight = (async () => {
        let user = null;
        let error = null;
        let providerId = '';
        let photoURL = '';
        try {
            const cred = await window.firebaseGetRedirectResult(window.firebaseAuth);
            user = cred?.user || null;
            providerId = String(cred?.providerId || '');
            try {
                const { getAdditionalUserInfo } = await import('firebase/auth');
                const info = getAdditionalUserInfo(cred);
                providerId = providerId || String(info?.providerId || '');
                const profile = info?.profile;
                const nested = profile?.picture?.data?.url || (typeof profile?.picture === 'string' ? profile.picture : '');
                photoURL = String(nested || '').trim();
            } catch { /* the provider row still has the picture */ }
        } catch (err) {
            error = err;
        }
        clearAuthReturn();
        return { surface, user, error, providerId, photoURL };
    })();
    return flight;
}

/**
 * iPhone leaves this page for Google and comes back. Other phones keep the popup.
 * Call this in the tap, before any await.
 */
export function beginProviderSignIn(auth, provider, surface) {
    if (iosUsesRedirectSignIn() && typeof window.firebaseSignInWithRedirect === 'function') {
        rememberAuthReturn(surface === 'operator' ? 'operator' : 'account');
        return window.firebaseSignInWithRedirect(auth, provider).then(() => {
            clearAuthReturn();
            const err = new Error('Sign-in did not finish. Tap again.');
            err.code = 'nt/redirect-stayed';
            throw err;
        }, (err) => {
            clearAuthReturn();
            throw err;
        });
    }
    return window.firebaseSignInWithPopup(auth, provider);
}
