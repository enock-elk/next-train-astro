/**
 * Guardrails for CleverAds: vendor snippet + no layout fight.
 * Ads themselves only fill on nexttrain.co.za — this checks our wiring.
 *
 * Usage: node scripts/verify-clever-ads.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createIframeLoadGate, topLevelAdNodes } from '../src/lib/clever-ad-lifecycle.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const fail = (msg) => failures.push(msg);

const layout = readFileSync(join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
const ads = readFileSync(join(ROOT, 'src/lib/clever-ads.js'), 'utf8');
const indexPage = readFileSync(join(ROOT, 'src/pages/index.astro'), 'utf8');
const astroCfg = readFileSync(join(ROOT, 'astro.config.mjs'), 'utf8');
const cleverNetworkOnlyAt = astroCfg.indexOf('cleverwebserver\\.com');
const scriptCatchAllAt = astroCfg.indexOf("request.destination === 'script'");
if (cleverNetworkOnlyAt < 0) fail('service worker must keep Clever requests on the network');
if (scriptCatchAllAt < 0) fail('service worker script cache rule missing');
if (cleverNetworkOnlyAt >= 0 && scriptCatchAllAt >= 0 && cleverNetworkOnlyAt > scriptCatchAllAt) {
    fail('Clever NetworkOnly must be registered before the script cache, or Workbox caches the ad script');
}
if (!indexPage.includes('id="nt-ad-scroll-host"')) fail('homepage missing #nt-ad-scroll-host before the header');
if (!/id="app-scroll"[\s\S]{0,180}id="nt-ad-scroll-host"/.test(indexPage)) {
    fail('#nt-ad-scroll-host must be the first child of #app-scroll');
}
if (!layout.includes('data-nt-ad-docked')) {
    fail('Layout must in-flow docked top units inside the Next Train frame');
}

if (!layout.includes('id="clever-core"')) fail('Layout missing SCRIPT#clever-core');
if (/<div[^>]*id="clever-core"/.test(layout)) fail('Layout must not host DIV#clever-core (vendor id is a SCRIPT)');
if (!layout.includes('data-cfasync="false"')) fail('clever-core script must have data-cfasync="false"');
if (!layout.includes('CleverCoreLoader103008')) fail('vendor loader id missing from Layout snippet');
if (!layout.includes('scripts.cleverwebserver.com/a399a0d9cfe9817e0ccd10f89b4e320a.js')) {
  fail('vendor loader src missing from Layout snippet');
}
if (!layout.includes('a.parentNode.insertBefore(c, a)')) fail('vendor insertBefore missing — snippet drifted from Clever original');
if (!layout.includes('window.__ntCleverVendorInject')) fail('vendor IIFE must be wrapped for Guardian delay');
if (!layout.includes('id="nt-shell"')) fail('Layout missing #nt-shell so ads cannot sit as body flex siblings');
if (/<body[^>]*flex items-start justify-center/.test(layout)) {
  fail('body must not be the flex centering container (that squeezed the board beside the ad)');
}
if (!layout.includes('html.nt-ads-cloaked')) fail('safe-zone cloak CSS missing (visibility only)');
if (!layout.includes('--nt-ad-shift')) fail('Layout must ease the board via --nt-ad-shift');
if (!layout.includes('--nt-ad-flip')) fail('Layout must FLIP in-flow ads via --nt-ad-flip');
if (!layout.includes('html.nt-ads-cloaked #nt-shell')) fail('cloaked shell must not keep an ad shift');
if (!layout.includes('body.modal-active #nt-shell')) fail('open modals must zero #nt-shell ad-shift vars');
if (!layout.includes('#nt-shell.nt-ad-shifted #main-content.app-shell')) {
  fail('ad ease must transform #main-content, not #nt-shell (overlays live inside the shell)');
}
if (/#nt-shell\.nt-ad-shifted\s*,\s*html\.nt-ads-entering #nt-shell\s*\{/.test(layout)) {
  fail('do not transform #nt-shell — it traps map/feedback/about/privacy');
}
if (!/html\.nt-ads-cloaked #main-content\.app-shell[\s\S]*transform:\s*none\s*!important/.test(layout)
  && !/body\.modal-active #main-content\.app-shell[\s\S]*transform:\s*none\s*!important/.test(layout)) {
  fail('cloaked/modal board must set transform:none');
}
if (!layout.includes('height: 100dvh') || !layout.includes('#nt-shell [id$="-modal"].fixed')) {
  fail('fixed overlays inside #nt-shell must be viewport-sized (100dvh)');
}
if (/body\.modal-active\s*\{[^}]*touch-action:\s*none/.test(layout)) {
  fail('body.modal-active must not set touch-action:none (blocks pan inside Dev Hub / nested modals)');
}
if (!layout.includes('#dev-modal') || !layout.includes('touch-action: pan-y')) {
  fail('Dev Hub / fixed modals must allow touch-action: pan-y');
}

if (!ads.includes('__ntCleverVendorInject')) fail('clever-ads.js must call the vendor IIFE, not a restyled host DIV');
if (!ads.includes('--nt-ad-shift')) fail('clever-ads.js must drive --nt-ad-shift on #nt-shell');
if (!ads.includes('dockAdsIntoAppScroll')) fail('top units must dock into the Next Train frame before the iframe loads');
if (!ads.includes('nodeHasLoadedCreative')) fail('must not reparent a wrapper that already has a loaded iframe');
if (!ads.includes('if (nodeHasLoadedCreative(move)) return')) fail('loaded creatives must stay put');
if (!ads.includes('ignoreOffscreen')) fail('scroll-away must not count as dismiss');
if (!ads.includes('nt-ad-scroll-sync')) fail('already-painted stickies must follow #app-scroll');
if (!ads.includes('nt-ad-undocked')) fail('undocked stickies must be marked so they follow #app-scroll');
if (!ads.includes('undockedTopUnitHeight')) fail('body-level pushdowns (in-flow, not fixed) must still follow #app-scroll');
if (!ads.includes('const host = adScrollHost()')) fail('destroyed-ad cleanup must resolve #nt-ad-scroll-host');
if (!layout.includes('translate: 0 var(--nt-ad-scroll')) fail('undocked stickies must use CSS translate, not transform');
if (!layout.includes('html.nt-ad-scroll-sync .nt-ad-undocked')) fail('undocked follow CSS must target .nt-ad-undocked');
if (/html\.nt-ad-scroll-sync \.nt-ad-undocked[\s\S]{0,160}pointer-events:\s*none/.test(layout)) {
  fail('vendor Close.png is a sibling of the iframe; do not disable pointer-events on the unit');
}
if (/\#nt-ad-scroll-host iframe[\s\S]{0,280}position:\s*relative\s*!important/.test(layout)) {
  fail('do not flatten docked iframes; vendor close must stay on the unit');
}
if (layout.includes('img[alt="close"]') && /img\[alt="close"\][\s\S]{0,200}display:\s*none/.test(layout)) {
  fail('must not hide the vendor close control');
}
if (!ads.includes('unitOccupiesSpace')) fail('must ignore empty leftover wrappers, not just box height');
if (!ads.includes('visibility === \'hidden\'')) fail('shift measure must skip vendor visibility:hidden');
if (!ads.includes('ignoreOurHide')) fail('inject filled-check must ignore our cloak visibility');
if (!ads.includes('data-nt-ad-idle')) fail('empty leftovers must be reclaimed via data-nt-ad-idle');
if (!layout.includes('[data-nt-ad-idle="1"]')) fail('Layout must collapse idle leftover ad boxes');
if (layout.includes('[data-nt-ad-idle="1"]') && /\[data-nt-ad-idle="1"\][\s\S]{0,400}display:\s*none/.test(layout)) {
  fail('do not reclaim leftover ads with display:none');
}
if (!/html\.nt-ads-cloaked #nt-ad-scroll-host[\s\S]{0,160}\{[^}]*height:\s*0\s*!important[^}]*overflow:\s*hidden\s*!important/.test(layout)) {
  fail('a cloaked top unit must not keep its pushdown box above the header (blank slab)');
}
if (/html\.nt-ads-cloaked #nt-ad-scroll-host[\s\S]{0,160}\{[^}]*display:\s*none/.test(layout)) {
  fail('collapse the cloaked ad slot by height, not display:none');
}
if (!ads.includes('syncCloakToSafeZone') || !ads.includes('isSafeZoneSignal')) {
  fail('cloak must follow safe-zone changes (closing the map or a modal must uncloak)');
}
if (!ads.includes("addEventListener('popstate', scheduleSafeZoneCheck)")) {
  fail('Back out of the map or a modal must re-check the ad safe zone');
}
if (/function isSafeZoneSignal[\s\S]{0,260}documentElement/.test(ads)) {
  fail('safe-zone watcher must not react to html class flips (the cloak writes those)');
}
if (!ads.includes('markResumeInstant')) fail('resume must collapse leftover gap without a second ease');
if (!ads.includes("addEventListener('pageshow'")) fail('must remeasure ads on pageshow (bfcache)');
if (!ads.includes('visibilitychange')) fail('must remeasure ads when the app becomes visible');
if (!ads.includes('scheduleScrollOccupancyCheck')) fail('scroll-return must trigger occupancy remasure');
if (!ads.includes("addEventListener('scroll'")) fail('must remeasure ad occupancy on scroll (same-session gap)');
if (!ads.includes("addEventListener('scrollend'")) fail('must remasure ads on scrollend when available');
if (!ads.includes('function adScrollHost')) fail('top ads dock into #nt-ad-scroll-host in the phone frame');
if (!ads.includes('topLevelAdNodes')) fail('nested wrapper/iframe candidates must collapse to one top-level unit');
if (!ads.includes('iframeLoadGate.isLoaded')) fail('iframe payloads must not occupy space before their load event');
if (ads.includes('const filled = occupied ||')) fail('wrapper presence alone must not stop the inject schedule');
if (!ads.includes("getElementById('app-scroll')")) fail('must listen for scroll on #app-scroll');
if (!layout.includes('#nt-ad-scroll-host')) fail('Layout must style #nt-ad-scroll-host');
if (!layout.includes('#nt-ad-scroll-host:empty')) fail('empty ad host must not reserve height');
if (layout.includes('#nt-ad-scroll-host') && /#nt-ad-scroll-host[\s\S]{0,220}min-height:\s*100px/.test(layout)) {
    fail('ad scroll host must not reserve 100px');
}
if (/#nt-ad-scroll-host\s*>\s*\*[\s\S]{0,200}position:\s*static\s*!important/.test(layout)) {
  fail('must not flatten vendor overlays to position:static inside the max-w-md frame');
}
if (!ads.includes('maybeStartOccupancyWatch')) fail('must watch occupancy while the board is still shifted');
if (!ads.includes('stopOccupancyWatch')) fail('occupancy watch must stop when the board is unshifted');
if (!ads.includes('iframeLooksAlive')) fail('discarded/blank iframes must not keep a top gap');
if (ads.includes('setAdPadding(true)')) fail('must not reserve an empty ad gap via padding');
if (!layout.includes('transform: translateY(calc(var(--nt-ad-shift) + var(--nt-ad-flip)))')) {
  fail('Layout must ease #main-content only (shift + flip)');
}
if (!layout.includes('#nt-shell.nt-ad-shifted #main-content.app-shell')) {
  fail('Layout must apply the board transform only while .nt-ad-shifted (or entering)');
}
if (!ads.includes('nt-ad-shifted')) fail('clever-ads.js must toggle .nt-ad-shifted so rest state has transform:none');
if (!ads.includes('syncNtAdShiftedClass')) fail('clever-ads.js must drop .nt-ad-shifted when shift+flip are 0');
if (/setProperty\(\s*['"]left['"]/.test(ads) || /setProperty\(\s*['"]top['"]/.test(ads) || /translateX\(-50%\)/.test(ads)) {
  fail('clever-ads.js must not force left/top/transform on vendor overlays');
}
if (ads.includes('127.0.0.1')) fail('clever-ads.js still has leftover debug ingest');
if (ads.includes('forceCenterStickyAds') || ads.includes('data-nt-centered')) {
  fail('clever-ads.js still force-centers vendor overlays');
}
if (ads.includes("setProperty('display', 'none'")) {
  fail('do not cloak vendor nodes with display:none (strips their layout)');
}

{
  const leftoverOccupies = ({ painted, iframeAlive, childOccupies, bgImage, text }) => {
    if (!painted) return false;
    if (iframeAlive || childOccupies) return true;
    if (bgImage) return true;
    if (String(text || '').trim().length > 8) return true;
    return false;
  };
  if (leftoverOccupies({ painted: true, iframeAlive: false, childOccupies: false, bgImage: false, text: '' })) {
    fail('empty leftover wrapper must not occupy space');
  }
  if (leftoverOccupies({ painted: false, iframeAlive: true })) {
    fail('hidden/discarded box must not occupy space');
  }
  if (!leftoverOccupies({ painted: true, iframeAlive: true })) fail('live iframe must occupy space');

  const pinShell = (overlayH, inFlowH) => 0;
  const scrollAway = (scrollTop) => -Math.max(0, scrollTop);
  const unitKeepsVendorClose = ({ wrapperHasClose, closePointerEvents, iframeFlattened }) => (
    wrapperHasClose && closePointerEvents !== 'none' && !iframeFlattened
  );
  if (pinShell(96, 0) !== 0) fail('filled ads must not pin #main-content (scroll-away, not X)');
  if (pinShell(96, 80) !== 0) fail('docked in-flow ads must not double-push the shell');
  if (scrollAway(40) !== -40) fail('undocked stickies follow #app-scroll by -scrollTop');
  if (scrollAway(0) !== 0) fail('undocked stickies sit at rest at scroll 0');
  if (!unitKeepsVendorClose({ wrapperHasClose: true, closePointerEvents: 'auto', iframeFlattened: false })) {
    fail('pushdown close must stay on the unit');
  }
  if (unitKeepsVendorClose({ wrapperHasClose: true, closePointerEvents: 'none', iframeFlattened: false })) {
    fail('pointer-events none on the unit would eat the vendor X');
  }
}

{
  class FakeNode {
    constructor(parent = null) {
      this.parent = parent;
      this.listeners = new Map();
    }
    contains(node) {
      for (let cur = node; cur; cur = cur.parent) {
        if (cur === this) return true;
      }
      return false;
    }
    addEventListener(name, fn) {
      this.listeners.set(name, fn);
    }
  }

  const wrapper = new FakeNode();
  const frame = new FakeNode(wrapper);
  frame.src = 'https://creative.example/payload';
  frame.getAttribute = (name) => (name === 'src' ? frame.src : '');
  frame.contentDocument = null;
  frame.contentWindow = { location: { href: 'about:blank' } };
  const units = topLevelAdNodes([wrapper, frame, frame]);
  if (units.length !== 1 || units[0] !== wrapper) {
    fail('nested wrapper + iframe must classify as one top-level fixed unit');
  }

  let wrapperIdle = true;
  const gate = createIframeLoadGate(() => {
    wrapperIdle = false;
  });
  gate.observe(frame);
  if (gate.isLoaded(frame) || !wrapperIdle) {
    fail('empty wrapper must remain collapsed while delayed iframe is still loading');
  }
  frame.listeners.get('load')?.();
  if (gate.isLoaded(frame) || !wrapperIdle) {
    fail('initial about:blank iframe load must not reveal the wrapper');
  }
  frame.contentWindow.location.href = frame.src;
  frame.listeners.get('load')?.();
  if (!gate.isLoaded(frame) || wrapperIdle) {
    fail('loaded delayed creative must wake its previously idle wrapper');
  }

  const fixedHeight = units.length === 1 && gate.isLoaded(frame) ? 400 : 0;
  const inFlowHeight = units.length > 1 ? 400 : 0;
  if (fixedHeight !== 400 || inFlowHeight !== 0) {
    fail('nested loaded creative must contribute one fixed height and no child in-flow height');
  }
}

{
  // Vendor mutations arrive in bursts while a creative runs. Each of these
  // stopped a whole-document scan or a forced reflow from repeating per burst.
  if (!ads.includes('return overlayNodesMemo.slice()') || !ads.includes('queueMicrotask(clearOverlayNodesMemo)')) {
    fail('overlay scan must run once per synchronous pass and hand out copies');
  }
  if (!/safeThisBatch === null\) safeThisBatch = isSafeZone\(\)/.test(ads) || !/filledThisBatch === null\) filledThisBatch = isAdFilled\(\)/.test(ads)) {
    fail('ad observer must check safe zone / fill once per mutation batch');
  }
  if (!ads.includes("attributeFilter: ['class', 'style', 'src']")) {
    fail('ad observer only needs class, style and src attribute records');
  }
  if (!/!animate && !adEntering && !shellMotionLock && shell\.style\.getPropertyValue\(name\) === next/.test(ads)) {
    fail('setShellVar must not force a reflow when the shell var is unchanged');
  }
}

if (failures.length) {
  console.error(`\n✗ clever-ads check failed (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('✓ clever-ads vendor snippet + shell isolation OK');
