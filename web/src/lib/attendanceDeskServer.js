// ============================================================
// The Attendance desk, server side (Dashboard > Attendance).
// SERVER ONLY: reads and writes with the service-role client.
//
// loadDesk()     one day: the people, their marks, the Sunday lineup and the
//                facts Joy's insights are made of
// saveMarks()    marks set by hand (or by Joy, once a Pastor taps)
// checkIn()      a card tap or a QR scan at the door: Present, or Late after
//                the grace time (for the serving team, after their call time)
// findByQr() / findByCard()   whose ID or card it is
//
// Shared words and rules live in lib/attendanceDesk.js.
// ============================================================

import { supabaseAdmin } from '@/lib/supabase';
import { LINEUP_INSTRUMENTS, lineupParts } from '@/lib/userRoles';
import { RULES } from '@/lib/joyfulCares';
import { uidCandidates, normalizeUid } from '@/lib/rfid';
import {
  HERE, STATUSES, SPECIAL, CALL_BEFORE_MIN, GRACE_MIN, addDays, isLateAt, manilaDate, manilaMinutes, serviceFor, toMin,
} from '@/lib/attendanceDesk';

const key = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const fullName = (u) => [u.firstname, u.lastname].filter(Boolean).join(' ').trim();
const missingColumn = (e) => !!e && (e.code === 'PGRST204' || e.code === '42703' || /column/i.test(e.message || ''));
const missingTable = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));

const COLS_FULL = 'id, user_id, event_date, status, notes, source, checked_in_at, session_type, schedule_id, created_at';
const COLS_BASE = 'id, user_id, event_date, status, notes, schedule_id, created_at';

// Attendance rows for some dates (and optionally some people). Before the
// Ministry app 1.3 migration the source / checked_in_at columns are missing:
// read without them.
async function readRows(dates, userIds) {
  if (!dates.length || (userIds && !userIds.length)) return [];
  const run = async (cols) => {
    let q = supabaseAdmin.from('attendance').select(cols).in('event_date', dates);
    if (userIds) q = q.in('user_id', userIds);
    return q.order('created_at', { ascending: true }).limit(20000);
  };
  let { data, error } = await run(COLS_FULL);
  if (missingColumn(error)) ({ data, error } = await run(COLS_BASE));
  if (error) throw error;
  return data || [];
}

// One mark as the page reads it. A person with two rows on a day (an old
// double tap) shows the latest.
// When the person arrived: the check-in time, or, for a row without one, the
// time it was made - but only if it was made that same day (a past day marked
// by hand later has no arrival time).
const shapeRecord = (r) => ({
  id: r.id,
  status: r.status,
  source: r.source || null,
  at: r.checked_in_at || (r.created_at && manilaDate(r.created_at) === r.event_date ? r.created_at : null),
  note: r.notes || '',
  session: r.session_type || null,
});
const recordMap = (rows) => {
  const out = {};
  rows.forEach((r) => { if (r.user_id) out[r.user_id] = shapeRecord(r); });
  return out;
};

async function activePeople() {
  const { data, error } = await supabaseAdmin.from('users')
    .select('id, firstname, lastname, ministry, profile_picture, is_active')
    .neq('is_active', false)
    .order('firstname', { ascending: true })
    .limit(5000);
  if (error) throw error;
  return (data || []).map((u) => ({
    id: u.id,
    first: u.firstname || '',
    last: u.lastname || '',
    name: fullName(u) || 'Member',
    ministry: String(u.ministry || '').trim() || null,
    picture: u.profile_picture || null,
  }));
}

// Lineup names are typed text: matched to one account by full name, like
// /api/lineup/attendance does. Two accounts with one name match neither.
function nameMatcher(people) {
  const byName = new Map();
  people.forEach((p) => { const k = key(p.name); byName.set(k, [...(byName.get(k) || []), p]); });
  return (name) => {
    const found = byName.get(key(name)) || [];
    return { userId: found.length === 1 ? found[0].id : null, note: found.length > 1 ? 'Two accounts have this name' : found.length === 0 ? 'No account with this name' : null };
  };
}

const songTitles = (list) => (Array.isArray(list) ? list : []).map((s) => (typeof s === 'string' ? s : s?.title)).map((t) => String(t || '').trim()).filter(Boolean);

// The Sunday lineup on a date, its team matched to accounts.
async function loadLineup(date, svc, people, today) {
  const { data: rows, error } = await supabaseAdmin.from('schedules').select('*').eq('schedule_date', date);
  if (error) throw error;
  const row = (rows || []).find((r) => !r.status || r.status === 'Active');
  if (!row) return null;
  const match = nameMatcher(people);
  const groups = [
    { key: 'leader', title: 'Song Leader', people: row.song_leader ? [{ name: row.song_leader, part: 'Song Leader' }] : [] },
    { key: 'backup', title: 'Backup Singers', people: (row.backup_singers || []).map((n) => ({ name: n, part: 'Backup Singer' })) },
    { key: 'musicians', title: 'Musicians', people: LINEUP_INSTRUMENTS.flatMap(({ token, label }) => (row.musicians?.[token] || []).map((n) => ({ name: n, part: label }))) },
    { key: 'dancers', title: 'Dancers', people: (row.dancers || []).map((n) => ({ name: n, part: 'Dancer' })) },
  ].filter((g) => g.people.length);
  groups.forEach((g) => g.people.forEach((p) => Object.assign(p, match(p.name))));
  const teamIds = [...new Set(groups.flatMap((g) => g.people).map((p) => p.userId).filter(Boolean))];

  // Approved excuses for the day (Lineups > Excuses).
  let excused = [];
  if (teamIds.length) {
    const { data, error: exErr } = await supabaseAdmin.from('lineup_excuses').select('user_id').eq('excuse_date', date).eq('status', 'Approved').in('user_id', teamIds);
    if (exErr && !missingTable(exErr)) throw exErr;
    excused = [...new Set((data || []).map((r) => r.user_id))];
  }

  let practice = null;
  if (row.practice_date) {
    const prow = row.practice_date <= today ? await readRows([row.practice_date], teamIds) : [];
    const came = [...new Set(prow.filter((r) => HERE.includes(r.status)).map((r) => r.user_id))];
    practice = {
      date: row.practice_date,
      time: row.practice_time || null,
      recorded: prow.length > 0,
      came,
      missed: prow.length ? teamIds.filter((id) => !came.includes(id)) : [],
    };
  }

  const callMin = toMin(row.call_time);
  return {
    rowId: row.id,
    scheduleId: row.schedule_id,
    callMin: callMin ?? svc.startMin - CALL_BEFORE_MIN,
    callSet: callMin != null,
    songs: { fast: songTitles(row.fast_songs), slow: songTitles(row.slow_songs) },
    groups,
    teamIds,
    excused,
    practice,
  };
}

// The facts Joy's insights are made of, from the same weekday's recent services.
async function loadInsights(date, svc, people, lineup) {
  const empty = { avg: null, avgOf: 0, atRisk: [], coverPool: {}, followStreak: RULES.followStreak };
  if (!svc) return empty;
  const past = Array.from({ length: 10 }, (_, i) => addDays(date, -7 * (i + 1)));
  const rows = await readRows(past);
  const hereOn = new Map(); // date -> Set(user)
  const userHere = new Map(); // user -> Set(date)
  const userExcused = new Map();
  rows.forEach((r) => {
    if (HERE.includes(r.status)) {
      if (!hereOn.has(r.event_date)) hereOn.set(r.event_date, new Set());
      hereOn.get(r.event_date).add(r.user_id);
      if (!userHere.has(r.user_id)) userHere.set(r.user_id, new Set());
      userHere.get(r.user_id).add(r.event_date);
    } else if (r.status === 'Excused') {
      if (!userExcused.has(r.user_id)) userExcused.set(r.user_id, new Set());
      userExcused.get(r.user_id).add(r.event_date);
    }
  });
  // A day nobody checked in says nothing about anybody (Joyful Cares' rule too).
  const taken = past.filter((d) => hereOn.has(d));
  const last4 = taken.slice(0, 4);
  const avg = last4.length ? Math.round(last4.reduce((n, d) => n + hereOn.get(d).size, 0) / last4.length) : null;

  // One Sunday from a Joyful Cares follow-up: missed the last (streak - 1)
  // recorded Sundays without an excuse, but came at some point before that
  // (somebody who never checks in is not a missing person).
  let atRisk = [];
  const need = Math.max(1, RULES.followStreak - 1);
  if (svc.sunday && taken.length > need) {
    const recent = taken.slice(0, need);
    const before = taken.slice(need, 8);
    atRisk = people
      .filter((p) => {
        const h = userHere.get(p.id) || new Set();
        const e = userExcused.get(p.id) || new Set();
        return recent.every((d) => !h.has(d) && !e.has(d)) && before.some((d) => h.has(d));
      })
      .map((p) => ({ id: p.id, lastSeen: taken.find((d) => (userHere.get(p.id) || new Set()).has(d)) || null }));
  }

  // Who has played each part lately: the covers Joy can suggest.
  const coverPool = {};
  if (lineup) {
    const { data: recentLineups, error } = await supabaseAdmin.from('schedules')
      .select('schedule_date, song_leader, backup_singers, musicians, dancers, status')
      .lt('schedule_date', date).gte('schedule_date', addDays(date, -120));
    if (error) throw error;
    const match = nameMatcher(people);
    const team = new Set(lineup.teamIds);
    (recentLineups || []).filter((s) => !s.status || s.status === 'Active')
      .sort((a, b) => (a.schedule_date < b.schedule_date ? 1 : -1))
      .forEach((s) => {
        Object.values(lineupParts({ songLeader: s.song_leader, backupSingers: s.backup_singers, musicians: s.musicians, dancers: s.dancers }))
          .forEach(({ name, parts }) => {
            const { userId } = match(name);
            if (!userId || team.has(userId)) return;
            parts.forEach((part) => {
              coverPool[part] = coverPool[part] || [];
              if (!coverPool[part].some((c) => c.userId === userId)) coverPool[part].push({ userId, lastDate: s.schedule_date });
            });
          });
      });
  }
  return { avg, avgOf: last4.length, atRisk, coverPool, followStreak: RULES.followStreak };
}

/**
 * The service a desk request is about: the day's regular service, or a
 * special gathering when asked for (or when the day has none but already has
 * marks).
 */
function pickService(date, service, hasRows) {
  const regular = serviceFor(date);
  if (service === 'special') return SPECIAL;
  if (regular) return regular;
  return hasRows ? SPECIAL : null;
}

/** Only the marks of a day: what the page polls while a service is live. */
export async function loadMarks(date) {
  return recordMap(await readRows([date]));
}

/** One day at the desk. */
export async function loadDesk({ date, service }) {
  const today = manilaDate();
  const [people, rows] = await Promise.all([activePeople(), readRows([date])]);
  const svc = pickService(date, service, rows.length > 0);
  const lineup = svc?.sunday ? await loadLineup(date, svc, people, today) : null;
  const insights = await loadInsights(date, svc, people, lineup);
  const regular = serviceFor(date);
  return {
    date,
    today,
    live: date === today,
    future: date > today,
    nowMin: manilaMinutes(),
    graceMin: GRACE_MIN,
    regular: regular ? { name: regular.name, time: regular.time } : null,
    service: svc,
    people,
    records: recordMap(rows),
    lineup,
    insights,
  };
}

// The service and the lineup's team for a write, without the rest of the day.
async function writeContext(date, service) {
  const { data: existing } = await supabaseAdmin.from('attendance').select('id').eq('event_date', date).limit(1);
  const svc = pickService(date, service, !!existing?.length);
  let lineup = null;
  if (svc?.sunday) {
    const people = await activePeople();
    lineup = await loadLineup(date, svc, people, manilaDate());
  }
  return { svc, lineup };
}

// Write one person's mark: update their row for the day, or add one.
async function writeOne({ actorId, date, svc, lineup, userId, status, note, source, arrivedNow, forceSource }) {
  const read = async (cols) => supabaseAdmin.from('attendance').select(cols).eq('user_id', userId).eq('event_date', date).order('created_at', { ascending: false }).limit(1);
  let { data: found, error } = await read('id, status, checked_in_at, source');
  if (missingColumn(error)) ({ data: found, error } = await read('id, status'));
  if (error) throw error;
  const existing = found?.[0] || null;

  if (status === 'Clear') {
    if (existing) {
      const { error: delErr } = await supabaseAdmin.from('attendance').delete().eq('user_id', userId).eq('event_date', date);
      if (delErr) throw delErr;
    }
    return;
  }

  const onTeam = lineup?.teamIds?.includes(userId);
  const base = { status, marked_by: actorId };
  if (note !== undefined) base.notes = note ? String(note).slice(0, 300) : null;
  const extra = {};
  if (svc?.session) extra.session_type = svc.session;
  if (HERE.includes(status) && arrivedNow && !existing?.checked_in_at) extra.checked_in_at = new Date().toISOString();
  // How it was marked stays the first way (a card tap later edited by hand is
  // still a card check-in), unless the person has just checked in at the door.
  if (!existing?.source || forceSource) extra.source = source || 'manual';

  if (existing) {
    let { error: upErr } = await supabaseAdmin.from('attendance').update({ ...base, ...extra, ...(onTeam ? { schedule_id: lineup.rowId } : {}) }).eq('id', existing.id);
    if (missingColumn(upErr)) ({ error: upErr } = await supabaseAdmin.from('attendance').update(base).eq('id', existing.id));
    if (upErr) throw upErr;
    return;
  }
  const row = { user_id: userId, event_date: date, schedule_id: onTeam ? lineup.rowId : null, notes: null, ...base };
  let { error: insErr } = await supabaseAdmin.from('attendance').insert([{ ...row, ...extra }]);
  if (missingColumn(insErr)) ({ error: insErr } = await supabaseAdmin.from('attendance').insert([row]));
  if (insErr) throw insErr;
}

/**
 * Marks set by hand. records: [{ userId, status ('Present'|'Late'|'Absent'|
 * 'Excused'|'Clear'), note? }]. Returns the fresh marks of those people.
 */
export async function saveMarks({ actorId, date, service, records }) {
  const ok = (records || []).filter((r) => r && r.userId && (STATUSES.includes(r.status) || r.status === 'Clear'));
  if (!ok.length) return { error: 'Choose who to mark first.' };
  const ids = [...new Set(ok.map((r) => String(r.userId)))];
  const { data: users, error } = await supabaseAdmin.from('users').select('id').in('id', ids).neq('is_active', false);
  if (error) throw error;
  const real = new Set((users || []).map((u) => u.id));
  const { svc, lineup } = await writeContext(date, service);
  const arrivedNow = date === manilaDate();
  for (const r of ok) {
    if (!real.has(r.userId)) continue;
    await writeOne({ actorId, date, svc, lineup, userId: r.userId, status: r.status, note: r.note, source: 'manual', arrivedNow });
  }
  return { records: recordMap(await readRows([date], [...real])), cleared: ok.filter((r) => r.status === 'Clear').map((r) => r.userId) };
}

/**
 * A person checked in at the door today, by card or QR. Never overwrites a
 * mark somebody set (a second tap is reported back), except an Absent - the
 * person has come after all.
 */
export async function checkIn({ actorId, date, service, userId, source }) {
  const { svc, lineup } = await writeContext(date, service);
  const rows = await readRows([date], [userId]);
  const existing = rows[rows.length - 1];
  if (existing && existing.status !== 'Absent') {
    return { already: true, record: shapeRecord(existing) };
  }
  const now = manilaMinutes();
  const onTeam = lineup?.teamIds?.includes(userId);
  const startMin = onTeam ? lineup.callMin : svc?.startMin ?? null;
  const status = isLateAt(now, startMin) ? 'Late' : 'Present';
  await writeOne({ actorId, date, svc, lineup, userId, status, source, arrivedNow: true, forceSource: true });
  const fresh = await readRows([date], [userId]);
  return { already: false, record: shapeRecord(fresh[fresh.length - 1]), onTeam: !!onTeam };
}

const PERSON_COLS = 'id, firstname, lastname, ministry, profile_picture, is_active';
const shapePerson = (u) => ({ id: u.id, name: fullName(u) || 'Member', ministry: u.ministry || null, picture: u.profile_picture || null });

/** The member whose ID card QR this is. Accepts the whole link or the code. */
export async function findByQr(text) {
  const raw = String(text || '').trim();
  const m = /\/id\/([^/?#\s]+)/.exec(raw);
  const code = (m ? decodeURIComponent(m[1]) : raw).slice(0, 80);
  if (!code || /\s/.test(code)) return { error: 'That QR code is not a member ID.' };
  let { data, error } = await supabaseAdmin.from('users').select(`${PERSON_COLS}, id_lost_at`).eq('id_code', code).maybeSingle();
  if (missingColumn(error)) return { error: 'Member IDs are not set up on this database yet.' };
  if (error) throw error;
  if (!data) return { error: 'No member has that ID. It may be an old card.' };
  if (data.is_active === false) return { error: 'That account is turned off.' };
  if (data.id_lost_at) return { error: `${fullName(data)}'s ID was reported lost. Ask them for their new card.` };
  return { person: shapePerson(data) };
}

/** The member whose RFID card this is. Logs the tap like the RFID desk does. */
export async function findByCard(rawUid, how, actorId) {
  const uid = normalizeUid(rawUid);
  const { data: cards, error } = await supabaseAdmin.from('rfid_cards').select(`*, users:user_id (${PERSON_COLS})`).in('uid', uidCandidates(rawUid)).limit(1);
  if (missingTable(error)) return { error: 'RFID cards are not set up on this database yet.' };
  if (error) throw error;
  const card = cards?.[0] || null;
  const result = !card ? 'unknown' : card.is_active ? 'matched' : 'inactive';
  // Log first, so a card nobody owns, tapped again and again, is on record.
  await supabaseAdmin.from('rfid_scans').insert([{ uid, raw_uid: String(rawUid).slice(0, 128), user_id: card?.user_id || null, result, source: ['keyboard', 'serial', 'nfc'].includes(how) ? how : 'manual', scanned_by: actorId || null }]);
  if (!card) return { error: 'This card is not registered to anyone yet.' };
  if (!card.is_active) return { error: 'This card was marked lost. Reactivate it under Events RFID first.' };
  await supabaseAdmin.from('rfid_cards').update({ last_seen_at: new Date().toISOString(), scan_count: (card.scan_count || 0) + 1 }).eq('id', card.id);
  if (!card.users || card.users.is_active === false) return { error: 'That card belongs to an account that is turned off.' };
  return { person: shapePerson(card.users) };
}
