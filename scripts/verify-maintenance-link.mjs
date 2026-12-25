/**
 * Maintenance strip stays optional-link only. A Next Train URL is in-app.
 * Any other http(s) URL is outbound. javascript: and data: are dropped.
 * Run: node scripts/verify-maintenance-link.mjs
 */
import { readFileSync } from 'node:fs';

const ui = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
const hub = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');

function assert(cond, msg) {
    if (!cond) {
        console.error(`FAIL: ${msg}`);
        process.exitCode = 1;
    } else {
        console.log(`ok: ${msg}`);
    }
}

const NEXT_TRAIN_LINK_HOSTS = new Set([
    'nexttrain.co.za',
    'www.nexttrain.co.za',
    'lab.nexttrain.co.za',
]);

function normalizeMaintenanceUrl(raw, base = 'https://nexttrain.co.za/') {
    let text = String(raw || '').trim();
    if (!text) return '';
    if (text.startsWith('/') && !text.startsWith('//')) return text;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) text = `https://${text}`;
    try {
        const parsed = new URL(text, base);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return parsed.href;
    } catch {
        return '';
    }
}

function isNextTrainMaintenanceUrl(raw, hostname = 'nexttrain.co.za') {
    const href = normalizeMaintenanceUrl(raw);
    if (!href) return false;
    if (href.startsWith('/') && !href.startsWith('//')) return true;
    try {
        const parsed = new URL(href);
        const host = parsed.hostname.toLowerCase();
        if (NEXT_TRAIN_LINK_HOSTS.has(host) || host.endsWith('.nexttrain.co.za')) return true;
        if (host && host === String(hostname || '').toLowerCase()) return true;
        return false;
    } catch {
        return false;
    }
}

assert(ui.includes('export function normalizeMaintenanceUrl'), 'client normalizes a maintenance link');
assert(ui.includes('export function isNextTrainMaintenanceUrl'), 'client tells Next Train links from outbound links');
assert(ui.includes('url: normalizeMaintenanceUrl(it.url || it.link)'), 'multi-item banners keep an optional url');
assert(ui.includes('nt-maint-has-link'), 'a linked strip is marked clickable');
assert(ui.includes("showRedirectModal(href, 'You are about to leave Next Train.')"), 'outbound maintenance links use the leave-app sheet');
assert(ui.includes('window.location.assign(target)'), 'a Next Train maintenance link loads that page');
assert(ui.includes("banner.setAttribute('role', 'status')"), 'a strip with no link stays a status notice');

assert(admin.includes('id="maint-url"'), 'admin can load a URL on a maintenance banner');
assert(admin.includes('id="maint-url-header"') && admin.includes('id="maint-url-body" class="hidden'), 'Optional URL starts as a closed accordion');
assert(admin.includes('setMaintUrlAccordion(false)'), 'Optional URL closes again after reset or edit');
assert(ui.includes('it.url || it.link'), 'an older link field still paints a clickable strip');
assert(ui.includes('maintData.url || maintData.link'), 'a flat legacy payload can still carry a link');
assert(admin.includes('if (itemUrl) entry.url = itemUrl'), 'saved banners keep the optional url');
assert(admin.includes('if (maintUrl) maintUrl.value = it.url || \'\''), 'editing a banner restores its url');
assert(admin.includes('Enter a valid http or https link.'), 'admin rejects a bad maintenance link');

assert(css.includes('pointer-events: none'), 'an unlinked maintenance strip stays untappable');
assert(/#maintenance-banner\.nt-maint-has-link[\s\S]{0,180}pointer-events:\s*auto/.test(css), 'a linked strip can be tapped');
assert(css.includes('text-decoration: underline'), 'a linked strip underlines the notice');
assert(css.includes('.nt-maint-link-mark'), 'a linked strip shows a small chevron');
assert(/#maintenance-banner,[\s\S]{0,420}padding:\s*0\.45rem 0\.85rem/.test(css), 'maintenance strip padding stays the same');

assert(hub.includes('id="redirect-modal"'), 'leave-app confirm sheet is still on the app shell');
assert(hub.includes('Leave app?'), 'leave-app confirm keeps the same sheet');

assert(normalizeMaintenanceUrl('') === '', 'empty link stays empty');
assert(normalizeMaintenanceUrl('javascript:alert(1)') === '', 'javascript links are dropped');
assert(normalizeMaintenanceUrl('data:text/html,hi') === '', 'data links are dropped');
assert(normalizeMaintenanceUrl('/guide') === '/guide', 'an in-app path stays a Next Train link');
assert(isNextTrainMaintenanceUrl('/guide'), 'an in-app path loads at once');
assert(isNextTrainMaintenanceUrl('https://nexttrain.co.za/guide'), 'nexttrain.co.za is a Next Train link');
assert(isNextTrainMaintenanceUrl('https://www.nexttrain.co.za/map'), 'www.nexttrain.co.za is a Next Train link');
assert(isNextTrainMaintenanceUrl('https://lab.nexttrain.co.za/'), 'lab.nexttrain.co.za is a Next Train link');
assert(isNextTrainMaintenanceUrl('nexttrain.co.za/guide'), 'a host without a scheme still counts as Next Train');
assert(!isNextTrainMaintenanceUrl('https://www.prasa.com/'), 'an outside site is outbound');
assert(!isNextTrainMaintenanceUrl('https://example.com/nexttrain.co.za'), 'a path that only mentions Next Train is outbound');
assert(normalizeMaintenanceUrl('https://www.prasa.com/').startsWith('https://www.prasa.com'), 'an outbound https link is kept');

if (process.exitCode) {
    console.error('verify-maintenance-link failed');
    process.exit(1);
}
console.log('verify-maintenance-link passed');
