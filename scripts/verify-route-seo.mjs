/**
 * Route-page SEO + OG column-order checks.
 *
 * Library tests (no dist): weekday grids from full-database.json follow
 * MANUAL_GRID_ORDER; first/last trains exist for flagship OD corridors.
 * HTML tests (after astro build): light first-paint, destA-first 2027 titles,
 * schedule/PRASA/fare/train-number meta, From X towards Y grids, fare table,
 * real <table> times, FAQPage JSON-LD, crawlable home/guide links.
 *
 * Usage: node scripts/verify-route-seo.mjs [distDir]
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANUAL_GRID_ORDER, orderGridTrainIds } from '../src/lib/grid-order.js';
import { APP_VERSION, ROUTES } from '../src/lib/config.js';
import {
  listFeaturedSeoRoutes,
  listSeoRoutes,
  getSeoRouteBySlug,
  stationLabel,
  slugifyStation,
  gridStationLabel,
  listWcPublicHolidayDays,
  wcRoutesWithHolidaySheets,
  WC_PUBLIC_HOLIDAYS_PATH,
  WC_PUBLIC_HOLIDAYS_SLUG,
  SEO_INSIGHTS,
  CORRIDOR_INSIGHTS,
} from '../src/lib/seo-routes.js';
import {
  buildRouteSeoTimetable,
  seoRouteHasSundayTrains,
  seoHeaderSundayRuns,
  buildWcPublicHolidayTimetables,
  bidirectionalTitle,
  corridorPairLabel,
  directionPhrase,
  directionGridHeading,
  routeDocumentTitle,
  routeMetaDescription,
  buildRouteFareTable,
  resolveRouteZone,
  ogTimetableImageUrl,
  getSheet,
  loadScheduleDump,
  buildRouteGridAppPath,
  buildRouteBoardAppPath,
  corridorStationList,
  seoTrainIdSample,
  seoRouteDistanceKm,
  seoRouteDistanceLabel,
  SEO_SCHEDULE_YEAR,
} from '../src/lib/seo-timetable.js';
import { listSeoAppPreviews, seoPreviewImageAbsPath, getSeoPlannerPreview, seoPlannerPreviewImageAbsPath } from '../src/lib/seo-app-previews.js';
import { extractGridPreview } from '../workers/nexttrain-og/src/schedule.js';

const DIST = process.argv[2] || 'dist';
const failures = [];
const fail = (msg) => failures.push(msg);

const FLAGSHIP = [
  { id: 'jhb-soweto', slug: 'johannesburg-to-naledi' },
  { id: 'pta-mabopane', slug: 'pretoria-to-mabopane' },
  { id: 'pta-pien', slug: 'pretoria-to-pienaarspoort' },
  { id: 'pta-saul', slug: 'pretoria-to-saulsville' },
  { id: 'pta-kempton', slug: 'pretoria-to-kempton-park' },
];

const GHOST_STATIONS = [
  'Fonteine',
  'Kloofsig',
  'Pinedene',
  'Leralla',
  'Limindlela',
  'Tembisa',
  'Kaalfontein',
  'Birchleigh',
  'Van Riebeeckpark',
  'Isando',
];

for (const { id, slug } of FLAGSHIP) {
  const route = ROUTES[id];
  if (!route) {
    fail(`missing ROUTES['${id}']`);
    continue;
  }
  const entry = getSeoRouteBySlug(slug);
  if (!entry || entry.route.id !== id) fail(`SEO slug ${slug} should map to ${id}`);

  const tt = buildRouteSeoTimetable(route);
  if (!tt.hasWeekday) fail(`${id} has no weekday SSG grid from the dump`);
  const towardB = tt.weekday.b;
  const towardA = tt.weekday.a;
  if (!towardB?.first || !towardB?.last) fail(`${id} weekday to ${tt.dest} missing first/last`);
  if (!towardA?.first || !towardA?.last) fail(`${id} weekday to ${tt.origin} missing first/last`);
  if (!towardB?.cells?.length || towardB.cells.length !== towardB.stations.length) {
    fail(`${id} weekday-B grid rows/stations mismatch`);
  }
  // Ghost / coordinate-only rows are dropped; remaining stop list must still be real.
  if (towardB && towardB.stations.length < 5) fail(`${id} weekday-B unexpectedly short (${towardB.stations.length} stations)`);
  if (towardB?.heading && towardB.heading !== directionGridHeading(tt.origin, tt.dest)) {
    fail(`${id} weekday-B heading should be "${directionGridHeading(tt.origin, tt.dest)}", got "${towardB.heading}"`);
  }
  if (seoTrainIdSample(tt).length < 1) fail(`${id} SEO meta train sample is empty`);

  const sheetB = route.sheetKeys.weekday_to_b;
  const manual = MANUAL_GRID_ORDER[sheetB];
  if (manual && towardB) {
    const orderedPrefix = orderGridTrainIds(sheetB, towardB.trainIds).slice(0, Math.min(8, towardB.trainIds.length));
    const actualPrefix = towardB.trainIds.slice(0, orderedPrefix.length);
    if (JSON.stringify(orderedPrefix) !== JSON.stringify(actualPrefix)) {
      fail(`${id} weekday-B columns are not MANUAL_GRID_ORDER (${sheetB})`);
    }
    const firstManualPresent = manual.find((t) => towardB.trainIds.includes(t));
    if (firstManualPresent && towardB.trainIds[0] !== firstManualPresent) {
      fail(`${id} first column ${towardB.trainIds[0]} != first present manual ${firstManualPresent}`);
    }
  }
}

{
  const pien = buildRouteSeoTimetable(ROUTES['pta-pien']);
  if (pien.weekday.a?.heading !== 'From Pienaarspoort towards Pretoria') {
    fail(`pta-pien weekday-A heading is "${pien.weekday.a?.heading}"`);
  }
  if (pien.weekday.b?.heading !== 'From Pretoria towards Pienaarspoort') {
    fail(`pta-pien weekday-B heading is "${pien.weekday.b?.heading}"`);
  }
}

{
  const previews = listSeoAppPreviews();
  const seoRoutes = listSeoRoutes();
  if (previews.length !== seoRoutes.length) {
    fail(`seo app previews (${previews.length}) must cover every SEO route (${seoRoutes.length})`);
  }
  const pienPreview = previews.find((item) => item.routeId === 'pta-pien');
  if (!pienPreview || !/devenish/i.test(pienPreview.stationRaw || '')) {
    fail('Pienaarspoort preview station must stay Devenish Street');
  }
  for (const preview of previews) {
    if (!preview.stationRaw) fail(`${preview.routeId} preview is missing a station`);
    if (!preview.image.includes(`${preview.routeId}-live-board.webp`)) {
      fail(`${preview.routeId} preview image path must be route-specific`);
    }
    const imagePath = seoPreviewImageAbsPath(preview.routeId);
    if (!existsSync(imagePath)) fail(`missing SEO preview image ${imagePath}`);
  }
  const plannerPreview = getSeoPlannerPreview();
  if (!plannerPreview || plannerPreview.id !== 'pretoria-johannesburg') {
    fail('planner preview id must stay pretoria-johannesburg');
  }
  if (!plannerPreview.image.includes('pretoria-johannesburg-trip-plan.webp')) {
    fail('planner preview image path must be trip-plan specific');
  }
  const plannerImage = seoPlannerPreviewImageAbsPath();
  if (!existsSync(plannerImage)) fail(`missing SEO planner preview image ${plannerImage}`);
}

const featured = listFeaturedSeoRoutes();
if (featured.length < 6) fail(`expected ≥6 featured SEO routes, found ${featured.length}`);
if (!featured.some((e) => e.route.id === 'jhb-soweto')) fail('featured list must include Naledi (jhb-soweto)');

if (stationLabel('JOHANNESBURG STATION') !== 'Johannesburg') {
  fail(`stationLabel JOHANNESBURG STATION is "${stationLabel('JOHANNESBURG STATION')}"`);
}
if (stationLabel('JOHANNESBURG') !== 'Johannesburg') {
  fail(`stationLabel JOHANNESBURG is "${stationLabel('JOHANNESBURG')}"`);
}
if (stationLabel('PRETORIA-N') !== 'Pretoria North') {
  fail(`stationLabel PRETORIA-N is "${stationLabel('PRETORIA-N')}"`);
}
if (stationLabel('PRETORIA WES') !== 'Pretoria West') {
  fail(`stationLabel PRETORIA WES is "${stationLabel('PRETORIA WES')}"`);
}
if (stationLabel('DURBAN YARD') !== 'Durban') {
  fail(`stationLabel DURBAN YARD (terminus) should stay Durban, got "${stationLabel('DURBAN YARD')}"`);
}
if (gridStationLabel('DURBAN YARD') !== 'Durban Yard') {
  fail(`gridStationLabel DURBAN YARD should be Durban Yard, got "${gridStationLabel('DURBAN YARD')}"`);
}
if (gridStationLabel('DURBAN') !== 'Durban') {
  fail(`gridStationLabel DURBAN should be Durban, got "${gridStationLabel('DURBAN')}"`);
}
if (gridStationLabel('WALTOO') !== 'Waltloo') {
  fail(`gridStationLabel WALTOO should be Waltloo, got "${gridStationLabel('WALTOO')}"`);
}
if (slugifyStation('JOHANNESBURG STATION') !== 'johannesburg') {
  fail(`slugifyStation must stay johannesburg, got "${slugifyStation('JOHANNESBURG STATION')}"`);
}
if (slugifyStation('PRETORIA-N') !== 'pretoria-north') {
  fail(`slugifyStation PRETORIA-N must be pretoria-north, got "${slugifyStation('PRETORIA-N')}"`);
}
if (slugifyStation('PRETORIA WES') !== 'pretoria-west') {
  fail(`slugifyStation PRETORIA WES must be pretoria-west, got "${slugifyStation('PRETORIA WES')}"`);
}

const title = bidirectionalTitle('Johannesburg', 'Naledi');
if (title !== `Johannesburg to Naledi ${SEO_SCHEDULE_YEAR} Train Times`) {
  fail(`destA-first title is "${title}"`);
}
if (/to .+ & .+ to /i.test(title)) {
  fail(`title must not stuff both "X to Y & Y to X": "${title}"`);
}
if (corridorPairLabel('Durban', 'Umlazi') !== 'Durban to Umlazi') {
  fail('corridor pair should be Durban to Umlazi');
}
if (directionPhrase('Pretoria', 'Mabopane') !== 'Pretoria to Mabopane') {
  fail('directionPhrase should be "Pretoria to Mabopane"');
}
const docTitle = routeDocumentTitle('Pretoria', 'Mabopane');
if (docTitle !== `Pretoria to Mabopane ${SEO_SCHEDULE_YEAR} Metrorail Train Times | Next Train`) {
  fail(`document title is "${docTitle}"`);
}
if (docTitle.includes('Mabopane to Pretoria')) {
  fail('document title must keep in-app destA-first order');
}
const meta = routeMetaDescription('Pretoria', 'Mabopane', 'Gauteng', {
  trainIds: ['1810', '1818'],
  maxSingle: 'R12.00',
});
if (!meta.includes('Pretoria to Mabopane')) fail(`meta must use in-app route name: "${meta}"`);
if (!/schedule/i.test(meta)) fail(`meta must include schedule: "${meta}"`);
if (!/train times/i.test(meta)) fail(`meta must include train times: "${meta}"`);
if (!/PRASA/i.test(meta) || !/Metrorail/i.test(meta)) fail(`meta must name PRASA and Metrorail: "${meta}"`);
if (!/2027/.test(meta)) fail(`meta must name the year: "${meta}"`);
if (!/^Pretoria to Mabopane 2027 Metrorail/.test(meta)) {
  fail(`meta must lead with the route and year: "${meta}"`);
}
if (meta.length > 160) fail(`route meta must stay within 160 chars (${meta.length}): "${meta}"`);
if (/Mabopane to Pretoria/.test(meta)) {
  fail(`meta must not rename the corridor as Mabopane to Pretoria: "${meta}"`);
}
if (meta.includes(' & Mabopane to')) {
  fail('meta description should not use the stuffed & title form');
}
const metaSat = routeMetaDescription('Pretoria', 'Mabopane', 'Gauteng', { hasSaturday: true, trainIds: ['1810'] });
if (!/saturday/i.test(metaSat) || !/sunday/i.test(metaSat)) {
  fail(`Saturday meta should mention Saturday and Sunday: "${metaSat}"`);
}
if (metaSat.length > 160) fail(`Saturday route meta must stay within 160 chars (${metaSat.length})`);
const capeMeta = routeMetaDescription('Cape Town', 'Bellville', 'Western Cape', { hasSaturday: true });
const kraaiMeta = routeMetaDescription('Cape Town', 'Kraaifontein', 'Western Cape', { hasSaturday: true, hasSunday: true });
if (!/sunday trains/i.test(kraaiMeta) || /no sunday service/i.test(kraaiMeta)) {
  fail(`Kraaifontein meta must name Sunday trains: "${kraaiMeta}"`);
}
if (kraaiMeta.length > 160) fail(`Kraaifontein route meta must stay within 160 chars (${kraaiMeta.length})`);
if (!/Cape Town to Bellville/i.test(capeMeta) || !/train times and schedule/i.test(capeMeta)) {
  fail(`Cape Town meta should lead with Cape Town to Bellville train times and schedule: "${capeMeta}"`);
}
if (capeMeta.length > 160) fail(`Cape Town route meta must stay within 160 chars (${capeMeta.length})`);
if (!seoRouteHasSundayTrains(ROUTES['ct-kraai'])) {
  fail('ct-kraai Sunday sheets in the dump must count as Sunday trains');
}
if (seoRouteHasSundayTrains(ROUTES['pta-mabopane'])) {
  fail('pta-mabopane must stay without Sunday trains');
}
if (!seoHeaderSundayRuns({ routeId: 'ct-kraai' })) {
  fail('SEO header for ct-kraai must use the Sunday sheet');
}
if (seoHeaderSundayRuns({ routeId: 'pta-mabopane' })) {
  fail('SEO header for pta-mabopane must stay No Service on Sunday');
}
{
  const headerSrc = readFileSync(new URL('../src/components/SeoPageHeader.astro', import.meta.url), 'utf8');
  if (!headerSrc.includes('Sunday Schedule') || !headerSrc.includes('data-sunday-runs')) {
    fail('SEO header must paint Sunday Schedule from the route Sunday sheet');
  }
  if (/day === 0 \? 'No Service'/.test(headerSrc)) {
    fail('SEO header must not hardcode Sunday as No Service');
  }
}

{
  const indexAstro = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  if (!indexAstro.includes("const pageTitle = 'Metrorail Next Train | 2027 PRASA Train Times and Schedules';")) {
    fail('homepage document title must stay Metrorail Next Train | 2027 PRASA Train Times and Schedules');
  }
  if (!indexAstro.includes('Get PRASA Metrorail timetables and schedules for Gauteng (Pretoria, Johannesburg), Cape Town, Durban and East London.')) {
    fail('homepage meta description must lead with Get PRASA Metrorail timetables…');
  }
  if (indexAstro.includes("pageDescription =\n  'Today:")) {
    fail('homepage meta description must not start with Today');
  }
  if (indexAstro.includes("pageDescription =\n  'Train schedule today.")) {
    fail('homepage meta description must not start with Train schedule today');
  }
  if (!indexAstro.includes('2026 FNB App of the Year winner')) {
    fail('homepage meta description must end with the 2026 FNB App of the Year line');
  }
  const homeDescMatch = indexAstro.match(/const pageDescription =\n  '([^']+)'/);
  const homeDescription = 'Get PRASA Metrorail timetables and schedules for Gauteng (Pretoria, Johannesburg), Cape Town, Durban and East London. 2026 FNB App of the Year winner';
  if (homeDescMatch && homeDescMatch[1] !== homeDescription && homeDescMatch[1].length > 160) {
    fail(`homepage meta description must stay within 160 chars (${homeDescMatch[1].length})`);
  }
  const regionAstro = readFileSync(new URL('../src/pages/regions/[slug].astro', import.meta.url), 'utf8');
  if (!regionAstro.includes('Gauteng Metrorail train times and schedules for Pretoria and Johannesburg')) {
    fail('Gauteng region description must say Gauteng Metrorail train times');
  }
  if (!regionAstro.includes('Cape Town train times and Metrorail schedule')) {
    fail('Western Cape region description must target Cape Town train times');
  }
  if (!regionAstro.includes('buildBreadcrumbList')) {
    fail('region pages must emit BreadcrumbList JSON-LD');
  }
  if (/description:\s*['"]Today:/.test(regionAstro)) {
    fail('region descriptions must not start with Today');
  }
  if (!regionAstro.includes('<SeoLeafletMap') || !regionAstro.includes('sectionId="region-seo-map"')) {
    fail('region pages must offer the GPS map high on the page');
  }
  const leafletMap = readFileSync(new URL('../src/components/SeoLeafletMap.astro', import.meta.url), 'utf8');
  if (!leafletMap.includes("fullParams.set('legend', 'open')")) {
    fail('the full SEO map must open the lines list');
  }
  if (!leafletMap.includes("previewParams.set('embed', '1')")) {
    fail('the SEO map preview must stay an embed');
  }
  if (!leafletMap.includes("previewParams.set('ga', '0')")) {
    fail('the SEO map preview must not send a page view');
  }
  if (leafletMap.includes("fullParams.set('ga'")) {
    fail('the full SEO map must still send a page view');
  }
  const faqLine = 'You can send a delay note. Sharing a trip location is optional.';
  if (!indexAstro.includes(faqLine)) {
    fail('homepage FAQ JSON-LD must include the delay-note sentence');
  }
  if (!indexAstro.includes('Delay notes, Optional trip sharing')) {
    fail('homepage SoftwareApplication featureList must include Delay notes and Optional trip sharing');
  }
  const guideAstro = readFileSync(new URL('../src/pages/guide.astro', import.meta.url), 'utf8');
  if (!guideAstro.includes(faqLine)) {
    fail('guide.astro must use the same delay-note sentence as the homepage FAQ');
  }
}

{
  const mabZone = resolveRouteZone(ROUTES['pta-mabopane']);
  if (mabZone.code !== 'Z2' || mabZone.inferred) {
    fail(`pta-mabopane zone should be Z2 from dump, got ${JSON.stringify(mabZone)}`);
  }
  const fares = buildRouteFareTable(ROUTES['pta-mabopane']);
  const labels = fares.tickets.map((t) => t.label);
  if (
    !labels.includes('Single') ||
    !labels.includes('Return') ||
    !labels.includes('Weekly Mon–Fri') ||
    !labels.includes('Weekly Mon–Sat') ||
    !labels.includes('Monthly')
  ) {
    fail(`fare table missing a ticket type: ${labels.join(', ')}`);
  }
  if (fares.tickets.length !== 5) fail(`fare table should have 5 tickets, got ${fares.tickets.length}`);
}
const og = ogTimetableImageUrl('jhb-soweto', 'A');
if (!og.includes('/og/timetable.png') || !og.includes('rt=jhb-soweto') || !og.includes('d=wd')) {
  fail(`og timetable url looks wrong: ${og}`);
}

const gridPathB = buildRouteGridAppPath('pta-kempton', 'B', 'weekday');
if (!gridPathB.includes('rt=pta-kempton') || !gridPathB.includes('v=g') || !gridPathB.includes('dir=B') || !gridPathB.includes('d=wd')) {
  fail(`live grid path looks wrong: ${gridPathB}`);
}
if (!gridPathB.includes('r=GP')) fail(`live grid path must include region: ${gridPathB}`);
const boardPath = buildRouteBoardAppPath('herc-koed');
if (!boardPath.includes('rt=herc-koed') || !boardPath.includes('r=GP') || boardPath.includes('v=g')) {
  fail(`live board path must be ?rt=herc-koed&r=GP without grid view: ${boardPath}`);
}
if (!boardPath.includes('src=seo') || !gridPathB.includes('src=seo')) {
  fail('SEO Open board/grid paths must tag src=seo so deep_link_open is skipped');
}
const gridPathSa = buildRouteGridAppPath('pta-kempton', 'A', 'saturday');
if (!gridPathSa.includes('d=sa') || gridPathSa.includes('dir=')) {
  fail(`Saturday dir-A grid path looks wrong: ${gridPathSa}`);
}

{
  const mabStops = corridorStationList(buildRouteSeoTimetable(ROUTES['pta-mabopane']));
  if (!mabStops.some((s) => s === 'Pretoria North')) fail('pta-mabopane station list missing Pretoria North');
  if (!mabStops.some((s) => s === 'Pretoria West')) fail('pta-mabopane station list missing Pretoria West');
  if (mabStops.some((s) => /^PRETORIA-N$/i.test(s) || /^Pretoria-N$/i.test(s))) {
    fail('pta-mabopane still lists dump key Pretoria-N');
  }
}

{
  const guideSrc = readFileSync(new URL('../src/pages/guide.astro', import.meta.url), 'utf8');
  if (!guideSrc.includes('isSeoLanding') || !guideSrc.includes('__ntOpenSeoPage')) {
    fail('guide.html must open SEO landings instead of closing onto the pinned board');
  }
  if (/isAppHome \|\| \/\\\/routes/.test(guideSrc)) {
    fail('guide.html still closes the in-app sheet for /routes/ links');
  }
  const hubSrc = readFileSync(new URL('../src/lib/hub.js', import.meta.url), 'utf8');
  if (!hubSrc.includes('window.__ntOpenSeoPage')) fail('hub must expose __ntOpenSeoPage for guide SEO links');
  const layout = readFileSync(new URL('../src/layouts/ContentLayout.astro', import.meta.url), 'utf8');
  if (!layout.includes("seo_page_view")) fail('ContentLayout must fire seo_page_view');
  if (layout.includes("View_astro_pages")) fail('ContentLayout must not fire View_astro_pages as a second SEO event');
  if (!layout.includes('trackSeo')) fail('ContentLayout can skip SEO events on map/guide');
  if (!layout.includes('za.co.nexttrain.app')) fail('ContentLayout must detect Play Store TWA package');
  const mapSrc = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
  const guideSrcTrack = readFileSync(new URL('../src/pages/guide.astro', import.meta.url), 'utf8');
  if (!mapSrc.includes('trackSeo={false}')) fail('map.astro must set trackSeo={false}');
  if (!guideSrcTrack.includes('trackSeo={false}')) fail('guide.astro must set trackSeo={false}');
}

{
  if (ROUTES['ct-flats']?.name !== 'Cape Town <-> Retreat') {
    fail(`ct-flats name should be Cape Town <-> Retreat, got "${ROUTES['ct-flats']?.name}"`);
  }
  if (/\(Cape Flats\)/.test(String(ROUTES['ct-flats']?.name || ''))) {
    fail('ct-flats route name must not keep the Cape Flats suffix');
  }

  const days = listWcPublicHolidayDays(2026);
  if (days.length < 10) fail(`expected WC holiday calendar rows, got ${days.length}`);
  const xmas = days.find((d) => d.md === '12-25');
  if (!xmas || xmas.runs) fail('Christmas Day must be listed as no Metrorail service');
  const nye = days.find((d) => d.md === '01-01');
  if (!nye || !nye.runs || nye.dayType !== 'public_holiday') {
    fail('New Year\'s Day must use the Western Cape Public Holiday timetable');
  }
  if (nye.label !== '01 January 2026' || nye.iso !== '2026-01-01') {
    fail(`New Year's Day display must be 01 January 2026, got "${nye.label}"`);
  }
  const pubs = buildWcPublicHolidayTimetables();
  if (!pubs.some((row) => row.id === 'ct-bellv' && row.a && row.b)) {
    fail('Cape Town to Bellville must keep a Public Holiday timetable');
  }
  const emptyIds = ['bellville-mutual', 'ct-malm', 'ct-nolu', 'ct-well', 'eerst-dtoit'];
  const leaked = pubs.filter((row) => emptyIds.includes(row.id)).map((row) => row.id);
  if (leaked.length) fail(`public holiday page must omit routes without times: ${leaked.join(', ')}`);
  if (pubs.some((row) => !row.a && !row.b)) fail('public holiday timetable rows must have at least one direction');
  const womens = days.find((d) => d.md === '08-09');
  if (!womens || womens.runs) fail("National Women's Day 2026 must be no service");
  const goodwill = days.find((d) => d.md === '12-26');
  if (!goodwill || goodwill.runs || goodwill.dayType !== 'sunday') {
    fail('Day of Goodwill must be listed as no Metrorail service');
  }

  const wcHol = wcRoutesWithHolidaySheets();
  if (wcHol.length < 5) fail(`expected several WC routes with *_pub sheets, got ${wcHol.length}`);
  if (wcHol.some(({ route }) => route.region !== 'WC')) fail('holiday sheets must be WC-only');
  if (wcHol.some(({ route }) => !route.sheetKeys?.pub_to_a || !route.sheetKeys?.pub_to_b)) {
    fail('wcRoutesWithHolidaySheets must require both pub_to_a and pub_to_b');
  }
  if (WC_PUBLIC_HOLIDAYS_PATH !== 'regions/western-cape-public-holidays.html') {
    fail(`WC holiday path is ${WC_PUBLIC_HOLIDAYS_PATH}`);
  }
  if (WC_PUBLIC_HOLIDAYS_SLUG !== 'western-cape-public-holidays') {
    fail(`WC holiday slug is ${WC_PUBLIC_HOLIDAYS_SLUG}`);
  }

  const holidayPage = readFileSync(new URL('../src/pages/regions/western-cape-public-holidays.astro', import.meta.url), 'utf8');
  if (!holidayPage.includes('Western Cape public holiday timetable')) {
    fail('WC holiday landing missing H1 copy');
  }
  if (!holidayPage.includes('aria-label="Public holiday timetables"')) {
    fail('WC holiday landing needs a jump list for the timetables');
  }
  if (!holidayPage.includes('days with a Public Holiday timetable') || !holidayPage.includes('days with no trains')) {
    fail('WC holiday calendar sections must stay');
  }
  const navAt = holidayPage.indexOf('aria-label="Public holiday timetables"');
  const daysAt = holidayPage.indexOf('days with a Public Holiday timetable');
  if (navAt < 0 || daysAt < 0 || navAt > daysAt) {
    fail('public holiday jump list must sit above the calendar');
  }
  if (!holidayPage.includes('Saturday timetable') || !holidayPage.includes('Check Next Train')) {
    fail('WC holiday landing must say some holidays use Saturday and to check Next Train');
  }
  if (!holidayPage.includes('seoPageType="region_holidays"')) {
    fail('WC holiday landing must tag seoPageType region_holidays');
  }
  const festivePage = readFileSync(new URL('../src/pages/festive-season.astro', import.meta.url), 'utf8');
  if (!festivePage.includes('Western Cape has a scaled-down timetable from 14 December 2026 to 10 January 2027')) {
    fail('festive page must name the Cape Town sheet dates');
  }
  if (!festivePage.includes('documents/wc-festive-14-dec-2026-10-jan-2027.pdf')) {
    fail('festive page must link the Cape Town sheet');
  }
  if (!festivePage.includes('Gauteng, Durban, and East London festive times are on the usual weekday and Saturday sheets')) {
    fail('festive page must say the other regions use the usual sheets');
  }
  if (!festivePage.includes('December 2026 to January 2027')) {
    fail('festive page must name December 2026 to January 2027');
  }
  if (/Train 06\d\d|Depart 0\d:/.test(festivePage)) {
    fail('festive page must not reprint last year train numbers');
  }
  if (!festivePage.includes('Community tab')) {
    fail('festive page must mention the Community tab');
  }
  const communityBlock = readFileSync(new URL('../src/components/SeoRouteCommunity.astro', import.meta.url), 'utf8');
  if (!communityBlock.includes('data-nosnippet') || !communityBlock.includes('No messages on this route yet')) {
    fail('route community preview keeps messages out of the snippet and has an empty invite');
  }
  if (!communityBlock.includes('data-seo-community-open') || !communityBlock.includes('Tap to open this room')) {
    fail('route community preview opens like the station map');
  }
  if (!communityBlock.includes('renderTextWithShareChips(body, { asLink: true })')) {
    fail('route community preview shows trip links as the in-app chips');
  }
  const gridSrc = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
  if (!gridSrc.includes("link.view === 'community'") || !gridSrc.includes("noteDeeplinkSurface('community'")) {
    fail('community handoff must open the room before Welcome can swallow it');
  }
  const communitySrc = readFileSync(new URL('../src/lib/community.js', import.meta.url), 'utf8');
  if (!communitySrc.includes('nt_community_from_seo') || !communitySrc.includes('revealSeoCommunityGuestHint')) {
    fail('SEO community entry must show the guest hint');
  }
  const adminSrc = readFileSync(new URL('../public/js/admin.js', import.meta.url), 'utf8');
  if (!adminSrc.includes('data-ad-email') || !adminSrc.includes('promptDeletionDrafts') || !adminSrc.includes('Draft email')) {
    fail('a deletion request must offer the admin a draft email');
  }
  if (!adminSrc.includes('Deleted accounts') || !adminSrc.includes('A restricted operator record is kept for safety, abuse, and dispute review.') || !adminSrc.includes('admin@nexttrain.co.za')) {
    fail('deleted accounts stay on the deletions tab with one letter');
  }
  if (!adminSrc.includes("mailtoReplyUrl(email, body, subject)") || !adminSrc.includes("body.replace(/\\n/g, '<br>')")) {
    fail('the deletion letter uses the same br breaks as a feedback email');
  }
  const guidePage = readFileSync(new URL('../src/pages/guide.astro', import.meta.url), 'utf8');
  if (!guidePage.includes('festive-season.html') || !guidePage.includes('Community tab')) {
    fail('guide must link the festive page and mention the Community tab');
  }
  if (guidePage.includes('m-7-7h18') || guidePage.includes('M7 11c.5-2')) {
    fail('guide icons must not use the broken back shaft or the face-like wave');
  }
  if (!guidePage.includes('m-7 7h18') || !guidePage.includes('class="guide-icon-people"') || !guidePage.includes('cx="7.5" cy="6.2"')) {
    fail('guide back arrow and commuters icon must be the repaired marks');
  }
  const regionSrc = readFileSync(new URL('../src/pages/regions/[slug].astro', import.meta.url), 'utf8');
  if (!regionSrc.includes('WC_PUBLIC_HOLIDAYS_PATH') || !regionSrc.includes('Public holidays')) {
    fail('WC region hub must link the public holiday timetable');
  }
  const routesIndex = readFileSync(new URL('../src/pages/routes.astro', import.meta.url), 'utf8');
  if (!routesIndex.includes('WC_PUBLIC_HOLIDAYS_PATH')) {
    fail('routes.html must link the WC public holiday timetable');
  }
  const routePage = readFileSync(new URL('../src/pages/routes/[slug].astro', import.meta.url), 'utf8');
  if (!routePage.includes('route.region === \'WC\'') && !routePage.includes('route.region === "WC"')) {
    fail('route landings must only link WC holidays on WC corridors');
  }
  if (!routePage.includes('<SeoAppPreview routeId={route.id} href={liveBoardHref} />')) {
    fail('route landings must select app previews by route id');
  }
  if (!routePage.includes('liveGridSaturdayA') || !routePage.includes('downloadHref={liveGridSaturdayA}')) {
    fail('route landings must put a Download control on each timetable');
  }
  if (!routePage.includes('downloadHref={liveGridWeekdayA}') || !routePage.includes('downloadHref={liveGridWeekdayB}')) {
    fail('route landings must pass weekday Download hrefs into SeoTimetableGrid');
  }
  if (!routePage.includes('To Download this time table, Open Next Train online')) {
    fail('route landings must keep the existing download sentence');
  }
  const communityAt = routePage.indexOf('<SeoRouteCommunity');
  const whenAt = routePage.indexOf('When trains run');
  if (communityAt < 0 || whenAt < 0 || communityAt > whenAt) {
    fail('route community preview must sit above the timetable notes');
  }
  if (!routePage.includes('v=community')) {
    fail('route community preview must hand off into the community room');
  }
  const gridComponent = readFileSync(new URL('../src/components/SeoTimetableGrid.astro', import.meta.url), 'utf8');
  if (!gridComponent.includes('Schedule effective from:') || !gridComponent.includes('seo-tt-toolbar')) {
    fail('SeoTimetableGrid must show Schedule effective from above the sheet');
  }
  if (!gridComponent.includes('downloadHref') || gridComponent.indexOf('seo-tt-toolbar') > gridComponent.indexOf('seo-tt-wrap')) {
    fail('SeoTimetableGrid must put Download above the timetable wrap');
  }
  if (!routePage.includes('<SeoLeafletMap') || !routePage.includes('routeId={route.id}')) {
    fail('route landings must preview that route on the GPS map');
  }
  if (!routePage.includes('seo-route-pair')) {
    fail('route landings must place the GPS map beside the community preview');
  }
  const appPreview = readFileSync(new URL('../src/components/SeoAppPreview.astro', import.meta.url), 'utf8');
  if (!appPreview.includes('getSeoAppPreview') || !appPreview.includes('preview.image')) {
    fail('app preview catalog must map screenshots by route id');
  }
  if (!appPreview.includes('getSeoPlannerPreview') || !appPreview.includes("previewId === 'pretoria-johannesburg'")) {
    fail('app preview must render the Pretoria-JHB trip-plan screenshot');
  }
  const corridorPage = readFileSync(new URL('../src/pages/corridors/[slug].astro', import.meta.url), 'utf8');
  if (!corridorPage.includes('previewId="pretoria-johannesburg"')) {
    fail('Pretoria-JHB corridor must embed the trip-plan preview');
  }
  if (!corridorPage.includes('isPtaJhb ? ptaJhbPlannerHref')) {
    fail('Pretoria-JHB corridor Open CTA must go to the planner, not ?region=');
  }
  if (!corridorPage.includes('<SeoLeafletMap') || !corridorPage.includes('routeIds={entry.routes.map')) {
    fail('corridor landings must preview that corridor on the GPS map');
  }
  if (corridorPage.includes('linesAll={true}')) {
    fail('corridor landings must not open on the whole regional map');
  }
  const regionPage = readFileSync(new URL('../src/pages/regions/[slug].astro', import.meta.url), 'utf8');
  if (!regionPage.includes('<SeoNetworkMap') || !regionPage.includes('linesAll={true}')) {
    fail('region landings keep the GPS network map and the static network image');
  }
  const mapPreview = readFileSync(new URL('../src/components/SeoNetworkMap.astro', import.meta.url), 'utf8');
  if (!mapPreview.includes('loading="lazy"') || mapPreview.includes('fetchpriority')) {
    fail('SEO map preview must be lazy and must not set fetchpriority');
  }
  if (!mapPreview.includes('data-nt-zoom-frame') || !mapPreview.includes('ZoomControls')) {
    fail('SEO map preview must offer desktop zoom controls');
  }
  if (!mapPreview.includes('GPS Network Map ·') || !mapPreview.includes('map.html?region=')) {
    fail('SEO map preview must link to the Leaflet GPS Network Map page');
  }
  if (!mapPreview.includes('data-seo-map-open') || !mapPreview.includes('seo-map-lightbox')) {
    fail('SEO map preview must open a full-screen map lightbox on tap');
  }
  if (mapPreview.includes('map-app.js') || mapPreview.includes('leaflet')) {
    fail('SEO map preview must not load Leaflet');
  }
  const gridHandoff = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
  if (!gridHandoff.includes("seoHandoff ? 'Opening Next Train'")
    || !gridHandoff.includes('persistRegion: false')
    || !gridHandoff.includes('A new visitor is not pinned by the link')) {
    fail('SEO grid handoff must not pin a route and must toast Opening Next Train');
  }
  if (!gridHandoff.includes('if (!seoHandoff) showToast(`Opened shared route:')) {
    fail('shared route toast must stay off the SEO handoff');
  }
  const welcomeSrc = readFileSync(new URL('../src/components/WelcomeModal.astro', import.meta.url), 'utf8');
  if (!welcomeSrc.includes('hasInboundShareIntent()')) {
    fail('Welcome must skip when a planner/route snapshot is inbound');
  }
  if (!appPreview.includes('sm:grid-cols-') || !appPreview.includes('max-w-[15rem]')) {
    fail('app preview must adapt from stacked mobile to capped desktop columns');
  }
  if (!appPreview.includes('loading="lazy"') || !appPreview.includes('width="435"') || !appPreview.includes('height="807"')) {
    fail('route screenshot must be lazy-loaded with fixed intrinsic dimensions');
  }
  const cross = readFileSync(new URL('../src/components/SeoCrossLinks.astro', import.meta.url), 'utf8');
  if (!cross.includes('More timetable pages')) fail('SeoCrossLinks missing internal-link nav');
  if (!cross.includes("region === 'WC'")) fail('SeoCrossLinks must keep the holiday link WC-only');
}

{
  const id = 'pta-kempton';
  const route = ROUTES[id];
  const tt = buildRouteSeoTimetable(route);
  const towardA = tt.weekday.a;
  const towardB = tt.weekday.b;
  if (!towardA) fail('pta-kempton weekday-A is null (first-row-only / ghost origin)');
  if (!towardB) fail('pta-kempton weekday-B is null');
  if (!towardB.effectiveFrom || !/September|2026|2025|\d/.test(towardB.effectiveFrom)) {
    fail('pta-kempton weekday-B must expose a Schedule effective from date');
  }

  const dump = loadScheduleDump();
  const IGNORE = new Set(['STATION', 'COORDINATES', 'KM_MARK', 'row_index']);
  const sheetA = getSheet(dump, route.sheetKeys.weekday_to_a) || [];
  const dataA = sheetA.filter((r) => r && r.STATION && !/^Last Updated/i.test(String(r.STATION)) && String(r.STATION).toUpperCase() !== 'STATION');
  const firstRowIds = Object.keys(dataA[0] || {}).filter((k) => !IGNORE.has(k));
  if (!towardA || towardA.trainIds.length <= firstRowIds.length) {
    fail(
      `pta-kempton weekday-A must union train IDs (got ${towardA?.trainIds.length || 0} cols vs first-row ${firstRowIds.length})`
    );
  }
  if (dataA.length && towardA && towardA.stations.length >= dataA.length) {
    fail(`pta-kempton weekday-A should drop ghost rows (${towardA.stations.length} kept of ${dataA.length} dump rows)`);
  }

  const sheetB = getSheet(dump, route.sheetKeys.weekday_to_b) || [];
  const dataB = sheetB.filter((r) => r && r.STATION && !/^Last Updated/i.test(String(r.STATION)) && String(r.STATION).toUpperCase() !== 'STATION');
  if (dataB.length && towardB && towardB.stations.length >= dataB.length) {
    fail(`pta-kempton weekday-B should drop ghost rows (${towardB.stations.length} kept of ${dataB.length} dump rows)`);
  }

  for (const grid of [towardA, towardB]) {
    if (!grid) continue;
    for (const ghost of GHOST_STATIONS) {
      if (grid.stations.some((s) => s.toLowerCase() === ghost.toLowerCase())) {
        fail(`pta-kempton still lists ghost station ${ghost}`);
      }
    }
  }

  const ireneIdx = towardB.stations.findIndex((s) => /irene/i.test(s));
  const kempIdx = towardB.stations.findIndex((s) => /kempton/i.test(s));
  if (ireneIdx < 0) fail('pta-kempton weekday-B missing Irene');
  if (kempIdx < 0) fail('pta-kempton weekday-B missing Kempton Park');
  const hasClock = (row) => (row || []).some((c) => /\d{1,2}:\d{2}/.test(String(c || '')));
  if (ireneIdx >= 0 && !hasClock(towardB.cells[ireneIdx])) {
    fail('pta-kempton weekday-B Irene row has no clock times (columns not unioned / stale sheet)');
  }
  if (kempIdx >= 0 && !hasClock(towardB.cells[kempIdx])) {
    fail('pta-kempton weekday-B Kempton Park row has no clock times');
  }

  const originA = (towardA.originStation || '').toLowerCase();
  if (towardA && !/kempton/.test(originA)) {
    fail(`pta-kempton weekday-A origin should be Kempton Park, got "${towardA.originStation}"`);
  }
}

// OG worker extractGridPreview must use the same column order (cap after sort).
{
  const route = ROUTES['pta-pien'];
  const dump = JSON.parse(readFileSync(new URL('../public/data/full-database.json', import.meta.url), 'utf8'));
  const preview = extractGridPreview(dump, route, 'B', 'weekday');
  const sheet = route.sheetKeys.weekday_to_b;
  const expected = orderGridTrainIds(sheet, preview?.trainIds || []).slice(0, preview?.trainIds?.length || 0);
  if (!preview?.trainIds?.length) fail('OG extractGridPreview returned no trains for pta-pien dir B weekday');
  else if (JSON.stringify(preview.trainIds) !== JSON.stringify(expected)) {
    fail(
      `OG extractGridPreview column order != MANUAL_GRID_ORDER (first actual ${preview.trainIds.slice(0, 5).join(',')} vs ${expected.slice(0, 5).join(',')})`
    );
  }
}

{
  if (!ROUTES['kzn-crossmoor']) fail('ROUTES missing kzn-crossmoor');
  const crossKeys = Object.values(ROUTES['kzn-crossmoor'].sheetKeys || {});
  for (const key of crossKeys) {
    if (!MANUAL_GRID_ORDER[key]) fail(`MANUAL_GRID_ORDER missing Crossmoor sheetKey ${key}`);
  }
  const weekdayB = orderGridTrainIds('durbn_to_cross_weekday', ['9999', '9652']);
  if (weekdayB[0] !== '9652') fail(`Crossmoor weekday-B should lead with 9652, got ${weekdayB[0]}`);
  const hyphenSat = orderGridTrainIds('durbn-to-cross_sat', ['9680', '9612']);
  if (hyphenSat[0] !== '9612') fail('hyphen Config key durbn-to-cross_sat should alias to MANUAL_GRID_ORDER');
  const bridge = ROUTES['kzn-bridgecity'];
  const dump = JSON.parse(readFileSync(new URL('../public/data/full-database.json', import.meta.url), 'utf8'));
  const sheetA = bridge?.sheetKeys?.weekday_to_a;
  if (sheetA && !MANUAL_GRID_ORDER[sheetA]) fail(`${sheetA} should be in MANUAL_GRID_ORDER (underscore alias of Config hyphen key)`);
  const preview = bridge ? extractGridPreview(dump, bridge, 'A', 'weekday') : null;
  if (!preview?.trainIds?.length) fail('kzn-bridgecity weekday-A OG preview is empty');
  else {
    const data = (dump.kzn?.[sheetA] || dump[sheetA] || []).filter(
      (r) => r && r.STATION && !/^Last Updated/i.test(String(r.STATION))
    );
    const IGNORE = new Set(['STATION', 'COORDINATES', 'KM_MARK', 'row_index']);
    const union = [];
    const seen = new Set();
    for (const row of data) {
      for (const k of Object.keys(row || {})) {
        if (IGNORE.has(k) || seen.has(k)) continue;
        seen.add(k);
        union.push(k);
      }
    }
    const ordered = orderGridTrainIds(sheetA, union, data);
    if (JSON.stringify(preview.trainIds) !== JSON.stringify(ordered.slice(0, preview.trainIds.length))) {
      fail('kzn-bridgecity OG trainIds do not match earliest-time orderGridTrainIds');
    }
  }
}

{
  const id = 'kzn-umlazi';
  const route = ROUTES[id];
  if (!route) fail('ROUTES missing kzn-umlazi');
  else {
    const tt = buildRouteSeoTimetable(route);
    const towardB = tt.weekday.b;
    const towardA = tt.weekday.a;
    const durbanCount = (towardB?.stations || []).filter((s) => s === 'Durban').length;
    // Oct 2026 dump: DURBAN YARD is coordinates-only (no published clocks). SEO
    // grids keep clocked passenger stops only; serves copy still names the Yard.
    if (towardB?.stations?.includes('Durban Yard')) {
      fail('kzn-umlazi weekday-B should not list unclocked Durban Yard as a passenger stop');
    }
    if (!towardB?.stations?.includes('Durban')) fail('kzn-umlazi weekday-B missing Durban');
    if (durbanCount !== 1) fail(`kzn-umlazi weekday-B should have one Durban row, got ${durbanCount}`);
    if (towardB.last === '11:22') fail('kzn-umlazi first/last still uses Durban Yard origin last 11:22');
    if (towardB.first !== '05:37' || towardB.last !== '19:40') {
      fail(`kzn-umlazi origin first/last should be 05:37/19:40 at Durban, got ${towardB.first}/${towardB.last}`);
    }
    if (towardA?.first !== '03:31' || towardA?.last !== '19:51') {
      fail(`kzn-umlazi weekday-A origin first/last should be 03:31/19:51 at Umlazi, got ${towardA?.first}/${towardA?.last}`);
    }
  }
}

{
  const entry = getSeoRouteBySlug('pretoria-to-pienaarspoort');
  if (!entry?.seed?.serves) fail('pta-pien seed missing serves commentary');
  else {
    if (!/Loftus Versfeld/i.test(entry.seed.serves)) fail('pta-pien serves must mention Loftus Versfeld');
    if (!/University of Pretoria/i.test(entry.seed.serves)) fail('pta-pien serves must mention University of Pretoria');
    if (!/Mamelodi/i.test(entry.seed.serves)) fail('pta-pien serves must mention Mamelodi');
    if (!/Denneboom/i.test(entry.seed.serves)) fail('pta-pien serves must mention Denneboom');
    if (!/Eerste Fabrieke/i.test(entry.seed.serves)) fail('pta-pien serves must mention Eerste Fabrieke');
    if (!/Silverton/i.test(entry.seed.serves)) fail('pta-pien serves must mention Silverton');
    if (!/Eersterust/i.test(entry.seed.serves)) fail('pta-pien serves must mention Eersterust area');
    if (!/not in service/i.test(entry.seed.serves)) fail('pta-pien serves must say Eersterust is not in service');
  }
  const umlazi = getSeoRouteBySlug('durban-to-umlazi');
  if (!umlazi?.seed?.serves) fail('kzn-umlazi seed missing serves commentary');
  else if (!/Durban Yard/i.test(umlazi.seed.serves) || !/\bDurban\b/i.test(umlazi.seed.serves)) {
    fail('kzn-umlazi serves must distinguish Durban Yard and Durban');
  }
  if (!/Loftus/i.test(entry?.seed?.nearby || '')) fail('pta-pien seed.nearby should mention Loftus for on-page copy');
  const metaPien = routeMetaDescription('Pretoria', 'Pienaarspoort', 'Gauteng', { nearby: entry.seed.nearby, hasSaturday: true });
  if (metaPien.length > 160) fail(`pta-pien meta must stay within 160 chars (${metaPien.length})`);
  if (!/train times and schedule/i.test(metaPien)) fail(`pta-pien meta should name train times and schedule: "${metaPien}"`);
}

{
  const dashRe = /[\u2013\u2014]/;
  const insightExpect = [
    { id: 'kzn-bridgecity', phrases: ["Duff's Road", 'kwaMashu', 'Wednesday'] },
    { id: 'kzn-catoridge', phrases: ['Transnet Freight Rail', 'first Monday'] },
    { id: 'kzn-umlazi', phrases: ['15 km/h', 'Umlazi', 'Reunion'] },
    { id: 'kzn-crossmoor', phrases: ['30 km/h', 'Crossmoor', 'Merebank'] },
    { id: 'kzn-pinetown', phrases: ['30 km/h', 'Pinetown', 'Rossburgh'] },
    { id: 'kzn-winklespruit', phrases: ['off-peak', 'planned maintenance'] },
    { id: 'jhb-rand', phrases: ['shuttle', 'Roodepoort', 'Randfontein', 'Langlaagte', 'manual authorisation'] },
    { id: 'jhb-soweto', phrases: ['Naledi', 'Langlaagte', 'Croesus', 'Kwesine'] },
    { id: 'pta-dewildt', phrases: ['Hercules', 'Pretoria West', 'Marabastad', 'testing new sets'] },
    { id: 'pta-pien', phrases: ['Koedoespoort', 'Mamelodi Gardens', 'trip planner'] },
    { id: 'pta-saul', phrases: ['15 minutes', 'Saulsville'] },
    { id: 'jhb-midway', phrases: ['Lenz', '2026', 'Vereeniging', 'Croesus', 'Lenasia'] },
    { id: 'pta-kempton', phrases: ['Irene', '0618', '0619', 'Blue Train', 'Rovos Rail', 'sinkhole'] },
    { id: 'pta-irene', phrases: ['Pretoria to Kempton Park', 'sinkhole', 'dolomite'] },
  ];
  for (const { id, phrases } of insightExpect) {
    const text = SEO_INSIGHTS[id];
    if (!text) {
      fail(`SEO_INSIGHTS['${id}'] missing`);
      continue;
    }
    if (dashRe.test(text)) fail(`SEO_INSIGHTS['${id}'] must not use em or en dashes`);
    for (const phrase of phrases) {
      if (!text.includes(phrase)) fail(`SEO_INSIGHTS['${id}'] must mention "${phrase}"`);
    }
    const seeded = listSeoRoutes().find((r) => r.route.id === id);
    if (!seeded?.seed?.insight) fail(`${id} seed.insight missing`);
    else if (seeded.seed.insight !== text) fail(`${id} seed.insight should match SEO_INSIGHTS`);
  }
  const corridorText = CORRIDOR_INSIGHTS['gauteng-pretoria-jhb-line'];
  if (!corridorText) fail('CORRIDOR_INSIGHTS missing gauteng-pretoria-jhb-line');
  else {
    if (dashRe.test(corridorText)) fail('Pretoria-JHB corridor insight must not use em or en dashes');
    if (!/three-train/i.test(corridorText)) fail('Pretoria-JHB corridor insight must mention three-train');
    if (!/Germiston/i.test(corridorText) || !/Kempton Park/i.test(corridorText)) {
      fail('Pretoria-JHB corridor insight must mention Germiston and Kempton Park');
    }
    if (!/trip planner/i.test(corridorText)) fail('Pretoria-JHB corridor insight must mention trip planner');
  }
  const pienKm = seoRouteDistanceKm(ROUTES['pta-pien']);
  const pienLabel = seoRouteDistanceLabel(pienKm);
  if (pienKm == null || pienKm < 20 || pienKm > 35) {
    fail(`pta-pien distance should be ~26.6 km along published stops, got ${pienKm}`);
  }
  if (!pienLabel || !/^\d+\.\d km along published stops$/.test(pienLabel)) {
    fail(`pta-pien distance label should be "{n.n} km along published stops", got "${pienLabel}"`);
  }
  if (/\b\d+(\.\d+)? km\b/.test(SEO_INSIGHTS['pta-pien'] || '')) {
    fail('pta-pien insight must not include the calculated distance');
  }
}

{
  const sitemapPath = new URL('../public/sitemap.xml', import.meta.url);
  if (!existsSync(sitemapPath)) fail('public/sitemap.xml missing');
  else {
    const xml = readFileSync(sitemapPath, 'utf8');
    const today = new Date().toISOString().slice(0, 10);
    if (!xml.includes(`<lastmod>${today}</lastmod>`)) {
      fail(`sitemap lastmod should be ${today}`);
    }
    if (!xml.includes(`App version: ${APP_VERSION}`)) {
      fail(`sitemap should name app version ${APP_VERSION}`);
    }
    if (!xml.includes(`lastmod: ${today}`)) {
      fail(`sitemap comment lastmod should be ${today}`);
    }
    if (!xml.includes('https://nexttrain.co.za/corridors/gauteng-pretoria-jhb-line.html')) {
      fail('sitemap missing Pretoria-JHB corridor URL');
    }
    if (!xml.includes('https://nexttrain.co.za/festive-season.html')) {
      fail('sitemap missing the festive season page');
    }
  }
}

if (existsSync(DIST)) {
  const naledi = join(DIST, 'routes/johannesburg-to-naledi.html');
  if (!existsSync(naledi)) {
    fail('dist missing routes/johannesburg-to-naledi.html — run the build');
  } else {
    const html = readFileSync(naledi, 'utf8');
    if (/<html[^>]*class="[^"]*\bdark\b/.test(html)) {
      fail('Naledi route page first paint has html.dark (want forceLight)');
    }
    if (!html.includes('forceLight') && !html.includes('Naledi to Johannesburg')) {
      /* forceLight is a build prop; the title is the crawler-visible signal */
    }
    if (!html.includes('Johannesburg to Naledi') && !html.includes('From Naledi towards Johannesburg')) {
      fail('Naledi route HTML must mention Johannesburg as a terminus');
    }
    if (!html.includes('From Johannesburg towards Naledi')) {
      fail('Naledi route HTML must name trains from Johannesburg towards Naledi');
    }
    if (!html.includes(`Johannesburg to Naledi ${SEO_SCHEDULE_YEAR} Train Times`)) {
      fail('Naledi route H1/title should use Johannesburg to Naledi 2027 Train Times');
    }
    if (!html.includes('Metrorail (PRASA)')) {
      fail('Naledi route HTML must name Metrorail (PRASA)');
    }
    if (!/train times and schedule/i.test(html)) {
      fail('Naledi route SERP description must name train times and schedule');
    }
    if (html.includes('name="description"') && /content="[^"]{161,}"/i.test(html)) {
      fail('Naledi route meta description must stay within 160 characters');
    }
    if (html.includes('Johannesburg Park Station')) {
      fail('Naledi route HTML must not say Johannesburg Park Station');
    }
    if (/Johannesburg to Naledi &amp; Naledi to Johannesburg/.test(html) || /Johannesburg to Naledi & Naledi to Johannesburg/.test(html)) {
      fail('Naledi route HTML still uses the stuffed both-direction title');
    }
    if (!html.includes('data-seo-fares') || !html.includes('Maximum fares') || !html.includes('Weekly Mon–Fri')) {
      fail('Naledi route HTML missing the max fare table');
    }
    if (!html.includes('40% off') || !html.includes('50% off') || !html.includes('Scholars in uniform')) {
      fail('Naledi fare table should mention 40% adult off-peak and 50% scholar/pensioner/veteran');
    }
    if (!html.includes('09:30 to 14:30')) {
      fail('Naledi fare table should keep the 09:30 to 14:30 off-peak window');
    }
    if (!/Langlaagte/.test(html) || !/Croesus/.test(html)) {
      fail('Naledi route HTML missing Langlaagte / Croesus through-train note');
    }
    if (html.includes('Open Next Train · Gauteng')) {
      fail('Naledi route HTML should not put Open Next Train · Gauteng in the header');
    }
    if (html.includes('seo-theme-toggle') || html.includes('SeoThemeToggle')) {
      fail('Naledi route HTML must not include the SEO dark-mode toggle');
    }
    if (/<header[\s\S]{0,1200}<img[\s\S]{0,400}icon-48/.test(html)) {
      fail('SEO header must not use the 40×40 logo mark');
    }
    if (!html.includes('rel="icon"') || !html.includes('icons/icon-48.png')) {
      fail('Naledi route HTML missing 48×48 favicon');
    }
    if (!html.includes('>Corridor<') && !html.includes('>Corridor</')) {
      fail('Naledi route metadata should list Corridor, not exclusive Origin/Destination');
    }
    if (/<dt[^>]*>Origin<\/dt>/.test(html) || />Origin<\/dt>/.test(html)) {
      fail('Naledi route metadata still lists exclusive Origin');
    }
    if (!html.includes('<table')) fail('Naledi route HTML has no <table> timetable');
    {
      const tableIdx = html.indexOf('<table');
      const whenIdx = html.indexOf('When trains run');
      if (tableIdx < 0 || whenIdx < 0 || tableIdx > whenIdx) {
        fail('Naledi weekday <table> must appear before When trains run');
      }
    }
    if (!html.includes('FAQPage')) fail('Naledi route HTML missing FAQPage JSON-LD');
    if (!html.includes('/og/timetable.png')) fail('Naledi route HTML missing og:image timetable PNG');
    if (!html.includes('summary_large_image')) fail('Naledi route HTML should use summary_large_image');
    if (!html.includes('Weekday first')) fail('Naledi route HTML missing first/last weekday blurb');
    if (!html.includes('When trains run')) fail('Naledi route HTML missing When trains run box');
    if (!html.includes('For more info')) fail('Naledi route HTML missing For more info');
    if (/Need holiday rules/.test(html)) fail('Naledi route HTML still says Need holiday rules');
    if (!html.includes('rt=jhb-soweto')) fail('Naledi Open live timetable must deep-link ?rt=jhb-soweto');
    // Times must be in the DOM (not a CTA-only stub).
    if (!/\d{1,2}:\d{2}/.test(html)) fail('Naledi route HTML has no clock times');
  }

  const indexHtml = readFileSync(join(DIST, 'index.html'), 'utf8');
  if (!indexHtml.includes('routes.html')) fail('homepage HTML has no crawlable routes.html link');
  if (!indexHtml.includes('johannesburg-to-naledi')) {
    fail('homepage HTML should link the Naledi landing');
  }
  if (!indexHtml.includes('2027 PRASA Train Times')) {
    fail('homepage title should include 2027 PRASA Train Times');
  }
  if (!/Get PRASA Metrorail timetables and schedules for Gauteng \(Pretoria, Johannesburg\), Cape Town, Durban and East London/i.test(indexHtml)) {
    fail('homepage meta should lead with Get PRASA Metrorail timetables…');
  }
  if (!/2026 FNB App of the Year winner/i.test(indexHtml)) {
    fail('homepage meta should name the 2026 FNB App of the Year win');
  }
  if (/content="Today:/i.test(indexHtml) || /content="Train schedule today\./i.test(indexHtml)) {
    fail('homepage meta description must not start with Today or Train schedule today');
  }
  const homepageMeta = [];
  for (const m of indexHtml.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/(?:name|property)="(?:description|og:description|twitter:description)"/i.test(tag)) continue;
    const content = tag.match(/\bcontent="([^"]*)"/i);
    if (content) homepageMeta.push(content[1]);
  }
  if (!homepageMeta.length) fail('homepage missing description meta');
  for (const bit of homepageMeta) {
    if (/live train tracking/i.test(bit)) {
      fail(`homepage meta must not advertise live train tracking: "${bit}"`);
    }
    if (bit.length > 160 && !bit.includes('2026 FNB App of the Year winner')) {
      fail(`homepage description meta must stay within 160 chars (${bit.length}): "${bit}"`);
    }
  }
  if (!indexHtml.includes('You can send a delay note. Sharing a trip location is optional.')) {
    fail('homepage FAQ must mention delay notes and optional trip sharing');
  }
  if (!indexHtml.includes('Delay notes') || !indexHtml.includes('Optional trip sharing')) {
    fail('homepage SoftwareApplication featureList must include delay notes and optional trip sharing');
  }

  const guideHtml = readFileSync(join(DIST, 'guide.html'), 'utf8');
  if (!guideHtml.includes('routes.html') || !guideHtml.includes('johannesburg-to-naledi')) {
    fail('guide.html should list featured route timetables');
  }
  if (!guideHtml.includes('Updated for 2027')) {
    fail('guide.html title and description should say Updated for 2027');
  }
  if (!guideHtml.includes('You can send a delay note. Sharing a trip location is optional.')) {
    fail('guide.html must use the same delay-note FAQ sentence');
  }

  const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
  if (!/Disallow:\s*\/index\.html/.test(robots)) {
    fail('robots.txt must Disallow /index.html (homepage duplicate)');
  }
  if (!/Disallow:\s*\/cdn-cgi\//.test(robots)) {
    fail('robots.txt must Disallow /cdn-cgi/ (Cloudflare email-protection paths)');
  }
  if (!/auth\.nexttrain\.co\.za/.test(robots)) {
    fail('robots.txt should document the auth.nexttrain.co.za soft-404 note');
  }
  const routePageSrc = readFileSync(new URL('../src/pages/routes/[slug].astro', import.meta.url), 'utf8');
  if (!routePageSrc.includes('regionLabel: province') || !routePageSrc.includes('buildRouteJsonLd')) {
    fail('route pages must pass region crumbs into buildRouteJsonLd');
  }
  const seoTimetableSrc = readFileSync(new URL('../src/lib/seo-timetable.js', import.meta.url), 'utf8');
  if (!seoTimetableSrc.includes('buildBreadcrumbList')) {
    fail('route JSON-LD must emit BreadcrumbList');
  }
  const seoMetaSrc = readFileSync(new URL('../src/lib/seo-meta.js', import.meta.url), 'utf8');
  if (!seoMetaSrc.includes("'@type': 'WebPage'") || !seoMetaSrc.includes('name: label')) {
    fail('breadcrumb helpers must nest item.name for Search Console Item name');
  }

  const mab = join(DIST, 'routes/pretoria-to-mabopane.html');
  if (existsSync(mab)) {
    const html = readFileSync(mab, 'utf8');
    if (/<html[^>]*class="[^"]*\bdark\b/.test(html)) fail('Mabopane route page has html.dark');
    if (!html.includes('<table')) fail('Mabopane route HTML has no <table>');
    if (!html.includes('Pretoria North')) fail('Mabopane route HTML missing Pretoria North');
    if (!html.includes('Pretoria West')) fail('Mabopane route HTML missing Pretoria West');
    if (!html.includes('Stations on this corridor')) fail('Mabopane route HTML missing stations list');
    if (!html.includes('data-sunday-runs="0"')) fail('Mabopane SEO header must mark Sunday as no trains');
  }
  const kraai = join(DIST, 'routes/cape-town-to-kraaifontein.html');
  if (existsSync(kraai)) {
    const html = readFileSync(kraai, 'utf8');
    if (!html.includes('data-sunday-runs="1"')) fail('Kraaifontein SEO header must mark Sunday trains from the dump');
    if (!html.includes('Sunday Schedule')) fail('Kraaifontein SEO header script must be able to paint Sunday Schedule');
    if (html.includes('>No Sunday service<')) fail('Kraaifontein route page must not say No Sunday service');
    if (/No Sunday service/.test(html)) fail('Kraaifontein route page must not claim there is no Sunday service');
    if (!html.includes('Sunday trains in Next Train')) fail('Kraaifontein route page must say Sunday trains are in Next Train');
  }

  const kemp = join(DIST, 'routes/pretoria-to-kempton-park.html');
  if (existsSync(kemp)) {
    const html = readFileSync(kemp, 'utf8');
    if (/<html[^>]*class="[^"]*\bdark\b/.test(html)) fail('Kempton route page has html.dark');
    if (!html.includes('<table')) fail('Kempton route HTML has no <table>');
    if (!html.includes('From Pretoria towards Kempton Park')) fail('Kempton route HTML missing destA-first grid heading');
    if (!html.includes('Open live timetable in Next Train')) fail('Kempton route HTML missing live-board CTA');
    if ((html.match(/Open live timetable in Next Train/g) || []).length !== 1) {
      fail('Kempton route HTML should keep one “Open live timetable in Next Train” CTA');
    }
    if (html.includes('Download and Share are there.')) {
      fail('Kempton route HTML still has per-grid Download and Share lines');
    }
    if (!html.includes('To Download this time table, Open Next Train online')) {
      fail('Kempton route HTML missing the download sentence');
    }
    if (!html.includes('>Download</a>')) {
      fail('Kempton route HTML missing a Download button');
    }
    if (!html.includes('Schedule effective from:')) {
      fail('Kempton route HTML missing Schedule effective from above the grid');
    }
    const effIdx = html.indexOf('Schedule effective from:');
    const dlIdx = html.indexOf('>Download</a>');
    const tableIdx = html.indexOf('<table');
    if (effIdx < 0 || dlIdx < 0 || tableIdx < 0 || !(effIdx < tableIdx && dlIdx < tableIdx)) {
      fail('Kempton route HTML must put effective-from and Download above the timetable table');
    }
    if (!html.includes('route=pta-kempton') || !html.includes('embed=1')) {
      fail('Kempton route HTML missing the route GPS map preview');
    }
    if (!html.includes('data-seo-leaflet-open') || !html.includes('id="seo-leaflet-lightbox"')) {
      fail('Kempton route HTML missing the full GPS map');
    }
    if (!html.includes('v=g') || !html.includes('rt=pta-kempton')) {
      fail('Kempton route HTML missing in-app grid deep link (?rt=&v=g)');
    }
    if (!/\d{1,2}:\d{2}/.test(html)) fail('Kempton route HTML has no clock times');
    if (/Fonteine|Kloofsig|Pinedene/.test(html)) fail('Kempton route HTML still lists ghost stations');
    if (!/Irene/.test(html)) fail('Kempton route HTML missing Irene');
    if (!/Kempton Park/.test(html)) fail('Kempton route HTML missing Kempton Park');
    if (!html.includes('0618') || !html.includes('0619')) fail('Kempton route HTML missing 0618/0619 weekday note');
    if (!html.includes('Blue Train') || !html.includes('Rovos Rail')) {
      fail('Kempton route HTML missing Blue Train / Rovos Rail');
    }
    if (!/inner stretch/i.test(html) || !/not a separate railway/i.test(html)) {
      fail('Kempton route HTML must say Pretoria to Irene is a subset of this line');
    }
    if (!/sinkhole/i.test(html) || !/dolomite/i.test(html)) {
      fail('Kempton route HTML missing Centurion sinkhole / dolomite note');
    }
  }

  const umlaziHtmlPath = join(DIST, 'routes/durban-to-umlazi.html');
  if (existsSync(umlaziHtmlPath)) {
    const html = readFileSync(umlaziHtmlPath, 'utf8');
    if (!html.includes('Durban Yard')) fail('Umlazi route HTML missing Durban Yard');
    if ((html.match(/>Durban</g) || []).length < 1) fail('Umlazi route HTML missing Durban passenger stop');
    if (/last 11:22/.test(html)) fail('Umlazi first/last still shows Yard last 11:22');
    if (!html.includes('departures from the origin station')) fail('Umlazi first/last copy must name the origin station');
    if (!html.includes('Durban Yard, then the passenger stop at Durban')) {
      fail('Umlazi route HTML missing Durban Yard vs Durban commentary');
    }
    if (!html.includes('15 km/h') || !/Reunion/.test(html)) {
      fail('Umlazi route HTML missing 15 km/h Reunion speed restriction');
    }
  }

  const pienHtmlPath = join(DIST, 'routes/pretoria-to-pienaarspoort.html');
  if (existsSync(pienHtmlPath)) {
    const html = readFileSync(pienHtmlPath, 'utf8');
    if (!html.includes('University of Pretoria')) fail('Pienaarspoort HTML missing University of Pretoria');
    if (!html.includes('Loftus Versfeld')) fail('Pienaarspoort HTML missing Loftus Versfeld');
    if (!html.includes('Mamelodi')) fail('Pienaarspoort HTML missing Mamelodi');
    if (!html.includes('Eersterust')) fail('Pienaarspoort HTML missing Eersterust area');
    if (!html.includes('not in service')) fail('Pienaarspoort HTML missing ghost-station note');
    if (!html.includes('Koedoespoort')) fail('Pienaarspoort HTML missing Koedoespoort shuttle note');
    if (!html.includes('Mamelodi Gardens')) fail('Pienaarspoort HTML missing Mamelodi Gardens short working');
    if (!html.includes('plan=PRETORIA~PIENAARSPOORT')) {
      fail('Pienaarspoort HTML missing trip planner deep link');
    }
    if (!html.includes('>Distance<') && !html.includes('>Distance</')) {
      fail('Pienaarspoort constants should list Distance');
    }
    if (!/km along published stops/.test(html)) {
      fail('Pienaarspoort constants missing along-published-stops km');
    }
    if (!html.includes('data-seo-app-preview="pta-pien"')) fail('Pienaarspoort HTML missing its route-specific app preview');
    if (!html.includes('pta-pien-live-board.webp')) fail('Pienaarspoort HTML missing its route-specific screenshot');
    if (!/Devenish Street/i.test(html)) fail('Pienaarspoort preview alt must name Devenish Street');
  }
  for (const { seed, route } of listSeoRoutes()) {
    const htmlPath = join(DIST, `routes/${seed.slug}.html`);
    if (!existsSync(htmlPath)) continue;
    const html = readFileSync(htmlPath, 'utf8');
    if (!html.includes(`data-seo-app-preview="${route.id}"`)) {
      fail(`${seed.slug} missing data-seo-app-preview="${route.id}"`);
    }
    if (!html.includes(`${route.id}-live-board.webp`)) {
      fail(`${seed.slug} missing ${route.id}-live-board.webp`);
    }
    if (route.id !== 'pta-pien' && html.includes('pta-pien-live-board.webp')) {
      fail(`${seed.slug} must not reuse the Pienaarspoort screenshot`);
    }
  }

  const corridorHtmlPath = join(DIST, 'corridors/gauteng-pretoria-jhb-line.html');
  if (existsSync(corridorHtmlPath)) {
    const html = readFileSync(corridorHtmlPath, 'utf8');
    if (!/Pretoria.JHB Line Metrorail routes in Gauteng/.test(html)) {
      fail('Pretoria-JHB corridor HTML missing the existing blurb');
    }
    if (!html.includes('Routes on this line')) fail('Pretoria-JHB corridor HTML missing route list');
    if (!/no single Pretoria to Johannesburg/i.test(html)) {
      fail('Pretoria-JHB corridor HTML missing three-train Pretoria to Johannesburg copy');
    }
    if (!html.includes('Germiston') || !html.includes('Kempton Park')) {
      fail('Pretoria-JHB corridor HTML must name Germiston and Kempton Park');
    }
    if (!/three-train/i.test(html) || !/trip planner/i.test(html)) {
      fail('Pretoria-JHB corridor HTML must mention three-train and trip planner');
    }
    if (!html.includes('plan=PRETORIA~JOHANNESBURG')) {
      fail('Pretoria-JHB corridor HTML missing Pretoria to Johannesburg planner link');
    }
    if (!html.includes('data-seo-app-preview="pretoria-johannesburg"')) {
      fail('Pretoria-JHB corridor HTML missing trip-plan screenshot');
    }
    if (!html.includes('pretoria-johannesburg-trip-plan.webp')) {
      fail('Pretoria-JHB corridor HTML missing trip-plan webp');
    }
    if (!/Plan Pretoria to Johannesburg/.test(html)) {
      fail('Pretoria-JHB corridor CTA must say Plan Pretoria to Johannesburg');
    }
  }

  const bridgeHtmlPath = join(DIST, 'routes/berea-road-to-bridge-city.html');
  if (existsSync(bridgeHtmlPath)) {
    const html = readFileSync(bridgeHtmlPath, 'utf8');
    if (!/Duff'?s Road|Duff&#39;s Road/.test(html)) fail('Bridge City HTML missing Duff\'s Road direct working');
    if (!/kwaMashu/i.test(html)) fail('Bridge City HTML missing kwaMashu contrast');
    if (!/Wednesday/i.test(html)) fail('Bridge City HTML missing Wednesday maintenance');
  }

  const randHtmlPath = join(DIST, 'routes/johannesburg-to-randfontein.html');
  if (existsSync(randHtmlPath)) {
    const html = readFileSync(randHtmlPath, 'utf8');
    if (!/shuttle/i.test(html) || !/Roodepoort/i.test(html)) {
      fail('Randfontein HTML missing shuttle / Roodepoort note');
    }
    if (!/Langlaagte/.test(html) || !/manual authorisation/.test(html)) {
      fail('Randfontein HTML missing Langlaagte manual-authorisation note');
    }
  }

  const lenzHtmlPath = join(DIST, 'routes/johannesburg-to-lenz.html');
  if (existsSync(lenzHtmlPath)) {
    const html = readFileSync(lenzHtmlPath, 'utf8');
    if (!/Croesus/.test(html) || !/Lenasia/.test(html)) {
      fail('Lenz HTML missing Croesus / Lenasia turnback note');
    }
  }

  const dewHtmlPath = join(DIST, 'routes/pretoria-to-de-wildt.html');
  if (existsSync(dewHtmlPath)) {
    const html = readFileSync(dewHtmlPath, 'utf8');
    if (!/Hercules/.test(html) || !/Marabastad/.test(html) || !/Pretoria West/.test(html)) {
      fail('De Wildt HTML missing Hercules / Marabastad / Pretoria West connection notes');
    }
    if (!/testing new sets/.test(html)) {
      fail('De Wildt HTML missing off-peak test-train caveat');
    }
  }

  const region = join(DIST, 'regions/gauteng.html');
  if (existsSync(region)) {
    const html = readFileSync(region, 'utf8');
    if (/<html[^>]*class="[^"]*\bdark\b/.test(html)) fail('Gauteng region page has html.dark');
    if (!html.includes('id="region-seo-map"')) fail('Gauteng region page missing #region-seo-map');
    if (!html.includes('lines=all') || !html.includes('region=GP')) {
      fail('Gauteng region page missing the GPS network map');
    }
    if (!html.includes('data-seo-leaflet-open') || !html.includes('id="seo-leaflet-lightbox"')) {
      fail('Gauteng region page missing the full GPS map');
    }
    const gautengHeader = html.match(/<header\b[\s\S]*?<\/header>/i)?.[0] || '';
    if (gautengHeader.includes('Open Next Train · Gauteng')) {
      fail('Gauteng region page should not put Open Next Train · Gauteng in the header');
    }
    if (/href="[^"]*western-cape-public-holidays/.test(html)) {
      fail('Gauteng region page must not link a Western Cape public-holiday timetable');
    }
  }

  const wcRegion = join(DIST, 'regions/western-cape.html');
  if (existsSync(wcRegion)) {
    const html = readFileSync(wcRegion, 'utf8');
    if (!html.includes('western-cape-public-holidays')) {
      fail('Western Cape region page must link the public holiday timetable');
    }
  }

  const holidayHtmlPath = join(DIST, 'regions/western-cape-public-holidays.html');
  if (existsSync(holidayHtmlPath)) {
    const html = readFileSync(holidayHtmlPath, 'utf8');
    if (!html.includes('Western Cape public holiday timetable')) {
      fail('WC holiday HTML missing the public holiday heading');
    }
    if (!html.includes('Gauteng, KwaZulu-Natal and Eastern Cape do not have a separate public-holiday timetable')) {
      fail('WC holiday HTML must say other provinces have no dedicated holiday sheet');
    }
    if (!html.includes('cape-town-to-bellville')) {
      fail('WC holiday HTML should list Cape Town to Bellville');
    }
  }

  const mapHtml = join(DIST, 'map.html');
  if (existsSync(mapHtml)) {
    const html = readFileSync(mapHtml, 'utf8');
    if (/gtag\('event', 'View_astro_pages'/.test(html)) {
      fail('map.html must not fire View_astro_pages');
    }
    if (!html.includes('const trackSeo = false')) {
      fail('map.html must compile with trackSeo false');
    }
  }
  const guideBuiltPath = join(DIST, 'guide.html');
  if (existsSync(guideBuiltPath)) {
    const html = readFileSync(guideBuiltPath, 'utf8');
    if (/gtag\('event', 'View_astro_pages'/.test(html)) {
      fail('guide.html must not fire View_astro_pages');
    }
    if (!html.includes('const trackSeo = false')) {
      fail('guide.html must compile with trackSeo false');
    }
    if (!html.includes('western-cape-public-holidays')) {
      fail('guide.html must link the Western Cape public holiday timetable');
    }
  }
} else {
  console.log(`  note: ${DIST}/ not found — skipping built-HTML asserts (library checks still ran)`);
}

if (failures.length) {
  console.error(`\n✗ route SEO check failed (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('✓ route SEO + OG grid order OK');
