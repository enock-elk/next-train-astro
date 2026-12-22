/**
 * Collage layout for an alert share. Kept apart from the PNG renderer so
 * the verify script can read the album plan without loading wasm fonts.
 */

const SIZE = 1200;
const GAP = 8;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tile(href, x, y, w, h) {
  return `<image href="${esc(href)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`;
}

/** Same album plan as the Alerts grid: 1, 2, 3, or 4 tiles, with +N on the fourth. */
export function alertCollagePlan(count) {
  const total = Math.max(0, Number(count) || 0);
  const extra = Math.max(0, total - 4);
  const shown = Math.min(4, total);
  let layout = 'single';
  if (shown === 2) layout = 'pair';
  else if (shown === 3) layout = 'triple';
  else if (shown >= 4) layout = 'quad';
  return { shown, extra, layout };
}

export function buildAlertCollageSvg(tiles, extra = 0) {
  const shown = tiles.length;
  const layout = shown === 1 ? 'single' : shown === 2 ? 'pair' : shown === 3 ? 'triple' : 'quad';
  const height = layout === 'pair' ? Math.round((SIZE - GAP) / 2) : SIZE;
  const cell = Math.round((SIZE - GAP) / 2);
  let body = `<rect width="${SIZE}" height="${height}" fill="#0f172a"/>`;
  if (layout === 'single') {
    body += tile(tiles[0], 0, 0, SIZE, height);
  } else if (layout === 'pair') {
    body += tile(tiles[0], 0, 0, cell, height);
    body += tile(tiles[1], cell + GAP, 0, cell, height);
  } else if (layout === 'triple') {
    body += tile(tiles[0], 0, 0, cell, cell);
    body += tile(tiles[1], cell + GAP, 0, cell, cell);
    body += tile(tiles[2], 0, cell + GAP, SIZE, SIZE - cell - GAP);
  } else {
    body += tile(tiles[0], 0, 0, cell, cell);
    body += tile(tiles[1], cell + GAP, 0, cell, cell);
    body += tile(tiles[2], 0, cell + GAP, cell, cell);
    body += tile(tiles[3], cell + GAP, cell + GAP, cell, cell);
  }
  const more = Math.max(0, Number(extra) || 0);
  if (more > 0 && layout === 'quad') {
    const x = cell + GAP;
    const y = cell + GAP;
    body += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="#0f172a" opacity="0.55"/>`;
    body += `<text x="${x + cell / 2}" y="${y + cell / 2 + 28}" fill="#ffffff" font-size="92" font-family="Inter" font-weight="800" text-anchor="middle">+${more}</text>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${height}" viewBox="0 0 ${SIZE} ${height}">
  ${body}
</svg>`;
}

export { SIZE as ALERT_COLLAGE_SIZE };
