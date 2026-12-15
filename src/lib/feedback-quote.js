import { HOLIDAY_NAMES } from './config.js';

/**
 * Stable prefix so admin can preview the quoted service alert / incident
 * even when the original is expired, archived, or missing from the thread.
 *
 * Format: [ALERT:{id}|{notice|disruption|planner}|{snippet}]
 */
function quoteKind(kind) {
    const raw = String(kind || 'notice').trim().toLowerCase();
    if (raw === 'disruption') return 'disruption';
    if (raw === 'planner') return 'planner';
    return 'notice';
}

export function encodeFeedbackAlertQuote({ alertId = '', kind = 'notice', snippet = '' } = {}) {
    const id = String(alertId || '').replace(/[|[\]]/g, '').trim();
    const k = quoteKind(kind);
    const snip = String(snippet || '')
        .replace(/[\r\n[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
    return `[ALERT:${id}|${k}|${snip}]`;
}

export function parseFeedbackAlertQuote(text) {
    const raw = String(text || '');
    const m = raw.match(/^\[ALERT:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\s*([\s\S]*)$/i);
    if (!m) return null;
    return {
        alertId: String(m[1] || '').trim(),
        kind: quoteKind(m[2]),
        snippet: String(m[3] || '').trim(),
        body: String(m[4] || ''),
    };
}

const HOLIDAY_DAY_LABELS = new Set(
    Object.values(HOLIDAY_NAMES || {}).map((name) => String(name || '').trim().toLowerCase()).filter(Boolean),
);

/** Day word on a quoted failed trip. Empty when the words are not a timetable day. */
export function quotedTripDayType(label) {
    const day = String(label || '').trim().toLowerCase();
    if (!day) return '';
    if (day === 'weekdays' || day === 'weekday' || day === 'weekday (mon-fri)') return 'weekday';
    if (day === 'saturday') return 'saturday';
    if (day === 'sunday') return 'sunday';
    if (day === 'public holiday' || day === 'pub hol' || HOLIDAY_DAY_LABELS.has(day)) return 'public_holiday';
    return '';
}

/**
 * A commuter reply about a trip that did not run.
 * "EERSTE RIVER to VLOTTENBURG on Public Holiday" or "Failed Route Attempt: A to B".
 * A normal sentence that happens to contain "to" is not a trip.
 */
export function parseQuotedTrip(text) {
    let raw = String(text || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    raw = raw.replace(/^(?:Next Train Ops|Advisory|Incident|Trip|Enock):\s*/i, '').trim();
    const failed = /^Failed Route(?: Attempt)?:\s*(.+)$/i.exec(raw);
    let body = failed ? failed[1].trim() : raw;
    let dayLabel = '';
    const onDay = /^(.*?)\s+on\s+(.+)$/i.exec(body);
    if (onDay) {
        const dayType = quotedTripDayType(onDay[2]);
        if (dayType) {
            body = onDay[1].trim();
            dayLabel = onDay[2].trim();
        }
    }
    const ends = /^(.+?)\s+to\s+(.+)$/i.exec(body);
    if (!ends) return null;
    const origin = ends[1].replace(/\s+station$/i, '').trim();
    const dest = ends[2].replace(/\s+station$/i, '').trim();
    if (origin.length < 3 || dest.length < 3) return null;
    if (/^(reply|general|advisory|incident|enock|trip)$/i.test(origin)) return null;
    const dayType = quotedTripDayType(dayLabel);
    if (!failed && !dayType) return null;
    return { origin, dest, dayLabel, dayType };
}

function stripQuoteHtml(value) {
    return String(value || '')
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\/\s*(p|div|li|h[1-6]|tr|section|article)\s*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Full plain text of a quoted notice or incident, including a poll and its tally. */
export function noticeQuotePlain(notice) {
    if (!notice || typeof notice !== 'object') return '';
    const title = stripQuoteHtml(notice.title || notice.buttonText || '');
    const body = stripQuoteHtml(notice.message || notice.text || notice.longExplanation || '');
    const lines = [];
    if (title) lines.push(title);
    if (body && body !== title) lines.push(body);
    const poll = notice.poll;
    if (poll && typeof poll === 'object' && (poll.question || poll.optionA || poll.optionB)) {
        if (poll.question) lines.push(`Poll: ${stripQuoteHtml(poll.question)}`);
        const results = notice.pollResults;
        const total = Number(results?.total || 0);
        const row = (key, field) => {
            const name = stripQuoteHtml(poll[field] || '');
            if (!name) return;
            if (results && total > 0) {
                const count = Number(results[key] || 0);
                const pct = Math.round((count / total) * 100);
                lines.push(`- ${name}: ${pct}% (${count} votes)`);
            } else {
                lines.push(`- ${name}`);
            }
        };
        row('A', 'optionA');
        row('B', 'optionB');
        row('C', 'optionC');
        if (total > 0) lines.push(`Total: ${total} votes`);
    }
    return lines.join('\n').trim().slice(0, 8000);
}

/** Commuter Feedback Hub: drop the [ALERT:…] prefix. Admin still parses the raw text. */
export function commuterFeedbackText(text) {
    const raw = String(text || '');
    const parsed = parseFeedbackAlertQuote(raw);
    if (parsed) return String(parsed.body || '').trim();
    return raw.replace(/^\[ALERT:[^\]]*\]\s*/i, '').trim();
}
