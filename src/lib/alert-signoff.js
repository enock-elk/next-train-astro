/**
 * Alert sign-off names. The card header shows authorName. Compose also appends
 * "- Name" as a trailing span for phones that still read the message body.
 * Updating a notice must replace that span. A trailing formatting span is not
 * a sign-off and must stay.
 */

export const ALERT_SIGNOFF_PRESETS = ['Next Train Ops', 'Enock', 'Thandeka'];

const TRAILING_SIGNOFF_SPAN = /(?:<br\s*\/?>|&nbsp;|\s)*<span\b[^>]*>\s*(?:[-—–]|&mdash;|&ndash;)\s*[^<]*<\/span>\s*$/i;
const TRAILING_PLAIN_SIGNOFF = /(?:<br\s*\/?>|\n)+\s*[-—–]\s*[^\n<]{1,80}\s*$/;

export function escapeAlertSignoff(name) {
    return String(name || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function stripAlertComposeSignoff(html) {
    let body = String(html || '');
    body = body.replace(TRAILING_SIGNOFF_SPAN, '');
    body = body.replace(TRAILING_PLAIN_SIGNOFF, '');
    return body.replace(/(?:<br\s*\/?>|&nbsp;|\s)+$/gi, '');
}

/** Replace any previous sign-off and append the chosen name. */
export function applyAlertSignoff(html, name) {
    const clean = stripAlertComposeSignoff(html);
    if (!clean) return clean;
    const label = String(name || '').trim() || 'Next Train Ops';
    return `${clean}<br><br><span class="opacity-75 text-[10px] uppercase font-bold tracking-wider">- ${escapeAlertSignoff(label)}</span>`;
}
