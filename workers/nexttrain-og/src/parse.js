/**
 * Share-link parsing — mirrors src/lib/share-links.js (modern + legacy).
 */

function encodeDay(day) {
  const d = String(day || '').toLowerCase();
  if (d === 'saturday' || d === 'weekend' || d === 'sa') return 'sa';
  if (d === 'sunday' || d === 'su') return 'su';
  if (d === 'public_holiday' || d === 'ph' || d === 'holiday') return 'ph';
  if (d === 'scaled' || d === 'sc') return 'sc';
  return 'wd';
}

function decodeDay(raw) {
  const d = String(raw || '').toLowerCase();
  if (d === 'sa' || d === 'saturday' || d === 'weekend') return 'saturday';
  if (d === 'su' || d === 'sunday') return 'sunday';
  if (d === 'sc' || d === 'scaled') return 'scaled';
  if (d === 'ph' || d === 'public_holiday' || d === 'holiday') return 'public_holiday';
  if (d === 'wd' || d === 'weekday' || d === 'weekdays') return 'weekday';
  return 'weekday';
}

function decodeView(raw) {
  const v = String(raw || '').toLowerCase();
  if (v === 'g' || v === 'grid') return 'grid';
  if (v === 'f' || v === 'fare' || v === 'fares') return 'fares';
  return v;
}

function normalizeStationQuery(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  try {
    s = decodeURIComponent(s);
  } catch {
    /* already decoded */
  }
  return s.replace(/\+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function dayLabel(day) {
  if (day === 'public_holiday') return 'Public Holiday';
  if (day === 'saturday') return 'Saturday / Holiday';
  if (day === 'sunday') return 'Sunday';
  if (day === 'scaled') return 'Scaled';
  return 'Weekday';
}

export function stationLabel(raw) {
  const cleaned = String(raw || '')
    .replace(/\s+STATION$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const key = cleaned.toUpperCase();
  if (key === 'JOHANNESBURG' || key === 'JOHANNESBURG PARK') return 'Johannesburg';
  if (key === 'PRETORIA-N' || key === 'PRETORIA N' || key === 'PRETORIA NORTH') return 'Pretoria North';
  if (key === 'PRETORIA WES' || key === 'PRETORIA WEST') return 'Pretoria West';
  // Title-case ALL CAPS sheet labels for nicer WhatsApp cards
  if (cleaned && cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned)) {
    return cleaned
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return cleaned;
}

/** Path share `/og/l/9115/pta-pien/PIENAARSPOORT` — avoids WhatsApp wrapping query strings. */
export function parseLiveSharePath(pathname) {
  const m = String(pathname || '').match(/^\/og\/(?:l|live)\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?\/?$/i);
  if (!m) return null;
  const trainId = decodeURIComponent(m[1] || '').trim();
  if (!trainId || /\./.test(trainId)) return null;
  const routeId = m[2] ? decodeURIComponent(m[2]).trim() : '';
  const dest = m[3] ? stationLabel(decodeURIComponent(m[3])) : '';
  return {
    kind: 'live',
    trainId,
    routeId,
    dest,
    region: '',
  };
}

/** PNG path `/og/train/9115.png` or `/og/train/9115/pta-pien/Pienaarspoort.png` — no query for WhatsApp. */
export function parseLiveTrainImagePath(pathname) {
  const m = String(pathname || '').match(/^\/og\/train\/([^/]+?)(?:\/([^/]+))?(?:\/([^/]+))?\.png$/i);
  if (!m) return null;
  let trainId = '';
  let routeId = '';
  let dest = '';
  try { trainId = decodeURIComponent(m[1] || '').trim(); } catch { trainId = String(m[1] || '').trim(); }
  if (!trainId) return null;
  try { routeId = m[2] ? decodeURIComponent(m[2]).trim() : ''; } catch { routeId = String(m[2] || '').trim(); }
  try { dest = m[3] ? decodeURIComponent(m[3]).trim() : ''; } catch { dest = String(m[3] || '').trim(); }
  if (routeId === '-') routeId = '';
  return { trainId, routeId, dest: stationLabel(dest) };
}

const SHARE_TOKEN = /^[A-Za-z0-9_-]{1,80}$/;

function shareToken(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';
  try { value = decodeURIComponent(value).trim(); } catch { /* already decoded */ }
  return SHARE_TOKEN.test(value) ? value : '';
}

export function alertPhotoIndex(raw) {
  const n = Number(String(raw || '').trim());
  if (!Number.isInteger(n) || n < 1 || n > 10) return 0;
  return n;
}

export function parseAlertSharePath(pathname) {
  const m = String(pathname || '').match(/\/og\/a\/([^/]+)\/([^/]+)(?:\/([1-9]|10))?\/?$/i);
  if (!m) return null;
  const source = shareToken(m[1]);
  const id = shareToken(m[2]);
  if (!source || !id) return null;
  return { kind: 'alert', id, source, photo: alertPhotoIndex(m[3]) };
}

/** Collage PNG for a notice with more than one picture. `/og/alert/{source}/{id}.png` */
export function parseAlertCollagePath(pathname) {
  const m = String(pathname || '').match(/^\/og\/alert\/([^/]+)\/([^/]+)\.png$/i);
  if (!m) return null;
  const source = shareToken(m[1]);
  const id = shareToken(m[2]);
  if (!source || !id) return null;
  return { kind: 'alert-collage', id, source };
}

export function parseCommunitySharePath(pathname) {
  const m = String(pathname || '').match(/\/og\/c\/([^/]+)\/([^/]+)\/?$/i);
  if (!m) return null;
  const routeId = shareToken(m[1]);
  const postId = shareToken(m[2]);
  if (!routeId || !postId) return null;
  return { kind: 'community', routeId, postId };
}

export function parseShareIntent(url) {
  const params = url.searchParams;
  const pathLive = parseLiveSharePath(url.pathname);
  if (pathLive) return pathLive;

  const alertPath = parseAlertSharePath(url.pathname);
  if (alertPath) return alertPath;
  const communityPath = parseCommunitySharePath(url.pathname);
  if (communityPath) return communityPath;
  const alertId = shareToken(params.get('alert') || '');
  if (alertId) {
    return {
      kind: 'alert',
      id: alertId,
      source: shareToken(params.get('src') || ''),
      photo: alertPhotoIndex(params.get('photo')),
    };
  }
  const roomId = shareToken(params.get('room') || '');
  const postId = shareToken(params.get('post') || '');
  if (roomId && postId) return { kind: 'community', routeId: roomId, postId };

  // Live must win over rt=/to= (those are also on live shares). Production
  // previously treated ?live=9115&rt=pta-pien as a timetable card.
  const liveId = String(params.get('live') || params.get('train') || '').trim();
  if (liveId) {
    const regionRaw = (params.get('r') || params.get('region') || '').toUpperCase();
    return {
      kind: 'live',
      trainId: liveId,
      routeId: params.get('rt') || params.get('route') || '',
      dest: stationLabel(params.get('to') || ''),
      region: ['GP', 'WC', 'KZN', 'EC'].includes(regionRaw) ? regionRaw : '',
    };
  }

  const plan = params.get('plan');
  const action = String(params.get('action') || '').toLowerCase();

  // Planner
  let from = normalizeStationQuery(params.get('from') || '');
  let to = normalizeStationQuery(params.get('to') || '');
  if (plan) {
    const sep = plan.includes('~') ? '~' : plan.includes('/') ? '/' : null;
    if (sep) {
      const [a, b] = plan.split(sep);
      from = normalizeStationQuery(a);
      to = normalizeStationQuery(b);
    }
  }
  if (from && to && (plan || action === 'planner')) {
    const regionRaw = (params.get('r') || params.get('region') || '').toUpperCase();
    return {
      kind: 'planner',
      from,
      to,
      time: params.get('t') || params.get('time') || '',
      day: decodeDay(params.get('d') || params.get('day') || ''),
      region: ['GP', 'WC', 'KZN', 'EC'].includes(regionRaw) ? regionRaw : '',
    };
  }

  // Route / timetable
  const rt = params.get('rt');
  const routeId = rt || params.get('route');
  if (routeId && (rt || action === 'route' || params.get('route'))) {
    return {
      kind: 'route',
      routeId,
      view: decodeView(params.get('v') || params.get('view') || 'grid') || 'grid',
      dir: params.get('dir') === 'B' ? 'B' : 'A',
      day: decodeDay(params.get('d') || params.get('day') || 'weekday'),
    };
  }

  return null;
}

export function isSocialCrawler(ua) {
  const s = String(ua || '');
  if (!s) return false;
  // Include newer Meta crawlers (meta-externalagent / meta-externalfetcher)
  return /facebookexternalhit|Facebot|FacebookBot|meta-externalagent|meta-externalfetcher|WhatsApp|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|SkypeUriPreview|vkShare|redditbot|Embedly|Quora Link Preview|Showyoubot|Outbrain|Pinterest|Applebot|Iframely|Snapchat/i.test(
    s
  );
}

export { encodeDay, decodeDay };
