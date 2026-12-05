import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { NO_STORE } from '@/lib/watchAccess';
import { addDays, dayPlan, isOfficeUser, isPastorUser, isYmd, phInstant, phParts, todayYmd } from '@/lib/bookings';
import {
  BOOKINGS, BOOKINGS_MIGRATION_NOTE, churchServicesBetween, listPastors, loadActor, meetingsOf, planFor,
  requesterKinds, shapeBooking, tableMissing,
} from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// GET /api/bookings/calendar?actorId=..&from=YYYY-MM-DD&days=1..42[&pastorId=..]
// My calendar: a pastor's bookings (every status but cancelled), the open
// requests sent to them that nobody took yet (first to accept), the church's
// services, their meetings, and which days are off. The office may open any
// pastor's.
// -> { pastor, pastors?, from, to, plan: { ymd: { s, from, to, why } },
//      bookings: [...], services: [{ ymd, hm, minutes, name }], meetings: [{ id, title, location, at }] }
//
// GET ...&all=1 (the office, up to 7 days): every pastor side by side.
// -> { from, to, pastors: [{ id, name, initials, photo, plan: { ymd: plan } }],
//      bookings: [...every booking, with or without a pastor],
//      services, meetings: [{ id, title, location, at, ymd, for: [pastorId] }] }
// ============================================================

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const actor = await loadActor(q.get('actorId'));
  if (!actor) return bad('Please sign in again.', 401);
  const office = isOfficeUser(actor);
  const from = isYmd(q.get('from')) ? q.get('from') : todayYmd();
  const lo = phInstant(from).toISOString();

  try {
    const pastors = await listPastors();
    const names = Object.fromEntries(pastors.map((p) => [p.id, p.name]));

    // ---- every pastor, side by side (the office)
    if (q.get('all') === '1') {
      if (!office) return bad('Only the church office can see every pastor.', 403);
      const days = Math.min(Math.max(Number(q.get('days')) || 1, 1), 7);
      const to = addDays(from, days - 1);
      const hi = phInstant(addDays(to, 1)).toISOString();
      const ids = pastors.map((p) => p.id);
      const [plans, rows, meetings] = await Promise.all([
        planFor(ids, from, to),
        db.from(BOOKINGS).select('*').neq('status', 'cancelled').gte('start_at', lo).lt('start_at', hi).order('start_at'),
        meetingsOf(ids, lo, hi).catch(() => []),
      ]);
      if (rows.error) throw rows.error;
      const kinds = await requesterKinds((rows.data || []).map((r) => r.requester_id));
      return NextResponse.json({
        success: true, from, to,
        pastors: pastors.map((p) => {
          const plan = {};
          for (let d = from; d <= to; d = addDays(d, 1)) plan[d] = dayPlan(d, plans[p.id]);
          return { id: p.id, name: p.name, initials: p.initials, photo: p.photo, plan };
        }),
        bookings: (rows.data || []).filter((r) => r.status !== 'declined' || !r.pastor_id)
          .map((r) => shapeBooking(r, { side: 'office', requesterKind: kinds[r.requester_id] || null, names })),
        services: churchServicesBetween(from, to),
        meetings: meetings.map((m) => ({ id: m.id, title: m.title, location: m.location, at: m.at, ymd: phParts(m.at).ymd, for: m.for })),
      }, { headers: NO_STORE });
    }

    // ---- one pastor
    let pastorId = q.get('pastorId') || (isPastorUser(actor) ? actor.id : '');
    if (pastorId !== actor.id && !office) return bad('You can only see your own calendar.', 403);
    const days = Math.min(Math.max(Number(q.get('days')) || 7, 1), 42);
    const to = addDays(from, days - 1);
    const hi = phInstant(addDays(to, 1)).toISOString();
    if (!pastorId && office) pastorId = pastors[0]?.id || '';
    const pastor = pastors.find((p) => p.id === pastorId);
    const base = { success: true, from, to, pastors: office ? pastors.map(({ id, name, initials }) => ({ id, name, initials })) : undefined };
    if (!pastor) return NextResponse.json({ ...base, pastor: null, plan: {}, bookings: [], services: churchServicesBetween(from, to), meetings: [] }, { headers: NO_STORE });

    const [plans, rows, meetings, openRows] = await Promise.all([
      planFor([pastorId], from, to),
      db.from(BOOKINGS).select('*').eq('pastor_id', pastorId).neq('status', 'cancelled').gte('start_at', lo).lt('start_at', hi).order('start_at'),
      meetingsOf([pastorId], lo, hi).catch(() => []),
      // Sent to this pastor, nobody took it yet: a dashed block they can accept.
      db.from(BOOKINGS).select('*').eq('status', 'pending').is('pastor_id', null).contains('asked_pastors', [pastorId])
        .gte('start_at', lo).lt('start_at', hi).order('start_at'),
    ]);
    if (rows.error) throw rows.error;
    if (openRows.error) throw openRows.error;
    // A suggested new time shows on its own day too.
    const { data: moved } = await db.from(BOOKINGS).select('*').eq('pastor_id', pastorId).eq('status', 'new_time')
      .gte('proposed_start_at', lo).lt('proposed_start_at', hi);
    const all = [...(rows.data || []), ...(openRows.data || [])];
    (moved || []).forEach((m) => { if (!all.some((r) => r.id === m.id)) all.push(m); });
    const kinds = await requesterKinds(all.map((r) => r.requester_id));
    const plan = {};
    for (let d = from; d <= to; d = addDays(d, 1)) plan[d] = dayPlan(d, plans[pastorId]);

    return NextResponse.json({
      ...base,
      pastor: { id: pastor.id, name: pastor.name, initials: pastor.initials },
      plan,
      bookings: all.map((r) => shapeBooking(r, { side: 'pastor', requesterKind: kinds[r.requester_id] || null, viewerId: pastorId, names })),
      services: churchServicesBetween(from, to),
      meetings: meetings.map((m) => ({ id: m.id, title: m.title, location: m.location, at: m.at, ymd: phParts(m.at).ymd })),
    }, { headers: NO_STORE });
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
    console.error('bookings calendar:', error?.message || error);
    return bad('The calendar could not be loaded. Please try again.', 500);
  }
}
