// User Management: the plain data side. Turns the accounts from
// GET /api/admin/users into what the page shows (roles, positions, status,
// "needs you" flags), filters them, reads Joy's plain-words questions and
// writes the CSV. No React and no network here.

import { ROLES, getUserRoles } from '@/lib/permissions';
import {
  MINISTRY_ROLES, getMinistryRole, isLegacyRole, ministriesOf, parseMinistryCards, parsePastorTitles,
} from '@/lib/userRoles';
import { POSITIONS } from './emblems';

export const PAGE_SIZE = 10;
export const UNDO_MS = 8000;
const DAY = 24 * 60 * 60 * 1000;
const TZ = 'Asia/Manila';

export const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;
export const aOrAn = (word) => `${/^[AEIOU]/i.test(word || '') ? 'an' : 'a'} ${word}`;

// The ministry each position belongs to, as the hover card groups them.
export const TEAM_GROUP = {
  singer: 'Praise & Worship', musician: 'Praise & Worship', dancer: 'Praise & Worship', media: 'Media', usher: 'Ushers', duty: 'Duty',
};

/** A ministry's name as people say it ("Ashers" is how the table spells Ushers). */
export const ministryLabel = (m) => (m === 'Ashers' ? 'Ushers' : m === 'Praise And Worship' ? 'Praise & Worship' : m);

/** The position names (as the emblems know them) a set of ministry cards holds. Leads first. */
export function positionsOf(cards, plotter) {
  const out = [];
  cards.forEach((card) => {
    const mr = getMinistryRole(card.key);
    if (!mr) return;
    if (mr.kind === 'toggle') out.push(card.head ? mr.headToken : mr.memberToken);
    else mr.positions.filter((p) => card.positions.includes(p.token)).forEach((p) => out.push(p.label));
  });
  if (plotter) out.push('Schedule Plotter');
  const known = out.filter((p) => POSITIONS[p]);
  return [...known.filter((p) => POSITIONS[p][1]), ...known.filter((p) => !POSITIONS[p][1])];
}

/** Positions grouped by ministry, for the hover card and the person panel. */
export function groupPositions(positions) {
  const groups = [];
  positions.forEach((p) => {
    const g = TEAM_GROUP[POSITIONS[p]?.[0]] || 'Other';
    let row = groups.find((x) => x.label === g);
    if (!row) { row = { label: g, items: [] }; groups.push(row); }
    row.items.push(p);
  });
  const order = ['Praise & Worship', 'Media', 'Ushers', 'Duty', 'Other'];
  return groups.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
}

export const statusOf = (u) => (u?.is_active === false ? 'Deactivated' : (u?.status === 'Verified' || u?.status === 'Deactivated' ? u.status : 'Unverified'));

const dateOf = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const shortDate = (d) => (d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: TZ }) : '—');
const dayKey = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", "Never"... */
export function agoText(d, now = Date.now()) {
  if (!d) return 'Never';
  const diff = now - d.getTime();
  if (diff < 2 * 60 * 1000) return 'Just now';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} min ago`;
  const today = dayKey(new Date(now));
  if (dayKey(d) === today) return 'Today';
  if (dayKey(d) === dayKey(new Date(now - DAY))) return 'Yesterday';
  const days = Math.floor(diff / DAY);
  if (days < 7) return `${days} days ago`;
  if (days < 30) return plural(Math.floor(days / 7), 'week', 'weeks') + ' ago';
  if (days < 365) return plural(Math.floor(days / 30), 'month', 'months') + ' ago';
  return shortDate(d);
}

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Everything the page needs about each account, worked out once per load.
 * @returns {object[]} people, in the order the server sent them (newest first)
 */
export function indexPeople(users, meId, now = Date.now()) {
  const people = (users || []).map((u) => {
    const roles = getUserRoles(u);
    const main = roles[0] || ROLES.GUEST;
    const first = u.firstname || '';
    const last = u.lastname || '';
    const name = `${first} ${last}`.trim() || u.email || 'No name';
    const isMM = roles.includes(ROLES.MINISTRY_MEMBER);
    const isPastor = roles.includes(ROLES.PASTOR);
    const parsed = (isMM || roles.some(isLegacyRole) || u.ministry) ? parseMinistryCards(u.ministry, u.sub_role) : { cards: [], leftover: [], plotter: false };
    const positions = positionsOf(parsed.cards, parsed.plotter);
    const unfinished = parsed.cards.filter((c) => getMinistryRole(c.key)?.kind === 'multi' && c.positions.length === 0);
    const titles = parsePastorTitles(u.sub_role);
    const joined = dateOf(u.created_at);
    const lastLogin = dateOf(u.last_login);
    const status = statusOf(u);
    const ministries = ministriesOf(u.ministry, u.sub_role);
    return {
      u,
      id: u.id,
      first,
      last,
      name,
      initials: ((first[0] || '') + (last[0] || '') || name[0] || '?').toUpperCase(),
      email: u.email || '',
      mid: u.member_id || '',
      photo: u.profile_picture || '',
      roles,
      main,
      extra: roles.slice(1),
      status,
      requested: !!u.member_requested_at,
      requestedAt: dateOf(u.member_requested_at),
      cards: parsed.cards,
      leftover: parsed.leftover,
      plotter: parsed.plotter,
      positions,
      ministries,
      isMM,
      isPastor,
      needsMinistry: isMM && parsed.cards.length === 0,
      unfinished: unfinished.map((c) => getMinistryRole(c.key).title),
      noPosition: isMM && (parsed.cards.length === 0 || unfinished.length > 0),
      titles,
      needsTitle: isPastor && titles.length === 0,
      events: u.allowed_event_types || [],
      joined,
      joinedDays: joined ? Math.max(0, Math.floor((now - joined.getTime()) / DAY)) : null,
      lastLogin,
      lastSeen: agoText(lastLogin, now),
      birthdate: u.birthdate || null,
      you: String(u.id) === String(meId),
      legacy: roles.find(isLegacyRole) || null,
      search: norm(`${name} ${u.email || ''} ${u.member_id || ''}`),
      dupes: [],
    };
  });

  // Same person twice? Same full name, or same last name and birthday, with
  // a different email. Shown as a hint; nothing is merged.
  const byName = new Map();
  const byBirth = new Map();
  people.forEach((p) => {
    const nk = norm(p.name);
    if (nk) byName.set(nk, [...(byName.get(nk) || []), p]);
    if (p.birthdate && p.last) {
      const bk = `${norm(p.last)}|${String(p.birthdate).slice(0, 10)}`;
      byBirth.set(bk, [...(byBirth.get(bk) || []), p]);
    }
  });
  const link = (group, why) => {
    if (group.length < 2) return;
    group.forEach((p) => group.forEach((q) => {
      if (p !== q && norm(p.email) !== norm(q.email) && !p.dupes.some((d) => d.id === q.id)) p.dupes.push({ id: q.id, name: q.name, mid: q.mid, why });
    }));
  };
  byName.forEach((g) => link(g, 'same name'));
  byBirth.forEach((g) => link(g, 'same last name and birthday'));
  return people;
}

// The status cards, and the views Joy can open.
export const VIEWS = {
  all: { label: 'All accounts', test: () => true },
  req: { label: 'Member requests', test: (p) => p.requested },
  unv: { label: 'Unverified', test: (p) => p.status === 'Unverified' },
  ver: { label: 'Verified', test: (p) => p.status === 'Verified' },
  dea: { label: 'Deactivated', test: (p) => p.status === 'Deactivated' },
  stale: { label: 'Unverified for over a week', joy: true, test: (p) => p.status === 'Unverified' && (p.joinedDays ?? 0) > 7 },
  nopos: { label: 'Ministry Members with no position', joy: true, test: (p) => p.noPosition },
  never: { label: 'Guests who have never signed in', joy: true, test: (p) => p.main === ROLES.GUEST && !p.lastLogin && p.status !== 'Deactivated' },
  dupes: { label: 'Possible duplicate accounts', joy: true, test: (p) => p.dupes.length > 0 },
};

export function countViews(people) {
  const n = {};
  Object.keys(VIEWS).forEach((k) => { n[k] = 0; });
  people.forEach((p) => Object.entries(VIEWS).forEach(([k, v]) => { if (v.test(p)) n[k] += 1; }));
  return n;
}

/**
 * The people a set of filters lets through.
 * joy: { role?, status?, ministry?, position?, from?, to?, never? } from askJoy.
 */
export function filterPeople(people, { view = 'all', q = '', role = '', ministry = '', joy = null }) {
  const test = (VIEWS[view] || VIEWS.all).test;
  const words = norm(q).split(' ').filter(Boolean);
  return people.filter((p) => {
    if (!test(p)) return false;
    if (role && !p.roles.includes(role)) return false;
    if (ministry && !p.ministries.includes(ministry)) return false;
    if (words.length && !words.every((w) => p.search.includes(w))) return false;
    if (joy) {
      if (joy.status && p.status !== joy.status) return false;
      if (joy.role && !p.roles.includes(joy.role)) return false;
      if (joy.ministry && !p.ministries.includes(joy.ministry)) return false;
      if (joy.position && !p.positions.includes(joy.position)) return false;
      if (joy.requested && !p.requested) return false;
      if (joy.never && p.lastLogin) return false;
      if (joy.noPosition && !p.noPosition) return false;
      if (joy.from && (!p.joined || p.joined < joy.from)) return false;
      if (joy.to && (!p.joined || p.joined >= joy.to)) return false;
    }
    return true;
  });
}

/** The closest name to a search that found nobody: "Did you mean Jomar Castillo?" */
export function closestName(people, q) {
  const w = norm(q);
  if (w.length < 3) return null;
  const dist = (a, b) => {
    const m = a.length;
    const n = b.length;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j += 1) d[0][j] = j;
    for (let i = 1; i <= m; i += 1) {
      for (let j = 1; j <= n; j += 1) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return d[m][n];
  };
  let best = null;
  people.forEach((p) => {
    norm(p.name).split(' ').concat(norm(p.name)).forEach((part) => {
      const score = dist(w, part.slice(0, Math.max(w.length + 2, 3)));
      if (score <= Math.max(1, Math.floor(w.length / 3)) && (!best || score < best.score)) best = { score, person: p };
    });
  });
  return best?.person || null;
}

/* ============================== Joy ============================== */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthLabel = (y, m) => new Date(Date.UTC(y, m, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const manilaParts = (now) => {
  const [y, m, d] = dayKey(new Date(now)).split('-').map(Number);
  return { y, m: m - 1, d };
};
// Midnight in Manila (UTC+8, no daylight saving) as a Date.
const manilaMidnight = (y, m, d) => new Date(Date.UTC(y, m, d) - 8 * 60 * 60 * 1000);

const POSITION_WORDS = Object.keys(POSITIONS).map((p) => [p.toLowerCase(), p]).sort((a, b) => b[0].length - a[0].length);

/**
 * Joy's plain-words search. Reads a question like "unverified guests who
 * joined this month" into the page's own filters, so Joy never reads the
 * member list and the person sees exactly what was searched.
 * @returns {{ filters: object, chips: { key: string, label: string }[], rest: string }}
 *   rest is whatever was not understood; it is searched as a name.
 */
export function askJoy(question, ministryNames = [], now = Date.now()) {
  let q = ` ${norm(question).replace(/[?.!,]/g, ' ')} `;
  const filters = {};
  const chips = [];
  const take = (re) => { const m = q.match(re); if (m) q = q.replace(re, ' '); return m; };

  if (take(/\b(member requests?|requests?|asked to (?:be|become) (?:a )?members?|who asked)\b/)) { filters.requested = true; chips.push({ key: 'requested', label: 'Asked to become a member' }); }
  if (take(/\b(never (?:signed|logged) in|never signed|haven'?t signed in|no sign ?ins?)\b/)) { filters.never = true; chips.push({ key: 'never', label: 'Never signed in' }); }
  if (take(/\b(no positions?|without (?:a )?positions?|missing positions?)\b/)) { filters.noPosition = true; chips.push({ key: 'noPosition', label: 'No position yet' }); }
  if (take(/\bunverified|not verified|unchecked\b/)) { filters.status = 'Unverified'; chips.push({ key: 'status', label: 'Status: Unverified' }); }
  else if (take(/\b(deactivated|inactive|switched off|disabled|can'?t sign in)\b/)) { filters.status = 'Deactivated'; chips.push({ key: 'status', label: 'Status: Deactivated' }); }
  else if (take(/\bverified\b/)) { filters.status = 'Verified'; chips.push({ key: 'status', label: 'Status: Verified' }); }

  const roleWords = [
    [/\bsuper ?admins?\b/, ROLES.SUPER_ADMIN], [/\badmins?\b/, ROLES.ADMIN], [/\bpastors?\b/, ROLES.PASTOR],
    [/\bministry members?\b/, ROLES.MINISTRY_MEMBER], [/\bchurch members?\b/, ROLES.CHURCH_MEMBER], [/\bguests?\b/, ROLES.GUEST],
  ];
  for (const [re, role] of roleWords) {
    if (take(re)) { filters.role = role; chips.push({ key: 'role', label: `Role: ${role}` }); break; }
  }

  for (const [word, position] of POSITION_WORDS) {
    const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`);
    if (take(re)) { filters.position = position; chips.push({ key: 'position', label: `Position: ${position}` }); break; }
  }

  const ministryWords = [
    [/\b(praise(?: and| &)? worship|paw|singers?|musicians?|dancers?)\b/, 'Praise And Worship'],
    [/\bmedia\b/, 'Media'],
    [/\bushers?|ushering\b/, 'Ashers'],
  ];
  for (const [re, m] of ministryWords) {
    if (!filters.position && take(re)) {
      const name = ministryNames.find((x) => x === m) || m;
      filters.ministry = name;
      chips.push({ key: 'ministry', label: `Ministry: ${ministryLabel(name)}` });
      break;
    }
  }

  const { y, m, d } = manilaParts(now);
  let range = null;
  if (take(/\b(?:joined|signed up|new|created)?\s*today\b/)) range = { from: manilaMidnight(y, m, d), to: manilaMidnight(y, m, d + 1), label: 'today' };
  else if (take(/\b(?:joined|signed up|created)?\s*this week\b/)) range = { from: manilaMidnight(y, m, d - 6), to: manilaMidnight(y, m, d + 1), label: 'the last 7 days' };
  else if (take(/\b(?:joined|signed up|created)?\s*this month\b/)) range = { from: manilaMidnight(y, m, 1), to: manilaMidnight(y, m + 1, 1), label: monthLabel(y, m) };
  else if (take(/\b(?:joined|signed up|created)?\s*last month\b/)) range = { from: manilaMidnight(y, m - 1, 1), to: manilaMidnight(y, m, 1), label: monthLabel(y, m - 1) };
  else if (take(/\b(?:joined|signed up|created)?\s*this year\b/)) range = { from: manilaMidnight(y, 0, 1), to: manilaMidnight(y + 1, 0, 1), label: String(y) };
  else {
    const mm = q.match(new RegExp(`\\b(?:joined |signed up |created )?(?:in )?(${MONTHS.join('|')})(?: (\\d{4}))?\\b`));
    if (mm) {
      q = q.replace(mm[0], ' ');
      const mi = MONTHS.indexOf(mm[1]);
      const yy = mm[2] ? Number(mm[2]) : (mi > m ? y - 1 : y);
      range = { from: manilaMidnight(yy, mi, 1), to: manilaMidnight(yy, mi + 1, 1), label: monthLabel(yy, mi) };
    }
  }
  if (range) { filters.from = range.from; filters.to = range.to; chips.push({ key: 'joined', label: `Joined: ${range.label}` }); }

  const rest = norm(q.replace(/\b(show|me|find|list|all|the|who|whose|with|and|are|is|that|have|has|joined|accounts?|people|users?|members?|in|of|for|a|an|please|po)\b/g, ' '));
  return { filters, chips, rest };
}

/** Joy's three lines about a member request, from what the account already shows. */
export function requestSummary(p) {
  const lines = [];
  if (p.joined) lines.push(`Signed up on ${shortDate(p.joined)}${p.status === 'Verified' ? ' and is verified.' : ', not verified yet.'}`);
  lines.push(p.lastLogin ? `Last signed in ${p.lastSeen.toLowerCase()}.` : 'Has not signed in since signing up.');
  lines.push(p.ministries.length ? `Named ${p.ministries.map(ministryLabel).join(' and ')}, so Joy suggests Ministry Member.` : 'Named no ministry, so Joy suggests Church Member.');
  return { lines, suggest: p.ministries.length ? ROLES.MINISTRY_MEMBER : ROLES.CHURCH_MEMBER };
}

/* ============================== CSV ============================== */

const cell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Save the people as a CSV file, in the list's order. */
export function downloadCsv(people, filename = 'accounts.csv') {
  const head = ['Name', 'Member ID', 'Email', 'Main role', 'Other roles', 'Ministries', 'Positions', 'Pastor titles', 'Status', 'Joined', 'Last active'];
  const rows = people.map((p) => [
    p.name, p.mid, p.email, p.main, p.extra.join('; '), p.ministries.map(ministryLabel).join('; '), p.positions.join('; '),
    p.titles.join('; '), p.status, shortDate(p.joined), p.lastLogin ? shortDate(p.lastLogin) : 'Never',
  ]);
  const text = `﻿${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The ministry roles the role steps offer, in the form's order. */
export const MINISTRY_CHOICES = MINISTRY_ROLES;
