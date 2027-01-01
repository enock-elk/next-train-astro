/**
 * Station SEO landings — catalog, allowlist, Walker Street neighbours, SW denylist.
 * Run: node scripts/verify-station-seo.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalStationPin, STATION_PINS } from '../src/lib/station-pins.js';
import {
  buildStationAbout,
  buildStationCorridorTimetables,
  buildStationJsonLd,
  buildStationMapPath,
  buildStationNeighbourHeadline,
  buildStationQuickFacts,
  getSeoStationBySlug,
  listIndexableSeoStations,
  listSeoStations,
  neighboursForStationRoute,
  stationHasPublicPage,
  stationMetaDescription,
} from '../src/lib/seo-stations.js';
import {
  isStationIndexable,
  PHASE1_REGIONAL_HUBS,
  STATION_INDEX_ALLOWLIST,
} from '../src/lib/seo-station-allowlist.js';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

const gpStations = listSeoStations({ regions: ['GP'] });
ok(gpStations.length >= 80, `expected ≥80 GP timed stations, found ${gpStations.length}`);
ok(gpStations.every((s) => s.status === 'active'), 'GP catalog entries are active timed stops');
ok(gpStations.every((s) => s.region === 'GP'), 'GP catalog filter stays Gauteng-only');
ok(
  gpStations.every((s) => isStationIndexable(s.slug)),
  'every GP timed station is on the phase-1 allowlist',
);

const indexable = listIndexableSeoStations();
const ghosts = indexable.filter((s) => s.listedWithoutTimes);
ok(indexable.length === STATION_INDEX_ALLOWLIST.size + ghosts.length, 'SSG list is the allowlist plus qualified ghost stops');
ok(
  indexable.filter((s) => !s.listedWithoutTimes).every((s) => isStationIndexable(s.slug)),
  'every timed SSG station is allowlisted',
);
ok(ghosts.length > 0, 'at least one qualified ghost station is indexable');
ok(ghosts.every((s) => !String(s.name).includes('=')), 'formula sheet cells are not indexable stations');
ok(ghosts.every((s) => (s.corridorNeighbours || []).length > 0), 'every ghost station names a corridor neighbour');
{
  const sample = ghosts[0];
  const sampleCards = buildStationCorridorTimetables(sample);
  const sampleAbout = buildStationAbout(sample, sampleCards);
  ok(sampleCards.length > 0, 'a ghost station builds a corridor card');
  ok(sampleAbout.includes(sampleCards[0]?.routeName || '___missing___'), 'ghost about names the corridor');
  ok(sampleAbout.includes('does not show departure times'), 'ghost about says departure times are not shown yet');
  ok(!/on the sheet|listed on the Metrorail sheet/i.test(sampleAbout), 'ghost about does not use sheet wording');
  ok(!sampleCards.some((c) => (c.weekday?.towardA?.trains?.length || 0) + (c.weekday?.towardB?.trains?.length || 0) > 0), 'ghost cards do not invent departure clocks');
}

const catalogBySlug = new Map(listSeoStations().map((s) => [s.slug, s]));
for (const slug of STATION_INDEX_ALLOWLIST) {
  ok(catalogBySlug.has(slug), `allowlist slug ${slug} exists in the multi-region catalog`);
}

ok(PHASE1_REGIONAL_HUBS.length >= 20, 'phase-1 regional hubs cover WC/KZN/EC termini');
ok(PHASE1_REGIONAL_HUBS.includes('cape-town'), 'Cape Town is a phase-1 hub');
ok(PHASE1_REGIONAL_HUBS.includes('bellville'), 'Bellville is a phase-1 hub');
ok(PHASE1_REGIONAL_HUBS.includes('durban'), 'Durban is a phase-1 hub');
ok(PHASE1_REGIONAL_HUBS.includes('east-london'), 'East London is a phase-1 hub');
ok(stationHasPublicPage('cape-town'), 'Cape Town has a public page');
ok(stationHasPublicPage('durban'), 'Durban has a public page');
ok(stationHasPublicPage('athlone'), 'Athlone (WC mid-corridor) is indexable');
ok(stationHasPublicPage('amanzimtoti'), 'Amanzimtoti (KZN mid-corridor) is indexable');
ok(stationHasPublicPage('mdantsane'), 'Mdantsane (EC mid-corridor) is indexable');
ok(
  listSeoStations().every((s) => isStationIndexable(s.slug)),
  'every timed catalog station is on the allowlist',
);

const walker = getSeoStationBySlug('walker-street');
ok(!!walker, 'Walker Street is in the catalog');
ok(walker?.routeIds?.includes('pta-pien'), 'Walker Street is on Pretoria-Pienaarspoort');
const neigh = neighboursForStationRoute('Walker Street', 'pta-pien');
ok(neigh?.towardA === 'Devenish Street', 'Walker Street neighbour toward Pretoria is Devenish Street');
ok(neigh?.towardB === 'Loftus Versfeld Park', 'Walker Street neighbour toward Pienaarspoort is Loftus');

const cards = buildStationCorridorTimetables(walker);
ok(cards.length === 1, 'Walker Street has one corridor card');
ok(cards[0]?.weekday?.towardA?.title === 'Walker Street → Pretoria', 'Walker Street weekday A title');
ok(cards[0]?.weekday?.towardB?.title === 'Walker Street → Pienaarspoort', 'Walker Street weekday B title');
ok(cards[0]?.weekday?.towardA?.trains?.length > 5, 'Walker Street has weekday trains toward Pretoria');
ok(cards[0]?.weekday?.towardB?.trains?.some((t) => t.badge === 'direct' || t.badge === 'short'), 'Walker Street trains carry Direct/short badges');

const west = getSeoStationBySlug('pretoria-west');
ok(!!west, 'Pretoria West is in the catalog');
const westCards = buildStationCorridorTimetables(west);
const westHub = westCards.filter((card) => card.weekday.towardA.trains.length && /pretoria/i.test(card.weekday.towardA.toward || ''));
ok(westHub.length === 1, 'Pretoria West toward Pretoria is one shared list');
const westTrains = westHub[0]?.weekday?.towardA?.trains || [];
ok(westTrains.some((t) => t.sourceRouteId === 'pta-dewildt' && t.badge === 'from' && /From De Wildt/i.test(t.badgeLabel)), 'Pretoria West list labels a De Wildt train From De Wildt');
ok(westTrains.some((t) => t.sourceRouteId === 'pta-mabopane' && t.badge === 'from' && /From Mabopane/i.test(t.badgeLabel)), 'Pretoria West list includes From Mabopane');
ok(westTrains.some((t) => t.sourceRouteId === 'pta-saul' && t.badge === 'from' && /From Saulsville/i.test(t.badgeLabel)), 'Pretoria West list includes From Saulsville');
ok(!westTrains.some((t) => t.badge === 'direct' && /To Pretoria/i.test(t.badgeLabel)), 'Pretoria West toward Pretoria has no unlabelled To Pretoria row');
const westOut = westCards.filter((card) => card.weekday.towardB.trains.length);
ok(westOut.length === 1, 'Pretoria West outbound trains share one list');
ok(westOut[0].weekday.towardB.title === 'Pretoria West → De Wildt, Mabopane & more', 'outbound heading names two ends then & more');
const westSpoke = westOut[0].weekday.towardB.trains;
ok(westSpoke.some((t) => /To De Wildt/i.test(t.badgeLabel)), 'outbound list includes To De Wildt');
ok(westSpoke.some((t) => /To Mabopane/i.test(t.badgeLabel)), 'outbound list includes To Mabopane');
ok(westSpoke.some((t) => /To Saulsville/i.test(t.badgeLabel)), 'outbound list includes To Saulsville');
const westSat = westCards.filter((card) => card.saturday.towardA.trains.length && /pretoria/i.test(card.saturday.towardA.toward || ''));
ok(westSat.length === 1, 'Pretoria West Saturday toward Pretoria is one shared list');
ok(westSat[0].saturday.towardA.trains.some((t) => t.sourceRouteId === 'pta-dewildt' && /From De Wildt/i.test(t.badgeLabel)), 'Saturday list includes From De Wildt');
ok(westSat[0].saturday.towardA.trains.some((t) => t.badge === 'from' && /Mabopane/i.test(t.badgeLabel)), 'Saturday list includes From Mabopane');
ok(westSat[0].saturday.towardA.trains.some((t) => t.badge === 'from' && /Saulsville/i.test(t.badgeLabel)), 'Saturday list includes From Saulsville');
const departuresSrc = readFileSync(new URL('../src/components/SeoStationDepartures.astro', import.meta.url), 'utf8');
ok(departuresSrc.includes("t.badge === 'from'"), 'station pages label a joining train From');
ok(departuresSrc.includes("t.badge === 'divergent'"), 'station pages keep the warning for a train that peels off');
ok(departuresSrc.includes('trainEndLabelHtml'), 'station pages use the unshaded end label');
ok(departuresSrc.includes('routeColorClass'), 'station pages paint the route line colour');

const pretoria = getSeoStationBySlug('pretoria');
ok((pretoria?.routeIds?.length || 0) >= 5, 'Pretoria hub lists multiple routes');
const ptaCards = buildStationCorridorTimetables(pretoria);
ok(ptaCards.length >= 5, 'Pretoria hub builds multiple corridor cards');
ok(
  ptaCards.every((c) => c.weekday.towardA.trains.length === 0),
  'Pretoria terminus does not list arrivals as Pretoria → Pretoria departures',
);
ok(
  ptaCards.some((c) => c.weekday.towardB.trains.length > 0 && new Set(c.weekday.towardB.trains.map((t) => t.sourceRouteId)).size >= 2),
  'Pretoria hub outbound trains share one labelled list',
);
ok(westCards.length >= 3, 'Pretoria West keeps a corridor card for each shared route');

ok(stationHasPublicPage('walker-street'), 'Walker Street has a public page');
ok(!stationHasPublicPage('wolseley'), 'Wolseley (out of network) has no public page');

const pageSrc = readFileSync(new URL('../src/pages/stations/[slug].astro', import.meta.url), 'utf8');
ok(pageSrc.includes('robots={indexable ? \'index, follow\' : \'noindex, follow\'}'), 'station page gates robots on allowlist');
ok(pageSrc.includes('isStationIndexable(station.slug) || !!station.listedWithoutTimes'), 'a ghost station page is indexable');
ok(pageSrc.includes('SeoStationDepartures'), 'station page renders departure lists');
ok(pageSrc.includes('seoIntroParagraphs(aboutText)'), 'station about is one sentence per paragraph');
ok(pageSrc.includes('Neighbouring stations'), 'station page shows neighbours');
ok(pageSrc.includes('SeoStationMap'), 'station page embeds Leaflet GPS map');
ok(pageSrc.includes('About this station'), 'station page has About this station');
ok(pageSrc.includes('Quick facts'), 'station page has Quick facts');
ok(pageSrc.includes('<details'), 'neighbouring stations use an accordion');
ok(!pageSrc.includes('Open live board'), 'station page no longer shows Open live board');

const ptaHeadline = buildStationNeighbourHeadline(pretoria, ptaCards);
ok(ptaHeadline.startsWith('Pretoria - '), 'Pretoria neighbour headline starts with Pretoria -');
ok(/Irene\s*\/\s*Kempton Park|Kempton Park\s*\/\s*Irene/.test(ptaHeadline), 'Irene / Kempton Park share Sportpark so they slash-join');
ok(ptaHeadline.includes(' · '), 'different next-station groups stay separated with a middle dot');
ok(!/^Pretoria - [^·]+$/.test(ptaHeadline) || ptaHeadline.includes('Irene'), 'Pretoria hub is not one flat slash list of every end');
{
  const walker = getSeoStationBySlug('walker-street');
  const walkerCards = buildStationCorridorTimetables(walker);
  const walkerHeadline = buildStationNeighbourHeadline(walker, walkerCards);
  ok(walkerHeadline.includes('Pretoria') && walkerHeadline.includes('Pienaarspoort'), 'Walker Street headline names both corridor ends');
  ok(!/Pretoria\s*\/\s*Pienaarspoort|Pienaarspoort\s*\/\s*Pretoria/.test(walkerHeadline), 'Walker Street does not slash-join ends with different next stations');
}
ok(buildStationAbout(pretoria, ptaCards).includes('active Metrorail station'), 'about is descriptive prose');
ok(buildStationAbout(pretoria, ptaCards).includes('Pretoria'), 'about mentions Pretoria');
ok(buildStationAbout(pretoria, ptaCards).includes('station timetable'), 'about mentions the station timetable');
ok(!buildStationAbout(pretoria, ptaCards).includes('span about'), 'about does not use awkward span about phrasing');
{
  const mamelodi = getSeoStationBySlug('mamelodi-gardens');
  const mamCards = buildStationCorridorTimetables(mamelodi);
  const meta = stationMetaDescription(mamelodi, mamCards);
  ok(meta.includes('Get the full station timetable'), 'station meta invites the station timetable');
  ok(meta.includes('active Metrorail station'), 'station meta names an active station');
  ok(meta.includes('Gauteng'), 'Mamelodi Gardens meta keeps the province');
  ok(meta.includes('Pienaarspoort') || meta.includes('Pretoria'), 'Mamelodi Gardens meta names the corridor');
  ok(meta.length <= 160, `station meta stays within 160 chars (${meta.length})`);
  ok(meta.length >= 100, `station meta is not a thin SERP line (${meta.length})`);
  ok(!meta.includes('span about'), 'station meta does not use awkward span about phrasing');
  ok(!/ weekdays and$/i.test(meta), 'station meta is not clipped mid-phrase');
  const ld = buildStationJsonLd({
    station: mamelodi,
    corridors: mamCards,
    pageUrl: 'https://nexttrain.co.za/stations/mamelodi-gardens.html',
    description: meta,
  });
  const crumbs = ld['@graph']?.find((node) => node['@type'] === 'BreadcrumbList');
  ok(!!crumbs, 'station JSON-LD includes BreadcrumbList');
  const last = crumbs?.itemListElement?.[crumbs.itemListElement.length - 1];
  ok(last?.name === 'Mamelodi Gardens station', 'breadcrumb ListItem.name is the station');
  ok(last?.item?.name === 'Mamelodi Gardens station', 'breadcrumb item.name fixes Search Console Item name N/A');
  ok(typeof last?.item === 'object' && last?.item?.['@id'], 'breadcrumb item is a nested WebPage with @id');
}
ok(buildStationQuickFacts(pretoria, ptaCards).length >= 4, 'Pretoria has several quick facts');
ok(buildStationMapPath(pretoria).includes('station=Pretoria'), 'map path focuses station');
ok(buildStationMapPath(pretoria).includes('legend=open'), 'full station map opens the lines list');
ok(buildStationMapPath(pretoria, { embed: true }).includes('embed=1'), 'preview map uses embed');
ok(buildStationMapPath(pretoria, { embed: true }).includes('ga=0'), 'preview station map does not send a page view');
ok(!buildStationMapPath(pretoria).includes('ga=0'), 'full station map still sends a page view');
ok(!buildStationMapPath(pretoria, { embed: true }).includes('legend=open'), 'preview station map leaves the lines list closed');

const mapApp = readFileSync(new URL('../public/js/map-app.js', import.meta.url), 'utf8');
ok(mapApp.includes('focusStationFromQuery'), 'map-app focuses ?station= from the URL');
ok(mapApp.includes('placeFocusedInactiveStop'), 'a stop with coordinates but no times still gets a map pin');
ok(mapApp.includes("fillColor: '#9ca3af'"), 'that pin is grey, so it does not look like an active stop');
ok(mapApp.includes('nt-map-station-focus'), 'map-app marks station-focus mode');
ok(mapApp.includes('!stationFocusQuery.station'), 'station focus skips embed corridor fitBounds');
ok(mapApp.includes('stationFocusZoom'), 'station focus uses a street-level zoom');
ok(!mapApp.includes("Number(q.get('lat'))"), 'missing lat query is not coerced to 0');
ok(mapApp.includes('Gulf of Guinea'), 'map-app records why absent lat/lon must stay null');
ok(mapApp.includes('Station pins stay on the config dictionary'), 'map markers use the station config pin ahead of a moved sheet coordinate');
{
  const block = mapApp.match(/const STATION_COORDINATES = \{([\s\S]*?)\n\s*\};/);
  const fromMap = {};
  for (const m of block[1].matchAll(/"([^"]+)":\s*\[([-\d.]+),\s*([-\d.]+)\]/g)) {
    fromMap[m[1]] = [Number(m[2]), Number(m[3])];
  }
  ok(Object.keys(fromMap).length === Object.keys(STATION_PINS).length, 'station-pins.js has every map config pin');
  ok(Object.entries(fromMap).every(([name, pair]) => {
    const pin = STATION_PINS[name];
    return pin && pin[0] === pair[0] && pin[1] === pair[1];
  }), 'station-pins.js matches STATION_COORDINATES');
  for (const [slug, label] of [['montclair', 'Montclair'], ['bellville', 'Bellville'], ['athlone', 'Athlone'], ['amanzimtoti', 'Amanzimtoti']]) {
    const station = getSeoStationBySlug(slug);
    const pin = canonicalStationPin(label);
    ok(station?.coords && pin
      && Math.abs(station.coords.lat - pin.lat) < 1e-6
      && Math.abs(station.coords.lon - pin.lon) < 1e-6,
    `${label} SEO coordinate is the station config pin`);
  }
}

const mapPage = readFileSync(new URL('../src/pages/map.astro', import.meta.url), 'utf8');
ok(mapPage.includes("Loading map"), 'station-focus loader says Loading map');
ok(mapPage.includes('data-map-loading-extra'), 'station-focus loader can hide extra network copy');

const mapComp = readFileSync(new URL('../src/components/SeoStationMap.astro', import.meta.url), 'utf8');
ok(mapComp.includes('seo-station-map-lightbox'), 'station map opens a full-view overlay');
ok(!mapComp.includes('Expand map'), 'station map drops the redundant Expand map control');
ok(mapComp.includes('data-seo-station-map-open'), 'station map still opens from the preview tap');
ok(!mapComp.includes('requestFullscreen'), 'station map must not use browser fullscreen');
ok(!mapComp.includes('seo-station-map-lightbox-title'), 'station map lightbox drops the title header for immersion');
ok(mapComp.includes('data-seo-station-map-close'), 'station map lightbox still has a close control');

const stationPage = readFileSync(new URL('../src/pages/stations/[slug].astro', import.meta.url), 'utf8');
ok(stationPage.includes('does not show departure times'), 'station page can say a stop has no departure times yet');
ok(stationPage.includes('No times yet'), 'a stop without times is labelled for commuters');
ok(!stationPage.includes('On the sheet'), 'station page does not use the admin sheet label');
ok(stationPage.includes('bg-slate-200 text-slate-700'), 'a stop without times is not painted active green');
ok(stationPage.includes('seoIntroParagraphs'), 'station SEO intro is split into paragraphs');
ok(stationPage.includes('next live departure & more'), 'station SEO intro mentions departure and more');
ok(stationPage.includes('SeoStationReviews'), 'station page mounts reviews at the bottom');
const reviewsComp = readFileSync(new URL('../src/components/SeoStationReviews.astro', import.meta.url), 'utf8');
ok(reviewsComp.includes('station_reviews_public/'), 'SEO reviews list the public approved mirror');
ok(reviewsComp.includes("status: 'pending'"), 'SEO form still submits pending reviews');
ok(reviewsComp.includes('station_reviews/'), 'SEO form still writes into station_reviews');
ok(reviewsComp.includes('Are there ticket sales at this station'), 'station reviews ask whether tickets are sold');
ok(reviewsComp.includes('Are there toilets'), 'station reviews ask about toilets');
ok(reviewsComp.includes('Is it safe'), 'station reviews ask whether it is safe');
ok(reviewsComp.includes('Are there lights'), 'station reviews ask about lights');
ok(reviewsComp.includes("awardMark('seo_review'"), 'a signed-in station review can earn points');
const rules = readFileSync(new URL('../firebase-database.rules.json', import.meta.url), 'utf8');
ok(rules.includes('"station_reviews_public"'), 'RTDB rules expose station_reviews_public');
ok(rules.includes("!data.exists() && newData.child('status').val() === 'pending'"), 'anonymous creates stay pending');

const gridHandoff = readFileSync(new URL('../src/lib/timetable-grid.js', import.meta.url), 'utf8');
ok(gridHandoff.includes('A saved region and route stay in storage'), 'a timetable link does not overwrite a saved route');
ok(gridHandoff.includes('persistRegion: false'), 'a timetable link does not write userRegion');

const routePage = readFileSync(new URL('../src/pages/routes/[slug].astro', import.meta.url), 'utf8');
ok(routePage.includes('stationHasPublicPage'), 'route SEO pages link to station landings');

const astro = readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8');
ok(astro.includes("'stations/**'"), 'stations HTML is excluded from SW precache');
ok(/\/stations\(\\\.html\|\/\)/.test(astro) || astro.includes('/stations'), 'stations path is on navigateFallbackDenylist');

const sitemapGen = readFileSync(new URL('../scripts/generate-sitemap.mjs', import.meta.url), 'utf8');
ok(sitemapGen.includes('stationUrls'), 'sitemap generator emits station URLs');
ok(sitemapGen.includes('listIndexableSeoStations'), 'sitemap uses allowlist-gated station list');
ok(pageSrc.includes('listIndexableSeoStations'), 'station getStaticPaths uses allowlist-gated list');

const fetchLive = readFileSync(new URL('../scripts/fetch-live-schedules-for-seo.mjs', import.meta.url), 'utf8');
ok(fetchLive.includes('.seo-build-database.json'), 'live schedule fetch writes the SEO build dump');
ok(fetchLive.includes('schedules/gauteng.json'), 'live schedule fetch pulls Gauteng from RTDB/cache');
const seoTimetable = readFileSync(new URL('../src/lib/seo-timetable.js', import.meta.url), 'utf8');
ok(seoTimetable.includes('.seo-build-database.json'), 'loadScheduleDump prefers the live SEO build dump');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
ok(String(pkg.scripts?.prebuild || '').includes('fetch-live-schedules-for-seo'), 'prebuild fetches live schedules before SSG');

const sitemapPath = new URL('../public/sitemap.xml', import.meta.url);
if (existsSync(sitemapPath)) {
  const xml = readFileSync(sitemapPath, 'utf8');
  ok(xml.includes('/stations/walker-street.html'), 'checked-in sitemap lists Walker Street');
  ok(xml.includes('/stations/cape-town.html'), 'checked-in sitemap lists Cape Town');
  ok(xml.includes('/stations/durban.html'), 'checked-in sitemap lists Durban');
  ok(xml.includes('/stations/east-london.html'), 'checked-in sitemap lists East London');
  ok(xml.includes('/stations/athlone.html'), 'checked-in sitemap lists Athlone');
  ok(xml.includes('/stations/amanzimtoti.html'), 'checked-in sitemap lists Amanzimtoti');
  ok(xml.includes('/stations/birchleigh.html'), 'checked-in sitemap lists Birchleigh, a sheet stop without times');
  ok(!xml.includes('/stations/wolseley'), 'sitemap does not list Wolseley');
  ok(!xml.includes('=sort'), 'sitemap does not list a formula cell');
}

const allowlistSrc = readFileSync(new URL('../src/lib/seo-station-allowlist.js', import.meta.url), 'utf8');
ok(allowlistSrc.includes('Station SEO plan'), 'allowlist documents the station SEO plan');
ok(allowlistSrc.includes('Phases 1–4 are released') || allowlistSrc.includes('Phases 1-4 are released'), 'allowlist records full catalog release');
ok(allowlistSrc.includes('Phase 2'), 'allowlist still names historical phase 2');

{
  const depSrc = readFileSync(new URL('../src/components/SeoStationDepartures.astro', import.meta.url), 'utf8');
  ok(depSrc.includes('t.badgeLabel'), 'station departures render badgeLabel');
  ok(depSrc.includes('nt-row-stripe') && depSrc.includes('mixesRoutes'), 'station departures stripe a list that mixes routes');
  ok(depSrc.indexOf('trainEndLabelHtml') < depSrc.indexOf('Train {t.trainId}'), 'station departures put the end before the train number');
  ok(!depSrc.includes('>\n              Direct\n            <'), 'station departures no longer hardcode Direct');
  const seoStationsSrc = readFileSync(new URL('../src/lib/seo-stations.js', import.meta.url), 'utf8');
  ok(seoStationsSrc.includes('badgeLabel: `To ${dep.actualDestination}`'), 'direct trains use To {terminus} badgeLabel');
  const liveUi = readFileSync(new URL('../src/lib/live-board-ui.js', import.meta.url), 'utf8');
  ok(liveUi.includes('spoken: `To ${terminusLabel}`'), 'upcoming modal labels the terminus');
  ok(liveUi.includes('trainEndLabelHtml'), 'upcoming modal uses the unshaded end label');
  ok(!liveUi.includes('nt-row-stripe'), 'upcoming modal does not stripe a row');
  ok(liveUi.indexOf('${rightPillHTML}') < liveUi.indexOf('Train ${escapeHTML(String(trainName'), 'upcoming modal puts the end before the train number');
  const utilsSrc = readFileSync(new URL('../src/lib/utils.js', import.meta.url), 'utf8');
  ok(utilsSrc.includes('nt-end-from') && utilsSrc.includes('nt-end-caution'), 'end label has an outline From chip and a red caution');
  ok(!/nt-end-from[^`]*bg-/.test(utilsSrc), 'From chip has no fill');
  ok(!liveUi.includes('>Direct</span>'), 'upcoming modal no longer paints a Direct pill');
}

if (failures.length) {
  console.error('verify-station-seo FAILED:');
  for (const f of failures) console.error(' -', f);
  process.exit(1);
}
console.log(
  `verify-station-seo: ok (${gpStations.length} GP, ${PHASE1_REGIONAL_HUBS.length} regional hubs, ${STATION_INDEX_ALLOWLIST.size} allowlisted)`,
);
