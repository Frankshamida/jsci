import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { normalizeUid, isPlausibleUid, uidCandidates } from '@/lib/rfid';
import { resolveEventCard, splitReturnedLinks, releaseLinks } from '@/lib/rfidEventCard';
import { actorIdOf } from '@/lib/actor';
import { gateDesk, deskEventScope } from '@/lib/eventDeskGate';
import { cached } from '@/lib/serverCache';
import { eventDaysOf, eventDayForToday } from '@/lib/eventFormat';

// Checking people in at an event door with a card.
//
// The registration is the thing that matters here, not the person: an event
// door is asking "are you on the list", and half the people on an event list
// have no account behind them. See supabase/migrations/rfid_event_checkin.sql.

// A registration is only worth a card once the money is settled. These are
// the two statuses that mean "settled" - 'registered' is what a free event
// produces, 'payment_verified' is what a paid one becomes when staff confirm
// the payment. Everything else is still waiting on somebody.
// 'paid_pending_turnover' is paid too - only the money is not on hand yet.
const VERIFIED_STATUSES = ['registered', 'payment_verified', 'paid_pending_turnover'];

// First and last name too: the door's name screen draws their ID front with them.
const REG_FIELDS = 'id, event_id, user_id, attendee_name, attendee_firstname, attendee_lastname, attendee_mobile, church_name, status, attended, attended_at, amount_paid, registration_type';

const resolveCard = (eventId, raw) => resolveEventCard(eventId, raw, REG_FIELDS);

// The event's days, for the day picker and for a tap that does not say which
// day it is for. Without event_days (an older database) the dates alone are
// read, and the days are counted across them.
const EVENT_COLUMNS = 'id, title, event_date, end_date, location, image_url';
async function selectEvents(build) {
  const withDays = await build(`${EVENT_COLUMNS}, event_days(day_number, label, starts_at, ends_at)`);
  return withDays.error ? build(EVENT_COLUMNS) : withDays;
}

// Which day of the event it is today, by the calendar in the Philippines -
// the same rule the desks open on (eventDayForToday). Used when a tap does
// not say which day it is for, so a Day 2 tap is never filed under Day 1.
// Kept for a minute: a door taps far more often than the date changes.
function todaysEventDay(eventId) {
  return cached(`event-day:${eventId}`, 60_000, async () => {
    try {
      const { data } = await selectEvents((cols) => supabaseAdmin.from('events').select(cols).eq('id', eventId).maybeSingle());
      return eventDayForToday(eventDaysOf(data)) || 1;
    } catch {
      return 1;
    }
  });
}

// GET /api/rfid/event-checkin?overview=1
//   One row per event: how many are verified, how many hold a card, how many
//   are through the door. This is what the event cards on the RFID screen are
//   counting, and it is one request rather than one per event - a church with
//   forty events on file would otherwise make forty round trips to draw a
//   grid nobody has clicked on yet.
async function eventOverview(scope) {
  const { data: all, error: eventsError } = await selectEvents((cols) => supabaseAdmin
    .from('events')
    // Only columns the events table actually has - see the POST handler in
    // api/events/route.js for the real shape. Drafts are left out: an event
    // nobody can register for has nobody to hand a card to. Its days ride
    // along, so the desk can pick the day a tap is for.
    .select(cols)
    .eq('is_active', true)
    .eq('is_published', true)
    // Newest first. A card desk is nearly always working on the next event
    // or the one running today, not on something from two years ago.
    .order('event_date', { ascending: false }));
  if (eventsError) throw eventsError;
  // A committee member sees the events they are assigned to.
  const events = (all || []).filter((e) => !scope || scope.includes(String(e.id)));

  const ids = events.map((e) => e.id);
  if (ids.length === 0) return [];

  // Both tables read whole rather than per event, then counted in memory.
  // Two queries for any number of events.
  const [{ data: regs }, { data: links }] = await Promise.all([
    supabaseAdmin
      .from('event_registrations')
      .select('id, event_id, attended')
      .in('event_id', ids)
      .in('status', VERIFIED_STATUSES)
      .is('deleted_at', null),
    supabaseAdmin
      .from('rfid_event_cards')
      .select('event_id, registration_id')
      .in('event_id', ids),
  ]);

  const counts = new Map(ids.map((id) => [id, { verified: 0, carded: 0, attended: 0 }]));
  (regs || []).forEach((r) => {
    const c = counts.get(r.event_id);
    if (!c) return;
    c.verified += 1;
    if (r.attended) c.attended += 1;
  });
  // Carded counts the verified attendees who hold a card - each once. A card
  // linked to somebody not verified (yet), cancelled or binned is not one of
  // them, and counting it made "still without a card" go below zero.
  const verifiedIds = new Set((regs || []).map((r) => String(r.id)));
  const carded = new Set();
  (links || []).forEach((l) => {
    const c = counts.get(l.event_id);
    const reg = String(l.registration_id);
    if (!c || !verifiedIds.has(reg) || carded.has(reg)) return;
    carded.add(reg);
    c.carded += 1;
  });

  return events.map((e) => ({ ...e, summary: counts.get(e.id) }));
}

// GET /api/rfid/event-checkin?eventId=..
//   The door list: every verified registration for the event, each with the
//   card tied to it if it has one.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    // Names and phone numbers of attendees: staff only. The page sends who is
    // asking as ?actorId= or the x-actor-id header (lib/eventCardClient.js).
    const actorId = actorIdOf(request);

    if (searchParams.get('overview')) {
      const gate = await gateDesk(actorId, null);
      if (gate.denied) return gate.denied;
      return NextResponse.json({ success: true, data: await eventOverview(deskEventScope(gate.actor)) });
    }

    const askedFor = searchParams.get('eventId');
    if (!askedFor) {
      return NextResponse.json({ success: false, message: 'eventId required' }, { status: 400 });
    }
    const gate = await gateDesk(actorId, askedFor);
    if (gate.denied) return gate.denied;

    // ?eventId=..&uid=..  Who is this card, without doing anything about it.
    //
    // The kit and meal counters need the name on the card and nothing else:
    // handing somebody a tote bag is not walking through the door, and a tap
    // at the merch table must not silently mark them as having arrived.
    const lookupUid = searchParams.get('uid');
    if (lookupUid) {
      const forEvent = searchParams.get('eventId');
      if (!forEvent) {
        return NextResponse.json({ success: false, message: 'eventId required' }, { status: 400 });
      }
      if (!isPlausibleUid(lookupUid)) {
        return NextResponse.json({ success: false, message: 'That does not look like a card number' }, { status: 400 });
      }

      const found = await resolveCard(forEvent, lookupUid);
      const uid = normalizeUid(lookupUid);

      if (!found.registration) {
        return NextResponse.json({
          success: true, result: found.result, uid,
          // Handed back: who had it, so the desk can say it is free now.
          returned: found.returned || null,
          message: found.message || 'This card is not linked to anyone at this event yet.',
        });
      }
      // A registration whose payment was un-verified after a card was handed
      // out must not collect anything on the strength of the card.
      if (!VERIFIED_STATUSES.includes(found.registration.status)) {
        return NextResponse.json({
          success: true, result: 'not_verified', uid, registration: found.registration,
          message: `${found.registration.attendee_name} is not verified yet (${found.registration.status.replace(/_/g, ' ')}).`,
        });
      }

      // What they have already collected, so the counter cannot hand out a
      // second one and can see at a glance what is still owed - and which
      // days they have actually turned up for, because the kit and meal
      // counters refuse anybody who has not arrived. Both in the same round
      // trip, asked side by side: somebody is waiting at a counter.
      const [{ data: claims }, { data: days }] = await Promise.all([
        supabaseAdmin
          .from('event_claims')
          .select('kind, day_number, claimed_at, items')
          .eq('registration_id', found.registration.id),
        supabaseAdmin
          .from('event_day_attendance')
          .select('day_number, attended_at')
          .eq('registration_id', found.registration.id),
      ]);

      return NextResponse.json({
        success: true, result: 'matched', uid,
        registration: found.registration,
        claims: claims || [],
        days: days || [],
      });
    }

    const eventId = searchParams.get('eventId');
    if (!eventId) {
      return NextResponse.json({ success: false, message: 'eventId required' }, { status: 400 });
    }

    // ?eventId=..&links=1  Just which card is whose, for every registration at
    // the event - paid or not. The ID Cards tab shows a card number beside
    // everybody it prints an ID for, and an unpaid attendee's card is still
    // their card; it is the door that decides whether it lets them in.
    // A card handed back is nobody's, so it is not listed as theirs.
    if (searchParams.get('links')) {
      const { data: links, error: linkErr } = await supabaseAdmin
        .from('rfid_event_cards')
        .select('id, registration_id, uid, assigned_at')
        .eq('event_id', eventId);
      if (linkErr) throw linkErr;
      const { held } = await splitReturnedLinks(links);
      return NextResponse.json({ success: true, data: held.map(({ id, ...l }) => l) });
    }

    const { data: regs, error } = await supabaseAdmin
      .from('event_registrations')
      .select(REG_FIELDS)
      .eq('event_id', eventId)
      .in('status', VERIFIED_STATUSES)
      .is('deleted_at', null)
      .order('attendee_name', { ascending: true });
    if (error) throw error;

    // The cards and the days come in side by side: one query each for the
    // whole event, never one per person.
    const [{ data: allLinks }, dayRes] = await Promise.all([
      supabaseAdmin
        .from('rfid_event_cards')
        .select('*')
        .eq('event_id', eventId),
      // Which days each person came. Without the per-day table (an older
      // database) every row simply has no days, and the door list still
      // draws from `attended`.
      supabaseAdmin
        .from('event_day_attendance')
        .select('registration_id, day_number, attended_at')
        .eq('event_id', eventId),
    ]);
    const { held: links } = await splitReturnedLinks(allLinks);

    const byReg = new Map(links.map((l) => [l.registration_id, l]));
    const daysByReg = new Map();
    (dayRes?.error ? [] : (dayRes?.data || [])).forEach((d) => {
      const list = daysByReg.get(d.registration_id) || [];
      list.push({ day_number: d.day_number, attended_at: d.attended_at });
      daysByReg.set(d.registration_id, list);
    });
    const data = (regs || []).map((r) => ({
      ...r,
      card: byReg.get(r.id) || null,
      days: (daysByReg.get(r.id) || []).sort((a, b) => a.day_number - b.day_number),
    }));

    // How many came on each day, for the day picker and the counts.
    const byDay = {};
    data.forEach((r) => r.days.forEach((d) => { byDay[d.day_number] = (byDay[d.day_number] || 0) + 1; }));

    return NextResponse.json({
      success: true,
      data,
      summary: {
        verified: data.length,
        carded: data.filter((r) => r.card).length,
        attended: data.filter((r) => r.attended).length,
        byDay,
        hasDays: !dayRes?.error,
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST /api/rfid/event-checkin  { uid, eventId, actorId }
//   A tap at the door. Resolves the card to a registration and checks it in.
export async function POST(request) {
  try {
    const body = await request.json();
    const { eventId, actorId } = body;
    const raw = body.uid;
    if (!eventId) return NextResponse.json({ success: false, message: 'Choose an event first' }, { status: 400 });
    if (!isPlausibleUid(raw)) {
      return NextResponse.json({ success: false, message: 'That does not look like a card number' }, { status: 400 });
    }
    const gate = await gateDesk(actorId, eventId);
    if (gate.denied) return gate.denied;

    // Which day of the event this tap is for. The desk picks it, because only
    // the desk knows: a door open at 8am on Day 2 is checking people in for
    // Day 2 whatever the server's clock says about timezones, and an event
    // running past midnight would otherwise roll over mid-queue.
    //
    // A tap that does not say (an older page, a desk with no day picker) is
    // today's day of the event by the calendar - never quietly Day 1, which
    // filed every Day 2 tap from the Events RFID page under the wrong day.
    const asked = Math.floor(Number(body.dayNumber));
    const dayNumber = asked >= 1 ? asked : await todaysEventDay(eventId);

    const uid = normalizeUid(raw);

    // Which days this registration has turned up for, newest state every time
    // it is asked. The desk draws the day buttons from this, so a Day 1 that
    // says "attended" is the database's answer and not the screen's memory of
    // what it did a moment ago.
    const daysFor = async (registrationId) => {
      const { data } = await supabaseAdmin
        .from('event_day_attendance')
        .select('day_number, attended_at')
        .eq('registration_id', registrationId)
        .order('day_number', { ascending: true });
      return data || [];
    };

    const logScan = async (result, registration) => {
      await supabaseAdmin.from('rfid_scans').insert([{
        uid,
        raw_uid: String(raw).slice(0, 128),
        user_id: registration?.user_id || null,
        registration_id: registration?.id || null,
        event_id: eventId,
        result,
        source: body.source || 'manual',
        scanned_by: actorId || null,
      }]);
    };

    const found = await resolveCard(eventId, raw);
    const registration = found.registration;

    if (!registration) {
      await logScan(found.result, null);
      return NextResponse.json({
        success: true,
        result: found.result,
        uid,
        returned: found.returned || null,
        message: found.message || 'This card is not linked to anyone at this event yet.',
      });
    }

    // A registration whose payment was un-verified after a card was handed out
    // must not walk in on the strength of the card.
    if (!VERIFIED_STATUSES.includes(registration.status)) {
      await logScan('not_verified', registration);
      return NextResponse.json({
        success: true,
        result: 'not_verified',
        uid,
        registration,
        message: `${registration.attendee_name} is not verified yet (${registration.status.replace(/_/g, ' ')}).`,
      });
    }

    // ---- Written in one trip, not "ask, then write" ----
    // There is a queue at the door, and every round trip to the database is
    // time the next person stands there. The table is unique on
    // (registration_id, day_number), so the write itself answers whether they
    // were already in: ON CONFLICT DO NOTHING hands back the row it wrote, or
    // nothing when this day was already recorded - and the time they actually
    // arrived is never overwritten. People tap twice; that is not an error.
    //
    // Per day: somebody who came on Day 1 taps in again on Day 2 and is
    // checked in, which the old registration-wide boolean refused.
    const dayRow = {
      registration_id: registration.id,
      event_id: eventId,
      day_number: dayNumber,
      attended_by: actorId || null,
    };
    let fresh;
    const { data: wrote, error: dayErr } = await supabaseAdmin
      .from('event_day_attendance')
      .upsert([dayRow], { onConflict: 'registration_id,day_number', ignoreDuplicates: true })
      .select('day_number');
    if (!dayErr) {
      fresh = (wrote || []).length > 0;
    } else if (dayErr.code === '42P10') {
      // A database without the unique constraint cannot do the one-trip
      // version, so it gets the old two-step one rather than a second row.
      const { data: sameDay } = await supabaseAdmin
        .from('event_day_attendance')
        .select('attended_at')
        .eq('registration_id', registration.id)
        .eq('day_number', dayNumber)
        .maybeSingle();
      fresh = !sameDay;
      if (fresh) {
        const { error: insErr } = await supabaseAdmin.from('event_day_attendance').insert([dayRow]);
        if (insErr) throw insErr;
      }
    } else {
      throw dayErr;
    }

    if (!fresh) {
      const [days] = await Promise.all([daysFor(registration.id), logScan('already_in', registration)]);
      return NextResponse.json({
        success: true,
        result: 'already_in',
        uid,
        dayNumber,
        registration,
        days,
        message: `${registration.attendee_name} is already checked in for Day ${dayNumber}.`,
      });
    }

    // The registration-wide flag still means "came on at least one day", for
    // the reports and screens that read it. Only set on the first arrival, so
    // a Day 2 tap cannot rewrite when they first got here.
    //
    // Skipped entirely rather than sent as an empty update. An update with no
    // columns changes no rows, and .single() on no rows is the "Cannot coerce
    // the result to a single JSON object" that used to meet anybody arriving
    // on Day 2 - after their day row had already been written, so the door
    // said "not recognised" about somebody it had just checked in.
    //
    // The flag, the day list and the scan log do not depend on each other, so
    // they go together - one wait instead of three.
    const markArrived = async () => {
      if (registration.attended) return registration;
      const { data: freshReg, error: upErr } = await supabaseAdmin
        .from('event_registrations')
        .update({ attended: true, attended_at: new Date().toISOString(), attended_by: actorId || null })
        .eq('id', registration.id)
        .select(REG_FIELDS)
        .single();
      if (upErr) throw upErr;
      return freshReg;
    };
    const [updated, days] = await Promise.all([
      markArrived(),
      daysFor(registration.id),
      logScan('matched', registration),
    ]);

    return NextResponse.json({
      success: true,
      result: 'checked_in',
      uid,
      registration: updated,
      dayNumber,
      days,
      message: `${updated.attendee_name} checked in for Day ${dayNumber}`,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PUT /api/rfid/event-checkin  { uid, registrationId, eventId, actorId }
//   Hand a card to somebody on the list.
export async function PUT(request) {
  try {
    const body = await request.json();
    const { registrationId, eventId, actorId } = body;
    const raw = body.uid;

    if (!registrationId || !eventId) {
      return NextResponse.json({ success: false, message: 'registrationId and eventId required' }, { status: 400 });
    }
    if (!isPlausibleUid(raw)) {
      return NextResponse.json({ success: false, message: 'That does not look like a card number' }, { status: 400 });
    }
    const gate = await gateDesk(actorId, eventId);
    if (gate.denied) return gate.denied;

    const uid = normalizeUid(raw);

    const { data: reg } = await supabaseAdmin
      .from('event_registrations')
      .select(`${REG_FIELDS}, deleted_at`)
      .eq('id', registrationId)
      .maybeSingle();
    if (!reg) return NextResponse.json({ success: false, message: 'Registration not found' }, { status: 404 });
    if (reg.event_id !== eventId) {
      return NextResponse.json({ success: false, message: 'That registration is for a different event' }, { status: 400 });
    }

    // A card can be handed out with the ID, before the money is in - the ID
    // desk prints for everybody on the list. That hands out no access: every
    // tap at the door checks the registration's status again (see POST), so
    // an unpaid attendee's card still says "not verified" until they pay.
    // What cannot hold a card is a registration that is no longer a place.
    if (reg.status === 'cancelled' || reg.deleted_at) {
      return NextResponse.json({
        success: false,
        message: `${reg.attendee_name}'s registration is ${reg.deleted_at ? 'in the Recycle Bin' : 'cancelled'}, so it cannot hold a card.`,
      }, { status: 400 });
    }

    // Is this card already somebody else's at this event? Every row that
    // answers to it, not maybeSingle(): with two spellings of one card already
    // saved, that returned nothing and the card went to a third person too.
    // A card somebody handed back is not theirs any more: it is let go of
    // below, and given to this attendee.
    const { data: holders } = await supabaseAdmin
      .from('rfid_event_cards')
      .select('*')
      .eq('event_id', eventId)
      .in('uid', uidCandidates(raw));
    const { held, returned } = await splitReturnedLinks(holders);
    const clash = held.find((h) => h.registration_id !== registrationId) || null;

    if (clash) {
      const { data: other } = await supabaseAdmin
        .from('event_registrations')
        .select('attendee_name')
        .eq('id', clash.registration_id)
        .maybeSingle();
      return NextResponse.json({
        success: false,
        message: `That card is already ${other?.attendee_name || 'someone else'}'s at this event.`,
      }, { status: 409 });
    }

    // The one card at an event is one link (unique on uid, event_id), so the
    // returned link goes first. Their return stays on the log.
    await releaseLinks(returned.filter((h) => h.registration_id !== registrationId));

    // upsert on registration_id: handing a replacement card to someone who
    // lost theirs simply moves the link rather than needing an unlink first.
    const { data, error } = await supabaseAdmin
      .from('rfid_event_cards')
      .upsert(
        { uid, registration_id: registrationId, event_id: eventId, assigned_by: actorId || null, assigned_at: new Date().toISOString() },
        { onConflict: 'registration_id' },
      )
      .select()
      .single();
    if (error) throw error;

    return NextResponse.json({ success: true, data, message: `Card given to ${reg.attendee_name}` });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// DELETE /api/rfid/event-checkin?registrationId=..&actorId=..   take the card back
//
// Every way of taking a card back is a return, and goes on the returns log
// (rfid_card_returns) like the Return RFID tab's - "Take back" on the Events
// RFID page and "Remove card" in Assign RFID used to delete the link and
// leave no record, so the returns count came up short. The log row is
// written first; the link is let go of after it, so a failure in between
// still reads as handed back (splitReturnedLinks), never as a card that went
// missing with no record of whose it was.
const RETURN_FIELDS = 'id, event_id, registration_id, uid, returned_by, returned_at, event_registrations(attendee_name, church_name)';
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const registrationId = searchParams.get('registrationId');
    if (!registrationId) {
      return NextResponse.json({ success: false, message: 'registrationId required' }, { status: 400 });
    }

    const { data: links, error: linkErr } = await supabaseAdmin
      .from('rfid_event_cards')
      .select('id, event_id, registration_id, uid, assigned_at')
      .eq('registration_id', registrationId);
    if (linkErr) throw linkErr;

    // Whose event this is decides who may do it - from the card, or from the
    // registration when there is no card left to take.
    let eventId = links?.[0]?.event_id || null;
    if (!eventId) {
      const { data: reg } = await supabaseAdmin
        .from('event_registrations').select('event_id').eq('id', registrationId).maybeSingle();
      eventId = reg?.event_id || null;
    }
    const gate = await gateDesk(actorIdOf(request), eventId);
    if (gate.denied) return gate.denied;

    if (!links || links.length === 0) {
      return NextResponse.json({ success: true, message: 'This attendee holds no card.' });
    }

    // A link an older return already covers is not logged a second time.
    const { held } = await splitReturnedLinks(links);
    let logged = null;
    if (held.length > 0) {
      const { data: rows, error: logErr } = await supabaseAdmin
        .from('rfid_card_returns')
        .insert(held.map((l) => ({
          event_id: l.event_id, registration_id: l.registration_id, uid: l.uid, returned_by: gate.actor?.id || null,
        })))
        .select(RETURN_FIELDS);
      // Before rfid_card_returns.sql there is no log to write to - the card
      // is still taken back, as it always was.
      if (logErr && !/rfid_card_returns/i.test(logErr.message || '')) throw logErr;
      logged = (rows || []).map(({ event_registrations: r, ...rest }) => ({
        ...rest, attendee_name: r?.attendee_name || '', church_name: r?.church_name || '',
      }));
    }

    await releaseLinks(links);
    return NextResponse.json({
      success: true,
      returns: logged || [],
      message: logged && logged.length > 0
        ? 'Card taken back - logged under Return RFID, and free to give to somebody else'
        : 'Card taken back',
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
