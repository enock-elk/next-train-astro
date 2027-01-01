/**
 * Appearance chrome tokens + weekday middot.
 * Run: node scripts/verify-appearance.mjs
 */
import { readFileSync } from 'node:fs';

const failures = [];
const assert = (cond, msg) => { if (!cond) failures.push(msg); };

const css = readFileSync(new URL('../src/styles/appearance.css', import.meta.url), 'utf8');
assert(css.includes('--nt-chrome-header'), 'appearance defines --nt-chrome-header');
assert(css.includes('--nt-text-faint'), 'appearance splits faint text from muted');
assert(css.includes('--nt-text-muted: #2c2822'), 'Earthy light muted ink matches body text');
assert(css.includes('--nt-text-faint: #3a3530'), 'Earthy light faint stays readable on cream');
assert(css.includes('html[data-colour-pack="earthy"]:not(.dark) .text-blue-600'), 'Earthy maps label blue to dark ink');
assert(css.includes('html[data-colour-pack="earthy"].dark .text-blue-400'), 'Earthy dark maps pale blue labels to light ink');
assert(/#planner-back-btn,[\s\S]{0,600}color: var\(--nt-text\) !important;/.test(css), 'planner toolbar paints pack ink in every pack');
assert(css.includes('.nt-fare-zone-chip'), 'fare Zone chip has a pack-aware class');
assert(css.includes('html[data-colour-pack="earthy"]:not(.dark) .nt-fare-zone-chip'), 'Earthy light zone chip is its own chip');
assert(css.includes('html[data-colour-pack="earthy"].dark .nt-fare-zone-chip'), 'Earthy dark zone chip is a cream chip');
assert(css.includes('#efeae0') && css.includes('#2a261f'), 'Earthy chips use paper and charcoal');
assert(css.includes('html[data-colour-pack="earthy"].dark #planner-swap-btn'), 'Earthy dark planner swap is a dark disc');
assert(css.includes('html[data-colour-pack="earthy"].dark #grid-swap-dir-btn'), 'Earthy dark timetable direction chip is readable');
assert(css.includes('html[data-colour-pack="earthy"].dark #pinned-section a'), 'Earthy dark pinned route uses light ink');
assert(css.includes('#grid-container .nt-station-col.bg-blue-100'), 'Earthy selected station stays in the in-app grid');
assert(css.includes('#commuter-peek-lookup') && css.includes('#commuter-peek-close'), 'Earthy user sheet buttons share the dark brown');
assert(css.includes('html[data-colour-pack="earthy"] .bg-blue-600') && css.includes('html[data-colour-pack="earthy"] .bg-blue-600 .text-white'), 'Earthy light and dark paper CTAs use dark ink, including nested white labels');
assert(css.includes('color: var(--nt-primary-fg) !important;') && css.includes('.nt-poll-submit'), 'poll Submit uses primary ink, not hardcoded white');
assert(/\.nt-poll-submit \{[\s\S]*?color: var\(--nt-primary-fg\);/.test(css), 'poll Submit color is --nt-primary-fg');
assert(css.includes('html[data-colour-pack="earthy"]:not(.dark) .hover\\:bg-blue-700:hover'), 'Earthy light hover on the dark wash uses cream text');
assert(css.includes('html[data-colour-pack="earthy"] .nt-alert-see-more'), 'Earthy See more is accent ink, not the paper fill');
assert(css.includes('html[data-colour-pack="earthy"]:not(.dark) .toggle-checkbox:checked + .toggle-label'), 'Earthy light checked switches keep a dark track');
assert(css.includes('#route-list a.text-blue-700.bg-blue-50'), 'Earthy light selected corridor row is readable');
assert(css.includes('#telemetry-region-modal .bg-blue-50'), 'Earthy Gauteng tile is paper and charcoal');
assert(!/html\[data-colour-pack="classic"\][^{]*\.bg-blue-600/.test(css), 'Classic blue-600 buttons are not restyled');
assert(!/html\[data-colour-pack="classic"\][^{]*#planner-swap-btn/.test(css), 'Classic planner swap is not restyled');
assert(/#view-full-timetable-btn\s*\{[^}]*background-color: var\(--nt-tonal\)/.test(css), 'timetable button is the tonal control in every pack');
assert(/#view-full-timetable-btn\s*\{[^}]*color: var\(--nt-tonal-fg\)/.test(css), 'timetable button ink is the tonal ink');
assert(/html\[data-colour-pack="contrast"\] #view-full-timetable-btn/.test(css), 'Contrast timetable button keeps a hard edge');
assert(css.includes(':not(#login-modal)'), 'operator sheet is not lifted above the bottom nav');
assert(css.includes('@keyframes nt-operator-sheet-rise'), 'operator sheet rises from the bottom edge');
assert(css.includes('#about-story-mark[data-taps-left]::after'), 'five-tap count paints on the portrait');
assert(!css.includes('data-colour-pack="ember"'), 'Ember pack CSS is gone');
assert(/\.text-gray-400,[\s\S]*?--nt-text-faint/.test(css), 'gray-400 maps to faint, not muted');
assert(css.includes('--nt-chrome-nav'), 'appearance defines --nt-chrome-nav');
assert(css.includes('--nt-canvas'), 'appearance defines --nt-canvas');
assert(css.includes('--nt-chrome-header-border'), 'appearance defines --nt-chrome-header-border');
assert(css.includes('--nt-chrome-nav-border'), 'appearance defines --nt-chrome-nav-border');
assert(css.includes('--nt-chrome-header: #0b0d12'), 'Classic dark header sits on the graphite canvas');
assert(css.includes('--nt-chrome-nav: #11141a'), 'Classic dark nav is a graphite bar');
assert(css.includes('--nt-canvas: #0b0d12'), 'Classic dark canvas is graphite, not navy');
assert(!css.includes('--nt-canvas: #071526'), 'Classic dark no longer uses #071526 canvas');
assert(css.includes('--nt-surface: #161a22'), 'Classic dark cards are lifted graphite, distinct from canvas');
assert(css.includes('--nt-surface-raised: #222834'), 'Classic dark has a raised step above the card');
assert(/--nt-danger:[^;]+;[\s\S]{0,400}--nt-warn:[^;]+;[\s\S]{0,80}--nt-ok:/.test(css), 'status tokens danger, warn, and ok exist');
assert(css.includes('--nt-now: #166534') && css.includes('--nt-now: #86efac'), 'departing now is a darker green in light and a light mint in dark');
assert(/html\.dark \[data-nt-time-tile\]\.dark\\:bg-gray-900[\s\S]{0,200}var\(--nt-surface-raised\)/.test(css), 'every dark pack lifts the time tile off the canvas');
assert(css.includes('.nt-upcoming-link') && css.includes('.nt-time-now'), 'the time tile has a departing-now state and a tappable upcoming row');
assert(!css.includes('.nt-time-now::before'), 'departing now has no bullet');
assert(/#about-modal \.text-center\.space-y-4,\s*#about-story-mark\s*\{[^}]*user-select:\s*none/.test(css), 'About story and portrait do not select while the five taps run');
assert(/\.nt-upcoming-link\s*\{[^}]*white-space:\s*nowrap/.test(css), 'See upcoming trains stays on one line');
assert(/\.nt-end-caution[\s\S]{0,120}var\(--nt-danger\)/.test(css), 'only the caution end label paints danger red');
assert(!/\.nt-end-from\s*\{[^}]*background/.test(css), 'the From chip is an outline with no fill');
assert(css.includes('#modal-list > .flex') && css.includes('color-mix(in srgb, var(--nt-text) 14%, transparent)'), 'upcoming rows have a faint outline around the whole entry');
assert(css.includes('--nt-chrome-header: #f4f6f9'), 'Classic light header is the canvas, not a blue bar');
assert(!css.includes('--nt-chrome-header: #1d4ed8'), 'Classic light header is no longer the blue bar');
assert(css.includes('--nt-chrome-nav: #ffffff'), 'Classic light nav is the white bar');
assert(!css.includes('--nt-chrome-nav: #163d96'), 'Classic light nav is not the old #163d96 bar');
assert(css.includes('--nt-nav-fg: #2563eb'), 'Classic light active tab is the action blue');
assert(css.includes('--nt-nav-fg-idle: #6b7280'), 'Classic light idle tabs are grey');
assert(css.includes('--nt-chrome-fg: #0f172a'), 'Classic light header ink stays dark for the day line and bell');
assert(/#app-title\.header-title \{[^}]*color: var\(--nt-wordmark, var\(--nt-primary\)\) !important/.test(css), 'the Next Train name uses the pack wordmark');
assert(css.includes('html[data-colour-pack="midnight"]') && css.includes('--nt-wordmark: #0e7490'), 'Midnight light name is teal');
assert(css.includes('--nt-wordmark: #7dd3fc'), 'Midnight dark name is the light sky');
assert(css.includes('--nt-wordmark: #1e4fc2'), 'Contrast light name is the strong blue');
assert(css.includes('--nt-wordmark: #93c5fd'), 'Contrast dark name is the light blue');
assert(css.includes('--nt-wordmark: #2f7d5b'), 'Signal light name is green');
assert(css.includes('--nt-wordmark: #6ee7b7'), 'Signal dark name is the light green');
assert(css.includes('--nt-wordmark: #6f675c'), 'Earthy light name is the sage, not the paper button');
assert(css.includes('--nt-wordmark: #C4A990'), 'Earthy dark name is the terracotta');
assert(css.includes('html[data-colour-pack="classic"] #bottom-nav'), 'Classic bottom-nav items use chrome tokens');
assert(css.includes('--nt-chrome-header: #32302b'), 'Earthy dark header stays charcoal');
assert(css.includes('--nt-chrome-nav: #0e0d0c'), 'Earthy dark nav is the near-black bar');
assert(!/html\.dark #app-header\.nt-maint-active \{\s*background-color: rgb\(31 41 55\)/.test(css), 'maint header must not hardcode gray-800');
assert(css.includes('#grid-trigger-container'), 'timetable CTA has extra canvas gap');
assert(css.includes('.nt-board-footer.mt-auto'), 'board footer padding stays on nt-board-footer mt-auto');
assert(/#bottom-nav\.bottom-nav-bar \{[\s\S]*?box-shadow: none/.test(css), 'bottom nav does not float on a drop shadow');
assert(/#bottom-nav\.bottom-nav-bar \{[\s\S]*?background-color: var\(--nt-chrome-nav\)/.test(css), 'bottom nav paints --nt-chrome-nav');
assert(/#bottom-nav\.bottom-nav-bar \{[\s\S]*?border-top: 1px solid var\(--nt-chrome-nav-border\)/.test(css), 'bottom nav edge uses the nav border token');
assert(css.includes('--nt-nav-h: 3.6rem'), 'bottom nav is 10% shorter than the prior 4rem bar');
assert(!css.includes('--nt-nav-active-grow'), 'bottom nav tabs do not grow the active column');
assert(/#bottom-nav-grid \{\s*display: grid/.test(css), 'bottom nav uses equal grid columns');
assert(/#bottom-nav \.bottom-nav-item\.is-active \.nt-nav-glyph \{\s*background: var\(--nt-chrome-nav-active/.test(css), 'active tab icon sits on the pack chip');
assert(css.includes('#bottom-nav-pill'), 'bottom nav has a shared selection pill');
assert(css.includes('#bottom-nav-grid.is-pill-ready #bottom-nav-pill'), 'the shared pill shows once it is placed');
assert(css.includes('#bottom-nav-grid.is-pill-ready .bottom-nav-item.is-active .nt-nav-glyph'), 'the shared pill replaces the per-tab chip');
assert(!css.includes('transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)'), 'the shared pill does not glide across the bar');
assert(css.includes('#bottom-nav-grid.is-pill-still #bottom-nav-pill'), 'the shared pill snaps onto the tapped tab');
assert(css.includes('.toggle-checkbox.is-traveling'), 'toggle thumbs stretch while they travel');
assert(css.includes('scaleX(1.2) scaleY(0.82)'), 'toggle thumbs squash on press');
assert(css.includes('#bottom-nav .bottom-nav-item.is-active .nt-nav-icon-line { display: none;'), 'active tab hides the outline icon');
assert(css.includes('#bottom-nav .bottom-nav-item.is-active .nt-nav-icon-fill { display: block;'), 'active tab fills the icon');
assert(css.includes('#bottom-nav .nt-nav-icon-fill { display: none;'), 'idle tabs keep the outline icon');
assert(css.includes('color-mix(in srgb, var(--nt-chrome-fg) 45%, transparent)'), 'inactive tabs fall back to a dimmer mix when a pack has no idle ink');
assert(!css.includes('color-mix(in srgb, var(--nt-chrome-fg) 70%, transparent)'), 'inactive tabs are not 70% white');
assert(!css.includes('#bottom-nav .bottom-nav-item.is-active::before'), 'active tab has no top bar');
assert(/#route-subtitle-text\[data-nt-line\] \{[\s\S]*?color: var\(--nt-line\)/.test(css), 'route name uses the line colour');
assert(css.includes('#route-subtitle-text {\n  text-shadow: 0 1px 0 rgba(15, 23, 42, 0.32);'), 'route name keeps a light-card edge');
assert(css.includes('html.dark #route-subtitle-text {\n  color: color-mix(in srgb, var(--nt-line, currentColor) 46%, #f8fafc);'), 'dark route name mixes the line colour toward white');
assert(css.includes('.nt-prov-mark') && css.includes('text-decoration: underline dotted'), 'provisional mark is a dotted line-colour word');
assert(!css.includes('#route-subtitle-text[data-nt-line]::before'), 'route name has no colour dot');
assert(css.includes('html.dark [id$="-modal"].fixed > div[class*="rounded-xl"]'), 'dark floating modals keep a visible edge');
assert(css.includes('color-mix(in srgb, var(--nt-text) 22%, transparent)'), 'dark modal edge is a quiet line');
assert(!css.includes('color-mix(in srgb, var(--nt-text) 58%, transparent)'), 'dark modal edge is not a white halo');
assert(css.includes('color-mix(in srgb, var(--nt-surface) 96%, var(--nt-text))'), 'dark modal header stays with the card');
assert(/#bottom-nav\.bottom-nav-bar \{[\s\S]*?border-radius: 0;/.test(css), 'bottom nav is rectangular');
assert(css.includes('#current-day'), 'day label letter-spacing rule present');
assert(/html\[data-colour-pack="earthy"\] button#current-day:not\(\.nt-day-quiet\) span[\s\S]{0,220}margin-left:\s*0\.12rem/.test(css), 'Earthy schedule pill keeps space after the weekday name');
assert(/html\[data-colour-pack="earthy"\] button#current-day:not\(\.nt-day-quiet\) span[\s\S]{0,280}var\(--nt-accent\)/.test(css), 'Earthy schedule pill uses accent wash, not Classic blue');
assert(/html\[data-colour-pack="classic"\] button#current-day:not\(\.nt-day-quiet\) span[\s\S]{0,900}background: var\(--nt-tonal\)/.test(css), 'Classic schedule pill is the tonal capsule');
assert(css.includes('html[data-colour-pack="midnight"] button#current-day:not(.nt-day-quiet)'), 'Midnight day line uses the Classic capsule');
assert(css.includes('html[data-colour-pack="signal"] button#current-day:not(.nt-day-quiet)'), 'Signal day line uses the Classic capsule');
assert(css.includes('html[data-colour-pack="contrast"] button#current-day:not(.nt-day-quiet)'), 'Contrast day line uses the Classic capsule');

['midnight', 'contrast', 'signal', 'earthy'].forEach((pack) => {
    const block = css.split(`html[data-colour-pack="${pack}"]`)[1] || '';
    assert(block.includes('--nt-chrome-nav'), `${pack} light defines --nt-chrome-nav`);
    assert(block.includes('--nt-canvas'), `${pack} light defines --nt-canvas`);
});

const logic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
assert(logic.includes('${dayNames[day] || \'\'}<span class="${typeClass}">'), 'logic.js day label has no middot before the status');
assert(!logic.includes(' · <span class="${typeClass}">'), 'logic.js day label dropped the middot');
assert(!logic.includes('ml-1'), 'logic.js day type span dropped ml-1');
assert(logic.includes('export function fitHeaderDayLabel'), 'day line scales to the Next Train title width');
assert(logic.includes('title.scrollWidth'), 'day line measures the Next Train title width');
assert(logic.includes('sm ? 12 : 11'), 'day line stays the old 11px / 12px subtitle size');
assert(!logic.includes('titlePx * 0.55'), 'day line is not scaled as a second headline');
assert(!/#current-day,[\s\S]{0,220}font-size: 2\.55rem/.test(css), 'day line no longer defaults to the title size');
assert(!css.includes('#current-day span {\n  font-weight: inherit'), 'day line span no longer inherits the title color');
assert(!css.includes('color: #fecaca !important'), 'Classic No Service is not peach-red');
assert(css.includes('button#current-day.nt-day-quiet'), 'Sunday uses the quiet day class');
assert(/html:not\(\[data-colour-pack\]\) button#current-day\.nt-day-quiet span\.text-red-600,[\s\S]{0,280}margin-left:\s*0\.3rem/.test(css), 'Sunday No service uses the Saturday capsule offset');
assert(/html:not\(\[data-colour-pack\]\) button#current-day\.nt-day-quiet span\.text-red-600,[\s\S]{0,320}padding:\s*0\.05rem 0\.5rem/.test(css), 'Sunday No service uses the Saturday capsule padding');
assert(/html:not\(\[data-colour-pack\]\) button#current-day\.nt-day-quiet span\.text-red-600,[\s\S]{0,360}border-radius:\s*999px/.test(css), 'Sunday No service uses the Saturday capsule radius');
assert(/html:not\(\[data-colour-pack\]\) button#current-day\.nt-day-quiet span\.text-red-600,[\s\S]{0,420}color-mix\(in srgb, #f59e0b 18%, transparent\)/.test(css), 'Sunday No service is an amber wash on the light header');
assert(/html\.dark:not\(\[data-colour-pack\]\) button#current-day\.nt-day-quiet span\.text-red-600,[\s\S]{0,320}color-mix\(in srgb, #fcd34d 16%, transparent\)/.test(css), 'dark Sunday No service keeps the 16% amber wash');
assert(css.includes('color: #fcd34d !important'), 'Sunday No service text is amber on a blue or navy header');
assert(/html\[data-colour-pack="earthy"\] button#current-day\.nt-day-quiet span[\s\S]{0,280}color-mix\(in srgb, #9a3412 28%, transparent\)/.test(css), 'Earthy Sunday wash matches the Earthy Saturday wash strength');
assert(/html\[data-colour-pack="earthy"\]\.dark button#current-day\.nt-day-quiet span[\s\S]{0,220}color-mix\(in srgb, #fcd34d 18%, transparent\)/.test(css), 'dark Earthy Sunday wash matches the dark Saturday wash strength');
assert(!css.includes('button#current-day.nt-day-quiet span.text-red-600::before'), 'Sunday No service no longer uses only an amber dot');
assert(!/button#current-day\.nt-day-quiet span\.text-red-600[\s\S]{0,500}border:\s*1px/.test(css), 'Sunday No service has no outline of its own');
assert(css.includes('color: #f87171 !important;'), 'SEO day line keeps pale red');
assert(!css.includes('background: #e11d48'), 'Sunday is no longer a solid red nested pill');
assert(!/#current-day span\.text-red-600[\s\S]{0,180}color:\s*#dc2626 !important;/.test(css), 'No Service no longer uses red-600 on Classic light');
assert(css.includes('html.dark[data-colour-pack="earthy"] button#current-day.nt-day-quiet span.text-red-600'), 'dark Earthy Sunday uses the same capsule');
assert(css.includes('clamp(1.35rem, 4.15dvh, 2.35rem)'), 'header wordmark tracks screen height');
assert(css.includes('color: var(--nt-chrome-muted) !important'), 'Classic Sunday stays muted chrome, not white');
assert(css.includes('#notice-bell.nt-bell-info {\n  background-color: color-mix(in srgb, var(--nt-chrome-fg) 8%, transparent) !important;'), 'info bell is a quiet wash of the header ink on every pack');
assert(!css.includes('#notice-bell.nt-bell-info {\n  background-color: #ffffff !important;'), 'info bell is no longer a white disc');
assert(!css.includes('background-color: var(--nt-surface) !important;\n  color: var(--nt-chrome-fg) !important;'), 'Earthy no longer wash the bell into the header');
assert(/#notice-bell \{\s*box-shadow: none !important;/.test(css), 'no bell state casts a shadow');

const header = readFileSync(new URL('../src/components/Header.astro', import.meta.url), 'utf8');
assert(header.includes("names[day] + '<span"), 'Header boot has no middot before the status');
assert(!header.includes("names[day] + ' · <span"), 'Header boot dropped the middot');
assert(!header.includes('ml-1'), 'Header boot dropped ml-1');
assert(header.includes('translate-x-1/4 -translate-y-1/4'), 'unread dot sits on the outer corner of the bell');
assert(header.includes('w-6 h-6'), 'header bell icon is 24px');
assert(!css.includes('clamp(1.1rem, 2.5dvh, 1.5rem)'), 'alerts bell keeps the 24px icon');
assert(header.includes('flex items-center justify-between gap-2'), 'bell centers on the title and the day line');
assert(!header.includes('-mt-0.5'), 'bell is not nudged above the wordmark');
assert(header.includes('text-[11px] sm:text-xs font-medium'), 'Header day line uses the original subtitle face');
assert(header.includes('<button type="button" id="current-day"'), 'the day line is a button');
assert(header.includes('header-title-row'), 'the sim clock shares a row with the title');
assert(/header-title-row[\s\S]{0,500}id="current-time"/.test(header), 'the sim clock sits beside Next Train');
assert(!/id="current-day"[\s\S]{0,240}id="current-time"/.test(header), 'the sim clock is not under the day line');
assert(css.includes('button#current-day'), 'the day line reads as a control');
assert(!/button#current-day \{[\s\S]{0,420}border:\s*1px solid/.test(css), 'the day button has no outer oval border');
assert(!/button#current-day \{[\s\S]{0,420}linear-gradient/.test(css), 'the day button has no outer oval shading');
assert(css.includes('nt-day-quiet'), 'No service stays a quiet day pill on the day button');
assert(css.includes('#changelog-modal'), 'What\'s New skips the bottom-nav clearance gap');
assert(logic.includes("title: 'No Service'") || logic.includes('No Service'), 'Sunday note title says No Service');
assert(logic.includes('nt-day-quiet'), 'header day label toggles the quiet class');
assert(!header.includes('header-day-label'), 'Header day line is not a second bold title');
assert(header.includes('fitHeaderDayLabel') || logic.includes('fitHeaderDayLabel'), 'day line fit helper is present');

assert(css.includes('#bottom-nav-grid'), 'bottom nav uses #bottom-nav-grid');
assert(css.includes('html[data-admin-authed="1"] #bottom-nav-grid'), 'admin auth expands bottom nav to 5 columns');
assert(css.includes('grid-template-columns: repeat(5, minmax(0, 1fr))'), 'admin/pilot bottom nav uses five equal columns');
assert(css.includes('--nt-nav-h: 2.925rem'), 'short screens keep a 10% shorter compact nav');

const indexPage = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
assert(indexPage.includes('lucide lucide-route'), 'Plan tab uses Lucide route icon');
assert(indexPage.includes('data-admin-authed-only'), 'Map/Community are admin-gated');
assert(indexPage.includes('id="bottom-nav-grid"'), 'bottom-nav-grid id present');
assert(indexPage.includes('id="bottom-nav-pill"'), 'bottom nav markup includes the shared pill');
assert(/<\/div>\s*<div id="offline-wrapper"/.test(indexPage), 'offline dock sits outside #app-scroll');
assert(indexPage.includes('You are offline.'), 'offline dock copy matches the mockup');
assert(indexPage.includes('id="offline-refresh-btn"'), 'offline dock has Refresh');
assert(indexPage.includes('id="offline-dismiss-btn"'), 'offline dock has Close');
assert(!indexPage.includes('id="bottom-nav" class="hidden shrink-0 border-t'), 'bottom nav dropped the boxy top border');
assert(/id="main-content"[^>]*style="visibility:\s*hidden;?"/.test(indexPage), '14.1 home shell starts inline-hidden until the two-frame drop');
assert(indexPage.includes('id="loading-overlay"'), '14.1 boot cover lives on the home page');
assert(indexPage.includes('loading-logo-splash.webp'), '14.1 boot shows the 64px train logo');
assert(indexPage.includes('Starting Next Train…'), '14.1 Starting copy is visible on the gray overlay');
assert(indexPage.includes('setTimeout(revealAppShell, 700)'), '14.1 boot drops the logo at 700ms');
assert(indexPage.includes('requestAnimationFrame(() => {\n        requestAnimationFrame(() => {\n            revealAppShell();'), '14.1 boot drops after two frames');
assert(!indexPage.includes('boardChromeReady'), '14.1 boot does not wait for dest names');
assert(!indexPage.includes('INSTALLED_SPLASH_MS'), '14.1 boot has no 8s installed splash hold');
assert(!indexPage.includes('nt-boot-browser'), '14.1 boot does not classify TWA vs browser for the overlay');

const sidenav = readFileSync(new URL('../src/components/Sidenav.astro', import.meta.url), 'utf8');
assert(sidenav.includes('id="settings-account-btn"'), 'Account row exists in Options');
assert(!sidenav.includes('border-gray-800 mt-4'), 'Options account row starts at the top of the drawer');
assert(!/id="settings-account-btn"[^>]*data-admin-authed-only/.test(sidenav), 'Account row is not admin-only; signed-in commuters keep it');
assert(!sidenav.includes('id="sidenav-legacy-settings"'), 'Passenger Type is not in Options');
assert(!sidenav.includes('id="sidenav-prefs-block"'), 'Theme and preferences are not in Options');
assert(!sidenav.includes('Theme &amp; Preferences'), 'Options has no theme accordion');
assert(css.includes('.colour-pack-picker'), 'colour packs sit in one grid');
assert(!css.includes('.colour-pack-more'), 'the colour pack chevron is gone');
const accountHub = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
assert(accountHub.includes('id="sidenav-prefs-block"'), 'Theme block lives on the Account page');
assert(accountHub.includes('data-colour-pack-option="classic"'), 'Classic pack is on Account');
assert(accountHub.includes('data-colour-pack-option="earthy"'), 'Earthy pack is on Account');
assert(!accountHub.includes('id="colour-pack-more"'), 'colour packs are not behind a chevron');
assert(accountHub.includes('data-colour-pack-option="midnight"'), 'Midnight is on the colour pack grid');
assert(accountHub.includes('data-colour-pack-option="signal"'), 'Signal is on the colour pack grid');
assert(accountHub.includes('class="pack-check"'), 'the chosen pack shows a check');
assert(!accountHub.includes('data-colour-pack-option="ember"'), 'Ember pack is not on Account');
assert(accountHub.includes('#account-modal .bg-\\[\\#4C8DFF\\]'), 'Account fills follow the active pack');
assert(accountHub.includes('background: var(--nt-canvas)'), 'Account page uses the pack canvas');

const chrome = readFileSync(new URL('../src/lib/admin-chrome.js', import.meta.url), 'utf8');
assert(chrome.includes('applyAdminAuthedChrome'), 'admin-chrome reveal helper exists');
assert(chrome.includes('Never use five-tap unlock'), 'admin chrome is not five-tap gated');

const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
assert(layout.includes('calc(var(--nt-nav-h, 4rem) + var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px)) + 0.75rem)'), 'board padding clears the nav plus the safe area');
assert(layout.includes('html.nt-google-translate body.nav-bottom'), 'Google Translate keeps the bottom nav on the visible edge');
assert(layout.includes('window.ntCartoVoyagerUrl'), 'Layout exposes optional CARTO Voyager URL helper');
assert(layout.includes('PUBLIC_CARTO_API_KEY'), 'Layout reads PUBLIC_CARTO_API_KEY');
assert(layout.includes('html.nt-onboarding #bottom-nav'), 'Welcome hides the bottom bar');
assert(layout.includes("classList.toggle('nt-onboarding'"), 'Layout stamps nt-onboarding before first paint');
assert(layout.includes('#main-content.app-shell.dropdown-escape #app-scroll'), 'Travel Day keeps a dedicated #app-scroll overflow rule');
assert(/dropdown-escape #app-scroll \{\s*overflow-x:\s*hidden !important;\s*overflow-y:\s*auto !important;/.test(layout), 'Travel Day does not freeze #app-scroll');
assert(!/#main-content\.app-shell\.dropdown-escape #app-scroll \{\s*overflow:\s*visible/.test(layout), 'Travel Day no longer sets #app-scroll to overflow visible');
assert(layout.includes('body.sidenav-open #app-scroll'), 'Options open freezes #app-scroll');
assert(/#sidenav-overlay \{\s*touch-action:\s*none;/.test(layout), 'Options scrim does not scroll-chain on iOS');
assert(layout.includes('font-size: clamp(13.12px, calc(100vw * 16 / 390), 16px)'), 'Layout first-paint scales html rem on phones');
assert(layout.includes('font-size: max(16px, 1em) !important'), 'Layout first-paint floors focused fields at 16px');
assert(layout.includes('font-size: max(16px, 1.125rem) !important'), 'Layout keeps text-lg station fields at 1.125rem when that is larger');
assert(layout.includes('maximum-scale=5.0'), 'Layout still allows pinch zoom');
assert(!layout.includes('user-scalable=no'), 'Layout does not disable zoom to dodge iOS input focus');
const contentLayout = readFileSync(new URL('../src/layouts/ContentLayout.astro', import.meta.url), 'utf8');
assert(contentLayout.includes('font-size: clamp(13.12px, calc(100vw * 16 / 390), 16px)'), 'map layout first-paint scales html rem on phones');
assert(contentLayout.includes('font-size: max(16px, 1em) !important'), 'map layout floors focused fields at 16px');
assert(layout.includes('max-width: 28rem'), 'phone shell keeps the 28rem max stretch');
assert(!/max-width:\s*639px[\s\S]{0,180}max-width:\s*none/.test(layout), 'phone shell no longer drops max-width');

assert(css.includes('#app-header .seo-open-app'), 'SEO header Open link uses chrome foreground');
assert(css.includes('.nt-maint-wrench'), 'maintenance strip has a wrench icon');
assert(css.includes('.nt-maint-label'), 'maintenance strip has a label');
assert(css.includes('nt-maint-slide'), 'long maintenance copy can marquee');
assert(css.includes('nt-maint-is-marquee'), 'maintenance marquee is opt-in per overflow');
assert(css.includes('.nt-maint-has-link'), 'a linked maintenance strip is marked clickable');
assert(css.includes('.nt-maint-link-mark'), 'a linked maintenance strip shows a small chevron');
assert(css.includes('#custom-time-list'), 'planner departure list has its own paint');
assert(css.includes('var(--nt-surface-raised)'), 'planner departure list sits one step above the card');
assert(css.includes('html:not(.dark) #custom-time-list'), 'light planner departure list uses a faint ink wash');
assert(!css.includes('repeating-linear-gradient'), 'maintenance strip is not hazard tape');
assert(!css.includes('#app-header.nt-maint-active #app-title'), 'maintenance bar does not restyle the title overlay');

const prefs = readFileSync(new URL('../src/lib/prefs.js', import.meta.url), 'utf8');
assert(prefs.includes('syncInAppChrome'), 'prefs exports syncInAppChrome after Welcome');
assert(prefs.includes("(safeStorage.getItem('welcomeSeen') === 'true' || deeplinkOpen) && !welcomeOpen"), 'bottom bar waits until Welcome is done');
assert(prefs.includes('ntProdClassicPackV1'), 'production pack FLAG still exists');
assert(!prefs.includes('if (pack && pack !== COLOUR_PACKS.CLASSIC)'), 'missing FLAG does not remap Earthy to Classic');
assert(prefs.includes('syncPrefsAccordionSummary'), 'theme accordion subtitle follows the live pack');
assert(prefs.includes('restoreLookPrefs'), 'look prefs restore from IndexedDB after a purge');
assert(prefs.includes('resetLookToClassicLight'), 'Check for Updates can force Classic light');
assert(prefs.includes('setResilientItem'), 'colour pack writes mirror to IndexedDB');
assert(prefs.includes('restoreHolidaySeenPrefs'), 'holiday dismiss map restores after a purge');
assert(prefs.includes("'--nt-chrome-nav'"), 'installed Android theme colour follows the bottom bar');
assert(prefs.includes('(display-mode: standalone)'), 'a browser tab keeps the header theme colour');
assert(!prefs.includes("|| '#1d4ed8'"), 'theme colour does not fall back to the fixed blue bar');
assert(prefs.includes("meta[name=\"color-scheme\"]"), 'light and dark tell the phone which scheme the app is');
assert(layout.includes("name', 'theme-color'"), 'theme colour is set before the first paint');
assert(!layout.includes('name="theme-color" content="#1d4ed8"'), 'the page does not ship the fixed blue theme colour');
assert(layout.includes('#11141a'), 'installed dark Classic system bar matches the nav');
assert(css.includes('color-scheme: light'), 'light packs opt the page into a light scheme');
assert(/html\.dark \{\s*color-scheme: dark;/.test(css), 'dark packs opt the page into a dark scheme');
assert(layout.includes('ntProdClassicPackV1'), 'Layout boot still stamps the production pack FLAG');
assert(!layout.includes("if (storedPack && storedPack !== 'classic')"), 'Layout boot does not remap a saved colour pack');
assert(!layout.includes("localStorage.setItem('theme', 'light')"), 'Layout boot does not persist a missing theme before IndexedDB restore');

const welcome = readFileSync(new URL('../src/components/WelcomeModal.astro', import.meta.url), 'utf8');
assert(welcome.includes('later in Options'), 'Welcome copy points at Options, not side menu');
assert(welcome.includes('syncInAppChrome'), 'Welcome calls syncInAppChrome after a route pick');
assert(welcome.includes('Re-apply chrome so the bottom bar is not stuck hidden'), 'Welcome skip path re-applies bottom-nav chrome');

const plannerUi = readFileSync(new URL('../src/lib/planner-ui.js', import.meta.url), 'utf8');
const gridHandoff = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
assert(gridHandoff.includes('syncInAppChrome'), 'route / SEO Open handoff re-shows the bottom bar');
assert(plannerUi.includes('syncInAppChrome'), 'planner handoff re-shows the bottom bar');

const utilsSrc = readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8');
assert(utilsSrc.includes('syncInAppChrome'), 'pin restore refreshes bottom-nav chrome after welcomeSeen resurrection');

assert(css.includes('height: 2rem') && css.includes('#planner-header-badge > div'), 'planner Back, day, and Share share the old 2rem box');
assert(!/#planner-back-btn,[\s\S]{0,400}min-height: 2.5rem/.test(css), 'planner toolbar is not the taller 2.5rem lock');
assert(!/#planner-back-btn,[\s\S]{0,360}font-size: calc\(0.8rem \* var\(--nt-ui-scale/.test(css), 'planner toolbar is not scaled down on phones');
assert(css.includes('font-size: clamp(13.12px, calc(100vw * 16 / 390), 16px)'), 'phones scale html rem from viewport width');
assert(css.includes('font-size: max(16px, 1em) !important'), 'hashed CSS floors typed fields at 16px so iOS does not zoom');
assert(css.includes('input.text-lg'), 'hashed CSS preserves Home/Planner text-lg fields');
assert(css.includes('font-size: max(16px, 1.125rem) !important'), 'text-lg fields stay 1.125rem when that is ≥16px');
assert(css.includes('--nt-ui-scale: clamp(0.82, 100vw / 390px, 1)'), 'phone scale floor is 320/390');
assert(!css.includes('clamp(0.90, calc(100vw / 390), 1.06)'), 'phone scale no longer floors at 0.90');
assert(!plannerUi.includes('PLANNER_VIEWPORT_NO_ZOOM'), 'planner no longer rewrites the viewport to suppress input zoom');
assert(
    /input\.addEventListener\('focus', \(\) => \{\s*try \{ input\.select\(\); \}/.test(plannerUi),
    'station focus unconditionally selects existing text for immediate replacement'
);
assert(
    !/input\.addEventListener\('focus'[\s\S]{0,220}pointer:\s*coarse/.test(plannerUi),
    'touch devices keep the one-tap station replacement behavior'
);
assert(plannerUi.includes('positionDropdownAroundTrigger'), 'planner dropdowns stay inside the visible viewport');
assert(!plannerUi.includes('keepPlannerFieldVisible') && plannerUi.includes('Do not scroll #app-scroll'), 'planner fields stay put while dropdowns fit the visible viewport');
assert(plannerUi.includes('holdPlannerScroll'), 'From station still pins #app-scroll');
assert(plannerUi.includes("input.id === 'planner-to-search'"), 'Select To Station does not pin #app-scroll');
assert(plannerUi.includes('FIRST_PAINT'), 'full station browse paints a first chunk so the tap stays responsive');
assert(plannerUi.includes('vis.height * 0.7'), 'planner list can fill the space above the keyboard');
assert(!plannerUi.includes('openAbove'), 'planner list opens downward from the field');
assert(plannerUi.includes('ntCartoVoyagerUrl'), 'planner map uses ntCartoVoyagerUrl');
assert(plannerUi.includes('savePlannerHistory(origin, dest)'), 'recents persist when a plan starts');
assert(plannerUi.includes('resolvePlannerStationInput'), 'planner uses shared station alias resolver');
assert(plannerUi.includes('plannerHistoryStationLabel'), 'recents labels resolve aliases then keep caps');
assert(plannerUi.includes('plannerHistoryDedupeKey'), 'recents dedupe unique station pairs');
assert(!plannerUi.includes('Johannesburg Park Station'), 'recents do not show Johannesburg Park Station');
assert(!plannerUi.includes('top-[-5px]'), 'Show All Stops is not pulled up into the train name');
assert(plannerUi.includes('mb-2'), 'train name row has extra space before Show All Stops');
assert(plannerUi.includes('right-2 top-1/2'), 'planner From/To chevron matches board right-2');
assert(plannerUi.includes('text-gray-700 dark:text-gray-200 ml-1 mb-1">Travel day'), 'Travel day label uses primary text contrast in sentence case');

const planner = readFileSync(new URL('../src/components/TripPlanner.astro', import.meta.url), 'utf8');
assert(planner.includes('id="view-trip-planner" class="view-section px-2 pt-4 pb-6'), 'planner uses narrower side padding so the journey card can widen');
assert(planner.includes('planner-title-block text-center mb-3'), 'planner title block uses the same mb-3 as the board route pill');
assert(planner.includes('id="planner-from-chevron"'), 'planner From has a matching chevron');
assert(planner.includes('id="planner-from-chevron"') && planner.includes('absolute right-2 top-1/2'), 'planner From chevron is right-2 like the board');
assert(!planner.includes('planner-schedule-phantom'), 'planner dropped the phantom Schedule updated spacer');
assert(planner.includes('min-h-[2.875rem]'), 'planner info pill matches board route pill min-height');
assert(planner.includes('flex items-center justify-center w-full h-full min-w-0'), 'Advanced Multi-Transfer Routing is vertically centered');
assert(planner.includes('id="planner-back-btn"') && planner.includes('h-8'), 'planner Back uses the old 2rem pill');
assert(planner.includes('min-h-[32px]'), 'planner results toolbar row is the old 32px line');
assert(plannerUi.includes('h-8') && plannerUi.includes('text-xs font-bold'), 'planner weekday and Share use the same 2rem text-xs pill');

const plannerModals = readFileSync(new URL('../src/components/PlannerModals.astro', import.meta.url), 'utf8');
assert(plannerModals.includes('id="planner-train-sheet-modal"') && plannerModals.includes('flex-1 min-h-0 flex flex-col'), 'full train sheet fills the screen');
assert(!plannerModals.includes('h-[min(96dvh,100%)]'), 'full train sheet is not capped short of the screen');
assert(!plannerModals.includes('max-h-[58dvh]'), 'trip planner tips are not capped short of the card');
assert(!plannerModals.includes('id="close-help-btn"'), 'Trip Planner Tips closes with Got it only');
assert(plannerModals.includes('Got it'), 'Trip Planner Tips keeps Got it');
assert(!plannerModals.includes('text-gray-50 hover:text-gray-700'), 'Tips close is not white-on-white');

const fareUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
assert(!fareUi.includes('id="fare-modal-x-btn"'), 'Ticket Prices closes with the bottom Close only');
assert(fareUi.includes('id="fare-modal-close-btn"'), 'Ticket Prices keeps the Close bar');

const mapApp = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
assert(mapApp.includes('ntCartoVoyagerUrl'), 'network map uses ntCartoVoyagerUrl');
assert(mapApp.includes('ensureMaitlandMutualAdjacency'), 'WC graph inserts Maitland next to Mutual');
assert(/"MAITLAND", "MUTUAL"/.test(mapApp), 'static WC paths list Maitland then Mutual');
const chrisPath = mapApp.match(/'ct-chrishani': \[([^\]]+)\]/);
assert(!!chrisPath && !chrisPath[1].includes('ESPLANADE'), 'Chris Hani path no longer jumps Ysterplaat to Mutual');
assert(
    /'ct-nolu': \[[^\]]*ESPLANADE[^\]]*YSTERPLAAT[^\]]*MUTUAL/.test(mapApp),
    'Nolungile static path runs Esplanade then Ysterplaat then Mutual'
);
assert(mapApp.includes('function applyCanonicalStationOrder'), 'map paints from official station order');
assert(mapApp.includes('function railHopSkipsRouteStop'), 'OSM hops cannot skip another stop on the route');
assert(mapApp.includes('function pathVisitsStopsInOrder'), 'baked tracks must visit stations in list order');
assert(mapApp.includes('function bindMapLegendToggle'), 'Network Lines binds as a button');
assert(mapApp.includes('function applySelectedLine'), 'legend tap isolates one corridor');
assert(mapApp.includes('"AVOCA", "DUFF\'S ROAD"'), 'KZN north line paints Avoca then Duff\'s Road');
assert(!mapApp.includes('"AVOCA", "TEMPLE", "KENVILLE", "EFFINGHAM", "DUFF\'S ROAD"'), 'Bridge City path no longer loops Avoca via Effingham');
assert(!mapApp.includes('if (baked && baked.length > 1) return baked;'), 'map does not paint unordered baked tracks');

assert(contentLayout.includes('window.ntCartoVoyagerUrl'), 'map layout exposes CARTO Voyager URL helper');
assert(contentLayout.includes('PUBLIC_CARTO_API_KEY'), 'map layout reads PUBLIC_CARTO_API_KEY');

const labWf = readFileSync(new URL('../.github/workflows/deploy-lab.yml', import.meta.url), 'utf8');
assert(labWf.includes('PUBLIC_CARTO_API_KEY: ${{ secrets.PUBLIC_CARTO_API_KEY }}'), 'lab build passes CARTO key from secrets');
const prodWf = readFileSync(new URL('../.github/workflows/deploy-production.yml', import.meta.url), 'utf8');
assert(prodWf.includes('PUBLIC_CARTO_API_KEY: ${{ secrets.PUBLIC_CARTO_API_KEY }}'), 'production build passes CARTO key from secrets');
const exampleEnv = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
assert(exampleEnv.includes('PUBLIC_CARTO_API_KEY='), '.env.example documents PUBLIC_CARTO_API_KEY');
assert(!exampleEnv.includes('cb1_'), '.env.example must not contain a real CARTO key');

assert(css.includes('html.dark .dark\\:bg-gray-900'), 'dark gray-900 remaps as its own rule');
assert(css.includes('html.dark .dark\\:bg-gray-800'), 'dark gray-800 remap is present');
assert(/html\.dark \.dark\\:bg-gray-800,[\s\S]{0,220}var\(--nt-surface\)/.test(css), 'dark gray-800 maps to surface');
assert(/html\.dark \.dark\\:bg-gray-900,[\s\S]{0,220}var\(--nt-canvas\)/.test(css), 'dark gray-900 maps to canvas, not surface');
assert(!/html\.dark \.dark\\:bg-gray-800,[\s\S]{0,80}html\.dark \.dark\\:bg-gray-900/.test(css), 'gray-800 and gray-900 remaps are split');
assert(css.includes('#alerts-channel-card'), 'alerts sheet card uses canvas');
assert(css.includes('#alerts-channel-wallpaper'), 'alerts wallpaper uses the colour pack');
assert(css.includes('.nt-pack-wallpaper'), 'Alerts, Community, and Feedback Hub share .nt-pack-wallpaper');
assert(
    /\.nt-pack-surface\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;/.test(css),
    'interactive wallpaper surfaces establish a clipped positioning context'
);
assert(
    /\.nt-pack-surface\s*>\s*\*\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/.test(css),
    'interactive wallpaper surfaces keep their controls above the decoration'
);
assert(
    /\.nt-pack-surface::before\s*\{[^}]*pointer-events:\s*none;/.test(css),
    'interactive wallpaper decoration cannot intercept control input'
);
assert(
    !/\.nt-pack-surface\s*\{[^}]*pointer-events:\s*none;/.test(css),
    'interactive wallpaper surface remains a hit-test target'
);
assert(css.includes('mask-image'), 'alerts wallpaper tiles via mask-image so pack tokens colour it');
assert(css.includes('color-mix(in srgb, var(--nt-chrome-header) 16%, var(--nt-canvas))'), 'alerts wallpaper wash follows chrome + canvas');
assert(css.includes('color-mix(in srgb, #1d4ed8 16%, #e8eef4)'), 'Classic light alerts wash matches main');
assert(css.includes('color-mix(in srgb, #0b1f3a 16%, #07090d)'), 'Classic dark alerts wash matches main');
assert(!/#alerts-channel-wallpaper::before\s*\{[^}]*opacity:\s*0\s*;/.test(css), 'alerts doodle stays on');
assert(css.includes('border-top-left-radius: 0.85rem'), 'alert strip follows the card’s top corners');
assert(/nt-alert-strip-info \{\s*background-color: color-mix\(in srgb, var\(--nt-primary\)/.test(css), 'info strip is a quiet primary wash');
assert(!/nt-alert-strip-info \{\s*background-color: #2563eb/.test(css), 'info strip is no longer a solid blue banner');
assert(css.includes('.nt-alert-card'), 'alert posts have a distinct card rule');
assert(css.includes('.nt-train-flag'), 'train flags are CSS-gated');
assert(css.includes('html[data-admin-authed="1"] .nt-train-flag'), 'train flags only show after admin auth');
assert(css.includes('html:not([data-admin-authed="1"]) #ride-nearby-btn'), 'Trains near you hidden unless admin authed');
assert(css.includes('padding-bottom: calc(4.5rem + var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px)))'), 'non-fullscreen modals clear the bottom nav');
assert(css.includes(':not(#planner-train-sheet-modal):not(#help-modal):not(#schedule-modal)'), 'tall sheets are not held short above the nav');
assert(css.includes('--nt-sys-bottom'), 'appearance defines --nt-sys-bottom');
assert(css.includes('max-height: 620px'), 'very short screens ease the bottom nav');
assert(css.includes('--nt-chrome-nav-active'), 'active tab uses --nt-chrome-nav-active');
assert(css.includes('--nt-chrome-nav-active: #e8f0fe'), 'Classic light active chip is a pale blue wash');
assert(css.includes('--nt-chrome-nav-active: rgba(96, 165, 250, 0.16)'), 'Classic dark active chip is a soft blue wash');
assert(css.includes('--nt-nav-fg: #7cb2ff'), 'Classic dark active tab is light blue');
assert(css.includes('--nt-nav-fg-idle: #949eae'), 'Classic dark idle tabs are dimmer than the active blue');
assert(css.includes('--nt-chrome-nav-border: #e5e7eb'), 'Classic light white bar has a hairline top edge');
assert(css.includes('--nt-chrome-nav-border: #232936'), 'Classic dark bar keeps a quiet top edge');
assert(css.includes('border-radius: 0'), 'bottom nav stays a full-width bar');
assert(css.includes('--nt-chrome-nav: #ecebe6'), 'Earthy light nav is the cream bar');
assert(css.includes('--nt-chrome-nav-border: #d8d6ce'), 'Earthy light nav edge is warm');
assert(css.includes('--nt-nav-fg: #2c2822'), 'Earthy light active tab is ink');
assert(css.includes('--nt-nav-fg-idle: #6f675c'), 'Earthy light idle tabs are warm gray');
assert(css.includes('--nt-nav-fg: #f5f1e9'), 'Earthy dark active tab is cream');
assert(css.includes('--nt-nav-fg-idle: #a89f91'), 'Earthy dark idle tabs are muted');
assert(css.includes('color-mix(in srgb, var(--nt-chrome-fg) 16%, var(--nt-chrome-nav))'), 'Earthy light active chip is a warm wash');
assert(css.includes('color-mix(in srgb, #fff 12%, var(--nt-chrome-nav))'), 'Earthy dark active chip is a light wash on the near-black bar');
assert(!css.includes('html[data-colour-pack="earthy"]:not(.dark) #bottom-nav.bottom-nav-bar'), 'Earthy light nav does not take the navy edge shadow');
const legal = readFileSync(new URL('../src/components/LegalArticle.astro', import.meta.url), 'utf8');
assert(legal.includes('background: var(--nt-primary, #2563eb)'), 'guide Open button is the primary action, not the header colour');
assert(!legal.includes('background: var(--nt-chrome-nav'), 'guide open bar does not follow the nav fill');
assert(css.includes('--nt-primary: #d8d6ce'), 'Earthy light CTA is desaturated paper sage');
assert(css.includes('--nt-chrome-header: #efeee9'), 'Earthy header is a quiet paper, not a sage wash');
assert(css.includes('#planner-search-btn'), 'Plan Trip uses pack primary tokens');
assert(css.includes('#planner-locate-btn'), 'planner locate uses pack primary tokens');
assert(css.includes('html, body, #nt-shell'), 'shell paints canvas so the Options gap is not raw white');

const ridePings = readFileSync(new URL('../src/lib/ride-pings.js', import.meta.url), 'utf8');
assert(ridePings.includes('isAdminAuthed()'), 'nearby chip requires admin auth');
assert(ridePings.includes("if (!isAdminAuthed()) return;"), 'nearby click is admin-gated');
assert(ridePings.includes('syncRidePresenceRow'), 'presence row hides when nearby and chip are empty');
assert(ridePings.includes('canSeeLiveShareChrome'), 'live-share chip is pin/admin gated');
assert(!ridePings.includes('data-live-share-stop'), 'Next Train board has no legacy sharing stop chip');
assert(ridePings.includes('findConflictingShare') && ridePings.includes('Already sharing elsewhere'), 'second-device share is blocked');
assert(ridePings.includes('shareReachedTerminus'), 'share ends at the last station');
assert(ridePings.includes('RIDE_SHARE_IDLE_MS = 10 * 60 * 1000'), 'ride ping idle TTL is 10 minutes');

const liveBoardModals = readFileSync(new URL('../src/components/LiveBoardModals.astro', import.meta.url), 'utf8');
assert(liveBoardModals.includes('id="schedule-modal"') && liveBoardModals.includes('flex-1 min-h-0 flex flex-col'), 'upcoming list fills the screen');
assert(!liveBoardModals.includes('max-h-[62dvh]'), 'upcoming list is not capped short of the card');
assert(liveBoardModals.includes('id="schedule-modal"') && liveBoardModals.includes('z-[125]'), 'upcoming trains modal sits above bottom nav z-110');
assert(!liveBoardModals.includes('id="schedule-modal" class="fixed inset-0 bg-black bg-opacity-70 z-[90]'), 'upcoming trains no longer z-90 under the nav');
assert(liveBoardModals.includes('id="modal-title-route"'), 'upcoming title has a shrink-to-fit route line');
assert(liveBoardModals.includes('id="modal-title-day"'), 'upcoming title has a day row for Tomorrow');
assert(liveBoardModals.includes('id="route-modal-close-btn"'), 'Select Route Close has an id');

const liveBoardUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
assert(liveBoardUi.includes('fitScheduleModalRouteTitle'), 'upcoming route title shrinks to one line');
assert(liveBoardUi.includes('pinRouteIfRegionHasNoDefault'), 'first route pick in a new region is pinned');
assert(liveBoardUi.includes('syncRouteModalCloseBtn'), 'Select Route Close syncs to current route');

const mapTab = readFileSync(new URL('../src/lib/map-tab.js', import.meta.url), 'utf8');
assert(!mapTab.includes('window.__ntCloseInAppSheet ='), 'Map tab does not stub in-app sheet Close');
assert(mapTab.includes("type: 'nt-map-focus-route'"), 'Map tab focuses the pinned corridor, not GPS');
assert(mapTab.includes('Map isn’t available offline'), 'Map tab has an offline saved-copy fallback');
assert(mapTab.includes('&region='), 'Map tab iframe boots with the selected region');
assert(mapApp.includes('if (!isMapTabEmbed())'), 'Map tab ignores the GPS map session region');
assert(mapApp.includes("data.type === 'nt-map-focus-route'"), 'embedded map accepts a pinned-route focus message');

const mapView = readFileSync(new URL('../src/components/MapView.astro', import.meta.url), 'utf8');
assert(mapView.includes("withBase('/map.html')"), 'Map tab iframe loads map.html not the SPA');
assert(!mapView.includes("withBase('/map')?embed"), 'Map tab does not use extensionless /map');

const astroCfg = readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8');
assert(astroCfg.includes('/\\/map(?:\\.html)?(?:$|[/?#])/'), 'SW navigateFallback denylists /map');
assert(astroCfg.includes('ignoreURLParametersMatching'), 'SW matches map.html even with embed/v query params');

assert(layout.includes('nt-map-iframe-escape'), 'SPA in a map iframe hides nested chrome');

const hubModals = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
assert(hubModals.includes('nt-nearby-card') && hubModals.includes('id="nt-nearby-dismiss"'), 'trains near you has a pack card and a close control');
assert(!/id="nt-nearby-list"[^>]*flex-1/.test(hubModals), 'an empty trains-near-you list does not grow into a blank slab');
assert(css.includes('#nt-nearby-list:empty') && css.includes('#nt-nearby-dismiss'), 'trains near you close sits on the pack surface');
assert(hubModals.includes('id="messages-thread-file"'), 'messages thread has attachment input');
assert(hubModals.includes('id="messages-thread-contact"'), 'messages thread has optional contact field');
assert(hubModals.includes('id="messages-thread-privacy"'), 'Feedback Hub contact row has Privacy Policy');
assert(hubModals.includes('aria-label="Privacy Policy"'), 'privacy control is the lock button');
{
    const threadPrivacy = hubModals.match(/id="messages-thread-privacy"[\s\S]*?<\/button>/);
    assert(!!threadPrivacy && !/>\s*Privacy Policy\s*</.test(threadPrivacy[0]), 'privacy lock has no PRIVACY POLICY text');
}
assert(hubModals.includes('Feedback Hub'), 'thread modal is titled Feedback Hub');
assert(hubModals.includes('id="messages-thread-send"') && hubModals.includes('rounded-full bg-blue-600'), 'Feedback Hub send is a circular button');
assert(hubModals.includes('data-feedback-scroll'), 'long feedback form has its own keyboard-safe scroller');
assert(hubModals.includes('--nt-feedback-vv-height'), 'feedback overlays use visible viewport height');
assert(hubModals.includes('align-items: stretch'), 'Feedback Hub fills the screen');
assert(hubModals.includes('padding-bottom: 0'), 'Feedback Hub has no gap above the keyboard');
assert(/#messages-thread-modal \{\s*position: absolute;\s*inset: 0;/.test(hubModals), 'Feedback Hub fills #nt-shell like the Community tab');
assert(!/#messages-thread-modal \{[^}]*height: var\(--nt-feedback-vv-height/.test(hubModals), 'Feedback Hub CSS does not freeze a copied visualViewport height');
assert(!/#messages-thread-modal \{[^}]*var\(--nt-shell-h/.test(hubModals), 'Feedback Hub CSS does not copy a measured shell height');
assert(hubModals.includes('height: 100%'), 'Feedback Hub card height matches the keyboard-safe overlay');
assert(!hubModals.includes('h-[min(90dvh,40rem)]'), 'Feedback Hub is not a centered 40rem card');
assert(hubModals.includes('items-stretch justify-center p-0'), 'Feedback Hub overlay has no inset gap');
assert(hubModals.includes('items-center justify-center p-4'), 'Send Feedback overlay is centered in the visible viewport');
assert(!hubModals.includes('items-end justify-center p-4 pb-0'), 'Send Feedback is not docked to the keyboard like Hub');
assert(hubModals.includes('display: flow-root'), 'inbox message text contains floated timestamps');
assert(/#feedback-modal \{\s*align-items: center;/.test(hubModals), 'Send Feedback CSS keeps align-items center');
assert(/#messages-thread-modal \{\s*align-items: stretch;/.test(hubModals), 'Feedback Hub CSS stretches full screen');
assert(/#messages-thread-modal \{\s*align-items: stretch;\s*justify-content: center;/.test(hubModals), 'Feedback Hub CSS centers the sheet horizontally');
assert(!/#messages-thread-modal \{\s*align-items: flex-end;/.test(hubModals), 'Feedback Hub CSS no longer docks with flex-end');
assert(hubModals.includes('id="cache-clear-modal"'), 'Check for Updates has a confirm modal');
assert(hubModals.includes('id="phone-reset-modal"') && hubModals.indexOf('phone-reset-modal') < hubModals.indexOf('M19 7l-.867 12.142A2'), 'Reset this App uses the same icon sheet as Check for Updates');
assert(hubModals.includes('id="account-signout-modal"'), 'Sign out opens a confirm sheet');
assert(hubModals.includes('id="account-restore-modal"'), 'A deleted account asks before it comes back');
assert(hubModals.includes('You have been on Next Train within the last 3 months. Do you want to reactivate the old account?'), 'Restore ask names the 3 month return');
assert(hubModals.includes('>Cancel sign-in</button>') && hubModals.includes('>Reactivate</button>'), 'Restore ask offers Reactivate or Cancel sign-in');
assert(!hubModals.includes('id="account-signout-confirm"'), 'Sign out no longer expands inside Account');
assert(/\.planner-trip-fare \{[\s\S]*?background-color: transparent/.test(css), 'Trip fare is a quiet hairline button');
assert(css.includes('html[data-colour-pack="earthy"] .planner-trip-fare'), 'Earthy Trip fare keeps a visible edge');
assert(hubModals.includes('id="cache-clear-confirm-btn"'), 'Check for Updates confirm has Update');
assert(hubModals.includes('This downloads the latest app onto this phone, then restarts Next Train.'), 'Check for Updates confirm explains the restart');
assert(hubModals.includes('Your pinned route stays.'), 'Check for Updates confirm says the pinned route stays');
assert(!hubModals.includes('the look goes back to Classic light'), 'Check for Updates confirm does not reset the look to Classic light');
assert(!hubModals.includes('stuck copy'), 'Check for Updates does not mention stuck copy');
assert(hubModals.includes('id="messages-thread-contact-hint"'), 'Feedback Hub contact hint is present');
assert(hubModals.includes('#messages-thread-contact.nt-contact-invalid'), 'invalid contact uses a red border');
assert(hubModals.includes('Unofficial & independent'), 'About unofficial pill present');
assert(hubModals.includes('bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-100'), 'About unofficial pill uses readable surface contrast');
assert(hubModals.includes('#feedback-panel .inbox-bubble-own'), 'admin inbox shares WhatsApp own-bubble tokens');
assert(hubModals.includes('#feedback-panel .inbox-bubble-other'), 'admin inbox shares WhatsApp other-bubble tokens');
assert(hubModals.includes('#feedback-panel .feedback-thread-chat'), 'admin thread wallpaper selector');
assert(hubModals.includes('nt-pack-wallpaper'), 'Feedback Hub uses the shared pack wallpaper');
assert(
    /#feedback-panel \.feedback-thread-chat\.nt-pack-wallpaper > \* \{[^}]*pointer-events:\s*auto;/.test(hubModals),
    'feedback chat children stay tappable under the inherited wallpaper pointer-events'
);
assert(hubModals.includes('#roadmap-body.nt-pack-surface'), 'Roadmap wallpaper styling follows the interactive surface class');
assert(!hubModals.includes('#roadmap-body.nt-pack-wallpaper'), 'Roadmap has no stale decorative-only wallpaper selector');
assert(!hubModals.includes('background: #efeae2'), 'Feedback Hub dropped the #efeae2 wallpaper wash');
assert(hubModals.includes('#d9fdd3'), 'own bubble is WhatsApp green');
assert(hubModals.includes('#005c4b'), 'dark own bubble is WhatsApp teal');

const mapPage = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
assert(mapPage.includes('aria-label="Network Lines"'), 'Network Lines is a labelled SVG button');
assert(!mapPage.includes('map-lines-label'), 'Network Lines dropped the wide text label');
assert(mapPage.includes('id="map-back-wrap"') && mapPage.includes('id="map-top-controls"'), 'Back sits in the map top chrome row');
assert(mapPage.includes('max-height: min(38vh, 280px)'), 'Network Lines panel is compact');
assert(mapPage.includes('rgba(255, 255, 255, 0.78)'), 'Network Lines panel is see-through');
assert(mapPage.includes('top: max(0.5rem, env(safe-area-inset-top, 0px))'), 'standalone map chrome clears the status bar');
assert(mapPage.includes('--map-chrome-h'), 'map chrome shares one height token');
assert(mapPage.includes('<button type="button" id="map-back-link"'), 'Back is a button like WC / sun / Network Lines');
assert(!mapPage.includes('<a id="map-back-link"'), 'Back is not an <a> (links stay taller than the square chrome)');
assert(mapPage.includes('id="map-back-link"') && mapPage.includes('class="map-chrome-btn map-chrome-btn-wide"'), 'Back uses the same chrome button height as WC');
assert(!mapPage.includes('id="map-reset-line-btn"'), 'Show all lines is not a second top-bar button');
assert(mapPage.includes('#map-back-link'), 'Back height is locked on the button id');
assert(!mapPage.includes('onclick="toggleLegend()"'), 'Network Lines is a button without inline onclick');
assert(mapPage.includes('id="legend-toggle-btn"') && mapPage.includes('aria-haspopup="true"'), 'Network Lines is a disclosure button');
assert(mapPage.includes('.legend-container { display: block; }'), 'Network Lines button is visible before map data loads');
assert(mapPage.includes('var(--nt-surface'), 'map chrome follows colour-pack surface');
assert(!mapPage.includes('text-blue-700 dark:text-blue-300'), 'GP button dropped hardcoded blue');
assert(!mapPage.includes('map-chrome-btn text-amber-500'), 'theme toggle dropped hardcoded amber');
assert(mapPage.includes('id="map-fullscreen-btn"'), 'Map tab has a full screen control under the theme toggle');
assert(mapPage.includes('function inMapTab()'), 'map embed detects the Map tab');
assert(mapPage.includes('if (inMapTab()) return false;'), 'Map tab iframe is not treated as the sidenav sheet');
assert(!mapPage.includes("typeof window.parent.__ntCloseInAppSheet === 'function'"), 'map embed does not treat CloseInAppSheet as the sheet');
assert(mapPage.includes("frame.id === 'seo-station-map-frame'") && mapPage.includes("querySelector('[data-seo-station-map-close]')") && mapPage.includes('closeBtn.click()'), 'SEO map Back presses the parent Close Map button');

const board = readFileSync(new URL('../src/components/LiveBoard.astro', import.meta.url), 'utf8');
assert(board.includes('min-h-[2.875rem]'), 'route pill min-height follows rem scale');
assert(board.includes('h-[3.375rem]'), 'station field height follows rem scale');
assert(board.includes('id="view-full-timetable-btn"'), 'timetable CTA present');
assert(board.includes('grid-cols-[3rem_1fr_3rem]'), 'timetable CTA is calendar | centred copy | chevron');
assert(board.includes('items-center justify-center leading-tight text-center'), 'timetable copy is centred');
assert(!board.includes('items-start leading-tight text-left'), 'timetable copy is no longer left-aligned');
assert(!board.includes('absolute right-3 top-1/2'), 'timetable chevron is in the grid, not absolutely pinned');
assert(board.includes('w-8 h-8'), 'timetable calendar spans both CTA lines');
assert(board.includes('rect x="3" y="4" width="18" height="18"'), 'timetable CTA has calendar SVG');
assert(board.includes('M8 14h.01M12 14h.01'), 'timetable calendar has day dots');
assert(board.includes('>View Full Timetable</span>') && !board.includes('VIEW FULL TIMETABLE'), 'timetable label is View Full Timetable');
assert(board.includes('id="last-updated-date"'), 'effective date element exists');
assert(/id="view-full-timetable-btn"[\s\S]{0,1200}id="last-updated-date"/.test(board), 'effective date sits inside the timetable button');
assert(!board.includes('id="share-app-btn"'), 'board footer no longer has Share App');
assert(!board.includes('id="feedback-btn"'), 'board footer no longer has Feedback');

const sidenavShare = readFileSync(new URL('../src/components/Sidenav.astro', import.meta.url), 'utf8');
assert(sidenavShare.includes('id="settings-share-btn"'), 'Share App lives in Options');
assert(sidenavShare.includes('id="settings-feedback-btn"'), 'Feedback Hub stays in Options');
assert(sidenavShare.includes('Feedback Hub'), 'Options row is labelled Feedback Hub');
assert(!sidenavShare.includes('Earthy is cream paper'), 'Earthy blurb removed from Theme accordion');
assert(sidenavShare.includes('setPrefsOpen(false, false)'), 'Theme accordion starts collapsed');

const uiJs = readFileSync(new URL('../src/lib/ui.js', import.meta.url), 'utf8');
assert(uiJs.includes('export function triggerNavTick'), 'bottom-nav tap has its own short tick');
assert(uiJs.includes('export function glideBottomNavPill'), 'bottom-nav selection chip snaps to the tapped tab');
assert(uiJs.includes('const still = true'), 'bottom-nav selection chip does not travel across the bar');
assert(uiJs.includes('export function bindToggleSquash'), 'toggle thumbs squash on press and travel');
assert(!uiJs.includes("pill.style.opacity = '0'"), 'the shared pill is not left invisible after the bar appears');
assert(uiJs.includes('navigator.vibrate(10)'), 'the tab tick is a 10ms vibration');
assert(indexPage.includes('window.triggerNavTick?.()'), 'bottom-nav taps use the short tick');
assert(!indexPage.includes('window.triggerHaptic?.()'), 'bottom-nav taps do not use the longer haptic');
{
    const finishAt = uiJs.indexOf('const finish = (e) =>');
    const endAt = uiJs.indexOf("contentArea.addEventListener('touchend', finish");
    const swipeFinish = finishAt >= 0 && endAt > finishAt ? uiJs.slice(finishAt, endAt) : '';
    assert(swipeFinish.includes('switchTab(nextTab)') && !swipeFinish.includes('triggerNavTick') && !swipeFinish.includes('triggerHaptic'), 'a horizontal swipe does not vibrate');
}
assert(layout.includes('#view-community.view-section.active {\n        padding-bottom: calc(var(--nt-nav-h, 4rem) + var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px)));'), 'Community padding meets the bottom bar without a canvas strip');
assert(uiJs.includes('safeCur === lastTab'), 'last content tab swipe-left opens Options');
assert(uiJs.includes('canAccessPilotSurface'), 'swipe and hash restore respect pin-gated Map/Community');
assert(uiJs.includes("m.openAppHub"), 'planner swipe-left calls openAppHub');
assert(uiJs.includes("modalId === 'route-modal' && !$currentRouteId.get()"), 'Select Route cannot close onto an empty board');

const hubJs = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
assert(hubJs.includes('openInboxReactionsModal(row, listOf())'), 'a Feedback Hub reaction chip opens who reacted');
assert(hubJs.includes('inbox-reactions-modal'), 'Feedback Hub who-reacted sheet is a modal');
assert(hubJs.includes('mt-auto flex max-h-[78vh]'), 'Feedback Hub reactions sit on the bottom edge');
assert(css.includes(':not(#inbox-reactions-modal)'), 'Feedback Hub reactions are not lifted by the bottom-nav clearance');
assert(css.includes('#inbox-reactions-modal {\n  padding: 0 !important;'), 'Feedback Hub reactions have no padding under the card');
assert(uiJs.includes('function ensureSheetGrab'), 'a pull-down sheet grows the grab line');
assert(uiJs.includes('ensureSheetGrab(modal)'), 'opening a sheet adds the grab line');
assert(readFileSync(new URL('../src/components/PlannerModals.astro', import.meta.url), 'utf8').includes('data-sheet-grab'), 'Trip fare shows the pull-down line');
assert(uiJs.includes("'inbox-reactions-modal': '#inbox-reactions'"), 'Feedback Hub reactions close on Back');
assert(hubJs.includes('collapsePrefsAccordion'), 'opening Options collapses Theme & Preferences');
assert(hubJs.includes('autosizeMessagesThreadInput'), 'Feedback Hub composer grows before scrolling');
assert(hubJs.includes('syncFeedbackModalViewport'), 'feedback overlays resize when the keyboard opens');
assert(hubJs.includes('clearHubInlineGeometry'), 'Feedback Hub clears inline geometry from older builds');
assert(
    /if \(id === 'messages-thread-modal'\) \{\s*clearHubInlineGeometry\(modal, card\);\s*return;\s*\}/.test(hubJs),
    'Feedback Hub geometry is CSS only, never a measured pixel height'
);
assert(hubJs.includes("field.closest?.('#messages-thread-form')"), 'Hub composer does not scroll the sheet while typing');
assert(!hubJs.includes('const coverH = Math.max(height, height + top)'), 'Feedback Hub does not stretch past the visual hole');
assert(hubJs.includes("id === 'messages-thread-modal'"), 'Feedback Hub is sized separately from Send Feedback');
assert(!hubJs.includes("id === 'messages-thread-modal' || id === 'account-modal'"), 'Account is not keyboard-shrunk with Feedback Hub');
assert(hubJs.includes('keepFeedbackFieldVisible'), 'focused feedback fields scroll inside the modal');
assert(hubJs.includes('editing && vv?.height'), 'Feedback Hub uses live visualViewport height while typing');
assert(hubJs.includes('modal.style.maxHeight'), 'Feedback Hub maxHeight follows the keyboard');
assert(hubJs.includes('fieldRect.height > availableHeight'), 'tall feedback fields align their first line inside a short scroller');
assert(hubJs.includes('window.visualViewport?.height || window.innerHeight'), 'feedback composer growth uses visible height');
assert(hubJs.includes('Always show contact + privacy lock'), 'Feedback Hub contact row stays visible when signed in');
assert(!/if \(signedIn\) \{[\s\S]{0,80}row\.classList\.add\('hidden'\)/.test(hubJs), 'signed-in contact row is not hidden');
assert(hubJs.includes('resetLookToClassicLight'), 'Check for Updates resets look to Classic light');
assert(hubJs.includes('openCacheClearConfirm'), 'Check for Updates asks before downloading');
assert(hubJs.includes('window.__ntOpenNetworkMapSheet'), 'sidenav Network Map still opens the in-app sheet');
assert(hubJs.includes('window.__ntFullscreenMapTab'), 'Map tab fullscreen stays on the tracking map');
assert(hubJs.includes('window.__ntInAppSheetOpen = true'), 'in-app sheet open flag is set');
assert(hubJs.includes('min-h-[2.25rem]'), 'sheet Back uses the same 2.25rem box as map chrome');
assert(!hubJs.includes('py-2.5 px-4 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none'), 'sheet Back dropped the taller py-2.5 padding');

const delayReports = readFileSync(new URL('../src/lib/delay-reports.js', import.meta.url), 'utf8');
assert(delayReports.includes('isAdminAuthed'), 'train title flags require admin auth');
assert(delayReports.includes('!isDelayReportsUiEnabled(routeId) || !isAdminAuthed()'), 'flags skipped unless admin authed');
assert(delayReports.includes('openReportsFeedSheet'), 'banner VIEW opens the reports list');
assert(delayReports.includes('function reportStationLabel'), 'report surfaces sentence-case station names');
assert(!delayReports.includes('Pending:'), 'board cards do not show Pending chips');
assert(!delayReports.includes('Verify delay'), 'board cards do not show Verify delay');

assert(layout.includes('html.nt-in-app body.nav-bottom:not(.nt-immersive) #bottom-nav.bottom-nav-bar'), 'in-app bottom nav floats over the board');
assert(layout.includes('html.nt-in-app body.nav-bottom:not(.nt-immersive) #app-scroll'), 'scroll canvas shows around the floating pill');
assert(layout.includes('window.ntFitAppViewport'), 'Layout exposes ntFitAppViewport for PWA/TWA inset');
assert(layout.includes('window.ntRecoverAppViewport'), 'Layout recovers bottom nav after browser Signed-in toasts');
assert(layout.includes('navNeedsRecover'), 'Layout detects blank space under the bottom nav');
assert(layout.includes('--nt-sys-bottom'), 'Layout still measures --nt-sys-bottom for the pill offset');
assert(!layout.includes('pinBottomNav'), 'bottom nav has no synthetic geometry pin');
assert(!layout.includes('--nt-nav-lift'), 'bottom nav has no synthetic lift token');
assert(layout.includes('html.nt-standalone.nt-in-app body.nav-bottom:not(.nt-immersive) #bottom-nav.bottom-nav-bar'), 'standalone oval clears the home indicator');
assert(layout.includes('padding-bottom: var(--nt-sys-bottom, env(safe-area-inset-bottom, 0px));'), 'standalone bar pads the home indicator inside the header colour');
assert(layout.includes('if (!markStandalone()) sys = 0'), 'Safari does not lift the oval by the home-indicator inset');
assert(layout.includes('100svh'), 'shell first-paint height falls back to 100svh');
assert(layout.includes('Never use Math.max(inner, client)'), 'shell height never grows past the visible frame');
assert(layout.includes('--nt-vv-h'), 'layout exposes visual viewport height for keyboard overlays');
assert(layout.includes('#nt-shell #messages-thread-modal.fixed'), 'Feedback Hub is not locked to --nt-app-h');
assert(/#nt-shell #messages-thread-modal\.fixed \{\s*position: absolute !important;\s*inset: 0 !important;/.test(layout), 'Feedback Hub fills #nt-shell like the Community tab');
assert(!/#nt-shell #messages-thread-modal\.fixed \{[^}]*var\(--nt-(app-h|shell-h|vv-h|feedback-vv)/.test(layout), 'Feedback Hub is not sized from a measured viewport token');
assert(layout.includes('hubOn'), 'keyboard keeps Feedback Hub shell height like Community');
assert(
    css.includes(':not(#messages-thread-modal):not(#account-modal):not(#admin-reply-modal)')
        && css.includes(':not(#changelog-modal)')
        && css.includes('> div'),
    'Feedback Hub, Account, and Co-Pilot cards are not capped by the bottom-nav clearance that left the slab'
);
assert(
    css.includes(':not(#messages-thread-modal):not(#account-modal):not(#admin-reply-modal)')
        && css.includes(':not(#schedule-day-modal)')
        && css.includes('padding-bottom: calc(4.5rem'),
    'Feedback Hub, Account, and Co-Pilot do not get the bottom-nav padding meant for centred cards'
);
assert(layout.includes('#nt-shell #account-modal.fixed'), 'Account overlay is a full-screen page');
assert(/#nt-shell #account-modal\.fixed \{\s*\/\*[\s\S]*?\*\/\s*position: absolute !important;\s*inset: 0 !important;/.test(layout), 'Account fills #nt-shell without measured viewport height');
assert(!/#nt-shell #account-modal\.fixed \{[^}]*var\(--nt-(app-h|shell-h|vv-h)/.test(layout), 'Account is not sized from a stale viewport token');
assert(layout.includes('html.nt-full-overlay #nt-shell'), 'full-screen overlays cover the blue chrome strip');
assert(layout.includes('html.nt-full-overlay::before'), 'full-screen overlays paint only the URL-bar strip');
assert(!/html\.nt-full-overlay #nt-shell,[\s\S]{0,80}top:\s*0/.test(layout), 'full overlay does not zero #nt-shell top');
assert(!/html\.nt-full-overlay,[\s\S]{0,80}html\.nt-full-overlay body \{[\s\S]{0,80}background-color:\s*#fff/.test(layout), 'full overlay does not paint html/body white');
assert(!layout.includes('header-meta #current-day') || !/header-meta #current-day[\s\S]{0,80}0\.65rem/.test(layout), 'compact chrome does not force the day line to 0.65rem');
assert(!layout.includes('interactive-widget=overlays-content'), 'layout viewport meta does not overlay-lock the IME');
assert(layout.includes('lastLayoutH'), 'keyboard keeps full-screen layout height so the oval stays put');
assert(layout.includes('lastFullLayoutH'), 'keyboard does not overwrite the full-screen layout height');
assert(layout.includes('lastShellH'), 'keyboard keeps a last-visible shell fallback');
assert(layout.includes('function atLeastFull'), 'shell height ignores sub-240 first readings');
assert(layout.includes("localStorage.getItem('welcomeSeen') === 'true'"), 'returning users skip the 14.1 overlay before first paint');
assert(layout.includes("sessionStorage.getItem('nt_shell_warm') === '1'"), 'warm same-session navigations skip the 14.1 overlay');
assert(layout.includes('if (seen || warm) document.documentElement.classList.add(\'nt-shell-ready\')'), 'welcomeSeen or warm stamps nt-shell-ready');
assert(layout.includes('html.nt-shell-ready #loading-overlay { display: none !important; }'), 'ready sessions hide the gray overlay');
assert(layout.includes('loading-logo-splash.webp'), 'layout preloads the 14.1 64px splash logo');
assert(!layout.includes('id="loading-overlay"'), '14.1 boot cover is not in the layout body');
assert(!layout.includes('isDefiniteBrowser'), '14.1 boot does not classify TWA vs browser');
assert(!layout.includes('nt-boot-installed'), '14.1 boot does not stamp a splash-hold class');
assert(!layout.includes("style={unlockShellEarly ? 'background-color:#1d4ed8' : undefined}"), '14.1 html first bytes are not forced OS-splash blue');
assert(/<body[^>]*>\s*<RecoveryLifeline \/>/.test(layout), 'lifeline stays the first app body node');
assert(layout.includes('--nt-shell-top'), 'shell is pinned below overlay chrome');
assert(layout.includes('--nt-shell-h'), 'shell height follows the visible hole');
assert(layout.includes('missing < 180'), 'URL-bar overlay uses the missing layout strip, not an invented tray');
assert(layout.includes('var tabletWide = (window.innerWidth || 0) >= 768'), 'iPad does not treat a bottom toolbar gap as a top inset');
assert(layout.includes('if (!tabletWide && shellTop < 1 && layoutH > shellH + 8)'), 'phones still lift the shell under a top URL bar');
assert(layout.includes('Pin #nt-shell to the LIVE visual hole'), 'keyboard sizes the shell to the live visual hole');
assert(layout.includes('#app-scroll:has(#view-map.active)'), 'Map still locks #app-scroll');
assert(layout.includes('#view-community.view-section.active'), 'Community composer sits above the IME');
assert(/#view-community \.community-pane \{\s*flex: 1 1 auto;/.test(layout), 'Community pane fills leftover height like Feedback Hub');
assert(/html\.nt-keyboard\.nt-in-app body\.nav-bottom:not\(\.nt-immersive\) #view-community\.view-section\.active \{[\s\S]*?flex:\s*1 1 auto;[\s\S]*?height:\s*auto;/.test(layout), 'Community keyboard keeps the stable lab flex-height logic');
assert(!/html\.nt-keyboard\.nt-in-app body\.nav-bottom:not\(\.nt-immersive\) #view-community\.view-section\.active \{[\s\S]*?height:\s*var\(--nt-vv-h/.test(layout), 'Community view is not double-positioned by visualViewport height');
assert(/html\.nt-keyboard\.nt-in-app body\.nav-bottom:not\(\.nt-immersive\) #view-community \.community-pane \{\s*flex: 1 1 auto;/.test(layout), 'Community keyboard pane does not shrink to fit the Next Train header');
assert(!/#view-community \.community-feed-scroll \{\s*padding-bottom:\s*6\.5rem/.test(layout), 'Community feed does not reserve a second composer gap');
assert(layout.includes('#community-composer-dock'), 'Community composer docks above the IME');
assert(layout.includes('html.nt-keyboard #messages-thread-form'), 'Feedback Hub composer docks above the IME like Community');
assert(layout.includes('--nt-kb-h'), 'keyboard exposes IME height for the composer dock');
assert(layout.includes('Community must not: leave the shell at full size'), 'Community keyboard leaves Next Train free to scroll away');
assert(!/html\.nt-keyboard[\s\S]{0,500}#app-scroll:has\(#view-community\.active\) \{\s*overflow:\s*hidden/.test(layout), 'Community keyboard does not freeze #app-scroll');
assert(!/html\.nt-keyboard[\s\S]{0,220}calc\(var\(--nt-shell-h/.test(layout), 'Community keyboard does not pad by frozen shell minus visual');
assert(layout.includes('border-width: 0 !important'), 'phone in-app drops the card hairline');
assert(layout.includes('Layout height never follows visualViewport'), 'keyboard does not shrink --nt-app-h');
assert(layout.includes('body.modal-active #dev-modal > div'), 'admin canvas grows with its lists');
assert(layout.includes('body.modal-active #dev-modal') && layout.includes('background-color: var(--nt-canvas)'), 'admin overlay canvas follows the pack, not a fixed gray');
assert(layout.includes('classList.toggle(\'nt-keyboard\''), 'keyboard class is stamped on html');
assert(layout.includes('var keyboard = !embedded && gap > 140'), 'Android keyboard test is still the gap');
assert(layout.includes('if (pinch && !editing) keyboard = false'), 'pinch zoom does not hide the bottom bar');
assert(layout.includes('function isIOS()'), 'iPhone keyboard pan has its own check');
assert(layout.includes("iosKbMode = 'pan'"), 'an iPhone pan docks from offsetTop only');
assert(layout.includes("iosKbMode = 'flush'"), 'an already-shrunk iPhone layout does not add a second inset');
assert(layout.includes('iosHoldBaseline'), 'an iPhone keyboard frame does not replace the full shell height');
assert(layout.includes('padding-bottom: 0 !important'), 'in-app shell has no tray pad under the pill');
assert(!layout.includes('sys = 48'), 'no invented 48px Android tray under the pill');
assert(layout.includes('android-app://'), 'TWA referrer is treated as standalone');
assert(layout.includes('nt-standalone'), 'standalone class is stamped on html');
assert(css.includes('#bottom-nav .bottom-nav-item.is-active'), 'active tab has a highlight rule');
assert(css.includes('--nt-chrome-nav-active'), 'active tab highlight uses the pack token');
assert(!css.includes("color-mix(in srgb, #fff 16%, var(--nt-chrome-nav))"), 'active tab dropped the loud 16% mix');
assert(css.includes('border-bottom-left-radius: 1.25rem'), 'sidenav bottom-left is rounded above the oval');
assert(css.includes('border-top-left-radius: 1.25rem'), 'sidenav top-left matches the bottom curve');
assert(layout.includes('border-top-left-radius: 1.25rem'), 'sidenav top curve is in the shell rule');
assert(layout.includes('top: env(safe-area-inset-top, 0px)'), 'sidenav top curve clears the status bar');
assert(layout.includes('body.nav-bottom:not(.nt-immersive) #sidenav-overlay'), 'Options overlay has a dedicated rule');
assert(/#sidenav-overlay \{\s*inset:\s*0;/.test(layout), 'Options scrim covers the full viewport including under the oval');

const recovery = readFileSync(new URL('../src/lib/recovery.js', import.meta.url), 'utf8');
assert(recovery.includes('visibilityState'), 'recovery counts visible time only');
assert(recovery.includes('overlayStillBlocking'), 'auto-lifeboat requires the loading overlay');
assert(!recovery.includes("if (!board || !tabs) return true"), 'recovery does not treat hidden top tabs as a crash');
assert(recovery.includes('view-trip-planner'), 'planner tab is a healthy shell');
assert(!recovery.includes('LOADER_ESCAPE_MS'), '14.1 App stuck link is on the overlay immediately');
assert(!recovery.includes('INSTALLED_SPLASH_MS'), '14.1 recovery has no 8s splash-color hold');
assert(!recovery.includes('BROWSER_SLOW_BOOT_MS'), '14.1 recovery has no browser slow-boot clock');
assert(!recovery.includes('onStartingCoverElapsed'), '14.1 App stuck is not gated on Starting copy');

const bootLogic = readFileSync(new URL('../src/lib/logic.js', import.meta.url), 'utf8');
assert(bootLogic.includes('markSchedulesCoreReady'), 'cached schedules stabilize the shell immediately');
assert(bootLogic.includes('loadBundledScheduleDump'), 'empty IDB falls back to the host dump');
assert(bootLogic.includes('data/full-database.json'), 'bundled dump path is this repo public/data');

const appUpdate = readFileSync(new URL('../src/lib/app-update.js', import.meta.url), 'utf8');
assert(!appUpdate.includes('await caches.delete(name)'), 'force-update does not wipe Cache Storage');
assert(!appUpdate.includes('await registration.unregister()'), 'force-update does not unregister every worker');
assert(appUpdate.includes('You are offline. Using saved times'), 'offline force-update keeps the cached shell');
assert(appUpdate.includes("New SW active — applying on next launch"), 'controllerchange keeps the session without a pending token');

assert(plannerModals.includes('Germiston or Bellville'), 'planner instructions use Bellville as the WC hub example');
assert(!plannerModals.includes('Germiston or Koedoespoort'), 'planner instructions dropped Koedoespoort example');

assert(!css.includes('th.nt-excl-head'), 'NO SVC header does not shift the train number with extra padding');

const rendererGrid = readFileSync(new URL('../src/lib/renderer.js', import.meta.url), 'utf8');
assert(rendererGrid.includes('See upcoming trains') && rendererGrid.includes('class="nt-upcoming-link"'), 'See upcoming trains is sentence case with a chevron row');
assert(!rendererGrid.includes('See Upcoming Trains'), 'the old all-caps upcoming strip is gone');
assert(rendererGrid.includes("isExport ? '' : 'border-gray-300 dark:border-gray-700'"), 'export grid skips pack border classes; in-app borders stay');
assert(rendererGrid.includes("const borderColor = '#e5e7eb'"), 'export grid lines stay light grey');
assert(rendererGrid.includes('isExport ? " font-mono font-bold" : " font-mono font-medium"'), 'export times are bold; in-app grid times stay medium');
assert(rendererGrid.includes("isExport ? '21px' : '14px'") && rendererGrid.includes('headerContent = stack(`${banIcon} NO SVC`'), 'in-app NO SVC occupies the status row above the train number');
assert(rendererGrid.includes('font-size:18px') && rendererGrid.includes('font-weight:400') && rendererGrid.includes('line-height:14px;'), 'export train IDs are larger and regular weight; in-app IDs stay 14px');
assert(!rendererGrid.includes('nt-station-col, th:first-child'), 'export snapshot does not restyle the station column beyond the old renderer');
assert(!rendererGrid.includes('nt-selected-wash-strong'), 'the next-train column uses the station-row wash');
assert(rendererGrid.includes("currentStickyCellClass = isExport ? 'nt-station-col' : 'nt-station-col nt-selected-wash"), 'the selected station row keeps the quiet wash');
assert(css.includes('#grid-container :is(td, th).nt-station-col'), 'the in-app station column sits a step off the time columns');
assert(!css.includes('nt-selected-wash-strong'), 'the strong train-column wash is gone');
assert(css.includes('data-pilot-map'), 'bottom nav grows when Map is pin-gated on');
assert(css.includes('#bottom-nav-map:not(.hidden)'), 'a cached Map pilot flag cannot force the tab visible');
assert(css.includes('--nt-nav-h: 4.15rem'), 'five open tabs use a taller bar');
assert(css.includes('clamp(10.5px, 3vw, 12.5px)'), 'five-tab labels stay readable and on one line');
assert(css.includes('data-pilot-community'), 'bottom nav grows when Community is on');

const adminChrome = readFileSync(new URL('../src/lib/admin-chrome.js', import.meta.url), 'utf8');
assert(adminChrome.includes('getPinnedRouteIds'), 'pilot chrome reads pinned routes');
assert(adminChrome.includes("safeStorage.getItem('defaultRoute_' + region)"), 'pilot access uses pin keys, not the viewed corridor');
assert(adminChrome.includes('FEATURE_KEYS.MAP_TAB'), 'Map tab is a pin-gated feature');
assert(adminChrome.includes('isCommunityOpenInRegion'), 'Community stays on unless this region is blocked or the tab is killed');
assert(adminChrome.includes("if (surface === 'account') return true"), 'Account is on for every commuter');
assert(adminChrome.includes("addEventListener('accountchange'"), 'Account row reappears when someone signs in');
assert(adminChrome.includes('placeAccountSettings'), 'Theme stays on the Account page');

const liveBoard = readFileSync(new URL('../src/lib/live-board.js', import.meta.url), 'utf8');
assert(liveBoard.includes('return "Departing now"') && !liveBoard.includes('"(Departing now)"'), 'departing now is the words, without parentheses');
assert(liveBoard.includes('(in ${minutes} min)'), 'other countdowns keep their parentheses');
assert(liveBoard.includes('Next Train to'), 'the direction heading uses the Next Train name');
assert(liveBoard.includes('isAdminAuthed() && rule && rule.expiresAt'), 'exclusion Until line is admin-only');
assert(liveBoard.includes("timeEl.classList.add('hidden')"), 'commuters do not see exclusion expiry');

const adminJs = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
assert(adminJs.includes('id="exp-features-header"'), 'System Controls has Experimental features');
assert(adminJs.includes("'exp-map-enabled'") && adminJs.includes('id="community-tab-switch"') && adminJs.includes('blockedRegionIds') && adminJs.includes('blockedRouteIds'), 'Map stays experimental and Community can be blocked by region or route');
assert(adminJs.includes("I'm on it / live share") && adminJs.includes('Delay reports') && adminJs.includes('Community realtime') && adminJs.includes('Push notifications'), 'experimental accordion lists remaining grantable features');
assert(!adminJs.includes("{ key: 'tripPrice', label: 'Trip price' }"), 'Trip price is not a grantable experimental feature');
assert(!adminJs.includes("{ key: 'accounts', label: 'Accounts' }"), 'Accounts is not a grantable experimental feature');
assert(adminJs.includes('exp-feat-header') && adminJs.includes('exp-feat-body'), 'feature types are nested accordions');
assert(adminJs.includes('config/features.json'), 'experimental save writes config/features');
assert(adminJs.includes('signedInOnly: !!state.signedInOnly'), 'experimental save can limit a feature to signed-in accounts');
assert(adminJs.includes('config/feature_grants/'), 'feedback beta grants write config/feature_grants');
assert(adminJs.includes('grantableFeatures()') && adminJs.includes("routeIds: state.allRoutes ? ['*']"), 'save writes every grantable feature and keeps * for all-routes');
assert(css.includes('.nt-alert-reply'), 'alert Reply is styled separately from Close');
assert(css.includes('.nt-alert-source'), 'alert source has a quiet citation class');
assert(/\.nt-alert-source\s*\{[\s\S]*?font-size:\s*0\.6875rem/.test(css), 'alert source is smaller than body copy');
assert(/\.nt-alert-source\s*\{[\s\S]*?background:\s*transparent/.test(css), 'alert source is not a chip');
assert(/\.nt-alert-source\s*\{[\s\S]*?text-decoration-style:\s*dotted/.test(css), 'alert source link uses a dotted underline');
assert(css.includes('.nt-alert-card-footer'), 'alert footer is styled as two rows');
assert(css.includes('.nt-alert-meta-row'), 'alert source/time row is styled');
assert(css.includes('.nt-alert-action-row'), 'alert reactions/Reply row is styled');
assert(css.includes('.nt-alert-react-hang'), 'reaction chips hang off the card');
assert(/\.nt-alert-react-hang\s*\{[^}]*transform:\s*none/.test(css), 'reaction chips line up with Reply');
assert(!css.includes('transform: translateY(12px)'), 'reaction chips are not pushed below Reply');
assert(adminJs.includes("APP_MONTHS_SHORT") || readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8').includes("'Sept'"), 'app dates use Sept');
assert(/font\[size="4"\][^{]*\{[^}]*1\.05rem/.test(css), 'composer size 4 is the in-between tier');
assert(/font\[size="5"\][^{]*\{[^}]*font-weight:\s*inherit/.test(css), 'size 5 is not auto-bold');
assert(!/font\[size="5"\][^{]*\{[^}]*font-weight:\s*700/.test(css), 'size 5 dropped automatic 700 weight');
assert(/#alert-msg h3[\s\S]{0,80}font-weight:\s*800/.test(css), 'Title heading stays heavy');
assert(/#alert-msg \{\s*white-space:\s*pre-wrap;/.test(css), 'alert editor wraps with pre-wrap');
assert(css.includes('overflow-x: hidden'), 'rich text blocks hide horizontal overflow');
assert(adminJs.includes("currentSize === 4") && adminJs.includes('newSize = 4'), 'A+ cycles through size 4');
assert(adminJs.includes('border-b border-gray-300 dark:border-gray-600'), 'toolbar has a gap/border above the editor');

const richText = readFileSync(new URL('../src/lib/rich-text.js', import.meta.url), 'utf8');
assert(richText.includes('font[size="4"]'), 'shared rich-text CSS includes size 4');
assert(/font\[size="5"\][^{]*\{[^}]*font-weight: inherit/.test(richText), 'shared rich-text size 5 is not auto-bold');

// Premium primitives: one card, one button set, one sheet, painted from pack tokens.
['--nt-radius-card', '--nt-radius-control', '--nt-border-subtle', '--nt-shadow-card', '--nt-tonal', '--nt-tonal-fg'].forEach((token) => {
    assert(css.includes(`${token}:`), `appearance defines ${token}`);
});
['.nt-card {', '.nt-card-section', '.nt-type-display', '.nt-type-title', '.nt-type-caption', '.nt-eyebrow', '.nt-btn-primary', '.nt-btn-tonal', '.nt-btn-ghost', '.nt-btn-neutral', '.nt-btn-danger', '.nt-chip', '.nt-list-row', '.nt-icon-btn', '.nt-sheet', '.nt-confirm-card', '.nt-confirm-icon'].forEach((cls) => {
    assert(css.includes(cls), `primitive ${cls} exists`);
});
assert(/\.nt-card \{[^}]*background-color: var\(--nt-surface\)/.test(css), 'nt-card paints the pack surface');
assert(/\.nt-eyebrow \{[^}]*text-transform: none/.test(css), 'eyebrows are sentence case, not all caps');
assert(/\.nt-icon-btn\.hidden[\s\S]{0,120}display: none !important/.test(css), 'primitives still hide with .hidden');
const noCapsFiles = [
    'src/components/Sidenav.astro',
    'src/components/WelcomeModal.astro',
    'src/components/LiveBoard.astro',
    'src/components/TripPlanner.astro',
    'src/components/LiveBoardModals.astro',
    'src/lib/alerts-channel.js',
    'src/pages/offline.astro',
];
noCapsFiles.forEach((rel) => {
    const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
    assert(!/uppercase tracking-(widest|wider)/.test(src), `${rel} has no all-caps commuter labels`);
});
const hubConfirm = readFileSync(new URL('../src/components/HubModals.astro', import.meta.url), 'utf8');
['redirect-modal', 'region-confirm-modal', 'cache-clear-modal', 'account-restore-modal', 'account-signout-modal', 'phone-reset-modal', 'phone-reset-network-modal', 'exit-modal'].forEach((id) => {
    const block = hubConfirm.slice(hubConfirm.indexOf(`id="${id}"`), hubConfirm.indexOf(`id="${id}"`) + 2200);
    assert(block.includes('nt-confirm-card') && block.includes('nt-confirm-icon') && block.includes('nt-btn-neutral'), `${id} follows the one confirm recipe`);
});

if (failures.length) {
    console.error('verify-appearance failed:');
    failures.forEach((f) => console.error(' -', f));
    process.exit(1);
}
console.log('verify-appearance: ok');
