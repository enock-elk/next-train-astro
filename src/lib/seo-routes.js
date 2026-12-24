/**
 * Crawlable SSG landings — route / region / parent-corridor pages.
 * getStaticPaths() in routes|regions|corridors/[slug].astro consume these lists.
 *
 * Stable slugs: hand-authored overrides keep URLs already in the wild.
 * Everything else is generated from ROUTES destA/destB.
 */
import { ROUTES, REGIONS, CORRIDOR_META, REGION_SEO, HOLIDAY_NAMES, SPECIAL_DATES, getCorridorLabel } from './config.js';
import { commuterStationName } from './utils.js';

/** @typedef {{ slug: string, routeId: string, blurb: string, operatingNote: string, serves?: string, nearby?: string, insight?: string }} SeoRouteSeed */

/** Split SEO lead copy into short paragraphs for scanning (sentence boundaries). */
export function seoIntroParagraphs(text) {
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return [];
    const parts = raw.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [raw];
    return parts.map((part) => part.trim()).filter(Boolean);
}

/** Web pages stay sentence case. The in-app list uses board capitals. */
const STATION_DISPLAY_ALIASES = {
    JOHANNESBURG: 'Johannesburg',
    'JOHANNESBURG PARK': 'Johannesburg',
    'PRETORIA-N': 'Pretoria North',
    'PRETORIA N': 'Pretoria North',
    'PRETORIA NORTH': 'Pretoria North',
    'PRETORIA WES': 'Pretoria West',
    'PRETORIA WEST': 'Pretoria West',
    WALTOO: 'Waltloo',
    WALTLOO: 'Waltloo',
};

/**
 * @param {string} raw
 * @param {{ keepYard?: boolean }} [options]
 * Terminus titles strip trailing YARD so Durban Yard stays "Durban" in H1/slug.
 * Grid rows pass keepYard so Durban Yard and Durban stay distinct.
 */
export function stationLabel(raw, options = {}) {
    let cleaned = String(raw || '')
        .replace(/\s+STATION$/i, '');
    if (!options.keepYard) {
        cleaned = cleaned.replace(/\s+YARD$/i, '');
    }
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    const key = cleaned.toUpperCase();
    if (STATION_DISPLAY_ALIASES[key]) return STATION_DISPLAY_ALIASES[key];
    const pretty = commuterStationName(cleaned);
    if (pretty !== cleaned) return pretty;
    if (cleaned && cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned)) {
        return cleaned
            .toLowerCase()
            .replace(/\b([a-z])/g, (m) => m.toUpperCase());
    }
    return cleaned;
}

/** Grid / calling-point labels. Keeps Yard so two Durban stops do not collapse. */
export function gridStationLabel(raw) {
    return stationLabel(raw, { keepYard: true });
}

export function displayRouteName(route) {
    if (!route) return 'Metrorail route';
    const a = stationLabel(route.destA);
    const b = stationLabel(route.destB);
    return `${a} to ${b}`;
}

export function regionName(regionCode) {
    return REGIONS[regionCode]?.name || regionCode || 'South Africa';
}

/** URL slug fragment from a station name. */
export function slugifyStation(raw) {
    const display = stationLabel(raw);
    const slugSource = (display === 'Johannesburg Park Station' || display === 'Johannesburg') ? 'Johannesburg' : display;
    return slugSource
        .toLowerCase()
        .replace(/['']/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function slugForRoute(route) {
    if (!route) return '';
    return `${slugifyStation(route.destA)}-to-${slugifyStation(route.destB)}`;
}

const DEFAULT_OPERATING_NOTE =
    'Metrorail generally does not run on Sundays. Public holidays vary: some follow a Saturday/holiday timetable; others have no service. Confirm the day type in Next Train before you travel.';

/**
 * Hand-authored SEO copy + slug locks for corridors already indexed / linked.
 * Keys are routeId.
 */
const SEO_OVERRIDES = {
    'pta-pien': {
        slug: 'pretoria-to-pienaarspoort',
        blurb: 'Pretoria to Pienaarspoort Metrorail schedule for weekday and Saturday services.',
        operatingNote:
            'Metrorail generally does not run on Sundays. Public holidays vary: some follow a Saturday/holiday timetable; others have no service.',
    },
    'pta-kempton': {
        slug: 'pretoria-to-kempton-park',
        blurb: 'Pretoria to Kempton Park Metrorail timetable helper. Check the next train and full schedule in the app.',
        operatingNote:
            'Some trains on this corridor run on limited weekdays only. Always confirm the day type in Next Train before you travel.',
    },
    'pta-mabopane': {
        slug: 'pretoria-to-mabopane',
        blurb: 'Pretoria to Mabopane Metrorail schedule, with a one-tap jump into the live Next Train board.',
        operatingNote:
            'Weekday and Saturday sheets are available in the app. Sundays are typically no service across the network.',
    },
    'ct-bellv': {
        slug: 'cape-town-to-bellville',
        blurb: 'Cape Town to Bellville Metrorail times for the Northern Line corridor (Western Cape).',
        operatingNote: 'Western Cape public holidays may use a Public Holiday sheet or the Saturday timetable. Check Next Train when PRASA announces the day. Sundays and a few holidays such as Christmas Day have no service.',
    },
    'kzn-umlazi': {
        slug: 'durban-to-umlazi',
        blurb: 'Durban to Umlazi Metrorail schedule landing for KwaZulu-Natal south corridor trips.',
        operatingNote: 'Open the interactive board for upcoming trains, fares, and the full timetable grid.',
    },
    'kzn-crossmoor': {
        slug: 'durban-to-crossmoor',
        blurb: 'Durban to Crossmoor Metrorail timetable for the yellow inland line via Rossburgh, Havenside, Bayview, Westcliff and Chatsglen.',
        operatingNote: 'Open the interactive board for upcoming trains, fares, and the full timetable grid. Saturday sheets currently carry the published Crossmoor times.',
    },
    'ec-berlin': {
        slug: 'east-london-to-berlin',
        blurb: 'East London to Berlin Metrorail weekday schedule on the older yellow trains. No Saturday or Sunday service.',
        operatingNote: 'Weekday trains only. There is no Saturday or Sunday service on East London to Berlin. Eastern Cape still uses older yellow and grey sets; other regions already run many blue People\'s Train EMUs. For operational issues contact PRASA EC on 043 700 2030 or Facebook PRASA EC.',
    },
};

/**
 * Nearby / keyword commentary for route landings.
 * Only dump-clocked calling points, plus map POIs we would defend.
 * Ghosts (no clocks) are not listed as stops. They may be named as an area passed.
 */
const SEO_SERVES = {
    'pta-pien': {
        body: 'This line leaves Pretoria through Mears Street, Devenish Street and Walker Street, then Loftus Versfeld Park, which is close to the University of Pretoria and Loftus Versfeld stadium. After Rissik, Hartbeesspruit and Koedoespoort it calls at Silverton and Waltloo. Mamelodi is covered by Denneboom, Eerste Fabrieke, Mamelodi Gardens and Pienaarspoort. Trains pass the Eersterust area, but Eersterust station is not in service yet.',
        meta: 'Stops include Loftus Versfeld Park near the University of Pretoria, Silverton, Waltloo, and Mamelodi via Denneboom, Eerste Fabrieke, Mamelodi Gardens and Pienaarspoort.',
    },
    'pta-mabopane': {
        body: 'Pretoria to Mabopane calls at Pretoria West, Hercules, Mountain View and Pretoria North, then Wolmerton, Wintersnest, Akasiaboom and Kopanong into Mabopane.',
        meta: 'Stops include Pretoria West, Pretoria North, Wolmerton, Wintersnest and Mabopane.',
    },
    'mab-belle': {
        body: 'Mabopane to Belle Ombre calls at Kopanong, Akasiaboom, Wintersnest, Wolmerton, Pretoria North, Mountain View and Hercules.',
        meta: 'Stops include Kopanong, Pretoria North, Hercules and Belle Ombre.',
    },
    'pta-dewildt': {
        body: 'From Pretoria the published stops include Pretoria West, Hercules, Mountain View, Pretoria North, Wolmerton and Wintersnest, then Rosslyn, Ga-Rankuwa, Taillardshoop and De Wildt.',
        meta: 'Stops include Pretoria North, Rosslyn, Ga-Rankuwa and De Wildt.',
    },
    'herc-koed': {
        body: 'Hercules to Koedoespoort calls at Gezina and Villieria on the published weekday sheet.',
        meta: 'Stops include Hercules, Gezina, Villieria and Koedoespoort.',
    },
    'pta-saul': {
        body: 'Pretoria to Saulsville calls at Pretoria West, Rebecca, Electro, Cor Delfos, Kalafong and Atteridgeville.',
        meta: 'Stops include Pretoria West, Kalafong, Atteridgeville and Saulsville.',
    },
    'germ-leralla': {
        body: 'Germiston toward Leralla calls at Ravensklip, Rhodesfield (near OR Tambo International Airport), Kempton Park, Tembisa and Limindlela.',
        meta: 'Stops include Germiston, Rhodesfield near OR Tambo, Kempton Park, Tembisa and Leralla.',
    },
    'germ-kwesine': {
        body: 'Germiston to Kwesine calls at Elsburg, Katlehong, Lindela and Pilot.',
        meta: 'Stops include Germiston, Elsburg, Katlehong and Kwesine.',
    },
    'pta-irene': {
        body: 'Pretoria to Irene calls at Sportpark and Centurion on the published weekday sheet.',
        meta: 'Stops include Pretoria, Centurion and Irene.',
    },
    'jhb-germiston': {
        body: 'Johannesburg to Germiston calls at Jeppe and Driehoek on the published weekday sheet.',
        meta: 'Stops include Johannesburg, Jeppe and Germiston.',
    },
    'pta-kempton': {
        body: 'Pretoria to Kempton Park calls at Sportpark, Centurion, Irene, Olifantsfontein and Oakmoor.',
        meta: 'Stops include Pretoria, Centurion, Irene, Olifantsfontein and Kempton Park.',
    },
    'jhb-rand': {
        body: 'Johannesburg to Randfontein calls at Braamfontein, Mayfair, Grosvenor, Langlaagte, Bosmont, Unified, Florida, Hamberg, Roodepoort, Princess, Luipaardsvlei and Krugersdorp.',
        meta: 'Stops include Johannesburg, Roodepoort, Krugersdorp and Randfontein.',
    },
    'jhb-soweto': {
        body: 'From Johannesburg the Soweto line calls at Braamfontein, Mayfair, Grosvenor, Langlaagte, Croesus, Longdale and New Canada, then Mzimhlophe, Phomolong, Phefeni, Dube, Ikwezi, Inhlazane, Merafe and Naledi.',
        meta: 'Stops include Johannesburg, New Canada, Dube and Naledi in Soweto.',
    },
    'jhb-midway': {
        body: 'Johannesburg to Lenz calls at Braamfontein, Mayfair, Grosvenor, Langlaagte, Croesus, Longdale, New Canada, Mlamlankunzi, Orlando, Nancefield, Kliptown, Tshiawelo and Midway.',
        meta: 'Stops include Johannesburg, Orlando, Kliptown, Midway and Lenz.',
    },
    'ct-chrishani': {
        body: 'Cape Town station is next to the Castle of Good Hope. This Khayelitsha line calls at Esplanade, Ysterplaat, Mutual, Langa, Bonteheuwel, Netreg, Heideveld, Nyanga, Philippi, Stock Road, Mandalay, Nolungile, Nonkqubela, Khayelitsha and Kuyasa, ending at Chris Hani.',
        meta: 'Cape Town to Chris Hani via Langa, Bonteheuwel, Nyanga, Philippi, Nolungile and Khayelitsha.',
    },
    'ct-kapteinsklip': {
        body: 'Cape Town to Kapteinsklip via Woodstock, Salt River, Koeberg Rd, Maitland, Ndabeni, Pinelands, Langa, Bonteheuwel, Netreg, Heideveld, Nyanga, Philippi, Lentegeur and Mitchell\'s Plain.',
        meta: 'Cape Town to Kapteinsklip via Langa, Nyanga, Lentegeur and Mitchell\'s Plain.',
    },
    'ct-nolu': {
        body: 'Cape Town to Nolungile via Esplanade, Ysterplaat, Mutual, Langa, Bonteheuwel, Netreg, Heideveld, Nyanga, Philippi, Stock Road and Mandalay.',
        meta: 'Cape Town to Nolungile via Langa, Bonteheuwel, Nyanga and Philippi.',
    },
    'bellville-mutual': {
        body: 'Bellville to Mutual calls at Sarepta, Pentech, Unibell, Belhar, Lavistown, Bonteheuwel and Langa.',
        meta: 'Stops include Bellville, Pentech, Unibell, Belhar, Langa and Mutual.',
    },
    'ct-simon': {
        body: 'Cape Town to Simon\'s Town follows the Southern Suburbs Line through Woodstock, Salt River, Observatory (near the Heart of Cape Town Museum), Mowbray, Rosebank, Rondebosch, Newlands (near Newlands Stadium), Claremont, Harfield Road, Kenilworth, Wynberg, Wittebome, Plumstead, Steurhof, Dieprivier, Heathfield, Retreat, Steenberg, Lakeside, False Bay, Muizenberg (Surfer\'s Corner), St James, Kalk Bay, Fish Hoek, Sunny Cove and Glencairn.',
        meta: 'Cape Town to Simon\'s Town via Observatory, Newlands, Wynberg, Muizenberg, Fish Hoek and Simon\'s Town.',
    },
    'ct-flats': {
        body: 'The Cape Flats line from Cape Town calls at Woodstock, Salt River, Koeberg Rd, Maitland, Ndabeni, Pinelands, Hazendal, Athlone, Crawford, Lansdowne, Wetton, Ottery, Southfield, Heathfield and Retreat.',
        meta: 'Cape Town to Retreat via Pinelands, Athlone, Lansdowne, Ottery and Southfield.',
    },
    'ct-bellv': {
        body: 'Cape Town to Bellville on the Northern Line via Esplanade, Ysterplaat, Kentemade, Century City, Akasia Park, Monte Vista, De Grendel, Avondale and Oosterzee.',
        meta: 'Cape Town to Bellville via Century City, Monte Vista and Oosterzee.',
    },
    'ct-kraai': {
        body: 'Cape Town to Kraaifontein via Woodstock, Salt River, Koeberg Rd, Maitland, Woltemade, Mutual, Thornton, Goodwood, Vasco, Elsies River, Parow, Tygerberg, Bellville, Stikland, Brackenfell and Eikenfontein.',
        meta: 'Cape Town to Kraaifontein via Goodwood, Parow, Bellville and Brackenfell.',
    },
    'ct-eerst': {
        body: 'Cape Town to Eerste River via Bellville, Kuils River, Blackheath and Meltonrose.',
        meta: 'Cape Town to Eerste River via Bellville, Kuils River and Blackheath.',
    },
    'ct-strnd': {
        body: 'Cape Town to Strand via Mutual, Goodwood, Vasco, Elsies River, Parow, Tygerberg, Bellville, Kuils River, Blackheath, Meltonrose, Eerste River, Faure, Firgrove, Somerset West and Van Der Stel.',
        meta: 'Cape Town to Strand via Bellville, Eerste River, Somerset West and Strand.',
    },
    'eerst-dtoit': {
        body: 'This Stellenbosch branch calls at Eerste River, Lynedoch, Vlottenburg, Stellenbosch and Du Toit. The published weekday sheet also lists the Cape Town to Eerste River mainline stops including Bellville, Kuils River and Blackheath.',
        meta: 'Eerste River to Du Toit via Lynedoch, Stellenbosch and Du Toit.',
    },
    'ct-well': {
        body: 'Cape Town to Wellington via Mutual, Goodwood, Bellville, Stikland, Brackenfell, Eikenfontein, Kraaifontein, Muldersvlei, Klapmuts, Paarl, Huguenot, Dal Josafat and Mbekweni.',
        meta: 'Cape Town to Wellington via Bellville, Kraaifontein, Paarl and Huguenot.',
    },
    'ct-malm': {
        body: 'Cape Town to Malmesbury via Century City, Monte Vista, Bellville, Stikland, Brackenfell, Eikenfontein, Kraaifontein, Fisantkraal, Mellish, Mikpunt, Klipheuwel, Wintervogel, Kalbaskraal and Abbotsdale.',
        meta: 'Cape Town to Malmesbury via Century City, Bellville, Kraaifontein and Klipheuwel.',
    },
    'kzn-umlazi': {
        body: 'Trains start at Durban Yard, then the passenger stop at Durban, before Berea Road, Dalbridge, Congella, Umbilo, Rossburgh, Clairwood, Montclair, Merebank, Reunion, Zwelethu, kwaMnyandu, Lindokuhle and Umlazi.',
        meta: 'Durban Yard and Durban to Umlazi via Berea Road, Rossburgh, Merebank, Reunion and kwaMnyandu.',
    },
    'kzn-bridgecity': {
        body: 'From Berea Road and Durban this north corridor calls at Moses Mabhida (near Moses Mabhida Stadium), Umgeni, Briardene, Greenwood Park, Red Hill, Avoca, Duff\'s Road, Tembalihle, kwaMashu and Bridge City.',
        meta: 'Durban to Bridge City via Moses Mabhida, Greenwood Park, kwaMashu and Bridge City.',
    },
    'kzn-winklespruit': {
        body: 'Durban to Winklespruit on the South Coast via Berea Road, Rossburgh, Clairwood, Montclair, Merebank, Reunion, Pelgrim, Isipingo, Umbogintwini, Pahla, Amanzimtoti, Doonside and Warner Beach.',
        meta: 'Durban to Winklespruit via Isipingo, Amanzimtoti, Doonside and Warner Beach.',
    },
    'kzn-catoridge': {
        body: 'Durban to Cato Ridge via Durban Yard, Berea Road, Rossburgh, Mount Vernon, Cavendish, Burlington, Shallcross, Klaarwater, Mariannhill, Thornwood, Situndu Hills, Dassenhoek, kwaNdengezi, Delville Wood, Nshongweni, Cliffdale, Hammarsdale, kwaTandaza and Georgedale.',
        meta: 'Durban to Cato Ridge via Mariannhill, Hammarsdale and Cato Ridge.',
    },
    'kzn-pinetown': {
        body: 'Durban to Pinetown via Berea Road, Rossburgh, Sea View, Bellair, Hillary, Malvern, Escombe, Northdene, Moseley and Glen Park.',
        meta: 'Durban to Pinetown via Sea View, Bellair, Hillary, Malvern and Pinetown.',
    },
    'kzn-crossmoor': {
        body: 'Durban to Crossmoor via Berea Road, Rossburgh, Clairwood, Montclair, Merebank, Havenside, Bayview, Westcliff and Chatsglen.',
        meta: 'Durban to Crossmoor via Havenside, Bayview, Westcliff and Chatsglen.',
    },
    'ec-berlin': {
        body: 'East London to Berlin calls at Southernwood, Panmure, Chiselhurst, Vincent, Cambridge, Highgate, Horseshoe, Dawn, Wilsonia, Arnoldton, Mtsotso, Mdantsane, Mount Ruth, Egerton, Fort Jackson and Lonetree.',
        meta: 'East London to Berlin via Cambridge, Mdantsane, Mount Ruth and Fort Jackson.',
    },
};

/**
 * Human corridor notes for SEO route landings. Station lists stay in SEO_SERVES.
 * No em dashes or en dashes.
 */
export const SEO_INSIGHTS = {
    'kzn-bridgecity':
        "Most trips on this north corridor run from Berea Road through to kwaMashu, and there is also a train that takes you from Duff's Road straight into Bridge City, so you do not have to stay on the kwaMashu working if Bridge City is your stop. On selected Wednesdays some off-peak trains are held for planned maintenance, so check that day's sheet in Next Train before you travel.",
    'kzn-catoridge':
        'Transnet Freight Rail (TFR) takes the line for essential maintenance on the first Monday of each month. Unless PRASA announces otherwise, no Metrorail services are booked that day.',
    'kzn-umlazi':
        'Certain off-peak trains do not run on selected days because of planned maintenance. For safety, all trains also run at a reduced 15 km/h between Umlazi and Reunion until the track can be improved.',
    'kzn-crossmoor':
        'For safety, all trains run at a reduced 30 km/h between Crossmoor and Merebank until repairs to the signalling systems are finished.',
    'kzn-pinetown':
        'For safety, all trains run at a reduced 30 km/h between Pinetown and Rossburgh until repairs to the signalling systems are finished.',
    'kzn-winklespruit':
        'Certain off-peak trains do not run on selected days because of planned maintenance. Check the published sheet in Next Train for that date.',
    'jhb-rand':
        'This corridor currently runs as a shuttle, not a single Johannesburg to Randfontein through train. You change at Roodepoort: Johannesburg to Roodepoort, then Roodepoort on to Randfontein. After the 2020 lockdown, overhead wires came back in 2022 but many points and signals did not, so Langlaagte still runs on manual authorisation. Two of the four lines are locked for Naledi through trains, one for Midway / Lenz, and one for Roodepoort. Until those points can switch on their own, Randfontein cannot send every train through to Johannesburg.',
    'pta-pien':
        'In the morning and afternoon peaks this line is a mix of shuttle workings that turn at Koedoespoort and through trains that still run terminus to terminus. Off-peak is mostly Pretoria to Pienaarspoort the whole way. Some Mamelodi trains stop short at Mamelodi Gardens and never reach Pienaarspoort. Use the trip planner, which is built to follow those shorts and shuttles.',
    'pta-saul':
        'Saulsville is one of the few Pretoria corridors with a frequent service. You typically wait about 15 minutes for the next train.',
    'jhb-soweto':
        'Naledi is the Soweto working that still runs through to Johannesburg. From Langlaagte, two of the four lines are locked for Naledi and are not flipped for Randfontein or Lenz unless a pointsman is on the ground, the way Kwesine can be turned. That is why a Naledi trip does not change at Roodepoort or Croesus the way the other west-side corridors do.',
    'jhb-midway':
        'Johannesburg to Midway / Lenz is still in rehabilitation after the destruction and decay of recent years. There is movement: PRASA reopened Lenz station in early 2026, edging the service closer to Vereeniging. Many Lenasia-side trains still turn at Croesus rather than running into Johannesburg. After Croesus the Naledi working takes that lane so the Roodepoort train can pass. Langlaagte only has four lines, and two of them stay locked for Naledi, so this Croesus turnback is likely to stay until the points and signalling are restored.',
    'pta-dewildt':
        'If you are going to Marabastad or Gezina, get off at Hercules. For Atteridgeville, get off at Pretoria West. For Mamelodi, Tembisa, Kempton Park, Germiston or Johannesburg, change at Pretoria. Some off-peak trains on this line are taken out when PRASA is testing new sets, so the middle of the day can be thinner than the weekday grid. Check Next Train before you travel.',
    'pta-kempton':
        'Pretoria to Irene is the inner stretch of this Pretoria to Kempton Park line, not a separate railway. A sinkhole opened near Centurion in early 2026. It has been patched and normal service has resumed, but Centurion sits on dolomite, rock that dissolves when water reaches it, so the ground there stays sinkhole-prone. Trains 0618 and 0619 do not run on Mondays or Fridays. They run Tuesday to Thursday so the Blue Train and Rovos Rail can pass safely.',
    'pta-irene':
        'This Pretoria to Irene timetable is the inner stretch of the Pretoria to Kempton Park line, not a separate railway. Centurion on this stretch saw a sinkhole in early 2026. The patch is in and trains are running again, but the station sits on dolomite, so the area remains sinkhole-prone.',
    'ec-berlin':
        'Eastern Cape is still on the older yellow and grey Metrorail trains, often hauled by Class 35 diesel locomotives from the early 1980s, while Gauteng, Western Cape and KwaZulu-Natal already run many of the newer blue People\'s Train sets. PRASA EC has been restoring East London stations after theft and vandalism (about seven refurbished, including Wilsonia), with security on stations and on board. There is no Saturday service on East London to Berlin. For operational issues contact PRASA EC on 043 700 2030 or Facebook PRASA EC.',
};

/**
 * Search titles and a first paragraph for corridor landings.
 * Names the cities and termini people type, not only the internal line name.
 */
export const CORRIDOR_PAGE_COPY = {
    'gauteng-northern-corridor': {
        title: 'Pretoria to Mabopane Train Schedule | Next Train',
        h1: 'Pretoria to Mabopane train schedule',
        description: 'Pretoria to Mabopane, De Wildt, Saulsville and Pienaarspoort Metrorail train schedule. Weekdays and Saturdays. No Sunday service. Ticket prices on each route.',
        lead: 'This is the Pretoria timetable for Mabopane, De Wildt, Saulsville, Belle Ombre and Pienaarspoort. Weekday trains run. Saturday sheets are on the route pages. There is no Sunday service.',
    },
    'gauteng-pretoria-jhb-line': {
        title: 'Pretoria to Johannesburg Train Schedule | Next Train',
        h1: 'Pretoria to Johannesburg train schedule',
        description: 'Pretoria, Kempton Park, Germiston and Johannesburg Metrorail train schedule. Weekdays and Saturdays. No Sunday service. There is no single through train.',
        lead: 'Pretoria to Johannesburg is more than one train. The pages here cover Kempton Park, Irene, Germiston, Leralla and Kwesine. Weekdays and Saturdays. No Sunday service.',
    },
    'gauteng-jhb-west-line': {
        title: 'Johannesburg to Naledi Train Schedule | Next Train',
        h1: 'Johannesburg to Naledi train schedule',
        description: 'Johannesburg to Naledi, Randfontein and Midway Metrorail train schedule. Weekdays and Saturdays. No Sunday service. Open a route for the full sheet and ticket prices.',
        lead: 'Johannesburg west and south: Naledi, Randfontein and Midway / Lenz. Weekday trains run. Saturday sheets are on the route pages. There is no Sunday service.',
    },
    'western-cape-northern-line': {
        title: 'Cape Town to Strand, Bellville and Wellington | Next Train',
        h1: 'Cape Town to Strand, Bellville and Wellington',
        description: 'Cape Town train schedule for Bellville, Strand, Wellington and Kraaifontein. Weekdays, Saturday where listed, and public holidays when PRASA announces them. No regular Sunday service.',
        lead: 'Cape Town to Bellville, Kraaifontein, Strand and Wellington, plus Bellville to Mutual. Simon\'s Town is on the Southern Line. Weekday sheets are on each route. Saturday is listed where a sheet exists. Public holidays have their own page. There is no regular Sunday service.',
    },
    'western-cape-central-line': {
        title: 'Cape Town Central Line Train Schedule | Next Train',
        h1: 'Cape Town Central Line train schedule',
        description: 'Cape Town train schedule for Chris Hani, Kapteinsklip and Nolungile. Weekdays and Saturdays. Public holidays when PRASA announces them. No regular Sunday service.',
        lead: 'Cape Town Central Line times for Chris Hani, Kapteinsklip and Nolungile. Weekdays and Saturdays. Public holidays use the holiday page when PRASA announces the day. No regular Sunday service.',
    },
    'western-cape-southern-line': {
        title: 'Cape Town to Simon\'s Town Train Schedule | Next Train',
        h1: 'Cape Town to Simon\'s Town train schedule',
        description: 'Cape Town to Simon\'s Town Metrorail train schedule. Weekdays and Saturdays. Public holidays when PRASA announces them. No regular Sunday service.',
        lead: 'Cape Town Southern Line to Simon\'s Town. Weekday and Saturday times are on the route page. Public holidays have their own page. There is no regular Sunday service.',
    },
    'western-cape-cape-flats-line': {
        title: 'Cape Town to Retreat Train Schedule | Next Train',
        h1: 'Cape Town Cape Flats train schedule',
        description: 'Cape Town to Retreat Metrorail train schedule on the Cape Flats line. Weekdays and Saturdays. No regular Sunday service.',
        lead: 'Cape Town to Retreat on the Cape Flats line. Weekday and Saturday times are on the route page. There is no regular Sunday service.',
    },
    'western-cape-malmesbury-line': {
        title: 'Cape Town to Malmesbury Train Schedule | Next Train',
        h1: 'Cape Town to Malmesbury train schedule',
        description: 'Cape Town to Malmesbury Metrorail train schedule. Weekdays and Saturdays where listed. No regular Sunday service.',
        lead: 'Cape Town to Malmesbury. Weekday times are on the route page, with Saturday where a sheet exists. There is no regular Sunday service.',
    },
    'kwazulu-natal-north': {
        title: 'Durban North Train Schedule | Next Train',
        h1: 'Durban north train schedule',
        description: 'Durban north Metrorail train schedule, including Bridge City. Weekdays and Saturdays. No Sunday service.',
        lead: 'Durban north, including Bridge City. Weekday and Saturday sheets are on the route pages. There is no Sunday service.',
    },
    'kwazulu-natal-south': {
        title: 'Durban to Umlazi Train Schedule | Next Train',
        h1: 'Durban south train schedule',
        description: 'Durban to Umlazi and Winklespruit Metrorail train schedule. Weekdays and Saturdays. No Sunday service.',
        lead: 'Durban south: Umlazi, Winklespruit and the stations between. Weekdays and Saturdays. There is no Sunday service.',
    },
    'kwazulu-natal-inland': {
        title: 'Durban to Pinetown Train Schedule | Next Train',
        h1: 'Durban to Pinetown train schedule',
        description: 'Durban to Pinetown, Cato Ridge and Crossmoor Metrorail train schedule. Weekdays and Saturdays. No Sunday service.',
        lead: 'Durban inland: Pinetown, Cato Ridge and Crossmoor. Weekday and Saturday sheets are on the route pages. There is no Sunday service.',
    },
    'eastern-cape-central': {
        title: 'East London to Berlin Train Schedule | Next Train',
        h1: 'East London to Berlin train schedule',
        description: 'East London to Berlin Metrorail train schedule on the older yellow trains. Weekday times on the route page. No Saturday or Sunday service.',
        lead: 'East London to Berlin still runs on the older yellow and grey Metrorail sets. The weekday sheet is on the route page. There is no Saturday or Sunday service. PRASA EC has been restoring East London stations, including Wilsonia, after theft and vandalism.',
    },
};

/** Extra copy on parent corridor landings. Does not replace the generated blurb. */
export const CORRIDOR_INSIGHTS = {
    'gauteng-pretoria-jhb-line':
        "There is no single Pretoria to Johannesburg Metrorail train. You change twice: a Johannesburg-side train into Germiston, the Germiston to Kempton Park working on the Leralla line, then a Pretoria-line train from Kempton Park. Next Train's trip planner builds that three-train journey from the published sheets, so you do not have to stitch the boards by hand.",
    'eastern-cape-central':
        'Eastern Cape is the last Metrorail region still mainly on yellow trains while other provinces roll out the blue People\'s Train. Follow PRASA EC on Facebook for East London corridor updates, or call 043 700 2030.',
};

/**
 * @deprecated Prefer listSeoRoutes() — kept as the override catalogue for tooling.
 * @type {SeoRouteSeed[]}
 */
export const SEO_ROUTE_SEEDS = Object.entries(SEO_OVERRIDES).map(([routeId, o]) => ({
    routeId,
    slug: o.slug,
    blurb: o.blurb,
    operatingNote: o.operatingNote,
    serves: SEO_SERVES[routeId]?.body || '',
    nearby: SEO_SERVES[routeId]?.meta || '',
    insight: SEO_INSIGHTS[routeId] || '',
}));

function buildSeedForRoute(route) {
    const override = SEO_OVERRIDES[route.id];
    const serve = SEO_SERVES[route.id];
    const origin = stationLabel(route.destA);
    const dest = stationLabel(route.destB);
    const province = regionName(route.region);
    return {
        slug: override?.slug || slugForRoute(route),
        routeId: route.id,
        blurb:
            override?.blurb ||
            `Live Metrorail train times for ${origin} to ${dest} (${province}). Open Next Train for the next departure, fares, and full timetable.`,
        operatingNote:
            override?.operatingNote ||
            (route.region === 'WC' && route.sheetKeys?.pub_to_a
                ? 'Western Cape public holidays may use a Public Holiday sheet or the Saturday timetable. Check Next Train when PRASA announces the day. Sundays and a few holidays such as Christmas Day have no service.'
                : DEFAULT_OPERATING_NOTE),
        serves: serve?.body || '',
        nearby: serve?.meta || '',
        insight: SEO_INSIGHTS[route.id] || '',
    };
}

/** All active corridors → SSG landings (excludes special_event / inactive). */
export function listSeoRoutes() {
    const usedSlugs = new Set();
    const out = [];

    const routes = Object.values(ROUTES)
        .filter((r) => r && r.isActive && r.id !== 'special_event' && r.destA && r.destB)
        .sort((a, b) => {
            const ra = String(a.region || '');
            const rb = String(b.region || '');
            if (ra !== rb) return ra.localeCompare(rb);
            return displayRouteName(a).localeCompare(displayRouteName(b));
        });

    for (const route of routes) {
        const seed = buildSeedForRoute(route);
        let slug = seed.slug;
        if (usedSlugs.has(slug)) slug = `${slug}-${route.id}`;
        usedSlugs.add(slug);
        out.push({ seed: { ...seed, slug }, route });
    }
    return out;
}

export function getSeoRouteBySlug(slug) {
    return listSeoRoutes().find((entry) => entry.seed.slug === slug) || null;
}

/** Unique parent corridors that have at least one active route. */
export function listSeoCorridors() {
    const bySlug = new Map();
    for (const [corridorId, meta] of Object.entries(CORRIDOR_META)) {
        if (!bySlug.has(meta.slug)) {
            bySlug.set(meta.slug, {
                slug: meta.slug,
                label: meta.label,
                region: meta.region,
                corridorIds: [corridorId],
            });
        } else {
            bySlug.get(meta.slug).corridorIds.push(corridorId);
        }
    }

    return [...bySlug.values()]
        .map((c) => {
            const routes = listSeoRoutes().filter(
                ({ route }) => route.corridorId && c.corridorIds.includes(route.corridorId)
            );
            return {
                ...c,
                regionLabel: regionName(c.region),
                blurb: `${c.label} Metrorail routes in ${regionName(c.region)}. Open Next Train for live boards and full weekend/weekday grids.`,
                routes,
            };
        })
        .filter((c) => c.routes.length > 0)
        .sort((a, b) => {
            if (a.region !== b.region) return String(a.region).localeCompare(String(b.region));
            return a.label.localeCompare(b.label);
        });
}

export function getSeoCorridorBySlug(slug) {
    return listSeoCorridors().find((c) => c.slug === slug) || null;
}

/** Regional hub pages (Gauteng, Western Cape, …). */
export function listSeoRegions() {
    return Object.entries(REGION_SEO)
        .map(([region, meta]) => {
            const routes = listSeoRoutes().filter(({ route }) => route.region === region);
            const corridors = listSeoCorridors().filter((c) => c.region === region);
            return {
                region,
                slug: meta.slug,
                title: meta.title,
                blurb: meta.blurb,
                regionLabel: regionName(region),
                routes,
                corridors,
            };
        })
        .filter((r) => r.routes.length > 0);
}

export function getSeoRegionBySlug(slug) {
    return listSeoRegions().find((r) => r.slug === slug) || null;
}

/** Western Cape dedicated Public Holiday sheets. Other regions do not have this page. */
export const WC_PUBLIC_HOLIDAYS_SLUG = 'western-cape-public-holidays';
export const WC_PUBLIC_HOLIDAYS_PATH = `regions/${WC_PUBLIC_HOLIDAYS_SLUG}.html`;

/** National festive holding page. Times stay off it until PRASA publishes a scaled-down sheet. */
export const FESTIVE_SEASON_SLUG = 'festive-season';
export const FESTIVE_SEASON_PATH = `${FESTIVE_SEASON_SLUG}.html`;

/**
 * 2026 Western Cape public-holiday service. Only WC has *_pub sheets.
 * Sunday-mapped holidays have no trains. Do not list GP / KZN / EC holiday grids.
 */
const HOLIDAY_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];

/** `01-01` in 2026 → `01 January 2026`. Day stays zero-padded. */
export function formatHolidayDisplay(year, md) {
    const [monthPart, dayPart] = String(md || '').split('-');
    const month = HOLIDAY_MONTHS[Number(monthPart) - 1] || monthPart;
    return `${dayPart} ${month} ${year}`;
}

export function listWcPublicHolidayDays(year = 2026) {
    return Object.keys(HOLIDAY_NAMES)
        .sort()
        .map((md) => {
            const name = HOLIDAY_NAMES[md];
            const mapped = SPECIAL_DATES[md];
            const iso = `${year}-${md}`;
            const label = formatHolidayDisplay(year, md);
            const [yy, mm, dd] = iso.split('-').map(Number);
            const fallsOnSaturday = new Date(yy, mm - 1, dd).getDay() === 6;
            if (mapped === 'sunday' && !fallsOnSaturday) {
                return {
                    md,
                    iso,
                    label,
                    name,
                    dayType: 'sunday',
                    runs: false,
                    note: 'No Metrorail service',
                };
            }
            return {
                md,
                iso,
                label,
                name,
                dayType: 'public_holiday',
                runs: true,
                note: 'Public Holiday timetable',
            };
        });
}

export function wcRoutesWithHolidaySheets() {
    return listSeoRoutes().filter(
        ({ route }) => route.region === 'WC' && route.sheetKeys?.pub_to_a && route.sheetKeys?.pub_to_b
    );
}

/**
 * High-impression origin–destination landings (Search Console long-tail).
 * Used for crawlable internal links from home / guide.
 */
export const FEATURED_SEO_ROUTE_IDS = [
    'jhb-soweto',
    'pta-mabopane',
    'pta-pien',
    'pta-saul',
    'ct-strnd',
    'ct-bellv',
    'ct-simon',
    'kzn-umlazi',
];

export function listFeaturedSeoRoutes() {
    const byId = new Map(listSeoRoutes().map((entry) => [entry.route.id, entry]));
    return FEATURED_SEO_ROUTE_IDS.map((id) => byId.get(id)).filter(Boolean);
}

export { getCorridorLabel };
