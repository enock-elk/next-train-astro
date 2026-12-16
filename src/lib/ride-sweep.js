/**
 * Which ride_pings rows a sweeper may delete.
 *
 * A real share uploads every few seconds and sets expiresAt ten minutes ahead.
 * Receivers coast for a minute, then keep the train until that expiry.
 * This only matches a row those receivers have already dropped, plus a grace
 * for a late upload or a slow clock. A session that only just started stays.
 */

/** Same window as RIDE_SHARE_IDLE_MS. Receivers hide the train after this. */
export const RIDE_SWEEP_IDLE_MS = 10 * 60 * 1000;
/** Extra wait after the receivers drop the train, before the row is removed. */
export const RIDE_SWEEP_GRACE_MS = 2 * 60 * 1000;
/** Same cap as RIDE_SHARE_MAX_MS. Used only as context, never to cut a fresh ping. */
export const RIDE_SWEEP_MAX_RUN_MS = 4 * 60 * 60 * 1000;
/** Same coast as RIDE_COAST_MAX_MS. A row still inside this is never abandoned. */
export const RIDE_SWEEP_COAST_MS = 60 * 1000;

const SILENCE_MS = RIDE_SWEEP_IDLE_MS + RIDE_SWEEP_GRACE_MS;

function heardAt(ping) {
    const at = Number(ping?.at) || 0;
    const fixAt = Number(ping?.fixAt) || 0;
    return Math.max(at, fixAt);
}

/**
 * True only when the share looks abandoned.
 * A ping received inside the coast, or still inside the receiver window, stays.
 * @param {object} ping
 * @param {number} [now]
 */
export function abandonedRidePing(ping, now = Date.now()) {
    if (!ping || typeof ping !== 'object') return false;
    const heard = heardAt(ping);
    if (!heard) return false;
    const silence = now - heard;
    if (silence < RIDE_SWEEP_COAST_MS) return false;
    if (silence < SILENCE_MS) return false;
    const expiresAt = Number(ping.expiresAt) || 0;
    if (expiresAt > now - RIDE_SWEEP_GRACE_MS) return false;
    const startedAt = Number(ping.startedAt) || 0;
    if (startedAt && now - startedAt < SILENCE_MS) return false;
    return true;
}

/**
 * Paths to delete. `listExpired` must return only rows already past the grace,
 * so a live share is never downloaded.
 * @param {{ listRoutes: () => Promise<string[]>, listExpired: (routeId: string, endAt: number) => Promise<Record<string, object>|null>, now?: number }} io
 */
export async function planAbandonedRideDeletes(io) {
    const now = Number(io?.now) || Date.now();
    const routes = (await io.listRoutes()) || [];
    const paths = [];
    let kept = 0;
    let scanned = 0;
    for (const routeId of routes) {
        const id = String(routeId || '');
        if (!id || /[.#$[\]/]/.test(id)) continue;
        const rows = await io.listExpired(id, now - RIDE_SWEEP_GRACE_MS);
        if (!rows || typeof rows !== 'object') continue;
        for (const [deviceId, ping] of Object.entries(rows)) {
            if (!deviceId || /[.#$[\]/]/.test(deviceId)) continue;
            scanned += 1;
            if (abandonedRidePing(ping, now)) paths.push(`ride_pings/${id}/${deviceId}`);
            else kept += 1;
        }
    }
    return { paths, kept, scanned, routes: routes.length };
}
