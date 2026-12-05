// ============================================================
// MY MINISTRY - the rules, in one place. SERVER ONLY.
// The website's pages (/api/paw/*) and the Ministry app (/api/ministry/*)
// both call these, so an excuse, a sub, a lineup or a song list follows the
// same rules and tells the same people wherever it is done.
//
// Parts on a Sunday (one person, one part):
//   Singers    Song Leader, Backup Singer
//   Musicians  Keyboard, Guitarist, Bass, Drummer   (schedules.musicians)
//   Dancers    Dancer
//   Media      Lyrics, Media Live, Technical        (schedules.media)
// Lineups keep people by name; accounts are matched by full name.
//
// Every function returns { ok, status, message, data }.
// ============================================================

import { supabase } from '@/lib/supabase';
import { getUserRoles, splitSubRole, hasPermission, MODULES, ROLES } from '@/lib/permissions';
import { LINEUP_INSTRUMENTS } from '@/lib/userRoles';
import { churchDate, addDays } from '@/lib/ministryApp';
import { cached, cacheInvalidate } from '@/lib/serverCache';
import { checkSongs, songsWaiting } from '@/lib/songCheck';

export const MEDIA_SLOTS = [
  { token: 'Lyrics', label: 'Lyrics' },
  { token: 'Media Live', label: 'Live' },
  { token: 'Technical', label: 'Technical' },
];
const INSTR = LINEUP_INSTRUMENTS.map((i) => i.token);
const MEDIA = MEDIA_SLOTS.map((m) => m.token);
export const ALL_PARTS = ['Song Leader', 'Backup Singer', ...INSTR, 'Dancer', ...MEDIA];
export const GROUPS = [
  { key: 'sing', label: 'Singers' },
  { key: 'band', label: 'Musicians' },
  { key: 'dance', label: 'Dancers' },
  { key: 'media', label: 'Media' },
];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const LATE_DAYS = 14;
const MAX_PER_PART = 15;
const MAX_SONGS = 8;

export function partInfo(part) {
  if (part === 'Song Leader') return { group: 'sing', roleType: 'Song Leader', label: 'Song Leader' };
  if (part === 'Backup Singer') return { group: 'sing', roleType: 'Backup Singer', label: 'Backup Singer' };
  const inst = LINEUP_INSTRUMENTS.find((i) => i.token === part);
  if (inst) return { group: 'band', roleType: 'Instrumentalist', label: inst.label };
  if (part === 'Dancer') return { group: 'dance', roleType: 'Dancer', label: 'Dancer' };
  const m = MEDIA_SLOTS.find((x) => x.token === part);
  if (m) return { group: 'media', roleType: 'Media', label: m.label };
  return null;
}
const labelOf = (part) => partInfo(part)?.label || part;
const verbOf = (part) => (part === 'Song Leader' ? 'lead' : part === 'Backup Singer' ? 'sing backup' : part === 'Dancer' ? 'dance'
  : INSTR.includes(part) ? `play ${labelOf(part).toLowerCase()}` : `run ${labelOf(part).toLowerCase()}`);
const pastOf = (part) => (part === 'Song Leader' ? 'led' : part === 'Backup Singer' ? 'sang backup' : part === 'Dancer' ? 'danced'
  : INSTR.includes(part) ? `played ${labelOf(part).toLowerCase()}` : `ran ${labelOf(part).toLowerCase()}`);

/** The parts somebody can be put in, from their positions (sub_role). */
export function positionsOf(subRole) {
  const t = splitSubRole(subRole);
  const out = [];
  if (t.includes('Song Leaders')) out.push('Song Leader');
  if (t.includes('Backup Singer')) out.push('Backup Singer');
  INSTR.forEach((tok) => { if (t.includes(tok)) out.push(tok); });
  if (t.some((x) => /dancer/i.test(x))) out.push('Dancer');
  MEDIA.forEach((tok) => { if (t.includes(tok)) out.push(tok); });
  if (t.includes('Media Head')) MEDIA.forEach((tok) => { if (!out.includes(tok)) out.push(tok); });
  return out;
}

export const nk = (n) => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
const firstOf = (n) => String(n || '').trim().split(' ')[0];
export const longDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const shortDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const daysAhead = (d, today = churchDate()) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
const clock = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return String(t || '');
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
const words = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

const ok = (data, message = 'Done.') => ({ ok: true, status: 200, message, data });
const fail = (message, status = 400, data) => ({ ok: false, status, message, data });

// ---------------------------------------------------------------- accounts

const ACCOUNT_FIELDS = 'id, firstname, lastname, role, additional_roles, sub_role, ministry, status, is_active, profile_picture';

function shapeAccount(u) {
  const roles = getUserRoles(u);
  const name = `${u.firstname || ''} ${u.lastname || ''}`.trim();
  return {
    id: u.id,
    name,
    first: firstOf(name),
    picture: u.profile_picture || null,
    roles,
    positions: positionsOf(u.sub_role),
    learn: Array.isArray(u.paw_learn) ? u.paw_learn.filter((p) => ALL_PARTS.includes(p)) : [],
    canPlot: hasPermission(roles, MODULES.PLAN_LINEUP, u.sub_role),
    isAdmin: roles.includes(ROLES.ADMIN) || roles.includes(ROLES.SUPER_ADMIN),
    isPastor: roles.includes(ROLES.PASTOR),
    verified: u.status === 'Verified',
    ministry: u.ministry || '',
  };
}

// Everybody My Ministry needs: the team, the plotters, admins and pastors.
// Kept for 30 seconds; a role change shows within that.
export async function loadAccounts() {
  return cached('paw:accounts', 30000, async () => {
    const pick = (fields) => supabase.from('users').select(fields).eq('is_active', true)
      .or('sub_role.not.is.null,role.in.(Pastor,Admin,"Super Admin"),additional_roles.ov.{Pastor,Admin,"Super Admin"}')
      .range(0, 4999);
    let res = await pick(`${ACCOUNT_FIELDS}, paw_learn`);
    if (res.error && /paw_learn/i.test(res.error.message || '')) res = await pick(ACCOUNT_FIELDS);
    if (res.error) throw res.error;
    return (res.data || []).map(shapeAccount);
  });
}
export const forgetAccounts = () => cacheInvalidate('paw:accounts');

/** The account behind an id, freshly read (who is asking). */
export async function actorById(id) {
  if (!id) return null;
  let res = await supabase.from('users').select(`${ACCOUNT_FIELDS}, paw_learn`).eq('id', String(id)).maybeSingle();
  if (res.error && /paw_learn/i.test(res.error.message || '')) res = await supabase.from('users').select(ACCOUNT_FIELDS).eq('id', String(id)).maybeSingle();
  if (res.error || !res.data || res.data.is_active === false) return null;
  return shapeAccount(res.data);
}

/** May this account use My Ministry at all? */
export const inMyMinistry = (a) => !!a && (a.positions.length > 0 || a.canPlot || a.isPastor || a.isAdmin
  || /praise|media/i.test(String(a.ministry || '')));

const byName = (accts) => {
  const m = new Map();
  accts.forEach((a) => { if (!m.has(nk(a.name))) m.set(nk(a.name), a); });
  return m;
};
const deciders = (accts) => accts.filter((a) => a.canPlot);
const pastors = (accts) => accts.filter((a) => a.isPastor);

/** Is this account the Song Leader of that lineup? */
const leads = (actor, s) => !!s?.song_leader && nk(s.song_leader) === nk(actor.name);
/**
 * Who may approve an excuse or a sub request on a Sunday: the Schedule
 * Plotter or an admin, and that Sunday's Song Leader (List of Modules,
 * Song Leader Functions 5), except for their own request.
 */
const mayDecide = (actor, s, requesterId) => actor.canPlot || (leads(actor, s) && requesterId !== actor.id);
// The Song Leader of a lineup, when it is somebody other than `exceptId`.
const leaderOf = (accts, s, exceptId) => {
  const a = s ? byName(accts).get(nk(s.song_leader)) : null;
  return a && a.id !== exceptId ? a : null;
};

// ---------------------------------------------------------------- the bell

const BASIC_TYPES = ['info', 'success', 'warning', 'danger'];
/**
 * Bell notices. `link` is where a tap goes: a dashboard section, with ?tab=
 * or ?date= (praise-worship = Sundays, paw-schedule = My Schedule,
 * create-lineup = Lineup Planner, song-playlist = Songs & Lyrics).
 */
export async function notify(rows) {
  const seen = new Set();
  const list = [];
  for (const r of rows || []) {
    if (!r?.user_id || !r.title) continue;
    const k = `${r.user_id}|${r.title}`;
    if (seen.has(k)) continue;
    seen.add(k);
    list.push({ user_id: r.user_id, title: String(r.title).slice(0, 200), message: r.message ? String(r.message).slice(0, 1000) : null, type: r.type || 'info', link: r.link || null });
  }
  if (!list.length) return;
  try {
    let { error } = await supabase.from('notifications').insert(list);
    // A database whose type rule predates 'lineup' / 'substitute': save as info.
    if (error && (error.code === '23514' || /type_check/i.test(error.message || ''))) {
      ({ error } = await supabase.from('notifications').insert(list.map((r) => ({ ...r, type: BASIC_TYPES.includes(r.type) ? r.type : 'info' }))));
    }
    if (error) console.error('paw notify:', error.message);
  } catch (e) {
    console.error('paw notify:', e);
  }
}

// ---------------------------------------------------------------- lineups

/** Everybody on a lineup: [{ name, key, part, group, roleType, label }]. */
export function entriesOf(s) {
  const out = [];
  if (!s) return out;
  const add = (name, part) => {
    const n = String(name || '').trim();
    if (n) out.push({ name: n, key: nk(n), part, ...partInfo(part) });
  };
  add(s.song_leader, 'Song Leader');
  (Array.isArray(s.backup_singers) ? s.backup_singers : []).forEach((n) => add(n, 'Backup Singer'));
  INSTR.forEach((t) => (s.musicians?.[t] || []).forEach((n) => add(n, t)));
  (Array.isArray(s.dancers) ? s.dancers : []).forEach((n) => add(n, 'Dancer'));
  MEDIA.forEach((t) => (s.media?.[t] || []).forEach((n) => add(n, t)));
  return out;
}

async function scheduleOn(date) {
  const { data, error } = await supabase.from('schedules').select('*').eq('schedule_date', date).order('created_at', { ascending: true }).limit(1);
  if (error) throw error;
  return data?.[0] || null;
}
async function scheduleById(id) {
  if (!id) return null;
  const { data, error } = await supabase.from('schedules').select('*').eq('schedule_id', String(id)).maybeSingle();
  if (error) throw error;
  return data || null;
}
async function openExcusesOn(date) {
  const { data, error } = await supabase.from('lineup_excuses').select('*').eq('excuse_date', date).in('status', ['Pending', 'Approved']);
  if (error) throw error;
  return data || [];
}

// Names (lower case) of the people with an excuse in `statuses`, by name and by account.
function excusedKeys(excuses, accts, statuses = ['Approved']) {
  const ids = new Map(accts.map((a) => [a.id, nk(a.name)]));
  const set = new Set();
  excuses.filter((e) => statuses.includes(e.status)).forEach((e) => {
    set.add(nk(e.user_name));
    if (ids.has(e.user_id)) set.add(ids.get(e.user_id));
  });
  return set;
}

/** How many serve in each part group, after excuses. */
export function coverageOf(s, outKeys) {
  const groups = Object.fromEntries(GROUPS.map((g) => [g.key, { planned: 0, live: 0 }]));
  entriesOf(s).forEach((e) => {
    groups[e.group].planned += 1;
    if (!outKeys.has(e.key)) groups[e.group].live += 1;
  });
  // Media counts once a lineup has media on it (older lineups never did).
  const empty = GROUPS.filter((g) => groups[g.key].live === 0 && (g.key !== 'media' || groups.media.planned > 0)).map((g) => g.key);
  return { groups, empty };
}

// Tell pastors, plotters / admins and that Sunday's Song Leader about a part
// that has just become empty.
async function tellEmptyParts(s, before, after, accts) {
  const date = s.schedule_date;
  if (date < churchDate()) return;
  const newly = after.empty.filter((k) => !before.empty.includes(k));
  if (!newly.length) return;
  const labels = newly.map((k) => GROUPS.find((g) => g.key === k).label.toLowerCase());
  const lines = newly.map((k) => {
    const g = GROUPS.find((x) => x.key === k).label.toLowerCase();
    const n = after.groups[k].planned;
    return n ? `All ${n} ${g} are excused.` : `No ${g} are on the lineup.`;
  });
  const leader = byName(accts).get(nk(s.song_leader));
  const to = new Set([...pastors(accts), ...deciders(accts)].map((a) => a.id));
  if (leader) to.add(leader.id);
  await notify([...to].map((id) => ({
    user_id: id,
    title: `No ${words(labels)} on ${longDate(date)}`,
    message: `${lines.join(' ')} Worship goes on with the rest of the team.`,
    type: 'warning',
    link: `praise-worship?date=${date}`,
  })));
}

// ---------------------------------------------------------------- excuses

function roleTypesFor(actor, s) {
  const on = s ? entriesOf(s).filter((e) => e.key === nk(actor.name)).map((e) => e.roleType) : [];
  const held = actor.positions.map((p) => partInfo(p)?.roleType).filter(Boolean);
  return { on: [...new Set(on)], all: [...new Set([...on, ...held])] };
}

export async function fileExcuse(actor, { date, reason, roleType } = {}) {
  const today = churchDate();
  if (!DAY.test(String(date || ''))) return fail('Pick a date.');
  if (date < today) return fail('Pick a date from today on.');
  if (date > addDays(today, 366)) return fail('Pick a date within the next year.');
  const why = String(reason || '').trim().slice(0, 500);
  if (!why) return fail('Write a short reason.');

  const s = await scheduleOn(date);
  const types = roleTypesFor(actor, s);
  if (roleType && !types.all.includes(roleType)) return fail('That is not one of your parts.');
  const role = roleType || types.on[0] || types.all[0];
  if (!role) return fail('You have no part in Praise and Worship or Media to be excused from.');

  const { data: filed, error: readErr } = await supabase.from('lineup_excuses').select('id, status, role_type').eq('user_id', actor.id).eq('excuse_date', date);
  if (readErr) throw readErr;
  const active = (filed || []).find((e) => e.status !== 'Rejected');
  if (active) return fail(`You already filed an excuse for this date (${active.status === 'Approved' ? 'approved' : 'waiting for a decision'}).`, 409);

  const row = { reason: why, status: 'Pending', role_type: role, profile_picture: actor.picture || null, user_name: actor.name, admin_note: null, reviewed_by: null };
  const again = (filed || []).find((e) => e.role_type === role);
  const { data, error } = again
    ? await supabase.from('lineup_excuses').update(row).eq('id', again.id).select().single()
    : await supabase.from('lineup_excuses').insert({ ...row, user_id: actor.id, excuse_date: date }).select().single();
  if (error) {
    if (error.code === '23505') return fail('You already filed an excuse for this date.', 409);
    throw error;
  }

  // Who is told: every Schedule Plotter, Admin and Super Admin, at once.
  const accts = await loadAccounts();
  const days = daysAhead(date, today);
  const late = days < LATE_DAYS;
  let effect = '';
  if (s) {
    const excuses = await openExcusesOn(date);
    const out = excusedKeys(excuses, accts);
    const before = coverageOf(s, out);
    const after = coverageOf(s, new Set([...out, nk(actor.name)]));
    const would = after.empty.filter((k) => !before.empty.includes(k)).map((k) => GROUPS.find((g) => g.key === k).label.toLowerCase());
    if (would.length) effect = `If approved, no ${words(would)} are left.`;
  }
  // ...and that Sunday's Song Leader, who may decide it too.
  const title = `${actor.name} filed an excuse for ${longDate(date)}`;
  const message = `${role}. "${why}"${late ? ` Late notice: ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ahead`}.` : ''}${effect ? ` ${effect}` : ''}`;
  const type = effect || late ? 'warning' : 'info';
  const leader = leaderOf(accts, s, actor.id);
  await notify([
    ...deciders(accts).filter((a) => a.id !== actor.id).map((a) => ({ user_id: a.id, title, message, type, link: 'create-lineup?tab=requests' })),
    ...(leader ? [{ user_id: leader.id, title, message: `${message} You lead that Sunday, so you can approve it.`, type, link: 'paw-schedule?tab=lead' }] : []),
  ]);
  return ok(data, `Excuse filed. ${leader ? 'The Song Leader, the Schedule Plotter and admins' : 'The Schedule Plotter and admins'} were told.${late ? ' It is marked Late notice.' : ''}`);
}

export async function takeBackExcuse(actor, id) {
  const { data: e } = await supabase.from('lineup_excuses').select('id, user_id, status').eq('id', String(id || '')).maybeSingle();
  if (!e || e.user_id !== actor.id) return fail('Excuse not found.', 404);
  if (e.status !== 'Pending') return fail('Only an excuse still waiting can be taken back.');
  const { error } = await supabase.from('lineup_excuses').delete().eq('id', e.id).eq('status', 'Pending');
  if (error) throw error;
  return ok(null, 'Excuse taken back.');
}

export async function decideExcuse(actor, id, approve, note) {
  const NO = 'Only the Song Leader of that Sunday, the Schedule Plotter or an admin can decide excuses.';
  const { data: e } = await supabase.from('lineup_excuses').select('*').eq('id', String(id || '')).maybeSingle();
  if (!e) return actor.canPlot ? fail('Excuse not found. It may have been taken back.', 404) : fail(NO, 403);
  const day = await scheduleOn(e.excuse_date);
  if (!mayDecide(actor, day, e.user_id)) return fail(NO, 403);
  if (e.status !== 'Pending') return fail(`${firstOf(e.user_name)}'s excuse was already ${e.status === 'Approved' ? 'approved' : 'not approved'}${e.reviewed_by ? ` by ${e.reviewed_by}` : ''}.`, 409);
  const adminNote = String(note || '').trim().slice(0, 300) || null;
  const patch = { status: approve ? 'Approved' : 'Rejected', reviewed_by: actor.name, admin_note: adminNote, decided_at: new Date().toISOString() };

  const accts = await loadAccounts();
  const s = approve ? day : null;
  const before = s ? coverageOf(s, excusedKeys(await openExcusesOn(e.excuse_date), accts)) : null;

  let res = await supabase.from('lineup_excuses').update(patch).eq('id', e.id).eq('status', 'Pending').select('id');
  if (res.error && /decided_at/i.test(res.error.message || '')) {
    delete patch.decided_at;
    res = await supabase.from('lineup_excuses').update(patch).eq('id', e.id).eq('status', 'Pending').select('id');
  }
  if (res.error) throw res.error;
  if (!res.data?.length) return fail('Somebody else just decided this excuse.', 409);

  const when = longDate(e.excuse_date);
  const noteLine = adminNote ? ` Note: ${adminNote}` : '';
  await notify([{
    user_id: e.user_id,
    title: approve ? `Your excuse for ${when} was approved` : `Your excuse for ${when} was not approved`,
    message: approve ? `By ${actor.name}. Rest well.${noteLine}` : `By ${actor.name}. You stay on the lineup; talk to the Schedule Plotter if you need to.${noteLine}`,
    type: approve ? 'success' : 'danger',
    link: 'paw-schedule?tab=requests',
  }]);
  if (s) {
    const after = coverageOf(s, excusedKeys(await openExcusesOn(e.excuse_date), accts));
    await tellEmptyParts(s, before, after, accts);
  }
  return ok(null, approve ? `${firstOf(e.user_name)} is excused on ${when}.` : `${firstOf(e.user_name)} stays on the lineup.`);
}

// ---------------------------------------------------------------- substitutes

// The requester's part on a lineup for a role type.
function requesterPart(s, name, roleType) {
  return entriesOf(s).find((e) => e.key === nk(name) && e.roleType === (roleType || 'Song Leader')) || null;
}

// Can this account cover that part on that lineup?
function canCover(a, s, part, excuses, requesterId) {
  if (!a.verified || a.id === requesterId) return false;
  if (!a.positions.includes(part)) return false;
  if (entriesOf(s).some((e) => e.key === nk(a.name))) return false;
  return !excuses.some((x) => x.user_id === a.id && ['Pending', 'Approved'].includes(x.status));
}

export async function requestSub(actor, { scheduleId, date, roleType, reason } = {}) {
  const why = String(reason || '').trim().slice(0, 500);
  if (!why) return fail('Write a short reason.');
  const s = scheduleId ? await scheduleById(scheduleId) : DAY.test(String(date || '')) ? await scheduleOn(date) : null;
  if (!s) return fail('Lineup not found.', 404);
  if (s.schedule_date < churchDate()) return fail('That date has passed.');
  const mine = entriesOf(s).filter((e) => e.key === nk(actor.name));
  const part = roleType ? mine.find((e) => e.roleType === roleType) : mine[0];
  if (!part) return fail('You are not on this lineup in that part.');

  const { data: had } = await supabase.from('lineup_substitutes').select('id, status').eq('requester_id', actor.id).eq('schedule_date', s.schedule_date).eq('role_type', part.roleType);
  const live = (had || []).find((x) => x.status !== 'Rejected');
  if (live) return fail('You already asked for a sub for this Sunday.', 409);
  const row = {
    requester_name: actor.name, requester_profile_picture: actor.picture || null, schedule_id: s.schedule_id,
    reason: why, status: 'Pending Admin', admin_note: null, reviewed_by: null, substitute_id: null, substitute_name: null, substitute_profile_picture: null,
  };
  const again = (had || [])[0];
  const { data, error } = again
    ? await supabase.from('lineup_substitutes').update({ ...row, updated_at: new Date().toISOString() }).eq('id', again.id).select().single()
    : await supabase.from('lineup_substitutes').insert({ ...row, requester_id: actor.id, schedule_date: s.schedule_date, role_type: part.roleType }).select().single();
  if (error) throw error;

  const accts = await loadAccounts();
  // The Schedule Plotter, admins and that Sunday's Song Leader are told.
  const title = `${actor.name} needs a sub on ${longDate(s.schedule_date)}`;
  const leader = leaderOf(accts, s, actor.id);
  await notify([
    ...deciders(accts).filter((a) => a.id !== actor.id).map((a) => ({ user_id: a.id, title, message: `${part.label}. "${why}" Approve it to open it to the team.`, type: 'info', link: 'create-lineup?tab=requests' })),
    ...(leader ? [{ user_id: leader.id, title, message: `${part.label} on your Sunday. "${why}" You can approve it to open it to the team.`, type: 'info', link: 'paw-schedule?tab=lead' }] : []),
  ]);
  return ok(data, `Asked. Once ${leader ? 'the Song Leader or the Schedule Plotter' : 'the Schedule Plotter'} approves, people who can cover will see it.`);
}

export async function decideSub(actor, id, approve, note) {
  const NO = 'Only the Song Leader of that Sunday, the Schedule Plotter or an admin can decide sub requests.';
  const { data: sub } = await supabase.from('lineup_substitutes').select('*').eq('id', String(id || '')).maybeSingle();
  if (!sub) return actor.canPlot ? fail('Request not found. It may have been cancelled.', 404) : fail(NO, 403);
  if (!mayDecide(actor, await scheduleOn(sub.schedule_date), sub.requester_id)) return fail(NO, 403);
  if (sub.status !== 'Pending Admin') return fail('This request was already decided.', 409);
  const adminNote = String(note || '').trim().slice(0, 300) || null;
  const { data: changed, error } = await supabase.from('lineup_substitutes')
    .update({ status: approve ? 'Open for Sub' : 'Rejected', admin_note: adminNote, reviewed_by: actor.name, updated_at: new Date().toISOString() })
    .eq('id', sub.id).eq('status', 'Pending Admin').select('id');
  if (error) throw error;
  if (!changed?.length) return fail('Somebody else just decided this request.', 409);

  const when = longDate(sub.schedule_date);
  if (!approve) {
    await notify([{ user_id: sub.requester_id, title: `Your sub request for ${when} was not approved`, message: `By ${actor.name}.${adminNote ? ` Note: ${adminNote}` : ''}`, type: 'danger', link: 'paw-schedule?tab=requests' }]);
    return ok(null, 'Sub request not approved.');
  }
  const accts = await loadAccounts();
  const s = await scheduleOn(sub.schedule_date);
  const part = s ? requesterPart(s, sub.requester_name, sub.role_type) : null;
  const excuses = await openExcusesOn(sub.schedule_date);
  const can = s && part ? accts.filter((a) => canCover(a, s, part.part, excuses, sub.requester_id)) : [];
  await notify([
    { user_id: sub.requester_id, title: `Your sub request for ${when} is open`, message: `Approved by ${actor.name}. ${can.length} ${can.length === 1 ? 'person' : 'people'} who can cover were told.`, type: 'success', link: 'paw-schedule?tab=requests' },
    ...can.map((a) => ({ user_id: a.id, title: `${sub.requester_name} needs a ${part.label} on ${when}`, message: `"${sub.reason}" You are free that day. Tap to take it.`, type: 'info', link: 'paw-schedule?tab=open' })),
  ]);
  return ok({ told: can.length }, `Open for a sub. ${can.length} ${can.length === 1 ? 'person' : 'people'} told.`);
}

export async function acceptSub(actor, id) {
  const { data: sub } = await supabase.from('lineup_substitutes').select('*').eq('id', String(id || '')).maybeSingle();
  if (!sub) return fail('Request not found.', 404);
  if (sub.requester_id === actor.id) return fail('That is your own request.');
  if (sub.status !== 'Open for Sub') return fail(sub.status === 'Accepted' ? `${firstOf(sub.substitute_name)} already took this one.` : 'This request is no longer open.', 409);
  if (sub.schedule_date < churchDate()) return fail('That date has passed.');
  const s = await scheduleOn(sub.schedule_date);
  const part = s ? requesterPart(s, sub.requester_name, sub.role_type) : null;
  if (!part) return fail('The lineup changed, so this request no longer fits. Ask the Schedule Plotter.', 409);
  const excuses = await openExcusesOn(sub.schedule_date);
  if (!actor.positions.includes(part.part)) return fail(`Only a ${part.label} can cover this.`, 403);
  if (!canCover({ ...actor, verified: true }, s, part.part, excuses, sub.requester_id)) {
    return fail(entriesOf(s).some((e) => e.key === nk(actor.name)) ? 'You are already on that lineup. One person, one part.' : 'You have an excuse on that day.', 409);
  }

  // First one wins.
  const { data: claimed, error } = await supabase.from('lineup_substitutes')
    .update({ status: 'Accepted', substitute_id: actor.id, substitute_name: actor.name, substitute_profile_picture: actor.picture || null, updated_at: new Date().toISOString() })
    .eq('id', sub.id).eq('status', 'Open for Sub').select('id');
  if (error) throw error;
  if (!claimed?.length) return fail('Somebody else just took this one.', 409);

  // The substitute takes the requester's place in that part.
  const swap = (names) => (names || []).map((n) => (nk(n) === nk(sub.requester_name) ? actor.name : n));
  const patch = {};
  if (part.part === 'Song Leader') Object.assign(patch, { song_leader: actor.name, original_song_leader: sub.requester_name, original_song_leader_id: sub.requester_id });
  else if (part.part === 'Backup Singer') patch.backup_singers = swap(s.backup_singers);
  else if (part.part === 'Dancer') patch.dancers = swap(s.dancers);
  else if (INSTR.includes(part.part)) patch.musicians = { ...(s.musicians || {}), [part.part]: swap(s.musicians?.[part.part]) };
  else patch.media = { ...(s.media || {}), [part.part]: swap(s.media?.[part.part]) };
  const { error: upErr } = await supabase.from('schedules').update(patch).eq('schedule_id', s.schedule_id);
  if (upErr) {
    await supabase.from('lineup_substitutes').update({ status: 'Open for Sub', substitute_id: null, substitute_name: null, substitute_profile_picture: null }).eq('id', sub.id);
    throw upErr;
  }

  const accts = await loadAccounts();
  const when = longDate(sub.schedule_date);
  const leader = byName(accts).get(nk(s.song_leader));
  const rows = [
    { user_id: sub.requester_id, title: `${actor.name} will cover you on ${when}`, message: `${part.label}. The lineup is updated. Send a thank-you from My Schedule.`, type: 'success', link: 'paw-schedule?tab=requests' },
    ...deciders(accts).filter((a) => a.id !== actor.id).map((a) => ({ user_id: a.id, title: `${actor.first} covers ${firstOf(sub.requester_name)} on ${when}`, message: `${part.label}. The lineup is updated.`, type: 'info', link: `praise-worship?date=${sub.schedule_date}` })),
  ];
  if (leader && leader.id !== actor.id && leader.id !== sub.requester_id) {
    rows.push({ user_id: leader.id, title: `${actor.first} covers ${firstOf(sub.requester_name)} on ${when}`, message: `${part.label} on your Sunday.`, type: 'info', link: `praise-worship?date=${sub.schedule_date}` });
  }
  await notify(rows);
  return ok(null, `You cover ${firstOf(sub.requester_name)} on ${when}. The lineup is updated.`);
}

export async function cancelSub(actor, id) {
  const { data: sub } = await supabase.from('lineup_substitutes').select('id, requester_id, status').eq('id', String(id || '')).maybeSingle();
  if (!sub || sub.requester_id !== actor.id) return fail('Request not found.', 404);
  if (!['Pending Admin', 'Open for Sub'].includes(sub.status)) return fail('This request can no longer be cancelled.');
  const { error } = await supabase.from('lineup_substitutes').delete().eq('id', sub.id).in('status', ['Pending Admin', 'Open for Sub']);
  if (error) throw error;
  return ok(null, 'Request cancelled.');
}

export async function thankSub(actor, id, message) {
  const { data: sub } = await supabase.from('lineup_substitutes').select('*').eq('id', String(id || '')).maybeSingle();
  if (!sub || sub.requester_id !== actor.id || sub.status !== 'Accepted') return fail('Only the person who asked can send thanks.', 403);
  const msg = String(message || '').trim().slice(0, 300) || 'Thank you for covering for me! God bless you.';
  const { error } = await supabase.from('lineup_substitutes').update({ thank_you_sent: true, thank_you_message: msg, updated_at: new Date().toISOString() }).eq('id', sub.id);
  if (error) throw error;
  if (sub.substitute_id) await notify([{ user_id: sub.substitute_id, title: `${actor.first} says thank you`, message: `For covering on ${longDate(sub.schedule_date)}: "${msg}"`, type: 'success', link: 'paw-schedule?tab=requests' }]);
  return ok(null, 'Thank-you sent.');
}

// ---------------------------------------------------------------- planning

const missingColumn = (err) => {
  const m = String(err?.message || '');
  const hit = m.match(/'(\w+)' column|column "?(\w+)"? (?:of relation|does not exist)|Could not find the '(\w+)' column/i);
  return hit ? (hit[1] || hit[2] || hit[3]) : null;
};

// Save a schedules row, leaving out columns this database does not have yet
// (media before my_ministry_end_to_end.sql, call_time before attendance_desk.sql).
async function writeSchedule(row, scheduleId) {
  const r = { ...row };
  for (let i = 0; i < 3; i += 1) {
    const q = scheduleId
      ? supabase.from('schedules').update(r).eq('schedule_id', scheduleId).select('*').single()
      : supabase.from('schedules').insert(r).select('*').single();
    const { data, error } = await q;
    if (!error) return { data };
    const col = missingColumn(error);
    if (col && col in r && ['media', 'call_time'].includes(col)) { delete r[col]; continue; }
    return { error };
  }
  return { error: new Error('Could not save the lineup.') };
}

/**
 * The Schedule Plotter saves who is on a Sunday. People only: the songs stay
 * the Song Leader's. body: { scheduleId?, date, practiceDate, practiceTime,
 * callTime, songLeader, backupSingers[], musicians{token:[]}, dancers[], media{token:[]} }
 */
export async function saveLineup(actor, body = {}) {
  if (!actor.canPlot) return fail('Only the Schedule Plotter or an admin can plan lineups.', 403);
  const existing = body.scheduleId ? await scheduleById(body.scheduleId) : null;
  if (body.scheduleId && !existing) return fail('That lineup was removed. Reload the month.', 404);
  // A save that does not send a part keeps it (the Ministry app has no Media
  // row or call time yet, and must not wipe what the website set).
  if (existing) {
    if (body.media === undefined) body = { ...body, media: existing.media || {} };
    if (body.callTime === undefined) body = { ...body, callTime: existing.call_time || null };
  }
  const date = String(body.date || existing?.schedule_date || '');
  if (!DAY.test(date)) return fail('Pick the date.');
  const practiceDate = body.practiceDate ? String(body.practiceDate) : null;
  if (practiceDate && (!DAY.test(practiceDate) || practiceDate > date)) return fail('Practice has to be on or before the Sunday.');
  const practiceTime = String(body.practiceTime || '').trim().slice(0, 20) || null;
  const callTime = String(body.callTime || '').trim().slice(0, 20) || null;

  const accts = await loadAccounts();
  const names = byName(accts);
  const prev = entriesOf(existing);
  const excuses = await openExcusesOn(date);
  const wanted = [];
  const take = (list, part) => {
    const arr = (Array.isArray(list) ? list : []).map((n) => String(n || '').trim()).filter(Boolean);
    if (arr.length > MAX_PER_PART) return `Too many in ${labelOf(part)} (${MAX_PER_PART} at most).`;
    for (const n of arr) wanted.push({ raw: n, part });
    return null;
  };
  const errs = [
    take(body.songLeader ? [body.songLeader] : [], 'Song Leader'),
    take(body.backupSingers, 'Backup Singer'),
    ...INSTR.map((t) => take(body.musicians?.[t], t)),
    take(body.dancers, 'Dancer'),
    ...MEDIA.map((t) => take(body.media?.[t], t)),
  ].filter(Boolean);
  if (errs.length) return fail(errs[0]);
  if (!wanted.some((w) => w.part === 'Song Leader')) return fail('Pick the Song Leader.');

  const seen = new Map();
  const clean = [];
  for (const w of wanted) {
    const a = names.get(nk(w.raw));
    const kept = prev.find((e) => e.key === nk(w.raw) && e.part === w.part);
    if (!kept && (!a || !a.positions.includes(w.part))) return fail(`${w.raw} cannot be put in ${labelOf(w.part)}. Pick from the list.`);
    const name = a?.name || kept?.name || w.raw;
    if (seen.has(nk(name))) {
      if (seen.get(nk(name)) === w.part) continue;
      return fail(`${name} has two parts (${labelOf(seen.get(nk(name)))} and ${labelOf(w.part)}). One person, one part on a Sunday.`);
    }
    if (!kept) {
      const x = excuses.find((e) => (a && e.user_id === a.id) || nk(e.user_name) === nk(name));
      if (x) return fail(`${firstOf(name)} is excused on ${longDate(date)}${x.status === 'Pending' ? ' (waiting for your decision)' : ''}. Pick someone else${x.status === 'Pending' ? ', or decide the excuse first' : ''}.`, 409);
    }
    seen.set(nk(name), w.part);
    clean.push({ name, part: w.part, id: a?.id || null });
  }

  if (!existing || existing.schedule_date !== date) {
    const other = await scheduleOn(date);
    if (other && other.schedule_id !== existing?.schedule_id) return fail(`There is already a lineup on ${longDate(date)}.`, 409);
  }

  const inPart = (p) => clean.filter((c) => c.part === p).map((c) => c.name);
  const row = {
    song_leader: inPart('Song Leader')[0],
    backup_singers: inPart('Backup Singer'),
    musicians: Object.fromEntries(INSTR.map((t) => [t, inPart(t)])),
    dancers: inPart('Dancer'),
    media: Object.fromEntries(MEDIA.map((t) => [t, inPart(t)])),
    schedule_date: date,
    practice_date: practiceDate,
    practice_time: practiceTime,
    call_time: callTime,
  };
  if (!existing) Object.assign(row, { slow_songs: [], fast_songs: [], submitted_by: actor.name, status: 'Active' });
  const { data: saved, error } = await writeSchedule(row, existing?.schedule_id);
  if (error) {
    if (error.code === '23505') return fail(`There is already a lineup on ${longDate(date)}.`, 409);
    throw error;
  }

  // Tell people what changed for them (upcoming Sundays only).
  if (date >= churchDate()) {
    const when = longDate(date);
    const practice = practiceDate ? ` Practice ${shortDate(practiceDate)}${practiceTime ? `, ${clock(practiceTime)}` : ''}.` : '';
    const rows = [];
    const moved = existing && existing.schedule_date !== date;
    for (const c of clean) {
      if (!c.id || c.id === actor.id) continue;
      const before = prev.find((e) => e.key === nk(c.name));
      if (before && before.part === c.part && !moved) continue;
      rows.push(c.part === 'Song Leader'
        ? { user_id: c.id, title: `You lead worship on ${when}`, message: `Add the song list in Songs & Lyrics.${practice}`, type: 'info', link: 'song-playlist?tab=list' }
        : { user_id: c.id, title: moved && before ? `Your Sunday moved to ${when}` : `You are on the ${when} lineup`, message: `${labelOf(c.part)}.${practice}`, type: 'info', link: `praise-worship?date=${date}` });
    }
    for (const e of prev) {
      if (clean.some((c) => nk(c.name) === e.key)) continue;
      const a = names.get(e.key);
      if (a && a.id !== actor.id) rows.push({ user_id: a.id, title: `You are no longer on the ${longDate(existing.schedule_date)} lineup`, message: `Changed by ${actor.name}.`, type: 'info', link: 'paw-schedule?tab=calendar' });
    }
    await notify(rows);
    const out = excusedKeys(excuses, accts);
    const before = existing && existing.schedule_date === date ? coverageOf(existing, out) : { empty: [] };
    await tellEmptyParts(saved, before, coverageOf(saved, out), accts);
  }
  return ok({ scheduleId: saved.schedule_id, date: saved.schedule_date, scheduleDate: saved.schedule_date }, existing ? 'Lineup saved. Everyone affected was told.' : 'Lineup made. Everyone on it was told.');
}

export async function deleteLineup(actor, scheduleId) {
  if (!actor.canPlot) return fail('Only the Schedule Plotter or an admin can remove lineups.', 403);
  const s = await scheduleById(scheduleId);
  if (!s) return fail('Lineup not found. It may have been removed already.', 404);
  const { error } = await supabase.from('schedules').delete().eq('schedule_id', s.schedule_id);
  if (error) throw error;
  // Close sub requests for that Sunday, so none can be taken onto a new lineup.
  await supabase.from('lineup_substitutes').update({ status: 'Rejected', admin_note: 'The lineup was removed.', updated_at: new Date().toISOString() })
    .eq('schedule_date', s.schedule_date).in('status', ['Pending Admin', 'Open for Sub']);
  if (s.schedule_date >= churchDate()) {
    const names = byName(await loadAccounts());
    await notify(entriesOf(s).map((e) => names.get(e.key)).filter((a) => a && a.id !== actor.id).map((a) => ({
      user_id: a.id, title: `The ${longDate(s.schedule_date)} lineup was removed`, message: `By ${actor.name}.`, type: 'info', link: 'paw-schedule?tab=calendar',
    })));
  }
  return ok(null, 'Lineup removed.');
}

// ---------------------------------------------------------------- songs

function readSongs(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_SONGS + 1).map((x) => ({
    title: String(x?.title || '').trim().slice(0, 200),
    link: String(x?.link || '').trim().slice(0, 500),
    instructions: String(x?.instructions || '').trim().slice(0, 300),
  })).filter((x) => x.title || x.link);
}

/** Who may change a Sunday's songs: its Song Leader, a plotter or an admin. */
export const canEditSongs = (actor, s) => !!s && (nk(s.song_leader) === nk(actor.name) || actor.canPlot);

/**
 * The Song Leader saves the song list. Songs only: who is on the lineup never
 * changes here. Every song must pass the worship check on the server.
 */
export async function saveSongs(actor, { scheduleId, slowSongs, fastSongs } = {}) {
  const s = await scheduleById(scheduleId);
  if (!s) return fail('Lineup not found. It may have been removed.', 404);
  if (!canEditSongs(actor, s)) return fail(`Only ${firstOf(s.song_leader) || 'the Song Leader'}, the Schedule Plotter or an admin can change these songs.`, 403);
  const slow = readSongs(slowSongs);
  const fast = readSongs(fastSongs);
  if (slow.length > MAX_SONGS || fast.length > MAX_SONGS) return fail(`At most ${MAX_SONGS} slow and ${MAX_SONGS} fast songs.`);
  if (!slow.length && !fast.length) return fail('Add at least one song.');

  const all = [...slow, ...fast];
  const checks = await checkSongs(all.map((x) => ({ link: x.link, title: x.title })));
  const blocked = checks.map((c, i) => ({ c, song: all[i] })).filter(({ c }) => c.verdict !== 'ok');
  if (blocked.length) {
    const no = blocked.filter(({ c }) => c.verdict === 'no').length;
    const names = blocked.map(({ c, song }) => `"${song.title || c.title || 'a song'}"`);
    return fail(no
      ? `Change ${words(names)} first: not for worship.`
      : `${words(names)} still need${blocked.length === 1 ? 's' : ''} an OK from the Schedule Plotter or an admin, or change ${blocked.length === 1 ? 'it' : 'them'}.`, 400, { checks });
  }
  const tidy = (x, c) => ({ title: x.title || c.title || 'Untitled', link: c.link || x.link, instructions: x.instructions });
  const slowSaved = slow.map((x, i) => tidy(x, checks[i]));
  const fastSaved = fast.map((x, i) => tidy(x, checks[slow.length + i]));
  const { error } = await supabase.from('schedules').update({ slow_songs: slowSaved, fast_songs: fastSaved }).eq('schedule_id', s.schedule_id);
  if (error) throw error;

  if (s.schedule_date >= churchDate()) {
    const accts = await loadAccounts();
    const names = byName(accts);
    const first = !(s.slow_songs || []).length && !(s.fast_songs || []).length;
    const when = longDate(s.schedule_date);
    const n = slowSaved.length + fastSaved.length;
    const lyricsOnLineup = (s.media?.Lyrics || []).map((x) => names.get(nk(x))).filter(Boolean);
    const lyricsTeam = lyricsOnLineup.length ? lyricsOnLineup : accts.filter((a) => a.positions.includes('Lyrics'));
    const team = entriesOf(s).map((e) => names.get(e.key)).filter(Boolean);
    const rows = [
      ...lyricsTeam.map((a) => ({ user_id: a.id, title: `${first ? 'Prepare lyrics' : 'Lyrics: songs changed'} for ${when}`, message: `${actor.first} ${first ? 'added' : 'changed'} the song list (${n} song${n === 1 ? '' : 's'}, all checked as worship songs).`, type: 'info', link: 'song-playlist?tab=lyrics' })),
      ...team.map((a) => ({ user_id: a.id, title: `${first ? 'Songs for' : 'Song list changed for'} ${when}`, message: `${slowSaved.concat(fastSaved).map((x) => x.title).join(', ')}.${s.practice_date ? ` Practice ${shortDate(s.practice_date)}${s.practice_time ? `, ${clock(s.practice_time)}` : ''}.` : ''}`, type: 'info', link: 'song-playlist?tab=practice' })),
      ...deciders(accts).map((a) => ({ user_id: a.id, title: `Song list ${first ? 'in' : 'changed'} for ${when}`, message: `${n} worship song${n === 1 ? '' : 's'} from ${actor.first}.`, type: 'info', link: 'song-playlist?tab=list' })),
    ].filter((r) => r.user_id !== actor.id);
    await notify(rows);
  }
  return ok({ checks, slowSongs: slowSaved, fastSongs: fastSaved }, 'Song list saved. Media and the team were told.');
}

// ---------------------------------------------------------------- learning

export async function setLearn(actor, parts) {
  const list = [...new Set((Array.isArray(parts) ? parts : []).filter((p) => ALL_PARTS.includes(p) && !actor.positions.includes(p)))];
  const { error } = await supabase.from('users').update({ paw_learn: list }).eq('id', actor.id);
  if (error) {
    if (/paw_learn/i.test(error.message || '')) return fail('Run supabase/migrations/my_ministry_end_to_end.sql first.', 500);
    throw error;
  }
  forgetAccounts();
  return ok(list, list.length ? 'Saved. Joy will suggest Sundays to learn.' : 'Saved.');
}

// ---------------------------------------------------------------- Joy's tips

// Same part three Sundays in a row (or 5 of the last 8): suggest someone else
// for the next Sunday, and another part for them. Counted in plain code, so
// the tips are there the moment the month opens.
function rotationTips(schedules, accts, month, today, excusesByDate) {
  const dated = [...schedules].sort((a, b) => a.schedule_date.localeCompare(b.schedule_date));
  if (!dated.length) return [];
  const names = byName(accts);
  const { last } = monthBounds(month);
  const lastPlanned = [...dated].reverse().find((s) => s.schedule_date <= last);
  if (!lastPlanned) return [];
  const idx = dated.indexOf(lastPlanned);
  const recent = dated.slice(Math.max(0, idx - 7), idx + 1);
  const target = addDays(lastPlanned.schedule_date, 7);
  if (target < today || target > addDays(last, 7)) return [];
  const targetLineup = dated.find((s) => s.schedule_date === target) || null;
  const busyOnTarget = new Set(entriesOf(targetLineup).map((e) => e.key));
  const excusedOnTarget = new Set((excusesByDate[target] || []).map((e) => e.user_id));

  const lastTimeIn = (a, part) => {
    for (let i = idx; i >= 0; i -= 1) if (entriesOf(dated[i]).some((e) => e.key === nk(a.name) && e.part === part)) return dated[i].schedule_date;
    return null;
  };
  const tips = [];
  for (const e of entriesOf(lastPlanned)) {
    const a = names.get(e.key);
    if (!a) continue;
    let streak = 0;
    for (let i = idx; i >= 0; i -= 1) {
      if (entriesOf(dated[i]).some((x) => x.key === e.key && x.part === e.part)) streak += 1; else break;
    }
    const inWindow = recent.filter((s) => entriesOf(s).some((x) => x.key === e.key && x.part === e.part)).length;
    if (streak < 3 && inWindow < 5) continue;
    const others = accts.filter((o) => o.id !== a.id && o.verified && o.positions.includes(e.part) && !busyOnTarget.has(nk(o.name)) && !excusedOnTarget.has(o.id))
      .map((o) => ({ o, lastAt: lastTimeIn(o, e.part) }))
      .sort((x, y) => (x.lastAt || '').localeCompare(y.lastAt || ''));
    const pick = others[0];
    if (!pick) continue;
    const alt = [...a.positions.filter((p) => p !== e.part), ...a.learn.filter((p) => p !== e.part)][0] || null;
    const learning = alt && !a.positions.includes(alt);
    const count = streak >= 3 ? `${streak} Sundays in a row` : `${inWindow} of the last 8 Sundays`;
    tips.push({
      id: `rot:${a.id}:${e.part}:${target}`,
      kind: 'rotate',
      date: target,
      weight: Math.max(streak, inWindow - 1),
      title: `${a.first} has ${pastOf(e.part)} ${count}`,
      text: `For ${shortDate(target)}, let ${pick.o.first} ${verbOf(e.part)} (${pick.lastAt ? `last ${pastOf(e.part)} ${shortDate(pick.lastAt)}` : `has not ${pastOf(e.part)} yet`})${alt ? `, and give ${a.first} a Sunday ${learning ? 'learning' : 'on'} ${labelOf(alt)}` : `, and give ${a.first} a Sunday off`}.`,
      apply: { date: target, part: e.part, out: a.name, in: pick.o.name, moveTo: alt && !learning && !busyOnTarget.has(nk(a.name)) ? alt : null },
    });
  }
  // Someone wants to learn a part: pair them with whoever plays it most.
  for (const a of accts.filter((x) => x.learn.length)) {
    for (const part of a.learn) {
      const counts = new Map();
      recent.forEach((s) => entriesOf(s).filter((x) => x.part === part).forEach((x) => counts.set(x.key, (counts.get(x.key) || 0) + 1)));
      const best = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
      const mentor = best ? names.get(best[0]) : null;
      if (!mentor || mentor.id === a.id) continue;
      tips.push({
        id: `learn:${a.id}:${part}`,
        kind: 'learn',
        date: target,
        weight: 1,
        title: `${a.first} wants to learn ${labelOf(part).toLowerCase()}`,
        text: `${mentor.first} has ${pastOf(part)} ${best[1]} of the last ${recent.length} Sundays. Pair them at Saturday practice.`,
        apply: null,
      });
      break;
    }
  }
  return tips.sort((x, y) => y.weight - x.weight).slice(0, 3);
}

// ---------------------------------------------------------------- the month

function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  return { first: `${month}-01`, last: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
function sundaysOf(month) {
  const { first, last } = monthBounds(month);
  const out = [];
  for (let d = first; d <= last; d = addDays(d, 1)) if (new Date(`${d}T00:00:00Z`).getUTCDay() === 0) out.push(d);
  return out;
}

const listOf = (res) => {
  if (res.error) throw res.error;
  return res.data || [];
};

/**
 * Everything the five pages need for a month, in one call: lineups with each
 * person's state (serving / excused / excuse waiting), the team, excuses,
 * subs, my requests, and for plotters what waits for a decision and Joy's tips.
 */
export async function loadMonth(actor, month) {
  if (!MONTH.test(String(month || ''))) return fail('Pick a month.');
  const today = churchDate();
  const { first, last } = monthBounds(month);
  const plot = actor.canPlot;
  const seesReasons = plot || actor.isPastor;

  const [sch, exc, subs, accts, myExc, mySubs, openSubs] = await Promise.all([
    supabase.from('schedules').select('*').gte('schedule_date', plot ? addDays(first, -70) : first).lte('schedule_date', addDays(last, 7)).order('schedule_date', { ascending: true }),
    supabase.from('lineup_excuses').select('*').gte('excuse_date', first).lte('excuse_date', addDays(last, 7)).in('status', ['Pending', 'Approved']),
    supabase.from('lineup_substitutes').select('*').gte('schedule_date', first).lte('schedule_date', addDays(last, 7)),
    loadAccounts(),
    supabase.from('lineup_excuses').select('*').eq('user_id', actor.id).order('excuse_date', { ascending: false }).limit(30),
    supabase.from('lineup_substitutes').select('*').or(`requester_id.eq.${actor.id},substitute_id.eq.${actor.id}`).order('schedule_date', { ascending: false }).limit(30),
    supabase.from('lineup_substitutes').select('*').eq('status', 'Open for Sub').gte('schedule_date', today).order('schedule_date', { ascending: true }).limit(40),
  ]);
  const schedules = listOf(sch);
  const excuses = listOf(exc);
  const monthSubs = listOf(subs);

  const names = byName(accts);
  const excusesByDate = {};
  excuses.forEach((e) => { (excusesByDate[e.excuse_date] ||= []).push(e); });
  const shapeLineup = (s) => {
    const ex = excusesByDate[s.schedule_date] || [];
    const out = excusedKeys(ex, accts, ['Approved']);
    const pend = excusedKeys(ex, accts, ['Pending']);
    const needSub = new Set(monthSubs.filter((x) => x.schedule_date === s.schedule_date && ['Pending Admin', 'Open for Sub'].includes(x.status)).map((x) => nk(x.requester_name)));
    return {
      scheduleId: s.schedule_id,
      date: s.schedule_date,
      practiceDate: s.practice_date || null,
      practiceTime: s.practice_time || null,
      callTime: s.call_time || null,
      songLeader: s.song_leader || null,
      originalSongLeader: s.original_song_leader || null,
      backupSingers: s.backup_singers || [],
      musicians: Object.fromEntries(INSTR.map((t) => [t, s.musicians?.[t] || []])),
      dancers: s.dancers || [],
      media: Object.fromEntries(MEDIA.map((t) => [t, s.media?.[t] || []])),
      hasMediaColumn: 'media' in s,
      slowSongs: s.slow_songs || [],
      fastSongs: s.fast_songs || [],
      entries: entriesOf(s).map((e) => ({
        name: e.name, part: e.part, group: e.group, label: e.label,
        state: out.has(e.key) ? 'out' : pend.has(e.key) ? 'pend' : 'on',
        needsSub: needSub.has(e.key),
        picture: names.get(e.key)?.picture || null,
      })),
      coverage: coverageOf(s, out),
    };
  };
  const inMonth = schedules.filter((s) => s.schedule_date >= first && s.schedule_date <= last);
  const shapeExcuse = (e) => ({
    id: e.id, userId: e.user_id, name: e.user_name, date: e.excuse_date, status: e.status, roleType: e.role_type,
    reason: seesReasons || e.user_id === actor.id ? e.reason : null, adminNote: e.user_id === actor.id || plot ? e.admin_note : null,
    reviewedBy: e.reviewed_by || null, createdAt: e.created_at, decidedAt: e.decided_at || e.updated_at || null,
    late: daysAhead(e.excuse_date, String(e.created_at || '').slice(0, 10) || today) < LATE_DAYS, mine: e.user_id === actor.id,
    picture: names.get(nk(e.user_name))?.picture || e.profile_picture || null,
  });
  const shapeSub = (x) => ({
    id: x.id, requesterId: x.requester_id, requesterName: x.requester_name, date: x.schedule_date, roleType: x.role_type || 'Song Leader',
    status: x.status, substituteName: x.substitute_name || null, reason: plot || x.requester_id === actor.id ? x.reason : null,
    reviewedBy: x.reviewed_by || null, thanked: !!x.thank_you_sent, mine: x.requester_id === actor.id, coveredByMe: x.substitute_id === actor.id,
  });

  // Open subs this account could take.
  const allOpen = listOf(openSubs);
  const openDates = [...new Set(allOpen.map((x) => x.schedule_date))];
  let canTake = [];
  if (openDates.length) {
    const [ls, xs] = await Promise.all([
      supabase.from('schedules').select('*').in('schedule_date', openDates),
      supabase.from('lineup_excuses').select('user_id, excuse_date, status').in('excuse_date', openDates).in('status', ['Pending', 'Approved']),
    ]);
    const lineByDate = Object.fromEntries(listOf(ls).map((s) => [s.schedule_date, s]));
    const exs = listOf(xs);
    canTake = allOpen.filter((x) => {
      const s = lineByDate[x.schedule_date];
      const part = s ? requesterPart(s, x.requester_name, x.role_type) : null;
      return part && canCover(actor, s, part.part, exs.filter((e) => e.excuse_date === x.schedule_date), x.requester_id);
    }).map((x) => {
      const s = lineByDate[x.schedule_date];
      return { ...shapeSub(x), reason: x.reason, part: requesterPart(s, x.requester_name, x.role_type).label };
    });
  }

  const data = {
    month,
    today,
    sundays: sundaysOf(month),
    me: {
      id: actor.id, name: actor.name, first: actor.first, picture: actor.picture, positions: actor.positions, learn: actor.learn,
      canPlot: plot, isAdmin: actor.isAdmin, isPastor: actor.isPastor,
      canEditLyrics: actor.isAdmin || actor.positions.some((p) => MEDIA.includes(p)),
      inTeam: actor.positions.length > 0,
    },
    lineups: inMonth.map(shapeLineup),
    nextLineups: schedules.filter((s) => s.schedule_date > last).map(shapeLineup),
    excuses: excuses.filter((e) => e.excuse_date <= last).map(shapeExcuse),
    subs: monthSubs.filter((x) => x.schedule_date <= last).map(shapeSub),
    mine: { excuses: listOf(myExc).map(shapeExcuse), subs: listOf(mySubs).map(shapeSub) },
    openSubs: canTake,
    team: accts.filter((a) => a.positions.length && a.verified).map((a) => ({ id: a.id, name: a.name, first: a.first, picture: a.picture, positions: a.positions, learn: plot ? a.learn : [] })),
    parts: { instruments: LINEUP_INSTRUMENTS, media: MEDIA_SLOTS },
  };

  // Sundays this account leads (60 days back to 120 ahead): the excuses and
  // sub requests on them, waiting and decided, so the Song Leader can manage
  // them and see their history. Reasons show: the leader decides on them.
  const led = listOf(await supabase.from('schedules').select('schedule_date, song_leader')
    .gte('schedule_date', addDays(today, -60)).lte('schedule_date', addDays(today, 120)))
    .filter((s) => leads(actor, s)).map((s) => s.schedule_date);
  if (led.length) {
    const [lx, ls] = await Promise.all([
      supabase.from('lineup_excuses').select('*').in('excuse_date', led).neq('user_id', actor.id),
      supabase.from('lineup_substitutes').select('*').in('schedule_date', led).neq('requester_id', actor.id),
    ]);
    const lex = listOf(lx);
    const lsub = listOf(ls);
    data.leading = {
      dates: led,
      pending: {
        excuses: lex.filter((e) => e.status === 'Pending' && e.excuse_date >= today).map((e) => ({ ...shapeExcuse(e), reason: e.reason }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        subs: lsub.filter((x) => x.status === 'Pending Admin' && x.schedule_date >= today).map((x) => ({ ...shapeSub(x), reason: x.reason }))
          .sort((a, b) => a.date.localeCompare(b.date)),
      },
      history: [
        ...lex.filter((e) => e.status !== 'Pending').map((e) => ({ kind: 'excuse', ...shapeExcuse(e), reason: e.reason, adminNote: e.admin_note || null })),
        ...lsub.filter((x) => x.status !== 'Pending Admin').map((x) => ({ kind: 'sub', ...shapeSub(x), reason: x.reason, decidedAt: x.updated_at })),
      ].sort((a, b) => b.date.localeCompare(a.date) || String(b.decidedAt || '').localeCompare(String(a.decidedAt || ''))).slice(0, 40),
    };
  }
  data.me.leads = led.length > 0;

  if (plot) {
    const [pe, ps, de, ds, waiting] = await Promise.all([
      supabase.from('lineup_excuses').select('*').eq('status', 'Pending').gte('excuse_date', addDays(today, -7)).order('excuse_date', { ascending: true }).limit(60),
      supabase.from('lineup_substitutes').select('*').eq('status', 'Pending Admin').gte('schedule_date', addDays(today, -7)).order('schedule_date', { ascending: true }).limit(60),
      supabase.from('lineup_excuses').select('*').in('status', ['Approved', 'Rejected']).order('updated_at', { ascending: false }).limit(15),
      supabase.from('lineup_substitutes').select('*').in('status', ['Open for Sub', 'Accepted', 'Rejected']).order('updated_at', { ascending: false }).limit(15),
      songsWaiting(),
    ]);
    // What approving each waiting excuse would leave on its Sunday.
    const pendingRows = listOf(pe);
    const pdates = [...new Set(pendingRows.map((e) => e.excuse_date))];
    let impact = {};
    if (pdates.length) {
      const [ls, xs] = await Promise.all([
        supabase.from('schedules').select('*').in('schedule_date', pdates),
        supabase.from('lineup_excuses').select('*').in('excuse_date', pdates).in('status', ['Pending', 'Approved']),
      ]);
      const lineByDate = Object.fromEntries(listOf(ls).map((s) => [s.schedule_date, s]));
      const allX = listOf(xs);
      impact = Object.fromEntries(pendingRows.map((e) => {
        const s = lineByDate[e.excuse_date];
        if (!s) return [e.id, null];
        const out = excusedKeys(allX.filter((x) => x.excuse_date === e.excuse_date), accts, ['Approved']);
        const me = nk(e.user_name);
        const mine = entriesOf(s).find((x) => x.key === me);
        if (!mine) return [e.id, { onLineup: false }];
        const before = coverageOf(s, out).groups[mine.group].live;
        const after = coverageOf(s, new Set([...out, me])).groups[mine.group].live;
        return [e.id, { onLineup: true, group: mine.group, part: mine.label, before, after }];
      }));
    }
    data.pending = {
      excuses: pendingRows.map((e) => ({ ...shapeExcuse(e), impact: impact[e.id] || null })),
      subs: listOf(ps).map(shapeSub),
      songs: waiting.map((w) => ({ key: w.key, title: w.title, artist: w.artist, reason: w.reason, askedBy: w.asked_by, askedAt: w.asked_at })),
    };
    data.decided = [
      ...listOf(de).map((e) => ({ kind: 'excuse', ...shapeExcuse(e) })),
      ...listOf(ds).map((x) => ({ kind: 'sub', ...shapeSub(x), decidedAt: x.updated_at })),
    ].sort((a, b) => String(b.decidedAt || '').localeCompare(String(a.decidedAt || ''))).slice(0, 15);
    data.tips = rotationTips(schedules, accts, month, today, excusesByDate);
  }
  return ok(data, 'Loaded.');
}
