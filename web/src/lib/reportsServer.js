// ============================================================
// Reports & Logs, server side.
// SERVER ONLY: reads with the service-role client.
//
//   reportFacts(period, { withGiving })   everything the Reports page shows
//   peopleRows({ contacts })               the member directory download
//   attendanceRegister(month)              a month of Sunday marks, per person
//   auditRows({ days, limit })             the log, with names put back
//   cachedReportFacts()                    reportFacts, one read a minute
// ============================================================

import { supabaseAdmin } from '@/lib/supabase';
import { cached, cacheInvalidate } from '@/lib/serverCache';
import { getUserRoles } from '@/lib/permissions';
import {
  addDaysKey, addMonths, manilaDay, manilaStartIso, monthKey, monthLabel, pct, periodRange,
} from '@/lib/reportsLogs';

const PAGE = 1000;
const nameOf = (u) => [u?.firstname, u?.lastname].filter(Boolean).join(' ').trim();
const quiet = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

// Every row of a select, a thousand at a time (a response stops at 1,000).
async function readAll(build, max = 30 * PAGE) {
  const rows = [];
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

async function headCount(build) {
  const { count, error } = await build();
  if (error) throw error;
  return count || 0;
}

const inRange = (iso, a, b) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) && (a === null || t >= a) && t < b;
};
const tally = (list, key) => {
  const m = new Map();
  list.forEach((x) => { const k = key(x); if (k) m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

/**
 * The Reports page, for one period. withGiving: only for those who manage
 * giving (Admin, Super Admin) - a Pastor's report leaves the money out.
 */
export async function reportFacts(periodKey, { withGiving = false, now = new Date() } = {}) {
  const p = periodRange(periodKey, now);
  const today = p.end;
  const end = Date.parse(manilaStartIso(addDaysKey(today, 1)));
  const start = p.start ? Date.parse(manilaStartIso(p.start)) : null;
  const prevStart = p.prevStart ? Date.parse(manilaStartIso(p.prevStart)) : null;
  const prevEnd = p.prevEnd ? Date.parse(manilaStartIso(addDaysKey(p.prevEnd, 1))) : null;
  const startIso = start === null ? null : new Date(start).toISOString();
  const endIso = new Date(end).toISOString();

  const users = await readAll(() => supabaseAdmin.from('users')
    .select('id, firstname, lastname, role, additional_roles, status, ministry, is_active, created_at').order('created_at', { ascending: true }));

  const active = users.filter((u) => u.is_active !== false && u.status !== 'Deactivated');
  const verified = users.filter((u) => u.status === 'Verified').length;
  const waitingList = active.filter((u) => u.status !== 'Verified');
  const todayMs = Date.parse(manilaStartIso(today));
  const newIn = users.filter((u) => inRange(u.created_at, start, end)).length;
  const newBefore = prevStart === null ? null : users.filter((u) => inRange(u.created_at, prevStart, prevEnd)).length;

  // Accounts by month, oldest first, ending with this month.
  const thisMonth = monthKey(today);
  const monthKeys = Array.from({ length: p.months }, (_, i) => monthKey(addMonths(`${thisMonth}-01`, i - (p.months - 1))));
  const byMonth = new Map(monthKeys.map((k) => [k, 0]));
  users.forEach((u) => {
    const k = monthKey(manilaDay(u.created_at || now));
    if (byMonth.has(k)) byMonth.set(k, byMonth.get(k) + 1);
  });

  const total = users.length;
  const roles = tally(users, (u) => u.role || 'No role').map(([name, count]) => ({ name, count, pct: pct(count, total) }));
  const ministries = tally(active, (u) => (u.ministry && u.ministry !== 'None' ? u.ministry : '')).map(([name, count]) => ({ name, count }));

  const VERIFIED_REG = ['registered', 'payment_verified', 'paid_pending_turnover'];
  const [events, schedules, upcomingSchedules, schedulesIn, posts, postsIn, announcements, regsIn, attendance, prevAttendance, visitors, giving] = await Promise.all([
    quiet(() => readAll(() => supabaseAdmin.from('events').select('id, title, event_date, end_date, location, is_published').eq('is_active', true)), []),
    quiet(() => headCount(() => supabaseAdmin.from('schedules').select('id', { count: 'exact', head: true })), 0),
    quiet(() => headCount(() => supabaseAdmin.from('schedules').select('id', { count: 'exact', head: true }).gte('schedule_date', today)), 0),
    quiet(() => headCount(() => {
      let q = supabaseAdmin.from('schedules').select('id', { count: 'exact', head: true }).lte('schedule_date', today);
      if (p.start) q = q.gte('schedule_date', p.start);
      return q;
    }), 0),
    quiet(() => headCount(() => supabaseAdmin.from('community_posts').select('id', { count: 'exact', head: true }).eq('is_active', true)), 0),
    quiet(() => headCount(() => {
      let q = supabaseAdmin.from('community_posts').select('id', { count: 'exact', head: true }).eq('is_active', true).lt('created_at', endIso);
      if (startIso) q = q.gte('created_at', startIso);
      return q;
    }), 0),
    quiet(() => headCount(() => supabaseAdmin.from('announcements').select('id', { count: 'exact', head: true }).eq('is_active', true)), 0),
    quiet(() => headCount(() => {
      let q = supabaseAdmin.from('event_registrations').select('id', { count: 'exact', head: true }).neq('status', 'cancelled').is('deleted_at', null).lt('created_at', endIso);
      if (startIso) q = q.gte('created_at', startIso);
      return q;
    }), null),
    // Attendance: the whole period, or the last 12 months for "all time".
    quiet(() => readAll(() => supabaseAdmin.from('attendance').select('user_id, event_date, status')
      .gte('event_date', p.start || addMonths(today, -12)).lte('event_date', today)), null),
    p.prevStart ? quiet(() => readAll(() => supabaseAdmin.from('attendance').select('event_date, status')
      .gte('event_date', p.prevStart).lte('event_date', p.prevEnd)), null) : null,
    quiet(() => headCount(() => {
      let q = supabaseAdmin.from('visit_requests').select('id', { count: 'exact', head: true }).lt('created_at', endIso);
      if (startIso) q = q.gte('created_at', startIso);
      return q;
    }), null),
    withGiving ? quiet(async () => {
      const read = (a, b) => readAll(() => {
        let q = supabaseAdmin.from('giving_gifts').select('amount, fund, given_at').eq('status', 'successful').lt('given_at', new Date(b).toISOString());
        if (a !== null) q = q.gte('given_at', new Date(a).toISOString());
        return q;
      });
      const [now1, before, pending] = await Promise.all([
        read(start, end),
        prevStart === null ? Promise.resolve(null) : read(prevStart, prevEnd),
        headCount(() => supabaseAdmin.from('giving_gifts').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
      ]);
      const sum = (list) => list.reduce((t, g) => t + (Number(g.amount) || 0), 0);
      const funds = tally(now1, (g) => g.fund).map(([fund]) => ({ fund, amount: sum(now1.filter((g) => g.fund === fund)) }));
      return { confirmedTotal: sum(now1), gifts: now1.length, prevTotal: before ? sum(before) : null, pending, funds };
    }, null) : null,
  ]);

  const upcoming = events
    .filter((e) => e.is_published !== false && String(e.end_date || e.event_date || '') >= today)
    .sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)));
  let next = null;
  if (upcoming[0]) {
    const ev = upcoming[0];
    const regs = await quiet(() => readAll(() => supabaseAdmin.from('event_registrations').select('status')
      .eq('event_id', ev.id).neq('status', 'cancelled').is('deleted_at', null)), []);
    next = {
      title: ev.title,
      date: String(ev.event_date || '').slice(0, 10),
      location: ev.location || null,
      registered: regs.length,
      verified: regs.filter((r) => VERIFIED_REG.includes(r.status)).length,
    };
  }

  const summarise = (rows) => {
    if (!rows) return null;
    const services = new Set(rows.map((r) => r.event_date)).size;
    const c = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
    rows.forEach((r) => { if (c[r.status] !== undefined) c[r.status] += 1; });
    return {
      services,
      present: c.Present,
      late: c.Late,
      absent: c.Absent,
      excused: c.Excused,
      avgPerService: services ? Math.round((c.Present + c.Late) / services) : 0,
    };
  };
  const att = summarise(attendance);
  const prevAtt = summarise(prevAttendance);

  return {
    period: { key: p.key, label: p.label, short: p.short, prevShort: p.prevShort || null, start: p.start, end: p.end },
    people: {
      total,
      verified,
      verifiedPct: pct(verified, total),
      waiting: waitingList.length,
      newInPeriod: newIn,
      newBefore,
      deactivated: users.length - active.length,
    },
    roles,
    ministries,
    months: monthKeys.map((k) => ({ key: k, label: monthLabel(k), count: byMonth.get(k) || 0, current: k === thisMonth })),
    waitingOldest: waitingList
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(0, 30)
      .map((u) => ({
        id: u.id,
        name: nameOf(u) || 'No name',
        role: u.role || '',
        signedUp: u.created_at ? manilaDay(u.created_at) : '',
        days: u.created_at ? Math.max(0, Math.round((todayMs - Date.parse(manilaStartIso(manilaDay(u.created_at)))) / 86400000)) : null,
      })),
    events: { active: events.length, upcoming: upcoming.length, next, registrationsInPeriod: regsIn },
    worship: { schedules, upcoming: upcomingSchedules, inPeriod: schedulesIn },
    community: { posts, postsInPeriod: postsIn },
    announcements: { live: announcements },
    attendance: att ? { ...att, prevAvgPerService: prevAtt ? prevAtt.avgPerService : null, prevServices: prevAtt ? prevAtt.services : null } : null,
    visitors: visitors === null ? null : { inPeriod: visitors },
    giving,
    generatedAt: new Date().toISOString(),
  };
}

/** The member directory: everyone, by name. Contacts only when asked for. */
export async function peopleRows({ contacts = false } = {}) {
  const cols = `id, member_id, firstname, lastname, role, additional_roles, ministry, sub_role, status, is_active, created_at${contacts ? ', email, phone' : ''}`;
  let rows;
  try {
    rows = await readAll(() => supabaseAdmin.from('users').select(cols).order('lastname', { ascending: true }));
  } catch (e) {
    if (!contacts) throw e;
    // An older database without the phone column.
    rows = await readAll(() => supabaseAdmin.from('users').select(cols.replace(', phone', '')).order('lastname', { ascending: true }));
  }
  return rows.map((u) => ({
    name: nameOf(u) || 'No name',
    memberId: u.member_id || '',
    roles: getUserRoles(u).join(', '),
    ministry: u.ministry && u.ministry !== 'None' ? u.ministry : '',
    position: u.sub_role || '',
    status: u.is_active === false ? 'Switched off' : (u.status || ''),
    joined: u.created_at ? manilaDay(u.created_at) : '',
    ...(contacts ? { email: u.email || '', phone: u.phone || '' } : {}),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/** One month of attendance marks: the dates with any mark, and each person's mark on each. */
export async function attendanceRegister(month) {
  const m = /^\d{4}-\d{2}$/.test(String(month)) ? month : monthKey(manilaDay());
  const first = `${m}-01`;
  const last = addDaysKey(addMonths(first, 1), -1);
  const rows = await readAll(() => supabaseAdmin.from('attendance').select('user_id, event_date, status')
    .gte('event_date', first).lte('event_date', last));
  const dates = [...new Set(rows.map((r) => r.event_date))].sort();
  const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const users = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('users').select('id, firstname, lastname, ministry').in('id', ids.slice(i, i + 200));
    if (error) throw error;
    users.push(...(data || []));
  }
  const byId = new Map(users.map((u) => [u.id, u]));
  const SHORT = { Present: 'P', Late: 'L', Absent: 'A', Excused: 'E' };
  const people = new Map();
  rows.forEach((r) => {
    if (!r.user_id) return;
    const u = byId.get(r.user_id);
    const p = people.get(r.user_id) || { name: nameOf(u) || 'Unknown', ministry: u?.ministry && u.ministry !== 'None' ? u.ministry : '', marks: {} };
    // Two marks on one day (two services): the better one counts.
    const mark = SHORT[r.status] || '';
    const had = p.marks[r.event_date];
    if (!had || 'PLEA'.indexOf(mark) < 'PLEA'.indexOf(had)) p.marks[r.event_date] = mark;
    people.set(r.user_id, p);
  });
  return {
    month: m,
    dates,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/**
 * The audit log for the last `days` days, newest first, with the name and
 * role of each user_id put back (routes that saved only the id showed as
 * "System"). One more row than `limit` is read, to say whether there is more.
 */
export async function auditRows({ days = 7, limit = 2000 } = {}) {
  const lim = Math.max(1, Math.min(5000, Number(limit) || 2000));
  const since = days && Number(days) > 0 ? manilaStartIso(addDaysKey(manilaDay(), -(Number(days) - 1))) : null;
  const build = () => {
    const q = supabaseAdmin.from('audit_logs').select('*').order('created_at', { ascending: false });
    return since ? q.gte('created_at', since) : q;
  };
  const rows = [];
  for (let from = 0; from <= lim; from += PAGE) {
    const { data, error } = await build().range(from, Math.min(from + PAGE, lim + 1) - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  const more = rows.length > lim;
  const list = rows.slice(0, lim);
  const ids = [...new Set(list.map((r) => r.user_id).filter(Boolean))];
  const people = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabaseAdmin.from('users').select('id, firstname, lastname, role, additional_roles').in('id', ids.slice(i, i + 200));
    (data || []).forEach((u) => people.set(u.id, u));
  }
  return {
    more,
    rows: list.map((r) => {
      const u = r.user_id ? people.get(r.user_id) : null;
      return { ...r, actor_name: u ? nameOf(u) : null, actor_role: u ? getUserRoles(u).join(', ') : null };
    }),
  };
}

/** A line in the log for a download: who took which report, in which format. */
export async function logDownload(actor, { report, format, detail }) {
  try {
    await supabaseAdmin.from('audit_logs').insert({
      user_id: actor.id,
      user_name: nameOf(actor),
      action: 'download',
      resource: 'report',
      resource_id: null,
      details: `Downloaded "${String(report).slice(0, 120)}" as ${String(format).toUpperCase().slice(0, 8)}${detail ? ` (${String(detail).slice(0, 160)})` : ''}`,
    });
  } catch { /* the file is already on their screen */ }
}

/** reportFacts, shared for a minute between the page and Joy (both read it on open). */
export function cachedReportFacts(periodKey, { withGiving = false, fresh = false } = {}) {
  const key = `reports:facts:${periodKey}:${withGiving ? 'g' : 'n'}`;
  if (fresh) cacheInvalidate(key);
  return cached(key, 60 * 1000, () => reportFacts(periodKey, { withGiving }));
}
