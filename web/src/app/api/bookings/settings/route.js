import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { NO_STORE } from '@/lib/watchAccess';
import {
  ACTIVE_STATUSES, BOOKING_LIMITS, RULE_CHOICES, addDays, addMonths, isHm, isOfficeUser, isPastorUser, isYmd,
  normalizeRules, normalizeWeekly, phInstant, phParts, todayYmd,
} from '@/lib/bookings';
import {
  BOOKINGS, BOOKINGS_MIGRATION_NOTE, fullName, listPastors, loadActor, planFor, tableMissing, tell,
} from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// /api/bookings/settings - a pastor's My availability
//   GET ?actorId=..&from=YYYY-MM&months=3[&pastorId=.. for the office]
//       -> { pastor, weekly, rules, days: { ymd: { s, from, to } }, away: [...],
//            booked: { ymd: ['Wedding Ceremony', ...] } }
//   PUT { actorId, days: [{ ymd, s: open|some|off|null, from?, to? }], weekly?, rules? }
//       marks days (null: back to the weekly hours) and saves the week and rules
//   POST { actorId, action: 'add-away', start, end, reason }
//        { actorId, action: 'remove-away', id }
//        { actorId, action: 'ask-reassign', ymd }  the office is asked to give
//                                                  that day's bookings to another pastor
// A pastor changes only their own; the office may look at anyone's.
// ============================================================

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });
const fail = (where, error) => {
  if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
  console.error(`bookings settings ${where}:`, error?.message || error);
  return bad('Something went wrong on our side. Please try again.', 500);
};
const line = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

async function who(actorId, pastorId) {
  const actor = await loadActor(actorId);
  if (!actor) return { error: 'Please sign in again.', status: 401 };
  if (pastorId && pastorId !== actor.id) {
    if (!isOfficeUser(actor)) return { error: 'You can only see your own availability.', status: 403 };
    return { actor, pastorId };
  }
  if (!isPastorUser(actor)) return { error: 'Only pastors set their availability.', status: 403 };
  return { actor, pastorId: actor.id };
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const gate = await who(q.get('actorId'), q.get('pastorId'));
  if (gate.error) return bad(gate.error, gate.status);
  const fromMonth = /^\d{4}-\d{2}$/.test(q.get('from') || '') ? q.get('from') : todayYmd().slice(0, 7);
  const months = Math.min(Math.max(Number(q.get('months')) || 3, 1), 12);
  const from = `${fromMonth}-01`;
  const to = addDays(addMonths(from, months), -1);
  try {
    const plans = await planFor([gate.pastorId], from, to);
    const plan = plans[gate.pastorId];
    const { data, error } = await db.from(BOOKINGS).select('service_name, start_at, status')
      .eq('pastor_id', gate.pastorId).in('status', ACTIVE_STATUSES)
      .gte('start_at', phInstant(from).toISOString()).lt('start_at', phInstant(addDays(to, 1)).toISOString());
    if (error) throw error;
    const booked = {};
    (data || []).forEach((b) => {
      const d = phParts(b.start_at).ymd;
      (booked[d] = booked[d] || []).push(b.status === 'pending' ? `${b.service_name} (waiting for you)` : b.service_name);
    });
    const pastor = (await listPastors()).find((p) => p.id === gate.pastorId) || { id: gate.pastorId, name: fullName(gate.actor) };
    // The away dates are read for the whole year ahead, not just these months.
    const { data: away } = await db.from('pastor_time_away').select('id, start_date, end_date, reason')
      .eq('pastor_id', gate.pastorId).gte('end_date', todayYmd()).order('start_date');
    return NextResponse.json({
      success: true,
      pastor: { id: pastor.id, name: pastor.name, initials: pastor.initials },
      weekly: plan.weekly, rules: plan.rules, days: plan.days,
      away: (away || []).map((a) => ({ id: a.id, start: a.start_date, end: a.end_date, reason: a.reason || '' })),
      booked, from, to,
    }, { headers: NO_STORE });
  } catch (error) {
    return fail('GET', error);
  }
}

export async function PUT(request) {
  const body = await request.json().catch(() => null);
  if (!body) return bad('That could not be read. Please try again.');
  const gate = await who(body.actorId, null);
  if (gate.error) return bad(gate.error, gate.status);
  const pid = gate.pastorId;
  const today = todayYmd();
  try {
    if (body.weekly || body.rules) {
      const { data: cur } = await db.from('pastor_availability').select('weekly, rules').eq('pastor_id', pid).maybeSingle();
      let weekly = normalizeWeekly(cur?.weekly);
      if (body.weekly) {
        const w = normalizeWeekly(body.weekly);
        for (let d = 0; d < 7; d += 1) if (w[d].s !== 'off' && w[d].from >= w[d].to) return bad('Each day must end after it starts.', 400, { field: 'weekly' });
        weekly = w;
      }
      let rules = normalizeRules(cur?.rules);
      if (body.rules) {
        const r = { ...rules };
        Object.keys(RULE_CHOICES).forEach((k) => { if (body.rules[k] != null) r[k] = Number(body.rules[k]); });
        rules = normalizeRules(r);
      }
      const { error } = await db.from('pastor_availability').upsert({ pastor_id: pid, weekly, rules, updated_at: new Date().toISOString() });
      if (error) throw error;
    }
    const days = Array.isArray(body.days) ? body.days.slice(0, 400) : [];
    const clear = [];
    const put = [];
    for (const d of days) {
      if (!isYmd(d?.ymd) || d.ymd < today) continue;
      if (d.s == null) { clear.push(d.ymd); continue; }
      if (!['open', 'some', 'off'].includes(d.s)) return bad('That mark is not known.');
      const from = d.s === 'off' ? null : (isHm(d.from) ? d.from : null);
      const to = d.s === 'off' ? null : (isHm(d.to) ? d.to : null);
      if (from && to && from >= to) return bad('A day must end after it starts.', 400, { field: 'hours' });
      put.push({ pastor_id: pid, day: d.ymd, status: d.s, from_time: from, to_time: to, updated_at: new Date().toISOString() });
    }
    if (clear.length) {
      const { error } = await db.from('pastor_availability_days').delete().eq('pastor_id', pid).in('day', clear);
      if (error) throw error;
    }
    if (put.length) {
      const { error } = await db.from('pastor_availability_days').upsert(put, { onConflict: 'pastor_id,day' });
      if (error) throw error;
    }
    return NextResponse.json({ success: true, saved: put.length + clear.length }, { headers: NO_STORE });
  } catch (error) {
    return fail('PUT', error);
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return bad('That could not be read. Please try again.');
  const gate = await who(body.actorId, null);
  if (gate.error) return bad(gate.error, gate.status);
  const pid = gate.pastorId;
  try {
    if (body.action === 'add-away') {
      const start = String(body.start || '');
      const end = String(body.end || '');
      if (!isYmd(start) || !isYmd(end)) return bad('Please pick the first and last day.', 400, { field: 'dates' });
      if (end < start) return bad('The last day must be on or after the first.', 400, { field: 'dates' });
      if (end < todayYmd()) return bad('Those days have passed.', 400, { field: 'dates' });
      const reason = line(body.reason, BOOKING_LIMITS.reason) || null;
      const { data, error } = await db.from('pastor_time_away').insert({ pastor_id: pid, start_date: start, end_date: end, reason }).select('id, start_date, end_date, reason').single();
      if (error) throw error;
      return NextResponse.json({ success: true, away: { id: data.id, start: data.start_date, end: data.end_date, reason: data.reason || '' } }, { headers: NO_STORE });
    }
    if (body.action === 'remove-away') {
      const { error } = await db.from('pastor_time_away').delete().eq('id', String(body.id || '')).eq('pastor_id', pid);
      if (error) throw error;
      return NextResponse.json({ success: true }, { headers: NO_STORE });
    }
    if (body.action === 'ask-reassign') {
      const ymd = String(body.ymd || '');
      if (!isYmd(ymd)) return bad('Please pick the day.');
      const { data, error } = await db.from(BOOKINGS).select('*').eq('pastor_id', pid).in('status', ACTIVE_STATUSES)
        .gte('start_at', phInstant(ymd).toISOString()).lt('start_at', phInstant(addDays(ymd, 1)).toISOString());
      if (error) throw error;
      const rows = data || [];
      if (!rows.length) return NextResponse.json({ success: true, count: 0 }, { headers: NO_STORE });
      const { error: upErr } = await db.from(BOOKINGS).update({ needs_reassign: true, updated_at: new Date().toISOString() }).in('id', rows.map((r) => r.id));
      if (upErr) throw upErr;
      const { data: office } = await db.from('users').select('id, email, role, additional_roles, is_active').neq('is_active', false);
      const to = (office || []).filter((u) => isOfficeUser(u)).map((u) => ({ id: u.id, email: u.email }));
      const pastorName = rows[0].pastor_name || fullName(gate.actor);
      await tell(to, {
        origin: new URL(request.url).origin,
        title: `Reassign: ${pastorName} is not available`,
        message: `${pastorName} marked ${ymd} as not available. Please give ${rows.length === 1 ? `the ${rows[0].service_name}` : `these ${rows.length} bookings`} to another pastor: ${rows.map((r) => `${r.service_name} (${r.requester_name})`).join(', ')}.`,
        link: `pastor-bookings?b=${rows[0].id}`,
        type: 'warning',
        email: { rows: rows.map((r) => [r.service_name, `${r.requester_name} · ${r.ref}`]), cta: { path: '/pastor-bookings', label: 'Open Bookings' } },
      });
      return NextResponse.json({ success: true, count: rows.length }, { headers: NO_STORE });
    }
    return bad('That action is not known.');
  } catch (error) {
    return fail('POST', error);
  }
}
