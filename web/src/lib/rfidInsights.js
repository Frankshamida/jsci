// ============================================================
// What Joy says about Events RFID - worked out by plain rules.
//
// One place for the facts behind the Events RFID page: the "Joy noticed"
// notes, the short summary at the top of an export, and the answers Joy gives
// when the AI is not set up (api/rfid/joy). The page and the route both read
// these, so the numbers on screen, in a file and in Joy's answer always agree.
// A summary that is sent on to others takes its numbers from here, never from
// the AI's reading of them.
//
// Pure functions only: no fetch, no server imports. Safe in the browser and
// on the server.
// ============================================================

import { formatUid } from './rfid';
import { eventDaysOf, eventTodayKey, evtDate } from './eventFormat';

/* "Dec 12 – 13, 2026" for an event across days, "Dec 12, 2026 · 9:00 AM"
   for one day. Event times are wall-clock (evtDate). */
export function eventSpan(startStr, endStr) {
  const s = evtDate(startStr);
  if (!s) return 'No date set';
  const e = evtDate(endStr);
  const md = { month: 'short', day: 'numeric' };
  if (!e || s.toDateString() === e.toDateString()) {
    return `${s.toLocaleDateString('en-US', { ...md, year: 'numeric' })} · ${s.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${s.toLocaleDateString('en-US', md)} – ${e.getDate()}, ${e.getFullYear()}`;
  }
  return `${s.toLocaleDateString('en-US', md)} – ${e.toLocaleDateString('en-US', { ...md, year: 'numeric' })}`;
}

const TZ = 'Asia/Manila';

// What each tap result means, in words a door volunteer uses.
const TAP_RESULTS = {
  checked_in: { label: 'Checked in', tone: 'ok' },
  already_in: { label: 'Already in', tone: 'warn' },
  not_verified: { label: 'Not verified', tone: 'bad' },
  unknown: { label: 'Not linked', tone: 'bad' },
  not_registered: { label: 'Other event', tone: 'bad' },
  returned: { label: 'Card returned', tone: 'idle' },
  matched: { label: 'Member', tone: 'ok' },
  inactive: { label: 'Marked lost', tone: 'bad' },
};
export const tapResult = (result) => TAP_RESULTS[result]
  || { label: String(result || 'Tap').replace(/_/g, ' '), tone: 'idle' };
// At an event's door the check-in route logs a check-in as 'matched' (the
// card matched somebody on the list), so there it reads "Checked in".
export const eventTapResult = (result) => tapResult(result === 'matched' ? 'checked_in' : result);

// A card nobody at the event owns. Worth a note: somebody is at the door.
const STRANGER = new Set(['unknown', 'not_registered', 'returned']);

export function manilaTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function manilaDayKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : eventTodayKey(d);
}

export function shortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

// "Hannah Lim", "Hannah Lim and Jared Uy", "Hannah, Jared and 3 more".
export function nameList(names, max = 3) {
  const list = names.filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length <= max) return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const keyDiff = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

// ============================================================
// One event's door
// ============================================================

/* The day a registration came on, or null. An older database has no per-day
   table (summary.hasDays === false); then `attended` stands for every day. */
export function cameOn(reg, dayNumber, hasDays = true) {
  if (!reg) return null;
  if (hasDays === false) return reg.attended ? { day_number: dayNumber, attended_at: reg.attended_at } : null;
  return (reg.days || []).find((d) => Number(d.day_number) === Number(dayNumber)) || null;
}

/* Everything the door view, its notes and Joy need, from data already on the
   page: the door list, its summary, the event's days and the event's taps. */
export function doorFacts({ regs = [], summary = null, days = [], dayNumber = null, scans = [] } = {}) {
  const hasDays = summary?.hasDays !== false;
  const day = Number(dayNumber) || days[0]?.number || 1;
  const dayInfo = days.find((d) => d.number === day) || null;
  const today = eventTodayKey();

  const inDay = [];
  const notIn = [];
  regs.forEach((r) => (cameOn(r, day, hasDays) ? inDay : notIn).push(r));
  const noCard = regs.filter((r) => !r.card);
  // Came on an earlier day, not on this one yet: the people a door asks after.
  const cameBefore = hasDays ? notIn.filter((r) => (r.days || []).some((d) => d.day_number < day)) : [];

  const todays = scans.filter((s) => manilaDayKey(s.scanned_at) === today);
  const strangers = new Map();
  todays.filter((s) => STRANGER.has(s.result)).forEach((s) => {
    const k = s.uid || '?';
    const was = strangers.get(k);
    if (was) { was.count += 1; if (s.scanned_at > was.last) was.last = s.scanned_at; } else strangers.set(k, { uid: s.uid, count: 1, last: s.scanned_at });
  });

  return {
    day,
    dayLabel: dayInfo?.label || `Day ${day}`,
    isToday: !!dayInfo?.dateKey && dayInfo.dateKey === today,
    multiDay: days.length > 1,
    hasDays,
    total: regs.length,
    carded: regs.length - noCard.length,
    inDay,
    notIn,
    noCard,
    cameBefore,
    strangers: [...strangers.values()].sort((a, b) => (a.last < b.last ? 1 : -1)),
    tapsToday: todays.length,
    perDay: days.map((d) => ({ number: d.number, label: d.label, came: regs.filter((r) => cameOn(r, d.number, hasDays)).length })),
  };
}

/* "Joy noticed" on the door view: at most three short notes, the most useful
   first. Each may carry the door-list filter that shows the people named. */
export function doorNotes(f) {
  if (!f || f.total === 0) {
    return [{ text: 'Nobody is verified for this event yet. People appear on the door list once their registration is verified.' }];
  }
  const notes = [];
  if (f.noCard.length === 1) {
    notes.push({ text: `${f.noCard[0].attendee_name} has no card yet. Give one before they reach the door.`, filter: 'nocard' });
  } else if (f.noCard.length > 1) {
    notes.push({ text: `${plural(f.noCard.length, 'person still needs', 'people still need')} a card: ${nameList(f.noCard.map((r) => r.attendee_name))}.`, filter: 'nocard' });
  }
  if (f.cameBefore.length) {
    notes.push({ text: `${nameList(f.cameBefore.map((r) => r.attendee_name))} came on an earlier day but ${f.cameBefore.length === 1 ? "hasn't" : "haven't"} tapped in for ${f.dayLabel} yet.`, filter: 'notin' });
  }
  if (f.strangers.length) {
    const s = f.strangers[0];
    notes.push({ text: `A card nobody here owns (${formatUid(s.uid)}) was tapped ${plural(s.count, 'time', 'times')} today, last at ${manilaTime(s.last)}.${f.strangers.length > 1 ? ` ${plural(f.strangers.length - 1, 'other unknown card', 'other unknown cards')} too.` : ''}` });
  }
  if (f.notIn.length === 0) {
    notes.unshift({ text: `Everyone on the list is in for ${f.dayLabel}.` });
  } else if (notes.length < 3 && f.notIn.length > f.cameBefore.length) {
    notes.push({ text: `${f.inDay.length} of ${f.total} are in for ${f.dayLabel}; ${f.notIn.length} not yet.`, filter: 'notin' });
  }
  return notes.slice(0, 3);
}

/* A few sentences for the top of an export, and Joy's "summary" answer.
   Numbers only from the counts. */
export function doorSummary(f, eventTitle) {
  if (!f) return '';
  if (f.total === 0) return `${eventTitle || 'This event'}: nobody is verified yet.`;
  const lines = [];
  if (f.multiDay && f.perDay.length) {
    lines.push(`${f.perDay.map((d) => `${d.label}: ${d.came} of ${f.total} came`).join('. ')}.`);
  } else {
    lines.push(`${f.inDay.length} of ${f.total} verified attendees checked in.`);
  }
  lines.push(f.noCard.length
    ? `${f.carded} of ${f.total} have a card; ${f.noCard.length} still ${f.noCard.length === 1 ? 'needs' : 'need'} one.`
    : `Everyone on the list has a card.`);
  if (f.strangers.length) lines.push(`${plural(f.strangers.length, 'unknown card was', 'unknown cards were')} tapped at the door today.`);
  return lines.join(' ');
}

// ============================================================
// The events overview
// ============================================================

/* Where an event is in time, for its card: Today · Day 2, In 6 days, Ended. */
export function eventTiming(ev) {
  const days = eventDaysOf(ev);
  const today = eventTodayKey();
  const dated = days.filter((d) => d.dateKey);
  if (!dated.length) return { label: ev?.event_date ? 'Date to be set' : 'No date set', tone: 'idle', when: 'none' };
  const exact = dated.find((d) => d.dateKey === today);
  if (exact) return { label: dated.length > 1 ? `Today · ${exact.label}` : 'Today', tone: 'live', when: 'today', day: exact.number };
  const first = dated[0].dateKey;
  const last = dated[dated.length - 1].dateKey;
  if (first > today) {
    const n = keyDiff(first, today);
    return { label: n === 1 ? 'Tomorrow' : `In ${n} days`, tone: 'soon', when: 'soon', inDays: n };
  }
  if (last < today) {
    const n = keyDiff(today, last);
    return { label: n === 1 ? 'Ended yesterday' : `Ended ${n} days ago`, tone: 'idle', when: 'past', agoDays: n };
  }
  return { label: 'Running', tone: 'live', when: 'today' };
}

/* Joy's line at the top of the events overview. */
export function eventsBrief(cards = []) {
  if (!cards.length) return 'No events yet. Once an event is published, it appears here with its door list.';
  const timed = cards.map((ev) => ({ ev, t: eventTiming(ev), s: ev.summary || { verified: 0, carded: 0, attended: 0 } }));
  const parts = [];
  timed.filter((x) => x.t.when === 'today').slice(0, 2).forEach(({ ev, t, s }) => {
    const dayPart = t.day && eventDaysOf(ev).length > 1 ? ` (Day ${t.day})` : '';
    parts.push(`${ev.title} is on today${dayPart}, with ${s.attended} of ${s.verified} through the door so far.`);
  });
  const needing = timed.filter((x) => x.t.when !== 'past' && x.s.verified > x.s.carded);
  const missing = needing.reduce((n, x) => n + (x.s.verified - x.s.carded), 0);
  if (missing > 0) {
    const where = needing.slice(0, 3).map((x) => `${x.s.verified - x.s.carded} at ${x.ev.title}`);
    parts.push(`${plural(missing, 'verified person still needs', 'verified people still need')} a card: ${nameList(where)}.`);
  }
  if (!parts.length) {
    const next = timed.filter((x) => x.t.when === 'soon').sort((a, b) => a.t.inDays - b.t.inDays)[0];
    parts.push(next ? `Nothing on today. Next up: ${next.ev.title}, ${next.t.label.toLowerCase()}.` : 'Nothing on today, and every verified attendee has a card.');
  }
  return parts.join(' ');
}

// ============================================================
// Members' own cards
// ============================================================

const DAY_MS = 86400000;
export const memberName = (u) => `${u?.firstname || ''} ${u?.lastname || ''}`.trim() || 'Member';

/* Members joined to their cards. users from /api/admin/users, cards from
   /api/rfid/cards. A member may hold more than one card; the one used most
   recently stands for them. */
export function memberRows(users = [], cards = []) {
  const byUser = new Map();
  cards.forEach((c) => {
    if (!c.user_id) return;
    const list = byUser.get(c.user_id) || [];
    list.push(c);
    byUser.set(c.user_id, list);
  });
  return users
    .filter((u) => u.status !== 'Deactivated')
    .map((u) => {
      const own = (byUser.get(u.id) || []).slice().sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return String(b.last_seen_at || '').localeCompare(String(a.last_seen_at || ''));
      });
      const card = own[0] || null;
      return { user: u, name: memberName(u), card, cards: own, active: !!card?.is_active };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function memberFacts(rows = [], scans = []) {
  const now = Date.now();
  const withCard = rows.filter((r) => r.active);
  const noCard = rows.filter((r) => !r.active);
  const lost = rows.filter((r) => r.card && !r.card.is_active);
  const since = (c, days) => c?.last_seen_at && now - Date.parse(c.last_seen_at) <= days * DAY_MS;
  const thisWeek = withCard.filter((r) => since(r.card, 7));
  const quiet = withCard.filter((r) => !since(r.card, 28));
  const week = scans.filter((s) => s.scanned_at && now - Date.parse(s.scanned_at) <= 7 * DAY_MS);
  const strangers = new Set(week.filter((s) => s.result === 'unknown').map((s) => s.uid));
  const lastTap = withCard.reduce((m, r) => (r.card.last_seen_at && r.card.last_seen_at > m ? r.card.last_seen_at : m), '');
  return { total: rows.length, withCard, noCard, lost, thisWeek, quiet, strangers: [...strangers], lastTap };
}

export function memberNotes(f) {
  if (!f || f.total === 0) return [{ text: 'No member accounts loaded yet.' }];
  const notes = [];
  if (f.noCard.length) notes.push({ text: `${plural(f.noCard.length, 'member has', 'members have')} no card yet${f.noCard.length <= 3 ? `: ${nameList(f.noCard.map((r) => r.name))}` : ''}.`, filter: 'nocard' });
  if (f.quiet.length) notes.push({ text: `${plural(f.quiet.length, 'member with a card hasn’t', 'members with a card haven’t')} tapped in 4 weeks.`, filter: 'quiet' });
  if (f.lost.length) notes.push({ text: `${plural(f.lost.length, 'card is', 'cards are')} marked lost.`, filter: 'lost' });
  if (f.strangers.length) notes.push({ text: `${plural(f.strangers.length, 'card nobody owns was', 'cards nobody owns were')} tapped this week. Tap one again in Link a card mode to give it to someone.` });
  if (!notes.length) notes.push({ text: 'Every member has a card, and all of them have been used lately.' });
  return notes.slice(0, 3);
}

export function memberSummary(f) {
  if (!f || f.total === 0) return 'No members loaded.';
  return `${f.withCard.length} of ${f.total} members have a working card; ${f.noCard.length} do not. ${f.thisWeek.length} tapped in the last 7 days.${f.lost.length ? ` ${plural(f.lost.length, 'card is', 'cards are')} marked lost.` : ''}`;
}

// ============================================================
// Joy's answers without the AI
// ============================================================

const people = (list, note) => list.map((r) => ({ name: r.attendee_name || r.name, note: typeof note === 'function' ? note(r) : note || '' }));

/* A question about one event's door, answered from the facts. Returns
   { reply, list: { title, people: [{ name, note }] } | null, filter }. */
export function answerDoor(message, f, eventTitle) {
  const t = String(message || '').toLowerCase();
  const church = (r) => r.church_name || '';
  if (!f || f.total === 0) return { reply: 'Nobody is verified for this event yet, so there is no door list to look at.', list: null, filter: null };

  if (/no card|without (a )?card|walang card|need(s)? (a )?card|wala.*card|give.*card/.test(t)) {
    if (!f.noCard.length) return { reply: 'Everyone on the list has a card.', list: null, filter: null };
    return {
      reply: `${plural(f.noCard.length, 'person', 'people')} on the list ${f.noCard.length === 1 ? 'has' : 'have'} no card yet.`,
      list: { title: 'No card yet', people: people(f.noCard, church) },
      filter: 'nocard',
    };
  }
  if (/(not|n't|yet to|wala pa|hindi pa).{0,20}(in|check|come|came|arriv|tap|dumating)|missing|absent|who.*(left|remaining)|still out/.test(t)) {
    if (!f.notIn.length) return { reply: `Everyone on the list is in for ${f.dayLabel}.`, list: null, filter: null };
    return {
      reply: `${f.notIn.length} of ${f.total} haven't checked in for ${f.dayLabel} yet.${f.noCard.some((r) => f.notIn.includes(r)) ? ' Anyone without a card needs one at the desk first.' : ''}`,
      list: { title: `Not in for ${f.dayLabel}`, people: people(f.notIn, (r) => (r.card ? (r.days || []).length ? `Came on ${r.days.map((d) => `Day ${d.day_number}`).join(', ')}` : 'Has a card' : 'No card yet')) },
      filter: 'notin',
    };
  }
  if (/unknown|not linked|stranger|unregistered|nobody owns|kaninong/.test(t)) {
    if (!f.strangers.length) return { reply: 'No unknown cards were tapped at this door today.', list: null, filter: null };
    return {
      reply: `${plural(f.strangers.length, 'card', 'cards')} nobody at this event owns ${f.strangers.length === 1 ? 'was' : 'were'} tapped today.`,
      list: { title: 'Unknown cards today', people: f.strangers.map((s) => ({ name: formatUid(s.uid), note: `${plural(s.count, 'tap', 'taps')}, last at ${manilaTime(s.last)}` })) },
      filter: null,
    };
  }
  if (/return|take back|ibalik|cards? (still )?out|who has (a )?card/.test(t)) {
    const out = f.total - f.noCard.length;
    return {
      reply: out ? `${plural(out, 'card is', 'cards are')} still out with attendees.` : 'No cards are out at this event.',
      list: out ? { title: 'Cards still out', people: people([...f.inDay, ...f.notIn].filter((r) => r.card), (r) => formatUid(r.card.uid)) } : null,
      filter: null,
    };
  }
  if (/checked in|came|arrived|present|who.*\bin\b|inside|dumating/.test(t)) {
    if (!f.inDay.length) return { reply: `Nobody has checked in for ${f.dayLabel} yet.`, list: null, filter: null };
    return {
      reply: `${f.inDay.length} of ${f.total} are in for ${f.dayLabel}.`,
      list: { title: `In for ${f.dayLabel}`, people: people(f.inDay, (r) => manilaTime(cameOn(r, f.day, f.hasDays)?.attended_at)) },
      filter: 'in',
    };
  }
  return { reply: `${eventTitle ? `${eventTitle}. ` : ''}${doorSummary(f, eventTitle)}`, list: null, filter: null };
}

export function answerMembers(message, f) {
  const t = String(message || '').toLowerCase();
  if (!f || f.total === 0) return { reply: 'No member accounts are loaded yet.', list: null, filter: null };
  if (/no card|without (a )?card|walang card|need(s)? (a )?card/.test(t)) {
    if (!f.noCard.length) return { reply: 'Every member has a working card.', list: null, filter: null };
    return { reply: `${plural(f.noCard.length, 'member has', 'members have')} no working card.`, list: { title: 'No card yet', people: f.noCard.map((r) => ({ name: r.name, note: r.user.ministry || '' })) }, filter: 'nocard' };
  }
  if (/lost/.test(t)) {
    if (!f.lost.length) return { reply: 'No cards are marked lost.', list: null, filter: null };
    return { reply: `${plural(f.lost.length, 'card is', 'cards are')} marked lost.`, list: { title: 'Marked lost', people: f.lost.map((r) => ({ name: r.name, note: formatUid(r.card.uid) })) }, filter: 'lost' };
  }
  if (/haven't|hasn't|not.*(tap|seen|come)|quiet|weeks|missing|absent/.test(t)) {
    if (!f.quiet.length) return { reply: 'Every member with a card has tapped in the last 4 weeks.', list: null, filter: null };
    return { reply: `${plural(f.quiet.length, 'member', 'members')} with a card ${f.quiet.length === 1 ? "hasn't" : "haven't"} tapped in 4 weeks.`, list: { title: 'Not seen in 4 weeks', people: f.quiet.map((r) => ({ name: r.name, note: r.card.last_seen_at ? `Last ${shortDate(r.card.last_seen_at)}` : 'Never tapped' })) }, filter: 'quiet' };
  }
  if (/this week|tapped|came|present/.test(t)) {
    return { reply: `${plural(f.thisWeek.length, 'member', 'members')} tapped a card in the last 7 days.`, list: f.thisWeek.length ? { title: 'Tapped this week', people: f.thisWeek.map((r) => ({ name: r.name, note: `${shortDate(r.card.last_seen_at)} · ${manilaTime(r.card.last_seen_at)}` })) } : null, filter: null };
  }
  return { reply: memberSummary(f), list: null, filter: null };
}

// ============================================================
// Every event at once (the Events home's Ask box)
// ============================================================

/* cards: the events overview rows ({ ...event, summary: { verified, carded,
   attended } }); taps: { [eventId]: { today, unknown } } for today. */
export function answerEvents(message, cards = [], taps = {}) {
  const t = String(message || '').toLowerCase();
  if (!cards.length) return { reply: eventsBrief(cards), list: null, filter: null };
  const timed = cards.map((ev) => ({ ev, t: eventTiming(ev), s: ev.summary || { verified: 0, carded: 0, attended: 0 } }));
  const row = ({ ev, t: when, s }) => ({ name: ev.title, note: `${when.label} · ${s.attended} of ${s.verified} in · ${s.carded} with a card` });

  if (/unknown|stranger|not linked|hindi kilala/.test(t)) {
    const hit = timed.filter(({ ev }) => taps[ev.id]?.unknown > 0);
    if (!hit.length) return { reply: 'No unknown cards were tapped at any event door today.', list: null, filter: null };
    const total = hit.reduce((n, { ev }) => n + taps[ev.id].unknown, 0);
    return {
      reply: `${plural(total, 'tap', 'taps')} today came from cards nobody at that event owns. Open the event to see them under "At the door today".`,
      list: { title: 'Unknown card taps today', people: hit.map(({ ev }) => ({ name: ev.title, note: plural(taps[ev.id].unknown, 'unknown tap', 'unknown taps') })) },
      filter: null,
    };
  }
  if (/card|kard/.test(t) && /need|without|no |wala|still|missing/.test(t)) {
    const need = timed.filter((x) => x.t.when !== 'past' && x.s.verified > x.s.carded);
    if (!need.length) return { reply: 'Every verified attendee of the current and coming events has a card.', list: null, filter: null };
    const total = need.reduce((n, x) => n + (x.s.verified - x.s.carded), 0);
    return {
      reply: `${plural(total, 'verified person still needs', 'verified people still need')} a card, across ${plural(need.length, 'event', 'events')}. Open an event and use Give cards.`,
      list: { title: 'Still need a card', people: need.map((x) => ({ name: x.ev.title, note: `${x.s.verified - x.s.carded} of ${x.s.verified} without a card` })) },
      filter: null,
    };
  }
  if (/today|ngayon|karon|now|running/.test(t)) {
    const on = timed.filter((x) => x.t.when === 'today');
    if (!on.length) {
      const next = timed.filter((x) => x.t.when === 'soon').sort((a, b) => a.t.inDays - b.t.inDays)[0];
      return { reply: next ? `Nothing is on today. Next up: ${next.ev.title}, ${next.t.label.toLowerCase()}.` : 'Nothing is on today, and nothing is coming up.', list: null, filter: null };
    }
    return {
      reply: on.length === 1 ? `${on[0].ev.title} is on today, with ${on[0].s.attended} of ${on[0].s.verified} through the door.` : `${on.length} events are on today.`,
      list: on.length > 1 ? { title: 'On today', people: on.map(row) } : null,
      filter: null,
    };
  }
  if (/next|coming|upcoming|soon|susunod/.test(t)) {
    const soon = timed.filter((x) => x.t.when === 'soon').sort((a, b) => a.t.inDays - b.t.inDays);
    if (!soon.length) return { reply: 'No events are coming up.', list: null, filter: null };
    return { reply: `Next up: ${soon[0].ev.title}, ${soon[0].t.label.toLowerCase()}.`, list: soon.length > 1 ? { title: 'Coming up', people: soon.map(row) } : null, filter: null };
  }
  return { reply: eventsBrief(cards), list: null, filter: null };
}
