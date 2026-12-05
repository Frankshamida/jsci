import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireMinistryUser } from '@/lib/ministryAuth';
import { canPlot, churchDate } from '@/lib/ministryApp';
import { splitSubRole } from '@/lib/permissions';
import { LINEUP_INSTRUMENTS } from '@/lib/userRoles';
import { saveLineup, deleteLineup } from '@/lib/pawServer';
import { appActor, appAnswer } from '@/lib/pawApp';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// ============================================================
// JSCI Ministry app - the Schedule Plotter's month
//   GET     ?month=YYYY-MM (or ?scheduleId=)  the month's lineups, who can
//           be plotted, and who is excused
//   POST    plot a new lineup
//   PUT     change who is on a lineup, or its dates (never its songs)
//   DELETE  ?scheduleId=  remove a lineup
// The saving itself is the website's /api/schedules, so the Monthly Planner
// and the app follow the same rules (one person, one part; one lineup a date).
// ============================================================

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const MONTH = /^\d{4}-\d{2}$/;
const TOKENS = LINEUP_INSTRUMENTS.map((i) => i.token);


// The signed-in Ministry Member, when they may plot.
async function plotter(request) {
  const auth = await requireMinistryUser(request);
  if (auth.response) return auth;
  // 400, not 403: the app reads a 403 as "your session ended" and signs out.
  if (!canPlot(auth.user)) return { response: bad('Only the Schedule Plotter can do this.', 400) };
  return auth;
}

function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  return { first: `${month}-01`, last: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

function sundaysOf(month) {
  const [y, m] = month.split('-').map(Number);
  const out = [];
  for (let d = new Date(Date.UTC(y, m - 1, 1)); d.getUTCMonth() === m - 1; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const shapeLineup = (s) => ({
  scheduleId: s.schedule_id,
  date: s.schedule_date,
  practiceDate: s.practice_date || null,
  practiceTime: s.practice_time || null,
  songLeader: s.song_leader || null,
  backupSingers: s.backup_singers || [],
  musicians: Object.fromEntries(TOKENS.map((t) => [t, s.musicians?.[t] || []])),
  dancers: s.dancers || [],
  songCount: (s.slow_songs || []).length + (s.fast_songs || []).length,
  hasSubstitute: !!s.original_song_leader,
});

// Who can be put in each part: the same lists as the website's Monthly Planner
// (/api/lineup/singers), so nobody is plottable in one and not the other.
async function plottablePeople() {
  const base = () => supabase.from('users')
    .select('id, firstname, lastname, sub_role, profile_picture')
    .eq('is_active', true).eq('status', 'Verified').eq('ministry', 'Praise And Worship')
    .order('firstname', { ascending: true });
  const [leaders, backups, musicians, dancers] = await Promise.all([
    base().ilike('sub_role', '%Song Leaders%'),
    base().ilike('sub_role', '%Backup Singer%'),
    base().ilike('sub_role', '%Instrumentalist%'),
    base().ilike('sub_role', '%Dancer%'),
  ]);
  const err = leaders.error || backups.error || musicians.error || dancers.error;
  if (err) throw err;
  const person = (u) => ({ id: u.id, name: `${u.firstname} ${u.lastname}`.trim(), picture: u.profile_picture || null });
  return {
    songLeaders: (leaders.data || []).map(person),
    backupSingers: (backups.data || []).map(person),
    musicians: (musicians.data || []).map((u) => ({ ...person(u), instruments: TOKENS.filter((t) => splitSubRole(u.sub_role).includes(t)) })),
    dancers: (dancers.data || []).map(person),
  };
}

// ---- GET ----
export async function GET(request) {
  const auth = await plotter(request);
  if (auth.response) return auth.response;

  try {
    const params = new URL(request.url).searchParams;
    const today = churchDate();
    let month = params.get('month') || today.slice(0, 7);
    const scheduleId = params.get('scheduleId');
    if (scheduleId) {
      const { data: one } = await supabase.from('schedules').select('schedule_date').eq('schedule_id', scheduleId).maybeSingle();
      if (!one) return bad('Lineup not found.', 404);
      month = one.schedule_date.slice(0, 7);
    }
    if (!MONTH.test(month)) return bad('Pick a month.');
    const { first, last } = monthBounds(month);

    const [schedules, excuses, people] = await Promise.all([
      supabase.from('schedules').select('*').gte('schedule_date', first).lte('schedule_date', last).order('schedule_date', { ascending: true }),
      supabase.from('lineup_excuses').select('user_id, user_name, excuse_date, status, role_type')
        .gte('excuse_date', first).lte('excuse_date', last).in('status', ['Pending', 'Approved']),
      plottablePeople(),
    ]);
    if (schedules.error) throw schedules.error;

    return NextResponse.json({
      success: true,
      data: {
        month,
        today,
        sundays: sundaysOf(month),
        lineups: (schedules.data || []).map(shapeLineup),
        people,
        excuses: (excuses.data || []).map((e) => ({ userId: e.user_id, name: e.user_name, date: e.excuse_date, status: e.status, roleType: e.role_type || 'Song Leader' })),
      },
    });
  } catch (error) {
    console.error('GET /api/ministry/planner error:', error);
    return bad('Could not load the month. Pull down to try again.', 500);
  }
}

// ---- POST / PUT / DELETE ----
// The same rules as the website's Lineup Planner (lib/pawServer.js): one
// person, one part; nobody excused that day can be put on; one lineup a date;
// everyone added, moved or taken off is told, and pastors hear if a part is
// left empty. Media and the call time set on the website are kept.
async function viaShared(request, run, where) {
  const auth = await plotter(request);
  if (auth.response) return auth.response;
  try {
    const actor = await appActor(auth.user);
    if (!actor) return bad('Account not found.');
    return appAnswer(await run(actor));
  } catch (error) {
    console.error(`${where} error:`, error);
    return bad('Could not save the lineup. Try again.', 500);
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const { scheduleId, ...rest } = body; // eslint-disable-line no-unused-vars
  return viaShared(request, (actor) => saveLineup(actor, rest), 'POST /api/ministry/planner');
}

export async function PUT(request) {
  const body = await request.json().catch(() => ({}));
  if (!body.scheduleId) return bad('Lineup not found. It may have been removed.', 404);
  return viaShared(request, (actor) => saveLineup(actor, body), 'PUT /api/ministry/planner');
}

export async function DELETE(request) {
  const scheduleId = new URL(request.url).searchParams.get('scheduleId');
  return viaShared(request, (actor) => deleteLineup(actor, scheduleId), 'DELETE /api/ministry/planner');
}
