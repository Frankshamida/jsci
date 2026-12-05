// Receipts - the words and numbers every receipt in the app shares, so the
// giving receipt, its email, the committee slip, the event payment receipt,
// the Change to Give receipt and the receipt in Check my registration all
// read the same way (design canvas HP1cWEPuq2RdiL3jeqrDq5):
//
//   money      always ₱1,500.00
//   times      always the church's own (Manila): Dec 4, 2026 · 3:05 PM
//   statuses   Confirmed, Waiting, Paid, Partial, Failed, Refunded
//   words      the amount written out, on cash receipts only
//   header     the site's branding setting: the church, or SanctuaryHub with
//              the church named under it. The church is always the one paid.
//
// Pure functions only - safe on the server and in the browser.

import { amountInWords } from '@/lib/amountInWords';
import { CHURCH_FULL_NAME, CHURCH_NAME, CHURCH_SUFFIX, PLATFORM_NAME, PLATFORM_TAGLINE, brandFor } from '@/lib/branding';

const TZ = 'Asia/Manila';

// ---- Money ----
// "₱1,500.00", and "−₱200.00" for what came off.
export function receiptMoney(n) {
  const v = Number(n) || 0;
  const text = Math.abs(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}₱${text}`;
}

// "One thousand five hundred pesos only" - the words in sentence case, as the
// receipt prints them in italics under the figures.
export function receiptWords(n) {
  const words = amountInWords(n);
  return words.charAt(0) + words.slice(1).toLowerCase();
}

// ---- Time, always the church's ----
const valid = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};
// "Dec 4, 2026 · 3:05 PM"
export function receiptWhen(iso) {
  const d = valid(iso);
  if (!d) return '';
  const date = d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  return `${date} · ${time}`;
}
// "Dec 4, 2026"
export function receiptDate(iso) {
  const d = valid(iso);
  return d ? d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

// ---- Status pill ----
// ok (green), wait (amber), part (gold), fail (red), gone (grey).
export const RECEIPT_TONES = ['ok', 'wait', 'part', 'fail', 'gone'];

// A gift's status, as its receipt says it.
export const GIFT_RECEIPT_STATUS = {
  pending: { label: 'Waiting', tone: 'wait' },
  successful: { label: 'Confirmed', tone: 'ok' },
  failed: { label: 'Failed', tone: 'fail' },
  refunded: { label: 'Refunded', tone: 'gone' },
};
export const giftReceiptStatus = (status) => GIFT_RECEIPT_STATUS[status] || GIFT_RECEIPT_STATUS.pending;

// ---- Numbers ----
// Event payments and change records keep no number of their own, so theirs is
// worked out from the record: the Manila date it was made, and four letters
// from its id. The same record always gets the same number.
const NO_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function ymd(iso) {
  const d = valid(iso) || new Date(0);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: '2-digit', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}${get('month')}${get('day')}`;
}
export function derivedReceiptNo(prefix, id, iso) {
  // FNV-1a over the id: quick, and spread evenly enough for four letters.
  let h = 0x811c9dc5;
  const s = String(id || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let tail = '';
  for (let i = 0; i < 4; i += 1) {
    tail += NO_CHARS[h % NO_CHARS.length];
    h = Math.floor(h / NO_CHARS.length);
  }
  return `${prefix}-${ymd(iso)}-${tail}`;
}
export const eventReceiptNo = (id, iso) => derivedReceiptNo('E', id, iso);

// ---- Header ----
// What the receipt's header says, for the site's branding setting (a stored
// setting, a mode word, or brandFor's result).
export function receiptBrand(raw) {
  const brand = raw && typeof raw === 'object' && 'isPlatform' in raw ? raw : brandFor(raw);
  if (brand.isPlatform) {
    return {
      mode: 'platform',
      name: PLATFORM_NAME,
      sub: PLATFORM_TAGLINE,
      line: `${CHURCH_FULL_NAME} · Cebu City`,
      via: ', received through SanctuaryHub',
      logoAlt: 'SanctuaryHub logo',
      from: `${CHURCH_FULL_NAME} via ${PLATFORM_NAME}`,
    };
  }
  return {
    mode: 'church',
    name: CHURCH_NAME,
    sub: CHURCH_SUFFIX,
    line: 'Cebu City, Philippines',
    via: '',
    logoAlt: `${CHURCH_FULL_NAME} logo`,
    from: CHURCH_FULL_NAME,
  };
}

// The one closing line every receipt ends with.
export function receiptClosing({ noun = 'payment', no = '', via = '' } = {}) {
  return `This acknowledges your ${noun} to ${CHURCH_FULL_NAME}${via}.${no ? ` Quote ${no} if you ask us about it.` : ''}`;
}

// A safe file name: "receipt-G-261204-7KQ4.png".
export const receiptFileName = (stem, no) => `${stem}-${String(no || 'receipt').replace(/[^\w-]+/g, '')}.png`;

// The small mark beside "Paid through".
export function methodMark({ method_name: name = '', method_category: category = '', card_last4: last4 = '' } = {}) {
  if (last4 || category === 'card') return /visa/i.test(name) ? 'visa' : 'card';
  if (category === 'bank') return 'bank';
  // "Cash", but not "GCash".
  if (category === 'cash' || /\bcash\b/i.test(name)) return 'cash';
  if (/\b(bank|bdo|bpi|metrobank|landbank|pnb|unionbank|security bank|rcbc|chinabank)\b/i.test(name)) return 'bank';
  return 'qr';
}

// ---- A gift's receipt ----
// g is lib/givingServer giftView(). A gift still waiting says "Gift received"
// until the treasurer confirms it.
export function giftReceipt(g, { byCard = false, qrSrc = '' } = {}) {
  const st = giftReceiptStatus(g.status);
  const confirmed = g.status === 'successful';
  const band = g.status === 'pending'
    ? (byCard
      ? { title: 'Your card payment is going through', text: 'This receipt shows it as confirmed once Stripe tells us - refresh in a minute.' }
      : { title: 'Waiting for the treasurer', text: 'Your gift is being matched with the church\'s account. You will be emailed when it is confirmed.' })
    : g.status === 'failed'
      ? { title: 'Not found in the church\'s account', text: `If you sent it, message us with the reference number below.${g.status_note ? ` ${g.status_note}` : ''}` }
      : g.status === 'refunded'
        ? { title: 'Given back to you', text: `This gift was refunded${g.refunded_at ? ` on ${receiptDate(g.refunded_at)}` : ''}.${g.status_note ? ` ${g.status_note}` : ''}` }
        : null;
  return {
    kind: confirmed ? 'Giving receipt' : 'Gift received',
    noun: 'gift',
    no: g.receipt_no,
    amount: receiptMoney(g.amount),
    purpose: g.campaign_title ? `${g.fund || 'Donation'} · ${g.campaign_title}` : (g.fund || 'Offering'),
    status: st.label,
    tone: st.tone,
    band,
    rows: [
      { label: 'Date', value: receiptWhen(g.given_at) },
      // The giver's own receipt names them, even when the jar does not.
      { label: 'Received from', value: g.donor_name || 'Anonymous' },
      {
        label: 'Paid through',
        value: g.card_last4
          ? (/card/i.test(g.method_name || '') ? `${g.method_name} ending ${g.card_last4}` : `${g.method_name || 'Card'} ending ${g.card_last4}`)
          : (g.method_name || 'Other'),
        mark: methodMark(g),
      },
      { label: 'Reference', value: g.reference_no || '—', mono: true },
    ],
    seal: 'qr',
    qrSrc,
    sealLabel: 'Scan to see it online',
  };
}
