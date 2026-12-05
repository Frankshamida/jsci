import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { NO_STORE } from '@/lib/watchAccess';
import {
  ACTIVE_STATUSES, BOOKING_LIMITS, bookingBlocked, isHm, isOfficeUser, isPastorUser, isYmd, phInstant, serviceBySlug,
} from '@/lib/bookings';
import {
  BOOKINGS, BOOKINGS_MIGRATION_NOTE, announce, audit, fullName, historyItem, listPastors, loadActor, newRef,
  freePastorsAt, requesterKinds, shapeBooking, sweepReminders, tableMissing,
} from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// /api/bookings - Book a Pastor (lib/bookings, lib/bookingsServer)
//   GET  ?actorId=..&scope=mine     the bookings this account asked for,
//                                   and its booking notices (My bookings)
//   GET  ?actorId=..&scope=pastor   the bookings that name this pastor, and the
//                                   open requests sent to them (first to accept)
//   GET  ?actorId=..&scope=office   every booking (Admins, the Super Admin)
//   POST { actorId, service, venueKind, venuePlace, ymd, hm, fields: {},
//          phone, note }  ask for a service. Nobody picks a pastor: it goes to
//          every pastor free then, and the first to accept takes it.
// Changes to one booking: /api/bookings/[id].
// ============================================================

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });
const oops = (where, error) => {
  if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
  console.error(`bookings ${where}:`, error?.message || error);
  return bad('Something went wrong on our side. Please try again in a moment.', 500);
};
const line = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

// ---------------------------------------------------------------- GET
export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const actor = await loadActor(q.get('actorId'));
  if (!actor) return bad('Please sign in again.', 401);
  const scope = ['mine', 'pastor', 'office'].includes(q.get('scope')) ? q.get('scope') : 'mine';
  const origin = new URL(request.url).origin;

  try {
    await sweepReminders({ origin });
    let query = db.from(BOOKINGS).select('*');
    if (scope === 'mine') query = query.eq('requester_id', actor.id).order('start_at', { ascending: true });
    else if (scope === 'pastor') {
      if (!isPastorUser(actor)) return bad('Only pastors have booking requests.', 403);
      // Theirs, and the open requests sent to them (first to accept).
      query = query.or(`pastor_id.eq.${actor.id},and(pastor_id.is.null,status.eq.pending,asked_pastors.cs.{${actor.id}})`).order('start_at', { ascending: true });
    } else {
      if (!isOfficeUser(actor)) return bad('Only the church office can see every booking.', 403);
      query = query.order('start_at', { ascending: true }).limit(1000);
    }
    const { data, error } = await query;
    if (error) throw error;
    const rows = data || [];
    const kinds = scope === 'mine' ? {} : await requesterKinds(rows.map((r) => r.requester_id));
    const side = scope === 'mine' ? 'requester' : scope === 'pastor' ? 'pastor' : 'office';
    const pastorList = await listPastors();
    const names = Object.fromEntries(pastorList.map((p) => [p.id, p.name]));
    const bookings = rows.map((r) => shapeBooking(r, { side, requesterKind: kinds[r.requester_id] || null, viewerId: actor.id, names }));

    const out = { success: true, bookings };
    if (scope === 'mine') {
      const { data: notes } = await db.from('notifications').select('id, title, message, is_read, created_at, link')
        .eq('user_id', actor.id).like('link', 'my-bookings%').order('created_at', { ascending: false }).limit(8);
      out.notes = notes || [];
    }
    if (scope !== 'mine') out.pastors = pastorList.map(({ email, ...p }) => p); // eslint-disable-line no-unused-vars
    return NextResponse.json(out, { headers: NO_STORE });
  } catch (error) {
    return oops('GET', error);
  }
}

// ---------------------------------------------------------------- POST
export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return bad('That request could not be read. Please try again.');
  const actor = await loadActor(body.actorId);
  if (!actor) return bad('Please sign in to book.', 401, { code: 'SIGN_IN' });

  const service = serviceBySlug(body.service);
  const blocked = bookingBlocked(service, actor);
  if (blocked) return bad(blocked, 403, { code: 'NOT_ALLOWED' });

  const byUser = await limit(`booking:user:${actor.id}`, 8, 60 * 60 * 1000, { shared: true });
  if (!byUser.allowed) return tooManyRequests(byUser.retryAfterSec, 'You have sent several requests in the last hour. Please wait a little, or message the church office.');

  // 1 · Where
  const venueKind = body.venueKind === 'venue' ? 'venue' : 'church';
  if (!service.venues[venueKind]) {
    return bad(venueKind === 'venue' ? 'This service is held at the church.' : 'This service is held at your place. Please add the address.', 400, { field: 'where' });
  }
  const venuePlace = venueKind === 'venue' ? line(body.venuePlace, BOOKING_LIMITS.place) : (line(body.venuePlace, BOOKING_LIMITS.place) || null);
  if (venueKind === 'venue' && venuePlace.length < 5) return bad('Please add the address of your venue.', 400, { field: 'place' });

  // 2 · Date and time
  const ymd = String(body.ymd || '');
  const hm = String(body.hm || '');
  if (!isYmd(ymd) || !isHm(hm)) return bad('Please pick a date and a time.', 400, { field: 'when' });
  const startAt = phInstant(ymd, hm);
  if (startAt.getTime() <= Date.now()) return bad('That time has passed. Please pick another.', 409, { field: 'when', code: 'PAST' });

  // The same service at the same time, asked twice (before the time check,
  // which would only say the time was taken - by this same request).
  try {
    const { data: same } = await db.from(BOOKINGS).select('id').eq('requester_id', actor.id).eq('service_slug', service.slug)
      .eq('start_at', startAt.toISOString()).in('status', ACTIVE_STATUSES).limit(1);
    if (same?.length) return bad('You already asked for this service at this time. See My bookings.', 409, { code: 'DUPLICATE' });
  } catch (error) {
    return oops('POST duplicate', error);
  }

  // 3 · Who gets it: nobody picks a pastor. Every pastor free then is asked,
  // and the first to accept takes it (/api/bookings/[id] accept).
  let asked = [];
  try {
    asked = await freePastorsAt({ ymd, hm, minutes: service.minutes });
    if (!asked.length) return bad('That time is no longer open: every pastor free then got booked. Pick another time; your answers are kept.', 409, { field: 'when', code: 'NO_PASTOR_FREE' });
  } catch (error) {
    return oops('POST slots', error);
  }

  // 4 · About the service: the service's own questions
  const answers = {};
  const given = body.fields && typeof body.fields === 'object' ? body.fields : {};
  for (const f of service.fields) {
    const raw = given[f.key];
    let v;
    if (f.kind === 'checks') {
      v = (Array.isArray(raw) ? raw : []).map(String).filter((o) => f.options.includes(o));
      if (f.required && !v.length) return bad(`Please answer: ${f.label}.`, 400, { field: f.key });
      if (v.length) answers[f.key] = v;
      continue;
    }
    v = f.kind === 'textarea' ? para(raw, BOOKING_LIMITS.long) : line(raw, BOOKING_LIMITS.field);
    if (f.kind === 'choice' && v && !f.options.includes(v)) return bad(`Please pick an answer for: ${f.label}.`, 400, { field: f.key });
    if (f.kind === 'number' && v && !/^\d{1,6}$/.test(v)) return bad(`${f.label}: please write a number.`, 400, { field: f.key });
    if (f.kind === 'date' && v && !isYmd(v)) return bad(`${f.label}: please pick a date.`, 400, { field: f.key });
    if (f.required && !v) return bad(`Please answer: ${f.label}.`, 400, { field: f.key });
    if (v) answers[f.key] = v;
  }
  const phone = line(body.phone, BOOKING_LIMITS.phone);
  const digits = phone.replace(/\D/g, '');
  if (!/^(09\d{9}|639\d{9})$/.test(digits)) return bad('Please add your mobile number (11 digits, like 0917 123 4567).', 400, { field: 'phone' });
  const note = para(body.note, BOOKING_LIMITS.note);

  try {
    const name = fullName(actor);
    const row = {
      service_slug: service.slug,
      service_name: service.name,
      category: service.category,
      requester_id: actor.id,
      requester_name: name,
      requester_email: actor.email || null,
      requester_phone: phone,
      pastor_id: null,
      pastor_name: null,
      asked_pastors: asked.map((p) => p.id),
      opened_at: new Date().toISOString(),
      venue_kind: venueKind,
      venue_place: venuePlace,
      start_at: startAt.toISOString(),
      minutes: service.minutes,
      details: answers,
      note: note || null,
      status: 'pending',
      history: [historyItem(`Request sent to ${asked.length === 1 ? '1 pastor' : `${asked.length} pastors`} free then: ${asked.map((p) => p.name).join(', ')}`, name)],
    };
    let saved = null;
    for (let i = 0; i < 4 && !saved; i += 1) {
      const { data, error } = await db.from(BOOKINGS).insert({ ...row, ref: newRef() }).select('*').single();
      if (!error) { saved = data; break; }
      if (error.code !== '23505') throw error;
    }
    if (!saved) throw new Error('Could not make a booking number.');
    await audit(actor, 'booking_created', saved, `${name} asked for ${service.name} on ${ymd} ${hm} (sent to ${asked.length} pastors)`);
    await announce('opened', saved, { origin: new URL(request.url).origin });
    const names = Object.fromEntries(asked.map((p) => [p.id, p.name]));
    return NextResponse.json({ success: true, booking: shapeBooking(saved, { names }) }, { headers: NO_STORE });
  } catch (error) {
    return oops('POST', error);
  }
}

