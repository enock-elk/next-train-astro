/**
 * App preferences (localStorage) — Settings, dual nav, appearance packs
 */
import { safeStorage } from './utils.js';
import { applyAdminAuthedChrome } from './admin-chrome.js';

export const NAV_STYLE_KEY = 'navStyle';
export const COLOUR_PACK_KEY = 'colourPack';
export const NOTIFY_PREF_KEY = 'notifyRoomActivity';
export const NOTIFY_CATEGORIES_KEY = 'ntNotifyCategories';
export const NOTIFY_CATEGORY_IDS = ['incidents', 'delays', 'community', 'nearby', 'feedback'];
const DEFAULT_NOTIFY_CATEGORIES = {
    incidents: true,
    delays: true,
    community: false,
    nearby: false,
    feedback: false,
};

export const NAV_STYLES = {
    TOP: 'top',
    BOTTOM: 'bottom',
};

/** @typedef {'classic' | 'midnight' | 'contrast' | 'signal' | 'earthy'} ColourPackId */

export const COLOUR_PACKS = {
    CLASSIC: 'classic',
    MIDNIGHT: 'midnight',
    CONTRAST: 'contrast',
    SIGNAL: 'signal',
    EARTHY: 'earthy',
};

export const COLOUR_PACK_LABELS = {
    classic: 'Classic',
    midnight: 'Midnight',
    contrast: 'High contrast',
    signal: 'Signal',
    earthy: 'Earthy',
};

/** Earthy shipped briefly as "paper". Ember was retired — map both to Earthy. */
const PACK_ALIASES = { paper: COLOUR_PACKS.EARTHY, ember: COLOUR_PACKS.EARTHY };

function normalizePack(pack) {
    const raw = String(pack || '');
    return PACK_ALIASES[raw] || raw;
}

const VALID_PACKS = new Set(Object.values(COLOUR_PACKS));

export function getNavStyle() {
    // Product: always use the bottom bar (Options opens the hub).
    return NAV_STYLES.BOTTOM;
}

export function setNavStyle(_style) {
    safeStorage.setItem(NAV_STYLE_KEY, NAV_STYLES.BOTTOM);
    applyNavChrome(NAV_STYLES.BOTTOM);
    return NAV_STYLES.BOTTOM;
}

const THEME_KEY = 'theme';

/**
 * One-shot marker from the old lab Ember default. Ember is gone; this only
 * records that the seed already ran so we do not re-touch colourPack.
 */
function seedClassicDefault() {
    if (typeof window === 'undefined') return;
    const REVERT = 'ntClassicDefaultV1';
    if (safeStorage.getItem(REVERT)) return;
    safeStorage.setItem(REVERT, '1');
}

/** Ember was removed. Persist Earthy so boot + IndexedDB restore match. */
function migrateRetiredPacks() {
    if (typeof window === 'undefined') return;
    const raw = safeStorage.getItem(COLOUR_PACK_KEY);
    if (raw !== 'ember' && raw !== 'paper') return;
    safeStorage.setItem(COLOUR_PACK_KEY, COLOUR_PACKS.EARTHY);
    safeStorage.setResilientItem?.(COLOUR_PACK_KEY, COLOUR_PACKS.EARTHY)?.catch?.(() => {});
}

function isLabRuntime() {
    try {
        if (typeof import.meta !== 'undefined' && import.meta.env?.PUBLIC_LAB_MODE === 'true') return true;
    } catch { /* ignore */ }
    if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-lab-mode') === 'true') return true;
    return false;
}

/**
 * Stamp the production pack FLAG once. Retired ember/paper names still map via
 * migrateRetiredPacks. Do not remap Earthy/Midnight/etc. when the FLAG is missing
 * after a NUKE or ITP wipe — that is what reset Classic over a chosen look.
 */
function seedProductionClassicPack() {
    if (typeof window === 'undefined' || isLabRuntime()) return;
    const FLAG = 'ntProdClassicPackV1';
    if (safeStorage.getItem(FLAG)) return;
    safeStorage.setItem(FLAG, '1');
    safeStorage.setResilientItem?.(FLAG, '1')?.catch?.(() => {});
}

/** Class-only light FOUC. Persistence waits for restoreLookPrefs / IndexedDB. */
function seedLightDefault() {
    if (typeof window === 'undefined') return;
    if (safeStorage.getItem(THEME_KEY)) return;
    if (typeof document !== 'undefined' && !document.documentElement.classList.contains('dark')) {
        document.documentElement.classList.remove('dark');
    }
}

export function getColourPack() {
    migrateRetiredPacks();
    seedClassicDefault();
    seedProductionClassicPack();
    seedLightDefault();
    const v = normalizePack(safeStorage.getItem(COLOUR_PACK_KEY));
    if (VALID_PACKS.has(v)) return v;
    return COLOUR_PACKS.CLASSIC;
}

function syncThemeColorMeta() {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        let installed = false;
        try {
            installed = window.matchMedia('(display-mode: standalone)').matches
                || window.navigator.standalone === true;
        } catch { /* browser tab */ }
        const android = /Android/i.test(window.navigator.userAgent || '');
        // The phone's own bottom bar sits under the app nav. A browser tab
        // and iOS use the header colour, which is the status band.
        const token = (android && installed) ? '--nt-chrome-nav' : '--nt-theme-meta';
        const color = getComputedStyle(root).getPropertyValue(token).trim();
        if (color) meta.setAttribute('content', color);
    }
    const scheme = document.querySelector('meta[name="color-scheme"]');
    if (scheme) scheme.setAttribute('content', root.classList.contains('dark') ? 'dark' : 'light');
}

export function syncColourPackUi(pack = getColourPack()) {
    if (typeof document === 'undefined') return;
    const label = COLOUR_PACK_LABELS[pack] || COLOUR_PACK_LABELS.classic;
    const disp = document.getElementById('settings-colour-pack-display');
    if (disp) disp.textContent = label;

    document.querySelectorAll('[data-colour-pack-option]').forEach((btn) => {
        const opt = btn.getAttribute('data-colour-pack-option');
        const active = opt === pack;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-selected', active);
    });
    if (pack === COLOUR_PACKS.MIDNIGHT || pack === COLOUR_PACKS.SIGNAL) {
        const more = document.getElementById('colour-pack-more');
        const extra = document.getElementById('colour-pack-extra');
        if (more && extra) {
            extra.hidden = false;
            more.setAttribute('aria-expanded', 'true');
        }
    }
    syncPrefsAccordionSummary(pack);
}

/** Side-nav accordion subtitle: `Earthy · Dark`. System stays labelled System. */
export function syncPrefsAccordionSummary(pack = getColourPack()) {
    if (typeof document === 'undefined') return;
    const sub = document.getElementById('prefs-accordion-sub');
    if (!sub) return;
    const packLabel = COLOUR_PACK_LABELS[pack] || COLOUR_PACK_LABELS.classic;
    const stored = getThemeMode();
    const mode = stored === 'system'
        ? 'System'
        : (document.documentElement.classList.contains('dark') ? 'Dark' : 'Light');
    sub.textContent = `${packLabel} · ${mode}`;
    paintAccountHubSummaries();
}

function paintAccountHubSummaries() {
    if (typeof document === 'undefined') return;
    const appearance = document.getElementById('account-appearance-summary');
    const sub = document.getElementById('prefs-accordion-sub');
    if (appearance && sub) {
        const parts = String(sub.textContent || '').split('·').map((part) => part.trim()).filter(Boolean);
        appearance.textContent = parts.length >= 2
            ? `${parts[1]} · ${parts[0]} colours`
            : (sub.textContent || 'System · Classic colours');
    }
    const summary = document.getElementById('account-notify-summary');
    if (!summary) return;
    const master = document.getElementById('settings-notify-checkbox');
    const hint = document.getElementById('settings-notify-hint')?.textContent || '';
    const boxes = Array.from(document.querySelectorAll('[data-notify-category]'));
    const on = boxes.filter((box) => box.checked).length;
    if (hint === 'Blocked in browser settings' || hint === 'Not supported on this device') {
        summary.textContent = hint;
    } else if (!master?.checked) {
        summary.textContent = 'Off';
    } else if (boxes.length) {
        summary.textContent = `On · ${on} of ${boxes.length} types`;
    } else {
        summary.textContent = 'On';
    }
}

export function setColourPack(pack) {
    const requested = normalizePack(pack);
    const next = VALID_PACKS.has(requested) ? requested : COLOUR_PACKS.CLASSIC;
    safeStorage.setItem(COLOUR_PACK_KEY, next);
    safeStorage.setResilientItem?.(COLOUR_PACK_KEY, next)?.catch?.(() => {});
    if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-colour-pack', next);
        requestAnimationFrame(() => syncThemeColorMeta());
        syncColourPackUi(next);
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('colourpackchange', { detail: { pack: next } }));
            if (typeof window.pushSignedInPrefs === 'function') {
                window.pushSignedInPrefs({ colourPack: next });
            }
        }
    }
    return next;
}

/**
 * Event-delegation binder so Colour Pack clicks always work
 * (survives Astro module order / partial re-inits).
 */
export function bindColourPackControls() {
    if (typeof document === 'undefined') return;
    if (window.__ntColourPackBound) {
        syncColourPackUi(getColourPack());
        return;
    }
    window.__ntColourPackBound = true;

    const onPick = (e) => {
        const more = e.target?.closest?.('#colour-pack-more');
        if (more) {
            if (!more.closest('#sidenav') && !more.closest('#colour-pack-picker')) return;
            e.preventDefault();
            e.stopPropagation();
            const extra = document.getElementById('colour-pack-extra');
            if (!extra) return;
            const open = more.getAttribute('aria-expanded') !== 'true';
            more.setAttribute('aria-expanded', open ? 'true' : 'false');
            extra.hidden = !open;
            if (typeof window.triggerHaptic === 'function') window.triggerHaptic();
            return;
        }
        const btn = e.target?.closest?.('[data-colour-pack-option]');
        if (!btn) return;
        // Ignore if control lives outside Settings
        if (!btn.closest('#sidenav') && !btn.closest('#colour-pack-picker')) return;
        e.preventDefault();
        e.stopPropagation();
        const pack = btn.getAttribute('data-colour-pack-option');
        if (!pack || !VALID_PACKS.has(pack)) return;
        const prev = getColourPack();
        setColourPack(pack);
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic();
        if (pack !== prev && typeof window.showToast === 'function') {
            window.showToast(`${COLOUR_PACK_LABELS[pack] || 'Classic'} look applied`);
        }
    };

    document.addEventListener('click', onPick, true);
    syncColourPackUi(getColourPack());
}

/** Missing or unknown stays light. System is the only mode that follows the phone. */
export function getThemeMode() {
    const raw = safeStorage.getItem(THEME_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
    return 'light';
}

export function resolveThemeDark(mode = getThemeMode()) {
    if (mode === 'system' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return mode === 'dark';
}

export function paintThemeMode(mode = getThemeMode()) {
    const stored = mode === 'dark' || mode === 'system' ? mode : 'light';
    const isDark = resolveThemeDark(stored);
    if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', isDark);
        syncThemeColorMeta();
        document.querySelectorAll('[data-account-theme]').forEach((btn) => {
            const on = btn.getAttribute('data-account-theme') === stored;
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        syncPrefsAccordionSummary();
    }
    return isDark;
}

function bindThemeModeControls() {
    if (typeof window === 'undefined' || window.__ntThemeModeBound) return;
    window.__ntThemeModeBound = true;
    document.addEventListener('click', (e) => {
        const btn = e.target?.closest?.('[data-account-theme]');
        if (!btn) return;
        e.preventDefault();
        const mode = btn.getAttribute('data-account-theme');
        if (mode !== 'light' && mode !== 'dark' && mode !== 'system') return;
        const prev = getThemeMode();
        persistTheme(mode);
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic();
        if (mode !== prev && typeof window.showToast === 'function') {
            const label = mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light';
            window.showToast(`${label} look applied`);
        }
    }, true);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onScheme = () => {
        if (getThemeMode() === 'system') paintThemeMode('system');
    };
    if (mq?.addEventListener) mq.addEventListener('change', onScheme);
    else if (mq?.addListener) mq.addListener(onScheme);
}

export function persistTheme(theme) {
    const next = theme === 'dark' || theme === 'system' ? theme : 'light';
    safeStorage.setItem(THEME_KEY, next);
    safeStorage.setResilientItem?.(THEME_KEY, next)?.catch?.(() => {});
    paintThemeMode(next);
    if (typeof window !== 'undefined' && typeof window.pushSignedInPrefs === 'function') {
        window.pushSignedInPrefs({ theme: next });
    }
    return next;
}

/** Restore theme + pack from IndexedDB after a localStorage purge. */
export async function restoreLookPrefs() {
    if (typeof window === 'undefined') return;
    try {
        const flag = await safeStorage.getResilientItem?.('ntProdClassicPackV1');
        if (flag) safeStorage.setItem('ntProdClassicPackV1', flag);
        const theme = await safeStorage.getResilientItem?.(THEME_KEY);
        const pack = await safeStorage.getResilientItem?.(COLOUR_PACK_KEY);
        if (theme === 'dark' || theme === 'light' || theme === 'system') {
            persistTheme(theme);
        } else {
            persistTheme('light');
        }
        if (pack) setColourPack(pack);
    } catch { /* ignore */ }
}

/** Check for Updates: factory Classic light. Does not replay Welcome. */
export function resetLookToClassicLight() {
    persistTheme('light');
    safeStorage.setItem(COLOUR_PACK_KEY, COLOUR_PACKS.CLASSIC);
    safeStorage.setResilientItem?.(COLOUR_PACK_KEY, COLOUR_PACKS.CLASSIC)?.catch?.(() => {});
    safeStorage.setItem('ntProdClassicPackV1', '1');
    safeStorage.setResilientItem?.('ntProdClassicPackV1', '1')?.catch?.(() => {});
    try { safeStorage.removeItem('ntClassicDefaultV1'); } catch { /* ignore */ }
    try { safeStorage.removeItem('ntLabEmberSeededV1'); } catch { /* ignore */ }
    if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('dark');
        document.documentElement.setAttribute('data-colour-pack', COLOUR_PACKS.CLASSIC);
    }
}

export function hydratePrefs() {
    if (typeof window !== 'undefined') window.ntPersistTheme = persistTheme;
    bindThemeModeControls();
    paintThemeMode(getThemeMode());
    const paintStoredPack = () => {
        applyNavChrome(getNavStyle());
        const pack = normalizePack(safeStorage.getItem(COLOUR_PACK_KEY));
        if (VALID_PACKS.has(pack) && typeof document !== 'undefined') {
            document.documentElement.setAttribute('data-colour-pack', pack);
            syncColourPackUi(pack);
        }
        syncPrefsAccordionSummary();
        syncThemeColorMeta();
    };
    paintStoredPack();
    restoreLookPrefs().then(async () => {
        try {
            const { restoreHolidaySeenPrefs } = await import('./holiday-notice.js');
            await restoreHolidaySeenPrefs();
        } catch { /* ignore */ }
        paintStoredPack();
        setColourPack(getColourPack());
        syncPrefsAccordionSummary();
        syncThemeColorMeta();
    }).catch(() => {
        setColourPack(getColourPack());
    });
    applyAdminAuthedChrome(false);
    applyReturningUserChrome();
    bindColourPackControls();
    syncNotifyUi();
    syncPrefsAccordionSummary();
}

/** Preference for official / delay / category push (FCM when VAPID configured) */
export function getNotifyPref() {
    return safeStorage.getItem(NOTIFY_PREF_KEY) === 'true';
}

export function getNotifyCategories() {
    const next = { ...DEFAULT_NOTIFY_CATEGORIES };
    try {
        const raw = safeStorage.getItem(NOTIFY_CATEGORIES_KEY);
        if (!raw) return next;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return next;
        for (const id of NOTIFY_CATEGORY_IDS) {
            if (typeof parsed[id] === 'boolean') next[id] = parsed[id];
        }
    } catch { /* defaults */ }
    return next;
}

export function setNotifyCategories(partial = {}) {
    const next = { ...getNotifyCategories() };
    for (const id of NOTIFY_CATEGORY_IDS) {
        if (typeof partial[id] === 'boolean') next[id] = partial[id];
    }
    safeStorage.setItem(NOTIFY_CATEGORIES_KEY, JSON.stringify(next));
    syncNotifyUi();
    import('./push-notify.js').then((m) => m.refreshPushSubscriptionAudience?.()).catch(() => {});
    if (typeof window !== 'undefined' && typeof window.pushSignedInPrefs === 'function') {
        window.pushSignedInPrefs({ notifyCategories: next });
    }
    return next;
}

export function syncNotifyUi(enabled = getNotifyPref()) {
    if (typeof document === 'undefined') return;
    const cb = document.getElementById('settings-notify-checkbox');
    if (cb) cb.checked = !!enabled;
    const hint = document.getElementById('settings-notify-hint');
    if (hint) {
        if (!('Notification' in window)) {
            hint.textContent = 'Not supported on this device';
        } else if (Notification.permission === 'denied') {
            hint.textContent = 'Blocked in browser settings';
        } else if (enabled && Notification.permission === 'granted') {
            hint.textContent = 'On - alerts for your routes';
        } else {
            hint.textContent = 'Official notices and confirmed delays';
        }
    }
    const types = document.getElementById('account-notify-types');
    const toggle = document.getElementById('settings-notify-toggle');
    const masterVisible = !!(toggle && !toggle.hidden && !toggle.classList.contains('hidden'));
    types?.classList.toggle('hidden', !(masterVisible && enabled));
    const cats = getNotifyCategories();
    document.querySelectorAll('[data-notify-category]').forEach((input) => {
        const id = input.getAttribute('data-notify-category');
        if (id && Object.prototype.hasOwnProperty.call(cats, id)) input.checked = !!cats[id];
        input.disabled = false;
        input.removeAttribute('aria-disabled');
        input.closest('label')?.classList.remove('opacity-50', 'cursor-not-allowed');
    });
    paintAccountHubSummaries();
}

export async function setNotifyPref(wantOn) {
    if (!wantOn) {
        try {
            const { disablePushNotifications } = await import('./push-notify.js');
            await disablePushNotifications();
        } catch {
            safeStorage.setItem(NOTIFY_PREF_KEY, 'false');
            syncNotifyUi(false);
        }
        return false;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
        safeStorage.setItem(NOTIFY_PREF_KEY, 'false');
        syncNotifyUi(false);
        return false;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
        try { perm = await Notification.requestPermission(); } catch { perm = 'denied'; }
    }
    if (perm !== 'granted') {
        safeStorage.setItem(NOTIFY_PREF_KEY, 'false');
        syncNotifyUi(false);
        if (typeof window.showToast === 'function') {
            window.showToast('Permission needed for notifications', 'error');
        }
        return false;
    }

    try {
        const { enablePushNotifications } = await import('./push-notify.js');
        const result = await enablePushNotifications();
        syncNotifyUi(true);
        if (typeof window.showToast === 'function') {
            window.showToast(result.message || 'Notifications enabled', 'success');
        }
        return true;
    } catch (e) {
        console.warn('Push enable failed', e);
        safeStorage.setItem(NOTIFY_PREF_KEY, 'true');
        syncNotifyUi(true);
        if (typeof window.showToast === 'function') {
            window.showToast('Notifications enabled - delivery may be limited', 'success');
        }
        return true;
    }
}

/**
 * Apply navigation chrome. Product is always the bottom bar
 * (Home · Plan · Map · Community · Options). Top tabs stay hidden.
 */
export function applyNavChrome(style = getNavStyle()) {
    if (typeof document === 'undefined') return;
    const isBottom = style === NAV_STYLES.BOTTOM;
    document.documentElement.setAttribute('data-nav-style', style);
    document.body?.classList.toggle('nav-bottom', isBottom);
    document.body?.classList.toggle('nav-top', !isBottom);

    const welcome = document.getElementById('welcome-modal');
    const welcomeOpen = !!(welcome && !welcome.classList.contains('hidden'));
    let deeplinkOpen = false;
    try { deeplinkOpen = !!sessionStorage.getItem('nt_deeplink_surface'); } catch { /* ignore */ }
    const inApp = (safeStorage.getItem('welcomeSeen') === 'true' || deeplinkOpen) && !welcomeOpen;
    document.documentElement.classList.toggle('nt-onboarding', !inApp);
    document.documentElement.classList.toggle('nt-in-app', inApp);

    const topTabs = document.getElementById('app-top-tabs');
    const bottomNav = document.getElementById('bottom-nav');
    if (topTabs) {
        // Product chrome is bottom-only — never flash the legacy top tab strip.
        topTabs.classList.add('hidden');
        topTabs.setAttribute('hidden', '');
        topTabs.setAttribute('aria-hidden', 'true');
    }
    if (bottomNav) {
        const immersive = document.body?.classList.contains('nt-immersive');
        const show = isBottom && inApp && !immersive;
        const wasHidden = bottomNav.classList.contains('hidden');
        bottomNav.classList.toggle('hidden', !show);
        bottomNav.setAttribute('aria-hidden', show ? 'false' : 'true');
        if (show && wasHidden) {
            bottomNav.classList.add('nt-nav-enter');
            const clearEnter = () => bottomNav.classList.remove('nt-nav-enter');
            requestAnimationFrame(() => {
                requestAnimationFrame(clearEnter);
            });
            setTimeout(clearEnter, 400);
        }
        if (show && typeof window.ntFitAppViewport === 'function') {
            requestAnimationFrame(() => {
                try { window.ntFitAppViewport(); } catch { /* ignore */ }
            });
        }
    }

    document.querySelectorAll('[data-nav-style-option]').forEach((btn) => {
        const opt = btn.getAttribute('data-nav-style-option');
        const active = opt === style;
        btn.classList.toggle('bg-blue-600', active);
        btn.classList.toggle('text-white', active);
        btn.classList.toggle('shadow-sm', active);
        btn.classList.toggle('bg-gray-100', !active);
        btn.classList.toggle('dark:bg-gray-800', !active);
        btn.classList.toggle('text-gray-700', !active);
        btn.classList.toggle('dark:text-gray-300', !active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const tab = safeStorage.getItem('activeTab') || 'next-train';
    if (typeof window !== 'undefined' && typeof window.syncBottomNavActive === 'function') {
        window.syncBottomNavActive(tab);
    }

    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('navstylechange', { detail: { style } }));
    }
}

/** Denser home chrome for returning (onboarded) users. */
export function applyReturningUserChrome() {
    if (typeof document === 'undefined') return;
    const seen = safeStorage.getItem('welcomeSeen') === 'true';
    document.body?.classList.toggle('chrome-compact', seen);
    const main = document.getElementById('main-content');
    main?.classList.toggle('chrome-compact', seen);
    if (typeof window !== 'undefined' && typeof window.fitHeaderDayLabel === 'function') {
        requestAnimationFrame(() => {
            try { window.fitHeaderDayLabel(); } catch { /* ignore */ }
        });
    }
}

/** After Welcome closes (or a share link skips it): show the in-app bottom bar. */
export function syncInAppChrome() {
    applyReturningUserChrome();
    applyNavChrome();
}

const VALID_CRM_REGIONS = new Set(['GP', 'WC', 'KZN', 'EC']);

/**
 * Telemetry truth: selected app region (not raw IP).
 * Keep GA4 user property `crm_region` + Clarity in sync whenever the user/region changes.
 */
export function syncCrmRegionAnalytics(region) {
    const code = VALID_CRM_REGIONS.has(region) ? region : null;
    if (!code || typeof window === 'undefined') return;
    try {
        if (typeof window.gtag === 'function') {
            window.gtag('set', 'user_properties', { crm_region: code });
        }
    } catch { /* ignore */ }
    try {
        if (typeof window.clarity === 'function') {
            window.clarity('set', 'crm_region', code);
        }
    } catch { /* ignore */ }
    import('./region-presence-client.js')
        .then((mod) => mod.reportSelectedRegionPresence?.(code))
        .catch(() => {});
}

if (typeof window !== 'undefined') {
    window.syncCrmRegionAnalytics = syncCrmRegionAnalytics;
    window.syncPrefsAccordionSummary = syncPrefsAccordionSummary;
    window.syncNotifyUi = syncNotifyUi;
}
