/**
 * Alert share collage. WhatsApp reads one og:image, so a notice with
 * several pictures is painted as the same 1–4 tile grid the app shows.
 */
import { svgToPng } from './og-images.js';
import { alertCollagePlan, buildAlertCollageSvg, ALERT_COLLAGE_SIZE } from './og-collage-svg.js';

const MAX_BYTES = 2_500_000;

function mimeFor(href, header) {
  const type = String(header || '').split(';')[0].trim().toLowerCase();
  if (type === 'image/jpeg' || type === 'image/jpg' || type === 'image/png' || type === 'image/gif' || type === 'image/webp') {
    return type === 'image/jpg' ? 'image/jpeg' : type;
  }
  if (/\.png(?:$|\?)/i.test(href)) return 'image/png';
  if (/\.gif(?:$|\?)/i.test(href)) return 'image/gif';
  if (/\.webp(?:$|\?)/i.test(href)) return 'image/webp';
  return 'image/jpeg';
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchTile(href) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(href, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) return '';
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > MAX_BYTES) return '';
    const mime = mimeFor(href, res.headers.get('content-type'));
    return `data:${mime};base64,${bytesToBase64(buf)}`;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export { alertCollagePlan, buildAlertCollageSvg };

export async function alertCollagePng(hrefs) {
  const list = (Array.isArray(hrefs) ? hrefs : []).filter(Boolean).slice(0, 10);
  if (list.length < 2) return null;
  const plan = alertCollagePlan(list.length);
  const tiles = [];
  for (const href of list.slice(0, plan.shown)) {
    const data = await fetchTile(href);
    if (data) tiles.push(data);
  }
  if (tiles.length < 2) return null;
  const extra = tiles.length >= 4 ? Math.max(0, list.length - 4) : 0;
  const svg = buildAlertCollageSvg(tiles, extra);
  return svgToPng(svg, ALERT_COLLAGE_SIZE);
}
