// The Event Pass: proof of a registration that needs no account.
//
// Every registration gets a private token (event_registrations.pass_token,
// supabase/migrations/event_pass.sql) - 16 characters from an alphabet with no
// look-alikes (no 0/O, 1/I/L, U). The pass's QR holds the link to it,
//
//   https://<site>/pass/7F3K2P9QX4M8C2RT
//
// never the person's details, so a lost screenshot leaks nothing more than the
// one registration, and the desk can issue a new token. The code printed under
// the QR, JSC-7F3K-2P9Q, is the token's first eight characters: typed with the
// attendee's last name, it finds the same registration when the pass is lost.
//
// Pure: used by the server (api/events/pass, the registration route) and the
// browser (the pass card, Check my registration).

export const PASS_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const TOKEN_LENGTH = 16;
const TOKEN_RE = /^[2-9A-HJKMNP-TV-Z]{16}$/;

/** A new pass token. Rejection sampling, so every character is equally likely. */
export function newPassToken() {
  const out = [];
  const bytes = new Uint8Array(32);
  while (out.length < TOKEN_LENGTH) {
    globalThis.crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < 240 && out.length < TOKEN_LENGTH) out.push(PASS_ALPHABET[b % 30]);
    }
  }
  return out.join('');
}

export const isPassToken = (t) => TOKEN_RE.test(String(t || ''));

/** JSC-7F3K-2P9Q: what is printed on the pass and typed when it is lost. */
export const passCode = (token) => (isPassToken(token) ? `JSC-${token.slice(0, 4)}-${token.slice(4, 8)}` : '');

/**
 * The eight characters a typed code stands for, or '' when it cannot be one.
 * Forgiving of how people type: lower case, spaces, missing dashes, the JSC.
 */
export function codePrefix(input) {
  let s = String(input || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.startsWith('JSC') && s.length > 8) s = s.slice(3);
  s = s.slice(0, 8);
  return /^[2-9A-HJKMNP-TV-Z]{8}$/.test(s) ? s : '';
}

export const passPath = (token) => `/pass/${token}`;

/** The token in a scanned QR: our pass link, or a bare token. */
export function tokenFromScan(text) {
  const t = String(text || '').trim();
  const m = t.match(/\/pass\/([2-9A-HJKMNP-TV-Z]{16})(?:[/?#]|$)/i);
  if (m) return m[1].toUpperCase();
  return isPassToken(t.toUpperCase()) ? t.toUpperCase() : '';
}

/** "Santos" and "santos " and "SANTOS" are the same last name; so is "Peña" and "Pena". */
export const sameName = (a, b) => {
  const n = (v) => String(v || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  return !!n(a) && n(a) === n(b);
};

// ---- Words and numbers shared by the pass card, the pass page and the email ----

export const peso = (n) => `₱${(Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Sunday, December 27, 2026 · 9:00 AM" from a wall-clock event_date, never through a time zone. */
export function eventWhen(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return '';
  const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  const day = `${WEEKDAYS[dow]}, ${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`;
  if (m[4] == null || (m[4] === '00' && m[5] === '00')) return day;
  const h = +m[4];
  return `${day} · ${((h + 11) % 12) + 1}:${m[5]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The short word on the pass card for where it stands. */
export function pillOf(status, free) {
  switch (status?.key) {
    case 'paid': return { tone: 'ok', text: free ? 'Registered' : 'Paid' };
    case 'checked': return { tone: 'ok', text: 'Checked in' };
    case 'checking': return { tone: 'wait', text: 'Payment being checked' };
    case 'cash': return { tone: 'due', text: 'Pay at the desk' };
    case 'balance': return { tone: 'due', text: 'Balance due' };
    case 'unpaid': return { tone: 'due', text: 'Payment needed' };
    default: return { tone: 'wait', text: 'Registered' };
  }
}

const PAID_LIKE = ['registered', 'payment_verified', 'paid_pending_turnover'];

/**
 * A pass card straight from a row the registration just returned, so the
 * person sees their pass the moment they are registered - no second request.
 */
export function cardFromRow(row, event) {
  const amount = Number(row.amount) || 0;
  const st = row.status;
  const key = PAID_LIKE.includes(st) ? 'paid'
    : st === 'payment_submitted' ? 'checking'
      : st === 'pending_cash' ? 'cash'
        : st === 'installment' ? 'balance'
          : st === 'pending_payment' ? 'unpaid' : 'other';
  return {
    token: row.pass_token,
    code: passCode(row.pass_token),
    path: passPath(row.pass_token),
    name: row.attendee_name || [row.attendee_firstname, row.attendee_lastname].filter(Boolean).join(' '),
    event: {
      title: event?.title || 'Event',
      when: eventWhen(event?.event_date),
      where: [event?.location, event?.loc_city].filter(Boolean).join(', '),
    },
    ticket: `${row.price_tier ? `${row.price_tier} · ` : ''}${amount > 0 ? peso(amount) : 'Free'}`,
    payment: amount > 0 ? peso(amount) : 'Free',
    status: { key },
    hasEmail: !!row.attendee_email,
  };
}
