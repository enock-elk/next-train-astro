// --- CONFIGURATION & CONSTANTS ---

// 0. Version Control
/**
 * App version scheme: V{major}_{MM.DD}.{n}
 *
 * - major: product generation (currently 11)
 * - MM.DD: calendar date of this development session (use today's date)
 * - n: deployment counter for that date (1 = first ship that day)
 *
 * Future agents: if today's date already matches MM.DD, only increment n.
 * If the calendar date changed, set MM.DD to today and reset n to 1.
 * Keep APP_VERSION, package.json, and public/app-version.json in sync.
 * Changelog / What’s New is optional: skip both, or write only "no release notes."
 * What’s New is only important commuter info. Most versions skip a card.
 * Always add ADMIN_CHANGELOG[APP_VERSION] (System Health Build notes).
 */
export const APP_VERSION = "V11_01.02.1";

/** Public support channels (About modal, lifeboat help.html, Safe Mode). */
export const SUPPORT_EMAIL = 'admin@nexttrain.co.za';
/** Facebook profile for recovery / crash support (not the commuter WhatsApp field). */
export const SUPPORT_FACEBOOK_URL = 'https://www.facebook.com/enock.kazembe';

/** Operator emails — keep in sync with firebase-database.rules.json and nexttrain-telemetry. */
export const ADMIN_EMAILS = ['enockelk@gmail.com', 'thandeka05nxumalo@gmail.com'];

export function isAdminEmail(email) {
    return ADMIN_EMAILS.includes(String(email || '').trim().toLowerCase());
}

/** Always ends with `/` (except we normalize bare empty to `/`). Fixes `/next-train-astromanifest` joins. */
export function normalizeBase(base) {
    const raw = String(base == null || base === '' ? '/' : base).trim();
    if (raw === '/') return '/';
    return raw.endsWith('/') ? raw : `${raw}/`;
}

/** App base path (e.g. `/next-train-astro/` on GitHub Pages, `/` locally / custom domain). */
export const APP_BASE = normalizeBase(
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/'
);

/**
 * Web app manifest filename. Matches the live SPA's `/manifest.json` so cached
 * shells and bookmarks keep resolving after the cutover. Must stay in sync with
 * `manifestFilename` in astro.config.mjs — verify-url-parity.mjs asserts this.
 */
export const MANIFEST_FILENAME = 'manifest.json';

/** Prefix a root-absolute path with the Astro `base` (public assets, in-app navigations). */
export function withBase(path = '/') {
    const base = normalizeBase(APP_BASE);
    const p = String(path || '/').replace(/^\//, '');
    if (!p) return base;
    return `${base}${p}`;
}

// GUARDIAN: Set to 'true' to force an immediate hard reload on startup.
// Set to 'false' for silent background updates (Stale-While-Revalidate).
// Admin NUKE (killswitch.json) still wipes caches for online clients.
//
// This build requires the forced path. app-update.js peeks published
// app-version.json (origin + dump mirrors), defers until an active
// reachability preflight succeeds, keeps the current shell offline, installs
// the incoming worker, then reloads the same URL (no numeric ?v= hop).
export const FORCE_UPDATE_REQUIRED = true;

// --- 🛡️ GUARDIAN PHASE 5: WATERFALL DATA PIPELINE. ---
// The Data Pipeline Router automatically falls back to backups if the primary endpoint fails.

/** Timetable fallback on the live site. Deploy and schedule sync copy `public/data/` here. Not jsDelivr, and not the old SPA tree. */
export const GITHUB_SCHEDULE_CDN = "https://nexttrain.co.za/data/";

/**
 * Cache worker on our own zone. Campus networks often drop *.workers.dev
 * while nexttrain.co.za and Firebase still answer. The hostname
 * is a custom domain on the nexttrain-cache worker. workers.dev stays the fallback.
 */
export const CACHE_EDGE_URL = 'https://cache.nexttrain.co.za/';
/** Same cache worker on the public workers.dev host. Fallback only. */
export const CACHE_WORKER_DEV_URL = 'https://nexttrain-cache.enock.workers.dev/';

export const PIPELINE_SOURCES = {
    'CLOUDFLARE': {
        url: CACHE_WORKER_DEV_URL,
        useRootNode: false
    },
    'GITHUB': {
        url: GITHUB_SCHEDULE_CDN,
        useRootNode: true // Unified export payload (full-database.json)
    },
    'FIREBASE': {
        url: "https://metrorail-next-train-default-rtdb.firebaseio.com/",
        useRootNode: false
    }
};

// The preferred initial source (can be overridden remotely by Admin in logic.js)
export let PRIMARY_DATA_SOURCE = 'CLOUDFLARE';

// Legacy Reference (Safeguard until logic.js Waterfall is fully injected)
export let SCHEDULE_BASE_URL = PIPELINE_SOURCES[PRIMARY_DATA_SOURCE].url;

// Firebase fallback baseline
export const FIREBASE_BASE_URL = "https://metrorail-next-train-default-rtdb.firebaseio.com/";

// Dynamic Data (Admin Bans, Alerts, Maintenance) ALWAYS uses Firebase for real-time capability.
export const DYNAMIC_BASE_URL = "https://metrorail-next-train-default-rtdb.firebaseio.com/";

/** High-density corridors for live reports / chat / check-in pilots. */
export const PILOT_ROUTE_IDS = ['pta-pien', 'pta-mabopane', 'ct-bellv'];

/**
 * Community write bouncer (Cloudflare Worker). Empty = direct RTDB writes (lab/dev).
 * Production should set PUBLIC_COMMUNITY_WORKER_URL at build time.
 * Dev Hub FCM / scheduled-alert calls fall back to this workers.dev host when
 * Cloudflare Pages Git builds omit the public env var.
 */
export const COMMUNITY_WORKER_FALLBACK_URL = 'https://nexttrain-community.enock.workers.dev';
/** Operator suggest-a-reply. Override with PUBLIC_REPLY_WORKER_URL at build time. */
export const REPLY_WORKER_FALLBACK_URL = 'https://nexttrain-reply.enock.workers.dev';
export const REPLY_WORKER_URL = (() => {
    try {
        const fromEnv = String(import.meta.env?.PUBLIC_REPLY_WORKER_URL || '').replace(/\/$/, '');
        return fromEnv || REPLY_WORKER_FALLBACK_URL;
    } catch {
        return REPLY_WORKER_FALLBACK_URL;
    }
})();
export const COMMUNITY_WORKER_URL = (() => {
    try {
        return String(import.meta.env?.PUBLIC_COMMUNITY_WORKER_URL || '').replace(/\/$/, '');
    } catch {
        return '';
    }
})();

export const REGIONS = {
    'GP': { 
        dbNode: 'schedules/gauteng.json', 
        rootNode: 'full-database.json',
        name: 'Gauteng' 
    },
    'WC': { 
        dbNode: 'schedules/westerncape.json', 
        rootNode: 'full-database.json',
        name: 'Western Cape' 
    },
    'KZN': { 
        dbNode: 'schedules/kzn.json', 
        rootNode: 'full-database.json',
        name: 'KwaZulu-Natal' 
    },
    'EC': { 
        dbNode: 'schedules/easterncape.json', 
        rootNode: 'full-database.json',
        name: 'Eastern Cape' 
    }
};

/**
 * Parent corridor metadata for home pill, route picker, and SEO landings.
 * Labels match official line names where PRASA publishes them.
 */
export const CORRIDOR_META = {
    EAST_LINE: { label: 'Northern Corridor', region: 'GP', slug: 'gauteng-northern-corridor' },
    NORTH_LINE: { label: 'Northern Corridor', region: 'GP', slug: 'gauteng-northern-corridor' },
    SAUL_LINE: { label: 'Northern Corridor', region: 'GP', slug: 'gauteng-northern-corridor' },
    SOUTH_LINE: { label: 'Pretoria–JHB Line', region: 'GP', slug: 'gauteng-pretoria-jhb-line' },
    JHB_EAST: { label: 'Pretoria–JHB Line', region: 'GP', slug: 'gauteng-pretoria-jhb-line' },
    JHB_CORE: { label: 'Pretoria–JHB Line', region: 'GP', slug: 'gauteng-pretoria-jhb-line' },
    JHB_WEST: { label: 'JHB West Line', region: 'GP', slug: 'gauteng-jhb-west-line' },
    JHB_SOUTH: { label: 'JHB West Line', region: 'GP', slug: 'gauteng-jhb-west-line' },
    WC_CENTRAL: { label: 'Central Line', region: 'WC', slug: 'western-cape-central-line' },
    WC_NORTHERN: { label: 'Northern Line', region: 'WC', slug: 'western-cape-northern-line' },
    WC_SOUTHERN: { label: 'Southern Line', region: 'WC', slug: 'western-cape-southern-line' },
    WC_FLATS: { label: 'Cape Flats Line', region: 'WC', slug: 'western-cape-cape-flats-line' },
    WC_REGIONAL: { label: 'Malmesbury Line', region: 'WC', slug: 'western-cape-malmesbury-line' },
    KZN_NORTH: { label: 'KZN North', region: 'KZN', slug: 'kwazulu-natal-north' },
    KZN_SOUTH: { label: 'KZN South', region: 'KZN', slug: 'kwazulu-natal-south' },
    KZN_WEST: { label: 'KZN Inland', region: 'KZN', slug: 'kwazulu-natal-inland' },
    EC_CENTRAL: { label: 'Eastern Cape Central', region: 'EC', slug: 'eastern-cape-central' },
};

/** @deprecated Use CORRIDOR_META / getCorridorLabel */
export const WC_CORRIDOR_LABELS = Object.fromEntries(
    Object.entries(CORRIDOR_META).filter(([, m]) => m.region === 'WC').map(([id, m]) => [id, m.label])
);

export function getCorridorLabel(routeOrCorridorId) {
    if (!routeOrCorridorId) return '';
    if (typeof routeOrCorridorId === 'string') {
        return CORRIDOR_META[routeOrCorridorId]?.label || '';
    }
    const id = routeOrCorridorId.corridorId;
    if (!id || id === 'SPECIAL') return '';
    return CORRIDOR_META[id]?.label || '';
}

export const REGION_SEO = {
    GP: { slug: 'gauteng', title: 'Metrorail Gauteng', blurb: 'Pretoria, Johannesburg and Germiston corridor timetables for Metrorail Gauteng.' },
    WC: { slug: 'western-cape', title: 'Western Cape Metrorail', blurb: 'Cape Town Central, Northern, Southern, Cape Flats and Malmesbury line schedules.' },
    KZN: { slug: 'kwazulu-natal', title: 'KwaZulu-Natal Metrorail', blurb: 'Durban, Umlazi, Bridge City, Crossmoor and inland KZN Metrorail corridor pages.' },
    EC: { slug: 'eastern-cape', title: 'Eastern Cape Metrorail', blurb: 'East London to Berlin weekday schedules on the older yellow Metrorail trains. No Saturday or Sunday service.' },
};
export const MAX_RADIUS_KM = 6;

// SA public holidays → schedule day-type overrides (ported from SPA logic.js)
export const SPECIAL_DATES = {
    // 2026
    "01-01": "saturday", // New Year's Day
    "03-21": "saturday", // Human Rights Day
    "04-03": "saturday", // Good Friday
    "04-06": "saturday", // Family Day
    "04-27": "saturday", // Freedom Day
    "05-01": "saturday", // Workers' Day
    "06-16": "saturday", // Youth Day
    "08-09": "sunday",   // National Women's Day
    "08-10": "saturday", // Women's Day Observed
    "09-24": "saturday", // Heritage Day
    "12-16": "saturday", // Day of Reconciliation
    "12-25": "sunday",   // Christmas Day
    "12-26": "sunday"    // Day of Goodwill
};

export const HOLIDAY_NAMES = {
    "01-01": "New Year's Day",
    "03-21": "Human Rights Day",
    "04-03": "Good Friday",
    "04-06": "Family Day",
    "04-27": "Freedom Day",
    "05-01": "Workers' Day",
    "06-16": "Youth Day",
    "08-09": "National Women's Day",
    "08-10": "Women's Day Observed",
    "09-24": "Heritage Day",
    "12-16": "Day of Reconciliation",
    "12-25": "Christmas Day",
    "12-26": "Day of Goodwill"
};

// 1. Legal Text Definitions
export const LEGAL_TEXTS = {
    terms: `
        <h4 class="font-bold text-lg mb-2">1. Independent Service &amp; Disclaimer</h4>
        <p class="mb-3"><strong>Next Train</strong> is an independent, crowdsourced digital tool developed by Kazembe CodeWorks. We are <strong>not affiliated with, endorsed by, or directly associated with PRASA, Metrorail, or any government entity</strong>.</p>

        <h4 class="font-bold text-lg mb-2 mt-4">2. Schedule Accuracy &amp; Liability</h4>
        <p class="mb-3">Transit schedules, fares, and routing information presented in this app are aggregated estimations based on official timetables and commuter crowdsourcing. Because train schedules are subject to sudden delays and infrastructure changes, we do not guarantee absolute real-time accuracy. Kazembe CodeWorks cannot be held liable for any missed trains, financial losses, disciplinary actions at work, or personal damages arising from the use of this app.</p>

        <h4 class="font-bold text-lg mb-2 mt-4">3. Acceptable Use</h4>
        <p class="mb-3">Next Train is built for personal, non-commercial transit planning. Automated data scraping, reverse-engineering of our databases, or malicious interference with our cloud infrastructure is strictly prohibited.</p>
        <p class="mb-3">By using the Trip Planner and related features, you acknowledge that we may process limited service diagnostics (origin, destination, region, device id, and optional signed-in account id) to maintain reliability. This does not change the disclaimers above regarding schedule or fare accuracy.</p>
    `,
    privacy: `
        <h4 class="font-bold text-lg mb-2">1. What Information Do We Collect?</h4>
        <p class="mb-3">We respect your privacy. You can use Next Train without creating an account.</p>
        <p class="mb-3"><strong>Optional sign-in:</strong> If you create an account, Google or Facebook may act as an identity provider. We receive a name, email, and optional photo so we can keep your profile. We do not post on your behalf.</p>
        <p class="mb-3"><strong>Location Data:</strong> If you allow location, Next Train may pick the nearest station on the live board and in Trip Planner From when those fields are still empty. Coordinates stay on your device. We never transmit, track, or store your physical location on our servers.</p>
        <p class="mb-3"><strong>Service diagnostics:</strong> To keep the app fast and crash-free, we collect diagnostic data such as device type, operating system, selected region, crash logs, and a first-party device id.</p>
        <p class="mb-3">When you use Trip Planner, we may store origin, destination, region, device id, and (if you are signed in) your account id, to improve routing reliability. This is not used to market to you.</p>
        <p class="mb-3"><strong>Voluntary Information:</strong> If you use the In-App Feedback tool, you may optionally provide your email or WhatsApp number. This is used only to reply to your specific query and is never used for marketing.</p>

        <h4 class="font-bold text-lg mb-2 mt-4">2. Third-Party Tracking &amp; Cookies</h4>
        <p class="mb-3">To understand how you use the app and to keep the servers running, we use these services:</p>
        <p class="mb-3"><strong>Analytics:</strong> We use Google Analytics 4 and Microsoft Clarity to understand usage patterns (for example which routes are popular) and fix UX issues. These services may set their own cookies.</p>
        <p class="mb-3"><strong>Advertising:</strong> We use third-party ad networks to help cover server costs. These networks may use cookies to serve ads.</p>
        <p class="mb-3"><strong>Infrastructure:</strong> Our schedules and live alerts are distributed via secure, globally recognized cloud infrastructure providers.</p>

        <h4 class="font-bold text-lg mb-2 mt-4">3. Accounts</h4>
        <p class="mb-3">If you sign in, we store your display name, email, and optional photo from Google or Facebook. We also store the last time the app was open, your selected region and route, and the app version, so we can keep your profile working. We do not store GPS on the account. We do not publish to your Facebook or Google feed.</p>

        <h4 class="font-bold text-lg mb-2 mt-4">4. Your POPIA Rights (South Africa)</h4>
        <p class="mb-3">Under the Protection of Personal Information Act (POPIA), you have the right to request access to, correction of, or deletion of any personal data you have voluntarily provided to us (such as an account or a feedback email).</p>
        <p class="mb-3">To delete a commuter account: open Next Train → Options → Account → Delete account. You can also follow the steps at <a href="account-delete.html?from=account" class="text-blue-600 dark:text-blue-400 underline font-semibold">nexttrain.co.za/account-delete.html</a> or email <a href="mailto:admin@nexttrain.co.za" class="text-blue-600 dark:text-blue-400 underline font-semibold">admin@nexttrain.co.za</a> from the address on the account.</p>
        <p class="mb-3">Deleting an account closes it in the app. The public profile, live account row, push registration, and presence are removed. A restricted operator record is kept for safety, abuse, and dispute review. That record is not used to run the live app. The personal fields on that record are later removed, unless a documented hold still applies. Signing in again with the same Google or Facebook account restores the same account.</p>
    `
};

// 3. Route Definitions
export const ROUTES = {
    // ==========================================
    // 🛡️ GAUTENG ROUTES (AUTHENTIC LEGACY CONFIG)
    // ==========================================
    'special_event': { 
        id: 'special_event', 
        name: "Special Event Route", 
        corridorId: "SPECIAL",
        region: "GP",
        colorClass: "text-yellow-500", 
        isActive: false, 
        destA: 'EVENT A STATION', 
        destB: 'EVENT B STATION', 
        transferStation: null, 
        relayStation: null,
        sheetKeys: { weekday_to_a: 'event_to_a_weekday', weekday_to_b: 'event_to_b_weekday', saturday_to_a: 'event_to_a_sat', saturday_to_b: 'event_to_b_sat' } 
    },
    'pta-pien': { 
        id: 'pta-pien', 
        name: "Pretoria <-> Pienaarspoort", 
        corridorId: "EAST_LINE",
        region: "GP",
        colorClass: "text-[#937e3b]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'PIENAARSPOORT STATION', 
        transferStation: 'KOEDOESPOORT STATION', 
        relayStation: 'KOEDOESPOORT STATION', 
        sheetKeys: { weekday_to_a: 'pien_to_pta_weekday', weekday_to_b: 'pta_to_pien_weekday', saturday_to_a: 'pien_to_pta_sat', saturday_to_b: 'pta_to_pien_sat' } 
    },
    'pta-mabopane': { 
        id: 'pta-mabopane', 
        name: "Pretoria <-> Mabopane", 
        corridorId: "NORTH_LINE", 
        region: "GP",
        colorClass: "text-[#f58220]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'MABOPANE STATION', 
        transferStation: null, 
        sheetKeys: { weekday_to_a: 'mab_to_pta_weekday', weekday_to_b: 'pta_to_mab_weekday', saturday_to_a: 'mab_to_pta_sat', saturday_to_b: 'pta_to_mab_sat' } 
    },
    'mab-belle': { 
        id: 'mab-belle', 
        name: "Mabopane <-> Belle Ombre", 
        corridorId: "NORTH_LINE",
        region: "GP",
        colorClass: "text-[#f58220]", 
        isActive: true, 
        destA: 'MABOPANE STATION', 
        destB: 'BELLE OMBRE STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'belle_to_mab_weekday', 
            weekday_to_b: 'mab_to_belle_weekday', 
            saturday_to_a: 'belle_to_mab_sat', 
            saturday_to_b: 'mab_to_belle_sat' 
        } 
    },
    'pta-dewildt': { 
        id: 'pta-dewildt', 
        name: "Pretoria <-> De Wildt", 
        corridorId: "NORTH_LINE", 
        region: "GP",
        colorClass: "text-[#f58220]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'DE WILDT STATION', 
        transferStation: null, 
        relayStation: null, 
        sheetKeys: { 
            weekday_to_a: 'dewil_to_pta_weekday', 
            weekday_to_b: 'pta_to_dewil_weekday',
            saturday_to_a: 'dewil_to_pta_sat', 
            saturday_to_b: 'pta_to_dewil_sat'
        } 
    },
    'herc-koed': { 
        id: 'herc-koed', 
        name: "Hercules <-> Koedoespoort", 
        corridorId: "NORTH_LINE", 
        region: "GP",
        colorClass: "text-[#ec008c]", 
        isActive: true, 
        destA: 'HERCULES STATION', 
        destB: 'KOEDOESPOORT STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'koed_to_herc_weekday', 
            weekday_to_b: 'herc_to_koed_weekday',
            saturday_to_a: 'koed_to_herc_sat', 
            saturday_to_b: 'herc_to_koed_sat'
        } 
    },
    'pta-saul': { 
        id: 'pta-saul', 
        name: "Pretoria <-> Saulsville", 
        corridorId: "SAUL_LINE", 
        region: "GP",
        colorClass: "text-[#00b9f1]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'SAULSVILLE STATION', 
        transferStation: null, 
        sheetKeys: {
            weekday_to_a: 'saul_to_pta_weekday', 
            weekday_to_b: 'pta_to_saul_weekday',
            saturday_to_a: 'saul_to_pta_sat', 
            saturday_to_b: 'pta_to_saul_sat'
        } 
    },
    'germ-leralla': { 
        id: 'germ-leralla', 
        name: "Germiston <-> Leralla", 
        corridorId: "JHB_EAST",
        region: "GP",
        colorClass: "text-[#0071bb]", 
        isActive: true, 
        destA: 'GERMISTON STATION', 
        destB: 'LERALLA STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'lerl_to_germ_weekday', 
            weekday_to_b: 'germ_to_lerl_weekday', 
            saturday_to_a: 'lerl_to_germ_sat', 
            saturday_to_b: 'germ_to_lerl_sat' 
        } 
    },
    'germ-kwesine': { 
        id: 'germ-kwesine', 
        name: "Germiston <-> Kwesine", 
        corridorId: "JHB_EAST",
        region: "GP",
        colorClass: "text-[#ed262e]", 
        isActive: true, 
        destA: 'GERMISTON STATION', 
        destB: 'KWESINE STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'kwesi_to_germ_weekday', 
            weekday_to_b: 'germ_to_kwesi_weekday', 
            saturday_to_a: 'kwesi_to_germ_sat', 
            saturday_to_b: 'germ_to_kwesi_sat' 
        } 
    },
    'pta-irene': { 
        id: 'pta-irene', 
        name: "Pretoria <-> Irene", 
        corridorId: "SOUTH_LINE", 
        region: "GP",
        colorClass: "text-[#0071bb]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'IRENE STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'irene_to_pta_weekday', 
            weekday_to_b: 'pta_to_irene_weekday', 
            saturday_to_a: 'irene_to_pta_sat', 
            saturday_to_b: 'pta_to_irene_sat' 
        } 
    },
    'jhb-germiston': { 
        id: 'jhb-germiston', 
        name: "JHB <-> Germiston", 
        corridorId: "JHB_CORE", 
        region: "GP",
        colorClass: "text-[#ed262e]", 
        isActive: true, 
        destA: 'JOHANNESBURG STATION', 
        destB: 'GERMISTON STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'germ_to_jhb_weekday', 
            weekday_to_b: 'jhb_to_germ_weekday',
            saturday_to_a: 'germ_to_jhb_sat', 
            saturday_to_b: 'jhb_to_germ_sat'
        } 
    },
    'pta-kempton': { 
        id: 'pta-kempton', 
        name: "Pretoria <-> Kempton Park", 
        corridorId: "SOUTH_LINE", 
        region: "GP",
        colorClass: "text-[#0071bb]", 
        isActive: true, 
        destA: 'PRETORIA STATION', 
        destB: 'KEMPTON PARK STATION', 
        transferStation: null, 
        sheetKeys: {
            weekday_to_a: 'kemp_to_pta_weekday', 
            weekday_to_b: 'pta_to_kemp_weekday', 
            saturday_to_a: 'kemp_to_pta_sat', 
            saturday_to_b: 'pta_to_kemp_sat'     
        } 
    },
    'jhb-rand': { 
        id: 'jhb-rand', 
        name: "JHB <-> Randfontein", 
        corridorId: "JHB_WEST", 
        region: "GP",
        colorClass: "text-[#00a651]", 
        isActive: true, 
        destA: 'JOHANNESBURG STATION', 
        destB: 'RANDFONTEIN STATION', 
        transferStation: 'ROODEPOORT STATION', 
        relayStation: 'ROODEPOORT STATION', 
        sheetKeys: {
            weekday_to_a: 'rand_to_jhb_weekday', 
            weekday_to_b: 'jhb_to_rand_weekday',
            saturday_to_a: 'rand_to_jhb_sat', 
            saturday_to_b: 'jhb_to_rand_sat'
        } 
    },
    'jhb-soweto': { 
        id: 'jhb-soweto', 
        name: "JHB <-> Naledi", 
        corridorId: "JHB_WEST", 
        region: "GP",
        colorClass: "text-[#a9cf41]", 
        isActive: true, 
        destA: 'JOHANNESBURG STATION', 
        destB: 'NALEDI STATION', 
        transferStation: null, 
        sheetKeys: {
            weekday_to_a: 'nald_to_jhb_weekday', 
            weekday_to_b: 'jhb_to_nald_weekday',
            saturday_to_a: 'nald_to_jhb_sat', 
            saturday_to_b: 'jhb_to_nald_sat'
        } 
    },
    'jhb-midway': { 
        id: 'jhb-midway', 
        name: "JHB <-> Midway/Lenz", 
        corridorId: "JHB_SOUTH", 
        region: "GP",
        colorClass: "text-[#036630]", 
        isActive: true, 
        destA: 'JOHANNESBURG STATION', 
        destB: 'LENZ STATION', 
        transferStation: null, 
        sheetKeys: {
            weekday_to_a: 'midwy_to_jhb_weekday', 
            weekday_to_b: 'jhb_to_midwy_weekday',
            saturday_to_a: 'midwy_to_jhb_sat', 
            saturday_to_b: 'jhb_to_midwy_sat'
        } 
    },

    // ==========================================
    // 🛡️ WESTERN CAPE ROUTES (V6 EXPANSION)
    // ==========================================
    'ct-chrishani': { 
        id: 'ct-chrishani', 
        name: 'Cape Town <-> Chris Hani', 
        corridorId: 'WC_CENTRAL', 
        region: 'WC', 
        colorClass: 'text-[#00b9f3]', 
        isActive: true, 
        destA: 'CAPE TOWN STATION', 
        destB: 'CHRIS HANI STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'hani_to_ct_weekday', 
            weekday_to_b: 'ct_to_hani_weekday', 
            saturday_to_a: 'hani_to_ct_sat', 
            saturday_to_b: 'ct_to_hani_sat',
            pub_to_a: 'hani_to_ct_pub', 
            pub_to_b: 'ct_to_hani_pub' } 
    },
    'ct-kapteinsklip': { 
        id: 'ct-kapteinsklip', 
        name: 'Cape Town <-> Kapteinsklip', 
        corridorId: 'WC_CENTRAL', 
        region: 'WC', 
        colorClass: 'text-[#00b9f3]', 
        isActive: true, 
        destA: 'CAPE TOWN STATION', 
        destB: 'KAPTEINSKLIP STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'kap_to_ct_weekday', 
            weekday_to_b: 'ct_to_kap_weekday', 
            saturday_to_a: 'kap_to_ct_sat', 
            saturday_to_b: 'ct_to_kap_sat',
            pub_to_a: 'kap_to_ct_pub', 
            pub_to_b: 'ct_to_kap_pub' } 
    },
    'ct-nolu': { 
        id: 'ct-nolu', 
        name: 'Cape Town <-> Nolungile', 
        corridorId: 'WC_CENTRAL', 
        region: 'WC', 
        colorClass: 'text-[#00b9f3]', 
        isActive: true, 
        destA: 'CAPE TOWN STATION', 
        destB: 'NOLUNGILE STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'nolu_to_ct_weekday', 
            weekday_to_b: 'ct_to_nolu_weekday', 
            saturday_to_a: 'nolu_to_ct_sat', 
            saturday_to_b: 'ct_to_nolu_sat',
            pub_to_a: 'nolu_to_ct_pub', 
            pub_to_b: 'ct_to_nolu_pub' } 
    },
    'bellville-mutual': { 
        id: 'bellville-mutual', 
        name: 'Bellville <-> Mutual', 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, 
        destA: 'BELLVILLE STATION', 
        destB: 'MUTUAL STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'mutul_to_bellv_weekday', 
            weekday_to_b: 'bellv_to_mutul_weekday', 
            saturday_to_a: 'mutul_to_bellv_sat', 
            saturday_to_b: 'bellv_to_mutul_sat',
            pub_to_a: 'mutul_to_bellv_pub', 
            pub_to_b: 'bellv_to_mutul_pub' } 
    },
    'ct-simon': { 
        id: 'ct-simon', 
        name: "Cape Town <-> Simon's Town", 
        corridorId: 'WC_SOUTHERN', 
        region: 'WC', 
        colorClass: 'text-[#ee1a24]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "SIMON'S TOWN STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'simon_to_ct_weekday', 
            weekday_to_b: 'ct_to_simon_weekday', 
            saturday_to_a: 'simon_to_ct_sat', 
            saturday_to_b: 'ct_to_simon_sat',
            pub_to_a: 'simon_to_ct_pub', 
            pub_to_b: 'ct_to_simon_pub' } 
    },
    'ct-flats': { 
        id: 'ct-flats', 
        name: "Cape Town <-> Retreat", 
        corridorId: 'WC_FLATS', 
        region: 'WC', 
        colorClass: 'text-[#8f5644]', 
        isActive: true, 
        destA: 'CAPE TOWN STATION', 
        destB: "RETREAT STATION", 
        transferStation: null, 
        sheetKeys: { 
            // GUARDIAN FIX: Corrected to match Apps Script sanitized keys exactly
            weekday_to_a: 'rtret_to_ct_weekday', 
            weekday_to_b: 'ct_to_rtret_weekday', 
            saturday_to_a: 'rtret_to_ct_sat', 
            saturday_to_b: 'ct_to_rtret_sat',
            pub_to_a: 'rtret_to_ct_pub', 
            pub_to_b: 'ct_to_rtret_pub' } 
    },
    'ct-bellv': { 
        id: 'ct-bellv', 
        name: "Cape Town <-> Bellville", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "BELLVILLE STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'bellv_to_ct_weekday', 
            weekday_to_b: 'ct_to_bellv_weekday', 
            saturday_to_a: 'bellv_to_ct_sat', 
            saturday_to_b: 'ct_to_bellv_sat',
            pub_to_a: 'bellv_to_ct_pub', 
            pub_to_b: 'ct_to_bellv_pub' } 
    },
    'ct-kraai': { 
        id: 'ct-kraai', 
        name: "Cape Town <-> Kraaifontein", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "KRAAIFONTEIN STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'kraai_to_ct_weekday', 
            weekday_to_b: 'ct_to_kraai_weekday', 
            saturday_to_a: 'kraai_to_ct_sat', 
            saturday_to_b: 'ct_to_kraai_sat',
            pub_to_a: 'kraai_to_ct_pub', 
            pub_to_b: 'ct_to_kraai_pub' } 
    },
    'ct-eerst': { 
        id: 'ct-eerst', 
        name: "Cape Town <-> Eerste River", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "EERSTE RIVER STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'eerst_to_ct_weekday', 
            weekday_to_b: 'ct_to_eerst_weekday', 
            saturday_to_a: 'eerst_to_ct_sat', 
            saturday_to_b: 'ct_to_eerst_sat',
            pub_to_a: 'eerst_to_ct_pub', 
            pub_to_b: 'ct_to_eerst_pub' } 
    },
    'ct-strnd': { 
        id: 'ct-strnd', 
        name: "Cape Town <-> Strand", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "STRAND STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'strnd_to_ct_weekday', 
            weekday_to_b: 'ct_to_strnd_weekday', 
            saturday_to_a: 'strnd_to_ct_sat', 
            saturday_to_b: 'ct_to_strnd_sat',
            pub_to_a: 'strnd_to_ct_pub', 
            pub_to_b: 'ct_to_strnd_pub' } 
    },
    'eerst-dtoit': { 
        id: 'eerst-dtoit', 
        name: "Eerste River <-> Du Toit", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'EERSTE RIVER STATION', 
        destB: "DU TOIT STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'dtoit_to_eerst_weekday', 
            weekday_to_b: 'eerst_to_dtoit_weekday', 
            saturday_to_a: 'dtoit_to_eerst_sat', 
            saturday_to_b: 'eerst_to_dtoit_sat',
            pub_to_a: 'dtoit_to_eerst_pub', 
            pub_to_b: 'eerst_to_dtoit_pub' } 
    },
    'ct-well': { 
        id: 'ct-well', 
        name: "Cape Town <-> Wellington", 
        corridorId: 'WC_NORTHERN', 
        region: 'WC', 
        colorClass: 'text-[#00a650]', 
        isActive: true, // GUARDIAN: Set active due to new data in log
        destA: 'CAPE TOWN STATION', 
        destB: "WELLINGTON STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'well_to_ct_weekday', 
            weekday_to_b: 'ct_to_well_weekday', 
            saturday_to_a: 'well_to_ct_sat', 
            saturday_to_b: 'ct_to_well_sat',
            pub_to_a: 'well_to_ct_pub', 
            pub_to_b: 'ct_to_well_pub' } 
    },
    'ct-malm': { 
        id: 'ct-malm', 
        name: "Cape Town <-> Malmesbury", 
        corridorId: 'WC_REGIONAL', 
        region: 'WC', 
        colorClass: 'text-[#a6ce38]',
        isActive: true, 
        destA: 'CAPE TOWN STATION', 
        destB: "MALMESBURY STATION", 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'malm_to_ct_weekday', 
            weekday_to_b: 'ct_to_malm_weekday', 
            saturday_to_a: 'malm_to_ct_sat', 
            saturday_to_b: 'ct_to_malm_sat',
            pub_to_a: 'malm_to_ct_pub', 
            pub_to_b: 'ct_to_malm_pub' } 
    },

    // ==========================================
    // 🛡️ KWAZULU-NATAL ROUTES (V6 EXPANSION)
    // ==========================================
    'kzn-umlazi': { 
        id: 'kzn-umlazi', 
        name: 'Durban <-> Umlazi', 
        corridorId: 'KZN_SOUTH', 
        region: 'KZN', 
        colorClass: 'text-[#ee2f33]', 
        isActive: true, 
        destA: 'DURBAN YARD STATION', 
        destB: 'UMLAZI STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'umlaz_to_durbn_weekday', 
            weekday_to_b: 'durbn_to_umlaz_weekday', 
            saturday_to_a: 'umlaz_to_durbn_sat', 
            saturday_to_b: 'durbn_to_umlaz_sat' 
        } 
    },
    'kzn-bridgecity': { 
        id: 'kzn-bridgecity', 
        name: 'Berea Road <-> Bridge City', 
        corridorId: 'KZN_NORTH', 
        region: 'KZN', 
        colorClass: 'text-[#ee2f33]', 
        isActive: true, 
        destA: 'BEREA ROAD STATION', 
        destB: 'BRIDGE CITY STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'bridg_to_durbn_weekday', 
            weekday_to_b: 'durbn_to_bridg_weekday', 
            saturday_to_a: 'bridg_to_durbn_sat', 
            saturday_to_b: 'durbn_to_bridg_sat' 
        } 
    },
    'kzn-winklespruit': { 
        id: 'kzn-winklespruit', 
        name: 'Durban <-> Winklespruit', 
        corridorId: 'KZN_SOUTH', 
        region: 'KZN', 
        colorClass: 'text-[#2d88c7]', 
        isActive: true, 
        destA: 'DURBAN YARD STATION', 
        destB: 'WINKLESPRUIT STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'winkl_to_durbn_weekday', 
            weekday_to_b: 'durbn_to_winkl_weekday', 
            saturday_to_a: 'winkl_to_durbn_sat', 
            saturday_to_b: 'durbn_to_winkl_sat' 
        } 
    },
    'kzn-catoridge': { 
        id: 'kzn-catoridge', 
        name: 'Durban <-> Cato Ridge', 
        corridorId: 'KZN_WEST', 
        region: 'KZN', 
        colorClass: 'text-[#0abcf2]', 
        isActive: true, 
        destA: 'DURBAN YARD STATION', 
        destB: 'CATO RIDGE STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'cator_to_durbn_weekday', 
            weekday_to_b: 'durbn_to_cator_weekday', 
            saturday_to_a: 'cator_to_durbn_sat', 
            saturday_to_b: 'durbn_to_cator_sat' 
        } 
    },
    'kzn-pinetown': { 
        id: 'kzn-pinetown', 
        name: 'Durban <-> Pinetown', 
        corridorId: 'KZN_WEST', 
        region: 'KZN', 
        colorClass: 'text-[#6f2729]', 
        isActive: true, 
        destA: 'DURBAN YARD STATION', 
        destB: 'PINETOWN STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'pinet_to_durbn_weekday', 
            weekday_to_b: 'durbn_to_pinet_weekday', 
            saturday_to_a: 'pinet_to_durbn_sat', 
            saturday_to_b: 'durbn_to_pinet_sat' 
        } 
    },
    'kzn-crossmoor': {
        id: 'kzn-crossmoor',
        name: 'Durban <-> Crossmoor',
        corridorId: 'KZN_WEST',
        region: 'KZN',
        colorClass: 'text-[#fad561]',
        isActive: true,
        destA: 'DURBAN STATION',
        destB: 'CROSSMOOR STATION',
        transferStation: null,
        sheetKeys: {
            weekday_to_a: 'cross_to_durbn_weekday',
            weekday_to_b: 'durbn_to_cross_weekday',
            saturday_to_a: 'cross_to_durbn_sat',
            saturday_to_b: 'durbn_to_cross_sat',
        }
    },

    // ==========================================
    // 🛡️ EASTERN CAPE ROUTES (V6 EXPANSION)
    // ==========================================
    'ec-berlin': { 
        id: 'ec-berlin', 
        name: 'East London <-> Berlin', 
        corridorId: 'EC_CENTRAL', 
        region: 'EC', 
        colorClass: 'text-[#f5821f]', 
        isActive: true, 
        destA: 'EAST LONDON STATION', 
        destB: 'BERLIN STATION', 
        transferStation: null, 
        sheetKeys: { 
            weekday_to_a: 'berln_to_eastl_weekday', 
            weekday_to_b: 'eastl_to_berln_weekday', 
            saturday_to_a: 'berln_to_eastl_sat', 
            saturday_to_b: 'eastl_to_berln_sat' 
        } 
    }
};

// 4. Refresh Settings
export const REFRESH_CONFIG = { standardInterval: 20 * 60 * 1000, activeInterval: 60 * 1000, nightModeStart: 21, nightModeEnd: 4 };

// 5. Smart Pricing — PRASA Metrorail.
// Zone km bands stay the Aug 2025 distances (Z3 through 135 km). Changing them
// would reprice singles, which this phase does not do.
// Monthly Mon-Sat passes change on 1 December 2026 (PRASA phase 1).
// Singles, returns, and weeklies stay until a later phase, no earlier than 1 April 2027.
// Off-peak window 09:30–14:30 on weekdays only (no weekend / public-holiday off-peak).
export const FARE_CONFIG = {
    offPeakStart: 9.5,  // 09:30
    offPeakEnd: 14.5,   // 14:30
    /** When false, off-peak discounts apply on weekday timetables only (not Sat/Sun/holidays). */
    offPeakEveryDay: false,

    /**
     * Official travel-distance bands (inclusive max km for Z1–Z3).
     * Z1: 1–15 · Z2: 16–40 · Z3: 41–135 · Z4: >135
     */
    zone_km_max: {
        Z1: 15,
        Z2: 40,
        Z3: 135,
    },

    // Legacy single-adult peak fare lookup (keeps existing code working)
    zones: {
        "Z1": 10.00,
        "Z2": 12.00,
        "Z3": 14.00,
        "Z4": 15.00
    },

    // Detailed ticket table. Monthly amounts are the 1 December 2026 PRASA phase 1 table.
    zones_detailed: {
        "Z1": { single: 10.00, return: 20.00, weekly_mon_fri: 60.00, weekly_mon_sat: 75.00, monthly: 215.00 },
        "Z2": { single: 12.00, return: 24.00, weekly_mon_fri: 70.00, weekly_mon_sat: 80.00, monthly: 266.00 },
        "Z3": { single: 14.00, return: 28.00, weekly_mon_fri: 80.00, weekly_mon_sat: 100.00, monthly: 291.00 },
        "Z4": { single: 15.00, return: 30.00, weekly_mon_fri: 90.00, weekly_mon_sat: 120.00, monthly: 322.00 }
    },

    profiles: {
        "Adult":     { base: 1.0, offPeak: 0.6 }, // 40% off-peak (public / commuters)
        "Scholar":   { base: 0.5, offPeak: 0.5, alwaysDiscount: true }, // 50% whenever trains run
        "Pensioner": { base: 1.0, offPeak: 0.5 }, // 50% off-peak
        "Military":  { base: 1.0, offPeak: 0.5 }  // 50% off-peak (military veterans)
    },

    /** Dump `{sheet}_zone` is a confirmed long-fare ceiling for these regions. */
    confirmedFareRegions: ['GP'],
};

/** Peak uses profile.base; off-peak uses offPeak. Scholar always uses base (50%). */
export function fareMultiplierForProfile(profileName, useOffPeak) {
    const profile = FARE_CONFIG.profiles[profileName] || FARE_CONFIG.profiles.Adult;
    if (profile.alwaysDiscount) return profile.base;
    return useOffPeak ? profile.offPeak : profile.base;
}

/**
 * Listed ticket sheet. Scholar 50% is single and return only.
 * Weekly and monthly passes stay the adult price.
 * kind: 'single' | 'return' | 'pass'
 */
export function fareMultiplierForListedTicket(profileName, kind) {
    if (kind === 'pass' && profileName === 'Scholar') return 1;
    return fareMultiplierForProfile(profileName, false);
}

// 6. GHOST TRAIN PROTOCOL (Default Exclusions)
// Offline-only fallback if the Firebase exclusions tree cannot be fetched.
// Live bans belong in RTDB `exclusions/{routeId}/{trainId}` so Global State
// Monitor can see, expire, and resolve them. Do not hardcode corridor bans
// here — they stay invisible to admin and outlive any expiry the admin set.
// Day Index: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
export const DEFAULT_EXCLUSIONS = {};

/**
 * Corridors whose Saturday / public-holiday sheets are empty placeholders.
 * Hardcoded IDs only — never train numbers. Live `*_sat` times override this
 * automatically (see routeHasSaturdayTrains in saturday-service.js).
 */
export const SATURDAY_PLACEHOLDER_ROUTES = ['herc-koed', 'ec-berlin'];
/** Junctions on herc-koed that still have Saturday trains on other routes. */
export const HERC_KOED_JUNCTIONS = ['KOEDOESPOORT', 'HERCULES'];

// 7. CHANGELOG drives the in-app What's New modal (keep short: 3-5 bullets).
// Longer engineering notes live in /CHANGELOG.md (not shown to commuters).
// Badge / seen key use `id`. A version bump may skip a new card (id then lags APP_VERSION).
// The red dot lights only when this build's card is a detailed listing this phone has not opened.
//
// PUBLIC COMMUTER COPY (strict). Competitors read this list.
// Only important info: trains, holidays, fares, routes, and lasting product behaviour.
// Most versions skip a card. Do not list layout, look, About, download chrome,
// maintenance chrome, or What's New itself.
// Only obvious behaviour a commuter can tap and see in the build they have
// (board, planner, map, timetable, Options).
// Never mention: admin, Account, password, sign-in, Face ID, Dev Hub, deploy,
// workers, NUKE, analytics, SEO, Google, indexing, route landing pages, or
// app configuration.
// Never mention work that is still hidden while operators test it: Alerts /
// the bell / notices / hold-to-react, Trains near me, I'm on it, live location,
// ride sharing, community chat, route chat, points, badges.
// Never use emoji. Never use em dashes (U+2014) or en dashes (U+2013). Use a
// comma, a period, or a hyphen. Do not explain strategy or "we fixed."
// Leave every forceShow false. Never auto-open What's New over the welcome screen.
export const CHANGELOG_DATA = [
    {
        id: "V11_01.02.1",
        title: "Timetable name",
        date: "2 Jan 2027",
        forceShow: false,
        features: [
            "The header names the timetable in use, including a festive or temporary day.",
            "A next-day trip shows Tomorrow under Departure.",
            "A maintenance notice comes back after a short connection drop."
        ]
    },
    {
        id: "V11_12.31.3",
        title: "Irene on the map",
        date: "31 Dec 2026",
        forceShow: false,
        features: [
            "Irene shows on the Pretoria to Irene map."
        ]
    },
    {
        id: "V11_12.31.2",
        title: "Timetable and map",
        date: "31 Dec 2026",
        forceShow: false,
        features: [
            "A temporary timetable shows while that window is open.",
            "Scaled shows in the day list only during the festive window.",
            "Map lines and stations are easier to tap.",
            "Map cards follow the colour pack."
        ]
    },
    {
        id: "V11_12.25.16",
        title: "Regional no service",
        date: "25 Dec 2026",
        forceShow: false,
        features: [
            "A no-service notice names the region, such as Metrorail GP."
        ]
    },
    {
        id: "V11_12.25.15",
        title: "Holiday name",
        date: "25 Dec 2026",
        forceShow: false,
        features: [
            "Trip Planner names the public holiday, such as Christmas Day.",
            "The no-service notice names that holiday."
        ]
    },
    {
        id: "V11_12.25.5",
        title: "Holiday schedule",
        date: "25 Dec 2026",
        forceShow: false,
        features: [
            "A holiday with no trains says No service.",
            "The holiday notice names the Saturday Schedule or the Public Holiday Schedule when trains run.",
        ]
    },
    {
        id: "V11_12.25.4",
        title: "No service",
        date: "25 Dec 2026",
        forceShow: false,
        features: [
            "When a line has no service, the note says that for today.",
        ]
    },
    {
        id: "V11_12.24.12",
        title: "Next available day",
        date: "24 Dec 2026",
        forceShow: false,
        features: [
            "When every train has left, See next available day is part of that notice.",
            "After the last train, Show Next Train offers the next available day.",
        ]
    },
    {
        id: "V11_12.24.4",
        title: "Saturday holiday",
        date: "24 Dec 2026",
        forceShow: false,
        features: [
            "A public holiday that falls on Saturday uses the Saturday timetable.",
        ]
    },
    {
        id: "V11_12.22.2",
        title: "Festive trips",
        date: "22 Dec 2026",
        forceShow: false,
        features: [
            "Trip Planner no longer says the festive timetable is unconfirmed.",
        ]
    },
    {
        id: "V11_12.22.1",
        title: "Sunday trains",
        date: "22 Dec 2026",
        forceShow: false,
        features: [
            "A line with a Sunday timetable shows those trains on the board.",
            "The full timetable day list includes Sunday when that line has Sunday times.",
            "Trip Planner uses those Sunday times.",
        ]
    },
    {
        id: "V10_11.20.3",
        title: "Monthly fares",
        date: "20 Nov 2026",
        forceShow: false,
        features: [
            "Monthly passes are R215, R266, R291, and R322 from 1 December 2026.",
            "Pretoria to Irene timetables list the Irene stops.",
        ]
    },
    {
        id: "V10_11.01.1",
        title: "Terminus labels and fares",
        date: "1 Nov 2026",
        forceShow: false,
        features: [
            "Upcoming trains that reach the end of the line say To that terminus, such as To Pienaarspoort, instead of Direct.",
            "Trip fares round to the nearest R0.50, so an off-peak R8.4 shows as R8.5.",
        ]
    },
    {
        id: "V10_10.28.1",
        title: "Rhodesfield on the train sheet",
        date: "28 Oct 2026",
        forceShow: false,
        features: [
            "A full train sheet names Rhodesfield and Elandsfontein, instead of listing them as Kempton Park.",
        ]
    },
    {
        id: "V9_10.13.2",
        title: "Scholar passes",
        date: "13 Oct 2026",
        forceShow: false,
        features: [
            "A scholar weekly or monthly pass matches the adult price.",
            "Scholar single and return tickets stay half price.",
        ]
    },
    {
        id: "V9_09.26.1",
        title: "Special trains",
        date: "26 Sep 2026",
        forceShow: false,
        features: [
            "Special trains for the day show on the Next Train board and Trip Planner when they run.",
        ]
    },
    {
        id: "V9_09.24.4",
        title: "Holiday day line",
        date: "24 Sep 2026",
        forceShow: false,
        features: [
            "The day line shows the holiday timetable straight away.",
            "A public holiday with no trains names that day.",
            "Trip Planner names the public holiday timetable.",
            "A public holiday train sheet says Public Holidays.",
        ]
    },
    {
        id: "V9_09.20.2",
        title: "Trip fare tickets",
        date: "20 Sep 2026",
        forceShow: false,
        features: [
            "Trip fare lists Single, Return, Weekly, and Monthly. Peak time no longer shows a stray colon. Yes sits on the right.",
        ]
    },
    {
        id: "V9_09.17.14",
        title: "Ticket Prices note",
        date: "17 Sep 2026",
        forceShow: false,
        features: [
            "Ticket Prices on the board: outside Zone 1, shorter trips may cost less. Confirm at the station.",
        ]
    },
    {
        id: "V9_09.16.2",
        title: "Nolungile to Kapteinsklip",
        date: "16 Sep 2026",
        forceShow: false,
        features: [
            "Cape Town to Nolungile also follows the line through Lentegeur and Mitchell's Plain, ending at Kapteinsklip.",
        ]
    },
    {
        id: "V9_08.29.2",
        title: "Lines follow the tracks",
        date: "29 Aug 2026",
        forceShow: false,
        features: [
            "<b>Map:</b> Network Lines is a smaller list. The map stays visible while you pick a corridor.",
            "<b>Map:</b> Every corridor follows the rail in all four regions, not a straight cut between stations.",
            "<b>Map:</b> Durban to Cato Ridge runs the full way to Cato Ridge, and Cape Town to Bellville runs on the Century City line.",
        ]
    },
    {
        id: "V9_08.28.8",
        title: "Fares on the train sheet",
        date: "28 Aug 2026",
        forceShow: false,
        features: [
            "<b>Planner:</b> Tap Max. Single Fare on a full train sheet to see zone ticket prices.",
            "<b>Timetable:</b> Durban to Crossmoor weekday and Saturday columns follow the published train order.",
        ]
    },
    {
        id: "V8_08.10.1",
        title: "Cape Town Public Holidays",
        date: "10 Aug 2026",
        // Keep false unless you intentionally want What's New to auto-open once for this version.
        forceShow: false,
        features: [
            "<b>Western Cape:</b> Cape Town corridors no longer fall back to Saturday automatically on public holidays. They use dedicated holiday timetables.",
            "<b>Timetable grid:</b> Western Cape day picker is now Mon-Fri, Saturday, or Public Holiday (separate from Sat).",
            "<b>Trip Planner:</b> Travel Day for Western Cape includes a standalone Public Holiday option so holiday trips use the right trains.",
        ]
    },
    {
        id: "V8_08.04",
        title: "Next Train: System Upgrade",
        date: "04 Aug 2026",
        forceShow: false,
        features: [
            "<b>Weekend clarity:</b> Clear copy when a route has no Saturday service, with the next weekday train on the board.",
            "<b>Sunday & holidays:</b> Red “No Service” on the day chip; guide notes that holidays aren’t always Saturday schedules.",
            "<b>You're here:</b> Terminus stops use a location pin instead of plain “at this station” text.",
        ]
    },
    {
        id: "V7_05.16",
        title: "Western Cape Expansion",
        date: "16 May 2026",
        forceShow: false,
        features: [
            "<b>Cape Town is Complete:</b> Six new routes covering Central and Northern Line networks.",
            "<b>Cinematic UI:</b> Dropdowns dim the background for a cleaner native feel.",
        ]
    },
    {
        id: "V7_05.12",
        title: "KZN & EC Launch",
        date: "12 May 2026",
        forceShow: false,
        features: [
            "<b>National Expansion:</b> Now live in KwaZulu-Natal and the Eastern Cape.",
            "<b>Cross-Region Support:</b> Switch provinces from the main menu.",
        ]
    },
    {
        id: "V6_04.26",
        title: "Guardian Edition",
        date: "26 Apr 2026",
        forceShow: false,
        features: [
            "<b>Smart Weekend & Holiday Routing:</b> Planner skips to the next working train on Sundays/holidays.",
            "<b>Clearer disruptions:</b> “Line Severed” blocks show where the train terminates.",
            "<b>Sleeker Look & Feel:</b> Better time menus and less text clipping.",
        ]
    },
    {
        id: "V6_00",
        title: "Western Cape Launch",
        date: "Apr 2026",
        forceShow: false,
        features: [
            "<b>Cape Town is Here:</b> Full Western Cape schedules and offline trip planning.",
            "<b>All-New App Menu:</b> Settings, sync, and region in one side menu.",
            "<b>Better Navigation:</b> Back closes popups instead of exiting the app.",
        ]
    },
    {
        id: "V5_0",
        title: "The Timetable Update",
        date: "Mar 2026",
        forceShow: false,
        features: [
            "<b>Full Daily Timetables:</b> See the whole day like a station board.",
            "<b>Share Your Trip:</b> Send planned routes via WhatsApp in one tap.",
            "<b>Offline Memory:</b> Remembers recent searches underground.",
        ]
    },
    {
        id: "V4_0",
        title: "The Trip Planner",
        date: "Feb 2026",
        forceShow: false,
        features: [
            "<b>Smart Trip Planner:</b> Origin, destination, and transfers in one search.",
            "<b>Fare Calculator:</b> Scholar, pensioner, and off-peak discounts built in.",
        ]
    },
    {
        id: "V2_01.23",
        title: "Ticket prices",
        date: "23 Jan 2026",
        forceShow: false,
        features: [
            "<b>Prices on the route:</b> A single, a return, and the weekly and monthly passes for the line you are on.",
        ]
    },
    {
        id: "V1_12.22",
        title: "More Johannesburg lines",
        date: "22 Dec 2025",
        forceShow: false,
        features: [
            "<b>West and south:</b> Johannesburg to Randfontein, Naledi, and Midway.",
        ]
    },
    {
        id: "V1_12.18",
        title: "Germiston lines",
        date: "18 Dec 2025",
        forceShow: false,
        features: [
            "<b>Through Germiston:</b> Johannesburg to Germiston, Germiston to Leralla, and Germiston to Kwesine.",
        ]
    },
    {
        id: "V1_12.16",
        title: "Toward Johannesburg",
        date: "16 Dec 2025",
        forceShow: false,
        features: [
            "<b>Pretoria to Kempton Park:</b> The first line that reached toward Johannesburg.",
            "<b>Pretoria to Irene:</b> Added in the same week.",
        ]
    },
    {
        id: "V1_12.11",
        title: "More Pretoria lines",
        date: "11 Dec 2025",
        forceShow: false,
        features: [
            "<b>Still in Pretoria:</b> Mabopane, Belle Ombre, Hercules to Koedoespoort, and Saulsville.",
        ]
    },
    {
        id: "V1_12.08",
        title: "De Wildt",
        date: "8 Dec 2025",
        forceShow: false,
        features: [
            "<b>Pretoria to De Wildt:</b> Added so a trip toward Ga-Rankuwa had a timetable.",
        ]
    },
    {
        id: "V1_11.19",
        title: "First version",
        date: "19 Nov 2025",
        forceShow: false,
        features: [
            "<b>Metrorail App:</b> The first public version. Only Pretoria to Pienaarspoort, a local line.",
            "<b>Hand-kept times:</b> The timetable lived in a spreadsheet and was updated by hand.",
            "<b>A clear list:</b> Easier to read than a photo of the station board.",
        ]
    }
];

/** Normalize legacy spaced IDs ("V7 06.17") and HTML-bearing version strings to badge form. */
export function normalizeChangelogId(value) {
    return String(value || '')
        .split('<')[0]
        .trim()
        .replace(/\s+/g, '_');
}

export function getLatestChangelog() {
    return CHANGELOG_DATA[0] || null;
}

export function getChangelogVersionId(entry) {
    if (!entry) return '';
    if (entry.id) return normalizeChangelogId(entry.id);
    return normalizeChangelogId(entry.version);
}

/** True when What's New has a real listing for this build that this phone has not opened. */
export function changelogDotVisible(seenValue, appVersion = APP_VERSION, data = CHANGELOG_DATA) {
    const latest = Array.isArray(data) ? data[0] : null;
    if (!latest) return false;
    const lines = (Array.isArray(latest.features) ? latest.features : [])
        .map((line) => String(line).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .filter((line) => !/^no release notes\.?$/i.test(line));
    if (!lines.length) return false;
    const cardId = getChangelogVersionId(latest);
    const appId = normalizeChangelogId(appVersion);
    if (!cardId || cardId !== appId) return false;
    return normalizeChangelogId(seenValue) !== cardId;
}