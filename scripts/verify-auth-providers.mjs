/**
 * Auth-provider defaults, client gating, RTDB scope, and admin controls.
 * Run: node scripts/verify-auth-providers.mjs
 */
import { readFileSync } from 'node:fs';
import {
    AUTH_PROVIDERS_PATH,
    DEFAULT_AUTH_PROVIDERS,
    isAuthProviderActionDisabled,
    normalizeAuthProviders,
} from '../src/lib/auth-providers.js';

const failures = [];
const ok = (condition, message) => {
    if (!condition) failures.push(message);
};

const defaults = normalizeAuthProviders(null);
ok(defaults.google === true, 'Google defaults enabled');
ok(defaults.email === true, 'email defaults enabled');
ok(defaults.facebook === false, 'Facebook defaults disabled');
ok(defaults.apple === false, 'Apple defaults disabled');
ok(DEFAULT_AUTH_PROVIDERS.facebook === false, 'exported defaults keep Facebook disabled');
ok(DEFAULT_AUTH_PROVIDERS.apple === false, 'exported defaults keep Apple disabled');

const partial = normalizeAuthProviders({ google: false, futureProvider: true });
ok(partial.google === false, 'explicit provider flags override defaults');
ok(partial.email === true && partial.facebook === false && partial.apple === false, 'missing flags use per-provider defaults');

const scoped = normalizeAuthProviders({ google: true, email: true, facebook: false });
ok(!isAuthProviderActionDisabled('google', scoped, false), 'disabled Facebook does not disable Google');
ok(!isAuthProviderActionDisabled('email', scoped, false), 'disabled Facebook does not disable email');
ok(isAuthProviderActionDisabled('facebook', scoped, false), 'disabled provider action is blocked');
ok(isAuthProviderActionDisabled('google', scoped, true), 'busy state temporarily disables enabled providers');
ok(isAuthProviderActionDisabled('facebook', scoped, true), 'busy state also disables inactive providers');
ok(isAuthProviderActionDisabled('facebook', scoped, false), 'busy cleanup does not re-enable inactive providers');

const rules = JSON.parse(readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8'));
const configRules = rules.rules?.config || {};
ok(AUTH_PROVIDERS_PATH === 'config/auth_providers', 'client reads the required RTDB path');
ok(configRules.auth_providers?.['.read'] === true, 'auth provider config is publicly readable');
ok(String(configRules.auth_providers?.['.write']).includes('enockelk@gmail.com'), 'Enock can write auth provider config');
ok(String(configRules.auth_providers?.['.write']).includes('thandeka05nxumalo@gmail.com'), 'Thandeka can write auth provider config');

const account = readFileSync(new URL('../src/lib/account.js', import.meta.url), 'utf8');
const modals = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
ok(account.includes("querySelectorAll('[data-account-provider]')"), 'provider state is scoped to provider buttons');
ok(account.includes('syncAuthProviderUi(getAuthProviders(), _accountUiBusy)'), 'busy cleanup reapplies provider configuration');
ok(account.includes("code === 'auth/operation-not-allowed'"), 'operation-not-allowed fallback remains');
for (const provider of ['google', 'email', 'facebook', 'apple']) {
    ok(modals.includes(`data-account-provider="${provider}"`), `${provider} buttons declare their provider scope`);
}
ok(modals.includes('nt-account-provider-disabled'), 'inactive provider styling is present');
ok(modals.includes('cursor: not-allowed'), 'inactive provider cursor is blocked');
ok(modals.includes('Not available yet'), 'inactive providers explain availability');
ok(modals.includes('aria-disabled="true"'), 'default inactive provider is exposed to assistive technology');

const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
for (const id of [
    'auth-providers-header',
    'auth-provider-google',
    'auth-provider-email',
    'auth-provider-facebook',
    'auth-provider-apple',
    'auth-providers-save',
]) {
    ok(admin.includes(`id="${id}"`), `System Controls exposes #${id}`);
}
ok(admin.includes('config/auth_providers.json'), 'admin reads and saves the auth provider path');
const saveStart = admin.indexOf('if (authProvidersSave)');
const saveEnd = admin.indexOf('if (schedOverrideSave', saveStart);
const saveHandler = admin.slice(saveStart, saveEnd);
ok(saveHandler.includes('apple: !!authProviderApple?.checked'), 'admin can turn Apple sign-in on');
ok(account.includes("showAccountGuestScreen('reset-sent')"), 'a reset email stays on the check-email step');
ok(account.includes('confirmAccountPasswordReset'), 'a pasted reset link can set the new password in the app');
ok(account.includes("context: screen === 'create' ? 'signup' : 'signin'"), 'creating an account asks Google for sign-up');
ok(saveHandler.includes("method: 'PATCH'"), 'admin patches provider flags without wiping unknown fields');
ok(!saveHandler.includes("method: 'PUT'"), 'admin does not replace the auth provider object');

const action = readFileSync(new URL('../src/lib/auth-action.js', import.meta.url), 'utf8');
ok(action.includes('auth/expired-action-code'), 'an expired verification link is named as expired');
ok(action.includes('auth/invalid-action-code'), 'a used verification link is handled on its own');
ok(!action.includes('expired or the link has already been used'), 'the handler does not use the hosted page\'s combined failure line');
ok(action.includes('If this link already verified your email'), 'a used link sends the person back for confirmation');
ok(account.includes('function celebrateEmailVerified'), 'a successful verify confirms with a toast');
ok(account.includes("showToast('Email verified', 'success', 4000, '', { force: true })"), 'the confirmation toast is not dropped by the toast cooldown');
ok(account.includes('emailVerifiedToastWaiting'), 'the confirmation waits until the app is on screen');
ok(account.includes('function scheduleVerifyRefresh'), 'a new password account reloads once so a finished inbox can close the card');
ok(account.includes('requestCloseAccountPane()'), 'a confirmed email leaves the verify screen');
const { emailVerifyCheckPlan } = await import('../src/lib/account.js');
const hiddenReturn = emailVerifyCheckPlan({ visibilityState: 'hidden', needsVerify: true, toastShown: false, toastWaiting: true });
ok(hiddenReturn.reload === true && hiddenReturn.celebrate === false, 'coming back still reloads while the phone says the page is hidden');
const visibleDone = emailVerifyCheckPlan({ visibilityState: 'visible', needsVerify: false, toastShown: false, toastWaiting: true });
ok(visibleDone.celebrate === true && visibleDone.reload === false, 'the confirmation toast shows once the page is visible');
const already = emailVerifyCheckPlan({ visibilityState: 'visible', needsVerify: true, toastShown: true, toastWaiting: false });
ok(already.reload === false && already.celebrate === false, 'a shown confirmation does not reload again');
ok(account.includes('ntEmailVerifyPending'), 'a return after the app was closed can still confirm verification');
ok(account.includes('Hiding the card does not use the link'), 'dismissing the verify card is not treated as using the link');

const { verifyLinkOutcome } = await import('../src/lib/auth-action.js');
const expired = verifyLinkOutcome('auth/expired-action-code', false);
ok(expired.goHome === false && expired.title === 'Link expired', 'only an expired code is called expired');
const usedSignedIn = verifyLinkOutcome('auth/invalid-action-code', true);
ok(usedSignedIn.goHome === true && usedSignedIn.verified === true, 'a used link on an already verified sign-in goes home');
const usedSignedOut = verifyLinkOutcome('auth/invalid-action-code', false);
ok(usedSignedOut.goHome === false && !/expired/i.test(usedSignedOut.copy) && !/already been used/i.test(usedSignedOut.copy), 'a used link is not described as expired or used');
const other = verifyLinkOutcome('auth/network-request-failed', true);
ok(other.title === 'Could not finish' && other.goHome === false, 'any other failure stays a failure');

if (failures.length) {
    console.error('verify-auth-providers FAILED:\n - ' + failures.join('\n - '));
    process.exit(1);
}
console.log('verify-auth-providers: ok');
