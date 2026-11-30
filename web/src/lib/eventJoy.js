// Joy helping with Create Event. Client-safe: no keys, no database.
//
//   eventStats(events, now)          what the church's own past events say:
//                                    venues used, the usual fee, how many came
//   parseIdea(text, now, events)     a one-line idea read without the AI - the
//                                    fallback when the AI is off or fails, and
//                                    the base the AI's answer is laid over
//   draftFromIdea(idea, ctx)         that idea as a form patch: sessions,
//                                    venue, seats, registration window, fee...
//   suggestionsFor(key, form, ctx)   the choices behind each field's Suggest
//   describeEvent / titleIdeas       the words, when the AI is not used
//
// Nothing here touches payment accounts: those come from Mode of Payment and
// Joy never types them.

import { PH_CITY_PROVINCE, PH_PROVINCES } from '@/lib/phPlaces';
import { eventOnDay, isoDay, nextFreeDay, shortDay, wallDate } from '@/lib/eventChecks';

const pad = (n) => String(n).padStart(2, '0');
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMW = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
export const plusHours = (hm, h) => {
  const [H, M] = String(hm || '09:00').split(':').map(Number);
  const t = Math.min(H * 60 + M + h * 60, 23 * 60 + 30);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};
export const fmtTime = (hm) => {
  const m = /^(\d{2}):(\d{2})/.exec(hm || ''); if (!m) return '';
  let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${m[2]} ${ap}`;
};

export const EVENT_KINDS = [
  { key: 'camp', re: /camp|retreat/i, name: 'Camp', theme: ['Rooted', 'Ignite', 'Overflow'], hue: 150, start: '13:00', hours: 4, span: true, endLast: '12:00', one: 'a day of worship, small groups and outdoor games', many: 'worship, small groups and outdoor games', bring: 'Bring your Bible, a water bottle, toiletries and clothes for outdoor games.', cap: 150, merch: true },
  { key: 'outreach', re: /outreach|feeding|mission|relief|medical/i, name: 'Outreach', theme: ['Hope for Every Home', 'Love in Action', 'Light the City'], hue: 22, start: '08:00', hours: 4, one: 'a morning of food packs, carols and prayer with families in our community', many: 'serving families in our community', bring: 'Wear comfortable clothes. Water and snacks are ready for volunteers.', cap: 60 },
  { key: 'worship', re: /worship night|concert|praise night|night of worship/i, name: 'Worship Night', theme: ['Overflow', 'Heaven Come', 'Alive'], hue: 265, start: '18:00', hours: 3, one: 'a night of worship and prayer', many: 'worship and prayer', bring: '', cap: 200 },
  { key: 'conference', re: /conference|summit|seminar|training|workshop|crusade|revival/i, name: 'Conference', theme: ['Equipped', 'Built to Last', 'Kingdom First'], hue: 205, start: '08:00', hours: 9, one: 'a day of teaching, worship and ministry', many: 'teaching, worship and ministry', bring: 'Bring your Bible and a notebook.', cap: 250, merch: true },
  { key: 'couples', re: /couples?|marriage|valentine/i, name: 'Couples Night', theme: ['Better Together', 'Love Never Fails', 'Two Become One'], hue: 340, start: '18:00', hours: 3, one: 'an evening of dinner, games and encouragement for couples', many: 'rest, talks and time together for couples', bring: 'Dress code: smart casual.', cap: 40 },
  { key: 'prayer', re: /prayer|fasting/i, name: 'Prayer & Fasting', theme: ['Seek First', 'Ask, Seek, Knock', 'Return'], hue: 45, start: '18:00', hours: 2, one: 'an evening of prayer as one church', many: 'prayer and fasting as one church', bring: '', cap: 0 },
  { key: 'christmas', re: /christmas|carol/i, name: 'Christmas Celebration', theme: ['Joy to the World', 'Emmanuel', 'Silent Night'], hue: 0, start: '18:00', hours: 3, one: 'carols, a Christmas message and fellowship', many: 'carols and Christmas celebration', bring: '', cap: 300 },
];
export const DEFAULT_KIND = { key: 'fellowship', name: 'Fellowship', theme: ['Better Together', 'Family Day', 'One Church'], hue: 35, start: '09:00', hours: 3, one: 'a time of food, games and worship as one church family', many: 'food, games and worship as one church family', bring: '', cap: 120 };
export const kindByKey = (key) => EVENT_KINDS.find((k) => k.key === key) || DEFAULT_KIND;
export const kindOfText = (text) => EVENT_KINDS.find((k) => k.re.test(String(text || ''))) || DEFAULT_KIND;

export const EVENT_GROUPS = [
  { key: 'youngadults', re: /young adults/i, name: 'Young Adults', who: 'young adults' },
  { key: 'youth', re: /\byouth|\bteens?\b/i, name: 'Youth', who: 'teens and young people' },
  { key: 'kids', re: /\bkids|\bchildren/i, name: 'Kids', who: 'children and their parents' },
  { key: 'women', re: /\bwomen|\bladies/i, name: 'Women’s', who: 'women of every age' },
];
export const groupByKey = (key) => EVENT_GROUPS.find((g) => g.key === key) || null;

// The form's fields Joy fills, in the groups a person keeps or undoes together
// (a venue is its name, city and province), and the step each group is on.
export const JOY_FIELD_GROUPS = {
  title: ['title'], description: ['description'], audience: ['audience', 'allowedRoles'],
  sessions: ['sessions'], location: ['location', 'loc_city', 'loc_province'],
  maxParticipants: ['maxParticipants'], regWindow: ['registrationStartDate', 'registrationDeadline', 'registrationRequired'],
  fee: ['hasFee', 'registrationFee'], earlyBird: ['earlyBirdPrice', 'earlyBirdDeadline'],
  paymentInstructions: ['paymentInstructions'], refundPolicy: ['refundPolicy'], addons: ['addons'],
};
export const JOY_GROUP_STEP = { image: 0, title: 0, description: 0, audience: 0, sessions: 1, location: 1, maxParticipants: 2, regWindow: 2, fee: 3, earlyBird: 3, paymentInstructions: 3, refundPolicy: 3, addons: 3, merch: 4 };
export const joyGroupOf = (field) => Object.keys(JOY_FIELD_GROUPS).find((g) => JOY_FIELD_GROUPS[g].includes(field)) || field;

export const PAYMENT_NOTE = 'Pay through one of the channels below and upload the screenshot when you register, or pay at the church office. We confirm every payment within a day.';
export const refundTemplate = (deadlineLabel) => `Full refund if you cancel ${deadlineLabel ? `by ${deadlineLabel}` : 'before registration closes'}. After that we can give your slot to someone else, but we cannot refund it.`;
export const MERCH_IDEAS = ['Event T-shirt', 'Lanyard and ID', 'Tote bag', 'Cap'];

// ---- What past events say ----
export function eventStats(events = [], now = new Date()) {
  const list = (events || []).filter((e) => e && e.event_date);
  const byDate = list.slice().sort((a, b) => String(b.event_date).localeCompare(String(a.event_date)));
  const venues = [];
  byDate.forEach((e) => {
    const v = String(e.location || '').trim(); if (!v) return;
    if (venues.some((x) => x.venue.toLowerCase() === v.toLowerCase())) return;
    venues.push({ venue: v, city: e.loc_city || '', province: e.loc_province || '' });
  });
  const fees = {};
  list.forEach((e) => { const f = Number(e.registration_fee); if (e.has_fee && f > 0) fees[f] = (fees[f] || 0) + 1; });
  const usualFee = Number(Object.entries(fees).sort((a, b) => b[1] - a[1])[0]?.[0]) || 300;
  const done = byDate.filter((e) => wallDate(e.end_date || e.event_date) < now && e.max_participants > 0 && e.registered_count != null).slice(0, 3);
  const avgRegs = done.length ? Math.round(done.reduce((s, e) => s + (e.registered_count || 0), 0) / done.length) : null;
  const fill = done.length ? Math.round((done.reduce((s, e) => s + Math.min(1, (e.registered_count || 0) / e.max_participants), 0) / done.length) * 100) : null;
  const evening = {};
  list.forEach((e) => { const m = /T(\d{2}:\d{2})/.exec(e.event_date); if (m && +m[1].slice(0, 2) >= 16) evening[m[1]] = (evening[m[1]] || 0) + 1; });
  const eveningStart = Object.entries(evening).sort((a, b) => b[1] - a[1])[0]?.[0] || '18:00';
  const merch = [];
  list.forEach((e) => (e.merch_items || []).forEach((m) => { const n = String(m?.name || '').trim(); if (n && !merch.includes(n)) merch.push(n); }));
  const withMerch = list.filter((e) => (e.merch_items || []).length).length;
  return { venues: venues.slice(0, 4), usualFee, avgRegs, fill, doneCount: done.length, eveningStart, merch, withMerch, total: list.length };
}

// ---- Reading an idea without the AI ----
const DATE_RE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:\s*(?:-|–|to)\s*(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(\d{1,2}))?/i;
const VENUE_RE = /\b(?:at|sa)\s+(?:the\s+)?([^,.;]+?)(?=\s*(?:,|\.|;|\bin\b|\bfor\b|\bages?\b|\bwith\b|$))/i;
const capWords = (s) => String(s || '').replace(/\b\w/g, (c) => c.toUpperCase());

export function parseIdea(text, now = new Date(), events = []) {
  const t = String(text || '');
  const kind = kindOfText(t); const group = EVENT_GROUPS.find((g) => g.re.test(t)) || null;
  const out = { kind: kind.key, group: group ? group.key : null, guessedDate: false };
  const m = t.match(DATE_RE);
  let A; let B;
  if (m) {
    const mi = MON.indexOf(m[1].slice(0, 3).toLowerCase()); const d1 = +m[2];
    const mi2 = m[3] ? MON.indexOf(m[3].slice(0, 3).toLowerCase()) : mi; const d2 = m[4] ? +m[4] : d1;
    const yr = t.match(/\b(20\d\d)\b/); let y = yr ? +yr[1] : now.getFullYear();
    A = new Date(y, mi, d1);
    if (!yr && A < new Date(now.getFullYear(), now.getMonth(), now.getDate())) { y += 1; A = new Date(y, mi, d1); }
    B = new Date(mi2 < mi ? y + 1 : y, mi2, d2); if (B < A) B = new Date(A);
  } else {
    let a = addDays(now, 21); while (a.getDay() !== 6) a = addDays(a, 1);
    if (eventOnDay(events, isoDay(a))) a = wallDate(nextFreeDay(events, isoDay(a)));
    A = a; B = new Date(a); out.guessedDate = true;
  }
  out.startDate = isoDay(A); out.endDate = isoDay(B);
  const tm = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (tm) { let h = (+tm[1]) % 12; if (/pm/i.test(tm[3])) h += 12; out.startTime = `${pad(h)}:${tm[2] || '00'}`; }
  const vm = t.match(VENUE_RE); if (vm) out.venue = capWords(vm[1].trim());
  const city = Object.keys(PH_CITY_PROVINCE).find((c) => new RegExp(`\\b${c}\\b`, 'i').test(t));
  if (city) out.city = city;
  const prov = PH_PROVINCES.find((p) => new RegExp(`\\b${p}\\b`, 'i').test(t));
  out.province = prov || (city ? PH_CITY_PROVINCE[city] : '');
  const cap = t.match(/(\d{2,5})\s*(?:slots|seats|people|pax|participants|campers|guests|persons|katao)\b/i);
  if (cap) out.capacity = +cap[1];
  const ages = t.match(/ages?\s*(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/i);
  if (ages) out.ages = `${ages[1]}–${ages[2]}`;
  const fm = t.match(/(?:₱|\bphp\s?|\bp(?=\d))\s?(\d[\d,]*)/i) || t.match(/\b(\d[\d,]*)\s*(?:pesos|php)\b/i);
  if (fm && !/\bfree\b|\blibre\b/i.test(t)) out.fee = +fm[1].replace(/,/g, '');
  const acc = t.match(/accommodation\s*(?:\+|for|at)?\s*₱?\s*(\d{2,5})/i);
  if (acc) out.accommodationFee = +acc[1];
  out.membersOnly = /members? only|for members/i.test(t);
  return out;
}

export function titleIdeas({ kind, group, startDate, text = '' }, now = new Date()) {
  const K = kindByKey(kind); const G = groupByKey(group);
  const season = /christmas/i.test(text) && K.key !== 'christmas' ? 'Christmas ' : '';
  const y = (wallDate(startDate) || now).getFullYear();
  const base = `${season}${G ? `${G.name} ` : ''}${K.name}`;
  return [`${base} ${y}: ${K.theme[0]}`, `${K.theme[1]}: ${base} ${y}`, `${base} ${y}`];
}

// A description from the form as it stands, for when the AI is not used.
export function describeEvent(form, { kind, group, ages } = {}) {
  const K = kindByKey(kind); const G = groupByKey(group);
  const s = form.sessions || []; const a = wallDate(s[0]?.startDate || form.eventDate); const b = wallDate(s[s.length - 1]?.endDate || form.endDate);
  const days = a && b ? Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5) + 1 : 1;
  const where = [form.location, form.loc_city].filter(Boolean).join(', ');
  let t = `Join us for ${form.title || 'this event'}, ${days > 1 ? `${NUMW[days] || days} days of ${K.many}` : K.one}${where ? ` at ${where}` : ''}.`;
  if (ages) t += ` Open to ages ${ages}.`; else if (G) t += ` For ${G.who}.`;
  if (K.bring) t += ` ${K.bring}`;
  if (form.registrationRequired && form.registrationDeadline) t += ` Register by ${shortDay(wallDate(form.registrationDeadline))}${form.maxParticipants ? `; there are ${form.maxParticipants} seats` : ''}.`;
  return t;
}
export const warmerText = (t) => (/^You’re invited/.test(t) ? t : `You’re invited! ${t.replace(/^Join us for/, 'Come and join us for')} Bring a friend; there is a seat for everyone.`);
export const shorterText = (t) => String(t).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
export const withTagalog = (t) => (/Inaanyayahan/.test(t) ? t : `${t} Inaanyayahan namin kayong lahat!`);

// ---- An idea as a form patch ----
// idea: parseIdea's shape, with the AI's answer laid over it.
export function draftFromIdea(idea, { now = new Date(), stats = eventStats([], now), events = [] } = {}) {
  const K = kindByKey(idea.kind);
  const A = wallDate(idea.startDate) || addDays(now, 21);
  const B = wallDate(idea.endDate) || A;
  const st = /^\d{2}:\d{2}$/.test(idea.startTime || '') ? idea.startTime : K.start;
  const days = Math.max(1, Math.round((new Date(B.getFullYear(), B.getMonth(), B.getDate()) - new Date(A.getFullYear(), A.getMonth(), A.getDate())) / 864e5) + 1);
  let sessions;
  if (days > 1 && K.span) sessions = [{ title: '', startDate: isoDay(A), startTime: st, endDate: isoDay(B), endTime: /^\d{2}:\d{2}$/.test(idea.endTime || '') ? idea.endTime : K.endLast }];
  else if (days > 1) sessions = Array.from({ length: Math.min(days, 7) }, (_, i) => { const d = isoDay(addDays(A, i)); return { title: `Day ${i + 1}`, startDate: d, startTime: st, endDate: d, endTime: plusHours(st, K.hours) }; });
  else sessions = [{ title: '', startDate: isoDay(A), startTime: st, endDate: isoDay(A), endTime: /^\d{2}:\d{2}$/.test(idea.endTime || '') && idea.endTime > st ? idea.endTime : plusHours(st, K.hours) }];

  // A venue the church has used before keeps its city and province.
  const typed = String(idea.venue || '').trim();
  const known = typed
    ? stats.venues.find((v) => v.venue.toLowerCase().includes(typed.toLowerCase()) || typed.toLowerCase().includes(v.venue.toLowerCase()))
    : stats.venues[0];
  const venue = known ? known.venue : typed;
  const city = idea.city || (known ? known.city : '');
  const province = idea.province || (known ? known.province : '') || (city ? PH_CITY_PROVINCE[city] || '' : '');

  const open = (A - now) / 864e5 > 60 ? addDays(A, -45) : new Date(now);
  let close = addDays(A, -3); if (close < open) close = new Date(A);
  const patch = {
    sessions, location: venue, loc_city: city, loc_province: province,
    registrationRequired: true,
    maxParticipants: String(idea.capacity || K.cap || stats.avgRegs || 120),
    registrationStartDate: `${isoDay(open)}T08:00`,
    registrationDeadline: `${isoDay(close)}T17:00`,
  };
  if (idea.membersOnly) { patch.audience = 'specific'; patch.allowedRoles = ['Church Member', 'Ministry Member', 'Pastor']; }
  const fee = Number(idea.fee) || 0;
  if (fee > 0) {
    patch.hasFee = true; patch.registrationFee = String(fee);
    if (fee >= 200) {
      let eb = addDays(open, 14); const lim = addDays(close, -1); if (eb > lim) eb = lim;
      patch.earlyBirdPrice = String(fee - 50); patch.earlyBirdDeadline = `${isoDay(eb)}T23:59`;
    }
    patch.paymentInstructions = PAYMENT_NOTE;
    patch.refundPolicy = refundTemplate(shortDay(close));
  } else patch.hasFee = false;
  if (Number(idea.accommodationFee) > 0) patch.addons = [{ question: 'Do you need accommodation?', description: '', details: '', fee: String(idea.accommodationFee), isRequired: false, tierFees: {} }];
  const merch = K.merch ? ['Event T-shirt'] : [];

  const notes = [];
  if (idea.guessedDate) notes.push(`No date was given, so Joy picked ${shortDay(A)}, the first free Saturday three weeks out.`);
  const clash = eventOnDay(events, isoDay(A));
  if (clash) notes.push(`${shortDay(A)} is the same day as ${clash.title}; see When & where.`);
  if (fee > 0) notes.push('Pick where people pay in Pricing; Joy never types account details.');
  if (!venue && !city) notes.push('Add the venue in When & where.');
  return { patch, merch, notes, kind: K.key, group: idea.group || null, ages: idea.ages || '' };
}

// ---- The choices behind each field's Suggest ----
// Each: { label, sub?, patch?, sessions?, merch?, poster?, ai? }
export function suggestionsFor(key, form, { stats, kind, group, ages, now = new Date(), aiTitles = [] } = {}) {
  const K = kindByKey(kind); const s0 = (form.sessions || [])[0] || {};
  const start = wallDate(s0.startDate || form.eventDate);
  switch (key) {
    case 'title': {
      const local = titleIdeas({ kind, group, startDate: s0.startDate, text: `${form.title} ${form.description}` }, now);
      return [...new Set([...(aiTitles || []), ...local])].slice(0, 4).map((t) => ({ label: t, patch: { title: t } }));
    }
    case 'description':
      return [
        { label: 'Write it for me', sub: 'From the other fields', ai: 'write' },
        { label: 'Make it warmer', ai: 'warmer' },
        { label: 'Shorter', ai: 'shorter' },
        { label: 'Add a Tagalog line', ai: 'tagalog' },
      ];
    case 'image': return [{ label: 'Make a poster from the name, date and venue', sub: 'You can still upload your own', poster: true }];
    case 'startTime': {
      const opts = new Map([[K.start, `Usual for a ${K.name.toLowerCase()}`], [stats?.eveningStart || '18:00', 'Most of your evening events'], ['09:00', 'A morning start']]);
      return [...opts.entries()].map(([t, sub]) => ({ label: fmtTime(t), sub, sessions: (form.sessions || []).map((x, i) => (i === 0 ? { ...x, startTime: t, endTime: x.endTime || plusHours(t, K.hours) } : x)) }));
    }
    case 'location':
      return (stats?.venues || []).map((v) => ({ label: v.venue, sub: [v.city, v.province].filter(Boolean).join(', ') || 'Used before', patch: { location: v.venue, loc_city: v.city, loc_province: v.province } }));
    case 'maxParticipants': {
      const out = [];
      if (stats?.avgRegs) out.push({ label: String(stats.avgRegs), sub: `Average of your last ${stats.doneCount} events` });
      if (K.cap) out.push({ label: String(K.cap), sub: `Typical for a ${K.name.toLowerCase()}` });
      out.push({ label: '100', sub: 'A round start' });
      return out.filter((o, i, a) => a.findIndex((y) => y.label === o.label) === i).map((o) => ({ ...o, patch: { maxParticipants: o.label } }));
    }
    case 'registrationDeadline':
      if (!start) return [{ label: 'Pick the event date first', sub: 'In When & where' }];
      return [
        { label: shortDay(addDays(start, -3)), sub: '3 days before: time to plan food and seats', patch: { registrationDeadline: `${isoDay(addDays(start, -3))}T17:00` } },
        { label: shortDay(addDays(start, -7)), sub: 'A week before', patch: { registrationDeadline: `${isoDay(addDays(start, -7))}T17:00` } },
      ];
    case 'registrationFee':
      return [...new Set([stats?.usualFee || 300, 500])].map((f, i) => ({ label: `₱${f}`, sub: i === 0 ? 'Your usual fee' : 'For camps and retreats', patch: { registrationFee: String(f) } }));
    case 'earlyBirdPrice': {
      const fee = Number(form.registrationFee) || 0;
      if (fee <= 50) return [{ label: 'Set the fee first' }];
      const ro = wallDate(form.registrationStartDate) || now; let eb = addDays(ro, 14);
      const rc = wallDate(form.registrationDeadline); if (rc && eb >= rc) eb = addDays(rc, -1);
      return [{ label: `₱${fee - 50} until ${shortDay(eb)}`, sub: '₱50 off for the first two weeks', patch: { earlyBirdPrice: String(fee - 50), earlyBirdDeadline: `${isoDay(eb)}T23:59` } }];
    }
    case 'paymentInstructions': return [{ label: 'Use Joy’s payment note', sub: 'Pay, upload the screenshot, or pay at the office', patch: { paymentInstructions: PAYMENT_NOTE } }];
    case 'refundPolicy': return [{ label: 'Use Joy’s starter policy', sub: 'Full refund until registration closes', patch: { refundPolicy: refundTemplate(form.registrationDeadline ? shortDay(wallDate(form.registrationDeadline)) : '') } }];
    case 'merch': {
      const have = new Set();
      return [...(stats?.merch || []), ...MERCH_IDEAS].filter((n) => { const k = n.toLowerCase(); if (have.has(k)) return false; have.add(k); return true; })
        .slice(0, 5).map((n) => ({ label: n, merch: n }));
    }
    default: return [];
  }
}

// Joy's notes beside each step, from the church's own past events.
export function stepNotes(step, form, { stats, events = [], editingId, now = new Date() } = {}) {
  const s0 = (form.sessions || [])[0] || {};
  switch (step) {
    case 0: return ['Type one line in the gold box and Joy fills every step.', 'A tall 1080 × 1380 picture fills the homepage card without cropping.'];
    case 1: {
      const day = s0.startDate || String(form.eventDate || '').slice(0, 10);
      const clash = day ? eventOnDay(events, day, editingId, now) : null;
      return [
        day ? (clash ? `${shortDay(wallDate(day))} is the same day as ${clash.title}.` : `Nothing else is on ${shortDay(wallDate(day))}.`) : 'Joy checks the calendar for clashes as you pick a date.',
        `Most of your evening events start at ${fmtTime(stats?.eveningStart || '18:00')}.`,
      ];
    }
    case 2: return [
      stats?.avgRegs != null ? `Your last ${stats.doneCount} events averaged ${stats.avgRegs} registrations and filled ${stats.fill}% of their seats.` : 'Once events finish, Joy compares how many came against the seats you set.',
      'Closing 3 days early leaves time to plan food and seats.',
    ];
    case 3: return [`Most of your paid events cost ₱${stats?.usualFee || 300}.`, 'People pay faster when the payment note says exactly what to send.'];
    case 4: return [stats?.withMerch ? `${stats.withMerch} of your events sold merchandise.` : 'Shirts and lanyards are the usual first items.', 'Ask for sizes when people register, so you order the right number.'];
    default: return ['Nothing goes live until you press Publish.', 'Every fix links straight to its field.'];
  }
}
