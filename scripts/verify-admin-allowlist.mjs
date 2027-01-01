/**
 * Operator allowlist + Dev Hub must not treat anonymous Firebase as admin.
 * Run: node scripts/verify-admin-allowlist.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_EMAILS, isAdminEmail, ROUTES } from '../src/lib/config.js';
import { authReturnUrl, clearAuthReturn, iosUsesRedirectSignIn, peekAuthReturn, rememberAuthReturn } from '../src/lib/auth-return.js';
import { firebaseAuthDomain } from '../src/lib/firebase-boot.js';
import { isAuthHelperPath, rewriteAuthCookie, rewriteAuthLocation, rewriteInitConfig } from '../workers/nexttrain-auth/worker.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

ok(ADMIN_EMAILS.includes('enockelk@gmail.com'), 'Enock is an operator');
ok(ADMIN_EMAILS.includes('thandeka05nxumalo@gmail.com'), 'Thandeka is an operator');
ok(isAdminEmail('thandeka05nxumalo@gmail.com'), 'isAdminEmail accepts Thandeka');
ok(isAdminEmail('EnockElk@gmail.com'), 'isAdminEmail is case-insensitive');
ok(!isAdminEmail(''), 'empty email is not admin');
ok(!isAdminEmail(null), 'null email is not admin');
ok(!isAdminEmail(' commuter@gmail.com '), 'random email is not admin');

const adminJs = readFileSync(join(ROOT, 'public/js/admin.js'), 'utf8');
ok(adminJs.includes('isAllowlistedAdmin'), 'admin.js gates on allowlisted email');
ok(adminJs.includes('Non-admin Firebase session ignored'), 'anonymous session is ignored');
ok(adminJs.includes('stopTelemetryPolling'), '403 stops the 10s telemetry loop');
ok(adminJs.includes('applyAdminAuthedChrome(true)'), 'allowlisted admin reveals operator chrome');
ok(adminJs.includes('applyAdminAuthedChrome(false)'), 'sign-out hides operator chrome');
ok(adminJs.includes('id="exp-features-header"'), 'System Controls exposes Experimental features');
ok(adminJs.includes('id="exp-features-save"'), 'experimental features can be saved');
ok(adminJs.includes('listOperatorRoutes'), 'admin dropdowns share listOperatorRoutes');
ok(adminJs.includes('Admin.listOperatorRoutes(regionInfo.code)'), 'alert/incident/ban pickers use listOperatorRoutes');
ok(ROUTES['kzn-crossmoor']?.isActive, 'kzn-crossmoor is an active ROUTES corridor');
const kznIds = Object.values(ROUTES)
    .filter((r) => r.region === 'KZN' && r.isActive && r.id !== 'special_event')
    .map((r) => r.id);
ok(kznIds.includes('kzn-crossmoor'), 'KZN operator list includes Durban <-> Crossmoor');
ok(kznIds.includes('kzn-umlazi') && kznIds.includes('kzn-pinetown'), 'KZN operator list still has Umlazi and Pinetown');
ok(kznIds.length >= 6, `KZN should have ≥6 active corridors, got ${kznIds.length}`);

const bridge = readFileSync(join(ROOT, 'src/lib/admin-bridge.js'), 'utf8');
ok(bridge.includes('function currentAllowlistedUser()'), 'bridge has an allowlisted-session gate');
ok(bridge.includes('if (user.isAnonymous) return null'), 'bridge rejects anonymous Firebase sessions');
ok(bridge.includes('return isAdminEmail(user.email) ? user : null'), 'bridge skips login only for operators');

// Operator sign-in is Google only, and the admin island loads only after it.
ok(bridge.includes("OPERATOR_SIGN_IN_PROVIDER = 'google.com'"), 'bridge requires a Google session for operators');
ok(bridge.includes('res?.signInProvider') && bridge.includes('email_verified === true') && bridge.includes('getIdTokenResult(true)'), 'bridge reads the session provider and refreshes a stale token');
ok(bridge.includes('dismissOperatorSheetAndOpenHub'), 'a finished Google sign-in closes the operator sheet');
ok(bridge.includes("await import('./admin-island.js')"), 'bridge imports the admin island dynamically');
ok(!/^import[^;]*admin-island/m.test(bridge), 'bridge never imports the admin island statically');
ok(!/admin-changelog|reply-suggest|operator-brief|schedule-qa/.test(bridge), 'build notes, Co-Pilot, brief and QA stay out of the bridge');
ok(!bridge.includes('firebaseSignIn(') && !bridge.includes('PasswordCredential'), 'bridge has no password login');
ok(!bridge.includes('$isSimMode'), 'sim mode does not open admin without a verified session');
ok(adminJs.includes('window.__ntOperatorVerifiedUid !== user.uid'), 'admin.js treats only the verified Google session as an operator');
ok(bridge.includes('export async function restoreOperatorSession'), 'a token refresh can restore the operator already in Dev Hub');
ok(bridge.includes('window.ntRestoreOperatorSession = restoreOperatorSession'), 'Feedback can ask the bridge to restore that session');
ok(adminJs.includes('ntRestoreOperatorSession'), 'Feedback restores the signed-in operator before it asks for a sign-in');
ok(bridge.includes('Keep the current mark until this same account is checked again'), 'a token refresh does not drop the operator mark first');
ok(!adminJs.includes("getElementById('admin-password')") && !adminJs.includes('window.firebaseSignIn('), 'admin.js has no password login');
const hubModals = readFileSync(join(ROOT, 'src/components/HubModals.astro'), 'utf8');
ok(!hubModals.includes('id="admin-password"'), 'operator sheet has no password field');
{
    const loginAt = hubModals.indexOf('id="login-modal"');
    const loginBlock = hubModals.slice(loginAt, hubModals.indexOf('id="dev-modal"'));
    ok(loginBlock.includes('Operator sign-in') && loginBlock.includes('id="admin-login-btn"') && loginBlock.includes('justify-end'), 'operator sheet is a bottom sheet');
    ok(!loginBlock.includes('No password needed.') && !loginBlock.includes('Sign in with the Google account'), 'operator sheet does not explain the Google step');
}
ok(bridge.includes('startGoogleSignIn') && bridge.includes('preloadGoogleIdentity'), 'operator Google sign-in can stay in the app');
ok(!bridge.includes('window.prompt('), 'authenticator setup does not use a browser prompt');
ok(bridge.includes('Copy key') && bridge.includes('copyOperatorText'), 'authenticator setup can copy the key');
ok(bridge.includes('Scan this QR code with your authenticator app.'), 'authenticator setup starts with the QR code');
ok(bridge.includes("Can't scan the QR code? Enter this key in the app."), 'authenticator setup offers the key when the QR cannot be scanned');
ok(bridge.includes('>Next</button>') && bridge.includes('>Verify</button>'), 'authenticator setup uses Next, then Verify');
ok(bridge.includes('Save backup codes') && bridge.includes('Copy codes'), 'backup codes are shown after the authenticator is verified');
ok(bridge.includes('Time based'), 'authenticator setup says the code is time based');
ok(bridge.includes("import('./operator-qr.js')"), 'authenticator setup draws the QR only when setup opens');
ok(!bridge.includes('qrcode-generator'), 'the QR encoder stays out of the admin bridge boot chunk');
ok(bridge.includes('nt-confirm-card'), 'authenticator sheets use the confirm card');
{
    const community = readFileSync(join(ROOT, 'workers/nexttrain-community/worker.js'), 'utf8');
    ok(community.includes('body?.fresh !== true') && community.includes('reuse ? prior.secret'), 'an unfinished authenticator setup keeps the same key');
    ok(community.includes('operator_2fa_ok/') && community.includes('claims.nt2faUntil = until'), 'a passed authenticator code writes the operator session and keeps other claims');
    ok(community.includes('operatorDeviceUntil') && community.includes('rememberOperatorDevice'), 'a trusted device can skip the authenticator for the session period');
    const factor = readFileSync(join(ROOT, 'workers/operator-2fa.js'), 'utf8');
    ok(factor.includes('48 * 60 * 60 * 1000'), 'a passed authenticator code trusts the device for 48 hours');
}
ok(bridge.includes('status.data.until') && bridge.includes('operatorDeviceId'), 'Dev Hub asks for the authenticator only when this device is not still trusted');
ok(bridge.includes('Checking operator sign-in') && bridge.includes('Opening Dev Hub') && bridge.includes('Authenticating the code'), 'five taps show the current operator step');
ok(bridge.includes('data-2fa="paste"') && bridge.includes('pasteOperatorCode'), 'the authenticator field can paste a code');
ok(bridge.includes('async function unlockDevHubFromFiveTap'), 'five taps can reuse a signed-in operator session');
ok(bridge.includes('Five taps on the About page, and nothing else'), 'Dev Hub does not open without the five taps');
ok(bridge.includes("getElementById('about-story-mark')") && !bridge.includes("getElementById('app-title')"), 'the five taps sit on the About portrait');
ok(bridge.includes('left >= 4'), 'the tap count stays hidden until 3 taps are left');
ok(bridge.includes('pressUnlockMark') && bridge.includes("classList.add('is-pressed')") && bridge.includes('navigator.vibrate?.(12)'), 'every portrait tap presses in and vibrates');
ok(adminJs.includes("getElementById('about-story-mark')") && !/setupLoginAccess[\s\S]{0,500}getElementById\('app-title'\)/.test(adminJs), 'admin.js listens on the About portrait');
{
    const unlock = bridge.slice(bridge.indexOf('async function unlockDevHubFromFiveTap'), bridge.indexOf('function openLoginModal'));
    ok(unlock.includes('dismissOperatorSheetAndOpenHub') && unlock.indexOf('dismissOperatorSheetAndOpenHub') < unlock.indexOf('openLoginModal'), 'the five-tap check runs before the sign-in sheet');
}
ok(!bridge.includes('firebaseOnAuthStateChanged') || !/firebaseOnAuthStateChanged[\s\S]{0,400}openDevHubUi/.test(bridge), 'an auth change does not open Dev Hub');
const googleSignIn = readFileSync(join(ROOT, 'src/lib/google-sign-in.js'), 'utf8');
ok(googleSignIn.includes("'https://nexttrain.co.za'") && googleSignIn.includes('use_fedcm_for_prompt: true') && googleSignIn.includes('firebaseSignInWithPopup'), 'Chrome on nexttrain.co.za uses the in-app list and other hosts keep the popup');
ok(googleSignIn.includes('iosUsesRedirectSignIn') && googleSignIn.includes('beginProviderSignIn'), 'iPhone Google sign-in stays in this window');
ok(bridge.includes("surface: 'operator'") && bridge.includes('settleOperatorRedirect') && bridge.includes('takeAuthRedirect'), 'a finished operator sign-in reopens the operator sheet');
ok(bridge.includes('Sign-in did not finish. Check the connection.'), 'a dropped operator sign-in stays on the sheet');
ok(!/tap again/i.test(bridge), 'operator sign-in does not ask for another tap');
ok(!/firebaseOnAuthStateChanged[\s\S]{0,400}openDevHubUi/.test(bridge), 'an auth change does not open Dev Hub');
ok(!googleSignIn.includes('navigator.credentials') && !googleSignIn.includes('gsi/fedcm.json'), 'sign-in does not open the broken Google page');
ok(googleSignIn.includes("reason === 'credential_returned'") && !googleSignIn.includes('isNotDisplayed'), 'a finished Google choice is not read as a cancel');
ok(readFileSync(join(ROOT, 'src/lib/account.js'), 'utf8').includes('attempt = startGoogleSignIn(window.firebaseAuth, surface);'), 'account Google sign-in starts before any wait');
ok(googleSignIn.includes("prompt: 'select_account'"), 'the full Google page still lets the operator pick an account');
ok(googleSignIn.includes('use_fedcm_for_button: true') && googleSignIn.includes('renderButton'), 'Chrome account sign-in uses Google\'s button so the sheet can offer another account');
ok(googleSignIn.includes('watchSignInClose'), 'closing Google settles the sign-in tap');
ok(!googleSignIn.includes('tap Continue with Google again'), 'Google sign-in does not ask for another tap');
{
    const account = readFileSync(join(ROOT, 'src/lib/account.js'), 'utf8');
    const facebook = account.slice(account.indexOf('export async function signInWithFacebook'), account.indexOf('function deletionRequestDraft'));
    ok(facebook.indexOf('beginProviderSignIn') !== -1 && facebook.indexOf('beginProviderSignIn') < facebook.indexOf('await waitForFirebase'), 'Facebook sign-in starts before any wait');
    ok(account.includes("surface: 'account'") && account.includes('settleAccountRedirect'), 'a finished account sign-in reopens Account');
    const boot = readFileSync(join(ROOT, 'src/lib/firebase-boot.js'), 'utf8');
    ok(boot.includes('signInWithRedirect') && boot.includes('getRedirectResult') && boot.includes('window.firebaseGetRedirectResult'), 'Firebase can finish a same-window sign-in');
    ok(firebaseAuthDomain('nexttrain.co.za') === 'nexttrain.co.za', 'nexttrain.co.za finishes Google on its own host');
    ok(firebaseAuthDomain('lab.nexttrain.co.za') === 'auth.nexttrain.co.za' && firebaseAuthDomain('localhost') === 'auth.nexttrain.co.za', 'other hosts keep the Firebase auth host');
    ok(isAuthHelperPath('/__/auth/handler') && isAuthHelperPath('/__/auth/iframe') && isAuthHelperPath('/__/firebase/init.json'), 'the auth helper paths stay on the app host');
    ok(!isAuthHelperPath('/__/auth') && !isAuthHelperPath('/index.html'), 'the auth helper does not take over the app');
    ok(rewriteAuthLocation('https://metrorail-next-train.firebaseapp.com/__/auth/handler?x=1', 'https://nexttrain.co.za') === 'https://nexttrain.co.za/__/auth/handler?x=1', 'a helper redirect stays on nexttrain.co.za');
    ok(rewriteAuthLocation('https://accounts.google.com/o/oauth2/auth', 'https://nexttrain.co.za') === 'https://accounts.google.com/o/oauth2/auth', 'the Google redirect is left alone');
    ok(rewriteAuthCookie('sid=1; Domain=auth.nexttrain.co.za; Path=/; Secure') === 'sid=1; Path=/; Secure', 'a helper cookie is kept on the app host');
    ok(rewriteInitConfig({ authDomain: 'metrorail-next-train.firebaseapp.com', apiKey: 'k' }, 'nexttrain.co.za').authDomain === 'nexttrain.co.za', 'the helper config names the app host');
    const authWorker = readFileSync(join(ROOT, 'workers/nexttrain-auth/wrangler.jsonc'), 'utf8');
    ok(authWorker.includes('nexttrain.co.za/__/auth/*') && authWorker.includes('nexttrain.co.za/__/firebase/init.json'), 'the auth worker is routed on the live host');
    const astro = readFileSync(join(ROOT, 'astro.config.mjs'), 'utf8');
    ok(astro.includes('/^\\/_/'), 'the service worker leaves the auth helper on the network');
    const shield = readFileSync(join(ROOT, 'src/lib/ui.js'), 'utf8');
    ok(shield.includes('"auth/network-request-failed"'), 'a failed sign-in does not reload the home board');
    ok(authReturnUrl('https://nexttrain.co.za/#login', 'operator') === '/?ntAuth=operator', 'operator return drops the hash and names the sheet');
    ok(authReturnUrl('https://nexttrain.co.za/?pack=midnight#account', 'account') === '/?pack=midnight&ntAuth=account', 'account return keeps the other query');
    const store = new Map();
    globalThis.sessionStorage = {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
    };
    globalThis.location = new URL('https://nexttrain.co.za/#login');
    globalThis.history = {
        state: null,
        replaceState(_state, _title, next) {
            globalThis.location = new URL(next, 'https://nexttrain.co.za');
        },
    };
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15';
    const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile';
    ok(iosUsesRedirectSignIn(iphone), 'an iPhone uses the same-window sign-in');
    rememberAuthReturn('operator');
    ok(peekAuthReturn() === 'operator', 'the operator return is remembered');
    ok(String(globalThis.location.search).includes('ntAuth=operator') && globalThis.location.hash === '', 'the live address drops the hash');
    clearAuthReturn();
    ok(peekAuthReturn() === '' && !String(globalThis.location.search).includes('ntAuth='), 'the return flag is cleared after it is used');
    ok(!iosUsesRedirectSignIn(android), 'Android keeps the popup');
}
{
    const { readdirSync } = await import('node:fs');
    const srcFiles = [];
    const walk = (dir) => {
        for (const ent of readdirSync(dir, { withFileTypes: true })) {
            const p = join(dir, ent.name);
            if (ent.isDirectory()) walk(p);
            else if (/\.(js|astro|ts)$/.test(ent.name)) srcFiles.push(p);
        }
    };
    walk(join(ROOT, 'src'));
    const importers = srcFiles.filter((p) => readFileSync(p, 'utf8').includes('admin-island'));
    ok(importers.some((p) => p.endsWith('admin-bridge.js')) && importers.every((p) => /admin-(bridge|island)\.js$/.test(p)), 'only admin-bridge.js imports the admin island');
}

const rules = readFileSync(join(ROOT, 'firebase-database.rules.json'), 'utf8');
const operatorPair = "auth.token.email === 'enockelk@gmail.com' || auth.token.email === 'thandeka05nxumalo@gmail.com'";
const gatedPair = `((${operatorPair}) && auth.token.firebase.sign_in_provider === 'google.com' && auth.token.email_verified === true && (auth.token.nt2faUntil > now || root.child('operator_2fa_ok').child(auth.uid).child('until').val() > now))`;
const pairCount = rules.split(operatorPair).length - 1;
ok(pairCount > 0 && pairCount === rules.split(gatedPair).length - 1, `every operator rule needs a Google session (${rules.split(gatedPair).length - 1}/${pairCount})`);
ok((rules.match(/enockelk@gmail\.com/g) || []).length === pairCount, 'no operator email clause outside the gated pair');

for (const name of ['nexttrain-community', 'nexttrain-reply', 'nexttrain-telemetry']) {
    const src = readFileSync(join(ROOT, `workers/${name}/worker.js`), 'utf8');
    ok(src.includes('function operatorSessionOk(env, idToken)') && src.includes("session.provider === 'google.com' && session.emailVerified"), `${name} checks the session provider`);
    ok((src.match(/operatorSessionOk\(env, (idToken|token)\)/g) || []).length >= 1, `${name} applies the provider check to operators`);
    const helpers = src.slice(src.indexOf('function idTokenSession(idToken)'), src.indexOf('\n}\n', src.indexOf('function operatorSessionOk(env, idToken)')) + 3);
    const { operatorSecondFactorOk } = await import('../workers/operator-2fa.js');
    const sessionOk = new Function('operatorSecondFactorOk', `${helpers}\nreturn operatorSessionOk;`)(operatorSecondFactorOk);
    const fakeToken = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;
    const until = Date.now() + 60_000;
    const google = fakeToken({ email_verified: true, nt2faUntil: until, firebase: { sign_in_provider: 'google.com' } });
    const googleOnly = fakeToken({ email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    const password = fakeToken({ email_verified: true, nt2faUntil: until, firebase: { sign_in_provider: 'password' } });
    const unverified = fakeToken({ email_verified: false, nt2faUntil: until, firebase: { sign_in_provider: 'google.com' } });
    ok(sessionOk({}, google) && sessionOk({ OPERATOR_SIGN_IN: 'google' }, google), `${name} accepts a verified Google session with a current authenticator check`);
    ok(!sessionOk({}, googleOnly), `${name} refuses a Google session that has not passed the authenticator`);
    ok(!sessionOk({}, password) && !sessionOk({ OPERATOR_SIGN_IN: 'google' }, password), `${name} refuses a password session by default`);
    ok(!sessionOk({}, unverified) && !sessionOk({}, 'not-a-jwt'), `${name} refuses an unverified or malformed token`);
    ok(sessionOk({ OPERATOR_SIGN_IN: 'any' }, password), `${name} OPERATOR_SIGN_IN=any keeps the rollout escape hatch`);
    ok(!sessionOk({ OPERATOR_SIGN_IN: 'any' }, fakeToken({ email_verified: true, firebase: { sign_in_provider: 'password' } })), `${name} still needs the authenticator when the Google check is relaxed`);
    const wrangler = readFileSync(join(ROOT, `workers/${name}/wrangler.jsonc`), 'utf8');
    ok(/"OPERATOR_SIGN_IN":\s*"(any|google)"/.test(wrangler), `${name} declares OPERATOR_SIGN_IN`);
}
{
    const community = readFileSync(join(ROOT, 'workers/nexttrain-community/worker.js'), 'utf8');
    ok(!community.includes("ADMIN_EMAILS.has(String(user.email || '').trim().toLowerCase())"), 'community worker operator checks go through isOperator');
}

{
    const { existsSync, readdirSync } = await import('node:fs');
    const astroDir = join(ROOT, 'dist/_astro');
    if (existsSync(astroDir)) {
        const bridgeChunks = readdirSync(astroDir).filter((f) => /^admin-bridge\..*\.js$/.test(f));
        for (const f of bridgeChunks) {
            const js = readFileSync(join(astroDir, f), 'utf8');
            ok(!js.includes('ntReplySuggest') && !js.includes('adminBuildSnapshot') && !js.includes('"V10_12.'), `built ${f} carries no admin island code or build notes`);
        }
    }
}

const worker = readFileSync(join(ROOT, 'workers/nexttrain-telemetry/worker.js'), 'utf8');
ok(worker.includes('thandeka05nxumalo@gmail.com'), 'telemetry worker still allowlists Thandeka');

const replyWorker = readFileSync(join(ROOT, 'workers/nexttrain-reply/worker.js'), 'utf8');
ok(replyWorker.includes('thandeka05nxumalo@gmail.com'), 'reply worker still allowlists Thandeka');
ok(replyWorker.includes('enockelk@gmail.com'), 'reply worker still allowlists Enock');

if (failures.length) {
    console.error('verify-admin-allowlist FAILED:\n - ' + failures.join('\n - '));
    process.exit(1);
}
console.log('verify-admin-allowlist: ok');
