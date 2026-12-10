/**
 * Last successful GPS ping clock + age. Age always includes seconds.
 *
 * Interpolation may glide toward the last GPS for at most RIDE_INTERPOLATION_MAX_MS.
 * A successful ping always cancels that glide. The sharer's own GPS drought
 * still uses RIDE_GPS_STALE_MS (18s, six missed fixes). Receivers keep sliding
 * along the rail until RIDE_COAST_MAX_MS, then the glyph greys.
 */

/**
 * Glide toward the last GPS at most this long. Keep in sync with map-app.js.
 * Six missed 3s fixes is 18s. That is the sharer's own GPS-loss window.
 */
export const RIDE_INTERPOLATION_MAX_MS = 18 * 1000;
/** No successful GPS ping for this long → the sharer treats GPS as lost. */
export const RIDE_GPS_STALE_MS = RIDE_INTERPOLATION_MAX_MS;
/**
 * Receivers coast along the rail at the last speed for this long after the
 * last uploaded fix, then grey. A 20s upload gap stays on the map.
 * Keep in sync with map-app.js RIDE_COAST_MAX_MS.
 */
export const RIDE_COAST_MAX_MS = 60 * 1000;

/** Epoch ms of the last GPS sample this share accepted. */
export function gpsPingSuccessAt(ping) {
    if (ping && typeof ping === 'object') {
        return Number(ping.fixAt || ping.acceptedAt || ping.lastPingAt || ping.at || 0) || 0;
    }
    return Number(ping || 0) || 0;
}

/** True when this ping (or epoch) is older than the sharer's 18s GPS window. */
export function isRidePingGpsStale(atOrPing, now = Date.now()) {
    const t = gpsPingSuccessAt(atOrPing);
    return !t || (now - t) >= RIDE_GPS_STALE_MS;
}

/** True when receivers should stop coasting and grey the train. */
export function isRidePingCoastOver(atOrPing, now = Date.now()) {
    const t = gpsPingSuccessAt(atOrPing);
    return !t || (now - t) >= RIDE_COAST_MAX_MS;
}

/** 24h clock with seconds, e.g. 15:20:23. */
export function formatGpsPingClock(at) {
    const ms = Number(at);
    if (!ms) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
}

/** Always includes seconds: `5 sec`, `1m 5 sec`. */
export function formatGpsPingAge(at, now = Date.now()) {
    const ms = Number(at);
    if (!ms) return 'Unknown';
    const sec = Math.max(0, Math.floor((now - ms) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m <= 0) return `${s} sec`;
    return `${m}m ${s} sec`;
}

export function formatLastSeenWithPingClock(place, at) {
    const station = String(place || 'on the route').trim() || 'on the route';
    const clock = formatGpsPingClock(at);
    return clock ? `Last seen ${station} - ${clock}` : `Last seen ${station}`;
}
