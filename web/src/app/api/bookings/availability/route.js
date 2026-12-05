import { NextResponse } from 'next/server';
import { NO_STORE } from '@/lib/watchAccess';
import { addDays, addMonths, monthCells, serviceBySlug, todayYmd } from '@/lib/bookings';
import { BOOKINGS_MIGRATION_NOTE, holdsFor, listPastors, openSlots, planFor, tableMissing } from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// GET /api/bookings/availability?service=<slug>&month=YYYY-MM[&exceptId=<booking>]
// The booking page's calendar: which days and times are open for this
// service, and which pastor is free at each. Public: it says only WHEN a
// pastor is free, never why not.
// -> { pastors: [{ id, name, initials, title, photo }],
//      days: { 'YYYY-MM-DD': [{ hm, free: [pastorId] }] },
//      month, first, last }   (first/last: the months that can be booked)
// ============================================================

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const service = serviceBySlug(q.get('service'));
  if (!service) return bad('That service was not found.', 404);
  const today = todayYmd();
  const firstMonth = today.slice(0, 7);
  const lastMonth = addMonths(today, 12).slice(0, 7);
  let month = /^\d{4}-\d{2}$/.test(q.get('month') || '') ? q.get('month') : firstMonth;
  if (month < firstMonth) month = firstMonth;
  if (month > lastMonth) month = lastMonth;
  const exceptId = /^[0-9a-f-]{36}$/i.test(q.get('exceptId') || '') ? q.get('exceptId') : null;

  try {
    const pastors = await listPastors();
    const ids = pastors.map((p) => p.id);
    const cells = monthCells(month).filter(Boolean);
    const from = cells[0].ymd < today ? today : cells[0].ymd;
    const to = cells[cells.length - 1].ymd;
    const days = {};
    if (from <= to && ids.length) {
      const [plans, holds] = await Promise.all([planFor(ids, from, to), holdsFor(ids, from, to, { exceptId })]);
      const slots = openSlots({ pastorIds: ids, plans, holds, from, to, minutes: service.minutes });
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const times = new Map();
        ids.forEach((pid) => (slots[pid][d] || []).forEach((s) => {
          if (!times.has(s.hm)) times.set(s.hm, []);
          if (s.ok) times.get(s.hm).push(pid);
        }));
        if (times.size) days[d] = [...times.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([hm, free]) => ({ hm, free }));
      }
    }
    return NextResponse.json({
      success: true,
      month, first: firstMonth, last: lastMonth,
      pastors: pastors.map(({ id, name, initials, title, photo }) => ({ id, name, initials, title, photo })),
      days,
    }, { headers: { 'Cache-Control': 'private, max-age=0, no-store' } });
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
    console.error('bookings availability:', error?.message || error);
    return bad('The open times could not be loaded. Please try again.', 500);
  }
}
