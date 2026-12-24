/**
 * Operator authenticator codes.
 * The secret stays on operator_2fa/{uid}, which clients cannot read.
 */

const STEP_SEC = 30;
const DIGITS = 6;
const SESSION_MS = 12 * 60 * 60 * 1000;

export function operatorSecondFactorOk(idToken) {
    const claims = decodeJwtPayload(idToken);
    const until = Number(claims?.nt2faUntil);
    return Number.isFinite(until) && until > Date.now();
}

export function decodeJwtPayload(idToken) {
    try {
        const part = String(idToken || '').split('.')[1] || '';
        const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
        return JSON.parse(atob(padded));
    } catch {
        return null;
    }
}

export function randomBase32(bytes = 20) {
    const raw = crypto.getRandomValues(new Uint8Array(bytes));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    raw.forEach((byte) => { bits += byte.toString(2).padStart(8, '0'); });
    let out = '';
    for (let i = 0; i + 5 <= bits.length; i += 5) out += alphabet[parseInt(bits.slice(i, i + 5), 2)];
    return out;
}

function base32ToBytes(secret) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const clean = String(secret || '').toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '');
    let bits = '';
    for (const char of clean) {
        const idx = alphabet.indexOf(char);
        if (idx < 0) continue;
        bits += idx.toString(2).padStart(5, '0');
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return new Uint8Array(bytes);
}

async function hotp(secret, counter) {
    const key = await crypto.subtle.importKey('raw', base32ToBytes(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setUint32(4, counter >>> 0);
    const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
    const offset = hmac[hmac.length - 1] & 0x0f;
    const bin = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
    return String(bin % (10 ** DIGITS)).padStart(DIGITS, '0');
}

export async function totpOk(secret, code, now = Date.now()) {
    const wanted = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(wanted) || !secret) return false;
    const counter = Math.floor(now / 1000 / STEP_SEC);
    for (const drift of [-1, 0, 1]) {
        if (await hotp(secret, counter + drift) === wanted) return true;
    }
    return false;
}

export async function hashRecoveryCode(code) {
    const bytes = new TextEncoder().encode(String(code || '').trim().toUpperCase());
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function makeRecoveryCodes(count = 8) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codes = [];
    for (let i = 0; i < count; i += 1) {
        const raw = crypto.getRandomValues(new Uint8Array(8));
        codes.push([...raw].map((n) => alphabet[n % alphabet.length]).join(''));
    }
    return codes;
}

export function secondFactorUntil(now = Date.now()) {
    return now + SESSION_MS;
}

export function otpauthUrl(email, secret) {
    const label = encodeURIComponent(`Next Train:${email || 'operator'}`);
    return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent('Next Train')}&digits=6&period=30`;
}
