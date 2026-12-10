/**
 * Allowlist for community avatar URLs. Identity-provider CDNs only.
 * javascript:/data:/http: and random hosts never reach <img src>.
 */

const MAX_PHOTO_URL = 2000;

function isAllowedPhotoHost(host) {
    const h = String(host || '').toLowerCase();
    if (!h) return false;
    if (h === 'firebasestorage.googleapis.com' || h === 'storage.googleapis.com') return true;
    if (h.endsWith('.firebasestorage.app')) return true;
    if (h.endsWith('.googleusercontent.com')) return true;
    if (h === 'graph.facebook.com' || h.endsWith('.facebook.com')) return true;
    if (h.endsWith('.fbcdn.net')) return true;
    if (h.endsWith('.cdn-apple.com') || h.endsWith('.mzstatic.com')) return true;
    return false;
}

export function sanitizeCommunityPhotoUrl(url) {
    const s = String(url || '').trim();
    if (!s || s.length > MAX_PHOTO_URL || /[\s<>]/.test(s)) return null;
    try {
        const u = new URL(s);
        if (u.protocol !== 'https:') return null;
        if (u.username || u.password) return null;
        if (!isAllowedPhotoHost(u.hostname)) return null;
        return u.href;
    } catch {
        return null;
    }
}

/** Largest picture the stored address can ask for. The disc can stay small. */
export function highestCommunityPhotoUrl(url) {
    const safe = sanitizeCommunityPhotoUrl(url);
    if (!safe) return '';
    try {
        const u = new URL(safe);
        const host = u.hostname.toLowerCase();
        if (host.endsWith('.googleusercontent.com') || host.endsWith('.ggpht.com')) {
            return safe.replace(/=s\d+(-[a-z0-9-]*)?(?=$|[?#])/i, '=s0');
        }
        if (host === 'graph.facebook.com' || host.endsWith('.facebook.com') || host.endsWith('.fbcdn.net') || host.endsWith('.fbsbx.com')) {
            u.searchParams.delete('type');
            u.searchParams.set('width', '2048');
            u.searchParams.set('height', '2048');
            const next = u.href;
            return next.length > MAX_PHOTO_URL ? safe : next;
        }
        return safe;
    } catch {
        return safe;
    }
}
