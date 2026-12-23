/**
 * Pull live regional timetable sheets before SEO SSG.
 * Prefer Cloudflare schedule cache, then Firebase RTDB.
 * Writes public/data/.seo-build-database.json (gitignored) for loadScheduleDump().
 *
 * Run: node scripts/fetch-live-schedules-for-seo.mjs
 * Env:
 *   SEO_REQUIRE_LIVE=1  — exit 1 if live fetch fails (CI / production builds)
 *   SEO_SKIP_LIVE=1     — skip fetch; keep using checked-in full-database.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data', '.seo-build-database.json');

const REGION_FILES = {
  gauteng: 'schedules/gauteng.json',
  westerncape: 'schedules/westerncape.json',
  kzn: 'schedules/kzn.json',
  easterncape: 'schedules/easterncape.json',
};

const CF_BASE = 'https://nexttrain-cache.enock.workers.dev/';
const FB_BASE = 'https://metrorail-next-train-default-rtdb.firebaseio.com/';
const DUMP = join(ROOT, 'public', 'data', 'full-database.json');

function parseScheduleStamp(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hour = Number(match[4]);
  const ampm = match[7].toUpperCase();
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  const stamp = Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2]), hour, Number(match[5]), Number(match[6]));
  return Number.isFinite(stamp) ? stamp : null;
}

function checkedInDump() {
  if (!existsSync(DUMP)) return null;
  try {
    return JSON.parse(readFileSync(DUMP, 'utf8'));
  } catch {
    return null;
  }
}

const requireLive = process.env.SEO_REQUIRE_LIVE === '1'
  || process.env.CI === 'true'
  || process.env.GITHUB_ACTIONS === 'true';

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...headers,
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${res.status} ${url} ${body.slice(0, 120)}`);
  }
  return res.json();
}

async function fetchRegion(path) {
  const errors = [];
  let cfData = null;
  try {
    cfData = await fetchJson(`${CF_BASE}${path}`, { Origin: 'https://nexttrain.co.za' });
  } catch (err) {
    errors.push(`CF: ${err.message}`);
  }
  let fbStamp = null;
  try {
    fbStamp = await fetchJson(`${FB_BASE}${path.replace(/\.json$/, '')}/lastUpdated.json`);
  } catch (err) {
    errors.push(`FB stamp: ${err.message}`);
  }
  const cfTime = parseScheduleStamp(cfData?.lastUpdated);
  const fbTime = parseScheduleStamp(fbStamp);
  if (cfData && fbTime && cfTime && fbTime > cfTime) {
    try {
      return {
        source: 'firebase',
        data: await fetchJson(`${FB_BASE}${path}`),
      };
    } catch (err) {
      errors.push(`FB: ${err.message}`);
    }
  }
  if (cfData) {
    return { source: 'cloudflare', data: cfData };
  }
  try {
    return {
      source: 'firebase',
      data: await fetchJson(`${FB_BASE}${path}`),
    };
  } catch (err) {
    errors.push(`FB: ${err.message}`);
  }
  throw new Error(errors.join(' | '));
}

async function westernCapeHolidays(liveNode) {
  if (liveNode?.public_holidays && typeof liveNode.public_holidays === 'object') {
    return liveNode.public_holidays;
  }
  try {
    const remote = await fetchJson(`${FB_BASE}schedules/westerncape/public_holidays.json`);
    if (remote && typeof remote === 'object') return remote;
  } catch {
    /* Firebase may omit the nest. */
  }
  const dump = checkedInDump();
  const kept = dump?.westerncape?.public_holidays;
  return kept && typeof kept === 'object' ? kept : null;
}

function sheetCount(node) {
  if (!node || typeof node !== 'object') return 0;
  return Object.keys(node).filter((k) => Array.isArray(node[k]) || Array.isArray(node[k]?.rows)).length;
}

async function main() {
  if (process.env.SEO_SKIP_LIVE === '1') {
    console.log('seo live schedules: skipped (SEO_SKIP_LIVE=1)');
    return;
  }

  const merged = {
    _seoLiveFetchedAt: new Date().toISOString(),
    _seoLiveSources: {},
  };

  try {
    for (const [nest, path] of Object.entries(REGION_FILES)) {
      const { source, data } = await fetchRegion(path);
      if (!data || typeof data !== 'object') {
        throw new Error(`${nest}: empty payload from ${source}`);
      }
      if (nest === 'westerncape') {
        const holidays = await westernCapeHolidays(data);
        if (holidays) data.public_holidays = holidays;
      }
      merged[nest] = data;
      merged._seoLiveSources[nest] = source;
      console.log(`seo live schedules: ${nest} from ${source} (${sheetCount(data)} sheet arrays)`);
    }
  } catch (err) {
    console.error(`seo live schedules: FAILED — ${err.message}`);
    if (requireLive) {
      process.exit(1);
    }
    console.warn('seo live schedules: continuing with checked-in public/data/full-database.json');
    return;
  }

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(merged), 'utf8');
  console.log(`seo live schedules: wrote ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
