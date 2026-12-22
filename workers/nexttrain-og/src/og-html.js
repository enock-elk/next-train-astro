import { dayLabel, stationLabel } from './parse.js';
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from './og-size.js';

/** Bump when OG art/meta changes so WhatsApp/Facebook re-fetch the image. */
const OG_IMAGE_CACHE_BUST = 'wa13';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dayCode(day) {
  if (day === 'saturday') return 'sa';
  if (day === 'sunday') return 'su';
  if (day === 'scaled') return 'sc';
  if (day === 'public_holiday') return 'ph';
  return 'wd';
}

/** App deep-link humans should land on after the OG stub. */
export function buildAppDeepLink(intent, site) {
  const app = new URL('/', site);
  if (intent.kind === 'planner') {
    app.searchParams.set('plan', `${intent.from}~${intent.to}`);
    if (intent.time) app.searchParams.set('t', intent.time);
    if (intent.day) app.searchParams.set('d', dayCode(intent.day));
    if (intent.region) app.searchParams.set('r', intent.region);
    return app.toString();
  }
  if (intent.kind === 'alert') {
    app.searchParams.set('alert', intent.id);
    if (intent.source) app.searchParams.set('src', intent.source);
    const photo = Number(intent.photo) || 0;
    if (photo >= 1 && photo <= 10) app.searchParams.set('photo', String(photo));
    return app.toString();
  }
  if (intent.kind === 'community') {
    app.searchParams.set('room', intent.routeId);
    app.searchParams.set('post', intent.postId);
    return app.toString();
  }
  if (intent.kind === 'live') {
    app.searchParams.set('live', intent.trainId);
    if (intent.routeId) app.searchParams.set('rt', intent.routeId);
    if (intent.dest) app.searchParams.set('to', intent.dest);
    return app.toString();
  }
  app.searchParams.set('rt', intent.routeId);
  app.searchParams.set('v', intent.view === 'fares' ? 'f' : 'g');
  if (intent.dir === 'B') app.searchParams.set('dir', 'B');
  app.searchParams.set('d', dayCode(intent.day));
  return app.toString();
}

/** Canonical share URL for crawlers (must stay on /og/* so SPA canonical cannot steal it). */
export function buildOgShareLink(intent, site) {
  const share = new URL('/og/share', site);
  if (intent.kind === 'planner') {
    share.searchParams.set('plan', `${intent.from}~${intent.to}`);
    if (intent.time) share.searchParams.set('t', intent.time);
    if (intent.day) share.searchParams.set('d', dayCode(intent.day));
    if (intent.region) share.searchParams.set('r', intent.region);
    return share.toString();
  }
  if (intent.kind === 'alert') {
    const source = encodeURIComponent(String(intent.source || 'all'));
    const id = encodeURIComponent(String(intent.id || ''));
    const photo = Number(intent.photo) || 0;
    const suffix = photo >= 1 && photo <= 10 ? `/${photo}` : '';
    return `${site.replace(/\/$/, '')}/og/a/${source}/${id}${suffix}`;
  }
  if (intent.kind === 'community') {
    const routeId = encodeURIComponent(String(intent.routeId || ''));
    const postId = encodeURIComponent(String(intent.postId || ''));
    return `${site.replace(/\/$/, '')}/og/c/${routeId}/${postId}`;
  }
  if (intent.kind === 'live') {
    const id = encodeURIComponent(String(intent.trainId || '').trim());
    const rt = encodeURIComponent(String(intent.routeId || '').trim());
    const dest = encodeURIComponent(String(intent.dest || '').trim());
    let path = `/og/l/${id}`;
    if (rt) path += `/${rt}`;
    if (dest) path += `/${dest}`;
    return `${site.replace(/\/$/, '')}${path}`;
  }
  share.searchParams.set('rt', intent.routeId);
  share.searchParams.set('v', intent.view === 'fares' ? 'f' : 'g');
  if (intent.dir === 'B') share.searchParams.set('dir', 'B');
  share.searchParams.set('d', dayCode(intent.day));
  return share.toString();
}

function withImageCacheBust(imgUrl) {
  const img = new URL(imgUrl);
  img.searchParams.set('v', OG_IMAGE_CACHE_BUST);
  // URLSearchParams writes spaces as '+'. Facebook's image fetch splits on that
  // plus, so a trip between two-word stations gets a blank thumbnail.
  return img.toString().replace(/\+/g, '%20');
}

export function buildRouteOgMeta(route, intent, site, grid = null) {
  // dir A = toward destA (sheet *_to_a). Title must match travel direction.
  const origin = stationLabel(intent.dir === 'B' ? route.destA : route.destB);
  const dest = stationLabel(intent.dir === 'B' ? route.destB : route.destA);
  const day = dayLabel(intent.day);
  // Keep title short — WhatsApp truncates aggressively in the compact card.
  const title = `${origin} → ${dest} · ${day}`;
  const shown = grid?.trainIds?.length || 0;
  const total = Number(grid?.totalTrains || shown);
  const description = (grid?.truncatedTrains && total > shown)
    ? `${day} timetable showing ${shown} of ${total} trains. Open Next Train for the full grid.`
    : 'Live Metrorail boards, full grid & fares in Next Train — free, works offline.';
  const d = dayCode(intent.day);
  const img = new URL('/og/timetable.png', site);
  img.searchParams.set('rt', route.id);
  img.searchParams.set('dir', intent.dir);
  img.searchParams.set('d', d);
  return {
    title,
    description,
    url: buildOgShareLink({ ...intent, routeId: route.id, kind: 'route' }, site),
    appUrl: buildAppDeepLink({ ...intent, routeId: route.id, kind: 'route' }, site),
    image: withImageCacheBust(img.toString()),
    imageAlt: `${origin} to ${dest} ${day} timetable`,
  };
}

export function buildPlannerOgMeta(intent, site) {
  const from = stationLabel(intent.from);
  const to = stationLabel(intent.to);
  const timeBit = intent.time ? ` · ${intent.time}` : '';
  const title = `${from} → ${to}${timeBit}`;
  const description = 'Open this trip in Metrorail Next Train — live times, connections & fares.';
  const img = new URL('/og/plan.png', site);
  img.searchParams.set('from', intent.from);
  img.searchParams.set('to', intent.to);
  if (intent.time) img.searchParams.set('t', intent.time);
  if (intent.day) img.searchParams.set('d', dayCode(intent.day));
  if (intent.region) img.searchParams.set('r', intent.region);
  return {
    title,
    description,
    url: buildOgShareLink(intent, site),
    appUrl: buildAppDeepLink(intent, site),
    image: withImageCacheBust(img.toString()),
    imageAlt: `Trip plan ${from} to ${to}`,
  };
}

export function buildLiveTrainOgMeta(intent, site) {
  const id = String(intent.trainId || '').trim();
  const dest = stationLabel(intent.dest || '');
  const title = dest ? `Train ${id} to ${dest} is live` : `Train ${id} is live`;
  const description = dest
    ? `A rider is sharing Train ${id} toward ${dest} in real time. Open Next Train to follow it on the map.`
    : `A rider is sharing Train ${id} in real time. Open Next Train to follow it on the map.`;
  const rt = encodeURIComponent(String(intent.routeId || '').trim() || '-');
  const destSeg = encodeURIComponent(dest || '');
  const idSeg = encodeURIComponent(id || 'Train');
  let imgPath = `/og/train/${idSeg}.png`;
  if (intent.routeId || dest) {
    imgPath = `/og/train/${idSeg}/${rt}${destSeg ? `/${destSeg}` : ''}.png`;
  }
  const img = new URL(imgPath, site);
  return {
    title,
    description,
    url: buildOgShareLink(intent, site),
    appUrl: buildAppDeepLink(intent, site),
    image: withImageCacheBust(img.toString()),
    imageAlt: dest ? `Live Train ${id} toward ${dest}` : `Live Train ${id}`,
  };
}

export function buildContentOgMeta(intent, site, detail = {}) {
  const title = detail.title || (intent.kind === 'community' ? 'Community message' : 'Service update');
  const description = detail.description || 'Open this in Next Train.';
  const image = detail.image || `${site.replace(/\/$/, '')}/icons/loading-logo.png`;
  const hasPhoto = !!detail.image;
  return {
    title,
    description,
    url: buildOgShareLink(intent, site),
    appUrl: buildAppDeepLink(intent, site),
    image,
    imageAlt: title,
    imageType: detail.imageType || 'image/png',
    // A real poster is not the 3000×1575 timetable sheet. A wrong size makes WhatsApp drop the card.
    imageWidth: detail.imageWidth || (hasPhoto ? '' : 512),
    imageHeight: detail.imageHeight || (hasPhoto ? '' : 512),
  };
}

export function renderOgHtml({
  title,
  description,
  url,
  image,
  imageAlt,
  appUrl,
  imageType = 'image/png',
  imageWidth = OG_IMAGE_WIDTH,
  imageHeight = OG_IMAGE_HEIGHT,
  siteName = 'Metrorail Next Train',
}) {
  const openUrl = appUrl || url;
  const alt = imageAlt || title;
  // IMPORTANT: Do NOT use <meta http-equiv="refresh"> — Facebook follows it,
  // then scrapes the SPA homepage and replaces our OG tags with the train icon.
  // Humans get a JS redirect + visible link instead (crawlers rarely run JS).
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${esc(title)} | ${esc(siteName)}</title>
<meta name="description" content="${esc(description)}"/>
<meta property="og:type" content="website"/>
<meta property="og:site_name" content="${esc(siteName)}"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:url" content="${esc(url)}"/>
<meta property="og:image" content="${esc(image)}"/>
<meta property="og:image:secure_url" content="${esc(image)}"/>
<meta property="og:image:type" content="${esc(imageType)}"/>
${imageWidth && imageHeight ? `<meta property="og:image:width" content="${esc(imageWidth)}"/>\n<meta property="og:image:height" content="${esc(imageHeight)}"/>\n` : ''}<meta property="og:image:alt" content="${esc(alt)}"/>
<link rel="image_src" href="${esc(image)}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${esc(title)}"/>
<meta name="twitter:description" content="${esc(description)}"/>
<meta name="twitter:image" content="${esc(image)}"/>
<meta name="twitter:image:alt" content="${esc(alt)}"/>
<link rel="canonical" href="${esc(url)}"/>
</head>
<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;line-height:1.45">
<h1 style="font-size:1.25rem">${esc(title)}</h1>
<p>${esc(description)}</p>
<p><a href="${esc(openUrl)}" style="display:inline-block;background:#1d4ed8;color:#fff;font-weight:700;padding:0.75rem 1.25rem;border-radius:0.75rem;text-decoration:none">Open in Next Train</a></p>
<script>
(function () {
  var bots = /facebookexternalhit|Facebot|FacebookBot|meta-externalagent|meta-externalfetcher|WhatsApp|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot/i;
  if (!bots.test(navigator.userAgent || '')) {
    location.replace(${JSON.stringify(openUrl)});
  }
})();
</script>
</body>
</html>`;
}
