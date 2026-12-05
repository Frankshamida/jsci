// Church services: Book a Pastor - the server side (SERVER ONLY).
//
//   who is asking          loadActor, isPastorUser / isOfficeUser (lib/bookings)
//   the pastors            listPastors: every active Pastor account
//   when they are free     planFor + holdsFor + openSlots: their week, the days
//                          they marked, time away, the bookings and meetings
//                          that already hold time, and the church's services
//   a booking as JSON      shapeBooking
//   telling people         tell(): a bell notice and an email, together
//   who gets a request     freePastorsAt: every pastor free at that time; the
//                          first to accept takes it (api/bookings/[id] accept)
//   who could take it      whoIsFree: each pastor, free or why not (the office)
//   paying by card         settleBookingCheckout (Stripe; the one webhook)
//   reminders              sweepReminders: 1 day and 2 hours before, payment
//                          due and overdue, a pastor who has not answered,
//                          "mark it done" after the service, and an open request
//                          nobody took in 24 hours (or under 48 hours to go)
//
// supabase/migrations/church_service_bookings.sql makes the four tables;
// booking_first_accept.sql adds asked_pastors, passed_pastors and opened_at.

import crypto from 'crypto';
import { supabaseAdmin as db } from '@/lib/supabase';
import { getUserRoles } from '@/lib/permissions';
import { parsePastorTitles } from '@/lib/userRoles';
import { sendEmail } from '@/lib/mailer';
import { EC, EF, button, esc, shell } from '@/lib/emailLayout';
import { siteOrigin } from '@/lib/socialCard';
import { getStripe, methodName, paymentOf } from '@/lib/givingStripe';
import {
  ACTIVE_STATUSES, CHURCH_SERVICES, GIVE_KINDS, addDays, dayLabel, dayPlan, daySlots, giveLabel, hmToMin,
  isOfficeUser, isPastorUser, minToHm, normalizeRules, normalizeWeekly, peso, phInstant, phParts, rangeLabel,
  serviceBySlug, statusLabel, timeLabel, todayYmd, whenLabel,
} from '@/lib/bookings';

export const BOOKINGS = 'service_bookings';
export const BOOKING_APP = 'sanctuaryhub-booking';
export const BOOKINGS_MIGRATION_NOTE = 'Church service bookings are not set up in the database yet. Run supabase/migrations/church_service_bookings.sql, then booking_first_accept.sql, in the Supabase SQL editor, then try again.';
/** An open request nobody took goes to the church office after this long. */
export const OPEN_FOR_HOURS = 24;
/** ...or when the day is this close and still nobody took it. */
export const OFFICE_WHEN_HOURS_LEFT = 48;
const MEETING_MINUTES = 60;

export const tableMissing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205'
  || ((error.code === '42703' || error.code === 'PGRST204') && /asked_pastors|passed_pastors|opened_at/.test(String(error.message || '')))
  || (/service_bookings|pastor_availability|pastor_time_away/.test(String(error.message || '')) && /does not exist|schema cache|not find/i.test(String(error.message || ''))));

// ---------------------------------------------------------------- people

const USER_COLS = 'id, firstname, lastname, email, role, additional_roles, sub_role, is_active, profile_picture';
export const fullName = (u) => [u?.firstname, u?.lastname].filter(Boolean).join(' ').trim() || 'A member';
const initials = (name) => String(name || '').replace(/^(Ptr\.|Dr\.|Rev\.|Bishop)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const roleWord = (u) => (getUserRoles(u).every((r) => r === 'Guest') ? 'guest' : 'member');

/** The signed-in account, or null. */
export async function loadActor(actorId) {
  if (!actorId) return null;
  const { data, error } = await db.from('users').select(USER_COLS).eq('id', String(actorId)).maybeSingle();
  if (error || !data || data.is_active === false) return null;
  return data;
}

const missingColumn = (e) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /name_prefix|website_order/.test(String(e.message || '')));

/** Every active Pastor: [{ id, name, first, initials, title, photo, email }]. */
export async function listPastors() {
  let { data, error } = await db.from('users')
    .select('id, firstname, lastname, name_prefix, email, sub_role, profile_picture, role, additional_roles, is_active, website_order')
    .neq('is_active', false);
  if (missingColumn(error)) {
    ({ data, error } = await db.from('users')
      .select('id, firstname, lastname, email, sub_role, profile_picture, role, additional_roles, is_active')
      .neq('is_active', false));
  }
  if (error) throw error;
  return (data || [])
    .filter((u) => getUserRoles(u).includes('Pastor'))
    .sort((a, b) => (a.website_order ?? 999) - (b.website_order ?? 999) || fullName(a).localeCompare(fullName(b)))
    .map((u) => {
      const name = [u.name_prefix || 'Ptr.', u.firstname, u.lastname].filter(Boolean).join(' ');
      return {
        id: u.id, name, first: u.firstname || '', initials: initials(name),
        title: parsePastorTitles(u.sub_role)[0] || 'Pastor', photo: u.profile_picture || null, email: u.email || null,
      };
    });
}

/** The church office: active Admins and the Super Admin. */
async function officeIds() {
  const { data } = await db.from('users').select('id, email, firstname, lastname, role, additional_roles, is_active').neq('is_active', false);
  return (data || []).filter((u) => isOfficeUser(u));
}

// ---------------------------------------------------------------- availability

/**
 * Each pastor's plan for the days from..to:
 * { [pastorId]: { weekly, rules, days: { ymd: { s, from, to } }, away: [{ id, start, end, reason }] } }
 */
export async function planFor(pastorIds, from, to) {
  const ids = [...new Set(pastorIds.filter(Boolean))];
  const out = Object.fromEntries(ids.map((id) => [id, { weekly: normalizeWeekly(null), rules: normalizeRules(null), days: {}, away: [] }]));
  if (!ids.length) return out;
  const [settings, days, away] = await Promise.all([
    db.from('pastor_availability').select('pastor_id, weekly, rules').in('pastor_id', ids),
    db.from('pastor_availability_days').select('pastor_id, day, status, from_time, to_time').in('pastor_id', ids).gte('day', from).lte('day', to),
    db.from('pastor_time_away').select('id, pastor_id, start_date, end_date, reason').in('pastor_id', ids).lte('start_date', to).gte('end_date', from).order('start_date'),
  ]);
  for (const r of [settings, days, away]) if (r.error) throw r.error;
  (settings.data || []).forEach((s) => { out[s.pastor_id].weekly = normalizeWeekly(s.weekly); out[s.pastor_id].rules = normalizeRules(s.rules); });
  (days.data || []).forEach((d) => { out[d.pastor_id].days[d.day] = { s: d.status, from: d.from_time || null, to: d.to_time || null }; });
  (away.data || []).forEach((a) => { out[a.pastor_id].away.push({ id: a.id, start: a.start_date, end: a.end_date, reason: a.reason || '' }); });
  return out;
}

/**
 * The time already held on each pastor's days: active bookings (a suggested
 * new time holds both times) and the meetings they run or said they go to.
 * -> { [pastorId]: { [ymd]: [{ start, minutes, id?, kind }] } }
 */
export async function holdsFor(pastorIds, from, to, { exceptId = null } = {}) {
  const ids = [...new Set(pastorIds.filter(Boolean))];
  const out = Object.fromEntries(ids.map((id) => [id, {}]));
  if (!ids.length) return out;
  const lo = phInstant(from).toISOString();
  const hi = phInstant(addDays(to, 1)).toISOString();
  const put = (pid, iso, minutes, extra) => {
    if (!iso) return;
    const p = phParts(iso);
    if (p.ymd < from || p.ymd > to) return;
    (out[pid][p.ymd] = out[pid][p.ymd] || []).push({ start: p.minutes, minutes, ...extra });
  };
  const { data, error } = await db.from(BOOKINGS).select('id, pastor_id, start_at, proposed_start_at, minutes, status')
    .in('pastor_id', ids).in('status', ACTIVE_STATUSES).gte('start_at', phInstant(addDays(from, -400)).toISOString());
  if (error) throw error;
  (data || []).forEach((b) => {
    if (b.id === exceptId) return;
    put(b.pastor_id, b.start_at, b.minutes, { id: b.id, kind: 'booking' });
    if (b.status === 'new_time') put(b.pastor_id, b.proposed_start_at, b.minutes, { id: b.id, kind: 'booking' });
  });
  try {
    const meetings = await meetingsOf(ids, lo, hi);
    meetings.forEach((m) => m.for.forEach((pid) => put(pid, m.at, MEETING_MINUTES, { kind: 'meeting' })));
  } catch (e) {
    console.error('[bookings] meetings', e?.message || e);
  }
  return out;
}

/** Meetings the pastors run or said they go to: [{ id, title, location, at, for: [pastorId] }]. */
export async function meetingsOf(pastorIds, loIso, hiIso) {
  const { data, error } = await db.from('ministry_meetings').select('id, title, location, meeting_date, status, created_by')
    .gte('meeting_date', loIso).lt('meeting_date', hiIso);
  if (error) throw error;
  const rows = (data || []).filter((m) => m.status !== 'Cancelled');
  if (!rows.length) return [];
  const { data: going } = await db.from('meeting_rsvps').select('meeting_id, user_id, status')
    .in('meeting_id', rows.map((m) => m.id)).in('user_id', pastorIds);
  return rows.map((m) => ({
    id: m.id, title: m.title || 'Meeting', location: m.location || '', at: m.meeting_date,
    for: pastorIds.filter((pid) => m.created_by === pid || (going || []).some((g) => g.meeting_id === m.id && g.user_id === pid && g.status === 'Going')),
  })).filter((m) => m.for.length);
}

/**
 * Open start times for each pastor on each day: { [pastorId]: { [ymd]: [{ hm, ok }] } }
 * `anyNotice`: skip each pastor's "book me at least N days ahead" and "how far
 * ahead" rules - for the office assigning, and a pastor taking a request
 * themselves. Their days, hours, time away and other bookings still count.
 */
export function openSlots({ pastorIds, plans, holds, from, to, minutes, now = Date.now(), anyNotice = false }) {
  const out = {};
  pastorIds.forEach((pid) => {
    out[pid] = {};
    const plan = plans[pid];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const taken = (holds[pid]?.[d] || []);
      const bookings = taken.filter((t) => t.kind === 'booking');
      // Most-a-day counts bookings only; meetings just hold their hour.
      const rules = { ...plan.rules, maxPerDay: bookings.length >= plan.rules.maxPerDay ? 0 : 99, ...(anyNotice ? { noticeDays: 0, windowMonths: 12 } : {}) };
      const slots = daySlots(d, dayPlan(d, plan), taken, minutes, rules, now);
      if (slots.length) out[pid][d] = slots;
    }
  });
  return out;
}

/** Is this pastor free for this booking at ymd hm? -> null, or the reason. */
export async function slotProblem({ pastorId, ymd, hm, minutes, exceptId = null, anyNotice = false }) {
  const plans = await planFor([pastorId], ymd, ymd);
  const holds = await holdsFor([pastorId], ymd, ymd, { exceptId });
  const slots = openSlots({ pastorIds: [pastorId], plans, holds, from: ymd, to: ymd, minutes, anyNotice })[pastorId][ymd] || [];
  const hit = slots.find((s) => s.hm === hm);
  if (hit?.ok) return null;
  if (!slots.length) return 'The pastor is not taking bookings that day. Please pick another day.';
  return 'That time was just taken. Please pick another time.';
}

/**
 * The pastors free at this time, who get the request: [{ id, name, ... }].
 * `exclude`: pastors left out (one who just could not take it).
 */
export async function freePastorsAt({ ymd, hm, minutes, exceptId = null, exclude = [], anyNotice = false }) {
  const pastors = (await listPastors()).filter((p) => !exclude.includes(p.id));
  const ids = pastors.map((p) => p.id);
  if (!ids.length) return [];
  const [plans, holds] = await Promise.all([planFor(ids, ymd, ymd), holdsFor(ids, ymd, ymd, { exceptId })]);
  const slots = openSlots({ pastorIds: ids, plans, holds, from: ymd, to: ymd, minutes, anyNotice });
  return pastors.filter((p) => (slots[p.id][ymd] || []).some((t) => t.hm === hm && t.ok));
}

/**
 * Every pastor for one booking's time, free or not and why not - for the
 * office's "Assign a pastor". The notice rule does not count here.
 * -> [{ id, name, initials, photo, free, why }]
 */
export async function whoIsFree({ ymd, hm, minutes, exceptId = null }) {
  const pastors = await listPastors();
  const ids = pastors.map((p) => p.id);
  if (!ids.length) return [];
  const [plans, holds] = await Promise.all([planFor(ids, ymd, ymd), holdsFor(ids, ymd, ymd, { exceptId })]);
  const slots = openSlots({ pastorIds: ids, plans, holds, from: ymd, to: ymd, minutes, anyNotice: true });
  const start = hmToMin(hm);
  return pastors.map((p) => {
    const free = (slots[p.id][ymd] || []).some((t) => t.hm === hm && t.ok);
    let why = '';
    if (!free) {
      const plan = dayPlan(ymd, plans[p.id]);
      if (plan.s === 'off') why = plan.why === 'away' ? 'Time away' : 'Day off';
      else if (start < hmToMin(plan.from) || start + minutes > hmToMin(plan.to)) why = `Open ${rangeLabel(plan.from, plan.to)} only`;
      else {
        const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay();
        const church = CHURCH_SERVICES.find((c) => c.blocks && c.dow === dow && start < hmToMin(c.from) + c.minutes && hmToMin(c.from) < start + minutes);
        const hit = (holds[p.id][ymd] || []).find((h) => start < h.start + h.minutes + 60 && h.start < start + minutes + 60);
        if (hit) why = `${hit.kind === 'meeting' ? 'A meeting' : 'Another booking'} at ${timeLabel(minToHm(hit.start))}`;
        else if (church) why = church.name;
        else why = 'Fully booked that day';
      }
    }
    return { id: p.id, name: p.name, initials: p.initials, photo: p.photo, free, why };
  });
}

// ---------------------------------------------------------------- a booking

export const newRef = () => `BK-${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;
export const newReceiptNo = () => {
  const p = phParts(Date.now());
  return `SR-${p.ymd.replace(/-/g, '').slice(2)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};
export const historyItem = (what, by) => ({ at: new Date().toISOString(), what: String(what).slice(0, 300), by: by ? String(by).slice(0, 120) : null });

/**
 * A booking as the pages see it. side: requester | pastor | office
 * viewerId: the pastor looking (open requests: did they pass?)
 * names: { pastorId: name } for "Sent to Ptr. A and Ptr. B"
 */
export function shapeBooking(r, { side = 'requester', requesterKind = null, viewerId = null, names = null } = {}) {
  const asked = Array.isArray(r.asked_pastors) ? r.asked_pastors : [];
  const passed = Array.isArray(r.passed_pastors) ? r.passed_pastors : [];
  const service = serviceBySlug(r.service_slug);
  const b = {
    id: r.id,
    ref: r.ref,
    serviceSlug: r.service_slug,
    serviceName: r.service_name,
    category: r.category,
    servicePrice: service?.price || null,
    requesterId: r.requester_id,
    requesterName: r.requester_name,
    requesterKind,
    pastorId: r.pastor_id,
    pastorName: r.pastor_name || null,
    venueKind: r.venue_kind,
    venuePlace: r.venue_place || '',
    startAt: r.start_at,
    minutes: r.minutes,
    details: r.details || {},
    note: r.note || '',
    status: r.status,
    proposedStartAt: r.proposed_start_at,
    giveKind: r.give_kind,
    amount: r.amount == null ? null : Number(r.amount),
    suggestedAmount: r.suggested_amount == null ? null : Number(r.suggested_amount),
    payBy: r.pay_by,
    pastorNote: r.pastor_note || '',
    declineReason: r.decline_reason || '',
    needsReassign: !!r.needs_reassign,
    paymentWay: r.payment_way,
    paymentStatus: r.payment_status,
    paidAmount: r.paid_amount == null ? null : Number(r.paid_amount),
    paidAt: r.paid_at,
    paymentMethod: r.payment_method || '',
    proofUrl: r.proof_url || null,
    receiptNo: r.receipt_no || null,
    history: Array.isArray(r.history) ? r.history : [],
    answeredAt: r.answered_at,
    completedAt: r.completed_at,
    cancelledAt: r.cancelled_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    // First to accept: sent to the pastors free then, until one takes it.
    open: r.status === 'pending' && !r.pastor_id,
    openedAt: r.opened_at || r.created_at,
    askedCount: asked.length,
    askedNames: names ? asked.map((id) => names[id]).filter(Boolean) : [],
  };
  if (side === 'pastor' && viewerId) {
    b.askedMe = asked.includes(viewerId);
    b.passedByMe = passed.includes(viewerId);
    b.passedCount = passed.length;
  }
  if (side === 'office') {
    b.askedIds = asked;
    b.passedIds = passed;
    b.passedCount = passed.length;
  }
  if (side !== 'requester') {
    b.requesterEmail = r.requester_email || '';
    b.requesterPhone = r.requester_phone || '';
  } else {
    b.requesterPhone = r.requester_phone || '';
  }
  return b;
}

/** "guest" / "member" for each requester id. */
export async function requesterKinds(ids) {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const { data } = await db.from('users').select('id, role, additional_roles').in('id', uniq);
  return Object.fromEntries((data || []).map((u) => [u.id, roleWord(u)]));
}

export async function audit(actor, action, booking, details) {
  try {
    await db.from('audit_logs').insert({
      user_id: actor?.id || null,
      user_name: actor ? fullName(actor) : 'SanctuaryHub',
      action, resource: 'service_booking',
      resource_id: booking?.id ? String(booking.id) : null,
      details: details ? String(details).slice(0, 1000) : null,
    });
  } catch { /* non-fatal */ }
}

// ---------------------------------------------------------------- telling people

const whereText = (b) => (b.venue_kind === 'venue' ? (b.venue_place || 'At your venue') : 'At the church');
const whenText = (iso) => whenLabel(iso);

function emailHtml(origin, { preheader, heading, intro, rows = [], note = '', cta = null, foot }) {
  const table = rows.length ? `<tr><td style="padding:0 28px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.tint};border:1px solid ${EC.tintLine};border-radius:12px;">
${rows.map(([k, v]) => `<tr><td style="padding:10px 16px;font-family:${EF};font-size:13px;color:${EC.muted};width:38%;vertical-align:top;">${esc(k)}</td><td style="padding:10px 16px;font-family:${EF};font-size:15px;color:${EC.ink};font-weight:600;">${esc(v)}</td></tr>`).join('')}
</table></td></tr>` : '';
  const body = `<tr><td style="padding:28px 28px 8px;font-family:${EF};">
<h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:${EC.ink};">${esc(heading)}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:${EC.body};">${esc(intro)}</p>
</td></tr>
${table}
${note ? `<tr><td style="padding:8px 28px 4px;font-family:${EF};"><p style="margin:0;padding:12px 16px;background:${EC.grey};border-radius:12px;font-size:14px;line-height:1.6;color:${EC.body};">${esc(note)}</p></td></tr>` : ''}
${cta ? `<tr><td style="padding:20px 28px 26px;">${button(cta.href, esc(cta.label))}</td></tr>` : '<tr><td style="padding:8px;"></td></tr>'}`;
  return shell(origin, preheader, body, foot || 'You got this email because of a church service booking at Joyful Sound Church. You can follow every booking in your dashboard.');
}

/**
 * A bell notice and an email to each person. `to`: [{ id, email }].
 * `link`: the dashboard section (+ ?b=id) the notice opens.
 */
export async function tell(to, { title, message, link, type = 'info', email = null, origin = siteOrigin() }) {
  const people = (to || []).filter((p) => p && p.id);
  const seen = new Set();
  const uniq = people.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  if (!uniq.length) return;
  try {
    const { error } = await db.from('notifications').insert(uniq.map((p) => ({ user_id: p.id, title, message, type, link })));
    if (error) console.error('[bookings] bell', error.message);
  } catch (e) {
    console.error('[bookings] bell', e?.message || e);
  }
  if (!email) return;
  await Promise.all(uniq.filter((p) => p.email).map((p) => sendEmail({
    to: p.email,
    subject: email.subject || title,
    html: emailHtml(origin, { preheader: message, heading: email.heading || title, intro: email.intro || message, rows: email.rows, note: email.note, cta: email.cta ? { href: `${origin}${email.cta.path}`, label: email.cta.label } : null }),
    text: message,
  }).then((r) => { if (!r.sent) console.warn('[bookings] email', r.reason); })));
}

/** The people around a booking: { requester, pastor, office } as [{ id, email }]. */
export async function peopleOf(b) {
  const ids = [b.requester_id, b.pastor_id].filter(Boolean);
  const { data } = await db.from('users').select('id, email, is_active').in('id', ids);
  const byId = Object.fromEntries((data || []).map((u) => [u.id, u]));
  const office = await officeIds();
  return {
    requester: [{ id: b.requester_id, email: b.requester_email || byId[b.requester_id]?.email || null }],
    pastor: b.pastor_id ? [{ id: b.pastor_id, email: byId[b.pastor_id]?.email || null }] : [],
    office: office.map((u) => ({ id: u.id, email: u.email || null })),
  };
}

const LINK = {
  requester: (b) => `my-bookings?b=${b.id}`,
  pastor: (b) => `pastor-bookings?b=${b.id}`,
};
const PATH = { requester: '/my-bookings', pastor: '/pastor-bookings' };

/** What a booking says in an email: when, where, pastor, to give. */
export const factRows = (b) => [
  ['Service', b.service_name],
  ['When', whenText(b.start_at)],
  ['Where', whereText(b)],
  ['Pastor', b.pastor_name || 'The first to accept'],
  ...(b.give_kind ? [['To give', giveLabel({ giveKind: b.give_kind, amount: b.amount, paymentStatus: b.payment_status })]] : []),
  ['Booking', b.ref],
];

/**
 * Tell everyone concerned about what just happened. `what` names the step;
 * `by` is who did it (a name). Never throws.
 */
export async function announce(what, b, { origin = siteOrigin(), extra = {} } = {}) {
  try {
    const ppl = await peopleOf(b);
    const svc = b.service_name;
    const pastor = b.pastor_name || 'The pastor';
    const date = dayLabel(phParts(b.start_at).ymd, { year: false });
    const when = whenText(b.start_at);
    const r = (text) => ({ link: LINK.requester(b), email: { rows: factRows(b), cta: { path: PATH.requester, label: 'Open My bookings' } }, ...text });
    const p = (text) => ({ link: LINK.pastor(b), email: { rows: factRows(b), cta: { path: PATH.pastor, label: 'Open Bookings' } }, ...text });
    const o = (text) => ({ link: LINK.pastor(b), ...text });
    const send = (to, n) => tell(to, { origin, ...n });

    // Every pastor a request went to (first to accept), as [{ id, email }].
    const askedPeople = async (ids) => {
      const list = (ids || []).filter(Boolean);
      if (!list.length) return [];
      const { data } = await db.from('users').select('id, email, is_active').in('id', list);
      return (data || []).filter((u) => u.is_active !== false).map((u) => ({ id: u.id, email: u.email || null }));
    };
    const asked = Array.isArray(b.asked_pastors) ? b.asked_pastors : [];
    const nAsked = asked.length;
    const pastorsWord = (n) => (n === 1 ? '1 pastor' : `${n} pastors`);
    const toPastors = async (ids, lead) => send(await askedPeople(ids), p({
      title: `New request: ${svc}`,
      message: `${lead}${svc} · ${when} · ${whereText(b)}. The first pastor to accept takes it.`,
      email: {
        heading: `New request: ${svc}`,
        intro: `${b.requester_name} asked for a ${svc} on ${when}. Every pastor free then got this request; the first to accept takes it.`,
        rows: factRows(b).filter(([k]) => k !== 'Pastor'),
        cta: { path: PATH.pastor, label: 'Open requests' },
      },
    }));

    switch (what) {
      case 'opened':
        // A new request, sent to every pastor free then.
        await send(ppl.requester, r({
          title: `Request sent: ${svc}`,
          message: `Sent to ${pastorsWord(nAsked)}. The first to accept is assigned to you, and you hear by bell and email.`,
          email: {
            heading: 'Your request was sent',
            intro: `Your ${svc} request went to ${pastorsWord(nAsked)} free at that time. The first to accept is assigned to you.`,
            rows: factRows(b),
            note: `If no pastor accepts within ${OPEN_FOR_HOURS} hours, the church office assigns one and tells you.`,
            cta: { path: PATH.requester, label: 'Open My bookings' },
          },
        }));
        await toPastors(asked, `${b.requester_name} asked: `);
        break;
      case 'reopened': {
        // Back out to the pastors free then: the pastor could not take it, the
        // person sent it again, or asked for a new time.
        const why = extra.why || '';
        const by = extra.by || 'The pastor';
        const msg = why === 'declined'
          ? `${by} cannot take your ${svc}${b.decline_reason ? `: "${b.decline_reason}"` : '.'} It went to the other ${pastorsWord(nAsked)} free then; the first to accept is yours.`
          : why === 'moved'
            ? `Your new time for the ${svc} (${when}) went to ${pastorsWord(nAsked)}. The first to accept is yours.`
            : `Your ${svc} went to ${pastorsWord(nAsked)} free at that time. The first to accept is yours.`;
        await send(ppl.requester, r({ title: why === 'declined' ? `Sent to the other pastors: ${svc}` : `Request sent: ${svc}`, message: msg, type: why === 'declined' ? 'warning' : 'info' }));
        await toPastors(asked, why === 'declined' ? 'Another pastor could not take it. ' : `${b.requester_name} asked: `);
        if (why === 'declined') await send(ppl.office, o({ title: `${by} gave back a ${svc}`, message: `${b.requester_name} · ${when}. It went to ${pastorsWord(nAsked)}.`, email: null }));
        break;
      }
      case 'taken': {
        // The first to accept: the others asked see it as taken.
        const passedIds = Array.isArray(b.passed_pastors) ? b.passed_pastors : [];
        const others = asked.filter((id) => id !== b.pastor_id && !passedIds.includes(id));
        await send(await askedPeople(others), p({ title: `Taken: ${svc}`, message: `${pastor} accepted ${b.requester_name}'s ${svc} on ${when}. Nothing was added to your calendar.`, email: null }));
        break;
      }
      case 'escalated': {
        // Nobody took it: the church office assigns a pastor.
        const why = extra.why || 'day';
        const line = why === 'passed' ? `Every pastor asked passed on ${b.requester_name}'s ${svc} (${when}).`
          : why === 'none' ? `No other pastor is free for ${b.requester_name}'s ${svc} (${when}).`
            : why === 'soon' ? `${b.requester_name}'s ${svc} is in under ${OFFICE_WHEN_HOURS_LEFT} hours (${when}) and no pastor has accepted.`
              : `Nobody has accepted ${b.requester_name}'s ${svc} (${when}) in ${OPEN_FOR_HOURS} hours.`;
        await send(ppl.office, o({
          title: `Needs a pastor: ${svc}`, message: `${line} Assign a pastor.`, type: 'warning',
          email: { heading: `Needs a pastor: ${svc}`, intro: `${line} Please assign a pastor in Pastor calendars or Church Bookings.`, rows: factRows(b).filter(([k]) => k !== 'Pastor'), cta: { path: PATH.pastor, label: 'Assign a pastor' } },
        }));
        await send(ppl.requester, r({ title: `Finding you a pastor: ${svc}`, message: `No pastor has accepted your ${svc} yet. The church office is finding one for you; you hear by bell and email.`, email: null }));
        break;
      }
      case 'pay_reminder':
        await send(ppl.requester, r({
          title: `Pay by ${b.pay_by ? dayLabel(b.pay_by, { year: false }) : 'the date'}: ${svc}`,
          message: `${pastor} reminds you: pay ${peso(b.amount)}${b.pay_by ? ` by ${dayLabel(b.pay_by)}` : ''} to confirm your ${svc}.`,
          email: { rows: factRows(b), cta: { path: PATH.requester, label: 'Pay to confirm' } },
        }));
        break;
      case 'created':
        await send(ppl.requester, r({ title: `Request sent: ${svc}`, message: `Your ${svc} request was sent to ${b.pastor_name || 'the church office'}. The time is held for you while ${b.pastor_name ? 'the pastor reviews' : 'the office finds you a pastor and they review'} it.` }));
        if (b.pastor_id) {
          await send(ppl.pastor, p({ title: `New booking request: ${svc}`, message: `${b.requester_name} asked for a ${svc} on ${when}. Accept it, suggest a new time, or decline.` }));
        } else {
          await send(ppl.office, p({ title: `A booking needs a pastor: ${svc}`, message: `${b.requester_name} asked for a ${svc} on ${when} and no pastor was named. Give it to a pastor in Bookings.` }));
        }
        break;
      case 'assigned':
        await send(ppl.pastor, p({ title: `New booking request: ${svc}`, message: `The church office gave you ${b.requester_name}'s ${svc} on ${when}. Accept it, suggest a new time, or decline.` }));
        await send(ppl.requester, r({ title: `${pastor} will review your ${svc}`, message: `The church office gave your ${svc} on ${date} to ${pastor}. You will hear back soon.` }));
        break;
      case 'accepted': {
        const msg = b.give_kind === 'amount'
          ? (b.status === 'confirmed'
            ? `${pastor} accepted your ${svc}, and what you already paid covers it. Your date is confirmed.`
            : `${pastor} accepted your ${svc}. Pay ${peso(b.amount)}${b.pay_by ? ` by ${dayLabel(b.pay_by, { year: false })}` : ''} to confirm your date.`)
          : b.give_kind === 'free' ? `Your ${svc} on ${date} is confirmed. ${pastor} made it free.`
            : b.give_kind === 'love' ? `Your ${svc} on ${date} is confirmed. You may give a love offering for the pastor if you wish.`
              : `Your ${svc} on ${date} is confirmed. You may give a donation to the church; it is recorded in Giving.`;
        await send(ppl.requester, r({ title: b.status === 'confirmed' ? `Confirmed: ${svc}` : `${pastor} accepted your ${svc}`, message: msg, type: 'success', email: { rows: factRows(b), note: b.pastor_note ? `${pastor}: "${b.pastor_note}"` : '', cta: { path: PATH.requester, label: b.status === 'confirmed' ? 'See my booking' : 'Pay to confirm' } } }));
        await send(ppl.office, o({ title: `${pastor} accepted a ${svc}`, message: `${b.requester_name} · ${when} · ${GIVE_KINDS[b.give_kind]?.title || ''}${b.give_kind === 'amount' ? ` ${peso(b.amount)}` : ''}.`, email: null }));
        break;
      }
      case 'new_time':
        await send(ppl.requester, r({ title: `New time suggested: ${svc}`, message: `${pastor} suggested a new time for your ${svc}: ${whenText(b.proposed_start_at)}. Take it, or send your time to the other pastors.`, email: { rows: [['Service', svc], ['Asked for', when], ['New time', whenText(b.proposed_start_at)], ['Pastor', pastor], ['Booking', b.ref]], note: b.pastor_note ? `${pastor}: "${b.pastor_note}"` : '', cta: { path: PATH.requester, label: 'Answer in My bookings' } } }));
        await send(ppl.office, o({ title: `New time suggested: ${svc}`, message: `${pastor} suggested ${whenText(b.proposed_start_at)} to ${b.requester_name}.`, email: null }));
        break;
      case 'declined':
        await send(ppl.requester, r({ title: `${pastor} cannot take your ${svc}`, message: `${pastor} cannot take this date${b.decline_reason ? `: "${b.decline_reason}"` : '.'} ${b.needs_reassign ? 'The church office will find you another pastor.' : 'You can send it to the other pastors in My bookings.'}`, type: 'warning' }));
        await send(ppl.office, o({ title: b.needs_reassign ? `Reassign: ${svc}` : `Declined: ${svc}`, message: `${pastor} declined ${b.requester_name}'s ${svc} on ${when}.${b.needs_reassign ? ' Please give it to another pastor.' : ''}`, type: 'warning', email: b.needs_reassign ? { rows: factRows(b), cta: { path: PATH.pastor, label: 'Give it to another pastor' } } : null }));
        break;
      case 'took_time':
        await send(ppl.pastor, p({ title: `${b.requester_name} took your new time`, message: `${svc} is now on ${when}. ${b.status === 'pending' ? 'Accept it to confirm.' : 'It stays on your calendar.'}` }));
        break;
      case 'repicked':
        await send(ppl.pastor, p({ title: `New booking request: ${svc}`, message: `${b.requester_name} asked for a ${svc} on ${when}. Accept it, suggest a new time, or decline.` }));
        break;
      case 'moved':
        await send(b.pastor_id ? ppl.pastor : ppl.office, p({ title: `${b.requester_name} asked for a new time`, message: `${svc} is now asked for ${when}. Please answer again.` }));
        break;
      case 'cancelled':
        await send(ppl.pastor, p({ title: `Cancelled: ${svc}`, message: `${b.requester_name} cancelled the ${svc} on ${when}. The time is free again.`, type: 'warning' }));
        await send(ppl.office, o({ title: `Cancelled: ${svc}`, message: `${b.requester_name} cancelled the ${svc} on ${when}.${b.payment_status === 'paid' ? ` It was paid (${peso(b.paid_amount)}): see about a refund.` : ''}`, type: 'warning', email: null }));
        break;
      case 'way_chosen':
        if (b.payment_way === 'office') {
          await send(ppl.office, o({ title: `Paying at the office: ${svc}`, message: `${b.requester_name} will pay ${peso(b.amount)} in cash at the church office for the ${svc} on ${when}. Record it in Bookings when it is paid.`, email: null }));
        }
        break;
      case 'proof':
        await send(ppl.office, o({ title: `Check a receipt: ${svc}`, message: `${b.requester_name} uploaded a receipt for ${peso(b.amount)} (${svc}, ${when}). Check it in Bookings.`, email: { rows: factRows(b), cta: { path: PATH.pastor, label: 'Check the receipt' } } }));
        await send(ppl.requester, r({ title: 'We got your receipt', message: `The church office is checking your receipt for the ${svc}. You will hear back soon.`, email: null }));
        break;
      case 'paid':
        await send(ppl.requester, r({ title: `Paid and confirmed: ${svc}`, message: `Thank you! ${peso(b.paid_amount)} received${b.payment_method ? ` (${b.payment_method})` : ''}. Your ${svc} on ${date} is confirmed. Receipt ${b.receipt_no || ''}`.trim(), type: 'success', email: { heading: 'Paid and confirmed', rows: [...factRows(b), ['Paid', `${peso(b.paid_amount)}${b.payment_method ? ` · ${b.payment_method}` : ''}`], ['Receipt', b.receipt_no || '']], note: 'We will remind you 1 day and 2 hours before.', cta: { path: PATH.requester, label: 'See my booking' } } }));
        await send(ppl.pastor, p({ title: `Paid: ${svc}`, message: `${b.requester_name} paid ${peso(b.paid_amount)}. The ${svc} on ${when} is confirmed.`, type: 'success', email: null }));
        if (extra.byCard) await send(ppl.office, o({ title: `Paid by card: ${svc}`, message: `${b.requester_name} paid ${peso(b.paid_amount)} by card for the ${svc} on ${when}.`, type: 'success', email: null }));
        // Through HitPay (lib/bookingsHitpay): GCash, Maya or QR Ph.
        if (extra.byWallet) await send(ppl.office, o({ title: `Paid by ${extra.byWallet}: ${svc}`, message: `${b.requester_name} paid ${peso(b.paid_amount)} by ${extra.byWallet} through HitPay for the ${svc} on ${when}.`, type: 'success', email: null }));
        break;
      case 'proof_rejected':
        await send(ppl.requester, r({ title: 'Please check your payment', message: `The church office could not match your receipt for the ${svc}${extra.reason ? `: "${extra.reason}"` : '.'} Please upload it again or pay another way.`, type: 'warning' }));
        break;
      case 'completed':
        await send(ppl.requester, r({ title: `Thank you: ${svc}`, message: `${pastor} marked your ${svc} as done. Thank you for letting us serve you. God bless you!`, type: 'success', email: { heading: 'Thank you', rows: [['Service', svc], ['Date', when], ['Pastor', pastor]], note: 'If you need a certificate for this service, the church office will prepare it for you.', cta: { path: PATH.requester, label: 'Open My bookings' } } }));
        await send(ppl.office, o({ title: `Completed: ${svc}`, message: `${pastor} marked ${b.requester_name}'s ${svc} on ${when} as done.`, type: 'success', email: null }));
        break;
      default:
        break;
    }
  } catch (e) {
    console.error('[bookings] announce', what, e?.message || e);
  }
}

// ---------------------------------------------------------------- card payment

/**
 * Make the booking say what Stripe says about this Checkout Session.
 * -> { state, bookingId } state: paid | processing | open | expired | refunded | not-ours | off
 * Safe to call again: marked once, told once.
 */
export async function settleBookingCheckout(sessionId, { origin = siteOrigin() } = {}) {
  const stripe = getStripe();
  if (!stripe) return { state: 'off' };
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
  const md = session.metadata || {};
  if (md.app !== BOOKING_APP || !md.booking_id) return { state: 'not-ours' };
  const base = { bookingId: md.booking_id };
  if (session.status !== 'complete') return { ...base, state: session.status || 'open' };
  if (!(session.payment_status === 'paid' || session.payment_status === 'no_payment_required')) return { ...base, state: 'processing' };

  const { piId, last4, brand } = paymentOf(session);
  const { data: b, error } = await db.from(BOOKINGS).select('*').eq('id', md.booking_id).maybeSingle();
  if (error) throw error;
  if (!b) return { state: 'not-ours' };
  if (b.payment_status === 'paid' && b.payment_ref === piId) return { ...base, state: 'paid' };

  // Paid some other way, or cancelled, while the card form was open: the money goes back.
  if (b.payment_status === 'paid' || !['awaiting_payment', 'confirmed', 'pending'].includes(b.status)) {
    try {
      await stripe.refunds.create({ payment_intent: piId }, { idempotencyKey: `bk-dup-${piId}` });
      await audit(null, 'booking_card_refund', b, `Card payment ${piId} given back: the booking was already paid or cancelled`);
    } catch (e) {
      if (e?.code !== 'charge_already_refunded') console.error('[booking stripe] duplicate refund', e?.code, e?.message);
    }
    return { ...base, state: 'refunded' };
  }

  const paid = Math.round(Number(session.amount_total) || 0) / 100;
  const method = `${methodName(brand)}${last4 ? ` ending ${last4}` : ''}`;
  const history = [...(Array.isArray(b.history) ? b.history : []), historyItem(`Paid ${peso(paid)} by ${method}`, b.requester_name)];
  const patch = {
    payment_status: 'paid', payment_way: 'card', paid_amount: paid, paid_at: new Date().toISOString(),
    payment_method: method, payment_ref: piId, stripe_session_id: session.id, proof_url: null,
    receipt_no: b.receipt_no || newReceiptNo(), history, updated_at: new Date().toISOString(),
    ...(b.status === 'awaiting_payment' ? { status: 'confirmed' } : {}),
  };
  const { data: row, error: upErr } = await db.from(BOOKINGS).update(patch).eq('id', b.id).neq('payment_status', 'paid').select('*').maybeSingle();
  if (upErr) throw upErr;
  if (row) {
    await audit(null, 'booking_card_paid', row, `${row.requester_name} paid ${peso(paid)} by ${method} for ${row.service_name} (${piId})`);
    await announce('paid', row, { origin, extra: { byCard: true } });
  }
  return { ...base, state: 'paid' };
}

/** The money back through Stripe for a card-paid booking. -> { ok, skipped?, message? } */
export async function refundBookingCard(b) {
  if (!/^pi_/.test(String(b?.payment_ref || ''))) return { ok: true, skipped: true };
  const stripe = getStripe();
  if (!stripe) return { ok: false, message: 'Card payment is switched off here. Refund it in the Stripe Dashboard.' };
  try {
    await stripe.refunds.create({ payment_intent: b.payment_ref }, { idempotencyKey: `bk-refund-${b.payment_ref}` });
    return { ok: true };
  } catch (e) {
    if (e?.code === 'charge_already_refunded') return { ok: true };
    return { ok: false, message: 'Stripe did not take the refund. Please refund it in the Stripe Dashboard.' };
  }
}

// ---------------------------------------------------------------- reminders

let lastSweep = 0;
const SWEEP_EVERY_MS = 5 * 60 * 1000;

/**
 * Mark a reminder as sent, once: true only for the call that marked it, so two
 * sweeps at the same moment never send it twice.
 */
async function claim(b, key) {
  if (b.reminders?.[key]) return false;
  const reminders = { ...(b.reminders || {}), [key]: true };
  const { data, error } = await db.from(BOOKINGS).update({ reminders })
    .eq('id', b.id).not('reminders', 'cs', JSON.stringify({ [key]: true }))
    .select('id').maybeSingle();
  if (error) { console.error('[bookings] claim', error.message); return false; }
  b.reminders = reminders;
  return !!data;
}

/**
 * Send what is due now. Runs from the daily cron and, at most every few
 * minutes, when someone opens their bookings (Vercel Hobby crons run once a
 * day, too seldom for "2 hours before").
 */
export async function sweepReminders({ force = false, origin = siteOrigin() } = {}) {
  const now = Date.now();
  if (!force && now - lastSweep < SWEEP_EVERY_MS) return { skipped: true };
  lastSweep = now;
  const sent = [];
  try {
    const lo = new Date(now - 3 * 86400e3).toISOString();
    const hi = new Date(now + 3 * 86400e3).toISOString();
    const today = todayYmd(now);
    const [{ data: soon, error: e1 }, { data: unpaid, error: e2 }, { data: waiting, error: e3 }, { data: open, error: e4 }] = await Promise.all([
      db.from(BOOKINGS).select('*').eq('status', 'confirmed').gte('start_at', lo).lte('start_at', hi),
      db.from(BOOKINGS).select('*').eq('status', 'awaiting_payment').neq('payment_status', 'paid').not('pay_by', 'is', null).lte('pay_by', addDays(today, 2)),
      db.from(BOOKINGS).select('*').eq('status', 'pending').not('pastor_id', 'is', null).lte('created_at', new Date(now - 2 * 86400e3).toISOString()).gte('start_at', new Date(now).toISOString()),
      db.from(BOOKINGS).select('*').eq('status', 'pending').is('pastor_id', null).eq('needs_reassign', false).gte('start_at', new Date(now).toISOString()),
    ]);
    if (e1 || e2 || e3 || e4) {
      const err = e1 || e2 || e3 || e4;
      if (tableMissing(err)) return { skipped: true, missing: true };
      throw err;
    }
    for (const b0 of soon || []) {
      const b = { ...b0 };
      const start = new Date(b.start_at).getTime();
      const end = start + (Number(b.minutes) || 60) * 60e3;
      const ppl = await peopleOf(b);
      const at = timeLabel(phParts(b.start_at).hm);
      if (start > now && start - now <= 2 * 3600e3 && !b.reminders?.hour2) {
        if (await claim(b, 'hour2')) {
          await tell(ppl.requester, { origin, title: `In 2 hours: ${b.service_name}`, message: `Your ${b.service_name} with ${b.pastor_name || 'the pastor'} starts at ${at}. ${b.venue_kind === 'venue' ? b.venue_place : 'At the church'}.`, link: LINK.requester(b), email: { rows: factRows(b), cta: { path: PATH.requester, label: 'See my booking' } } });
          await tell(ppl.pastor, { origin, title: `In 2 hours: ${b.service_name}`, message: `${b.requester_name} · ${at} · ${b.venue_kind === 'venue' ? b.venue_place : 'At the church'}.`, link: LINK.pastor(b) });
          sent.push(`${b.ref} hour2`);
        }
      } else if (start > now + 2 * 3600e3 && start - now <= 24 * 3600e3 && !b.reminders?.day1) {
        if (await claim(b, 'day1')) {
          await tell(ppl.requester, { origin, title: `Tomorrow: ${b.service_name}`, message: `A reminder: your ${b.service_name} with ${b.pastor_name || 'the pastor'} is on ${whenText(b.start_at)}.`, link: LINK.requester(b), email: { rows: factRows(b), cta: { path: PATH.requester, label: 'See my booking' } } });
          await tell(ppl.pastor, { origin, title: `Tomorrow: ${b.service_name}`, message: `${b.requester_name} · ${whenText(b.start_at)} · ${b.venue_kind === 'venue' ? b.venue_place : 'At the church'}.`, link: LINK.pastor(b), email: { rows: factRows(b), cta: { path: PATH.pastor, label: 'Open Bookings' } } });
          sent.push(`${b.ref} day1`);
        }
      } else if (end + 3600e3 < now && !b.reminders?.markdone) {
        if (await claim(b, 'markdone')) {
          await tell(ppl.pastor, { origin, title: `Mark it done: ${b.service_name}`, message: `How did ${b.requester_name}'s ${b.service_name} go? Mark it as done in Bookings.`, link: LINK.pastor(b) });
          sent.push(`${b.ref} markdone`);
        }
      }
    }
    for (const b0 of unpaid || []) {
      const b = { ...b0 };
      const ppl = await peopleOf(b);
      if (b.pay_by < today && !b.reminders?.overdue) {
        if (await claim(b, 'overdue')) {
          await tell(ppl.requester, { origin, title: `Payment overdue: ${b.service_name}`, message: `Your ${peso(b.amount)} for the ${b.service_name} was due ${dayLabel(b.pay_by, { year: false })}. Please pay now to keep your date, or message the church office.`, link: LINK.requester(b), type: 'warning', email: { rows: factRows(b), cta: { path: PATH.requester, label: 'Pay now' } } });
          await tell([...ppl.pastor, ...ppl.office], { origin, title: `Unpaid: ${b.service_name}`, message: `${b.requester_name} has not paid ${peso(b.amount)} for the ${b.service_name} on ${whenText(b.start_at)} (due ${dayLabel(b.pay_by, { year: false })}).`, link: LINK.pastor(b), type: 'warning' });
          sent.push(`${b.ref} overdue`);
        }
      } else if (b.pay_by >= today && !b.reminders?.paydue) {
        if (await claim(b, 'paydue')) {
          await tell(ppl.requester, { origin, title: `Pay by ${dayLabel(b.pay_by, { year: false })}: ${b.service_name}`, message: `A reminder: pay ${peso(b.amount)} by ${dayLabel(b.pay_by)} to confirm your ${b.service_name}.`, link: LINK.requester(b), email: { rows: factRows(b), cta: { path: PATH.requester, label: 'Pay to confirm' } } });
          sent.push(`${b.ref} paydue`);
        }
      }
    }
    // An open request nobody took: the church office assigns it.
    for (const b0 of open || []) {
      const b = { ...b0 };
      const opened = new Date(b.opened_at || b.created_at).getTime();
      const left = new Date(b.start_at).getTime() - now;
      const why = now - opened >= OPEN_FOR_HOURS * 3600e3 ? 'day' : left <= OFFICE_WHEN_HOURS_LEFT * 3600e3 ? 'soon' : '';
      if (!why || b.reminders?.escalate) continue;
      if (await claim(b, 'escalate')) {
        const history = [...(Array.isArray(b.history) ? b.history : []), historyItem(why === 'day' ? `Nobody accepted in ${OPEN_FOR_HOURS} hours: sent to the church office` : `Under ${OFFICE_WHEN_HOURS_LEFT} hours to go: sent to the church office`, null)];
        const { data: row } = await db.from(BOOKINGS).update({ needs_reassign: true, history, updated_at: new Date().toISOString() })
          .eq('id', b.id).eq('status', 'pending').is('pastor_id', null).select('*').maybeSingle();
        if (row) { await announce('escalated', row, { origin, extra: { why } }); sent.push(`${b.ref} escalate`); }
      }
    }
    for (const b0 of waiting || []) {
      const b = { ...b0 };
      if (b.reminders?.nudge) continue;
      if (await claim(b, 'nudge')) {
        const ppl = await peopleOf(b);
        await tell(b.pastor_id ? ppl.pastor : ppl.office, { origin, title: `Still waiting: ${b.service_name}`, message: `${b.requester_name}'s ${b.service_name} on ${whenText(b.start_at)} is waiting for an answer.`, link: LINK.pastor(b) });
        sent.push(`${b.ref} nudge`);
      }
    }
  } catch (e) {
    console.error('[bookings] sweep', e?.message || e);
  }
  return { sent };
}

// ---------------------------------------------------------------- the calendar

/** The church's own services on each day of a week: [{ ymd, hm, minutes, name }]. */
export function churchServicesBetween(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    CHURCH_SERVICES.filter((c) => c.dow === dow).forEach((c) => out.push({ ymd: d, hm: c.from, minutes: c.minutes, name: c.name }));
  }
  return out;
}

export { statusLabel, hmToMin, isPastorUser, isOfficeUser };
