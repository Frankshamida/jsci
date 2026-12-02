import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireRole, ADMIN_ROLES } from '@/lib/actor';
import { gateDesk, deskEventScope } from '@/lib/eventDeskGate';
import { splitReturnedLinks } from '@/lib/rfidEventCard';
import { groqChat, groqConfigured, GROQ_FAST_MODEL } from '@/lib/groq';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { eventDaysOf, eventDayForToday, eventTodayKey } from '@/lib/eventFormat';
import { formatUid } from '@/lib/rfid';
import {
  doorFacts, answerDoor, memberRows, memberFacts, answerMembers, answerEvents, eventTiming, manilaTime, manilaDayKey, shortDate,
} from '@/lib/rfidInsights';

// ============================================================
// Ask Joy on the Events RFID page.
// POST { actorId, eventId?, scope?, dayNumber?, message, history: [{ from: 'me'|'joy', text }] }
//   -> { reply, list: { title, people: [{ name, note }] } | null, filter, by }
//
// With an eventId Joy reads that event's door list, its days and the taps at
// its door. With scope 'events' she reads every event's counts (the Events
// home). Otherwise she reads the members' own cards. She only reads:
// nobody is checked in, given a card or changed from here.
// Groq answers when it is set up; otherwise, or when it fails, the plain rules
// in lib/rfidInsights answer, so the page keeps working.
// ============================================================

export const dynamic = 'force-dynamic';

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const VERIFIED = ['registered', 'payment_verified', 'paid_pending_turnover'];
const FILTERS = new Set(['nocard', 'notin', 'in', 'quiet', 'lost']);
const MAX_PEOPLE = 600;

async function loadEvent(eventId) {
  const cols = 'id, title, event_date, end_date, location';
  let { data: event, error } = await supabaseAdmin.from('events')
    .select(`${cols}, event_days(day_number, label, starts_at, ends_at)`).eq('id', eventId).maybeSingle();
  if (error) ({ data: event } = await supabaseAdmin.from('events').select(cols).eq('id', eventId).maybeSingle());
  if (!event) return null;

  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const [{ data: regs, error: regErr }, { data: links }, dayRes, { data: scans }] = await Promise.all([
    supabaseAdmin.from('event_registrations')
      .select('id, attendee_name, church_name, attended, attended_at')
      .eq('event_id', eventId).in('status', VERIFIED).is('deleted_at', null)
      .order('attendee_name', { ascending: true }),
    supabaseAdmin.from('rfid_event_cards').select('*').eq('event_id', eventId),
    supabaseAdmin.from('event_day_attendance').select('registration_id, day_number, attended_at').eq('event_id', eventId),
    supabaseAdmin.from('rfid_scans').select('uid, result, scanned_at, registration_id')
      .eq('event_id', eventId).gte('scanned_at', since).order('scanned_at', { ascending: false }).limit(500),
  ]);
  if (regErr) throw regErr;
  const { held } = await splitReturnedLinks(links || []);
  const cardOf = new Map(held.map((l) => [l.registration_id, l]));
  const daysOf = new Map();
  (dayRes.error ? [] : dayRes.data || []).forEach((d) => {
    const list = daysOf.get(d.registration_id) || [];
    list.push({ day_number: d.day_number, attended_at: d.attended_at });
    daysOf.set(d.registration_id, list);
  });
  const rows = (regs || []).map((r) => ({
    ...r,
    card: cardOf.get(r.id) || null,
    days: (daysOf.get(r.id) || []).sort((a, b) => a.day_number - b.day_number),
  }));
  return { event, days: eventDaysOf(event), regs: rows, hasDays: !dayRes.error, scans: scans || [] };
}

// Every event the asker may see, with its counts and today's taps at its
// door - the Events home. Same counting as the overview in
// api/rfid/event-checkin, for at most the 60 newest events.
async function loadEvents(scope) {
  const cols = 'id, title, event_date, end_date, location';
  const base = (sel) => supabaseAdmin.from('events').select(sel)
    .eq('is_active', true).eq('is_published', true)
    .order('event_date', { ascending: false }).limit(60);
  let { data: all, error } = await base(`${cols}, event_days(day_number, label, starts_at, ends_at)`);
  if (error) ({ data: all, error } = await base(cols));
  if (error) throw error;
  const events = (all || []).filter((e) => !scope || scope.includes(String(e.id)));
  const ids = events.map((e) => e.id);
  if (!ids.length) return { cards: [], taps: {} };
  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const [{ data: regs }, { data: links }, { data: scans }] = await Promise.all([
    supabaseAdmin.from('event_registrations').select('id, event_id, attended')
      .in('event_id', ids).in('status', VERIFIED).is('deleted_at', null),
    supabaseAdmin.from('rfid_event_cards').select('event_id, registration_id').in('event_id', ids),
    supabaseAdmin.from('rfid_scans').select('event_id, result, scanned_at')
      .in('event_id', ids).gte('scanned_at', since).limit(3000),
  ]);
  const counts = new Map(ids.map((id) => [id, { verified: 0, carded: 0, attended: 0 }]));
  (regs || []).forEach((r) => {
    const c = counts.get(r.event_id);
    if (!c) return;
    c.verified += 1;
    if (r.attended) c.attended += 1;
  });
  const verifiedIds = new Set((regs || []).map((r) => String(r.id)));
  const carded = new Set();
  (links || []).forEach((l) => {
    const c = counts.get(l.event_id);
    const reg = String(l.registration_id);
    if (!c || !verifiedIds.has(reg) || carded.has(reg)) return;
    carded.add(reg);
    c.carded += 1;
  });
  const today = eventTodayKey();
  const taps = {};
  (scans || []).forEach((sc) => {
    if (manilaDayKey(sc.scanned_at) !== today) return;
    const t = taps[sc.event_id] || (taps[sc.event_id] = { today: 0, unknown: 0 });
    t.today += 1;
    if (['unknown', 'not_registered', 'returned'].includes(sc.result)) t.unknown += 1;
  });
  return { cards: events.map((e) => ({ ...e, summary: counts.get(e.id) })), taps };
}

async function loadMembers() {
  const since = new Date(Date.now() - 8 * 86400000).toISOString();
  const [{ data: users, error }, { data: cards }, { data: scans }] = await Promise.all([
    supabaseAdmin.from('users').select('id, firstname, lastname, ministry, role, status'),
    supabaseAdmin.from('rfid_cards').select('id, user_id, uid, is_active, last_seen_at, scan_count'),
    supabaseAdmin.from('rfid_scans').select('uid, result, scanned_at').is('event_id', null)
      .gte('scanned_at', since).order('scanned_at', { ascending: false }).limit(500),
  ]);
  if (error) throw error;
  return { rows: memberRows(users || [], cards || []), scans: scans || [] };
}

const SYSTEM = `You are Joy, the helper on a church's Events RFID page (Joyful Sound Church). Staff use it to give out RFID cards and check people in at an event door.
You get JSON facts and a staff member's question. Answer ONLY from the facts. Never invent names, numbers or times.
You only read. You cannot check anyone in, give, replace or take back a card. If asked to, say which button on the page does it.
Reply with a JSON object: {"reply": string, "refs": number[], "filter": "nocard"|"notin"|"in"|"quiet"|"lost"|null}
- "reply": short, warm, plain English (or the language the question was asked in, e.g. Tagalog or Cebuano). 1 to 4 sentences. No markdown, no lists, no ref numbers.
- "refs": the ref numbers of the people your answer is about, when it names a group of people (for example everyone not checked in). Otherwise [].
- "filter": the door-list filter that shows those people, if one fits exactly. nocard = no card yet, notin = not in for the chosen day, in = in for the chosen day, quiet = member not seen in 4 weeks, lost = card marked lost.
When the facts list events instead of people, "refs" are event ref numbers and "filter" is null.`;

function eventInput(data, f, message) {
  const people = data.regs.slice(0, MAX_PEOPLE).map((r, i) => ({
    ref: i + 1,
    name: r.attendee_name,
    church: r.church_name || null,
    hasCard: !!r.card,
    cameOnDays: data.hasDays ? r.days.map((d) => d.day_number) : (r.attended ? ['yes'] : []),
  }));
  return {
    event: { title: data.event.title, location: data.event.location || null, days: data.days.map((d) => ({ number: d.number, label: d.label, date: d.dateKey })) },
    today: eventTodayKey(),
    chosenDay: { number: f.day, label: f.dayLabel },
    counts: { onTheList: f.total, haveACard: f.carded, noCardYet: f.noCard.length, inForChosenDay: f.inDay.length, notInForChosenDay: f.notIn.length, perDay: f.perDay },
    unknownCardsTappedToday: f.strangers.map((s) => ({ card: formatUid(s.uid), taps: s.count, lastAt: manilaTime(s.last) })),
    people,
    peopleListCut: data.regs.length > MAX_PEOPLE,
    question: message,
  };
}

function eventsInput(cards, taps, message) {
  return {
    today: eventTodayKey(),
    events: cards.map((ev, i) => {
      const s = ev.summary || { verified: 0, carded: 0, attended: 0 };
      const t = eventTiming(ev);
      return {
        ref: i + 1,
        title: ev.title,
        when: t.label,
        location: ev.location || null,
        verified: s.verified,
        haveACard: s.carded,
        noCardYet: Math.max(0, s.verified - s.carded),
        checkedIn: s.attended,
        tapsToday: taps[ev.id]?.today || 0,
        unknownCardTapsToday: taps[ev.id]?.unknown || 0,
      };
    }),
    question: message,
  };
}

function memberInput(f, message) {
  const all = [...f.withCard, ...f.noCard];
  const people = all.slice(0, MAX_PEOPLE).map((r, i) => ({
    ref: i + 1,
    name: r.name,
    ministry: r.user.ministry || null,
    hasWorkingCard: r.active,
    cardMarkedLost: !!(r.card && !r.card.is_active),
    lastTap: r.card?.last_seen_at ? shortDate(r.card.last_seen_at) : null,
  }));
  return {
    counts: { members: f.total, withWorkingCard: f.withCard.length, noCard: f.noCard.length, tappedLast7Days: f.thisWeek.length, notSeenIn4Weeks: f.quiet.length, markedLost: f.lost.length },
    unknownCardsTappedThisWeek: f.strangers.length,
    people,
    peopleListCut: all.length > MAX_PEOPLE,
    question: message,
    _all: all,
  };
}

function parseAi(text, pool, noteOf) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('shape');
  const j = JSON.parse(raw.slice(start, end + 1));
  const reply = String(j.reply || '').replace(/<[^>]*>/g, '').replace(/\s*\(?\brefs?\.?\s*#?\s*\d+(?:\s*(?:,|and)\s*#?\s*\d+)*\)?/gi, '').trim().slice(0, 1200);
  if (!reply) throw new Error('empty');
  const refs = Array.isArray(j.refs) ? [...new Set(j.refs.map(Number))].filter((n) => n >= 1 && n <= pool.length) : [];
  const picked = refs.map((n) => pool[n - 1]).filter(Boolean);
  return {
    reply,
    list: picked.length ? { title: 'People Joy means', people: picked.slice(0, 300).map((p) => ({ name: p.attendee_name || p.name || p.title, note: noteOf(p) })) } : null,
    filter: FILTERS.has(j.filter) ? j.filter : null,
  };
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const message = String(body.message || '').trim().slice(0, 500);
  if (!message) return bad('Ask Joy something first.');
  const eventId = body.eventId ? String(body.eventId) : null;
  const allEvents = !eventId && body.scope === 'events';

  let actorId;
  let eventScope = null;
  if (eventId || allEvents) {
    const gate = await gateDesk(body.actorId, eventId);
    if (gate.denied) return gate.denied;
    actorId = gate.actor?.id || body.actorId;
    if (allEvents) eventScope = deskEventScope(gate.actor);
  } else {
    const who = await requireRole(body.actorId, ADMIN_ROLES);
    if (who.error) return bad(who.error, who.status);
    actorId = who.user.id;
  }

  try {
    const rate = await limit(`rfid-joy:${actorId}`, 60, 60 * 60 * 1000);
    if (!rate.allowed) return tooManyRequests(rate.retryAfterSec, 'That is a lot of questions for one hour. Please wait a little and try again.');

    let facts;
    let input;
    let pool;
    let noteOf;
    let rules;
    if (eventId) {
      const data = await loadEvent(eventId);
      if (!data) return bad('That event could not be found.', 404);
      const asked = Math.floor(Number(body.dayNumber));
      const day = asked >= 1 ? asked : (eventDayForToday(data.days) || 1);
      facts = doorFacts({ regs: data.regs, summary: { hasDays: data.hasDays }, days: data.days, dayNumber: day, scans: data.scans });
      rules = () => answerDoor(message, facts, data.event.title);
      input = eventInput(data, facts, message);
      pool = data.regs.slice(0, MAX_PEOPLE);
      noteOf = (r) => r.church_name || '';
    } else if (allEvents) {
      const data = await loadEvents(eventScope);
      rules = () => answerEvents(message, data.cards, data.taps);
      input = eventsInput(data.cards, data.taps, message);
      pool = data.cards;
      noteOf = (ev) => {
        const s = ev.summary || { verified: 0, carded: 0, attended: 0 };
        return `${eventTiming(ev).label} · ${s.attended} of ${s.verified} in`;
      };
    } else {
      const data = await loadMembers();
      facts = memberFacts(data.rows, data.scans);
      rules = () => answerMembers(message, facts);
      input = memberInput(facts, message);
      pool = input._all.slice(0, MAX_PEOPLE);
      delete input._all;
      noteOf = (r) => r.user?.ministry || '';
    }

    let answer = null;
    let by = 'rules';
    // A summary is sent on to others, so its numbers come straight from the
    // counts, never from the AI's reading of them.
    const wantsSummary = /summar|report|buod/i.test(message);
    if (groqConfigured() && !wantsSummary) {
      try {
        const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
          .map((h) => ({ role: h.from === 'me' ? 'user' : 'assistant', content: String(h.text || '').slice(0, 600) }))
          .filter((h) => h.content);
        const { text } = await groqChat({
          messages: [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: JSON.stringify(input) }],
          temperature: 0.2,
          maxTokens: 700,
          model: GROQ_FAST_MODEL,
          responseFormat: { type: 'json_object' },
        });
        answer = parseAi(text, pool, noteOf);
        by = 'ai';
      } catch (err) {
        console.error('Events RFID Joy: AI answer failed, using the rules:', err?.message || err);
      }
    }
    if (!answer) answer = rules();
    // The list the rules would show is the exact one; the AI's picks are
    // replaced with it when both mean the same filter.
    if (by === 'ai' && answer.filter) {
      const exact = rules();
      if (exact.filter === answer.filter && exact.list) answer.list = exact.list;
    }
    return NextResponse.json({ success: true, data: { reply: answer.reply, list: answer.list || null, filter: answer.filter || null, by: wantsSummary ? 'summary' : by } });
  } catch (error) {
    console.error('POST /api/rfid/joy error:', error);
    return bad('Joy could not answer right now. Please try again.', 500);
  }
}
