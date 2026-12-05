import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import {
  ACTIVE_STATUSES, BOOKING_LIMITS, addDays, dayLabel, isHm, isOfficeUser, isPastorUser, isYmd, peso, phInstant, phParts, serviceBySlug, whenLabel,
} from '@/lib/bookings';
import {
  BOOKINGS, BOOKINGS_MIGRATION_NOTE, announce, audit, freePastorsAt, fullName, historyItem, listPastors, loadActor, newReceiptNo,
  shapeBooking, slotProblem, tableMissing, whoIsFree,
} from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// PATCH /api/bookings/[id]  { actorId, action, ... }
//
// Nobody picks a pastor: a request goes to every pastor free then
// (asked_pastors), and the first to accept takes it.
//
// The person who booked:
//   cancel       { reason? }
//   take-time    the pastor's suggested time
//   resend       send the time to the other pastors free then (instead of a
//                new time the pastor suggested)
//   new-time     { ymd, hm }           ask for another time
//   pay-way      { way: card | qr | office }
// A pastor the request went to (it has no pastor yet):
//   accept       first to accept takes it; the same fields as below
//   pass         "Not for me": they stop seeing it
//   unpass       undo that
// The pastor it names:
//   accept       { give: amount|love|donation|free, amount?, payBy: week|3days|day, suggested?, note? }
//   propose      { ymd, hm, note? }    suggest a new time (also "Change time")
//   decline      { reason }            give it back: it goes to the other pastors free then
//   done         after the service
//   remind       remind them to pay (the office may too)
// The church office (Admins, the Super Admin):
//   assign       { pastorId }          a request nobody took, or one given back
//   verify       a GCash / bank QR receipt is right
//   reject-proof { reason }
//   record-cash  paid at the office
//   cancel       { reason }
//
// GET /api/bookings/[id]?actorId=..&who=free   (the office) every pastor for
//   this booking's time: free, or why not.
// ============================================================

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });
const line = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

const REQUESTER = ['cancel', 'take-time', 'resend', 'new-time', 'pay-way'];
const PASTOR = ['accept', 'propose', 'decline', 'done', 'remind'];
const OPEN = ['accept', 'pass', 'unpass'];
const OFFICE = ['assign', 'verify', 'reject-proof', 'record-cash', 'cancel', 'remind'];
const REMIND_EVERY_MS = 12 * 3600e3;

/** The status after a time is settled again: what the pastor already said still holds. */
const settledStatus = (b) => {
  if (!b.give_kind) return 'pending';
  if (b.give_kind === 'amount' && !(Number(b.paid_amount) >= Number(b.amount))) return 'awaiting_payment';
  return 'confirmed';
};

/** What the pastor asked them to give: { patch, did } or { error, field }. */
function givePatch(body, b, now) {
  const give = ['amount', 'love', 'donation', 'free'].includes(body.give) ? body.give : null;
  if (!give) return { error: 'Please choose what they should give.' };
  const note = para(body.note, BOOKING_LIMITS.note);
  const patch = { give_kind: give, pastor_note: note || null, answered_at: now, amount: null, suggested_amount: null, pay_by: null };
  if (give === 'amount') {
    const amount = Math.round(Number(String(body.amount || '').replace(/[,₱\s]/g, '')));
    if (!(amount >= 50 && amount <= 1_000_000)) return { error: 'Please write the amount (₱50 or more).', field: 'amount' };
    const startYmd = phParts(b.start_at).ymd;
    const today = phParts(Date.now()).ymd;
    let payBy = body.payBy === 'day' ? startYmd : addDays(startYmd, body.payBy === '3days' ? -3 : -7);
    if (payBy < today) payBy = today;
    const paidEnough = Number(b.paid_amount) >= amount;
    Object.assign(patch, {
      amount, pay_by: payBy, status: paidEnough ? 'confirmed' : 'awaiting_payment',
      payment_status: paidEnough ? 'paid' : (b.payment_status === 'review' ? 'review' : 'unpaid'),
    });
    return { patch, did: `asked for ${peso(amount)}, to pay by ${dayLabel(payBy, { year: false })}` };
  }
  const s = String(body.suggested || '').replace(/[,₱\s]/g, '');
  const suggested = (give === 'love' || give === 'donation') && /^\d{1,7}$/.test(s) && Number(s) > 0 ? Number(s) : null;
  Object.assign(patch, { suggested_amount: suggested, status: 'confirmed', payment_status: b.payment_status === 'paid' ? 'paid' : 'none' });
  return { patch, did: give === 'free' ? 'free' : give === 'love' ? 'love offering' : 'donation to the church' };
}

/** Back out to a fresh set of pastors (first to accept again). */
const reopenPatch = (askedIds, passedIds, now) => ({
  pastor_id: null, pastor_name: null, status: 'pending', proposed_start_at: null, needs_reassign: false,
  give_kind: null, amount: null, suggested_amount: null, pay_by: null, pastor_note: null, answered_at: null,
  asked_pastors: askedIds, passed_pastors: passedIds, opened_at: now, reminders: {},
});

async function loadBooking(id) {
  const { data, error } = await db.from(BOOKINGS).select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- GET
export async function GET(request, { params }) {
  const id = String(params?.id || '');
  if (!isUuid(id)) return bad('That booking was not found.', 404);
  const q = new URL(request.url).searchParams;
  const actor = await loadActor(q.get('actorId'));
  if (!actor) return bad('Please sign in again.', 401);
  if (!isOfficeUser(actor)) return bad('Only the church office can assign a pastor.', 403);
  try {
    const b = await loadBooking(id);
    if (!b) return bad('That booking was not found.', 404);
    const { ymd, hm } = phParts(b.start_at);
    const pastors = await whoIsFree({ ymd, hm, minutes: Number(b.minutes) || 60, exceptId: b.id });
    const passed = Array.isArray(b.passed_pastors) ? b.passed_pastors : [];
    return NextResponse.json({
      success: true,
      pastors: pastors.map((p) => ({ ...p, passed: passed.includes(p.id), why: p.free && passed.includes(p.id) ? 'Free · passed on it' : p.why })),
    }, { headers: NO_STORE });
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
    console.error('booking who-is-free', error?.message || error);
    return bad('The pastors could not be loaded. Please try again.', 500);
  }
}

// ---------------------------------------------------------------- PATCH
export async function PATCH(request, { params }) {
  const id = String(params?.id || '');
  if (!isUuid(id)) return bad('That booking was not found.', 404);
  const body = await request.json().catch(() => null);
  if (!body) return bad('That request could not be read. Please try again.');
  const actor = await loadActor(body.actorId);
  if (!actor) return bad('Please sign in again.', 401);
  const action = String(body.action || '');
  const origin = new URL(request.url).origin;

  let b;
  try {
    b = await loadBooking(id);
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
    console.error('booking load', error?.message);
    return bad('Something went wrong on our side. Please try again.', 500);
  }
  if (!b) return bad('That booking was not found.', 404);

  const asked = Array.isArray(b.asked_pastors) ? b.asked_pastors : [];
  const passed = Array.isArray(b.passed_pastors) ? b.passed_pastors : [];
  const openReq = b.status === 'pending' && !b.pastor_id;
  const isRequester = b.requester_id === actor.id;
  const isPastor = !!b.pastor_id && b.pastor_id === actor.id;
  const isOffice = isOfficeUser(actor);
  const askedMe = isPastorUser(actor) && asked.includes(actor.id);
  const may = (REQUESTER.includes(action) && isRequester)
    || (OPEN.includes(action) && openReq && askedMe)
    || (PASTOR.includes(action) && (isPastor || (isOffice && !['accept', 'remind'].includes(action) && !!b.pastor_id)))
    || (OFFICE.includes(action) && isOffice);
  if (!may) {
    // A pastor too late: say who took it, not "you cannot".
    if (OPEN.includes(action) && askedMe && b.pastor_id) {
      return bad(`${b.pastor_name || 'Another pastor'} accepted this a moment before you. Nothing was added to your calendar.`, 409, { code: 'TAKEN' });
    }
    return bad('You cannot do that on this booking.', 403);
  }

  const name = fullName(actor);
  const service = serviceBySlug(b.service_slug);
  const minutes = Number(b.minutes) || service?.minutes || 60;
  const past = new Date(b.start_at).getTime() <= Date.now();
  const history = Array.isArray(b.history) ? [...b.history] : [];
  const now = new Date().toISOString();
  const at = phParts(b.start_at);
  let patch = null;
  let expect = null; // the status the row must still have
  let guard = null; // more the row must still match
  let tellWhat = null;
  let extra = {};
  const side = isRequester ? 'requester' : isOffice && !isPastor && !askedMe ? 'office' : 'pastor';
  const reply = (row) => NextResponse.json({ success: true, booking: shapeBooking(row, { side, viewerId: actor.id }) }, { headers: NO_STORE });

  const pickTime = async (pastorId) => {
    const ymd = String(body.ymd || '');
    const hm = String(body.hm || '');
    if (!isYmd(ymd) || !isHm(hm)) return { error: 'Please pick a date and a time.' };
    const when = phInstant(ymd, hm);
    if (when.getTime() <= Date.now()) return { error: 'That time has passed. Please pick another.' };
    if (pastorId) {
      const problem = await slotProblem({ pastorId, ymd, hm, minutes, exceptId: b.id });
      if (problem) return { error: problem };
    }
    return { at: when.toISOString(), ymd, hm };
  };

  try {
    // ------------------------------------------------ first to accept
    if (action === 'accept' && openReq) {
      if (past) return bad('That time has passed.', 409);
      const g = givePatch(body, b, now);
      if (g.error) return bad(g.error, 400, g.field ? { field: g.field } : {});
      const problem = await slotProblem({ pastorId: actor.id, ymd: at.ymd, hm: at.hm, minutes, exceptId: b.id, anyNotice: true });
      if (problem) return bad('This time is no longer free on your calendar, so you can’t take it.', 409, { code: 'CLASH' });
      const me = (await listPastors()).find((p) => p.id === actor.id);
      const pastorName = me?.name || name;
      history.push(historyItem(`Accepted first · ${g.did}`, pastorName));
      const claim = {
        ...g.patch, pastor_id: actor.id, pastor_name: pastorName, needs_reassign: false, decline_reason: null,
        passed_pastors: passed.filter((x) => x !== actor.id), history, updated_at: now,
      };
      // Only the first Accept lands: the row must still have no pastor.
      const { data: row, error } = await db.from(BOOKINGS).update(claim).eq('id', b.id).eq('status', 'pending').is('pastor_id', null).select('*').maybeSingle();
      if (error) throw error;
      if (!row) {
        const nowRow = await loadBooking(b.id);
        if (nowRow?.pastor_id) return bad(`${nowRow.pastor_name || 'Another pastor'} accepted this a moment before you. Nothing was added to your calendar.`, 409, { code: 'TAKEN' });
        return bad('This request just changed. Please look at it again.', 409, { code: 'STALE' });
      }
      await audit(actor, 'booking_accept_first', row, `${pastorName} took ${row.ref} (${row.service_name}) first · ${g.did}`);
      await announce('accepted', row, { origin });
      await announce('taken', row, { origin });
      return reply(row);
    }

    switch (action) {
      // ------------------------------------------------ the person who booked
      case 'cancel': {
        if (!ACTIVE_STATUSES.includes(b.status)) return bad('This booking is not open any more.', 409);
        const reason = para(body.reason, BOOKING_LIMITS.reason);
        if (!isRequester && !reason) return bad('Please say why the office is cancelling it.');
        expect = b.status;
        history.push(historyItem(isRequester ? `Cancelled${reason ? `: ${reason}` : ''}` : `Cancelled by the church office: ${reason}`, name));
        patch = { status: 'cancelled', cancelled_at: now, history };
        tellWhat = 'cancelled';
        break;
      }
      case 'take-time': {
        if (b.status !== 'new_time' || !b.proposed_start_at) return bad('There is no new time to take.', 409);
        if (new Date(b.proposed_start_at).getTime() <= Date.now()) return bad('That time has passed. Please ask for another.', 409);
        expect = 'new_time';
        const next = { ...b, status: 'pending' };
        history.push(historyItem(`Took the new time: ${whenLabel(b.proposed_start_at)}`, name));
        patch = { start_at: b.proposed_start_at, proposed_start_at: null, status: settledStatus(next), history };
        tellWhat = 'took_time';
        break;
      }
      case 'resend': {
        // Instead of the new time a pastor suggested (or after one gave it
        // back): the same time goes to the other pastors free then.
        if (!['new_time', 'declined'].includes(b.status)) return bad('Your request is already with the pastors.', 409);
        if (past) return bad('That time has passed. Please book again.', 409);
        const exclude = [b.pastor_id, ...passed].filter(Boolean);
        const free = await freePastorsAt({ ymd: at.ymd, hm: at.hm, minutes, exceptId: b.id, exclude });
        if (!free.length) return bad('No other pastor is free at that time. Ask for a new time instead.', 409, { code: 'NO_PASTOR_FREE' });
        expect = b.status;
        history.push(historyItem(`Sent to ${free.length === 1 ? '1 other pastor' : `${free.length} other pastors`}: ${free.map((p) => p.name).join(', ')}`, name));
        patch = { ...reopenPatch(free.map((p) => p.id), b.pastor_id ? [b.pastor_id] : [], now), decline_reason: null, history };
        tellWhat = 'reopened';
        extra = { why: 'resend' };
        break;
      }
      case 'new-time': {
        if (!['pending', 'awaiting_payment', 'confirmed'].includes(b.status)) return bad('You cannot change the time of this booking now.', 409);
        const t = await pickTime(b.pastor_id);
        if (t.error) return bad(t.error, 409, { field: 'when' });
        expect = b.status;
        history.push(historyItem(`Asked for a new time: ${whenLabel(t.at)}`, name));
        if (openReq) {
          // Nobody took it yet: the new time goes to the pastors free then.
          const free = await freePastorsAt({ ymd: t.ymd, hm: t.hm, minutes, exceptId: b.id });
          if (!free.length) return bad('No pastor is free at that time. Please pick another.', 409, { field: 'when', code: 'NO_PASTOR_FREE' });
          patch = { ...reopenPatch(free.map((p) => p.id), [], now), start_at: t.at, history };
          guard = (q) => q.is('pastor_id', null);
          tellWhat = 'reopened';
          extra = { why: 'moved' };
        } else {
          patch = { start_at: t.at, status: 'pending', proposed_start_at: null, history, reminders: {} };
          tellWhat = 'moved';
        }
        break;
      }
      case 'pay-way': {
        if (b.status !== 'awaiting_payment' || b.give_kind !== 'amount') return bad('There is nothing to pay on this booking.', 409);
        if (b.payment_status === 'paid') return bad('This booking is already paid.', 409);
        if (b.payment_status === 'review') return bad('The office is checking your receipt. Please wait for it.', 409);
        const way = ['card', 'qr', 'office'].includes(body.way) ? body.way : null;
        if (!way) return bad('Please pick a way to pay.');
        if (b.payment_way === way) return reply(b);
        expect = 'awaiting_payment';
        patch = { payment_way: way };
        if (way === 'office') { history.push(historyItem('Will pay at the church office', name)); patch.history = history; tellWhat = 'way_chosen'; }
        break;
      }

      // ------------------------------------------------ a pastor it went to
      case 'pass': {
        if (passed.includes(actor.id)) return reply(b);
        const next = [...passed, actor.id];
        const everyone = asked.length > 0 && asked.every((x) => next.includes(x));
        history.push(historyItem('Not for me', name));
        patch = { passed_pastors: next, history };
        if (everyone && !b.needs_reassign) {
          patch.needs_reassign = true;
          history.push(historyItem('Every pastor asked passed: sent to the church office', null));
          tellWhat = 'escalated';
          extra = { why: 'passed' };
        }
        expect = 'pending';
        guard = (q) => q.is('pastor_id', null).eq('updated_at', b.updated_at);
        break;
      }
      case 'unpass': {
        if (!passed.includes(actor.id)) return reply(b);
        history.push(historyItem('Took back "Not for me"', name));
        patch = { passed_pastors: passed.filter((x) => x !== actor.id), history };
        expect = 'pending';
        guard = (q) => q.is('pastor_id', null).eq('updated_at', b.updated_at);
        break;
      }

      // ------------------------------------------------ the pastor it names
      case 'accept': {
        if (b.status !== 'pending') return bad('This request was already answered.', 409);
        if (past) return bad('That time has passed. Suggest a new time instead.', 409);
        const g = givePatch(body, b, now);
        if (g.error) return bad(g.error, 400, g.field ? { field: g.field } : {});
        patch = g.patch;
        history.push(historyItem(`Accepted · ${g.did}`, name));
        patch.history = history;
        expect = 'pending';
        tellWhat = 'accepted';
        break;
      }
      case 'propose': {
        if (!['pending', 'awaiting_payment', 'confirmed', 'new_time'].includes(b.status)) return bad('You cannot change the time of this booking now.', 409);
        const t = await pickTime(b.pastor_id);
        if (t.error) return bad(t.error, 409, { field: 'when' });
        const note = para(body.note, BOOKING_LIMITS.note);
        expect = b.status;
        history.push(historyItem(`Suggested a new time: ${whenLabel(t.at)}`, name));
        patch = { status: 'new_time', proposed_start_at: t.at, history, answered_at: now, ...(note ? { pastor_note: note } : {}) };
        tellWhat = 'new_time';
        break;
      }
      case 'decline': {
        // The pastor gives it back. Before the day, it goes straight to the
        // other pastors free then; if nobody else is, the office assigns it.
        if (!['pending', 'new_time', 'awaiting_payment', 'confirmed'].includes(b.status)) return bad('This booking is not open any more.', 409);
        const reason = para(body.reason, BOOKING_LIMITS.reason);
        if (reason.length < 3) return bad('Please give a short reason. The person who asked will see it.', 400, { field: 'reason' });
        expect = b.status;
        const by = b.pastor_name || name;
        history.push(historyItem(`Gave it back: ${reason}`, name));
        const free = past ? [] : await freePastorsAt({ ymd: at.ymd, hm: at.hm, minutes, exceptId: b.id, exclude: [b.pastor_id, ...passed].filter(Boolean) });
        patch = { ...reopenPatch(free.map((p) => p.id), [...new Set([...passed, b.pastor_id].filter(Boolean))], now), decline_reason: reason, history };
        if (free.length) {
          tellWhat = 'reopened';
          extra = { why: 'declined', by };
        } else {
          patch.needs_reassign = true;
          history.push(historyItem('No other pastor is free then: sent to the church office', null));
          tellWhat = 'escalated';
          extra = { why: 'none' };
        }
        break;
      }
      case 'done': {
        if (b.status !== 'confirmed' && !(b.status === 'awaiting_payment' && b.payment_status === 'paid')) return bad('Only a confirmed booking can be marked as done.', 409);
        if (!past) return bad(`You can mark it as done from ${whenLabel(b.start_at)}.`, 409);
        expect = b.status;
        history.push(historyItem('Marked as done', name));
        patch = { status: 'completed', completed_at: now, history };
        tellWhat = 'completed';
        break;
      }
      case 'remind': {
        if (b.status !== 'awaiting_payment' || b.give_kind !== 'amount' || b.payment_status === 'paid') return bad('There is nothing to pay on this booking.', 409);
        if (b.payment_status === 'review') return bad('They sent a receipt; the church office is checking it.', 409);
        const last = Date.parse(b.reminders?.manual || '') || 0;
        if (Date.now() - last < REMIND_EVERY_MS) return bad('They were reminded in the last 12 hours. Try again later.', 409, { code: 'REMINDED' });
        expect = b.status;
        history.push(historyItem('Reminded them to pay', name));
        patch = { reminders: { ...(b.reminders || {}), manual: now }, history };
        tellWhat = 'pay_reminder';
        break;
      }

      // ------------------------------------------------ the church office
      case 'assign': {
        // A request nobody took, one given back, or one its pastor asked the office to move.
        if (!((b.status === 'pending' && !b.pastor_id) || b.status === 'declined' || (b.needs_reassign && ACTIVE_STATUSES.includes(b.status)))) {
          return bad('This booking already has a pastor.', 409);
        }
        if (past) return bad('That time has passed.', 409);
        const to = (await listPastors()).find((p) => p.id === String(body.pastorId || ''));
        if (!to) return bad('Please pick a pastor.');
        const problem = await slotProblem({ pastorId: to.id, ymd: at.ymd, hm: at.hm, minutes, exceptId: b.id, anyNotice: true });
        if (problem) return bad(`${to.name} is not free then. ${problem}`, 409);
        expect = b.status;
        history.push(historyItem(`The church office gave it to ${to.name}`, name));
        patch = {
          pastor_id: to.id, pastor_name: to.name, status: 'pending', decline_reason: null, needs_reassign: false,
          proposed_start_at: null, give_kind: null, amount: null, suggested_amount: null, pay_by: null, pastor_note: null, answered_at: null, history,
        };
        if (!b.pastor_id) guard = (q) => q.is('pastor_id', null);
        tellWhat = 'assigned';
        break;
      }
      case 'verify': {
        if (b.payment_status !== 'review') return bad('There is no receipt to check on this booking.', 409);
        expect = b.status;
        history.push(historyItem(`Receipt checked: ${peso(b.amount)} paid by GCash / bank QR`, name));
        patch = {
          payment_status: 'paid', paid_amount: b.amount, paid_at: now, payment_method: 'GCash / bank QR',
          receipt_no: b.receipt_no || newReceiptNo(), history, ...(b.status === 'awaiting_payment' ? { status: 'confirmed' } : {}),
        };
        tellWhat = 'paid';
        break;
      }
      case 'reject-proof': {
        if (b.payment_status !== 'review') return bad('There is no receipt to check on this booking.', 409);
        const reason = line(body.reason, BOOKING_LIMITS.reason);
        expect = b.status;
        history.push(historyItem(`Receipt not matched${reason ? `: ${reason}` : ''}`, name));
        patch = { payment_status: 'unpaid', proof_url: null, history };
        tellWhat = 'proof_rejected';
        extra = { reason };
        break;
      }
      case 'record-cash': {
        if (b.give_kind !== 'amount' || b.payment_status === 'paid') return bad('There is nothing to record on this booking.', 409);
        if (!['awaiting_payment', 'confirmed'].includes(b.status)) return bad('This booking is not open any more.', 409);
        expect = b.status;
        history.push(historyItem(`${peso(b.amount)} paid in cash at the church office`, name));
        patch = {
          payment_status: 'paid', payment_way: 'office', paid_amount: b.amount, paid_at: now, payment_method: 'Cash at the office',
          receipt_no: b.receipt_no || newReceiptNo(), proof_url: null, history, ...(b.status === 'awaiting_payment' ? { status: 'confirmed' } : {}),
        };
        tellWhat = 'paid';
        break;
      }
      default:
        return bad('That action is not known.');
    }

    patch.updated_at = now;
    let q = db.from(BOOKINGS).update(patch).eq('id', b.id).eq('status', expect);
    if (guard) q = guard(q);
    const { data: row, error } = await q.select('*').maybeSingle();
    if (error) throw error;
    if (!row) {
      if (OPEN.includes(action)) {
        const nowRow = await loadBooking(b.id);
        if (nowRow?.pastor_id) return bad(`${nowRow.pastor_name || 'Another pastor'} accepted this a moment before you.`, 409, { code: 'TAKEN' });
      }
      return bad('This booking just changed. Please look at it again.', 409, { code: 'STALE' });
    }
    await audit(actor, `booking_${action.replace(/-/g, '_')}`, row, `${name}: ${action} on ${row.ref} (${row.service_name})`);
    if (tellWhat) await announce(tellWhat, row, { origin, extra });
    return reply(row);
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
    console.error('booking patch', action, error?.message || error);
    return bad('Something went wrong on our side. Please try again.', 500);
  }
}
