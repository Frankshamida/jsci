// Church services: Book a Pastor - the rules both sides share (browser and
// server). No React, no database.
//
//   the services       lib/churchServicesData (40, in 7 groups)
//   prices             what a card and the booking page say about money
//   who may book       guests and members / members only / staff only
//   statuses           a booking from request to done
//   church time        everything is in the Philippines (UTC+8, no DST)
//   availability       a pastor's usual week, the days they marked, time away,
//                      and the open times left once bookings and church
//                      services are taken out
//
// The server (lib/bookingsServer) repeats every check that matters; what is
// here only lets the pages show the same answer before they ask.

import { SERVICE_CATEGORIES } from '@/lib/churchServicesData';
import { getUserRoles, splitSubRole, LEAD_POSITIONS } from '@/lib/permissions';

// ---------------------------------------------------------------- services

export const CATEGORIES = SERVICE_CATEGORIES;
export const ALL_SERVICES = CATEGORIES.flatMap((c) => c.services.map((s) => ({ ...s, category: c.key, categoryName: c.name })));
export const serviceBySlug = (slug) => ALL_SERVICES.find((s) => s.slug === String(slug || '')) || null;
export const categoryOf = (key) => CATEGORIES.find((c) => c.key === key) || null;

const COUNSELING = [
  'Sessions with a pastor, at the church or online',
  'Guidance from the Bible for what you are going through',
  'Prayer at every session',
];
const INCLUDED_BY_SERVICE = {
  'wedding-ceremony': [
    'A pastor leads the ceremony, the message and the vows',
    'A meeting with the pastor before the wedding to plan the program',
    'A rehearsal the day before, if you want one',
    'Help with the church side of your marriage papers',
  ],
  'marriage-renewal-renewal-of-vows': [
    'A pastor leads the renewal of vows and gives a short message',
    'A meeting with the pastor before the day to plan the program',
    'Prayer over your marriage and your family',
  ],
  'engagement-prayer-and-blessing': [
    'A pastor prays over the couple and both families',
    'A short word from Scripture for your new season',
  ],
  'pre-marital-counseling': [
    'Sessions with a pastor that prepare you for marriage',
    'Guidance from the Bible on love, roles, money and family',
    'Prayer at every session',
  ],
  'pastoral-counseling': COUNSELING,
  'bereavement-pastoral-care': ['A pastor visits, calls or meets with the family', 'Comfort and prayer in your loss', 'Follow-up from the same pastor'],
};
const INCLUDED_BY_CATEGORY = {
  wedding: ['A pastor leads the service and the prayers', 'Time to plan it with the pastor before the day'],
  family: ['A pastor leads the prayer and a short message', 'Prayer over each person in the family', 'Time to plan it with the pastor before the day'],
  spiritual: ['A pastor leads it and prays with you', 'A short word from Scripture', 'Follow-up from the same pastor, if you want it'],
  memorial: ['A pastor leads the service, the message and the prayers', 'A visit or call to plan the program with the family', 'Comfort and prayer for the family'],
  occasions: ['A pastor leads the thanksgiving and the prayer', 'A short message for the occasion', 'Time to plan it with the pastor before the day'],
  ministry: ['A pastor leads the service and the prayer of dedication', 'Planned with the church office and the ministry heads'],
  isom: ['Time with a pastor at the church', 'Answers about classes, schedule and your calling', 'Prayer before you go'],
};
export const includedFor = (s) => INCLUDED_BY_SERVICE[s?.slug] || INCLUDED_BY_CATEGORY[s?.category] || [];

// ---------------------------------------------------------------- money

export const peso = (n) => `₱${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
export const PRICE_TYPES = {
  range: { label: 'Price range', cls: 'range' },
  love: { label: 'Love offering', cls: 'love' },
  free: { label: 'Free', cls: 'free' },
};

/** The big price block on a card: { label, main, sub }. */
export function priceBlock(s) {
  if (!s) return { label: '', main: '', sub: '' };
  if (s.price === 'free') return { label: 'FREE', main: 'Nothing to pay', sub: '' };
  if (s.price === 'love') {
    const p = s.prices[0] || {};
    return { label: 'LOVE OFFERING', main: 'Give as you wish', sub: p.max ? `Suggested: free up to ${peso(p.max)}${p.per ? ` ${p.per}` : ''}` : '' };
  }
  const [a, b] = s.prices;
  const line = (p) => `${peso(p.min)}–${peso(p.max)}${p.label ? ` ${p.label.replace(/^At/, 'at')}` : ''}`;
  return { label: 'SUGGESTED PRICE', main: a ? line(a) : '', sub: b ? line(b) : '' };
}

/** The short price in a list row. */
export function priceShort(s) {
  if (!s) return '';
  if (s.access === 'staff') return 'Booked by staff';
  if (s.price === 'free') return 'Free';
  if (s.price === 'love') return s.access === 'members' ? 'Members · love offering' : 'Love offering';
  const p = s.prices[0];
  return p ? `${peso(p.min)}–${peso(p.max)}` : '';
}

/** The suggested range for where it is held, for the pastor's amount box. */
export function suggestedFor(s, venueKind) {
  if (!s || s.price !== 'range' || !s.prices.length) return null;
  const want = venueKind === 'venue' ? 'At your venue' : 'At the church';
  const p = s.prices.find((x) => x.label === want) || s.prices[0];
  return { min: p.min, max: p.max, label: p.label ? p.label.toLowerCase().replace(/^at /, 'at ') : '' };
}

// ---------------------------------------------------------------- who may book

export const ACCESS_LABELS = { all: 'Guests and members', members: 'Members only', staff: 'Staff only' };

const STAFF_ROLES = ['Pastor', 'Admin', 'Super Admin'];
export const isPastorUser = (u) => getUserRoles(u || {}).includes('Pastor');
export const isOfficeUser = (u) => getUserRoles(u || {}).some((r) => r === 'Admin' || r === 'Super Admin');

/** null when this account may book the service, else the reason in words. */
export function bookingBlocked(service, user) {
  if (!service) return 'That service was not found.';
  if (!user) return 'Please sign in to book.';
  const roles = getUserRoles(user);
  if (service.access === 'members' && roles.every((r) => r === 'Guest')) {
    return 'This service is for church members. Ask the church office about becoming a member.';
  }
  if (service.access === 'staff') {
    const staff = roles.some((r) => STAFF_ROLES.includes(r))
      || splitSubRole(user.sub_role).some((t) => LEAD_POSITIONS.includes(t));
    if (!staff) return 'Church staff book this service from their dashboard.';
  }
  return null;
}

// ---------------------------------------------------------------- statuses

export const ACTIVE_STATUSES = ['pending', 'new_time', 'awaiting_payment', 'confirmed'];
export const STATUS = {
  pending: { label: 'Waiting for the pastor', pastor: 'Waiting for you', tone: 'wait' },
  new_time: { label: 'New time suggested', pastor: 'New time sent', tone: 'newtime' },
  awaiting_payment: { label: 'Pay to confirm', pastor: 'Awaiting payment', tone: 'pay' },
  confirmed: { label: 'Confirmed', pastor: 'Confirmed', tone: 'ok' },
  completed: { label: 'Done', pastor: 'Done', tone: 'done' },
  declined: { label: 'Declined', pastor: 'Declined', tone: 'off' },
  cancelled: { label: 'Cancelled', pastor: 'Cancelled', tone: 'off' },
};
/** Sent to the pastors free then, and nobody has taken it yet. */
export const isOpenRequest = (b) => b?.status === 'pending' && !b?.pastorId;
export const statusLabel = (b, side = 'requester') => {
  const s = STATUS[b?.status] || STATUS.pending;
  if (isOpenRequest(b)) {
    if (b?.needsReassign) return side === 'pastor' ? 'Needs a pastor' : 'The church office is finding a pastor';
    return side === 'pastor' ? 'Open request' : 'Waiting for a pastor';
  }
  if (b?.status === 'awaiting_payment' && b?.paymentStatus === 'review') return side === 'pastor' ? 'Receipt being checked' : 'Checking your receipt';
  return side === 'pastor' ? s.pastor : s.label;
};

export const GIVE_KINDS = {
  amount: { title: 'Amount', text: 'They pay a set amount before the date' },
  love: { title: 'Love offering', text: 'A gift of thanks for you. They give what they wish' },
  donation: { title: 'Donation', text: 'Goes to the church and is recorded in Giving' },
  free: { title: 'Free', text: 'Nothing to pay' },
};
export function giveLabel(b) {
  if (!b?.giveKind) return 'You decide';
  if (b.giveKind === 'amount') {
    const paid = b.paymentStatus === 'paid';
    return `${peso(b.amount)} · ${paid ? 'paid' : 'unpaid'}`;
  }
  return GIVE_KINDS[b.giveKind]?.title || '';
}

export const PAY_WAYS = {
  // GCash, Maya or QR Ph on HitPay's page (lib/bookingsHitpay): shown only
  // when HitPay is switched on.
  wallet: { title: 'GCash, Maya or QR Ph', text: 'Pay in your app. Confirmed right away.' },
  card: { title: 'Card', text: 'Visa or Mastercard. Confirmed right away.' },
  qr: { title: 'GCash or bank QR', text: 'Upload your receipt. The office checks it.' },
  office: { title: 'At the church office', text: 'Cash. The office records it for you.' },
};

// ---------------------------------------------------------------- church time

const PH = 8 * 3600e3;
const pad = (n) => String(n).padStart(2, '0');
export const DOW_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
export const isHm = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const ymdParts = (ymd) => String(ymd).split('-').map(Number);

/** { ymd, hm, dow, minutes } of an instant, on the church's clock. */
export function phParts(when) {
  const d = new Date(new Date(when).getTime() + PH);
  return {
    ymd: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hm: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    dow: d.getUTCDay(),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}
export const todayYmd = (now = Date.now()) => phParts(now).ymd;
/** The instant of a church-clock date and HH:MM. */
export function phInstant(ymd, hm = '00:00') {
  const [y, m, d] = ymdParts(ymd);
  const [h, mi] = String(hm).split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h || 0, mi || 0) - PH);
}
export const hmToMin = (hm) => { const [h, m] = String(hm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const minToHm = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
export function addDays(ymd, n) {
  const [y, m, d] = ymdParts(ymd);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
export const dowOf = (ymd) => { const [y, m, d] = ymdParts(ymd); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export const daysBetween = (a, b) => Math.round((phInstant(b).getTime() - phInstant(a).getTime()) / 86400e3);
export function addMonths(ymd, n) {
  const [y, m, d] = ymdParts(ymd);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
}

/** "2:00 PM" */
export function timeLabel(hm) {
  const [h, m] = String(hm || '').split(':').map(Number);
  if (Number.isNaN(h)) return '';
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${pad(m || 0)} ${ap}`;
}
/** "1–5 PM", "8 AM–12 PM", "9:30 AM–5 PM" */
export function rangeLabel(from, to) {
  const part = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}${m ? `:${pad(m)}` : ''}`; };
  const ap = (hm) => (Number(hm.split(':')[0]) >= 12 ? 'PM' : 'AM');
  if (!isHm(from) || !isHm(to)) return '';
  return ap(from) === ap(to) ? `${part(from)}–${part(to)} ${ap(to)}` : `${part(from)} ${ap(from)}–${part(to)} ${ap(to)}`;
}
/** "Sat, Jan 16, 2027" */
export function dayLabel(ymd, { year = true, weekday = 'short' } = {}) {
  if (!isYmd(ymd)) return '';
  const [y, m, d] = ymdParts(ymd);
  const wd = weekday ? `${weekday === 'long' ? DOW_NAMES[dowOf(ymd)] : DOW_NAMES[dowOf(ymd)].slice(0, 3)}, ` : '';
  return `${wd}${MONTHS[m - 1].slice(0, 3)} ${d}${year ? `, ${y}` : ''}`;
}
export const monthLabel = (ym) => { const [y, m] = String(ym).split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
export const monthName = (ym) => MONTHS[Number(String(ym).split('-')[1]) - 1];
/** "Sat, Jan 16, 2027 · 2:00 PM" for an instant. */
export function whenLabel(iso, opts) {
  if (!iso) return '';
  const p = phParts(iso);
  return `${dayLabel(p.ymd, opts)} · ${timeLabel(p.hm)}`;
}
/** "Dec 4 · 3:55 PM" for a notice. */
export function shortStamp(iso) {
  if (!iso) return '';
  const p = phParts(iso);
  return `${dayLabel(p.ymd, { year: false, weekday: false })} · ${timeLabel(p.hm)}`;
}

/** The days of a month view: 5 or 6 weeks, Sunday first. */
export function monthCells(ym) {
  const first = `${ym}-01`;
  const lead = dowOf(first);
  const [y, m] = String(ym).split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const n = i - lead + 1;
    return n >= 1 && n <= days ? { ymd: `${ym}-${pad(n)}`, n } : null;
  });
}

// ---------------------------------------------------------------- availability

export const DEFAULT_WEEKLY = {
  0: { s: 'some', from: '13:00', to: '17:00' },
  1: { s: 'off' },
  2: { s: 'open', from: '09:00', to: '17:00' },
  3: { s: 'open', from: '09:00', to: '17:00' },
  4: { s: 'open', from: '09:00', to: '17:00' },
  5: { s: 'open', from: '09:00', to: '17:00' },
  6: { s: 'open', from: '08:00', to: '18:00' },
};
export const DEFAULT_RULES = { windowMonths: 6, noticeDays: 3, maxPerDay: 3, bufferMin: 60 };
export const RULE_CHOICES = {
  windowMonths: [[3, '3 months'], [6, '6 months'], [12, '1 year']],
  noticeDays: [[1, '1 day before'], [3, '3 days before'], [7, '1 week before']],
  maxPerDay: [[2, '2'], [3, '3'], [4, '4']],
  bufferMin: [[30, '30 minutes'], [60, '1 hour'], [120, '2 hours']],
};

/** A pastor's saved week and rules, with the defaults filled in. */
export function normalizeWeekly(weekly) {
  const out = {};
  for (let d = 0; d < 7; d += 1) {
    const w = (weekly && (weekly[d] || weekly[String(d)])) || DEFAULT_WEEKLY[d];
    const s = ['open', 'some', 'off'].includes(w.s) ? w.s : DEFAULT_WEEKLY[d].s;
    out[d] = s === 'off' ? { s } : {
      s,
      from: isHm(w.from) ? w.from : (DEFAULT_WEEKLY[d].from || '09:00'),
      to: isHm(w.to) ? w.to : (DEFAULT_WEEKLY[d].to || '17:00'),
    };
  }
  return out;
}
export function normalizeRules(rules) {
  const r = { ...DEFAULT_RULES };
  Object.keys(RULE_CHOICES).forEach((k) => {
    const v = Number(rules?.[k]);
    if (RULE_CHOICES[k].some(([x]) => x === v)) r[k] = v;
  });
  return r;
}

/** How one day stands: { s: 'open'|'some'|'off', from, to, why: 'week'|'day'|'away' }. */
export function dayPlan(ymd, { weekly, days = {}, away = [] }) {
  const w = normalizeWeekly(weekly);
  if (away.some((a) => a.start <= ymd && ymd <= a.end)) return { s: 'off', why: 'away' };
  const own = days[ymd];
  const usual = w[dowOf(ymd)];
  if (own) {
    if (own.s === 'off') return { s: 'off', why: 'day' };
    const from = isHm(own.from) ? own.from : (usual.from || '09:00');
    const to = isHm(own.to) ? own.to : (usual.to || '17:00');
    return { s: own.s, from, to, why: 'day' };
  }
  return { ...usual, why: 'week' };
}

// The church's own gatherings, which pastors keep free (lib/serviceTimes has
// the same three for the website). `blocks`: whether bookings may overlap.
export const CHURCH_SERVICES = [
  { dow: 0, from: '09:00', minutes: 150, name: 'Sunday Worship', blocks: true },
  { dow: 5, from: '19:00', minutes: 120, name: 'Bible Study', blocks: true },
  { dow: 6, from: '14:00', minutes: 120, name: 'Youth Fellowship', blocks: false },
];

/**
 * The start times left on a day for a booking of `minutes`.
 *   plan       dayPlan()
 *   taken      [{ start: minutes after midnight, minutes }] - the pastor's
 *              bookings that day that hold time
 *   rules      normalizeRules()
 * -> [{ hm, ok }]; empty when the day is off or outside the booking window.
 */
export function daySlots(ymd, plan, taken, minutes, rules, now = Date.now()) {
  if (!plan || plan.s === 'off') return [];
  const today = todayYmd(now);
  if (daysBetween(today, ymd) < rules.noticeDays) return [];
  if (ymd > addMonths(today, rules.windowMonths)) return [];
  const from = hmToMin(plan.from);
  const to = hmToMin(plan.to);
  const full = taken.length >= rules.maxPerDay;
  const dow = dowOf(ymd);
  const church = CHURCH_SERVICES.filter((c) => c.blocks && c.dow === dow).map((c) => ({ start: hmToMin(c.from), minutes: c.minutes }));
  const out = [];
  for (let t = Math.ceil(from / 60) * 60; t + minutes <= to; t += 60) {
    const clash = (b, gap) => t < b.start + b.minutes + gap && b.start < t + minutes + gap;
    const ok = !full && !taken.some((b) => clash(b, rules.bufferMin)) && !church.some((c) => clash(c, 0));
    out.push({ hm: minToHm(t), ok });
  }
  return out;
}

export const BOOKING_LIMITS = { note: 1000, field: 400, long: 2000, place: 200, phone: 40, reason: 500 };
