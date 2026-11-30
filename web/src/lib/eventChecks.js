// Every rule the Create Event form keeps, in plain words.
//
// One place for the stepper (components/events/EventEditorParts), the inline
// messages under each field (app/dashboard/page.js) and Review's list, so the
// three can never disagree about what is wrong.
//
//   eventChecks({ form, hasImage, merch, events, editingId, now })
//     -> { [key]: { step, e?: 'error', w?: 'warning', fix?: { label, sessions?, patch? } } }
//
// An error stops Next and Publish. A warning is said, never enforced. `fix` is
// a one-tap correction the page applies: `sessions` goes through the page's
// withEventSessions (so event_date/end_date follow), `patch` is merged as is.
//
// Dates come from the form exactly as typed: 'YYYY-MM-DDTHH:mm' for the event
// and the registration window, 'YYYY-MM-DD' + 'HH:mm' for each session. They are
// wall-clock times (see lib/eventWhen), read here as local times.

export const EVENT_STEP_META = [
  { title: 'Basics', sub: 'Picture, name and who can join' },
  { title: 'When & where', sub: 'Days, times and venue' },
  { title: 'Registration', sub: 'Seats and deadlines' },
  { title: 'Pricing', sub: 'Fee and how people pay' },
  { title: 'Merchandise', sub: 'Optional items to sell' },
  { title: 'Review', sub: 'Joy checks it, you publish' },
];

const STEP_OF = {
  image: 0, title: 0, description: 0, allowedRoles: 0,
  eventDate: 1, endDate: 1, sessionEnd: 1, sessionOrder: 1, location: 1, loc_province: 1,
  maxParticipants: 2, registrationStartDate: 2, registrationDeadline: 2, contactNumber: 2,
  registrationFee: 3, earlyBirdPrice: 3, earlyBirdDeadline: 3, priceTiers: 3, addons: 3,
  paymentMethods: 3, onsitePrice: 3, refundPolicy: 3,
  merch: 4,
};
export const eventStepOf = (key) => STEP_OF[String(key).split('.')[0]] ?? 5;

export const EVENT_FIELD_LABELS = {
  image: 'Picture', title: 'Event name', description: 'Description', allowedRoles: 'Who can join',
  eventDate: 'Start', endDate: 'End', sessionEnd: 'Sessions', sessionOrder: 'Sessions', location: 'Venue', loc_province: 'Province',
  maxParticipants: 'Seats', registrationStartDate: 'Registration opens', registrationDeadline: 'Registration closes', contactNumber: 'Contact number',
  registrationFee: 'Fee', earlyBirdPrice: 'Early bird price', earlyBirdDeadline: 'Early bird ends', priceTiers: 'Age groups', addons: 'Add-ons',
  paymentMethods: 'Where people pay', onsitePrice: 'On-site price', refundPolicy: 'Refund policy',
  merch: 'Merchandise',
};

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 'YYYY-MM-DD' (+ 'HH:mm'), or 'YYYY-MM-DDTHH:mm', as a local Date.
export const wallDate = (day, time) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(day || ''));
  if (!m) return null;
  const t = /^(\d{2}):(\d{2})/.exec(String(time || ''));
  const h = t ? +t[1] : (m[4] != null ? +m[4] : 0);
  const mi = t ? +t[2] : (m[5] != null ? +m[5] : 0);
  return new Date(+m[1], +m[2] - 1, +m[3], h, mi);
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const shortDay = (d) => (d ? `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}` : '');
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const num = (v) => Number(String(v ?? '').replace(/,/g, '').trim());
const isNum = (v) => /^\d+(\.\d{1,2})?$/.test(String(v ?? '').replace(/,/g, '').trim());
const digits = (s) => String(s || '').replace(/[\s()-]/g, '');
// A Philippine mobile (0917…, +63917…) or a landline (032 255 1234, 255 1234).
export const isPhoneNumber = (s) => /^(09\d{9}|\+?639\d{9}|0\d{8,10}|\d{7,8})$/.test(digits(s));

// Another event on that day (not this one, not over).
export function eventOnDay(events, day, editingId, now = new Date()) {
  return (events || []).find((e) => {
    if (!e || e.id === editingId || !e.event_date) return false;
    const end = wallDate(e.end_date || e.event_date);
    if (end && end < now) return false;
    const s = String(e.event_date).slice(0, 10);
    const z = String(e.end_date || e.event_date).slice(0, 10);
    return day >= s && day <= z;
  }) || null;
}
export function nextFreeDay(events, day, editingId, now = new Date()) {
  let d = wallDate(day);
  for (let i = 0; i < 60 && d; i++) {
    d = addDays(d, 1);
    if (!eventOnDay(events, isoDay(d), editingId, now)) return isoDay(d);
  }
  return day;
}

export function eventChecks({ form, hasImage = false, merch = [], events = [], editingId = null, now = new Date() }) {
  const f = form || {};
  const r = {};
  const E = (k, e) => { if (!r[k] || !r[k].e) r[k] = { step: eventStepOf(k), e }; };
  const W = (k, w, fix) => { if (!r[k]) r[k] = { step: eventStepOf(k), w, fix }; };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // ---- Basics ----
  if (!hasImage) E('image', 'Add a picture. It is the first thing people see on the homepage.');
  const t = String(f.title || '').trim();
  if (!t) E('title', 'Give the event a name.');
  else if (t.length < 5) E('title', 'A little longer, please: at least 5 letters.');
  else if (t.length > 100) E('title', `Keep it under 100 letters (${t.length} now).`);
  else {
    if (t === t.toUpperCase() && /[A-Z]{4}/.test(t)) {
      W('title', 'ALL CAPS reads like shouting on phones.', { label: 'Fix the capitals', patch: { title: t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) } });
    }
    const same = (events || []).find((e) => e.id !== editingId && String(e.title || '').trim().toLowerCase() === t.toLowerCase()
      && !(wallDate(e.end_date || e.event_date) < now));
    if (same) W('title', `“${same.title}” is already on the list. Is this a different event?`);
  }
  const d = String(f.description || '').trim();
  if (!d) E('description', 'Tell people what it is, who it is for and what to bring.');
  else if (d.length < 20) E('description', `Say a bit more: at least 20 letters (${d.length} now).`);
  else if (d.length > 5000) E('description', 'Keep it under 5,000 letters.');
  if (f.audience === 'specific' && !(f.allowedRoles || []).length) E('allowedRoles', 'Pick at least one role, or choose All roles.');

  // ---- When & where ----
  const sessions = Array.isArray(f.sessions) && f.sessions.length ? f.sessions : [];
  const s0 = sessions[0] || {};
  const start = s0.startDate ? wallDate(s0.startDate, s0.startTime) : wallDate(f.eventDate);
  if (!start) E('eventDate', 'Pick the day and time it starts.');
  else if (!editingId && wallDate(s0.startDate || f.eventDate) < today) E('eventDate', 'That date has passed. Pick today or later.');
  if (f.eventDate && f.endDate && wallDate(f.endDate) < wallDate(f.eventDate)) E('endDate', 'It ends before it starts. Check the end date and time.');
  else if (f.eventDate && f.endDate && wallDate(f.endDate) - wallDate(f.eventDate) > 31 * 864e5) W('endDate', 'That is longer than a month. Is the end date right?');
  const noEnd = sessions.findIndex((x) => x.startDate && (!x.endDate || !x.endTime));
  if (noEnd >= 0) E('sessionEnd', sessions.length > 1 ? `Session ${noEnd + 1} needs an end date and time.` : 'Add when it ends: an end date and time.');
  let prevEnd = null;
  sessions.forEach((x, i) => {
    const a = x.startDate ? wallDate(x.startDate, x.startTime) : null;
    const b = x.endDate ? wallDate(x.endDate, x.endTime) : null;
    if (a && b && x.endTime && b <= a && !r.sessionOrder) E('sessionOrder', `${sessions.length > 1 ? `Session ${i + 1}` : 'It'} ends before it starts.`);
    if (i > 0 && a && prevEnd && a < prevEnd && !r.sessionOrder) E('sessionOrder', `Session ${i + 1} starts before session ${i} ends.`);
    if (b) prevEnd = b;
  });
  if (start && !r.eventDate) {
    if (s0.startTime === '00:00' || (!s0.startTime && /T00:00/.test(f.eventDate || ''))) {
      W('eventDate', 'It starts at 12:00 AM, which is midnight. Did you mean noon?', {
        label: 'Make it 12:00 PM',
        sessions: sessions.length ? sessions.map((x, i) => (i === 0 ? { ...x, startTime: '12:00' } : x)) : null,
      });
    } else {
      const day = isoDay(start);
      const clash = eventOnDay(events, day, editingId, now);
      if (clash) {
        const free = nextFreeDay(events, day, editingId, now);
        const shift = Math.round((wallDate(free) - wallDate(day)) / 864e5);
        const move = (v) => (v ? isoDay(addDays(wallDate(v), shift)) : v);
        W('eventDate', `${shortDay(start)} is the same day as ${clash.title}${clash.location ? ` at ${clash.location}` : ''}.`, {
          label: `Move to ${shortDay(wallDate(free))}`,
          sessions: sessions.length ? sessions.map((x) => ({ ...x, startDate: move(x.startDate), endDate: move(x.endDate) })) : null,
        });
      }
    }
  }
  if (!String(f.location || '').trim() && !String(f.loc_city || '').trim()) E('location', 'Where is it? Add the venue, or pin it on the map.');
  if (!String(f.loc_province || '').trim()) W('loc_province', 'Add the province so people can find it by place.');

  // ---- Registration ----
  if (f.registrationRequired) {
    const c = String(f.maxParticipants ?? '').trim();
    if (!c) E('maxParticipants', 'How many people can come?');
    else if (!/^\d+$/.test(c) || +c < 1) E('maxParticipants', 'Use a whole number, like 150.');
    else if (+c > 10000) E('maxParticipants', 'That is more than 10,000 seats. Check the number.');
    const ro = wallDate(f.registrationStartDate);
    const rc = wallDate(f.registrationDeadline);
    if (!ro) E('registrationStartDate', 'When can people start registering?');
    if (!rc) E('registrationDeadline', 'When does registration close?');
    else if (ro && rc < ro) E('registrationDeadline', 'Registration closes before it opens.');
    else if (start && rc > start) E('registrationDeadline', `It closes after the event starts (${shortDay(start)}).`);
    else if (start && isoDay(rc) === isoDay(start)) W('registrationDeadline', 'Closing on the day leaves no time to plan food and seats.');
  }
  // The field takes digits only, 11 at most: a mobile number people can tap to call.
  if (String(f.contactNumber || '').trim() && !/^09\d{9}$/.test(digits(f.contactNumber))) E('contactNumber', 'Use an 11-digit mobile number starting with 09, like 09175550142.');

  // ---- Pricing ----
  const tiers = (f.priceTiers || []).filter((x) => String(x.label || '').trim() || String(x.fee ?? '').trim());
  if (f.hasFee) {
    const fee = String(f.registrationFee ?? '').trim();
    if (!tiers.length) {
      if (!fee) E('registrationFee', 'Add the fee, or switch the fee off.');
      else if (!isNum(fee) || num(fee) <= 0) E('registrationFee', 'Use numbers only, like 300.');
      else if (num(fee) > 100000) E('registrationFee', 'That is more than ₱100,000. Check the amount.');
    }
    const eb = String(f.earlyBirdPrice ?? '').trim();
    if (eb) {
      if (!isNum(eb)) E('earlyBirdPrice', 'Use numbers only, like 250.');
      else if (isNum(fee) && num(eb) >= num(fee)) E('earlyBirdPrice', `The early bird price should be less than ₱${num(fee)}.`);
      if (!f.earlyBirdDeadline) E('earlyBirdDeadline', 'When does the early bird price end?');
      else if (f.registrationDeadline && wallDate(f.earlyBirdDeadline) > wallDate(f.registrationDeadline)) E('earlyBirdDeadline', 'It ends after registration closes.');
    }
    const badTier = (f.priceTiers || []).findIndex((x) => (String(x.label || '').trim() || String(x.fee ?? '').trim())
      && (!String(x.label || '').trim() || (String(x.fee ?? '').trim() && !isNum(x.fee))));
    if (badTier >= 0) E('priceTiers', `Age group ${badTier + 1} needs a name and a price in numbers.`);
    if (!(f.paymentMethodIds || []).length && !f.allowOnsitePayment) E('paymentMethods', 'Choose where people can pay.');
    if (!String(f.refundPolicy || '').trim()) W('refundPolicy', 'No refund policy yet. People ask about it.');
  }
  const badAddon = (f.addons || []).findIndex((a) => !String(a.question || '').trim() || (String(a.fee ?? '').trim() && !isNum(a.fee)));
  if (badAddon >= 0) E('addons', `Add-on ${badAddon + 1} needs a question and a price in numbers.`);
  if (f.allowOnsitePayment) {
    const op = String(f.onsitePrice ?? '').trim();
    if (!op) E('onsitePrice', 'Add the price for people who pay at the venue.');
    else if (!isNum(op)) E('onsitePrice', 'Use numbers only, like 350.');
  }

  // ---- Merchandise ----
  const badItem = (merch || []).findIndex((m) => !String(m.name || '').trim());
  if (badItem >= 0) E('merch', `Item ${badItem + 1} needs a name.`);

  return r;
}

// The errors and warnings of one step, errors first.
export const checksForStep = (r, step) => Object.entries(r || {}).filter(([, v]) => v.step === step)
  .sort((a, b) => (a[1].e ? 0 : 1) - (b[1].e ? 0 : 1));
export const errorCount = (r, step) => Object.values(r || {}).filter((v) => v.e && (step == null || v.step === step)).length;
