import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { shapeLineup, churchDate } from '@/lib/ministryApp';
import { fullNameOf } from '@/lib/ministryAuth';
import { getUserRoles } from '@/lib/permissions';

// ============================================================
// Lineup attendance (Assign Lineup > My Lineups > Attendance)
// List of Modules, Song Leader Functions 4: "Record and manage attendance".
// The Song Leader of a lineup - or an Admin / Super Admin - marks who of that
// lineup's team came to the service or to its practice. The rows go to the
// same `attendance` table as the Admin's Attendance page and the Ministry
// app's GPS check-in, so they show in Reports, the Pastor's overview and
// Joyful Cares.
//
// GET  ?scheduleId=&date=&actorId=   the team, matched to accounts by name,
//                                    with what is already recorded that day
// POST { actorId, scheduleId, date, records: [{ userId, status }] }
//
// actorId is the browser's word (see lib/actor.js): it is checked against the
// account and the lineup here, like the other lineup routes.
// ============================================================

const STATUSES = ['Present', 'Late', 'Absent', 'Excused'];
const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const key = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

// The caller and the lineup, or a reason they may not see it.
async function loadContext(actorId, scheduleId) {
  if (!actorId) return { error: bad('Please sign in first.', 401) };
  if (!scheduleId) return { error: bad('Choose a lineup.') };
  const [{ data: actor }, { data: row }] = await Promise.all([
    supabaseAdmin.from('users').select('id, firstname, lastname, role, additional_roles, is_active').eq('id', String(actorId)).maybeSingle(),
    supabaseAdmin.from('schedules').select('*').eq('schedule_id', String(scheduleId)).maybeSingle(),
  ]);
  if (!actor || actor.is_active === false) return { error: bad('Please sign in again.', 401) };
  if (!row) return { error: bad('That lineup was not found.', 404) };
  const held = getUserRoles(actor);
  const isAdmin = held.includes('Admin') || held.includes('Super Admin');
  const isLeader = key(row.song_leader) && key(row.song_leader) === key(fullNameOf(actor));
  if (!isAdmin && !isLeader) return { error: bad('Only the Song Leader of this lineup or an Admin can record its attendance.', 403) };
  return { actor, row };
}

// Which day: the service (default) or the practice.
function sessionFor(row, date) {
  if (!date || date === row.schedule_date) return { date: row.schedule_date, session: 'Service' };
  if (row.practice_date && date === row.practice_date) return { date: row.practice_date, session: 'Practice' };
  return null;
}

// The lineup's team by part, each person matched to one account by full name.
async function loadRoster(actor, row, date) {
  const l = shapeLineup(row, actor, {});
  const groups = [
    { key: 'leader', title: 'Song Leader', people: l.songLeader ? [{ name: l.songLeader.name, part: 'Song Leader' }] : [] },
    { key: 'backup', title: 'Backup Singers', people: l.backupSingers.map((p) => ({ name: p.name, part: 'Backup Singer' })) },
    { key: 'musicians', title: 'Musicians', people: l.musicians.map((p) => ({ name: p.name, part: p.instrument })) },
    { key: 'dancers', title: 'Dancers', people: l.dancers.map((p) => ({ name: p.name, part: 'Dancer' })) },
  ].filter((g) => g.people.length);

  const { data: users, error } = await supabaseAdmin.from('users')
    .select('id, firstname, lastname, profile_picture, is_active').neq('is_active', false);
  if (error) throw error;
  const byName = new Map();
  (users || []).forEach((u) => {
    const k = key(fullNameOf(u));
    byName.set(k, [...(byName.get(k) || []), u]);
  });

  const people = groups.flatMap((g) => g.people);
  people.forEach((p) => {
    const found = byName.get(key(p.name)) || [];
    p.userId = found.length === 1 ? found[0].id : null;
    p.picture = found.length === 1 ? found[0].profile_picture || null : null;
    p.note = found.length > 1 ? 'Two accounts have this name' : found.length === 0 ? 'No account with this name' : null;
  });

  const ids = [...new Set(people.map((p) => p.userId).filter(Boolean))];
  const [recorded, excuses] = await Promise.all([
    ids.length ? supabaseAdmin.from('attendance').select('user_id, status').eq('event_date', date).in('user_id', ids) : { data: [] },
    ids.length ? supabaseAdmin.from('lineup_excuses').select('user_id, status').eq('excuse_date', date).eq('status', 'Approved').in('user_id', ids) : { data: [] },
  ]);
  const statusOf = new Map((recorded.data || []).map((r) => [r.user_id, r.status]));
  const excused = new Set((excuses.data || []).map((r) => r.user_id));
  people.forEach((p) => {
    p.status = p.userId ? statusOf.get(p.userId) || null : null;
    p.approvedExcuse = p.userId ? excused.has(p.userId) : false;
  });
  return groups;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const ctx = await loadContext(searchParams.get('actorId'), searchParams.get('scheduleId'));
    if (ctx.error) return ctx.error;
    const { actor, row } = ctx;
    const which = sessionFor(row, searchParams.get('date'));
    if (!which) return bad('That date is not this lineup’s service or practice.');
    const roster = await loadRoster(actor, row, which.date);
    const today = churchDate();
    return NextResponse.json({
      success: true,
      data: {
        scheduleId: row.schedule_id,
        serviceDate: row.schedule_date,
        practiceDate: row.practice_date || null,
        practiceTime: row.practice_time || null,
        date: which.date,
        session: which.session,
        today,
        canSave: which.date <= today,
        roster,
      },
    });
  } catch (error) {
    console.error('GET /api/lineup/attendance error:', error);
    return bad('Could not load the attendance right now.', 500);
  }
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return bad('Nothing to save.'); }
  try {
    const ctx = await loadContext(body?.actorId, body?.scheduleId);
    if (ctx.error) return ctx.error;
    const { actor, row } = ctx;
    const which = sessionFor(row, body?.date);
    if (!which) return bad('That date is not this lineup’s service or practice.');
    if (which.date > churchDate()) return bad(`Attendance for the ${which.session.toLowerCase()} can be recorded on the day itself or after.`);

    const roster = await loadRoster(actor, row, which.date);
    const onTeam = new Set(roster.flatMap((g) => g.people).map((p) => p.userId).filter(Boolean));
    const records = (Array.isArray(body?.records) ? body.records : [])
      .filter((r) => r && onTeam.has(r.userId) && STATUSES.includes(r.status));
    if (!records.length) return bad('Mark at least one person first.');

    const marker = fullNameOf(actor);
    let saved = 0;
    for (const r of records) {
      const { data: existing } = await supabaseAdmin.from('attendance').select('id')
        .eq('user_id', r.userId).eq('event_date', which.date).limit(1);
      if (existing && existing.length) {
        const { error } = await supabaseAdmin.from('attendance')
          .update({ status: r.status, marked_by: actor.id, schedule_id: row.id })
          .eq('id', existing[0].id);
        if (error) throw error;
      } else {
        const base = {
          user_id: r.userId,
          schedule_id: row.id,
          event_date: which.date,
          status: r.status,
          marked_by: actor.id,
          notes: `Recorded by ${marker} (${which.session})`,
        };
        // Same labels as the Ministry app's check-in (ministry_app_v1_3.sql).
        const extra = { session_type: which.session === 'Service' ? 'Sunday Service' : 'Practice', source: 'manual' };
        let { error } = await supabaseAdmin.from('attendance').insert([{ ...base, ...extra }]);
        // Before the Ministry app 1.3 migration these columns are missing: save without them.
        if (error && (error.code === 'PGRST204' || error.code === '42703' || /column/i.test(error.message || ''))) {
          ({ error } = await supabaseAdmin.from('attendance').insert([base]));
        }
        if (error) throw error;
      }
      saved += 1;
    }
    return NextResponse.json({
      success: true,
      message: `Attendance saved for ${saved} ${saved === 1 ? 'person' : 'people'} (${which.session.toLowerCase()}).`,
      data: { saved },
    });
  } catch (error) {
    console.error('POST /api/lineup/attendance error:', error);
    return bad('Could not save the attendance right now. Please try again.', 500);
  }
}
