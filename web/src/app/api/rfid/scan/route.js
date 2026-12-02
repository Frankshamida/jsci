import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { normalizeUid, isPlausibleUid, uidCandidates } from '@/lib/rfid';
import { requireRole, actorIdOf, denied, ADMIN_ROLES } from '@/lib/actor';

// Members' own cards and the taps on them - the Events RFID screen, which is
// Admin and Super Admin only (lib/permissions.js, 'rfid-reader'). Checked here
// too, not only by hiding the screen: these routes name and change people.
const gateAdmin = (request, body) => requireRole(actorIdOf(request, body), ADMIN_ROLES);

// A tap. One card number in, one answer out: whose card it is, or nobody's.
//
// Every tap is logged either way. The misses matter more than the hits - an
// unregistered card being tapped over and over is a person standing at the
// door, and without the log there is no way to know that happened.

const USER_FIELDS = 'id, firstname, lastname, email, ministry, role, status, profile_picture';

// GET /api/rfid/scan?limit=25 - the recent taps, for the desk to look back at.
//   &eventId=..     only the taps at that event's door, each with the
//                   attendee's name (the Events RFID door view)
//   &scope=members  only member-card taps, none from an event door
//   &since=ISO      only taps from then on
export async function GET(request) {
  try {
    const gate = await gateAdmin(request);
    if (gate.error) return denied(gate);
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');
    // An export of one event's tap log asks for more than the desk's list.
    const max = eventId ? 2000 : 200;
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '25', 10) || 25, 1), max);
    const since = searchParams.get('since');

    let query = supabaseAdmin
      .from('rfid_scans')
      .select(`*, users:user_id (${USER_FIELDS})`)
      .order('scanned_at', { ascending: false })
      .limit(limit);
    if (eventId) query = query.eq('event_id', eventId);
    else if (searchParams.get('scope') === 'members') query = query.is('event_id', null);
    if (since && !Number.isNaN(Date.parse(since))) query = query.gte('scanned_at', new Date(since).toISOString());

    const { data, error } = await query;
    if (error) throw error;
    const rows = data || [];

    // An event tap names a registration, not an account - most attendees have
    // none - so the name comes from the registration. One query for all.
    const regIds = [...new Set(rows.map((r) => r.registration_id).filter(Boolean))];
    if (regIds.length) {
      // In slices: a long tap log names hundreds of people, and one IN list
      // that long is past what a request URL can carry.
      const slices = [];
      for (let i = 0; i < regIds.length; i += 150) slices.push(regIds.slice(i, i + 150));
      const found = await Promise.all(slices.map((ids) => supabaseAdmin
        .from('event_registrations')
        .select('id, attendee_name, church_name')
        .in('id', ids)));
      const byId = new Map(found.flatMap((f) => f.data || []).map((r) => [r.id, r]));
      rows.forEach((r) => {
        const reg = r.registration_id ? byId.get(r.registration_id) : null;
        if (reg) r.registration = { attendee_name: reg.attendee_name, church_name: reg.church_name };
      });
    }

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST /api/rfid/scan  { uid, source, scannedBy, markAttendance, eventDate }
export async function POST(request) {
  try {
    const body = await request.json();
    const gate = await gateAdmin(request, body);
    if (gate.error) return denied(gate);
    const raw = body.uid;
    // 'nfc' is a phone reading the card with its own NFC aerial - no reader
    // hardware at all. Worth recording as itself: "which desk did this tap
    // come from" is answered by it.
    const source = ['serial', 'keyboard', 'nfc', 'manual'].includes(body.source) ? body.source : 'manual';
    // Who is at the desk, as the server knows them - not as the page says.
    const scannedBy = gate.user?.id || null;

    if (!isPlausibleUid(raw)) {
      return NextResponse.json({ success: false, message: 'That does not look like a card number' }, { status: 400 });
    }

    const uid = normalizeUid(raw);

    // Any spelling of the number finds the card it was registered under.
    const { data: cardRows, error: cardError } = await supabaseAdmin
      .from('rfid_cards')
      .select(`*, users:user_id (${USER_FIELDS})`)
      .in('uid', uidCandidates(raw))
      .limit(1);
    if (cardError) throw cardError;
    const card = cardRows?.[0] || null;

    const result = !card ? 'unknown' : (card.is_active ? 'matched' : 'inactive');

    // Log first, act second. If marking attendance fails the tap is still on
    // record, which is the half that cannot be reconstructed afterwards.
    const { data: scan } = await supabaseAdmin
      .from('rfid_scans')
      .insert([{
        uid,
        raw_uid: String(raw).slice(0, 128),
        user_id: card?.user_id || null,
        result,
        source,
        scanned_by: scannedBy,
      }])
      .select(`*, users:user_id (${USER_FIELDS})`)
      .single();

    if (!card) {
      return NextResponse.json({
        success: true,
        result: 'unknown',
        uid,
        scan,
        message: 'This card is not registered to anyone yet',
      });
    }

    if (!card.is_active) {
      return NextResponse.json({
        success: true,
        result: 'inactive',
        uid,
        card,
        user: card.users,
        scan,
        message: 'This card was marked lost. Reactivate it before using it.',
      });
    }

    // Counters on the card, so "when was this last used" is answerable without
    // reading the whole scan log.
    await supabaseAdmin
      .from('rfid_cards')
      .update({ last_seen_at: new Date().toISOString(), scan_count: (card.scan_count || 0) + 1 })
      .eq('id', card.id);

    let attendance = null;
    let attendanceMessage = '';
    if (body.markAttendance) {
      const eventDate = body.eventDate || new Date().toISOString().slice(0, 10);
      // Tapping twice must not create two rows, and must not silently reopen a
      // record somebody has since corrected by hand - so an existing record
      // for the day is reported back, not overwritten.
      const { data: existing } = await supabaseAdmin
        .from('attendance')
        .select('*')
        .eq('user_id', card.user_id)
        .eq('event_date', eventDate)
        .maybeSingle();

      if (existing) {
        attendance = existing;
        attendanceMessage = `Already marked ${existing.status} today`;
      } else {
        const { data: inserted, error: attError } = await supabaseAdmin
          .from('attendance')
          .insert([{
            user_id: card.user_id,
            event_date: eventDate,
            status: 'Present',
            marked_by: scannedBy,
            notes: 'Checked in by RFID card',
          }])
          .select()
          .single();
        if (attError) {
          attendanceMessage = `Card read, but attendance failed: ${attError.message}`;
        } else {
          attendance = inserted;
          attendanceMessage = 'Marked present';
        }
      }
    }

    const name = `${card.users?.firstname || ''} ${card.users?.lastname || ''}`.trim() || 'Member';
    return NextResponse.json({
      success: true,
      result: 'matched',
      uid,
      card,
      user: card.users,
      scan,
      attendance,
      message: attendanceMessage ? `${name} - ${attendanceMessage}` : `Welcome, ${name}`,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
